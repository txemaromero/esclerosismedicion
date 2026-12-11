import { type ErrorRequestHandler, type RequestHandler } from 'express';
import { type Logger } from '../config/logger.js';
import { AppError } from '../errors.js';

/**
 * One structured line per request: method, route PATTERN (e.g. /api/patients/:recordId — never
 * the real URL, which may contain ids or search terms), status and duration. No personal data.
 */
export function requestLogger(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const routePath: unknown = (req.route as { path?: unknown } | undefined)?.path;
      // On errors Express has already left the router, so use the mount path seen on entry.
      const base = typeof res.locals.routeBase === 'string' ? res.locals.routeBase : req.baseUrl;
      const route = typeof routePath === 'string' ? `${base}${routePath}` : 'unmatched';
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logger[level](
        { method: req.method, route, status: res.statusCode, durationMs: Math.round(durationMs) },
        'request',
      );
    });
    next();
  };
}

export const notFound: RequestHandler = () => {
  throw new AppError('NOT_FOUND');
};

interface HttpError {
  type?: unknown;
  status?: unknown;
}

/** Maps every error to `{error: {code, message}}`. Unexpected errors are logged, not exposed. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    let appError: AppError;
    if (error instanceof AppError) {
      appError = error;
    } else {
      const httpError = (typeof error === 'object' && error !== null ? error : {}) as HttpError;
      if (httpError.type === 'entity.too.large') {
        appError = new AppError('PAYLOAD_TOO_LARGE');
      } else if (httpError.type === 'entity.parse.failed') {
        appError = new AppError('VALIDATION_ERROR', [{ path: '', code: 'INVALID_JSON' }]);
      } else {
        logger.error({ err: error }, 'Unhandled error');
        appError = new AppError('INTERNAL_ERROR');
      }
    }
    res.status(appError.status).json(appError.toBody());
  };
}
