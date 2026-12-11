import { type RequestHandler } from 'express';
import { AppError } from '../errors.js';

/**
 * CORS by whitelist. In production frontend and API share the origin (nginx proxies /api), so
 * the list is normally empty and no cross-origin access is granted. Requests from origins not
 * listed get no CORS headers, so browsers block them.
 */
export function corsWhitelist(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowed.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.vary('Origin');
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type, X-Requested-With',
        );
        res.setHeader('Access-Control-Max-Age', '600');
        res.status(204).end();
        return;
      }
    }
    next();
  };
}

export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'esclerosismedicion';

/**
 * Endpoints authenticated by cookie (refresh, logout) also require a custom header. Besides the
 * SameSite=Strict cookie, this forces a CORS preflight for any cross-site attempt.
 */
export const requireCsrfHeader: RequestHandler = (req, _res, next) => {
  if (req.headers[CSRF_HEADER] !== CSRF_HEADER_VALUE) throw new AppError('FORBIDDEN');
  next();
};
