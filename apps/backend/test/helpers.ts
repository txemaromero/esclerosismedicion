import { randomUUID } from 'node:crypto';
import {
  type CreatePatientRequest,
  type CreatePatientResponse,
  isMfaChallenge,
  type LoginResponse,
  type LoginResult,
  seededRng,
  type TestSessionResponse,
  type TestType,
  type UserType,
} from '@esclerosismedicion/shared';
import { simulateSubmission, withIssuedStimuli } from '@esclerosismedicion/shared/testing';
import { type Express } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, inject } from 'vitest';
import { createApp } from '../src/app.js';
import { type Env, loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { CSRF_HEADER, CSRF_HEADER_VALUE } from '../src/middleware/security.js';
import { Professional } from '../src/models/people.model.js';
import { BackgroundTasks } from '../src/services/background.js';
import { type Mailer, MemoryMailer } from '../src/services/mailer.js';
import { MfaService } from '../src/services/mfa.service.js';
import { PasswordService } from '../src/services/password.service.js';
import { createProfessional } from '../src/services/people.service.js';
import { base32Encode, generateTotpSecret, timeStep, totpCode } from '../src/services/totp.js';

export const TEST_ENV: Env = loadEnv({
  NODE_ENV: 'test',
  MONGO_URI: 'mongodb://127.0.0.1:27017/unused',
  JWT_ACCESS_SECRET: 'test-access-secret-0123456789-abcdefghij',
  JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789-abcdefghij',
  MFA_ENCRYPTION_KEY: 'test-mfa-encryption-key-0123456789-abcdefghij',
  BCRYPT_COST: '4',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:4200',
  // The API tests take real tests of a type again with the same patient; the periodicity tests
  // set their own period.
  TEST_PERIOD_DAYS: '0',
  APP_PUBLIC_URL: 'https://em.example.test',
});

export const passwords = new PasswordService(TEST_ENV.BCRYPT_COST);

/**
 * Clock of the second-factor codes in the test apps. Each code a test asks for moves it one
 * period (30 s) forward, so codes never repeat and nobody waits for the next one.
 */
export const testClock = {
  offsetMs: 0,
  now(): number {
    return Date.now() + testClock.offsetMs;
  },
  advance(ms: number): void {
    testClock.offsetMs += ms;
  },
};

/** Same key and clock as the test apps: reads and activates second factors directly. */
export const mfa = new MfaService(TEST_ENV, () => testClock.now());

/**
 * Emails of the test apps (D-087), kept in memory. They are sent after the response: wait for
 * `background.idle()` before reading them.
 */
export const mailbox = new MemoryMailer();
export const background = new BackgroundTasks(createLogger(TEST_ENV));

export function buildApp(
  env: Env = TEST_ENV,
  { mailer = mailbox }: { mailer?: Mailer | null } = {},
): Express {
  return createApp({
    env,
    logger: createLogger(env),
    clock: () => testClock.now(),
    mailer,
    background,
  });
}

/** Decrypted second-factor secret of a professional, read from the database. */
export async function totpSecretOf(username: string): Promise<Buffer> {
  const professional = await Professional.findOne({ username: username.trim().toLowerCase() })
    .select('+mfa.secret')
    .lean();
  const stored = professional?.mfa?.secret;
  if (!professional || !stored) throw new Error(`${username} has no second factor`);
  return mfa.decryptSecret(professional.record_id, stored);
}

/** A fresh code of `secret`: moves the clock to the next period first. */
export function nextTotp(secret: Uint8Array): string {
  testClock.advance(30_000);
  return totpCode(secret, timeStep(testClock.now()));
}

/**
 * Connects to a fresh database for this test file and builds the app. Indexes are created before
 * the tests run, so unique constraints are enforced from the first request.
 */
export function useTestApp(): { readonly app: Express } {
  let app: Express | undefined;
  beforeAll(async () => {
    await mongoose.connect(inject('mongoUri'), { dbName: `test_${randomUUID()}` });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    app = buildApp();
  });
  afterAll(async () => {
    await background.idle();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  return {
    get app(): Express {
      if (!app) throw new Error('App not ready');
      return app;
    },
  };
}

export const bearer = (token: string): [string, string] => ['Authorization', `Bearer ${token}`];
export const csrf: [string, string] = [CSRF_HEADER, CSRF_HEADER_VALUE];

let counter = 0;
/** Unique, clearly fictitious usernames. */
export const uniqueName = (prefix: string): string =>
  `${prefix}.${++counter}.${randomUUID().slice(0, 6)}`;

export interface Session {
  accessToken: string;
  /** `em_refresh=<token>`, ready for a Cookie header. */
  cookie: string;
  user: LoginResponse['user'];
}

export function refreshCookieFrom(setCookie: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const refresh = cookies.find((cookie) => cookie.startsWith('em_refresh='));
  if (!refresh) throw new Error('No refresh cookie in response');
  return refresh.split(';')[0]!;
}

/** Logs in; for a professional with a second factor, also sends a fresh code of the app. */
export async function login(
  app: Express,
  userType: UserType,
  username: string,
  password: string,
): Promise<Session> {
  let res = await request(app).post('/api/auth/login').send({ userType, username, password });
  if (res.status !== 200)
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`);
  const result = res.body as LoginResult;
  if (isMfaChallenge(result)) {
    const code = nextTotp(await totpSecretOf(username));
    res = await request(app).post('/api/auth/login/mfa').send({ mfaToken: result.mfaToken, code });
    if (res.status !== 200)
      throw new Error(`Second factor failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const body = res.body as LoginResponse;
  return {
    accessToken: body.accessToken,
    cookie: refreshCookieFrom(res.headers['set-cookie']),
    user: body.user,
  };
}

export interface ProfessionalFixture {
  recordId: number;
  username: string;
  password: string;
  session: Session;
}

/**
 * A professional ready to work: own password and an active second factor (a random secret),
 * unless `withMfa` is false.
 */
export async function newProfessional(
  app: Express,
  { withMfa = true }: { withMfa?: boolean } = {},
): Promise<ProfessionalFixture> {
  const username = uniqueName('prof');
  const password = 'Profesional#1';
  const created = await createProfessional(
    { username, password, nombre: 'Profesional', apellidos: 'Ficticio Prueba' },
    passwords,
    { mustChangePassword: false },
  );
  if (withMfa) await mfa.activateKnownSecret(created.record_id, base32Encode(generateTotpSecret()));
  return {
    recordId: created.record_id,
    username,
    password,
    session: await login(app, 'professional', username, password),
  };
}

export const PATIENT_BODY: CreatePatientRequest = {
  nombre: 'Paciente',
  apellidos: 'Ficticio Prueba',
  sexo: 'Mujer',
  nacimiento: '1980-05-17',
  EDSS: 3.5,
  email: 'paciente.ficticio@example.test',
  telefono: '+34 600 000 000',
  otros_sintomas: 'Fatiga (dato ficticio)',
  password: 'Temporal#1',
};

export async function createPatient(
  app: Express,
  professional: ProfessionalFixture,
  overrides: Partial<CreatePatientRequest> = {},
): Promise<CreatePatientResponse> {
  const res = await request(app)
    .post('/api/patients')
    .set(...bearer(professional.session.accessToken))
    .send({ ...PATIENT_BODY, ...overrides });
  if (res.status !== 201)
    throw new Error(`Create patient failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as CreatePatientResponse;
}

export interface PatientFixture {
  recordId: number;
  username: string;
  password: string;
  session: Session;
}

/** A patient who already replaced the temporary password, so every patient route is open. */
export async function newActivePatient(
  app: Express,
  professional: ProfessionalFixture,
  overrides: Partial<CreatePatientRequest> = {},
): Promise<PatientFixture> {
  const { patient, credentials } = await createPatient(app, professional, overrides);
  const first = await login(app, 'patient', credentials.username, credentials.password);
  const password = 'Definitiva#2';
  const res = await request(app)
    .patch('/api/me/password')
    .set(...bearer(first.accessToken))
    .send({
      currentUsername: credentials.username,
      currentPassword: credentials.password,
      newPassword: password,
      newPasswordRepeat: password,
    });
  if (res.status !== 204) throw new Error(`Password change failed: ${res.status}`);
  return {
    recordId: patient.record_id,
    username: credentials.username,
    password,
    session: await login(app, 'patient', credentials.username, password),
  };
}

/** Starts a real test session (D-085) as the patient of `token`. */
export async function startTestSession(
  app: Express,
  token: string,
  type: TestType,
): Promise<TestSessionResponse> {
  const res = await request(app)
    .post('/api/me/test-sessions')
    .set(...bearer(token))
    .send({ type });
  if (res.status !== 201)
    throw new Error(`Test session failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as TestSessionResponse;
}

export const sendTestResult = (app: Express, token: string, sessionId: string, body: unknown) =>
  request(app)
    .post(`/api/me/test-sessions/${sessionId}/result`)
    .set(...bearer(token))
    .send(body as object);

/**
 * Saves a real test as the app does: starts a session and sends `submission` (a simulated one
 * by default) with the stimuli of that session. `asIs` sends the body untouched, e.g. to check
 * that a malformed one is rejected.
 */
export async function submitRealTest(
  app: Express,
  token: string,
  type: TestType,
  submission?: unknown,
  { asIs = false }: { asIs?: boolean } = {},
): Promise<request.Response> {
  const session = await startTestSession(app, token, type);
  const body = submission ?? simulateSubmission(type, seededRng(session.seed));
  return sendTestResult(
    app,
    token,
    session.id,
    asIs ? body : withIssuedStimuli(type, session.seed, body as never),
  );
}
