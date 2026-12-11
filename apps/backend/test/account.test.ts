import { type MeResponse } from '@esclerosismedicion/shared';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProfessional } from '../src/services/people.service.js';
import { base32Encode, generateTotpSecret } from '../src/services/totp.js';
import {
  bearer,
  createPatient,
  login,
  mfa,
  newActivePatient,
  newProfessional,
  type PatientFixture,
  passwords,
  type ProfessionalFixture,
  uniqueName,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

let pro: ProfessionalFixture;
beforeAll(async () => {
  pro = await newProfessional(ctx.app);
});

const errorCode = (body: unknown): string => (body as { error: { code: string } }).error.code;
const details = (body: unknown): { path: string; code: string }[] =>
  (body as { error: { details: { path: string; code: string }[] } }).error.details;

describe('GET /api/me', () => {
  it('returns the professional profile with the live number of patients', async () => {
    await createPatient(ctx.app, pro);
    await createPatient(ctx.app, pro);
    const res = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(pro.session.accessToken));
    expect(res.status).toBe(200);
    const body = res.body as MeResponse;
    expect(body.role).toBe('professional');
    expect(body.profile).toMatchObject({ record_id: pro.recordId, num_patients: 2 });
    expect(body.profile).not.toHaveProperty('password');
  });

  it('returns the patient profile with the responsible professional', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    const res = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(patient.session.accessToken));
    const body = res.body as MeResponse;
    expect(body.role).toBe('patient');
    expect(body.profile).toMatchObject({
      record_id: patient.recordId,
      med_responsable: 'Profesional Ficticio Prueba',
      medico: pro.recordId,
      telefono: '+34 600 000 000',
      must_change_password: false,
    });
    expect(body.profile).not.toHaveProperty('password');
  });
});

describe('PATCH /api/me/username', () => {
  let patient: PatientFixture;
  beforeAll(async () => {
    patient = await newActivePatient(ctx.app, pro);
  });

  const change = (fixture: PatientFixture, body: object) =>
    request(ctx.app)
      .patch('/api/me/username')
      .set(...bearer(fixture.session.accessToken))
      .send(body);

  it('rejects wrong current credentials', async () => {
    const res = await change(patient, {
      currentUsername: patient.username,
      currentPassword: 'Incorrecta#9',
      newUsername: 'nuevo.usuario',
    });
    expect(res.status).toBe(401);
    expect(errorCode(res.body)).toBe('INVALID_CREDENTIALS');
  });

  it('rejects a username already in use (409)', async () => {
    const other = await newActivePatient(ctx.app, pro);
    await change(other, {
      currentUsername: other.username,
      currentPassword: other.password,
      newUsername: 'ocupado.ficticio',
    });
    const res = await change(patient, {
      currentUsername: patient.username,
      currentPassword: patient.password,
      newUsername: 'Ocupado.Ficticio',
    });
    expect(res.status).toBe(409);
    expect(errorCode(res.body)).toBe('USERNAME_TAKEN');
  });

  it('reserves digits-only usernames for the default username', async () => {
    const res = await change(patient, {
      currentUsername: patient.username,
      currentPassword: patient.password,
      newUsername: '99999',
    });
    expect(res.status).toBe(400);
    expect(details(res.body)).toEqual([{ path: 'newUsername', code: 'USERNAME_RESERVED' }]);
  });

  it('changes the username; the new one works after reloading', async () => {
    const res = await change(patient, {
      currentUsername: patient.username,
      currentPassword: patient.password,
      newUsername: 'paciente.renombrado',
    });
    expect(res.status).toBe(204);
    await expect(login(ctx.app, 'patient', patient.username, patient.password)).rejects.toThrow();
    const relogged = await login(ctx.app, 'patient', 'paciente.renombrado', patient.password);
    expect(relogged.user.username).toBe('paciente.renombrado');
  });
});

describe('PATCH /api/me/password', () => {
  it('validates the policy and the repetition with error codes', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    const res = await request(ctx.app)
      .patch('/api/me/password')
      .set(...bearer(patient.session.accessToken))
      .send({
        currentUsername: patient.username,
        currentPassword: patient.password,
        newPassword: 'debil',
        newPasswordRepeat: 'otra',
      });
    expect(res.status).toBe(400);
    expect(details(res.body).map((d) => d.code)).toEqual([
      'PASSWORD_TOO_SHORT',
      'PASSWORD_NO_UPPERCASE',
      'PASSWORD_NO_SYMBOL',
      'PASSWORDS_DO_NOT_MATCH',
    ]);
  });

  it('changes the password and signs out the other sessions, keeping the current one', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    const otherDevice = await login(ctx.app, 'patient', patient.username, patient.password);
    const res = await request(ctx.app)
      .patch('/api/me/password')
      .set(...bearer(patient.session.accessToken))
      .send({
        currentUsername: patient.username,
        currentPassword: patient.password,
        newPassword: 'Otra#Clave3',
        newPasswordRepeat: 'Otra#Clave3',
      });
    expect(res.status).toBe(204);
    expect(
      (
        await request(ctx.app)
          .get('/api/me')
          .set(...bearer(patient.session.accessToken))
      ).status,
    ).toBe(200);
    expect(
      (
        await request(ctx.app)
          .get('/api/me')
          .set(...bearer(otherDevice.accessToken))
      ).status,
    ).toBe(401);
    await expect(login(ctx.app, 'patient', patient.username, patient.password)).rejects.toThrow();
    await expect(login(ctx.app, 'patient', patient.username, 'Otra#Clave3')).resolves.toBeTruthy();
  });

  it('works for professionals too', async () => {
    const other = await newProfessional(ctx.app);
    const res = await request(ctx.app)
      .patch('/api/me/password')
      .set(...bearer(other.session.accessToken))
      .send({
        currentUsername: other.username,
        currentPassword: other.password,
        newPassword: 'Nueva#Pro4',
        newPasswordRepeat: 'Nueva#Pro4',
      });
    expect(res.status).toBe(204);
    await expect(
      login(ctx.app, 'professional', other.username, 'Nueva#Pro4'),
    ).resolves.toBeTruthy();
  });
});

describe('temporary password (must_change_password)', () => {
  it('limits a new patient to the profile until the password is changed', async () => {
    const { credentials } = await createPatient(ctx.app, pro);
    const session = await login(ctx.app, 'patient', credentials.username, credentials.password);
    expect(session.user.must_change_password).toBe(true);

    expect(
      (
        await request(ctx.app)
          .get('/api/me')
          .set(...bearer(session.accessToken))
      ).status,
    ).toBe(200);
    const results = await request(ctx.app)
      .get('/api/me/results')
      .set(...bearer(session.accessToken));
    expect(results.status).toBe(403);
    expect(details(results.body)).toEqual([{ path: 'password', code: 'MUST_CHANGE_PASSWORD' }]);

    await request(ctx.app)
      .patch('/api/me/password')
      .set(...bearer(session.accessToken))
      .send({
        currentUsername: credentials.username,
        currentPassword: credentials.password,
        newPassword: 'Elegida#5',
        newPasswordRepeat: 'Elegida#5',
      });
    const after = await request(ctx.app)
      .get('/api/me/results')
      .set(...bearer(session.accessToken));
    expect(after.status).toBe(200);
  });
});

describe('temporary password of professionals created by support', () => {
  it('must be changed, and a second factor set up, before using the professional routes', async () => {
    const username = uniqueName('nuevo');
    await createProfessional(
      { username, password: 'Inicial#1', nombre: 'Nuevo', apellidos: 'Ficticio' },
      passwords,
    );
    const session = await login(ctx.app, 'professional', username, 'Inicial#1');
    expect(session.user.must_change_password).toBe(true);
    const blocked = await request(ctx.app)
      .get('/api/patients')
      .set(...bearer(session.accessToken));
    expect(blocked.status).toBe(403);
    expect(details(blocked.body)).toEqual([{ path: 'password', code: 'MUST_CHANGE_PASSWORD' }]);

    await request(ctx.app)
      .patch('/api/me/password')
      .set(...bearer(session.accessToken))
      .send({
        currentUsername: username,
        currentPassword: 'Inicial#1',
        newPassword: 'Elegida#Pro9',
        newPasswordRepeat: 'Elegida#Pro9',
      });
    const withoutMfa = await request(ctx.app)
      .get('/api/patients')
      .set(...bearer(session.accessToken));
    expect(withoutMfa.status).toBe(403);
    expect(details(withoutMfa.body)).toEqual([{ path: 'mfa', code: 'MUST_SETUP_MFA' }]);

    await mfa.activateKnownSecret(session.user.record_id, base32Encode(generateTotpSecret()));
    const allowed = await request(ctx.app)
      .get('/api/patients')
      .set(...bearer(session.accessToken));
    expect(allowed.status).toBe(200);
  });
});
