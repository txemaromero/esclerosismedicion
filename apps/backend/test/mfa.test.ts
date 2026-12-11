import {
  type LoginResponse,
  type MeResponse,
  type MfaChallengeResponse,
  type MfaRecoveryCodesResponse,
  type MfaSetupResponse,
} from '@esclerosismedicion/shared';
import { type Express } from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Professional } from '../src/models/people.model.js';
import { type AuditAction, AuditLog } from '../src/models/system.model.js';
import { MFA_PENDING_TTL_MS, MfaKeyError, MfaService } from '../src/services/mfa.service.js';
import { TokenService } from '../src/services/token.service.js';
import { base32Decode, timeStep, totpCode } from '../src/services/totp.js';
import {
  bearer,
  buildApp,
  login,
  mfa,
  newActivePatient,
  newProfessional,
  nextTotp,
  type ProfessionalFixture,
  refreshCookieFrom,
  TEST_ENV,
  testClock,
  totpSecretOf,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

const errorBody = (body: unknown) =>
  (body as { error: { code: string; details?: { path: string; code: string }[] } }).error;

async function challengeFor(app: Express, pro: ProfessionalFixture): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ userType: 'professional', username: pro.username, password: pro.password });
  expect(res.status).toBe(200);
  return (res.body as MfaChallengeResponse).mfaToken;
}

const secondStep = (app: Express, mfaToken: string, code: string) =>
  request(app).post('/api/auth/login/mfa').send({ mfaToken, code });

async function auditCount(action: AuditAction, recordId: number): Promise<number> {
  return AuditLog.countDocuments({ action, actorRecordId: recordId });
}

/** Sets up the second factor through the API; returns the secret and the recovery codes. */
async function setUpThroughApi(
  app: Express,
  accessToken: string,
): Promise<{ secret: Buffer; recoveryCodes: string[] }> {
  const setup = await request(app)
    .post('/api/me/mfa/setup')
    .set(...bearer(accessToken))
    .send({});
  expect(setup.status).toBe(200);
  const secret = base32Decode((setup.body as MfaSetupResponse).secret);
  const enable = await request(app)
    .post('/api/me/mfa/enable')
    .set(...bearer(accessToken))
    .send({ code: nextTotp(secret) });
  expect(enable.status).toBe(200);
  return { secret, recoveryCodes: (enable.body as MfaRecoveryCodesResponse).recoveryCodes };
}

describe('login of a professional with a second factor (D-080)', () => {
  let pro: ProfessionalFixture;
  let secret: Buffer;
  beforeAll(async () => {
    pro = await newProfessional(ctx.app);
    secret = await totpSecretOf(pro.username);
  });

  it('answers the right password with a challenge, without a session', async () => {
    const res = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'professional', username: pro.username, password: pro.password });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      mfaRequired: true,
      mfaToken: expect.any(String) as string,
      expiresIn: 300,
    });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('opens the session with a code of the app, and never accepts that code again', async () => {
    const code = nextTotp(secret);
    const first = await secondStep(ctx.app, await challengeFor(ctx.app, pro), code);
    expect(first.status).toBe(200);
    const body = first.body as LoginResponse;
    expect(body.user).toMatchObject({ record_id: pro.recordId, must_setup_mfa: false });
    expect(refreshCookieFrom(first.headers['set-cookie'])).toMatch(/^em_refresh=/);

    const replay = await secondStep(ctx.app, await challengeFor(ctx.app, pro), code);
    expect(replay.status).toBe(401);
    expect(errorBody(replay.body).code).toBe('INVALID_MFA_CODE');
  });

  it('does not accept a code from an earlier period than the last one used', async () => {
    const step = timeStep(testClock.now());
    const used = totpCode(secret, step + 1);
    expect((await secondStep(ctx.app, await challengeFor(ctx.app, pro), used)).status).toBe(200);
    const earlier = totpCode(secret, step);
    const res = await secondStep(ctx.app, await challengeFor(ctx.app, pro), earlier);
    expect(errorBody(res.body).code).toBe('INVALID_MFA_CODE');
  });

  it('rejects a wrong code and audits it, without personal data', async () => {
    const before = await auditCount('mfa_failed', pro.recordId);
    const res = await secondStep(ctx.app, await challengeFor(ctx.app, pro), '000000');
    expect(res.status).toBe(401);
    expect(await auditCount('mfa_failed', pro.recordId)).toBe(before + 1);
  });

  it('rejects expired, forged or misused tokens', async () => {
    const tokens = new TokenService(TEST_ENV);
    const other = new TokenService({ ...TEST_ENV, JWT_ACCESS_SECRET: 'x'.repeat(40) });
    const accessToken = await tokens.signAccessToken({
      role: 'professional',
      rid: pro.recordId,
      sid: 'x',
    });
    for (const token of [
      'not-a-token',
      accessToken, // an access token is not a challenge
      await other.signMfaChallenge(pro.recordId), // signed with another key
    ]) {
      const res = await secondStep(ctx.app, token, nextTotp(secret));
      expect(res.status).toBe(401);
      expect(errorBody(res.body).code).toBe('MFA_CHALLENGE_EXPIRED');
    }
    // …and a challenge is not an access token.
    const challenge = await challengeFor(ctx.app, pro);
    const asAccess = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(challenge));
    expect(asAccess.status).toBe(401);
  });

  it('validates the body before anything else', async () => {
    const res = await request(ctx.app).post('/api/auth/login/mfa').send({ code: 'abc' });
    expect(res.status).toBe(400);
    expect(errorBody(res.body).details).toEqual([
      { path: 'mfaToken', code: 'REQUIRED' },
      { path: 'code', code: 'MFA_CODE_INVALID' },
    ]);
  });

  it('blocks the account after 5 wrong codes, whatever the challenge', async () => {
    const app = buildApp(); // fresh rate limiters
    const target = await newProfessional(app);
    const targetSecret = await totpSecretOf(target.username);
    for (let i = 0; i < 5; i++) {
      const res = await secondStep(app, await challengeFor(app, target), '000000');
      expect(res.status).toBe(401);
    }
    const blocked = await secondStep(app, await challengeFor(app, target), nextTotp(targetSecret));
    expect(blocked.status).toBe(429);
    // Other professionals are not affected.
    expect((await login(app, 'professional', pro.username, pro.password)).accessToken).toBeTruthy();
  });
});

describe('setting up the second factor', () => {
  let pro: ProfessionalFixture;
  beforeAll(async () => {
    pro = await newProfessional(ctx.app, { withMfa: false });
  });

  it('is required before any professional route, but the profile stays open', async () => {
    expect(pro.session.user.must_setup_mfa).toBe(true);
    const blocked = await request(ctx.app)
      .get('/api/patients')
      .set(...bearer(pro.session.accessToken));
    expect(blocked.status).toBe(403);
    expect(errorBody(blocked.body).details).toEqual([{ path: 'mfa', code: 'MUST_SETUP_MFA' }]);
    const me = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(pro.session.accessToken));
    expect(me.status).toBe(200);
    expect((me.body as MeResponse).profile).toMatchObject({
      mfa: { enabled: false, enabled_at: null, recovery_codes_left: 0 },
    });
  });

  it('confirms a new secret with one of its codes and returns 10 recovery codes once', async () => {
    const elsewhere = await login(ctx.app, 'professional', pro.username, pro.password);
    const setup = await request(ctx.app)
      .post('/api/me/mfa/setup')
      .set(...bearer(pro.session.accessToken))
      .send({});
    expect(setup.status).toBe(200);
    const { secret, otpauthUri } = setup.body as MfaSetupResponse;
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUri).toContain(`secret=${secret}`);
    expect(otpauthUri).toContain(encodeURIComponent(pro.username));

    // Not active yet: routes stay closed and a wrong or malformed code is refused.
    const wrong = await request(ctx.app)
      .post('/api/me/mfa/enable')
      .set(...bearer(pro.session.accessToken))
      .send({ code: '000000' });
    expect(errorBody(wrong.body).code).toBe('INVALID_MFA_CODE');
    const recoveryFormat = await request(ctx.app)
      .post('/api/me/mfa/enable')
      .set(...bearer(pro.session.accessToken))
      .send({ code: 'ABCDE-FGHJK' });
    expect(errorBody(recoveryFormat.body).details).toEqual([
      { path: 'code', code: 'MFA_CODE_INVALID' },
    ]);

    const enable = await request(ctx.app)
      .post('/api/me/mfa/enable')
      .set(...bearer(pro.session.accessToken))
      .send({ code: nextTotp(base32Decode(secret)) });
    expect(enable.status).toBe(200);
    const { recoveryCodes } = enable.body as MfaRecoveryCodesResponse;
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const code of recoveryCodes)
      expect(code).toMatch(/^[A-HJKMNP-TV-Z2-9]{5}-[A-HJKMNP-TV-Z2-9]{5}$/);

    // This session goes on; one opened before with the password alone is closed.
    const now = await request(ctx.app)
      .get('/api/patients')
      .set(...bearer(pro.session.accessToken));
    expect(now.status).toBe(200);
    const old = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(elsewhere.accessToken));
    expect(old.status).toBe(401);

    const me = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(pro.session.accessToken));
    expect((me.body as MeResponse).profile).toMatchObject({
      mfa: { enabled: true, enabled_at: expect.any(String) as string, recovery_codes_left: 10 },
    });
    expect(await auditCount('mfa_enabled', pro.recordId)).toBe(1);

    // Stored encrypted and hashed: neither the secret nor a recovery code appears in clear.
    const stored = JSON.stringify(
      await Professional.findOne({ record_id: pro.recordId })
        .select('+mfa.secret +mfa.recovery_codes +mfa.pending_secret')
        .lean(),
    );
    expect(stored).not.toContain(secret);
    for (const code of recoveryCodes) {
      expect(stored).not.toContain(code);
      expect(stored).not.toContain(code.replace('-', ''));
    }
  });

  it('cannot be confirmed without a set-up in progress, or after 15 minutes', async () => {
    const other = await newProfessional(ctx.app, { withMfa: false });
    const enable = (code: string) =>
      request(ctx.app)
        .post('/api/me/mfa/enable')
        .set(...bearer(other.session.accessToken))
        .send({ code });
    expect(errorBody((await enable('123456')).body).code).toBe('MFA_SETUP_NOT_STARTED');

    const setup = await request(ctx.app)
      .post('/api/me/mfa/setup')
      .set(...bearer(other.session.accessToken))
      .send({});
    const secret = base32Decode((setup.body as MfaSetupResponse).secret);
    testClock.advance(MFA_PENDING_TTL_MS + 1000);
    const late = await enable(nextTotp(secret));
    expect(late.status).toBe(409);
    expect(errorBody(late.body).code).toBe('MFA_SETUP_NOT_STARTED');
  });

  it('waits for a temporary password to be changed first', async () => {
    const pending = await newProfessional(ctx.app, { withMfa: false });
    await Professional.updateOne(
      { record_id: pending.recordId },
      { $set: { must_change_password: true } },
    );
    const res = await request(ctx.app)
      .post('/api/me/mfa/setup')
      .set(...bearer(pending.session.accessToken))
      .send({});
    expect(res.status).toBe(403);
    expect(errorBody(res.body).details).toEqual([
      { path: 'password', code: 'MUST_CHANGE_PASSWORD' },
    ]);
  });

  it('is only for professionals', async () => {
    const owner = await newProfessional(ctx.app);
    const patient = await newActivePatient(ctx.app, owner);
    expect(patient.session.user.must_setup_mfa).toBe(false);
    const res = await request(ctx.app)
      .post('/api/me/mfa/setup')
      .set(...bearer(patient.session.accessToken))
      .send({});
    expect(res.status).toBe(403);
  });
});

describe('with the second factor active', () => {
  let pro: ProfessionalFixture;
  let secret: Buffer;
  let recoveryCodes: string[];
  beforeAll(async () => {
    pro = await newProfessional(ctx.app, { withMfa: false });
    ({ secret, recoveryCodes } = await setUpThroughApi(ctx.app, pro.session.accessToken));
  });

  it('logs in once with each recovery code, typed in any case and without the hyphen', async () => {
    const [first = ''] = recoveryCodes;
    const typed = first.replace('-', '').toLowerCase();
    const ok = await secondStep(ctx.app, await challengeFor(ctx.app, pro), typed);
    expect(ok.status).toBe(200);
    expect(await auditCount('mfa_recovery_used', pro.recordId)).toBe(1);
    const again = await secondStep(ctx.app, await challengeFor(ctx.app, pro), first);
    expect(errorBody(again.body).code).toBe('INVALID_MFA_CODE');
    const me = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(pro.session.accessToken));
    expect((me.body as MeResponse).profile).toMatchObject({ mfa: { recovery_codes_left: 9 } });
  });

  it('issues new recovery codes, confirmed with a code, and the old ones stop working', async () => {
    const without = await request(ctx.app)
      .post('/api/me/mfa/recovery-codes')
      .set(...bearer(pro.session.accessToken))
      .send({ code: '000000' });
    expect(without.status).toBe(401);
    const res = await request(ctx.app)
      .post('/api/me/mfa/recovery-codes')
      .set(...bearer(pro.session.accessToken))
      .send({ code: nextTotp(secret) });
    expect(res.status).toBe(200);
    const fresh = (res.body as MfaRecoveryCodesResponse).recoveryCodes;
    expect(fresh).toHaveLength(10);
    const old = await secondStep(ctx.app, await challengeFor(ctx.app, pro), recoveryCodes[1] ?? '');
    expect(errorBody(old.body).code).toBe('INVALID_MFA_CODE');
    const renewed = await secondStep(ctx.app, await challengeFor(ctx.app, pro), fresh[0] ?? '');
    expect(renewed.status).toBe(200);
    expect(await auditCount('mfa_recovery_codes_regenerated', pro.recordId)).toBe(1);
  });

  it('moves to another phone only with a current code; the old secret works until then', async () => {
    const noCode = await request(ctx.app)
      .post('/api/me/mfa/setup')
      .set(...bearer(pro.session.accessToken))
      .send({});
    expect(noCode.status).toBe(400);
    expect(errorBody(noCode.body).details).toEqual([{ path: 'code', code: 'REQUIRED' }]);

    const setup = await request(ctx.app)
      .post('/api/me/mfa/setup')
      .set(...bearer(pro.session.accessToken))
      .send({ code: nextTotp(secret) });
    expect(setup.status).toBe(200);
    const newSecret = base32Decode((setup.body as MfaSetupResponse).secret);
    // Until confirmed, the old phone still logs in.
    const stillOld = await secondStep(ctx.app, await challengeFor(ctx.app, pro), nextTotp(secret));
    expect(stillOld.status).toBe(200);

    const enable = await request(ctx.app)
      .post('/api/me/mfa/enable')
      .set(...bearer(pro.session.accessToken))
      .send({ code: nextTotp(newSecret) });
    expect(enable.status).toBe(200);
    const oldPhone = await secondStep(ctx.app, await challengeFor(ctx.app, pro), nextTotp(secret));
    expect(errorBody(oldPhone.body).code).toBe('INVALID_MFA_CODE');
    const newPhone = await secondStep(
      ctx.app,
      await challengeFor(ctx.app, pro),
      nextTotp(newSecret),
    );
    expect(newPhone.status).toBe(200);
  });
});

describe('stored secrets (D-081) and support reset', () => {
  it('only decrypt with the same key and for the same professional', () => {
    const secret = Buffer.from('12345678901234567890');
    const stored = mfa.encryptSecret(7, secret);
    expect(stored).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(stored).not.toContain(secret.toString('base64url'));
    expect(mfa.decryptSecret(7, stored)).toEqual(secret);
    expect(() => mfa.decryptSecret(8, stored)).toThrow(MfaKeyError);
    const otherKey = new MfaService({ ...TEST_ENV, MFA_ENCRYPTION_KEY: 'y'.repeat(40) });
    expect(() => otherKey.decryptSecret(7, stored)).toThrow(MfaKeyError);
    expect(() => mfa.decryptSecret(7, 'v0.a.b.c')).toThrow(MfaKeyError);
  });

  it('a secret that no longer decrypts is a server error, not a way in', async () => {
    const pro = await newProfessional(ctx.app);
    const challenge = await challengeFor(ctx.app, pro);
    await Professional.updateOne(
      { record_id: pro.recordId },
      { $set: { 'mfa.secret': mfa.encryptSecret(pro.recordId + 1, Buffer.alloc(20)) } },
    );
    const res = await secondStep(ctx.app, challenge, '123456');
    expect(res.status).toBe(500);
  });

  it('support removes the second factor; it is set up again at the next login', async () => {
    const pro = await newProfessional(ctx.app);
    expect(await mfa.reset(` ${pro.username.toUpperCase()} `)).toBe(pro.recordId);
    expect(await mfa.reset('nadie.ficticio')).toBeNull();
    const session = await login(ctx.app, 'professional', pro.username, pro.password);
    expect(session.user.must_setup_mfa).toBe(true);
  });

  it('support removes every second factor at once (leaked MFA_ENCRYPTION_KEY)', async () => {
    const pro = await newProfessional(ctx.app);
    const withoutMfa = await newProfessional(ctx.app, { withMfa: false });
    const reset = await mfa.resetAll();
    expect(reset).toContain(pro.recordId);
    expect(reset).not.toContain(withoutMfa.recordId);
    expect(await Professional.countDocuments({ 'mfa.enabled_at': { $ne: null } })).toBe(0);
  });
});
