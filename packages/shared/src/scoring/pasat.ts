import { type Rng, randomInt } from '../random.js';
import { PASAT_CONFIG } from '../test-config.js';
import { formatMmSs } from '../time.js';

/**
 * Raw PASAT data captured by the client.
 * - `stimuli`: the digits presented (n digits → n − 1 sums).
 * - `answers[i]`: button pressed for sum i (stimuli[i] + stimuli[i + 1]); `null` = no response.
 *   Only the first press per item counts.
 * - `responseMs[i]`: milliseconds from the start of sum i's window to the press; `null` iff the
 *   answer is `null`.
 */
export interface PasatRawData {
  stimuli: readonly number[];
  answers: readonly (number | null)[];
  responseMs: readonly (number | null)[];
}

export interface PasatScore {
  total_result: number;
  /** Clock time (`mm:ss`) of each response or window expiry, from the first sum's window. */
  times: string[];
  /** Cumulative correct sums after each item; same length as `times`. */
  result_increment: number[];
  sums_1min: number;
  sums_2min: number;
  sums_3min: number;
  total_no_responses: number;
  no_responses_1min: number;
  no_responses_2min: number;
  no_responses_3min: number;
  total_mistakes: number;
  mistakes_1min: number;
  mistakes_2min: number;
  mistakes_3min: number;
}

export function generatePasatStimuli(rng: Rng, digits: number): number[] {
  return Array.from({ length: digits }, () =>
    randomInt(rng, PASAT_CONFIG.digitMin, PASAT_CONFIG.digitMax),
  );
}

/** Expected answer for each item: each digit plus the one immediately before it. */
export function pasatExpectedSums(stimuli: readonly number[]): number[] {
  return stimuli.slice(1).map((digit, i) => digit + (stimuli[i] ?? 0));
}

/**
 * Scores a PASAT run.
 *
 * Timeline (D-015): sum i's window is [i·interval, (i+1)·interval) measured from the moment the
 * answer matrix appears (second digit). Its minute is the minute in which the window starts, so
 * with 5 s per sum: minute 1 = sums 1–12, minute 2 = 13–24, minute 3 = 25–36.
 */
export function scorePasat(
  data: PasatRawData,
  intervalMs: number = PASAT_CONFIG.intervalMs,
): PasatScore {
  const expected = pasatExpectedSums(data.stimuli);
  if (data.answers.length !== expected.length || data.responseMs.length !== expected.length) {
    throw new RangeError(
      `PASAT needs ${expected.length} answers and response times for ${data.stimuli.length} digits`,
    );
  }

  const correctByMinute = [0, 0, 0];
  const mistakesByMinute = [0, 0, 0];
  const noResponsesByMinute = [0, 0, 0];
  const times: string[] = [];
  const resultIncrement: number[] = [];
  let correct = 0;

  expected.forEach((expectedSum, i) => {
    const answer = data.answers[i] ?? null;
    const responseMs = data.responseMs[i] ?? null;
    if ((answer === null) !== (responseMs === null)) {
      throw new RangeError(`PASAT item ${i + 1}: answer and response time must both be present`);
    }
    if (responseMs !== null && (responseMs < 0 || responseMs >= intervalMs)) {
      throw new RangeError(`PASAT item ${i + 1}: response time outside its window`);
    }

    const windowStartSeconds = (i * intervalMs) / 1000;
    const minute = Math.min(Math.floor(windowStartSeconds / 60), PASAT_CONFIG.minuteBuckets - 1);

    if (answer === null) {
      noResponsesByMinute[minute] = (noResponsesByMinute[minute] ?? 0) + 1;
      times.push(formatMmSs(windowStartSeconds + intervalMs / 1000));
    } else {
      if (answer === expectedSum) {
        correct++;
        correctByMinute[minute] = (correctByMinute[minute] ?? 0) + 1;
      } else {
        mistakesByMinute[minute] = (mistakesByMinute[minute] ?? 0) + 1;
      }
      times.push(formatMmSs(windowStartSeconds + (responseMs ?? 0) / 1000));
    }
    resultIncrement.push(correct);
  });

  const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
  const [c1 = 0, c2 = 0, c3 = 0] = correctByMinute;
  const [n1 = 0, n2 = 0, n3 = 0] = noResponsesByMinute;
  const [m1 = 0, m2 = 0, m3 = 0] = mistakesByMinute;

  return {
    total_result: correct,
    times,
    result_increment: resultIncrement,
    sums_1min: c1,
    sums_2min: c2,
    sums_3min: c3,
    total_no_responses: sum(noResponsesByMinute),
    no_responses_1min: n1,
    no_responses_2min: n2,
    no_responses_3min: n3,
    total_mistakes: sum(mistakesByMinute),
    mistakes_1min: m1,
    mistakes_2min: m2,
    mistakes_3min: m3,
  };
}
