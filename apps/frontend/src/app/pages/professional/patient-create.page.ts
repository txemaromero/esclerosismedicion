import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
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
import { IonTextarea } from '@ionic/angular/ion-textarea';
import {
  createPatientRequestSchema,
  generatePassword,
  SEXOS,
  type Sexo,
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
import { DateField } from '../../shared/date-field';
import { CredentialsModal } from './credentials-modal';
import { buildCreateRequest, EDSS_OPTIONS, formatEdss } from './patient-form';

/**
 * New patient (original design, figures 33–34). The server assigns the ID, the username and the
 * professional; the temporary password is shown once in a dialog to hand it to the patient.
 */
@Component({
  selector: 'em-patient-create-page',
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
  ],
  templateUrl: './patient-create.page.html',
  styleUrl: './patient-form.scss',
})
export class PatientCreatePage implements HasUnsavedChanges {
  protected readonly t = ES.patientForm;
  protected readonly page = ES.createPatient;
  protected readonly sexos = SEXOS;
  protected readonly edssOptions = EDSS_OPTIONS;
  protected readonly formatEdss = formatEdss;
  private readonly api = inject(PatientsService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly issues = signal<IssueDetail[]>([]);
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
    password: [''],
  });

  constructor() {
    addIcons({ keyOutline });
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.submitted) this.issues.set(this.validate());
    });
  }

  private validate(): IssueDetail[] {
    return validateWith(createPatientRequestSchema, buildCreateRequest(this.form.getRawValue()));
  }

  hasUnsavedChanges(): boolean {
    if (this.saved) return false;
    return Object.values(this.form.getRawValue()).some((value) => value !== '' && value !== null);
  }

  protected errors(path: string): string[] {
    return fieldMessages(this.issues(), path);
  }

  protected generate(): void {
    this.form.controls.password.setValue(generatePassword());
  }

  protected async submit(): Promise<void> {
    this.submitted = true;
    const body = buildCreateRequest(this.form.getRawValue());
    const issues = this.validate();
    this.issues.set(issues);
    if (issues.length > 0) {
      await this.ui.alert(this.page.missingTitle, issueMessages(issues));
      return;
    }
    try {
      const created = await this.ui.withLoading(this.page.creating, () =>
        this.api.create(createPatientRequestSchema.parse(body)),
      );
      this.saved = true;
      await this.ui.toast(this.page.created);
      await this.ui.openModal(CredentialsModal, {
        username: created.credentials.username,
        password: created.credentials.password,
      });
      await this.router.navigateByUrl('/pro');
    } catch (error) {
      const failure = toApiFailure(error);
      if (failure.details.length > 0) {
        this.issues.set(failure.details);
        await this.ui.alert(this.page.missingTitle, issueMessages(failure.details));
      } else {
        await this.ui.alert(this.page.title, failure.message);
      }
    }
  }
}
