import {
  bvmtCorrectionSchema,
  createPatientRequestSchema,
  isTestType,
  patientListQuerySchema,
  type PatientSummaryResponse,
  recordIdSchema,
  remindersRequestSchema,
  testSessionRequestSchema,
  type TestType,
  updatePatientRequestSchema,
} from '@esclerosismedicion/shared';
import { type Request, type RequestHandler } from 'express';
import { AppError, parseOrThrow } from '../errors.js';
import { clientIp, getAuth, param } from '../http/context.js';
import { getOwnedPatient } from '../middleware/owns-patient.js';
import { toPatientDto, toPatientExport } from '../services/dto.js';
import { type AuditService } from '../services/audit.service.js';
import { type PasswordResetService } from '../services/password-reset.service.js';
import { type PatientService } from '../services/people.service.js';
import { type TestService } from '../services/test.service.js';

/** `:type` must be one of the six tests; anything else is a 404 like an unknown route. */
export function testTypeParam(req: Request): TestType {
  const type = param(req, 'type');
  if (!isTestType(type)) throw new AppError('NOT_FOUND');
  return type;
}

/** `esclerosismedicion-paciente-12-2026-12-10.json` */
export function patientExportFileName(recordId: number, date: Date): string {
  return `esclerosismedicion-paciente-${String(recordId)}-${date.toISOString().slice(0, 10)}.json`;
}

/** Endpoints of the professional role. Routes guarantee role and patient ownership. */
export class PatientsController {
  constructor(
    private readonly patients: PatientService,
    private readonly tests: TestService,
    private readonly audit: AuditService,
    private readonly passwordReset: PasswordResetService,
    /** The hospital sends test reminders (D-090). */
    private readonly remindersEnabled = false,
  ) {}

  private log(
    req: Request,
    professionalId: number,
    action:
      | 'patient_list_viewed'
      | 'patient_created'
      | 'patient_viewed'
      | 'patient_updated'
      | 'patient_credentials_reset'
      | 'patient_exported'
      | 'patient_deactivated'
      | 'patient_reactivated'
      | 'results_viewed'
      | 'bvmt_corrected',
    target?: { type: string; recordId: number },
  ): Promise<void> {
    return this.audit.record({
      actorType: 'professional',
      actorRecordId: professionalId,
      action,
      targetType: target?.type ?? null,
      targetRecordId: target?.recordId ?? null,
      ip: clientIp(req),
    });
  }

  list: RequestHandler = async (req, res) => {
    const professionalId = getAuth(res).recordId;
    const query = parseOrThrow(patientListQuerySchema, req.query);
    const patients = await this.patients.list(professionalId, query);
    await this.log(req, professionalId, 'patient_list_viewed');
    res.json(patients);
  };

  create: RequestHandler = async (req, res) => {
    const professionalId = getAuth(res).recordId;
    const created = await this.patients.create(
      professionalId,
      parseOrThrow(createPatientRequestSchema, req.body),
    );
    await this.log(req, professionalId, 'patient_created', {
      type: 'patient',
      recordId: created.patient.record_id,
    });
    res.status(201).json(created);
  };

  get: RequestHandler = async (req, res) => {
    const patient = getOwnedPatient(res);
    await this.log(req, getAuth(res).recordId, 'patient_viewed', {
      type: 'patient',
      recordId: patient.record_id,
    });
    res.json(toPatientDto(patient));
  };

  update: RequestHandler = async (req, res) => {
    const professionalId = getAuth(res).recordId;
    const recordId = getOwnedPatient(res).record_id;
    const body = parseOrThrow(updatePatientRequestSchema, req.body);
    const { patient, credentialsReset } = await this.patients.update(
      professionalId,
      recordId,
      body,
    );
    const target = { type: 'patient', recordId };
    await this.log(req, professionalId, 'patient_updated', target);
    if (credentialsReset) await this.log(req, professionalId, 'patient_credentials_reset', target);
    if (body.password !== undefined) this.passwordReset.notifyPasswordChanged('patient', recordId);
    res.json(patient);
  };

  /** Discharge from follow-up (D-088); audited only when the state changes. */
  deactivate: RequestHandler = async (req, res) => {
    const professionalId = getAuth(res).recordId;
    const recordId = getOwnedPatient(res).record_id;
    const { patient, changed } = await this.patients.deactivate(professionalId, recordId);
    if (changed) {
      await this.log(req, professionalId, 'patient_deactivated', { type: 'patient', recordId });
    }
    res.json(patient);
  };

  reactivate: RequestHandler = async (req, res) => {
    const professionalId = getAuth(res).recordId;
    const recordId = getOwnedPatient(res).record_id;
    const { patient, changed } = await this.patients.reactivate(professionalId, recordId);
    if (changed) {
      await this.log(req, professionalId, 'patient_reactivated', { type: 'patient', recordId });
    }
    res.json(patient);
  };

  /**
   * Everything stored about the patient as a JSON download, for the patient's rights of access
   * and portability (D-084). Audited like any other access to the record.
   */
  exportData: RequestHandler = async (req, res) => {
    const patient = getOwnedPatient(res);
    const now = new Date();
    const body = toPatientExport(patient, await this.tests.exportAll(patient.record_id), now);
    await this.log(req, getAuth(res).recordId, 'patient_exported', {
      type: 'patient',
      recordId: patient.record_id,
    });
    res.attachment(patientExportFileName(patient.record_id, now));
    res.json(body);
  };

  summary: RequestHandler = async (_req, res) => {
    const recordId = getOwnedPatient(res).record_id;
    const [summary, periodicity] = await Promise.all([
      this.patients.summary(recordId),
      this.tests.periodicity(recordId),
    ]);
    const body: PatientSummaryResponse = {
      ...summary,
      disponibilidad: periodicity,
      recordatorios_hospital: this.remindersEnabled,
    };
    res.json(body);
  };

  listTests: RequestHandler = async (req, res) => {
    const type = testTypeParam(req);
    const recordId = getOwnedPatient(res).record_id;
    const tests = await this.tests.list(recordId, type);
    await this.log(req, getAuth(res).recordId, 'results_viewed', {
      type: `test:${type}`,
      recordId,
    });
    res.json(tests);
  };

  correctBvmt: RequestHandler = async (req, res) => {
    const professionalId = getAuth(res).recordId;
    const recordId = getOwnedPatient(res).record_id;
    const testId = parseOrThrow(recordIdSchema, param(req, 'testId'));
    const corrected = await this.tests.correctBvmt(
      professionalId,
      recordId,
      testId,
      parseOrThrow(bvmtCorrectionSchema, req.body),
    );
    await this.log(req, professionalId, 'bvmt_corrected', { type: 'test:bvmt', recordId });
    res.json(corrected);
  };
}

/** Endpoints of the patient role: always about the authenticated patient. */
export class PatientSelfController {
  constructor(
    private readonly tests: TestService,
    private readonly audit: AuditService,
    private readonly patients: PatientService,
  ) {}

  /** Their own email reminders, from the profile (D-092). */
  changeReminders: RequestHandler = async (req, res) => {
    const { recordId } = getAuth(res);
    const { recordatorios } = parseOrThrow(remindersRequestSchema, req.body);
    await this.patients.setReminders(recordId, recordatorios);
    await this.audit.record({
      actorType: 'patient',
      actorRecordId: recordId,
      action: 'reminders_changed',
      targetType: 'patient',
      targetRecordId: recordId,
      ip: clientIp(req),
    });
    res.status(204).end();
  };

  /** Starts a real test: the seed of its stimuli (D-085). */
  startSession: RequestHandler = async (req, res) => {
    const { type } = parseOrThrow(testSessionRequestSchema, req.body);
    res.status(201).json(await this.tests.startSession(getAuth(res).recordId, type));
  };

  /** Saves the result of a test session; a repeated request gets the same result (200). */
  submitSession: RequestHandler = async (req, res) => {
    const recordId = getAuth(res).recordId;
    const { entry, created } = await this.tests.submitSession(
      recordId,
      param(req, 'sessionId'),
      req.body,
    );
    if (created) {
      await this.audit.record({
        actorType: 'patient',
        actorRecordId: recordId,
        action: 'test_submitted',
        targetType: `test:${entry.type}`,
        targetRecordId: recordId,
        ip: clientIp(req),
      });
    }
    res.status(created ? 201 : 200).json(entry);
  };

  results: RequestHandler = async (_req, res) => {
    res.json(await this.tests.patientResults(getAuth(res).recordId));
  };

  /** Which real tests can be started now (periodicity, D-086). */
  availability: RequestHandler = async (_req, res) => {
    res.json(await this.tests.availability(getAuth(res).recordId));
  };
}
