import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { addIcons } from 'ionicons';
import { barChartOutline, clipboardOutline, personCircleOutline } from 'ionicons/icons';
import { AuthService } from '../../core/auth/auth.service';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';

/** Patient main menu (original design, figure 8): greeting, today's date and three large buttons. */
@Component({
  selector: 'em-patient-main-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppHeader, IonContent, IonButton, IonIcon, IonRouterLink, RouterLink],
  template: `
    <em-app-header [showLogout]="true" />
    <ion-content class="ion-padding">
      <main class="em-page menu">
        <h1>{{ greeting() }}</h1>
        <p class="em-readable today">{{ today }}</p>

        <nav [attr.aria-label]="greeting()">
          <ion-button expand="block" color="secondary" class="em-big-button" routerLink="tests">
            <ion-icon slot="start" name="clipboard-outline" aria-hidden="true" />
            {{ t.patientMain.tests }}
          </ion-button>
          <ion-button expand="block" color="tertiary" class="em-big-button" routerLink="results">
            <ion-icon slot="start" name="bar-chart-outline" aria-hidden="true" />
            {{ t.patientMain.results }}
          </ion-button>
          <ion-button expand="block" color="secondary" class="em-big-button" routerLink="profile">
            <ion-icon slot="start" name="person-circle-outline" aria-hidden="true" />
            {{ t.patientMain.profile }}
          </ion-button>
        </nav>
      </main>
    </ion-content>
  `,
  styles: `
    .menu {
      max-width: 640px;
      text-align: center;
      padding-top: 1rem;
    }
    h1 {
      font-size: 1.8rem;
      color: var(--em-brand);
      margin-bottom: 0.25rem;
    }
    .today {
      color: var(--ion-color-medium-shade);
      margin-bottom: 2rem;
    }
    ion-icon {
      font-size: 1.6rem;
    }
  `,
})
export class PatientMainPage {
  protected readonly t = ES;
  private readonly auth = inject(AuthService);
  protected readonly greeting = computed(() =>
    ES.patientMain.greeting(this.auth.user()?.nombre ?? ''),
  );
  protected readonly today = ES.patientMain.today(
    new Intl.DateTimeFormat(ES.dates.locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date()),
  );

  constructor() {
    addIcons({ clipboardOutline, barChartOutline, personCircleOutline });
  }
}
