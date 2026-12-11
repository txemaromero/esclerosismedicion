import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { type LoginResponse } from '@esclerosismedicion/shared';
import { AuthService, SKIP_UNSAVED_CHANGES } from './auth.service';

const patientLogin: LoginResponse = {
  accessToken: 'header.payload.signature',
  expiresIn: 900,
  user: {
    role: 'patient',
    record_id: 7,
    username: '7',
    nombre: 'Paciente',
    apellidos: 'Ficticio',
    must_change_password: false,
    must_setup_mfa: false,
  },
};

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    http.verify();
  });

  it('logs in and keeps the token in memory only', async () => {
    const login = auth.login('patient', '7', 'Clave#1');
    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toEqual({ userType: 'patient', username: '7', password: 'Clave#1' });
    req.flush(patientLogin);
    await expect(login).resolves.toEqual(patientLogin.user);
    expect(auth.accessToken()).toBe(patientLogin.accessToken);
    expect(auth.role()).toBe('patient');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('returns the challenge of a professional with a second factor, without a session', async () => {
    const login = auth.login('professional', 'dra', 'Clave#1');
    const challenge = { mfaRequired: true, mfaToken: 'challenge', expiresIn: 300 };
    http.expectOne('/api/auth/login').flush(challenge);
    await expect(login).resolves.toEqual(challenge);
    expect(auth.isAuthenticated()).toBe(false);

    const verified = auth.verifyMfa('challenge', '123456');
    const req = http.expectOne('/api/auth/login/mfa');
    expect(req.request.body).toEqual({ mfaToken: 'challenge', code: '123456' });
    expect(req.request.withCredentials).toBe(true);
    const professional = { ...patientLogin.user, role: 'professional' as const };
    req.flush({ ...patientLogin, user: professional });
    await expect(verified).resolves.toEqual(professional);
    expect(auth.role()).toBe('professional');
  });

  it('lands each user on the first screen they can use', () => {
    const user = patientLogin.user;
    expect(auth.landingFor(user)).toBe('/patient');
    expect(auth.landingFor({ ...user, must_change_password: true })).toBe('/patient/profile');
    const professional = { ...user, role: 'professional' as const, must_setup_mfa: true };
    expect(auth.landingFor(professional)).toBe('/pro/mfa');
    expect(auth.landingFor({ ...professional, must_change_password: true })).toBe('/pro/profile');
  });

  it('shares one refresh request between concurrent callers', async () => {
    const first = auth.refresh();
    const second = auth.refresh();
    const req = http.expectOne('/api/auth/refresh');
    expect(req.request.withCredentials).toBe(true);
    req.flush(patientLogin);
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('clears the session when the refresh fails', async () => {
    const refresh = auth.refresh();
    http
      .expectOne('/api/auth/refresh')
      .flush(
        { error: { code: 'UNAUTHENTICATED', message: 'x' } },
        { status: 401, statusText: 'x' },
      );
    await expect(refresh).resolves.toBe(false);
    expect(auth.user()).toBeNull();
  });

  it('logs out on the server, forgets the session and goes home even if the call fails', async () => {
    const login = auth.login('patient', '7', 'Clave#1');
    http.expectOne('/api/auth/login').flush(patientLogin);
    await login;
    const logout = auth.logout();
    http.expectOne('/api/auth/logout').flush(null, { status: 500, statusText: 'x' });
    await logout;
    expect(auth.isAuthenticated()).toBe(false);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/', {
      state: { [SKIP_UNSAVED_CHANGES]: true },
    });
  });

  it('sends the user back to the login of the same role when the session expires', async () => {
    const login = auth.login('patient', '7', 'Clave#1');
    http.expectOne('/api/auth/login').flush(patientLogin);
    await login;
    await auth.sessionExpired();
    expect(router.navigate).toHaveBeenCalledWith(['/login', 'patient'], {
      queryParams: { expired: 1 },
      state: { [SKIP_UNSAVED_CHANGES]: true },
    });
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('updates the cached user', async () => {
    const login = auth.login('patient', '7', 'Clave#1');
    http.expectOne('/api/auth/login').flush({
      ...patientLogin,
      user: { ...patientLogin.user, must_change_password: true },
    });
    await login;
    auth.updateUser({ must_change_password: false, username: 'nuevo' });
    expect(auth.user()).toMatchObject({ must_change_password: false, username: 'nuevo' });
  });
});
