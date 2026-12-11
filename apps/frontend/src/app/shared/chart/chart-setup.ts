import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { CHART_COLORS, type ChartConfig } from './chart-theme';

/** What the chart panel needs from a rendered chart. */
export interface ChartHandle {
  destroy(): void;
}

export type ChartFactory = (canvas: HTMLCanvasElement, config: ChartConfig) => ChartHandle;

let registered = false;

/** Registers only the Chart.js pieces the app uses (keeps the lazy chunk small). */
function registerOnce(): void {
  if (registered) return;
  Chart.register(
    LineController,
    BarController,
    LineElement,
    BarElement,
    PointElement,
    CategoryScale,
    LinearScale,
    Legend,
    Tooltip,
  );
  Chart.defaults.font.family =
    "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
  Chart.defaults.font.size = 13;
  Chart.defaults.color = CHART_COLORS.inkSecondary;
  registered = true;
}

/** Default factory: a real Chart.js chart on the canvas. */
export const createChart: ChartFactory = (canvas, config) => {
  registerOnce();
  return new Chart(canvas, config);
};
