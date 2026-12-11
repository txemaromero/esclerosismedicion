import {
  type CreatePatientRequest,
  type CreatePatientResponse,
  type CreateProfessionalRequest,
  generatePassword,
  normalizeText,
  type PatientDto,
  type PatientListItem,
  type PatientListQuery,
  type PatientSummaryResponse,
  type ProfessionalDto,
  TEST_TYPES,
  type TestType,
  type UpdatePatientRequest,
} from '@esclerosismedicion/shared';
import { AppError } from '../errors.js';
import { Patient, type PatientDoc, Professional } from '../models/people.model.js';
import { Bvmt, TEST_MODELS } from '../models/tests.model.js';
import { assertUsernameAllowed } from './auth.service.js';
import { COUNTERS, isDuplicateKeyError, nextSequence } from './counter.service.js';
import { toPatientDto, toProfessionalDto } from './dto.js';
import { type PasswordService } from './password.service.js';
import { discardResetLinks } from './password-reset.service.js';
import { type TokenService } from './token.service.js';

/** `YYYY-MM-DD` → Date at UTC midnight. */
const calendarDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

const fullName = (person: { nombre: string; apellidos: string }): string =>
  `${person.nombre} ${person.apellidos}`;

const byName = (a: PatientListItem, b: PatientListItem): number =>
  fullName(a).localeCompare(fullName(b), 'es', { sensitivity: 'base' });

/**
 * Everything a professional does with patients. Every query is scoped with
 * `medico: professionalId`: a patient of another professional is
 * indistinguishable from a non-existent one (404).
 */
export class PatientService {
  constructor(
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
  ) {}

  async list(professionalId: number, query: PatientListQuery): Promise<PatientListItem[]> {
    // `null` also matches records from before D-088, which have no `fecha_baja`.
    const fechaBaja = query.status === 'active' ? null : { $ne: null };
    const patients = await Patient.find({ medico: professionalId, fecha_baja: fechaBaja })
      .select({ _id: 0, record_id: 1, nombre: 1, apellidos: 1, last_activity: 1, fecha_baja: 1 })
      .lean();
    const pending = new Set(
      await Bvmt.distinct('record_id', {
        record_id: { $in: patients.map((patient) => patient.record_id) },
        corrected: false,
      }),
    );

    // Accent- and case-insensitive search: every word must appear in name, surnames or ID.
    const words = query.q ? normalizeText(query.q).split(' ').filter(Boolean) : [];
    const items: PatientListItem[] = patients
      .filter((patient) => {
        const haystack = normalizeText(`${fullName(patient)} ${patient.record_id}`);
        return words.every((word) => haystack.includes(word));
      })
      .map((patient) => ({
        record_id: patient.record_id,
        nombre: patient.nombre,
        apellidos: patient.apellidos,
        last_activity: patient.last_activity ? patient.last_activity.toISOString() : null,
        bvmt_pendiente: pending.has(patient.record_id),
        fecha_baja: patient.fecha_baja ? patient.fecha_baja.toISOString() : null,
      }));

    if (query.sort === 'activity') {
      // Most recent activity first; patients without tests last, by name.
      return items.sort(
        (a, b) => (b.last_activity ?? '').localeCompare(a.last_activity ?? '') || byName(a, b),
      );
    }
    return items.sort(byName);
  }

  async create(professionalId: number, body: CreatePatientRequest): Promise<CreatePatientResponse> {
    const professional = await Professional.findOne({ record_id: professionalId }).lean();
    if (!professional) throw new AppError('UNAUTHENTICATED');

    const recordId = await nextSequence(COUNTERS.patient);
    const username = String(recordId);
    const created = await Patient.create({
      record_id: recordId,
      username,
      password: await this.passwords.hash(body.password),
      fecha_app: new Date(),
      nombre: body.nombre,
      apellidos: body.apellidos,
      sexo: body.sexo,
      nacimiento: calendarDate(body.nacimiento),
      EDSS: body.EDSS,
      email: body.email ?? null,
      telefono: body.telefono ?? null,
      med_responsable: fullName(professional),
      medico: professionalId,
      otros_sintomas: body.otros_sintomas ?? null,
      last_activity: null,
      must_change_password: true,
      fecha_baja: null,
    });
    await Professional.updateOne({ record_id: professionalId }, { $inc: { num_patients: 1 } });

    const { password: _hash, ...patient } = created.toObject();
    return { patient: toPatientDto(patient), credentials: { username, password: body.password } };
  }

  async getOwned(professionalId: number, recordId: number): Promise<Omit<PatientDoc, 'password'>> {
    const patient = await Patient.findOne({ record_id: recordId, medico: professionalId }).lean();
    if (!patient) throw new AppError('NOT_FOUND');
    return patient;
  }

  /**
   * Partial update: only the fields sent change. A new username or password resets the
   * credentials: the patient must change the password, all their sessions end and the reset
   * links sent by email stop working.
   */
  async update(
    professionalId: number,
    recordId: number,
    body: UpdatePatientRequest,
  ): Promise<{ patient: PatientDto; credentialsReset: boolean }> {
    await this.getOwned(professionalId, recordId);
    const { nacimiento, password, username, ...rest } = body;
    const set: Record<string, unknown> = { ...rest };
    if (nacimiento !== undefined) set.nacimiento = calendarDate(nacimiento);
    if (username !== undefined) {
      assertUsernameAllowed('patient', recordId, username);
      set.username = username;
    }
    if (password !== undefined) set.password = await this.passwords.hash(password);
    const credentialsReset = username !== undefined || password !== undefined;
    if (credentialsReset) set.must_change_password = true;

    let updated: Omit<PatientDoc, 'password'> | null;
    try {
      updated = await Patient.findOneAndUpdate(
        { record_id: recordId, medico: professionalId },
        { $set: set },
        { returnDocument: 'after', runValidators: true },
      ).lean();
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError('USERNAME_TAKEN');
      throw error;
    }
    if (!updated) throw new AppError('NOT_FOUND');
    if (credentialsReset) {
      await this.tokens.revokeAllSessions('patient', recordId);
      await discardResetLinks('patient', recordId);
    }
    return { patient: toPatientDto(updated), credentialsReset };
  }

  /**
   * Discharges a patient from follow-up (D-088): they can no longer log in, their sessions and
   * reset links end, and every record and test stays. `changed` is false if already discharged.
   */
  async deactivate(
    professionalId: number,
    recordId: number,
  ): Promise<{ patient: PatientDto; changed: boolean }> {
    const discharged = await Patient.findOneAndUpdate(
      { record_id: recordId, medico: professionalId, fecha_baja: null },
      { $set: { fecha_baja: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!discharged)
      return {
        patient: toPatientDto(await this.getOwned(professionalId, recordId)),
        changed: false,
      };
    await this.tokens.revokeAllSessions('patient', recordId);
    await discardResetLinks('patient', recordId);
    return { patient: toPatientDto(discharged), changed: true };
  }

  /** Back to follow-up, with the same credentials. */
  async reactivate(
    professionalId: number,
    recordId: number,
  ): Promise<{ patient: PatientDto; changed: boolean }> {
    const active = await Patient.findOneAndUpdate(
      { record_id: recordId, medico: professionalId, fecha_baja: { $ne: null } },
      { $set: { fecha_baja: null } },
      { returnDocument: 'after' },
    ).lean();
    return active
      ? { patient: toPatientDto(active), changed: true }
      : { patient: toPatientDto(await this.getOwned(professionalId, recordId)), changed: false };
  }

  /** The patient turns their own test reminders on or off (D-092). */
  async setReminders(recordId: number, on: boolean): Promise<void> {
    await Patient.updateOne({ record_id: recordId }, { $set: { recordatorios: on } });
  }

  /** Which test types have at least one test, and how many BVMT-R await correction. */
  /** The periodicity and the reminders are added by PatientsController.summary. */
  async summary(
    recordId: number,
  ): Promise<Omit<PatientSummaryResponse, 'disponibilidad' | 'recordatorios_hospital'>> {
    const [counts, pendingBvmt] = await Promise.all([
      Promise.all(
        TEST_TYPES.map((type) => TEST_MODELS[type].countDocuments({ record_id: recordId })),
      ),
      Bvmt.countDocuments({ record_id: recordId, corrected: false }),
    ]);
    const countByType = Object.fromEntries(
      TEST_TYPES.map((type, i) => [type, counts[i] ?? 0]),
    ) as Record<TestType, number>;
    return {
      record_id: recordId,
      tipos_realizados: TEST_TYPES.filter((type) => countByType[type] > 0),
      num_tests: countByType,
      bvmt_pendientes: pendingBvmt,
    };
  }
}

/**
 * Professionals are created only by technical support (CLI script), never through the API.
 * They must change the password on first login unless `mustChangePassword` is false (seed data).
 */
export async function createProfessional(
  body: CreateProfessionalRequest,
  passwords: PasswordService,
  { mustChangePassword = true }: { mustChangePassword?: boolean } = {},
): Promise<ProfessionalDto> {
  assertUsernameAllowed('professional', 0, body.username);
  const recordId = await nextSequence(COUNTERS.professional);
  try {
    const created = await Professional.create({
      record_id: recordId,
      username: body.username,
      password: await passwords.hash(body.password),
      nombre: body.nombre,
      apellidos: body.apellidos,
      sexo: body.sexo ?? null,
      nacimiento: body.nacimiento ? calendarDate(body.nacimiento) : null,
      email: body.email ?? null,
      telefono: body.telefono ?? null,
      num_patients: 0,
      must_change_password: mustChangePassword,
    });
    const { password: _hash, ...professional } = created.toObject();
    return toProfessionalDto(professional, 0);
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new AppError('USERNAME_TAKEN');
    throw error;
  }
}

export interface ProfessionalPasswordReset {
  recordId: number;
  username: string;
  email: string | null;
  /** Temporary: they choose their own at the next login. */
  password: string;
}

/**
 * Technical support: a temporary password for a professional who forgot theirs and cannot use
 * the reset by email (no email in the record, no mail server). Their sessions and reset links
 * end; the second factor stays (D-087).
 */
export async function resetProfessionalPassword(
  username: string,
  passwords: PasswordService,
  tokens: TokenService,
): Promise<ProfessionalPasswordReset | null> {
  const password = generatePassword(12);
  const professional = await Professional.findOneAndUpdate(
    { username: username.trim().toLowerCase() },
    { $set: { password: await passwords.hash(password), must_change_password: true } },
    { projection: { record_id: 1, username: 1, email: 1 } },
  ).lean();
  if (!professional) return null;
  await tokens.revokeAllSessions('professional', professional.record_id);
  await discardResetLinks('professional', professional.record_id);
  return {
    recordId: professional.record_id,
    username: professional.username,
    email: professional.email,
    password,
  };
}
