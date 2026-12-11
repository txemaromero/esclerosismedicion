import { InjectionToken } from '@angular/core';
import { environment } from '../../environments/environment';
import { isE2eMode } from './test-catalog';

/**
 * - `local`: on-device recognition (audio stays on the device).
 * - `cloud`: the browser's service, only if authorised by configuration (D-014).
 * - `preparing`: the on-device language pack is still downloading; try again later (D-077).
 * - `not-allowed`: recognition exists but only in the cloud, and it is not authorised.
 * - `unsupported`: no Web Speech API.
 */
export type SpeechAvailability = 'local' | 'cloud' | 'preparing' | 'not-allowed' | 'unsupported';

export interface RecognitionHandlers {
  onResult(text: string, isFinal: boolean): void;
  onEnd(): void;
  onError(error: string): void;
}

export interface RecognitionSession {
  start(): void;
  /** Stops listening; pending audio is still transcribed. */
  stop(): void;
  /** Stops immediately, discarding pending audio. */
  abort(): void;
}

export interface SpeechRecognizer {
  availability(): Promise<SpeechAvailability>;
  createSession(
    options: { continuous: boolean; interimResults: boolean },
    handlers: RecognitionHandlers,
  ): RecognitionSession;
}

// --- Minimal typing of the Web Speech API (not fully covered by lib.dom) ----------------------

interface SpeechResultList {
  readonly length: number;
  [index: number]: { readonly isFinal: boolean; readonly [index: number]: { transcript: string } };
}

interface NativeRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((event: { resultIndex: number; results: SpeechResultList }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type LocalStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface NativeRecognitionCtor {
  new (): NativeRecognition;
  /** Newer Chromium: on-device recognition availability and language pack install. */
  available?(options: { langs: string[]; processLocally: boolean }): Promise<LocalStatus>;
  install?(options: { langs: string[]; processLocally: boolean }): Promise<boolean>;
}

const LANG = 'es-ES';

/**
 * Real browsers may take long to answer: `install()` downloads a language pack and, in some
 * browsers, never settles. Past these limits the check goes on as if on-device recognition were
 * not ready (the download can still finish for a later visit), so the instructions page never
 * stays on «Comprobando…» (D-077).
 */
export const SPEECH_AVAILABLE_TIMEOUT_MS = 5_000;
export const SPEECH_INSTALL_TIMEOUT_MS = 30_000;

const TIMED_OUT = Symbol('timed out');

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => {
      resolve(TIMED_OUT);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

function nativeCtor(): NativeRecognitionCtor | null {
  const w = window as {
    SpeechRecognition?: NativeRecognitionCtor;
    webkitSpeechRecognition?: NativeRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

class BrowserSpeechRecognizer implements SpeechRecognizer {
  private mode: SpeechAvailability | null = null;

  async availability(): Promise<SpeechAvailability> {
    const ctor = nativeCtor();
    if (!ctor) return (this.mode = 'unsupported');
    let installing = false;
    if (typeof ctor.available === 'function') {
      try {
        const options = { langs: [LANG], processLocally: true };
        let status = await withTimeout(ctor.available(options), SPEECH_AVAILABLE_TIMEOUT_MS);
        if ((status === 'downloadable' || status === 'downloading') && ctor.install) {
          const installed = await withTimeout(ctor.install(options), SPEECH_INSTALL_TIMEOUT_MS);
          if (installed === true) status = 'available';
          else installing = installed === TIMED_OUT;
        }
        if (status === 'available') return (this.mode = 'local');
      } catch {
        // Fall through to the cloud policy.
      }
    }
    if (environment.allowCloudSpeechRecognition) return (this.mode = 'cloud');
    return (this.mode = installing ? 'preparing' : 'not-allowed');
  }

  createSession(
    options: { continuous: boolean; interimResults: boolean },
    handlers: RecognitionHandlers,
  ): RecognitionSession {
    const ctor = nativeCtor();
    if (!ctor || (this.mode !== 'local' && this.mode !== 'cloud')) {
      throw new Error('Speech recognition is not available');
    }
    const recognition = new ctor();
    recognition.lang = LANG;
    recognition.continuous = options.continuous;
    recognition.interimResults = options.interimResults;
    recognition.maxAlternatives = 1;
    if (this.mode === 'local') recognition.processLocally = true;
    recognition.onresult = (event) => {
      // Finals one by one; the pending (interim) results as a single text.
      const interim: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result?.[0]?.transcript ?? '';
        if (result?.isFinal) handlers.onResult(text, true);
        else if (result) interim.push(text);
      }
      if (interim.length > 0) handlers.onResult(interim.join(' '), false);
    };
    recognition.onend = () => {
      handlers.onEnd();
    };
    recognition.onerror = (event) => {
      handlers.onError(event.error);
    };
    return {
      start: () => {
        recognition.start();
      },
      stop: () => {
        recognition.stop();
      },
      abort: () => {
        recognition.abort();
      },
    };
  }
}

/**
 * E2E fake. Playwright drives it with
 * `window.__emFakeSpeech.say('gato')` (final result) or `say('ga', false)` (interim).
 */
class FakeSpeechRecognizer implements SpeechRecognizer {
  private readonly listening = new Set<{ handlers: RecognitionHandlers; continuous: boolean }>();

  constructor() {
    (window as { __emFakeSpeech?: unknown }).__emFakeSpeech = {
      say: (text: string, isFinal = true) => {
        for (const session of [...this.listening]) {
          session.handlers.onResult(text, isFinal);
          if (isFinal && !session.continuous) {
            this.listening.delete(session);
            session.handlers.onEnd();
          }
        }
      },
      isListening: () => this.listening.size > 0,
    };
  }

  availability(): Promise<SpeechAvailability> {
    return Promise.resolve('local');
  }

  createSession(
    options: { continuous: boolean; interimResults: boolean },
    handlers: RecognitionHandlers,
  ): RecognitionSession {
    const session = { handlers, continuous: options.continuous };
    const end = () => {
      if (this.listening.delete(session)) handlers.onEnd();
    };
    return {
      start: () => {
        this.listening.add(session);
      },
      stop: end,
      abort: end,
    };
  }
}

export const SPEECH_RECOGNIZER = new InjectionToken<SpeechRecognizer>('SPEECH_RECOGNIZER', {
  providedIn: 'root',
  factory: () => (isE2eMode() ? new FakeSpeechRecognizer() : new BrowserSpeechRecognizer()),
});
