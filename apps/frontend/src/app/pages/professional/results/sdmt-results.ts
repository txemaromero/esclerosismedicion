import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import {
  detectSdmtDrops,
  type SdmtDrop,
  type SdmtRecord,
  type SymbolMistakeSummary,
  summarizeSymbolMistakes,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import { warning } from 'ionicons/icons';
import { ChartFigure } from '../../../shared/chart/chart-figure';
import { TestAssetsService } from '../../../tests/test-assets.service';
import { ES } from '../../../i18n/es';
import { sdmtEvolutionCharts, sdmtTestCharts } from './results-charts';
import { shortDate, testName } from './results-data';

/** One SDMT symbol: its image from the manifest or, if it could not be loaded, its id. */
@Component({
  selector: 'em-sdmt-symbol',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (files().get(id()); as file) {
      <img [src]="file" [alt]="t.symbolAlt(id())" />
    } @else {
      <span>{{ id() }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    img {
      width: 40px;
      height: 40px;
    }
    span {
      font-family: ui-monospace, Consolas, monospace;
    }
  `,
})
export class SdmtSymbol {
  readonly id = input.required<string>();
  readonly files = input.required<ReadonlyMap<string, string>>();
  protected readonly t = ES.proResults.sdmt;
}

/** Which symbols were answered wrongly, how often, and what they were confused with. */
@Component({
  selector: 'em-sdmt-error-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SdmtSymbol],
  template: `
    @if (summary().length === 0) {
      <p>{{ t.noErrors }}</p>
    } @else {
      <div class="em-table-scroll">
        <table class="em-data-table">
          <thead>
            <tr>
              <th scope="col">{{ t.symbol }}</th>
              <th scope="col">{{ t.timesWrong }}</th>
              <th scope="col">{{ t.confusedWith }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of summary(); track row.symbol) {
              <tr>
                <th scope="row"><em-sdmt-symbol [id]="row.symbol" [files]="files()" /></th>
                <td>{{ t.times(row.count) }}</td>
                <td>
                  <ul>
                    @for (confusion of row.confusions; track confusion.symbol) {
                      <li>
                        <em-sdmt-symbol [id]="confusion.symbol" [files]="files()" />
                        <span>{{ t.times(confusion.count) }}</span>
                      </li>
                    }
                  </ul>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      list-style: none;
      padding: 0;
      margin: 0;
    }
    li {
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
  `,
})
export class SdmtErrorTable {
  readonly summary = input.required<SymbolMistakeSummary[]>();
  readonly files = input.required<ReadonlyMap<string, string>>();
  protected readonly t = ES.proResults.sdmt;
}

/**
 * SDMT results: clinical alert when a result drops 4 or more points from the previous
 * SDMT, evolution with the error summary of all tests, and each test with its key and errors.
 */
@Component({
  selector: 'em-sdmt-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartFigure, IonButton, IonIcon, SdmtSymbol, SdmtErrorTable],
  template: `
    @if (selected(); as record) {
      @if (dropOf(record.test_id); as drop) {
        <section class="em-banner-danger" role="note">
          <h3><ion-icon name="warning" aria-hidden="true" />{{ t.dropTitle }}</h3>
          <p>{{ dropText(drop) }}</p>
          <p>{{ t.dropHelp }}</p>
        </section>
      }
      <section class="em-panel">
        <h3>{{ t.totals }}</h3>
        <dl class="em-stats">
          <div>
            <dt>{{ series.correct }}</dt>
            <dd>{{ record.total_result }}</dd>
          </div>
          <div>
            <dt>{{ series.errors }}</dt>
            <dd>{{ record.total_mistakes }}</dd>
          </div>
        </dl>
      </section>
      @for (chart of testCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
      <section class="em-panel">
        <h3>{{ t.key }}</h3>
        <ul class="key">
          @for (pair of record.symbolNumberMap; track pair.symbol) {
            <li>
              <em-sdmt-symbol [id]="pair.symbol" [files]="files()" />
              <span class="number">{{ pair.number }}</span>
            </li>
          }
        </ul>
      </section>
      <section class="em-panel">
        <h3>{{ t.errorSummaryTest }}</h3>
        <em-sdmt-error-table [summary]="testSummary()" [files]="files()" />
      </section>
    } @else {
      @if (drops().length > 0) {
        <section class="em-banner-danger" role="note">
          <h3><ion-icon name="warning" aria-hidden="true" />{{ t.dropTitle }}</h3>
          <p>{{ t.dropHelp }}</p>
          <ul class="drops">
            @for (drop of drops(); track drop.test_id) {
              <li>
                <span>{{ dropText(drop) }}</span>
                <ion-button
                  size="small"
                  fill="outline"
                  color="danger"
                  (click)="openTest.emit(drop.test_id)"
                >
                  {{ t.openTest(name(drop.test_id)) }}
                </ion-button>
              </li>
            }
          </ul>
        </section>
      }
      @for (chart of evolutionCharts(); track chart.title) {
        <em-chart [view]="chart" />
      }
      <section class="em-panel">
        <h3>{{ t.errorSummaryAll }}</h3>
        <em-sdmt-error-table [summary]="allSummary()" [files]="files()" />
      </section>
    }
  `,
  styles: `
    .key {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      list-style: none;
      padding: 0;
      margin: 0;

      li {
        display: flex;
        flex-direction: column;
        align-items: center;
        border: 1px solid #c2c2c2;
        border-radius: 8px;
        padding: 0.4rem 0.6rem;
        min-width: 56px;
      }
    }
    .number {
      font-size: 1.3rem;
      font-weight: 700;
      margin-top: 0.2rem;
    }
    .drops {
      list-style: none;
      padding: 0;

      li {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
        margin: 0.35rem 0;
      }
    }
    ion-icon {
      font-size: 1.3rem;
    }
  `,
})
export class SdmtResults {
  readonly records = input.required<SdmtRecord[]>();
  /** `null` = the "Evolución" tab. */
  readonly testId = input<number | null>(null);
  /** Asks the page to show one test (from the clinical alert). */
  readonly openTest = output<number>();

  protected readonly t = ES.proResults.sdmt;
  protected readonly series = ES.proResults.series;
  /** Symbol id → image file, from the SDMT manifest. */
  protected readonly files = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly selected = computed(
    () => this.records().find((record) => record.test_id === this.testId()) ?? null,
  );
  protected readonly drops = computed(() => detectSdmtDrops(this.records()));
  protected readonly evolutionCharts = computed(() => sdmtEvolutionCharts(this.records()));
  protected readonly testCharts = computed(() => {
    const record = this.selected();
    return record ? sdmtTestCharts(record) : [];
  });
  protected readonly allSummary = computed(() =>
    summarizeSymbolMistakes(this.records().flatMap((record) => record.symbol_mistakes)),
  );
  protected readonly testSummary = computed(() =>
    summarizeSymbolMistakes(this.selected()?.symbol_mistakes ?? []),
  );

  constructor() {
    addIcons({ warning });
    // Without the manifest the tables show the symbol ids instead of the images.
    inject(TestAssetsService)
      .sdmtSymbols('real')
      .then((symbols) => {
        this.files.set(new Map(symbols.map((symbol) => [symbol.id, symbol.file])));
      })
      .catch(() => undefined);
  }

  protected dropOf(testId: number): SdmtDrop | null {
    return this.drops().find((drop) => drop.test_id === testId) ?? null;
  }

  protected name(testId: number): string {
    return testName('sdmt', testId);
  }

  protected dropText(drop: SdmtDrop): string {
    const record = this.records().find((r) => r.test_id === drop.test_id);
    return this.t.drop(
      this.name(drop.test_id),
      record ? shortDate(record.date) : '',
      drop.current,
      drop.previous,
      drop.drop,
    );
  }
}
