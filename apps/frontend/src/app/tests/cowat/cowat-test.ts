import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import {
  COWAT_CONFIG,
  type CowatCategory,
  type CowatRealCategory,
  defaultRng,
  REAL_STIMULI,
  type Rng,
  scoreCowat,
  scoreCowatCategory,
  type TestMode,
  tokenizeCowatTranscript,
} from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { type RecognitionSession, SPEECH_RECOGNIZER } from '../speech-recognizer';
import { type TestOutcome } from '../test-outcome';
import { now, TestTimers } from '../test-timers';
import { TimeBar } from '../ui/test-widgets';

/** Errors after which restarting the recognizer is pointless. */
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture']);
/** How long to wait for the last transcription after stopping a category. */
const FLUSH_MS = 1500;

/**
 * Controlled Oral Word Association Test (original design, figure 24): one minute per category
 * (animals, P, P without E) in random order; words appear as they are recognised.
 */
@Component({
  selector: 'em-cowat-test',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeBar],
  templateUrl: './cowat-test.html',
  styleUrl: './cowat-test.scss',
})
export class CowatTest implements OnInit {
  readonly mode = input.required<TestMode>();
  readonly rng = input<Rng>(defaultRng);
  readonly completed = output<TestOutcome<'cowat'>>();

  protected readonly t = ES.cowat;
  protected readonly categories = signal<CowatCategory[]>([]);
  protected readonly index = signal(0);
  protected readonly finals = signal<string[]>([]);
  protected readonly interim = signal('');
  protected readonly remaining = signal(0);
  protected readonly micError = signal(false);
  protected readonly category = computed(() => this.categories()[this.index()]);
  protected readonly words = computed(() => tokenizeCowatTranscript(this.finals()));
  protected readonly interimWords = computed(() => tokenizeCowatTranscript([this.interim()]));

  private readonly recognizer = inject(SPEECH_RECOGNIZER);
  private readonly timers = new TestTimers(inject(DestroyRef));
  private readonly collected: string[][] = [];
  private session: RecognitionSession | null = null;
  /** True while the category's minute is running (the recognizer is restarted if it stops). */
  private listening = false;
  private onStopped: (() => void) | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.listening = false;
      this.session?.abort();
    });
  }

  ngOnInit(): void {
    // Real test: the stimuli of the server's seed (D-085); a trial makes up its own.
    this.categories.set(
      this.mode() === 'real'
        ? REAL_STIMULI.cowat(this.rng(), [])
        : [...COWAT_CONFIG.trialCategories],
    );
    this.startCategory(0);
  }

  private seconds(): number {
    return this.mode() === 'real'
      ? COWAT_CONFIG.categorySeconds
      : COWAT_CONFIG.trialCategorySeconds;
  }

  private startCategory(index: number): void {
    this.index.set(index);
    this.finals.set([]);
    this.interim.set('');
    this.listening = true;
    this.listen();
    const seconds = this.seconds();
    const startedAt = now();
    this.remaining.set(seconds);
    const ticker = this.timers.every(250, () => {
      const left = seconds - (now() - startedAt) / 1000;
      this.remaining.set(Math.max(0, left));
      if (left <= 0) {
        this.timers.cancel(ticker);
        void this.endCategory(index);
      }
    });
  }

  private listen(): void {
    try {
      this.session = this.recognizer.createSession(
        { continuous: true, interimResults: true },
        {
          onResult: (text, isFinal) => {
            if (isFinal) {
              this.finals.update((finals) =>
                finals.length < COWAT_CONFIG.maxChunksPerCategory
                  ? [...finals, text.slice(0, COWAT_CONFIG.maxChunkLength)]
                  : finals,
              );
              this.interim.set('');
            } else {
              this.interim.set(text);
            }
          },
          onEnd: () => {
            if (this.listening && !this.micError()) {
              // The browser stopped early (silence, network): keep listening until time is up.
              this.listen();
            } else {
              this.onStopped?.();
            }
          },
          onError: (error) => {
            if (FATAL_ERRORS.has(error)) this.micError.set(true);
          },
        },
      );
      this.session.start();
    } catch {
      this.micError.set(true);
    }
  }

  private async endCategory(index: number): Promise<void> {
    this.listening = false;
    await new Promise<void>((resolve) => {
      const timeout = this.timers.after(FLUSH_MS, resolve);
      this.onStopped = () => {
        this.timers.cancel(timeout);
        resolve();
      };
      this.session?.stop();
    });
    this.onStopped = null;
    // Words still being transcribed when the time ran out also count.
    const leftover = this.interim().trim().slice(0, COWAT_CONFIG.maxChunkLength);
    const finals = this.finals();
    this.collected[index] =
      leftover && finals.length < COWAT_CONFIG.maxChunksPerCategory
        ? [...finals, leftover]
        : [...finals];
    if (index + 1 < this.categories().length) {
      this.startCategory(index + 1);
    } else {
      this.finish();
    }
  }

  private finish(): void {
    this.timers.clearAll();
    if (this.mode() === 'trial') {
      const category = this.categories()[0] ?? 'palabrasD';
      const result = scoreCowatCategory(category, this.collected[0] ?? []);
      this.completed.emit({
        type: 'cowat',
        mode: 'trial',
        submission: null,
        local: { score: result.valid.length, maxScore: null, pending: false },
      });
      return;
    }
    const order = this.categories() as CowatRealCategory[];
    const chunks = (category: CowatRealCategory): string[] =>
      this.collected[order.indexOf(category)] ?? [];
    const raw = {
      categoryOrder: order,
      responses: {
        animales: chunks('animales'),
        palabrasP: chunks('palabrasP'),
        palabrasPsinE: chunks('palabrasPsinE'),
      },
    };
    const score = scoreCowat(raw);
    this.completed.emit({
      type: 'cowat',
      mode: 'real',
      submission: raw,
      local: {
        score: score.animalesCount + score.palabrasPCount + score.palabrasPsinECount,
        maxScore: null,
        pending: false,
      },
    });
  }
}
