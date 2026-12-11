import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import {
  PASSWORD_RESET_CONFIG,
  passwordResetRequestSchema,
  type UserType,
} from '@esclerosismedicion/shared';
import { AccountService } from '../../core/account/account.service';
import { issueMessages, toApiFailure } from '../../core/api/api-error';
import { UiService } from '../../core/ui/ui.service';
import { validateWith } from '../../core/validation';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';

type State = 'loading' | 'form' | 'sent' | 'off';

/**
 * «¿Has olvidado tu usuario o tu contraseña?» (D-087). With a mail server, sends the username and
 * a reset link to the email of the record; it always says the same, whether or not the email is
 * in one. Without it, and in any case, says whom to ask: the professional or technical support.
 */
@Component({
  selector: 'em-recover-access-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonButton,
    IonRouterLink,
  ],
  templateUrl: './recover-access.page.html',
  styleUrl: './password-reset.scss',
})
export class RecoverAccessPage implements OnInit {
  /** Route parameter `:userType` (validated by `userTypeParamGuard`). */
  readonly userType = input.required<UserType>();

  protected readonly t = ES;
  private readonly account = inject(AccountService);
  private readonly ui = inject(UiService);

  protected readonly state = signal<State>('loading');
  protected readonly linkTtlMinutes = signal<number>(PASSWORD_RESET_CONFIG.linkTtlMinutes);
  protected readonly loginPath = computed(() => `/login/${this.userType()}`);
  protected readonly form = inject(FormBuilder).nonNullable.group({ email: [''] });

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const status = await this.account.passwordResetStatus();
      this.linkTtlMinutes.set(status.linkTtlMinutes);
      this.state.set(status.enabled ? 'form' : 'off');
    } catch (error) {
      // Without the server no email can be sent: the page says whom to ask.
      this.state.set('off');
      await this.ui.alert(ES.login.serverDownTitle, toApiFailure(error).message);
    }
  }

  protected async submit(): Promise<void> {
    const body = { userType: this.userType(), email: this.form.controls.email.value };
    if (!body.email.trim()) {
      await this.ui.alert(ES.recoverAccess.title, ES.recoverAccess.missingEmail);
      return;
    }
    const issues = validateWith(passwordResetRequestSchema, body);
    if (issues.length > 0) {
      await this.ui.alert(ES.recoverAccess.title, issueMessages(issues));
      return;
    }
    try {
      await this.ui.withLoading(ES.recoverAccess.sending, () =>
        this.account.requestPasswordReset(passwordResetRequestSchema.parse(body)),
      );
      this.form.reset();
      this.state.set('sent');
    } catch (error) {
      const failure = toApiFailure(error);
      if (failure.code === 'PASSWORD_RESET_DISABLED') this.state.set('off');
      await this.ui.alert(ES.recoverAccess.title, failure.message);
    }
  }
}
