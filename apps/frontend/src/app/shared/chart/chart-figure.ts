import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  InjectionToken,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { ES } from '../../i18n/es';
import { type ChartFactory, createChart } from './chart-setup';
import { type ChartView } from './chart-theme';

/** Creates the charts; unit tests replace it (jsdom has no canvas). */
export const CHART_FACTORY = new InjectionToken<ChartFactory>('CHART_FACTORY', {
  providedIn: 'root',
  factory: () => createChart,
});

/**
 * Minimal Chart.js wrapper (D-063): a titled figure with the chart and an optional data table.
 * The chart is created after the panel renders, rebuilt when the view changes and destroyed with
 * the component, so a results tab only draws its charts while it is shown.
 */
@Component({
  selector: 'em-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton],
  template: `
    <figure>
      <figcaption>
        <h3>{{ view().title }}</h3>
        @if (view().table) {
          <ion-button
            fill="clear"
            size="small"
            [attr.aria-expanded]="tableOpen()"
            (click)="tableOpen.set(!tableOpen())"
          >
            {{ tableOpen() ? t.hideTable : t.showTable }}
          </ion-button>
        }
      </figcaption>
      <div class="frame" [style.height.px]="height()">
        <canvas #canvas role="img" [attr.aria-label]="view().description"></canvas>
      </div>
      @if (tableOpen()) {
        @if (view().table; as table) {
          <div class="table-wrap">
            <table class="em-data-table">
              <caption class="em-visually-hidden">
                {{
                  view().title
                }}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{{ table.corner }}</th>
                  @for (column of table.columns; track $index) {
                    <th scope="col">{{ column }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of table.rows; track $index) {
                  <tr>
                    <th scope="row">{{ row.header }}</th>
                    @for (cell of row.cells; track $index) {
                      <td>{{ cell }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    </figure>
  `,
  styles: `
    :host {
      display: block;
      background: #ffffff;
      border: 1px solid #dfe7e8;
      border-radius: var(--em-radius);
      padding: 0.75rem 1rem 1rem;
      margin: 0 0 1rem;
    }
    figure {
      margin: 0;
    }
    figcaption {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem;
      margin-bottom: 0.5rem;
    }
    h3 {
      font-size: 1.05rem;
      font-weight: 700;
      margin: 0;
    }
    .frame {
      position: relative;
      width: 100%;
    }
    .table-wrap {
      overflow-x: auto;
      margin-top: 0.75rem;
    }
  `,
})
export class ChartFigure {
  readonly view = input.required<ChartView>();
  /** Plot height in px; the width follows the container. */
  readonly height = input(280);

  protected readonly t = ES.proResults.chart;
  protected readonly tableOpen = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly factory = inject(CHART_FACTORY);

  constructor() {
    afterRenderEffect((onCleanup) => {
      const chart = this.factory(this.canvas().nativeElement, this.view().config);
      onCleanup(() => {
        chart.destroy();
      });
    });
  }
}
