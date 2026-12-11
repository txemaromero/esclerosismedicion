/**
 * Server for the Playwright E2E suite. Never used in production.
 *
 * - Throw-away MongoDB (mongodb-memory-server, nothing on disk) seeded with the fictitious
 *   development data plus a few accounts reserved for E2E (see `seedE2eFixtures`).
 * - The API and the frontend DEVELOPMENT build (the only one with the voice and audio fakes) on
 *   the same origin, like nginx in production: no proxy, no CORS.
 * - Emails kept in memory, read by the specs at `GET /__e2e/mail?to=<email>` (D-087).
 *
 * Usage: npm run e2e:server   (the frontend must be built first with `npm run e2e:build`)
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { applyAuditRetention } from '../models/system.model.js';
import { MemoryMailer } from '../services/mailer.js';
import { MfaService } from '../services/mfa.service.js';
import { PasswordService } from '../services/password.service.js';
import { print } from './cli.js';
import { seedE2eFixtures } from './lib/e2e-fixtures.js';
import { seedDevData } from './lib/seed.js';

const port = Number(process.env.E2E_PORT ?? 4300);
// E2E_WWW serves another build, e.g. the production one (apps/frontend/www) to check its CSP.
const www = resolve(
  process.env.E2E_WWW ?? resolve(import.meta.dirname, '../../../frontend/www-e2e'),
);
if (!existsSync(resolve(www, 'index.html'))) {
  throw new Error(`No E2E frontend build in ${www}. Run "npm run e2e:build" first.`);
}

// mongod can take more than the default 10 s to start on a busy Windows machine.
const mongo = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
const secret = (): string => randomBytes(32).toString('base64url');
const env = loadEnv({
  NODE_ENV: 'test',
  PORT: String(port),
  MONGO_URI: mongo.getUri('esclerosismedicion-e2e'),
  JWT_ACCESS_SECRET: secret(),
  JWT_REFRESH_SECRET: secret(),
  MFA_ENCRYPTION_KEY: secret(),
  // Fast hashing: only fictitious accounts in a throw-away database.
  BCRYPT_COST: '4',
  // Retried and repeated specs take real tests again with the same patients.
  TEST_PERIOD_DAYS: '0',
  // The links in the emails, at the address the specs browse.
  APP_PUBLIC_URL: `http://localhost:${String(port)}`,
  // The record shows the reminders switch; no reminder is scheduled here (D-090).
  TEST_REMINDERS: 'true',
  LOG_LEVEL: process.env.E2E_LOG_LEVEL ?? 'warn',
});
const logger = createLogger(env);

await connectDatabase(env.MONGO_URI, logger);
await applyAuditRetention(env.AUDIT_LOG_RETENTION_DAYS);
const passwords = new PasswordService(env.BCRYPT_COST);
const mfa = new MfaService(env);
const summary = await seedDevData(passwords, mfa);
await seedE2eFixtures(passwords, mfa);

// createApp answers /api and returns 404 for anything else, so the static files go first.
const mailer = new MemoryMailer();
const web = express();
web.disable('x-powered-by');
web.get('/__e2e/mail', (req, res) => {
  res.json(mailer.sentTo(typeof req.query.to === 'string' ? req.query.to : ''));
});
web.use(express.static(www, { index: 'index.html' }));
// Client-side routes (e.g. /patient/tests) get the app shell, as `try_files` does in nginx.
web.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) {
    next();
    return;
  }
  res.sendFile(resolve(www, 'index.html'));
});
web.use(createApp({ env, logger, mailer }));

const server = web.listen(port, '127.0.0.1', () => {
  print(`E2E: http://localhost:${port} (${summary.tests} tests ficticios, BD en memoria)`);
});

const stop = (): void => {
  server.close(() => {
    void disconnectDatabase()
      .then(() => mongo.stop())
      .finally(() => process.exit(0));
  });
  server.closeAllConnections();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
