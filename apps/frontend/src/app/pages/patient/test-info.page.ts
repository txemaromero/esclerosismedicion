import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonCardHeader } from '@ionic/angular/ion-card-header';
import { IonCardTitle } from '@ionic/angular/ion-card-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { ES } from '../../i18n/es';
import { type TestType } from '@esclerosismedicion/shared';
import { AppHeader } from '../../shared/app-header';
import { formatLongDate } from '../../shared/long-date';
import { type SpeechAvailability, SPEECH_RECOGNIZER } from '../../tests/speech-recognizer';
import { TestApiService } from '../../tests/test-api.service';
import { parseTestType, TEST_NEEDS } from '../../tests/test-catalog';
import { TestIllustration } from '../../tests/ui/test-illustration';

/**
 * Instructions of a test (original design, figures 15–17): illustration, plain-language steps and the
 * Volver / Hacer una prueba / Empezar test buttons. Speech tests check the recognizer first. A
 * test done too recently (periodicity, D-086) cannot be started yet, but can be practised.
 */
@Component({
  selector: 'em-test-info-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    IonContent,
    IonButton,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonRouterLink,
    RouterLink,
    TestIllustration,
  ],
  template: `
    <em-app-header backTo="/patient/tests" />
    <ion-content class="ion-padding">
      @if (testType(); as type) {
        <main class="em-page info">
          <h1>{{ t.tests.names[type] }}</h1>
          <p class="full-name">{{ t.tests.fullNames[type] }}</p>

          <em-test-illustration [type]="type" />

          <ion-card class="em-card-info">
            <ion-card-header>
              <ion-card-title>{{ t.testInfo.howItWorks }}</ion-card-title>
            </ion-card-header>
            <ion-card-content>
              <ol class="em-readable steps">
                @for (step of t.testInfo.steps[type]; track $index) {
                  <li>{{ step }}</li>
                }
              </ol>
              <p class="em-readable">
                <strong>{{ t.testInfo.duration }}:</strong> {{ t.testInfo.durations[type] }}
              </p>
            </ion-card-content>
          </ion-card>

          @if (needsSpeech()) {
            <p class="em-readable">{{ t.testInfo.microphone }}</p>
            @switch (speech()) {
              @case ('checking') {
                <p class="em-readable" role="status">{{ t.testInfo.speechChecking }}</p>
              }
              @case ('unsupported') {
                <p class="em-banner-warning" role="alert">{{ t.testInfo.speechUnsupported }}</p>
              }
              @case ('not-allowed') {
                <p class="em-banner-warning" role="alert">{{ t.testInfo.speechNotAllowed }}</p>
              }
              @case ('preparing') {
                <div class="em-banner-warning" role="alert">
                  <p class="em-readable">{{ t.testInfo.speechPreparing }}</p>
                  <ion-button fill="outline" (click)="checkSpeech()">
                    {{ t.testInfo.speechRetry }}
                  </ion-button>
                </div>
              }
              @case ('cloud') {
                <p class="em-banner-warning">{{ t.testInfo.cloudNotice }}</p>
              }
            }
          }

          <p class="em-readable note">{{ t.testInfo.trialNote }}</p>
          <p class="em-readable note">{{ t.testInfo.realNote }}</p>
          @if (nextAvailableAt(); as next) {
            <p class="em-banner-warning em-readable" role="status">
              {{ t.testInfo.notAvailableYet(format(next)) }}
            </p>
          }

          <div class="actions">
            <ion-button
              expand="block"
              color="medium"
              fill="outline"
              class="em-big-button"
              routerLink="/patient/tests"
            >
              {{ t.testInfo.back }}
            </ion-button>
            <ion-button
              expand="block"
              color="tertiary"
              class="em-big-button"
              [disabled]="!canRun()"
              [routerLink]="['/patient/tests', type, 'run']"
              [queryParams]="{ mode: 'trial' }"
            >
              {{ t.testInfo.trial }}
            </ion-button>
            <ion-button
              expand="block"
              color="secondary"
              class="em-big-button"
              [disabled]="!canStart()"
              [routerLink]="['/patient/tests', type, 'run']"
              [queryParams]="{ mode: 'real' }"
            >
              {{ t.testInfo.start }}
            </ion-button>
          </div>
        </main>
      }
    </ion-content>
  `,
  styles: `
    .info {
      max-width: 720px;
    }
    h1 {
      font-size: 1.8rem;
      color: var(--em-brand);
      text-align: center;
      margin-bottom: 0;
    }
    .full-name {
      text-align: center;
      color: var(--ion-color-medium-shade);
      margin-top: 0.25rem;
    }
    em-test-illustration {
      margin: 1rem 0;
    }
    .steps li {
      margin-bottom: 0.5rem;
    }
    .note {
      color: var(--ion-color-medium-shade);
      margin: 0.25rem 0;
    }
    .actions {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 0 0.75rem;
      margin-top: 1rem;
    }
  `,
})
export class TestInfoPage implements OnInit {
  /** Route parameter `:type`. */
  readonly type = input<string>();

  protected readonly t = ES;
  protected readonly testType = computed(() => parseTestType(this.type()));
  protected readonly needsSpeech = computed(() => {
    const type = this.testType();
    return type !== null && TEST_NEEDS[type].speech;
  });
  protected readonly speech = signal<SpeechAvailability | 'checking'>('checking');
  protected readonly canRun = computed(
    () => !this.needsSpeech() || this.speech() === 'local' || this.speech() === 'cloud',
  );

  /** Set while the real test cannot be started yet (periodicity, D-086). */
  protected readonly nextAvailableAt = signal<Date | null>(null);
  protected readonly canStart = computed(() => this.canRun() && this.nextAvailableAt() === null);

  private readonly router = inject(Router);
  private readonly recognizer = inject(SPEECH_RECOGNIZER);
  private readonly api = inject(TestApiService);

  ngOnInit(): void {
    const type = this.testType();
    if (type === null) {
      void this.router.navigateByUrl('/patient/tests', { replaceUrl: true });
      return;
    }
    if (this.needsSpeech()) this.checkSpeech();
    void this.checkAvailability(type);
  }

  protected format(date: Date): string {
    return formatLongDate(date);
  }

  private async checkAvailability(type: TestType): Promise<void> {
    try {
      const test = (await this.api.availability()).tests[type];
      if (!test.disponible && test.disponible_desde) {
        this.nextAvailableAt.set(new Date(test.disponible_desde));
      }
    } catch {
      // Leave the button enabled: the server still refuses a test that is not due.
    }
  }

  protected checkSpeech(): void {
    this.speech.set('checking');
    void this.recognizer.availability().then(
      (availability) => {
        this.speech.set(availability);
      },
      () => {
        this.speech.set('unsupported');
      },
    );
  }
}
