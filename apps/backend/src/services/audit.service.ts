import { type Logger } from '../config/logger.js';
import { type AuditAction, type AuditActorType, AuditLog } from '../models/system.model.js';

export interface AuditEntry {
  actorType: AuditActorType;
  actorRecordId?: number | null;
  action: AuditAction;
  /** `patient`, `professional` or `test:<type>`. */
  targetType?: string | null;
  targetRecordId?: number | null;
  ip?: string | null;
}

/**
 * Accountability log (GDPR art. 5.2 / 30, LOPDGDD). Records who accessed or changed which
 * record; never clinical data, names or credentials. A failure to write is logged but does not
 * break the user's request.
 */
export class AuditService {
  constructor(private readonly logger: Logger) {}

  async record(entry: AuditEntry): Promise<void> {
    try {
      await AuditLog.create({
        actorType: entry.actorType,
        actorRecordId: entry.actorRecordId ?? null,
        action: entry.action,
        targetType: entry.targetType ?? null,
        targetRecordId: entry.targetRecordId ?? null,
        at: new Date(),
        ip: entry.ip ?? null,
      });
    } catch (error) {
      this.logger.error({ err: error, action: entry.action }, 'Could not write audit log');
    }
  }
}
