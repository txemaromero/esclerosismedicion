import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { type LoginResponse } from '@esclerosismedicion/shared';
import { firstValueFrom } from 'rxjs';
import { flushPromises } from '../../../testing/fakes';
import { authInterceptor, CSRF_HEADER, CSRF_HEADER_VALUE } from './auth.interceptor';
import { AuthService, SKIP_UNSAVED_CHANGES } from './auth.service';

const session = (token: string, mustChange = false): LoginResponse => ({
  accessToken: token,
  expiresIn: 900,
  user: {
    role: 'professional',
    record_id: 3,
    username: 'pro',
    nombre: 'Pro',
    apellidos: 'Ficticio',
    must_change_password: mustChange,
    must_setup_mfa: false,
  },
});

const apiError = (code: string, details?: object[]) => ({ error: { code, message: 'x', details } });

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: AuthService;
  let router: Router;

  async function logIn(): Promise<void> {
    const login = auth.login('professional', 'pro', 'Clave#1');
    backend.expectOne('/api/auth/login').flush(session('token-1'));
    await login;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    backend.verify();
  });

  it('adds the bearer token to API calls only', async () => {
    await logIn();
    void firstValueFrom(http.get('/api/me'));
    expect(backend.expectOne('/api/me').request.headers.get('Authorization')).toBe(
      'Bearer token-1',
    );
    void firstValueFrom(http.get('/assets/x.json'));
    expect(backend.expectOne('/assets/x.json').request.headers.has('Authorization')).toBe(false);
  });

  it('sends the anti-CSRF header to the cookie endpoints and no token', async () => {
    await logIn();
    const logout = auth.logout();
    const req = backend.expectOne('/api/auth/logout');
    expect(req.request.headers.get(CSRF_HEADER)).toBe(CSRF_HEADER_VALUE);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush(null);
    await logout;
  });

  it('refreshes once on an expired token and retries the request', async () => {
    await logIn();
    const result = firstValueFrom(http.get<{ ok: boolean }>('/api/me'));
    backend.expectOne('/api/me').flush(apiError('TOKEN_EXPIRED'), { status: 401, statusText: 'x' });
    backend.expectOne('/api/auth/refresh').flush(session('token-2'));
    await flushPromises();
    const retry = backend.expectOne('/api/me');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer token-2');
    retry.flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
  });

  it('ends the session when the refresh fails', async () => {
    await logIn();
    const result = firstValueFrom(http.get('/api/me'));
    backend
      .expectOne('/api/me')
      .flush(apiError('UNAUTHENTICATED'), { status: 401, statusText: 'x' });
    backend
      .expectOne('/api/auth/refresh')
      .flush(apiError('UNAUTHENTICATED'), { status: 401, statusText: 'x' });
    await expect(result).rejects.toBeTruthy();
    expect(auth.isAuthenticated()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/login', 'professional'], {
      queryParams: { expired: 1 },
      state: { [SKIP_UNSAVED_CHANGES]: true },
    });
  });

  it('does not refresh on a wrong current password (401 INVALID_CREDENTIALS)', async () => {
    await logIn();
    const result = firstValueFrom(http.patch('/api/me/password', {}));
    backend
      .expectOne('/api/me/password')
      .flush(apiError('INVALID_CREDENTIALS'), { status: 401, statusText: 'x' });
    await expect(result).rejects.toBeTruthy();
    backend.expectNone('/api/auth/refresh');
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('sends users with a temporary password to their profile', async () => {
    await logIn();
    const result = firstValueFrom(http.get('/api/patients'));
    backend
      .expectOne('/api/patients')
      .flush(apiError('FORBIDDEN', [{ path: 'password', code: 'MUST_CHANGE_PASSWORD' }]), {
        status: 403,
        statusText: 'x',
      });
    await expect(result).rejects.toBeTruthy();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/pro/profile');
    expect(auth.user()?.must_change_password).toBe(true);
  });

  it('sends professionals without a second factor to set it up', async () => {
    await logIn();
    const result = firstValueFrom(http.get('/api/patients'));
    backend
      .expectOne('/api/patients')
      .flush(apiError('FORBIDDEN', [{ path: 'mfa', code: 'MUST_SETUP_MFA' }]), {
        status: 403,
        statusText: 'x',
      });
    await expect(result).rejects.toBeTruthy();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/pro/mfa');
    expect(auth.user()?.must_setup_mfa).toBe(true);
  });

  it('sends the second login step without a token and does not refresh on a wrong code', async () => {
    const result = firstValueFrom(http.post('/api/auth/login/mfa', {}));
    const req = backend.expectOne('/api/auth/login/mfa');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush(apiError('INVALID_MFA_CODE'), { status: 401, statusText: 'x' });
    await expect(result).rejects.toBeTruthy();
    backend.expectNone('/api/auth/refresh');
  });
});
