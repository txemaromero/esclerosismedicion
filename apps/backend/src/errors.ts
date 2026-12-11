import { type ApiErrorBody, type ApiErrorCode } from '@esclerosismedicion/shared';
import { type z } from 'zod';

/** Spanish messages returned to the UI for each error code. */
export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  VALIDATION_ERROR: 'Hay datos incorrectos o incompletos en el formulario.',
  INVALID_CREDENTIALS: 'Usuario o contraseña incorrectos.',
  UNAUTHENTICATED: 'Tu sesión no es válida. Vuelve a iniciar sesión.',
  TOKEN_EXPIRED: 'Tu sesión ha caducado.',
  FORBIDDEN: 'No tienes permiso para realizar esta acción.',
  NOT_FOUND: 'No se ha encontrado lo que buscas.',
  USERNAME_TAKEN: 'Ese nombre de usuario ya está en uso. Elige otro.',
  ALREADY_CORRECTED: 'Este test ya estaba corregido.',
  INVALID_MFA_CODE:
    'El código no es correcto o ya se ha usado. Espera al siguiente código de la aplicación.',
  MFA_CHALLENGE_EXPIRED:
    'Ha pasado demasiado tiempo. Vuelve a escribir tu usuario y tu contraseña.',
  MFA_SETUP_NOT_STARTED:
    'La configuración de la verificación en dos pasos ha caducado. Empieza de nuevo.',
  TEST_SESSION_EXPIRED:
    'Este test ya no se puede guardar porque ha pasado demasiado tiempo desde que empezó. Vuelve a hacerlo.',
  TEST_NOT_AVAILABLE:
    'Todavía no puedes repetir este test. En «Realizar tests» verás desde qué día estará disponible.',
  RESET_LINK_INVALID:
    'El enlace no es válido o ha caducado. Pide otro desde la pantalla de acceso.',
  PASSWORD_RESET_DISABLED:
    'La recuperación por email no está disponible. Pide ayuda a tu profesional sanitario o al soporte técnico.',
  ACCOUNT_DISABLED:
    'Tu cuenta está dada de baja. Si crees que es un error, habla con tu profesional sanitario.',
  TOO_MANY_REQUESTS: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.',
  PAYLOAD_TOO_LARGE: 'Los datos enviados son demasiado grandes.',
  SERVICE_UNAVAILABLE: 'El servidor no está disponible en este momento.',
  INTERNAL_ERROR: 'Se ha producido un error inesperado. Inténtalo de nuevo más tarde.',
};

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  VALIDATION_ERROR: 400,
  INVALID_CREDENTIALS: 401,
  UNAUTHENTICATED: 401,
  TOKEN_EXPIRED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  USERNAME_TAKEN: 409,
  ALREADY_CORRECTED: 409,
  INVALID_MFA_CODE: 401,
  MFA_CHALLENGE_EXPIRED: 401,
  MFA_SETUP_NOT_STARTED: 409,
  TEST_SESSION_EXPIRED: 409,
  TEST_NOT_AVAILABLE: 409,
  RESET_LINK_INVALID: 400,
  PASSWORD_RESET_DISABLED: 404,
  ACCOUNT_DISABLED: 403,
  TOO_MANY_REQUESTS: 429,
  PAYLOAD_TOO_LARGE: 413,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export type ErrorDetail = NonNullable<ApiErrorBody['error']['details']>[number];

/** Expected, user-facing error. Anything else becomes a 500 without details. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ApiErrorCode,
    readonly details?: ErrorDetail[],
  ) {
    super(code);
    this.name = 'AppError';
    this.status = STATUS_BY_CODE[code];
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: ERROR_MESSAGES[this.code],
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

const ISSUE_CODE = /^[A-Z][A-Z0-9_]+$/;

/**
 * Shared schemas put stable codes in issue messages. zod's built-in issues without a custom
 * message (unknown field, wrong type…) are mapped from zod's own code, e.g. UNRECOGNIZED_KEYS.
 */
function issueCode(issue: z.core.$ZodIssue): string {
  return ISSUE_CODE.test(issue.message) ? issue.message : issue.code.toUpperCase();
}

/** Parses with a shared zod schema; issues become a 400 with `{path, code}` details. */
export function parseOrThrow<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(
      'VALIDATION_ERROR',
      result.error.issues.map((issue) => ({ path: issue.path.join('.'), code: issueCode(issue) })),
    );
  }
  return result.data;
}
