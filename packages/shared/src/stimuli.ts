/**
 * Stimuli of a REAL test, derived only from the seed the server issued for the test session
 * (D-085). The patient's client shows exactly these; the server generates them again from the
 * seed and rejects a submission with other stimuli, so what is scored is what was shown.
 *
 * The SDMT symbols and BVMT-R figures come from the material manifests of the web app, which the
 * server does not have: their ids are sorted before shuffling, so the manifest order does not
 * matter, and the server takes the set from the submission. The arrangement (key, items, layout)
 * is what the seed fixes.
 */
import { type TestType } from './constants.js';
import { type ClntItem, CLNT_MANIFEST } from './data/index.js';
import { seededRng, type Rng } from './random.js';
import { generateBvmtLayout } from './scoring/bvmt.js';
import { generateClntSequence } from './scoring/clnt.js';
import { type CowatRealCategory, generateCowatOrder } from './scoring/cowat.js';
import { generateJloItems, type JloItem } from './scoring/jlo.js';
import { generatePasatStimuli } from './scoring/pasat.js';
import { generateSdmtItems, generateSdmtKey, type SymbolNumberPair } from './scoring/sdmt.js';
import { type TestSubmissionMap } from './schemas/submissions.js';
import { JLO_CONFIG, PASAT_CONFIG, SDMT_CONFIG } from './test-config.js';

/** What each real test needs to start. */
export interface RealStimuliMap {
  pasat: number[];
  sdmt: { key: SymbolNumberPair[]; items: string[] };
  clnt: ClntItem[];
  cowat: CowatRealCategory[];
  bvmt: string[];
  jlo: JloItem[];
}

/** By code unit, never by locale: client and server must agree. */
const sorted = (ids: readonly string[]): string[] =>
  [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/**
 * Generators of the real tests. Each one is the FIRST user of the random generator it gets, so
 * a component that later uses the same generator for something else (e.g. JLO answer boxes)
 * still shows the stimuli the server expects. `assetIds`: SDMT symbols or BVMT-R figures.
 */
export const REAL_STIMULI: {
  [T in TestType]: (rng: Rng, assetIds: readonly string[]) => RealStimuliMap[T];
} = {
  pasat: (rng) => generatePasatStimuli(rng, PASAT_CONFIG.real.digits),
  sdmt: (rng, symbols) => {
    const ids = sorted(symbols);
    const key = generateSdmtKey(rng, ids);
    return { key, items: generateSdmtItems(rng, ids, SDMT_CONFIG.real.items) };
  },
  clnt: (rng) => generateClntSequence(rng, CLNT_MANIFEST.items),
  cowat: (rng) => generateCowatOrder(rng),
  bvmt: (rng, figures) => generateBvmtLayout(rng, sorted(figures)),
  jlo: (rng) => generateJloItems(rng, JLO_CONFIG.real.items),
};

/** The stimuli fields of a submission, in a form comparable with `REAL_STIMULI`. */
const SUBMITTED: { [T in TestType]: (submission: TestSubmissionMap[T]) => unknown } = {
  pasat: (s) => s.stimuli,
  sdmt: (s) => ({ key: s.symbolNumberMap, items: s.items }),
  clnt: (s) => s.responses.map((response) => response.imageId),
  cowat: (s) => s.categoryOrder,
  bvmt: (s) => s.figureIds,
  jlo: (s) => s.items.map((item) => item.correctLines),
};

/** The same projection of generated stimuli. */
const EXPECTED: { [T in TestType]: (stimuli: RealStimuliMap[T]) => unknown } = {
  pasat: (stimuli) => stimuli,
  sdmt: (stimuli) => stimuli,
  clnt: (items) => items.map((item) => item.id),
  cowat: (order) => order,
  bvmt: (layout) => layout,
  jlo: (items) => items.map((item) => item.correctLines),
};

/** SDMT symbols or BVMT-R figures a submission uses (empty for the other tests). */
export function submittedAssetIds<T extends TestType>(
  type: T,
  submission: TestSubmissionMap[T],
): string[] {
  if (type === 'sdmt') {
    return (submission as TestSubmissionMap['sdmt']).symbolNumberMap.map((pair) => pair.symbol);
  }
  if (type === 'bvmt') return [...(submission as TestSubmissionMap['bvmt']).figureIds];
  return [];
}

/** Stimuli of a real test for the seed of its session. */
export function realStimuliFor<T extends TestType>(
  type: T,
  seed: number,
  assetIds: readonly string[] = [],
): RealStimuliMap[T] {
  return REAL_STIMULI[type](seededRng(seed), assetIds);
}

/** Whether a (schema-valid) submission carries exactly the stimuli of `seed`. */
export function matchesIssuedStimuli<T extends TestType>(
  type: T,
  seed: number,
  submission: TestSubmissionMap[T],
): boolean {
  let expected: unknown;
  try {
    expected = EXPECTED[type](realStimuliFor(type, seed, submittedAssetIds(type, submission)));
  } catch {
    return false; // e.g. not the number of distinct symbols the generator needs
  }
  return JSON.stringify(expected) === JSON.stringify(SUBMITTED[type](submission));
}
