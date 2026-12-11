import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeEs from '@angular/common/locales/es';
import {
  type ApplicationConfig,
  inject,
  LOCALE_ID,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/provide';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthService } from './core/auth/auth.service';

registerLocaleData(localeEs, 'es-ES');

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor])),
    // useSetInputAPI: modal components receive their props through signal inputs.
    provideIonicAngular({ mode: 'md', useSetInputAPI: true }),
    { provide: LOCALE_ID, useValue: 'es-ES' },
    // Restore the session from the refresh cookie before the first navigation, so guards and
    // page reloads see the logged-in user.
    provideAppInitializer(() => inject(AuthService).restoreSession()),
  ],
};
