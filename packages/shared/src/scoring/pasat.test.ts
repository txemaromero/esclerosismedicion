import { describe, expect, it } from 'vitest';
import { seededRng } from '../random.js';
import { PASAT_CONFIG } from '../test-config.js';
import { generatePasatStimuli, pasatExpectedSums, scorePasat } from './pasat.js';

const REAL_DIGITS = PASAT_CONFIG.real.digits;

/** 37 digits alternating 1, 2 → every expected sum is 3. */
const stimuli = Array.from({ length: REAL_DIGITS }, (_, i) => (i % 2 === 0 ? 1 : 2));
const SUMS = REAL_DIGITS - 1;

function run(answers: (number | null)[], responseMs?: (number | null)[]) {
  return scorePasat({
    stimuli,
    answers,
    responseMs: responseMs ?? answers.map((a) => (a === null ? null : 1000)),
  });
}

describe('generatePasatStimuli', () => {
  it('produces the requested number of digits between 1 and 9, reproducibly', () => {
    const digits = generatePasatStimuli(seededRng(1), REAL_DIGITS);
    expect(digits).toHaveLength(37);
    expect(digits.every((d) => d >= 1 && d <= 9 && Number.isInteger(d))).toBe(true);
    expect(generatePasatStimuli(seededRng(1), REAL_DIGITS)).toEqual(digits);
  });
});

describe('pasatExpectedSums', () => {
  it('adds each digit to the one immediately before it', () => {
    expect(pasatExpectedSums([3, 5, 9, 1])).toEqual([8, 14, 10]);
  });
});

describe('scorePasat', () => {
  it('scores a perfect run: 36 correct, 12 per minute', () => {
    const score = run(Array<number>(SUMS).fill(3));
    expect(score.total_result).toBe(36);
    expect([score.sums_1min, score.sums_2min, score.sums_3min]).toEqual([12, 12, 12]);
    expect(score.total_mistakes).toBe(0);
    expect(score.total_no_responses).toBe(0);
    expect(score.result_increment).toEqual(Array.from({ length: SUMS }, (_, i) => i + 1));
  });

  it('records the response instant relative to the first sum window', () => {
    const score = run(Array<number>(SUMS).fill(3), Array<number>(SUMS).fill(2500));
    expect(score.times[0]).toBe('00:02');
    expect(score.times[11]).toBe('00:57');
    expect(score.times[12]).toBe('01:02');
    expect(score.times[35]).toBe('02:57');
  });

  it('records no responses at the end of their window', () => {
    const score = run(Array<null>(SUMS).fill(null));
    expect(score.total_result).toBe(0);
    expect(score.total_no_responses).toBe(36);
    expect([score.no_responses_1min, score.no_responses_2min, score.no_responses_3min]).toEqual([
      12, 12, 12,
    ]);
    expect(score.times[0]).toBe('00:05');
    expect(score.times[35]).toBe('03:00');
    expect(score.result_increment.every((value) => value === 0)).toBe(true);
  });

  it('assigns items to minutes by the start of their window (items 12/13 and 24/25 split)', () => {
    const answers: (number | null)[] = Array<number>(SUMS).fill(3);
    answers[11] = 7; // item 12 → minute 1
    answers[12] = 7; // item 13 → minute 2
    answers[23] = null; // item 24 → minute 2
    answers[24] = null; // item 25 → minute 3
    answers[35] = 4; // item 36 → minute 3
    const score = run(answers);
    expect([score.mistakes_1min, score.mistakes_2min, score.mistakes_3min]).toEqual([1, 1, 1]);
    expect([score.no_responses_1min, score.no_responses_2min, score.no_responses_3min]).toEqual([
      0, 1, 1,
    ]);
    expect([score.sums_1min, score.sums_2min, score.sums_3min]).toEqual([11, 10, 10]);
    expect(score.total_result).toBe(31);
    expect(score.total_mistakes).toBe(3);
    expect(score.total_no_responses).toBe(2);
    expect(score.total_result + score.total_mistakes + score.total_no_responses).toBe(SUMS);
  });

  it('keeps times and result_increment aligned with the items', () => {
    const answers: (number | null)[] = [3, 9, null, 3, ...Array<number>(SUMS - 4).fill(3)];
    const score = run(answers);
    expect(score.times).toHaveLength(SUMS);
    expect(score.result_increment.slice(0, 5)).toEqual([1, 1, 1, 2, 3]);
  });

  it('scores a trial (6 digits, 5 sums) entirely in minute 1', () => {
    const score = scorePasat({
      stimuli: [2, 7, 1, 1, 9, 4],
      answers: [9, 8, 2, null, 12],
      responseMs: [1200, 3000, 4999, null, 100],
    });
    expect(score.total_result).toBe(3);
    expect(score.sums_1min).toBe(3);
    expect(score.mistakes_1min).toBe(1);
    expect(score.no_responses_1min).toBe(1);
    expect(score.sums_2min + score.sums_3min).toBe(0);
    expect(score.times).toEqual(['00:01', '00:08', '00:14', '00:20', '00:20']);
  });

  it('rejects inconsistent raw data', () => {
    expect(() => run(Array<number>(SUMS - 1).fill(3))).toThrow(RangeError);
    expect(() => run(Array<number>(SUMS).fill(3), Array<null>(SUMS).fill(null))).toThrow(
      /both be present/,
    );
    expect(() => run(Array<number>(SUMS).fill(3), Array<number>(SUMS).fill(5000))).toThrow(
      /outside its window/,
    );
    expect(() => run(Array<number>(SUMS).fill(3), Array<number>(SUMS).fill(-1))).toThrow(
      /outside its window/,
    );
  });
});
