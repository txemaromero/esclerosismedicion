import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { type OutputEmitterRef, type Type } from '@angular/core';
import {
  CLNT_CONFIG,
  CLNT_MANIFEST,
  clntHint,
  COWAT_CONFIG,
  type CowatCategory,
  JLO_CONFIG,
  matchesIssuedStimuli,
  PASAT_CONFIG,
  realStimuliFor,
  SDMT_CONFIG,
  seededRng,
  type TestType,
  testSubmissionSchemas,
} from '@esclerosismedicion/shared';
import { FakeUiService, TestDigitAudio, TestSpeechRecognizer } from '../../testing/fakes';
import { UiService } from '../core/ui/ui.service';
import { BvmtTest } from './bvmt/bvmt-test';
import { ClntTest } from './clnt/clnt-test';
import { CowatTest } from './cowat/cowat-test';
import { DIGIT_AUDIO } from './digit-audio';
import { JloTest } from './jlo/jlo-test';
import { PasatTest } from './pasat/pasat-test';
import { SdmtTest } from './sdmt/sdmt-test';
import { SPEECH_RECOGNIZER } from './speech-recognizer';
import { type TestOutcome } from './test-outcome';
import { TestTimers } from './test-timers';

const assets = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-0${String(i + 1)}`,
    file: `assets/${prefix}/${String(i + 1)}.svg`,
  }));

/**
 * The emitted submission must pass the same schema the server applies and, for a real test run
 * with `seededRng(seed)`, carry the stimuli the server issues for that seed (D-085).
 */
function expectValidSubmission(type: TestType, submission: unknown, seed?: number): void {
  const result = testSubmissionSchemas[type].safeParse(submission);
  expect(result.error?.issues ?? []).toEqual([]);
  if (seed !== undefined && result.success) {
    expect(matchesIssuedStimuli(type, seed, result.data)).toBe(true);
  }
}

interface Rendered<A> {
  fixture: ComponentFixture<unknown>;
  api: A;
  outcomes: TestOutcome[];
}

/** Creates a test component without its template, collecting what it emits. */
function render<A>(component: Type<unknown>, inputs: Record<string, unknown>): Rendered<A> {
  TestBed.overrideComponent(component, { set: { template: '', imports: [] } });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const outcomes: TestOutcome[] = [];
  (fixture.componentInstance as { completed: OutputEmitterRef<TestOutcome> }).completed.subscribe(
    (outcome) => outcomes.push(outcome),
  );
  fixture.detectChanges();
  return { fixture, api: fixture.componentInstance as A, outcomes };
}

describe('test components', () => {
  let audio: TestDigitAudio;
  let recognizer: TestSpeechRecognizer;
  let ui: FakeUiService;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'],
    });
    audio = new TestDigitAudio();
    recognizer = new TestSpeechRecognizer();
    ui = new FakeUiService();
    TestBed.configureTestingModule({
      providers: [
        { provide: DIGIT_AUDIO, useValue: audio },
        { provide: SPEECH_RECOGNIZER, useValue: recognizer },
        { provide: UiService, useValue: ui },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('TestTimers', () => {
    it('runs, cancels and clears timeouts and intervals', () => {
      const timers = new TestTimers();
      const once = vi.fn();
      const cancelled = vi.fn();
      const repeated = vi.fn();
      timers.after(100, once);
      timers.cancel(timers.after(100, cancelled));
      timers.every(50, repeated);
      vi.advanceTimersByTime(200);
      expect(once).toHaveBeenCalledTimes(1);
      expect(cancelled).not.toHaveBeenCalled();
      expect(repeated).toHaveBeenCalledTimes(4);
      timers.clearAll();
      vi.advanceTimersByTime(200);
      expect(repeated).toHaveBeenCalledTimes(4);
    });
  });

  describe('JloTest', () => {
    interface Api {
      items(): { correctLines: [number, number] }[];
      index(): number;
      warning(): boolean;
      toggle(line: number): void;
      continue(): void;
    }

    it('requires exactly two lines and emits the real answers', () => {
      const { api, outcomes } = render<Api>(JloTest, { mode: 'real', rng: seededRng(1) });
      expect(api.items()).toHaveLength(JLO_CONFIG.real.items);
      api.toggle(1);
      api.continue();
      expect(api.warning()).toBe(true);
      api.toggle(1); // deselect
      for (const item of api.items()) {
        const [first, second] = item.correctLines;
        api.toggle(second);
        api.toggle(first);
        api.continue();
      }
      const [outcome] = outcomes;
      expect(outcome?.local).toEqual({ score: 60, maxScore: 60, pending: false });
      expectValidSubmission('jlo', outcome?.submission, 1);
    });

    it('does not send trials', () => {
      const { api, outcomes } = render<Api>(JloTest, { mode: 'trial', rng: seededRng(2) });
      for (let i = 0; i < JLO_CONFIG.trial.items; i++) {
        api.toggle(1);
        api.toggle(2);
        api.continue();
      }
      expect(outcomes[0]?.submission).toBeNull();
      expect(outcomes[0]?.local.maxScore).toBe(JLO_CONFIG.trial.items * 2);
    });
  });

  describe('SdmtTest', () => {
    interface Api {
      values(): (number | null)[];
      nextIndex(): number;
      activeCell(): number | null;
      canOpen(index: number): boolean;
      open(index: number): void;
      choose(digit: number): void;
    }

    it('fills cells in order, allows correcting the last one and stops at the time limit', () => {
      const { api, outcomes } = render<Api>(SdmtTest, {
        mode: 'real',
        symbols: assets('sdmt', 9),
        rng: seededRng(3),
      });
      expect(api.canOpen(1)).toBe(false);
      api.open(1);
      expect(api.activeCell()).toBeNull();
      api.open(0);
      api.choose(4);
      vi.advanceTimersByTime(1000);
      api.open(1);
      api.choose(7);
      api.open(0); // the previous one can no longer be changed
      expect(api.activeCell()).toBeNull();
      api.open(1);
      api.choose(2);
      expect(api.values().slice(0, 3)).toEqual([4, 2, null]);
      vi.advanceTimersByTime(SDMT_CONFIG.real.durationSeconds * 1000);
      const outcome = outcomes[0];
      expectValidSubmission('sdmt', outcome?.submission, 3);
      const answers = (outcome?.submission as { answers: { value: number }[] }).answers;
      expect(answers.map((a) => a.value)).toEqual([4, 2]);
      api.open(2);
      expect(api.activeCell()).toBeNull();
    });

    it('ends when every trial cell is filled', () => {
      const { api, outcomes } = render<Api>(SdmtTest, {
        mode: 'trial',
        symbols: assets('sdmt', 9),
        rng: seededRng(4),
      });
      for (let i = 0; i < SDMT_CONFIG.trial.items; i++) {
        api.open(i);
        api.choose(1);
      }
      expect(outcomes).toHaveLength(1);
      expect(outcomes[0]?.submission).toBeNull();
    });
  });

  describe('PasatTest', () => {
    interface Api {
      currentItem(): number;
      locked(): boolean;
      press(value: number): void;
    }

    it('plays a digit every interval and keeps only the first answer of each sum', () => {
      const { api, outcomes, fixture } = render<Api>(PasatTest, {
        mode: 'real',
        rng: seededRng(5),
      });
      vi.advanceTimersByTime(0);
      expect(audio.digits).toHaveLength(1);
      expect(api.locked()).toBe(true);
      api.press(5); // before the first sum: ignored
      vi.advanceTimersByTime(PASAT_CONFIG.intervalMs);
      expect(audio.digits).toHaveLength(2);
      expect(api.currentItem()).toBe(0);
      vi.advanceTimersByTime(1200);
      api.press(audio.digits[0]! + audio.digits[1]!);
      api.press(3);
      expect(api.locked()).toBe(true);
      vi.advanceTimersByTime(PASAT_CONFIG.intervalMs * PASAT_CONFIG.real.digits);
      expect(audio.digits).toHaveLength(PASAT_CONFIG.real.digits);
      const outcome = outcomes[0];
      expectValidSubmission('pasat', outcome?.submission, 5);
      const raw = outcome?.submission as {
        answers: (number | null)[];
        responseMs: (number | null)[];
      };
      expect(raw.answers[0]).toBe(audio.digits[0]! + audio.digits[1]!);
      expect(raw.responseMs[0]).toBe(1200);
      expect(raw.answers.slice(1).every((a) => a === null)).toBe(true);
      expect(outcome?.local).toEqual({
        score: 1,
        maxScore: PASAT_CONFIG.real.digits - 1,
        pending: false,
      });
      fixture.destroy();
      expect(audio.stopped).toBe(1);
    });

    it('stops scheduling digits when it is left', () => {
      const { fixture } = render<Api>(PasatTest, { mode: 'trial', rng: seededRng(6) });
      vi.advanceTimersByTime(PASAT_CONFIG.intervalMs);
      fixture.destroy();
      vi.advanceTimersByTime(PASAT_CONFIG.intervalMs * 10);
      expect(audio.digits).toHaveLength(2);
    });
  });

  describe('BvmtTest', () => {
    interface Api {
      phase(): string;
      secondsLeft(): number;
      cells(): { id: string }[];
      send(): Promise<void>;
    }

    it('shows the figures for 10 s, then lets the patient draw until confirming', async () => {
      const { api, outcomes } = render<Api>(BvmtTest, {
        mode: 'real',
        figures: assets('bvmt', 6),
        rng: seededRng(7),
      });
      expect(api.cells()).toHaveLength(6);
      // The layout of the server's seed (D-085).
      const ids = assets('bvmt', 6).map((figure) => figure.id);
      expect(api.cells().map((cell) => cell.id)).toEqual(realStimuliFor('bvmt', 7, ids));
      expect(api.phase()).toBe('memorize');
      vi.advanceTimersByTime(9000);
      expect(api.secondsLeft()).toBe(1);
      vi.advanceTimersByTime(1000);
      expect(api.phase()).toBe('draw');
      ui.confirmAnswer = false;
      await api.send();
      expect(api.phase()).toBe('draw');
      expect(outcomes).toHaveLength(0);
    });
  });

  describe('CowatTest', () => {
    interface Api {
      categories(): CowatCategory[];
      index(): number;
      words(): string[];
      interimWords(): string[];
      micError(): boolean;
    }

    const said: Record<CowatCategory, string> = {
      animales: 'perro, gato y caballo',
      palabrasP: 'pato pera Pablo',
      palabrasPsinE: 'pato piso pera',
      palabrasD: 'dedo dado',
    };

    it('listens one minute per category, restarting the recognizer if it stops early', async () => {
      const { api, outcomes } = render<Api>(CowatTest, { mode: 'real', rng: seededRng(8) });
      const order = api.categories();
      expect([...order].sort()).toEqual([...COWAT_CONFIG.realCategories].sort());
      for (const [i, category] of order.entries()) {
        expect(api.index()).toBe(i);
        expect(recognizer.active.options).toEqual({ continuous: true, interimResults: true });
        recognizer.active.handlers.onResult(said[category], true);
        if (category === 'animales') {
          // Chrome ends continuous recognition after a silence: it must start again.
          const sessions = recognizer.sessions.length;
          recognizer.active.handlers.onEnd();
          expect(recognizer.sessions).toHaveLength(sessions + 1);
          recognizer.active.handlers.onResult('vaca', false);
          expect(api.interimWords()).toEqual(['vaca']);
        }
        await vi.advanceTimersByTimeAsync(COWAT_CONFIG.categorySeconds * 1000);
      }
      const outcome = outcomes[0];
      expectValidSubmission('cowat', outcome?.submission, 8);
      expect(outcome?.submission).toEqual({
        categoryOrder: order,
        responses: {
          // The word still being transcribed when time ran out also counts.
          animales: [said.animales, 'vaca'],
          palabrasP: [said.palabrasP],
          palabrasPsinE: [said.palabrasPsinE],
        },
      });
      // 4 animals, 2 P words (no proper names), 2 P words without E.
      expect(outcome?.local).toEqual({ score: 8, maxScore: null, pending: false });
    });

    it('runs the shorter trial category and reports microphone errors', async () => {
      const { api, outcomes } = render<Api>(CowatTest, { mode: 'trial' });
      expect(api.categories()).toEqual(['palabrasD']);
      recognizer.active.handlers.onResult(said.palabrasD, true);
      expect(api.words()).toEqual(['dedo', 'dado']);
      recognizer.active.handlers.onError('not-allowed');
      recognizer.active.handlers.onEnd();
      expect(api.micError()).toBe(true);
      await vi.advanceTimersByTimeAsync(COWAT_CONFIG.trialCategorySeconds * 1000 + 2000);
      expect(outcomes[0]).toMatchObject({ submission: null, local: { score: 2 } });
    });
  });

  describe('ClntTest', () => {
    interface Api {
      items(): (typeof CLNT_MANIFEST.items)[number][];
      index(): number;
      phase(): string;
      hint(): string | null;
      correct(): boolean;
      noSpeech(): boolean;
      micError(): boolean;
      respond(): void;
    }

    it('beeps, listens once and shows green or red feedback before the next image', () => {
      const { api, outcomes } = render<Api>(ClntTest, { mode: 'trial' });
      const [first, second] = CLNT_MANIFEST.trialItems;
      expect(api.items()).toEqual(CLNT_MANIFEST.trialItems);
      vi.advanceTimersByTime(3000);
      api.respond();
      expect(audio.beeps).toBe(1);
      expect(recognizer.active.options.continuous).toBe(false);
      recognizer.say(`es ${first!.answer}`);
      expect(api.phase()).toBe('feedback');
      expect(api.correct()).toBe(true);
      vi.advanceTimersByTime(CLNT_CONFIG.feedbackMs);
      expect(api.index()).toBe(1);

      // No answer for 20 s: first-letter hint; then a wrong answer.
      vi.advanceTimersByTime(CLNT_CONFIG.hintAfterSeconds * 1000);
      expect(api.hint()).toBe(clntHint(second!));
      api.respond();
      recognizer.say('no lo sé');
      expect(api.correct()).toBe(false);
      vi.advanceTimersByTime(CLNT_CONFIG.feedbackMs);
      expect(outcomes[0]).toMatchObject({ submission: null, local: { score: 1, maxScore: 2 } });
    });

    it('asks again after silence and records a timeout as incorrect', () => {
      const { api, outcomes } = render<Api>(ClntTest, { mode: 'real', rng: seededRng(9) });
      expect(api.items()).toHaveLength(CLNT_CONFIG.real.items);
      api.respond();
      recognizer.active.handlers.onEnd(); // silence: no result
      expect(api.phase()).toBe('waiting');
      expect(api.noSpeech()).toBe(true);
      vi.advanceTimersByTime(CLNT_CONFIG.maxSecondsPerImage * 1000);
      expect(api.phase()).toBe('feedback');
      vi.advanceTimersByTime(CLNT_CONFIG.feedbackMs);
      for (const item of api.items().slice(1)) {
        vi.advanceTimersByTime(2000);
        api.respond();
        recognizer.say(item.answer);
        vi.advanceTimersByTime(CLNT_CONFIG.feedbackMs);
      }
      const outcome = outcomes[0];
      expectValidSubmission('clnt', outcome?.submission, 9);
      const responses = (
        outcome?.submission as {
          responses: { patientAnswer: string; seconds: number; hintShown: boolean }[];
        }
      ).responses;
      expect(responses[0]).toMatchObject({ patientAnswer: '', seconds: 60, hintShown: true });
      expect(responses[1]).toMatchObject({ seconds: 2, hintShown: false });
      expect(outcome?.local.score).toBe(CLNT_CONFIG.real.items - 1);
    });

    it('stops asking when the microphone is blocked', () => {
      const { api } = render<Api>(ClntTest, { mode: 'trial' });
      api.respond();
      recognizer.active.handlers.onError('not-allowed');
      recognizer.active.handlers.onEnd();
      expect(api.micError()).toBe(true);
      api.respond();
      expect(audio.beeps).toBe(1);
    });
  });
});
