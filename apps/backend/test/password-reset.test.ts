import {
  isMfaChallenge,
  isPasswordValid,
  type LoginResult,
  type PasswordResetLinkResponse,
  type PasswordResetStatusResponse,
  type UserType,
} from '@esclerosismedicion/shared';
import { type Express } from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Patient, Professional } from '../src/models/people.model.js';
import { AuditLog, PasswordReset } from '../src/models/system.model.js';
import { mailErrorSummary } from '../src/services/mailer.js';
import { resetProfessionalPassword } from '../src/services/people.service.js';
import { TokenService } from '../src/services/token.service.js';
import {
  background,
  bearer,
  buildApp,
  login,
  mailbox,
  newActivePatient,
  newProfessional,
  passwords,
  type ProfessionalFixture,
  TEST_ENV,
  testClock,
  uniqueName,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

let pro: ProfessionalFixture;
beforeAll(async () => {
  pro = await newProfessional(ctx.app);
});

const errorCode = (body: unknown): string => (body as { error: { code: string } }).error.code;
const uniqueEmail = (): string => `${uniqueName('correo')}@example.test`;
const NEW_PASSWORD = 'Recuperada#1';

const askForLinks = (app: Express, userType: UserType, email: string) =>
  request(app).post('/api/auth/password-reset').send({ userType, email });

/**
 * Asks for the links and returns the emails it sent to `email`: they leave after the answer, and
 * the notices of earlier password changes are left out.
 */
async function linksEmail(app: Express, userType: UserType, email: string) {
  await background.idle();
  const before = mailbox.sentTo(email).length;
  const res = await askForLinks(app, userType, email);
  expect(res.status).toBe(202);
  await background.idle();
  return mailbox.sentTo(email).slice(before);
}

/** Tokens of the links in an email, in order. */
const tokensIn = (text: string): string[] =>
  [...text.matchAll(/^https:\/\/em\.example\.test\/reset-password#([\w-]+)$/gm)].map(
    ([, token = '']) => token,
  );

async function linkFor(userType: UserType, email: string): Promise<string> {
  const [message] = await linksEmail(ctx.app, userType, email);
  const [token] = tokensIn(message?.text ?? '');
  if (!token) throw new Error('No link in the email');
  return token;
}

const check = (token: string) =>
  request(ctx.app).post('/api/auth/password-reset/check').send({ token });

const confirm = (token: string, newPassword = NEW_PASSWORD, app = ctx.app) =>
  request(app)
    .post('/api/auth/password-reset/confirm')
    .send({ token, newPassword, newPasswordRepeat: newPassword });

describe('password reset by email (D-087)', () => {
  it('is offered only with a mail server', async () => {
    const res = await request(ctx.app).get('/api/auth/password-reset');
    expect(res.status).toBe(200);
    expect(res.body as PasswordResetStatusResponse).toEqual({ enabled: true, linkTtlMinutes: 60 });

    const withoutMail = buildApp(undefined, { mailer: null });
    const status = await request(withoutMail).get('/api/auth/password-reset');
    expect((status.body as PasswordResetStatusResponse).enabled).toBe(false);
    for (const [path, body] of [
      ['', { userType: 'patient', email: 'nadie@example.test' }],
      ['/check', { token: 'A'.repeat(43) }],
      ['/confirm', { token: 'A'.repeat(43), newPassword: 'x', newPasswordRepeat: 'x' }],
    ] as const) {
      const res = await request(withoutMail).post(`/api/auth/password-reset${path}`).send(body);
      expect(res.status).toBe(404);
      expect(errorCode(res.body)).toBe('PASSWORD_RESET_DISABLED');
    }
  });

  it('sends the username and a single-use link to the email of the record', async () => {
    const email = uniqueEmail();
    const patient = await newActivePatient(ctx.app, pro, { email });

    const [message, ...others] = await linksEmail(ctx.app, 'patient', ` ${email.toUpperCase()} `);
    expect(others).toHaveLength(0);
    expect(message?.subject).toBe('Recuperar el acceso a tu cuenta');
    expect(message?.text).toContain(`Usuario: ${patient.username}`);
    expect(message?.text).toContain('caduca en 60 minutos');
    // Neutral text: nothing about the app, the illness or the person.
    expect(message?.text).not.toMatch(/esclerosis|paciente|Ficticio/i);
    const [token] = tokensIn(message?.text ?? '');
    expect(token).toMatch(/^[\w-]{43}$/);

    const checked = await check(token!);
    expect(checked.status).toBe(200);
    expect(checked.body as PasswordResetLinkResponse).toEqual({
      userType: 'patient',
      username: patient.username,
    });

    expect((await confirm(token!)).status).toBe(204);
    await background.idle();

    // The new password works, the old one and the open sessions do not.
    const session = await login(ctx.app, 'patient', patient.username, NEW_PASSWORD);
    expect(session.user.must_change_password).toBe(false);
    const old = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'patient', username: patient.username, password: patient.password });
    expect(old.status).toBe(401);
    const stale = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(patient.session.accessToken));
    expect(stale.status).toBe(401);

    // Single use.
    for (const res of [await check(token!), await confirm(token!, 'Otra#clave1')]) {
      expect(res.status).toBe(400);
      expect(errorCode(res.body)).toBe('RESET_LINK_INVALID');
    }

    // The owner hears about the change.
    const notice = mailbox.sentTo(email).at(-1);
    expect(notice?.subject).toBe('Se ha cambiado tu contraseña');
    expect(notice?.text).toContain(patient.username);

    const actions = await AuditLog.find({ targetType: 'patient', targetRecordId: patient.recordId })
      .sort({ at: 1 })
      .lean();
    expect(actions.map((entry) => [entry.action, entry.actorType])).toEqual(
      expect.arrayContaining([
        ['password_reset_requested', 'anonymous'],
        ['password_reset', 'patient'],
      ]),
    );
    expect(JSON.stringify(actions)).not.toContain(email);
  });

  it('answers the same when the email is in no record of that role', async () => {
    const proEmail = uniqueEmail();
    await Professional.updateOne({ record_id: pro.recordId }, { $set: { email: proEmail } });
    const before = await PasswordReset.countDocuments();

    for (const [userType, email] of [
      ['patient', uniqueEmail()],
      ['patient', proEmail],
    ] as const) {
      expect(await linksEmail(ctx.app, userType, email)).toHaveLength(0);
    }
    expect(await PasswordReset.countDocuments()).toBe(before);
  });

  it('lists every account of the role with that email, each with its own link', async () => {
    const email = uniqueEmail();
    const first = await newActivePatient(ctx.app, pro, { email });
    const second = await newActivePatient(ctx.app, pro, { email });

    const [message] = await linksEmail(ctx.app, 'patient', email);
    expect(message?.text).toContain('las cuentas asociadas');
    const tokens = tokensIn(message?.text ?? '');
    expect(tokens).toHaveLength(2);
    const usernames = await Promise.all(
      tokens.map(
        async (token) => ((await check(token)).body as PasswordResetLinkResponse).username,
      ),
    );
    expect(usernames).toEqual([first.username, second.username]);
  });

  it('replaces the previous link when asked again, and links expire', async () => {
    const email = uniqueEmail();
    await newActivePatient(ctx.app, pro, { email });
    const firstToken = await linkFor('patient', email);
    const secondToken = await linkFor('patient', email);
    expect((await check(firstToken)).status).toBe(400);
    expect((await check(secondToken)).status).toBe(200);

    testClock.advance(60 * 60_000 + 1_000);
    const expired = await check(secondToken);
    expect(expired.status).toBe(400);
    expect(errorCode(expired.body)).toBe('RESET_LINK_INVALID');
  });

  it('checks the new password before using the link', async () => {
    const email = uniqueEmail();
    await newActivePatient(ctx.app, pro, { email });
    const token = await linkFor('patient', email);

    const weak = await confirm(token, 'corta');
    expect(weak.status).toBe(400);
    expect(errorCode(weak.body)).toBe('VALIDATION_ERROR');
    const mismatch = await request(ctx.app)
      .post('/api/auth/password-reset/confirm')
      .send({ token, newPassword: NEW_PASSWORD, newPasswordRepeat: 'Distinta#1' });
    expect(mismatch.status).toBe(400);
    expect((await check(token)).status).toBe(200);

    const unknown = await check('B'.repeat(43));
    expect(errorCode(unknown.body)).toBe('RESET_LINK_INVALID');
  });

  it('leaves the second factor of a professional as it was', async () => {
    const email = uniqueEmail();
    const professional = await newProfessional(ctx.app);
    await Professional.updateOne(
      { record_id: professional.recordId },
      { $set: { email, must_change_password: true } },
    );
    expect(await linksEmail(ctx.app, 'patient', email)).toHaveLength(0);
    const token = await linkFor('professional', email);
    expect(((await check(token)).body as PasswordResetLinkResponse).userType).toBe('professional');
    expect((await confirm(token)).status).toBe(204);

    const res = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'professional', username: professional.username, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(isMfaChallenge(res.body as LoginResult)).toBe(true);
    const stored = await Professional.findOne({ record_id: professional.recordId }).lean();
    expect(stored?.must_change_password).toBe(false);
  });

  it('a password changed in the profile voids the links and sends a notice', async () => {
    const email = uniqueEmail();
    const patient = await newActivePatient(ctx.app, pro, { email });
    const token = await linkFor('patient', email);
    const res = await request(ctx.app)
      .patch('/api/me/password')
      .set(...bearer(patient.session.accessToken))
      .send({
        currentUsername: patient.username,
        currentPassword: patient.password,
        newPassword: 'Cambiada#3',
        newPasswordRepeat: 'Cambiada#3',
      });
    expect(res.status).toBe(204);
    await background.idle();
    expect((await check(token)).status).toBe(400);
    expect(mailbox.sentTo(email).at(-1)?.subject).toBe('Se ha cambiado tu contraseña');
  });

  it('a credentials reset by the professional voids the links and tells the patient', async () => {
    const email = uniqueEmail();
    const patient = await newActivePatient(ctx.app, pro, { email });
    const token = await linkFor('patient', email);
    const res = await request(ctx.app)
      .put(`/api/patients/${String(patient.recordId)}`)
      .set(...bearer(pro.session.accessToken))
      .send({ password: 'Temporal#9' });
    expect(res.status).toBe(200);
    await background.idle();
    expect((await check(token)).status).toBe(400);
    const notice = mailbox.sentTo(email).at(-1);
    expect(notice?.text).toContain('o te la ha cambiado tu profesional sanitario');

    // Other changes of the record send nothing.
    const sent = mailbox.sentTo(email).length;
    await request(ctx.app)
      .put(`/api/patients/${String(patient.recordId)}`)
      .set(...bearer(pro.session.accessToken))
      .send({ EDSS: 4 });
    await background.idle();
    expect(mailbox.sentTo(email)).toHaveLength(sent);
  });

  it('limits the requests per email and per IP', async () => {
    const app = buildApp();
    const email = uniqueEmail();
    for (let i = 0; i < 3; i++) expect((await askForLinks(app, 'patient', email)).status).toBe(202);
    const perEmail = await askForLinks(app, 'patient', email.toUpperCase());
    expect(perEmail.status).toBe(429);
    expect(errorCode(perEmail.body)).toBe('TOO_MANY_REQUESTS');

    for (let i = 0; i < 16; i++) await askForLinks(app, 'patient', uniqueEmail());
    expect((await askForLinks(app, 'patient', uniqueEmail())).status).toBe(429);
    await background.idle();
  });

  it('answers 202 even if the mail server fails, and never logs the address', async () => {
    const email = uniqueEmail();
    await Patient.create({
      record_id: 990_001,
      username: uniqueName('sin.correo'),
      password: 'x',
      fecha_app: new Date(),
      nombre: 'Paciente',
      apellidos: 'Ficticio Prueba',
      sexo: 'Mujer',
      nacimiento: new Date('1980-01-01'),
      EDSS: 2,
      email,
      med_responsable: 'Profesional Ficticio',
      medico: pro.recordId,
      must_change_password: false,
    });
    const failure = Object.assign(new Error(`550 5.1.1 <${email}>: Recipient address rejected`), {
      code: 'EENVELOPE',
      responseCode: 550,
    });
    const app = buildApp(undefined, { mailer: { send: () => Promise.reject(failure) } });
    expect((await askForLinks(app, 'patient', email)).status).toBe(202);
    await background.idle();
    expect(JSON.stringify(mailErrorSummary(failure))).not.toContain(email);
  });
});

describe('reset-password script (D-087)', () => {
  const tokens = new TokenService(TEST_ENV);

  it('gives a professional a temporary password and keeps the second factor', async () => {
    const professional = await newProfessional(ctx.app);
    const reset = await resetProfessionalPassword(
      ` ${professional.username.toUpperCase()} `,
      passwords,
      tokens,
    );
    expect(reset?.recordId).toBe(professional.recordId);
    expect(isPasswordValid(reset?.password ?? '')).toBe(true);

    const stale = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(professional.session.accessToken));
    expect(stale.status).toBe(401);
    const first = await request(ctx.app).post('/api/auth/login').send({
      userType: 'professional',
      username: professional.username,
      password: reset?.password,
    });
    expect(isMfaChallenge(first.body as LoginResult)).toBe(true);
    const session = await login(
      ctx.app,
      'professional',
      professional.username,
      reset?.password ?? '',
    );
    expect(session.user.must_change_password).toBe(true);
  });

  it('finds nobody with an unknown username', async () => {
    expect(await resetProfessionalPassword('nadie.ficticio', passwords, tokens)).toBeNull();
  });
});
