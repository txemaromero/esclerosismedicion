import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonCardHeader } from '@ionic/angular/ion-card-header';
import { IonCardTitle } from '@ionic/angular/ion-card-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import {
  type PatientResultEntry,
  type PatientResultsResponse,
  TEST_TYPES,
  type TestType,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import { chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { TestApiService } from '../../tests/test-api.service';

export interface ResultAttempt extends PatientResultEntry {
  /** 1 = the patient's first test of this type. */
  attempt: number;
}

export interface ResultSlide {
  type: TestType;
  /** Most recent first. */
  attempts: ResultAttempt[];
}

/** One slide per test done, in the selection order; attempts numbered chronologically. */
export function buildResultSlides(results: PatientResultsResponse['results']): ResultSlide[] {
  return TEST_TYPES.filter((type) => results[type].length > 0).map((type) => {
    const chronological = [...results[type]].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || a.test_id - b.test_id,
    );
    return {
      type,
      attempts: chronological.map((entry, i) => ({ ...entry, attempt: i + 1 })).reverse(),
    };
  });
}

/** Horizontal movement (px) that counts as a swipe. */
const SWIPE_PX = 50;

/**
 * "Mis resultados" (original design, figure 25): one card per test, swiped sideways or moved with the
 * Anterior / Siguiente buttons; plain scores without charts.
 */
@Component({
  selector: 'em-patient-results-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    DatePipe,
    IonContent,
    IonButton,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonIcon,
    IonSpinner,
  ],
  template: `
    <em-app-header backTo="/patient" />
    <ion-content class="ion-padding">
      <main class="em-page results">
        <h1>{{ t.patientResults.title }}</h1>
        @switch (status()) {
          @case ('loading') {
            <div class="centered" role="status">
              <ion-spinner name="crescent" />
              <p>{{ t.common.loading }}</p>
            </div>
          }
          @case ('error') {
            <p class="em-banner-warning" role="alert">{{ t.patientResults.loadError }}</p>
            <ion-button expand="block" class="em-big-button" (click)="load()">
              {{ t.common.retry }}
            </ion-button>
          }
          @default {
            @if (slides().length === 0) {
              <p class="em-readable centered">{{ t.patientResults.none }}</p>
            } @else {
              <p class="em-readable">{{ t.patientResults.intro }}</p>
              @if (current(); as slide) {
                <section
                  class="carousel"
                  aria-roledescription="carousel"
                  [attr.aria-label]="t.patientResults.title"
                  (pointerdown)="swipeStart($event)"
                  (pointerup)="swipeEnd($event)"
                >
                  <ion-card class="em-card-result slide" aria-live="polite">
                    <ion-card-header>
                      <ion-card-title>{{ t.tests.names[slide.type] }}</ion-card-title>
                      <p class="slide-count">
                        {{ t.patientResults.slide(index() + 1, slides().length) }}
                      </p>
                    </ion-card-header>
                    <ion-card-content>
                      <ul class="attempts">
                        @for (entry of slide.attempts; track entry.test_id) {
                          <li>
                            <span class="attempt">
                              <strong>{{ t.patientResults.attempt(entry.attempt) }}</strong>
                              <span class="date">{{ entry.date | date: t.dates.dateTime }}</span>
                            </span>
                            @if (entry.pendiente) {
                              <span class="pending">{{ t.patientResults.pending }}</span>
                            } @else {
                              <span class="score">{{
                                t.runner.score(entry.puntuacion ?? 0, entry.puntuacion_maxima)
                              }}</span>
                            }
                          </li>
                        }
                      </ul>
                    </ion-card-content>
                  </ion-card>
                </section>
                <nav class="pager">
                  <ion-button
                    fill="outline"
                    [disabled]="index() === 0"
                    (click)="go(-1)"
                    [attr.aria-label]="t.patientResults.previous"
                  >
                    <ion-icon slot="start" name="chevron-back-outline" aria-hidden="true" />
                    {{ t.patientResults.previous }}
                  </ion-button>
                  <ion-button
                    fill="outline"
                    [disabled]="index() === slides().length - 1"
                    (click)="go(1)"
                    [attr.aria-label]="t.patientResults.next"
                  >
                    {{ t.patientResults.next }}
                    <ion-icon slot="end" name="chevron-forward-outline" aria-hidden="true" />
                  </ion-button>
                </nav>
              }
            }
          }
        }
      </main>
    </ion-content>
  `,
  styles: `
    .results {
      max-width: 640px;
    }
    h1 {
      font-size: 1.7rem;
      color: var(--em-brand);
      text-align: center;
    }
    .centered {
      text-align: center;
      margin-top: 2rem;
    }
    .carousel {
      touch-action: pan-y;
      user-select: none;
    }
    .slide-count {
      margin: 0.25rem 0 0;
      color: var(--ion-color-medium-shade);
    }
    .attempts {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .attempts li {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem 0;
      border-bottom: 1px solid #d7e8d2;
      font-size: 1.1rem;
    }
    .attempts li:last-child {
      border-bottom: none;
    }
    .attempt {
      display: flex;
      flex-direction: column;
      color: var(--ion-text-color, #1a1a1a);
    }
    .date {
      color: var(--ion-color-medium-shade);
      font-size: 0.95rem;
    }
    .score {
      font-size: 1.5rem;
      font-weight: 800;
      color: #1b5e20;
    }
    .pending {
      font-weight: 600;
      color: #8a5a00;
    }
    .pager {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
  `,
})
export class PatientResultsPage implements OnInit {
  protected readonly t = ES;
  protected readonly status = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly slides = signal<ResultSlide[]>([]);
  protected readonly index = signal(0);
  protected readonly current = computed(() => this.slides()[this.index()]);

  private readonly api = inject(TestApiService);
  private swipeX: number | null = null;

  constructor() {
    addIcons({ chevronBackOutline, chevronForwardOutline });
  }

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.status.set('loading');
    try {
      const { results } = await this.api.results();
      this.slides.set(buildResultSlides(results));
      this.index.set(0);
      this.status.set('ready');
    } catch {
      this.status.set('error');
    }
  }

  protected go(step: number): void {
    const next = this.index() + step;
    if (next >= 0 && next < this.slides().length) this.index.set(next);
  }

  protected swipeStart(event: PointerEvent): void {
    this.swipeX = event.clientX;
  }

  protected swipeEnd(event: PointerEvent): void {
    if (this.swipeX === null) return;
    const dx = event.clientX - this.swipeX;
    this.swipeX = null;
    if (Math.abs(dx) >= SWIPE_PX) this.go(dx < 0 ? 1 : -1);
  }
}
