import { type LoginResponse } from '@esclerosismedicion/shared';
import { SignJWT } from 'jose';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Session } from '../src/models/system.model.js';
import { durationToSeconds } from '../src/services/token.service.js';
import {
  bearer,
  buildApp,
  csrf,
  login,
  newProfessional,
  type ProfessionalFixture,
  refreshCookieFrom,
  TEST_ENV,
  useTestApp,
} from './helpers.js';

const ctx = useTestApp();

describe('GET /api/health', () => {
  it('reports the database as up', async () => {
    const res = await request(ctx.app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });
});

describe('POST /api/auth/login', () => {
  let pro: ProfessionalFixture;
  beforeAll(async () => {
    // Without a second factor the password alone opens a session, restricted until it is set
    // up (D-080; the second step is covered in mfa.test.ts).
    pro = await newProfessional(ctx.app, { withMfa: false });
  });

  it('verifies the credentials on the server and returns an access token', async () => {
    const res = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'professional', username: pro.username, password: pro.password });
    expect(res.status).toBe(200);
    const body = res.body as LoginResponse;
    expect(body.accessToken.split('.')).toHaveLength(3);
    expect(body.expiresIn).toBe(900);
    expect(body.user).toEqual({
      role: 'professional',
      record_id: pro.recordId,
      username: pro.username,
      nombre: 'Profesional',
      apellidos: 'Ficticio Prueba',
      must_change_password: false,
      must_setup_mfa: true,
    });
    expect(JSON.stringify(body)).not.toMatch(/\$2[aby]\$/); // never a bcrypt hash
  });

  it('sets the refresh token in an httpOnly, Secure, SameSite=Strict cookie scoped to /api/auth', async () => {
    const res = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'professional', username: pro.username, password: pro.password });
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('em_refresh='),
    );
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });

  it('ignores case and surrounding spaces in the username', async () => {
    const res = await request(ctx.app)
      .post('/api/auth/login')
      .send({
        userType: 'professional',
        username: ` ${pro.username.toUpperCase()} `,
        password: pro.password,
      });
    expect(res.status).toBe(200);
  });

  it('answers the same generic 401 for a wrong password and an unknown user', async () => {
    const wrongPassword = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'professional', username: pro.username, password: 'Incorrecta#1' });
    const unknownUser = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'professional', username: 'nadie.ficticio', password: 'Incorrecta#1' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownUser.body);
    expect(wrongPassword.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Usuario o contraseña incorrectos.' },
    });
  });

  it('does not let a professional log in through the patient door', async () => {
    const res = await request(ctx.app)
      .post('/api/auth/login')
      .send({ userType: 'patient', username: pro.username, password: pro.password });
    expect(res.status).toBe(401);
  });

  it('validates the body', async () => {
    const res = await request(ctx.app).post('/api/auth/login').send({ userType: 'admin' });
    expect(res.status).toBe(400);
    expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks an account after 5 failed attempts in 15 minutes, even with the right password', async () => {
    const app = buildApp(); // fresh limiter state
    const target = await newProfessional(app);
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ userType: 'professional', username: target.username, password: `Mala#${i}xx` });
      expect(res.status).toBe(401);
    }
    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ userType: 'professional', username: target.username, password: target.password });
    expect(blocked.status).toBe(429);
    expect((blocked.body as { error: { code: string } }).error.code).toBe('TOO_MANY_REQUESTS');
    // Other accounts from the same IP are not blocked.
    const other = await newProfessional(app);
    expect(other.session.accessToken).toBeTruthy();
  });
});

describe('access tokens', () => {
  let pro: ProfessionalFixture;
  beforeAll(async () => {
    pro = await newProfessional(ctx.app);
  });

  it('are required on protected routes', async () => {
    expect((await request(ctx.app).get('/api/me')).status).toBe(401);
    const malformed = await request(ctx.app).get('/api/me').set('Authorization', 'Bearer nope');
    expect(malformed.status).toBe(401);
  });

  it('are rejected when tampered with', async () => {
    const [header, payload, signature] = pro.session.accessToken.split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload!, 'base64url').toString()), rid: 999 }),
    ).toString('base64url');
    const res = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(`${header}.${forged}.${signature}`));
    expect(res.status).toBe(401);
  });

  it('report TOKEN_EXPIRED when expired', async () => {
    const expired = await new SignJWT({ role: 'professional', rid: pro.recordId, sid: 'x' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('esclerosismedicion')
      .setAudience('esclerosismedicion-api')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(TEST_ENV.JWT_ACCESS_SECRET));
    const res = await request(ctx.app)
      .get('/api/me')
      .set(...bearer(expired));
    expect(res.status).toBe(401);
    expect((res.body as { error: { code: string } }).error.code).toBe('TOKEN_EXPIRED');
  });

  it('durationToSeconds parses s/m/h/d', () => {
    expect(durationToSeconds('30s')).toBe(30);
    expect(durationToSeconds('15m')).toBe(900);
    expect(durationToSeconds('2h')).toBe(7200);
    expect(durationToSeconds('7d')).toBe(604_800);
    expect(() => durationToSeconds('7w')).toThrow(RangeError);
  });
});

describe('POST /api/auth/refresh and /logout', () => {
  let pro: ProfessionalFixture;
  beforeAll(async () => {
    pro = await newProfessional(ctx.app);
  });

  it('rotates the refresh token and returns a new access token', async () => {
    const session = await login(ctx.app, 'professional', pro.username, pro.password);
    const res = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', session.cookie);
    expect(res.status).toBe(200);
    const body = res.body as LoginResponse;
    expect(body.user.record_id).toBe(pro.recordId);
    const rotated = refreshCookieFrom(res.headers['set-cookie']);
    expect(rotated).not.toBe(session.cookie);
    expect(
      (
        await request(ctx.app)
          .get('/api/me')
          .set(...bearer(body.accessToken))
      ).status,
    ).toBe(200);
  });

  it('never extends a session beyond SESSION_MAX_AGE from the login', async () => {
    const app = buildApp({ ...TEST_ENV, SESSION_MAX_AGE: '1h' });
    const session = await login(app, 'professional', pro.username, pro.password);
    const first = await Session.findOne({ record_id: pro.recordId }).sort({ _id: -1 }).lean();
    const cap = (first?.familyStartedAt?.getTime() ?? 0) + 3_600_000;
    expect(first?.expiresAt.getTime()).toBe(cap);

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', session.cookie);
    expect(refreshed.status).toBe(200);
    const second = await Session.findOne({ family: first?.family }).sort({ _id: -1 }).lean();
    expect(second?._id).not.toEqual(first?._id);
    // Refreshing does not push the limit forward.
    expect(second?.expiresAt.getTime()).toBe(cap);

    // Once the family is older than the limit, the refresh token no longer works.
    await Session.updateOne(
      { _id: second?._id },
      { familyStartedAt: new Date(Date.now() - 2 * 3_600_000) },
    );
    const expired = await request(app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', refreshCookieFrom(refreshed.headers['set-cookie']));
    expect(expired.status).toBe(401);
  });

  it('requires the anti-CSRF header and the cookie', async () => {
    const session = await login(ctx.app, 'professional', pro.username, pro.password);
    const noHeader = await request(ctx.app).post('/api/auth/refresh').set('Cookie', session.cookie);
    expect(noHeader.status).toBe(403);
    const noCookie = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf);
    expect(noCookie.status).toBe(401);
  });

  it('revokes the whole family when a rotated token is replayed outside the grace window', async () => {
    const session = await login(ctx.app, 'professional', pro.username, pro.password);
    const first = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', session.cookie);
    const newCookie = refreshCookieFrom(first.headers['set-cookie']);
    // Simulate that the rotation happened a minute ago.
    await Session.updateMany(
      { revokedReason: 'rotated' },
      { revokedAt: new Date(Date.now() - 60_000) },
    );

    const replay = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', session.cookie);
    expect(replay.status).toBe(401);
    // The legitimate new token was revoked too, and so are its access tokens.
    const legit = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', newCookie);
    expect(legit.status).toBe(401);
    const token = (first.body as LoginResponse).accessToken;
    expect(
      (
        await request(ctx.app)
          .get('/api/me')
          .set(...bearer(token))
      ).status,
    ).toBe(401);
  });

  it('tolerates a concurrent refresh from another tab (grace window)', async () => {
    const session = await login(ctx.app, 'professional', pro.username, pro.password);
    const a = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', session.cookie);
    const b = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', session.cookie);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
  });

  it('logout ends the session at once: refresh and access tokens stop working', async () => {
    const session = await login(ctx.app, 'professional', pro.username, pro.password);
    const res = await request(ctx.app)
      .post('/api/auth/logout')
      .set(...csrf)
      .set('Cookie', session.cookie);
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']?.[0]).toMatch(/em_refresh=;/);
    expect(
      (
        await request(ctx.app)
          .get('/api/me')
          .set(...bearer(session.accessToken))
      ).status,
    ).toBe(401);
    const refresh = await request(ctx.app)
      .post('/api/auth/refresh')
      .set(...csrf)
      .set('Cookie', session.cookie);
    expect(refresh.status).toBe(401);
  });
});
