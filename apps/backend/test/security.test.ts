import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Patient } from '../src/models/people.model.js';
import { applyAuditRetention, AuditLog } from '../src/models/system.model.js';
import {
  bearer,
  newActivePatient,
  newProfessional,
  type PatientFixture,
  type ProfessionalFixture,
  submitRealTest,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

let proA: ProfessionalFixture;
let proB: ProfessionalFixture;
let patientOfB: PatientFixture;

beforeAll(async () => {
  proA = await newProfessional(ctx.app);
  proB = await newProfessional(ctx.app);
  patientOfB = await newActivePatient(ctx.app, proB);
  await submitRealTest(ctx.app, patientOfB.session.accessToken, 'bvmt');
});

describe('isolation between professionals', () => {
  const routes = (id: number) =>
    [
      ['get', `/api/patients/${id}`],
      ['put', `/api/patients/${id}`],
      ['get', `/api/patients/${id}/summary`],
      ['get', `/api/patients/${id}/tests/bvmt`],
      ['post', `/api/patients/${id}/tests/bvmt/1/correct`],
    ] as const;

  it.each([0, 1, 2, 3, 4])("professional A gets 404 on B's patient (route %i)", async (index) => {
    const [method, path] = routes(patientOfB.recordId)[index]!;
    const res = await request(ctx.app)
      [method](path)
      .set(...bearer(proA.session.accessToken))
      .send({ EDSS: 9, correct: 6, correct_badPlaced: 0, similar_correctPlaced: 0, errors: 0 });
    expect(res.status).toBe(404);
  });

  it("does not change B's patient through A's update attempt", async () => {
    const stored = await Patient.findOne({ record_id: patientOfB.recordId }).lean();
    expect(stored!.EDSS).toBe(3.5);
  });

  it('answers the same 404 for a patient of another professional and a non-existent one', async () => {
    const other = await request(ctx.app)
      .get(`/api/patients/${patientOfB.recordId}`)
      .set(...bearer(proA.session.accessToken));
    const missing = await request(ctx.app)
      .get('/api/patients/987654')
      .set(...bearer(proA.session.accessToken));
    expect(other.body).toEqual(missing.body);
  });
});

describe('roles', () => {
  it('patients cannot use professional routes (403)', async () => {
    const token = patientOfB.session.accessToken;
    expect(
      (
        await request(ctx.app)
          .get('/api/patients')
          .set(...bearer(token))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(ctx.app)
          .get(`/api/patients/${patientOfB.recordId}`)
          .set(...bearer(token))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(ctx.app)
          .post('/api/patients')
          .set(...bearer(token))
          .send({})
      ).status,
    ).toBe(403);
  });

  it('professionals cannot use patient-only routes (403)', async () => {
    expect(
      (
        await request(ctx.app)
          .get('/api/me/results')
          .set(...bearer(proA.session.accessToken))
      ).status,
    ).toBe(403);
  });

  it('a patient only ever sees their own data: ids come from the token', async () => {
    const other = await newActivePatient(ctx.app, proB);
    const me = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(other.session.accessToken));
    expect((me.body as { profile: { record_id: number } }).profile.record_id).toBe(other.recordId);
    const results = await request(ctx.app)
      .get(`/api/me/results?record_id=${patientOfB.recordId}`)
      .set(...bearer(other.session.accessToken));
    expect((results.body as { results: { bvmt: unknown[] } }).results.bvmt).toEqual([]);
  });

  it('unauthenticated requests get 401', async () => {
    expect((await request(ctx.app).get('/api/patients')).status).toBe(401);
    expect((await request(ctx.app).post('/api/me/test-sessions').send({})).status).toBe(401);
  });
});

describe('patients cannot be deleted', () => {
  it('there is no DELETE route', async () => {
    const res = await request(ctx.app)
      .delete(`/api/patients/${patientOfB.recordId}`)
      .set(...bearer(proB.session.accessToken));
    expect(res.status).toBe(404);
    expect(await Patient.exists({ record_id: patientOfB.recordId })).toBeTruthy();
  });
});

describe('HTTP hardening', () => {
  it('sends security headers and forbids caching of API responses', async () => {
    const res = await request(ctx.app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('grants CORS only to whitelisted origins', async () => {
    const allowed = await request(ctx.app)
      .get('/api/health')
      .set('Origin', 'http://localhost:4200');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:4200');
    const preflight = await request(ctx.app)
      .options('/api/patients')
      .set('Origin', 'http://localhost:4200')
      .set('Access-Control-Request-Method', 'POST');
    expect(preflight.status).toBe(204);
    const denied = await request(ctx.app).get('/api/health').set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects bodies over the limit (413) and malformed JSON (400)', async () => {
    const big = await request(ctx.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(
        JSON.stringify({
          userType: 'patient',
          username: 'x',
          password: 'y'.repeat(3 * 1024 * 1024),
        }),
      );
    expect(big.status).toBe(413);
    const malformed = await request(ctx.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"userType":');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('unknown routes answer a JSON 404', async () => {
    const res = await request(ctx.app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'No se ha encontrado lo que buscas.' },
    });
  });
});

describe('audit log retention (GDPR)', () => {
  const atIndex = async () =>
    (await AuditLog.collection.indexes()).find((index) => index.name === 'at_1');

  it('keeps the TTL index of `at` in step with the configured days', async () => {
    await applyAuditRetention(730);
    expect((await atIndex())?.expireAfterSeconds).toBe(730 * 86_400);
    await applyAuditRetention(730);
    expect((await atIndex())?.expireAfterSeconds).toBe(730 * 86_400);
    await applyAuditRetention(30);
    expect((await atIndex())?.expireAfterSeconds).toBe(30 * 86_400);
    // 0 = keep forever: a plain index, still useful for queries by date.
    await applyAuditRetention(0);
    const index = await atIndex();
    expect(index).toBeDefined();
    expect(index?.expireAfterSeconds).toBeUndefined();
  });
});
