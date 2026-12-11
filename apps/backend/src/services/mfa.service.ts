/**
 * Second factor of professionals (D-080): set-up, verification and recovery codes. The TOTP
 * secrets are stored encrypted (D-081), so a database dump or a backup alone does not reveal them.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomInt } from 'node:crypto';
import {
  isRecoveryCode,
  isTotpCode,
  MFA_CONFIG,
  type MfaSetupResponse,
} from '@esclerosismedicion/shared';
import { type Env } from '../config/env.js';
import { AppError } from '../errors.js';
import { Professional, type ProfessionalMfa } from '../models/people.model.js';
import { PasswordService } from './password.service.js';
import { base32Decode, base32Encode, generateTotpSecret, matchTotp, otpauthUri } from './totp.js';

const CIPHER = 'aes-256-gcm';
const FORMAT_VERSION = 'v1';
/** HKDF salt: fixed and public, it only separates this key from other uses of the secret. */
const APP_SALT = 'esclerosismedicion';
/** A set-up not confirmed within this time has to start again. */
export const MFA_PENDING_TTL_MS = 15 * 60 * 1000;

export type SecondFactor = 'totp' | 'recovery';

/** A stored secret does not decrypt: MFA_ENCRYPTION_KEY changed or the data was altered. */
export class MfaKeyError extends Error {
  constructor() {
    super('A second-factor secret cannot be decrypted: check MFA_ENCRYPTION_KEY');
    this.name = 'MfaKeyError';
  }
}

const EMPTY_MFA: ProfessionalMfa = {
  secret: null,
  enabled_at: null,
  last_used_step: 0,
  recovery_codes: [],
  pending_secret: null,
  pending_created_at: null,
};

/** `ABCDEFGHJK` → `ABCDE-FGHJK`: easier to read and to copy by hand. */
export function formatRecoveryCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

function randomRecoveryCode(): string {
  const { recoveryCodeAlphabet: alphabet, recoveryCodeLength: length } = MFA_CONFIG;
  return Array.from({ length }, () => alphabet.charAt(randomInt(alphabet.length))).join('');
}

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');

export class MfaService {
  private readonly key: Buffer;
  private readonly recoveryHashes: PasswordService;

  constructor(
    env: Pick<Env, 'MFA_ENCRYPTION_KEY' | 'BCRYPT_COST'>,
    private readonly clock: () => number = Date.now,
  ) {
    // HKDF turns the configured secret (any string of 32+ characters) into a 256-bit AES key.
    this.key = Buffer.from(
      hkdfSync('sha256', env.MFA_ENCRYPTION_KEY, APP_SALT, 'mfa-totp-secret/v1', 32),
    );
    // Recovery codes are random (about 49 bits), so a lower bcrypt cost is enough and keeps
    // checking the ten of them quick.
    this.recoveryHashes = new PasswordService(Math.min(env.BCRYPT_COST, 10));
  }

  /**
   * `v1.<iv>.<tag>.<ciphertext>`. The professional's record_id is authenticated data: a secret
   * copied into another account does not decrypt.
   */
  encryptSecret(recordId: number, secret: Uint8Array): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(CIPHER, this.key, iv);
    cipher.setAAD(Buffer.from(`professional:${String(recordId)}`));
    const data = Buffer.concat([cipher.update(secret), cipher.final()]);
    return [FORMAT_VERSION, b64(iv), b64(cipher.getAuthTag()), b64(data)].join('.');
  }

  decryptSecret(recordId: number, stored: string): Buffer {
    const [version, iv, tag, data] = stored.split('.');
    if (version !== FORMAT_VERSION || !iv || !tag || !data) throw new MfaKeyError();
    try {
      const decipher = createDecipheriv(CIPHER, this.key, Buffer.from(iv, 'base64url'));
      decipher.setAAD(Buffer.from(`professional:${String(recordId)}`));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]);
    } catch {
      throw new MfaKeyError();
    }
  }

  /** The professional with the given hidden `mfa` fields. */
  private load(recordId: number, hidden: (keyof ProfessionalMfa)[]) {
    return Professional.findOne({ record_id: recordId })
      .select(hidden.map((field) => `+mfa.${field}`).join(' '))
      .lean();
  }

  /**
   * New secret for the authenticator app, kept aside until confirmed (`enable`). Replacing an
   * active second factor (e.g. a new phone) first requires one of its codes.
   */
  async startSetup(recordId: number, code: string | undefined): Promise<MfaSetupResponse> {
    const professional = await Professional.findOne({ record_id: recordId }).lean();
    if (!professional) throw new AppError('UNAUTHENTICATED');
    if (professional.mfa?.enabled_at) {
      if (!code) throw new AppError('VALIDATION_ERROR', [{ path: 'code', code: 'REQUIRED' }]);
      await this.verify(recordId, code);
    }
    const secret = generateTotpSecret();
    await Professional.updateOne(
      { record_id: recordId },
      {
        $set: {
          'mfa.pending_secret': this.encryptSecret(recordId, secret),
          'mfa.pending_created_at': new Date(this.clock()),
        },
      },
    );
    return { secret: base32Encode(secret), otpauthUri: otpauthUri(secret, professional.username) };
  }

  /**
   * Confirms the set-up with a code of the new secret: it becomes the active one and a new set of
   * recovery codes replaces the old one. Returns the codes in clear, to show them once.
   */
  async enable(recordId: number, code: string): Promise<string[]> {
    const mfa = (await this.load(recordId, ['pending_secret']))?.mfa;
    const pending = mfa?.pending_secret;
    const startedAt = mfa?.pending_created_at;
    if (!pending || !startedAt || this.clock() - startedAt.getTime() > MFA_PENDING_TTL_MS) {
      throw new AppError('MFA_SETUP_NOT_STARTED');
    }
    const step = matchTotp(this.decryptSecret(recordId, pending), code, this.clock());
    if (step === null) throw new AppError('INVALID_MFA_CODE');
    const recovery = await this.newRecoveryCodes();
    const result = await Professional.updateOne(
      { record_id: recordId, 'mfa.pending_secret': pending },
      {
        $set: {
          'mfa.secret': pending,
          'mfa.enabled_at': new Date(this.clock()),
          'mfa.last_used_step': step,
          'mfa.recovery_codes': recovery.hashes,
          'mfa.pending_secret': null,
          'mfa.pending_created_at': null,
        },
      },
    );
    if (result.modifiedCount === 0) throw new AppError('MFA_SETUP_NOT_STARTED');
    return recovery.codes;
  }

  /**
   * Checks a code of the app or a recovery code and uses it up: neither is ever accepted twice.
   * Throws INVALID_MFA_CODE.
   */
  async verify(recordId: number, code: string): Promise<SecondFactor> {
    const mfa = (await this.load(recordId, ['secret', 'recovery_codes']))?.mfa;
    if (!mfa?.enabled_at || !mfa.secret) throw new AppError('INVALID_MFA_CODE');
    if (isTotpCode(code)) {
      const secret = this.decryptSecret(recordId, mfa.secret);
      const step = matchTotp(secret, code, this.clock(), mfa.last_used_step);
      // Conditional update: of two requests with the same code, only one gets through.
      if (
        step !== null &&
        (
          await Professional.updateOne(
            { record_id: recordId, 'mfa.last_used_step': { $lt: step } },
            { $set: { 'mfa.last_used_step': step } },
          )
        ).modifiedCount === 1
      ) {
        return 'totp';
      }
    } else if (isRecoveryCode(code)) {
      for (const hash of mfa.recovery_codes) {
        if (!(await this.recoveryHashes.verify(code, hash))) continue;
        const result = await Professional.updateOne(
          { record_id: recordId, 'mfa.recovery_codes': hash },
          { $pull: { 'mfa.recovery_codes': hash } },
        );
        if (result.modifiedCount === 1) return 'recovery';
        break;
      }
    }
    throw new AppError('INVALID_MFA_CODE');
  }

  /** New recovery codes (the old ones stop working), after checking a current code. */
  async regenerateRecoveryCodes(recordId: number, code: string): Promise<string[]> {
    await this.verify(recordId, code);
    const recovery = await this.newRecoveryCodes();
    await Professional.updateOne(
      { record_id: recordId },
      { $set: { 'mfa.recovery_codes': recovery.hashes } },
    );
    return recovery.codes;
  }

  /**
   * Technical support (CLI): removes the second factor of a professional who lost both the phone
   * and the recovery codes. Returns the record_id, or null if the username does not exist.
   */
  async reset(username: string): Promise<number | null> {
    const professional = await Professional.findOneAndUpdate(
      { username: username.trim().toLowerCase() },
      { $set: { mfa: EMPTY_MFA } },
    ).lean();
    return professional?.record_id ?? null;
  }

  /**
   * Technical support (CLI), after changing MFA_ENCRYPTION_KEY because it leaked: removes every
   * second factor. Returns the record_ids of the professionals that had one.
   */
  async resetAll(): Promise<number[]> {
    const affected = await Professional.find({ 'mfa.enabled_at': { $ne: null } })
      .select('record_id')
      .lean();
    await Professional.updateMany({}, { $set: { mfa: EMPTY_MFA } });
    return affected.map((professional) => professional.record_id);
  }

  /** Development seed and test fixtures only: activates a known, fictitious secret (base32). */
  async activateKnownSecret(recordId: number, base32Secret: string): Promise<void> {
    await Professional.updateOne(
      { record_id: recordId },
      {
        $set: {
          mfa: {
            ...EMPTY_MFA,
            secret: this.encryptSecret(recordId, base32Decode(base32Secret)),
            enabled_at: new Date(this.clock()),
          },
        },
      },
    );
  }

  private async newRecoveryCodes(): Promise<{ codes: string[]; hashes: string[] }> {
    const codes = Array.from({ length: MFA_CONFIG.recoveryCodeCount }, randomRecoveryCode);
    const hashes = await Promise.all(codes.map((code) => this.recoveryHashes.hash(code)));
    return { codes: codes.map(formatRecoveryCode), hashes };
  }
}
