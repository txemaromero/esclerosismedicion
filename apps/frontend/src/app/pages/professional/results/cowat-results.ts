import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { COWAT_CONFIG, type CowatRealCategory, type CowatRecord } from '@esclerosismedicion/shared';
import { ChartFigure } from '../../../shared/chart/chart-figure';
import { ES } from '../../../i18n/es';
import { cowatEvolutionCharts, cowatTestCharts } from './results-charts';
import { cowatDiscarded } from './results-data';

interface CategoryWords {
  category: CowatRealCategory;
  name: string;
  valid: string[];
  discarded: string[];
}

/** COWAT results: evolution per category, or one test with the words said. */
@Component({
  selector: 'em-cowat-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartFigure],
  template: `
    @if (selected(); as record) {
      @for (chart of testCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
      <section class="em-panel">
        <h3>{{ t.words }}</h3>
        <p class="order">
          <strong>{{ t.order }}:</strong>
          {{ order(record.categoryOrder) }}
        </p>
        @for (group of words(); track group.category) {
          <article class="category">
            <h4>{{ group.name }}</h4>
            <p class="label">{{ t.valid(group.valid.length) }}</p>
            <p class="words">{{ group.valid.length > 0 ? group.valid.join(', ') : t.none }}</p>
            <details>
              <summary>{{ t.discarded(group.discarded.length) }}</summary>
              <p class="help">{{ t.discardedHelp }}</p>
              <p class="words">
                {{ group.discarded.length > 0 ? group.discarded.join(', ') : t.none }}
              </p>
            </details>
          </article>
        }
      </section>
    } @else {
      @for (chart of evolutionCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
    }
  `,
  styles: `
    .order {
      margin: 0 0 0.75rem;
    }
    .category {
      border-top: 1px solid #e7e7e7;
      padding: 0.75rem 0 0.25rem;
    }
    h4 {
      font-size: 1rem;
      font-weight: 700;
      margin: 0 0 0.25rem;
    }
    .label {
      margin: 0;
      font-weight: 600;
      color: #3d4a4b;
    }
    .words {
      margin: 0.2rem 0 0.5rem;
      line-height: 1.6;
    }
    summary {
      cursor: pointer;
      font-weight: 600;
      color: var(--ion-color-primary);
      min-height: 32px;
      display: list-item;
    }
    .help {
      margin: 0.25rem 0 0;
      font-size: 0.95rem;
      color: #3d4a4b;
    }
  `,
})
export class CowatResults {
  readonly records = input.required<CowatRecord[]>();
  /** `null` = the "Evolución" tab. */
  readonly testId = input<number | null>(null);

  protected readonly t = ES.proResults.cowat;
  protected readonly selected = computed(
    () => this.records().find((record) => record.test_id === this.testId()) ?? null,
  );
  protected readonly evolutionCharts = computed(() => cowatEvolutionCharts(this.records()));
  protected readonly testCharts = computed(() => {
    const record = this.selected();
    return record ? cowatTestCharts(record) : [];
  });
  protected readonly words = computed<CategoryWords[]>(() => {
    const record = this.selected();
    if (!record) return [];
    return COWAT_CONFIG.realCategories.map((category) => ({
      category,
      name: ES.cowat.categories[category],
      valid: record[category],
      discarded: cowatDiscarded(record.responses[category], record[category]),
    }));
  });

  protected order(categories: readonly CowatRealCategory[]): string {
    return categories.map((category) => ES.cowat.categories[category]).join(' → ');
  }
}
