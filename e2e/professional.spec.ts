/**
 * Professional checklist: login, profile, change of credentials, patient list and
 * records, every results page of two patients, BVMT-R correction with automatic refresh, creating
 * and modifying patients (leaving the form and sending it incomplete), and isolation.
 */
import { readFileSync } from 'node:fs';
import { type PatientExport, TEST_TYPES } from '@esclerosismedicion/shared';
import { ACCOUNTS, type App, expect, test, TOTP_SECRETS } from './support/fixtures.js';
import { freshTotp } from './support/totp.js';

const NAMES = {
  pasat: 'PASAT',
  sdmt: 'SDMT',
  clnt: 'CLNT-II',
  cowat: 'COWAT',
  bvmt: 'BVMT-R',
  jlo: 'JLO',
};

/** Patients of `dra.prueba`: three from the seed and the two E2E ones. */
const DRA_PATIENTS = [
  'Ana Ficticia Uno',
  'Carmen Ficticia Tres',
  'Elena Ficticia Cinco',
  'Pilar Ficticia E2E',
  'Rosa Ficticia E2E',
];

const patientItem = (app: App, name: string) =>
  app.view().locator('ion-list.patients ion-item').filter({ hasText: name });

/** Whether every chart of the current view has been drawn. */
async function chartsDrawn(app: App): Promise<boolean[]> {
  return app
    .view()
    .locator('em-chart canvas')
    .evaluateAll((canvases) =>
      (canvases as HTMLCanvasElement[]).map((canvas) => {
        const context = canvas.getContext('2d');
        if (!context || canvas.width === 0) return false;
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) return true;
        return false;
      }),
    );
}

async function changeCredentials(
  app: App,
  current: { username: string; password: string },
  next: { username: string; password: string },
): Promise<void> {
  await app.page.goto(app.page.url().includes('/pro') ? '/pro/profile' : '/patient/profile');
  await expect(app.heading()).toHaveText('Mi perfil');
  const action = app.view().locator('ion-select').first();
  await app.pick(action, 'Cambiar usuario');
  await app.fill('currentUsername', current.username);
  await app.fill('currentPassword', current.password);
  await app.fill('newUsername', next.username);
  await app.view().getByRole('button', { name: 'Guardar cambios' }).click();
  expect(await app.toast()).toContain('Usuario cambiado correctamente.');
  await app.pick(action, 'Cambiar contraseña');
  await app.fill('currentUsername', next.username);
  await app.fill('currentPassword', current.password);
  await app.fill('newPassword', next.password);
  await app.fill('newPasswordRepeat', next.password);
  await app.view().getByRole('button', { name: 'Guardar cambios' }).click();
  expect(await app.toast()).toContain('Contraseña cambiada correctamente.');
}

test('entra y ve su perfil', async ({ app }) => {
  await app.login('professional', ACCOUNTS.dra);
  await expect(app.heading()).toHaveText('Hola, Laura');
  await app.view().getByRole('button', { name: 'Acciones' }).click();
  await app.control('Mi perfil').click();
  await app.page.waitForURL('**/pro/profile');
  const info = app.view().locator('ion-card.em-card-info');
  await expect(info).toContainText('Laura Prueba Ficticia');
  await expect(info).toContainText(ACCOUNTS.dra);
  await expect(info).toContainText(new RegExp(`Número de pacientes\\s*${DRA_PATIENTS.length}`));
});

test('cambia sus credenciales y entra con las nuevas', async ({ app }) => {
  const next = { username: 'pro.e2e.nuevo', password: 'Nueva#Clave8' };
  await app.login('professional', ACCOUNTS.proCredentials);
  await changeCredentials(
    app,
    { username: ACCOUNTS.proCredentials, password: ACCOUNTS.password.professional },
    next,
  );
  await app.page.reload();
  await expect(app.view().locator('ion-card.em-card-info')).toContainText(next.username);
  await app.logout();

  await app.openLogin('professional');
  await app.fill('username', ACCOUNTS.proCredentials);
  await app.fill('password', ACCOUNTS.password.professional);
  await app.page.getByRole('button', { name: 'Entrar' }).click();
  expect(await app.alertText()).toContain('Usuario o contraseña incorrectos');
  await app.closeAlert();
  // The second factor stays with the account, whatever its username.
  await app.login(
    'professional',
    next.username,
    next.password,
    TOTP_SECRETS[ACCOUNTS.proCredentials],
  );
  await expect(app.heading()).toHaveText('Hola, Profesional');
});

/** Username and password of a professional, up to the second step or the set-up. */
async function enterPassword(app: App, username: string): Promise<void> {
  await app.openLogin('professional');
  await app.fill('username', username);
  await app.fill('password', ACCOUNTS.password.professional);
  await app.page.getByRole('button', { name: 'Entrar' }).click();
}

test('activa la verificación en dos pasos y entra con la app y con un código de recuperación', async ({
  app,
}) => {
  // Without a second factor, the password leads to its set-up, and nowhere else.
  await enterPassword(app, ACCOUNTS.proMfaSetup);
  await app.page.waitForURL('**/pro/mfa');
  await expect(app.heading()).toHaveText('Verificación en dos pasos');
  await app.page.goto('/pro/patients/new');
  await app.page.waitForURL('**/pro/mfa');
  await expect(app.view().getByRole('img', { name: /Código QR/ })).toBeVisible();
  await expect(app.view().locator('em-app-header')).not.toContainText('Volver');

  const secret = (await app.view().getByTestId('mfa-secret').innerText()).replace(/\s/g, '');
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  await app.fill('code', '000000');
  await app.view().getByRole('button', { name: 'Activar' }).click();
  expect(await app.alertText()).toContain('El código no es correcto');
  await app.closeAlert();
  await app.fill('code', await freshTotp(secret));
  await app.view().getByRole('button', { name: 'Activar' }).click();
  expect(await app.toast()).toContain('Verificación en dos pasos activada.');
  const codes = await app.view().locator('em-recovery-codes li code').allInnerTexts();
  expect(codes).toHaveLength(10);
  await app.control('Ya los he guardado').click();
  await app.page.waitForURL('**/pro');
  await expect(app.heading()).toHaveText('Hola, Profesional');

  await app.page.goto('/pro/profile');
  const mfa = app.view().locator('section.mfa');
  await expect(mfa).toContainText('Activada desde');
  await expect(mfa).toContainText(/Códigos de recuperación sin usar\s*10/);
  await app.logout();

  // With a code of the app…
  await app.login('professional', ACCOUNTS.proMfaSetup, undefined, secret);
  await app.logout();

  // …and with a recovery code, which only works once.
  const [recovery = ''] = codes;
  await enterPassword(app, ACCOUNTS.proMfaSetup);
  await app.fill('code', recovery.toLowerCase());
  await app.page.getByRole('button', { name: 'Verificar' }).click();
  await app.page.waitForURL('**/pro');
  await app.page.goto('/pro/profile');
  await expect(app.view().locator('section.mfa')).toContainText(
    /Códigos de recuperación sin usar\s*9/,
  );
  await app.logout();
  await enterPassword(app, ACCOUNTS.proMfaSetup);
  await app.fill('code', recovery);
  await app.page.getByRole('button', { name: 'Verificar' }).click();
  expect(await app.alertText()).toContain('ya se ha usado');
  await app.closeAlert();
});

test('exporta todos los datos de un paciente en un fichero JSON', async ({ app }) => {
  await app.login('professional', ACCOUNTS.dra);
  await app.page.goto('/pro/patients/3');
  await expect(app.heading()).toHaveText('Carmen Ficticia Tres');
  await app.control('Exportar datos').click();
  expect(await app.alertText()).toContain('Contiene datos de salud');
  const download = app.page.waitForEvent('download');
  await app.alertButton('Descargar').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    /^esclerosismedicion-paciente-3-\d{4}-\d{2}-\d{2}\.json$/,
  );
  expect(await app.toast()).toContain('Datos exportados.');

  const data = JSON.parse(readFileSync(await file.path(), 'utf8')) as PatientExport;
  expect(data).toMatchObject({
    formato: 'esclerosismedicion/patient-export',
    version: 1,
    paciente: { record_id: 3, nombre: 'Carmen', medico: 1 },
  });
  expect(data.paciente).not.toHaveProperty('username');
  // The seed gives every patient three tests of each type.
  for (const type of TEST_TYPES) expect(data.tests[type]).toHaveLength(3);
});

test('ve todos sus pacientes, los busca, los ordena y abre sus fichas', async ({ app }) => {
  await app.login('professional', ACCOUNTS.dra);
  const items = app.view().locator('ion-list.patients ion-item h3');
  await expect(items).toHaveText(DRA_PATIENTS);
  // Only her patients: a patient of the other professional is not listed.
  await expect(patientItem(app, 'Bruno Ficticio Dos')).toHaveCount(0);
  await expect(patientItem(app, 'Ana Ficticia Uno')).toContainText('BVMT-R pendiente de corregir');

  const search = app.view().locator('ion-searchbar input');
  await search.fill('tres');
  await expect(items).toHaveText(['Carmen Ficticia Tres']);
  await search.fill('');
  await expect(items).toHaveCount(DRA_PATIENTS.length);

  await app.pick(app.view().locator('ion-select').first(), 'Última actividad');
  // Rosa has never done a test: she goes last.
  await expect(items.last()).toHaveText('Rosa Ficticia E2E');
  await app.pick(app.view().locator('ion-select').first(), 'Nombre y apellidos');
  await expect(items).toHaveText(DRA_PATIENTS);

  for (const name of DRA_PATIENTS.slice(0, 3)) {
    await patientItem(app, name).click();
    await expect(app.heading()).toHaveText(name);
    const card = app.view().locator('ion-card.em-card-info');
    await expect(card).toContainText('Datos generales');
    await expect(card).toContainText('EDSS');
    // The seed gives every patient tests of the six types.
    await expect(app.view().locator('ion-list.tests ion-item')).toHaveCount(TEST_TYPES.length);
    await app.back();
    await app.page.waitForURL('**/pro');
  }
});

test('ve todas las páginas de resultados de dos pacientes', async ({ app }) => {
  test.slow();
  await app.login('professional', ACCOUNTS.dra);
  for (const name of ['Ana Ficticia Uno', 'Carmen Ficticia Tres']) {
    await patientItem(app, name).click();
    await expect(app.heading()).toHaveText(name);
    for (const type of TEST_TYPES) {
      await app
        .view()
        .locator('ion-list.tests ion-item')
        .filter({ hasText: NAMES[type] })
        .first()
        .click();
      await expect(app.heading()).toHaveText(`Resultados del ${NAMES[type]}`);
      await expect(app.view().locator('.patient')).toContainText(name);
      const tabs = app.view().locator('ion-segment-button');
      await expect(tabs).toHaveCount(4);
      expect(await chartsDrawn(app), `${name} ${type} evolution`).not.toContain(false);
      for (let i = 1; i <= 3; i++) {
        await tabs.filter({ hasText: `${NAMES[type]} ${i}` }).click();
        await expect(app.view().locator('.info')).toContainText(new RegExp(`ID del test\\s*${i}`));
        // JLO has no per-test chart; every other chart must be drawn.
        expect(await chartsDrawn(app), `${name} ${type} ${i}`).not.toContain(false);
      }
      await app.back();
      await expect(app.heading()).toHaveText(name);
    }
    await app.back();
    await app.page.waitForURL('**/pro');
  }
});

/** Corrects the first pending BVMT-R of the results page and checks the view updates itself. */
async function correctFirstPending(app: App): Promise<void> {
  const banner = app.view().locator('.em-banner-warning');
  await expect(banner).toContainText('Tests pendientes de corregir');
  await banner.getByRole('button').first().click();
  const form = app.view().locator('em-bvmt-correction');
  await expect(form).toBeVisible();
  const choose = (category: string, n: number) =>
    form
      .locator('fieldset', { hasText: category })
      .locator('label', { hasText: new RegExp(`^${n}$`) })
      .click();
  // An incomplete correction is not accepted.
  await choose('Correcta y bien colocada', 4);
  await form.getByRole('button', { name: 'Corregir' }).click();
  expect(await app.alertText()).toContain('Las cuatro cantidades deben sumar 6 figuras.');
  await app.closeAlert();
  await choose('Correcta pero mal colocada', 1);
  await choose('Errónea', 1);
  await expect(form.locator('.status')).toContainText('Figuras clasificadas: 6 de 6');
  await expect(form.locator('.status')).toContainText('9/12');
  await form.getByRole('button', { name: 'Corregir' }).click();
  expect(await app.alertText()).toContain('La puntuación será 9/12');
  await app.alertButton('Corregir').click();
  expect(await app.toast()).toContain('Corrección guardada.');
  // Refreshed in place: the result replaces the form, without reloading the page.
  await expect(form).toHaveCount(0);
  await expect(app.view().locator('.em-panel', { hasText: 'Corregido el' })).toContainText('9/12');
  await expect(app.view().locator('.info')).toContainText('Corregido');
}

test('corrige el BVMT-R de dos pacientes y la vista se actualiza sola', async ({ app }) => {
  await app.login('professional', ACCOUNTS.dra);
  await patientItem(app, 'Ana Ficticia Uno').click();
  await expect(app.view().locator('ion-list.tests')).toContainText('Test pendiente de corregir');
  await app.view().locator('ion-list.tests ion-item').filter({ hasText: 'BVMT-R' }).click();
  await correctFirstPending(app);
  await app.back();
  // The patient record no longer warns about a pending correction.
  await expect(app.view().locator('ion-list.tests')).not.toContainText('pendiente de corregir');
  await app.logout();

  await app.login('professional', ACCOUNTS.dr);
  await patientItem(app, 'Diego').click();
  await app.view().locator('ion-list.tests ion-item').filter({ hasText: 'BVMT-R' }).click();
  await correctFirstPending(app);
});

test.describe('alta y modificación de pacientes', () => {
  test.describe.configure({ mode: 'serial' });

  const created = [
    { nombre: 'Teresa', apellidos: 'Ficticia Alta', sexo: 'Mujer', edss: '3' },
    { nombre: 'Tomás', apellidos: 'Ficticio Alta', sexo: 'Hombre', edss: '1,5' },
  ];

  test('crea dos pacientes avisando al salir y al enviar incompleto', async ({ app }) => {
    await app.login('professional', ACCOUNTS.dra);
    for (const patient of created) {
      await app.control('Nuevo paciente').first().click();
      await app.page.waitForURL('**/pro/patients/new');
      await app.fill('nombre', patient.nombre);

      // Leaving with data typed asks first.
      await app.back();
      expect(await app.alertText()).toContain('¿Salir sin guardar?');
      await app.closeAlert('Seguir aquí');
      await expect(app.page).toHaveURL(/\/pro\/patients\/new$/);

      // Sending it incomplete lists what is missing.
      await app.view().getByRole('button', { name: 'Crear paciente' }).click();
      expect(await app.alertText()).toContain('Faltan datos');
      await app.closeAlert();

      await app.fill('apellidos', patient.apellidos);
      await app.choose('sexo', patient.sexo);
      await app
        .view()
        .locator('em-date-field')
        .getByRole('button', { name: 'Elegir fecha' })
        .click();
      await app.page
        .locator('ion-modal.em-date-modal ion-datetime')
        .getByRole('button', { name: 'Aceptar' })
        .click();
      // The date modal is inline: it stays in the DOM, hidden.
      await expect(app.page.locator('ion-modal.em-date-modal')).toBeHidden();
      await expect(app.view().locator('em-date-field')).not.toContainText('Sin elegir');
      await app.choose('EDSS', patient.edss);
      await app.view().getByRole('button', { name: 'Generar una contraseña segura' }).click();
      await app.view().getByRole('button', { name: 'Crear paciente' }).click();

      const modal = app.page.locator('em-credentials-modal');
      await expect(modal).toContainText('Credenciales del paciente');
      const values = await modal.locator('.value').allInnerTexts();
      expect(values[0]).toMatch(/^\d+$/);
      expect(values[1]).toMatch(/^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{7,}$/);
      await modal.getByRole('button', { name: 'Hecho' }).last().click();
      await app.page.waitForURL('**/pro');
      await app.view().getByRole('button', { name: 'Actualizar lista' }).click();
      await expect(patientItem(app, `${patient.nombre} ${patient.apellidos}`)).toHaveCount(1);
    }
  });

  test('modifica dos pacientes: todos los campos y uno solo', async ({ app }) => {
    await app.login('professional', ACCOUNTS.dra);

    // All fields of the first one.
    await patientItem(app, 'Teresa Ficticia Alta').click();
    await app.control('Modificar paciente').click();
    await app.page.waitForURL('**/edit');
    await app.fill('nombre', 'Teresa María');
    await app.back();
    expect(await app.alertText()).toContain('¿Salir sin guardar?');
    await app.closeAlert('Seguir aquí');
    await app.fill('apellidos', 'Ficticia Modificada');
    await app.choose('sexo', 'Otro');
    await app.choose('EDSS', '4,5');
    await app.fill('email', 'teresa.ficticia@example.test');
    await app.fill('telefono', '+34 600 111 222');
    await app.fill('otros_sintomas', 'Anotación ficticia de prueba');
    await app.view().getByRole('button', { name: 'Guardar cambios' }).click();
    expect(await app.toast()).toContain('Paciente modificado correctamente.');
    await expect(app.heading()).toHaveText('Teresa María Ficticia Modificada');
    const card = app.view().locator('ion-card.em-card-info');
    for (const value of [
      'Otro',
      '4,5',
      'teresa.ficticia@example.test',
      '+34 600 111 222',
      'Anotación ficticia de prueba',
    ]) {
      await expect(card).toContainText(value);
    }
    await app.back();
    await app.page.waitForURL('**/pro');

    // A single field of the second one: the rest stays as it was.
    await patientItem(app, 'Tomás Ficticio Alta').click();
    await app.control('Modificar paciente').click();
    await app.page.waitForURL('**/edit');
    await app.choose('EDSS', '2');
    await app.view().getByRole('button', { name: 'Guardar cambios' }).click();
    expect(await app.toast()).toContain('Paciente modificado correctamente.');
    await expect(app.heading()).toHaveText('Tomás Ficticio Alta');
    await expect(app.view().locator('ion-card.em-card-info')).toContainText('Hombre');
  });
});

test('da de baja a una paciente, que ya no puede entrar, y la reactiva', async ({ app }) => {
  const name = 'Berta Ficticia E2E';
  const showDischarged = () => app.pick(app.view().locator('ion-select.status'), 'Dados de baja');

  await app.login('professional', ACCOUNTS.dr);
  await patientItem(app, name).click();
  await expect(app.heading()).toHaveText(name);
  await app.control('Dar de baja').click();
  await app.alertButton('Dar de baja').click();
  expect(await app.toast()).toContain('Paciente dado de baja.');
  await expect(app.view().locator('.em-banner-warning')).toContainText('Dado de baja el');
  await app.back();
  await expect(app.heading()).toHaveText('Hola, Carlos');
  await expect(patientItem(app, name)).toHaveCount(0);
  await showDischarged();
  await expect(patientItem(app, name)).toContainText('De baja desde el');
  await app.logout();

  // With the right password the patient is told the account is discharged.
  await app.openLogin('patient');
  await app.fill('username', ACCOUNTS.patientDischarge);
  await app.fill('password', ACCOUNTS.password.patient);
  await app.page.getByRole('button', { name: 'Entrar' }).click();
  expect(await app.alertText()).toContain('Tu cuenta está dada de baja');
  await app.closeAlert();

  await app.login('professional', ACCOUNTS.dr);
  await showDischarged();
  await patientItem(app, name).click();
  await app.control('Reactivar').click();
  await app.alertButton('Reactivar').click();
  expect(await app.toast()).toContain('Paciente reactivado.');
  await expect(app.view().locator('.em-banner-warning')).toHaveCount(0);
  await app.logout();
  await app.login('patient', ACCOUNTS.patientDischarge);
  await expect(app.heading()).toHaveText('Hola, Berta');
});

test('ajusta para un paciente la periodicidad de una prueba', async ({ app }) => {
  const name = 'Bruno Ficticio Dos';
  const sdmt = () =>
    app.view().locator('ion-list.periodicity ion-item').filter({ hasText: 'SDMT' });

  await app.login('professional', ACCOUNTS.dr);
  await patientItem(app, name).click();
  await expect(app.heading()).toHaveText(name);
  // The E2E server has no hospital period: every test is due.
  await expect(sdmt()).toContainText('Puede hacerlo ya');
  await app.pick(sdmt().locator('ion-select'), 'Cada año (365 días)');
  expect(await app.toast()).toContain('Periodicidad guardada.');
  await expect(sdmt()).toContainText('A partir del');
  await app.logout();

  // The patient can only practise the SDMT, and do the rest as before.
  await app.login('patient', 'paciente2');
  await app.control('Realizar tests').click();
  await app.page.waitForURL('**/patient/tests');
  // The text of an `ion-button` is slotted: read it from the element, not its inner link.
  const choice = (test: string) => app.view().locator('ion-button').filter({ hasText: test });
  await expect(choice('SDMT')).toContainText('Solo práctica: el test, a partir del');
  await expect(choice('JLO')).not.toContainText('Solo práctica');
  await app.back();
  await app.page.waitForURL((url) => url.pathname === '/patient');
  await app.logout();

  await app.login('professional', ACCOUNTS.dr);
  await patientItem(app, name).click();
  await app.pick(sdmt().locator('ion-select'), 'Como el hospital: sin límite');
  expect(await app.toast()).toContain('Periodicidad guardada.');
  await expect(sdmt()).toContainText('Puede hacerlo ya');
});

test('desactiva y vuelve a activar los avisos por email de un paciente', async ({ app }) => {
  const toggle = () => app.view().locator('ion-toggle');
  await app.login('professional', ACCOUNTS.dr);
  await patientItem(app, 'Bruno Ficticio Dos').click();
  await expect(toggle()).toHaveClass(/toggle-checked/);
  await toggle().click();
  expect(await app.toast()).toContain('Avisos por email desactivados.');
  await app.page.reload();
  await expect(toggle()).not.toHaveClass(/toggle-checked/);
  await toggle().click();
  expect(await app.toast()).toContain('Avisos por email activados.');
  await expect(toggle()).toHaveClass(/toggle-checked/);
});

test.describe('aislamiento', () => {
  test('un profesional no ve los pacientes de otro', async ({ app }) => {
    await app.login('professional', ACCOUNTS.dra);
    for (const url of ['/pro/patients/2', '/pro/patients/2/results/pasat']) {
      await app.page.goto(url);
      expect(await app.alertText()).toContain('No se ha encontrado el paciente.');
      await app.closeAlert();
      await app.page.waitForURL((current) => current.pathname === '/pro');
    }
  });

  test('un paciente no entra en las pantallas del profesional', async ({ app }) => {
    await app.login('patient', 'paciente1');
    await app.page.goto('/pro');
    await expect(app.page).not.toHaveURL(/\/pro/);
    await app.page.goto('/pro/patients/1');
    await expect(app.page).not.toHaveURL(/\/pro/);
  });
});
