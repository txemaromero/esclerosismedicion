import { mfaLoginRequestSchema, type UserType } from '@esclerosismedicion/shared';
import { type RequestHandler } from 'express';
import { AppError, parseOrThrow } from '../errors.js';
import { getAuth, setAuth, setMfaLogin } from '../http/context.js';
import { Patient, Professional } from '../models/people.model.js';
import { type TokenService } from '../services/token.service.js';

/**
 * Requires a valid `Authorization: Bearer <access token>` whose session is still alive. The
 * caller's role and record_id come from the token.
 */
export function requireAuth(tokens: TokenService): RequestHandler {
  return async (req, res, next) => {
    const header = req.headers.authorization;
    const match = header ? /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(header) : null;
    if (!match?.[1]) throw new AppError('UNAUTHENTICATED');
    const claims = await tokens.verifyAccessToken(match[1]);
    if (!(await tokens.isSessionActive(claims.sid, claims.role, claims.rid))) {
      throw new AppError('UNAUTHENTICATED');
    }
    setAuth(res, { role: claims.role, recordId: claims.rid, sessionId: claims.sid });
    next();
  };
}

export function requireRole(role: UserType): RequestHandler {
  return (_req, res, next) => {
    if (getAuth(res).role !== role) throw new AppError('FORBIDDEN');
    next();
  };
}

/**
 * Users with a temporary password (patients just created or reset by their professional,
 * professionals created by support) can only see their profile and change their credentials
 * until they choose a new password (D-029, D-033).
 */
export const requirePasswordChanged: RequestHandler = async (_req, res, next) => {
  const { role, recordId } = getAuth(res);
  const filter = { record_id: recordId, must_change_password: true };
  const pending =
    role === 'patient' ? await Patient.exists(filter) : await Professional.exists(filter);
  if (pending) {
    throw new AppError('FORBIDDEN', [{ path: 'password', code: 'MUST_CHANGE_PASSWORD' }]);
  }
  next();
};

/**
 * Everything but the own account needs (D-029, D-080):
 * - a password chosen by the user, not a temporary one;
 * - for professionals, an active second factor. Until they set it up they can only see their
 *   profile, change their credentials and set up the second factor.
 * One query for both checks.
 */
export const requireAccountReady: RequestHandler = async (_req, res, next) => {
  const { role, recordId } = getAuth(res);
  const account =
    role === 'patient'
      ? await Patient.findOne({ record_id: recordId }).select('must_change_password').lean()
      : await Professional.findOne({ record_id: recordId })
          .select('must_change_password mfa.enabled_at')
          .lean();
  if (!account) throw new AppError('UNAUTHENTICATED');
  if (account.must_change_password) {
    throw new AppError('FORBIDDEN', [{ path: 'password', code: 'MUST_CHANGE_PASSWORD' }]);
  }
  if (role === 'professional' && !('mfa' in account && account.mfa?.enabled_at)) {
    throw new AppError('FORBIDDEN', [{ path: 'mfa', code: 'MUST_SETUP_MFA' }]);
  }
  next();
};

/**
 * Second step of a professional's login: validates the body and the challenge token, so the
 * per-account limiter that follows can count wrong codes by record_id (D-080).
 */
export function requireMfaChallenge(tokens: TokenService): RequestHandler {
  return async (req, res, next) => {
    const { mfaToken, code } = parseOrThrow(mfaLoginRequestSchema, req.body);
    setMfaLogin(res, { recordId: await tokens.verifyMfaChallenge(mfaToken), code });
    next();
  };
}
