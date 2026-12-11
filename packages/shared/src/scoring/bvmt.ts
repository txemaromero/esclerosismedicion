import { type Rng, shuffle } from '../random.js';
import { BVMT_CONFIG } from '../test-config.js';

/** The professional's manual correction: how many of the 6 figures fall in each category. */
export interface BvmtCorrection {
  /** Correct and well placed (2 points). */
  correct: number;
  /** Correct but badly placed (1 point). */
  correct_badPlaced: number;
  /** Similar to the original and well placed (1 point). */
  similar_correctPlaced: number;
  /** Wrong (0 points). */
  errors: number;
}

export const BVMT_CORRECTION_FIELDS = [
  'correct',
  'correct_badPlaced',
  'similar_correctPlaced',
  'errors',
] as const satisfies readonly (keyof BvmtCorrection)[];

export function bvmtCorrectionTotal(correction: BvmtCorrection): number {
  return BVMT_CORRECTION_FIELDS.reduce((sum, field) => sum + correction[field], 0);
}

/** True when every count is a non-negative integer and they add up to the number of figures. */
export function isBvmtCorrectionComplete(correction: BvmtCorrection): boolean {
  return (
    BVMT_CORRECTION_FIELDS.every(
      (field) => Number.isInteger(correction[field]) && correction[field] >= 0,
    ) && bvmtCorrectionTotal(correction) === BVMT_CONFIG.figures
  );
}

/** Score (0–12). Also used live in the correction form, so it accepts incomplete corrections. */
export function computeBvmtResult(correction: BvmtCorrection): number {
  return BVMT_CORRECTION_FIELDS.reduce(
    (sum, field) => sum + correction[field] * BVMT_CONFIG.points[field],
    0,
  );
}

/** Random placement of the figures in the 2 × 3 grid, row by row. */
export function generateBvmtLayout(rng: Rng, figureIds: readonly string[]): string[] {
  if (figureIds.length !== BVMT_CONFIG.figures || new Set(figureIds).size !== figureIds.length) {
    throw new RangeError(`BVMT-R needs ${BVMT_CONFIG.figures} distinct figures`);
  }
  return shuffle(rng, figureIds);
}
