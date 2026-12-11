import { describe, expect, it } from 'vitest';
import { type z } from 'zod';
import { TEST_TYPES } from '../constants.js';
import { seededRng } from '../random.js';
import { computeTestRecordFields } from '../scoring/records.js';
import {
  PLACEHOLDER_JPEG_BASE64,
  simulateBvmtSubmission,
  simulateClntSubmission,
  simulateCowatSubmission,
  simulateJloSubmission,
  simulatePasatSubmission,
  simulateSdmtSubmission,
  simulateSubmission,
} from '../testing/simulate.js';
import {
  changePasswordRequestSchema,
  changeUsernameRequestSchema,
  isRecoveryCode,
  isTotpCode,
  loginRequestSchema,
  mfaConfirmRequestSchema,
  mfaEnableRequestSchema,
  mfaLoginRequestSchema,
  mfaSetupRequestSchema,
  passwordResetConfirmSchema,
  passwordResetLinkSchema,
  passwordResetRequestSchema,
} from './auth.js';
import { isMfaChallenge } from '../types/api.js';
import { newUsernameSchema, recordIdSchema } from './common.js';
import {
  createPatientRequestSchema,
  createProfessionalSchema,
  patientListQuerySchema,
  remindersRequestSchema,
  updatePatientRequestSchema,
} from './people.js';
import {
  bvmtCorrectionSchema,
  bvmtSubmissionSchema,
  clntSubmissionSchema,
  cowatSubmissionSchema,
  jloSubmissionSchema,
  pasatSubmissionSchema,
  sdmtSubmissionSchema,
  testSessionRequestSchema,
  testSubmissionSchemas,
} from './submissions.js';

/** Issue messages (our codes) of a failed parse. */
function codes(schema: z.ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('common fields', () => {
  it('recordIdSchema coerces route parameters and rejects non-positive values', () => {
    expect(recordIdSchema.parse('42')).toBe(42);
    expect(codes(recordIdSchema, '0')).toEqual(['ID_INVALID']);
    expect(codes(recordIdSchema, 'abc')).toContain('ID_INVALID');
    expect(codes(recordIdSchema, '1.5')).toEqual(['ID_INVALID']);
  });

  it.each([
    ['12', '12'],
    ['  Juan.Perez ', 'juan.perez'],
    ['begoña_75', 'begoña_75'],
  ])('newUsernameSchema accepts %s as %s', (input, expected) => {
    expect(newUsernameSchema.parse(input)).toBe(expected);
  });

  it.each(['ab', 'con espacio', 'x'.repeat(41), 'semi;colon'])(
    'newUsernameSchema rejects %s',
    (input) => {
      expect(codes(newUsernameSchema, input)).toEqual(['USERNAME_INVALID']);
    },
  );
});

describe('auth requests', () => {
  it('login normalizes the username and checks the user type', () => {
    expect(
      loginRequestSchema.parse({ userType: 'patient', username: ' Ana ', password: 'x' }),
    ).toEqual({ userType: 'patient', username: 'ana', password: 'x' });
    expect(codes(loginRequestSchema, { userType: 'admin', username: 'a', password: 'x' })).toEqual([
      'USER_TYPE_INVALID',
    ]);
    expect(codes(loginRequestSchema, { userType: 'patient', username: '', password: '' })).toEqual([
      'REQUIRED',
      'REQUIRED',
    ]);
  });

  it('change username requires the current credentials and a valid new username', () => {
    const body = { currentUsername: 'ana', currentPassword: 'Old#pass', newUsername: 'ana.g' };
    expect(changeUsernameRequestSchema.safeParse(body).success).toBe(true);
    expect(codes(changeUsernameRequestSchema, { ...body, newUsername: 'a b' })).toEqual([
      'USERNAME_INVALID',
    ]);
  });

  describe('change password', () => {
    const body = {
      currentUsername: 'ana',
      currentPassword: 'Old#pass',
      newPassword: 'Nueva#clave',
      newPasswordRepeat: 'Nueva#clave',
    };

    it('accepts a valid change', () => {
      expect(changePasswordRequestSchema.safeParse(body).success).toBe(true);
    });

    it('reports mismatching repetitions', () => {
      expect(
        codes(changePasswordRequestSchema, { ...body, newPasswordRepeat: 'Nueva#clavX' }),
      ).toEqual(['PASSWORDS_DO_NOT_MATCH']);
    });

    it('applies the password policy to the new password', () => {
      expect(
        codes(changePasswordRequestSchema, {
          ...body,
          newPassword: 'corta',
          newPasswordRepeat: 'corta',
        }),
      ).toEqual(['PASSWORD_TOO_SHORT', 'PASSWORD_NO_UPPERCASE', 'PASSWORD_NO_SYMBOL']);
    });

    it('rejects reusing the current password', () => {
      expect(
        codes(changePasswordRequestSchema, {
          ...body,
          newPassword: body.currentPassword,
          newPasswordRepeat: body.currentPassword,
        }),
      ).toEqual(['PASSWORD_UNCHANGED']);
    });
  });
});

describe('second factor (D-080)', () => {
  it('accepts app codes and recovery codes, ignoring spaces, hyphens and case', () => {
    expect(mfaConfirmRequestSchema.parse({ code: ' 123 456 ' })).toEqual({ code: '123456' });
    expect(mfaConfirmRequestSchema.parse({ code: 'abcde-fghjk' })).toEqual({ code: 'ABCDEFGHJK' });
    expect(isTotpCode('123456')).toBe(true);
    expect(isRecoveryCode('ABCDEFGHJK')).toBe(true);
  });

  it('rejects malformed codes and confusable recovery characters', () => {
    expect(codes(mfaConfirmRequestSchema, { code: '' })).toEqual(['REQUIRED']);
    expect(codes(mfaConfirmRequestSchema, { code: ' - ' })).toEqual(['REQUIRED']);
    expect(codes(mfaConfirmRequestSchema, {})).toEqual(['REQUIRED']);
    for (const code of ['12345', '1234567', '12a456', 'ABCDEFGHI0', 'ABCDEFGHJ', 'OBCDEFGHJK']) {
      expect(codes(mfaConfirmRequestSchema, { code })).toEqual(['MFA_CODE_INVALID']);
    }
  });

  it('only takes an app code to confirm a new set-up', () => {
    expect(mfaEnableRequestSchema.safeParse({ code: '000000' }).success).toBe(true);
    expect(codes(mfaEnableRequestSchema, { code: 'ABCDEFGHJK' })).toEqual(['MFA_CODE_INVALID']);
  });

  it('starts a set-up without a code, or with one to replace the current factor', () => {
    expect(mfaSetupRequestSchema.parse({})).toEqual({});
    expect(mfaSetupRequestSchema.parse({ code: '654321' })).toEqual({ code: '654321' });
    expect(codes(mfaSetupRequestSchema, { code: 'x' })).toEqual(['MFA_CODE_INVALID']);
  });

  it('second login step needs the challenge token and a code', () => {
    expect(mfaLoginRequestSchema.safeParse({ mfaToken: 'a.b.c', code: '123456' }).success).toBe(
      true,
    );
    expect(codes(mfaLoginRequestSchema, { mfaToken: '', code: '' })).toEqual([
      'REQUIRED',
      'REQUIRED',
    ]);
  });

  it('tells a challenge from a session', () => {
    expect(isMfaChallenge({ mfaRequired: true, mfaToken: 't', expiresIn: 300 })).toBe(true);
    expect(
      isMfaChallenge({
        accessToken: 't',
        expiresIn: 900,
        user: {
          role: 'patient',
          record_id: 1,
          username: 'u',
          nombre: 'N',
          apellidos: 'A',
          must_change_password: false,
          must_setup_mfa: false,
        },
      }),
    ).toBe(false);
  });
});

describe('password reset by email (D-087)', () => {
  const token = 'A'.repeat(42) + '_';

  it('asks for a link with the role and a normalized email', () => {
    expect(
      passwordResetRequestSchema.parse({ userType: 'patient', email: ' Ana@Example.TEST ' }),
    ).toEqual({ userType: 'patient', email: 'ana@example.test' });
    expect(codes(passwordResetRequestSchema, { userType: 'admin', email: 'nope' })).toEqual([
      'USER_TYPE_INVALID',
      'EMAIL_INVALID',
    ]);
  });

  it('takes only well-formed link tokens', () => {
    expect(passwordResetLinkSchema.parse({ token: ` ${token} ` })).toEqual({ token });
    for (const bad of [undefined, '', token.slice(1), `${token}A`, `${token.slice(1)}=`]) {
      expect(codes(passwordResetLinkSchema, { token: bad })).toEqual(['RESET_LINK_INVALID']);
    }
  });

  it('sets a new password that follows the policy, typed twice', () => {
    const body = { token, newPassword: 'Nueva#clave', newPasswordRepeat: 'Nueva#clave' };
    expect(passwordResetConfirmSchema.safeParse(body).success).toBe(true);
    expect(codes(passwordResetConfirmSchema, { ...body, newPasswordRepeat: 'Otra#clave' })).toEqual(
      ['PASSWORDS_DO_NOT_MATCH'],
    );
    expect(
      codes(passwordResetConfirmSchema, {
        ...body,
        newPassword: 'corta',
        newPasswordRepeat: 'corta',
      }),
    ).toEqual(['PASSWORD_TOO_SHORT', 'PASSWORD_NO_UPPERCASE', 'PASSWORD_NO_SYMBOL']);
  });
});

describe('patients and professionals', () => {
  const patient = {
    nombre: 'Paciente',
    apellidos: 'Ficticio Uno',
    sexo: 'Mujer',
    nacimiento: '1980-05-17',
    EDSS: 3.5,
    email: ' Paciente.Ficticio@Example.TEST ',
    telefono: '+34 600 000 000',
    otros_sintomas: 'Fatiga',
    password: 'Temporal#1',
  };

  it('accepts a complete patient and normalizes the email', () => {
    expect(createPatientRequestSchema.parse(patient).email).toBe('paciente.ficticio@example.test');
  });

  it('email, phone and notes are optional', () => {
    const { email: _e, telefono: _t, otros_sintomas: _o, ...required } = patient;
    expect(createPatientRequestSchema.safeParse(required).success).toBe(true);
  });

  it('reports missing required fields and invalid values with codes', () => {
    expect(codes(createPatientRequestSchema, { ...patient, nombre: '  ' })).toEqual(['REQUIRED']);
    expect(codes(createPatientRequestSchema, { ...patient, EDSS: 3.25 })).toEqual(['EDSS_INVALID']);
    expect(codes(createPatientRequestSchema, { ...patient, EDSS: 10.5 })).toEqual(['EDSS_INVALID']);
    expect(codes(createPatientRequestSchema, { ...patient, sexo: 'X' })).toEqual(['SEXO_INVALID']);
    expect(codes(createPatientRequestSchema, { ...patient, email: 'no-email' })).toEqual([
      'EMAIL_INVALID',
    ]);
    expect(codes(createPatientRequestSchema, { ...patient, telefono: 'abc' })).toEqual([
      'PHONE_INVALID',
    ]);
    expect(codes(createPatientRequestSchema, { ...patient, nacimiento: '2999-01-01' })).toEqual([
      'BIRTHDATE_OUT_OF_RANGE',
    ]);
    expect(codes(createPatientRequestSchema, { ...patient, nacimiento: '17/05/1980' })).toEqual([
      'DATE_INVALID',
    ]);
  });

  it('keeps phone numbers as strings with prefixes and leading zeros', () => {
    expect(
      createPatientRequestSchema.parse({ ...patient, telefono: '0034 600 000 000' }).telefono,
    ).toBe('0034 600 000 000');
  });

  it('rejects server-owned fields (no mass assignment)', () => {
    for (const field of ['record_id', 'medico', 'med_responsable', 'username', 'last_activity']) {
      expect(createPatientRequestSchema.safeParse({ ...patient, [field]: 1 }).success).toBe(false);
    }
    expect(updatePatientRequestSchema.safeParse({ medico: 2 }).success).toBe(false);
  });

  it('partial updates need at least one field and validate what is sent', () => {
    expect(codes(updatePatientRequestSchema, {})).toEqual(['NO_CHANGES']);
    expect(updatePatientRequestSchema.parse({ EDSS: 4.5 })).toEqual({ EDSS: 4.5 });
    expect(updatePatientRequestSchema.parse({ username: '15', password: 'Reset#123' })).toEqual({
      username: '15',
      password: 'Reset#123',
    });
    expect(codes(updatePatientRequestSchema, { password: 'weak' })).toContain('PASSWORD_TOO_SHORT');
  });

  it('the patient turns their reminders on or off (D-092)', () => {
    expect(remindersRequestSchema.parse({ recordatorios: true })).toEqual({ recordatorios: true });
    expect(codes(remindersRequestSchema, {})).toEqual(['REMINDERS_INVALID']);
    expect(codes(remindersRequestSchema, { recordatorios: false, email: 'x' })).toHaveLength(1);
  });

  it('reminders of a patient are on or off (D-090)', () => {
    expect(updatePatientRequestSchema.parse({ recordatorios: false })).toEqual({
      recordatorios: false,
    });
    expect(codes(updatePatientRequestSchema, { recordatorios: 'no' })).toEqual([
      'REMINDERS_INVALID',
    ]);
  });

  it('periodicity of the tests: days per type, 0 to 3650 (D-089)', () => {
    expect(updatePatientRequestSchema.parse({ periodicidad: { sdmt: 90, pasat: 0 } })).toEqual({
      periodicidad: { sdmt: 90, pasat: 0 },
    });
    expect(updatePatientRequestSchema.parse({ periodicidad: {} })).toEqual({ periodicidad: {} });
    for (const days of [-1, 1.5, 3651, '90']) {
      expect(codes(updatePatientRequestSchema, { periodicidad: { sdmt: days } })).toEqual([
        'PERIOD_INVALID',
      ]);
    }
    expect(codes(updatePatientRequestSchema, { periodicidad: { tmt: 30 } }).length).toBe(1);
  });

  it('patient list query defaults to the active patients sorted by name', () => {
    expect(patientListQuerySchema.parse({})).toEqual({ sort: 'name', status: 'active' });
    expect(
      patientListQuerySchema.parse({ sort: 'activity', status: 'inactive', q: ' gar ' }),
    ).toEqual({ sort: 'activity', status: 'inactive', q: 'gar' });
    expect(codes(patientListQuerySchema, { sort: 'age' })).toEqual(['SORT_INVALID']);
    expect(codes(patientListQuerySchema, { status: 'deleted' })).toEqual(['STATUS_INVALID']);
  });

  it('professionals (CLI) need credentials and a name', () => {
    expect(
      createProfessionalSchema.safeParse({
        username: 'dra.ficticia',
        password: 'Segura#2026',
        nombre: 'Doctora',
        apellidos: 'Ficticia',
      }).success,
    ).toBe(true);
    expect(createProfessionalSchema.safeParse({ username: 'x' }).success).toBe(false);
  });
});

describe('test submissions', () => {
  const rng = () => seededRng(21);

  it.each(TEST_TYPES)('accepts a simulated %s submission and computes its record', (type) => {
    const submission = simulateSubmission(type, rng());
    const parsed = testSubmissionSchemas[type].safeParse(submission);
    expect(parsed.success).toBe(true);
  });

  it.each(TEST_TYPES)('rejects client-computed totals injected in a %s submission', (type) => {
    const tampered = { ...simulateSubmission(type, rng()), total_result: 999, result: 999 };
    expect(testSubmissionSchemas[type].safeParse(tampered).success).toBe(false);
  });

  it('PASAT: counts and answer/time consistency', () => {
    const valid = simulatePasatSubmission(rng());
    expect(codes(pasatSubmissionSchema, { ...valid, stimuli: valid.stimuli.slice(1) })).toEqual([
      'WRONG_LENGTH',
    ]);
    const answers = [...valid.answers];
    const responseMs = answers.map(() => null);
    answers[0] = 3;
    expect(codes(pasatSubmissionSchema, { ...valid, answers, responseMs })).toEqual([
      'PASAT_ANSWER_TIME_MISMATCH',
    ]);
    expect(
      codes(pasatSubmissionSchema, { ...valid, answers: valid.answers.map(() => 19) }),
    ).toContain('OUT_OF_RANGE');
  });

  it('SDMT: key must be a permutation, items in the key, times ordered', () => {
    const valid = simulateSdmtSubmission(rng());
    const badKey = valid.symbolNumberMap.map((pair) => ({ ...pair, number: 1 }));
    expect(codes(sdmtSubmissionSchema, { ...valid, symbolNumberMap: badKey })).toEqual([
      'SDMT_INVALID_KEY',
    ]);
    expect(
      codes(sdmtSubmissionSchema, {
        ...valid,
        items: valid.items.map((item, i) => (i === 3 ? 'zzz' : item)),
      }),
    ).toEqual(['SDMT_UNKNOWN_SYMBOL']);
    const unordered = [...valid.answers].reverse();
    expect(codes(sdmtSubmissionSchema, { ...valid, answers: unordered })).toEqual([
      'SDMT_TIMES_NOT_ORDERED',
    ]);
  });

  it('CLNT-II: all 40 manifest images exactly once', () => {
    const valid = simulateClntSubmission(rng());
    expect(codes(clntSubmissionSchema, { responses: valid.responses.slice(1) })).toEqual([
      'WRONG_LENGTH',
    ]);
    const duplicated = valid.responses.map((r, i) =>
      i === 1 ? { ...r, imageId: valid.responses[0]!.imageId } : r,
    );
    expect(codes(clntSubmissionSchema, { responses: duplicated })).toEqual([
      'CLNT_DUPLICATE_IMAGE',
    ]);
    const unknown = valid.responses.map((r, i) => (i === 1 ? { ...r, imageId: 'prueba-casa' } : r));
    expect(codes(clntSubmissionSchema, { responses: unknown })).toEqual(['CLNT_UNKNOWN_IMAGE']);
    const tooSlow = valid.responses.map((r, i) => (i === 0 ? { ...r, seconds: 61 } : r));
    expect(codes(clntSubmissionSchema, { responses: tooSlow })).toEqual(['OUT_OF_RANGE']);
  });

  it('COWAT: the order must be a permutation of the three categories', () => {
    const valid = simulateCowatSubmission(rng());
    expect(
      codes(cowatSubmissionSchema, {
        ...valid,
        categoryOrder: ['animales', 'animales', 'palabrasP'],
      }),
    ).toEqual(['COWAT_INVALID_ORDER']);
    expect(codes(cowatSubmissionSchema, { ...valid, categoryOrder: ['palabrasD'] })).toContain(
      'COWAT_INVALID_ORDER',
    );
  });

  it('BVMT-R: six distinct figures and two base64 JPEG images', () => {
    const valid = simulateBvmtSubmission(rng());
    const png = { contentType: 'image/jpeg', data: 'iVBORw0KGgo=' };
    expect(codes(bvmtSubmissionSchema, { ...valid, grid_image: png })).toEqual(['IMAGE_NOT_JPEG']);
    expect(
      codes(bvmtSubmissionSchema, {
        ...valid,
        result_image: { contentType: 'image/png', data: PLACEHOLDER_JPEG_BASE64 },
      }),
    ).toEqual(['IMAGE_NOT_JPEG']);
    expect(
      codes(bvmtSubmissionSchema, {
        ...valid,
        result_image: { contentType: 'image/jpeg', data: '/9j/***' },
      }),
    ).toEqual(['IMAGE_INVALID']);
    expect(
      codes(bvmtSubmissionSchema, {
        ...valid,
        result_image: { contentType: 'image/jpeg', data: `/9j/${'A'.repeat(1_000_000)}` },
      }),
    ).toEqual(['IMAGE_TOO_LARGE']);
    expect(codes(bvmtSubmissionSchema, { ...valid, figureIds: Array(6).fill('fig-1') })).toEqual([
      'BVMT_DUPLICATE_FIGURE',
    ]);
  });

  it('BVMT-R correction: four counts adding up to 6', () => {
    expect(
      bvmtCorrectionSchema.safeParse({
        correct: 3,
        correct_badPlaced: 1,
        similar_correctPlaced: 1,
        errors: 1,
      }).success,
    ).toBe(true);
    expect(
      codes(bvmtCorrectionSchema, {
        correct: 3,
        correct_badPlaced: 1,
        similar_correctPlaced: 1,
        errors: 0,
      }),
    ).toEqual(['BVMT_SUM_MUST_BE_6']);
    expect(
      codes(bvmtCorrectionSchema, {
        correct: 7,
        correct_badPlaced: 0,
        similar_correctPlaced: 0,
        errors: -1,
      }),
    ).toEqual(['OUT_OF_RANGE', 'OUT_OF_RANGE']);
  });

  it('JLO: 30 items with two different lines 1–11', () => {
    const valid = simulateJloSubmission(rng());
    const sameLine = valid.items.map((item, i) =>
      i === 0 ? { ...item, selectedLines: [4, 4] } : item,
    );
    expect(codes(jloSubmissionSchema, { items: sameLine })).toEqual(['JLO_SAME_LINE_TWICE']);
    const outOfFan = valid.items.map((item, i) =>
      i === 0 ? { ...item, selectedLines: [0, 12] } : item,
    );
    expect(codes(jloSubmissionSchema, { items: outOfFan })).toEqual([
      'OUT_OF_RANGE',
      'OUT_OF_RANGE',
    ]);
    expect(codes(jloSubmissionSchema, { items: valid.items.slice(0, 29) })).toEqual([
      'WRONG_LENGTH',
    ]);
  });

  it('records keep the raw data needed for traceability', () => {
    const pasat = simulatePasatSubmission(rng());
    const pasatFields = computeTestRecordFields.pasat(pasat);
    expect(pasatFields.stimuli).toEqual(pasat.stimuli);
    expect(pasatFields.answers).toEqual(pasat.answers);
    expect(pasatFields.times).toHaveLength(36);

    const sdmt = simulateSdmtSubmission(rng(), { answered: 10, accuracy: 1 });
    const sdmtFields = computeTestRecordFields.sdmt(sdmt);
    expect(sdmtFields.total_result).toBe(10);
    expect(sdmtFields.answers).toEqual(sdmt.answers.map((a) => a.value));
    expect(sdmtFields.items).toHaveLength(110);

    const bvmtFields = computeTestRecordFields.bvmt(simulateBvmtSubmission(rng()));
    expect(bvmtFields).toMatchObject({ corrected: false, result: null, corrected_by: null });
  });
});

describe('test session request (D-085)', () => {
  it('takes one of the six tests', () => {
    expect(testSessionRequestSchema.parse({ type: 'jlo' })).toEqual({ type: 'jlo' });
    expect(codes(testSessionRequestSchema, { type: 'dkefs' })).toEqual(['TEST_TYPE_INVALID']);
  });
});
