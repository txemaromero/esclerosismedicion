import { createHash, randomBytes } from 'node:crypto';
import {
  PASSWORD_RESET_CONFIG,
  type PasswordResetConfirmRequest,
  type PasswordResetLinkResponse,
  type PasswordResetRequest,
  type PasswordResetStatusResponse,
  type UserType,
} from '@esclerosismedicion/shared';
import { AppError } from '../errors.js';
import { Patient, Professional } from '../models/people.model.js';
import { PasswordReset } from '../models/system.model.js';
import { type AuditService } from './audit.service.js';
import { type BackgroundTasks } from './background.js';
import { passwordChangedMessage, type ResetLink, resetLinksMessage } from './mail-messages.js';
import { type Mailer } from './mailer.js';
import { type PasswordService } from './password.service.js';
import { type TokenService } from './token.service.js';

/** Page of the web app that sets the new password. The token goes in the fragment (D-087). */
export const RESET_PAGE_PATH = '/reset-password';

interface Account {
  record_id: number;
  username: string;
  email: string | null;
}

const ACCOUNT_FIELDS = 'record_id username email';

/** Tokens are 256 random bits: a plain SHA-256 is enough to keep them out of the database. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Discharged patients (D-088) get no links and no notices: they cannot log in. */
const ACTIVE_PATIENT = { fecha_baja: null };

function findAccount(userType: UserType, recordId: number): Promise<Account | null> {
  const filter = { record_id: recordId };
  return userType === 'patient'
    ? Patient.findOne({ ...filter, ...ACTIVE_PATIENT })
        .select(ACCOUNT_FIELDS)
        .lean<Account>()
    : Professional.findOne(filter).select(ACCOUNT_FIELDS).lean<Account>();
}

function findAccountsByEmail(userType: UserType, email: string): Promise<Account[]> {
  const limit = PASSWORD_RESET_CONFIG.maxAccountsPerEmail;
  return userType === 'patient'
    ? Patient.find({ email, ...ACTIVE_PATIENT })
        .select(ACCOUNT_FIELDS)
        .sort({ record_id: 1 })
        .limit(limit)
        .lean<Account[]>()
    : Professional.find({ email })
        .select(ACCOUNT_FIELDS)
        .sort({ record_id: 1 })
        .limit(limit)
        .lean<Account[]>();
}

/** The reset links of an account stop working: its password changed some other way. */
export async function discardResetLinks(userType: UserType, recordId: number): Promise<void> {
  await PasswordReset.deleteMany({ userType, record_id: recordId });
}

/**
 * Password reset by email (D-087). With the email of their record, patients and professionals
 * get their username and a single-use link to choose a new password. Without a mail server the
 * feature is off. Also sends the notice of every password change.
 */
export class PasswordResetService {
  constructor(
    private readonly mailer: Mailer | null,
    private readonly publicUrl: string,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly background: BackgroundTasks,
    private readonly clock: () => number = Date.now,
  ) {}

  status(): PasswordResetStatusResponse {
    return {
      enabled: this.mailer !== null,
      linkTtlMinutes: PASSWORD_RESET_CONFIG.linkTtlMinutes,
    };
  }

  assertEnabled(): Mailer {
    if (!this.mailer) throw new AppError('PASSWORD_RESET_DISABLED');
    return this.mailer;
  }

  /**
   * Sends the links in the background: the answer is the same, and takes the same time, whether
   * or not the email is in any record.
   */
  request(body: PasswordResetRequest, ip: string | null): void {
    const mailer = this.assertEnabled();
    this.background.run('password-reset-links', () => this.sendLinks(mailer, body, ip));
  }

  private async sendLinks(
    mailer: Mailer,
    { userType, email }: PasswordResetRequest,
    ip: string | null,
  ): Promise<void> {
    const accounts = await findAccountsByEmail(userType, email);
    if (accounts.length === 0) return;
    const expiresAt = new Date(this.clock() + PASSWORD_RESET_CONFIG.linkTtlMinutes * 60_000);
    const links: ResetLink[] = [];
    for (const account of accounts) {
      const token = randomBytes(PASSWORD_RESET_CONFIG.tokenBytes).toString('base64url');
      // One live link per account: asking again replaces the previous one.
      await discardResetLinks(userType, account.record_id);
      await PasswordReset.create({
        tokenHash: hashToken(token),
        userType,
        record_id: account.record_id,
        expiresAt,
      });
      links.push({
        username: account.username,
        url: `${this.publicUrl}${RESET_PAGE_PATH}#${token}`,
      });
      await this.audit.record({
        actorType: 'anonymous',
        action: 'password_reset_requested',
        targetType: userType,
        targetRecordId: account.record_id,
        ip,
      });
    }
    await mailer.send(resetLinksMessage(email, links));
  }

  private liveLink(token: string) {
    return { tokenHash: hashToken(token), expiresAt: { $gt: new Date(this.clock()) } };
  }

  /** The account a link is for, shown before asking for the new password. */
  async inspect(token: string): Promise<PasswordResetLinkResponse> {
    this.assertEnabled();
    const reset = await PasswordReset.findOne(this.liveLink(token)).lean();
    const account = reset ? await findAccount(reset.userType, reset.record_id) : null;
    if (!reset || !account) throw new AppError('RESET_LINK_INVALID');
    return { userType: reset.userType, username: account.username };
  }

  /**
   * Sets the new password: the link stops working, the password is no longer temporary and every
   * session of the account ends. The second factor of a professional does not change.
   */
  async confirm(
    { token, newPassword }: PasswordResetConfirmRequest,
    ip: string | null,
  ): Promise<void> {
    this.assertEnabled();
    const password = await this.passwords.hash(newPassword);
    // Taken atomically: the same link open twice changes the password once.
    const reset = await PasswordReset.findOneAndDelete(this.liveLink(token)).lean();
    if (!reset) throw new AppError('RESET_LINK_INVALID');
    const { userType, record_id: recordId } = reset;
    const update = { $set: { password, must_change_password: false } };
    const { matchedCount } =
      userType === 'patient'
        ? await Patient.updateOne({ record_id: recordId }, update)
        : await Professional.updateOne({ record_id: recordId }, update);
    if (matchedCount === 0) throw new AppError('RESET_LINK_INVALID');
    await this.tokens.revokeAllSessions(userType, recordId);
    await this.audit.record({
      actorType: userType,
      actorRecordId: recordId,
      action: 'password_reset',
      targetType: userType,
      targetRecordId: recordId,
      ip,
    });
    this.notifyPasswordChanged(userType, recordId);
  }

  /**
   * Tells the owner of an account, by email, that its password changed. Nothing without a mail
   * server or an email in the record.
   */
  notifyPasswordChanged(userType: UserType, recordId: number): void {
    const mailer = this.mailer;
    if (!mailer) return;
    this.background.run('password-changed-notice', async () => {
      const account = await findAccount(userType, recordId);
      if (account?.email) {
        await mailer.send(passwordChangedMessage(account.email, userType, account.username));
      }
    });
  }
}
