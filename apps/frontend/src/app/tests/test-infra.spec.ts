import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DIGIT_AUDIO } from './digit-audio';
import { environment } from '../../environments/environment';
import {
  type RecognitionHandlers,
  SPEECH_INSTALL_TIMEOUT_MS,
  SPEECH_RECOGNIZER,
} from './speech-recognizer';
import { TestAssetsService } from './test-assets.service';
import { isE2eMode, parseTestMode, parseTestType } from './test-catalog';

type Win = Record<string, unknown>;
const win = window as unknown as Win;

/** Minimal stand-in for the browser's SpeechRecognition. */
class NativeRecognitionStub {
  static instances: NativeRecognitionStub[] = [];
  static status = 'available';
  static available = vi.fn(() => Promise.resolve(NativeRecognitionStub.status));
  static install = vi.fn(() => Promise.resolve(true));
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  processLocally = false;
  onresult: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    NativeRecognitionStub.instances.push(this);
  }
}

const handlers = (): RecognitionHandlers & { results: [string, boolean][] } => {
  const results: [string, boolean][] = [];
  return {
    results,
    onResult: (text, isFinal) => results.push([text, isFinal]),
    onEnd: vi.fn(),
    onError: vi.fn(),
  };
};

describe('test infrastructure', () => {
  afterEach(() => {
    delete win['SpeechRecognition'];
    delete win['__EM_E2E__'];
    delete win['__emFakeSpeech'];
    delete win['__emAudio'];
    NativeRecognitionStub.instances = [];
    NativeRecognitionStub.status = 'available';
  });

  it('parses route values', () => {
    expect(parseTestType('jlo')).toBe('jlo');
    expect(parseTestType('dkefs')).toBeNull();
    expect(parseTestMode('real')).toBe('real');
    expect(parseTestMode(undefined)).toBeNull();
  });

  describe('browser speech recognizer', () => {
    it('reports an unsupported browser', async () => {
      expect(await TestBed.inject(SPEECH_RECOGNIZER).availability()).toBe('unsupported');
      expect(() =>
        TestBed.inject(SPEECH_RECOGNIZER).createSession(
          { continuous: false, interimResults: false },
          handlers(),
        ),
      ).toThrow();
    });

    it('prefers on-device recognition in Spanish and merges interim results', async () => {
      win['SpeechRecognition'] = NativeRecognitionStub;
      NativeRecognitionStub.status = 'downloadable';
      const recognizer = TestBed.inject(SPEECH_RECOGNIZER);
      expect(await recognizer.availability()).toBe('local');
      expect(NativeRecognitionStub.install).toHaveBeenCalled();

      const h = handlers();
      const session = recognizer.createSession({ continuous: true, interimResults: true }, h);
      const native = NativeRecognitionStub.instances[0]!;
      expect(native).toMatchObject({ lang: 'es-ES', continuous: true, processLocally: true });
      session.start();
      expect(native.start).toHaveBeenCalled();
      const result = (text: string, isFinal: boolean) =>
        Object.assign([{ transcript: text }], { isFinal });
      native.onresult?.({
        resultIndex: 0,
        results: Object.assign(
          [result('perro', true), result('ga', false), result('to', false)],
          {},
        ),
      });
      expect(h.results).toEqual([
        ['perro', true],
        ['ga to', false],
      ]);
      native.onerror?.({ error: 'no-speech' });
      expect(h.onError).toHaveBeenCalledWith('no-speech');
      session.stop();
      session.abort();
      native.onend?.();
      expect(h.onEnd).toHaveBeenCalled();
    });

    it('reports a language pack still installing when the cloud is not allowed', async () => {
      vi.useFakeTimers();
      const cloud = environment.allowCloudSpeechRecognition;
      environment.allowCloudSpeechRecognition = false;
      try {
        win['SpeechRecognition'] = NativeRecognitionStub;
        NativeRecognitionStub.status = 'downloadable';
        NativeRecognitionStub.install.mockImplementationOnce(
          () => new Promise<boolean>(() => undefined),
        );
        const preparing = TestBed.inject(SPEECH_RECOGNIZER).availability();
        await vi.advanceTimersByTimeAsync(SPEECH_INSTALL_TIMEOUT_MS);
        expect(await preparing).toBe('preparing');
        // An install the browser refuses is not «preparing».
        NativeRecognitionStub.install.mockImplementationOnce(() => Promise.resolve(false));
        expect(await TestBed.inject(SPEECH_RECOGNIZER).availability()).toBe('not-allowed');
      } finally {
        environment.allowCloudSpeechRecognition = cloud;
        vi.useRealTimers();
      }
    });

    it('does not wait forever for a language pack that never installs', async () => {
      vi.useFakeTimers();
      try {
        win['SpeechRecognition'] = NativeRecognitionStub;
        NativeRecognitionStub.status = 'downloadable';
        NativeRecognitionStub.install.mockImplementationOnce(
          () => new Promise<boolean>(() => undefined),
        );
        const result = TestBed.inject(SPEECH_RECOGNIZER).availability();
        await vi.advanceTimersByTimeAsync(SPEECH_INSTALL_TIMEOUT_MS);
        // Not ready on the device: the cloud policy decides (allowed in development).
        expect(await result).toBe('cloud');
      } finally {
        vi.useRealTimers();
      }
    });

    it('falls back to the cloud service only when configuration allows it', async () => {
      win['SpeechRecognition'] = NativeRecognitionStub;
      NativeRecognitionStub.status = 'unavailable';
      // The development environment allows it (production does not, D-014).
      expect(await TestBed.inject(SPEECH_RECOGNIZER).availability()).toBe('cloud');
    });
  });

  describe('E2E fakes', () => {
    beforeEach(() => {
      win['__EM_E2E__'] = true;
    });

    it('are only used when the page asks for them', () => {
      expect(isE2eMode()).toBe(true);
    });

    it('let Playwright speak to the recognizer', async () => {
      const recognizer = TestBed.inject(SPEECH_RECOGNIZER);
      const speech = win['__emFakeSpeech'] as {
        say(text: string, isFinal?: boolean): void;
        isListening(): boolean;
      };
      expect(await recognizer.availability()).toBe('local');
      const h = handlers();
      const session = recognizer.createSession({ continuous: false, interimResults: false }, h);
      expect(speech.isListening()).toBe(false);
      session.start();
      expect(speech.isListening()).toBe(true);
      speech.say('ga', false);
      speech.say('gato');
      expect(h.results).toEqual([
        ['ga', false],
        ['gato', true],
      ]);
      expect(h.onEnd).toHaveBeenCalledTimes(1);
      expect(speech.isListening()).toBe(false);
    });

    it('record the sounds instead of playing them', async () => {
      const audio = TestBed.inject(DIGIT_AUDIO);
      await audio.preload();
      audio.playDigit(4);
      audio.beep();
      audio.stop();
      expect(win['__emAudio']).toEqual({ digits: [4], beeps: 1 });
    });
  });

  describe('TestAssetsService', () => {
    let http: HttpTestingController;
    let service: TestAssetsService;
    const items = (prefix: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `${prefix}${String(i)}`,
        file: `${String(i)}.svg`,
      }));

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpTestingController);
      service = TestBed.inject(TestAssetsService);
    });

    it('loads each manifest once and checks the number of stimuli', async () => {
      const real = service.sdmtSymbols('real');
      http
        .expectOne('assets/sdmt/manifest.json')
        .flush({ real: items('s', 9), trial: items('t', 8) });
      expect(await real).toHaveLength(9);
      await expect(service.sdmtSymbols('trial')).rejects.toThrow(/9 distinct items/);
      http.verify();
    });

    it('downloads the manifest again after a failure', async () => {
      const first = service.bvmtFigures('trial');
      http
        .expectOne('assets/bvmt/manifest.json')
        .flush('', { status: 404, statusText: 'Not found' });
      await expect(first).rejects.toBeTruthy();
      const second = service.bvmtFigures('trial');
      http
        .expectOne('assets/bvmt/manifest.json')
        .flush({ real: items('r', 6), trial: items('t', 6) });
      expect(await second).toHaveLength(6);
    });
  });
});
