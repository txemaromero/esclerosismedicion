import { type Environment } from './environment.model';

/** Production build. */
export const environment: Environment = {
  production: true,
  apiUrl: '/api',
  e2eFakeSpeech: false,
  allowCloudSpeechRecognition: false,
  startupTimeoutMs: 5000,
};
