import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  input,
  signal,
} from '@angular/core';
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IonButton } from '@ionic/angular/ion-button';
import { IonDatetime } from '@ionic/angular/ion-datetime';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonModal } from '@ionic/angular/ion-modal';
import { ES } from '../i18n/es';

let nextId = 0;

/** `YYYY-MM-DD` → `dd/MM/yyyy` without time-zone shifts. */
export function formatCalendarDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
}

/**
 * Calendar date field (`YYYY-MM-DD`) built on `ion-datetime` in a modal with wheels, which is
 * quick for birth dates. Works with reactive forms. Empty value = `''`.
 */
@Component({
  selector: 'em-date-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonItem, IonLabel, IonButton, IonModal, IonDatetime],
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateField), multi: true },
  ],
  template: `
    <ion-item lines="full">
      <ion-label [id]="labelId">
        <p class="label">{{ label() }}</p>
        <h3>{{ display() }}</h3>
        @if (hint(); as text) {
          <p class="hint">{{ text }}</p>
        }
      </ion-label>
      <ion-button
        slot="end"
        fill="outline"
        [disabled]="disabled()"
        [attr.aria-describedby]="labelId"
        (click)="open.set(true)"
      >
        {{ value() ? t.changeDate : t.pickDate }}
      </ion-button>
      @if (clearable() && value()) {
        <ion-button slot="end" fill="clear" [disabled]="disabled()" (click)="set('')">
          {{ t.clearDate }}
        </ion-button>
      }
    </ion-item>
    <ion-modal [isOpen]="open()" (didDismiss)="onDismissed()" class="em-date-modal">
      <ng-template>
        <ion-datetime
          presentation="date"
          locale="es-ES"
          [preferWheel]="true"
          [firstDayOfWeek]="1"
          [min]="min()"
          [max]="max()"
          [value]="value() || initialValue()"
          [showDefaultButtons]="true"
          [doneText]="t.dateDone"
          [cancelText]="cancelText"
          (ionChange)="pick($event.detail.value)"
        />
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .label {
      font-size: 0.9rem;
    }
    .hint {
      color: var(--ion-color-medium-shade);
    }
    h3 {
      font-size: 1.15rem;
    }
    .em-date-modal {
      --width: 340px;
      --height: auto;
    }
  `,
})
export class DateField implements ControlValueAccessor {
  readonly label = input.required<string>();
  /** Extra text below the value, e.g. "Actual: 17/05/1980". */
  readonly hint = input<string | null>(null);
  readonly min = input('1900-01-01');
  readonly max = input(new Date().toISOString().slice(0, 10));
  /** Date shown when the picker opens without a value. */
  readonly initialValue = input('1975-01-01');
  readonly clearable = input(false);

  protected readonly t = ES.patientForm;
  protected readonly cancelText = ES.common.cancel;
  protected readonly labelId = `em-date-field-${++nextId}`;
  protected readonly value = signal('');
  protected readonly disabled = signal(false);
  protected readonly open = signal(false);
  protected readonly display = computed(() => {
    const value = this.value();
    return value ? formatCalendarDate(value) : this.t.noDate;
  });

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  writeValue(value: unknown): void {
    this.value.set(typeof value === 'string' ? value.slice(0, 10) : '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected pick(value: string | string[] | null | undefined): void {
    if (typeof value === 'string') this.set(value.slice(0, 10));
    this.open.set(false);
  }

  protected set(value: string): void {
    this.value.set(value);
    this.onChange(value);
    this.onTouched();
  }

  protected onDismissed(): void {
    this.open.set(false);
    this.onTouched();
  }
}
