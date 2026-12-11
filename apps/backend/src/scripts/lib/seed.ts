/**
 * Synthetic development data: 2 professionals, 6 patients and 3 tests of every type per patient,
 * spread over the last months so the evolution charts have something to show. Every name is
 * obviously fictitious; never use real data here.
 */
import {
  computeTestRecordFields,
  type Rng,
  randomInt,
  seededRng,
  type Sexo,
  TEST_TYPES,
  type TestType,
} from '@esclerosismedicion/shared';
import {
  simulateBvmtSubmission,
  simulateClntSubmission,
  simulateCowatSubmission,
  simulateJloSubmission,
  simulatePasatSubmission,
  simulateSdmtSubmission,
} from '@esclerosismedicion/shared/testing';
import { Patient, Professional } from '../../models/people.model.js';
import { TEST_MODELS } from '../../models/tests.model.js';
import { COUNTERS, nextSequence } from '../../services/counter.service.js';
import { type MfaService } from '../../services/mfa.service.js';
import { type PasswordService } from '../../services/password.service.js';
import { createProfessional } from '../../services/people.service.js';
import { bvmtSeedImages } from './bvmt-drawings.js';

export const SEED_PASSWORDS = { professional: 'Prueba#2026', patient: 'Paciente#2026' } as const;

/**
 * Second factor of the seed professionals (D-083): public, fictitious secrets (base32) to add to
 * an authenticator app by hand, or use `npm run dev:totp` for the current codes.
 */
export const SEED_TOTP_SECRETS = {
  'dra.prueba': 'FICTICIADRAPRUEBASEMILLADETOTPAA',
  'dr.prueba': 'FICTICIODRPRUEBASEMILLADETOTPBBB',
} as const;

const PROFESSIONALS = [
  { username: 'dra.prueba', nombre: 'Laura', apellidos: 'Prueba Ficticia', sexo: 'Mujer' as Sexo },
  { username: 'dr.prueba', nombre: 'Carlos', apellidos: 'Prueba Ficticio', sexo: 'Hombre' as Sexo },
];

const PATIENTS: {
  nombre: string;
  apellidos: string;
  sexo: Sexo;
  nacimiento: string;
  EDSS: number;
}[] = [
  { nombre: 'Ana', apellidos: 'Ficticia Uno', sexo: 'Mujer', nacimiento: '1978-03-14', EDSS: 2 },
  {
    nombre: 'Bruno',
    apellidos: 'Ficticio Dos',
    sexo: 'Hombre',
    nacimiento: '1985-11-02',
    EDSS: 3.5,
  },
  {
    nombre: 'Carmen',
    apellidos: 'Ficticia Tres',
    sexo: 'Mujer',
    nacimiento: '1969-07-21',
    EDSS: 5,
  },
  {
    nombre: 'Diego',
    apellidos: 'Ficticio Cuatro',
    sexo: 'Hombre',
    nacimiento: '1990-01-30',
    EDSS: 1.5,
  },
  {
    nombre: 'Elena',
    apellidos: 'Ficticia Cinco',
    sexo: 'Mujer',
    nacimiento: '1974-09-09',
    EDSS: 4,
  },
  { nombre: 'Fran', apellidos: 'Ficticie Seis', sexo: 'Otro', nacimiento: '1982-05-05', EDSS: 6.5 },
];

const TESTS_PER_TYPE = 3;
const DAYS_BETWEEN_TESTS = 60;

/** Progress 0 → 1 over the attempts; even patients slowly worsen, odd ones improve. */
function performance(patientIndex: number, attempt: number): number {
  const trend = patientIndex % 2 === 0 ? -0.08 : 0.05;
  return Math.min(0.98, Math.max(0.5, 0.85 + trend * attempt));
}

function simulate(type: TestType, rng: Rng, level: number): Record<string, unknown> {
  switch (type) {
    case 'pasat':
      return computeTestRecordFields.pasat(
        simulatePasatSubmission(rng, { accuracy: level, responseRate: level + 0.05 }),
      );
    case 'sdmt':
      return computeTestRecordFields.sdmt(
        simulateSdmtSubmission(rng, { answered: Math.round(65 * level), accuracy: level + 0.05 }),
      );
    case 'clnt':
      return computeTestRecordFields.clnt(simulateClntSubmission(rng, { accuracy: level }));
    case 'cowat':
      return computeTestRecordFields.cowat(simulateCowatSubmission(rng));
    case 'bvmt':
      return computeTestRecordFields.bvmt(simulateBvmtSubmission(rng));
    case 'jlo':
      return computeTestRecordFields.jlo(simulateJloSubmission(rng, { accuracy: level }));
  }
}

/** A plausible professional correction of a BVMT-R (counts add up to 6). */
function randomCorrection(rng: Rng) {
  const correct = randomInt(rng, 2, 5);
  const correct_badPlaced = randomInt(rng, 0, 6 - correct);
  const similar_correctPlaced = randomInt(rng, 0, 6 - correct - correct_badPlaced);
  const errors = 6 - correct - correct_badPlaced - similar_correctPlaced;
  return { correct, correct_badPlaced, similar_correctPlaced, errors };
}

export interface SeedSummary {
  professionals: { username: string; record_id: number }[];
  patients: { username: string; record_id: number; medico: number }[];
  tests: number;
}

export async function seedDevData(
  passwords: PasswordService,
  mfa: MfaService,
  { rng = seededRng(2026), now = new Date() }: { rng?: Rng; now?: Date } = {},
): Promise<SeedSummary> {
  if ((await Professional.countDocuments()) > 0 || (await Patient.countDocuments()) > 0) {
    throw new Error(
      'La base de datos no está vacía. Usa --reset para borrarla y volver a sembrar.',
    );
  }
  const summary: SeedSummary = { professionals: [], patients: [], tests: 0 };
  const patientHash = await passwords.hash(SEED_PASSWORDS.patient);

  for (const data of PROFESSIONALS) {
    const professional = await createProfessional(
      { ...data, password: SEED_PASSWORDS.professional, email: `${data.username}@example.test` },
      passwords,
      { mustChangePassword: false },
    );
    await mfa.activateKnownSecret(
      professional.record_id,
      SEED_TOTP_SECRETS[data.username as keyof typeof SEED_TOTP_SECRETS],
    );
    summary.professionals.push({
      username: professional.username,
      record_id: professional.record_id,
    });
  }

  for (const [index, data] of PATIENTS.entries()) {
    const professional = summary.professionals[index % summary.professionals.length];
    const proData = PROFESSIONALS[index % PROFESSIONALS.length];
    if (!professional || !proData) throw new Error('No professional to assign');
    const recordId = await nextSequence(COUNTERS.patient);
    const username = `paciente${index + 1}`;
    let lastActivity: Date | null = null;

    for (const type of TEST_TYPES) {
      for (let attempt = 0; attempt < TESTS_PER_TYPE; attempt++) {
        // Most recent attempt between 1 day (first patient) and a few weeks ago, so sorting by
        // activity is visible; the types of one round are taken on consecutive days.
        const daysAgo =
          (TESTS_PER_TYPE - 1 - attempt) * DAYS_BETWEEN_TESTS +
          index * 5 +
          (TEST_TYPES.length - TEST_TYPES.indexOf(type));
        const date = new Date(now.getTime() - daysAgo * 86_400_000);
        const fields: Record<string, unknown> = {
          ...simulate(type, rng, performance(index, attempt)),
        };
        if (type === 'bvmt') {
          // The drawings use their own generator, so the rest of the seed data stays the same.
          const drawingRng = seededRng(recordId * TESTS_PER_TYPE + attempt);
          // The last BVMT-R of one patient per professional stays pending (correction alert).
          const pending = attempt === TESTS_PER_TYPE - 1 && index % 3 === 0;
          const correction = pending ? null : randomCorrection(rng);
          const images = bvmtSeedImages(
            fields.figureIds as string[],
            correction ?? randomCorrection(drawingRng),
            drawingRng,
          );
          fields.grid_image = { contentType: 'image/jpeg', data: images.grid };
          fields.result_image = { contentType: 'image/jpeg', data: images.drawing };
          if (correction) {
            Object.assign(fields, correction, {
              corrected: true,
              result:
                correction.correct * 2 +
                correction.correct_badPlaced +
                correction.similar_correctPlaced,
              corrected_by: professional.record_id,
              corrected_at: new Date(date.getTime() + 86_400_000),
            });
          }
        }
        const testId = await nextSequence(COUNTERS.test(type, recordId));
        await TEST_MODELS[type].create({ ...fields, record_id: recordId, test_id: testId, date });
        summary.tests++;
        if (!lastActivity || date > lastActivity) lastActivity = date;
      }
    }

    await Patient.create({
      record_id: recordId,
      username,
      password: patientHash,
      fecha_app: new Date(now.getTime() - 400 * 86_400_000),
      ...data,
      nacimiento: new Date(`${data.nacimiento}T00:00:00.000Z`),
      email: `${username}@example.test`,
      telefono: `+34 600 000 00${index + 1}`,
      med_responsable: `${proData.nombre} ${proData.apellidos}`,
      medico: professional.record_id,
      otros_sintomas: 'Dato ficticio de prueba',
      last_activity: lastActivity,
      must_change_password: false,
      fecha_baja: null,
    });
    await Professional.updateOne(
      { record_id: professional.record_id },
      { $inc: { num_patients: 1 } },
    );
    summary.patients.push({ username, record_id: recordId, medico: professional.record_id });
  }
  return summary;
}
