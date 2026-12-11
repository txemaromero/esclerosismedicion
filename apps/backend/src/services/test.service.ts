import { randomInt } from 'node:crypto';
import {
  type BvmtCorrectionRequest,
  type BvmtRecord,
  computeBvmtResult,
  computeTestRecordFields,
  effectivePeriodDays,
  type JpegImage,
  type PatientExport,
  type PatientPeriodicity,
  type PatientResultEntry,
  type PatientResultsResponse,
  type SaveTestResponse,
  TEST_TYPES,
  type TestRecordMap,
  testSubmissionSchemas,
  type TestSubmissionMap,
  matchesIssuedStimuli,
  testAvailability,
  type TestAvailabilityEntry,
  type TestAvailabilityResponse,
  type TestSessionResponse,
  testTotal,
  type TestType,
  type TypedTestRecord,
} from '@esclerosismedicion/shared';
import { AppError, parseOrThrow } from '../errors.js';
import { Patient } from '../models/people.model.js';
import { Bvmt, TEST_MODELS, TestSession } from '../models/tests.model.js';
import { COUNTERS, nextSequence } from './counter.service.js';
import { periodicityOf, serializeTest } from './dto.js';

/** Fields needed to compute the single total shown to the patient (no details, no images). */
const SCORE_FIELDS: Record<TestType, string[]> = {
  pasat: ['total_result'],
  sdmt: ['total_result'],
  clnt: ['total_result'],
  cowat: ['animalesCount', 'palabrasPCount', 'palabrasPsinECount'],
  bvmt: ['corrected', 'result'],
  jlo: ['result'],
};

function recompute<T extends TestType>(type: T, body: unknown) {
  const submission = parseOrThrow(testSubmissionSchemas[type], body) as TestSubmissionMap[T];
  return computeTestRecordFields[type](submission);
}

const toStoredImage = (image: JpegImage) => ({
  contentType: image.contentType,
  data: Buffer.from(image.data, 'base64'),
});

function entryFor(type: TestType, record: { test_id: number; date: Date }): PatientResultEntry {
  const { score, maxScore, pending } = testTotal({ type, record } as unknown as TypedTestRecord);
  return {
    type,
    test_id: record.test_id,
    date: record.date.toISOString(),
    puntuacion: score,
    puntuacion_maxima: maxScore,
    pendiente: pending,
  };
}

/**
 * Time to finish a real test and save it, retries included (D-060): the longest test takes a
 * few minutes, but a patient may lose the connection and press «Reintentar» later that day.
 */
export const TEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface SavedTest {
  entry: SaveTestResponse;
  /** False when the session had already saved it (a repeated request). */
  created: boolean;
}

type PeriodicityEntry = TestAvailabilityEntry & { propio: boolean };

export class TestService {
  /**
   * The hospital's minimum days between two real tests of the same type; 0 = no limit (D-086).
   * The professional may set another for a patient and test (D-089).
   */
  constructor(private readonly defaultPeriodDays = 0) {}

  /** Period of a test for a patient: the one set for them, or the hospital's (D-089). */
  private async periodDays(recordId: number, type: TestType): Promise<number> {
    const patient = await Patient.findOne({ record_id: recordId }).select('periodicidad').lean();
    return effectivePeriodDays(patient?.periodicidad, type, this.defaultPeriodDays);
  }

  /** Date of the patient's latest real test of `type`. */
  private async lastTestDate(recordId: number, type: TestType): Promise<Date | null> {
    const last = await TEST_MODELS[type]
      .findOne({ record_id: recordId })
      .sort({ date: -1 })
      .select('date')
      .lean();
    return last?.date ?? null;
  }

  /** Period and availability of each test for a patient (D-086, D-089). */
  private async periodicityEntries(recordId: number): Promise<Record<TestType, PeriodicityEntry>> {
    const now = new Date();
    const patient = await Patient.findOne({ record_id: recordId }).select('periodicidad').lean();
    const periodicity = periodicityOf(patient ?? {});
    const entries = await Promise.all(
      TEST_TYPES.map(async (type): Promise<[TestType, PeriodicityEntry]> => {
        const periodDays = effectivePeriodDays(periodicity, type, this.defaultPeriodDays);
        const { available, nextAvailableAt } = testAvailability(
          await this.lastTestDate(recordId, type),
          now,
          periodDays,
        );
        return [
          type,
          {
            disponible: available,
            disponible_desde: nextAvailableAt?.toISOString() ?? null,
            dias: periodDays,
            propio: type in periodicity,
          },
        ];
      }),
    );
    return Object.fromEntries(entries) as Record<TestType, PeriodicityEntry>;
  }

  /** Which real tests the patient can start now. */
  async availability(recordId: number): Promise<TestAvailabilityResponse> {
    const entries = await this.periodicityEntries(recordId);
    const tests = Object.fromEntries(
      TEST_TYPES.map((type) => {
        const { propio: _propio, ...entry } = entries[type];
        return [type, entry];
      }),
    ) as TestAvailabilityResponse['tests'];
    return { tests };
  }

  /** The periodicity of a patient for the professional: the period of each test and why. */
  async periodicity(recordId: number): Promise<PatientPeriodicity> {
    return {
      dias_hospital: this.defaultPeriodDays,
      tests: await this.periodicityEntries(recordId),
    };
  }

  /**
   * Starts a real test (D-085): a random seed that fixes its stimuli. Unused sessions simply
   * expire; how many can be started is limited per patient (`testSessions` limiter).
   */
  async startSession(recordId: number, type: TestType): Promise<TestSessionResponse> {
    const last = await this.lastTestDate(recordId, type);
    const periodDays = await this.periodDays(recordId, type);
    if (!testAvailability(last, new Date(), periodDays).available) {
      throw new AppError('TEST_NOT_AVAILABLE');
    }
    const expiresAt = new Date(Date.now() + TEST_SESSION_TTL_MS);
    const session = await TestSession.create({
      record_id: recordId,
      type,
      seed: randomInt(0, 2 ** 32),
      expiresAt,
      usedAt: null,
      test_id: null,
    });
    return {
      id: session._id.toString(),
      type,
      seed: session.seed,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Saves the result of a session of this patient, only if its stimuli are those of the seed.
   * A session saves one test; asking again (a lost answer, «Reintentar») returns that test.
   */
  async submitSession(recordId: number, sessionId: string, body: unknown): Promise<SavedTest> {
    const session = /^[a-f0-9]{24}$/.test(sessionId)
      ? await TestSession.findOne({ _id: sessionId, record_id: recordId }).lean()
      : null;
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      throw new AppError('TEST_SESSION_EXPIRED');
    }
    const { type } = session;
    if (session.test_id !== null) {
      return { entry: await this.savedEntry(recordId, type, session.test_id), created: false };
    }
    const submission: TestSubmissionMap[TestType] = parseOrThrow(testSubmissionSchemas[type], body);
    if (!matchesIssuedStimuli(type, session.seed, submission)) {
      throw new AppError('VALIDATION_ERROR', [{ path: '', code: 'STIMULI_MISMATCH' }]);
    }
    // Two sessions of the same test started at once (two tabs): with a period, only one counts.
    if ((await this.periodDays(recordId, type)) > 0) {
      const last = await this.lastTestDate(recordId, type);
      if (last && session.createdAt && last >= session.createdAt) {
        throw new AppError('TEST_NOT_AVAILABLE');
      }
    }
    // Claim the session: of two requests at once, only one saves.
    const claimed = await TestSession.findOneAndUpdate(
      { _id: session._id, usedAt: null },
      { $set: { usedAt: new Date() } },
    );
    if (!claimed) throw new AppError('TEST_SESSION_EXPIRED');
    try {
      const entry = await this.store(recordId, type, submission);
      await TestSession.updateOne({ _id: session._id }, { $set: { test_id: entry.test_id } });
      return { entry, created: true };
    } catch (error) {
      await TestSession.updateOne({ _id: session._id }, { $set: { usedAt: null } });
      throw error;
    }
  }

  private async savedEntry(
    recordId: number,
    type: TestType,
    testId: number,
  ): Promise<SaveTestResponse> {
    const doc = await TEST_MODELS[type]
      .findOne({ record_id: recordId, test_id: testId })
      .select(['test_id', 'date', ...SCORE_FIELDS[type]].join(' '))
      .lean();
    if (!doc) throw new AppError('TEST_SESSION_EXPIRED');
    return entryFor(type, doc);
  }

  /**
   * Stores a REAL test (trials never reach the server), only through `submitSession`. The score
   * is always recomputed from the raw data with `packages/shared` (fix #7); `test_id` comes from
   * an atomic counter (fix #5); `last_activity` is updated in the same request (fix #6).
   */
  private async store(recordId: number, type: TestType, body: unknown): Promise<SaveTestResponse> {
    const fields: Record<string, unknown> = { ...recompute(type, body) };
    if (type === 'bvmt') {
      const bvmt = fields as unknown as Pick<BvmtRecord, 'grid_image' | 'result_image'>;
      fields.grid_image = toStoredImage(bvmt.grid_image);
      fields.result_image = toStoredImage(bvmt.result_image);
    }
    const testId = await nextSequence(COUNTERS.test(type, recordId));
    const date = new Date();
    await TEST_MODELS[type].create({ ...fields, record_id: recordId, test_id: testId, date });
    await Patient.updateOne({ record_id: recordId }, { $set: { last_activity: date } });
    return entryFor(type, { ...fields, test_id: testId, date });
  }

  /** Patient view: one total per attempt, never details (requirement 2.3.6). */
  async patientResults(recordId: number): Promise<PatientResultsResponse> {
    const lists = await Promise.all(
      TEST_TYPES.map(async (type) => {
        const docs = await TEST_MODELS[type]
          .find({ record_id: recordId })
          .select(['-_id', 'test_id', 'date', ...SCORE_FIELDS[type]].join(' '))
          .sort({ test_id: 1 })
          .lean();
        return docs.map((doc) => entryFor(type, doc));
      }),
    );
    return {
      results: Object.fromEntries(TEST_TYPES.map((type, i) => [type, lists[i] ?? []])) as Record<
        TestType,
        PatientResultEntry[]
      >,
    };
  }

  /** Professional view: every test of a type, full detail, ordered by test_id. */
  async list<T extends TestType>(recordId: number, type: T): Promise<TestRecordMap[T][]> {
    const docs = await TEST_MODELS[type].find({ record_id: recordId }).sort({ test_id: 1 }).lean();
    return docs.map((doc) => serializeTest(type, doc));
  }

  /** Every test of every type (export of the patient's data, D-084). */
  async exportAll(recordId: number): Promise<PatientExport['tests']> {
    const entries = await Promise.all(
      TEST_TYPES.map(async (type) => [type, await this.list(recordId, type)] as const),
    );
    return Object.fromEntries(entries) as PatientExport['tests'];
  }

  /** Manual BVMT-R correction: once, by the patient's professional; the total is computed here. */
  async correctBvmt(
    professionalId: number,
    recordId: number,
    testId: number,
    correction: BvmtCorrectionRequest,
  ): Promise<BvmtRecord> {
    const updated = await Bvmt.findOneAndUpdate(
      { record_id: recordId, test_id: testId, corrected: false },
      {
        $set: {
          ...correction,
          result: computeBvmtResult(correction),
          corrected: true,
          corrected_by: professionalId,
          corrected_at: new Date(),
        },
      },
      { returnDocument: 'after' },
    ).lean();
    if (updated) return serializeTest('bvmt', updated);
    const exists = await Bvmt.exists({ record_id: recordId, test_id: testId });
    throw new AppError(exists ? 'ALREADY_CORRECTED' : 'NOT_FOUND');
  }
}
