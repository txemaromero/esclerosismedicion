/**
 * Field schemas shared by every request. Issue messages are stable codes (e.g. `REQUIRED`,
 * `EMAIL_INVALID`); the frontend maps them to Spanish literals and the backend returns them in
 * `error.details` (D-024).
 */
import * as z from 'zod';
import { EDSS_RANGE, SEXOS } from '../constants.js';

/** Positive integer coming from a route parameter (string) or a JSON body. */
export const recordIdSchema = z.coerce
  .number('ID_INVALID')
  .int('ID_INVALID')
  .positive('ID_INVALID')
  .max(Number.MAX_SAFE_INTEGER, 'ID_INVALID');

/**
 * Username used to log in or to confirm the current credentials. Usernames are case-insensitive:
 * they are stored and compared trimmed and in lowercase (D-017).
 */
export const usernameSchema = z
  .string('REQUIRED')
  .trim()
  .toLowerCase()
  .min(1, 'REQUIRED')
  .max(64, 'USERNAME_INVALID');

/**
 * A username being set: either digits only (the default username is the patient's record_id)
 * or 3–40 lowercase letters, digits, dots, underscores or hyphens.
 */
export const newUsernameSchema = z
  .string('REQUIRED')
  .trim()
  .toLowerCase()
  .regex(/^(?:\d{1,12}|[\p{Ll}\p{N}._-]{3,40})$/u, 'USERNAME_INVALID');

/** Password typed to confirm the current credentials (no policy: it may predate the policy). */
export const currentPasswordSchema = z.string('REQUIRED').min(1, 'REQUIRED').max(256, 'TOO_LONG');

export const nameSchema = z.string('REQUIRED').trim().min(1, 'REQUIRED').max(100, 'TOO_LONG');

export const surnamesSchema = z.string('REQUIRED').trim().min(1, 'REQUIRED').max(150, 'TOO_LONG');

export const sexoSchema = z.enum(SEXOS, 'SEXO_INVALID');

export const edssSchema = z
  .number('EDSS_INVALID')
  .min(EDSS_RANGE.min, 'EDSS_INVALID')
  .max(EDSS_RANGE.max, 'EDSS_INVALID')
  .multipleOf(EDSS_RANGE.step, 'EDSS_INVALID');

/** Calendar date `YYYY-MM-DD` between 1900-01-01 and today. */
export const birthDateSchema = z.iso
  .date({ error: 'DATE_INVALID', abort: true })
  .refine(
    (date) => date >= '1900-01-01' && date <= new Date().toISOString().slice(0, 10),
    'BIRTHDATE_OUT_OF_RANGE',
  );

export const emailSchema = z
  .string('EMAIL_INVALID')
  .trim()
  .toLowerCase()
  .max(254, 'EMAIL_INVALID')
  .pipe(z.email('EMAIL_INVALID'));

/** Phone numbers are strings: they keep prefixes such as +34 and leading zeros. */
export const phoneSchema = z
  .string('PHONE_INVALID')
  .trim()
  .regex(/^\+?\d[\d\s()-]{5,19}$/, 'PHONE_INVALID');

export const notesSchema = z.string('TOO_LONG').trim().max(2000, 'TOO_LONG');
