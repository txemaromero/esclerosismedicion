import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { type AuthUser, type MeResponse } from '@esclerosismedicion/shared';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../../testing/fakes';
import { AccountService } from '../../core/account/account.service';
import { AuthService } from '../../core/auth/auth.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { ProfilePage } from './profile.page';
import { RecoveryCodesModal } from './recovery-codes-modal';

const me: MeResponse = {
  role: 'professional',
  profile: {
    record_id: 2,
    username: 'pro',
    nombre: 'Pro',
    apellidos: 'Ficticio',
    sexo: null,
    nacimiento: null,
    email: null,
    telefono: null,
    num_patients: 3,
    mfa: { enabled: true, enabled_at: '2026-12-01T09:00:00.000Z', recovery_codes_left: 2 },
  },
};

const patientMe: MeResponse = {
  role: 'patient',
  recordatorios_hospital: true,
  profile: {
    record_id: 4,
    username: '4',
    fecha_app: '2026-01-10T09:00:00.000Z',
    nombre: 'Ana',
    apellidos: 'Ficticia',
    sexo: 'Mujer',
    nacimiento: '1980-05-17T00:00:00.000Z',
    EDSS: 3,
    email: 'ana@example.test',
    telefono: null,
    med_responsable: 'Pro Ficticio',
    medico: 2,
    otros_sintomas: null,
    last_activity: null,
    must_change_password: false,
    fecha_baja: null,
    periodicidad: {},
    recordatorios: true,
    recordatorio_enviado: null,
  },
};

interface PageApi {
  form: {
    setValue(v: object): void;
    patchValue(v: object): void;
    getRawValue(): Record<string, string>;
  };
  action: { set(v: 'password' | 'username'): void };
  issues: () => { path: string; code: string }[];
  submit(): Promise<void>;
  hasUnsavedChanges(): boolean;
  newRecoveryCodes(): Promise<void>;
  changeReminders(on: boolean): Promise<void>;
  me(): MeResponse | null;
}

describe('ProfilePage', () => {
  let ui: FakeUiService;
  let account: Record<
    'me' | 'changeUsername' | 'changePassword' | 'changeReminders',
    ReturnType<typeof vi.fn>
  >;
  let user: ReturnType<typeof signal<AuthUser>>;
  let auth: Pick<AuthService, 'user' | 'role' | 'homeFor' | 'landingFor'> & {
    updateUser: ReturnType<typeof vi.fn>;
  };
  let router: Router;

  async function create(mustChange = false, mustSetupMfa = false): Promise<PageApi> {
    user.set({
      role: 'professional',
      record_id: 2,
      username: 'pro',
      nombre: 'Pro',
      apellidos: 'Ficticio',
      must_change_password: mustChange,
      must_setup_mfa: mustSetupMfa,
    });
    const fixture = TestBed.createComponent(ProfilePage);
    fixture.detectChanges();
    await flushPromises();
    return fixture.componentInstance as unknown as PageApi;
  }

  const fillPassword = (page: PageApi, newPassword = 'Nueva#Clave1', repeat = newPassword) => {
    page.form.setValue({
      currentUsername: 'pro',
      currentPassword: 'Actual#1',
      newUsername: '',
      newPassword,
      newPasswordRepeat: repeat,
    });
  };

  beforeEach(() => {
    ui = new FakeUiService();
    account = {
      me: vi.fn().mockResolvedValue(me),
      changeUsername: vi.fn(),
      changePassword: vi.fn(),
      changeReminders: vi.fn().mockResolvedValue(undefined),
    };
    user = signal<AuthUser>({} as AuthUser);
    auth = {
      user,
      role: () => user().role,
      homeFor: () => '/pro',
      landingFor: (u: AuthUser) => (u.must_setup_mfa ? '/pro/mfa' : '/pro'),
      updateUser: vi.fn((changes: Partial<AuthUser>) => {
        user.update((u) => ({ ...u, ...changes }));
      }),
    } as unknown as typeof auth;
    TestBed.configureTestingModule({
      imports: [ProfilePage],
      providers: [
        provideRouter([]),
        { provide: UiService, useValue: ui },
        { provide: AccountService, useValue: account },
        { provide: AuthService, useValue: auth },
      ],
    });
    TestBed.overrideComponent(ProfilePage, { set: { template: '', imports: [] } });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  describe('email reminders of the patient (D-092)', () => {
    it('turns them off, and does nothing if the value does not change', async () => {
      account.me.mockResolvedValue(patientMe);
      const page = await create();
      await page.changeReminders(false);
      expect(account.changeReminders).toHaveBeenCalledWith(false);
      expect(page.me()).toMatchObject({ profile: { recordatorios: false } });
      expect(ui.toasts).toEqual([ES.profile.reminders.off]);
      await page.changeReminders(false);
      expect(account.changeReminders).toHaveBeenCalledTimes(1);
    });

    it('explains a failure and shows the stored value again', async () => {
      account.me.mockResolvedValue(patientMe);
      const page = await create();
      account.changeReminders.mockRejectedValue(apiErrorResponse(503, 'SERVICE_UNAVAILABLE'));
      await page.changeReminders(false);
      expect(ui.alerts.at(-1)).toEqual({
        header: ES.profile.reminders.error,
        message: ES.apiErrors.SERVICE_UNAVAILABLE,
      });
      expect(account.me).toHaveBeenCalledTimes(2);
    });

    it('is only for patients', async () => {
      const page = await create();
      await page.changeReminders(false);
      expect(account.changeReminders).not.toHaveBeenCalled();
    });
  });

  it('validates with the shared schema before calling the server', async () => {
    const page = await create();
    fillPassword(page, 'debil', 'distinta');
    await page.submit();
    expect(account.changePassword).not.toHaveBeenCalled();
    expect(page.issues().map((i) => i.code)).toEqual(
      expect.arrayContaining(['PASSWORD_TOO_SHORT', 'PASSWORDS_DO_NOT_MATCH']),
    );
    expect(ui.alerts[0]?.header).toBe(ES.profile.formErrorsTitle);
  });

  it('changes the password and confirms it with a toast', async () => {
    account.changePassword.mockResolvedValue(undefined);
    const page = await create();
    fillPassword(page);
    await page.submit();
    expect(account.changePassword).toHaveBeenCalledWith({
      currentUsername: 'pro',
      currentPassword: 'Actual#1',
      newPassword: 'Nueva#Clave1',
      newPasswordRepeat: 'Nueva#Clave1',
    });
    expect(ui.toasts).toEqual([ES.profile.passwordChanged]);
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('after replacing a temporary password, opens the main menu', async () => {
    account.changePassword.mockResolvedValue(undefined);
    const page = await create(true);
    fillPassword(page);
    await page.submit();
    expect(auth.updateUser).toHaveBeenCalledWith({ must_change_password: false });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/pro');
  });

  it('after a temporary password, a professional without a second factor goes to set it up', async () => {
    account.changePassword.mockResolvedValue(undefined);
    const page = await create(true, true);
    fillPassword(page);
    await page.submit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/pro/mfa');
  });

  it('generates new recovery codes in a modal and reloads the count only if they changed', async () => {
    const page = await create();
    await page.newRecoveryCodes();
    expect(ui.modals[0]?.component).toBe(RecoveryCodesModal);
    expect(account.me).toHaveBeenCalledTimes(1);
    ui.modalResult = true;
    await page.newRecoveryCodes();
    expect(account.me).toHaveBeenCalledTimes(2);
  });

  it('explains wrong current credentials and taken usernames', async () => {
    const page = await create();
    account.changePassword.mockRejectedValue(apiErrorResponse(401, 'INVALID_CREDENTIALS'));
    fillPassword(page);
    await page.submit();
    expect(ui.alerts.at(-1)?.message).toBe(ES.profile.invalidCurrent);

    page.action.set('username');
    account.changeUsername.mockRejectedValue(apiErrorResponse(409, 'USERNAME_TAKEN'));
    page.form.setValue({
      currentUsername: 'pro',
      currentPassword: 'Actual#1',
      newUsername: 'otro.usuario',
      newPassword: '',
      newPasswordRepeat: '',
    });
    await page.submit();
    expect(ui.alerts.at(-1)?.message).toBe(ES.apiErrors.USERNAME_TAKEN);
  });

  it('changes the username, updates the session and reloads the profile', async () => {
    account.changeUsername.mockResolvedValue(undefined);
    const page = await create();
    page.action.set('username');
    page.form.setValue({
      currentUsername: 'pro',
      currentPassword: 'Actual#1',
      newUsername: 'Nuevo.Usuario',
      newPassword: '',
      newPasswordRepeat: '',
    });
    await page.submit();
    expect(account.changeUsername).toHaveBeenCalledWith({
      currentUsername: 'pro',
      currentPassword: 'Actual#1',
      newUsername: 'nuevo.usuario',
    });
    expect(auth.updateUser).toHaveBeenCalledWith({ username: 'nuevo.usuario' });
    expect(account.me).toHaveBeenCalledTimes(2);
  });

  it('reports unsaved changes only when something was typed', async () => {
    const page = await create();
    expect(page.hasUnsavedChanges()).toBe(false);
    page.form.patchValue({ currentPassword: 'x' });
    expect(page.hasUnsavedChanges()).toBe(true);
  });
});
