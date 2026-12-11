/**
 * Automatic accessibility audit with axe-core: no serious or critical WCAG 2.1 A/AA
 * violations. Every patient screen is audited, including each test while it runs and its result,
 * and so are the professional's main screens.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { TEST_TYPES, type TestType } from '@esclerosismedicion/shared';
import { ACCOUNTS, type App, expect, test } from './support/fixtures.js';
import { freshTotp } from './support/totp.js';
import {
  drawBvmt,
  sayCowat,
  solveClnt,
  solveJlo,
  solvePasat,
  solveSdmt,
  startTest,
  testResult,
} from './support/runner.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function audit(app: App, screen: string): Promise<void> {
  // Let Ionic finish its page transition before auditing.
  await app.page.waitForTimeout(400);
  const { violations } = await new AxeBuilder({ page: app.page }).withTags(WCAG_TAGS).analyze();
  const serious = violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(
      (violation) =>
        `${violation.id} (${violation.impact ?? ''}): ${violation.help} → ${violation.nodes
          .slice(0, 3)
          .map((node) => node.target.join(' '))
          .join(' | ')}`,
    );
  expect.soft(serious, `axe: ${screen}`).toEqual([]);
}

/** Finishes a trial of each test quickly, auditing it while it runs. */
const FINISH: Record<TestType, (app: App) => Promise<unknown>> = {
  pasat: (app) => solvePasat(app, { sums: 5 }),
  sdmt: (app) => solveSdmt(app, { correct: 2, seconds: 30 }),
  clnt: (app) => solveClnt(app),
  cowat: (app) => sayCowat(app, { 'Palabras que empiezan por D': 'dedo dado' }, { seconds: 30 }),
  bvmt: (app) => drawBvmt(app),
  jlo: (app) => solveJlo(app),
};

test('pantallas comunes', async ({ app }) => {
  await app.page.goto('/');
  await expect(app.heading()).toBeVisible();
  await audit(app, 'inicio');
  await app.openLogin('patient');
  await expect(app.heading()).toBeVisible();
  await audit(app, 'acceso de pacientes');
  await app.control('¿Has olvidado tu usuario o tu contraseña?').click();
  await expect(app.heading()).toHaveText('Recuperar el acceso');
  await audit(app, 'recuperar el acceso');
  await app.page.goto('/reset-password');
  await expect(app.heading()).toHaveText('Este enlace no sirve');
  await audit(app, 'enlace para cambiar la contraseña: no válido');
  await app.openLogin('professional');
  await expect(app.heading()).toBeVisible();
  await audit(app, 'acceso de profesionales');
  await app.fill('username', ACCOUNTS.dra);
  await app.fill('password', ACCOUNTS.password.professional);
  await app.page.getByRole('button', { name: 'Entrar' }).click();
  await expect(app.heading()).toHaveText('Verificación en dos pasos');
  await audit(app, 'acceso de profesionales: código');
});

test('enlace para elegir una contraseña nueva', async ({ app }) => {
  // A real link of a seed professional, never used: nothing changes.
  const to = `${ACCOUNTS.dr}@example.test`;
  const asked = await app.page.request.post('/api/auth/password-reset', {
    data: { userType: 'professional', email: to },
  });
  expect(asked.status()).toBe(202);
  const email = await app.emailTo(to, 'reset-password#');
  await app.page.goto(/^(https?:\/\/\S+\/reset-password#[\w-]+)$/m.exec(email)?.[1] ?? '/');
  await expect(app.heading()).toHaveText('Elige una contraseña nueva');
  await audit(app, 'enlace para elegir una contraseña nueva');
});

test('verificación en dos pasos', async ({ app }) => {
  await app.openLogin('professional');
  await app.fill('username', ACCOUNTS.proMfaAudit);
  await app.fill('password', ACCOUNTS.password.professional);
  await app.page.getByRole('button', { name: 'Entrar' }).click();
  await app.page.waitForURL('**/pro/mfa');
  await expect(app.view().getByTestId('mfa-secret')).toBeVisible();
  await audit(app, 'configuración: código QR');
  const secret = (await app.view().getByTestId('mfa-secret').innerText()).replace(/\s/g, '');
  await app.fill('code', await freshTotp(secret));
  await app.view().getByRole('button', { name: 'Activar' }).click();
  await expect(app.view().locator('em-recovery-codes')).toBeVisible();
  await audit(app, 'configuración: códigos de recuperación');
  await app.control('Ya los he guardado').click();
  await app.page.waitForURL('**/pro');
  await app.page.goto('/pro/profile');
  await expect(app.view().locator('section.mfa')).toBeVisible();
  await audit(app, 'perfil con verificación en dos pasos');
  await app.page.goto('/pro/mfa');
  await expect(app.heading()).toHaveText('Verificación en dos pasos');
  await audit(app, 'cambio de móvil');
});

test('pantallas del paciente', async ({ app }) => {
  await app.login('patient', 'paciente1');
  await audit(app, 'menú del paciente');
  for (const [url, screen] of [
    ['/patient/profile', 'perfil'],
    ['/patient/results', 'mis resultados'],
    ['/patient/tests', 'selección de test'],
  ] as const) {
    await app.page.goto(url);
    await expect(app.heading()).toBeVisible();
    await audit(app, screen);
  }
  for (const type of TEST_TYPES) {
    await app.page.goto(`/patient/tests/${type}/info`);
    await expect(app.heading()).toBeVisible();
    await audit(app, `instrucciones ${type}`);
  }
});

test('cada test en curso y su resultado', async ({ app }) => {
  test.slow();
  await app.page.clock.install();
  await app.login('patient', 'paciente1');
  for (const type of TEST_TYPES) {
    await startTest(app, type, 'trial');
    if (type === 'bvmt') {
      await audit(app, `${type} memorizando`);
    } else {
      await audit(app, `${type} en curso`);
    }
    await FINISH[type](app);
    await testResult(app);
    await audit(app, `${type} resultado`);
  }
});

test('pantallas del profesional', async ({ app }) => {
  await app.login('professional', ACCOUNTS.dra);
  await audit(app, 'lista de pacientes');
  for (const [url, screen] of [
    ['/pro/profile', 'perfil'],
    ['/pro/patients/new', 'alta de paciente'],
    ['/pro/patients/3', 'ficha'],
    ['/pro/patients/3/edit', 'modificar paciente'],
    ['/pro/patients/3/results/pasat', 'resultados PASAT'],
    ['/pro/patients/3/results/sdmt', 'resultados SDMT'],
    ['/pro/patients/3/results/clnt', 'resultados CLNT-II'],
  ] as const) {
    await app.page.goto(url);
    await expect(app.heading()).toBeVisible();
    await audit(app, screen);
  }
  // A test tab and the BVMT-R correction form.
  await app.page.goto('/pro/patients/3/results/cowat');
  await app.view().locator('ion-segment-button', { hasText: 'COWAT 1' }).click();
  await audit(app, 'resultados COWAT 1');
  await app.page.goto('/pro/patients/5/results/bvmt');
  await app.view().locator('ion-segment-button', { hasText: 'BVMT-R 1' }).click();
  await audit(app, 'BVMT-R corregido');
  // Patient 1 has a BVMT-R waiting for correction: pending list and correction form.
  await app.page.goto('/pro/patients/1/results/bvmt');
  await expect(app.view().locator('.em-banner-warning')).toBeVisible();
  await audit(app, 'BVMT-R pendientes');
  await app.view().locator('.em-banner-warning').getByRole('button').first().click();
  await expect(app.view().locator('em-bvmt-correction')).toBeVisible();
  await audit(app, 'formulario de corrección del BVMT-R');
});
