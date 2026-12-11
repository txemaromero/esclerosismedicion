/**
 * Central configuration of the six neuropsychological tests.
 *
 * Every duration, item count and threshold lives here so that it can be tuned without touching
 * test logic. Frontend (test execution, immediate feedback) and backend (authoritative re-scoring)
 * read the same values, so a change here applies consistently to both.
 *
 * Adaptations with respect to the paper tests and to the original prototype are documented in
 * docs/DECISIONES.md.
 */
import { type TestType } from './constants.js';

/** Every test starts with a 3-second countdown shown as three green circles. */
export const COUNTDOWN_SECONDS = 3;

export const PASAT_CONFIG = {
  /** Interval between digits. Paper PASAT-3 uses 3 s; adapted to 5 s to find the button (D-010). */
  intervalMs: 5000,
  digitMin: 1,
  digitMax: 9,
  /** Answer buttons, laid out as a 3 × 6 matrix. */
  answerMin: 1,
  answerMax: 18,
  answerGrid: { rows: 3, columns: 6 },
  /** The answer matrix blinks for this long when a new sum starts. */
  blinkMs: 400,
  /** 37 digits → 36 sums → 3 minutes of answering at 5 s per sum. */
  real: { digits: 37 },
  /** 6 digits → 5 sums. */
  trial: { digits: 6 },
  /** Stored per-minute breakdown: `*_1min`, `*_2min`, `*_3min`. */
  minuteBuckets: 3,
} as const;

export const SDMT_CONFIG = {
  /** Symbols in the key, paired with digits 1–9. */
  symbolsInKey: 9,
  columns: 10,
  /** Paper SDMT lasts 90 s; adapted to 120 s (tap the cell, then the number). 22 rows → 110 items. */
  real: { durationSeconds: 120, items: 110 },
  /** 2 rows → 10 items. */
  trial: { durationSeconds: 30, items: 10 },
} as const;

export const CLNT_CONFIG = {
  real: { items: 40 },
  trial: { items: 2 },
  /**
   * Response-time thresholds in clock seconds, already including the 1 s compensation for pressing
   * RESPONDER and hearing the beep: ≤ 6 s counts as "< 5 s", ≤ 21 s as "5–20 s".
   */
  lt5MaxSeconds: 6,
  fiveTo20MaxSeconds: 21,
  /** Seconds without an answer before the first letter is shown as a phonological hint. */
  hintAfterSeconds: 20,
  /** Safety limit: after this many seconds the image is recorded as incorrect (D-019). */
  maxSecondsPerImage: 60,
  /** How long the green/red transcript stays on screen before the next image. */
  feedbackMs: 1500,
  /** Max characters stored per transcribed answer. */
  maxAnswerLength: 200,
  /**
   * Leading words people naturally add before the answer ("es un gato", "está corriendo").
   * Matched on normalized text (lowercase, no accents); longest phrases are stripped first.
   */
  fillerPrefixes: [
    'creo que es',
    'creo que',
    'eso es',
    'esto es',
    'es de color',
    'de color',
    'color',
    'se llama',
    'pues es',
    'pues',
    'estan',
    'esta',
    'es',
    'eh',
    'em',
    'mmm',
  ],
} as const;

export const COWAT_CONFIG = {
  categorySeconds: 60,
  /** The trial only shows how the test works, so it is shorter (D-058). */
  trialCategorySeconds: 30,
  realCategories: ['animales', 'palabrasP', 'palabrasPsinE'],
  trialCategories: ['palabrasD'],
  /** Single letters ("p") are not words. */
  minWordLength: 2,
  /** Longest multi-word animal name looked up ("caballito de mar" = 3). */
  maxAnimalPhraseWords: 4,
  /**
   * Optional heuristic: discard derivatives of an already accepted word (perro → perrito, perros).
   * Disabled by default to stay faithful to the original scoring (D-021).
   */
  discardDerivatives: false,
  /** Limits on the raw transcript sent to the server, per category. */
  maxChunksPerCategory: 300,
  maxChunkLength: 500,
} as const;

export const BVMT_CONFIG = {
  columns: 2,
  rows: 3,
  figures: 6,
  /** Seconds the figure grid stays visible. */
  memorizeSeconds: 10,
  /** Points per figure category used by the professional's manual correction. */
  points: {
    correct: 2,
    correct_badPlaced: 1,
    similar_correctPlaced: 1,
    errors: 0,
  },
  maxScore: 12,
  /** JPEG composition sent to the server. */
  image: {
    maxWidth: 900,
    jpegQuality: 0.7,
    /** Base64 characters per image (~750 KB binary). Two images stay below the 2 MB body limit. */
    maxBase64Length: 1_000_000,
  },
} as const;

export const JLO_CONFIG = {
  /** Fan of 11 lines over a semicircle, 18° apart. Line 1 is the leftmost (180°). */
  lines: 11,
  angleStepDeg: 18,
  linesPerItem: 2,
  real: { items: 30 },
  trial: { items: 2 },
  /** Red fragments: start and length as fractions of the fan radius. */
  fragment: { minStart: 0.15, maxStart: 0.55, minLength: 0.25, maxLength: 0.45 },
  /** Score = correctly identified lines: 2 per item × 30 items. */
  maxScore: 60,
} as const;

/** Thresholds used by the professional results pages. */
export const RESULTS_CONFIG = {
  /** A drop of this many points or more with respect to the previous SDMT is flagged. */
  sdmtClinicalDropThreshold: 4,
} as const;

/** Maximum attainable score per test (`null`: open-ended). */
export const MAX_SCORES: Record<TestType, number | null> = {
  pasat: PASAT_CONFIG.real.digits - 1,
  sdmt: SDMT_CONFIG.real.items,
  clnt: CLNT_CONFIG.real.items,
  cowat: null,
  bvmt: BVMT_CONFIG.maxScore,
  jlo: JLO_CONFIG.maxScore,
};
