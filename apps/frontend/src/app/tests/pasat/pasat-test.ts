import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import {
  defaultRng,
  generatePasatStimuli,
  PASAT_CONFIG,
  REAL_STIMULI,
  type Rng,
  scorePasat,
  type TestMode,
} from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { DIGIT_AUDIO } from '../digit-audio';
import { type TestOutcome } from '../test-outcome';
import { now, TestTimers } from '../test-timers';
import { TimeBar } from '../ui/test-widgets';

const BUTTONS = Array.from(
  { length: PASAT_CONFIG.answerMax - PASAT_CONFIG.answerMin + 1 },
  (_, i) => PASAT_CONFIG.answerMin + i,
);

/**
 * Paced Auditory Serial Addition Test (original design, figure 18): a digit every 5 s; add
 * each digit to the previous one. Timeline in D-015.
 */
@Component({
  selector: 'em-pasat-test',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeBar],
  templateUrl: './pasat-test.html',
  styleUrl: './pasat-test.scss',
})
export class PasatTest implements OnInit {
  readonly mode = input.required<TestMode>();
  readonly rng = input<Rng>(defaultRng);
  readonly completed = output<TestOutcome<'pasat'>>();

  protected readonly t = ES.pasat;
  protected readonly buttons = BUTTONS;
  /** Sum being answered (index into answers); -1 before the second digit. */
  protected readonly currentItem = signal(-1);
  protected readonly locked = signal(true);
  protected readonly pressed = signal<number | null>(null);
  protected readonly blinking = signal(false);
  protected readonly remaining = signal(0);

  private readonly audio = inject(DIGIT_AUDIO);
  private readonly timers = new TestTimers(inject(DestroyRef));
  private stimuli: number[] = [];
  private answers: (number | null)[] = [];
  private responseMs: (number | null)[] = [];
  private startedAt = 0;
  private windowStart = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.audio.stop();
    });
  }

  ngOnInit(): void {
    const digits = PASAT_CONFIG[this.mode()].digits;
    const interval = PASAT_CONFIG.intervalMs;
    // Real test: the stimuli of the server's seed (D-085); a trial makes up its own.
    this.stimuli =
      this.mode() === 'real'
        ? REAL_STIMULI.pasat(this.rng(), [])
        : generatePasatStimuli(this.rng(), digits);
    this.answers = Array<number | null>(digits - 1).fill(null);
    this.responseMs = Array<number | null>(digits - 1).fill(null);
    const answeringSeconds = ((digits - 1) * interval) / 1000;
    this.remaining.set(answeringSeconds);
    this.startedAt = now();

    // Every event is scheduled from the start time, so delays never accumulate.
    const at = (ms: number, callback: () => void): void => {
      this.timers.after(this.startedAt + ms - now(), callback);
    };
    for (let i = 0; i < digits; i++) {
      at(i * interval, () => {
        this.present(i);
      });
    }
    at(digits * interval, () => {
      this.finish();
    });
    this.timers.every(250, () => {
      const answering = (now() - this.startedAt - interval) / 1000;
      this.remaining.set(Math.max(0, answeringSeconds - Math.max(0, answering)));
    });
  }

  protected press(value: number): void {
    const item = this.currentItem();
    if (this.locked() || item < 0) return;
    const elapsed = Math.round(now() - this.windowStart);
    this.answers[item] = value;
    this.responseMs[item] = Math.min(Math.max(0, elapsed), PASAT_CONFIG.intervalMs - 1);
    this.locked.set(true);
    this.pressed.set(value);
  }

  private present(index: number): void {
    const digit = this.stimuli[index];
    if (digit !== undefined) this.audio.playDigit(digit);
    if (index === 0) return;
    // A new sum starts: unlock the matrix and blink it.
    this.windowStart = now();
    this.currentItem.set(index - 1);
    this.pressed.set(null);
    this.locked.set(false);
    this.blinking.set(true);
    this.timers.after(PASAT_CONFIG.blinkMs, () => {
      this.blinking.set(false);
    });
  }

  private finish(): void {
    this.timers.clearAll();
    this.locked.set(true);
    this.remaining.set(0);
    const raw = { stimuli: this.stimuli, answers: this.answers, responseMs: this.responseMs };
    const score = scorePasat(raw);
    this.completed.emit({
      type: 'pasat',
      mode: this.mode(),
      submission: this.mode() === 'real' ? raw : null,
      local: { score: score.total_result, maxScore: this.answers.length, pending: false },
    });
  }
}
