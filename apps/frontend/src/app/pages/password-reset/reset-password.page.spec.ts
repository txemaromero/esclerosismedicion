import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../../testing/fakes';
import { AccountService } from '../../core/account/account.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { ResetPasswordPage } from './reset-password.page';

const TOKEN = 'A'.repeat(42) + '_';

interface ResetApi {
  form: { setValue(value: { newPassword: string; newPasswordRepeat: string }): void };
  state(): string;
  link(): { userType: string; username: string } | null;
  loginPath(): string;
  fieldErrors(path: string): string[];
  check(): Promise<void>;
  submit(): Promise<void>;
}

describe('ResetPasswordPage', () => {
  let ui: FakeUiService;
  let account: {
    checkResetLink: ReturnType<typeof vi.fn>;
    resetPassword: ReturnType<typeof vi.fn>;
  };
  let location: { path: ReturnType<typeof vi.fn>; replaceState: ReturnType<typeof vi.fn> };
  const route = { snapshot: { fragment: null as string | null } };

  async function create(fragment: string | null = TOKEN) {
    route.snapshot.fragment = fragment;
    const fixture = TestBed.createComponent(ResetPasswordPage);
    fixture.detectChanges();
    await flushPromises();
    // Access to the protected API of the page under test.
    return fixture.componentInstance as unknown as ResetApi;
  }

  beforeEach(() => {
    ui = new FakeUiService();
    account = {
      checkResetLink: vi.fn().mockResolvedValue({ userType: 'professional', username: 'dra.x' }),
      resetPassword: vi.fn().mockResolvedValue(undefined),
    };
    location = { path: vi.fn().mockReturnValue('/reset-password'), replaceState: vi.fn() };
    TestBed.configureTestingModule({
      imports: [ResetPasswordPage],
      providers: [
        provideRouter([]),
        { provide: UiService, useValue: ui },
        { provide: AccountService, useValue: account },
        { provide: Location, useValue: location },
        { provide: ActivatedRoute, useValue: route },
      ],
    });
    TestBed.overrideComponent(ResetPasswordPage, { set: { template: '', imports: [] } });
  });

  it('takes the token out of the address bar and checks the link', async () => {
    const page = await create();
    expect(location.path).toHaveBeenCalledWith(false);
    expect(location.replaceState).toHaveBeenCalledWith('/reset-password');
    expect(account.checkResetLink).toHaveBeenCalledWith(TOKEN);
    expect(page.state()).toBe('form');
    expect(page.link()?.username).toBe('dra.x');
    expect(page.loginPath()).toBe('/login/professional');
  });

  it('sets the new password, then sends to the login of the account', async () => {
    const page = await create();
    page.form.setValue({ newPassword: 'Nueva#clave', newPasswordRepeat: 'Nueva#clave' });
    await page.submit();
    expect(account.resetPassword).toHaveBeenCalledWith({
      token: TOKEN,
      newPassword: 'Nueva#clave',
      newPasswordRepeat: 'Nueva#clave',
    });
    expect(page.state()).toBe('done');
    expect(ui.alerts).toEqual([]);
  });

  it('checks the password policy before calling the server', async () => {
    const page = await create();
    page.form.setValue({ newPassword: 'corta', newPasswordRepeat: 'otra' });
    await page.submit();
    expect(account.resetPassword).not.toHaveBeenCalled();
    expect(page.fieldErrors('newPassword')).toContain(ES.validation['PASSWORD_TOO_SHORT']);
    expect(page.fieldErrors('newPasswordRepeat')).toEqual([
      ES.validation['PASSWORDS_DO_NOT_MATCH'],
    ]);
    expect(ui.alerts[0]?.header).toBe(ES.profile.formErrorsTitle);
  });

  it('says the link does not work: missing, unknown, used or expired', async () => {
    const missing = await create(null);
    expect(missing.state()).toBe('invalid');
    expect(account.checkResetLink).not.toHaveBeenCalled();

    account.checkResetLink.mockRejectedValueOnce(apiErrorResponse(400, 'RESET_LINK_INVALID'));
    const unknown = await create();
    expect(unknown.state()).toBe('invalid');

    const used = await create();
    account.resetPassword.mockRejectedValue(apiErrorResponse(400, 'RESET_LINK_INVALID'));
    used.form.setValue({ newPassword: 'Nueva#clave', newPasswordRepeat: 'Nueva#clave' });
    await used.submit();
    expect(used.state()).toBe('invalid');
  });

  it('offers to try again when the server does not answer', async () => {
    account.checkResetLink.mockRejectedValueOnce(apiErrorResponse(503, 'SERVICE_UNAVAILABLE'));
    const page = await create();
    expect(page.state()).toBe('error');
    await page.check();
    expect(page.state()).toBe('form');
  });
});
