import { type TestType } from '../constants.js';
import { MAX_SCORES, RESULTS_CONFIG } from '../test-config.js';
import { type BvmtRecord, type TypedTestRecord } from '../types/records.js';
import { BVMT_CORRECTION_FIELDS, type BvmtCorrection } from './bvmt.js';

export interface TestTotal {
  score: number | null;
  maxScore: number | null;
  /** BVMT-R waiting for the professional's correction. */
  pending: boolean;
}

/**
 * The single total shown to the patient (and in the professional's list views).
 * COWAT has no single score in the original design; its total is the sum of the three categories (D-026).
 */
export function testTotal(entry: TypedTestRecord): TestTotal {
  const maxScore = MAX_SCORES[entry.type];
  switch (entry.type) {
    case 'pasat':
    case 'sdmt':
    case 'clnt':
      return { score: entry.record.total_result, maxScore, pending: false };
    case 'cowat': {
      const { animalesCount, palabrasPCount, palabrasPsinECount } = entry.record;
      return {
        score: animalesCount + palabrasPCount + palabrasPsinECount,
        maxScore,
        pending: false,
      };
    }
    case 'bvmt':
      return entry.record.corrected
        ? { score: entry.record.result, maxScore, pending: false }
        : { score: null, maxScore, pending: true };
    case 'jlo':
      return { score: entry.record.result, maxScore, pending: false };
  }
}

export interface SdmtDrop {
  test_id: number;
  previous: number;
  current: number;
  drop: number;
}

/**
 * SDMT clinical alert: a result 4 or more points lower than the previous SDMT may indicate
 * cognitive worsening. Input in any order; compared by `test_id`.
 */
export function detectSdmtDrops(
  records: readonly { test_id: number; total_result: number }[],
  threshold: number = RESULTS_CONFIG.sdmtClinicalDropThreshold,
): SdmtDrop[] {
  const ordered = [...records].sort((a, b) => a.test_id - b.test_id);
  const drops: SdmtDrop[] = [];
  for (let i = 1; i < ordered.length; i++) {
    const previous = ordered[i - 1] as { total_result: number };
    const current = ordered[i] as { test_id: number; total_result: number };
    const drop = previous.total_result - current.total_result;
    if (drop >= threshold) {
      drops.push({
        test_id: current.test_id,
        previous: previous.total_result,
        current: current.total_result,
        drop,
      });
    }
  }
  return drops;
}

/** Accumulated count of each correction category over all corrected BVMT-R tests. */
export function bvmtCategoryTotals(records: readonly BvmtRecord[]): BvmtCorrection {
  const totals: BvmtCorrection = {
    correct: 0,
    correct_badPlaced: 0,
    similar_correctPlaced: 0,
    errors: 0,
  };
  for (const record of records) {
    if (!record.corrected) continue;
    for (const field of BVMT_CORRECTION_FIELDS) {
      totals[field] += record[field] ?? 0;
    }
  }
  return totals;
}

export interface TestAvailability {
  available: boolean;
  /** When the test becomes available again; `null` if it already is. */
  nextAvailableAt: Date | null;
}

/** Days between two real tests of each type set for one patient; missing = hospital value. */
export type TestPeriodicity = Partial<Record<TestType, number>>;

/**
 * Period of a test for a patient (D-089): what the professional set for that patient and test,
 * or else the hospital's (`TEST_PERIOD_DAYS`).
 */
export function effectivePeriodDays(
  periodicity: TestPeriodicity | null | undefined,
  type: TestType,
  defaultDays: number,
): number {
  return periodicity?.[type] ?? defaultDays;
}

/**
 * Periodicity of the real tests (D-086): at least `periodDays` days between two real tests of the
 * same type. 0 disables the rule, so every test is always available. Trials are never limited.
 */
export function testAvailability(
  lastTestDate: Date | null,
  now: Date,
  periodDays: number,
): TestAvailability {
  if (periodDays <= 0 || lastTestDate === null) {
    return { available: true, nextAvailableAt: null };
  }
  const next = new Date(lastTestDate.getTime() + periodDays * 86_400_000);
  return next <= now
    ? { available: true, nextAvailableAt: null }
    : { available: false, nextAvailableAt: next };
}
