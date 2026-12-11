import { ipKeyGenerator, rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import { AppError } from '../errors.js';
import { getAuth, getMfaLogin } from '../http/context.js';

const WINDOW_MS = 15 * 60 * 1000;

const tooMany: Parameters<typeof rateLimit>[0] = {
  windowMs: WINDOW_MS,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new AppError('TOO_MANY_REQUESTS'));
  },
};

const bodyField = (body: unknown, field: string): string => {
  if (typeof body !== 'object' || body === null) return '';
  const value: unknown = (body as Record<string, unknown>)[field];
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
};

/**
 * Brute-force protection (fix #11). Limiters are created per app instance; the in-memory store
 * is enough for a single backend process (see D-032 for multi-instance deployments).
 */
export function createRateLimiters(): {
  loginPerAccount: RateLimitRequestHandler;
  loginPerIp: RateLimitRequestHandler;
  mfaPerAccount: RateLimitRequestHandler;
  credentialChange: RateLimitRequestHandler;
  testSessions: RateLimitRequestHandler;
  passwordResetPerIp: RateLimitRequestHandler;
  passwordResetPerEmail: RateLimitRequestHandler;
  resetLinkPerIp: RateLimitRequestHandler;
} {
  return {
    /** 5 failed logins per IP + account every 15 minutes; successful logins do not count. */
    loginPerAccount: rateLimit({
      ...tooMany,
      limit: 5,
      skipSuccessfulRequests: true,
      keyGenerator: (req) =>
        `${ipKeyGenerator(req.ip ?? '')}|${bodyField(req.body, 'userType')}|${bodyField(req.body, 'username')}`,
    }),
    /** Caps password spraying across many usernames from one IP. */
    loginPerIp: rateLimit({
      ...tooMany,
      limit: 30,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
    }),
    /**
     * 5 wrong second-factor codes per professional every 15 minutes, whatever the IP or the
     * challenge: with the password alone, guessing a code stays out of reach (D-080).
     */
    mfaPerAccount: rateLimit({
      ...tooMany,
      limit: 5,
      skipSuccessfulRequests: true,
      keyGenerator: (_req, res) => `mfa:${String(getMfaLogin(res).recordId)}`,
    }),
    /**
     * 5 failed credential changes per user (the current password or a second-factor code is
     * re-checked).
     */
    credentialChange: rateLimit({
      ...tooMany,
      limit: 5,
      skipSuccessfulRequests: true,
      keyGenerator: (_req, res) => {
        const auth = getAuth(res);
        return `${auth.role}:${auth.recordId}`;
      },
    }),
    /**
     * 30 real tests started per patient and hour: plenty for a patient, and it stops a modified
     * client from drawing seeds until it gets stimuli it likes (D-085).
     */
    testSessions: rateLimit({
      ...tooMany,
      windowMs: 60 * 60 * 1000,
      limit: 30,
      keyGenerator: (_req, res) => `session:${String(getAuth(res).recordId)}`,
    }),
    /**
     * 20 requests for reset links per IP every 15 minutes: each one may send an email (D-087).
     * Enough for a hospital whose staff share one public IP.
     */
    passwordResetPerIp: rateLimit({
      ...tooMany,
      limit: 20,
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
    }),
    /**
     * 3 requests per email and role every hour, whatever the IP: nobody floods a mailbox. The key
     * is what was typed, so the limit says nothing about whether the email is in a record.
     */
    passwordResetPerEmail: rateLimit({
      ...tooMany,
      windowMs: 60 * 60 * 1000,
      limit: 3,
      keyGenerator: (req) =>
        `reset:${bodyField(req.body, 'userType')}|${bodyField(req.body, 'email')}`,
    }),
    /** 20 wrong or expired reset links per IP every 15 minutes. */
    resetLinkPerIp: rateLimit({
      ...tooMany,
      limit: 20,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
    }),
  };
}
