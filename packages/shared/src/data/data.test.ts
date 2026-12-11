import { describe, expect, it } from 'vitest';
import { normalizeText } from '../text.js';
import animalesJson from './animales.json' with { type: 'json' };
import {
  ANIMAL_NAMES,
  CLNT_CATEGORIES,
  CLNT_MANIFEST,
  clntManifestSchema,
  PROPER_NAMES_P,
} from './index.js';

describe('animales.json', () => {
  it('lists at least 270 animals, each with singular and plural', () => {
    expect(animalesJson.animals.length).toBeGreaterThanOrEqual(270);
    expect(ANIMAL_NAMES).toHaveLength(animalesJson.animals.length * 2);
  });

  it('has no duplicate animals once normalized', () => {
    const singulars = animalesJson.animals.map((animal) => normalizeText(animal.singular));
    expect(new Set(singulars).size).toBe(singulars.length);
  });

  it('includes common animals and generic names', () => {
    const normalized = new Set(ANIMAL_NAMES.map(normalizeText));
    for (const animal of ['perro', 'gatos', 'pajaro', 'pez', 'peces', 'leones', 'oso polar']) {
      expect(normalized.has(animal), animal).toBe(true);
    }
  });
});

describe('nombres-propios-p.json', () => {
  const names = new Set(PROPER_NAMES_P.map(normalizeText));

  it('only contains words starting with P', () => {
    expect([...names].every((name) => name.startsWith('p'))).toBe(true);
  });

  it('does not exclude common words that are also names', () => {
    for (const word of ['paloma', 'pilar', 'perla', 'pastor', 'palma', 'puma', 'pena', 'prado']) {
      expect(names.has(word), word).toBe(false);
    }
  });
});

describe('CLNT-II manifest', () => {
  it('has 40 items in 5 categories of 8, plus 2 trial items', () => {
    expect(CLNT_MANIFEST.items).toHaveLength(40);
    expect(CLNT_MANIFEST.trialItems).toHaveLength(2);
    for (const category of CLNT_CATEGORIES) {
      expect(
        CLNT_MANIFEST.items.filter((item) => item.category === category),
        category,
      ).toHaveLength(8);
    }
  });

  it('uses the original questions, with the bird exception for "volar"', () => {
    const questions = new Map(CLNT_MANIFEST.items.map((item) => [item.answer, item.question]));
    expect(questions.get('mano')).toBe('¿Qué parte del cuerpo es esta?');
    expect(questions.get('sol')).toBe('¿Qué es esto?');
    expect(questions.get('gato')).toBe('¿Cómo se llama este animal?');
    expect(questions.get('rojo')).toBe('¿De qué color es?');
    expect(questions.get('correr')).toBe('¿Qué está haciendo esta persona?');
    expect(questions.get('volar')).toBe('¿Qué está haciendo este pájaro?');
  });

  it('rejects malformed manifests (wrong count, duplicate ids)', () => {
    const item = CLNT_MANIFEST.items[0]!;
    expect(clntManifestSchema.safeParse({ ...CLNT_MANIFEST, items: [item] }).success).toBe(false);
    const duplicated = { ...CLNT_MANIFEST, trialItems: [item, CLNT_MANIFEST.trialItems[1]] };
    expect(clntManifestSchema.safeParse(duplicated).success).toBe(false);
  });
});
