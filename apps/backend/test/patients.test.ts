import {
  type CreatePatientResponse,
  type PatientDto,
  type PatientExport,
  type PatientListItem,
  type PatientSummaryResponse,
  TEST_TYPES,
  type TestType,
} from '@esclerosismedicion/shared';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Patient, Professional } from '../src/models/people.model.js';
import { AuditLog } from '../src/models/system.model.js';
import {
  bearer,
  createPatient,
  login,
  newActivePatient,
  newProfessional,
  PATIENT_BODY,
  type ProfessionalFixture,
  submitRealTest,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

let pro: ProfessionalFixture;
beforeAll(async () => {
  pro = await newProfessional(ctx.app);
});

const details = (body: unknown): { path: string; code: string }[] =>
  (body as { error: { details: { path: string; code: string }[] } }).error.details;

describe('POST /api/patients', () => {
  it('creates the patient with server-assigned id, username, professional and dates', async () => {
    const before = await Professional.findOne({ record_id: pro.recordId }).lean();
    const res = await request(ctx.app)
      .post('/api/patients')
      .set(...bearer(pro.session.accessToken))
      .send(PATIENT_BODY);
    expect(res.status).toBe(201);
    const { patient, credentials } = res.body as CreatePatientResponse;
    expect(patient.record_id).toBeGreaterThan(0);
    expect(credentials).toEqual({ username: String(patient.record_id), password: 'Temporal#1' });
    expect(patient).toMatchObject({
      username: String(patient.record_id),
      medico: pro.recordId,
      med_responsable: 'Profesional Ficticio Prueba',
      nacimiento: '1980-05-17T00:00:00.000Z',
      telefono: '+34 600 000 000',
      last_activity: null,
      must_change_password: true,
    });
    expect(Date.parse(patient.fecha_app)).toBeGreaterThan(Date.now() - 60_000);

    const stored = await Patient.findOne({ record_id: patient.record_id })
      .select('+password')
      .lean();
    expect(stored?.password).toMatch(/^\$2b\$/);
    expect(stored?.password).not.toContain('Temporal');
    const after = await Professional.findOne({ record_id: pro.recordId }).lean();
    expect(after!.num_patients).toBe(before!.num_patients + 1);
  });

  it('assigns consecutive ids even under concurrent creation', async () => {
    const created = await Promise.all(Array.from({ length: 5 }, () => createPatient(ctx.app, pro)));
    const ids = created.map((c) => c.patient.record_id).sort((a, b) => a - b);
    expect(new Set(ids).size).toBe(5);
    expect(ids[4]! - ids[0]!).toBe(4);
  });

  it('only requires the mandatory fields', async () => {
    const { email: _e, telefono: _t, otros_sintomas: _o, ...required } = PATIENT_BODY;
    const res = await request(ctx.app)
      .post('/api/patients')
      .set(...bearer(pro.session.accessToken))
      .send(required);
    expect(res.status).toBe(201);
    expect((res.body as CreatePatientResponse).patient).toMatchObject({
      email: null,
      telefono: null,
    });
  });

  it('reports incomplete forms field by field', async () => {
    const res = await request(ctx.app)
      .post('/api/patients')
      .set(...bearer(pro.session.accessToken))
      .send({ ...PATIENT_BODY, nombre: '', EDSS: 11, password: 'debil' });
    expect(res.status).toBe(400);
    expect(details(res.body)).toEqual(
      expect.arrayContaining([
        { path: 'nombre', code: 'REQUIRED' },
        { path: 'EDSS', code: 'EDSS_INVALID' },
        { path: 'password', code: 'PASSWORD_TOO_SHORT' },
      ]),
    );
  });

  it('rejects server-owned fields (mass assignment)', async () => {
    const res = await request(ctx.app)
      .post('/api/patients')
      .set(...bearer(pro.session.accessToken))
      .send({ ...PATIENT_BODY, medico: 999, record_id: 1 });
    expect(res.status).toBe(400);
    expect(details(res.body)).toEqual([{ path: '', code: 'UNRECOGNIZED_KEYS' }]);
  });
});

describe('GET /api/patients', () => {
  let own: ProfessionalFixture;
  let ids: Record<string, number>;

  beforeAll(async () => {
    own = await newProfessional(ctx.app);
    const make = async (nombre: string, apellidos: string) =>
      (await createPatient(ctx.app, own, { nombre, apellidos })).patient.record_id;
    ids = {
      zoe: await make('Zoe', 'Ficticia Alba'),
      angel: await make('Ángel', 'Ficticio Benito'),
      maria: await make('María', 'Ficticia Castro'),
    };
    // Activity: María tested yesterday, Zoe today with a BVMT-R pending; Ángel never.
    await Patient.updateOne(
      { record_id: ids.maria },
      { last_activity: new Date(Date.now() - 86_400_000) },
    );
    const zoe = await Patient.findOne({ record_id: ids.zoe }).lean();
    const zoeSession = await login(ctx.app, 'patient', zoe!.username, PATIENT_BODY.password);
    await request(ctx.app)
      .patch('/api/me/password')
      .set(...bearer(zoeSession.accessToken))
      .send({
        currentUsername: zoe!.username,
        currentPassword: PATIENT_BODY.password,
        newPassword: 'Zoe#Nueva1',
        newPasswordRepeat: 'Zoe#Nueva1',
      });
    await submitRealTest(ctx.app, zoeSession.accessToken, 'bvmt');
    // A patient of another professional must never appear.
    await createPatient(ctx.app, pro, { nombre: 'Ajeno', apellidos: 'Ficticio' });
  });

  const list = (query = '') =>
    request(ctx.app)
      .get(`/api/patients${query}`)
      .set(...bearer(own.session.accessToken));

  it('lists only the professional own patients, by name by default', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    const body = res.body as PatientListItem[];
    expect(body.map((p) => p.nombre)).toEqual(['Ángel', 'María', 'Zoe']);
    expect(body.find((p) => p.nombre === 'Zoe')?.bvmt_pendiente).toBe(true);
    expect(body.find((p) => p.nombre === 'María')?.bvmt_pendiente).toBe(false);
    expect(body[0]).toEqual({
      record_id: ids.angel,
      nombre: 'Ángel',
      apellidos: 'Ficticio Benito',
      last_activity: null,
      bvmt_pendiente: false,
      fecha_baja: null,
    });
  });

  it('sorts by last activity, most recent first, inactive patients last', async () => {
    const body = (await list('?sort=activity')).body as PatientListItem[];
    expect(body.map((p) => p.nombre)).toEqual(['Zoe', 'María', 'Ángel']);
  });

  it('searches name, surnames and id, ignoring accents and case', async () => {
    expect(((await list('?q=angel')).body as PatientListItem[]).map((p) => p.nombre)).toEqual([
      'Ángel',
    ]);
    expect(((await list('?q=CASTRO')).body as PatientListItem[]).map((p) => p.nombre)).toEqual([
      'María',
    ]);
    expect(
      ((await list(`?q=${ids.zoe}`)).body as PatientListItem[]).map((p) => p.nombre),
    ).toContain('Zoe');
    expect((await list('?q=ajeno')).body as PatientListItem[]).toEqual([]);
  });

  it('validates the sort parameter', async () => {
    expect((await list('?sort=edad')).status).toBe(400);
  });
});

describe('GET/PUT /api/patients/:recordId', () => {
  it('returns the full record', async () => {
    const { patient } = await createPatient(ctx.app, pro);
    const res = await request(ctx.app)
      .get(`/api/patients/${patient.record_id}`)
      .set(...bearer(pro.session.accessToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual(patient);
  });

  it('updates only the fields sent (one field)', async () => {
    const { patient } = await createPatient(ctx.app, pro);
    const res = await request(ctx.app)
      .put(`/api/patients/${patient.record_id}`)
      .set(...bearer(pro.session.accessToken))
      .send({ EDSS: 5 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...patient, EDSS: 5 });
  });

  it('updates every field', async () => {
    const { patient } = await createPatient(ctx.app, pro);
    const changes = {
      nombre: 'Nombre',
      apellidos: 'Cambiado Ficticio',
      sexo: 'Otro',
      nacimiento: '1975-01-02',
      EDSS: 6.5,
      email: 'cambiado@example.test',
      telefono: '0034 911 000 000',
      otros_sintomas: 'Actualizado',
    };
    const res = await request(ctx.app)
      .put(`/api/patients/${patient.record_id}`)
      .set(...bearer(pro.session.accessToken))
      .send(changes);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ...changes, nacimiento: '1975-01-02T00:00:00.000Z' });
  });

  it('rejects an empty update and server-owned fields', async () => {
    const { patient } = await createPatient(ctx.app, pro);
    const put = (body: object) =>
      request(ctx.app)
        .put(`/api/patients/${patient.record_id}`)
        .set(...bearer(pro.session.accessToken))
        .send(body);
    expect(details((await put({})).body)).toEqual([{ path: '', code: 'NO_CHANGES' }]);
    expect((await put({ medico: 1 })).status).toBe(400);
    expect((await put({ last_activity: '2020-01-01' })).status).toBe(400);
  });

  it('resets credentials: forces a password change and ends the patient sessions', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    const res = await request(ctx.app)
      .put(`/api/patients/${patient.recordId}`)
      .set(...bearer(pro.session.accessToken))
      .send({ username: 'reseteado.ficticio', password: 'Reseteo#123' });
    expect(res.status).toBe(200);
    expect((res.body as PatientDto).must_change_password).toBe(true);
    expect(
      (
        await request(ctx.app)
          .get('/api/me')
          .set(...bearer(patient.session.accessToken))
      ).status,
    ).toBe(401);
    const relogged = await login(ctx.app, 'patient', 'reseteado.ficticio', 'Reseteo#123');
    expect(relogged.user.must_change_password).toBe(true);
  });

  it('rejects a username in use (409)', async () => {
    const a = await createPatient(ctx.app, pro);
    const b = await createPatient(ctx.app, pro);
    const res = await request(ctx.app)
      .put(`/api/patients/${b.patient.record_id}`)
      .set(...bearer(pro.session.accessToken))
      .send({ username: a.credentials.username });
    // Digits-only usernames are reserved: another patient's id is not allowed either.
    expect(res.status).toBe(400);
    await request(ctx.app)
      .put(`/api/patients/${a.patient.record_id}`)
      .set(...bearer(pro.session.accessToken))
      .send({ username: 'nombre.unico' });
    const conflict = await request(ctx.app)
      .put(`/api/patients/${b.patient.record_id}`)
      .set(...bearer(pro.session.accessToken))
      .send({ username: 'nombre.unico' });
    expect(conflict.status).toBe(409);
  });
});

describe('GET /api/patients/:recordId/summary', () => {
  it('lists the test types completed and the pending BVMT-R', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    for (const type of ['jlo', 'bvmt', 'bvmt'] as const) {
      await submitRealTest(ctx.app, patient.session.accessToken, type);
    }
    const res = await request(ctx.app)
      .get(`/api/patients/${patient.recordId}/summary`)
      .set(...bearer(pro.session.accessToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      record_id: patient.recordId,
      tipos_realizados: ['bvmt', 'jlo'],
      num_tests: { pasat: 0, sdmt: 0, clnt: 0, cowat: 0, bvmt: 2, jlo: 1 },
      bvmt_pendientes: 2,
      // TEST_ENV has no period: every test is available.
      disponibilidad: {
        dias_hospital: 0,
        tests: Object.fromEntries(
          TEST_TYPES.map((type) => [
            type,
            { disponible: true, disponible_desde: null, dias: 0, propio: false },
          ]),
        ) as PatientSummaryResponse['disponibilidad']['tests'],
      },
      recordatorios_hospital: false,
    } satisfies PatientSummaryResponse);
  });
});

describe('GET /api/patients/:recordId/export (D-084)', () => {
  const exportOf = (recordId: number, token: string) =>
    request(ctx.app)
      .get(`/api/patients/${String(recordId)}/export`)
      .set(...bearer(token));

  it('downloads everything stored about the patient as JSON, without credentials', async () => {
    const patient = await newActivePatient(ctx.app, pro);
    const submit = (type: TestType) => submitRealTest(ctx.app, patient.session.accessToken, type);
    for (const type of TEST_TYPES) expect((await submit(type)).status).toBe(201);
    await submit('pasat');

    const res = await exportOf(patient.recordId, pro.session.accessToken);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['content-disposition']).toMatch(
      new RegExp(
        `^attachment; filename="?esclerosismedicion-paciente-${String(patient.recordId)}-\\d{4}-\\d{2}-\\d{2}\\.json"?$`,
      ),
    );
    expect(res.headers['cache-control']).toBe('no-store');

    const body = res.body as PatientExport;
    expect(body).toMatchObject({
      formato: 'esclerosismedicion/patient-export',
      version: 1,
      paciente: {
        record_id: patient.recordId,
        nombre: PATIENT_BODY.nombre,
        otros_sintomas: PATIENT_BODY.otros_sintomas,
        medico: pro.recordId,
      },
    });
    expect(Date.parse(body.fecha_exportacion)).toBeGreaterThan(Date.now() - 60_000);
    expect(body.descripcion).toContain('portabilidad');
    expect(body.paciente).not.toHaveProperty('username');
    expect(body.paciente).not.toHaveProperty('must_change_password');
    expect(body.paciente).not.toHaveProperty('password');
    expect(JSON.stringify(body)).not.toMatch(/\$2[aby]\$/); // no bcrypt hash anywhere

    // Every type, oldest first, with the same detail as the results pages.
    expect(Object.keys(body.tests)).toEqual([...TEST_TYPES]);
    expect(body.tests.pasat.map((test) => test.test_id)).toEqual([1, 2]);
    for (const type of TEST_TYPES) {
      const detail = await request(ctx.app)
        .get(`/api/patients/${String(patient.recordId)}/tests/${type}`)
        .set(...bearer(pro.session.accessToken));
      expect(body.tests[type]).toEqual(detail.body);
    }

    const audited = await AuditLog.countDocuments({
      action: 'patient_exported',
      actorRecordId: pro.recordId,
      targetRecordId: patient.recordId,
    });
    expect(audited).toBe(1);
  });

  it('exports a patient with no tests yet', async () => {
    const { patient } = await createPatient(ctx.app, pro);
    const body = (await exportOf(patient.record_id, pro.session.accessToken)).body as PatientExport;
    expect(Object.values(body.tests).every((tests) => tests.length === 0)).toBe(true);
  });

  it("answers 404 for another professional's patient and 403 for patients", async () => {
    const patient = await newActivePatient(ctx.app, pro);
    const other = await newProfessional(ctx.app);
    expect((await exportOf(patient.recordId, other.session.accessToken)).status).toBe(404);
    expect((await exportOf(patient.recordId, patient.session.accessToken)).status).toBe(403);
  });
});
