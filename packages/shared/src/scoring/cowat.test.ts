import { describe, expect, it } from 'vitest';
import { seededRng } from '../random.js';
import {
  DEFAULT_COWAT_LISTS,
  generateCowatOrder,
  groupAnimalPhrases,
  scoreCowat,
  scoreCowatCategory,
  simpleSpanishStem,
  tokenizeCowatTranscript,
} from './cowat.js';

const withDerivatives = { discardDerivatives: true };

describe('tokenizeCowatTranscript', () => {
  it('lowercases, removes punctuation and splits on commas and spaces', () => {
    expect(tokenizeCowatTranscript(['Perro, gato. León', '  ¿Pájaro?  '])).toEqual([
      'perro',
      'gato',
      'león',
      'pájaro',
    ]);
  });

  it('drops tokens with digits', () => {
    expect(tokenizeCowatTranscript(['3 perros y 2x gatos'])).toEqual(['perros', 'y', 'gatos']);
  });
});

describe('groupAnimalPhrases', () => {
  it('joins multi-word animal names, longest first', () => {
    const tokens = ['oso', 'polar', 'gato', 'caballito', 'de', 'mar', 'oso'];
    expect(groupAnimalPhrases(tokens, DEFAULT_COWAT_LISTS.animals)).toEqual([
      'oso polar',
      'gato',
      'caballito de mar',
      'oso',
    ]);
  });
});

describe('scoreCowatCategory — animales', () => {
  it('accepts listed animals (singular and plural) once, accent-insensitively', () => {
    const result = scoreCowatCategory('animales', [
      'Perro, gatos, León, leon, mesa, oso polar, ñu, pinguino',
    ]);
    expect(result.valid).toEqual(['perro', 'gatos', 'león', 'oso polar', 'ñu', 'pinguino']);
    expect(result.said).toEqual([
      'perro',
      'gatos',
      'león',
      'leon',
      'mesa',
      'oso polar',
      'ñu',
      'pinguino',
    ]);
  });
});

describe('scoreCowatCategory — palabras con P', () => {
  it('accepts words starting with p except proper nouns and single letters', () => {
    const result = scoreCowatCategory('palabrasP', [
      'Pan pedro paloma mesa p pilar París pérez pan',
    ]);
    expect(result.valid).toEqual(['pan', 'paloma', 'pilar']);
  });

  it('P without E also rejects words containing e or é', () => {
    const result = scoreCowatCategory('palabrasPsinE', ['pan pera pésame pluma Pablo puma']);
    expect(result.valid).toEqual(['pan', 'pluma', 'puma']);
  });
});

describe('scoreCowatCategory — trial (D)', () => {
  it('accepts words starting with d without the proper-noun check', () => {
    const result = scoreCowatCategory('palabrasD', ['dedo, Daniel, casa, dedo, d']);
    expect(result.valid).toEqual(['dedo', 'daniel']);
  });
});

describe('derivative filter (optional)', () => {
  it('is off by default: plurals and diminutives count as different words', () => {
    expect(scoreCowatCategory('palabrasP', ['pato patos patito']).valid).toHaveLength(3);
  });

  it('when enabled, keeps only the first word of each stem', () => {
    const result = scoreCowatCategory(
      'palabrasP',
      ['pato patos patito pata pan panes'],
      DEFAULT_COWAT_LISTS,
      withDerivatives,
    );
    expect(result.valid).toEqual(['pato', 'pan']);
  });

  it.each([
    ['perro', 'perr'],
    ['perros', 'perr'],
    ['perrito', 'perr'],
    ['perra', 'perr'],
    ['oso', 'oso'],
    ['osos', 'oso'],
    ['ratón', 'raton'],
    ['palacios', 'palaci'],
  ])('simpleSpanishStem(%s) = %s', (word, stem) => {
    expect(simpleSpanishStem(word)).toBe(stem);
  });
});

describe('scoreCowat', () => {
  it('scores the three categories and keeps everything said', () => {
    const score = scoreCowat({
      categoryOrder: ['palabrasP', 'animales', 'palabrasPsinE'],
      responses: {
        animales: ['perro gato', 'perro mesa'],
        palabrasP: ['pato pera Pedro'],
        palabrasPsinE: ['pato pera'],
      },
    });
    expect(score).toEqual({
      categoryOrder: ['palabrasP', 'animales', 'palabrasPsinE'],
      responses: {
        animales: ['perro', 'gato', 'perro', 'mesa'],
        palabrasP: ['pato', 'pera', 'pedro'],
        palabrasPsinE: ['pato', 'pera'],
      },
      animales: ['perro', 'gato'],
      animalesCount: 2,
      palabrasP: ['pato', 'pera'],
      palabrasPCount: 2,
      palabrasPsinE: ['pato'],
      palabrasPsinECount: 1,
    });
  });

  it('scores silence as zero', () => {
    const score = scoreCowat({
      categoryOrder: ['animales', 'palabrasP', 'palabrasPsinE'],
      responses: { animales: [], palabrasP: [], palabrasPsinE: [] },
    });
    expect(score.animalesCount + score.palabrasPCount + score.palabrasPsinECount).toBe(0);
  });
});

describe('generateCowatOrder', () => {
  it('returns the three real categories in random order', () => {
    const order = generateCowatOrder(seededRng(2));
    expect([...order].sort()).toEqual(['animales', 'palabrasP', 'palabrasPsinE']);
  });
});
