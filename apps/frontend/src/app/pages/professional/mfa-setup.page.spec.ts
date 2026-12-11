import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { type AuthUser, type MfaSetupResponse } from '@esclerosismedicion/shared';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../../testing/fakes';
import { AccountService } from '../../core/account/account.service';
import { AuthService, SKIP_UNSAVED_CHANGES } from '../../core/auth/auth.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { MfaSetupPage } from './mfa-setup.page';

const SETUP: MfaSetupResponse = {
  secret: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
  otpauthUri: 'otpauth://totp/esclerosismedicion:pro?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
};
const CODES = ['AAAAA-BBBBB', 'CCCCC-DDDDD'];

interface PageApi {
  form: { patchValue(v: object): void; getRawValue(): Record<string, string> };
  step(): string;
  setup(): MfaSetupResponse | null;
  groupedSecret(): string;
  recoveryCodes(): string[];
  backTo(): string | null;
  start(): Promise<void>;
  activate(): Promise<void>;
  finish(): Promise<void>;
  hasUnsavedChanges(): boolean;
  unsavedChangesMessage(): { title: string; message: string };
}

describe('MfaSetupPage (D-080)', () => {
  let ui: FakeUiService;
  let account: Record<'startMfaSetup' | 'enableMfa', ReturnType<typeof vi.fn>>;
  let user: ReturnType<typeof signal<AuthUser>>;
  let router: Router;

  async function create(firstTime: boolean): Promise<PageApi> {
    user.set({
      role: 'professional',
      record_id: 2,
      username: 'pro',
      nombre: 'Pro',
      apellidos: 'Ficticio',
      must_change_password: false,
      must_setup_mfa: firstTime,
    });
    const fixture = TestBed.createComponent(MfaSetupPage);
    fixture.detectChanges();
    await flushPromises();
    return fixture.componentInstance as unknown as PageApi;
  }

  beforeEach(() => {
    ui = new FakeUiService();
    account = {
      startMfaSetup: vi.fn().mockResolvedValue(SETUP),
      enableMfa: vi.fn().mockResolvedValue(CODES),
    };
    user = signal<AuthUser>({} as AuthUser);
    const auth = {
      user,
      homeFor: () => '/pro',
      updateUser: vi.fn((changes: Partial<AuthUser>) => {
        user.update((u) => ({ ...u, ...changes }));
      }),
    };
    TestBed.configureTestingModule({
      imports: [MfaSetupPage],
      providers: [
        provideRouter([]),
        { provide: UiService, useValue: ui },
        { provide: AccountService, useValue: account },
        { provide: AuthService, useValue: auth },
      ],
    });
    TestBed.overrideComponent(MfaSetupPage, { set: { template: '', imports: [] } });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  describe('first set-up', () => {
    it('shows the QR code and the key at once, with no way back', async () => {
      const page = await create(true);
      expect(account.startMfaSetup).toHaveBeenCalledWith(undefined);
      expect(page.step()).toBe('scan');
      expect(page.setup()).toEqual(SETUP);
      expect(page.groupedSecret()).toBe('ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567');
      expect(page.backTo()).toBeNull();
      expect(page.hasUnsavedChanges()).toBe(false);
    });

    it('asks for the code before calling the server', async () => {
      const page = await create(true);
      await page.activate();
      expect(account.enableMfa).not.toHaveBeenCalled();
      expect(ui.alerts.at(-1)?.message).toBe(ES.mfa.missingCode);
    });

    it('activates it, shows the recovery codes once and then opens the main menu', async () => {
      const page = await create(true);
      page.form.patchValue({ code: ' 123456 ' });
      await page.activate();
      expect(account.enableMfa).toHaveBeenCalledWith('123456');
      expect(user().must_setup_mfa).toBe(false);
      expect(page.step()).toBe('codes');
      expect(page.recoveryCodes()).toEqual(CODES);
      expect(page.setup()).toBeNull();
      expect(ui.toasts).toEqual([ES.mfa.enabled]);
      // Leaving now asks whether the codes were saved.
      expect(page.hasUnsavedChanges()).toBe(true);
      expect(page.unsavedChangesMessage().title).toBe(ES.mfa.leaveTitle);

      await page.finish();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro', {
        state: { [SKIP_UNSAVED_CHANGES]: true },
      });
    });

    it('explains a wrong code and clears it', async () => {
      account.enableMfa.mockRejectedValue(apiErrorResponse(401, 'INVALID_MFA_CODE'));
      const page = await create(true);
      page.form.patchValue({ code: '000000' });
      await page.activate();
      expect(ui.alerts.at(-1)?.message).toBe(ES.apiErrors.INVALID_MFA_CODE);
      expect(page.step()).toBe('scan');
      expect(page.form.getRawValue()['code']).toBe('');
    });

    it('starts again with a new secret when the set-up expired', async () => {
      account.enableMfa.mockRejectedValue(apiErrorResponse(409, 'MFA_SETUP_NOT_STARTED'));
      const page = await create(true);
      page.form.patchValue({ code: '123456' });
      await page.activate();
      expect(account.startMfaSetup).toHaveBeenCalledTimes(2);
      expect(page.step()).toBe('scan');
    });
  });

  describe('change of phone', () => {
    it('asks for a current code first and goes back to the profile', async () => {
      const page = await create(false);
      expect(account.startMfaSetup).not.toHaveBeenCalled();
      expect(page.step()).toBe('confirm');
      expect(page.backTo()).toBe('/pro/profile');

      await page.start();
      expect(account.startMfaSetup).not.toHaveBeenCalled();
      expect(ui.alerts.at(-1)?.message).toBe(ES.login.mfaMissingCode);

      page.form.patchValue({ currentCode: 'abcde-fghjk' });
      await page.start();
      expect(account.startMfaSetup).toHaveBeenCalledWith('abcde-fghjk');
      expect(page.step()).toBe('scan');

      page.form.patchValue({ code: '123456' });
      await page.activate();
      await page.finish();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro/profile', {
        state: { [SKIP_UNSAVED_CHANGES]: true },
      });
    });

    it('explains a wrong current code', async () => {
      account.startMfaSetup.mockRejectedValue(apiErrorResponse(401, 'INVALID_MFA_CODE'));
      const page = await create(false);
      page.form.patchValue({ currentCode: '000000' });
      await page.start();
      expect(ui.alerts.at(-1)?.message).toBe(ES.apiErrors.INVALID_MFA_CODE);
      expect(page.step()).toBe('confirm');
      expect(page.form.getRawValue()['currentCode']).toBe('');
    });

    it('goes back to the confirmation when the set-up expired', async () => {
      account.enableMfa.mockRejectedValue(apiErrorResponse(409, 'MFA_SETUP_NOT_STARTED'));
      const page = await create(false);
      page.form.patchValue({ currentCode: '123456' });
      await page.start();
      page.form.patchValue({ code: '654321' });
      await page.activate();
      expect(page.step()).toBe('confirm');
    });
  });
});
