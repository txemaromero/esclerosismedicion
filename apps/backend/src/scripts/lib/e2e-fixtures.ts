/**
 * Accounts reserved for the E2E suite, added on top of the development seed so that tests which
 * change data (credentials, new tests) never disturb the ones that read the seed. All fictitious.
 */
import { Patient, Professional } from '../../models/people.model.js';
import { COUNTERS, nextSequence } from '../../services/counter.service.js';
import { type MfaService } from '../../services/mfa.service.js';
import { type PasswordService } from '../../services/password.service.js';
import { createProfessional } from '../../services/people.service.js';
import { SEED_PASSWORDS } from './seed.js';

/** Usernames the E2E specs log in with (same passwords as the seed). */
export const E2E_ACCOUNTS = {
  /** Professional whose credentials the profile test changes. */
  professional: 'pro.e2e',
  /** Without a second factor: sets it up, then logs in with a code and a recovery code. */
  professionalMfaSetup: 'pro.alta.e2e',
  /** Without a second factor: sets it up in the accessibility audit. */
  professionalMfaAudit: 'pro.a11y.e2e',
  /** Patient without tests, assigned to the first seed professional: takes every test. */
  patientRunner: 'paciente.e2e',
  /** Patient without tests whose credentials the profile test changes. */
  patientCredentials: 'credenciales.e2e',
  /** Patient with an email in the record: resets the password with a link (D-087). */
  patientRecovery: 'recupera.e2e',
  /** Patient discharged and reactivated by `dr.prueba` (D-088). */
  patientDischarge: 'baja.e2e',
} as const;

/** Email of `recupera.e2e` (fictitious domain). */
export const E2E_RECOVERY_EMAIL = 'recupera.e2e@example.test';

/** Fictitious second-factor secret of `pro.e2e` (base32). */
export const E2E_TOTP_SECRET = 'FICTICIOPROEZEZESEMILLADETOTPCCC';

export async function seedE2eFixtures(passwords: PasswordService, mfa: MfaService): Promise<void> {
  const professional = await createProfessional(
    {
      username: E2E_ACCOUNTS.professional,
      password: SEED_PASSWORDS.professional,
      nombre: 'Profesional',
      apellidos: 'Ficticio E2E',
      email: 'pro.e2e@example.test',
    },
    passwords,
    { mustChangePassword: false },
  );
  await mfa.activateKnownSecret(professional.record_id, E2E_TOTP_SECRET);
  for (const username of [E2E_ACCOUNTS.professionalMfaSetup, E2E_ACCOUNTS.professionalMfaAudit]) {
    await createProfessional(
      {
        username,
        password: SEED_PASSWORDS.professional,
        nombre: 'Profesional',
        apellidos: 'Sin Segundo Factor E2E',
      },
      passwords,
      { mustChangePassword: false },
    );
  }

  const hash = await passwords.hash(SEED_PASSWORDS.patient);
  const patients = [
    { username: E2E_ACCOUNTS.patientRunner, nombre: 'Pilar', apellidos: 'Ficticia E2E' },
    { username: E2E_ACCOUNTS.patientCredentials, nombre: 'Rosa', apellidos: 'Ficticia E2E' },
    // With the other seed professional, so the patient list of `dra.prueba` stays as it was.
    {
      username: E2E_ACCOUNTS.patientRecovery,
      nombre: 'Lola',
      apellidos: 'Ficticia E2E',
      email: E2E_RECOVERY_EMAIL,
      professional: 'dr.prueba',
    },
    {
      username: E2E_ACCOUNTS.patientDischarge,
      nombre: 'Berta',
      apellidos: 'Ficticia E2E',
      professional: 'dr.prueba',
    },
  ];
  for (const { professional = 'dra.prueba', ...patient } of patients) {
    const medico = await Professional.findOne({ username: professional }).lean();
    if (!medico) throw new Error('The development seed must run first');
    await Patient.create({
      email: null,
      ...patient,
      record_id: await nextSequence(COUNTERS.patient),
      password: hash,
      fecha_app: new Date(),
      sexo: 'Mujer',
      nacimiento: new Date('1979-04-12T00:00:00.000Z'),
      EDSS: 2.5,
      telefono: null,
      med_responsable: `${medico.nombre} ${medico.apellidos}`,
      medico: medico.record_id,
      otros_sintomas: null,
      last_activity: null,
      must_change_password: false,
      fecha_baja: null,
    });
    await Professional.updateOne({ record_id: medico.record_id }, { $inc: { num_patients: 1 } });
  }
}
