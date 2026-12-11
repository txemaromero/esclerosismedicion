import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES, type ApiErrorBody, type ApiErrorCode } from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';

export interface IssueDetail {
  path: string;
  code: string;
}

/** Any failed API call, normalised: a code, its Spanish text and validation details. */
export interface ApiFailure {
  status: number;
  code: ApiErrorCode;
  message: string;
  details: IssueDetail[];
}

function isApiErrorBody(body: unknown): body is ApiErrorBody {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const { error } = body;
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (API_ERROR_CODES as readonly unknown[]).includes(error.code)
  );
}

/**
 * Maps anything thrown by HttpClient to an ApiFailure. Network errors (status 0), gateway errors
 * and non-JSON answers become SERVICE_UNAVAILABLE / INTERNAL_ERROR.
 */
export function toApiFailure(error: unknown): ApiFailure {
  if (error instanceof HttpErrorResponse) {
    if (isApiErrorBody(error.error)) {
      const { code, details } = error.error.error;
      return { status: error.status, code, message: ES.apiErrors[code], details: details ?? [] };
    }
    const code: ApiErrorCode =
      error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504
        ? 'SERVICE_UNAVAILABLE'
        : 'INTERNAL_ERROR';
    return { status: error.status, code, message: ES.apiErrors[code], details: [] };
  }
  return { status: 0, code: 'INTERNAL_ERROR', message: ES.apiErrors.INTERNAL_ERROR, details: [] };
}

/** Spanish text for a validation issue code. */
export function validationMessage(code: string): string {
  return ES.validation[code] ?? ES.validationFallback;
}

/** Distinct texts for a list of issues, in order. */
export function issueMessages(issues: readonly IssueDetail[]): string[] {
  return [...new Set(issues.map((issue) => validationMessage(issue.code)))];
}
