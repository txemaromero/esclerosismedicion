import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { AccountService } from '../../core/account/account.service';
import { issueMessages, toApiFailure } from '../../core/api/api-error';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { RecoveryCodes } from '../../shared/recovery-codes';

/**
 * New recovery codes of the second factor (D-080), confirmed with a current code. Closes with
 * `true` when the codes changed, so the profile reloads its count.
 */
@Component({
  selector: 'em-recovery-codes-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    RecoveryCodes,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ t.newCodesTitle }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">{{ t.close }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (codes(); as list) {
        <em-recovery-codes [codes]="list" />
      } @else {
        <p class="em-readable">{{ t.newCodesIntro }}</p>
        <form [formGroup]="form" (ngSubmit)="generate()" novalidate>
          <ion-list lines="full">
            <ion-item>
              <ion-input
                formControlName="code"
                [label]="t.currentCode"
                labelPlacement="stacked"
                autocomplete="one-time-code"
                autocapitalize="characters"
                [spellcheck]="false"
              />
            </ion-item>
          </ion-list>
          <ion-button type="submit" expand="block">{{ t.generate }}</ion-button>
        </form>
      }
    </ion-content>
  `,
  styles: `
    ion-list {
      margin: 1rem 0 1.5rem;
    }
  `,
})
export class RecoveryCodesModal {
  protected readonly t = ES.mfa;
  // Not named `modal`: Ionic reserves that property on components shown in ion-modal.
  private readonly modalController = inject(ModalController);
  private readonly account = inject(AccountService);
  private readonly ui = inject(UiService);

  protected readonly codes = signal<string[] | null>(null);
  protected readonly form = inject(FormBuilder).nonNullable.group({ code: [''] });

  protected async generate(): Promise<void> {
    const code = this.form.controls.code.value.trim();
    if (!code) {
      await this.ui.alert(this.t.newCodesTitle, ES.login.mfaMissingCode);
      return;
    }
    try {
      this.codes.set(
        await this.ui.withLoading(this.t.generating, () =>
          this.account.regenerateRecoveryCodes(code),
        ),
      );
    } catch (error) {
      const failure = toApiFailure(error);
      await this.ui.alert(
        this.t.newCodesTitle,
        failure.code === 'VALIDATION_ERROR' && failure.details.length > 0
          ? issueMessages(failure.details)
          : failure.message,
      );
    } finally {
      this.form.reset();
    }
  }

  protected close(): Promise<boolean> {
    return this.modalController.dismiss(this.codes() !== null);
  }
}
