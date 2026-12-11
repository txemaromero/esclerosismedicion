import { type Request, type Response } from 'express';
import { AppError } from '../errors.js';
import { type AuthContext } from '../services/auth.service.js';

/** Typed access to `res.locals.auth`, set by `requireAuth`. */
export function setAuth(res: Response, auth: AuthContext): void {
  res.locals.auth = auth;
}

export function getAuth(res: Response): AuthContext {
  const auth: unknown = res.locals.auth;
  if (typeof auth !== 'object' || auth === null) throw new AppError('UNAUTHENTICATED');
  return auth as AuthContext;
}

/** Second login step of a professional, set by `requireMfaChallenge`. */
export interface MfaLogin {
  recordId: number;
  code: string;
}

export function setMfaLogin(res: Response, login: MfaLogin): void {
  res.locals.mfaLogin = login;
}

export function getMfaLogin(res: Response): MfaLogin {
  const login: unknown = res.locals.mfaLogin;
  if (typeof login !== 'object' || login === null) throw new AppError('MFA_CHALLENGE_EXPIRED');
  return login as MfaLogin;
}

/** Client IP as seen through the trusted proxies (`trust proxy`). */
export function clientIp(req: Request): string | null {
  return req.ip ?? null;
}

/** Route parameters are always strings in Express 5. */
export function param(req: Request, name: string): string {
  const value: unknown = req.params[name];
  return typeof value === 'string' ? value : '';
}

export const REFRESH_COOKIE = 'em_refresh';
export const REFRESH_COOKIE_PATH = '/api/auth';

/**
 * The refresh token lives in an httpOnly, Secure, SameSite=Strict cookie scoped to /api/auth,
 * so scripts cannot read it and it only travels to the auth endpoints.
 */
export function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
  });
}

/** Minimal cookie reader (one cookie needed; avoids a dependency). */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}
