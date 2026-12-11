import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  type ChangePasswordRequest,
  type ChangeUsernameRequest,
  type HealthResponse,
  type MeResponse,
  type MfaRecoveryCodesResponse,
  type MfaSetupResponse,
  type PasswordResetConfirmRequest,
  type PasswordResetLinkResponse,
  type PasswordResetRequest,
  type PasswordResetStatusResponse,
} from '@esclerosismedicion/shared';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Own account (both roles), password reset by email and server status. */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  me(): Promise<MeResponse> {
    return firstValueFrom(this.http.get<MeResponse>(`${this.api}/me`));
  }

  async changeUsername(body: ChangeUsernameRequest): Promise<void> {
    await firstValueFrom(this.http.patch(`${this.api}/me/username`, body));
  }

  async changePassword(body: ChangePasswordRequest): Promise<void> {
    await firstValueFrom(this.http.patch(`${this.api}/me/password`, body));
  }

  /** The patient's own email reminders when a test is due again (D-092). */
  async changeReminders(on: boolean): Promise<void> {
    await firstValueFrom(this.http.patch(`${this.api}/me/reminders`, { recordatorios: on }));
  }

  /**
   * New secret for the authenticator app (D-080). Replacing an active second factor needs a
   * current code (or a recovery code).
   */
  startMfaSetup(code?: string): Promise<MfaSetupResponse> {
    return firstValueFrom(
      this.http.post<MfaSetupResponse>(`${this.api}/me/mfa/setup`, code ? { code } : {}),
    );
  }

  /** Activates the new secret; returns the recovery codes, shown once. */
  async enableMfa(code: string): Promise<string[]> {
    const body = await firstValueFrom(
      this.http.post<MfaRecoveryCodesResponse>(`${this.api}/me/mfa/enable`, { code }),
    );
    return body.recoveryCodes;
  }

  /** New recovery codes; the old ones stop working. */
  async regenerateRecoveryCodes(code: string): Promise<string[]> {
    const body = await firstValueFrom(
      this.http.post<MfaRecoveryCodesResponse>(`${this.api}/me/mfa/recovery-codes`, { code }),
    );
    return body.recoveryCodes;
  }

  /** Whether the server can send reset links: it needs a mail server (D-087). */
  passwordResetStatus(): Promise<PasswordResetStatusResponse> {
    return firstValueFrom(
      this.http.get<PasswordResetStatusResponse>(`${this.api}/auth/password-reset`),
    );
  }

  /** Always accepted: the answer never says whether the email is in a record. */
  async requestPasswordReset(body: PasswordResetRequest): Promise<void> {
    await firstValueFrom(this.http.post(`${this.api}/auth/password-reset`, body));
  }

  /** The account a reset link is for; fails with RESET_LINK_INVALID if it no longer works. */
  checkResetLink(token: string): Promise<PasswordResetLinkResponse> {
    return firstValueFrom(
      this.http.post<PasswordResetLinkResponse>(`${this.api}/auth/password-reset/check`, {
        token,
      }),
    );
  }

  async resetPassword(body: PasswordResetConfirmRequest): Promise<void> {
    await firstValueFrom(this.http.post(`${this.api}/auth/password-reset/confirm`, body));
  }

  /** True when the API and its database answer (the login screen checks it on load). */
  async isServerUp(): Promise<boolean> {
    try {
      const health = await firstValueFrom(
        this.http
          .get<HealthResponse>(`${this.api}/health`)
          .pipe(timeout(environment.startupTimeoutMs)),
      );
      return health.status === 'ok';
    } catch {
      return false;
    }
  }
}
