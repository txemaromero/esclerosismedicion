import { HttpErrorResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { toApiFailure } from '../api/api-error';
import { AuthService, MFA_SETUP_PATH } from './auth.service';

/** Must match the backend (`apps/backend/src/middleware/security.ts`). */
export const CSRF_HEADER = 'X-Requested-With';
export const CSRF_HEADER_VALUE = 'esclerosismedicion';

const API = `${environment.apiUrl}/`;
const COOKIE_ENDPOINTS = new Set([`${API}auth/refresh`, `${API}auth/logout`]);
const PUBLIC_ENDPOINTS = new Set([
  `${API}auth/login`,
  `${API}auth/login/mfa`,
  `${API}health`,
  ...COOKIE_ENDPOINTS,
]);

function isSessionError(error: HttpErrorResponse): boolean {
  if (error.status !== 401) return false;
  const { code } = toApiFailure(error);
  return code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED';
}

/**
 * - Adds `Authorization: Bearer` to API calls.
 * - Adds the anti-CSRF header to the cookie-authenticated endpoints.
 * - On a 401 TOKEN_EXPIRED/UNAUTHENTICATED, refreshes the session once and retries; if that
 *   fails, the session is over.
 * - On a 403 MUST_CHANGE_PASSWORD, sends the user to their profile; on a 403 MUST_SETUP_MFA, to
 *   the second-factor set-up.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API)) return next(req);
  if (COOKIE_ENDPOINTS.has(req.url)) {
    return next(req.clone({ setHeaders: { [CSRF_HEADER]: CSRF_HEADER_VALUE } }));
  }
  if (PUBLIC_ENDPOINTS.has(req.url)) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);
  const withToken = (request: HttpRequest<unknown>) => {
    const token = auth.accessToken();
    return token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;
  };

  const onForbidden = (error: unknown) => {
    const failure = toApiFailure(error);
    const role = auth.role();
    const codes = new Set(failure.details.map((detail) => detail.code));
    if (codes.has('MUST_CHANGE_PASSWORD') && role) {
      auth.updateUser({ must_change_password: true });
      void router.navigateByUrl(`${auth.homeFor(role)}/profile`);
    } else if (codes.has('MUST_SETUP_MFA')) {
      auth.updateUser({ must_setup_mfa: true });
      void router.navigateByUrl(MFA_SETUP_PATH);
    }
    return throwError(() => error);
  };

  return next(withToken(req)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
      if (error.status === 403) return onForbidden(error);
      // Only session problems trigger a refresh; e.g. a wrong current password while changing
      // credentials (401 INVALID_CREDENTIALS) is an ordinary error for the screen to show.
      if (!isSessionError(error) || !auth.isAuthenticated()) return throwError(() => error);
      const role = auth.role();
      return from(auth.refresh()).pipe(
        switchMap((refreshed) => {
          if (!refreshed) {
            void auth.sessionExpired(role);
            return throwError(() => error);
          }
          return next(withToken(req)).pipe(
            catchError((retryError: unknown) => {
              if (retryError instanceof HttpErrorResponse && isSessionError(retryError)) {
                void auth.sessionExpired(role);
              }
              return throwError(() => retryError);
            }),
          );
        }),
      );
    }),
  );
};
