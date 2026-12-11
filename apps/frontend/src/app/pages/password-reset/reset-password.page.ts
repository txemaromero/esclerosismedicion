import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import {
  type PasswordResetLinkResponse,
  passwordResetConfirmSchema,
} from '@esclerosismedicion/shared';
import { AccountService } from '../../core/account/account.service';
import { type IssueDetail, issueMessages, toApiFailure } from '../../core/api/api-error';
import { UiService } from '../../core/ui/ui.service';
import { issuesFor, validateWith } from '../../core/validation';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';

type State = 'checking' | 'form' | 'invalid' | 'error' | 'done';

/**
 * Page of the reset link sent by email (D-087): `/reset-password#<token>`. The token travels in
 * the fragment, which browsers never send to a server; the page takes it out of the address bar
 * at once, so it stays neither on screen nor in the history.
 */
@Component({
  selector: 'em-reset-password-page',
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
  templateUrl: './reset-password.page.html',
  styleUrl: './password-reset.scss',
})
export class ResetPasswordPage implements OnInit {
  protected readonly t = ES;
  private readonly account = inject(AccountService);
  private readonly ui = inject(UiService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

  private token = '';
  protected readonly state = signal<State>('checking');
  protected readonly link = signal<PasswordResetLinkResponse | null>(null);
  protected readonly loginPath = computed(() => `/login/${this.link()?.userType ?? 'patient'}`);
  protected readonly issues = signal<IssueDetail[]>([]);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    newPassword: [''],
    newPasswordRepeat: [''],
  });

  ngOnInit(): void {
    this.token = this.route.snapshot.fragment ?? '';
    this.location.replaceState(this.location.path(false));
    void this.check();
  }

  protected async check(): Promise<void> {
    if (!this.token) {
      this.state.set('invalid');
      return;
    }
    this.state.set('checking');
    try {
      this.link.set(await this.account.checkResetLink(this.token));
      this.state.set('form');
    } catch (error) {
      this.state.set(this.linkFailed(error) ? 'invalid' : 'error');
    }
  }

  /** The link no longer works (as opposed to a server that does not answer). */
  private linkFailed(error: unknown): boolean {
    const { code } = toApiFailure(error);
    return (
      code === 'RESET_LINK_INVALID' ||
      code === 'VALIDATION_ERROR' ||
      code === 'PASSWORD_RESET_DISABLED'
    );
  }

  protected fieldErrors(path: string): string[] {
    return issueMessages(issuesFor(this.issues(), path).map((code) => ({ path, code })));
  }

  protected async submit(): Promise<void> {
    const body = { token: this.token, ...this.form.getRawValue() };
    const issues = validateWith(passwordResetConfirmSchema, body);
    this.issues.set(issues);
    if (issues.length > 0) {
      await this.ui.alert(ES.profile.formErrorsTitle, issueMessages(issues));
      return;
    }
    try {
      await this.ui.withLoading(ES.resetPassword.saving, () =>
        this.account.resetPassword(passwordResetConfirmSchema.parse(body)),
      );
    } catch (error) {
      this.form.reset();
      const failure = toApiFailure(error);
      if (failure.code === 'RESET_LINK_INVALID') {
        this.state.set('invalid');
      } else if (failure.code === 'VALIDATION_ERROR' && failure.details.length > 0) {
        this.issues.set(failure.details);
        await this.ui.alert(ES.profile.formErrorsTitle, issueMessages(failure.details));
      } else {
        await this.ui.alert(ES.resetPassword.title, failure.message);
      }
      return;
    }
    this.token = '';
    this.form.reset();
    this.state.set('done');
  }
}
