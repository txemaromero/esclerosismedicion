import { USER_TYPES, type UserType } from '@esclerosismedicion/shared';
import { model, Schema, type Types } from 'mongoose';

/**
 * `counters`: atomic sequences (`patient`, `professional`, `<type>:<record_id>`), incremented with
 * findOneAndUpdate + $inc so concurrent requests never get the same id.
 */
export interface CounterDoc {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterDoc>(
  { _id: { type: String, required: true }, seq: { type: Number, required: true, default: 0 } },
  { collection: 'counters', versionKey: false },
);

export const Counter = model<CounterDoc>('Counter', counterSchema);

export const SESSION_REVOKE_REASONS = ['rotated', 'logout', 'credentials', 'reuse'] as const;

export type SessionRevokeReason = (typeof SESSION_REVOKE_REASONS)[number];

/**
 * `sessions`: one document per refresh token (stored as an HMAC, never in clear). Rotated on
 * every refresh; a token family is revoked when a rotated token is reused (D-028).
 */
export interface SessionDoc {
  _id: Types.ObjectId;
  userType: UserType;
  record_id: number;
  tokenHash: string;
  family: string;
  /** Login time of the family: rotations never extend a session past it + SESSION_MAX_AGE. */
  familyStartedAt?: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  /** `rotated` sessions keep serving in-flight access tokens; any other reason ends them now. */
  revokedReason: SessionRevokeReason | null;
  createdAt?: Date;
}

const sessionSchema = new Schema<SessionDoc>(
  {
    userType: { type: String, enum: USER_TYPES, required: true },
    record_id: { type: Number, required: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    familyStartedAt: { type: Date },
    // TTL index: MongoDB deletes the session once it expires.
    expiresAt: { type: Date, required: true, expires: 0 },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, enum: [...SESSION_REVOKE_REASONS, null], default: null },
  },
  { collection: 'sessions', timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
sessionSchema.index({ userType: 1, record_id: 1 });

export const Session = model<SessionDoc>('Session', sessionSchema);

/**
 * `password_resets`: one live reset link per account (D-087). Only the SHA-256 of the token is
 * stored; the link works once and MongoDB deletes it when it expires.
 */
export interface PasswordResetDoc {
  tokenHash: string;
  userType: UserType;
  record_id: number;
  expiresAt: Date;
  createdAt?: Date;
}

const passwordResetSchema = new Schema<PasswordResetDoc>(
  {
    tokenHash: { type: String, required: true, unique: true },
    userType: { type: String, enum: USER_TYPES, required: true },
    record_id: { type: Number, required: true },
    // TTL index: MongoDB deletes the link once it expires (expiry is also checked on use).
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  {
    collection: 'password_resets',
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);
passwordResetSchema.index({ userType: 1, record_id: 1 });

export const PasswordReset = model<PasswordResetDoc>('PasswordReset', passwordResetSchema);

export const AUDIT_ACTOR_TYPES = [...USER_TYPES, 'anonymous', 'system'] as const;

export type AuditActorType = (typeof AUDIT_ACTOR_TYPES)[number];

export const AUDIT_ACTIONS = [
  'login',
  'login_failed',
  'logout',
  'username_changed',
  'password_changed',
  'password_reset_requested',
  'password_reset',
  'mfa_enabled',
  'mfa_failed',
  'mfa_recovery_used',
  'mfa_recovery_codes_regenerated',
  'mfa_reset',
  'patient_list_viewed',
  'patient_created',
  'patient_viewed',
  'patient_updated',
  'patient_credentials_reset',
  'patient_exported',
  'patient_deactivated',
  'patient_reactivated',
  'results_viewed',
  'test_submitted',
  'test_reminder_sent',
  'reminders_changed',
  'bvmt_corrected',
  'professional_created',
  'legacy_import',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/**
 * `audit_logs` (GDPR accountability): who did what to which record, when and from where.
 * Never contains clinical data, names or credentials.
 */
export interface AuditLogDoc {
  actorType: AuditActorType;
  actorRecordId: number | null;
  action: AuditAction;
  targetType: string | null;
  targetRecordId: number | null;
  at: Date;
  ip: string | null;
}

const auditLogSchema = new Schema<AuditLogDoc>(
  {
    actorType: { type: String, enum: AUDIT_ACTOR_TYPES, required: true },
    actorRecordId: { type: Number, default: null },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    targetType: { type: String, default: null },
    targetRecordId: { type: Number, default: null },
    // Its index (`at_1`, with the retention TTL) is managed by applyAuditRetention.
    at: { type: Date, required: true },
    ip: { type: String, default: null },
  },
  { collection: 'audit_logs', versionKey: false },
);
auditLogSchema.index({ targetType: 1, targetRecordId: 1, at: -1 });

export const AuditLog = model<AuditLogDoc>('AuditLog', auditLogSchema);

const AUDIT_AT_INDEX = 'at_1';

/**
 * Retention of `audit_logs` (GDPR storage limitation): a TTL index on `at` makes MongoDB delete
 * entries older than `days`; 0 keeps them forever (plain index). Run at startup: if the configured
 * retention changed, the index is rebuilt with the new value.
 */
export async function applyAuditRetention(days: number): Promise<void> {
  const expireAfterSeconds = days > 0 ? days * 86_400 : undefined;
  const collection = AuditLog.collection;
  const existing = (await collection.indexes().catch(() => [])).find(
    (index) => index.name === AUDIT_AT_INDEX,
  );
  if (existing && existing.expireAfterSeconds === expireAfterSeconds) return;
  if (existing) await collection.dropIndex(AUDIT_AT_INDEX);
  await collection.createIndex(
    { at: 1 },
    expireAfterSeconds === undefined
      ? { name: AUDIT_AT_INDEX }
      : { name: AUDIT_AT_INDEX, expireAfterSeconds },
    undefined,
  );
}
