import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { addIcons } from 'ionicons';
import { copyOutline, printOutline } from 'ionicons/icons';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';

/**
 * Shows a patient's credentials once, after creating the patient or resetting them, so the
 * professional can write them down, copy or print them.
 */
@Component({
  selector: 'em-credentials-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, IonIcon],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ t.title }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">{{ t.done }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <section class="em-print-area credentials" aria-live="polite">
        <p class="em-readable">{{ t.intro }}</p>
        <dl>
          <dt>{{ t.username }}</dt>
          <dd class="value">{{ username() }}</dd>
          <dt>{{ t.password }}</dt>
          @if (password(); as value) {
            <dd class="value">{{ value }}</dd>
          } @else {
            <dd>{{ t.passwordUnchanged }}</dd>
          }
        </dl>
        <p class="em-banner-warning">{{ t.reminder }}</p>
      </section>
      <div class="actions">
        <ion-button fill="outline" (click)="copy()">
          <ion-icon slot="start" name="copy-outline" aria-hidden="true" />
          {{ t.copy }}
        </ion-button>
        <ion-button fill="outline" (click)="print()">
          <ion-icon slot="start" name="print-outline" aria-hidden="true" />
          {{ t.print }}
        </ion-button>
        <ion-button (click)="close()">{{ t.done }}</ion-button>
      </div>
    </ion-content>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0.75rem 1.25rem;
      align-items: baseline;
      font-size: 1.2rem;
    }
    dt {
      font-weight: 600;
    }
    dd {
      margin: 0;
    }
    .value {
      font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
      font-size: 1.6rem;
      letter-spacing: 0.08em;
      color: var(--em-brand);
      user-select: all;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      justify-content: flex-end;
    }
  `,
})
export class CredentialsModal {
  readonly username = input.required<string>();
  /** `null` when only the username changed. */
  readonly password = input<string | null>(null);

  protected readonly t = ES.credentials;
  // Not named `modal`: Ionic reserves that property on components shown in ion-modal.
  private readonly modalController = inject(ModalController);
  private readonly ui = inject(UiService);

  constructor() {
    addIcons({ copyOutline, printOutline });
  }

  protected async copy(): Promise<void> {
    const lines = [`${this.t.username}: ${this.username()}`];
    const password = this.password();
    if (password) lines.push(`${this.t.password}: ${password}`);
    await navigator.clipboard.writeText(lines.join('\n'));
    await this.ui.toast(this.t.copied, 'medium');
  }

  protected print(): void {
    window.print();
  }

  protected close(): Promise<boolean> {
    return this.modalController.dismiss();
  }
}
