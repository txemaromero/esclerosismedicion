import {
  type ChangePasswordRequest,
  type ChangeUsernameRequest,
  type LoginRequest,
  type LoginResponse,
  type MeResponse,
  MFA_CONFIG,
  type MfaChallengeResponse,
  type UserType,
} from '@esclerosismedicion/shared';
import { AppError } from '../errors.js';
import { Patient, Professional } from '../models/people.model.js';
import { type AuditService } from './audit.service.js';
import { isDuplicateKeyError } from './counter.service.js';
import { toAuthUser, toPatientDto, toProfessionalDto } from './dto.js';
import { type MfaService } from './mfa.service.js';
import { type PasswordService } from './password.service.js';
import { discardResetLinks } from './password-reset.service.js';
import { type IssuedSession, type TokenService } from './token.service.js';

/** Identity of the caller, taken from the access token — never from the URL or the client. */
export interface AuthContext {
  role: UserType;
  recordId: number;
  sessionId: string;
}

interface Credentials {
  record_id: number;
  username: string;
  nombre: string;
  apellidos: string;
  password: string;
  must_change_password?: boolean;
  /** Professionals only. */
  mfa?: { enabled_at?: Date | null };
  /** Patients only: discharged (D-088). */
  fecha_baja?: Date | null;
}

type CredentialFilter = { username: string } | { record_id: number };

async function findCredentials(
  userType: UserType,
  filter: CredentialFilter,
): Promise<Credentials | null> {
  const projection = '+password record_id username nombre apellidos must_change_password';
  return userType === 'patient'
    ? Patient.findOne(filter).select(`${projection} fecha_baja`).lean<Credentials>()
    : Professional.findOne(filter).select(`${projection} mfa.enabled_at`).lean<Credentials>();
}

/**
 * Digits-only usernames are reserved for the default patient username (its record_id), so a new
 * patient can never collide with a username someone chose (D-030).
 */
export function assertUsernameAllowed(role: UserType, recordId: number, username: string): void {
  if (/^\d+$/.test(username) && (role === 'professional' || username !== String(recordId))) {
    throw new AppError('VALIDATION_ERROR', [{ path: 'newUsername', code: 'USERNAME_RESERVED' }]);
  }
}

export interface SessionResult {
  response: LoginResponse;
  session: IssuedSession;
}

/** A login either opens a session or, for a professional with a second factor, asks for it. */
export type LoginOutcome = SessionResult | { challenge: MfaChallengeResponse };

export class AuthService {
  constructor(
    private readonly tokens: TokenService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly mfa: MfaService,
    /** The hospital sends test reminders (D-090): patients see the switch in their profile. */
    private readonly remindersEnabled = false,
  ) {}

  private async sessionResponse(
    role: UserType,
    user: Omit<Credentials, 'password'>,
    session: IssuedSession,
  ): Promise<SessionResult> {
    const accessToken = await this.tokens.signAccessToken({
      role,
      rid: user.record_id,
      sid: session.sessionId,
    });
    return {
      response: {
        accessToken,
        expiresIn: this.tokens.accessTtlSeconds,
        user: toAuthUser(role, user),
      },
      session,
    };
  }

  /**
   * Verifies the credentials on the server. Unknown user and wrong password
   * give the same 401 and take the same time (D-009). A professional with an active second
   * factor gets a challenge instead of a session: the code comes next, at `loginMfa` (D-080).
   */
  async login(
    { userType, username, password }: LoginRequest,
    ip: string | null,
  ): Promise<LoginOutcome> {
    const user = await findCredentials(userType, { username });
    const valid = user
      ? await this.passwords.verify(password, user.password)
      : await this.passwords.verifyAgainstDummy(password);
    if (!user || !valid) {
      await this.audit.record({
        actorType: userType,
        actorRecordId: user?.record_id ?? null,
        action: 'login_failed',
        ip,
      });
      throw new AppError('INVALID_CREDENTIALS');
    }
    // Only said after the right password: it does not tell who is a patient.
    if (user.fecha_baja) {
      await this.audit.record({
        actorType: userType,
        actorRecordId: user.record_id,
        action: 'login_failed',
        ip,
      });
      throw new AppError('ACCOUNT_DISABLED');
    }
    if (userType === 'professional' && user.mfa?.enabled_at) {
      return {
        challenge: {
          mfaRequired: true,
          mfaToken: await this.tokens.signMfaChallenge(user.record_id),
          expiresIn: MFA_CONFIG.challengeTtlSeconds,
        },
      };
    }
    return this.openSession(userType, user, ip);
  }

  private async openSession(
    userType: UserType,
    user: Credentials,
    ip: string | null,
  ): Promise<SessionResult> {
    const session = await this.tokens.createSession(userType, user.record_id);
    await this.audit.record({
      actorType: userType,
      actorRecordId: user.record_id,
      action: 'login',
      ip,
    });
    return this.sessionResponse(userType, user, session);
  }

  /**
   * Second step of a professional's login: a code of the authenticator app or a recovery code,
   * after a challenge from `login`. Wrong codes are audited and limited per account.
   */
  async loginMfa(recordId: number, code: string, ip: string | null): Promise<SessionResult> {
    const user = await findCredentials('professional', { record_id: recordId });
    if (!user) throw new AppError('MFA_CHALLENGE_EXPIRED');
    const factor = await this.mfa.verify(recordId, code).catch(async (error: unknown) => {
      if (error instanceof AppError && error.code === 'INVALID_MFA_CODE') {
        await this.audit.record({
          actorType: 'professional',
          actorRecordId: recordId,
          action: 'mfa_failed',
          ip,
        });
      }
      throw error;
    });
    if (factor === 'recovery') {
      await this.audit.record({
        actorType: 'professional',
        actorRecordId: recordId,
        action: 'mfa_recovery_used',
        ip,
      });
    }
    return this.openSession('professional', user, ip);
  }

  /** Rotates the refresh token and issues a new access token. */
  async refresh(refreshToken: string): Promise<SessionResult> {
    const { userType, recordId, session } = await this.tokens.rotateSession(refreshToken);
    const user = await findCredentials(userType, { record_id: recordId });
    if (!user || user.fecha_baja) {
      await this.tokens.revokeAllSessions(userType, recordId);
      throw new AppError('UNAUTHENTICATED');
    }
    return this.sessionResponse(userType, user, session);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revokeByRefreshToken(refreshToken);
  }

  async me(auth: AuthContext): Promise<MeResponse> {
    if (auth.role === 'patient') {
      const patient = await Patient.findOne({ record_id: auth.recordId }).lean();
      if (!patient) throw new AppError('UNAUTHENTICATED');
      return {
        role: 'patient',
        profile: toPatientDto(patient),
        recordatorios_hospital: this.remindersEnabled,
      };
    }
    const [professional, numPatients] = await Promise.all([
      Professional.findOne({ record_id: auth.recordId }).select('+mfa.recovery_codes').lean(),
      Patient.countDocuments({ medico: auth.recordId }),
    ]);
    if (!professional) throw new AppError('UNAUTHENTICATED');
    return { role: 'professional', profile: toProfessionalDto(professional, numPatients) };
  }

  /** The original design asks for the current username and password before changing credentials. */
  private async verifyCurrentCredentials(
    auth: AuthContext,
    currentUsername: string,
    currentPassword: string,
  ): Promise<Credentials> {
    const user = await findCredentials(auth.role, { record_id: auth.recordId });
    const valid =
      user !== null &&
      user.username === currentUsername &&
      (await this.passwords.verify(currentPassword, user.password));
    if (!user || !valid) throw new AppError('INVALID_CREDENTIALS');
    return user;
  }

  async changeUsername(auth: AuthContext, body: ChangeUsernameRequest): Promise<void> {
    const user = await this.verifyCurrentCredentials(
      auth,
      body.currentUsername,
      body.currentPassword,
    );
    if (body.newUsername === user.username) return;
    assertUsernameAllowed(auth.role, auth.recordId, body.newUsername);
    try {
      const update = { $set: { username: body.newUsername } };
      if (auth.role === 'patient') await Patient.updateOne({ record_id: auth.recordId }, update);
      else await Professional.updateOne({ record_id: auth.recordId }, update);
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError('USERNAME_TAKEN');
      throw error;
    }
  }

  /**
   * Changes the password, clears `must_change_password`, signs out every other session and
   * voids the reset links sent by email (D-087).
   */
  async changePassword(auth: AuthContext, body: ChangePasswordRequest): Promise<void> {
    await this.verifyCurrentCredentials(auth, body.currentUsername, body.currentPassword);
    const password = await this.passwords.hash(body.newPassword);
    if (auth.role === 'patient') {
      await Patient.updateOne(
        { record_id: auth.recordId },
        { $set: { password, must_change_password: false } },
      );
    } else {
      await Professional.updateOne(
        { record_id: auth.recordId },
        { $set: { password, must_change_password: false } },
      );
    }
    await this.tokens.revokeAllSessions(auth.role, auth.recordId, auth.sessionId);
    await discardResetLinks(auth.role, auth.recordId);
  }
}
