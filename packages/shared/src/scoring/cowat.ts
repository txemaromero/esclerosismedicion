import { ANIMAL_NAMES, PROPER_NAMES_P } from '../data/index.js';
import { type Rng, shuffle } from '../random.js';
import { COWAT_CONFIG } from '../test-config.js';
import { normalizeText } from '../text.js';

export type CowatRealCategory = (typeof COWAT_CONFIG.realCategories)[number];
export type CowatTrialCategory = (typeof COWAT_CONFIG.trialCategories)[number];
export type CowatCategory = CowatRealCategory | CowatTrialCategory;

export interface CowatRawData {
  categoryOrder: readonly CowatRealCategory[];
  /** Raw transcript chunks (final recognition results) per category. */
  responses: Record<CowatRealCategory, readonly string[]>;
}

export interface CowatCategoryResult {
  /** Everything understood, in order, repetitions and invalid words included. */
  said: string[];
  /** Valid, non-repeated words. */
  valid: string[];
}

export interface CowatScore {
  categoryOrder: CowatRealCategory[];
  responses: Record<CowatRealCategory, string[]>;
  animales: string[];
  animalesCount: number;
  palabrasP: string[];
  palabrasPCount: number;
  palabrasPsinE: string[];
  palabrasPsinECount: number;
}

export interface CowatWordLists {
  animals: ReadonlySet<string>;
  properNamesP: ReadonlySet<string>;
}

export interface CowatOptions {
  discardDerivatives: boolean;
}

/** Word lists normalized once (lowercase, no accents) for comparison. */
export const DEFAULT_COWAT_LISTS: CowatWordLists = {
  animals: new Set(ANIMAL_NAMES.map(normalizeText)),
  properNamesP: new Set(PROPER_NAMES_P.map(normalizeText)),
};

const DEFAULT_OPTIONS: CowatOptions = { discardDerivatives: COWAT_CONFIG.discardDerivatives };

export function generateCowatOrder(rng: Rng): CowatRealCategory[] {
  return shuffle(rng, COWAT_CONFIG.realCategories);
}

/**
 * Splits raw transcript chunks into words: lowercase, punctuation removed, split on commas and
 * spaces. Accents are kept for display; tokens with digits or symbols are dropped.
 */
export function tokenizeCowatTranscript(chunks: readonly string[]): string[] {
  return chunks
    .flatMap((chunk) =>
      chunk
        .toLocaleLowerCase('es-ES')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/),
    )
    .filter((token) => /^\p{L}+$/u.test(token));
}

/**
 * Joins consecutive tokens that form a multi-word animal name ("oso polar", "caballito de mar"),
 * longest match first.
 */
export function groupAnimalPhrases(
  tokens: readonly string[],
  animals: ReadonlySet<string>,
  maxWords: number = COWAT_CONFIG.maxAnimalPhraseWords,
): string[] {
  const grouped: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let taken = 1;
    for (let size = Math.min(maxWords, tokens.length - i); size > 1; size--) {
      const phrase = tokens.slice(i, i + size).join(' ');
      if (animals.has(normalizeText(phrase))) {
        taken = size;
        break;
      }
    }
    grouped.push(tokens.slice(i, i + taken).join(' '));
    i += taken;
  }
  return grouped;
}

const DERIVATIVE_SUFFIXES = [
  'itos',
  'itas',
  'illos',
  'illas',
  'ito',
  'ita',
  'illo',
  'illa',
  'azos',
  'azas',
  'azo',
  'aza',
  'otes',
  'otas',
  'ote',
  'ota',
  'es',
  's',
];

/**
 * Very simple stem used by the optional derivative filter (D-021): strips one plural,
 * diminutive or augmentative suffix and then a final gender vowel. perro, perros, perrito and
 * perra share the stem "perr". The "-ón" augmentative is left out on purpose: it would merge
 * unrelated words such as "rata" and "ratón".
 */
export function simpleSpanishStem(word: string): string {
  let stem = normalizeText(word);
  for (const suffix of DERIVATIVE_SUFFIXES) {
    if (stem.length - suffix.length >= 3 && stem.endsWith(suffix)) {
      stem = stem.slice(0, -suffix.length);
      break;
    }
  }
  if (stem.length > 3 && /[aeo]$/.test(stem)) {
    stem = stem.slice(0, -1);
  }
  return stem;
}

function isValidWord(category: CowatCategory, normalized: string, lists: CowatWordLists): boolean {
  if (normalized.replace(/ /g, '').length < COWAT_CONFIG.minWordLength) return false;
  switch (category) {
    case 'animales':
      return lists.animals.has(normalized);
    case 'palabrasP':
      return normalized.startsWith('p') && !lists.properNamesP.has(normalized);
    case 'palabrasPsinE':
      return (
        normalized.startsWith('p') &&
        !normalized.includes('e') &&
        !lists.properNamesP.has(normalized)
      );
    case 'palabrasD':
      // Trial category: no proper-name check, as in the original.
      return normalized.startsWith('d');
  }
}

/** Scores one category: valid words, without repetitions (accent-insensitive). */
export function scoreCowatCategory(
  category: CowatCategory,
  chunks: readonly string[],
  lists: CowatWordLists = DEFAULT_COWAT_LISTS,
  options: CowatOptions = DEFAULT_OPTIONS,
): CowatCategoryResult {
  const tokens = tokenizeCowatTranscript(chunks);
  const said = category === 'animales' ? groupAnimalPhrases(tokens, lists.animals) : tokens;

  const seen = new Set<string>();
  const stems = new Set<string>();
  const valid: string[] = [];
  for (const word of said) {
    const normalized = normalizeText(word);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    if (!isValidWord(category, normalized, lists)) continue;
    if (options.discardDerivatives) {
      const stem = simpleSpanishStem(normalized);
      if (stems.has(stem)) continue;
      stems.add(stem);
    }
    valid.push(word);
  }
  return { said, valid };
}

export function scoreCowat(
  data: CowatRawData,
  lists: CowatWordLists = DEFAULT_COWAT_LISTS,
  options: CowatOptions = DEFAULT_OPTIONS,
): CowatScore {
  const animales = scoreCowatCategory('animales', data.responses.animales, lists, options);
  const palabrasP = scoreCowatCategory('palabrasP', data.responses.palabrasP, lists, options);
  const palabrasPsinE = scoreCowatCategory(
    'palabrasPsinE',
    data.responses.palabrasPsinE,
    lists,
    options,
  );
  return {
    categoryOrder: [...data.categoryOrder],
    responses: {
      animales: animales.said,
      palabrasP: palabrasP.said,
      palabrasPsinE: palabrasPsinE.said,
    },
    animales: animales.valid,
    animalesCount: animales.valid.length,
    palabrasP: palabrasP.valid,
    palabrasPCount: palabrasP.valid.length,
    palabrasPsinE: palabrasPsinE.valid,
    palabrasPsinECount: palabrasPsinE.valid.length,
  };
}
