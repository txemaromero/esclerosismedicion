import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { formatRemaining } from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { TestTimers } from '../test-timers';

/**
 * Initial countdown: three green circles that disappear one per second (original design, figure 18).
 * Emits `done` when the last one is gone.
 */
@Component({
  selector: 'em-countdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="countdown" role="status" aria-live="assertive">
      <p class="label">{{ label }}</p>
      <div class="dots" aria-hidden="true">
        @for (dot of dots(); track $index) {
          <span class="dot" [class.gone]="!dot"></span>
        }
      </div>
      <p class="number">{{ left() }}</p>
    </div>
  `,
  styles: `
    .countdown {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 50vh;
      text-align: center;
    }
    .label {
      font-size: 1.4rem;
    }
    .dots {
      display: flex;
      gap: 1.5rem;
      margin: 1.5rem 0;
    }
    .dot {
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: var(--ion-color-success);
      transition:
        opacity 0.3s,
        transform 0.3s;
    }
    .dot.gone {
      opacity: 0.12;
      transform: scale(0.6);
    }
    .number {
      font-size: 2.5rem;
      font-weight: 700;
      color: var(--ion-color-success);
    }
  `,
})
export class Countdown implements OnInit {
  readonly seconds = input(3);
  readonly done = output();

  protected readonly label = ES.runner.getReady;
  protected readonly left = signal(3);
  protected readonly dots = computed(() =>
    Array.from({ length: this.seconds() }, (_, i) => i < this.left()),
  );
  private readonly timers = new TestTimers(inject(DestroyRef));

  ngOnInit(): void {
    this.left.set(this.seconds());
    const tick = (): void => {
      if (this.left() <= 1) {
        this.left.set(0);
        this.done.emit();
        return;
      }
      this.left.update((n) => n - 1);
      this.timers.after(1000, tick);
    };
    this.timers.after(1000, tick);
  }
}

/** Bottom bar "TIEMPO RESTANTE DE TEST: m:ss" of the timed tests. */
@Component({
  selector: 'em-time-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar" role="timer" [attr.aria-label]="label + ': ' + text()">
      <span>{{ label }}:</span> <strong>{{ text() }}</strong>
    </div>
  `,
  styles: `
    .bar {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 10;
      padding: 0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom));
      background: var(--ion-color-primary);
      color: #fff;
      text-align: center;
      font-size: 1.2rem;
      letter-spacing: 0.03em;
    }
    strong {
      margin-left: 0.4rem;
      font-variant-numeric: tabular-nums;
      font-size: 1.35rem;
    }
  `,
})
export class TimeBar {
  readonly remainingSeconds = input.required<number>();
  protected readonly label = ES.runner.timeLeft;
  protected readonly text = computed(() => formatRemaining(this.remainingSeconds()));
}
