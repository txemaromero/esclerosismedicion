import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { type AuthUser } from '@esclerosismedicion/shared';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../../testing/fakes';
import { AccountService } from '../../core/account/account.service';
import { AuthService } from '../../core/auth/auth.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { LoginPage } from './login.page';

const user = (mustChange = false): AuthUser => ({
  role: 'patient',
  record_id: 4,
  username: '4',
  nombre: 'Ana',
  apellidos: 'Ficticia',
  must_change_password: mustChange,
  must_setup_mfa: false,
});

const professional = (mustSetupMfa = false): AuthUser => ({
  ...user(),
  role: 'professional',
  must_setup_mfa: mustSetupMfa,
});

const challenge = { mfaRequired: true, mfaToken: 'challenge-token', expiresIn: 300 };

interface LoginApi {
  form: {
    setValue(value: object): void;
    patchValue(value: object): void;
    getRawValue(): object;
  };
  mfaToken(): string | null;
  submit(): Promise<void>;
  submitCode(): Promise<void>;
  restart(): void;
}

const homeFor = (role: string) => (role === 'patient' ? '/patient' : '/pro');

describe('LoginPage', () => {
  let ui: FakeUiService;
  let auth: {
    login: ReturnType<typeof vi.fn>;
    verifyMfa: ReturnType<typeof vi.fn>;
    homeFor: (role: string) => string;
    landingFor: (user: AuthUser) => string;
  };
  let account: { isServerUp: ReturnType<typeof vi.fn> };
  let router: Router;

  async function create(serverUp = true) {
    account.isServerUp.mockResolvedValue(serverUp);
    const fixture = TestBed.createComponent(LoginPage);
    fixture.componentRef.setInput('userType', 'patient');
    fixture.detectChanges();
    await flushPromises();
    // Access to the protected API of the page under test.
    return fixture.componentInstance as unknown as LoginApi;
  }

  beforeEach(() => {
    ui = new FakeUiService();
    auth = {
      login: vi.fn(),
      verifyMfa: vi.fn(),
      homeFor,
      landingFor: (u) =>
        u.must_change_password
          ? `${homeFor(u.role)}/profile`
          : u.must_setup_mfa
            ? '/pro/mfa'
            : homeFor(u.role),
    };
    account = { isServerUp: vi.fn() };
    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        { provide: UiService, useValue: ui },
        { provide: AuthService, useValue: auth },
        { provide: AccountService, useValue: account },
      ],
    });
    TestBed.overrideComponent(LoginPage, { set: { template: '', imports: [] } });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  it('checks the server on load and warns when it is down', async () => {
    await create(false);
    expect(ui.alerts).toEqual([{ header: ES.login.serverDownTitle, message: ES.login.serverDown }]);
  });

  it('asks for both fields before calling the server', async () => {
    const page = await create();
    page.form.setValue({ username: '  ', password: '', code: '' });
    await page.submit();
    expect(auth.login).not.toHaveBeenCalled();
    expect(ui.alerts[0]?.message).toBe(ES.login.missingFields);
  });

  it('logs in and opens the main menu of the role', async () => {
    auth.login.mockResolvedValue(user());
    const page = await create();
    page.form.setValue({ username: '4', password: 'Clave#1', code: '' });
    await page.submit();
    expect(auth.login).toHaveBeenCalledWith('patient', '4', 'Clave#1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/patient');
  });

  it('sends users with a temporary password to their profile, explaining why', async () => {
    auth.login.mockResolvedValue(user(true));
    const page = await create();
    page.form.setValue({ username: '4', password: 'Temporal#1', code: '' });
    await page.submit();
    expect(ui.alerts.at(-1)?.message).toBe(ES.login.mustChangePassword);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/patient/profile');
  });

  it.each([
    [apiErrorResponse(401, 'INVALID_CREDENTIALS'), ES.apiErrors.INVALID_CREDENTIALS],
    [apiErrorResponse(429, 'TOO_MANY_REQUESTS'), ES.apiErrors.TOO_MANY_REQUESTS],
    [new HttpErrorResponse({ status: 0 }), ES.apiErrors.SERVICE_UNAVAILABLE],
  ])('explains login failures (%#) and clears the password', async (error, message) => {
    auth.login.mockRejectedValue(error);
    const page = await create();
    page.form.setValue({ username: '4', password: 'Mala#123', code: '' });
    await page.submit();
    expect(ui.alerts.at(-1)?.message).toBe(message);
    expect(page.form.getRawValue()).toEqual({ username: '4', password: '', code: '' });
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('sends a professional without a second factor to set it up', async () => {
    auth.login.mockResolvedValue(professional(true));
    const page = await create();
    page.form.setValue({ username: 'dra', password: 'Clave#1', code: '' });
    await page.submit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/pro/mfa');
  });

  describe('second factor (D-080)', () => {
    async function atCodeStep(): Promise<LoginApi> {
      auth.login.mockResolvedValue(challenge);
      const page = await create();
      page.form.setValue({ username: 'dra', password: 'Clave#1', code: '' });
      await page.submit();
      expect(page.mfaToken()).toBe('challenge-token');
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      // The password never stays in the form.
      expect(page.form.getRawValue()).toEqual({ username: '', password: '', code: '' });
      return page;
    }

    it('asks for the code after the password and then opens the main menu', async () => {
      auth.verifyMfa.mockResolvedValue(professional());
      const page = await atCodeStep();
      page.form.patchValue({ code: ' 123456 ' });
      await page.submitCode();
      expect(auth.verifyMfa).toHaveBeenCalledWith('challenge-token', '123456');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro');
      expect(page.mfaToken()).toBeNull();
    });

    it('asks for a code before calling the server', async () => {
      const page = await atCodeStep();
      await page.submitCode();
      expect(auth.verifyMfa).not.toHaveBeenCalled();
      expect(ui.alerts.at(-1)?.message).toBe(ES.login.mfaMissingCode);
    });

    it('explains a wrong code and lets the user try again', async () => {
      auth.verifyMfa.mockRejectedValue(apiErrorResponse(401, 'INVALID_MFA_CODE'));
      const page = await atCodeStep();
      page.form.patchValue({ code: '000000' });
      await page.submitCode();
      expect(ui.alerts.at(-1)).toEqual({
        header: ES.login.mfaTitle,
        message: ES.apiErrors.INVALID_MFA_CODE,
      });
      expect(page.mfaToken()).toBe('challenge-token');
      expect(page.form.getRawValue()).toEqual({ username: '', password: '', code: '' });
    });

    it('goes back to the password when the challenge expired', async () => {
      auth.verifyMfa.mockRejectedValue(apiErrorResponse(401, 'MFA_CHALLENGE_EXPIRED'));
      const page = await atCodeStep();
      page.form.patchValue({ code: '123456' });
      await page.submitCode();
      expect(ui.alerts.at(-1)?.message).toBe(ES.apiErrors.MFA_CHALLENGE_EXPIRED);
      expect(page.mfaToken()).toBeNull();
    });

    it('can start again from the username and password', async () => {
      const page = await atCodeStep();
      page.restart();
      expect(page.mfaToken()).toBeNull();
    });
  });
});
