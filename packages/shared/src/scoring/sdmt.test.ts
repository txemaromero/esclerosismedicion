import { describe, expect, it } from 'vitest';
import { seededRng } from '../random.js';
import {
  generateSdmtItems,
  generateSdmtKey,
  scoreSdmt,
  summarizeSymbolMistakes,
  type SymbolMistake,
} from './sdmt.js';

const SYMBOLS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
/** a=1, b=2, … i=9 */
const KEY = SYMBOLS.map((symbol, i) => ({ symbol, number: i + 1 }));

describe('generateSdmtKey', () => {
  it('pairs every symbol with a distinct digit 1–9 in a shuffled order', () => {
    const key = generateSdmtKey(seededRng(3), SYMBOLS);
    expect(key.map((pair) => pair.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(key.map((pair) => pair.symbol).sort()).toEqual(SYMBOLS);
    expect(key.map((pair) => pair.symbol)).not.toEqual(SYMBOLS);
  });

  it('requires 9 distinct symbols', () => {
    expect(() => generateSdmtKey(seededRng(1), SYMBOLS.slice(0, 8))).toThrow(RangeError);
    expect(() => generateSdmtKey(seededRng(1), [...SYMBOLS.slice(0, 8), 'a'])).toThrow(RangeError);
  });
});

describe('generateSdmtItems', () => {
  it('never repeats a symbol in consecutive cells', () => {
    const items = generateSdmtItems(seededRng(8), SYMBOLS, 110);
    expect(items).toHaveLength(110);
    expect(items.every((item) => SYMBOLS.includes(item))).toBe(true);
    expect(items.every((item, i) => i === 0 || item !== items[i - 1])).toBe(true);
  });

  it('needs at least two symbols', () => {
    expect(() => generateSdmtItems(seededRng(1), ['a'], 5)).toThrow(RangeError);
  });
});

describe('scoreSdmt', () => {
  it('counts correct answers and records confusions with the symbol of the entered digit', () => {
    const score = scoreSdmt({
      symbolNumberMap: KEY,
      items: ['a', 'b', 'c', 'd', 'e'],
      answers: [
        { value: 1, elapsedMs: 2000 },
        { value: 3, elapsedMs: 4500 }, // b → 2 expected, entered 3 = c
        { value: 3, elapsedMs: 7000 },
        { value: 9, elapsedMs: 61_000 }, // d → 4 expected, entered 9 = i
      ],
    });
    expect(score.total_result).toBe(2);
    expect(score.total_mistakes).toBe(2);
    expect(score.result_increment).toEqual([1, 1, 2, 2]);
    expect(score.times).toEqual(['00:02', '00:04', '00:07', '01:01']);
    expect(score.symbol_mistakes).toEqual([
      { symbol: 'b', expected: 2, entered: 3, confusedWith: 'c' },
      { symbol: 'd', expected: 4, entered: 9, confusedWith: 'i' },
    ]);
  });

  it('scores an empty run as zero', () => {
    const score = scoreSdmt({ symbolNumberMap: KEY, items: ['a', 'b'], answers: [] });
    expect(score).toEqual({
      total_result: 0,
      total_mistakes: 0,
      times: [],
      result_increment: [],
      symbol_mistakes: [],
    });
  });

  it('rejects more answers than items and symbols outside the key', () => {
    const answer = { value: 1, elapsedMs: 1000 };
    expect(() =>
      scoreSdmt({ symbolNumberMap: KEY, items: ['a'], answers: [answer, answer] }),
    ).toThrow(RangeError);
    expect(() => scoreSdmt({ symbolNumberMap: KEY, items: ['z'], answers: [answer] })).toThrow(
      /not in the key/,
    );
  });
});

describe('summarizeSymbolMistakes', () => {
  it('groups mistakes by symbol and confusion, most frequent first', () => {
    const mistakes: SymbolMistake[] = [
      { symbol: 'b', expected: 2, entered: 3, confusedWith: 'c' },
      { symbol: 'd', expected: 4, entered: 9, confusedWith: 'i' },
      { symbol: 'b', expected: 2, entered: 5, confusedWith: 'e' },
      { symbol: 'b', expected: 2, entered: 3, confusedWith: 'c' },
    ];
    expect(summarizeSymbolMistakes(mistakes)).toEqual([
      {
        symbol: 'b',
        count: 3,
        confusions: [
          { symbol: 'c', count: 2 },
          { symbol: 'e', count: 1 },
        ],
      },
      { symbol: 'd', count: 1, confusions: [{ symbol: 'i', count: 1 }] },
    ]);
  });

  it('orders ties alphabetically and handles no mistakes', () => {
    expect(summarizeSymbolMistakes([])).toEqual([]);
    const tie = summarizeSymbolMistakes([
      { symbol: 'f', expected: 6, entered: 1, confusedWith: 'a' },
      { symbol: 'c', expected: 3, entered: 2, confusedWith: 'b' },
      { symbol: 'c', expected: 3, entered: 1, confusedWith: 'a' },
      { symbol: 'f', expected: 6, entered: 2, confusedWith: 'b' },
    ]);
    expect(tie.map((entry) => entry.symbol)).toEqual(['c', 'f']);
    expect(tie[0]?.confusions.map((c) => c.symbol)).toEqual(['a', 'b']);
  });
});
