import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MAX_SCORES, type PasatRecord } from '@esclerosismedicion/shared';
import { ChartFigure } from '../../../shared/chart/chart-figure';
import { ES } from '../../../i18n/es';
import { pasatEvolutionCharts, pasatTestCharts } from './results-charts';

/** PASAT results: evolution, or one test with totals and the per-minute breakdown. */
@Component({
  selector: 'em-pasat-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartFigure],
  template: `
    @if (selected(); as record) {
      <section class="em-panel">
        <h3>{{ t.pasat.totals }}</h3>
        <dl class="em-stats">
          <div>
            <dt>{{ t.series.correct }}</dt>
            <dd>{{ t.outOf(record.total_result, max) }}</dd>
          </div>
          <div>
            <dt>{{ t.series.noResponses }}</dt>
            <dd>{{ record.total_no_responses }}</dd>
          </div>
          <div>
            <dt>{{ t.series.errors }}</dt>
            <dd>{{ record.total_mistakes }}</dd>
          </div>
        </dl>
      </section>
      <section class="em-panel">
        <h3>{{ t.pasat.byMinute }}</h3>
        <div class="em-table-scroll">
          <table class="em-data-table">
            <thead>
              <tr>
                <th scope="col">{{ t.pasat.minute }}</th>
                <th scope="col">{{ t.series.correct }}</th>
                <th scope="col">{{ t.series.noResponses }}</th>
                <th scope="col">{{ t.series.errors }}</th>
              </tr>
            </thead>
            <tbody>
              @for (row of minutes(); track row.minute) {
                <tr>
                  <th scope="row">{{ row.minute }}</th>
                  <td>{{ row.correct }}</td>
                  <td>{{ row.noResponses }}</td>
                  <td>{{ row.errors }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
      @for (chart of testCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
    } @else {
      @for (chart of evolutionCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
    }
  `,
})
export class PasatResults {
  readonly records = input.required<PasatRecord[]>();
  /** `null` = the "Evolución" tab. */
  readonly testId = input<number | null>(null);

  protected readonly t = ES.proResults;
  protected readonly max = MAX_SCORES.pasat ?? 0;
  protected readonly selected = computed(
    () => this.records().find((record) => record.test_id === this.testId()) ?? null,
  );
  protected readonly evolutionCharts = computed(() => pasatEvolutionCharts(this.records()));
  protected readonly testCharts = computed(() => {
    const record = this.selected();
    return record ? pasatTestCharts(record) : [];
  });
  protected readonly minutes = computed(() => {
    const r = this.selected();
    if (!r) return [];
    return [
      {
        minute: 1,
        correct: r.sums_1min,
        noResponses: r.no_responses_1min,
        errors: r.mistakes_1min,
      },
      {
        minute: 2,
        correct: r.sums_2min,
        noResponses: r.no_responses_2min,
        errors: r.mistakes_2min,
      },
      {
        minute: 3,
        correct: r.sums_3min,
        noResponses: r.no_responses_3min,
        errors: r.mistakes_3min,
      },
    ];
  });
}
