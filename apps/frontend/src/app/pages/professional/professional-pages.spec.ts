import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  type CreatePatientResponse,
  type PatientDto,
  type PatientExport,
  type PatientListItem,
  type PatientSummaryResponse,
  TEST_TYPES,
} from '@esclerosismedicion/shared';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../../testing/fakes';
import { AuthService } from '../../core/auth/auth.service';
import { PatientsService } from '../../core/patients/patients.service';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { CredentialsModal } from './credentials-modal';
import { PatientCreatePage } from './patient-create.page';
import { PatientDetailPage } from './patient-detail.page';
import { PatientEditPage } from './patient-edit.page';
import { ProfessionalMainPage } from './professional-main.page';

const patient: PatientDto = {
  record_id: 7,
  username: '7',
  fecha_app: '2026-01-10T09:00:00.000Z',
  nombre: 'Ana',
  apellidos: 'Ficticia',
  sexo: 'Mujer',
  nacimiento: '1980-05-17T00:00:00.000Z',
  EDSS: 3.5,
  email: null,
  telefono: null,
  med_responsable: 'Pro Ficticio',
  medico: 2,
  otros_sintomas: null,
  last_activity: null,
  must_change_password: false,
  fecha_baja: null,
  periodicidad: {},
  recordatorios: true,
  recordatorio_enviado: null,
};

/** Every test available, with the hospital's period (365 days). */
const periodicity = (
  tests: Partial<PatientSummaryResponse['disponibilidad']['tests']> = {},
): PatientSummaryResponse['disponibilidad'] => ({
  dias_hospital: 365,
  tests: {
    ...(Object.fromEntries(
      TEST_TYPES.map((type) => [
        type,
        { disponible: true, disponible_desde: null, dias: 365, propio: false },
      ]),
    ) as PatientSummaryResponse['disponibilidad']['tests']),
    ...tests,
  },
});

const listItem = (record_id: number, nombre: string): PatientListItem => ({
  record_id,
  nombre,
  apellidos: 'Ficticio',
  last_activity: null,
  bvmt_pendiente: false,
  fecha_baja: null,
});

type Api = Record<keyof PatientsService, ReturnType<typeof vi.fn>>;

interface FormApi {
  form: { patchValue(value: object): void; getRawValue(): Record<string, unknown> };
  issues(): { path: string; code: string }[];
  submit(): Promise<void>;
  hasUnsavedChanges(): boolean;
}

describe('professional pages', () => {
  let ui: FakeUiService;
  let api: Api;
  let router: Router;

  beforeEach(() => {
    ui = new FakeUiService();
    api = {
      list: vi.fn(),
      create: vi.fn(),
      get: vi.fn(),
      update: vi.fn(),
      summary: vi.fn(),
      tests: vi.fn(),
      correctBvmt: vi.fn(),
      exportData: vi.fn(),
      deactivate: vi.fn(),
      reactivate: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UiService, useValue: ui },
        { provide: PatientsService, useValue: api },
        {
          provide: AuthService,
          useValue: { user: signal({ nombre: 'Laura' }), role: () => 'professional' },
        },
      ],
    });
    for (const page of [
      ProfessionalMainPage,
      PatientCreatePage,
      PatientEditPage,
      PatientDetailPage,
    ]) {
      TestBed.overrideComponent(page, { set: { template: '', imports: [] } });
    }
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  describe('ProfessionalMainPage', () => {
    interface MainApi {
      visible(): PatientListItem[];
      loadFailed(): boolean;
      changeSort(value: unknown): void;
      changeStatus(value: unknown): void;
      search(value: string): void;
      refresh(): Promise<void>;
    }

    async function create(): Promise<MainApi> {
      const fixture = TestBed.createComponent(ProfessionalMainPage);
      fixture.detectChanges();
      await flushPromises();
      return fixture.componentInstance as unknown as MainApi;
    }

    it('loads the patients sorted by name and filters them instantly', async () => {
      api.list.mockResolvedValue([listItem(1, 'Ángel'), listItem(2, 'Beatriz')]);
      const page = await create();
      expect(api.list).toHaveBeenCalledWith('name', 'active');
      page.search('angel');
      expect(page.visible().map((p) => p.nombre)).toEqual(['Ángel']);
    });

    it('reloads when the order changes and confirms a manual refresh', async () => {
      api.list.mockResolvedValue([]);
      const page = await create();
      page.changeSort('activity');
      await flushPromises();
      expect(api.list).toHaveBeenLastCalledWith('activity', 'active');
      page.changeSort('activity');
      expect(api.list).toHaveBeenCalledTimes(2);
      await page.refresh();
      expect(ui.toasts).toEqual([ES.proMain.refreshed]);
    });

    it('lists the discharged patients apart (D-088)', async () => {
      api.list.mockResolvedValue([]);
      const page = await create();
      page.changeStatus('inactive');
      await flushPromises();
      expect(api.list).toHaveBeenLastCalledWith('name', 'inactive');
      page.changeStatus('deleted');
      page.changeStatus('inactive');
      expect(api.list).toHaveBeenCalledTimes(2);
    });

    it('shows a retry state when the list cannot be loaded', async () => {
      api.list.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      const page = await create();
      expect(page.loadFailed()).toBe(true);
    });
  });

  describe('PatientCreatePage', () => {
    const valid = {
      nombre: 'Ana',
      apellidos: 'Ficticia',
      sexo: 'Mujer',
      nacimiento: '1980-05-17',
      EDSS: 3.5,
      password: 'Temporal#1',
    };

    function create(): FormApi {
      const fixture = TestBed.createComponent(PatientCreatePage);
      fixture.detectChanges();
      return fixture.componentInstance as unknown as FormApi;
    }

    it('does not call the server with an incomplete form', async () => {
      const page = create();
      page.form.patchValue({ nombre: 'Ana' });
      await page.submit();
      expect(api.create).not.toHaveBeenCalled();
      expect(ui.alerts[0]?.header).toBe(ES.createPatient.missingTitle);
      expect(ui.alerts[0]?.message).toEqual(
        expect.arrayContaining([ES.validation['REQUIRED'], ES.validation['EDSS_INVALID']]),
      );
    });

    it('re-checks each field as the professional corrects it after a failed submit', async () => {
      const page = create();
      page.form.patchValue({ nombre: 'Ana' });
      expect(page.issues()).toEqual([]);
      await page.submit();
      expect(page.issues().map((i) => i.path)).toContain('EDSS');
      page.form.patchValue({ EDSS: 3 });
      expect(page.issues().map((i) => i.path)).not.toContain('EDSS');
      page.form.patchValue({ ...valid });
      expect(page.issues()).toEqual([]);
    });

    it('creates the patient, shows the credentials once and returns to the list', async () => {
      const response: CreatePatientResponse = {
        patient,
        credentials: { username: '7', password: 'Temporal#1' },
      };
      api.create.mockResolvedValue(response);
      const page = create();
      page.form.patchValue({ ...valid, email: '', telefono: '' });
      expect(page.hasUnsavedChanges()).toBe(true);
      await page.submit();
      expect(api.create).toHaveBeenCalledWith(valid);
      expect(ui.toasts).toEqual([ES.createPatient.created]);
      expect(ui.modals).toEqual([
        {
          component: CredentialsModal,
          props: { username: '7', password: 'Temporal#1' },
          options: {},
        },
      ]);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro');
      expect(page.hasUnsavedChanges()).toBe(false);
    });

    it('shows the server validation errors', async () => {
      api.create.mockRejectedValue(
        apiErrorResponse(400, 'VALIDATION_ERROR', [{ path: 'telefono', code: 'PHONE_INVALID' }]),
      );
      const page = create();
      page.form.patchValue(valid);
      await page.submit();
      expect(ui.alerts.at(-1)?.message).toEqual([ES.validation['PHONE_INVALID']]);
    });
  });

  describe('PatientEditPage', () => {
    async function create(): Promise<FormApi> {
      api.get.mockResolvedValue(patient);
      const fixture = TestBed.createComponent(PatientEditPage);
      fixture.componentRef.setInput('recordId', '7');
      fixture.detectChanges();
      await flushPromises();
      return fixture.componentInstance as unknown as FormApi;
    }

    it('refuses to save when nothing was filled in', async () => {
      const page = await create();
      await page.submit();
      expect(api.update).not.toHaveBeenCalled();
      expect(ui.alerts[0]?.message).toBe(ES.editPatient.noChanges);
    });

    it('sends only the changed field', async () => {
      api.update.mockResolvedValue({ ...patient, EDSS: 4 });
      const page = await create();
      page.form.patchValue({ EDSS: 4 });
      await page.submit();
      expect(api.update).toHaveBeenCalledWith(7, { EDSS: 4 });
      expect(ui.modals).toEqual([]);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro/patients/7');
    });

    it('asks before resetting credentials and then shows them', async () => {
      api.update.mockResolvedValue({ ...patient, must_change_password: true });
      const page = await create();
      page.form.patchValue({ password: 'Reset#123' });

      ui.confirmAnswer = false;
      await page.submit();
      expect(api.update).not.toHaveBeenCalled();

      ui.confirmAnswer = true;
      await page.submit();
      expect(api.update).toHaveBeenCalledWith(7, { password: 'Reset#123' });
      expect(ui.modals).toEqual([
        {
          component: CredentialsModal,
          props: { username: '7', password: 'Reset#123' },
          options: {},
        },
      ]);
    });

    it('explains a username already in use', async () => {
      api.update.mockRejectedValue(apiErrorResponse(409, 'USERNAME_TAKEN'));
      const page = await create();
      page.form.patchValue({ username: 'ocupado' });
      await page.submit();
      expect(ui.alerts.at(-1)?.message).toBe(ES.apiErrors.USERNAME_TAKEN);
    });
  });

  describe('PatientDetailPage', () => {
    interface DetailApi {
      tests(): { type: string; count: number; pending: number }[];
      age(): number | null;
    }

    it('lists only the completed test types, with the BVMT-R pending warning', async () => {
      const summary: PatientSummaryResponse = {
        record_id: 7,
        tipos_realizados: ['sdmt', 'bvmt'],
        num_tests: { pasat: 0, sdmt: 2, clnt: 0, cowat: 0, bvmt: 3, jlo: 0 },
        bvmt_pendientes: 1,
        disponibilidad: periodicity(),
        recordatorios_hospital: false,
      };
      api.get.mockResolvedValue(patient);
      api.summary.mockResolvedValue(summary);
      const fixture = TestBed.createComponent(PatientDetailPage);
      fixture.componentRef.setInput('recordId', '7');
      fixture.detectChanges();
      await flushPromises();
      const page = fixture.componentInstance as unknown as DetailApi;
      expect(page.tests()).toEqual([
        { type: 'sdmt', count: 2, pending: 0 },
        { type: 'bvmt', count: 3, pending: 1 },
      ]);
      expect(page.age()).toBeGreaterThan(40);
    });

    describe('export of the patient data (D-084)', () => {
      const exported = {
        formato: 'esclerosismedicion/patient-export',
        version: 1,
        fecha_exportacion: '2026-12-10T08:00:00.000Z',
        descripcion: 'x',
        paciente: { record_id: 7 },
        tests: { pasat: [], sdmt: [], clnt: [], cowat: [], bvmt: [], jlo: [] },
      } as unknown as PatientExport;
      let downloads: string[];

      async function openRecord(): Promise<{ exportData(): Promise<void> }> {
        api.get.mockResolvedValue(patient);
        api.summary.mockResolvedValue({
          record_id: 7,
          tipos_realizados: [],
          num_tests: { pasat: 0, sdmt: 0, clnt: 0, cowat: 0, bvmt: 0, jlo: 0 },
          bvmt_pendientes: 0,
          disponibilidad: periodicity(),
          recordatorios_hospital: false,
        });
        const fixture = TestBed.createComponent(PatientDetailPage);
        fixture.componentRef.setInput('recordId', '7');
        fixture.detectChanges();
        await flushPromises();
        return fixture.componentInstance as unknown as { exportData(): Promise<void> };
      }

      beforeEach(() => {
        downloads = [];
        // jsdom has no object URLs and does not download.
        Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
          this: HTMLAnchorElement,
        ) {
          downloads.push(this.download);
        });
      });

      afterEach(() => {
        vi.restoreAllMocks();
      });

      it('asks first and does nothing if the professional cancels', async () => {
        ui.confirmAnswer = false;
        const page = await openRecord();
        await page.exportData();
        expect(api.exportData).not.toHaveBeenCalled();
        expect(downloads).toEqual([]);
      });

      it('downloads the file, named after the patient and the day', async () => {
        api.exportData.mockResolvedValue(exported);
        const page = await openRecord();
        await page.exportData();
        expect(api.exportData).toHaveBeenCalledWith(7);
        expect(downloads).toEqual(['esclerosismedicion-paciente-7-2026-12-10.json']);
        expect(ui.toasts).toEqual([ES.patientDetail.exported]);
      });

      it('explains a failure', async () => {
        api.exportData.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
        const page = await openRecord();
        await page.exportData();
        expect(downloads).toEqual([]);
        expect(ui.alerts.at(-1)).toEqual({
          header: ES.patientDetail.exportTitle,
          message: ES.apiErrors.SERVICE_UNAVAILABLE,
        });
      });
    });

    describe('discharge (D-088)', () => {
      interface StatusApi {
        patient(): PatientDto | null;
        deactivate(): Promise<void>;
        reactivate(): Promise<void>;
      }

      async function openRecord(): Promise<StatusApi> {
        api.get.mockResolvedValue(patient);
        api.summary.mockResolvedValue({
          record_id: 7,
          tipos_realizados: [],
          num_tests: { pasat: 0, sdmt: 0, clnt: 0, cowat: 0, bvmt: 0, jlo: 0 },
          bvmt_pendientes: 0,
          disponibilidad: periodicity(),
          recordatorios_hospital: false,
        });
        const fixture = TestBed.createComponent(PatientDetailPage);
        fixture.componentRef.setInput('recordId', '7');
        fixture.detectChanges();
        await flushPromises();
        return fixture.componentInstance as unknown as StatusApi;
      }

      it('asks first, then discharges and shows the new state', async () => {
        const discharged = { ...patient, fecha_baja: '2026-12-10T10:00:00.000Z' };
        api.deactivate.mockResolvedValue(discharged);
        const page = await openRecord();
        ui.confirmAnswer = false;
        await page.deactivate();
        expect(api.deactivate).not.toHaveBeenCalled();

        ui.confirmAnswer = true;
        await page.deactivate();
        expect(api.deactivate).toHaveBeenCalledWith(7);
        expect(page.patient()?.fecha_baja).toBe(discharged.fecha_baja);
        expect(ui.toasts).toEqual([ES.patientDetail.dischargedToast]);
      });

      it('reactivates, and explains a failure', async () => {
        const page = await openRecord();
        api.reactivate.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
        await page.reactivate();
        expect(ui.alerts.at(-1)).toEqual({
          header: ES.patientDetail.reactivateTitle,
          message: ES.apiErrors.SERVICE_UNAVAILABLE,
        });
        api.reactivate.mockResolvedValue(patient);
        await page.reactivate();
        expect(ui.toasts).toEqual([ES.patientDetail.reactivatedToast]);
      });
    });

    describe('periodicity of the tests (D-089)', () => {
      interface PeriodicityApi {
        periodicityRows(): { type: string; value: string; available: boolean }[];
        changePeriod(type: string, value: unknown): Promise<void>;
        changeReminders(on: boolean): Promise<void>;
        patient(): PatientDto | null;
      }

      async function openRecord(): Promise<PeriodicityApi> {
        api.get.mockResolvedValue({ ...patient, periodicidad: { jlo: 0 } });
        api.summary.mockResolvedValue({
          record_id: 7,
          tipos_realizados: ['sdmt'],
          num_tests: { pasat: 0, sdmt: 1, clnt: 0, cowat: 0, bvmt: 0, jlo: 0 },
          bvmt_pendientes: 0,
          disponibilidad: periodicity({
            sdmt: {
              disponible: false,
              disponible_desde: '2027-06-01T10:00:00.000Z',
              dias: 365,
              propio: false,
            },
          }),
          recordatorios_hospital: true,
        });
        const fixture = TestBed.createComponent(PatientDetailPage);
        fixture.componentRef.setInput('recordId', '7');
        fixture.detectChanges();
        await flushPromises();
        return fixture.componentInstance as unknown as PeriodicityApi;
      }

      it('shows the period chosen for each test and when it is due', async () => {
        const page = await openRecord();
        const rows = page.periodicityRows();
        expect(rows.map((row) => row.type)).toEqual([...TEST_TYPES]);
        expect(rows.find((row) => row.type === 'jlo')?.value).toBe('0');
        expect(rows.find((row) => row.type === 'sdmt')).toMatchObject({
          value: 'default',
          available: false,
        });
      });

      it('saves the whole periodicity with the new period of one test', async () => {
        const page = await openRecord();
        api.update.mockResolvedValue({ ...patient, periodicidad: { jlo: 0, sdmt: 90 } });
        await page.changePeriod('sdmt', '90');
        expect(api.update).toHaveBeenCalledWith(7, { periodicidad: { jlo: 0, sdmt: 90 } });
        expect(ui.toasts).toEqual([ES.patientDetail.periodicity.saved]);

        // The same value again, or nonsense, sends nothing.
        await page.changePeriod('sdmt', '90');
        await page.changePeriod('sdmt', 90);
        expect(api.update).toHaveBeenCalledTimes(1);
      });

      it('turns the email reminders of the patient off and on (D-090)', async () => {
        const page = await openRecord();
        api.update.mockResolvedValue({ ...patient, recordatorios: false });
        await page.changeReminders(false);
        expect(api.update).toHaveBeenCalledWith(7, { recordatorios: false });
        expect(page.patient()?.recordatorios).toBe(false);
        expect(ui.toasts).toEqual([ES.patientDetail.periodicity.remindersOff]);

        // The toggle repeating the current state sends nothing.
        await page.changeReminders(false);
        expect(api.update).toHaveBeenCalledTimes(1);
      });

      it('explains a failure and shows the stored values again', async () => {
        const page = await openRecord();
        api.update.mockRejectedValue(apiErrorResponse(400, 'VALIDATION_ERROR'));
        await page.changePeriod('jlo', 'default');
        expect(ui.alerts.at(-1)?.header).toBe(ES.patientDetail.periodicity.saveError);
        expect(api.get).toHaveBeenCalledTimes(2);
      });
    });

    it('goes back to the list for unknown or foreign patients', async () => {
      api.get.mockRejectedValue(apiErrorResponse(404, 'NOT_FOUND'));
      api.summary.mockRejectedValue(apiErrorResponse(404, 'NOT_FOUND'));
      const fixture = TestBed.createComponent(PatientDetailPage);
      fixture.componentRef.setInput('recordId', '99');
      fixture.detectChanges();
      await flushPromises();
      expect(ui.alerts[0]?.message).toBe(ES.patientDetail.notFound);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro');
    });
  });
});
