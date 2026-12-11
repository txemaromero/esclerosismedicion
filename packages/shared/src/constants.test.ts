import { describe, expect, it } from 'vitest';
import { TEST_TYPES, isTestType } from './constants.js';

describe('TEST_TYPES', () => {
  it('lists the six MACFIMS-derived tests without D-KEFS', () => {
    expect(TEST_TYPES).toEqual(['pasat', 'sdmt', 'clnt', 'cowat', 'bvmt', 'jlo']);
  });
});

describe('isTestType', () => {
  it.each(TEST_TYPES)('accepts %s', (type) => {
    expect(isTestType(type)).toBe(true);
  });

  it.each(['dkefs', 'PASAT', '', null, undefined, 3])('rejects %s', (value) => {
    expect(isTestType(value)).toBe(false);
  });
});
