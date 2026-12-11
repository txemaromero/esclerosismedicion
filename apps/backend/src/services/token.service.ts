import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { MFA_CONFIG, USER_TYPES, type UserType } from '@esclerosismedicion/shared';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { type Env } from '../config/env.js';
import { AppError } from '../errors.js';
import { Session, type SessionRevokeReason } from '../models/system.model.js';

const ISSUER = 'esclerosismedicion';
const AUDIENCE = 'esclerosismedicion-api';
/** Audience of the login challenge: it is never accepted as an access token, nor the reverse. */
const MFA_AUDIENCE = 'esclerosismedicion-mfa';

/** A rotated refresh token reused within this window is a race between tabs, not a theft. */
const REUSE_GRACE_MS = 30_000;

export interface AccessClaims {
  role: UserType;
  /** record_id of the patient or professional. */
  rid: number;
  /** Session (refresh token) the access token belongs to. */
  sid: string;
}

export interface IssuedSession {
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}

/** `15m` → 900. */
export function durationToSeconds(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) throw new RangeError(`Invalid duration: ${duration}`);
  const factor = { s: 1, m: 60, h: 3600, d: 86_400 }[match[2] as 's' | 'm' | 'h' | 'd'];
  return Number(match[1]) * factor;
}

/**
 * Access tokens: short-lived JWT (HS256) kept in memory by the client.
 * Refresh tokens: random opaque values in an httpOnly cookie; only their HMAC is stored, in
 * `sessions`, so they can be revoked (logout, password change, credentials reset) (D-028).
 */
export class TokenService {
  private readonly accessKey: Uint8Array;
  readonly accessTtlSeconds: number;
  readonly refreshTtlSeconds: number;
  readonly sessionMaxAgeSeconds: number;

  constructor(
    private readonly env: Pick<
      Env,
      | 'JWT_ACCESS_SECRET'
      | 'JWT_REFRESH_SECRET'
      | 'JWT_ACCESS_TTL'
      | 'JWT_REFRESH_TTL'
      | 'SESSION_MAX_AGE'
    >,
  ) {
    this.accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    this.accessTtlSeconds = durationToSeconds(env.JWT_ACCESS_TTL);
    this.refreshTtlSeconds = durationToSeconds(env.JWT_REFRESH_TTL);
    this.sessionMaxAgeSeconds = durationToSeconds(env.SESSION_MAX_AGE);
  }

  async signAccessToken(claims: AccessClaims): Promise<string> {
    return new SignJWT({ role: claims.role, rid: claims.rid, sid: claims.sid })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(`${claims.role}:${claims.rid}`)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.accessTtlSeconds}s`)
      .sign(this.accessKey);
  }

  async verifyAccessToken(token: string): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      const { role, rid, sid } = payload;
      if (
        typeof role !== 'string' ||
        !(USER_TYPES as readonly string[]).includes(role) ||
        typeof rid !== 'number' ||
        typeof sid !== 'string'
      ) {
        throw new AppError('UNAUTHENTICATED');
      }
      return { role: role as UserType, rid, sid };
    } catch (error) {
      if (error instanceof joseErrors.JWTExpired) throw new AppError('TOKEN_EXPIRED');
      throw new AppError('UNAUTHENTICATED');
    }
  }

  /**
   * Proof that a professional with a second factor typed the right password, valid for
   * MFA_CONFIG.challengeTtlSeconds. Only `POST /auth/login/mfa` accepts it (D-080).
   */
  async signMfaChallenge(recordId: number): Promise<string> {
    return new SignJWT({ rid: recordId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(`professional:${String(recordId)}`)
      .setIssuer(ISSUER)
      .setAudience(MFA_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${String(MFA_CONFIG.challengeTtlSeconds)}s`)
      .sign(this.accessKey);
  }

  /** record_id of the professional, or MFA_CHALLENGE_EXPIRED (expired, altered or not one). */
  async verifyMfaChallenge(token: string): Promise<number> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        issuer: ISSUER,
        audience: MFA_AUDIENCE,
        algorithms: ['HS256'],
      });
      if (typeof payload.rid === 'number') return payload.rid;
    } catch {
      // Same answer for every failure.
    }
    throw new AppError('MFA_CHALLENGE_EXPIRED');
  }

  private hashRefreshToken(token: string): string {
    return createHmac('sha256', this.env.JWT_REFRESH_SECRET).update(token).digest('hex');
  }

  /**
   * New refresh token. A login starts a family; each rotation continues it. The session lasts
   * JWT_REFRESH_TTL from now (inactivity limit) but never beyond the family's start plus
   * SESSION_MAX_AGE (absolute limit), after which the user has to log in again.
   */
  async createSession(
    userType: UserType,
    recordId: number,
    family: string = randomUUID(),
    familyStartedAt: Date = new Date(),
  ): Promise<IssuedSession> {
    const refreshToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      Math.min(
        Date.now() + this.refreshTtlSeconds * 1000,
        familyStartedAt.getTime() + this.sessionMaxAgeSeconds * 1000,
      ),
    );
    const session = await Session.create({
      userType,
      record_id: recordId,
      tokenHash: this.hashRefreshToken(refreshToken),
      family,
      familyStartedAt,
      expiresAt,
      revokedAt: null,
      revokedReason: null,
    });
    return { sessionId: session._id.toString(), refreshToken, expiresAt };
  }

  /**
   * Exchanges a refresh token for a new one (rotation). Reusing an already rotated token outside
   * the grace window revokes the whole family: someone else may hold a copy.
   */
  async rotateSession(
    refreshToken: string,
  ): Promise<{ userType: UserType; recordId: number; session: IssuedSession }> {
    const now = new Date();
    const current = await Session.findOne({
      tokenHash: this.hashRefreshToken(refreshToken),
    }).lean();
    if (!current || current.expiresAt <= now) {
      throw new AppError('UNAUTHENTICATED');
    }
    // Sessions created before D-070 have no family start: count from their own creation.
    const familyStartedAt = current.familyStartedAt ?? current.createdAt ?? now;
    if (familyStartedAt.getTime() + this.sessionMaxAgeSeconds * 1000 <= now.getTime()) {
      throw new AppError('UNAUTHENTICATED');
    }
    if (current.revokedAt) {
      const withinGrace = now.getTime() - current.revokedAt.getTime() <= REUSE_GRACE_MS;
      if (current.revokedReason !== 'rotated' || !withinGrace) {
        if (current.revokedReason === 'rotated') await this.revokeFamily(current.family);
        throw new AppError('UNAUTHENTICATED');
      }
    } else {
      await Session.updateOne(
        { _id: current._id, revokedAt: null },
        { revokedAt: now, revokedReason: 'rotated' },
      );
    }
    const session = await this.createSession(
      current.userType,
      current.record_id,
      current.family,
      familyStartedAt,
    );
    return { userType: current.userType, recordId: current.record_id, session };
  }

  /** Ends the session of this refresh token (logout). */
  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    await this.revokeWhere({ tokenHash: this.hashRefreshToken(refreshToken) }, 'logout');
  }

  /** Ends every session matching `filter` right away, including recently rotated ones. */
  private async revokeWhere(
    filter: Record<string, unknown>,
    reason: SessionRevokeReason,
  ): Promise<void> {
    const now = new Date();
    await Session.updateMany({ ...filter, revokedAt: null }, { revokedAt: now });
    await Session.updateMany(filter, { revokedReason: reason });
  }

  async revokeFamily(family: string): Promise<void> {
    await this.revokeWhere({ family }, 'reuse');
  }

  /** Signs out every session of a user, optionally keeping the current one. */
  async revokeAllSessions(
    userType: UserType,
    recordId: number,
    exceptSessionId?: string,
  ): Promise<void> {
    await this.revokeWhere(
      {
        userType,
        record_id: recordId,
        ...(exceptSessionId ? { _id: { $ne: exceptSessionId } } : {}),
      },
      'credentials',
    );
  }

  /**
   * An access token is only honoured while its session is alive, so logout and credential changes
   * take effect immediately instead of after the token expires.
   */
  async isSessionActive(sessionId: string, userType: UserType, recordId: number): Promise<boolean> {
    if (!/^[a-f0-9]{24}$/.test(sessionId)) return false;
    const now = new Date();
    const session = await Session.findOne({ _id: sessionId, userType, record_id: recordId })
      .select({ revokedAt: 1, revokedReason: 1, expiresAt: 1 })
      .lean();
    if (!session || session.expiresAt <= now) return false;
    if (session.revokedAt === null) return true;
    // A rotated session keeps serving in-flight access tokens until they expire.
    return (
      session.revokedReason === 'rotated' &&
      now.getTime() - session.revokedAt.getTime() < this.accessTtlSeconds * 1000
    );
  }
}
