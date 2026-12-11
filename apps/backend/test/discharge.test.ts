import {
  type PatientDto,
  type PatientExport,
  type PatientListItem,
} from '@esclerosismedicion/shared';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { type AuditAction, AuditLog } from '../src/models/system.model.js';
import {
  background,
  bearer,
  csrf,
  login,
  mailbox,
  newActivePatient,
  newProfessional,
  type PatientFixture,
  type ProfessionalFixture,
  submitRealTest,
  uniqueName,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

let pro: ProfessionalFixture;
beforeAll(async () => {
  pro = await newProfessional(ctx.app);
});

const errorCode = (body: unknown): string => (body as { error: { code: string } }).error.code;

const action = (patient: PatientFixture, verb: 'deactivate' | 'reactivate', as = pro) =>
  request(ctx.app)
    .post(`/api/patients/${String(patient.recordId)}/${verb}`)
    .set(...bearer(as.session.accessToken));

async function listIds(status?: string): Promise<number[]> {
  const res = await request(ctx.app)
    .get('/api/patients')
    .query(status ? { status } : {})
    .set(...bearer(pro.session.accessToken));
  expect(res.status).toBe(200);
  return (res.body as PatientListItem[]).map((item) => item.record_id);
}

const auditCount = (recordId: number, name: AuditAction) =>
  AuditLog.countDocuments({ action: name, targetType: 'patient', targetRecordId: recordId });

describe('discharge of patients (D-088)', () => {
  it('a discharged patient cannot log in, and every record stays', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    expect((await submitRealTest(ctx.app, patient.session.accessToken, 'jlo')).status).toBe(201);

    const res = await action(patient, 'deactivate');
    expect(res.status).toBe(200);
    const fechaBaja = (res.body as PatientDto).fecha_baja;
    expect(Date.parse(fechaBaja ?? '')).toBeGreaterThan(Date.now() - 60_000);

    // Open sessions end at once; only the right password tells that the account is discharged.
    const me = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(patient.session.accessToken));
    expect(me.status).toBe(401);
    const refresh = await request(ctx.app)
      .post('/api/auth/refresh')
      .set('Cookie', patient.session.cookie)
      .set(...csrf);
    expect(refresh.status).toBe(401);
    const right = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'patient', username: patient.username, password: patient.password });
    expect(right.status).toBe(403);
    expect(errorCode(right.body)).toBe('ACCOUNT_DISABLED');
    const wrong = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'patient', username: patient.username, password: 'Otra#clave1' });
    expect(errorCode(wrong.body)).toBe('INVALID_CREDENTIALS');

    // Listed apart; record, results and export as before.
    expect(await listIds()).not.toContain(patient.recordId);
    expect(await listIds('inactive')).toEqual([patient.recordId]);
    const token = pro.session.accessToken;
    const base = `/api/patients/${String(patient.recordId)}`;
    for (const path of [base, `${base}/summary`, `${base}/tests/jlo`]) {
      expect(
        (
          await request(ctx.app)
            .get(path)
            .set(...bearer(token))
        ).status,
      ).toBe(200);
    }
    const exported = await request(ctx.app)
      .get(`${base}/export`)
      .set(...bearer(token));
    expect((exported.body as PatientExport).paciente.fecha_baja).toBe(fechaBaja);
    expect((exported.body as PatientExport).tests.jlo).toHaveLength(1);

    // Discharging again changes nothing.
    const again = await action(patient, 'deactivate');
    expect((again.body as PatientDto).fecha_baja).toBe(fechaBaja);
    expect(await auditCount(patient.recordId, 'patient_deactivated')).toBe(1);
  });

  it('reactivates with the same credentials', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    await action(patient, 'deactivate');
    const res = await action(patient, 'reactivate');
    expect(res.status).toBe(200);
    expect((res.body as PatientDto).fecha_baja).toBeNull();
    expect(await listIds()).toContain(patient.recordId);
    expect(await listIds('inactive')).not.toContain(patient.recordId);
    await login(ctx.app, 'patient', patient.username, patient.password);

    await action(patient, 'reactivate');
    expect(await auditCount(patient.recordId, 'patient_reactivated')).toBe(1);
  });

  it('only by the professional of the patient', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    const other = await newProfessional(ctx.app);
    for (const verb of ['deactivate', 'reactivate'] as const) {
      const res = await action(patient, verb, other);
      expect(res.status).toBe(404);
    }
    const byPatient = await request(ctx.app)
      .post(`/api/patients/${String(patient.recordId)}/deactivate`)
      .set(...bearer(patient.session.accessToken));
    expect(byPatient.status).toBe(403);
    expect(await listIds()).toContain(patient.recordId);
  });

  it('voids the reset links and sends no new ones', async () => {
    const email = `${uniqueName('baja')}@example.test`;
    const patient = await newActivePatient(ctx.app, pro, { email });
    await background.idle();
    const ask = () =>
      request(ctx.app).post('/api/auth/password-reset').send({ userType: 'patient', email });
    await ask();
    await background.idle();
    const token = /reset-password#([\w-]+)/.exec(mailbox.sentTo(email).at(-1)?.text ?? '')?.[1];
    expect(token).toBeDefined();

    await action(patient, 'deactivate');
    const check = await request(ctx.app).post('/api/auth/password-reset/check').send({ token });
    expect(errorCode(check.body)).toBe('RESET_LINK_INVALID');
    const sent = mailbox.sentTo(email).length;
    expect((await ask()).status).toBe(202);
    await background.idle();
    expect(mailbox.sentTo(email)).toHaveLength(sent);
  });

  it('rejects an unknown list status', async () => {
    const res = await request(ctx.app)
      .get('/api/patients')
      .query({ status: 'deleted' })
      .set(...bearer(pro.session.accessToken));
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('STATUS_INVALID');
  });
});
