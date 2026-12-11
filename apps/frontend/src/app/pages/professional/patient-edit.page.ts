import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import {
  generatePassword,
  type PatientDto,
  SEXOS,
  type Sexo,
  updatePatientRequestSchema,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import { keyOutline } from 'ionicons/icons';
import { type IssueDetail, issueMessages, toApiFailure } from '../../core/api/api-error';
import { type HasUnsavedChanges } from '../../core/auth/guards';
import { PatientsService } from '../../core/patients/patients.service';
import { UiService } from '../../core/ui/ui.service';
import { fieldMessages, validateWith } from '../../core/validation';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { DateField, formatCalendarDate } from '../../shared/date-field';
import { CredentialsModal } from './credentials-modal';
import { buildUpdateRequest, EDSS_OPTIONS, formatEdss } from './patient-form';

/**
 * Modify a patient (original design, figures 37–38): every field shows its current value and starts empty;
 * only the fields filled in are sent. Also resets forgotten credentials.
 */
@Component({
  selector: 'em-patient-edit-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    DateField,
    ReactiveFormsModule,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonButton,
    IonIcon,
    IonSpinner,
  ],
  templateUrl: './patient-edit.page.html',
  styleUrl: './patient-form.scss',
})
export class PatientEditPage implements HasUnsavedChanges {
  /** Route parameter `:recordId`. */
  readonly recordId = input.required<string>();

  protected readonly t = ES.patientForm;
  protected readonly page = ES.editPatient;
  protected readonly notProvided = ES.common.notProvided;
  protected readonly sexos = SEXOS;
  protected readonly edssOptions = EDSS_OPTIONS;
  protected readonly formatEdss = formatEdss;
  private readonly api = inject(PatientsService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly patient = signal<PatientDto | null>(null);
  protected readonly issues = signal<IssueDetail[]>([]);
  protected readonly detailUrl = computed(() => `/pro/patients/${this.recordId()}`);
  private saved = false;
  /** After the first submit, errors are re-checked as the professional types. */
  private submitted = false;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    nombre: [''],
    apellidos: [''],
    sexo: new FormControl<Sexo | ''>('', { nonNullable: true }),
    nacimiento: [''],
    EDSS: new FormControl<number | null>(null),
    email: [''],
    telefono: [''],
    otros_sintomas: [''],
    username: [''],
    password: [''],
  });

  constructor() {
    addIcons({ keyOutline });
    effect(() => {
      void this.load(this.recordId());
    });
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.submitted) this.issues.set(this.validate());
    });
  }

  private validate(): IssueDetail[] {
    const body = buildUpdateRequest(this.form.getRawValue());
    // An empty form is reported on submit ("no changes"), not as a field error.
    if (Object.keys(body).length === 0) return [];
    return validateWith(updatePatientRequestSchema, body);
  }

  hasUnsavedChanges(): boolean {
    if (this.saved) return false;
    return Object.values(this.form.getRawValue()).some((value) => value !== '' && value !== null);
  }

  protected current(value: string | number | null | undefined): string {
    return this.t.current(
      value === null || value === undefined || value === '' ? this.notProvided : String(value),
    );
  }

  protected currentBirthDate(patient: PatientDto): string {
    return this.t.current(formatCalendarDate(patient.nacimiento));
  }

  protected errors(path: string): string[] {
    return fieldMessages(this.issues(), path);
  }

  protected generate(): void {
    this.form.controls.password.setValue(generatePassword());
  }

  private async load(param: string): Promise<void> {
    const recordId = Number(param);
    try {
      if (!Number.isInteger(recordId) || recordId <= 0) throw new Error('Invalid id');
      this.patient.set(await this.api.get(recordId));
    } catch {
      await this.ui.alert(this.page.title, ES.patientDetail.notFound);
      await this.router.navigateByUrl('/pro');
    }
  }

  protected async submit(): Promise<void> {
    const patient = this.patient();
    if (!patient) return;
    const body = buildUpdateRequest(this.form.getRawValue());
    if (Object.keys(body).length === 0) {
      await this.ui.alert(this.page.title, this.page.noChanges);
      return;
    }
    this.submitted = true;
    const issues = this.validate();
    this.issues.set(issues);
    if (issues.length > 0) {
      await this.ui.alert(ES.createPatient.missingTitle, issueMessages(issues));
      return;
    }
    const resetting = 'username' in body || 'password' in body;
    if (
      resetting &&
      !(await this.ui.confirm({
        header: this.page.confirmResetTitle,
        message: this.page.confirmReset,
        confirmText: ES.common.continue,
      }))
    ) {
      return;
    }

    try {
      const updated = await this.ui.withLoading(this.page.saving, () =>
        this.api.update(patient.record_id, updatePatientRequestSchema.parse(body)),
      );
      this.saved = true;
      await this.ui.toast(this.page.saved);
      if (resetting) {
        await this.ui.openModal(CredentialsModal, {
          username: updated.username,
          password: typeof body['password'] === 'string' ? body['password'] : null,
        });
      }
      await this.router.navigateByUrl(this.detailUrl());
    } catch (error) {
      const failure = toApiFailure(error);
      if (failure.details.length > 0) {
        this.issues.set(failure.details);
        await this.ui.alert(ES.createPatient.missingTitle, issueMessages(failure.details));
      } else {
        await this.ui.alert(this.page.title, failure.message);
      }
    }
  }
}
