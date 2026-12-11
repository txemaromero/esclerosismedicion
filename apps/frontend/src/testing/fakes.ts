import { HttpErrorResponse } from '@angular/common/http';
import { type ApiErrorCode } from '@esclerosismedicion/shared';
import { type DigitAudio } from '../app/tests/digit-audio';
import {
  type RecognitionHandlers,
  type RecognitionSession,
  type SpeechAvailability,
  type SpeechRecognizer,
} from '../app/tests/speech-recognizer';

/** Records every dialog instead of showing Ionic overlays. */
export class FakeUiService {
  readonly alerts: { header: string; message: string | string[] }[] = [];
  readonly toasts: string[] = [];
  confirmAnswer = true;

  alert(header: string, message: string | string[]): Promise<void> {
    this.alerts.push({ header, message });
    return Promise.resolve();
  }

  confirm(): Promise<boolean> {
    return Promise.resolve(this.confirmAnswer);
  }

  readonly modals: {
    component: unknown;
    props: Record<string, unknown>;
    options: { wide?: boolean };
  }[] = [];
  /** What the next modals close with. */
  modalResult: unknown = undefined;

  openModal<T = unknown>(
    component: unknown,
    props: Record<string, unknown> = {},
    options: { wide?: boolean } = {},
  ): Promise<T | undefined> {
    this.modals.push({ component, props, options });
    return Promise.resolve(this.modalResult as T | undefined);
  }

  toast(message: string): Promise<void> {
    this.toasts.push(message);
    return Promise.resolve();
  }

  withLoading<T>(_message: string, task: () => Promise<T>): Promise<T> {
    return task();
  }
}

/** An HttpErrorResponse with the API error body. */
export function apiErrorResponse(
  status: number,
  code: ApiErrorCode,
  details?: { path: string; code: string }[],
): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { error: { code, message: 'x', details } } });
}

/** Lets pending promise callbacks run. */
export const flushPromises = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** One recognition session created through {@link TestSpeechRecognizer}. */
export interface TestRecognitionSession {
  options: { continuous: boolean; interimResults: boolean };
  handlers: RecognitionHandlers;
  started: boolean;
  /** Set by stop() or abort(); like the browser, both end the session with `onEnd`. */
  ended: boolean;
}

/** Controllable speech recognizer for unit tests. */
export class TestSpeechRecognizer implements SpeechRecognizer {
  availabilityResult: SpeechAvailability = 'local';
  readonly sessions: TestRecognitionSession[] = [];

  availability(): Promise<SpeechAvailability> {
    return Promise.resolve(this.availabilityResult);
  }

  createSession(
    options: { continuous: boolean; interimResults: boolean },
    handlers: RecognitionHandlers,
  ): RecognitionSession {
    const session: TestRecognitionSession = { options, handlers, started: false, ended: false };
    this.sessions.push(session);
    const end = (): void => {
      if (session.ended) return;
      session.ended = true;
      handlers.onEnd();
    };
    return {
      start: () => {
        session.started = true;
      },
      stop: end,
      abort: end,
    };
  }

  /** The session currently listening. */
  get active(): TestRecognitionSession {
    const session = [...this.sessions].reverse().find((s) => s.started && !s.ended);
    if (!session) throw new Error('No active recognition session');
    return session;
  }

  /** A final result in the active session (non-continuous sessions then end, as in Chrome). */
  say(text: string): void {
    const session = this.active;
    session.handlers.onResult(text, true);
    if (!session.options.continuous && !session.ended) {
      session.ended = true;
      session.handlers.onEnd();
    }
  }
}

/** Records the sounds a test asks for. */
export class TestDigitAudio implements DigitAudio {
  readonly digits: number[] = [];
  beeps = 0;
  stopped = 0;
  preloadResult: Promise<void> = Promise.resolve();

  preload(): Promise<void> {
    return this.preloadResult;
  }

  playDigit(digit: number): void {
    this.digits.push(digit);
  }

  beep(): void {
    this.beeps++;
  }

  stop(): void {
    this.stopped++;
  }
}
