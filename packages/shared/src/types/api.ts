/** Request/response payloads of the REST API (`/api`). Dates are ISO 8601 strings. */
import { type Sexo, type TestType, type UserType } from '../constants.js';
import { type TestRecordMap } from './records.js';

/** Error body of every non-2xx response. `message` is Spanish, ready for the UI. */
export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    /** Validation issues: field path and issue code (e.g. PASSWORD_NO_SYMBOL). */
    details?: { path: string; code: string }[];
  };
}

export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'INVALID_CREDENTIALS',
  'UNAUTHENTICATED',
  'TOKEN_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'USERNAME_TAKEN',
  'ALREADY_CORRECTED',
  'INVALID_MFA_CODE',
  'MFA_CHALLENGE_EXPIRED',
  'MFA_SETUP_NOT_STARTED',
  'TEST_SESSION_EXPIRED',
  'TEST_NOT_AVAILABLE',
  'RESET_LINK_INVALID',
  'PASSWORD_RESET_DISABLED',
  'ACCOUNT_DISABLED',
  'TOO_MANY_REQUESTS',
  'PAYLOAD_TOO_LARGE',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface HealthResponse {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
}

export interface AuthUser {
  role: UserType;
  record_id: number;
  username: string;
  nombre: string;
  apellidos: string;
  must_change_password: boolean;
  /** Professional without a second factor: setting it up comes before anything else (D-080). */
  must_setup_mfa: boolean;
}

export interface LoginResponse {
  /** Short-lived JWT, kept in memory by the client; the refresh token travels in a cookie. */
  accessToken: string;
  /** Seconds until `accessToken` expires. */
  expiresIn: number;
  user: AuthUser;
}

/**
 * `POST /auth/login` of a professional with a second factor: the password was right and the
 * code is still needed, at `POST /auth/login/mfa` (D-080).
 */
export interface MfaChallengeResponse {
  mfaRequired: true;
  /** Short-lived token that only `POST /auth/login/mfa` accepts. */
  mfaToken: string;
  /** Seconds until `mfaToken` expires. */
  expiresIn: number;
}

/** Answer of `POST /auth/login`. */
export type LoginResult = LoginResponse | MfaChallengeResponse;

export function isMfaChallenge(result: LoginResult): result is MfaChallengeResponse {
  return 'mfaRequired' in result;
}

/** Second factor of a professional, as shown in the profile. */
export interface MfaStatus {
  enabled: boolean;
  enabled_at: string | null;
  /** Unused recovery codes. */
  recovery_codes_left: number;
}

/** A new secret for the authenticator app, not active until confirmed with one of its codes. */
export interface MfaSetupResponse {
  /** Base32, for typing it into the app by hand. */
  secret: string;
  /** `otpauth://` URI, shown as a QR code. */
  otpauthUri: string;
}

/** Shown once: only their hashes are stored. */
export interface MfaRecoveryCodesResponse {
  recoveryCodes: string[];
}

/** Whether the server can send reset links: it needs a mail server (D-087). */
export interface PasswordResetStatusResponse {
  enabled: boolean;
  /** Minutes a link works. */
  linkTtlMinutes: number;
}

/** The account a valid reset link is for. */
export interface PasswordResetLinkResponse {
  userType: UserType;
  username: string;
}

export interface PatientDto {
  record_id: number;
  username: string;
  fecha_app: string;
  nombre: string;
  apellidos: string;
  sexo: Sexo;
  nacimiento: string;
  EDSS: number;
  email: string | null;
  telefono: string | null;
  med_responsable: string;
  medico: number;
  otros_sintomas: string | null;
  last_activity: string | null;
  must_change_password: boolean;
  /** Discharged from follow-up (D-088): cannot log in; the data stays. `null` = active. */
  fecha_baja: string | null;
  /** Days between two real tests of each type set for this patient (D-089). */
  periodicidad: Partial<Record<TestType, number>>;
  /** Email reminders when a test is due again, if the hospital sends them (D-090). */
  recordatorios: boolean;
  /** When the last reminder was sent. */
  recordatorio_enviado: string | null;
}

export interface ProfessionalDto {
  record_id: number;
  username: string;
  nombre: string;
  apellidos: string;
  sexo: Sexo | null;
  nacimiento: string | null;
  email: string | null;
  telefono: string | null;
  num_patients: number;
  mfa: MfaStatus;
}

export type MeResponse =
  | {
      role: 'patient';
      profile: PatientDto;
      /** The hospital sends test reminders: the patient may turn theirs off (D-090, D-092). */
      recordatorios_hospital: boolean;
    }
  | { role: 'professional'; profile: ProfessionalDto };

export interface PatientListItem {
  record_id: number;
  nombre: string;
  apellidos: string;
  last_activity: string | null;
  /** At least one BVMT-R waiting for correction. */
  bvmt_pendiente: boolean;
  fecha_baja: string | null;
}

export interface CreatePatientResponse {
  patient: PatientDto;
  /** Shown once so the professional can hand them to the patient. */
  credentials: { username: string; password: string };
}

export interface PatientSummaryResponse {
  record_id: number;
  /** Test types with at least one completed test, in TEST_TYPES order. */
  tipos_realizados: TestType[];
  /** Tests of each type. */
  num_tests: Record<TestType, number>;
  /** BVMT-R waiting for correction. */
  bvmt_pendientes: number;
  /** Period of each test for this patient and when it is due (D-089). */
  disponibilidad: PatientPeriodicity;
  /** The hospital sends reminders when a test is due again (`TEST_REMINDERS`, D-090). */
  recordatorios_hospital: boolean;
}

/** One attempt in the patient's simple, non-graphical results list. */
export interface PatientResultEntry {
  type: TestType;
  test_id: number;
  date: string;
  /** `null` while a BVMT-R is pending correction. */
  puntuacion: number | null;
  /** `null` for open-ended tests (COWAT). */
  puntuacion_maxima: number | null;
  /** A BVMT-R waiting for the professional's correction. */
  pendiente: boolean;
}

export interface PatientResultsResponse {
  results: Record<TestType, PatientResultEntry[]>;
}

/**
 * A real test about to start (D-085). Its stimuli derive only from `seed` (`realStimuliFor`);
 * the result goes to `POST /me/test-sessions/{id}/result` before `expiresAt`.
 */
export interface TestSessionResponse {
  id: string;
  type: TestType;
  /** 32-bit seed of the stimuli. */
  seed: number;
  expiresAt: string;
}

/** Whether a real test can start now, and its period for this patient (D-086, D-089). */
export interface TestAvailabilityEntry {
  disponible: boolean;
  /** When it can start again; `null` if it already can. */
  disponible_desde: string | null;
  /** Minimum days between two real tests of this type; 0 = no limit. */
  dias: number;
}

/**
 * `GET /me/test-availability` (D-086): which real tests the patient can start now. Trials are
 * always allowed.
 */
export interface TestAvailabilityResponse {
  tests: Record<TestType, TestAvailabilityEntry>;
}

/** The periodicity of a patient, as the professional sees it (D-089). */
export interface PatientPeriodicity {
  /** The hospital's period (`TEST_PERIOD_DAYS`). */
  dias_hospital: number;
  /** `propio`: set for this patient, instead of the hospital's. */
  tests: Record<TestType, TestAvailabilityEntry & { propio: boolean }>;
}

/** Returned after saving a real test: the server-computed result. */
export type SaveTestResponse = PatientResultEntry;

/** Identifies the export files, so that a later version of the format can be told apart. */
export const PATIENT_EXPORT_FORMAT = 'esclerosismedicion/patient-export';
export const PATIENT_EXPORT_VERSION = 1;

/**
 * Everything stored about a patient, for the rights of access and data portability (GDPR
 * arts. 15 and 20, D-084): structured, machine-readable JSON. Account credentials and internal
 * state (username, password, `must_change_password`) are left out.
 */
export interface PatientExport {
  formato: typeof PATIENT_EXPORT_FORMAT;
  version: typeof PATIENT_EXPORT_VERSION;
  fecha_exportacion: string;
  /** What the file contains, in Spanish, for whoever receives it. */
  descripcion: string;
  paciente: Omit<PatientDto, 'username' | 'must_change_password'>;
  /** Every test of each type, oldest first, with all its stored fields. */
  tests: { [T in TestType]: TestRecordMap[T][] };
}
