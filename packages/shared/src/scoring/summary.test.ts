import { describe, expect, it } from 'vitest';
import { seededRng } from '../random.js';
import { simulateSubmission } from '../testing/simulate.js';
import { type BvmtRecord, type TestRecordBase } from '../types/records.js';
import { computeTestRecordFields } from './records.js';
import {
  bvmtCategoryTotals,
  detectSdmtDrops,
  effectivePeriodDays,
  testAvailability,
  testTotal,
} from './summary.js';

const base: TestRecordBase = { record_id: 1, test_id: 1, date: '2026-01-15T10:00:00.000Z' };

function bvmt(overrides: Partial<BvmtRecord>): BvmtRecord {
  return {
    ...base,
    ...computeTestRecordFields.bvmt(simulateSubmission('bvmt', seededRng(1))),
    ...overrides,
  };
}

describe('testTotal', () => {
  it('uses total_result for PASAT, SDMT and CLNT-II with their maximum', () => {
    const pasat = {
      ...base,
      ...computeTestRecordFields.pasat(simulateSubmission('pasat', seededRng(1))),
    };
    expect(testTotal({ type: 'pasat', record: pasat })).toEqual({
      score: pasat.total_result,
      maxScore: 36,
      pending: false,
    });
    const sdmt = {
      ...base,
      ...computeTestRecordFields.sdmt(simulateSubmission('sdmt', seededRng(1))),
    };
    expect(testTotal({ type: 'sdmt', record: sdmt }).maxScore).toBe(110);
    const clnt = {
      ...base,
      ...computeTestRecordFields.clnt(simulateSubmission('clnt', seededRng(1))),
    };
    expect(testTotal({ type: 'clnt', record: clnt })).toMatchObject({
      score: clnt.total_result,
      maxScore: 40,
    });
  });

  it('adds up the three COWAT categories and has no maximum', () => {
    const cowat = {
      ...base,
      ...computeTestRecordFields.cowat(simulateSubmission('cowat', seededRng(1))),
    };
    expect(testTotal({ type: 'cowat', record: cowat })).toEqual({
      score: cowat.animalesCount + cowat.palabrasPCount + cowat.palabrasPsinECount,
      maxScore: null,
      pending: false,
    });
  });

  it('marks an uncorrected BVMT-R as pending and a corrected one with its result', () => {
    expect(testTotal({ type: 'bvmt', record: bvmt({}) })).toEqual({
      score: null,
      maxScore: 12,
      pending: true,
    });
    expect(testTotal({ type: 'bvmt', record: bvmt({ corrected: true, result: 9 }) })).toEqual({
      score: 9,
      maxScore: 12,
      pending: false,
    });
  });

  it('uses the JLO line count out of 60', () => {
    const jlo = {
      ...base,
      ...computeTestRecordFields.jlo(simulateSubmission('jlo', seededRng(1))),
    };
    expect(testTotal({ type: 'jlo', record: jlo })).toEqual({
      score: jlo.result,
      maxScore: 60,
      pending: false,
    });
  });
});

describe('detectSdmtDrops', () => {
  it('flags drops of 4 or more points with respect to the previous test', () => {
    const drops = detectSdmtDrops([
      { test_id: 3, total_result: 46 },
      { test_id: 1, total_result: 55 },
      { test_id: 2, total_result: 50 },
      { test_id: 4, total_result: 43 },
      { test_id: 5, total_result: 50 },
    ]);
    expect(drops).toEqual([
      { test_id: 2, previous: 55, current: 50, drop: 5 },
      { test_id: 3, previous: 50, current: 46, drop: 4 },
    ]);
  });

  it('accepts a custom threshold and needs at least two tests', () => {
    expect(detectSdmtDrops([{ test_id: 1, total_result: 40 }])).toEqual([]);
    expect(
      detectSdmtDrops(
        [
          { test_id: 1, total_result: 40 },
          { test_id: 2, total_result: 38 },
        ],
        2,
      ),
    ).toHaveLength(1);
  });
});

describe('bvmtCategoryTotals', () => {
  it('adds up the corrected tests only', () => {
    const totals = bvmtCategoryTotals([
      bvmt({
        corrected: true,
        correct: 4,
        correct_badPlaced: 1,
        similar_correctPlaced: 0,
        errors: 1,
        result: 9,
      }),
      bvmt({
        corrected: true,
        correct: 2,
        correct_badPlaced: 2,
        similar_correctPlaced: 1,
        errors: 1,
        result: 7,
      }),
      bvmt({}),
    ]);
    expect(totals).toEqual({
      correct: 6,
      correct_badPlaced: 3,
      similar_correctPlaced: 1,
      errors: 2,
    });
  });
});

describe('testAvailability (D-086)', () => {
  const now = new Date('2026-06-01T00:00:00Z');

  it('always allows tests while the period is 0 (default)', () => {
    expect(testAvailability(new Date('2026-05-31T00:00:00Z'), now, 0)).toEqual({
      available: true,
      nextAvailableAt: null,
    });
  });

  it('enforces the minimum interval when a period is set', () => {
    expect(testAvailability(new Date('2026-05-20T00:00:00Z'), now, 30)).toEqual({
      available: false,
      nextAvailableAt: new Date('2026-06-19T00:00:00Z'),
    });
    expect(testAvailability(new Date('2026-05-02T00:00:00Z'), now, 30).available).toBe(true);
    expect(testAvailability(new Date('2026-04-01T00:00:00Z'), now, 30).available).toBe(true);
    expect(testAvailability(null, now, 30).available).toBe(true);
  });
});

describe('effectivePeriodDays (D-089)', () => {
  it('takes the period set for the patient and test, or else the hospital one', () => {
    const periodicity = { sdmt: 90, pasat: 0 };
    expect(effectivePeriodDays(periodicity, 'sdmt', 365)).toBe(90);
    expect(effectivePeriodDays(periodicity, 'pasat', 365)).toBe(0);
    expect(effectivePeriodDays(periodicity, 'jlo', 365)).toBe(365);
    expect(effectivePeriodDays(undefined, 'jlo', 30)).toBe(30);
    expect(effectivePeriodDays(null, 'jlo', 0)).toBe(0);
  });
});
