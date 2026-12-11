import {
  BVMT_CORRECTION_FIELDS,
  type BvmtRecord,
  CLNT_RESPONSE_TYPES,
  type ClntRecord,
  COWAT_CONFIG,
  type CowatRecord,
  formatMmSs,
  type JloRecord,
  MAX_SCORES,
  PASAT_CONFIG,
  type PasatRecord,
  SDMT_CONFIG,
  type SdmtRecord,
  type TestType,
} from '@esclerosismedicion/shared';
import {
  barChart,
  CHART_COLORS,
  type ChartView,
  curveChart,
  type DataTable,
  groupedBarChart,
  lineChart,
  RAMP_3,
  rampColors,
  type Series,
} from '../../../shared/chart/chart-theme';
import { ES } from '../../../i18n/es';
import {
  cumulativeAt,
  cumulativePoints,
  evolutionLabels,
  shortDate,
  testName,
} from './results-data';

const R = ES.proResults;
const C = CHART_COLORS;

const PASAT_SECONDS = ((PASAT_CONFIG.real.digits - 1) * PASAT_CONFIG.intervalMs) / 1000;
const PASAT_PER_MINUTE = Math.ceil((MAX_SCORES.pasat ?? 0) / PASAT_CONFIG.minuteBuckets);
const SDMT_SECONDS = SDMT_CONFIG.real.durationSeconds;

interface TestLike {
  test_id: number;
  date: string;
}

const cell = (value: number | null): string => (value === null ? '—' : String(value));

/** Evolution chart (one category per test) and its table: one row per test. */
function evolutionView(spec: {
  type: TestType;
  title: string;
  records: readonly TestLike[];
  series: Series[];
  yTitle: string;
  yMax?: number | null;
  grouped?: boolean;
}): ChartView {
  const labels = evolutionLabels(spec.type, spec.records);
  const chartSpec = {
    labels,
    series: spec.series,
    yTitle: spec.yTitle,
    yMax: spec.yMax ?? null,
  };
  return {
    title: spec.title,
    description: `${spec.title}. ${R.chart.lines(spec.records.length)}`,
    config: spec.grouped ? groupedBarChart(chartSpec) : lineChart(chartSpec),
    table: {
      corner: R.chart.test,
      columns: [R.date, ...spec.series.map((series) => series.label)],
      rows: spec.records.map((record, i) => ({
        header: testName(spec.type, record.test_id),
        cells: [
          shortDate(record.date),
          ...spec.series.map((series) => cell(series.data[i] ?? null)),
        ],
      })),
    },
  };
}

/** One bar per category of a single test, with a two-column table. */
function categoryBarsView(spec: {
  title: string;
  categories: { label: string; value: number; color: string }[];
  yTitle: string;
  yMax?: number | null;
}): ChartView {
  return {
    title: spec.title,
    description: `${spec.title}. ${R.chart.bars}`,
    config: barChart({
      labels: spec.categories.map((category) => category.label),
      values: spec.categories.map((category) => category.value),
      colors: spec.categories.map((category) => category.color),
      label: spec.yTitle,
      yTitle: spec.yTitle,
      yMax: spec.yMax ?? null,
    }),
    table: {
      corner: R.chart.category,
      columns: [spec.yTitle],
      rows: spec.categories.map((category) => ({
        header: category.label,
        cells: [String(category.value)],
      })),
    },
  };
}

/** Cumulative-correct curves of one or more tests, with the accumulated value every 30 s. */
function curvesView(spec: {
  type: TestType;
  title: string;
  records: readonly (TestLike & { times: string[]; result_increment: number[] })[];
  seconds: number;
  yMax?: number | null;
}): ChartView {
  const colors = rampColors(spec.records.length);
  const checkpoints = Array.from({ length: Math.floor(spec.seconds / 30) }, (_, i) => (i + 1) * 30);
  const table: DataTable = {
    corner: R.chart.test,
    columns: checkpoints.map((seconds) => R.chart.at(formatMmSs(seconds))),
    rows: spec.records.map((record) => ({
      header: testName(spec.type, record.test_id),
      cells: checkpoints.map((seconds) =>
        String(cumulativeAt(record.times, record.result_increment, seconds)),
      ),
    })),
  };
  return {
    title: spec.title,
    description: `${spec.title}. ${R.chart.curves(spec.records.length)}`,
    config: curveChart({
      series: spec.records.map((record, i) => ({
        label: testName(spec.type, record.test_id),
        color: colors[i] ?? C.correct,
        points: cumulativePoints(record.times, record.result_increment),
      })),
      xTitle: R.axes.time,
      yTitle: R.axes.cumulative,
      xMax: spec.seconds,
      yMax: spec.yMax ?? null,
    }),
    table,
  };
}

// --- PASAT ------------------------------------------------------------------------------------

export function pasatEvolutionCharts(records: readonly PasatRecord[]): ChartView[] {
  const minuteColors: readonly string[] = RAMP_3;
  const perMinute = [
    records.map((record) => record.sums_1min),
    records.map((record) => record.sums_2min),
    records.map((record) => record.sums_3min),
  ];
  return [
    evolutionView({
      type: 'pasat',
      title: R.pasat.outcome,
      records,
      yTitle: R.axes.answers,
      yMax: MAX_SCORES.pasat,
      series: [
        { label: R.series.correct, color: C.correct, data: records.map((r) => r.total_result) },
        {
          label: R.series.noResponses,
          color: C.noResponse,
          data: records.map((r) => r.total_no_responses),
        },
        { label: R.series.errors, color: C.errors, data: records.map((r) => r.total_mistakes) },
      ],
    }),
    evolutionView({
      type: 'pasat',
      title: R.pasat.minutes,
      records,
      yTitle: R.series.correct,
      yMax: PASAT_PER_MINUTE,
      grouped: true,
      series: perMinute.map((data, i) => ({
        label: R.series.minute(i + 1),
        color: minuteColors[i] ?? C.correct,
        data,
      })),
    }),
    curvesView({
      type: 'pasat',
      title: R.pasat.curves,
      records,
      seconds: PASAT_SECONDS,
      yMax: MAX_SCORES.pasat,
    }),
  ];
}

export function pasatTestCharts(record: PasatRecord): ChartView[] {
  return [
    categoryBarsView({
      title: R.pasat.outcome,
      yTitle: R.axes.answers,
      yMax: MAX_SCORES.pasat,
      categories: [
        { label: R.series.correct, value: record.total_result, color: C.correct },
        { label: R.series.noResponses, value: record.total_no_responses, color: C.noResponse },
        { label: R.series.errors, value: record.total_mistakes, color: C.errors },
      ],
    }),
    curvesView({
      type: 'pasat',
      title: R.pasat.curves,
      records: [record],
      seconds: PASAT_SECONDS,
      yMax: MAX_SCORES.pasat,
    }),
  ];
}

// --- SDMT -------------------------------------------------------------------------------------

export function sdmtEvolutionCharts(records: readonly SdmtRecord[]): ChartView[] {
  return [
    evolutionView({
      type: 'sdmt',
      title: R.sdmt.outcome,
      records,
      yTitle: R.axes.answers,
      series: [
        { label: R.series.correct, color: C.correct, data: records.map((r) => r.total_result) },
        { label: R.series.errors, color: C.errors, data: records.map((r) => r.total_mistakes) },
      ],
    }),
    curvesView({ type: 'sdmt', title: R.sdmt.curves, records, seconds: SDMT_SECONDS }),
  ];
}

export function sdmtTestCharts(record: SdmtRecord): ChartView[] {
  return [
    categoryBarsView({
      title: R.sdmt.outcome,
      yTitle: R.axes.answers,
      categories: [
        { label: R.series.correct, value: record.total_result, color: C.correct },
        { label: R.series.errors, value: record.total_mistakes, color: C.errors },
      ],
    }),
    curvesView({ type: 'sdmt', title: R.sdmt.curves, records: [record], seconds: SDMT_SECONDS }),
  ];
}

// --- CLNT-II ----------------------------------------------------------------------------------

/** Response types, best first; correct ones on the teal ramp (darkest = fastest), errors red. */
const CLNT_TYPE_COLORS = {
  lt5: RAMP_3[2],
  '5to20': RAMP_3[1],
  indication: RAMP_3[0],
  incorrect: C.errors,
} as const;

function clntTypeCounts(record: ClntRecord): Record<(typeof CLNT_RESPONSE_TYPES)[number], number> {
  return {
    lt5: record.responses_les_5s,
    '5to20': record.responses_les_20s,
    indication: record.indications,
    incorrect: record.errors,
  };
}

export function clntEvolutionCharts(records: readonly ClntRecord[]): ChartView[] {
  const counts = records.map(clntTypeCounts);
  return [
    evolutionView({
      type: 'clnt',
      title: R.clnt.outcome,
      records,
      yTitle: R.axes.answers,
      yMax: MAX_SCORES.clnt,
      series: [
        { label: R.series.correct, color: C.correct, data: records.map((r) => r.total_result) },
        { label: R.series.errors, color: C.errors, data: records.map((r) => r.errors) },
      ],
    }),
    evolutionView({
      type: 'clnt',
      title: R.clnt.types,
      records,
      yTitle: R.axes.answers,
      yMax: MAX_SCORES.clnt,
      series: CLNT_RESPONSE_TYPES.map((type) => ({
        label: R.clnt.typeNames[type],
        color: CLNT_TYPE_COLORS[type],
        data: counts.map((count) => count[type]),
      })),
    }),
  ];
}

export function clntTestCharts(record: ClntRecord): ChartView[] {
  const counts = clntTypeCounts(record);
  return [
    categoryBarsView({
      title: R.clnt.types,
      yTitle: R.axes.answers,
      categories: CLNT_RESPONSE_TYPES.map((type) => ({
        label: R.clnt.typeNames[type],
        value: counts[type],
        color: CLNT_TYPE_COLORS[type],
      })),
    }),
  ];
}

// --- COWAT ------------------------------------------------------------------------------------

const COWAT_COUNT_FIELDS = {
  animales: 'animalesCount',
  palabrasP: 'palabrasPCount',
  palabrasPsinE: 'palabrasPsinECount',
} as const;

export function cowatEvolutionCharts(records: readonly CowatRecord[]): ChartView[] {
  return [
    evolutionView({
      type: 'cowat',
      title: R.cowat.evolution,
      records,
      yTitle: R.axes.words,
      series: COWAT_CONFIG.realCategories.map((category, i) => ({
        label: ES.cowat.categories[category],
        color: C.categories[i] ?? C.correct,
        data: records.map((record) => record[COWAT_COUNT_FIELDS[category]]),
      })),
    }),
  ];
}

export function cowatTestCharts(record: CowatRecord): ChartView[] {
  return [
    categoryBarsView({
      title: R.cowat.test,
      yTitle: R.axes.words,
      categories: COWAT_CONFIG.realCategories.map((category, i) => ({
        label: ES.cowat.categories[category],
        value: record[COWAT_COUNT_FIELDS[category]],
        color: C.categories[i] ?? C.correct,
      })),
    }),
  ];
}

// --- BVMT-R -----------------------------------------------------------------------------------

/** Correction categories, best first: teal ramp for the scored ones, red for errors. */
export const BVMT_CATEGORY_COLORS = {
  correct: RAMP_3[2],
  correct_badPlaced: RAMP_3[1],
  similar_correctPlaced: RAMP_3[0],
  errors: C.errors,
} as const;

/** Evolution of the corrected tests only (pending ones have no score yet). */
export function bvmtEvolutionCharts(records: readonly BvmtRecord[]): ChartView[] {
  const corrected = records.filter((record) => record.corrected);
  if (corrected.length === 0) return [];
  return [
    evolutionView({
      type: 'bvmt',
      title: R.bvmt.total,
      records: corrected,
      yTitle: R.axes.score,
      yMax: MAX_SCORES.bvmt,
      series: [{ label: R.series.result, color: C.correct, data: corrected.map((r) => r.result) }],
    }),
    evolutionView({
      type: 'bvmt',
      title: R.bvmt.types,
      records: corrected,
      yTitle: R.axes.figures,
      yMax: 6,
      series: BVMT_CORRECTION_FIELDS.map((field) => ({
        label: R.bvmt.categories[field],
        color: BVMT_CATEGORY_COLORS[field],
        data: corrected.map((record) => record[field]),
      })),
    }),
  ];
}

// --- JLO --------------------------------------------------------------------------------------

export function jloEvolutionCharts(records: readonly JloRecord[]): ChartView[] {
  return [
    evolutionView({
      type: 'jlo',
      title: R.jlo.evolution,
      records,
      yTitle: R.axes.lines,
      yMax: MAX_SCORES.jlo,
      series: [{ label: R.series.result, color: C.correct, data: records.map((r) => r.result) }],
    }),
  ];
}
