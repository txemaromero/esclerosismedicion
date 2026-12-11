import { type Rng, distinctInts, randomFloat } from '../random.js';
import { JLO_CONFIG } from '../test-config.js';

export type LinePair = [number, number];

export interface JloFragment {
  /** Fan line this fragment belongs to (1–11). */
  line: number;
  /** Start of the fragment along the line, as a fraction of the fan radius. */
  start: number;
  /** Length of the fragment, as a fraction of the fan radius. */
  length: number;
}

export interface JloItem {
  /** The two lines the fragments correspond to, ascending. */
  correctLines: LinePair;
  fragments: [JloFragment, JloFragment];
}

export interface JloAnswer {
  correctLines: LinePair;
  selectedLines: LinePair;
}

export interface JloScore {
  /** Correctly identified lines (0–60). */
  result: number;
  /** Items with both lines right (0–30). */
  fully_correct_items: number;
  totalSelectedLines: LinePair[];
  totalCorrectLines: LinePair[];
}

/**
 * Angle in degrees of a fan line. Lines go counter-clockwise from the right: line 1 is the
 * leftmost (180°) and line 11 the rightmost (0°), 18° apart (D-022).
 */
export function jloLineAngleDeg(line: number): number {
  if (!Number.isInteger(line) || line < 1 || line > JLO_CONFIG.lines) {
    throw new RangeError(`JLO line must be 1–${JLO_CONFIG.lines}`);
  }
  return 180 - (line - 1) * JLO_CONFIG.angleStepDeg;
}

function sortPair(pair: readonly [number, number]): LinePair {
  return pair[0] <= pair[1] ? [pair[0], pair[1]] : [pair[1], pair[0]];
}

function randomFragment(rng: Rng, line: number): JloFragment {
  const { minStart, maxStart, minLength, maxLength } = JLO_CONFIG.fragment;
  const length = randomFloat(rng, minLength, maxLength);
  const start = Math.min(randomFloat(rng, minStart, maxStart), 1 - length);
  return { line, start, length };
}

export function generateJloItems(rng: Rng, count: number): JloItem[] {
  return Array.from({ length: count }, () => {
    const [a, b] = distinctInts(rng, 1, JLO_CONFIG.lines, JLO_CONFIG.linesPerItem) as [
      number,
      number,
    ];
    const correctLines = sortPair([a, b]);
    return {
      correctLines,
      fragments: [randomFragment(rng, correctLines[0]), randomFragment(rng, correctLines[1])],
    };
  });
}

export function scoreJlo(answers: readonly JloAnswer[]): JloScore {
  let result = 0;
  let fullyCorrect = 0;
  const totalSelectedLines: LinePair[] = [];
  const totalCorrectLines: LinePair[] = [];

  for (const answer of answers) {
    const correct = sortPair(answer.correctLines);
    const selected = sortPair(answer.selectedLines);
    if (correct[0] === correct[1] || selected[0] === selected[1]) {
      throw new RangeError('JLO items need two different lines');
    }
    const hits = selected.filter((line) => correct.includes(line)).length;
    result += hits;
    if (hits === JLO_CONFIG.linesPerItem) fullyCorrect++;
    totalSelectedLines.push(selected);
    totalCorrectLines.push(correct);
  }

  return { result, fully_correct_items: fullyCorrect, totalSelectedLines, totalCorrectLines };
}
