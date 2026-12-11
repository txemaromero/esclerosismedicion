import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import {
  type BvmtRecord,
  detectSdmtDrops,
  type PatientDto,
  type TestType,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import { alertCircle, warning } from 'ionicons/icons';
import { toApiFailure } from '../../../core/api/api-error';
import { PatientsService } from '../../../core/patients/patients.service';
import { UiService } from '../../../core/ui/ui.service';
import { ES } from '../../../i18n/es';
import { AppHeader } from '../../../shared/app-header';
import { parseTestType } from '../../../tests/test-catalog';
import { ageOn, formatEdss } from '../patient-form';
import { BvmtResults } from './bvmt-results';
import { ClntResults } from './clnt-results';
import { CowatResults } from './cowat-results';
import { JloResults } from './jlo-results';
import { PasatResults } from './pasat-results';
import { type ResultsData, testName } from './results-data';
import { SdmtResults } from './sdmt-results';

const EVOLUTION = 'evolution';

interface Tab {
  value: string;
  label: string;
  /** Marker next to the label (never colour alone: icon plus hidden text). */
  flag: 'pending' | 'drop' | null;
}

/**
 * Results of one test type for one patient: patient header, an «Evolución» tab
 * plus one tab per test. Only the active tab is rendered, so its charts are created when the tab
 * is shown and destroyed when another one is chosen.
 */
@Component({
  selector: 'em-patient-test-results-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    DatePipe,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonIcon,
    IonButton,
    IonSpinner,
    PasatResults,
    SdmtResults,
    ClntResults,
    CowatResults,
    BvmtResults,
    JloResults,
  ],
  templateUrl: './patient-test-results.page.html',
  styleUrl: './patient-test-results.page.scss',
})
export class PatientTestResultsPage {
  /** Route parameters. */
  readonly recordId = input.required<string>();
  readonly type = input.required<string>();

  protected readonly t = ES.proResults;
  protected readonly fields = ES.patientDetail.fields;
  protected readonly years = ES.patientDetail.years;
  protected readonly dates = ES.dates;
  protected readonly retryText = ES.common.retry;
  protected readonly formatEdss = formatEdss;
  private readonly api = inject(PatientsService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly patient = signal<PatientDto | null>(null);
  protected readonly data = signal<ResultsData | null>(null);
  protected readonly tab = signal<string>(EVOLUTION);

  protected readonly patientId = computed(() => Number(this.recordId()));
  protected readonly detailUrl = computed(() => `/pro/patients/${this.recordId()}`);
  protected readonly testType = computed(() => parseTestType(this.type()));
  protected readonly title = computed(() => {
    const type = this.testType();
    return type ? this.t.title(ES.tests.names[type]) : '';
  });
  protected readonly age = computed(() => {
    const patient = this.patient();
    return patient ? ageOn(patient.nacimiento) : null;
  });

  /** Tests in `test_id` order, whatever their type. */
  protected readonly records = computed<{ test_id: number; date: string }[]>(
    () => this.data()?.records ?? [],
  );
  /** Selected test, or `null` on the «Evolución» tab. */
  protected readonly testId = computed(() => {
    const tab = this.tab();
    return tab === EVOLUTION ? null : Number(tab);
  });
  protected readonly selectedRecord = computed(
    () => this.records().find((record) => record.test_id === this.testId()) ?? null,
  );
  protected readonly tabs = computed<Tab[]>(() => {
    const data = this.data();
    if (!data) return [];
    const flagged = new Map<number, Tab['flag']>();
    if (data.type === 'bvmt') {
      for (const record of data.records)
        if (!record.corrected) flagged.set(record.test_id, 'pending');
    }
    if (data.type === 'sdmt') {
      for (const drop of detectSdmtDrops(data.records)) flagged.set(drop.test_id, 'drop');
    }
    return data.records.map((record) => ({
      value: String(record.test_id),
      label: testName(data.type, record.test_id),
      flag: flagged.get(record.test_id) ?? null,
    }));
  });
  protected readonly selectedBvmt = computed(() => {
    const data = this.data();
    return data?.type === 'bvmt'
      ? (data.records.find((record) => record.test_id === this.testId()) ?? null)
      : null;
  });

  // Records narrowed per type, for the type-specific components.
  protected readonly pasat = computed(() => this.recordsOf('pasat'));
  protected readonly sdmt = computed(() => this.recordsOf('sdmt'));
  protected readonly clnt = computed(() => this.recordsOf('clnt'));
  protected readonly cowat = computed(() => this.recordsOf('cowat'));
  protected readonly bvmt = computed(() => this.recordsOf('bvmt'));
  protected readonly jlo = computed(() => this.recordsOf('jlo'));

  constructor() {
    addIcons({ alertCircle, warning });
    effect(() => {
      const recordId = this.recordId();
      const type = this.type();
      untracked(() => {
        void this.load(recordId, type);
      });
    });
  }

  protected selectTab(value: unknown): void {
    if (typeof value === 'string' || typeof value === 'number') this.tab.set(String(value));
  }

  protected openTest(testId: number): void {
    this.tab.set(String(testId));
  }

  protected retry(): void {
    void this.load(this.recordId(), this.type());
  }

  /** The server's corrected BVMT-R replaces the pending one; the view refreshes by itself. */
  protected onBvmtCorrected(record: BvmtRecord): void {
    this.data.update((data) =>
      data?.type === 'bvmt'
        ? {
            type: 'bvmt',
            records: data.records.map((r) => (r.test_id === record.test_id ? record : r)),
          }
        : data,
    );
  }

  private recordsOf<T extends TestType>(type: T) {
    const data = this.data();
    return data?.type === type
      ? (data.records as Extract<ResultsData, { type: T }>['records'])
      : null;
  }

  private async load(recordIdParam: string, typeParam: string): Promise<void> {
    const recordId = Number(recordIdParam);
    const type = parseTestType(typeParam);
    if (!Number.isInteger(recordId) || recordId <= 0) {
      await this.leave('/pro', ES.patientDetail.notFound);
      return;
    }
    if (!type) {
      await this.router.navigateByUrl(`/pro/patients/${recordId}`, { replaceUrl: true });
      return;
    }
    this.state.set('loading');
    try {
      const [patient, records] = await Promise.all([
        this.api.get(recordId),
        this.api.tests(recordId, type),
      ]);
      this.patient.set(patient);
      this.data.set({ type, records } as ResultsData);
      // Keep the chosen tab after a reload if that test still exists.
      const tab = this.tab();
      if (tab !== EVOLUTION && !records.some((record) => String(record.test_id) === tab)) {
        this.tab.set(EVOLUTION);
      }
      this.state.set('ready');
    } catch (error) {
      const failure = toApiFailure(error);
      if (failure.code === 'NOT_FOUND') {
        await this.leave('/pro', ES.patientDetail.notFound);
      } else {
        this.state.set('error');
      }
    }
  }

  private async leave(url: string, message: string): Promise<void> {
    await this.ui.alert(ES.patientDetail.title, message);
    await this.router.navigateByUrl(url);
  }
}
