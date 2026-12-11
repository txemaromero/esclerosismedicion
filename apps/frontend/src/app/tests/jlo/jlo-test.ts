import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import {
  defaultRng,
  generateJloItems,
  JLO_CONFIG,
  REAL_STIMULI,
  type JloAnswer,
  type JloItem,
  jloLineAngleDeg,
  type LinePair,
  type Rng,
  scoreJlo,
  shuffle,
  type TestMode,
} from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';
import { type TestOutcome } from '../test-outcome';

const CX = 200;
const CY = 215;
const RADIUS = 175;
const LINES = Array.from({ length: JLO_CONFIG.lines }, (_, i) => i + 1);

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** End point of a fan line at distance `r` from the centre. */
function point(line: number, r: number): { x: number; y: number } {
  const angle = rad(jloLineAngleDeg(line));
  return { x: CX + r * Math.cos(angle), y: CY - r * Math.sin(angle) };
}

/**
 * Judgment of Line Orientation (original design, figure 28): find the two fan lines with the
 * same orientation as the red fragments. 30 items (trial: 2); score = lines identified (max 60).
 */
@Component({
  selector: 'em-jlo-test',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton],
  templateUrl: './jlo-test.html',
  styleUrl: './jlo-test.scss',
})
export class JloTest implements OnInit {
  readonly mode = input.required<TestMode>();
  /** Injectable randomness (tests use a seeded generator). */
  readonly rng = input<Rng>(defaultRng);
  readonly completed = output<TestOutcome<'jlo'>>();

  protected readonly t = ES.jlo;
  protected readonly lines = LINES;
  protected readonly items = signal<JloItem[]>([]);
  protected readonly index = signal(0);
  protected readonly selected = signal<number[]>([]);
  protected readonly warning = signal(false);
  /** Fragments shown above, in random left/right order so their position gives no hint. */
  protected readonly fragments = signal<Segment[]>([]);
  protected readonly counter = computed(() =>
    this.t.counter(this.index() + 1, this.items().length),
  );
  private readonly answers: JloAnswer[] = [];

  ngOnInit(): void {
    // Real test: the stimuli of the server's seed (D-085); a trial makes up its own.
    this.items.set(
      this.mode() === 'real'
        ? REAL_STIMULI.jlo(this.rng(), [])
        : generateJloItems(this.rng(), JLO_CONFIG.trial.items),
    );
    this.showItem(0);
  }

  protected lineSegment(line: number): Segment {
    const end = point(line, RADIUS);
    return { x1: CX, y1: CY, x2: end.x, y2: end.y };
  }

  protected labelPosition(line: number): { x: number; y: number } {
    return point(line, RADIUS + 16);
  }

  protected isSelected(line: number): boolean {
    return this.selected().includes(line);
  }

  protected toggle(line: number): void {
    this.warning.set(false);
    this.selected.update((current) =>
      current.includes(line) ? current.filter((l) => l !== line) : [...current, line],
    );
  }

  protected onKey(event: KeyboardEvent, line: number): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.toggle(line);
    }
  }

  protected continue(): void {
    const selected = this.selected();
    const item = this.items()[this.index()];
    if (!item) return;
    if (selected.length !== JLO_CONFIG.linesPerItem) {
      this.warning.set(true);
      return;
    }
    const sorted = [...selected].sort((a, b) => a - b) as LinePair;
    this.answers.push({ correctLines: item.correctLines, selectedLines: sorted });
    if (this.index() + 1 < this.items().length) {
      this.showItem(this.index() + 1);
    } else {
      this.finish();
    }
  }

  private showItem(index: number): void {
    const item = this.items()[index];
    if (!item) return;
    this.index.set(index);
    this.selected.set([]);
    this.warning.set(false);
    const boxes = shuffle(this.rng(), [110, 290]);
    this.fragments.set(
      item.fragments.map((fragment, i) => {
        // Fragment drawn in its own box (centred), keeping the line's orientation.
        const angle = rad(jloLineAngleDeg(fragment.line));
        const half = (fragment.length * RADIUS) / 2;
        const cx = boxes[i] ?? 200;
        const cy = 80;
        return {
          x1: cx - half * Math.cos(angle),
          y1: cy + half * Math.sin(angle),
          x2: cx + half * Math.cos(angle),
          y2: cy - half * Math.sin(angle),
        };
      }),
    );
  }

  private finish(): void {
    const score = scoreJlo(this.answers);
    const maxScore = this.answers.length * JLO_CONFIG.linesPerItem;
    this.completed.emit({
      type: 'jlo',
      mode: this.mode(),
      submission: this.mode() === 'real' ? { items: [...this.answers] } : null,
      local: { score: score.result, maxScore, pending: false },
    });
  }
}
