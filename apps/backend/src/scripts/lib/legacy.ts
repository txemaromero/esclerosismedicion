/**
 * Import of a `mongodump` of the original prototype:
 * String dates → Date, plain-text passwords → bcrypt, telefono Number → String, usernames
 * lowercased, counters filled. Every problem is collected first; nothing is written unless the
 * whole dump is valid. Messages mention record ids only, never names.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { SEXOS, type Sexo, TEST_TYPES, type TestType } from '@esclerosismedicion/shared';
import mongoose from 'mongoose';
import {
  Patient,
  type PatientDoc,
  Professional,
  type ProfessionalDoc,
} from '../../models/people.model.js';
import { AuditLog } from '../../models/system.model.js';
import { TEST_MODELS } from '../../models/tests.model.js';
import { COUNTERS, ensureSequenceAtLeast } from '../../services/counter.service.js';
import { type PasswordService } from '../../services/password.service.js';

type LegacyDoc = Record<string, unknown>;

/** Reads a `.bson` (or `.bson.gz`) file produced by mongodump: a sequence of BSON documents. */
export function readBsonFile(path: string): LegacyDoc[] {
  let buffer = readFileSync(path);
  if (path.endsWith('.gz')) buffer = gunzipSync(buffer);
  const docs: LegacyDoc[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    const size = buffer.readInt32LE(offset);
    if (size < 5 || offset + size > buffer.length) throw new Error(`Corrupt BSON file: ${path}`);
    docs.push(mongoose.mongo.BSON.deserialize(buffer.subarray(offset, offset + size)));
    offset += size;
  }
  return docs;
}

/**
 * Accepts the formats seen in the prototype: Date objects, ISO 8601, `dd/MM/yyyy`,
 * `dd/MM/yyyy HH:mm[:ss]`, `dd-MM-yyyy`. Day-first strings carry no time zone; they are stored
 * as UTC (an error of at most two hours on activity times, none on birth dates).
 */
export function parseLegacyDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const text = value.trim();
  const dayFirst =
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (dayFirst) {
    const [, d, m, y, hh = '0', mm = '0', ss = '0'] = dayFirst;
    const date = new Date(
      Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)),
    );
    return date.getUTCDate() === Number(d) && date.getUTCMonth() === Number(m) - 1 ? date : null;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const date = new Date(text.length === 10 ? `${text}T00:00:00.000Z` : text);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

const asString = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const text = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
  return text.trim() === '' ? null : text.trim();
};

const asInt = (value: unknown): number | null => {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isInteger(number) && number > 0 ? number : null;
};

function asSexo(value: unknown): Sexo | null {
  const text = asString(value)?.toLowerCase();
  if (!text) return null;
  return (
    SEXOS.find((sexo) => sexo.toLowerCase() === text || sexo[0]?.toLowerCase() === text) ?? 'Otro'
  );
}

/** Images were stored as Buffers; some may hold base64 text instead of the JPEG bytes. */
export function normalizeLegacyImage(value: unknown): { data: Buffer; contentType: string } | null {
  if (typeof value !== 'object' || value === null || !('data' in value)) return null;
  const raw = value.data;
  let bytes: Buffer;
  if (Buffer.isBuffer(raw)) bytes = raw;
  else if (raw instanceof mongoose.mongo.Binary) bytes = Buffer.from(raw.buffer);
  else if (typeof raw === 'string') bytes = Buffer.from(raw, 'utf8');
  else return null;
  const asText = bytes.subarray(0, 64).toString('latin1');
  if (asText.startsWith('data:image') || asText.startsWith('/9j/')) {
    const base64 = bytes.toString('latin1').replace(/^data:image\/\w+;base64,/, '');
    bytes = Buffer.from(base64, 'base64');
  }
  const contentType = asString((value as { contentType?: unknown }).contentType) ?? 'image/jpeg';
  return { data: bytes, contentType };
}

const isBcryptHash = (value: string): boolean => /^\$2[aby]\$\d{2}\$.{53}$/.test(value);

export const LEGACY_COLLECTIONS: Record<'patients' | 'professionals' | TestType, string[]> = {
  professionals: ['professionals'],
  patients: ['patients'],
  pasat: ['pasats'],
  sdmt: ['sdmts'],
  clnt: ['clnts', 'clntiis', 'clnt_iis'],
  cowat: ['cowats'],
  bvmt: ['bvmts', 'bvmtrs', 'bvmt_rs'],
  jlo: ['jlos'],
};

function findDumpFile(dir: string, candidates: readonly string[]): string | null {
  const files = readdirSync(dir);
  for (const name of candidates) {
    for (const file of [`${name}.bson`, `${name}.bson.gz`]) {
      if (files.includes(file)) return join(dir, file);
    }
  }
  return null;
}

export interface LegacyImportReport {
  professionals: number;
  patients: number;
  tests: Record<TestType, number>;
  warnings: string[];
  errors: string[];
}

export class LegacyImportError extends Error {
  constructor(readonly report: LegacyImportReport) {
    super(`The dump has ${report.errors.length} problem(s); nothing was imported`);
  }
}

type NewProfessional = Omit<ProfessionalDoc, 'createdAt' | 'updatedAt'>;

/** The part of a Mongoose model needed to validate a document without saving it. */
type Validatable = new (doc: object) => {
  validate(): Promise<unknown>;
};
type NewPatient = Omit<PatientDoc, 'createdAt' | 'updatedAt'>;

export async function importLegacyDump({
  dir,
  dryRun,
  passwords,
}: {
  dir: string;
  dryRun: boolean;
  passwords: PasswordService;
}): Promise<LegacyImportReport> {
  const report: LegacyImportReport = {
    professionals: 0,
    patients: 0,
    tests: { pasat: 0, sdmt: 0, clnt: 0, cowat: 0, bvmt: 0, jlo: 0 },
    warnings: [],
    errors: [],
  };
  const load = (key: keyof typeof LEGACY_COLLECTIONS): LegacyDoc[] => {
    const file = findDumpFile(dir, LEGACY_COLLECTIONS[key]);
    if (!file) {
      report.warnings.push(`No dump file for ${key} (${LEGACY_COLLECTIONS[key].join(', ')})`);
      return [];
    }
    return readBsonFile(file);
  };
  const hash = async (value: unknown, label: string): Promise<string> => {
    const plain = asString(value);
    if (!plain) {
      report.errors.push(`${label}: missing password`);
      return '';
    }
    return isBcryptHash(plain) ? plain : passwords.hash(plain);
  };

  if (
    !dryRun &&
    ((await Patient.countDocuments()) > 0 || (await Professional.countDocuments()) > 0)
  ) {
    throw new Error('The target database is not empty');
  }

  // --- Professionals ---------------------------------------------------------------------------
  const professionals: NewProfessional[] = [];
  for (const doc of load('professionals')) {
    const recordId = asInt(doc.record_id);
    const label = `professional ${recordId ?? '?'}`;
    if (!recordId) {
      report.errors.push('professional without a valid record_id');
      continue;
    }
    professionals.push({
      record_id: recordId,
      username: (asString(doc.username) ?? '').toLowerCase(),
      password: await hash(doc.password, label),
      nombre: asString(doc.nombre) ?? '',
      apellidos: asString(doc.apellidos) ?? '',
      sexo: asSexo(doc.sexo),
      nacimiento: parseLegacyDate(doc.nacimiento),
      // Lowercase, as the API stores it: reset links are asked for with it (D-087).
      email: asString(doc.email)?.toLowerCase() ?? null,
      telefono: asString(doc.telefono),
      num_patients: 0,
      // Passwords were stored in clear text: everybody must choose a new one (D-033).
      must_change_password: true,
    });
  }

  // --- Patients --------------------------------------------------------------------------------
  const patients: NewPatient[] = [];
  for (const doc of load('patients')) {
    const recordId = asInt(doc.record_id);
    const label = `patient ${recordId ?? '?'}`;
    const nacimiento = parseLegacyDate(doc.nacimiento);
    const medico = asInt(doc.medico);
    const edss = Number(doc.EDSS);
    if (!recordId) report.errors.push('patient without a valid record_id');
    if (!nacimiento) report.errors.push(`${label}: unreadable nacimiento`);
    if (!medico) report.errors.push(`${label}: missing medico`);
    if (!(edss >= 0 && edss <= 10)) report.errors.push(`${label}: EDSS out of range`);
    if (!recordId || !nacimiento || !medico) continue;
    const fechaApp = parseLegacyDate(doc.fecha_app);
    if (!fechaApp) report.warnings.push(`${label}: unreadable fecha_app, using the import date`);
    patients.push({
      record_id: recordId,
      username: (asString(doc.username) ?? String(recordId)).toLowerCase(),
      password: await hash(doc.password, label),
      fecha_app: fechaApp ?? new Date(),
      nombre: asString(doc.nombre) ?? '',
      apellidos: asString(doc.apellidos) ?? '',
      sexo: asSexo(doc.sexo) ?? 'Otro',
      nacimiento,
      EDSS: edss,
      // Lowercase, as the API stores it: reset links are asked for with it (D-087).
      email: asString(doc.email)?.toLowerCase() ?? null,
      telefono: asString(doc.telefono),
      med_responsable: asString(doc.med_responsable) ?? '',
      medico,
      otros_sintomas: asString(doc.otros_sintomas ?? doc['otros_síntomas']),
      last_activity: parseLegacyDate(doc.last_activity),
      must_change_password: true,
      fecha_baja: null,
    });
  }

  for (const [label, people] of [
    ['professional', professionals],
    ['patient', patients],
  ] as const) {
    const seen = new Map<string, number>();
    for (const person of people) {
      const other = seen.get(person.username);
      if (!person.username) report.errors.push(`${label} ${person.record_id}: missing username`);
      else if (other !== undefined) {
        report.errors.push(
          `${label}s ${other} and ${person.record_id} share a username (case-insensitive)`,
        );
      } else seen.set(person.username, person.record_id);
    }
  }
  const professionalIds = new Set(professionals.map((p) => p.record_id));
  for (const patient of patients) {
    if (!professionalIds.has(patient.medico)) {
      report.warnings.push(
        `patient ${patient.record_id}: professional ${patient.medico} not in the dump`,
      );
    }
  }

  // --- Tests -----------------------------------------------------------------------------------
  const tests = {} as Record<TestType, Record<string, unknown>[]>;
  for (const type of TEST_TYPES) {
    const knownPaths = new Set(Object.keys(TEST_MODELS[type].schema.paths));
    const dropped = new Set<string>();
    tests[type] = [];
    for (const doc of load(type)) {
      const recordId = asInt(doc.record_id);
      const testId = asInt(doc.test_id);
      const date = parseLegacyDate(doc.date);
      const label = `${type} ${recordId ?? '?'}/${testId ?? '?'}`;
      if (!recordId || !testId || !date) {
        report.errors.push(`${label}: invalid record_id, test_id or date`);
        continue;
      }
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(doc)) {
        if (key === '_id' || key === '__v' || key === 'createdAt' || key === 'updatedAt') continue;
        if (!knownPaths.has(key) && !knownPaths.has(`${key}.0`) && !key.startsWith('responses')) {
          dropped.add(key);
          continue;
        }
        out[key] = value;
      }
      Object.assign(out, { record_id: recordId, test_id: testId, date });
      if (type === 'bvmt') {
        const grid = normalizeLegacyImage(doc.grid_image);
        const result = normalizeLegacyImage(doc.result_image);
        if (!grid || !result) report.errors.push(`${label}: unreadable images`);
        Object.assign(out, {
          grid_image: grid,
          result_image: result,
          corrected: doc.corrected === true,
        });
        out.corrected_at = parseLegacyDate(doc.corrected_at);
      }
      if (
        type === 'jlo' &&
        Array.isArray(doc.totalSelectedLines) &&
        Array.isArray(doc.totalCorrectLines)
      ) {
        const selected = doc.totalSelectedLines as number[][];
        const correct = doc.totalCorrectLines as number[][];
        out.fully_correct_items = selected.filter((pair, i) =>
          pair.every((line) => correct[i]?.includes(line)),
        ).length;
      }
      tests[type].push(out);
    }
    if (dropped.size > 0)
      report.warnings.push(`${type}: ignored unknown fields ${[...dropped].join(', ')}`);
    report.tests[type] = tests[type].length;
  }

  // Validate every document against the current schemas before writing anything.
  const validate = async (
    model: Validatable,
    docs: object[],
    label: (doc: object) => string,
  ): Promise<void> => {
    for (const doc of docs) {
      try {
        await new model(doc).validate();
      } catch (error) {
        const fields =
          error instanceof mongoose.Error.ValidationError
            ? `invalid ${Object.keys(error.errors).join(', ')}`
            : error instanceof Error
              ? error.name
              : 'invalid document';
        report.errors.push(`${label(doc)}: ${fields}`);
      }
    }
  };
  const id = (doc: object): string => String((doc as { record_id?: unknown }).record_id);
  await validate(Professional, professionals, (d) => `professional ${id(d)}`);
  await validate(Patient, patients, (d) => `patient ${id(d)}`);
  for (const type of TEST_TYPES) {
    await validate(
      TEST_MODELS[type],
      tests[type],
      (d) => `${type} ${id(d)}/${String((d as { test_id?: unknown }).test_id)}`,
    );
  }

  report.professionals = professionals.length;
  report.patients = patients.length;
  if (report.errors.length > 0) throw new LegacyImportError(report);
  if (dryRun) return report;

  // --- Write -----------------------------------------------------------------------------------
  for (const professional of professionals) {
    professional.num_patients = patients.filter((p) => p.medico === professional.record_id).length;
  }
  await Professional.insertMany(professionals);
  await Patient.insertMany(patients);
  for (const type of TEST_TYPES) {
    if (tests[type].length > 0) await TEST_MODELS[type].insertMany(tests[type]);
  }

  const maxOf = (values: number[]): number => values.reduce((max, v) => Math.max(max, v), 0);
  await ensureSequenceAtLeast(COUNTERS.professional, maxOf(professionals.map((p) => p.record_id)));
  await ensureSequenceAtLeast(COUNTERS.patient, maxOf(patients.map((p) => p.record_id)));
  for (const type of TEST_TYPES) {
    const maxByPatient = new Map<number, number>();
    for (const test of tests[type]) {
      const recordId = test.record_id as number;
      maxByPatient.set(recordId, Math.max(maxByPatient.get(recordId) ?? 0, test.test_id as number));
    }
    for (const [recordId, max] of maxByPatient) {
      await ensureSequenceAtLeast(COUNTERS.test(type, recordId), max);
    }
  }
  await AuditLog.create({
    actorType: 'system',
    actorRecordId: null,
    action: 'legacy_import',
    targetType: null,
    targetRecordId: null,
    at: new Date(),
    ip: null,
  });
  return report;
}
