import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonCardHeader } from '@ionic/angular/ion-card-header';
import { IonCardTitle } from '@ionic/angular/ion-card-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonToggle } from '@ionic/angular/ion-toggle';
import {
  changePasswordRequestSchema,
  changeUsernameRequestSchema,
  type MeResponse,
} from '@esclerosismedicion/shared';
import { type IssueDetail, issueMessages, toApiFailure } from '../../core/api/api-error';
import { AccountService } from '../../core/account/account.service';
import { AuthService, MFA_SETUP_PATH } from '../../core/auth/auth.service';
import { type HasUnsavedChanges } from '../../core/auth/guards';
import { UiService } from '../../core/ui/ui.service';
import { issuesFor, validateWith } from '../../core/validation';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { RecoveryCodesModal } from './recovery-codes-modal';

type Action = 'password' | 'username';

/**
 * Profile of patients and professionals (original design, figures 9–10, 31–32): own information and
 * change of username or password, with the current credentials as confirmation. Professionals
 * also see their second factor (D-080): new recovery codes or another phone.
 */
@Component({
  selector: 'em-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    DatePipe,
    ReactiveFormsModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonList,
    IonItem,
    IonInput,
    IonInputPasswordToggle,
    IonSelect,
    IonSelectOption,
    IonButton,
    IonSpinner,
    IonToggle,
    IonRouterLink,
    RouterLink,
  ],
  templateUrl: './profile.page.html',
  styleUrl: './profile.page.scss',
})
export class ProfilePage implements OnInit, HasUnsavedChanges {
  protected readonly t = ES;
  protected readonly dates = ES.dates;
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly me = signal<MeResponse | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly action = signal<Action>('password');
  protected readonly issues = signal<IssueDetail[]>([]);
  protected readonly mustChangePassword = computed(
    () => this.auth.user()?.must_change_password ?? false,
  );
  protected readonly mfaSetupPath = MFA_SETUP_PATH;
  /** Below this many unused recovery codes, the profile suggests new ones. */
  protected readonly fewRecoveryCodes = 3;
  protected readonly home = computed(() => {
    const role = this.auth.role();
    return role ? this.auth.homeFor(role) : '/';
  });

  protected readonly form = inject(FormBuilder).nonNullable.group({
    currentUsername: [''],
    currentPassword: [''],
    newUsername: [''],
    newPassword: [''],
    newPasswordRepeat: [''],
  });

  /** After the first submit, errors are re-checked as the user types. */
  private submitted = false;

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.submitted) this.issues.set(this.validate().issues);
    });
  }

  ngOnInit(): void {
    void this.load();
  }

  /** Request body of the chosen action and its issues against the shared schema. */
  private validate() {
    const raw = this.form.getRawValue();
    if (this.action() === 'username') {
      const body = {
        currentUsername: raw.currentUsername,
        currentPassword: raw.currentPassword,
        newUsername: raw.newUsername,
      };
      return { body, issues: validateWith(changeUsernameRequestSchema, body) };
    }
    const body = {
      currentUsername: raw.currentUsername,
      currentPassword: raw.currentPassword,
      newPassword: raw.newPassword,
      newPasswordRepeat: raw.newPasswordRepeat,
    };
    return { body, issues: validateWith(changePasswordRequestSchema, body) };
  }

  protected async load(): Promise<void> {
    this.loadFailed.set(false);
    try {
      this.me.set(await this.account.me());
    } catch {
      this.loadFailed.set(true);
    }
  }

  /** The patient's own email reminders (D-092); the toggle shows the stored value on failure. */
  protected async changeReminders(on: boolean): Promise<void> {
    const me = this.me();
    if (me?.role !== 'patient' || me.profile.recordatorios === on) return;
    const L = ES.profile.reminders;
    try {
      await this.ui.withLoading(L.saving, () => this.account.changeReminders(on));
      this.me.set({ ...me, profile: { ...me.profile, recordatorios: on } });
      await this.ui.toast(on ? L.on : L.off);
    } catch (error) {
      await this.ui.alert(L.error, toApiFailure(error).message);
      await this.load();
    }
  }

  protected async newRecoveryCodes(): Promise<void> {
    if (await this.ui.openModal<boolean>(RecoveryCodesModal)) await this.load();
  }

  hasUnsavedChanges(): boolean {
    return Object.values(this.form.getRawValue()).some((value) => value !== '');
  }

  protected fieldErrors(path: string): string[] {
    return issueMessages(issuesFor(this.issues(), path).map((code) => ({ path, code })));
  }

  protected selectAction(value: unknown): void {
    if (value === 'password' || value === 'username') {
      this.action.set(value);
      this.submitted = false;
      this.issues.set([]);
    }
  }

  protected async submit(): Promise<void> {
    const raw = this.form.getRawValue();
    const action = this.action();
    this.submitted = true;
    const { body, issues } = this.validate();
    this.issues.set(issues);
    if (issues.length > 0) {
      await this.ui.alert(ES.profile.formErrorsTitle, issueMessages(issues));
      return;
    }

    try {
      await this.ui.withLoading(ES.profile.saving, () =>
        action === 'username'
          ? this.account.changeUsername(changeUsernameRequestSchema.parse(body))
          : this.account.changePassword(changePasswordRequestSchema.parse(body)),
      );
    } catch (error) {
      // Never leave passwords typed in the form after a failed attempt.
      this.form.patchValue({ currentPassword: '', newPassword: '', newPasswordRepeat: '' });
      await this.showFailure(error);
      return;
    }

    this.submitted = false;
    this.form.reset();
    this.issues.set([]);
    if (action === 'username') {
      this.auth.updateUser({ username: raw.newUsername.trim().toLowerCase() });
      await this.ui.toast(ES.profile.usernameChanged);
      await this.load();
      return;
    }
    const wasTemporary = this.mustChangePassword();
    this.auth.updateUser({ must_change_password: false });
    await this.ui.toast(ES.profile.passwordChanged);
    const user = this.auth.user();
    if (wasTemporary && user) await this.router.navigateByUrl(this.auth.landingFor(user));
  }

  private async showFailure(error: unknown): Promise<void> {
    const failure = toApiFailure(error);
    if (failure.code === 'INVALID_CREDENTIALS') {
      await this.ui.alert(ES.profile.invalidCurrentTitle, ES.profile.invalidCurrent);
    } else if (failure.code === 'VALIDATION_ERROR' && failure.details.length > 0) {
      this.issues.set(failure.details);
      await this.ui.alert(ES.profile.formErrorsTitle, issueMessages(failure.details));
    } else {
      await this.ui.alert(ES.profile.title, failure.message);
    }
  }
}
