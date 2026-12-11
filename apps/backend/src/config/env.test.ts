import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const ACCESS = 'a'.repeat(32);
const REFRESH = 'b'.repeat(32);
const MFA_KEY = 'c'.repeat(32);

const minimal = {
  MONGO_URI: 'mongodb://127.0.0.1:27017/esclerosismedicion',
  JWT_ACCESS_SECRET: ACCESS,
  JWT_REFRESH_SECRET: REFRESH,
  MFA_ENCRYPTION_KEY: MFA_KEY,
};

describe('loadEnv', () => {
  it('applies defaults for optional settings', () => {
    const env = loadEnv(minimal);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 30000,
      JWT_ACCESS_TTL: '15m',
      JWT_REFRESH_TTL: '7d',
      SESSION_MAX_AGE: '30d',
      BCRYPT_COST: 12,
      CORS_ORIGINS: [],
      BODY_LIMIT: '2mb',
      AUDIT_LOG_RETENTION_DAYS: 730,
      TEST_PERIOD_DAYS: 365,
    });
    expect(loadEnv({ ...minimal, TEST_PERIOD_DAYS: '0' }).TEST_PERIOD_DAYS).toBe(0);
    expect(loadEnv({ ...minimal, AUDIT_LOG_RETENTION_DAYS: '0' }).AUDIT_LOG_RETENTION_DAYS).toBe(0);
    expect(() => loadEnv({ ...minimal, AUDIT_LOG_RETENTION_DAYS: '-1' })).toThrow(
      /AUDIT_LOG_RETENTION_DAYS/,
    );
  });

  it('sends no emails unless a mail server is configured (D-087)', () => {
    expect(loadEnv(minimal)).toMatchObject({
      SMTP_HOST: '',
      SMTP_PORT: 587,
      SMTP_SECURE: false,
      SMTP_REQUIRE_TLS: true,
      APP_PUBLIC_URL: '',
      TEST_REMINDERS: false,
    });
    expect(loadEnv({ ...minimal, TEST_REMINDERS: 'true' }).TEST_REMINDERS).toBe(true);
    const mail = {
      ...minimal,
      SMTP_HOST: 'smtp.example.test',
      SMTP_SECURE: 'true',
      SMTP_PORT: '465',
      MAIL_FROM: 'Hospital Ficticio <no-responder@example.test>',
      APP_PUBLIC_URL: 'https://em.example.test/',
    };
    expect(loadEnv(mail)).toMatchObject({
      SMTP_SECURE: true,
      SMTP_PORT: 465,
      APP_PUBLIC_URL: 'https://em.example.test',
    });
    expect(() => loadEnv({ ...mail, APP_PUBLIC_URL: '' })).toThrow(/APP_PUBLIC_URL: Required/);
    expect(() => loadEnv({ ...mail, MAIL_FROM: 'Hospital' })).toThrow(/MAIL_FROM/);
    expect(() => loadEnv({ ...mail, SMTP_USER: 'relay' })).toThrow(/SMTP_PASSWORD/);
    expect(() => loadEnv({ ...mail, SMTP_SECURE: 'maybe' })).toThrow(/SMTP_SECURE/);
    expect(() => loadEnv({ ...minimal, APP_PUBLIC_URL: 'ftp://x.test' })).toThrow(/APP_PUBLIC_URL/);
    expect(() =>
      loadEnv({ ...mail, NODE_ENV: 'production', APP_PUBLIC_URL: 'http://em.example.test' }),
    ).toThrow(/APP_PUBLIC_URL: Must be https/);
  });

  it('parses a comma-separated CORS whitelist', () => {
    const env = loadEnv({
      ...minimal,
      CORS_ORIGINS: 'https://app.example.test, http://localhost:4200',
    });
    expect(env.CORS_ORIGINS).toEqual(['https://app.example.test', 'http://localhost:4200']);
  });

  it('rejects a bcrypt cost below 12 outside tests', () => {
    expect(() => loadEnv({ ...minimal, BCRYPT_COST: '10' })).toThrow(/BCRYPT_COST/);
    expect(() => loadEnv({ ...minimal, NODE_ENV: 'production', BCRYPT_COST: '11' })).toThrow(
      /BCRYPT_COST/,
    );
    expect(loadEnv({ ...minimal, NODE_ENV: 'test', BCRYPT_COST: '4' }).BCRYPT_COST).toBe(4);
  });

  it('rejects identical access and refresh secrets', () => {
    expect(() => loadEnv({ ...minimal, JWT_REFRESH_SECRET: ACCESS })).toThrow(/must differ/);
  });

  it('requires its own key for the second-factor secrets (D-081)', () => {
    const { MFA_ENCRYPTION_KEY: _key, ...withoutKey } = minimal;
    expect(() => loadEnv(withoutKey)).toThrow(/MFA_ENCRYPTION_KEY/);
    expect(() => loadEnv({ ...minimal, MFA_ENCRYPTION_KEY: 'short' })).toThrow(
      /MFA_ENCRYPTION_KEY/,
    );
    expect(() => loadEnv({ ...minimal, MFA_ENCRYPTION_KEY: REFRESH })).toThrow(
      /MFA_ENCRYPTION_KEY must differ/,
    );
  });

  it('never echoes secret values in the error message', () => {
    const shortSecret = 'too-short-secret';
    let message = '';
    try {
      loadEnv({ ...minimal, JWT_ACCESS_SECRET: shortSecret });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/JWT_ACCESS_SECRET/);
    expect(message).not.toContain(shortSecret);
  });

  it('rejects a missing MongoDB URI', () => {
    const { MONGO_URI: _uri, ...withoutUri } = minimal;
    expect(() => loadEnv(withoutUri)).toThrow(/MONGO_URI/);
  });
});
