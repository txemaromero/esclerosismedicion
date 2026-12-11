import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES, PASSWORD_ISSUES } from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { issueMessages, toApiFailure, validationMessage } from './api-error';

const httpError = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('toApiFailure', () => {
  it('reads the API error body and uses the Spanish literal for its code', () => {
    const failure = toApiFailure(
      httpError(409, { error: { code: 'USERNAME_TAKEN', message: 'server text' } }),
    );
    expect(failure).toEqual({
      status: 409,
      code: 'USERNAME_TAKEN',
      message: ES.apiErrors.USERNAME_TAKEN,
      details: [],
    });
  });

  it('keeps validation details', () => {
    const details = [{ path: 'newPassword', code: 'PASSWORD_NO_SYMBOL' }];
    const failure = toApiFailure(
      httpError(400, { error: { code: 'VALIDATION_ERROR', message: 'x', details } }),
    );
    expect(failure.details).toEqual(details);
  });

  it.each([0, 502, 503, 504])(
    'treats status %i without an API body as server unavailable',
    (status) => {
      expect(toApiFailure(httpError(status, null)).code).toBe('SERVICE_UNAVAILABLE');
    },
  );

  it('treats unknown bodies and non-HTTP errors as internal errors', () => {
    expect(toApiFailure(httpError(500, '<html>')).code).toBe('INTERNAL_ERROR');
    expect(toApiFailure(httpError(400, { error: { code: 'WHATEVER' } })).code).toBe(
      'INTERNAL_ERROR',
    );
    expect(toApiFailure(new Error('boom')).code).toBe('INTERNAL_ERROR');
  });
});

describe('literals', () => {
  it('translate every API error code', () => {
    for (const code of API_ERROR_CODES) expect(ES.apiErrors[code]).toBeTruthy();
  });

  it('translate every password policy issue', () => {
    for (const code of PASSWORD_ISSUES) expect(ES.validation[code]).toBeTruthy();
  });

  it('fall back to a generic text for unknown validation codes', () => {
    expect(validationMessage('SOMETHING_NEW')).toBe(ES.validationFallback);
  });

  it('issueMessages removes duplicate texts', () => {
    expect(
      issueMessages([
        { path: 'a', code: 'REQUIRED' },
        { path: 'b', code: 'REQUIRED' },
        { path: 'c', code: 'EMAIL_INVALID' },
      ]),
    ).toEqual([ES.validation['REQUIRED'], ES.validation['EMAIL_INVALID']]);
  });
});
