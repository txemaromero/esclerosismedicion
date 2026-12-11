import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  type BvmtRecord,
  type ClntRecord,
  computeTestRecordFields,
  type CowatRecord,
  type JloRecord,
  type PasatRecord,
  type PatientDto,
  type SdmtRecord,
  seededRng,
  type TestRecordMap,
  type TestType,
} from '@esclerosismedicion/shared';
import {
  simulateBvmtSubmission,
  simulateClntSubmission,
  simulateCowatSubmission,
  simulateJloSubmission,
  simulatePasatSubmission,
  simulateSdmtSubmission,
} from '@esclerosismedicion/shared/testing';
import { apiErrorResponse, FakeUiService, flushPromises } from '../../../../testing/fakes';
import { PatientsService } from '../../../core/patients/patients.service';
import { UiService } from '../../../core/ui/ui.service';
import { ES } from '../../../i18n/es';
import { CHART_COLORS, RAMP_3 } from '../../../shared/chart/chart-theme';
import { TestAssetsService } from '../../../tests/test-assets.service';
import { BvmtCorrectionForm } from './bvmt-correction';
import { BvmtResults } from './bvmt-results';
import { CowatResults } from './cowat-results';
import { ImageZoomModal } from './image-zoom-modal';
import { JloResults } from './jlo-results';
import { PatientTestResultsPage } from './patient-test-results.page';
import {
  bvmtEvolutionCharts,
  clntEvolutionCharts,
  clntTestCharts,
  cowatTestCharts,
  jloEvolutionCharts,
  pasatEvolutionCharts,
  pasatTestCharts,
  sdmtEvolutionCharts,
} from './results-charts';
import {
  cowatDiscarded,
  cumulativeAt,
  cumulativePoints,
  evolutionLabels,
  shortDate,
} from './results-data';
import { SdmtResults } from './sdmt-results';

// --- Synthetic records (scored with the same shared functions the server uses) ----------------

const base = (testId: number) => ({
  record_id: 7,
  test_id: testId,
  date: new Date(Date.UTC(2026, testId - 1, 15, 12)).toISOString(),
});

const pasat = (id: number): PasatRecord => ({
  ...computeTestRecordFields.pasat(simulatePasatSubmission(seededRng(id))),
  ...base(id),
});
const sdmt = (id: number): SdmtRecord => ({
  ...computeTestRecordFields.sdmt(simulateSdmtSubmission(seededRng(id))),
  ...base(id),
});
const clnt = (id: number): ClntRecord => ({
  ...computeTestRecordFields.clnt(simulateClntSubmission(seededRng(id))),
  ...base(id),
});
const cowat = (id: number): CowatRecord => ({
  ...computeTestRecordFields.cowat(simulateCowatSubmission(seededRng(id))),
  ...base(id),
});
const jlo = (id: number): JloRecord => ({
  ...computeTestRecordFields.jlo(simulateJloSubmission(seededRng(id))),
  ...base(id),
});
const bvmt = (id: number, corrected = false): BvmtRecord => {
  const record: BvmtRecord = {
    ...computeTestRecordFields.bvmt(simulateBvmtSubmission(seededRng(id))),
    ...base(id),
  };
  return corrected
    ? {
        ...record,
        corrected: true,
        correct: 3,
        correct_badPlaced: 1,
        similar_correctPlaced: 1,
        errors: 1,
        result: 8,
        corrected_by: 2,
        corrected_at: '2026-06-01T10:00:00.000Z',
      }
    : record;
};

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

const R = ES.proResults;

// --- Pure helpers -------------------------------------------------------------------------------

describe('results helpers', () => {
  it('labels each test with its name and date', () => {
    expect(shortDate('2026-03-15T12:00:00.000Z')).toBe('15/03/2026');
    expect(evolutionLabels('clnt', [{ test_id: 2, date: '2026-03-15T12:00:00.000Z' }])).toEqual([
      ['CLNT-II 2', '15/03/2026'],
    ]);
  });

  it('turns times and increments into a cumulative curve', () => {
    expect(cumulativePoints(['00:05', '00:12'], [1, 1])).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 1 },
      { x: 12, y: 1 },
    ]);
    const times = ['00:05', '01:10', '02:30'];
    expect(cumulativeAt(times, [1, 2, 3], 0)).toBe(0);
    expect(cumulativeAt(times, [1, 2, 3], 60)).toBe(1);
    expect(cumulativeAt(times, [1, 2, 3], 180)).toBe(3);
  });

  it('lists the COWAT words that did not count, repetitions included', () => {
    expect(cowatDiscarded(['oso', 'gato', 'oso', 'mesa'], ['oso', 'gato'])).toEqual([
      'oso',
      'mesa',
    ]);
    expect(cowatDiscarded([], [])).toEqual([]);
  });
});

// --- Chart builders -----------------------------------------------------------------------------

describe('results charts', () => {
  it('PASAT: outcome lines, minutes per test and cumulative curves', () => {
    const records = [pasat(1), pasat(2)];
    const [outcome, minutes, curves] = pasatEvolutionCharts(records);
    const [first, second] = records as [PasatRecord, PasatRecord];

    expect(outcome?.config.type).toBe('line');
    expect(outcome?.config.data.datasets.map((d) => d.data)).toEqual([
      [first.total_result, second.total_result],
      [first.total_no_responses, second.total_no_responses],
      [first.total_mistakes, second.total_mistakes],
    ]);
    expect(outcome?.config.data.datasets.map((d) => d.borderColor)).toEqual([
      CHART_COLORS.correct,
      CHART_COLORS.noResponse,
      CHART_COLORS.errors,
    ]);
    expect(outcome?.table?.rows[1]).toEqual({
      header: 'PASAT 2',
      cells: [
        '15/02/2026',
        String(second.total_result),
        String(second.total_no_responses),
        String(second.total_mistakes),
      ],
    });

    expect(minutes?.config.type).toBe('bar');
    expect(minutes?.config.data.datasets.map((d) => d.data)).toEqual([
      [first.sums_1min, second.sums_1min],
      [first.sums_2min, second.sums_2min],
      [first.sums_3min, second.sums_3min],
    ]);
    expect(minutes?.config.data.datasets.map((d) => d.backgroundColor)).toEqual([...RAMP_3]);

    expect(curves?.table?.columns).toEqual([
      'A los 00:30',
      'A los 01:00',
      'A los 01:30',
      'A los 02:00',
      'A los 02:30',
      'A los 03:00',
    ]);
    // At the end of the test the curve reaches the total.
    expect(curves?.table?.rows.map((row) => row.cells.at(-1))).toEqual([
      String(first.total_result),
      String(second.total_result),
    ]);
  });

  it('PASAT: one test as bars and a single curve', () => {
    const record = pasat(3);
    const [bars, curve] = pasatTestCharts(record);
    expect(bars?.config.data.datasets[0]?.data).toEqual([
      record.total_result,
      record.total_no_responses,
      record.total_mistakes,
    ]);
    expect(curve?.config.data.datasets).toHaveLength(1);
    expect(curve?.config.data.datasets[0]?.borderColor).toBe(CHART_COLORS.correct);
  });

  it('SDMT: correct and errors, and curves up to 2:00', () => {
    const records = [sdmt(1), sdmt(2)];
    const [outcome, curves] = sdmtEvolutionCharts(records);
    expect(outcome?.config.data.datasets.map((d) => d.label)).toEqual(['Aciertos', 'Errores']);
    expect(curves?.table?.columns).toHaveLength(4);
    expect(curves?.table?.rows[0]?.cells.at(-1)).toBe(String(records[0]?.total_result));
  });

  it('CLNT-II: response types add up to the 40 images', () => {
    const records = [clnt(1), clnt(2)];
    const [, types] = clntEvolutionCharts(records);
    expect(types?.config.data.datasets.map((d) => d.label)).toEqual([
      'Menos de 5 s',
      'Entre 5 y 20 s',
      'Con pista',
      'Incorrecta',
    ]);
    const totals = records.map((_, i) =>
      (types?.config.data.datasets ?? []).reduce((sum, d) => sum + Number(d.data[i]), 0),
    );
    expect(totals).toEqual([40, 40]);
    const [bars] = clntTestCharts(clnt(3));
    expect(bars?.config.data.datasets[0]?.backgroundColor).toEqual([
      RAMP_3[2],
      RAMP_3[1],
      RAMP_3[0],
      CHART_COLORS.errors,
    ]);
  });

  it('COWAT: valid words per category', () => {
    const record = cowat(1);
    const [bars] = cowatTestCharts(record);
    expect(bars?.config.data.labels).toEqual([
      ES.cowat.categories.animales,
      ES.cowat.categories.palabrasP,
      ES.cowat.categories.palabrasPsinE,
    ]);
    expect(bars?.config.data.datasets[0]?.data).toEqual([
      record.animalesCount,
      record.palabrasPCount,
      record.palabrasPsinECount,
    ]);
  });

  it('BVMT-R: only corrected tests enter the evolution', () => {
    expect(bvmtEvolutionCharts([bvmt(1)])).toEqual([]);
    const [total, types] = bvmtEvolutionCharts([bvmt(1, true), bvmt(2)]);
    expect(total?.config.data.datasets[0]?.data).toEqual([8]);
    expect(total?.table?.rows).toHaveLength(1);
    expect(types?.config.data.datasets.map((d) => d.data)).toEqual([[3], [1], [1], [1]]);
  });

  it('JLO: result over 60 lines', () => {
    const records = [jlo(1), jlo(2)];
    const [chart] = jloEvolutionCharts(records);
    expect(chart?.config.options?.scales?.['y']?.max).toBe(60);
    expect(chart?.config.data.datasets[0]?.data).toEqual(records.map((r) => r.result));
    expect(chart?.config.options?.plugins?.legend?.display).toBe(false);
  });
});

// --- Page and components ------------------------------------------------------------------------

type Api = Record<keyof PatientsService, ReturnType<typeof vi.fn>>;

describe('professional results', () => {
  let ui: FakeUiService;
  let api: Api;
  let router: Router;

  beforeEach(() => {
    ui = new FakeUiService();
    api = {
      list: vi.fn(),
      create: vi.fn(),
      get: vi.fn().mockResolvedValue(patient),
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
          provide: TestAssetsService,
          useValue: {
            sdmtSymbols: () =>
              Promise.resolve([{ id: 'sdmt-01', file: 'assets/sdmt/real/sdmt-01.svg' }]),
          },
        },
      ],
    });
    for (const component of [
      PatientTestResultsPage,
      BvmtCorrectionForm,
      BvmtResults,
      SdmtResults,
      CowatResults,
      JloResults,
    ]) {
      TestBed.overrideComponent(component, { set: { template: '', imports: [] } });
    }
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  describe('PatientTestResultsPage', () => {
    interface PageApi {
      state(): 'loading' | 'ready' | 'error';
      title(): string;
      tab(): string;
      testId(): number | null;
      selectedRecord(): { test_id: number } | null;
      tabs(): { value: string; label: string; flag: string | null }[];
      pasat(): unknown;
      bvmt(): BvmtRecord[] | null;
      sdmt(): SdmtRecord[] | null;
      openTest(testId: number): void;
      selectTab(value: unknown): void;
      retry(): void;
      onBvmtCorrected(record: BvmtRecord): void;
    }

    async function open(
      type: string,
      records: TestRecordMap[TestType][] = [],
      recordId = '7',
    ): Promise<PageApi> {
      api.tests.mockResolvedValue(records);
      const fixture: ComponentFixture<PatientTestResultsPage> =
        TestBed.createComponent(PatientTestResultsPage);
      fixture.componentRef.setInput('recordId', recordId);
      fixture.componentRef.setInput('type', type);
      fixture.detectChanges();
      await flushPromises();
      return fixture.componentInstance as unknown as PageApi;
    }

    it('loads the patient and the tests, with one tab per test and pending marks', async () => {
      const page = await open('bvmt', [bvmt(1, true), bvmt(2)]);
      expect(api.get).toHaveBeenCalledWith(7);
      expect(api.tests).toHaveBeenCalledWith(7, 'bvmt');
      expect(page.state()).toBe('ready');
      expect(page.title()).toBe('Resultados del BVMT-R');
      expect(page.tabs()).toEqual([
        { value: '1', label: 'BVMT-R 1', flag: null },
        { value: '2', label: 'BVMT-R 2', flag: 'pending' },
      ]);
      expect(page.bvmt()).toHaveLength(2);
      expect(page.pasat()).toBeNull();
      expect(page.testId()).toBeNull();
    });

    it('marks the SDMT tests that dropped 4 points or more', async () => {
      const page = await open('sdmt', [
        { ...sdmt(1), total_result: 50 },
        { ...sdmt(2), total_result: 47 },
        { ...sdmt(3), total_result: 43 },
      ]);
      expect(page.tabs().map((tab) => tab.flag)).toEqual([null, null, 'drop']);
    });

    it('switches tabs and replaces a corrected BVMT-R without reloading', async () => {
      const page = await open('bvmt', [bvmt(1), bvmt(2)]);
      page.openTest(2);
      expect(page.testId()).toBe(2);
      expect(page.selectedRecord()?.test_id).toBe(2);
      page.selectTab('evolution');
      expect(page.testId()).toBeNull();
      page.selectTab(undefined);
      expect(page.tab()).toBe('evolution');

      page.onBvmtCorrected(bvmt(2, true));
      expect(page.bvmt()?.map((r) => r.corrected)).toEqual([false, true]);
      expect(page.tabs().map((tab) => tab.flag)).toEqual(['pending', null]);
      expect(api.tests).toHaveBeenCalledTimes(1);
    });

    it('keeps the chosen tab after a reload only if the test still exists', async () => {
      const page = await open('bvmt', [bvmt(1), bvmt(2)]);
      page.openTest(2);
      api.tests.mockResolvedValue([bvmt(1), bvmt(2, true)]);
      page.retry();
      await flushPromises();
      expect(page.tab()).toBe('2');
      api.tests.mockResolvedValue([bvmt(1)]);
      page.retry();
      await flushPromises();
      expect(page.tab()).toBe('evolution');
    });

    it('goes back to the patient record when the test type is unknown', async () => {
      await open('dkefs');
      expect(api.tests).not.toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro/patients/7', { replaceUrl: true });
    });

    it('leaves to the patient list when the patient is not found', async () => {
      await open('jlo', [], 'abc');
      expect(ui.alerts[0]?.message).toBe(ES.patientDetail.notFound);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/pro');

      api.get.mockRejectedValueOnce(apiErrorResponse(404, 'NOT_FOUND'));
      await open('jlo', [], '99');
      expect(ui.alerts).toHaveLength(2);
    });

    it('offers a retry when the server fails', async () => {
      api.get.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      const page = await open('jlo', [jlo(1)]);
      expect(page.state()).toBe('error');
      page.retry();
      await flushPromises();
      expect(page.state()).toBe('ready');
    });
  });

  describe('BvmtCorrectionForm', () => {
    interface FormApi {
      set(field: string, value: number): void;
      classified(): number;
      total(): number;
      submit(): Promise<void>;
    }

    function mount() {
      const fixture = TestBed.createComponent(BvmtCorrectionForm);
      fixture.componentRef.setInput('recordId', 7);
      fixture.componentRef.setInput('testId', 3);
      fixture.detectChanges();
      const emitted: BvmtRecord[] = [];
      let reloads = 0;
      fixture.componentInstance.corrected.subscribe((record) => emitted.push(record));
      fixture.componentInstance.reload.subscribe(() => {
        reloads++;
      });
      return {
        form: fixture.componentInstance as unknown as FormApi,
        emitted,
        reloads: () => reloads,
      };
    }

    const fill = (form: FormApi) => {
      form.set('correct', 3);
      form.set('correct_badPlaced', 1);
      form.set('similar_correctPlaced', 1);
      form.set('errors', 1);
    };

    it('updates the classified figures and the score live', () => {
      const { form } = mount();
      form.set('correct', 4);
      form.set('similar_correctPlaced', 1);
      expect(form.classified()).toBe(5);
      expect(form.total()).toBe(9);
      form.set('correct', 6);
      expect(form.total()).toBe(13);
    });

    it('does not save until the four counts add up to 6', async () => {
      const { form } = mount();
      form.set('correct', 5);
      await form.submit();
      expect(ui.alerts[0]).toEqual({
        header: R.bvmt.invalidTitle,
        message: [ES.validation['BVMT_SUM_MUST_BE_6']],
      });
      expect(api.correctBvmt).not.toHaveBeenCalled();
    });

    it('asks for confirmation and sends the counts, never the total', async () => {
      const { form, emitted } = mount();
      fill(form);
      ui.confirmAnswer = false;
      await form.submit();
      expect(api.correctBvmt).not.toHaveBeenCalled();

      ui.confirmAnswer = true;
      api.correctBvmt.mockResolvedValue(bvmt(3, true));
      await form.submit();
      expect(api.correctBvmt).toHaveBeenCalledWith(7, 3, {
        correct: 3,
        correct_badPlaced: 1,
        similar_correctPlaced: 1,
        errors: 1,
      });
      expect(emitted[0]?.corrected).toBe(true);
      expect(ui.toasts).toEqual([R.bvmt.saved]);
    });

    it('reloads when the test had already been corrected', async () => {
      const { form, emitted, reloads } = mount();
      fill(form);
      api.correctBvmt.mockRejectedValue(apiErrorResponse(409, 'ALREADY_CORRECTED'));
      await form.submit();
      expect(ui.alerts[0]?.message).toBe(R.bvmt.alreadyCorrected);
      expect(reloads()).toBe(1);
      expect(emitted).toEqual([]);

      api.correctBvmt.mockRejectedValue(apiErrorResponse(500, 'INTERNAL_ERROR'));
      await form.submit();
      expect(ui.alerts[1]?.header).toBe(R.bvmt.saveFailed);
      expect(reloads()).toBe(1);
    });
  });

  it('BvmtResults: compares both images in the zoom dialog and lists pending tests', async () => {
    const fixture = TestBed.createComponent(BvmtResults);
    const pending = bvmt(2);
    const records = [bvmt(1, true), pending];
    fixture.componentRef.setInput('recordId', 7);
    fixture.componentRef.setInput('records', records);
    fixture.detectChanges();
    const results = fixture.componentInstance as unknown as {
      pending(): BvmtRecord[];
      zoom(record: BvmtRecord): Promise<void>;
    };
    expect(results.pending().map((r) => r.test_id)).toEqual([2]);
    await results.zoom(pending);
    expect(ui.modals[0]?.component).toBe(ImageZoomModal);
    expect(ui.modals[0]?.options).toEqual({ wide: true });
    const images = ui.modals[0]?.props['images'] as { src: string; caption: string }[];
    expect(images.map((image) => image.caption)).toEqual([R.bvmt.reference, R.bvmt.drawing]);
    expect(images[0]?.src.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('SdmtResults: symbol images from the manifest and the clinical alert text', async () => {
    const fixture = TestBed.createComponent(SdmtResults);
    fixture.componentRef.setInput('records', [
      { ...sdmt(1), total_result: 50 },
      { ...sdmt(2), total_result: 44 },
    ]);
    fixture.detectChanges();
    await flushPromises();
    const results = fixture.componentInstance as unknown as {
      files(): ReadonlyMap<string, string>;
      drops(): { test_id: number }[];
      dropText(drop: unknown): string;
    };
    expect(results.files().get('sdmt-01')).toBe('assets/sdmt/real/sdmt-01.svg');
    expect(results.drops().map((drop) => drop.test_id)).toEqual([2]);
    expect(results.dropText(results.drops()[0])).toBe(
      'SDMT 2 (15/02/2026): 44 aciertos, 6 menos que en el test anterior (50).',
    );
  });

  it('CowatResults: valid and discarded words of each category', () => {
    const record: CowatRecord = {
      ...cowat(1),
      responses: { animales: ['oso', 'oso', 'mesa'], palabrasP: ['pan'], palabrasPsinE: [] },
      animales: ['oso'],
      animalesCount: 1,
      palabrasP: ['pan'],
      palabrasPCount: 1,
      palabrasPsinE: [],
      palabrasPsinECount: 0,
    };
    const fixture = TestBed.createComponent(CowatResults);
    fixture.componentRef.setInput('records', [record]);
    fixture.componentRef.setInput('testId', 1);
    fixture.detectChanges();
    const results = fixture.componentInstance as unknown as {
      words(): { category: string; valid: string[]; discarded: string[] }[];
    };
    expect(results.words()).toMatchObject([
      { category: 'animales', valid: ['oso'], discarded: ['oso', 'mesa'] },
      { category: 'palabrasP', valid: ['pan'], discarded: [] },
      { category: 'palabrasPsinE', valid: [], discarded: [] },
    ]);
  });

  it('JloResults: hits of each item', () => {
    const record: JloRecord = {
      ...jlo(1),
      totalCorrectLines: [
        [2, 5],
        [3, 9],
      ],
      totalSelectedLines: [
        [2, 5],
        [3, 4],
      ],
    };
    const fixture = TestBed.createComponent(JloResults);
    fixture.componentRef.setInput('records', [record]);
    fixture.componentRef.setInput('testId', 1);
    fixture.detectChanges();
    const results = fixture.componentInstance as unknown as {
      rows(): { item: number; correct: string; selected: string; hits: number }[];
    };
    expect(results.rows()).toEqual([
      { item: 1, correct: '2 y 5', selected: '2 y 5', hits: 2 },
      { item: 2, correct: '3 y 9', selected: '3 y 4', hits: 1 },
    ]);
  });
});
