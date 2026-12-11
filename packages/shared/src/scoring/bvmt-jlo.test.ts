import { describe, expect, it } from 'vitest';
import { seededRng } from '../random.js';
import { JLO_CONFIG } from '../test-config.js';
import {
  bvmtCorrectionTotal,
  computeBvmtResult,
  generateBvmtLayout,
  isBvmtCorrectionComplete,
} from './bvmt.js';
import { generateJloItems, jloLineAngleDeg, scoreJlo } from './jlo.js';

describe('BVMT-R correction', () => {
  it.each([
    [{ correct: 6, correct_badPlaced: 0, similar_correctPlaced: 0, errors: 0 }, 12],
    [{ correct: 0, correct_badPlaced: 0, similar_correctPlaced: 0, errors: 6 }, 0],
    [{ correct: 2, correct_badPlaced: 1, similar_correctPlaced: 1, errors: 2 }, 6],
    [{ correct: 0, correct_badPlaced: 3, similar_correctPlaced: 3, errors: 0 }, 6],
  ])('computeBvmtResult(%o) = %i', (correction, expected) => {
    expect(computeBvmtResult(correction)).toBe(expected);
    expect(isBvmtCorrectionComplete(correction)).toBe(true);
  });

  it('computes a live total for incomplete corrections', () => {
    const partial = { correct: 1, correct_badPlaced: 0, similar_correctPlaced: 0, errors: 0 };
    expect(computeBvmtResult(partial)).toBe(2);
    expect(bvmtCorrectionTotal(partial)).toBe(1);
    expect(isBvmtCorrectionComplete(partial)).toBe(false);
  });

  it('rejects negative or fractional counts even if they add up to 6', () => {
    expect(
      isBvmtCorrectionComplete({
        correct: 7,
        correct_badPlaced: -1,
        similar_correctPlaced: 0,
        errors: 0,
      }),
    ).toBe(false);
    expect(
      isBvmtCorrectionComplete({
        correct: 2.5,
        correct_badPlaced: 3.5,
        similar_correctPlaced: 0,
        errors: 0,
      }),
    ).toBe(false);
  });

  it('generateBvmtLayout shuffles six distinct figures', () => {
    const figures = ['a', 'b', 'c', 'd', 'e', 'f'];
    const layout = generateBvmtLayout(seededRng(6), figures);
    expect([...layout].sort()).toEqual(figures);
    expect(() => generateBvmtLayout(seededRng(6), figures.slice(0, 5))).toThrow(RangeError);
    expect(() => generateBvmtLayout(seededRng(6), ['a', 'a', 'b', 'c', 'd', 'e'])).toThrow(
      RangeError,
    );
  });
});

describe('JLO', () => {
  it('lays out 11 lines over a semicircle, 18° apart, line 1 on the left', () => {
    expect(jloLineAngleDeg(1)).toBe(180);
    expect(jloLineAngleDeg(6)).toBe(90);
    expect(jloLineAngleDeg(11)).toBe(0);
    expect(() => jloLineAngleDeg(0)).toThrow(RangeError);
    expect(() => jloLineAngleDeg(12)).toThrow(RangeError);
    expect(() => jloLineAngleDeg(1.5)).toThrow(RangeError);
  });

  it('generates items with two distinct sorted lines and fragments inside the fan', () => {
    const items = generateJloItems(seededRng(12), JLO_CONFIG.real.items);
    expect(items).toHaveLength(30);
    for (const item of items) {
      const [a, b] = item.correctLines;
      expect(a).toBeLessThan(b);
      expect(a).toBeGreaterThanOrEqual(1);
      expect(b).toBeLessThanOrEqual(11);
      expect(item.fragments.map((f) => f.line)).toEqual([a, b]);
      for (const fragment of item.fragments) {
        expect(fragment.length).toBeGreaterThanOrEqual(JLO_CONFIG.fragment.minLength);
        expect(fragment.length).toBeLessThan(JLO_CONFIG.fragment.maxLength);
        expect(fragment.start).toBeGreaterThan(0);
        expect(fragment.start + fragment.length).toBeLessThanOrEqual(1);
      }
    }
    expect(generateJloItems(seededRng(12), 30)).toEqual(items);
  });

  it('scores correctly identified lines (max 60) and fully correct items (max 30)', () => {
    const score = scoreJlo([
      { correctLines: [2, 7], selectedLines: [7, 2] },
      { correctLines: [1, 11], selectedLines: [1, 10] },
      { correctLines: [4, 5], selectedLines: [3, 6] },
    ]);
    expect(score.result).toBe(3);
    expect(score.fully_correct_items).toBe(1);
    expect(score.totalSelectedLines).toEqual([
      [2, 7],
      [1, 10],
      [3, 6],
    ]);
    expect(score.totalCorrectLines).toEqual([
      [2, 7],
      [1, 11],
      [4, 5],
    ]);
  });

  it('scores a perfect test as 60/60', () => {
    const items = generateJloItems(seededRng(1), 30).map((item) => ({
      correctLines: item.correctLines,
      selectedLines: item.correctLines,
    }));
    expect(scoreJlo(items)).toMatchObject({ result: 60, fully_correct_items: 30 });
  });

  it('rejects pairs with the same line twice', () => {
    expect(() => scoreJlo([{ correctLines: [2, 2], selectedLines: [1, 2] }])).toThrow(RangeError);
    expect(() => scoreJlo([{ correctLines: [1, 2], selectedLines: [3, 3] }])).toThrow(RangeError);
  });
});
