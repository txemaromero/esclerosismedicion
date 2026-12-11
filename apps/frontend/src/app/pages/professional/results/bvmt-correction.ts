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
import {
  BVMT_CONFIG,
  BVMT_CORRECTION_FIELDS,
  type BvmtCorrection,
  bvmtCorrectionSchema,
  bvmtCorrectionTotal,
  type BvmtRecord,
  computeBvmtResult,
} from '@esclerosismedicion/shared';
import { issueMessages, toApiFailure } from '../../../core/api/api-error';
import { PatientsService } from '../../../core/patients/patients.service';
import { UiService } from '../../../core/ui/ui.service';
import { validateWith } from '../../../core/validation';
import { ES } from '../../../i18n/es';

type CorrectionField = (typeof BVMT_CORRECTION_FIELDS)[number];

/**
 * BVMT-R correction form: one choice of 0–6 figures per response type, the classified
 * count and the score updated live, and a confirmation before saving (a correction is final).
 */
@Component({
  selector: 'em-bvmt-correction',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton],
  template: `
    <section class="em-panel" aria-labelledby="bvmt-correction-title">
      <h3 id="bvmt-correction-title">{{ t.formTitle }}</h3>
      <p class="help">{{ t.formHelp }}</p>
      @for (field of fields; track field) {
        <fieldset>
          <legend>
            {{ t.categories[field] }}
            <span class="points">({{ t.points(points[field]) }})</span>
          </legend>
          <div class="options">
            @for (n of options; track n) {
              <label [class.checked]="counts()[field] === n">
                <input
                  type="radio"
                  [name]="'bvmt-' + field"
                  [value]="n"
                  [checked]="counts()[field] === n"
                  (change)="set(field, n)"
                />
                <span>{{ n }}</span>
              </label>
            }
          </div>
        </fieldset>
      }
      <div class="status" aria-live="polite">
        <p [class.ok]="classified() === figures" [class.wrong]="classified() > figures">
          {{ t.classified(classified()) }}
          @if (classified() < figures) {
            {{ t.missing(figures - classified()) }}
          } @else if (classified() > figures) {
            {{ t.excess(classified() - figures) }}
          }
        </p>
        <p class="total">
          {{ t.liveTotal }}: <strong>{{ outOf(total(), maxScore) }}</strong>
        </p>
      </div>
      <ion-button class="em-big-button" expand="block" [disabled]="saving()" (click)="submit()">
        {{ t.submit }}
      </ion-button>
    </section>
  `,
  styles: `
    .help {
      margin: 0 0 0.75rem;
    }
    fieldset {
      border: 0;
      border-top: 1px solid #e7e7e7;
      margin: 0;
      padding: 0.6rem 0 0.75rem;
    }
    legend {
      font-weight: 700;
      padding: 0;
      margin-bottom: 0.4rem;
    }
    .points {
      font-weight: 400;
      color: #3d4a4b;
    }
    .options {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    label {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 48px;
      min-height: 48px;
      border: 2px solid #c2c2c2;
      border-radius: 12px;
      font-size: 1.15rem;
      font-weight: 600;
      cursor: pointer;
      background: #ffffff;
    }
    label.checked {
      background: var(--ion-color-primary);
      border-color: var(--ion-color-primary);
      color: #ffffff;
    }
    label:focus-within {
      outline: 3px solid var(--ion-color-primary);
      outline-offset: 2px;
    }
    input {
      position: absolute;
      opacity: 0;
      inset: 0;
      margin: 0;
      cursor: pointer;
    }
    .status {
      margin: 0.75rem 0 0.25rem;
      font-size: 1.05rem;

      p {
        margin: 0.25rem 0;
      }
      .ok {
        color: var(--ion-color-success);
        font-weight: 600;
      }
      .wrong {
        color: var(--ion-color-danger);
        font-weight: 600;
      }
    }
    .total strong {
      font-size: 1.4rem;
    }
  `,
})
export class BvmtCorrectionForm {
  readonly recordId = input.required<number>();
  readonly testId = input.required<number>();
  /** The test as saved by the server, with its result. */
  readonly corrected = output<BvmtRecord>();
  /** The test was already corrected elsewhere: the page should reload it. */
  readonly reload = output();

  protected readonly t = ES.proResults.bvmt;
  protected readonly outOf = ES.proResults.outOf;
  protected readonly fields = BVMT_CORRECTION_FIELDS;
  protected readonly points = BVMT_CONFIG.points;
  protected readonly figures = BVMT_CONFIG.figures;
  protected readonly maxScore = BVMT_CONFIG.maxScore;
  protected readonly options = Array.from({ length: BVMT_CONFIG.figures + 1 }, (_, n) => n);
  private readonly api = inject(PatientsService);
  private readonly ui = inject(UiService);

  protected readonly counts = signal<BvmtCorrection>({
    correct: 0,
    correct_badPlaced: 0,
    similar_correctPlaced: 0,
    errors: 0,
  });
  protected readonly classified = computed(() => bvmtCorrectionTotal(this.counts()));
  protected readonly total = computed(() => computeBvmtResult(this.counts()));
  protected readonly saving = signal(false);

  protected set(field: CorrectionField, value: number): void {
    this.counts.update((counts) => ({ ...counts, [field]: value }));
  }

  protected async submit(): Promise<void> {
    const correction = this.counts();
    const issues = validateWith(bvmtCorrectionSchema, correction);
    if (issues.length > 0) {
      await this.ui.alert(this.t.invalidTitle, issueMessages(issues));
      return;
    }
    const confirmed = await this.ui.confirm({
      header: this.t.confirmTitle,
      message: this.t.confirmMessage(this.total()),
      confirmText: this.t.submit,
    });
    if (!confirmed) return;
    this.saving.set(true);
    try {
      const record = await this.ui.withLoading(this.t.saving, () =>
        this.api.correctBvmt(this.recordId(), this.testId(), correction),
      );
      this.corrected.emit(record);
      await this.ui.toast(this.t.saved);
    } catch (error) {
      const failure = toApiFailure(error);
      if (failure.code === 'ALREADY_CORRECTED') {
        await this.ui.alert(this.t.formTitle, this.t.alreadyCorrected);
        this.reload.emit();
      } else {
        await this.ui.alert(this.t.saveFailed, failure.message);
      }
    } finally {
      this.saving.set(false);
    }
  }
}
