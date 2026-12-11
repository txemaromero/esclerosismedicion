import { type ClntCategory, type ClntItem } from '../data/index.js';
import { type Rng, shuffle } from '../random.js';
import { CLNT_CONFIG } from '../test-config.js';
import { normalizeText, removeArticles, stripLeadingPhrases } from '../text.js';

export const CLNT_RESPONSE_TYPES = ['lt5', '5to20', 'indication', 'incorrect'] as const;

export type ClntResponseType = (typeof CLNT_RESPONSE_TYPES)[number];

/** What the client records for each image. */
export interface ClntRawResponse {
  imageId: string;
  /** Transcribed answer; empty string when the per-image time limit expired. */
  patientAnswer: string;
  /** Clock seconds from the image appearing to the answer being recognised. */
  seconds: number;
  /** Whether the first-letter hint was on screen before the patient pressed RESPONDER. */
  hintShown: boolean;
}

export interface ClntResponse {
  imageId: string;
  category: ClntCategory;
  question: string;
  correctAnswer: string;
  acceptedAnswers: string[];
  patientAnswer: string;
  seconds: number;
  type: ClntResponseType;
}

export interface ClntScore {
  total_result: number;
  responses_les_5s: number;
  responses_les_20s: number;
  indications: number;
  errors: number;
  responses: ClntResponse[];
}

/**
 * Comparable form of a spoken answer: lowercase, no accents or punctuation, no articles, no
 * leading filler words, and no spaces (so "arco iris" equals "arcoíris").
 */
export function normalizeClntAnswer(text: string): string {
  const withoutArticles = removeArticles(normalizeText(text));
  return stripLeadingPhrases(withoutArticles, CLNT_CONFIG.fillerPrefixes).replace(/ /g, '');
}

export function isClntAnswerCorrect(
  patientAnswer: string,
  item: Pick<ClntItem, 'answer' | 'acceptedAnswers'>,
): boolean {
  const given = normalizeClntAnswer(patientAnswer);
  if (given.length === 0) return false;
  return [item.answer, ...item.acceptedAnswers].some(
    (accepted) => normalizeClntAnswer(accepted) === given,
  );
}

/**
 * Time category of a response (D-018). Thresholds already include the 1 s compensation for
 * pressing RESPONDER and hearing the beep. An answer given after the hint appeared is always an
 * "indication", whatever the clock says.
 */
export function classifyClntResponse(
  correct: boolean,
  seconds: number,
  hintShown: boolean,
): ClntResponseType {
  if (!correct) return 'incorrect';
  if (hintShown) return 'indication';
  if (seconds <= CLNT_CONFIG.lt5MaxSeconds) return 'lt5';
  if (seconds <= CLNT_CONFIG.fiveTo20MaxSeconds) return '5to20';
  return 'indication';
}

/** Hint shown after `hintAfterSeconds`: the first letter of the expected answer. */
export function clntHint(item: Pick<ClntItem, 'answer'>): string {
  return item.answer.charAt(0).toLocaleUpperCase('es-ES');
}

/**
 * Presentation order: a random category, all its images in random order, then the next random
 * category.
 */
export function generateClntSequence(rng: Rng, items: readonly ClntItem[]): ClntItem[] {
  const categories = shuffle(rng, [...new Set(items.map((item) => item.category))]);
  return categories.flatMap((category) =>
    shuffle(
      rng,
      items.filter((item) => item.category === category),
    ),
  );
}

/** Scores the responses against the manifest items. `total_result` = lt5 + 5to20 + indication. */
export function scoreClnt(
  responses: readonly ClntRawResponse[],
  items: readonly ClntItem[],
): ClntScore {
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const counts: Record<ClntResponseType, number> = {
    lt5: 0,
    '5to20': 0,
    indication: 0,
    incorrect: 0,
  };

  const scored = responses.map((response): ClntResponse => {
    const item = itemsById.get(response.imageId);
    if (!item) {
      throw new RangeError(`Unknown CLNT image: ${response.imageId}`);
    }
    const correct = isClntAnswerCorrect(response.patientAnswer, item);
    const type = classifyClntResponse(correct, response.seconds, response.hintShown);
    counts[type]++;
    return {
      imageId: item.id,
      category: item.category,
      question: item.question,
      correctAnswer: item.answer,
      acceptedAnswers: [...item.acceptedAnswers],
      patientAnswer: response.patientAnswer,
      seconds: response.seconds,
      type,
    };
  });

  return {
    total_result: counts.lt5 + counts['5to20'] + counts.indication,
    responses_les_5s: counts.lt5,
    responses_les_20s: counts['5to20'],
    indications: counts.indication,
    errors: counts.incorrect,
    responses: scored,
  };
}
