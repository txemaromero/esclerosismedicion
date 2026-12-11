import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { detectSdmtDrops, seededRng, TEST_TYPES } from '@esclerosismedicion/shared';
import { PLACEHOLDER_JPEG_BASE64, simulateSubmission } from '@esclerosismedicion/shared/testing';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Patient, Professional } from '../src/models/people.model.js';
import { Counter } from '../src/models/system.model.js';
import { Bvmt, TEST_MODELS } from '../src/models/tests.model.js';
import { nextSequence } from '../src/services/counter.service.js';
import { serializeTest } from '../src/services/dto.js';
import {
  importLegacyDump,
  LegacyImportError,
  normalizeLegacyImage,
  parseLegacyDate,
  readBsonFile,
} from '../src/scripts/lib/legacy.js';
import { SEED_PASSWORDS, seedDevData } from '../src/scripts/lib/seed.js';
import { bearer, login, mfa, passwords, useTestApp } from './helpers.js';

const ctx = useTestApp();

async function emptyDatabase(): Promise<void> {
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

describe('seed-dev', () => {
  beforeEach(emptyDatabase);

  it('creates 2 professionals, 6 patients and 3 tests of each type per patient', async () => {
    const summary = await seedDevData(passwords, mfa, { rng: seededRng(1) });
    expect(summary.professionals).toHaveLength(2);
    expect(summary.patients).toHaveLength(6);
    expect(summary.tests).toBe(6 * 6 * 3);
    for (const type of TEST_TYPES) {
      expect(await TEST_MODELS[type].countDocuments()).toBe(18);
    }
    expect(await Bvmt.countDocuments({ corrected: false })).toBe(2);
    expect(
      new Set((await Bvmt.find({ corrected: false }).lean()).map((b) => b.record_id)).size,
    ).toBe(2);
    // The BVMT-R tests carry drawn figures and drawings, not a blank placeholder.
    for (const bvmt of await Bvmt.find().lean()) {
      const images = serializeTest('bvmt', bvmt);
      for (const image of [images.grid_image, images.result_image]) {
        expect(image.data.startsWith('/9j/')).toBe(true);
        expect(image.data.length).toBeGreaterThan(10_000);
      }
    }
    const professionals = await Professional.find().lean();
    expect(professionals.map((p) => p.num_patients)).toEqual([3, 3]);
  });

  it('produces usable, clearly fictitious accounts and plausible data', async () => {
    await seedDevData(passwords, mfa, { rng: seededRng(2) });
    const pro = await login(ctx.app, 'professional', 'dra.prueba', SEED_PASSWORDS.professional);
    const list = await request(ctx.app)
      .get('/api/patients')
      .set(...bearer(pro.accessToken));
    expect(list.status).toBe(200);
    expect((list.body as { apellidos: string }[]).every((p) => p.apellidos.includes('Ficti'))).toBe(
      true,
    );

    const patient = await login(ctx.app, 'patient', 'paciente1', SEED_PASSWORDS.patient);
    const results = await request(ctx.app)
      .get('/api/me/results')
      .set(...bearer(patient.accessToken));
    expect(results.status).toBe(200);

    // Worsening patients show the SDMT clinical alert in the professional view.
    const first = (await Patient.findOne({ username: 'paciente1' }).lean())!;
    const sdmts = await TEST_MODELS.sdmt.find({ record_id: first.record_id }).lean();
    expect(
      detectSdmtDrops(sdmts as unknown as { test_id: number; total_result: number }[]).length,
    ).toBeGreaterThan(0);
  });

  it('refuses to run on a non-empty database', async () => {
    await seedDevData(passwords, mfa);
    await expect(seedDevData(passwords, mfa)).rejects.toThrow(/no está vacía/);
  });
});

describe('import-legacy helpers', () => {
  it.each([
    ['17/05/1980', '1980-05-17T00:00:00.000Z'],
    ['7/5/1980', '1980-05-07T00:00:00.000Z'],
    ['03/06/2024 18:45', '2024-06-03T18:45:00.000Z'],
    ['03-06-2024 18:45:12', '2024-06-03T18:45:12.000Z'],
    ['1980-05-17', '1980-05-17T00:00:00.000Z'],
    ['2024-06-03T10:00:00.000Z', '2024-06-03T10:00:00.000Z'],
  ])('parseLegacyDate(%s)', (input, expected) => {
    expect(parseLegacyDate(input)?.toISOString()).toBe(expected);
  });

  it.each(['31/02/2024', 'ayer', '', null, 42])('parseLegacyDate rejects %s', (input) => {
    expect(parseLegacyDate(input)).toBeNull();
  });

  it('normalizes images stored as bytes or as base64 text', () => {
    const jpeg = Buffer.from(PLACEHOLDER_JPEG_BASE64, 'base64');
    expect(normalizeLegacyImage({ data: jpeg, contentType: 'image/jpeg' })?.data.equals(jpeg)).toBe(
      true,
    );
    const asText = Buffer.from(`data:image/jpeg;base64,${PLACEHOLDER_JPEG_BASE64}`, 'latin1');
    expect(
      normalizeLegacyImage({ data: asText, contentType: 'image/jpeg' })?.data.equals(jpeg),
    ).toBe(true);
    expect(normalizeLegacyImage({ contentType: 'image/jpeg' })).toBeNull();
  });
});

describe('import-legacy', () => {
  const dirs: string[] = [];
  afterAll(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(emptyDatabase);

  function writeDump(collections: Record<string, Record<string, unknown>[]>, gzip = false): string {
    const dir = mkdtempSync(join(tmpdir(), 'legacy-dump-'));
    dirs.push(dir);
    for (const [name, docs] of Object.entries(collections)) {
      const bson = Buffer.concat(docs.map((doc) => mongoose.mongo.BSON.serialize(doc)));
      writeFileSync(join(dir, `${name}.bson${gzip ? '.gz' : ''}`), gzip ? gzipSync(bson) : bson);
    }
    return dir;
  }

  const jlo = simulateSubmission('jlo', seededRng(1)).items;
  const legacyDump = () => ({
    professionals: [
      {
        record_id: 1,
        username: 'DraLegado',
        password: 'Antigua1!',
        nombre: 'Legado',
        apellidos: 'Ficticio',
        num_patients: 7,
      },
    ],
    patients: [
      {
        record_id: 4,
        username: '4',
        password: 'claro123',
        fecha_app: '01/03/2024 10:00',
        nombre: 'Paciente',
        apellidos: 'Legado Ficticio',
        sexo: 'mujer',
        nacimiento: '17/05/1980',
        EDSS: 3,
        email: ' Legado@Example.TEST ',
        telefono: 600000000,
        med_responsable: 'Legado Ficticio',
        medico: 1,
        otros_síntomas: 'Ninguno',
        last_activity: '03/06/2024 18:45',
      },
    ],
    pasats: [
      {
        record_id: 4,
        test_id: 2,
        date: '03/06/2024 18:40',
        total_result: 30,
        times: ['00:04'],
        result_increment: [1],
      },
    ],
    jlos: [
      {
        record_id: 4,
        test_id: 1,
        date: '03/06/2024 18:45',
        result: 57,
        totalSelectedLines: jlo.map((i) => i.selectedLines),
        totalCorrectLines: jlo.map((i) => i.correctLines),
        legacyField: true,
      },
    ],
    bvmtrs: [
      {
        record_id: 4,
        test_id: 1,
        date: '02/06/2024 12:00',
        grid_image: {
          data: Buffer.from(PLACEHOLDER_JPEG_BASE64, 'latin1'),
          contentType: 'image/jpeg',
        },
        result_image: {
          data: Buffer.from(PLACEHOLDER_JPEG_BASE64, 'base64'),
          contentType: 'image/jpeg',
        },
        corrected: false,
      },
    ],
  });

  it('reads plain and gzipped BSON dumps', () => {
    const plain = writeDump({ jlos: legacyDump().jlos });
    const gz = writeDump({ jlos: legacyDump().jlos }, true);
    expect(readBsonFile(join(plain, 'jlos.bson'))).toHaveLength(1);
    expect(readBsonFile(join(gz, 'jlos.bson.gz'))[0]).toMatchObject({ result: 57 });
  });

  it('dry run validates and reports without writing', async () => {
    const report = await importLegacyDump({
      dir: writeDump(legacyDump()),
      dryRun: true,
      passwords,
    });
    expect(report).toMatchObject({ professionals: 1, patients: 1, errors: [] });
    expect(report.tests).toMatchObject({ pasat: 1, jlo: 1, bvmt: 1, sdmt: 0 });
    expect(report.warnings.join(' ')).toMatch(/ignored unknown fields legacyField/);
    expect(await Patient.countDocuments()).toBe(0);
  });

  it('converts dates, hashes passwords, keeps phones as strings and fills counters', async () => {
    await importLegacyDump({ dir: writeDump(legacyDump()), dryRun: false, passwords });

    const patient = (await Patient.findOne({ record_id: 4 }).select('+password').lean())!;
    expect(patient.nacimiento.toISOString()).toBe('1980-05-17T00:00:00.000Z');
    expect(patient.last_activity?.toISOString()).toBe('2024-06-03T18:45:00.000Z');
    expect(patient.telefono).toBe('600000000');
    // Lowercase, as the API stores it: reset links are asked for with it (D-087).
    expect(patient.email).toBe('legado@example.test');
    expect(patient.sexo).toBe('Mujer');
    expect(patient.otros_sintomas).toBe('Ninguno');
    expect(patient.password).toMatch(/^\$2b\$/);
    expect(patient.must_change_password).toBe(true);

    const professional = (await Professional.findOne({ record_id: 1 }).lean())!;
    expect(professional.username).toBe('dralegado');
    expect(professional.num_patients).toBe(1);

    const bvmt = serializeTest('bvmt', (await Bvmt.findOne({ record_id: 4 }).lean())!);
    expect(bvmt.grid_image.data).toBe(PLACEHOLDER_JPEG_BASE64);
    expect(bvmt.result_image.data).toBe(PLACEHOLDER_JPEG_BASE64);
    const jloDoc = (await TEST_MODELS.jlo.findOne({ record_id: 4 }).lean())!;
    expect(jloDoc.fully_correct_items).toEqual(expect.any(Number));

    // New ids continue after the imported ones.
    expect(await nextSequence('patient')).toBe(5);
    expect(await nextSequence('pasat:4')).toBe(3);
    expect((await Counter.findById('professional').lean())?.seq).toBe(1);

    // Old credentials still work (re-hashed) but must be changed.
    const session = await login(ctx.app, 'patient', '4', 'claro123');
    expect(session.user.must_change_password).toBe(true);
  });

  it('writes nothing when the dump has problems', async () => {
    const dump = legacyDump();
    dump.patients.push({
      ...dump.patients[0]!,
      record_id: 5,
      username: 'X',
      nacimiento: 'desconocida',
    });
    dump.professionals.push({ ...dump.professionals[0]!, record_id: 2, username: 'dralegado' });
    const failure = await importLegacyDump({
      dir: writeDump(dump),
      dryRun: false,
      passwords,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(LegacyImportError);
    expect((failure as LegacyImportError).report.errors).toEqual(
      expect.arrayContaining([
        'patient 5: unreadable nacimiento',
        'professionals 1 and 2 share a username (case-insensitive)',
      ]),
    );
    expect(await Professional.countDocuments()).toBe(0);
  });

  it('refuses to import into a non-empty database', async () => {
    await seedDevData(passwords, mfa);
    await expect(
      importLegacyDump({ dir: writeDump(legacyDump()), dryRun: false, passwords }),
    ).rejects.toThrow(/not empty/);
  });
});
