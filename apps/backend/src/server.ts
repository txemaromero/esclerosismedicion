import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { applyAuditRetention } from './models/system.model.js';
import { AuditService } from './services/audit.service.js';
import { BackgroundTasks } from './services/background.js';
import { createMailer } from './services/mailer.js';
import { ReminderService } from './services/reminder.service.js';

const env = loadEnv();
const logger = createLogger(env);

let shuttingDown = false;

await connectDatabase(env.MONGO_URI, logger);
await applyAuditRetention(env.AUDIT_LOG_RETENTION_DAYS);

const background = new BackgroundTasks(logger);
const mailer = createMailer(env);
const app = createApp({ env, logger, background, mailer, isShuttingDown: () => shuttingDown });

// Test reminders by email (D-090): only if the hospital turns them on and has a mail server.
let stopReminders = (): void => undefined;
if (env.TEST_REMINDERS && mailer) {
  const reminders = new ReminderService(
    mailer,
    env.APP_PUBLIC_URL,
    env.TEST_PERIOD_DAYS,
    new AuditService(logger),
  );
  stopReminders = reminders.schedule(background, logger);
} else if (env.TEST_REMINDERS) {
  logger.warn('TEST_REMINDERS is on, but without SMTP_HOST no reminder can be sent');
}
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API listening');
});

/**
 * Graceful shutdown (pm2 reload / docker stop): stop accepting connections, let in-flight
 * requests and emails finish, close the database, exit. Health reports 503 meanwhile.
 */
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  stopReminders();
  logger.info({ signal }, 'Shutting down');
  const forceExit = setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  forceExit.unref();
  server.close(() => {
    // Emails in progress (D-087) still need the database; the timeout above caps the wait.
    background
      .idle()
      .then(() => disconnectDatabase())
      .then(() => {
        logger.info('Shutdown complete');
        process.exit(0);
      })
      .catch((error: unknown) => {
        logger.error({ err: error }, 'Error while closing the database');
        process.exit(1);
      });
  });
  server.closeIdleConnections();
}

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});
