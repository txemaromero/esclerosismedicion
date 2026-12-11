import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import {
  BVMT_CONFIG,
  BVMT_CORRECTION_FIELDS,
  bvmtCategoryTotals,
  type BvmtRecord,
  type JpegImage,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import { alertCircle, expandOutline } from 'ionicons/icons';
import { UiService } from '../../../core/ui/ui.service';
import { ChartFigure } from '../../../shared/chart/chart-figure';
import { ES } from '../../../i18n/es';
import { BvmtCorrectionForm } from './bvmt-correction';
import { ImageZoomModal, type ZoomImage } from './image-zoom-modal';
import { bvmtEvolutionCharts } from './results-charts';
import { testName } from './results-data';

const dataUrl = (image: JpegImage): string => `data:${image.contentType};base64,${image.data}`;

/**
 * BVMT-R results: evolution of the corrected tests, and each test with the reference
 * next to the drawing (with zoom) and either its result or the correction form.
 */
@Component({
  selector: 'em-bvmt-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartFigure, DatePipe, IonButton, IonIcon, BvmtCorrectionForm],
  template: `
    @if (selected(); as record) {
      <section class="em-panel">
        <div class="pair">
          <figure>
            <figcaption>{{ t.reference }}</figcaption>
            <img [src]="image(record.grid_image)" [alt]="t.reference" />
          </figure>
          <figure>
            <figcaption>{{ t.drawing }}</figcaption>
            <img [src]="image(record.result_image)" [alt]="t.drawing" />
          </figure>
        </div>
        <ion-button fill="outline" (click)="zoom(record)">
          <ion-icon slot="start" name="expand-outline" aria-hidden="true" />
          {{ t.zoom }}
        </ion-button>
      </section>
      @if (record.corrected) {
        <section class="em-panel">
          <h3>{{ t.result }}</h3>
          <dl class="em-stats">
            <div>
              <dt>{{ t.result }}</dt>
              <dd>{{ outOf(record.result ?? 0, maxScore) }}</dd>
            </div>
            @for (field of fields; track field) {
              <div>
                <dt>{{ t.categories[field] }}</dt>
                <dd>{{ record[field] }}</dd>
              </div>
            }
          </dl>
          @if (record.corrected_at) {
            <p class="corrected-at">
              {{ t.correctedAt((record.corrected_at | date: dates.dateTime) ?? '') }}
            </p>
          }
        </section>
      } @else {
        <em-bvmt-correction
          [recordId]="recordId()"
          [testId]="record.test_id"
          (corrected)="corrected.emit($event)"
          (reload)="reload.emit()"
        />
      }
    } @else {
      @if (pending().length > 0) {
        <section class="em-banner-warning" role="note">
          <h3 class="pending-title">
            <ion-icon name="alert-circle" aria-hidden="true" />{{ t.pendingTitle }}
          </h3>
          <p>{{ t.pendingHelp }}</p>
          <div class="pending">
            @for (record of pending(); track record.test_id) {
              <ion-button size="small" (click)="openTest.emit(record.test_id)">
                {{ t.correctTest(name(record.test_id)) }}
              </ion-button>
            }
          </div>
        </section>
      }
      @for (chart of evolutionCharts(); track chart.title) {
        <em-chart [view]="chart" />
      } @empty {
        <p class="em-panel">{{ t.noneCorrected }}</p>
      }
      @if (evolutionCharts().length > 0) {
        <section class="em-panel">
          <h3>{{ t.accumulated }}</h3>
          <dl class="em-stats">
            @for (field of fields; track field) {
              <div>
                <dt>{{ t.categories[field] }}</dt>
                <dd>{{ totals()[field] }}</dd>
              </div>
            }
          </dl>
        </section>
      }
    }
  `,
  styles: `
    .pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 1rem;
      margin-bottom: 0.5rem;
    }
    figure {
      margin: 0;
    }
    figcaption {
      font-weight: 700;
      margin-bottom: 0.35rem;
    }
    img {
      display: block;
      width: 100%;
      max-width: 420px;
      border: 1px solid #dfe7e8;
      border-radius: 8px;
      background: #ffffff;
    }
    .corrected-at {
      margin: 0.75rem 0 0;
      color: #3d4a4b;
    }
    .pending-title {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 1.1rem;
      font-weight: 700;
      margin: 0 0 0.35rem;
    }
    .pending {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
  `,
})
export class BvmtResults {
  readonly recordId = input.required<number>();
  readonly records = input.required<BvmtRecord[]>();
  /** `null` = the "Evolución" tab. */
  readonly testId = input<number | null>(null);
  /** A test was corrected: the page replaces it with the server's version. */
  readonly corrected = output<BvmtRecord>();
  /** The page should reload the tests (the test had been corrected elsewhere). */
  readonly reload = output();
  /** Asks the page to show one test (from the pending list). */
  readonly openTest = output<number>();

  protected readonly t = ES.proResults.bvmt;
  protected readonly outOf = ES.proResults.outOf;
  protected readonly dates = ES.dates;
  protected readonly fields = BVMT_CORRECTION_FIELDS;
  protected readonly maxScore = BVMT_CONFIG.maxScore;
  private readonly ui = inject(UiService);

  protected readonly selected = computed(
    () => this.records().find((record) => record.test_id === this.testId()) ?? null,
  );
  protected readonly pending = computed(() => this.records().filter((r) => !r.corrected));
  protected readonly evolutionCharts = computed(() => bvmtEvolutionCharts(this.records()));
  protected readonly totals = computed(() => bvmtCategoryTotals(this.records()));

  constructor() {
    addIcons({ alertCircle, expandOutline });
  }

  protected image(image: JpegImage): string {
    return dataUrl(image);
  }

  protected name(testId: number): string {
    return testName('bvmt', testId);
  }

  protected async zoom(record: BvmtRecord): Promise<void> {
    const images: ZoomImage[] = [
      { src: dataUrl(record.grid_image), caption: this.t.reference },
      { src: dataUrl(record.result_image), caption: this.t.drawing },
    ];
    await this.ui.openModal(ImageZoomModal, { images }, { wide: true });
  }
}
