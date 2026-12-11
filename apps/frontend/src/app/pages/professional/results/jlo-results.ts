import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { JLO_CONFIG, type JloRecord, MAX_SCORES } from '@esclerosismedicion/shared';
import { ChartFigure } from '../../../shared/chart/chart-figure';
import { ES } from '../../../i18n/es';
import { jloEvolutionCharts } from './results-charts';

interface ItemRow {
  item: number;
  correct: string;
  selected: string;
  hits: number;
}

/** JLO results: evolution of the result, or one test with its items. */
@Component({
  selector: 'em-jlo-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartFigure],
  template: `
    @if (selected(); as record) {
      <section class="em-panel">
        <h3>{{ t.series.result }}</h3>
        <dl class="em-stats">
          <div>
            <dt>{{ t.jlo.result }}</dt>
            <dd>{{ t.outOf(record.result, max) }}</dd>
          </div>
          <div>
            <dt>{{ t.jlo.fullyCorrect }}</dt>
            <dd>{{ t.outOf(record.fully_correct_items, items) }}</dd>
          </div>
        </dl>
      </section>
      <section class="em-panel">
        <details>
          <summary>{{ t.jlo.items }}</summary>
          <div class="em-table-scroll">
            <table class="em-data-table">
              <thead>
                <tr>
                  <th scope="col">{{ t.jlo.item }}</th>
                  <th scope="col">{{ t.jlo.correctLines }}</th>
                  <th scope="col">{{ t.jlo.selectedLines }}</th>
                  <th scope="col">{{ t.jlo.hits }}</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.item) {
                  <tr>
                    <th scope="row">{{ row.item }}</th>
                    <td>{{ row.correct }}</td>
                    <td>{{ row.selected }}</td>
                    <td>{{ row.hits }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </details>
      </section>
    } @else {
      @for (chart of evolutionCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
    }
  `,
  styles: `
    summary {
      cursor: pointer;
      font-weight: 700;
      min-height: 32px;
      display: list-item;
    }
  `,
})
export class JloResults {
  readonly records = input.required<JloRecord[]>();
  /** `null` = the "Evolución" tab. */
  readonly testId = input<number | null>(null);

  protected readonly t = ES.proResults;
  protected readonly max = MAX_SCORES.jlo ?? 0;
  protected readonly items = JLO_CONFIG.real.items;
  protected readonly selected = computed(
    () => this.records().find((record) => record.test_id === this.testId()) ?? null,
  );
  protected readonly evolutionCharts = computed(() => jloEvolutionCharts(this.records()));
  protected readonly rows = computed<ItemRow[]>(() => {
    const record = this.selected();
    if (!record) return [];
    return record.totalCorrectLines.map((correct, i) => {
      const selected = record.totalSelectedLines[i] ?? [0, 0];
      return {
        item: i + 1,
        correct: this.t.jlo.pair(correct[0], correct[1]),
        selected: this.t.jlo.pair(selected[0], selected[1]),
        hits: selected.filter((line) => correct.includes(line)).length,
      };
    });
  });
}
