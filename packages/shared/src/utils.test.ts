import { describe, expect, it } from 'vitest';
import { distinctInts, pickOne, randomFloat, randomInt, seededRng, shuffle } from './random.js';
import { normalizeText, removeArticles, stripDiacritics, stripLeadingPhrases } from './text.js';
import { formatMmSs, formatRemaining, parseMmSs } from './time.js';

describe('random', () => {
  it('seededRng is deterministic and stays in [0, 1)', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    const values = Array.from({ length: 1000 }, () => a());
    expect(values).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(seededRng(1)()).not.toBe(seededRng(2)());
  });

  it('randomInt covers the whole inclusive range', () => {
    const rng = seededRng(7);
    const seen = new Set(Array.from({ length: 500 }, () => randomInt(rng, 1, 9)));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('randomInt rejects invalid ranges', () => {
    const rng = seededRng(1);
    expect(() => randomInt(rng, 5, 4)).toThrow(RangeError);
    expect(() => randomInt(rng, 0.5, 4)).toThrow(RangeError);
  });

  it('randomFloat stays within bounds', () => {
    const rng = seededRng(3);
    for (let i = 0; i < 100; i++) {
      const value = randomFloat(rng, 0.25, 0.45);
      expect(value).toBeGreaterThanOrEqual(0.25);
      expect(value).toBeLessThan(0.45);
    }
  });

  it('shuffle returns a permutation without mutating the input', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const output = shuffle(seededRng(9), input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...output].sort()).toEqual(input);
  });

  it('pickOne returns an element and refuses an empty list', () => {
    expect(['a', 'b', 'c']).toContain(pickOne(seededRng(4), ['a', 'b', 'c']));
    expect(() => pickOne(seededRng(4), [])).toThrow(RangeError);
  });

  it('distinctInts picks distinct values and refuses impossible requests', () => {
    const values = distinctInts(seededRng(5), 1, 11, 2);
    expect(new Set(values).size).toBe(2);
    expect(() => distinctInts(seededRng(5), 1, 3, 4)).toThrow(RangeError);
  });
});

describe('time', () => {
  it.each([
    [0, '00:00'],
    [4.9, '00:04'],
    [65, '01:05'],
    [180, '03:00'],
    [-3, '00:00'],
  ])('formatMmSs(%s) = %s', (seconds, expected) => {
    expect(formatMmSs(seconds)).toBe(expected);
  });

  it('parseMmSs is the inverse of formatMmSs', () => {
    expect(parseMmSs('03:00')).toBe(180);
    expect(parseMmSs('1:05')).toBe(65);
    expect(() => parseMmSs('1:75')).toThrow(RangeError);
    expect(() => parseMmSs('abc')).toThrow(RangeError);
  });

  it.each([
    [180, '3:00'],
    [179.2, '3:00'],
    [59.01, '1:00'],
    [0.4, '0:01'],
    [0, '0:00'],
    [-1, '0:00'],
  ])('formatRemaining(%s) = %s', (seconds, expected) => {
    expect(formatRemaining(seconds)).toBe(expected);
  });
});

describe('text', () => {
  it('stripDiacritics removes accents and tildes', () => {
    expect(stripDiacritics('camión pingüino araña')).toBe('camion pinguino arana');
  });

  it('normalizeText lowercases, strips punctuation and collapses spaces', () => {
    expect(normalizeText('  ¡El  Árbol, verde!  ')).toBe('el arbol verde');
  });

  it('removeArticles drops Spanish articles as whole words', () => {
    expect(removeArticles('el gato y unos perros')).toBe('gato y perros');
    expect(removeArticles('lobo')).toBe('lobo');
  });

  it('stripLeadingPhrases removes longest prefixes first, repeatedly, never the whole text', () => {
    const prefixes = ['es', 'creo que es', 'creo que'];
    expect(stripLeadingPhrases('creo que es gato', prefixes)).toBe('gato');
    expect(stripLeadingPhrases('es es gato', prefixes)).toBe('gato');
    expect(stripLeadingPhrases('es', prefixes)).toBe('es');
    expect(stripLeadingPhrases('estrella', prefixes)).toBe('estrella');
  });
});
