import { type Routes } from '@angular/router';
import {
  accountReadyGuard,
  guestGuard,
  mfaSetupGuard,
  roleGuard,
  unsavedChangesGuard,
  userTypeParamGuard,
} from './core/auth/guards';
import { ES } from './i18n/es';

const title = (page: string): string => `${page} · ${ES.brand.name}`;

const profile = {
  path: 'profile',
  title: title(ES.profile.title),
  canDeactivate: [unsavedChangesGuard],
  loadComponent: () => import('./pages/profile/profile.page').then((m) => m.ProfilePage),
};

/**
 * Routes of the app. Every page is lazy loaded. The guards only shape navigation: the real
 * authorization is on the server.
 */
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: ES.brand.name,
    loadComponent: () => import('./pages/home/home.page').then((m) => m.HomePage),
  },
  {
    path: 'login/:userType',
    title: title(ES.login.submit),
    canActivate: [userTypeParamGuard, guestGuard],
    loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'login/:userType/recover',
    title: title(ES.recoverAccess.title),
    canActivate: [userTypeParamGuard],
    loadComponent: () =>
      import('./pages/password-reset/recover-access.page').then((m) => m.RecoverAccessPage),
  },
  {
    // Link of the reset email (D-087); the token comes in the fragment.
    path: 'reset-password',
    title: title(ES.resetPassword.title),
    loadComponent: () =>
      import('./pages/password-reset/reset-password.page').then((m) => m.ResetPasswordPage),
  },
  {
    path: 'patient',
    canMatch: [roleGuard('patient')],
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: title(ES.patientMain.tests),
        canActivate: [accountReadyGuard],
        loadComponent: () =>
          import('./pages/patient/patient-main.page').then((m) => m.PatientMainPage),
      },
      profile,
      {
        path: 'results',
        title: title(ES.patientMain.results),
        canActivate: [accountReadyGuard],
        loadComponent: () =>
          import('./pages/patient/patient-results.page').then((m) => m.PatientResultsPage),
      },
      {
        path: 'tests',
        title: title(ES.patientMain.tests),
        canActivate: [accountReadyGuard],
        loadComponent: () =>
          import('./pages/patient/test-selection.page').then((m) => m.TestSelectionPage),
      },
      {
        path: 'tests/:type/info',
        title: title(ES.patientMain.tests),
        canActivate: [accountReadyGuard],
        loadComponent: () => import('./pages/patient/test-info.page').then((m) => m.TestInfoPage),
      },
      {
        path: 'tests/:type/run',
        title: title(ES.patientMain.tests),
        canActivate: [accountReadyGuard],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./pages/patient/test-run.page').then((m) => m.TestRunPage),
      },
    ],
  },
  {
    path: 'pro',
    canMatch: [roleGuard('professional')],
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: title(ES.proMain.patientsTitle),
        canActivate: [accountReadyGuard],
        loadComponent: () =>
          import('./pages/professional/professional-main.page').then((m) => m.ProfessionalMainPage),
      },
      profile,
      {
        path: 'mfa',
        title: title(ES.mfa.title),
        canActivate: [mfaSetupGuard],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./pages/professional/mfa-setup.page').then((m) => m.MfaSetupPage),
      },
      {
        path: 'patients/new',
        title: title(ES.createPatient.title),
        canActivate: [accountReadyGuard],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./pages/professional/patient-create.page').then((m) => m.PatientCreatePage),
      },
      {
        path: 'patients/:recordId',
        title: title(ES.patientDetail.title),
        canActivate: [accountReadyGuard],
        loadComponent: () =>
          import('./pages/professional/patient-detail.page').then((m) => m.PatientDetailPage),
      },
      {
        path: 'patients/:recordId/edit',
        title: title(ES.editPatient.title),
        canActivate: [accountReadyGuard],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./pages/professional/patient-edit.page').then((m) => m.PatientEditPage),
      },
      {
        path: 'patients/:recordId/results/:type',
        title: title(ES.patientDetail.results),
        canActivate: [accountReadyGuard],
        loadComponent: () =>
          import('./pages/professional/results/patient-test-results.page').then(
            (m) => m.PatientTestResultsPage,
          ),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
