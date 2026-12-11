import {
  ChangeDetectionStrategy,
  Component,
  computed,
  HostListener,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonCardHeader } from '@ionic/angular/ion-card-header';
import { IonCardTitle } from '@ionic/angular/ion-card-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import {
  CLNT_MANIFEST,
  defaultRng,
  type Rng,
  seededRng,
  type TestSessionResponse,
  type TestType,
} from '@esclerosismedicion/shared';
import { toApiFailure } from '../../core/api/api-error';
import { SKIP_UNSAVED_CHANGES } from '../../core/auth/auth.service';
import { type HasUnsavedChanges } from '../../core/auth/guards';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { BvmtTest } from '../../tests/bvmt/bvmt-test';
import { ClntTest } from '../../tests/clnt/clnt-test';
import { CowatTest } from '../../tests/cowat/cowat-test';
import { DIGIT_AUDIO } from '../../tests/digit-audio';
import { JloTest } from '../../tests/jlo/jlo-test';
import { PasatTest } from '../../tests/pasat/pasat-test';
import { SdmtTest } from '../../tests/sdmt/sdmt-test';
import { SPEECH_RECOGNIZER } from '../../tests/speech-recognizer';
import { TestApiService } from '../../tests/test-api.service';
import { type StimulusAsset, TestAssetsService } from '../../tests/test-assets.service';
import { parseTestMode, parseTestType, TEST_NEEDS } from '../../tests/test-catalog';
import { type DisplayScore, type TestOutcome } from '../../tests/test-outcome';
import { Countdown } from '../../tests/ui/test-widgets';

/**
 * - `checking`: speech recognition, audio, stimuli and (real tests) the session are prepared.
 * - `failed`: saving failed, e.g. no connection: «Reintentar» sends it again.
 * - `lost`: the server will never store it (session expired, D-085): the test must be redone.
 * - `interrupted`: the patient left in the middle of the test.
 */
export type RunnerState =
  | 'checking'
  | 'unavailable'
  | 'countdown'
  | 'running'
  | 'saving'
  | 'failed'
  | 'lost'
  | 'done'
  | 'interrupted';

const IN_PROGRESS: ReadonlySet<RunnerState> = new Set(['countdown', 'running', 'saving', 'failed']);

/** Loads an image so it appears at once when the test shows it (CLNT-II timing). */
function preloadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = image.onerror = () => {
      resolve();
    };
    image.src = src;
  });
}

/**
 * Runs one test (`/patient/tests/:type/run?mode=trial|real`): preparation, three-second
 * countdown, the test itself, saving (real tests only) and the result card.
 */
@Component({
  selector: 'em-test-run-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    IonContent,
    IonButton,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonSpinner,
    Countdown,
    JloTest,
    SdmtTest,
    PasatTest,
    BvmtTest,
    CowatTest,
    ClntTest,
  ],
  templateUrl: './test-run.page.html',
  styleUrl: './test-run.page.scss',
})
export class TestRunPage implements OnInit, HasUnsavedChanges {
  /** Route parameter `:type`. */
  readonly type = input<string>();
  /** Query parameter `mode`. */
  readonly mode = input<string>();

  protected readonly t = ES;
  protected readonly testType = computed(() => parseTestType(this.type()));
  protected readonly testMode = computed(() => parseTestMode(this.mode()));
  protected readonly state = signal<RunnerState>('checking');
  protected readonly unavailableMessage = signal('');
  protected readonly symbols = signal<StimulusAsset[]>([]);
  protected readonly figures = signal<StimulusAsset[]>([]);
  protected readonly result = signal<DisplayScore | null>(null);
  protected readonly images = signal<{ grid: string; drawing: string } | null>(null);
  protected readonly infoUrl = computed(() => `/patient/tests/${this.testType() ?? ''}/info`);
  /** Random source of the test: the session's seed in a real test (D-085). */
  protected readonly testRng = signal<Rng>(defaultRng);
  protected readonly lostMessage = signal('');

  private readonly router = inject(Router);
  private readonly api = inject(TestApiService);
  private readonly assets = inject(TestAssetsService);
  private readonly audio = inject(DIGIT_AUDIO);
  private readonly recognizer = inject(SPEECH_RECOGNIZER);
  private unsaved: TestOutcome | null = null;
  private session: TestSessionResponse | null = null;

  ngOnInit(): void {
    void this.prepare();
  }

  hasUnsavedChanges(): boolean {
    return IN_PROGRESS.has(this.state());
  }

  unsavedChangesMessage(): { title: string; message: string } {
    return { title: ES.runner.leaveTitle, message: ES.runner.leaveMessage };
  }

  /** Reloading or closing the tab in the middle of a test asks first. */
  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  /**
   * Ionic keeps pages alive in its navigation stack: when the patient leaves (after confirming),
   * the test component is removed so no timer, sound or microphone keeps running.
   */
  ionViewWillLeave(): void {
    if (this.state() === 'countdown' || this.state() === 'running') {
      this.state.set('interrupted');
    }
  }

  private async prepare(): Promise<void> {
    const type = this.testType();
    const mode = this.testMode();
    if (!type || !mode) {
      await this.router.navigateByUrl('/patient/tests', { replaceUrl: true });
      return;
    }
    try {
      if (TEST_NEEDS[type].speech) {
        const availability = await this.recognizer.availability();
        if (availability !== 'local' && availability !== 'cloud') {
          this.unavailable(
            {
              unsupported: ES.testInfo.speechUnsupported,
              'not-allowed': ES.testInfo.speechNotAllowed,
              preparing: ES.testInfo.speechPreparing,
            }[availability],
          );
          return;
        }
      }
      await this.loadMaterial(type, mode === 'real');
      if (mode === 'real') {
        this.session = await this.api.startSession(type);
        this.testRng.set(seededRng(this.session.seed));
      }
      if (this.state() === 'checking') this.state.set('countdown');
    } catch (error) {
      // A test not due yet (periodicity, D-086) is explained; anything else is a load failure.
      const failure = toApiFailure(error);
      this.unavailable(
        failure.code === 'TEST_NOT_AVAILABLE' ? failure.message : ES.runner.loadFailed,
      );
    }
  }

  private async loadMaterial(type: TestType, real: boolean): Promise<void> {
    const mode = real ? 'real' : 'trial';
    switch (type) {
      case 'pasat':
        await this.audio.preload();
        return;
      case 'sdmt':
        this.symbols.set(await this.assets.sdmtSymbols(mode));
        return;
      case 'bvmt':
        this.figures.set(await this.assets.bvmtFigures(mode));
        return;
      case 'clnt': {
        const items = real ? CLNT_MANIFEST.items : CLNT_MANIFEST.trialItems;
        await Promise.all(items.map((item) => preloadImage(item.image)));
        return;
      }
      case 'cowat':
      case 'jlo':
        return;
    }
  }

  private unavailable(message: string): void {
    this.unavailableMessage.set(message);
    this.state.set('unavailable');
  }

  protected startTest(): void {
    if (this.state() === 'countdown') this.state.set('running');
  }

  protected onCompleted(outcome: TestOutcome): void {
    if (this.state() !== 'running') return;
    this.images.set(outcome.mode === 'trial' ? (outcome.images ?? null) : null);
    if (outcome.mode === 'trial' || !outcome.submission) {
      this.result.set(outcome.local);
      this.state.set('done');
      return;
    }
    this.unsaved = outcome;
    void this.save();
  }

  /** Stores the raw answers; the score shown is the one computed by the server. */
  protected async save(): Promise<void> {
    const outcome = this.unsaved;
    const session = this.session;
    if (!outcome?.submission || !session) return;
    this.state.set('saving');
    try {
      const saved = await this.api.submit(session.id, outcome.submission);
      this.unsaved = null;
      this.result.set({
        score: saved.puntuacion,
        maxScore: saved.puntuacion_maxima,
        pending: saved.pendiente,
      });
      this.state.set('done');
    } catch (error) {
      const failure = toApiFailure(error);
      // Retrying cannot help: the session expired, or the server rejected the data.
      if (failure.code === 'TEST_SESSION_EXPIRED' || failure.code === 'VALIDATION_ERROR') {
        this.unsaved = null;
        this.lostMessage.set(
          failure.code === 'TEST_SESSION_EXPIRED' ? failure.message : ES.runner.notSaved,
        );
        this.state.set('lost');
      } else {
        this.state.set('failed');
      }
    }
  }

  protected async back(): Promise<void> {
    await this.router.navigateByUrl(this.infoUrl(), { state: { [SKIP_UNSAVED_CHANGES]: true } });
  }
}
