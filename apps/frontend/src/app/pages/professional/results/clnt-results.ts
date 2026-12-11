import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CLNT_MANIFEST, type ClntRecord, MAX_SCORES } from '@esclerosismedicion/shared';
import { ChartFigure } from '../../../shared/chart/chart-figure';
import { ES } from '../../../i18n/es';
import { clntEvolutionCharts, clntTestCharts } from './results-charts';

const IMAGES = new Map(CLNT_MANIFEST.items.map((item) => [item.id, item.image]));

/** CLNT-II results: evolution, or one test with totals and every answer. */
@Component({
  selector: 'em-clnt-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartFigure],
  template: `
    @if (selected(); as record) {
      <section class="em-panel">
        <h3>{{ t.totals }}</h3>
        <dl class="em-stats">
          <div>
            <dt>{{ series.correct }}</dt>
            <dd>{{ outOf(record.total_result, max) }}</dd>
          </div>
          <div>
            <dt>{{ series.errors }}</dt>
            <dd>{{ record.errors }}</dd>
          </div>
        </dl>
      </section>
      @for (chart of testCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
      <section class="em-panel">
        <h3>{{ t.responses }}</h3>
        <div class="em-table-scroll">
          <table class="em-data-table">
            <thead>
              <tr>
                <th scope="col">{{ t.image }}</th>
                <th scope="col">{{ t.correctAnswer }}</th>
                <th scope="col">{{ t.patientAnswer }}</th>
                <th scope="col">{{ t.seconds }}</th>
                <th scope="col">{{ t.type }}</th>
              </tr>
            </thead>
            <tbody>
              @for (response of record.responses; track $index) {
                <tr [class.wrong]="response.type === 'incorrect'">
                  <td>
                    @if (image(response.imageId); as src) {
                      <img
                        [src]="src"
                        [alt]="response.correctAnswer"
                        width="48"
                        height="48"
                        loading="lazy"
                      />
                    }
                  </td>
                  <th scope="row">{{ response.correctAnswer }}</th>
                  <td>{{ response.patientAnswer || t.noAnswer }}</td>
                  <td>{{ t.secondsValue(response.seconds) }}</td>
                  <td>{{ t.typeNames[response.type] }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @else {
      @for (chart of evolutionCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
    }
  `,
  styles: `
    img {
      width: 48px;
      height: 48px;
      object-fit: contain;
      display: block;
    }
    tr.wrong td:last-child {
      color: var(--ion-color-danger);
      font-weight: 600;
    }
  `,
})
export class ClntResults {
  readonly records = input.required<ClntRecord[]>();
  /** `null` = the "Evolución" tab. */
  readonly testId = input<number | null>(null);

  protected readonly t = ES.proResults.clnt;
  protected readonly series = ES.proResults.series;
  protected readonly outOf = ES.proResults.outOf;
  protected readonly max = MAX_SCORES.clnt ?? 0;
  protected readonly selected = computed(
    () => this.records().find((record) => record.test_id === this.testId()) ?? null,
  );
  protected readonly evolutionCharts = computed(() => clntEvolutionCharts(this.records()));
  protected readonly testCharts = computed(() => {
    const record = this.selected();
    return record ? clntTestCharts(record) : [];
  });

  /** Thumbnail of the stimulus; images no longer in the manifest are left out. */
  protected image(imageId: string): string | null {
    return IMAGES.get(imageId) ?? null;
  }
}
