import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFab } from '@ionic/angular/ion-fab';
import { IonFabButton } from '@ionic/angular/ion-fab-button';
import { IonFabList } from '@ionic/angular/ion-fab-list';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonRouterLink } from '@ionic/angular/ion-router-link';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import {
  type PatientListItem,
  type PatientSort,
  type PatientStatus,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import {
  add,
  alertCircle,
  ellipsisVertical,
  personAddOutline,
  personCircleOutline,
  refreshOutline,
} from 'ionicons/icons';
import { AuthService } from '../../core/auth/auth.service';
import { PatientsService } from '../../core/patients/patients.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { AppHeader } from '../../shared/app-header';
import { filterPatients } from './patient-form';

/**
 * Professional main page (original design, figure 30): own patients only, instant search, sorting by name
 * or last activity, BVMT-R correction alerts, pull-to-refresh and a refresh button. Discharged
 * patients are listed apart (D-088).
 */
@Component({
  selector: 'em-professional-main-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppHeader,
    DatePipe,
    RouterLink,
    IonRouterLink,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonSearchbar,
    IonSelect,
    IonSelectOption,
    IonButton,
    IonIcon,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonSpinner,
    IonCard,
    IonCardContent,
    IonFab,
    IonFabButton,
    IonFabList,
  ],
  templateUrl: './professional-main.page.html',
  styleUrl: './professional-main.page.scss',
})
export class ProfessionalMainPage implements OnInit {
  protected readonly t = ES.proMain;
  protected readonly dateTime = ES.dates.dateTime;
  protected readonly date = ES.dates.date;
  private readonly auth = inject(AuthService);
  private readonly patientsApi = inject(PatientsService);
  private readonly ui = inject(UiService);

  protected readonly greeting = computed(() => this.t.greeting(this.auth.user()?.nombre ?? ''));
  protected readonly patients = signal<PatientListItem[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly sort = signal<PatientSort>('name');
  /** Patients under follow-up, or discharged ones (D-088). */
  protected readonly status = signal<PatientStatus>('active');
  protected readonly query = signal('');
  protected readonly visible = computed(() => filterPatients(this.patients() ?? [], this.query()));

  constructor() {
    addIcons({
      add,
      alertCircle,
      ellipsisVertical,
      personAddOutline,
      personCircleOutline,
      refreshOutline,
    });
  }

  ngOnInit(): void {
    void this.load();
  }

  /** Ionic lifecycle: reload when coming back (e.g. after creating or editing a patient). */
  ionViewWillEnter(): void {
    if (this.patients() !== null) void this.load();
  }

  protected async load(): Promise<void> {
    this.loadFailed.set(false);
    try {
      this.patients.set(await this.patientsApi.list(this.sort(), this.status()));
    } catch {
      this.loadFailed.set(true);
    }
  }

  protected async refresh(): Promise<void> {
    await this.load();
    if (!this.loadFailed()) await this.ui.toast(this.t.refreshed, 'medium');
  }

  /** Pull-to-refresh. */
  protected async onPull(event: CustomEvent): Promise<void> {
    await this.load();
    await (event.target as HTMLIonRefresherElement).complete();
  }

  protected changeSort(value: unknown): void {
    if ((value === 'name' || value === 'activity') && value !== this.sort()) {
      this.sort.set(value);
      void this.load();
    }
  }

  protected changeStatus(value: unknown): void {
    if ((value === 'active' || value === 'inactive') && value !== this.status()) {
      this.status.set(value);
      void this.load();
    }
  }

  protected search(value: string | null | undefined): void {
    this.query.set(value ?? '');
  }
}
