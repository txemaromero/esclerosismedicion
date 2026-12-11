import { describe, expect, it } from 'vitest';
import {
  checkPasswordPolicy,
  generatePassword,
  isPasswordValid,
  passwordSchema,
  secureRandomIndex,
  utf8ByteLength,
} from './password.js';
import { seededRng } from './random.js';

describe('password policy', () => {
  it.each(['Abcdef!', 'Contraseña#1', 'ÑANDÚ-pass', 'Aa1 2 3 4 $'])('accepts %s', (password) => {
    expect(checkPasswordPolicy(password)).toEqual([]);
    expect(isPasswordValid(password)).toBe(true);
  });

  it('requires at least 7 characters (counted as code points)', () => {
    expect(checkPasswordPolicy('Abcde!')).toEqual(['PASSWORD_TOO_SHORT']);
    expect(checkPasswordPolicy('Ñañañ!🙂')).toEqual([]);
  });

  it('requires an uppercase letter', () => {
    expect(checkPasswordPolicy('abcdef!')).toEqual(['PASSWORD_NO_UPPERCASE']);
  });

  it('requires a symbol; letters with tildes, digits and spaces are not symbols', () => {
    expect(checkPasswordPolicy('Abcdefñ1')).toEqual(['PASSWORD_NO_SYMBOL']);
    expect(checkPasswordPolicy('Abc def 1')).toEqual(['PASSWORD_NO_SYMBOL']);
  });

  it('rejects passwords longer than 72 UTF-8 bytes (bcrypt limit)', () => {
    expect(checkPasswordPolicy(`A!${'a'.repeat(70)}`)).toEqual([]);
    expect(checkPasswordPolicy(`A!${'a'.repeat(71)}`)).toEqual(['PASSWORD_TOO_LONG']);
    expect(checkPasswordPolicy(`A!${'ñ'.repeat(36)}`)).toEqual(['PASSWORD_TOO_LONG']);
  });

  it('reports every broken rule at once', () => {
    expect(checkPasswordPolicy('abc')).toEqual([
      'PASSWORD_TOO_SHORT',
      'PASSWORD_NO_UPPERCASE',
      'PASSWORD_NO_SYMBOL',
    ]);
  });

  it('utf8ByteLength counts 1–4 bytes per code point', () => {
    expect(utf8ByteLength('a')).toBe(1);
    expect(utf8ByteLength('ñ')).toBe(2);
    expect(utf8ByteLength('€')).toBe(3);
    expect(utf8ByteLength('🙂')).toBe(4);
  });

  it('passwordSchema exposes the policy codes as issue messages', () => {
    const result = passwordSchema.safeParse('abc');
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain('PASSWORD_NO_SYMBOL');
    expect(passwordSchema.safeParse('Valida#1').success).toBe(true);
  });
});

describe('generatePassword', () => {
  it('always satisfies the policy and avoids ambiguous characters', () => {
    for (let i = 0; i < 200; i++) {
      const password = generatePassword();
      expect(password).toHaveLength(10);
      expect(isPasswordValid(password)).toBe(true);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/\d/);
      expect(password).not.toMatch(/[0O1lI*+=]/);
    }
  });

  it('accepts a custom length and random source', () => {
    const rng = seededRng(11);
    const deterministic = (n: number): number => Math.floor(rng() * n);
    expect(generatePassword(14, deterministic)).toHaveLength(14);
    expect(() => generatePassword(6)).toThrow(RangeError);
  });

  it('secureRandomIndex stays within range', () => {
    for (let i = 0; i < 100; i++) {
      const value = secureRandomIndex(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
    }
  });
});
