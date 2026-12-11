/** Shape of the build-time environment (kept apart so fileReplacements cannot make it circular). */
export interface Environment {
  production: boolean;
  /** Always same-origin `/api` (proxied by nginx/Apache in production, by `ng serve` in dev). */
  apiUrl: string;
  /**
   * E2E test mode: replaces the Web Speech API and audio with injectable fakes.
   * Only ever true in the development build.
   */
  e2eFakeSpeech: boolean;
  /**
   * D-014: the browser's cloud speech recognition (audio sent to the browser vendor) is only used
   * when explicitly authorised by the data controller. On-device recognition is always preferred.
   */
  allowCloudSpeechRecognition: boolean;
  /** Max time waiting for the server when restoring a session on start-up. */
  startupTimeoutMs: number;
}
