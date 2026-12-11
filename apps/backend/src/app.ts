import compression from 'compression';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { type Env } from './config/env.js';
import { type Logger } from './config/logger.js';
import { errorHandler, notFound, requestLogger } from './middleware/observability.js';
import { corsWhitelist } from './middleware/security.js';
import { apiRouter } from './routes/index.js';
import { AuditService } from './services/audit.service.js';
import { AuthService } from './services/auth.service.js';
import { BackgroundTasks } from './services/background.js';
import { createMailer, type Mailer } from './services/mailer.js';
import { MfaService } from './services/mfa.service.js';
import { PasswordResetService } from './services/password-reset.service.js';
import { PasswordService } from './services/password.service.js';
import { PatientService } from './services/people.service.js';
import { TestService } from './services/test.service.js';
import { TokenService } from './services/token.service.js';

export interface AppDependencies {
  env: Env;
  logger: Logger;
  /** While shutting down, /api/health reports 503 so the proxy stops routing new requests. */
  isShuttingDown?: () => boolean;
  /**
   * Clock of the second-factor codes and the reset links; tests move it forward instead of
   * waiting.
   */
  clock?: () => number;
  /**
   * Where the emails go (D-087). By default the mail server of the configuration, if any; tests
   * and the E2E server keep them in memory.
   */
  mailer?: Mailer | null;
  /** Emails are sent after the response; shutting down waits for them. */
  background?: BackgroundTasks;
}

/** Builds the Express app (no listening, no DB connection: easy to test with Supertest). */
export function createApp({
  env,
  logger,
  isShuttingDown = () => false,
  clock = Date.now,
  mailer = createMailer(env),
  background = new BackgroundTasks(logger),
}: AppDependencies): Express {
  if (mailer && !env.APP_PUBLIC_URL) {
    throw new Error('APP_PUBLIC_URL is required to send emails: the links point to it');
  }
  // Test reminders by email: turned on by the hospital, and a mail server (D-090).
  const remindersEnabled = env.TEST_REMINDERS && mailer !== null;
  const tokens = new TokenService(env);
  const passwords = new PasswordService(env.BCRYPT_COST);
  const audit = new AuditService(logger);
  const mfa = new MfaService(env, clock);
  const services = {
    tokens,
    audit,
    mfa,
    passwordReset: new PasswordResetService(
      mailer,
      env.APP_PUBLIC_URL,
      passwords,
      tokens,
      audit,
      background,
      clock,
    ),
    auth: new AuthService(tokens, passwords, audit, mfa, remindersEnabled),
    patients: new PatientService(passwords, tokens),
    tests: new TestService(env.TEST_PERIOD_DAYS),
    remindersEnabled,
  };

  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(corsWhitelist(env.CORS_ORIGINS));
  app.use(compression());
  app.use(express.json({ limit: env.BODY_LIMIT }));
  // API responses carry personal data: never cache them.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', apiRouter(services, isShuttingDown));
  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
