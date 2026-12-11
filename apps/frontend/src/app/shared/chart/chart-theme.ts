import { formatMmSs } from '@esclerosismedicion/shared';
import { type ChartConfiguration, type ChartOptions, type Point, type TooltipItem } from 'chart.js';

/**
 * Chart colours (D-064). Light theme only, like the rest of the app. Each set was checked with the
 * dataviz palette validator against the white chart surface:
 * - outcome (correct / no response / errors): categorical, all pairs pass, all ≥ 3:1;
 * - ramp: ordinal teal, light → dark, for ordered series (minutes, response speed, recency);
 * - categories: the three COWAT categories, all pairs pass, all ≥ 3:1.
 */
export const CHART_COLORS = {
  correct: '#00a88a',
  noResponse: '#257de0',
  errors: '#ec4647',
  ramp: ['#5cc8b0', '#00a88a', '#007d6a', '#004d42'],
  /** Older tests when an overlay has more tests than ramp steps. */
  older: '#9aa5a6',
  categories: ['#257de0', '#d9480f', '#00a88a'],
  ink: '#1c2526',
  inkSecondary: '#5f6b6d',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  surface: '#ffffff',
} as const;

/**
 * Colours for `n` ordered series (oldest first), spread over the validated ramp. Past four, the
 * older ones turn grey and only the three most recent keep the ramp.
 */
/** Three ordered steps (light, mid, darkest), e.g. for minutes 1–3 or response quality. */
export const RAMP_3 = [CHART_COLORS.ramp[0], CHART_COLORS.ramp[1], CHART_COLORS.ramp[3]] as const;

export function rampColors(n: number): string[] {
  const [light, mid, dark, darkest] = CHART_COLORS.ramp;
  if (n <= 0) return [];
  if (n === 1) return [mid];
  if (n === 2) return [light, darkest];
  if (n === 3) return [light, mid, darkest];
  if (n === 4) return [light, mid, dark, darkest];
  return [...Array<string>(n - 3).fill(CHART_COLORS.older), light, mid, darkest];
}

/** Data table offered next to every chart (accessibility, and relief for the lighter colours). */
export interface DataTable {
  /** Header of the first column (the row headers). */
  corner: string;
  columns: string[];
  rows: { header: string; cells: string[] }[];
}

/** Line chart over categories (dates of each test) or over a linear axis (time). */
export type LineConfig = ChartConfiguration<'line', (number | null)[] | Point[], string | string[]>;
export type BarConfig = ChartConfiguration<'bar', number[], string | string[]>;
export type ChartConfig = LineConfig | BarConfig;

/** Everything a chart panel shows: title, accessible description, chart and table view. */
export interface ChartView {
  title: string;
  description: string;
  config: ChartConfig;
  table: DataTable | null;
}

export interface Series {
  label: string;
  color: string;
  data: (number | null)[];
}

export interface CurveSeries {
  label: string;
  color: string;
  points: Point[];
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const joinLabel = (label: unknown): string =>
  Array.isArray(label) ? label.join(' · ') : String(label);

/** Options shared by every chart: thin marks, recessive axes, legend only for ≥ 2 series. */
function baseOptions<T extends 'line' | 'bar'>(spec: {
  yTitle: string;
  yMax: number | null;
  legend: 'circle' | 'rect' | null;
}): ChartOptions<T> {
  // Checked as line options; bar charts use exactly the same scales and plugins.
  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: prefersReducedMotion() ? false : { duration: 300 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: spec.legend
        ? {
            display: true,
            position: 'bottom',
            // Legend keys mirror the marks: a dot for lines, a square for bars.
            labels: {
              usePointStyle: true,
              pointStyle: spec.legend,
              boxWidth: 10,
              boxHeight: 10,
              color: CHART_COLORS.ink,
              padding: 16,
            },
          }
        : { display: false },
      tooltip: {
        usePointStyle: true,
        backgroundColor: CHART_COLORS.ink,
        titleColor: CHART_COLORS.surface,
        bodyColor: CHART_COLORS.surface,
        padding: 10,
        callbacks: {
          title: (items: TooltipItem<'line'>[]) => joinLabel(items[0]?.label ?? ''),
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: CHART_COLORS.axis },
        ticks: { color: CHART_COLORS.inkSecondary },
      },
      y: {
        beginAtZero: true,
        ...(spec.yMax === null ? {} : { max: spec.yMax }),
        grid: { color: CHART_COLORS.grid },
        border: { display: false },
        ticks: { color: CHART_COLORS.inkSecondary, precision: 0 },
        title: { display: true, text: spec.yTitle, color: CHART_COLORS.inkSecondary },
      },
    },
  };
  return options as unknown as ChartOptions<T>;
}

function lineDataset(series: { label: string; color: string }) {
  return {
    label: series.label,
    borderColor: series.color,
    backgroundColor: series.color,
    pointBackgroundColor: series.color,
    pointBorderColor: CHART_COLORS.surface,
    borderWidth: 2,
    pointBorderWidth: 2,
    pointRadius: 5,
    pointHoverRadius: 7,
    pointHitRadius: 12,
    borderCapStyle: 'round' as const,
    borderJoinStyle: 'round' as const,
    tension: 0,
  };
}

/** Evolution over the tests: one category per test (name and date). */
export function lineChart(spec: {
  labels: string[][];
  series: Series[];
  yTitle: string;
  yMax?: number | null;
}): LineConfig {
  return {
    type: 'line',
    data: {
      labels: spec.labels,
      datasets: spec.series.map((series) => ({ ...lineDataset(series), data: series.data })),
    },
    options: baseOptions<'line'>({
      yTitle: spec.yTitle,
      yMax: spec.yMax ?? null,
      legend: spec.series.length > 1 ? 'circle' : null,
    }),
  };
}

/** One bar per category, each with its own colour (categories are labelled on the axis). */
export function barChart(spec: {
  labels: string[];
  values: number[];
  colors: string[];
  label: string;
  yTitle: string;
  yMax?: number | null;
}): BarConfig {
  return {
    type: 'bar',
    data: {
      labels: spec.labels,
      datasets: [
        {
          label: spec.label,
          data: spec.values,
          backgroundColor: spec.colors,
          hoverBackgroundColor: spec.colors,
          maxBarThickness: 24,
          borderRadius: 4,
          borderSkipped: 'start',
        },
      ],
    },
    options: baseOptions<'bar'>({
      yTitle: spec.yTitle,
      yMax: spec.yMax ?? null,
      legend: null,
    }),
  };
}

/** Several bars per category (e.g. minutes 1–3 of each test). */
export function groupedBarChart(spec: {
  labels: string[][];
  series: Series[];
  yTitle: string;
  yMax?: number | null;
}): BarConfig {
  return {
    type: 'bar',
    data: {
      labels: spec.labels,
      datasets: spec.series.map((series) => ({
        label: series.label,
        data: series.data.map((value) => value ?? 0),
        backgroundColor: series.color,
        hoverBackgroundColor: series.color,
        maxBarThickness: 24,
        borderRadius: 4,
        borderSkipped: 'start' as const,
      })),
    },
    options: baseOptions<'bar'>({
      yTitle: spec.yTitle,
      yMax: spec.yMax ?? null,
      legend: spec.series.length > 1 ? 'rect' : null,
    }),
  };
}

/** Cumulative curves over the test time (x in seconds, shown as m:ss). */
export function curveChart(spec: {
  series: CurveSeries[];
  xTitle: string;
  yTitle: string;
  xMax: number;
  yMax?: number | null;
}): LineConfig {
  const options = baseOptions<'line'>({
    yTitle: spec.yTitle,
    yMax: spec.yMax ?? null,
    legend: spec.series.length > 1 ? 'circle' : null,
  });
  return {
    type: 'line',
    data: {
      datasets: spec.series.map((series) => ({
        ...lineDataset(series),
        data: series.points,
        pointRadius: 0,
        pointHoverRadius: 5,
      })),
    },
    options: {
      ...options,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        ...options.plugins,
        tooltip: {
          ...options.plugins?.tooltip,
          callbacks: {
            title: (items: TooltipItem<'line'>[]) => formatMmSs(items[0]?.parsed.x ?? 0),
          },
        },
      },
      scales: {
        ...options.scales,
        x: {
          type: 'linear',
          min: 0,
          max: spec.xMax,
          grid: { display: false },
          border: { color: CHART_COLORS.axis },
          ticks: {
            color: CHART_COLORS.inkSecondary,
            stepSize: 30,
            callback: (value) => formatMmSs(Number(value)),
          },
          title: { display: true, text: spec.xTitle, color: CHART_COLORS.inkSecondary },
        },
      },
    },
  };
}
