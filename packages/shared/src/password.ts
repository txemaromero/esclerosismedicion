import * as z from 'zod';

/**
 * Password policy of the original design: at least 7 characters, one uppercase letter and one symbol.
 * `maxBytes` guards bcrypt, which silently ignores everything past 72 bytes (D-016).
 */
export const PASSWORD_POLICY = {
  minLength: 7,
  maxBytes: 72,
} as const;

export const PASSWORD_ISSUES = [
  'PASSWORD_TOO_SHORT',
  'PASSWORD_TOO_LONG',
  'PASSWORD_NO_UPPERCASE',
  'PASSWORD_NO_SYMBOL',
] as const;

export type PasswordIssue = (typeof PASSWORD_ISSUES)[number];

const UPPERCASE = /\p{Lu}/u;
/** A symbol is any character that is not a letter, a digit or whitespace ("ñ" is a letter). */
const SYMBOL = /[^\p{L}\p{N}\s]/u;

/** UTF-8 length without TextEncoder, so this module stays platform-neutral. */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Lists every rule the password breaks; empty when it is valid. */
export function checkPasswordPolicy(password: string): PasswordIssue[] {
  const issues: PasswordIssue[] = [];
  // Length in code points, so "ñ" or an emoji counts as one character.
  if (Array.from(password).length < PASSWORD_POLICY.minLength) issues.push('PASSWORD_TOO_SHORT');
  if (utf8ByteLength(password) > PASSWORD_POLICY.maxBytes) issues.push('PASSWORD_TOO_LONG');
  if (!UPPERCASE.test(password)) issues.push('PASSWORD_NO_UPPERCASE');
  if (!SYMBOL.test(password)) issues.push('PASSWORD_NO_SYMBOL');
  return issues;
}

export function isPasswordValid(password: string): boolean {
  return checkPasswordPolicy(password).length === 0;
}

/** zod schema for any new password. Issue messages are the `PasswordIssue` codes. */
export const passwordSchema = z.string().superRefine((password, ctx) => {
  for (const issue of checkPasswordPolicy(password)) {
    ctx.addIssue({ code: 'custom', message: issue });
  }
});

/** Returns a uniformly distributed integer in [0, maxExclusive). */
export type RandomIndex = (maxExclusive: number) => number;

interface CryptoLike {
  getRandomValues<T extends Uint32Array>(array: T): T;
}

/** Cryptographically secure index using Web Crypto (available in browsers and Node ≥ 19). */
export const secureRandomIndex: RandomIndex = (maxExclusive) => {
  const cryptoApi = (globalThis as { crypto?: CryptoLike }).crypto;
  if (!cryptoApi) {
    throw new Error('Web Crypto is not available');
  }
  // Rejection sampling avoids modulo bias.
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (;;) {
    const value = cryptoApi.getRandomValues(buffer)[0] ?? 0;
    if (value < limit) return value % maxExclusive;
  }
};

// Characters that are easy to read aloud and to tell apart on paper (no 0/O, 1/l/I). Symbols
// exclude "*" (looks like a masked password when repeated) and "+", "=" (easily misheard).
const GEN_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const GEN_LOWER = 'abcdefghijkmnpqrstuvwxyz';
const GEN_DIGITS = '23456789';
export const GENERATED_PASSWORD_SYMBOLS = '!#$%&?@-';

/**
 * Generates a temporary password that satisfies the policy, for the "generar" button when a
 * professional creates a patient. Always contains at least one uppercase, lowercase, digit and
 * symbol.
 */
export function generatePassword(
  length = 10,
  randomIndex: RandomIndex = secureRandomIndex,
): string {
  if (length < PASSWORD_POLICY.minLength) {
    throw new RangeError(`Password length must be at least ${PASSWORD_POLICY.minLength}`);
  }
  const pick = (alphabet: string): string => alphabet.charAt(randomIndex(alphabet.length));
  const all = GEN_UPPER + GEN_LOWER + GEN_DIGITS + GENERATED_PASSWORD_SYMBOLS;
  const required = [
    pick(GEN_UPPER),
    pick(GEN_LOWER),
    pick(GEN_DIGITS),
    pick(GENERATED_PASSWORD_SYMBOLS),
  ];
  const chars = Array.from({ length: length - required.length }, () => pick(all));
  // Insert each guaranteed character at a random position so none sits at a fixed place.
  for (const char of required) {
    chars.splice(randomIndex(chars.length + 1), 0, char);
  }
  return chars.join('');
}
