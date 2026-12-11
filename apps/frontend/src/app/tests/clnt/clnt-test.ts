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
import { IonButton } from '@ionic/angular/ion-button';
import {
  CLNT_CONFIG,
  CLNT_MANIFEST,
  type ClntItem,
  type ClntRawResponse,
  clntHint,
  defaultRng,
  REAL_STIMULI,
  isClntAnswerCorrect,
  type Rng,
  scoreClnt,
  type TestMode,
} from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { DIGIT_AUDIO } from '../digit-audio';
import { type RecognitionSession, SPEECH_RECOGNIZER } from '../speech-recognizer';
import { type TestOutcome } from '../test-outcome';
import { now, TestTimers } from '../test-timers';

type Phase = 'waiting' | 'listening' | 'feedback';

/** Errors after which asking again is pointless. */
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture']);

/**
 * Cross-Linguistic Naming Test II (original design, figure 22): name each image aloud after
 * pressing RESPONDER. First-letter hint after 20 s; the image is skipped after 60 s (D-019).
 */
@Component({
  selector: 'em-clnt-test',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton],
  templateUrl: './clnt-test.html',
  styleUrl: './clnt-test.scss',
})
export class ClntTest implements OnInit {
  readonly mode = input.required<TestMode>();
  readonly rng = input<Rng>(defaultRng);
  readonly completed = output<TestOutcome<'clnt'>>();

  protected readonly t = ES.clnt;
  protected readonly items = signal<ClntItem[]>([]);
  protected readonly index = signal(0);
  protected readonly phase = signal<Phase>('waiting');
  protected readonly hint = signal<string | null>(null);
  protected readonly transcript = signal('');
  protected readonly correct = signal(false);
  protected readonly noSpeech = signal(false);
  protected readonly micError = signal(false);
  protected readonly item = computed(() => this.items()[this.index()]);

  private readonly audio = inject(DIGIT_AUDIO);
  private readonly recognizer = inject(SPEECH_RECOGNIZER);
  private readonly timers = new TestTimers(inject(DestroyRef));
  private readonly responses: ClntRawResponse[] = [];
  private session: RecognitionSession | null = null;
  private itemStartedAt = 0;
  private hintAtPress = false;
  private gotAnswer = false;
  private itemTimers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.endSession(true);
      this.audio.stop();
    });
  }

  ngOnInit(): void {
    // Real test: the stimuli of the server's seed (D-085); a trial makes up its own.
    this.items.set(
      this.mode() === 'real' ? REAL_STIMULI.clnt(this.rng(), []) : [...CLNT_MANIFEST.trialItems],
    );
    this.showItem(0);
  }

  private showItem(index: number): void {
    this.index.set(index);
    this.phase.set('waiting');
    this.hint.set(null);
    this.transcript.set('');
    this.noSpeech.set(false);
    this.itemStartedAt = now();
    const item = this.items()[index];
    if (!item) return;
    this.itemTimers = [
      this.timers.after(CLNT_CONFIG.hintAfterSeconds * 1000, () => {
        this.hint.set(clntHint(item));
      }),
      this.timers.after(CLNT_CONFIG.maxSecondsPerImage * 1000, () => {
        // Time limit: recorded as incorrect with no answer.
        this.endSession(true);
        this.record(item, '', CLNT_CONFIG.maxSecondsPerImage);
      }),
    ];
  }

  protected respond(): void {
    const item = this.item();
    if (!item || this.phase() !== 'waiting' || this.micError()) return;
    this.hintAtPress = this.hint() !== null;
    this.gotAnswer = false;
    this.noSpeech.set(false);
    this.phase.set('listening');
    this.audio.beep();
    try {
      this.session = this.recognizer.createSession(
        { continuous: false, interimResults: false },
        {
          onResult: (text, isFinal) => {
            if (!isFinal || this.gotAnswer || this.phase() !== 'listening') return;
            const answer = text.trim().slice(0, CLNT_CONFIG.maxAnswerLength);
            if (!answer) return;
            this.gotAnswer = true;
            const seconds = (now() - this.itemStartedAt) / 1000;
            this.endSession(false);
            this.record(item, answer, Math.min(seconds, CLNT_CONFIG.maxSecondsPerImage));
          },
          onEnd: () => {
            this.session = null;
            if (!this.gotAnswer && this.phase() === 'listening') {
              this.phase.set('waiting');
              this.noSpeech.set(!this.micError());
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
      this.phase.set('waiting');
    }
  }

  private endSession(abort: boolean): void {
    const session = this.session;
    this.session = null;
    if (abort) session?.abort();
    else session?.stop();
  }

  private record(item: ClntItem, answer: string, seconds: number): void {
    if (this.phase() === 'feedback') return;
    for (const handle of this.itemTimers) this.timers.cancel(handle);
    this.responses.push({
      imageId: item.id,
      patientAnswer: answer,
      seconds: Math.round(seconds * 100) / 100,
      hintShown: answer ? this.hintAtPress : this.hint() !== null,
    });
    this.transcript.set(answer);
    this.correct.set(answer !== '' && isClntAnswerCorrect(answer, item));
    this.phase.set('feedback');
    this.timers.after(CLNT_CONFIG.feedbackMs, () => {
      const next = this.index() + 1;
      if (next < this.items().length) this.showItem(next);
      else this.finish();
    });
  }

  private finish(): void {
    this.timers.clearAll();
    const items = this.items();
    const score = scoreClnt(this.responses, items);
    const real = this.mode() === 'real';
    this.completed.emit({
      type: 'clnt',
      mode: this.mode(),
      submission: real ? { responses: [...this.responses] } : null,
      local: { score: score.total_result, maxScore: items.length, pending: false },
    });
  }
}
