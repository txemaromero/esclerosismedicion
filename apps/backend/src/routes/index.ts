import { type HealthResponse } from '@esclerosismedicion/shared';
import { Router } from 'express';
import { isDatabaseConnected } from '../config/database.js';
import { AuthController } from '../controllers/auth.controller.js';
import { MfaController } from '../controllers/mfa.controller.js';
import { PasswordResetController } from '../controllers/password-reset.controller.js';
import { PatientsController, PatientSelfController } from '../controllers/patients.controller.js';
import {
  requireAccountReady,
  requireAuth,
  requireMfaChallenge,
  requirePasswordChanged,
  requireRole,
} from '../middleware/auth.js';
import { ownsPatient } from '../middleware/owns-patient.js';
import { createRateLimiters } from '../middleware/rate-limit.js';
import { requireCsrfHeader } from '../middleware/security.js';
import { type AuditService } from '../services/audit.service.js';
import { type AuthService } from '../services/auth.service.js';
import { type MfaService } from '../services/mfa.service.js';
import { type PasswordResetService } from '../services/password-reset.service.js';
import { type PatientService } from '../services/people.service.js';
import { type TestService } from '../services/test.service.js';
import { type TokenService } from '../services/token.service.js';

export interface ApiServices {
  tokens: TokenService;
  auth: AuthService;
  mfa: MfaService;
  passwordReset: PasswordResetService;
  patients: PatientService;
  tests: TestService;
  audit: AuditService;
  /** Email reminders when a test is due again: `TEST_REMINDERS` and a mail server (D-090). */
  remindersEnabled: boolean;
}

/**
 * All `/api` routes. There is deliberately no DELETE route: patients cannot be deleted
 * (functional requirement 2.2.5).
 */
export function apiRouter(services: ApiServices, isShuttingDown: () => boolean): Router {
  const router = Router();
  // Remember the mount path for the request logger (see observability.ts).
  router.use((req, res, next) => {
    res.locals.routeBase = req.baseUrl;
    next();
  });
  const limiters = createRateLimiters();
  const authenticated = requireAuth(services.tokens);
  const authController = new AuthController(services.auth, services.audit, services.passwordReset);
  const mfaController = new MfaController(services.mfa, services.tokens, services.audit);
  const passwordReset = new PasswordResetController(services.passwordReset);
  const patients = new PatientsController(
    services.patients,
    services.tests,
    services.audit,
    services.passwordReset,
    services.remindersEnabled,
  );
  const self = new PatientSelfController(services.tests, services.audit, services.patients);

  // --- Health (used by the login screen and by orchestrators) -------------------------------
  router.get('/health', (_req, res) => {
    const up = isDatabaseConnected() && !isShuttingDown();
    const body: HealthResponse = { status: up ? 'ok' : 'degraded', database: up ? 'up' : 'down' };
    res.status(up ? 200 : 503).json(body);
  });

  // --- Authentication ------------------------------------------------------------------------
  router.post('/auth/login', limiters.loginPerIp, limiters.loginPerAccount, authController.login);
  router.post(
    '/auth/login/mfa',
    limiters.loginPerIp,
    requireMfaChallenge(services.tokens),
    limiters.mfaPerAccount,
    authController.loginMfa,
  );
  router.post('/auth/refresh', requireCsrfHeader, authController.refresh);
  router.post('/auth/logout', requireCsrfHeader, authController.logout);

  // --- Password reset by email (D-087) ----------------------------------------------------------
  router.get('/auth/password-reset', passwordReset.status);
  router.post(
    '/auth/password-reset',
    limiters.passwordResetPerIp,
    limiters.passwordResetPerEmail,
    passwordReset.request,
  );
  router.post('/auth/password-reset/check', limiters.resetLinkPerIp, passwordReset.check);
  router.post('/auth/password-reset/confirm', limiters.resetLinkPerIp, passwordReset.confirm);

  // --- Own account (both roles) ----------------------------------------------------------------
  router.get('/me', authenticated, authController.me);
  router.patch(
    '/me/username',
    authenticated,
    limiters.credentialChange,
    authController.changeUsername,
  );
  router.patch(
    '/me/password',
    authenticated,
    limiters.credentialChange,
    authController.changePassword,
  );

  // --- Second factor of professionals (D-080) ----------------------------------------------------
  const mfaAccount = [
    authenticated,
    requireRole('professional'),
    requirePasswordChanged,
    limiters.credentialChange,
  ];
  router.post('/me/mfa/setup', ...mfaAccount, mfaController.setup);
  router.post('/me/mfa/enable', ...mfaAccount, mfaController.enable);
  router.post('/me/mfa/recovery-codes', ...mfaAccount, mfaController.recoveryCodes);

  // --- Patient role ------------------------------------------------------------------------------
  const patientOnly = [authenticated, requireRole('patient'), requireAccountReady];
  // Real tests: a session fixes the stimuli and saves one result (D-085).
  router.post('/me/test-sessions', ...patientOnly, limiters.testSessions, self.startSession);
  router.post('/me/test-sessions/:sessionId/result', ...patientOnly, self.submitSession);
  router.get('/me/results', ...patientOnly, self.results);
  router.get('/me/test-availability', ...patientOnly, self.availability);
  router.patch('/me/reminders', ...patientOnly, self.changeReminders);

  // --- Professional role -------------------------------------------------------------------------
  const professionalOnly = [authenticated, requireRole('professional'), requireAccountReady];
  const owned = [...professionalOnly, ownsPatient(services.patients)];
  router.get('/patients', ...professionalOnly, patients.list);
  router.post('/patients', ...professionalOnly, patients.create);
  router.get('/patients/:recordId', ...owned, patients.get);
  router.put('/patients/:recordId', ...owned, patients.update);
  router.get('/patients/:recordId/summary', ...owned, patients.summary);
  router.get('/patients/:recordId/export', ...owned, patients.exportData);
  router.post('/patients/:recordId/deactivate', ...owned, patients.deactivate);
  router.post('/patients/:recordId/reactivate', ...owned, patients.reactivate);
  router.get('/patients/:recordId/tests/:type', ...owned, patients.listTests);
  router.post('/patients/:recordId/tests/bvmt/:testId/correct', ...owned, patients.correctBvmt);

  return router;
}
