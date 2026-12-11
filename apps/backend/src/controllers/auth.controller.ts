import {
  changePasswordRequestSchema,
  changeUsernameRequestSchema,
  loginRequestSchema,
} from '@esclerosismedicion/shared';
import { type RequestHandler, type Response } from 'express';
import { AppError, parseOrThrow } from '../errors.js';
import {
  clearRefreshCookie,
  clientIp,
  getAuth,
  getMfaLogin,
  readCookie,
  REFRESH_COOKIE,
  setRefreshCookie,
} from '../http/context.js';
import { type AuditService } from '../services/audit.service.js';
import { type AuthService, type SessionResult } from '../services/auth.service.js';
import { type PasswordResetService } from '../services/password-reset.service.js';

function sendSession(res: Response, { response, session }: SessionResult): void {
  setRefreshCookie(res, session.refreshToken, session.expiresAt);
  res.json(response);
}

export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  /** A session, or the challenge of a professional with a second factor (no cookie yet). */
  login: RequestHandler = async (req, res) => {
    const body = parseOrThrow(loginRequestSchema, req.body);
    const outcome = await this.auth.login(body, clientIp(req));
    if ('challenge' in outcome) res.json(outcome.challenge);
    else sendSession(res, outcome);
  };

  /** Body and challenge already checked by `requireMfaChallenge`. */
  loginMfa: RequestHandler = async (req, res) => {
    const { recordId, code } = getMfaLogin(res);
    sendSession(res, await this.auth.loginMfa(recordId, code, clientIp(req)));
  };

  refresh: RequestHandler = async (req, res) => {
    const token = readCookie(req, REFRESH_COOKIE);
    if (!token) throw new AppError('UNAUTHENTICATED');
    try {
      sendSession(res, await this.auth.refresh(token));
    } catch (error) {
      clearRefreshCookie(res);
      throw error;
    }
  };

  logout: RequestHandler = async (req, res) => {
    const token = readCookie(req, REFRESH_COOKIE);
    if (token) await this.auth.logout(token);
    clearRefreshCookie(res);
    res.status(204).end();
  };

  me: RequestHandler = async (_req, res) => {
    res.json(await this.auth.me(getAuth(res)));
  };

  changeUsername: RequestHandler = async (req, res) => {
    const auth = getAuth(res);
    await this.auth.changeUsername(auth, parseOrThrow(changeUsernameRequestSchema, req.body));
    await this.audit.record({
      actorType: auth.role,
      actorRecordId: auth.recordId,
      action: 'username_changed',
      targetType: auth.role,
      targetRecordId: auth.recordId,
      ip: clientIp(req),
    });
    res.status(204).end();
  };

  changePassword: RequestHandler = async (req, res) => {
    const auth = getAuth(res);
    await this.auth.changePassword(auth, parseOrThrow(changePasswordRequestSchema, req.body));
    await this.audit.record({
      actorType: auth.role,
      actorRecordId: auth.recordId,
      action: 'password_changed',
      targetType: auth.role,
      targetRecordId: auth.recordId,
      ip: clientIp(req),
    });
    this.passwordReset.notifyPasswordChanged(auth.role, auth.recordId);
    res.status(204).end();
  };
}
