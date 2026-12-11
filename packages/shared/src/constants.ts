/** Product identifier. The visible brand text lives in the frontend literals file. */
export const APP_NAME = 'esclerosismedicion';

/**
 * The six neuropsychological tests adapted from the MACFIMS battery.
 * D-KEFS is out of scope (see docs/DECISIONES.md).
 * The order matches the patient test-selection screen.
 */
export const TEST_TYPES = ['pasat', 'sdmt', 'clnt', 'cowat', 'bvmt', 'jlo'] as const;

export type TestType = (typeof TEST_TYPES)[number];

export function isTestType(value: unknown): value is TestType {
  return typeof value === 'string' && (TEST_TYPES as readonly string[]).includes(value);
}

/** A test run is either a real (stored) test or an unlimited, never-stored trial. */
export const TEST_MODES = ['real', 'trial'] as const;

export type TestMode = (typeof TEST_MODES)[number];

/** Authenticated roles. Technical support has no role: it works through CLI scripts. */
export const USER_TYPES = ['patient', 'professional'] as const;

export type UserType = (typeof USER_TYPES)[number];

/** Values of `patient.sexo` / `professional.sexo` as stored in the database. */
export const SEXOS = ['Hombre', 'Mujer', 'Otro'] as const;

export type Sexo = (typeof SEXOS)[number];

/** Expanded Disability Status Scale: 0–10 in steps of 0.5. */
export const EDSS_RANGE = { min: 0, max: 10, step: 0.5 } as const;

/** Longest period between two real tests of a type, in days (D-086, D-089). */
export const TEST_PERIOD_MAX_DAYS = 3650;

/**
 * Second factor of professionals (D-080): TOTP (RFC 6238) with the parameters every
 * authenticator app supports, plus single-use recovery codes.
 */
export const MFA_CONFIG = {
  /** Digits of an authenticator app code. */
  digits: 6,
  /** Seconds each code lasts. */
  periodSeconds: 30,
  /** Codes this many periods before or after the current one are accepted (clock drift). */
  window: 1,
  /** Recovery codes issued at a time. */
  recoveryCodeCount: 10,
  /** Characters of a recovery code, shown as two groups of five. */
  recoveryCodeLength: 10,
  /** Recovery code characters: no 0/O, 1/I/L or U, which are easy to confuse. */
  recoveryCodeAlphabet: 'ABCDEFGHJKMNPQRSTVWXYZ23456789',
  /** Seconds to type the code after the password. */
  challengeTtlSeconds: 300,
  /** Name the authenticator app shows next to the account. */
  issuer: 'esclerosismedicion',
} as const;

/**
 * Password reset by email (D-087): a single-use link to the email of the account's record.
 */
export const PASSWORD_RESET_CONFIG = {
  /** Minutes a link works. */
  linkTtlMinutes: 60,
  /** Random bytes of a link token (256 bits), sent in base64url. */
  tokenBytes: 32,
  /**
   * Accounts of one role listed in a single message: an email may be in several records (a
   * relative who helps several patients).
   */
  maxAccountsPerEmail: 5,
} as const;
