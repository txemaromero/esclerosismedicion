import { describe, expect, it } from 'vitest';
import { CLNT_MANIFEST, type ClntItem } from '../data/index.js';
import { seededRng } from '../random.js';
import {
  classifyClntResponse,
  clntHint,
  generateClntSequence,
  isClntAnswerCorrect,
  normalizeClntAnswer,
  scoreClnt,
} from './clnt.js';

const item = (answer: string, acceptedAnswers: string[] = []): ClntItem => ({
  id: 'x',
  category: 'animales',
  question: '¿Cómo se llama este animal?',
  image: 'x.svg',
  answer,
  acceptedAnswers,
});

describe('normalizeClntAnswer', () => {
  it.each([
    ['Es un gato.', 'gato'],
    ['Creo que es una araña', 'arana'],
    ['Está corriendo', 'corriendo'],
    ['De color ROJO', 'rojo'],
    ['es de color rojo', 'rojo'],
    ['arco iris', 'arcoiris'],
    ['el arcoíris', 'arcoiris'],
    ['  ', ''],
  ])('%s → %s', (input, expected) => {
    expect(normalizeClntAnswer(input)).toBe(expected);
  });
});

describe('isClntAnswerCorrect', () => {
  it('accepts the answer and its accepted variants regardless of case, accents and articles', () => {
    const cat = item('gato', ['gatito', 'minino']);
    expect(isClntAnswerCorrect('Gato', cat)).toBe(true);
    expect(isClntAnswerCorrect('un minino', cat)).toBe(true);
    expect(isClntAnswerCorrect('es un gatito', cat)).toBe(true);
    expect(isClntAnswerCorrect('perro', cat)).toBe(false);
    expect(isClntAnswerCorrect('', cat)).toBe(false);
  });

  it('requires an exact word, not a containing phrase', () => {
    expect(isClntAnswerCorrect('un gato negro', item('gato'))).toBe(false);
  });

  it('accepts accent-free transcriptions of accented answers', () => {
    expect(isClntAnswerCorrect('arbol', item('árbol'))).toBe(true);
    expect(isClntAnswerCorrect('marron', item('marrón', ['café']))).toBe(true);
  });
});

describe('classifyClntResponse', () => {
  it.each([
    [true, 0.5, false, 'lt5'],
    [true, 6, false, 'lt5'],
    [true, 6.01, false, '5to20'],
    [true, 21, false, '5to20'],
    [true, 21.01, false, 'indication'],
    [true, 15, true, 'indication'],
    [false, 3, false, 'incorrect'],
    [false, 30, true, 'incorrect'],
  ] as const)('correct=%s seconds=%s hint=%s → %s', (correct, seconds, hint, expected) => {
    expect(classifyClntResponse(correct, seconds, hint)).toBe(expected);
  });
});

describe('clntHint', () => {
  it('is the first letter of the answer, uppercase', () => {
    expect(clntHint(item('árbol'))).toBe('Á');
    expect(clntHint(item('gato'))).toBe('G');
  });
});

describe('generateClntSequence', () => {
  it('shows every image once, keeping each category together', () => {
    const sequence = generateClntSequence(seededRng(4), CLNT_MANIFEST.items);
    expect(sequence).toHaveLength(40);
    expect(new Set(sequence.map((i) => i.id)).size).toBe(40);
    const categoryRuns = sequence
      .map((i) => i.category)
      .filter((category, i, all) => i === 0 || category !== all[i - 1]);
    expect(categoryRuns).toHaveLength(5);
    expect(new Set(categoryRuns).size).toBe(5);
  });

  it('is reproducible with the same seed and varies with another', () => {
    const ids = (seed: number) =>
      generateClntSequence(seededRng(seed), CLNT_MANIFEST.items).map((i) => i.id);
    expect(ids(10)).toEqual(ids(10));
    expect(ids(10)).not.toEqual(ids(11));
  });
});

describe('scoreClnt', () => {
  const items = CLNT_MANIFEST.items;
  const [first, second, third, fourth] = items as [ClntItem, ClntItem, ClntItem, ClntItem];

  it('classifies each response and totals correct answers (lt5 + 5to20 + indication)', () => {
    const score = scoreClnt(
      [
        { imageId: first.id, patientAnswer: first.answer, seconds: 3, hintShown: false },
        { imageId: second.id, patientAnswer: second.answer, seconds: 12, hintShown: false },
        { imageId: third.id, patientAnswer: third.answer, seconds: 25, hintShown: true },
        { imageId: fourth.id, patientAnswer: 'no sé', seconds: 9, hintShown: false },
      ],
      items,
    );
    expect(score.responses_les_5s).toBe(1);
    expect(score.responses_les_20s).toBe(1);
    expect(score.indications).toBe(1);
    expect(score.errors).toBe(1);
    expect(score.total_result).toBe(3);
    expect(score.responses.map((r) => r.type)).toEqual(['lt5', '5to20', 'indication', 'incorrect']);
    expect(score.responses[0]).toMatchObject({
      imageId: first.id,
      category: first.category,
      question: first.question,
      correctAnswer: first.answer,
      patientAnswer: first.answer,
      seconds: 3,
    });
  });

  it('scores a timed-out image (empty answer) as incorrect', () => {
    const score = scoreClnt(
      [{ imageId: first.id, patientAnswer: '', seconds: 60, hintShown: true }],
      items,
    );
    expect(score.errors).toBe(1);
    expect(score.total_result).toBe(0);
  });

  it('rejects images that are not in the manifest', () => {
    expect(() =>
      scoreClnt([{ imageId: 'unknown', patientAnswer: 'x', seconds: 1, hintShown: false }], items),
    ).toThrow(/Unknown CLNT image/);
  });
});
