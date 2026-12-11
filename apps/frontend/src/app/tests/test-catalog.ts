import { isTestType, TEST_MODES, type TestMode, type TestType } from '@esclerosismedicion/shared';
import { environment } from '../../environments/environment';

/** What each test needs from the device. */
export const TEST_NEEDS: Record<TestType, { speech: boolean; audio: boolean }> = {
  pasat: { speech: false, audio: true },
  sdmt: { speech: false, audio: false },
  clnt: { speech: true, audio: true },
  cowat: { speech: true, audio: false },
  bvmt: { speech: false, audio: false },
  jlo: { speech: false, audio: false },
};

export function parseTestType(value: unknown): TestType | null {
  return isTestType(value) ? value : null;
}

export function parseTestMode(value: unknown): TestMode | null {
  return (TEST_MODES as readonly unknown[]).includes(value) ? (value as TestMode) : null;
}

/**
 * E2E mode: only in the development build AND when the Playwright script has set
 * `window.__EM_E2E__`, the Web Speech API and audio are replaced by controllable fakes.
 */
export function isE2eMode(): boolean {
  return (
    environment.e2eFakeSpeech &&
    typeof window !== 'undefined' &&
    (window as { __EM_E2E__?: unknown }).__EM_E2E__ === true
  );
}
