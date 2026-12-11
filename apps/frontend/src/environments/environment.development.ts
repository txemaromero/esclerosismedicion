import { type Environment } from './environment.model';

/** Development build (`ng serve`, unit tests, E2E). */
export const environment: Environment = {
  production: false,
  apiUrl: '/api',
  e2eFakeSpeech: true,
  allowCloudSpeechRecognition: true,
  startupTimeoutMs: 5000,
};
