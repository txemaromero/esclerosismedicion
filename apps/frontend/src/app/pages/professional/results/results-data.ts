import { parseMmSs, type TestRecordMap, type TestType } from '@esclerosismedicion/shared';
import { type Point } from 'chart.js';
import { ES } from '../../../i18n/es';

/** The tests of one type, tagged so that `data.type === 'pasat'` narrows `records`. */
export type ResultsData = {
  [K in TestType]: { type: K; records: TestRecordMap[K][] };
}[TestType];

const dateFormat = new Intl.DateTimeFormat(ES.dates.locale, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** dd/mm/yyyy in local time, like the DatePipe used elsewhere. */
export function shortDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

/** "PASAT 2": the name of one test, as on its tab. */
export function testName(type: TestType, testId: number): string {
  return ES.proResults.testName(ES.tests.names[type], testId);
}

/** X axis of the evolution charts: one category per test, labelled with its name and date. */
export function evolutionLabels(
  type: TestType,
  records: readonly { test_id: number; date: string }[],
): string[][] {
  return records.map((record) => [testName(type, record.test_id), shortDate(record.date)]);
}

/** Points of a cumulative-correct curve: from (0, 0), one point per item at its clock time. */
export function cumulativePoints(times: readonly string[], increments: readonly number[]): Point[] {
  const points: Point[] = [{ x: 0, y: 0 }];
  times.forEach((time, i) => {
    points.push({ x: parseMmSs(time), y: increments[i] ?? 0 });
  });
  return points;
}

/** Correct answers accumulated up to `seconds` into the test. */
export function cumulativeAt(
  times: readonly string[],
  increments: readonly number[],
  seconds: number,
): number {
  let value = 0;
  times.forEach((time, i) => {
    if (parseMmSs(time) <= seconds) value = increments[i] ?? value;
  });
  return value;
}

/**
 * COWAT words that did not count: everything said minus the valid words (each valid word is
 * consumed once, so its repetitions are listed as discarded).
 */
export function cowatDiscarded(said: readonly string[], valid: readonly string[]): string[] {
  const remaining = new Map<string, number>();
  for (const word of valid) remaining.set(word, (remaining.get(word) ?? 0) + 1);
  const discarded: string[] = [];
  for (const word of said) {
    const left = remaining.get(word) ?? 0;
    if (left > 0) remaining.set(word, left - 1);
    else discarded.push(word);
  }
  return discarded;
}
