import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  matchTotp,
  otpauthUri,
  timeStep,
  totpCode,
} from './totp.js';

/** Secret of the SHA-1 test vectors of RFC 6238, appendix B. */
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

describe('base32 (RFC 4648 §10, without padding)', () => {
  it.each([
    ['', ''],
    ['f', 'MY'],
    ['fo', 'MZXQ'],
    ['foo', 'MZXW6'],
    ['foob', 'MZXW6YQ'],
    ['fooba', 'MZXW6YTB'],
    ['foobar', 'MZXW6YTBOI'],
  ])('%j ↔ %j', (plain, encoded) => {
    expect(base32Encode(Buffer.from(plain))).toBe(encoded);
    expect(base32Decode(encoded).toString()).toBe(plain);
  });

  it('round-trips random secrets and tolerates case, spaces and padding', () => {
    const secret = generateTotpSecret();
    expect(secret).toHaveLength(20);
    const encoded = base32Encode(secret);
    expect(encoded).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(` ${encoded.toLowerCase()}== `)).toEqual(secret);
    expect(() => base32Decode('MZXW1')).toThrow(RangeError);
  });
});

describe('TOTP (RFC 6238)', () => {
  // Appendix B gives 8 digits; a 6-digit code is the same number modulo 10^6.
  it.each([
    [59, '287082'],
    [1_111_111_109, '081804'],
    [1_111_111_111, '050471'],
    [1_234_567_890, '005924'],
    [2_000_000_000, '279037'],
    [20_000_000_000, '353130'],
  ])('at %i s the code is %s', (seconds, code) => {
    expect(totpCode(RFC_SECRET, timeStep(seconds * 1000))).toBe(code);
  });

  it('accepts the previous, current and next period, and nothing further', () => {
    const now = 1_234_567_890_000;
    const step = timeStep(now);
    for (const offset of [-1, 0, 1]) {
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + offset), now)).toBe(step + offset);
    }
    for (const offset of [-2, 2]) {
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + offset), now)).toBeNull();
    }
    expect(matchTotp(RFC_SECRET, '12345', now)).toBeNull();
  });

  it('never accepts a period at or before the last one used', () => {
    const now = 1_234_567_890_000;
    const step = timeStep(now);
    const code = totpCode(RFC_SECRET, step);
    expect(matchTotp(RFC_SECRET, code, now, step)).toBeNull();
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now, step - 1)).toBeNull();
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now, step)).toBe(step + 1);
  });
});

describe('otpauth URI', () => {
  it('carries the secret, the issuer and the parameters', () => {
    const uri = new URL(otpauthUri(Buffer.from('foobar'), 'dra.prueba'));
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.host).toBe('totp');
    expect(decodeURIComponent(uri.pathname)).toBe('/esclerosismedicion:dra.prueba');
    expect(Object.fromEntries(uri.searchParams)).toEqual({
      secret: 'MZXW6YTBOI',
      issuer: 'esclerosismedicion',
      algorithm: 'SHA1',
      digits: '6',
      period: '30',
    });
  });
});
