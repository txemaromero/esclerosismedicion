import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  convertToParamMap,
  provideRouter,
  Router,
  type RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { type AuthUser } from '@esclerosismedicion/shared';
import { UiService } from '../ui/ui.service';
import { AuthService, SKIP_UNSAVED_CHANGES } from './auth.service';
import {
  accountReadyGuard,
  guestGuard,
  mfaSetupGuard,
  roleGuard,
  unsavedChangesGuard,
  userTypeParamGuard,
} from './guards';

function fakeAuth(user: AuthUser | null) {
  const homeFor = (role: string) => (role === 'patient' ? '/patient' : '/pro');
  return {
    user: () => user,
    role: () => user?.role ?? null,
    homeFor,
    landingFor: (u: AuthUser) =>
      u.must_change_password
        ? `${homeFor(u.role)}/profile`
        : u.must_setup_mfa
          ? '/pro/mfa'
          : homeFor(u.role),
  };
}

const patient: AuthUser = {
  role: 'patient',
  record_id: 1,
  username: '1',
  nombre: 'P',
  apellidos: 'F',
  must_change_password: false,
  must_setup_mfa: false,
};

const professional: AuthUser = { ...patient, role: 'professional' };

function setup(user: AuthUser | null): void {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AuthService, useValue: fakeAuth(user) }],
  });
}

const urlOf = (result: unknown): string | boolean =>
  result instanceof UrlTree ? result.toString() : (result as boolean);

const route = (params: Record<string, string>) =>
  ({ paramMap: convertToParamMap(params) }) as ActivatedRouteSnapshot;

describe('roleGuard', () => {
  const run = (role: 'patient' | 'professional') =>
    TestBed.runInInjectionContext(() => roleGuard(role)({}, [], undefined as never));

  it('sends anonymous users to the login of that role', () => {
    setup(null);
    expect(urlOf(run('patient'))).toBe('/login/patient');
  });

  it('sends users of the other role to their own area', () => {
    setup(patient);
    expect(urlOf(run('professional'))).toBe('/patient');
  });

  it('lets users of the role in', () => {
    setup(patient);
    expect(run('patient')).toBe(true);
  });
});

describe('accountReadyGuard', () => {
  const run = () =>
    TestBed.runInInjectionContext(() =>
      accountReadyGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );

  it('keeps users with a temporary password on their profile', () => {
    setup({ ...patient, must_change_password: true });
    expect(urlOf(run())).toBe('/patient/profile');
  });

  it('sends professionals without a second factor to set it up (D-080)', () => {
    setup({ ...professional, must_setup_mfa: true });
    expect(urlOf(run())).toBe('/pro/mfa');
    // The password comes first.
    TestBed.resetTestingModule();
    setup({ ...professional, must_change_password: true, must_setup_mfa: true });
    expect(urlOf(run())).toBe('/pro/profile');
  });

  it('lets other users through', () => {
    setup(patient);
    expect(run()).toBe(true);
  });
});

describe('mfaSetupGuard', () => {
  const run = () =>
    TestBed.runInInjectionContext(() =>
      mfaSetupGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );

  it('waits for a temporary password to be changed', () => {
    setup({ ...professional, must_change_password: true, must_setup_mfa: true });
    expect(urlOf(run())).toBe('/pro/profile');
  });

  it('opens for a first set-up and for a change of phone', () => {
    setup({ ...professional, must_setup_mfa: true });
    expect(run()).toBe(true);
    TestBed.resetTestingModule();
    setup(professional);
    expect(run()).toBe(true);
  });
});

describe('guestGuard and userTypeParamGuard', () => {
  const guest = (params: Record<string, string>) =>
    TestBed.runInInjectionContext(() => guestGuard(route(params), {} as RouterStateSnapshot));
  const param = (params: Record<string, string>) =>
    TestBed.runInInjectionContext(() =>
      userTypeParamGuard(route(params), {} as RouterStateSnapshot),
    );

  it('skips the login of the role already logged in', () => {
    setup(patient);
    expect(urlOf(guest({ userType: 'patient' }))).toBe('/patient');
    expect(guest({ userType: 'professional' })).toBe(true);
  });

  it('only accepts the two user types', () => {
    setup(null);
    expect(param({ userType: 'patient' })).toBe(true);
    expect(param({ userType: 'professional' })).toBe(true);
    expect(urlOf(param({ userType: 'admin' }))).toBe('/');
  });
});

describe('unsavedChangesGuard', () => {
  const component = (dirty: boolean) => ({ hasUnsavedChanges: () => dirty });

  async function run(dirty: boolean, answer: boolean, state?: Record<string, unknown>) {
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: UiService, useValue: { confirm } }],
    });
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'currentNavigation').mockReturnValue(
      (state ? { extras: { state } } : null) as ReturnType<Router['currentNavigation']>,
    );
    const result = await TestBed.runInInjectionContext(() =>
      unsavedChangesGuard(
        component(dirty),
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        {} as RouterStateSnapshot,
      ),
    );
    return { result, confirm };
  }

  it('lets clean screens go without asking', async () => {
    const { result, confirm } = await run(false, false);
    expect(result).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks before leaving unsaved data and obeys the answer', async () => {
    expect((await run(true, false)).result).toBe(false);
    TestBed.resetTestingModule();
    expect((await run(true, true)).result).toBe(true);
  });

  it('does not ask again after the user confirmed the logout', async () => {
    const { result, confirm } = await run(true, false, { [SKIP_UNSAVED_CHANGES]: true });
    expect(result).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
});
