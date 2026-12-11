import * as z from 'zod';
import { TEST_PERIOD_MAX_DAYS, TEST_TYPES } from '../constants.js';
import { passwordSchema } from '../password.js';
import {
  birthDateSchema,
  edssSchema,
  emailSchema,
  nameSchema,
  newUsernameSchema,
  notesSchema,
  phoneSchema,
  sexoSchema,
  surnamesSchema,
} from './common.js';

/**
 * Patient data entered by the professional. Contact data (email, phone) and notes are optional:
 * they are not needed by any current feature (data minimisation, D-023). `record_id`, `medico`,
 * `med_responsable`, `fecha_app` and `username` are always set by the server, so they are
 * rejected here (strict objects) to prevent mass assignment.
 */
const patientDataShape = {
  nombre: nameSchema,
  apellidos: surnamesSchema,
  sexo: sexoSchema,
  nacimiento: birthDateSchema,
  EDSS: edssSchema,
  email: emailSchema.optional(),
  telefono: phoneSchema.optional(),
  otros_sintomas: notesSchema.optional(),
};

export const createPatientRequestSchema = z.strictObject({
  ...patientDataShape,
  /** Temporary password; the patient must change it on first login. */
  password: passwordSchema,
});

export type CreatePatientRequest = z.infer<typeof createPatientRequestSchema>;

/**
 * Days between two real tests of each type for one patient (D-089); a type left out follows the
 * hospital (`TEST_PERIOD_DAYS`). 0 = no limit.
 */
export const testPeriodicitySchema = z.partialRecord(
  z.enum(TEST_TYPES, 'TEST_TYPE_INVALID'),
  z.int('PERIOD_INVALID').min(0, 'PERIOD_INVALID').max(TEST_PERIOD_MAX_DAYS, 'PERIOD_INVALID'),
);

/**
 * Partial update: only the fields sent are changed. Sending `username` or `password` resets the
 * patient's credentials and forces a password change on next login.
 */
export const updatePatientRequestSchema = z
  .strictObject({
    nombre: nameSchema.optional(),
    apellidos: surnamesSchema.optional(),
    sexo: sexoSchema.optional(),
    nacimiento: birthDateSchema.optional(),
    EDSS: edssSchema.optional(),
    email: emailSchema.optional(),
    telefono: phoneSchema.optional(),
    otros_sintomas: notesSchema.optional(),
    username: newUsernameSchema.optional(),
    password: passwordSchema.optional(),
    /** Replaces the whole periodicity of the patient; `{}` = the hospital's for every test. */
    periodicidad: testPeriodicitySchema.optional(),
    /** Email reminders when a test is due again (D-090). */
    recordatorios: z.boolean('REMINDERS_INVALID').optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'NO_CHANGES');

export type UpdatePatientRequest = z.infer<typeof updatePatientRequestSchema>;

/** The patient turns their own test reminders on or off (D-092). */
export const remindersRequestSchema = z.strictObject({
  recordatorios: z.boolean('REMINDERS_INVALID'),
});

export type RemindersRequest = z.infer<typeof remindersRequestSchema>;

export const PATIENT_SORTS = ['name', 'activity'] as const;

export type PatientSort = (typeof PATIENT_SORTS)[number];

/** Patients under follow-up, or discharged ones (D-088). */
export const PATIENT_STATUSES = ['active', 'inactive'] as const;

export type PatientStatus = (typeof PATIENT_STATUSES)[number];

/** `GET /api/patients?sort=name|activity&status=active|inactive&q=` */
export const patientListQuerySchema = z.object({
  sort: z.enum(PATIENT_SORTS, 'SORT_INVALID').default('name'),
  status: z.enum(PATIENT_STATUSES, 'STATUS_INVALID').default('active'),
  q: z.string().trim().max(100, 'TOO_LONG').optional(),
});

export type PatientListQuery = z.infer<typeof patientListQuerySchema>;

/** Professionals are created only by technical support, through the CLI script. */
export const createProfessionalSchema = z.strictObject({
  username: newUsernameSchema,
  password: passwordSchema,
  nombre: nameSchema,
  apellidos: surnamesSchema,
  sexo: sexoSchema.optional(),
  nacimiento: birthDateSchema.optional(),
  email: emailSchema.optional(),
  telefono: phoneSchema.optional(),
});

export type CreateProfessionalRequest = z.infer<typeof createProfessionalSchema>;
