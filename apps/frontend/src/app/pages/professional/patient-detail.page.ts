import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonCardHeader } from '@ionic/angular/ion-card-header';
import { IonCardTitle } from '@ionic/angular/ion-card-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonNote } from '@ionic/angular/ion-note';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonToggle } from '@ionic/angular/ion-toggle';
import {
  type PatientDto,
  type PatientSummaryResponse,
  TEST_TYPES,
  type TestType,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import {
  alertCircle,
  createOutline,
  downloadOutline,
  personAddOutline,
  personRemoveOutline,
} from 'ionicons/icons';
import { toApiFailure } from '../../core/api/api-error';
import { PatientsService } from '../../core/patients/patients.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { saveJsonFile } from '../../shared/download';
import { ageOn, formatEdss } from './patient-form';
import {
  type PeriodChoice,
  periodChoice,
  type PeriodOption,
  periodOptions,
  withPeriod,
} from './periodicity';

interface TestEntry {
  type: TestType;
  count: number;
  pending: number;
}

/** One test in the periodicity card (D-089). */
interface PeriodicityRow {
  type: TestType;
  value: PeriodChoice;
  options: PeriodOption[];
  available: boolean;
  nextAvailableAt: string | null;
}

/**
 * Patient record (original design, figures 35–36): general data, the test types this patient has completed
 * (only those) with a warning next to a BVMT-R waiting for correction, "Modificar paciente",
 * "Exportar datos" (D-084), "Dar de baja" / "Reactivar" (D-088), the periodicity of each test
 * for this patient (D-089) and their email reminders, if the hospital sends them (D-090).
 */
@Component({
  selector: 'em-patient-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    DatePipe,
    RouterLink,
    IonRouterLink,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonButton,
    IonIcon,
    IonSpinner,
    IonSelect,
    IonSelectOption,
    IonNote,
    IonToggle,
  ],
  templateUrl: './patient-detail.page.html',
  styleUrl: './patient-detail.page.scss',
})
export class PatientDetailPage {
  /** Route parameter `:recordId`. */
  readonly recordId = input.required<string>();

  protected readonly t = ES.patientDetail;
  protected readonly testNames = ES.tests.names;
  protected readonly testFullNames = ES.tests.fullNames;
  protected readonly dates = ES.dates;
  protected readonly notProvided = ES.common.notProvided;
  protected readonly formatEdss = formatEdss;
  private readonly api = inject(PatientsService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly patient = signal<PatientDto | null>(null);
  protected readonly summary = signal<PatientSummaryResponse | null>(null);
  protected readonly age = computed(() => {
    const patient = this.patient();
    return patient ? ageOn(patient.nacimiento) : null;
  });
  protected readonly tests = computed<TestEntry[]>(() => {
    const summary = this.summary();
    if (!summary) return [];
    return summary.tipos_realizados.map((type) => ({
      type,
      count: summary.num_tests[type],
      pending: type === 'bvmt' ? summary.bvmt_pendientes : 0,
    }));
  });

  protected readonly periodicityRows = computed<PeriodicityRow[]>(() => {
    const patient = this.patient();
    const summary = this.summary();
    if (!patient || !summary) return [];
    const { dias_hospital: defaultDays, tests } = summary.disponibilidad;
    return TEST_TYPES.map((type) => ({
      type,
      value: periodChoice(patient.periodicidad, type),
      options: periodOptions(defaultDays, patient.periodicidad[type]),
      available: tests[type].disponible,
      nextAvailableAt: tests[type].disponible_desde,
    }));
  });

  constructor() {
    addIcons({
      alertCircle,
      createOutline,
      downloadOutline,
      personAddOutline,
      personRemoveOutline,
    });
    effect(() => {
      void this.load(this.recordId());
    });
  }

  /** Ionic lifecycle: refresh when coming back from editing or correcting. */
  ionViewWillEnter(): void {
    if (this.patient()) void this.load(this.recordId());
  }

  private async load(param: string): Promise<void> {
    const recordId = Number(param);
    if (!Number.isInteger(recordId) || recordId <= 0) {
      await this.leave(this.t.notFound);
      return;
    }
    try {
      const [patient, summary] = await Promise.all([
        this.api.get(recordId),
        this.api.summary(recordId),
      ]);
      this.patient.set(patient);
      this.summary.set(summary);
    } catch (error) {
      const failure = toApiFailure(error);
      await this.leave(failure.code === 'NOT_FOUND' ? this.t.notFound : failure.message);
    }
  }

  /** Saves the period chosen for one test, then shows when each test is due (D-089). */
  protected async changePeriod(type: TestType, value: unknown): Promise<void> {
    const patient = this.patient();
    if (!patient || typeof value !== 'string') return;
    const choice = value as PeriodChoice;
    if (choice === periodChoice(patient.periodicidad, type)) return;
    const L = this.t.periodicity;
    try {
      const updated = await this.ui.withLoading(L.saving, () =>
        this.api.update(patient.record_id, {
          periodicidad: withPeriod(patient.periodicidad, type, choice),
        }),
      );
      this.patient.set(updated);
      this.summary.set(await this.api.summary(patient.record_id));
      await this.ui.toast(L.saved);
    } catch (error) {
      await this.ui.alert(L.saveError, toApiFailure(error).message);
      // The select shows the stored value again.
      await this.load(this.recordId());
    }
  }

  /** Email reminders of this patient when a test is due again (D-090). */
  protected async changeReminders(on: boolean): Promise<void> {
    const patient = this.patient();
    if (!patient || patient.recordatorios === on) return;
    const L = this.t.periodicity;
    try {
      const updated = await this.ui.withLoading(L.saving, () =>
        this.api.update(patient.record_id, { recordatorios: on }),
      );
      this.patient.set(updated);
      await this.ui.toast(on ? L.remindersOn : L.remindersOff);
    } catch (error) {
      await this.ui.alert(L.remindersError, toApiFailure(error).message);
      await this.load(this.recordId());
    }
  }

  /** Discharge from follow-up (D-088), after explaining what it means. */
  protected async deactivate(): Promise<void> {
    const patient = this.patient();
    if (!patient) return;
    const confirmed = await this.ui.confirm({
      header: this.t.dischargeTitle,
      message: this.t.dischargeMessage,
      confirmText: this.t.discharge,
    });
    if (!confirmed) return;
    await this.changeStatus(this.t.dischargeTitle, this.t.discharging, this.t.dischargedToast, () =>
      this.api.deactivate(patient.record_id),
    );
  }

  protected async reactivate(): Promise<void> {
    const patient = this.patient();
    if (!patient) return;
    const confirmed = await this.ui.confirm({
      header: this.t.reactivateTitle,
      message: this.t.reactivateMessage,
      confirmText: this.t.reactivate,
    });
    if (!confirmed) return;
    await this.changeStatus(
      this.t.reactivateTitle,
      this.t.reactivating,
      this.t.reactivatedToast,
      () => this.api.reactivate(patient.record_id),
    );
  }

  private async changeStatus(
    title: string,
    loading: string,
    done: string,
    request: () => Promise<PatientDto>,
  ): Promise<void> {
    try {
      this.patient.set(await this.ui.withLoading(loading, request));
      await this.ui.toast(done);
    } catch (error) {
      await this.ui.alert(title, toApiFailure(error).message);
    }
  }

  /**
   * Downloads everything stored about the patient, after warning that the file holds health
   * data (rights of access and portability, D-084).
   */
  protected async exportData(): Promise<void> {
    const patient = this.patient();
    if (!patient) return;
    const confirmed = await this.ui.confirm({
      header: this.t.exportTitle,
      message: this.t.exportMessage,
      confirmText: this.t.exportConfirm,
    });
    if (!confirmed) return;
    try {
      const data = await this.ui.withLoading(this.t.exporting, () =>
        this.api.exportData(patient.record_id),
      );
      const day = data.fecha_exportacion.slice(0, 10);
      saveJsonFile(data, `esclerosismedicion-paciente-${String(patient.record_id)}-${day}.json`);
      await this.ui.toast(this.t.exported);
    } catch (error) {
      await this.ui.alert(this.t.exportTitle, toApiFailure(error).message);
    }
  }

  private async leave(message: string): Promise<void> {
    await this.ui.alert(this.t.title, message);
    await this.router.navigateByUrl('/pro');
  }
}
