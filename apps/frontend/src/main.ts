// First import: configures zod before any schema is used (no eval, D-076).
import './zod-config';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

bootstrapApplication(App, appConfig).catch((error: unknown) => {
  // Nothing else can report a bootstrap failure.
  // eslint-disable-next-line no-console
  console.error(error);
});
