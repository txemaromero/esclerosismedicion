/**
 * Pure helpers of the professional's patient screens (list filter, form ↔ request mapping).
 * Kept free of Angular so they are trivial to test.
 */
import {
  type CreatePatientRequest,
  EDSS_RANGE,
  normalizeText,
  type PatientListItem,
  type Sexo,
  type UpdatePatientRequest,
} from '@esclerosismedicion/shared';

/**
 * Client-side search over the loaded list (instant, no request per keystroke): every word typed
 * must appear in the name, surnames or ID, ignoring case and accents ("jose castro" finds
 * "María José Ficticia Castro"). Keeps the order chosen by the professional.
 */
export function filterPatients(
  patients: readonly PatientListItem[],
  query: string,
): PatientListItem[] {
  const words = normalizeText(query).split(' ').filter(Boolean);
  if (words.length === 0) return [...patients];
  return patients.filter((patient) => {
    const haystack = normalizeText(`${patient.nombre} ${patient.apellidos} ${patient.record_id}`);
    return words.every((word) => haystack.includes(word));
  });
}

/** EDSS values offered in the selector: 0, 0.5 … 10. */
export const EDSS_OPTIONS: readonly number[] = Array.from(
  { length: (EDSS_RANGE.max - EDSS_RANGE.min) / EDSS_RANGE.step + 1 },
  (_, i) => EDSS_RANGE.min + i * EDSS_RANGE.step,
);

/** `3.5` → `3,5` (Spanish decimal separator). */
export const formatEdss = (value: number): string => String(value).replace('.', ',');

/** Raw values of the patient form (create and edit share the shape). */
export interface PatientFormValue {
  nombre: string;
  apellidos: string;
  sexo: Sexo | '';
  nacimiento: string;
  EDSS: number | null;
  email: string;
  telefono: string;
  otros_sintomas: string;
}

const text = (value: string): string | undefined => {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

/** Drops keys whose value is `undefined` so the strict schemas see only what was filled. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

/**
 * Create request from the form. Empty optional fields are omitted; empty required fields are
 * sent as empty strings so the shared schema reports them as REQUIRED.
 */
export function buildCreateRequest(
  form: PatientFormValue & { password: string },
): Record<string, unknown> {
  return compact({
    nombre: form.nombre.trim(),
    apellidos: form.apellidos.trim(),
    sexo: form.sexo === '' ? undefined : form.sexo,
    nacimiento: form.nacimiento,
    EDSS: form.EDSS ?? undefined,
    email: text(form.email),
    telefono: text(form.telefono),
    otros_sintomas: text(form.otros_sintomas),
    password: form.password,
  }) satisfies Partial<Record<keyof CreatePatientRequest, unknown>>;
}

/**
 * Partial update from the edit form: only the fields the professional filled in ("solo se actualizan los campos
 * rellenados"), plus a credentials reset when requested.
 */
export function buildUpdateRequest(
  form: PatientFormValue & { username: string; password: string },
): Record<string, unknown> {
  return compact({
    nombre: text(form.nombre),
    apellidos: text(form.apellidos),
    sexo: form.sexo === '' ? undefined : form.sexo,
    nacimiento: text(form.nacimiento),
    EDSS: form.EDSS ?? undefined,
    email: text(form.email),
    telefono: text(form.telefono),
    otros_sintomas: text(form.otros_sintomas),
    username: text(form.username),
    password: form.password === '' ? undefined : form.password,
  }) satisfies Partial<Record<keyof UpdatePatientRequest, unknown>>;
}

/** Whole years between a birth date (ISO) and `today`. */
export function ageOn(birthIso: string, today: Date = new Date()): number {
  const birth = new Date(birthIso);
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}
