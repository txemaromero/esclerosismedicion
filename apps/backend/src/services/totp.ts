/**
 * TOTP (RFC 6238) over HOTP (RFC 4226) with HMAC-SHA1, 6 digits and 30 s periods: the
 * parameters every authenticator app supports (D-080). No dependency: node:crypto is enough.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { MFA_CONFIG } from '@esclerosismedicion/shared';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 without padding, as `otpauth://` URIs and authenticator apps use it. */
export function base32Encode(bytes: Uint8Array): string {
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET.charAt((buffer >>> (bits - 5)) & 31);
      bits -= 5;
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) output += BASE32_ALPHABET.charAt((buffer << (5 - bits)) & 31);
  return output;
}

/** Inverse of `base32Encode`; ignores case, spaces and padding. */
export function base32Decode(text: string): Buffer {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text.toUpperCase().replace(/[\s=]/g, '')) {
    const value = BASE32_ALPHABET.indexOf(char);
    if (value === -1) throw new RangeError('Invalid base32 text');
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
    buffer &= (1 << bits) - 1;
  }
  return Buffer.from(bytes);
}

/** 160 random bits: the secret size RFC 4226 recommends for HMAC-SHA1. */
export function generateTotpSecret(): Buffer {
  return randomBytes(20);
}

/** Number of the period that contains `nowMs`. */
export function timeStep(nowMs: number): number {
  return Math.floor(nowMs / 1000 / MFA_CONFIG.periodSeconds);
}

/** The code an authenticator app shows during period `step`. */
export function totpCode(secret: Uint8Array, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', secret).update(counter).digest();
  const offset = (hmac.at(-1) ?? 0) & 0x0f;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** MFA_CONFIG.digits).padStart(MFA_CONFIG.digits, '0');
}

/**
 * Period of `code` within the accepted window around `nowMs`, later than `lastUsedStep`, or null.
 * A code is never accepted twice (RFC 6238 §5.2), not even another one from an earlier period.
 * Every candidate is compared in constant time.
 */
export function matchTotp(
  secret: Uint8Array,
  code: string,
  nowMs: number,
  lastUsedStep = -1,
): number | null {
  const typed = Buffer.from(code);
  const current = timeStep(nowMs);
  let match: number | null = null;
  for (let step = current - MFA_CONFIG.window; step <= current + MFA_CONFIG.window; step++) {
    const expected = Buffer.from(totpCode(secret, step));
    const equal = expected.length === typed.length && timingSafeEqual(expected, typed);
    if (equal && step > lastUsedStep && match === null) match = step;
  }
  return match;
}

/** URI the authenticator app reads from the QR code (Key Uri Format). */
export function otpauthUri(secret: Uint8Array, account: string): string {
  const issuer = encodeURIComponent(MFA_CONFIG.issuer);
  const params = new URLSearchParams({
    secret: base32Encode(secret),
    issuer: MFA_CONFIG.issuer,
    algorithm: 'SHA1',
    digits: String(MFA_CONFIG.digits),
    period: String(MFA_CONFIG.periodSeconds),
  });
  return `otpauth://totp/${issuer}:${encodeURIComponent(account)}?${params.toString()}`;
}
