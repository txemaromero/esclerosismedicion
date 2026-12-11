import { recordIdSchema } from '@esclerosismedicion/shared';
import { type RequestHandler, type Response } from 'express';
import { AppError, parseOrThrow } from '../errors.js';
import { getAuth, param } from '../http/context.js';
import { type PatientDoc } from '../models/people.model.js';
import { type PatientService } from '../services/people.service.js';

type OwnedPatient = Omit<PatientDoc, 'password'>;

/**
 * Loads `:recordId` only if that patient belongs to the authenticated professional
 * (`patient.medico === token.record_id`); otherwise 404, so other professionals' patients are
 * not even revealed to exist.
 */
export function ownsPatient(patients: PatientService): RequestHandler {
  return async (req, res, next) => {
    const recordId = parseOrThrow(recordIdSchema, param(req, 'recordId'));
    res.locals.patient = await patients.getOwned(getAuth(res).recordId, recordId);
    next();
  };
}

export function getOwnedPatient(res: Response): OwnedPatient {
  const patient: unknown = res.locals.patient;
  if (typeof patient !== 'object' || patient === null) throw new AppError('NOT_FOUND');
  return patient as OwnedPatient;
}
