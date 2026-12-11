import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';

/** Entry screen: choose patient or professional access (original design, figure 4). */
@Component({
  selector: 'em-home-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppHeader, IonContent, IonButton, IonRouterLink, RouterLink],
  template: `
    <em-app-header />
    <ion-content class="ion-padding">
      <main class="em-page home">
        <img class="logo" src="assets/branding/app-logo.svg" [alt]="t.brand.appLogoAlt" />
        <p class="brand" aria-hidden="true">{{ t.brand.name }}</p>
        <h1>{{ t.home.welcome }}</h1>
        <p class="em-readable">{{ t.home.intro }}</p>
        <ion-button
          expand="block"
          color="secondary"
          class="em-big-button"
          routerLink="/login/professional"
        >
          {{ t.home.professional }}
        </ion-button>
        <ion-button
          expand="block"
          color="tertiary"
          class="em-big-button"
          routerLink="/login/patient"
        >
          {{ t.home.patient }}
        </ion-button>
      </main>
    </ion-content>
  `,
  styles: `
    .home {
      text-align: center;
      padding-top: 1.5rem;
    }
    .logo {
      width: 140px;
      height: 140px;
    }
    .brand {
      color: var(--em-brand);
      font-weight: 800;
      font-size: 1.4rem;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin: 0.5rem 0 1.5rem;
    }
    h1 {
      font-size: 1.6rem;
      margin-bottom: 0.25rem;
    }
  `,
})
export class HomePage {
  protected readonly t = ES;
}
