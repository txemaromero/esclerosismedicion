import { TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/modal-controller';
import { encode } from 'uqr';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../testing/fakes';
import { AccountService } from '../core/account/account.service';
import { UiService } from '../core/ui/ui.service';
import { ES } from '../i18n/es';
import { RecoveryCodesModal } from '../pages/profile/recovery-codes-modal';
import { QrCode } from './qr-code';
import { RecoveryCodes } from './recovery-codes';

const URI = 'otpauth://totp/esclerosismedicion:pro?secret=MZXW6YTBOI';

describe('QrCode', () => {
  it('draws every dark module of the code, with a quiet zone, as one SVG path', () => {
    const fixture = TestBed.createComponent(QrCode);
    fixture.componentRef.setInput('value', URI);
    fixture.componentRef.setInput('label', 'Código QR');
    fixture.detectChanges();
    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
    const expected = encode(URI, { ecc: 'M', border: 4 });
    expect(svg?.getAttribute('viewBox')).toBe(
      `0 0 ${String(expected.size)} ${String(expected.size)}`,
    );
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('Código QR');
    const modules = svg?.querySelector('path')?.getAttribute('d')?.match(/M/g)?.length;
    expect(modules).toBe(expected.data.flat().filter(Boolean).length);
    // The quiet zone stays white.
    expect(expected.data[0]?.some(Boolean)).toBe(false);
  });
});

describe('RecoveryCodes', () => {
  let ui: FakeUiService;
  beforeEach(() => {
    ui = new FakeUiService();
    TestBed.configureTestingModule({
      imports: [RecoveryCodes],
      providers: [{ provide: UiService, useValue: ui }],
    });
  });

  it('lists the codes and copies them, one per line', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    // jsdom has no clipboard.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const fixture = TestBed.createComponent(RecoveryCodes);
    fixture.componentRef.setInput('codes', ['AAAAA-BBBBB', 'CCCCC-DDDDD']);
    fixture.detectChanges();
    const items = (fixture.nativeElement as HTMLElement).querySelectorAll('li code');
    expect([...items].map((item) => item.textContent)).toEqual(['AAAAA-BBBBB', 'CCCCC-DDDDD']);

    await (fixture.componentInstance as unknown as { copy(): Promise<void> }).copy();
    expect(writeText).toHaveBeenCalledWith('AAAAA-BBBBB\nCCCCC-DDDDD');
    expect(ui.toasts).toEqual([ES.mfa.copied]);
    Reflect.deleteProperty(navigator, 'clipboard');
  });
});

describe('RecoveryCodesModal', () => {
  let ui: FakeUiService;
  let account: { regenerateRecoveryCodes: ReturnType<typeof vi.fn> };
  let dismiss: ReturnType<typeof vi.fn>;

  interface ModalApi {
    form: { patchValue(v: object): void };
    codes(): string[] | null;
    generate(): Promise<void>;
    close(): Promise<boolean>;
  }

  function create(): ModalApi {
    const fixture = TestBed.createComponent(RecoveryCodesModal);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as ModalApi;
  }

  beforeEach(() => {
    ui = new FakeUiService();
    account = { regenerateRecoveryCodes: vi.fn() };
    dismiss = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [RecoveryCodesModal],
      providers: [
        { provide: UiService, useValue: ui },
        { provide: AccountService, useValue: account },
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    TestBed.overrideComponent(RecoveryCodesModal, { set: { template: '', imports: [] } });
  });

  it('needs a current code, then shows the new codes and closes saying they changed', async () => {
    account.regenerateRecoveryCodes.mockResolvedValue(['AAAAA-BBBBB']);
    const modal = create();
    await modal.generate();
    expect(account.regenerateRecoveryCodes).not.toHaveBeenCalled();
    expect(ui.alerts.at(-1)?.message).toBe(ES.login.mfaMissingCode);

    modal.form.patchValue({ code: '123456' });
    await modal.generate();
    await flushPromises();
    expect(account.regenerateRecoveryCodes).toHaveBeenCalledWith('123456');
    expect(modal.codes()).toEqual(['AAAAA-BBBBB']);
    await modal.close();
    expect(dismiss).toHaveBeenCalledWith(true);
  });

  it('explains a wrong code and closes saying nothing changed', async () => {
    account.regenerateRecoveryCodes.mockRejectedValue(apiErrorResponse(401, 'INVALID_MFA_CODE'));
    const modal = create();
    modal.form.patchValue({ code: '000000' });
    await modal.generate();
    expect(ui.alerts.at(-1)?.message).toBe(ES.apiErrors.INVALID_MFA_CODE);
    expect(modal.codes()).toBeNull();
    await modal.close();
    expect(dismiss).toHaveBeenCalledWith(false);
  });

  it('shows validation issues of the code', async () => {
    account.regenerateRecoveryCodes.mockRejectedValue(
      apiErrorResponse(400, 'VALIDATION_ERROR', [{ path: 'code', code: 'MFA_CODE_INVALID' }]),
    );
    const modal = create();
    modal.form.patchValue({ code: 'x' });
    await modal.generate();
    expect(ui.alerts.at(-1)?.message).toEqual([ES.validation['MFA_CODE_INVALID']]);
  });
});
