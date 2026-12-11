import * as z from 'zod';
import { MFA_CONFIG, PASSWORD_RESET_CONFIG, USER_TYPES } from '../constants.js';
import { passwordSchema } from '../password.js';
import { currentPasswordSchema, emailSchema, newUsernameSchema, usernameSchema } from './common.js';

export const loginRequestSchema = z.strictObject({
  userType: z.enum(USER_TYPES, 'USER_TYPE_INVALID'),
  username: usernameSchema,
  password: currentPasswordSchema,
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Changing the username requires the current credentials (as in the original design). */
export const changeUsernameRequestSchema = z.strictObject({
  currentUsername: usernameSchema,
  currentPassword: currentPasswordSchema,
  newUsername: newUsernameSchema,
});

export type ChangeUsernameRequest = z.infer<typeof changeUsernameRequestSchema>;

export const changePasswordRequestSchema = z
  .strictObject({
    currentUsername: usernameSchema,
    currentPassword: currentPasswordSchema,
    newPassword: passwordSchema,
    newPasswordRepeat: z.string('REQUIRED'),
  })
  .refine((body) => body.newPassword === body.newPasswordRepeat, {
    error: 'PASSWORDS_DO_NOT_MATCH',
    path: ['newPasswordRepeat'],
  })
  .refine((body) => body.newPassword !== body.currentPassword, {
    error: 'PASSWORD_UNCHANGED',
    path: ['newPassword'],
  });

export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

const TOTP_CODE = new RegExp(`^\\d{${String(MFA_CONFIG.digits)}}$`);
const RECOVERY_CODE = new RegExp(
  `^[${MFA_CONFIG.recoveryCodeAlphabet}]{${String(MFA_CONFIG.recoveryCodeLength)}}$`,
);

/** Spaces and hyphens are ignored and letters uppercased: `abcde-fghjk` is a valid entry. */
export function normalizeMfaCode(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

/** A code of the authenticator app (after `normalizeMfaCode`). */
export function isTotpCode(code: string): boolean {
  return TOTP_CODE.test(code);
}

/** A recovery code (after `normalizeMfaCode`). */
export function isRecoveryCode(code: string): boolean {
  return RECOVERY_CODE.test(code);
}

const mfaCodeField = (accepts: (code: string) => boolean) =>
  z
    .string('REQUIRED')
    .transform(normalizeMfaCode)
    .pipe(
      z.string().min(1, { error: 'REQUIRED', abort: true }).refine(accepts, 'MFA_CODE_INVALID'),
    );

/** Only a code of the authenticator app (e.g. to confirm a new set-up). */
export const totpCodeSchema = mfaCodeField(isTotpCode);

/** A code of the authenticator app or a recovery code. */
export const mfaCodeSchema = mfaCodeField((code) => isTotpCode(code) || isRecoveryCode(code));

/** Second step of a professional's login (D-080). */
export const mfaLoginRequestSchema = z.strictObject({
  mfaToken: z.string('REQUIRED').min(1, 'REQUIRED').max(4096, 'TOO_LONG'),
  code: mfaCodeSchema,
});

export type MfaLoginRequest = z.infer<typeof mfaLoginRequestSchema>;

/**
 * Starts setting up the second factor. Replacing one already active (another phone) requires a
 * current code.
 */
export const mfaSetupRequestSchema = z.strictObject({ code: mfaCodeSchema.optional() });

export type MfaSetupRequest = z.infer<typeof mfaSetupRequestSchema>;

/** Confirms the set-up with a code of the new secret. */
export const mfaEnableRequestSchema = z.strictObject({ code: totpCodeSchema });

export type MfaEnableRequest = z.infer<typeof mfaEnableRequestSchema>;

/** An action confirmed with the second factor (e.g. new recovery codes). */
export const mfaConfirmRequestSchema = z.strictObject({ code: mfaCodeSchema });

export type MfaConfirmRequest = z.infer<typeof mfaConfirmRequestSchema>;

/**
 * Asks for a password reset link (D-087): the email of the record, which may belong to several
 * accounts of the role. The answer never says whether it does.
 */
export const passwordResetRequestSchema = z.strictObject({
  userType: z.enum(USER_TYPES, 'USER_TYPE_INVALID'),
  email: emailSchema,
});

export type PasswordResetRequest = z.infer<typeof passwordResetRequestSchema>;

/** Length of a link token: the base64url of `PASSWORD_RESET_CONFIG.tokenBytes` bytes. */
const RESET_TOKEN = new RegExp(
  `^[A-Za-z0-9_-]{${String(Math.ceil((PASSWORD_RESET_CONFIG.tokenBytes * 4) / 3))}}$`,
);

/** Token of a reset link. A malformed one is just a link that does not work. */
const resetTokenSchema = z
  .string('RESET_LINK_INVALID')
  .trim()
  .regex(RESET_TOKEN, 'RESET_LINK_INVALID');

/** Checks a reset link before asking for the new password. */
export const passwordResetLinkSchema = z.strictObject({ token: resetTokenSchema });

export type PasswordResetLinkRequest = z.infer<typeof passwordResetLinkSchema>;

/** Sets the new password with a reset link. */
export const passwordResetConfirmSchema = z
  .strictObject({
    token: resetTokenSchema,
    newPassword: passwordSchema,
    newPasswordRepeat: z.string('REQUIRED'),
  })
  .refine((body) => body.newPassword === body.newPasswordRepeat, {
    error: 'PASSWORDS_DO_NOT_MATCH',
    path: ['newPasswordRepeat'],
  });

export type PasswordResetConfirmRequest = z.infer<typeof passwordResetConfirmSchema>;
