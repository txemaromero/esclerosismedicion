import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import { arrowBackOutline, logOutOutline } from 'ionicons/icons';
import { AuthService } from '../core/auth/auth.service';
import { UiService } from '../core/ui/ui.service';
import { ES } from '../i18n/es';

/**
 * Header of every screen, as in the original app: hospital logo on the left, product name in
 * the centre; optional "Volver" and "Cerrar sesión" buttons.
 */
@Component({
  selector: 'em-app-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          @if (backTo(); as target) {
            <ion-button (click)="goBack(target)" [attr.aria-label]="t.common.back">
              <ion-icon slot="start" name="arrow-back-outline" aria-hidden="true" />
              <span class="label">{{ t.common.back }}</span>
            </ion-button>
          }
          <img
            class="hospital-logo"
            src="assets/branding/hospital-logo-placeholder.svg"
            [alt]="t.brand.hospitalLogoAlt"
          />
        </ion-buttons>
        <ion-title class="brand">{{ t.brand.name }}</ion-title>
        @if (showLogout()) {
          <ion-buttons slot="end">
            <ion-button (click)="logout()" [attr.aria-label]="t.common.logout">
              <ion-icon slot="start" name="log-out-outline" aria-hidden="true" />
              <span class="label">{{ t.common.logout }}</span>
            </ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
    </ion-header>
  `,
  styles: `
    ion-toolbar {
      --background: #ffffff;
      --min-height: 64px;
      border-bottom: 1px solid #dfe7e8;
    }
    .brand {
      color: var(--em-brand);
      font-weight: 800;
      font-size: 1.35rem;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      text-align: center;
    }
    .hospital-logo {
      height: 40px;
      width: auto;
      margin-inline: 8px;
    }
    @media (max-width: 600px) {
      .hospital-logo,
      .label {
        display: none;
      }
      .brand {
        font-size: 1.05rem;
      }
    }
  `,
})
export class AppHeader {
  /** Route of the "Volver" button; hidden when not set. */
  readonly backTo = input<string | null>(null);
  readonly showLogout = input(false);

  protected readonly t = ES;
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly ui = inject(UiService);

  constructor() {
    addIcons({ arrowBackOutline, logOutOutline });
  }

  protected goBack(target: string): void {
    void this.router.navigateByUrl(target);
  }

  protected async logout(): Promise<void> {
    const confirmed = await this.ui.confirm({
      header: ES.logoutConfirm.title,
      message: ES.logoutConfirm.message,
      confirmText: ES.common.logout,
    });
    if (confirmed) await this.auth.logout();
  }
}
