import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { freshTotp, skipUsedCodes } from './totp.js';

/** Fictitious accounts of the development seed and of the E2E fixtures (e2e-fixtures.ts). */
export const ACCOUNTS = {
  password: { professional: 'Prueba#2026', patient: 'Paciente#2026' },
  /** Seed professional with patients 1, 3 and 5 (and the two E2E patients). */
  dra: 'dra.prueba',
  /** Seed professional with patients 2, 4 and 6. */
  dr: 'dr.prueba',
  /** Professional whose credentials are changed by the profile test. */
  proCredentials: 'pro.e2e',
  /** Patient without tests who takes every test. */
  patientRunner: 'paciente.e2e',
  /** Patient without tests whose credentials are changed by the profile test. */
  patientCredentials: 'credenciales.e2e',
  /** Patient with an email in the record: resets the password with a link (D-087). */
  patientRecovery: 'recupera.e2e',
  recoveryEmail: 'recupera.e2e@example.test',
  /** Patient of `dr.prueba` discharged and reactivated by the professional spec (D-088). */
  patientDischarge: 'baja.e2e',
  /** Professional without a second factor: sets it up in the professional spec (D-080). */
  proMfaSetup: 'pro.alta.e2e',
  /** Professional without a second factor: sets it up in the accessibility audit. */
  proMfaAudit: 'pro.a11y.e2e',
} as const;

/**
 * Second-factor secrets (base32) of the professionals: public and fictitious, as in the seed and
 * the E2E fixtures of the backend (D-083).
 */
export const TOTP_SECRETS: Record<string, string> = {
  [ACCOUNTS.dra]: 'FICTICIADRAPRUEBASEMILLADETOTPAA',
  [ACCOUNTS.dr]: 'FICTICIODRPRUEBASEMILLADETOTPBBB',
  [ACCOUNTS.proCredentials]: 'FICTICIOPROEZEZESEMILLADETOTPCCC',
};

const ALREADY_USED = 'ya se ha usado';

/** Thin helpers over the Ionic UI, shared by every spec. */
export class App {
  constructor(readonly page: Page) {}

  /** The page Ionic is showing (it keeps previous pages hidden in its stack). */
  view(): Locator {
    return this.page.locator('ion-router-outlet > .ion-page').filter({ visible: true }).last();
  }

  /** An `ion-button`: a button, or a link when it navigates (`routerLink`). */
  control(name: string | RegExp): Locator {
    const exact = typeof name === 'string';
    return this.view()
      .getByRole('button', { name, exact })
      .or(this.view().getByRole('link', { name, exact }));
  }

  heading(): Locator {
    return this.view().getByRole('heading', { level: 1 });
  }

  /**
   * Logs in through the UI. Professionals with a second factor (a secret in TOTP_SECRETS, or
   * `totpSecret`) also type a fresh code of the app.
   */
  async login(
    userType: 'patient' | 'professional',
    username: string,
    password: string = ACCOUNTS.password[userType],
    totpSecret: string | undefined = TOTP_SECRETS[username],
  ): Promise<void> {
    await this.openLogin(userType);
    await this.fill('username', username);
    await this.fill('password', password);
    await this.page.getByRole('button', { name: 'Entrar' }).click();
    if (userType === 'professional' && totpSecret) await this.typeTotp(totpSecret);
    // The exact path: a glob such as `**/patient` would also match `/login/patient`.
    const home = userType === 'patient' ? '/patient' : '/pro';
    await this.page.waitForURL((url) => url.pathname === home);
    await expect(this.heading()).toBeVisible();
  }

  /**
   * Opens a login page once its form is ready: the page checks the server when it is set up, and
   * text typed before that could be lost (the form would be sent empty).
   */
  async openLogin(userType: 'patient' | 'professional'): Promise<void> {
    const ready = this.page.waitForResponse((response) => response.url().endsWith('/api/health'));
    await this.page.goto(`/login/${userType}`);
    await ready;
  }

  /**
   * Second step of the login with a code nobody used yet. If the server says it was used (e.g.
   * by a run before a worker restart), it waits for a newer one.
   */
  async typeTotp(secret: string): Promise<void> {
    await expect(this.heading()).toHaveText('Verificación en dos pasos');
    for (let attempt = 1; ; attempt++) {
      await this.fill('code', await freshTotp(secret));
      await this.page.getByRole('button', { name: 'Verificar' }).click();
      await expect
        .poll(async () => (await this.alert().count()) > 0 || !this.page.url().includes('/login'))
        .toBe(true);
      if ((await this.alert().count()) === 0) return;
      const text = await this.alertText();
      if (attempt >= 3 || !text.includes(ALREADY_USED)) throw new Error(`Second factor: ${text}`);
      await this.closeAlert();
      skipUsedCodes(secret);
    }
  }

  async logout(): Promise<void> {
    await this.view()
      .locator('em-app-header')
      .getByRole('button', { name: 'Cerrar sesión' })
      .click();
    await this.alertButton('Cerrar sesión').click();
    await this.page.waitForURL((url) => url.pathname === '/');
  }

  /** Types into an `ion-input`/`ion-textarea` bound to `formControlName`. */
  async fill(control: string, value: string): Promise<void> {
    const field = this.view().locator(`[formcontrolname="${control}"]`);
    await field.locator('input, textarea').fill(value);
  }

  /**
   * The last email the E2E server kept for `to` that contains `text` (D-087). Emails leave just
   * after the answer, so it waits for it.
   */
  async emailTo(to: string, text: string): Promise<string> {
    let body = '';
    await expect
      .poll(async () => {
        const response = await this.page.request.get(`/__e2e/mail?to=${encodeURIComponent(to)}`);
        const emails = (await response.json()) as { text: string }[];
        body = emails.at(-1)?.text ?? '';
        return body;
      })
      .toContain(text);
    return body;
  }

  /** Picks an option of an `ion-select` bound to `formControlName`. */
  async choose(control: string, option: string): Promise<void> {
    await this.pick(this.view().locator(`ion-select[formcontrolname="${control}"]`), option);
  }

  /** Picks an option of an `ion-select` with the popover interface. */
  async pick(select: Locator, option: string): Promise<void> {
    await select.click();
    await this.page
      .locator('ion-popover')
      .getByRole('radio', { name: option, exact: true })
      .click();
    await expect(this.page.locator('ion-popover')).toHaveCount(0);
  }

  alert(): Locator {
    return this.page.locator('ion-alert');
  }

  alertButton(name: string): Locator {
    return this.alert().getByRole('button', { name, exact: true });
  }

  /** Waits for an Ionic alert and returns its text. */
  async alertText(): Promise<string> {
    await expect(this.alert()).toBeVisible();
    return normalize(await this.alert().innerText());
  }

  async closeAlert(button = 'Aceptar'): Promise<void> {
    await this.alertButton(button).click();
    await expect(this.alert()).toHaveCount(0);
  }

  /** Text of the last toast (rendered inside the toast's shadow DOM). */
  async toast(): Promise<string> {
    const message = this.page.locator('ion-toast').last().locator('.toast-message');
    await expect(message).toBeVisible();
    return normalize(await message.innerText());
  }

  /** The header's «Volver» button. */
  async back(): Promise<void> {
    await this.view().locator('em-app-header').getByRole('button', { name: 'Volver' }).click();
  }

  /** Skips timers ahead with Playwright's fake clock (installed by the test). */
  async fastForward(ms: number): Promise<void> {
    await this.page.clock.fastForward(ms);
    // Let Angular render what the timers changed.
    await this.page.waitForTimeout(40);
  }
}

export const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Every test runs with the frontend's E2E fakes switched on before the app starts. */
export const test = base.extend<{ app: App }>({
  context: async ({ context }, use) => {
    await context.addInitScript(() => {
      window.__EM_E2E__ = true;
    });
    await use(context);
  },
  app: async ({ page }, use) => {
    await use(new App(page));
  },
});

export { expect };
