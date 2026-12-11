import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type UserType } from '@esclerosismedicion/shared';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../../testing/fakes';
import { AccountService } from '../../core/account/account.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { RecoverAccessPage } from './recover-access.page';

interface RecoverApi {
  form: { setValue(value: { email: string }): void };
  state(): string;
  linkTtlMinutes(): number;
  loginPath(): string;
  submit(): Promise<void>;
}

describe('RecoverAccessPage', () => {
  let ui: FakeUiService;
  let account: {
    passwordResetStatus: ReturnType<typeof vi.fn>;
    requestPasswordReset: ReturnType<typeof vi.fn>;
  };

  async function create(userType: UserType = 'patient') {
    const fixture = TestBed.createComponent(RecoverAccessPage);
    fixture.componentRef.setInput('userType', userType);
    fixture.detectChanges();
    await flushPromises();
    // Access to the protected API of the page under test.
    return fixture.componentInstance as unknown as RecoverApi;
  }

  beforeEach(() => {
    ui = new FakeUiService();
    account = {
      passwordResetStatus: vi.fn().mockResolvedValue({ enabled: true, linkTtlMinutes: 45 }),
      requestPasswordReset: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      imports: [RecoverAccessPage],
      providers: [
        provideRouter([]),
        { provide: UiService, useValue: ui },
        { provide: AccountService, useValue: account },
      ],
    });
    TestBed.overrideComponent(RecoverAccessPage, { set: { template: '', imports: [] } });
  });

  it('sends the link to the normalized email, then says to check the mailbox', async () => {
    const page = await create('professional');
    expect(page.state()).toBe('form');
    expect(page.linkTtlMinutes()).toBe(45);
    expect(page.loginPath()).toBe('/login/professional');

    page.form.setValue({ email: '  Pro@Example.TEST ' });
    await page.submit();
    expect(account.requestPasswordReset).toHaveBeenCalledWith({
      userType: 'professional',
      email: 'pro@example.test',
    });
    expect(page.state()).toBe('sent');
    expect(ui.alerts).toEqual([]);
  });

  it('asks for a valid email before calling the server', async () => {
    const page = await create();
    page.form.setValue({ email: ' ' });
    await page.submit();
    page.form.setValue({ email: 'no-es-un-email' });
    await page.submit();
    expect(ui.alerts).toEqual([
      { header: ES.recoverAccess.title, message: ES.recoverAccess.missingEmail },
      { header: ES.recoverAccess.title, message: [ES.validation['EMAIL_INVALID']] },
    ]);
    expect(account.requestPasswordReset).not.toHaveBeenCalled();
    expect(page.state()).toBe('form');
  });

  it('only says whom to ask when the server sends no emails', async () => {
    account.passwordResetStatus.mockResolvedValue({ enabled: false, linkTtlMinutes: 60 });
    expect((await create()).state()).toBe('off');
    expect(ui.alerts).toEqual([]);
  });

  it('says whom to ask when the server does not answer', async () => {
    account.passwordResetStatus.mockRejectedValue(apiErrorResponse(503, 'SERVICE_UNAVAILABLE'));
    const page = await create();
    expect(page.state()).toBe('off');
    expect(ui.alerts).toEqual([
      { header: ES.login.serverDownTitle, message: ES.apiErrors.SERVICE_UNAVAILABLE },
    ]);
  });

  it('explains a failure and keeps the form', async () => {
    const page = await create();
    account.requestPasswordReset.mockRejectedValue(apiErrorResponse(429, 'TOO_MANY_REQUESTS'));
    page.form.setValue({ email: 'ana@example.test' });
    await page.submit();
    expect(ui.alerts).toEqual([
      { header: ES.recoverAccess.title, message: ES.apiErrors.TOO_MANY_REQUESTS },
    ]);
    expect(page.state()).toBe('form');

    account.requestPasswordReset.mockRejectedValue(
      apiErrorResponse(404, 'PASSWORD_RESET_DISABLED'),
    );
    await page.submit();
    expect(page.state()).toBe('off');
  });
});
