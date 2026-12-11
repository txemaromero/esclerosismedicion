import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  type AuthUser,
  isMfaChallenge,
  type LoginResponse,
  type LoginResult,
  type MfaChallengeResponse,
  type UserType,
} from '@esclerosismedicion/shared';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

interface Session {
  accessToken: string;
  user: AuthUser;
}

/**
 * Navigation state flag: the user already confirmed leaving (logout) or has no choice (expired
 * session), so the "unsaved changes" dialog must not appear.
 */
export const SKIP_UNSAVED_CHANGES = 'skipUnsavedChanges';

/** Path of each role's main menu. */
export const HOME_BY_ROLE: Record<UserType, string> = {
  patient: '/patient',
  professional: '/pro',
};

/** Where a professional sets up the second factor (D-080). */
export const MFA_SETUP_PATH = '/pro/mfa';

/**
 * Session state. The access token lives ONLY in memory (never localStorage); after a reload the session is restored with the httpOnly refresh cookie.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(null);
  private refreshing: Promise<boolean> | null = null;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isAuthenticated = computed(() => this.session() !== null);
  readonly role = computed(() => this.session()?.user.role ?? null);

  accessToken(): string | null {
    return this.session()?.accessToken ?? null;
  }

  homeFor(role: UserType): string {
    return HOME_BY_ROLE[role];
  }

  /**
   * First screen for `user`: the profile while the password is temporary (D-029), then the
   * second-factor set-up of professionals (D-080), then the main menu.
   */
  landingFor(user: AuthUser): string {
    if (user.must_change_password) return `${this.homeFor(user.role)}/profile`;
    if (user.must_setup_mfa) return MFA_SETUP_PATH;
    return this.homeFor(user.role);
  }

  /**
   * Checks the password. Returns the user, or the challenge of a professional with a second
   * factor, who then sends a code with `verifyMfa`.
   */
  async login(
    userType: UserType,
    username: string,
    password: string,
  ): Promise<AuthUser | MfaChallengeResponse> {
    const result = await firstValueFrom(
      this.http.post<LoginResult>(
        `${environment.apiUrl}/auth/login`,
        { userType, username, password },
        { withCredentials: true },
      ),
    );
    if (isMfaChallenge(result)) return result;
    this.session.set({ accessToken: result.accessToken, user: result.user });
    return result.user;
  }

  /** Second step of a professional's login: a code of the app or a recovery code. */
  async verifyMfa(mfaToken: string, code: string): Promise<AuthUser> {
    const response = await firstValueFrom(
      this.http.post<LoginResponse>(
        `${environment.apiUrl}/auth/login/mfa`,
        { mfaToken, code },
        { withCredentials: true },
      ),
    );
    this.session.set({ accessToken: response.accessToken, user: response.user });
    return response.user;
  }

  /**
   * Gets a new access token with the refresh cookie. Concurrent callers share one request, so
   * parallel 401s do not rotate the token several times.
   */
  refresh(): Promise<boolean> {
    this.refreshing ??= firstValueFrom(
      this.http
        .post<LoginResponse>(`${environment.apiUrl}/auth/refresh`, null, { withCredentials: true })
        .pipe(timeout(environment.startupTimeoutMs)),
    )
      .then((response) => {
        this.session.set({ accessToken: response.accessToken, user: response.user });
        return true;
      })
      .catch(() => {
        this.session.set(null);
        return false;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  /** Called once on start-up: silently restores the session if the refresh cookie is valid. */
  async restoreSession(): Promise<void> {
    await this.refresh();
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post(`${environment.apiUrl}/auth/logout`, null, { withCredentials: true }),
      );
    } catch {
      // The local session is cleared anyway; the server one expires on its own.
    }
    this.session.set(null);
    await this.router.navigateByUrl('/', { state: { [SKIP_UNSAVED_CHANGES]: true } });
  }

  /** Keeps the cached user in step after a profile change. */
  updateUser(changes: Partial<AuthUser>): void {
    this.session.update((current) =>
      current ? { ...current, user: { ...current.user, ...changes } } : current,
    );
  }

  /**
   * The server rejected the session: forget it and go back to the login of the same role
   * (`role` is passed by callers that captured it before the session was cleared).
   */
  async sessionExpired(role: UserType | null = this.role()): Promise<void> {
    this.session.set(null);
    await this.router.navigate(role ? ['/login', role] : ['/'], {
      queryParams: role ? { expired: 1 } : {},
      state: { [SKIP_UNSAVED_CHANGES]: true },
    });
  }
}
