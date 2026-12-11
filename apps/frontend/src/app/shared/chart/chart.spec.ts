import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { type Point } from 'chart.js';
import { ChartFigure, CHART_FACTORY } from './chart-figure';
import { type ChartFactory } from './chart-setup';
import {
  barChart,
  CHART_COLORS,
  type ChartConfig,
  type ChartView,
  curveChart,
  lineChart,
  rampColors,
} from './chart-theme';

describe('chart theme', () => {
  it('spreads ordered series over the validated ramp and greys the oldest past four', () => {
    const [light, mid, dark, darkest] = CHART_COLORS.ramp;
    expect(rampColors(0)).toEqual([]);
    expect(rampColors(1)).toEqual([mid]);
    expect(rampColors(2)).toEqual([light, darkest]);
    expect(rampColors(3)).toEqual([light, mid, darkest]);
    expect(rampColors(4)).toEqual([light, mid, dark, darkest]);
    expect(rampColors(6)).toEqual([
      CHART_COLORS.older,
      CHART_COLORS.older,
      CHART_COLORS.older,
      light,
      mid,
      darkest,
    ]);
  });

  it('builds thin line charts with a legend only for two or more series', () => {
    const one = lineChart({
      labels: [['A 1', '01/01/2026']],
      series: [{ label: 'Aciertos', color: CHART_COLORS.correct, data: [3] }],
      yTitle: 'n',
      yMax: 36,
    });
    expect(one.options?.plugins?.legend?.display).toBe(false);
    expect(one.options?.scales?.['y']?.max).toBe(36);
    expect(one.data.datasets[0]).toMatchObject({ borderWidth: 2, pointRadius: 5, data: [3] });

    const two = lineChart({
      labels: [['A 1', '01/01/2026']],
      series: [
        { label: 'Aciertos', color: CHART_COLORS.correct, data: [3] },
        { label: 'Errores', color: CHART_COLORS.errors, data: [1] },
      ],
      yTitle: 'n',
    });
    expect(two.options?.plugins?.legend?.display).toBe(true);
    expect(two.options?.scales?.['y']?.max).toBeUndefined();
  });

  it('caps bar thickness and rounds only the data end', () => {
    const config = barChart({
      labels: ['Aciertos', 'Errores'],
      values: [30, 2],
      colors: [CHART_COLORS.correct, CHART_COLORS.errors],
      label: 'n',
      yTitle: 'n',
    });
    expect(config.data.datasets[0]).toMatchObject({
      data: [30, 2],
      backgroundColor: [CHART_COLORS.correct, CHART_COLORS.errors],
      maxBarThickness: 24,
      borderRadius: 4,
      borderSkipped: 'start',
    });
  });

  it('draws cumulative curves over a linear time axis labelled m:ss', () => {
    const points: Point[] = [
      { x: 0, y: 0 },
      { x: 90, y: 4 },
    ];
    const config = curveChart({
      series: [{ label: 'PASAT 1', color: CHART_COLORS.correct, points }],
      xTitle: 't',
      yTitle: 'n',
      xMax: 180,
    });
    const x = config.options?.scales?.['x'] as {
      type: string;
      max: number;
      ticks: { callback: (value: number) => string };
    };
    expect(x.type).toBe('linear');
    expect(x.max).toBe(180);
    expect(x.ticks.callback(90)).toBe('01:30');
    expect(config.data.datasets[0]?.data).toBe(points);
  });
});

describe('ChartFigure', () => {
  interface Created {
    canvas: HTMLCanvasElement;
    config: ChartConfig;
    destroyed: boolean;
  }
  let created: Created[];
  let fixture: ComponentFixture<ChartFigure>;

  const view = (title: string): ChartView => ({
    title,
    description: `${title}: descripción`,
    config: barChart({ labels: ['a'], values: [1], colors: ['#000'], label: 'n', yTitle: 'n' }),
    table: { corner: 'Tipo', columns: ['Valor'], rows: [{ header: 'a', cells: ['1'] }] },
  });

  beforeEach(async () => {
    created = [];
    const factory: ChartFactory = (canvas, config) => {
      const entry: Created = { canvas, config, destroyed: false };
      created.push(entry);
      return {
        destroy: () => {
          entry.destroyed = true;
        },
      };
    };
    TestBed.configureTestingModule({ providers: [{ provide: CHART_FACTORY, useValue: factory }] });
    fixture = TestBed.createComponent(ChartFigure);
    fixture.componentRef.setInput('view', view('Primera'));
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('creates the chart after rendering, with an accessible canvas', () => {
    expect(created).toHaveLength(1);
    const canvas = created[0]?.canvas;
    expect(canvas?.getAttribute('role')).toBe('img');
    expect(canvas?.getAttribute('aria-label')).toBe('Primera: descripción');
    expect((fixture.nativeElement as HTMLElement).querySelector('h3')?.textContent).toContain(
      'Primera',
    );
  });

  it('rebuilds the chart when the view changes and destroys it with the component', async () => {
    fixture.componentRef.setInput('view', view('Segunda'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(created).toHaveLength(2);
    expect(created[0]?.destroyed).toBe(true);
    expect(created[1]?.destroyed).toBe(false);

    fixture.destroy();
    expect(created[1]?.destroyed).toBe(true);
  });

  it('shows and hides the data table', async () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('table')).toBeNull();
    host.querySelector('ion-button')?.dispatchEvent(new Event('click'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('ion-button')?.getAttribute('aria-expanded')).toBe('true');
    const cells = [...host.querySelectorAll('tbody th, tbody td')].map((c) => c.textContent.trim());
    expect(cells).toEqual(['a', '1']);
    // Toggling the table does not redraw the chart.
    expect(created).toHaveLength(1);
  });
});
