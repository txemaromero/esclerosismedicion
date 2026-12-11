import {
  mfaConfirmRequestSchema,
  mfaEnableRequestSchema,
  type MfaRecoveryCodesResponse,
  mfaSetupRequestSchema,
} from '@esclerosismedicion/shared';
import { type Request, type RequestHandler, type Response } from 'express';
import { AppError, parseOrThrow } from '../errors.js';
import { clientIp, getAuth } from '../http/context.js';
import { type AuditAction } from '../models/system.model.js';
import { type AuditService } from '../services/audit.service.js';
import { type MfaService } from '../services/mfa.service.js';
import { type TokenService } from '../services/token.service.js';

/** Second factor of the professional who calls (D-080). Identity always from the token. */
export class MfaController {
  constructor(
    private readonly mfa: MfaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  private async record(req: Request, res: Response, action: AuditAction): Promise<void> {
    const auth = getAuth(res);
    await this.audit.record({
      actorType: auth.role,
      actorRecordId: auth.recordId,
      action,
      targetType: auth.role,
      targetRecordId: auth.recordId,
      ip: clientIp(req),
    });
  }

  /** Runs `task`; a wrong code is audited before the 401 goes out. */
  private async checkingCode<T>(req: Request, res: Response, task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      if (error instanceof AppError && error.code === 'INVALID_MFA_CODE') {
        await this.record(req, res, 'mfa_failed');
      }
      throw error;
    }
  }

  /** New secret for the app (QR code). Replacing an active one needs a current code. */
  setup: RequestHandler = async (req, res) => {
    const { code } = parseOrThrow(mfaSetupRequestSchema, req.body);
    const { recordId } = getAuth(res);
    res.json(await this.checkingCode(req, res, () => this.mfa.startSetup(recordId, code)));
  };

  /**
   * Activates the new secret with one of its codes. Every other session is closed: one opened
   * before, with the password alone, must not inherit the new second factor.
   */
  enable: RequestHandler = async (req, res) => {
    const { code } = parseOrThrow(mfaEnableRequestSchema, req.body);
    const auth = getAuth(res);
    const recoveryCodes = await this.checkingCode(req, res, () =>
      this.mfa.enable(auth.recordId, code),
    );
    await this.tokens.revokeAllSessions(auth.role, auth.recordId, auth.sessionId);
    await this.record(req, res, 'mfa_enabled');
    const body: MfaRecoveryCodesResponse = { recoveryCodes };
    res.json(body);
  };

  /** New recovery codes (the old ones stop working), confirmed with a current code. */
  recoveryCodes: RequestHandler = async (req, res) => {
    const { code } = parseOrThrow(mfaConfirmRequestSchema, req.body);
    const { recordId } = getAuth(res);
    const recoveryCodes = await this.checkingCode(req, res, () =>
      this.mfa.regenerateRecoveryCodes(recordId, code),
    );
    await this.record(req, res, 'mfa_recovery_codes_regenerated');
    const body: MfaRecoveryCodesResponse = { recoveryCodes };
    res.json(body);
  };
}
