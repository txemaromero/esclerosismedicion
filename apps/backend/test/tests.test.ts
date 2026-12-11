import {
  type BvmtRecord,
  computeTestRecordFields,
  type PasatRecord,
  type PatientDto,
  type PatientResultsResponse,
  type PatientSummaryResponse,
  type SaveTestResponse,
  seededRng,
  type TestAvailabilityResponse,
  TEST_TYPES,
  type TestType,
} from '@esclerosismedicion/shared';
import {
  PLACEHOLDER_JPEG_BASE64,
  simulatePasatSubmission,
  simulateSubmission,
  withIssuedStimuli,
} from '@esclerosismedicion/shared/testing';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Patient } from '../src/models/people.model.js';
import { AuditLog } from '../src/models/system.model.js';
import { TEST_MODELS, TestSession } from '../src/models/tests.model.js';
import {
  bearer,
  buildApp,
  newActivePatient,
  newProfessional,
  type PatientFixture,
  type ProfessionalFixture,
  sendTestResult,
  startTestSession,
  submitRealTest,
  TEST_ENV,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

let pro: ProfessionalFixture;
let patient: PatientFixture;
beforeAll(async () => {
  pro = await newProfessional(ctx.app);
  patient = await newActivePatient(ctx.app, pro);
});

/** A real test the way the app saves it: a session, then the result with its stimuli. */
const submit = (fixture: PatientFixture, type: TestType, body?: unknown) =>
  submitRealTest(ctx.app, fixture.session.accessToken, type, body);

const errorCode = (body: unknown): string => (body as { error: { code: string } }).error.code;

describe('saving a real test (POST /api/me/test-sessions/:id/result)', () => {
  it.each(TEST_TYPES)('stores a %s test and returns the server-computed result', async (type) => {
    const res = await submit(patient, type, simulateSubmission(type, seededRng(7)));
    expect(res.status).toBe(201);
    const saved = res.body as SaveTestResponse;
    expect(saved).toMatchObject({ type, test_id: 1 });
    expect(Date.parse(saved.date)).toBeGreaterThan(Date.now() - 60_000);
    expect(saved.pendiente).toBe(type === 'bvmt');
  });

  it('recomputes the score: the stored PASAT matches the shared algorithm', async () => {
    const session = await startTestSession(ctx.app, patient.session.accessToken, 'pasat');
    const submission = withIssuedStimuli(
      'pasat',
      session.seed,
      simulatePasatSubmission(seededRng(99)),
    );
    const res = await sendTestResult(ctx.app, patient.session.accessToken, session.id, submission);
    const expected = computeTestRecordFields.pasat(submission);
    expect((res.body as SaveTestResponse).puntuacion).toBe(expected.total_result);

    const tests = await request(ctx.app)
      .get(`/api/patients/${patient.recordId}/tests/pasat`)
      .set(...bearer(pro.session.accessToken));
    const stored = (tests.body as PasatRecord[]).at(-1)!;
    expect(stored).toMatchObject({ ...expected, record_id: patient.recordId });
  });

  it('rejects totals manipulated by the client', async () => {
    const tampered = { ...simulatePasatSubmission(seededRng(5)), total_result: 36, sums_1min: 12 };
    const res = await submit(patient, 'pasat', tampered);
    expect(res.status).toBe(400);
    expect(errorCode(res.body)).toBe('VALIDATION_ERROR');
  });

  it('rejects inconsistent raw data and unknown test types', async () => {
    const badJlo = { items: [{ correctLines: [1, 1], selectedLines: [2, 3] }] };
    const token = patient.session.accessToken;
    expect((await submitRealTest(ctx.app, token, 'jlo', badJlo, { asIs: true })).status).toBe(400);
    const unknown = await request(ctx.app)
      .post('/api/me/test-sessions')
      .set(...bearer(token))
      .send({ type: 'dkefs' });
    expect(unknown.status).toBe(400);
    expect(errorCode(unknown.body)).toBe('VALIDATION_ERROR');
  });

  it('updates last_activity', async () => {
    const before = Date.now();
    await submit(patient, 'jlo', simulateSubmission('jlo', seededRng(8)));
    const stored = await Patient.findOne({ record_id: patient.recordId }).lean();
    expect(stored!.last_activity!.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('assigns sequential test_id per patient and type, even concurrently', async () => {
    const fresh = await newActivePatient(ctx.app, pro);
    const responses = await Promise.all(Array.from({ length: 10 }, () => submit(fresh, 'jlo')));
    const ids = responses.map((r) => (r.body as SaveTestResponse).test_id).sort((a, b) => a - b);
    expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // Another type starts its own sequence.
    const sdmt = await submit(fresh, 'sdmt');
    expect((sdmt.body as SaveTestResponse).test_id).toBe(1);
  });

  it('is only for patients', async () => {
    const res = await request(ctx.app)
      .post('/api/me/test-sessions')
      .set(...bearer(pro.session.accessToken))
      .send({ type: 'jlo' });
    expect(res.status).toBe(403);
  });
});

describe('test sessions: stimuli issued by the server (D-085)', () => {
  const token = () => patient.session.accessToken;

  it('starts a session with a 32-bit seed that lasts a day', async () => {
    const session = await startTestSession(ctx.app, token(), 'sdmt');
    expect(session.id).toMatch(/^[a-f0-9]{24}$/);
    expect(session.type).toBe('sdmt');
    expect(Number.isInteger(session.seed)).toBe(true);
    expect(session.seed).toBeGreaterThanOrEqual(0);
    expect(session.seed).toBeLessThan(2 ** 32);
    const hours = (Date.parse(session.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
  });

  it('rejects stimuli other than those of the seed', async () => {
    const session = await startTestSession(ctx.app, token(), 'pasat');
    const free = simulateSubmission('pasat', seededRng(session.seed + 1));
    const res = await sendTestResult(ctx.app, token(), session.id, free);
    expect(res.status).toBe(400);
    expect((res.body as { error: { details: unknown[] } }).error.details).toEqual([
      { path: '', code: 'STIMULI_MISMATCH' },
    ]);
    // The session is still usable with the right stimuli.
    const right = withIssuedStimuli('pasat', session.seed, free);
    expect((await sendTestResult(ctx.app, token(), session.id, right)).status).toBe(201);
  });

  it('saves once: a repeated request gets the same result and stores nothing new', async () => {
    const fresh = await newActivePatient(ctx.app, pro);
    const session = await startTestSession(ctx.app, fresh.session.accessToken, 'jlo');
    const body = withIssuedStimuli('jlo', session.seed, simulateSubmission('jlo', seededRng(2)));
    const send = () => sendTestResult(ctx.app, fresh.session.accessToken, session.id, body);
    const first = await send();
    const again = await send();
    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(await TEST_MODELS.jlo.countDocuments({ record_id: fresh.recordId })).toBe(1);
    const audited = await AuditLog.countDocuments({
      action: 'test_submitted',
      actorRecordId: fresh.recordId,
    });
    expect(audited).toBe(1);
  });

  it('saves once even when the same result arrives twice at the same time', async () => {
    const fresh = await newActivePatient(ctx.app, pro);
    const session = await startTestSession(ctx.app, fresh.session.accessToken, 'cowat');
    const body = withIssuedStimuli(
      'cowat',
      session.seed,
      simulateSubmission('cowat', seededRng(3)),
    );
    const statuses = (
      await Promise.all(
        [1, 2].map(() => sendTestResult(ctx.app, fresh.session.accessToken, session.id, body)),
      )
    ).map((res) => res.status);
    expect(statuses).toContain(201);
    expect(await TEST_MODELS.cowat.countDocuments({ record_id: fresh.recordId })).toBe(1);
  });

  it('the session decides the test type', async () => {
    const session = await startTestSession(ctx.app, token(), 'jlo');
    const pasat = withIssuedStimuli('pasat', session.seed, simulatePasatSubmission(seededRng(4)));
    expect((await sendTestResult(ctx.app, token(), session.id, pasat)).status).toBe(400);
  });

  it("refuses unknown, expired or someone else's sessions", async () => {
    const session = await startTestSession(ctx.app, token(), 'jlo');
    const body = withIssuedStimuli('jlo', session.seed, simulateSubmission('jlo', seededRng(5)));
    const other = await newActivePatient(ctx.app, pro);
    for (const [who, id] of [
      [other.session.accessToken, session.id],
      [token(), 'not-an-id'],
      [token(), '0123456789abcdef01234567'],
    ] as const) {
      const res = await sendTestResult(ctx.app, who, id, body);
      expect(res.status).toBe(409);
      expect(errorCode(res.body)).toBe('TEST_SESSION_EXPIRED');
    }
    await TestSession.updateOne(
      { _id: session.id },
      { $set: { expiresAt: new Date(Date.now() - 1) } },
    );
    expect(errorCode((await sendTestResult(ctx.app, token(), session.id, body)).body)).toBe(
      'TEST_SESSION_EXPIRED',
    );
  });

  it('limits the sessions a patient can start to 30 an hour', async () => {
    const app = buildApp(); // fresh rate limiters
    const fresh = await newActivePatient(app, pro);
    for (let i = 0; i < 30; i++) await startTestSession(app, fresh.session.accessToken, 'jlo');
    const res = await request(app)
      .post('/api/me/test-sessions')
      .set(...bearer(fresh.session.accessToken))
      .send({ type: 'jlo' });
    expect(res.status).toBe(429);
  });
});

describe('GET /api/me/results', () => {
  it('returns only totals and dates, never details', async () => {
    const fresh = await newActivePatient(ctx.app, pro);
    await submit(fresh, 'cowat', simulateSubmission('cowat', seededRng(2)));
    await submit(fresh, 'bvmt', simulateSubmission('bvmt', seededRng(2)));
    await submit(fresh, 'sdmt', simulateSubmission('sdmt', seededRng(2)));
    await submit(fresh, 'sdmt', simulateSubmission('sdmt', seededRng(3)));

    const res = await request(ctx.app)
      .get('/api/me/results')
      .set(...bearer(fresh.session.accessToken));
    expect(res.status).toBe(200);
    const { results } = res.body as PatientResultsResponse;
    expect(Object.keys(results)).toEqual([...TEST_TYPES]);
    expect(results.pasat).toEqual([]);
    expect(results.sdmt.map((r) => r.test_id)).toEqual([1, 2]);
    expect(results.sdmt[0]).toEqual({
      type: 'sdmt',
      test_id: 1,
      date: expect.any(String) as string,
      puntuacion: expect.any(Number) as number,
      puntuacion_maxima: 110,
      pendiente: false,
    });
    expect(results.cowat[0]).toMatchObject({ puntuacion_maxima: null, pendiente: false });
    expect(results.bvmt[0]).toMatchObject({
      puntuacion: null,
      puntuacion_maxima: 12,
      pendiente: true,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/symbol_mistakes|grid_image|responses|times/);
  });
});

describe('BVMT-R: professional view and correction', () => {
  let bvmtPatient: PatientFixture;
  beforeAll(async () => {
    bvmtPatient = await newActivePatient(ctx.app, pro);
    await submit(bvmtPatient, 'bvmt', simulateSubmission('bvmt', seededRng(4)));
    await submit(bvmtPatient, 'bvmt', simulateSubmission('bvmt', seededRng(5)));
  });

  const correct = (testId: number, body: object, token = pro.session.accessToken) =>
    request(ctx.app)
      .post(`/api/patients/${bvmtPatient.recordId}/tests/bvmt/${testId}/correct`)
      .set(...bearer(token))
      .send(body);

  it('returns both images as base64 JPEG and the test uncorrected', async () => {
    const res = await request(ctx.app)
      .get(`/api/patients/${bvmtPatient.recordId}/tests/bvmt`)
      .set(...bearer(pro.session.accessToken));
    expect(res.status).toBe(200);
    const [first] = res.body as BvmtRecord[];
    expect(first).toMatchObject({
      record_id: bvmtPatient.recordId,
      test_id: 1,
      corrected: false,
      result: null,
      grid_image: { contentType: 'image/jpeg', data: PLACEHOLDER_JPEG_BASE64 },
      result_image: { contentType: 'image/jpeg', data: PLACEHOLDER_JPEG_BASE64 },
    });
    expect(first!.figureIds).toHaveLength(6);
    expect(first).not.toHaveProperty('_id');
  });

  it('requires the four counts to add up to 6', async () => {
    const res = await correct(1, {
      correct: 3,
      correct_badPlaced: 1,
      similar_correctPlaced: 1,
      errors: 0,
    });
    expect(res.status).toBe(400);
  });

  it('computes the result on the server and refreshes the stored test', async () => {
    const res = await correct(1, {
      correct: 3,
      correct_badPlaced: 1,
      similar_correctPlaced: 1,
      errors: 1,
    });
    expect(res.status).toBe(200);
    const corrected = res.body as BvmtRecord;
    expect(corrected).toMatchObject({
      corrected: true,
      correct: 3,
      correct_badPlaced: 1,
      similar_correctPlaced: 1,
      errors: 1,
      result: 8,
      corrected_by: pro.recordId,
    });
    expect(corrected.corrected_at).toEqual(expect.any(String));

    const list = await request(ctx.app)
      .get(`/api/patients/${bvmtPatient.recordId}/tests/bvmt`)
      .set(...bearer(pro.session.accessToken));
    expect((list.body as BvmtRecord[]).map((t) => t.corrected)).toEqual([true, false]);

    const results = await request(ctx.app)
      .get('/api/me/results')
      .set(...bearer(bvmtPatient.session.accessToken));
    expect((results.body as PatientResultsResponse).results.bvmt[0]).toMatchObject({
      puntuacion: 8,
      pendiente: false,
    });
  });

  it('cannot correct the same test twice, nor a test that does not exist', async () => {
    const body = { correct: 6, correct_badPlaced: 0, similar_correctPlaced: 0, errors: 0 };
    const again = await correct(1, body);
    expect(again.status).toBe(409);
    expect(errorCode(again.body)).toBe('ALREADY_CORRECTED');
    expect((await correct(99, body)).status).toBe(404);
  });

  it('cannot be corrected by another professional (404)', async () => {
    const other = await newProfessional(ctx.app);
    const res = await correct(
      2,
      { correct: 6, correct_badPlaced: 0, similar_correctPlaced: 0, errors: 0 },
      other.session.accessToken,
    );
    expect(res.status).toBe(404);
  });
});

describe('audit log', () => {
  it('records test submissions and result views without personal or clinical data', async () => {
    await request(ctx.app)
      .get(`/api/patients/${patient.recordId}/tests/jlo`)
      .set(...bearer(pro.session.accessToken));
    const entries = await AuditLog.find({ targetRecordId: patient.recordId }).lean();
    const actions = new Set(entries.map((entry) => entry.action));
    expect(actions).toContain('test_submitted');
    expect(actions).toContain('results_viewed');
    expect(actions).toContain('password_changed');
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toMatch(/Paciente|Ficticio|total_result|password"/);
    for (const entry of entries) {
      expect(Object.keys(entry).sort()).toEqual(
        [
          '_id',
          'action',
          'actorRecordId',
          'actorType',
          'at',
          'ip',
          'targetRecordId',
          'targetType',
        ].sort(),
      );
    }
  });
});

describe('periodicity of the real tests (D-086)', () => {
  const availability = async (app: ReturnType<typeof buildApp>, token: string) => {
    const res = await request(app)
      .get('/api/me/test-availability')
      .set(...bearer(token));
    expect(res.status).toBe(200);
    return res.body as TestAvailabilityResponse;
  };

  it('has no limit with a period of 0', async () => {
    const fresh = await newActivePatient(ctx.app, pro);
    await submitRealTest(ctx.app, fresh.session.accessToken, 'jlo');
    const body = await availability(ctx.app, fresh.session.accessToken);
    expect(body.tests.jlo.dias).toBe(0);
    expect(Object.values(body.tests).every((test) => test.disponible)).toBe(true);
    expect((await submitRealTest(ctx.app, fresh.session.accessToken, 'jlo')).status).toBe(201);
  });

  it('with a period, a test waits that many days after the last one of its type', async () => {
    const app = buildApp({ ...TEST_ENV, TEST_PERIOD_DAYS: 30 });
    const fresh = await newActivePatient(app, pro);
    const token = fresh.session.accessToken;
    const before = await availability(app, token);
    expect(before.tests.jlo).toEqual({ disponible: true, disponible_desde: null, dias: 30 });

    const saved = await submitRealTest(app, token, 'jlo');
    expect(saved.status).toBe(201);
    const after = await availability(app, token);
    expect(after.tests.jlo.disponible).toBe(false);
    const next = Date.parse(after.tests.jlo.disponible_desde ?? '');
    const savedAt = Date.parse((saved.body as SaveTestResponse).date);
    expect(next - savedAt).toBe(30 * 86_400_000);
    expect(after.tests.sdmt.disponible).toBe(true);

    const refused = await request(app)
      .post('/api/me/test-sessions')
      .set(...bearer(token))
      .send({ type: 'jlo' });
    expect(refused.status).toBe(409);
    expect(errorCode(refused.body)).toBe('TEST_NOT_AVAILABLE');
    // Other tests are not affected.
    expect((await submitRealTest(app, token, 'sdmt')).status).toBe(201);
  });

  it('two sessions started at once save only one test', async () => {
    const app = buildApp({ ...TEST_ENV, TEST_PERIOD_DAYS: 30 });
    const fresh = await newActivePatient(app, pro);
    const token = fresh.session.accessToken;
    const [first, second] = [
      await startTestSession(app, token, 'cowat'),
      await startTestSession(app, token, 'cowat'),
    ];
    const body = (seed: number) =>
      withIssuedStimuli('cowat', seed, simulateSubmission('cowat', seededRng(seed)));
    expect((await sendTestResult(app, token, first.id, body(first.seed))).status).toBe(201);
    const late = await sendTestResult(app, token, second.id, body(second.seed));
    expect(late.status).toBe(409);
    expect(errorCode(late.body)).toBe('TEST_NOT_AVAILABLE');
  });

  it('the professional sets the period of each test for a patient (D-089)', async () => {
    const app = buildApp({ ...TEST_ENV, TEST_PERIOD_DAYS: 365 });
    const fresh = await newActivePatient(app, pro);
    const token = fresh.session.accessToken;
    const setPeriodicity = (periodicidad: object) =>
      request(app)
        .put(`/api/patients/${String(fresh.recordId)}`)
        .set(...bearer(pro.session.accessToken))
        .send({ periodicidad });

    const set = await setPeriodicity({ jlo: 0, sdmt: 30 });
    expect(set.status).toBe(200);
    expect((set.body as PatientDto).periodicidad).toEqual({ jlo: 0, sdmt: 30 });

    // JLO without limit, SDMT every 30 days, the rest as the hospital.
    for (let i = 0; i < 2; i++) expect((await submitRealTest(app, token, 'jlo')).status).toBe(201);
    const saved = await submitRealTest(app, token, 'sdmt');
    const after = await availability(app, token);
    expect(after.tests.jlo).toEqual({ disponible: true, disponible_desde: null, dias: 0 });
    expect(after.tests.sdmt.dias).toBe(30);
    expect(
      Date.parse(after.tests.sdmt.disponible_desde ?? '') -
        Date.parse((saved.body as SaveTestResponse).date),
    ).toBe(30 * 86_400_000);
    expect(after.tests.pasat).toEqual({ disponible: true, disponible_desde: null, dias: 365 });

    // The professional sees the period of each test, and whether it is the hospital's.
    const summary = await request(app)
      .get(`/api/patients/${String(fresh.recordId)}/summary`)
      .set(...bearer(pro.session.accessToken));
    const { disponibilidad } = summary.body as PatientSummaryResponse;
    expect(disponibilidad.dias_hospital).toBe(365);
    expect(disponibilidad.tests.sdmt).toMatchObject({
      propio: true,
      dias: 30,
      disponible: false,
    });
    expect(disponibilidad.tests.pasat).toMatchObject({ propio: false, dias: 365 });

    // Back to the hospital's period for every test: the JLO just done now waits a year.
    expect((await setPeriodicity({})).status).toBe(200);
    expect((await availability(app, token)).tests.jlo).toMatchObject({
      disponible: false,
      dias: 365,
    });
    const refused = await request(app)
      .post('/api/me/test-sessions')
      .set(...bearer(token))
      .send({ type: 'jlo' });
    expect(errorCode(refused.body)).toBe('TEST_NOT_AVAILABLE');

    const invalid = await setPeriodicity({ sdmt: -1 });
    expect(invalid.status).toBe(400);
    expect(JSON.stringify(invalid.body)).toContain('PERIOD_INVALID');
  });

  it('is only for patients', async () => {
    const res = await request(ctx.app)
      .get('/api/me/test-availability')
      .set(...bearer(pro.session.accessToken));
    expect(res.status).toBe(403);
  });
});
