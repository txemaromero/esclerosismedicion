import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { TEST_TYPES, type TestAvailability, type TestType } from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { formatLongDate } from '../../shared/long-date';
import { TestApiService } from '../../tests/test-api.service';

export interface TestChoice {
  type: TestType;
  availability: TestAvailability;
}

/**
 * Test selection (original design, figure 14): one large button per test. With a test period set by the
 * hospital (D-086), a test done recently says from when it can be done again; its instructions
 * and trial stay open, since trials are never limited.
 */
@Component({
  selector: 'em-test-selection-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppHeader, IonContent, IonButton, IonRouterLink, RouterLink],
  template: `
    <em-app-header backTo="/patient" />
    <ion-content class="ion-padding">
      <main class="em-page selection">
        <h1>{{ t.testSelection.title }}</h1>
        <p class="em-readable">{{ t.testSelection.intro }}</p>
        <ul>
          @for (choice of choices(); track choice.type) {
            <li>
              <ion-button
                expand="block"
                class="em-big-button test-button"
                [color]="choice.availability.available ? 'secondary' : 'medium'"
                [routerLink]="['/patient/tests', choice.type, 'info']"
              >
                <span class="text">
                  <span class="name">{{ t.tests.names[choice.type] }}</span>
                  <span class="description">
                    @if (choice.availability.nextAvailableAt; as next) {
                      {{ t.testSelection.availableFrom(format(next)) }}
                    } @else {
                      {{ t.testSelection.descriptions[choice.type] }}
                    }
                  </span>
                </span>
              </ion-button>
            </li>
          }
        </ul>
      </main>
    </ion-content>
  `,
  styles: `
    .selection {
      max-width: 640px;
    }
    h1 {
      font-size: 1.7rem;
      color: var(--em-brand);
      text-align: center;
    }
    ul {
      list-style: none;
      padding: 0;
      margin: 1rem 0 0;
    }
    .test-button {
      --padding-top: 0.8rem;
      --padding-bottom: 0.8rem;
      min-height: 76px;
    }
    .text {
      display: flex;
      flex-direction: column;
      align-items: center;
      white-space: normal;
      gap: 0.2rem;
    }
    .name {
      font-size: 1.3rem;
      font-weight: 800;
    }
    .description {
      font-size: 1rem;
      font-weight: 400;
    }
  `,
})
export class TestSelectionPage implements OnInit {
  protected readonly t = ES;
  protected readonly choices = signal<TestChoice[]>(
    TEST_TYPES.map((type) => ({ type, availability: { available: true, nextAvailableAt: null } })),
  );
  private readonly api = inject(TestApiService);

  ngOnInit(): void {
    void this.loadAvailability();
  }

  protected format(date: Date): string {
    return formatLongDate(date);
  }

  private async loadAvailability(): Promise<void> {
    try {
      const { tests } = await this.api.availability();
      this.choices.set(
        TEST_TYPES.map((type) => {
          const next = tests[type].disponible_desde;
          return {
            type,
            availability: {
              available: tests[type].disponible,
              nextAvailableAt: next ? new Date(next) : null,
            },
          };
        }),
      );
    } catch {
      // Keep every test shown as available: the server still enforces the rule.
    }
  }
}
