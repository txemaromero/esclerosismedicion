/**
 * Patient checklist: login, profile, change of credentials, instructions, a trial
 * of each test, each test twice with coherent results, and «Mis resultados».
 */
import { TEST_TYPES } from '@esclerosismedicion/shared';
import { ACCOUNTS, expect, normalize, test } from './support/fixtures.js';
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

const TRIAL_NOTE = 'Esto era una prueba; el resultado no se ha guardado.';
const SAVED_NOTE = 'Tu resultado se ha guardado correctamente.';
const NAMES = {
  pasat: 'PASAT',
  sdmt: 'SDMT',
  clnt: 'CLNT-II',
  cowat: 'COWAT',
  bvmt: 'BVMT-R',
  jlo: 'JLO',
};

test('entra y ve su perfil con su profesional responsable', async ({ app }) => {
  await app.login('patient', ACCOUNTS.patientRunner);
  await expect(app.heading()).toHaveText('Hola, Pilar');
  await app.control('Mi perfil').click();
  await app.page.waitForURL('**/patient/profile');
  const info = app.view().locator('ion-card.em-card-info');
  await expect(info).toContainText('Pilar Ficticia E2E');
  await expect(info).toContainText(ACCOUNTS.patientRunner);
  await expect(info).toContainText('Laura Prueba Ficticia');
});

test('cambia usuario y contraseña, recarga y entra con los datos nuevos', async ({ app }) => {
  const newUsername = 'rosa.e2e';
  const newPassword = 'Otra#Clave7';
  await app.login('patient', ACCOUNTS.patientCredentials);
  await app.page.goto('/patient/profile');
  await expect(app.heading()).toHaveText('Mi perfil');

  const action = app.view().locator('ion-select').first();
  await app.pick(action, 'Cambiar usuario');
  await app.fill('currentUsername', ACCOUNTS.patientCredentials);
  await app.fill('currentPassword', ACCOUNTS.password.patient);
  await app.fill('newUsername', newUsername);
  await app.view().getByRole('button', { name: 'Guardar cambios' }).click();
  expect(await app.toast()).toContain('Usuario cambiado correctamente.');

  await app.pick(action, 'Cambiar contraseña');
  await app.fill('currentUsername', newUsername);
  await app.fill('currentPassword', ACCOUNTS.password.patient);
  await app.fill('newPassword', newPassword);
  await app.fill('newPasswordRepeat', newPassword);
  await app.view().getByRole('button', { name: 'Guardar cambios' }).click();
  expect(await app.toast()).toContain('Contraseña cambiada correctamente.');

  // After a reload the session is restored from the refresh cookie.
  await app.page.reload();
  await expect(app.heading()).toHaveText('Mi perfil');
  await expect(app.view().locator('ion-card.em-card-info')).toContainText(newUsername);
  await app.logout();

  // The old credentials no longer work; the new ones do.
  await app.openLogin('patient');
  await app.fill('username', ACCOUNTS.patientCredentials);
  await app.fill('password', ACCOUNTS.password.patient);
  await app.page.getByRole('button', { name: 'Entrar' }).click();
  expect(await app.alertText()).toContain('Usuario o contraseña incorrectos');
  await app.closeAlert();
  await expect(app.page).toHaveURL(/\/login\/patient$/);
  await app.login('patient', newUsername, newPassword);
  await expect(app.heading()).toHaveText('Hola, Rosa');
});

test('recupera el acceso con el enlace que recibe por email', async ({ app }) => {
  await app.openLogin('patient');
  await app.control('¿Has olvidado tu usuario o tu contraseña?').click();
  await app.page.waitForURL('**/login/patient/recover');
  await expect(app.heading()).toHaveText('Recuperar el acceso');
  await app.fill('email', ACCOUNTS.recoveryEmail.toUpperCase());
  await app.view().getByRole('button', { name: 'Enviar el enlace' }).click();
  await expect(app.view().getByRole('heading', { name: 'Mira tu correo' })).toBeVisible();

  const email = await app.emailTo(ACCOUNTS.recoveryEmail, `Usuario: ${ACCOUNTS.patientRecovery}`);
  const link = /^(https?:\/\/\S+\/reset-password#[\w-]+)$/m.exec(email)?.[1] ?? '';
  expect(link).not.toBe('');

  await app.page.goto(link);
  await expect(app.heading()).toHaveText('Elige una contraseña nueva');
  // The token leaves the address bar at once.
  await expect(app.page).toHaveURL(/\/reset-password$/);
  await expect(app.view()).toContainText(`«${ACCOUNTS.patientRecovery}»`);
  const newPassword = 'Recuperada#E2E';
  await app.fill('newPassword', newPassword);
  await app.fill('newPasswordRepeat', newPassword);
  await app.view().getByRole('button', { name: 'Guardar la contraseña' }).click();
  await expect(app.heading()).toHaveText('Contraseña cambiada');
  await app.control('Ir al acceso').click();
  await app.page.waitForURL((url) => url.pathname === '/login/patient');

  await app.login('patient', ACCOUNTS.patientRecovery, newPassword);
  await expect(app.heading()).toHaveText('Hola, Lola');
  await app.emailTo(ACCOUNTS.recoveryEmail, 'Se ha cambiado la contraseña de tu cuenta');

  // A link works once.
  await app.page.goto(link);
  await expect(app.heading()).toHaveText('Este enlace no sirve');
});

test('desactiva y vuelve a activar sus avisos por email desde el perfil', async ({ app }) => {
  const toggle = () => app.view().locator('section.reminders ion-toggle');
  await app.login('patient', 'paciente6');
  await app.control('Mi perfil').click();
  await app.page.waitForURL('**/patient/profile');
  await expect(toggle()).toHaveClass(/toggle-checked/);
  await toggle().click();
  expect(await app.toast()).toContain('Avisos por email desactivados.');
  await app.page.reload();
  await expect(toggle()).not.toHaveClass(/toggle-checked/);
  await toggle().click();
  expect(await app.toast()).toContain('Avisos por email activados.');
  await expect(toggle()).toHaveClass(/toggle-checked/);
});

test('lee las instrucciones de cada test', async ({ app }) => {
  await app.login('patient', ACCOUNTS.patientRunner);
  await app.control('Realizar tests').click();
  await app.page.waitForURL('**/patient/tests');
  for (const type of TEST_TYPES) {
    await expect(app.control(new RegExp(NAMES[type]))).toBeVisible();
  }
  for (const type of TEST_TYPES) {
    await app.page.goto(`/patient/tests/${type}/info`);
    await expect(app.heading()).toHaveText(NAMES[type]);
    await expect(app.view().locator('em-test-illustration')).toBeVisible();
    expect(await app.view().locator('ol.steps li').count()).toBeGreaterThan(1);
    await expect(app.control('Hacer una prueba')).toBeEnabled();
    await expect(app.control('Empezar test')).toBeEnabled();
  }
});

test.describe('hace cada test: una prueba y dos tests reales', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ app }) => {
    await app.page.clock.install();
    await app.login('patient', ACCOUNTS.patientRunner);
  });

  test('JLO', async ({ app }) => {
    await startTest(app, 'jlo', 'trial');
    // CONTINUAR without exactly two lines shows a warning.
    await app.view().getByRole('button', { name: 'CONTINUAR' }).click();
    await expect(app.view().getByRole('alert')).toContainText('exactamente dos líneas');
    const trial = await solveJlo(app);
    const trialResult = await testResult(app);
    expect(trialResult.score).toBe(`${trial} de 4`);
    expect(trialResult.text).toContain(TRIAL_NOTE);

    await startTest(app, 'jlo', 'real');
    expect(await solveJlo(app)).toBe(60);
    expect((await testResult(app)).score).toBe('60 de 60');
    await startTest(app, 'jlo', 'real');
    expect(await solveJlo(app, { wrongItems: 5 })).toBe(50);
    const second = await testResult(app);
    expect(second.score).toBe('50 de 60');
    expect(second.text).toContain(SAVED_NOTE);
  });

  test('SDMT', async ({ app }) => {
    await startTest(app, 'sdmt', 'trial');
    await solveSdmt(app, { correct: 5, wrong: 1, seconds: 30 });
    expect((await testResult(app)).score).toBe('5 de 10');

    await startTest(app, 'sdmt', 'real');
    await solveSdmt(app, { correct: 20, wrong: 2, seconds: 120 });
    expect((await testResult(app)).score).toBe('20 de 110');
    await startTest(app, 'sdmt', 'real');
    await solveSdmt(app, { correct: 15, seconds: 120 });
    expect((await testResult(app)).score).toBe('15 de 110');
  });

  test('PASAT', async ({ app }) => {
    await startTest(app, 'pasat', 'trial');
    await solvePasat(app, { sums: 5 });
    expect((await testResult(app)).score).toBe('5 de 5');

    await startTest(app, 'pasat', 'real');
    await solvePasat(app, { sums: 36 });
    expect((await testResult(app)).score).toBe('36 de 36');
    await startTest(app, 'pasat', 'real');
    await solvePasat(app, { sums: 36, wrong: 4 });
    expect((await testResult(app)).score).toBe('32 de 36');
  });

  test('BVMT-R', async ({ app }) => {
    await startTest(app, 'bvmt', 'trial');
    await drawBvmt(app);
    const trial = await testResult(app);
    expect(trial.text).toContain('Compara tus dibujos con las figuras.');
    await expect(app.view().locator('.bvmt-images img')).toHaveCount(2);

    for (let i = 0; i < 2; i++) {
      await startTest(app, 'bvmt', 'real');
      await drawBvmt(app);
      const real = await testResult(app);
      expect(real.text).toContain('Tu profesional corregirá tus dibujos.');
      // The real figures are not shown again after the test (D-060).
      await expect(app.view().locator('.bvmt-images img')).toHaveCount(0);
    }
  });

  test('COWAT', async ({ app }) => {
    await startTest(app, 'cowat', 'trial');
    await sayCowat(app, { 'Palabras que empiezan por D': 'dedo dado domingo' }, { seconds: 30 });
    expect((await testResult(app)).score).toBe('3');

    await startTest(app, 'cowat', 'real');
    await sayCowat(
      app,
      {
        Animales: 'perro gato caballo vaca oveja perro mesa',
        'Palabras que empiezan por P': 'pato pelota piedra puerta pino Pablo',
        'Palabras que empiezan por P y sin la letra E': 'pato piso pluma palo pera',
      },
      { seconds: 60 },
    );
    // Repetitions, «mesa», the proper name «Pablo» and «pera» (has an E) do not count.
    expect((await testResult(app)).score).toBe('14');
    await startTest(app, 'cowat', 'real');
    await sayCowat(
      app,
      {
        Animales: 'león tigre lobo',
        'Palabras que empiezan por P': 'papel',
        'Palabras que empiezan por P y sin la letra E': 'pan pato',
      },
      { seconds: 60 },
    );
    expect((await testResult(app)).score).toBe('6');
  });

  test('CLNT-II', async ({ app }) => {
    await startTest(app, 'clnt', 'trial');
    expect(await solveClnt(app)).toBe(2);
    expect((await testResult(app)).score).toBe('2 de 2');

    await startTest(app, 'clnt', 'real');
    expect(await solveClnt(app)).toBe(40);
    expect((await testResult(app)).score).toBe('40 de 40');
    await startTest(app, 'clnt', 'real');
    expect(await solveClnt(app, { wrong: 3 })).toBe(37);
    expect((await testResult(app)).score).toBe('37 de 40');
  });

  test('ve todos sus resultados en «Mis resultados»', async ({ app }) => {
    await app.page.goto('/patient/results');
    await expect(app.heading()).toHaveText('Mis resultados');
    const expected: Record<string, string[]> = {
      PASAT: ['Intento 2', '32 de 36', 'Intento 1', '36 de 36'],
      SDMT: ['Intento 2', '15 de 110', 'Intento 1', '20 de 110'],
      'CLNT-II': ['Intento 2', '37 de 40', 'Intento 1', '40 de 40'],
      COWAT: ['Intento 2', '6', 'Intento 1', '14'],
      'BVMT-R': ['Pendiente de corrección por tu profesional'],
      JLO: ['Intento 2', '50 de 60', 'Intento 1', '60 de 60'],
    };
    for (const [name, parts] of Object.entries(expected)) {
      const slide = app.view().locator('.slide');
      await expect(slide.locator('ion-card-title')).toHaveText(name);
      const text = normalize(await slide.innerText());
      let from = 0;
      for (const part of parts) {
        const at = text.indexOf(part, from);
        expect(at, `«${part}» in ${name}: ${text}`).toBeGreaterThanOrEqual(0);
        from = at + part.length;
      }
      if (name !== 'JLO') await app.view().getByRole('button', { name: 'Siguiente' }).click();
    }
  });
});
