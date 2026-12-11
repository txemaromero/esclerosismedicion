import {
  SEXOS,
  type Sexo,
  TEST_PERIOD_MAX_DAYS,
  TEST_TYPES,
  type TestPeriodicity,
} from '@esclerosismedicion/shared';
import { model, Schema } from 'mongoose';

/**
 * Second factor of a professional (D-080, D-081). Secrets are encrypted and, like the recovery
 * code hashes, never selected by default. Documents from before D-080 have no `mfa` at all.
 */
export interface ProfessionalMfa {
  /** Active TOTP secret, encrypted with MFA_ENCRYPTION_KEY. */
  secret: string | null;
  /** Set when the second factor is active. */
  enabled_at: Date | null;
  /** Last TOTP period accepted: a code is never accepted twice (RFC 6238 §5.2). */
  last_used_step: number;
  /** bcrypt hashes of the unused recovery codes. */
  recovery_codes: string[];
  /** Secret being set up: active only once confirmed with one of its codes. */
  pending_secret: string | null;
  pending_created_at: Date | null;
}

/** `professionals` collection (original design, table 3). */
export interface ProfessionalDoc {
  record_id: number;
  /** Stored trimmed and lowercase (D-017). */
  username: string;
  /** bcrypt hash; never selected by default. */
  password: string;
  nombre: string;
  apellidos: string;
  sexo: Sexo | null;
  nacimiento: Date | null;
  email: string | null;
  telefono: string | null;
  /** Kept in step by the server; `GET /api/me` reports the live count (D-031). */
  num_patients: number;
  /** Improvement (D-033): support knows the initial password, so it must be changed. */
  must_change_password: boolean;
  mfa?: ProfessionalMfa;
  createdAt?: Date;
  updatedAt?: Date;
}

const professionalSchema = new Schema<ProfessionalDoc>(
  {
    record_id: { type: Number, required: true, unique: true },
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String, required: true, select: false },
    nombre: { type: String, required: true, trim: true },
    apellidos: { type: String, required: true, trim: true },
    sexo: { type: String, enum: [...SEXOS, null], default: null },
    nacimiento: { type: Date, default: null },
    email: { type: String, default: null },
    telefono: { type: String, default: null },
    num_patients: { type: Number, required: true, default: 0, min: 0 },
    must_change_password: { type: Boolean, required: true, default: true },
    mfa: {
      secret: { type: String, default: null, select: false },
      enabled_at: { type: Date, default: null },
      last_used_step: { type: Number, default: 0 },
      recovery_codes: { type: [String], default: [], select: false },
      pending_secret: { type: String, default: null, select: false },
      pending_created_at: { type: Date, default: null },
    },
  },
  { collection: 'professionals', timestamps: true, versionKey: false, strict: 'throw' },
);

// Reset links are asked for with the email of the record (D-087).
professionalSchema.index({ email: 1 });

export const Professional = model<ProfessionalDoc>('Professional', professionalSchema);

/** `patients` collection (original design, table 2, with the security fixes). */
export interface PatientDoc {
  record_id: number;
  username: string;
  password: string;
  fecha_app: Date;
  nombre: string;
  apellidos: string;
  sexo: Sexo;
  nacimiento: Date;
  EDSS: number;
  email: string | null;
  /** String, not Number: keeps prefixes such as +34 and leading zeros. */
  telefono: string | null;
  med_responsable: string;
  /** `record_id` of the responsible professional. */
  medico: number;
  otros_sintomas: string | null;
  last_activity: Date | null;
  /** True after creation or a credentials reset: the patient must change the password. */
  must_change_password: boolean;
  /**
   * Discharged from follow-up by the professional (D-088): cannot log in, the data stays.
   * `null` (or missing, in records from before D-088) = active.
   */
  fecha_baja: Date | null;
  /**
   * Days between two real tests of each type for this patient (D-089); a type left out follows
   * `TEST_PERIOD_DAYS`. Missing in records from before D-089.
   */
  periodicidad?: TestPeriodicity;
  /** Email reminders when a test is due again (D-090); missing (older records) = true. */
  recordatorios?: boolean;
  /** When the last reminder was sent. */
  recordatorio_enviado?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const periodicitySchema = new Schema<TestPeriodicity>(
  Object.fromEntries(
    TEST_TYPES.map((type) => [type, { type: Number, min: 0, max: TEST_PERIOD_MAX_DAYS }]),
  ),
  { _id: false, strict: 'throw' },
);

const patientSchema = new Schema<PatientDoc>(
  {
    record_id: { type: Number, required: true, unique: true },
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String, required: true, select: false },
    fecha_app: { type: Date, required: true },
    nombre: { type: String, required: true, trim: true },
    apellidos: { type: String, required: true, trim: true },
    sexo: { type: String, enum: SEXOS, required: true },
    nacimiento: { type: Date, required: true },
    EDSS: { type: Number, required: true, min: 0, max: 10 },
    email: { type: String, default: null },
    telefono: { type: String, default: null },
    med_responsable: { type: String, required: true },
    medico: { type: Number, required: true, index: true },
    otros_sintomas: { type: String, default: null },
    last_activity: { type: Date, default: null },
    must_change_password: { type: Boolean, required: true, default: true },
    fecha_baja: { type: Date, default: null },
    periodicidad: { type: periodicitySchema, default: () => ({}) },
    recordatorios: { type: Boolean, default: true },
    recordatorio_enviado: { type: Date, default: null },
  },
  { collection: 'patients', timestamps: true, versionKey: false, strict: 'throw' },
);

patientSchema.index({ email: 1 });

export const Patient = model<PatientDoc>('Patient', patientSchema);
