import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import {
  defaultRng,
  generateSdmtItems,
  generateSdmtKey,
  REAL_STIMULI,
  type Rng,
  scoreSdmt,
  SDMT_CONFIG,
  type SymbolNumberPair,
  type TestMode,
} from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { type StimulusAsset } from '../test-assets.service';
import { type TestOutcome } from '../test-outcome';
import { now, TestTimers } from '../test-timers';
import { TimeBar } from '../ui/test-widgets';

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Symbol Digit Modalities Test (original design, figure 20). Cells are filled strictly in
 * order; the last filled cell can be corrected until the next one is filled.
 */
@Component({
  selector: 'em-sdmt-test',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeBar],
  templateUrl: './sdmt-test.html',
  styleUrl: './sdmt-test.scss',
})
export class SdmtTest implements OnInit {
  readonly mode = input.required<TestMode>();
  /** The 9 symbols of the mode's set, from the manifest. */
  readonly symbols = input.required<StimulusAsset[]>();
  readonly rng = input<Rng>(defaultRng);
  readonly completed = output<TestOutcome<'sdmt'>>();

  protected readonly t = ES.sdmt;
  protected readonly digits = DIGITS;
  protected readonly key = signal<SymbolNumberPair[]>([]);
  protected readonly items = signal<string[]>([]);
  protected readonly values = signal<(number | null)[]>([]);
  protected readonly activeCell = signal<number | null>(null);
  protected readonly remaining = signal<number>(SDMT_CONFIG.real.durationSeconds);
  protected readonly rows = computed(() => {
    const columns = SDMT_CONFIG.columns;
    return Array.from({ length: Math.ceil(this.items().length / columns) }, (_, r) =>
      Array.from({ length: columns }, (_, c) => r * columns + c).filter(
        (i) => i < this.items().length,
      ),
    );
  });
  /** First empty cell: the only one that can be started. */
  protected readonly nextIndex = computed(() => {
    const index = this.values().indexOf(null);
    return index === -1 ? this.values().length : index;
  });

  private files = new Map<string, string>();
  private readonly elapsed: number[] = [];
  private startedAt = 0;
  private finished = false;
  private readonly timers = new TestTimers(inject(DestroyRef));

  ngOnInit(): void {
    const ids = this.symbols().map((symbol) => symbol.id);
    this.files = new Map(this.symbols().map((symbol) => [symbol.id, symbol.file]));
    const config = SDMT_CONFIG[this.mode()];
    // Real test: the stimuli of the server's seed (D-085); a trial makes up its own.
    if (this.mode() === 'real') {
      const { key, items } = REAL_STIMULI.sdmt(this.rng(), ids);
      this.key.set(key);
      this.items.set(items);
    } else {
      this.key.set(generateSdmtKey(this.rng(), ids));
      this.items.set(generateSdmtItems(this.rng(), ids, config.items));
    }
    this.values.set(Array<number | null>(config.items).fill(null));
    this.remaining.set(config.durationSeconds);
    this.startedAt = now();
    this.timers.every(250, () => {
      const left = config.durationSeconds - (now() - this.startedAt) / 1000;
      this.remaining.set(Math.max(0, left));
      if (left <= 0) this.finish();
    });
  }

  protected file(symbol: string): string {
    return this.files.get(symbol) ?? '';
  }

  /** The next empty cell, or the last filled one while the next is still empty. */
  protected canOpen(index: number): boolean {
    const next = this.nextIndex();
    return !this.finished && (index === next || index === next - 1) && index < this.values().length;
  }

  protected cellLabel(index: number): string {
    const value = this.values()[index];
    return `${this.t.cell(index + 1)}: ${value ?? this.t.emptyCell}`;
  }

  protected open(index: number): void {
    if (this.canOpen(index)) this.activeCell.set(index);
  }

  protected close(): void {
    this.activeCell.set(null);
  }

  protected choose(digit: number): void {
    const index = this.activeCell();
    if (index === null || this.finished) return;
    this.values.update((values) => values.map((value, i) => (i === index ? digit : value)));
    this.elapsed[index] = now() - this.startedAt;
    this.activeCell.set(null);
    if (this.nextIndex() >= this.values().length) this.finish();
  }

  /** Physical keyboard: digits while the keypad is open, Escape closes it. */
  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (this.activeCell() === null) return;
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      this.choose(Number(event.key));
    } else if (event.key === 'Escape') {
      this.close();
    }
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.timers.clearAll();
    this.activeCell.set(null);
    const config = SDMT_CONFIG[this.mode()];
    const values = this.values();
    const count = this.nextIndex();
    const answers = values.slice(0, count).map((value, i) => ({
      value: value ?? 0,
      elapsedMs: Math.min(Math.round(this.elapsed[i] ?? 0), config.durationSeconds * 1000),
    }));
    const raw = { symbolNumberMap: this.key(), items: this.items(), answers };
    const score = scoreSdmt(raw);
    this.completed.emit({
      type: 'sdmt',
      mode: this.mode(),
      submission: this.mode() === 'real' ? raw : null,
      local: { score: score.total_result, maxScore: config.items, pending: false },
    });
  }
}
