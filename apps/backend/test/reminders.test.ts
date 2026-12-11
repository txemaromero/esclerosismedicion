import {
  type MeResponse,
  type PatientDto,
  type PatientSummaryResponse,
} from '@esclerosismedicion/shared';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLogger } from '../src/config/logger.js';
import { Patient } from '../src/models/people.model.js';
import { AuditLog } from '../src/models/system.model.js';
import { AuditService } from '../src/services/audit.service.js';
import { type Mailer } from '../src/services/mailer.js';
import { REMINDER_DEFAULTS, ReminderService } from '../src/services/reminder.service.js';
import {
  bearer,
  buildApp,
  mailbox,
  newActivePatient,
  newProfessional,
  type PatientFixture,
  type ProfessionalFixture,
  submitRealTest,
  TEST_ENV,
  uniqueName,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

let pro: ProfessionalFixture;
beforeAll(async () => {
  pro = await newProfessional(ctx.app);
});

const audit = new AuditService(createLogger(TEST_ENV));
const SUBJECT = 'Ya puedes volver a hacer tus tests';
const DAY = 86_400_000;

/** Reminders at any hour, with a hospital period of `defaultDays`. */
const reminders = (defaultDays = 30, mailer: Mailer = mailbox) =>
  new ReminderService(mailer, 'https://em.example.test', defaultDays, audit, {
    ...REMINDER_DEFAULTS,
    fromHour: 0,
    untilHour: 24,
  });

const daysFromNow = (days: number): Date => new Date(Date.now() + days * DAY);
const remindersTo = (email: string) =>
  mailbox.sentTo(email).filter((message) => message.subject === SUBJECT);

async function patientWithEmail(): Promise<PatientFixture & { email: string }> {
  const email = `${uniqueName('aviso')}@example.test`;
  return { ...(await newActivePatient(ctx.app, pro, { email })), email };
}

const update = (patient: PatientFixture, body: object) =>
  request(ctx.app)
    .put(`/api/patients/${String(patient.recordId)}`)
    .set(...bearer(pro.session.accessToken))
    .send(body);

describe('test reminders by email (D-090)', () => {
  it('reminds once when a test the patient took is due again', async () => {
    const patient = await patientWithEmail();
    for (const type of ['jlo', 'sdmt'] as const) {
      expect((await submitRealTest(ctx.app, patient.session.accessToken, type)).status).toBe(201);
    }
    const service = reminders(30);

    await service.run(daysFromNow(10));
    expect(remindersTo(patient.email)).toHaveLength(0);
    await service.run(daysFromNow(31));
    const [message] = remindersTo(patient.email);
    expect(message?.text).toContain(`«${patient.username}»`);
    expect(message?.text).toContain('https://em.example.test/login/patient');
    // Neutral: no test, app or illness named.
    expect(message?.text).not.toMatch(/JLO|SDMT|esclerosis/i);

    // Both tests became due at once, and nothing new since: one email.
    await service.run(daysFromNow(32));
    await service.run(daysFromNow(90));
    expect(remindersTo(patient.email)).toHaveLength(1);
    expect(
      await AuditLog.countDocuments({
        action: 'test_reminder_sent',
        targetRecordId: patient.recordId,
      }),
    ).toBe(1);

    const record = await request(ctx.app)
      .get(`/api/patients/${String(patient.recordId)}`)
      .set(...bearer(pro.session.accessToken));
    expect((record.body as PatientDto).recordatorio_enviado).not.toBeNull();
  });

  it('at most one a week, and again when another test becomes due', async () => {
    const patient = await patientWithEmail();
    await update(patient, { periodicidad: { sdmt: 33 } });
    for (const type of ['jlo', 'sdmt'] as const) {
      await submitRealTest(ctx.app, patient.session.accessToken, type);
    }
    const service = reminders(30);
    await service.run(daysFromNow(31)); // the JLO
    await service.run(daysFromNow(34)); // the SDMT, too soon after the first
    expect(remindersTo(patient.email)).toHaveLength(1);
    await service.run(daysFromNow(38));
    expect(remindersTo(patient.email)).toHaveLength(2);
  });

  it('nothing for patients with reminders off, discharged, without email or tests', async () => {
    const off = await patientWithEmail();
    const discharged = await patientWithEmail();
    const noEmail = await patientWithEmail();
    const noTests = await patientWithEmail();
    for (const patient of [off, discharged, noEmail]) {
      await submitRealTest(ctx.app, patient.session.accessToken, 'jlo');
    }
    expect(((await update(off, { recordatorios: false })).body as PatientDto).recordatorios).toBe(
      false,
    );
    await request(ctx.app)
      .post(`/api/patients/${String(discharged.recordId)}/deactivate`)
      .set(...bearer(pro.session.accessToken));
    await Patient.updateOne({ record_id: noEmail.recordId }, { $set: { email: null } });

    await reminders(30).run(daysFromNow(400));
    for (const patient of [off, discharged, noEmail, noTests]) {
      expect(remindersTo(patient.email)).toHaveLength(0);
    }
    const stored = await Patient.findOne({ record_id: noEmail.recordId }).lean();
    expect(stored?.recordatorio_enviado ?? null).toBeNull();
  });

  it('nothing for tests without a period', async () => {
    const patient = await patientWithEmail();
    await submitRealTest(ctx.app, patient.session.accessToken, 'jlo');
    await reminders(0).run(daysFromNow(400));
    expect(remindersTo(patient.email)).toHaveLength(0);
  });

  it('only in daytime, Spanish time', async () => {
    const patient = await patientWithEmail();
    await submitRealTest(ctx.app, patient.session.accessToken, 'jlo');
    const service = new ReminderService(mailbox, 'https://em.example.test', 30, audit);
    const day = daysFromNow(31);
    const at = (utcHour: number) =>
      new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), utcHour));
    await service.run(at(2)); // 03:00 or 04:00 in Madrid
    expect(remindersTo(patient.email)).toHaveLength(0);
    await service.run(at(11)); // 12:00 or 13:00 in Madrid
    expect(remindersTo(patient.email)).toHaveLength(1);
  });

  it('a reminder that could not be sent is tried again at the next run', async () => {
    const patient = await patientWithEmail();
    await submitRealTest(ctx.app, patient.session.accessToken, 'jlo');
    const failing: Mailer = { send: () => Promise.reject(new Error('mail server down')) };
    const failed = await reminders(30, failing).run(daysFromNow(31));
    expect(failed.failed).toBeGreaterThanOrEqual(1);
    const stored = await Patient.findOne({ record_id: patient.recordId }).lean();
    expect(stored?.recordatorio_enviado ?? null).toBeNull();

    await reminders(30).run(daysFromNow(31));
    expect(remindersTo(patient.email)).toHaveLength(1);
  });

  it('the professional sees whether the hospital sends reminders', async () => {
    const patient = await patientWithEmail();
    const summary = async (app = ctx.app) =>
      (
        await request(app)
          .get(`/api/patients/${String(patient.recordId)}/summary`)
          .set(...bearer(pro.session.accessToken))
      ).body as PatientSummaryResponse;
    expect((await summary()).recordatorios_hospital).toBe(false);
    const withReminders = { ...TEST_ENV, TEST_REMINDERS: true };
    expect((await summary(buildApp(withReminders))).recordatorios_hospital).toBe(true);
    expect((await summary(buildApp(withReminders, { mailer: null }))).recordatorios_hospital).toBe(
      false,
    );
  });

  it('the patient turns their own reminders off and on from the profile (D-092)', async () => {
    const patient = await patientWithEmail();
    const app = buildApp({ ...TEST_ENV, TEST_REMINDERS: true });
    const token = patient.session.accessToken;
    const me = async (on = app) =>
      (
        await request(on)
          .get('/api/me')
          .set(...bearer(token))
      ).body as MeResponse & {
        role: 'patient';
      };
    const set = (body: object, as = token) =>
      request(app)
        .patch('/api/me/reminders')
        .set(...bearer(as))
        .send(body);

    expect(await me()).toMatchObject({
      recordatorios_hospital: true,
      profile: { recordatorios: true },
    });
    expect((await me(ctx.app)).recordatorios_hospital).toBe(false);

    expect((await set({ recordatorios: false })).status).toBe(204);
    expect((await me()).profile.recordatorios).toBe(false);
    const record = await request(ctx.app)
      .get(`/api/patients/${String(patient.recordId)}`)
      .set(...bearer(pro.session.accessToken));
    expect((record.body as PatientDto).recordatorios).toBe(false);

    // No reminder while they are off.
    await submitRealTest(ctx.app, token, 'jlo');
    await reminders(30).run(daysFromNow(31));
    expect(remindersTo(patient.email)).toHaveLength(0);

    expect((await set({ recordatorios: true })).status).toBe(204);
    await reminders(30).run(daysFromNow(31));
    expect(remindersTo(patient.email)).toHaveLength(1);
    expect(remindersTo(patient.email)[0]?.text).toContain('«Mi perfil»');
    expect(
      await AuditLog.countDocuments({
        action: 'reminders_changed',
        actorType: 'patient',
        targetRecordId: patient.recordId,
      }),
    ).toBe(2);

    expect((await set({ recordatorios: 'no' })).status).toBe(400);
    expect((await set({ recordatorios: false }, pro.session.accessToken)).status).toBe(403);
  });
});
