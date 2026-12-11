import { describe, expect, it } from 'vitest';
import { TEST_TYPES, type TestType } from './constants.js';
import { seededRng } from './random.js';
import { type TestSubmissionMap, testSubmissionSchemas } from './schemas/submissions.js';
import {
  matchesIssuedStimuli,
  REAL_STIMULI,
  realStimuliFor,
  submittedAssetIds,
} from './stimuli.js';
import { simulateSubmission, withIssuedStimuli } from './testing/simulate.js';
import { JLO_CONFIG, PASAT_CONFIG, SDMT_CONFIG } from './test-config.js';

const SEED = 123_456_789;

function issued<T extends TestType>(type: T, seed = SEED): TestSubmissionMap[T] {
  return withIssuedStimuli(type, seed, simulateSubmission(type, seededRng(7)));
}

/** Each way of altering the stimuli of a submission while keeping it schema-valid. */
const TAMPER: { [T in TestType]: (s: TestSubmissionMap[T]) => TestSubmissionMap[T] } = {
  pasat: (s) => ({
    ...s,
    stimuli: s.stimuli.map((digit, i) => (i === 0 ? (digit % PASAT_CONFIG.digitMax) + 1 : digit)),
  }),
  sdmt: (s) => ({ ...s, items: [...s.items.slice(1), s.items[0] ?? ''] }),
  clnt: (s) => ({ responses: [...s.responses].reverse() }),
  cowat: (s) => ({ ...s, categoryOrder: [...s.categoryOrder].reverse() }),
  bvmt: (s) => ({ ...s, figureIds: [...s.figureIds].reverse() }),
  jlo: (s) => ({
    items: s.items.map((item, i) =>
      i === 0 ? { ...item, correctLines: item.correctLines[0] === 1 ? [2, 3] : [1, 2] } : item,
    ),
  }),
};

describe('stimuli issued by the server (D-085)', () => {
  it.each(TEST_TYPES)('%s: the same seed always gives the same stimuli', (type) => {
    const assets = submittedAssetIds(type, issued(type));
    expect(realStimuliFor(type, SEED, assets)).toEqual(realStimuliFor(type, SEED, assets));
    expect(realStimuliFor(type, SEED, assets)).toEqual(REAL_STIMULI[type](seededRng(SEED), assets));
  });

  it('gives each real test its full length', () => {
    expect(realStimuliFor('pasat', SEED)).toHaveLength(PASAT_CONFIG.real.digits);
    expect(realStimuliFor('jlo', SEED)).toHaveLength(JLO_CONFIG.real.items);
    const sdmt = realStimuliFor('sdmt', SEED, submittedAssetIds('sdmt', issued('sdmt')));
    expect(sdmt.key).toHaveLength(SDMT_CONFIG.symbolsInKey);
    expect(sdmt.items).toHaveLength(SDMT_CONFIG.real.items);
  });

  it('does not depend on the order of the material manifest', () => {
    const symbols = submittedAssetIds('sdmt', issued('sdmt'));
    expect(realStimuliFor('sdmt', SEED, [...symbols].reverse())).toEqual(
      realStimuliFor('sdmt', SEED, symbols),
    );
    const figures = submittedAssetIds('bvmt', issued('bvmt'));
    expect(realStimuliFor('bvmt', SEED, [...figures].reverse())).toEqual(
      realStimuliFor('bvmt', SEED, figures),
    );
    expect(submittedAssetIds('jlo', issued('jlo'))).toEqual([]);
  });

  it.each(TEST_TYPES)('%s: accepts the issued stimuli and nothing else', (type) => {
    const submission = issued(type);
    expect(testSubmissionSchemas[type].safeParse(submission).success).toBe(true);
    expect(matchesIssuedStimuli(type, SEED, submission)).toBe(true);
    const tamper = TAMPER[type] as (s: TestSubmissionMap[TestType]) => TestSubmissionMap[TestType];
    const tampered = tamper(submission);
    expect(testSubmissionSchemas[type].safeParse(tampered).success).toBe(true);
    expect(matchesIssuedStimuli(type, SEED, tampered)).toBe(false);
  });

  it('a submission generated freely does not pass for a session', () => {
    expect(matchesIssuedStimuli('pasat', SEED, simulateSubmission('pasat', seededRng(7)))).toBe(
      false,
    );
  });

  it('rejects stimuli the generators cannot even produce', () => {
    const sdmt = issued('sdmt');
    const fewSymbols = { ...sdmt, symbolNumberMap: sdmt.symbolNumberMap.slice(0, 2) };
    expect(matchesIssuedStimuli('sdmt', SEED, fewSymbols)).toBe(false);
  });
});
