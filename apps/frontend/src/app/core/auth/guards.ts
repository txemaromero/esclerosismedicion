import { inject, Injector } from '@angular/core';
import {
  type CanActivateFn,
  type CanDeactivateFn,
  type CanMatchFn,
  Router,
  type UrlTree,
} from '@angular/router';
import { type UserType } from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { AuthService, SKIP_UNSAVED_CHANGES } from './auth.service';

/**
 * Role guard for the patient (`/patient`) and professional (`/pro`) areas. The real protection
 * is on the server; this keeps users out of screens they could not use anyway.
 */
export function roleGuard(role: UserType): CanMatchFn {
  return (): boolean | UrlTree => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const current = auth.role();
    if (current === null) return router.createUrlTree(['/login', role]);
    if (current !== role) return router.createUrlTree([auth.homeFor(current)]);
    return true;
  };
}

/**
 * Mirrors the server rule `requireAccountReady` (D-029, D-080): with a temporary password only
 * the profile is reachable; a professional without a second factor goes to set it up.
 */
export const accountReadyGuard: CanActivateFn = (): boolean | UrlTree => {
  const auth = inject(AuthService);
  const user = auth.user();
  if (user && (user.must_change_password || user.must_setup_mfa)) {
    return inject(Router).createUrlTree([auth.landingFor(user)]);
  }
  return true;
};

/** The second-factor set-up comes after choosing a password. */
export const mfaSetupGuard: CanActivateFn = (): boolean | UrlTree => {
  const auth = inject(AuthService);
  const user = auth.user();
  if (user?.must_change_password) {
    return inject(Router).createUrlTree([auth.landingFor(user)]);
  }
  return true;
};

/** Logged-in users skip the login screen of their own role. */
export const guestGuard: CanActivateFn = (route): boolean | UrlTree => {
  const auth = inject(AuthService);
  const role = auth.role();
  if (role !== null && route.paramMap.get('userType') === role) {
    return inject(Router).createUrlTree([auth.homeFor(role)]);
  }
  return true;
};

/** Implemented by screens with forms or tests in progress. */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
  /** Optional custom texts (e.g. "se perderá el progreso del test"). */
  unsavedChangesMessage?(): { title: string; message: string };
}

/**
 * Asks before leaving a screen with unsaved data. The dialog service is loaded on
 * demand so Ionic's overlays stay out of the initial bundle.
 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = async (component) => {
  const state = inject(Router).currentNavigation()?.extras.state;
  if (state?.[SKIP_UNSAVED_CHANGES] === true || !component.hasUnsavedChanges()) return true;
  const injector = inject(Injector);
  const texts = component.unsavedChangesMessage?.() ?? ES.unsavedChanges;
  const { UiService } = await import('../ui/ui.service');
  return injector.get(UiService).confirm({
    header: texts.title,
    message: texts.message,
    confirmText: ES.unsavedChanges.leave,
    cancelText: ES.unsavedChanges.stay,
  });
};

/** `/login/:userType` only accepts the two roles. */
export const userTypeParamGuard: CanActivateFn = (route): boolean | UrlTree => {
  const userType = route.paramMap.get('userType');
  return userType === 'patient' || userType === 'professional'
    ? true
    : inject(Router).createUrlTree(['/']);
};
