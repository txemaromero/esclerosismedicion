import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { addIcons } from 'ionicons';
import { copyOutline, printOutline } from 'ionicons/icons';
import { UiService } from '../core/ui/ui.service';
import { ES } from '../i18n/es';

/**
 * Recovery codes of the second factor, shown once (D-080), with buttons to copy or print them.
 * There is deliberately no download: a file would stay on a shared hospital computer.
 */
@Component({
  selector: 'em-recovery-codes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton, IonIcon],
  template: `
    <section class="em-print-area" aria-labelledby="recovery-codes-title">
      <h2 id="recovery-codes-title">{{ t.codesTitle }}</h2>
      <p class="em-readable">{{ t.codesIntro }}</p>
      <ol class="codes">
        @for (code of codes(); track code) {
          <li>
            <code>{{ code }}</code>
          </li>
        }
      </ol>
      <p class="em-banner-warning em-readable">{{ t.codesWarning }}</p>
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
    </div>
  `,
  styles: `
    .codes {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
      gap: 0.5rem 1.5rem;
      padding-left: 1.5rem;
      font-size: 1.2rem;
    }
    code {
      font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
      letter-spacing: 0.08em;
      color: var(--em-brand);
      user-select: all;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
  `,
})
export class RecoveryCodes {
  readonly codes = input.required<readonly string[]>();

  protected readonly t = ES.mfa;
  private readonly ui = inject(UiService);

  constructor() {
    addIcons({ copyOutline, printOutline });
  }

  protected async copy(): Promise<void> {
    await navigator.clipboard.writeText(this.codes().join('\n'));
    await this.ui.toast(this.t.copied, 'medium');
  }

  protected print(): void {
    window.print();
  }
}
