import { pino, type Logger } from 'pino';
import { type Env } from './env.js';

/**
 * Structured logger. Logs must never contain personal or clinical data: request logs carry the
 * route pattern (not the URL, which may hold ids or search terms), the status and the duration.
 * The redaction list is a safety net in case a header or credential slips into a log call.
 */
export function createLogger(env: Pick<Env, 'LOG_LEVEL' | 'NODE_ENV'>): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { service: 'esclerosismedicion-api' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'password',
        '*.password',
        'authorization',
        '*.authorization',
        'cookie',
        '*.cookie',
        'headers',
        '*.headers',
        'body',
        '*.body',
      ],
      censor: '[redacted]',
    },
  });
}

export type { Logger };
