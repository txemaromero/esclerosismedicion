/** Database documents → API payloads (ISO dates, base64 images, no internal fields). */
import {
  type AuthUser,
  type MfaStatus,
  PATIENT_EXPORT_FORMAT,
  PATIENT_EXPORT_VERSION,
  type PatientDto,
  type PatientExport,
  type ProfessionalDto,
  type TestPeriodicity,
  type TestRecordMap,
  TEST_TYPES,
  type TestType,
  type UserType,
} from '@esclerosismedicion/shared';
import {
  type PatientDoc,
  type ProfessionalDoc,
  type ProfessionalMfa,
} from '../models/people.model.js';

type WithoutPassword<T> = Omit<T, 'password'>;

const iso = (date: Date | null | undefined): string | null => (date ? date.toISOString() : null);

/** Only the types set for the patient (the stored subdocument may hold `null`s). */
export function periodicityOf(patient: Pick<PatientDoc, 'periodicidad'>): TestPeriodicity {
  return Object.fromEntries(
    TEST_TYPES.flatMap((type) => {
      const days = patient.periodicidad?.[type];
      return typeof days === 'number' ? [[type, days]] : [];
    }),
  );
}

/** Birth dates are calendar dates: `YYYY-MM-DD` would be enough, but the API speaks ISO 8601. */
export function toPatientDto(patient: WithoutPassword<PatientDoc>): PatientDto {
  return {
    record_id: patient.record_id,
    username: patient.username,
    fecha_app: patient.fecha_app.toISOString(),
    nombre: patient.nombre,
    apellidos: patient.apellidos,
    sexo: patient.sexo,
    nacimiento: patient.nacimiento.toISOString(),
    EDSS: patient.EDSS,
    email: patient.email ?? null,
    telefono: patient.telefono ?? null,
    med_responsable: patient.med_responsable,
    medico: patient.medico,
    otros_sintomas: patient.otros_sintomas ?? null,
    last_activity: iso(patient.last_activity),
    must_change_password: patient.must_change_password,
    fecha_baja: iso(patient.fecha_baja),
    periodicidad: periodicityOf(patient),
    recordatorios: patient.recordatorios !== false,
    recordatorio_enviado: iso(patient.recordatorio_enviado),
  };
}

/** Status only: secrets and recovery code hashes never leave the server. */
export function toMfaStatus(mfa: Partial<ProfessionalMfa> | undefined): MfaStatus {
  const enabledAt = mfa?.enabled_at ?? null;
  return {
    enabled: enabledAt !== null,
    enabled_at: iso(enabledAt),
    recovery_codes_left: mfa?.recovery_codes?.length ?? 0,
  };
}

/** `recovery_codes_left` is only right if `mfa.recovery_codes` was selected. */
/** Read by whoever receives an export file (D-084). */
export const PATIENT_EXPORT_DESCRIPTION =
  'Datos de un paciente en esclerosismedicion, exportados a petición suya (derechos de acceso y ' +
  'portabilidad, arts. 15 y 20 del RGPD). "paciente": datos personales y clínicos del paciente. ' +
  '"tests": cada test realizado, por tipo (pasat, sdmt, clnt, cowat, bvmt, jlo) y del más ' +
  'antiguo al más reciente, con sus respuestas, tiempos y puntuaciones calculadas por el ' +
  'servidor; las imágenes del BVMT-R van en JPEG codificado en base64. Las puntuaciones son ' +
  'brutas, sin baremos: su interpretación corresponde a un profesional sanitario. Fechas en ' +
  'formato ISO 8601 (UTC). Contiene datos de salud: guárdalo y envíalo de forma segura.';

/** The whole export file of a patient; credentials and account state are left out. */
export function toPatientExport(
  patient: WithoutPassword<PatientDoc>,
  tests: PatientExport['tests'],
  generatedAt: Date,
): PatientExport {
  const {
    username: _username,
    must_change_password: _mustChange,
    ...profile
  } = toPatientDto(patient);
  return {
    formato: PATIENT_EXPORT_FORMAT,
    version: PATIENT_EXPORT_VERSION,
    fecha_exportacion: generatedAt.toISOString(),
    descripcion: PATIENT_EXPORT_DESCRIPTION,
    paciente: profile,
    tests,
  };
}

export function toProfessionalDto(
  professional: WithoutPassword<ProfessionalDoc>,
  numPatients: number,
): ProfessionalDto {
  return {
    record_id: professional.record_id,
    username: professional.username,
    nombre: professional.nombre,
    apellidos: professional.apellidos,
    sexo: professional.sexo ?? null,
    nacimiento: iso(professional.nacimiento),
    email: professional.email ?? null,
    telefono: professional.telefono ?? null,
    num_patients: numPatients,
    mfa: toMfaStatus(professional.mfa),
  };
}

export function toAuthUser(
  role: UserType,
  user: Pick<PatientDoc, 'record_id' | 'username' | 'nombre' | 'apellidos'> & {
    must_change_password?: boolean;
    mfa?: { enabled_at?: Date | null };
  },
): AuthUser {
  return {
    role,
    record_id: user.record_id,
    username: user.username,
    nombre: user.nombre,
    apellidos: user.apellidos,
    must_change_password: user.must_change_password ?? false,
    must_setup_mfa: role === 'professional' && !user.mfa?.enabled_at,
  };
}

const INTERNAL_FIELDS = new Set(['_id', 'createdAt', 'updatedAt']);

function isImage(
  value: unknown,
): value is { data: { buffer: ArrayBufferLike } | Uint8Array; contentType: string } {
  return typeof value === 'object' && value !== null && 'data' in value && 'contentType' in value;
}

/** Binary from a lean document: a Node Buffer or a BSON Binary. */
function toBase64(data: unknown): string {
  if (Buffer.isBuffer(data)) return data.toString('base64');
  if (typeof data === 'object' && data !== null && 'buffer' in data) {
    const { buffer } = data as { buffer: Uint8Array };
    return Buffer.from(buffer).toString('base64');
  }
  return '';
}

/**
 * Generic serializer for test documents: drops internal fields, turns dates into ISO strings
 * and BVMT-R images into `{contentType, data: base64}`.
 */
export function serializeTest<T extends TestType>(
  _type: T,
  doc: Record<string, unknown>,
): TestRecordMap[T] {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) {
    if (INTERNAL_FIELDS.has(key)) continue;
    if (value instanceof Date) {
      out[key] = value.toISOString();
    } else if (isImage(value)) {
      out[key] = { contentType: value.contentType, data: toBase64(value.data) };
    } else {
      out[key] = value;
    }
  }
  return out as unknown as TestRecordMap[T];
}
