import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  type PatientResultEntry,
  seededRng,
  TEST_TYPES,
  type TestAvailabilityResponse,
  type TestType,
} from '@esclerosismedicion/shared';
import {
  apiErrorResponse,
  flushPromises,
  TestDigitAudio,
  TestSpeechRecognizer,
} from '../../../testing/fakes';
import { ES } from '../../i18n/es';
import { DIGIT_AUDIO } from '../../tests/digit-audio';
import { SPEECH_RECOGNIZER } from '../../tests/speech-recognizer';
import { TestApiService } from '../../tests/test-api.service';
import { TestAssetsService } from '../../tests/test-assets.service';
import { type TestOutcome } from '../../tests/test-outcome';
import { buildResultSlides, PatientResultsPage } from './patient-results.page';
import { TestInfoPage } from './test-info.page';
import { type RunnerState, TestRunPage } from './test-run.page';
import { TestSelectionPage } from './test-selection.page';

const entry = (
  type: TestType,
  test_id: number,
  date: string,
  score: number | null = 10,
): PatientResultEntry => ({
  type,
  test_id,
  date,
  puntuacion: score,
  puntuacion_maxima: 20,
  pendiente: score === null,
});

const emptyResults = (): Record<TestType, PatientResultEntry[]> => ({
  pasat: [],
  sdmt: [],
  clnt: [],
  cowat: [],
  bvmt: [],
  jlo: [],
});

/** A `GET /me/test-availability` answer; `waiting` gives the tests not due yet. */
function availability(
  periodDays: number,
  waiting: Partial<Record<TestType, string>>,
): TestAvailabilityResponse {
  const tests = Object.fromEntries(
    TEST_TYPES.map((type) => [
      type,
      { disponible: !waiting[type], disponible_desde: waiting[type] ?? null, dias: periodDays },
    ]),
  ) as TestAvailabilityResponse['tests'];
  return { tests };
}

describe('patient test pages', () => {
  let api: Record<'startSession' | 'submit' | 'results' | 'availability', ReturnType<typeof vi.fn>>;
  let assets: { sdmtSymbols: ReturnType<typeof vi.fn>; bvmtFigures: ReturnType<typeof vi.fn> };
  let recognizer: TestSpeechRecognizer;
  let audio: TestDigitAudio;
  let router: Router;

  beforeEach(() => {
    api = {
      startSession: vi
        .fn()
        .mockResolvedValue({ id: 'session-1', type: 'jlo', seed: 42, expiresAt: '2026-12-11' }),
      submit: vi.fn(),
      results: vi.fn(),
      availability: vi.fn().mockResolvedValue(availability(0, {})),
    };
    assets = { sdmtSymbols: vi.fn(), bvmtFigures: vi.fn() };
    recognizer = new TestSpeechRecognizer();
    audio = new TestDigitAudio();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: TestApiService, useValue: api },
        { provide: TestAssetsService, useValue: assets },
        { provide: SPEECH_RECOGNIZER, useValue: recognizer },
        { provide: DIGIT_AUDIO, useValue: audio },
      ],
    });
    for (const page of [TestRunPage, TestSelectionPage, TestInfoPage, PatientResultsPage]) {
      TestBed.overrideComponent(page, { set: { template: '', imports: [] } });
    }
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  describe('TestRunPage', () => {
    interface RunApi {
      state(): RunnerState;
      unavailableMessage(): string;
      symbols(): unknown[];
      result(): { score: number | null; maxScore: number | null; pending: boolean } | null;
      testRng(): () => number;
      lostMessage(): string;
      images(): unknown;
      startTest(): void;
      onCompleted(outcome: TestOutcome): void;
      save(): Promise<void>;
      back(): Promise<void>;
      hasUnsavedChanges(): boolean;
      unsavedChangesMessage(): { title: string; message: string };
      ionViewWillLeave(): void;
    }

    async function create(type: string, mode = 'trial'): Promise<RunApi> {
      const fixture: ComponentFixture<TestRunPage> = TestBed.createComponent(TestRunPage);
      fixture.componentRef.setInput('type', type);
      fixture.componentRef.setInput('mode', mode);
      fixture.detectChanges();
      await flushPromises();
      return fixture.componentInstance as unknown as RunApi;
    }

    const jloOutcome = (mode: 'trial' | 'real'): TestOutcome => ({
      type: 'jlo',
      mode,
      submission: mode === 'real' ? { items: [] } : null,
      local: { score: 3, maxScore: 4, pending: false },
    });

    it('sends unknown tests or modes back to the selection', async () => {
      await create('dkefs');
      await create('jlo', 'exam');
      expect(router.navigateByUrl).toHaveBeenCalledTimes(2);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/patient/tests', { replaceUrl: true });
    });

    it('loads the stimuli, counts down and shows the local result of a trial', async () => {
      assets.sdmtSymbols.mockResolvedValue([{ id: 'a', file: 'a.svg' }]);
      const page = await create('sdmt');
      expect(assets.sdmtSymbols).toHaveBeenCalledWith('trial');
      expect(page.symbols()).toHaveLength(1);
      expect(page.state()).toBe('countdown');
      expect(page.hasUnsavedChanges()).toBe(true);
      page.startTest();
      expect(page.state()).toBe('running');
      page.onCompleted({ ...jloOutcome('trial'), type: 'sdmt' });
      expect(page.state()).toBe('done');
      expect(page.result()).toEqual({ score: 3, maxScore: 4, pending: false });
      expect(api.submit).not.toHaveBeenCalled();
      // A trial needs no session from the server.
      expect(api.startSession).not.toHaveBeenCalled();
      expect(page.hasUnsavedChanges()).toBe(false);
    });

    it('starts a session for a real test and uses its seed for the stimuli (D-085)', async () => {
      const page = await create('jlo', 'real');
      expect(api.startSession).toHaveBeenCalledWith('jlo');
      expect(page.state()).toBe('countdown');
      const issued = seededRng(42);
      const rng = page.testRng();
      expect([rng(), rng(), rng()]).toEqual([issued(), issued(), issued()]);
    });

    it('explains that a real test is not due yet (D-086)', async () => {
      api.startSession.mockRejectedValueOnce(apiErrorResponse(409, 'TEST_NOT_AVAILABLE'));
      const page = await create('jlo', 'real');
      expect(page.state()).toBe('unavailable');
      expect(page.unavailableMessage()).toBe(ES.apiErrors.TEST_NOT_AVAILABLE);
    });

    it('cannot start a real test without a session', async () => {
      api.startSession.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      const page = await create('jlo', 'real');
      expect(page.state()).toBe('unavailable');
      expect(page.unavailableMessage()).toBe(ES.runner.loadFailed);
    });

    it('saves real tests and shows the score computed by the server, with a retry', async () => {
      const page = await create('jlo', 'real');
      page.startTest();
      api.submit.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      page.onCompleted(jloOutcome('real'));
      await flushPromises();
      expect(page.state()).toBe('failed');
      expect(page.hasUnsavedChanges()).toBe(true);
      expect(page.unsavedChangesMessage().title).toBe(ES.runner.leaveTitle);
      api.submit.mockResolvedValueOnce(entry('jlo', 9, '2026-12-01T10:00:00Z', 50));
      await page.save();
      expect(api.submit).toHaveBeenLastCalledWith('session-1', { items: [] });
      expect(page.state()).toBe('done');
      expect(page.result()).toEqual({ score: 50, maxScore: 20, pending: false });
    });

    it.each([
      [apiErrorResponse(409, 'TEST_SESSION_EXPIRED'), ES.apiErrors.TEST_SESSION_EXPIRED],
      [apiErrorResponse(400, 'VALIDATION_ERROR'), ES.runner.notSaved],
    ])(
      'does not offer a useless retry when the server will never store it (%#)',
      async (error, text) => {
        const page = await create('jlo', 'real');
        page.startTest();
        api.submit.mockRejectedValueOnce(error);
        page.onCompleted(jloOutcome('real'));
        await flushPromises();
        expect(page.state()).toBe('lost');
        expect(page.lostMessage()).toBe(text);
        expect(page.hasUnsavedChanges()).toBe(false);
      },
    );

    it('keeps the BVMT-R images only for trials', async () => {
      assets.bvmtFigures.mockResolvedValue([]);
      const page = await create('bvmt');
      page.startTest();
      page.onCompleted({
        type: 'bvmt',
        mode: 'trial',
        submission: null,
        local: { score: null, maxScore: 12, pending: true },
        images: { grid: 'data:a', drawing: 'data:b' },
      });
      expect(page.images()).toEqual({ grid: 'data:a', drawing: 'data:b' });
    });

    it('explains why a speech test cannot run', async () => {
      recognizer.availabilityResult = 'not-allowed';
      const page = await create('cowat');
      expect(page.state()).toBe('unavailable');
      expect(page.unavailableMessage()).toBe(ES.testInfo.speechNotAllowed);
      recognizer.availabilityResult = 'unsupported';
      expect((await create('clnt')).unavailableMessage()).toBe(ES.testInfo.speechUnsupported);
      recognizer.availabilityResult = 'preparing';
      expect((await create('clnt')).unavailableMessage()).toBe(ES.testInfo.speechPreparing);
    });

    it('reports material that cannot be loaded', async () => {
      audio.preloadResult = Promise.reject(new Error('offline'));
      const page = await create('pasat');
      expect(page.state()).toBe('unavailable');
      expect(page.unavailableMessage()).toBe(ES.runner.loadFailed);
    });

    it('interrupts the test when the patient leaves, and returns to the instructions', async () => {
      const page = await create('jlo');
      page.startTest();
      page.ionViewWillLeave();
      expect(page.state()).toBe('interrupted');
      expect(page.hasUnsavedChanges()).toBe(false);
      await page.back();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/patient/tests/jlo/info', {
        state: { skipUnsavedChanges: true },
      });
    });
  });

  describe('TestSelectionPage', () => {
    type Choices = () => {
      type: TestType;
      availability: { available: boolean; nextAvailableAt: Date | null };
    }[];

    async function choices(): Promise<Choices> {
      const fixture = TestBed.createComponent(TestSelectionPage);
      fixture.detectChanges();
      await flushPromises();
      return (fixture.componentInstance as unknown as { choices: Choices }).choices;
    }

    it('offers every test while there is no period (D-086)', async () => {
      const list = (await choices())();
      expect(api.availability).toHaveBeenCalled();
      expect(list).toHaveLength(6);
      expect(list.every((choice) => choice.availability.available)).toBe(true);
    });

    it('says from when a test done recently can be done again', async () => {
      api.availability.mockResolvedValue(availability(30, { sdmt: '2026-12-31T10:00:00.000Z' }));
      const list = (await choices())();
      const sdmt = list.find((choice) => choice.type === 'sdmt');
      expect(sdmt?.availability).toEqual({
        available: false,
        nextAvailableAt: new Date('2026-12-31T10:00:00.000Z'),
      });
      expect(list.filter((choice) => choice.availability.available)).toHaveLength(5);
    });

    it('never blocks a test because the availability could not be read', async () => {
      api.availability.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      const list = (await choices())();
      expect(list.every((choice) => choice.availability.available)).toBe(true);
    });
  });

  describe('TestInfoPage', () => {
    interface InfoApi {
      needsSpeech(): boolean;
      speech(): string;
      canRun(): boolean;
      canStart(): boolean;
      nextAvailableAt(): Date | null;
      checkSpeech(): void;
    }

    async function create(type: string): Promise<InfoApi> {
      const fixture = TestBed.createComponent(TestInfoPage);
      fixture.componentRef.setInput('type', type);
      fixture.detectChanges();
      await flushPromises();
      return fixture.componentInstance as unknown as InfoApi;
    }

    it('lets tests without speech start at once', async () => {
      const page = await create('sdmt');
      expect(page.needsSpeech()).toBe(false);
      expect(page.canRun()).toBe(true);
      expect(page.canStart()).toBe(true);
    });

    it('keeps the trial open but not the real test before its date (D-086)', async () => {
      api.availability.mockResolvedValue(availability(30, { jlo: '2026-12-31T10:00:00.000Z' }));
      const page = await create('jlo');
      expect(page.nextAvailableAt()).toEqual(new Date('2026-12-31T10:00:00.000Z'));
      expect(page.canRun()).toBe(true);
      expect(page.canStart()).toBe(false);
    });

    it('blocks speech tests without on-device recognition', async () => {
      recognizer.availabilityResult = 'not-allowed';
      const page = await create('clnt');
      expect(page.speech()).toBe('not-allowed');
      expect(page.canRun()).toBe(false);
      recognizer.availabilityResult = 'cloud';
      expect((await create('cowat')).canRun()).toBe(true);
    });

    it('lets the patient check again while the language pack downloads', async () => {
      recognizer.availabilityResult = 'preparing';
      const page = await create('cowat');
      expect(page.speech()).toBe('preparing');
      expect(page.canRun()).toBe(false);
      recognizer.availabilityResult = 'local';
      page.checkSpeech();
      expect(page.speech()).toBe('checking');
      await flushPromises();
      expect(page.speech()).toBe('local');
      expect(page.canRun()).toBe(true);
    });

    it('redirects unknown tests', async () => {
      await create('nope');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/patient/tests', { replaceUrl: true });
    });
  });

  describe('PatientResultsPage', () => {
    it('builds one slide per test done, numbering attempts chronologically', () => {
      const results = emptyResults();
      results.jlo = [
        entry('jlo', 5, '2026-03-01T10:00:00Z'),
        entry('jlo', 2, '2026-01-01T10:00:00Z'),
      ];
      results.pasat = [entry('pasat', 1, '2026-02-01T10:00:00Z', null)];
      const slides = buildResultSlides(results);
      expect(slides.map((slide) => slide.type)).toEqual(['pasat', 'jlo']);
      expect(slides[1]?.attempts.map((a) => [a.test_id, a.attempt])).toEqual([
        [5, 2],
        [2, 1],
      ]);
    });

    interface ResultsApi {
      status(): string;
      index(): number;
      load(): Promise<void>;
      go(step: number): void;
      swipeStart(event: { clientX: number }): void;
      swipeEnd(event: { clientX: number }): void;
    }

    it('moves between slides with the buttons and by swiping, and retries on errors', async () => {
      api.results.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      const fixture = TestBed.createComponent(PatientResultsPage);
      fixture.detectChanges();
      await flushPromises();
      const page = fixture.componentInstance as unknown as ResultsApi;
      expect(page.status()).toBe('error');

      const results = emptyResults();
      results.sdmt = [entry('sdmt', 1, '2026-01-01T10:00:00Z')];
      results.cowat = [entry('cowat', 2, '2026-01-02T10:00:00Z')];
      api.results.mockResolvedValueOnce({ results });
      await page.load();
      expect(page.status()).toBe('ready');
      page.go(-1);
      expect(page.index()).toBe(0);
      page.swipeStart({ clientX: 300 });
      page.swipeEnd({ clientX: 100 });
      expect(page.index()).toBe(1);
      page.go(1);
      expect(page.index()).toBe(1);
      page.swipeStart({ clientX: 100 });
      page.swipeEnd({ clientX: 120 }); // too short: not a swipe
      expect(page.index()).toBe(1);
      page.swipeStart({ clientX: 100 });
      page.swipeEnd({ clientX: 300 });
      expect(page.index()).toBe(0);
    });
  });
});
