import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { type AuthUser, type UserType } from '@esclerosismedicion/shared';
import { toApiFailure } from '../../core/api/api-error';
import { AccountService } from '../../core/account/account.service';
import { AuthService } from '../../core/auth/auth.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';

/**
 * Login of patients and professionals (original design, figures 5–6). Checks the server on load, shows a
 * loading indicator while the credentials are verified and explains every failure. Professionals
 * with a second factor then type a code of their app or a recovery code (D-080). Forgotten
 * credentials: a link to the reset by email (D-087).
 */
@Component({
  selector: 'em-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonInputPasswordToggle,
    IonButton,
    IonRouterLink,
  ],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage implements OnInit {
  /** Route parameter `:userType` (validated by `userTypeParamGuard`). */
  readonly userType = input.required<UserType>();
  /** `?expired=1` when the previous session was rejected by the server. */
  readonly expired = input<string | undefined>();

  protected readonly t = ES;
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    username: [''],
    password: [''],
    code: [''],
  });

  /** Set after the right password of a professional with a second factor. */
  protected readonly mfaToken = signal<string | null>(null);

  ngOnInit(): void {
    void this.checkServer();
  }

  private async checkServer(): Promise<void> {
    if (this.expired()) void this.ui.toast(ES.login.sessionExpired, 'medium');
    if (!(await this.account.isServerUp())) {
      await this.ui.alert(ES.login.serverDownTitle, ES.login.serverDown);
    }
  }

  protected async submit(): Promise<void> {
    const { username, password } = this.form.getRawValue();
    if (!username.trim() || !password) {
      await this.ui.alert(ES.login.title[this.userType()], ES.login.missingFields);
      return;
    }
    try {
      const outcome = await this.ui.withLoading(ES.login.checking, () =>
        this.auth.login(this.userType(), username, password),
      );
      this.form.reset();
      if ('mfaRequired' in outcome) this.mfaToken.set(outcome.mfaToken);
      else await this.enter(outcome);
    } catch (error) {
      this.form.controls.password.reset();
      await this.showFailure(error);
    }
  }

  protected async submitCode(): Promise<void> {
    const mfaToken = this.mfaToken();
    const code = this.form.controls.code.value.trim();
    if (!mfaToken) return;
    if (!code) {
      await this.ui.alert(ES.login.mfaTitle, ES.login.mfaMissingCode);
      return;
    }
    try {
      const user = await this.ui.withLoading(ES.login.mfaChecking, () =>
        this.auth.verifyMfa(mfaToken, code),
      );
      this.form.reset();
      this.mfaToken.set(null);
      await this.enter(user);
    } catch (error) {
      this.form.controls.code.reset();
      const failure = toApiFailure(error);
      // The challenge lasts a few minutes: after that, the password again.
      if (failure.code === 'MFA_CHALLENGE_EXPIRED') this.mfaToken.set(null);
      await this.ui.alert(ES.login.mfaTitle, failure.message);
    }
  }

  /** Back to the username and password. */
  protected restart(): void {
    this.form.reset();
    this.mfaToken.set(null);
  }

  private async enter(user: AuthUser): Promise<void> {
    if (user.must_change_password) {
      await this.ui.alert(ES.login.mustChangePasswordTitle, ES.login.mustChangePassword);
    }
    await this.router.navigateByUrl(this.auth.landingFor(user));
  }

  private async showFailure(error: unknown): Promise<void> {
    const failure = toApiFailure(error);
    const header =
      failure.code === 'SERVICE_UNAVAILABLE'
        ? ES.login.serverDownTitle
        : ES.login.title[this.userType()];
    await this.ui.alert(header, failure.message);
  }
}
