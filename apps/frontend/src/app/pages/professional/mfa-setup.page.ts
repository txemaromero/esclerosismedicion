import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { type MfaSetupResponse } from '@esclerosismedicion/shared';
import { AccountService } from '../../core/account/account.service';
import { issueMessages, toApiFailure } from '../../core/api/api-error';
import { AuthService, SKIP_UNSAVED_CHANGES } from '../../core/auth/auth.service';
import { type HasUnsavedChanges } from '../../core/auth/guards';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { QrCode } from '../../shared/qr-code';
import { RecoveryCodes } from '../../shared/recovery-codes';

/**
 * - `confirm`: moving to another phone, a current code is asked first;
 * - `scan`: QR code (and the key, to type by hand) and the first code of the app;
 * - `codes`: the recovery codes, shown once.
 */
type Step = 'confirm' | 'scan' | 'codes';

/**
 * Second factor of professionals (D-080). The first time it is compulsory: after the password,
 * the professional lands here and cannot use the app until it is active. From the profile it
 * moves the second factor to another phone.
 */
@Component({
  selector: 'em-mfa-setup-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    ReactiveFormsModule,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonButton,
    QrCode,
    RecoveryCodes,
  ],
  templateUrl: './mfa-setup.page.html',
  styleUrl: './mfa-setup.page.scss',
})
export class MfaSetupPage implements OnInit, HasUnsavedChanges {
  protected readonly t = ES.mfa;
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  /** First set-up (compulsory) rather than a change of phone. */
  protected readonly firstTime = this.auth.user()?.must_setup_mfa ?? false;
  protected readonly step = signal<Step>(this.firstTime ? 'scan' : 'confirm');
  protected readonly setup = signal<MfaSetupResponse | null>(null);
  protected readonly recoveryCodes = signal<string[]>([]);
  /** The key in groups of four, easier to type. */
  protected readonly groupedSecret = computed(
    () =>
      this.setup()
        ?.secret.match(/.{1,4}/g)
        ?.join(' ') ?? '',
  );
  private readonly profilePath = '/pro/profile';
  protected readonly backTo = computed(() =>
    this.firstTime || this.step() === 'codes' ? null : this.profilePath,
  );

  protected readonly form = inject(FormBuilder).nonNullable.group({
    currentCode: [''],
    code: [''],
  });

  ngOnInit(): void {
    if (this.firstTime) void this.start();
  }

  hasUnsavedChanges(): boolean {
    return this.step() === 'codes';
  }

  unsavedChangesMessage(): { title: string; message: string } {
    return { title: this.t.leaveTitle, message: this.t.leaveMessage };
  }

  /** Asks the server for a new secret; a change of phone sends the current code. */
  protected async start(): Promise<void> {
    const currentCode = this.form.controls.currentCode.value.trim();
    if (!this.firstTime && !currentCode) {
      await this.ui.alert(this.t.title, ES.login.mfaMissingCode);
      return;
    }
    try {
      const setup = await this.ui.withLoading(this.t.preparing, () =>
        this.account.startMfaSetup(this.firstTime ? undefined : currentCode),
      );
      this.setup.set(setup);
      this.step.set('scan');
    } catch (error) {
      await this.showFailure(error);
    } finally {
      this.form.controls.currentCode.reset();
    }
  }

  protected async activate(): Promise<void> {
    const code = this.form.controls.code.value.trim();
    if (!code) {
      await this.ui.alert(this.t.title, this.t.missingCode);
      return;
    }
    try {
      const codes = await this.ui.withLoading(this.t.activating, () =>
        this.account.enableMfa(code),
      );
      this.auth.updateUser({ must_setup_mfa: false });
      this.recoveryCodes.set(codes);
      this.setup.set(null);
      this.step.set('codes');
      await this.ui.toast(this.t.enabled);
    } catch (error) {
      await this.showFailure(error);
      // The set-up expired (15 minutes): start again with a new secret.
      if (toApiFailure(error).code === 'MFA_SETUP_NOT_STARTED') {
        this.setup.set(null);
        if (this.firstTime) await this.start();
        else this.step.set('confirm');
      }
    } finally {
      this.form.controls.code.reset();
    }
  }

  /** After the recovery codes: the main menu the first time, the profile otherwise. */
  protected async finish(): Promise<void> {
    const user = this.auth.user();
    const target = this.firstTime && user ? this.auth.homeFor(user.role) : this.profilePath;
    await this.router.navigateByUrl(target, { state: { [SKIP_UNSAVED_CHANGES]: true } });
  }

  private async showFailure(error: unknown): Promise<void> {
    const failure = toApiFailure(error);
    const message =
      failure.code === 'VALIDATION_ERROR' && failure.details.length > 0
        ? issueMessages(failure.details)
        : failure.message;
    await this.ui.alert(this.t.title, message);
  }
}
