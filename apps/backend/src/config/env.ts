import * as z from 'zod';

/** Durations accepted by the JWT layer, e.g. `15m`, `7d`. */
const duration = z.string().regex(/^\d+[smhd]$/, 'Expected a duration such as 15m or 7d');

const commaSeparatedOrigins = z
  .string()
  .default('')
  .transform((raw) =>
    raw
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  )
  .pipe(z.array(z.url({ protocol: /^https?$/ })));

const httpUrl = z.url({ protocol: /^https?$/ });

/** Empty, or an http(s) address without the trailing slash. */
const optionalBaseUrl = z
  .string()
  .trim()
  .default('')
  .refine((value) => value === '' || httpUrl.safeParse(value).success, 'Expected an http(s) URL')
  .transform((value) => value.replace(/\/+$/, ''));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /** 30000 is the port used by the original prototype. */
    PORT: z.coerce.number().int().min(1).max(65535).default(30000),
    MONGO_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'Expected a mongodb:// URI'),
    JWT_ACCESS_SECRET: z.string().min(32, 'Use at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'Use at least 32 characters'),
    /**
     * Encrypts the professionals' second-factor secrets in the database (AES-256-GCM, D-081).
     * Generate it with `openssl rand -hex 32`. Changing it disables every second factor: each
     * professional sets it up again (docs/DESPLIEGUE.md).
     */
    MFA_ENCRYPTION_KEY: z.string().min(32, 'Use at least 32 characters'),
    JWT_ACCESS_TTL: duration.default('15m'),
    JWT_REFRESH_TTL: duration.default('7d'),
    /**
     * Absolute session lifetime: refreshing extends a session by JWT_REFRESH_TTL, but never beyond
     * this age counted from the login (ASVS session management, D-070).
     */
    SESSION_MAX_AGE: duration.default('30d'),
    /** bcrypt work factor; the security rules require >= 12 (lower values only in tests). */
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
    /** Whitelist for CORS. Same-origin deployments (nginx proxying /api) can leave it empty. */
    CORS_ORIGINS: commaSeparatedOrigins,
    /** Number of reverse-proxy hops to trust for client IPs (rate limiting, audit). */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
    /** Max JSON body; BVMT-R images (two compressed JPEGs in base64) fit well within 2 MB. */
    BODY_LIMIT: z
      .string()
      .regex(/^\d+(kb|mb)$/)
      .default('2mb'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /**
     * Days `audit_logs` entries are kept before MongoDB deletes them (TTL index, D-071).
     * 0 keeps them forever. The project lead set 730 days.
     */
    AUDIT_LOG_RETENTION_DAYS: z.coerce.number().int().min(0).max(3650).default(730),
    /**
     * Minimum days between two real tests of the same type (periodicity, D-086); 0 = no limit.
     * A clinical decision: the project lead set 365 days. Trials are never limited.
     */
    TEST_PERIOD_DAYS: z.coerce.number().int().min(0).max(3650).default(365),
    /**
     * Public address of the web app, e.g. `https://em.hospital.example`: the links in the emails
     * point to it (D-087).
     */
    APP_PUBLIC_URL: optionalBaseUrl,
    /**
     * Mail server for the password reset links and the password change notices (D-087). Empty
     * (default): no emails, and the login screen only says whom to ask for help.
     */
    SMTP_HOST: z.string().trim().default(''),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    /** true: TLS from the start (usually port 465); false: STARTTLS (port 587). */
    SMTP_SECURE: z.stringbool().default(false),
    /**
     * Without SMTP_SECURE, refuse to send when the server does not offer STARTTLS: the links give
     * access to an account. Only for an internal relay that cannot do TLS may it be false.
     */
    SMTP_REQUIRE_TLS: z.stringbool().default(true),
    SMTP_USER: z.string().trim().default(''),
    SMTP_PASSWORD: z.string().default(''),
    /** Sender, e.g. `Hospital Ejemplo <no-responder@hospital.example>`. */
    MAIL_FROM: z.string().trim().default(''),
    /**
     * Email reminders to patients when a test they took is due again (D-090). Off by default;
     * they also need the mail server. The professional can turn them off for a patient.
     */
    TEST_REMINDERS: z.stringbool().default(false),
  })
  .superRefine((env, ctx) => {
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ',
        path: ['JWT_REFRESH_SECRET'],
      });
    }
    if ([env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET].includes(env.MFA_ENCRYPTION_KEY)) {
      ctx.addIssue({
        code: 'custom',
        message: 'MFA_ENCRYPTION_KEY must differ from the JWT secrets',
        path: ['MFA_ENCRYPTION_KEY'],
      });
    }
    if (env.SMTP_HOST) {
      if (!env.APP_PUBLIC_URL) {
        ctx.addIssue({
          code: 'custom',
          message: 'Required with SMTP_HOST: the links in the emails point to it',
          path: ['APP_PUBLIC_URL'],
        });
      }
      if (!/@[^@\s]+$/.test(env.MAIL_FROM.replace(/>$/, ''))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Required with SMTP_HOST: the sender address',
          path: ['MAIL_FROM'],
        });
      }
      if (env.SMTP_USER && !env.SMTP_PASSWORD) {
        ctx.addIssue({
          code: 'custom',
          message: 'Required with SMTP_USER',
          path: ['SMTP_PASSWORD'],
        });
      }
    }
    if (env.NODE_ENV === 'production' && env.APP_PUBLIC_URL.startsWith('http:')) {
      ctx.addIssue({
        code: 'custom',
        message: 'Must be https in production',
        path: ['APP_PUBLIC_URL'],
      });
    }
    if (env.NODE_ENV !== 'test' && env.BCRYPT_COST < 12) {
      ctx.addIssue({
        code: 'custom',
        message: 'Must be at least 12 outside tests',
        path: ['BCRYPT_COST'],
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Parses and validates the environment. Throws with the names of the invalid
 * variables only — values are never echoed, so secrets cannot leak into logs.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration — ${details}`);
  }
  return result.data;
}
