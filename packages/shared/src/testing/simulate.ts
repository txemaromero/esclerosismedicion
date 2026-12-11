/**
 * Synthetic, clearly fictitious test submissions for unit tests, API tests and `seed-dev`.
 * Exported as `@esclerosismedicion/shared/testing`; not used by the application itself.
 */
import { type TestType } from '../constants.js';
import { ANIMAL_NAMES, CLNT_MANIFEST } from '../data/index.js';
import { type Rng, pickOne, randomInt, shuffle } from '../random.js';
import {
  type BvmtSubmission,
  type ClntSubmission,
  type CowatSubmission,
  type JloSubmission,
  type PasatSubmission,
  type SdmtSubmission,
  type TestSubmissionMap,
} from '../schemas/submissions.js';
import { generateClntSequence } from '../scoring/clnt.js';
import { generateCowatOrder } from '../scoring/cowat.js';
import { generateJloItems, type LinePair } from '../scoring/jlo.js';
import { generatePasatStimuli, pasatExpectedSums } from '../scoring/pasat.js';
import { generateSdmtItems, generateSdmtKey } from '../scoring/sdmt.js';
import { realStimuliFor, type RealStimuliMap, submittedAssetIds } from '../stimuli.js';
import { JLO_CONFIG, PASAT_CONFIG, SDMT_CONFIG } from '../test-config.js';

/** A real 8 × 8 white JPEG, base64. */
export const PLACEHOLDER_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD9U6KKKAP/2Q==';

/** Ids of the real SDMT symbols in the frontend manifest (apps/frontend/public/assets/sdmt). */
export const PLACEHOLDER_SDMT_SYMBOLS: readonly string[] = Array.from(
  { length: SDMT_CONFIG.symbolsInKey },
  (_, i) => `sdmt-${String(i + 1).padStart(2, '0')}`,
);

/** Ids of the real BVMT-R figures in the frontend manifest (apps/frontend/public/assets/bvmt). */
export const PLACEHOLDER_BVMT_FIGURES: readonly string[] = Array.from(
  { length: 6 },
  (_, i) => `bvmt-${String(i + 1).padStart(2, '0')}`,
);

const chance = (rng: Rng, probability: number): boolean => rng() < probability;

/** A wrong value in [min, max] different from `right`. */
function wrongValue(rng: Rng, right: number, min: number, max: number): number {
  const value = randomInt(rng, min, max - 1);
  return value >= right ? value + 1 : value;
}

export function simulatePasatSubmission(
  rng: Rng,
  { accuracy = 0.8, responseRate = 0.9 } = {},
): PasatSubmission {
  const stimuli = generatePasatStimuli(rng, PASAT_CONFIG.real.digits);
  const answers: (number | null)[] = [];
  const responseMs: (number | null)[] = [];
  for (const expected of pasatExpectedSums(stimuli)) {
    if (!chance(rng, responseRate)) {
      answers.push(null);
      responseMs.push(null);
      continue;
    }
    answers.push(
      chance(rng, accuracy)
        ? expected
        : wrongValue(rng, expected, PASAT_CONFIG.answerMin, PASAT_CONFIG.answerMax),
    );
    responseMs.push(randomInt(rng, 800, PASAT_CONFIG.intervalMs - 200));
  }
  return { stimuli, answers, responseMs };
}

export function simulateSdmtSubmission(
  rng: Rng,
  { answered = 55, accuracy = 0.95 } = {},
): SdmtSubmission {
  const symbolNumberMap = generateSdmtKey(rng, PLACEHOLDER_SDMT_SYMBOLS);
  const items = generateSdmtItems(rng, PLACEHOLDER_SDMT_SYMBOLS, SDMT_CONFIG.real.items);
  const numberBySymbol = new Map(symbolNumberMap.map((pair) => [pair.symbol, pair.number]));
  const durationMs = SDMT_CONFIG.real.durationSeconds * 1000;
  const count = Math.min(answered, items.length);
  const answers = items.slice(0, count).map((symbol, i) => {
    const expected = numberBySymbol.get(symbol) ?? 1;
    return {
      value: chance(rng, accuracy) ? expected : wrongValue(rng, expected, 1, 9),
      elapsedMs: Math.floor(((i + 1) * (durationMs - 1000)) / count),
    };
  });
  return { symbolNumberMap, items, answers };
}

export function simulateClntSubmission(rng: Rng, { accuracy = 0.85 } = {}): ClntSubmission {
  const responses = generateClntSequence(rng, CLNT_MANIFEST.items).map((item) => {
    // < 5 s, 5–20 s or after the hint.
    const seconds = pickOne(rng, [
      randomInt(rng, 2, 6),
      randomInt(rng, 7, 19),
      randomInt(rng, 22, 30),
    ]);
    return {
      imageId: item.id,
      patientAnswer: chance(rng, accuracy) ? item.answer : 'no lo sé',
      seconds,
      hintShown: seconds > 20,
    };
  });
  return { responses };
}

const SAMPLE_P_WORDS = ['pan', 'pato', 'piso', 'pluma', 'playa', 'primo', 'pino', 'polvo', 'palo'];
const SAMPLE_P_WITH_E = ['perro', 'pelota', 'puerta', 'pared', 'pera'];

export function simulateCowatSubmission(rng: Rng): CowatSubmission {
  const animals = shuffle(rng, ANIMAL_NAMES).slice(0, randomInt(rng, 10, 22));
  const pWords = shuffle(rng, [...SAMPLE_P_WORDS, ...SAMPLE_P_WITH_E]).slice(
    0,
    randomInt(rng, 6, 12),
  );
  const pNoE = shuffle(rng, SAMPLE_P_WORDS).slice(0, randomInt(rng, 4, 8));
  return {
    categoryOrder: generateCowatOrder(rng),
    responses: {
      // A repetition and an invalid word, as real patients produce.
      animales: [animals.join(', '), animals[0] ?? 'perro', 'mesa'],
      palabrasP: [pWords.join(' '), 'Pedro'],
      palabrasPsinE: [[...pNoE, 'pera'].join(' ')],
    },
  };
}

export function simulateBvmtSubmission(rng: Rng): BvmtSubmission {
  const image = { contentType: 'image/jpeg' as const, data: PLACEHOLDER_JPEG_BASE64 };
  return {
    figureIds: shuffle(rng, PLACEHOLDER_BVMT_FIGURES),
    grid_image: { ...image },
    result_image: { ...image },
  };
}

export function simulateJloSubmission(rng: Rng, { accuracy = 0.85 } = {}): JloSubmission {
  const items = generateJloItems(rng, JLO_CONFIG.real.items).map((item) => {
    const selected = [...item.correctLines];
    for (let i = 0; i < selected.length; i++) {
      if (!chance(rng, accuracy)) {
        let replacement = randomInt(rng, 1, JLO_CONFIG.lines);
        while (selected.includes(replacement)) replacement = randomInt(rng, 1, JLO_CONFIG.lines);
        selected[i] = replacement;
      }
    }
    return { correctLines: item.correctLines, selectedLines: selected as LinePair };
  });
  return { items };
}

const simulators: { [K in TestType]: (rng: Rng) => TestSubmissionMap[K] } = {
  pasat: (rng) => simulatePasatSubmission(rng),
  sdmt: (rng) => simulateSdmtSubmission(rng),
  clnt: (rng) => simulateClntSubmission(rng),
  cowat: (rng) => simulateCowatSubmission(rng),
  bvmt: (rng) => simulateBvmtSubmission(rng),
  jlo: (rng) => simulateJloSubmission(rng),
};

/** A valid real-test submission of the given type. */
export function simulateSubmission<T extends TestType>(type: T, rng: Rng): TestSubmissionMap[T] {
  return simulators[type](rng);
}

/** Puts the stimuli of `stimuli` into a submission of the same test. */
const REPLACE_STIMULI: {
  [T in TestType]: (
    submission: TestSubmissionMap[T],
    stimuli: RealStimuliMap[T],
  ) => TestSubmissionMap[T];
} = {
  pasat: (s, stimuli) => ({ ...s, stimuli }),
  sdmt: (s, { key, items }) => ({ ...s, symbolNumberMap: key, items }),
  clnt: (s, items) => ({
    responses: s.responses.map((response, i) => ({ ...response, imageId: items[i]?.id ?? '' })),
  }),
  cowat: (s, categoryOrder) => ({ ...s, categoryOrder }),
  bvmt: (s, figureIds) => ({ ...s, figureIds }),
  jlo: (s, items) => ({
    items: s.items.map((item, i) => ({
      ...item,
      correctLines: items[i]?.correctLines ?? item.correctLines,
    })),
  }),
};

/**
 * `submission` with the stimuli of the test session `seed`, as the real client sends it
 * (D-085). The answers stay as they were, so some may now be wrong: they are still valid.
 */
export function withIssuedStimuli<T extends TestType>(
  type: T,
  seed: number,
  submission: TestSubmissionMap[T],
): TestSubmissionMap[T] {
  const stimuli = realStimuliFor(type, seed, submittedAssetIds(type, submission));
  return REPLACE_STIMULI[type](submission, stimuli);
}
