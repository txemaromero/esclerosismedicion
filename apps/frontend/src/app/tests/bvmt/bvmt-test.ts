import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  type OnInit,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import {
  BVMT_CONFIG,
  defaultRng,
  generateBvmtLayout,
  type JpegImage,
  REAL_STIMULI,
  type Rng,
  type TestMode,
} from '@esclerosismedicion/shared';
import { addIcons } from 'ionicons';
import { brushOutline, trashOutline } from 'ionicons/icons';
import { UiService } from '../../core/ui/ui.service';
import { ES } from '../../i18n/es';
import { type StimulusAsset } from '../test-assets.service';
import { type TestOutcome } from '../test-outcome';
import { TestTimers } from '../test-timers';

type Tool = 'pencil' | 'eraser';

/** Size of one cell in the composed JPEGs: 2 × 3 cells → 600 × 720 px (≤ 900 px wide). */
const CELL_WIDTH = 300;
const CELL_HEIGHT = 240;
const PENCIL_WIDTH = 4;
const ERASER_RADIUS = 14;

/**
 * Brief Visuospatial Memory Test-Revised (original design, figure 26): memorise six figures
 * for 10 s, then draw them in place. Corrected manually by the professional.
 */
@Component({
  selector: 'em-bvmt-test',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton, IonIcon],
  templateUrl: './bvmt-test.html',
  styleUrl: './bvmt-test.scss',
})
export class BvmtTest implements OnInit {
  readonly mode = input.required<TestMode>();
  /** The 6 figures of the mode's set, from the manifest. */
  readonly figures = input.required<StimulusAsset[]>();
  readonly rng = input<Rng>(defaultRng);
  readonly completed = output<TestOutcome<'bvmt'>>();

  protected readonly t = ES.bvmt;
  protected readonly phase = signal<'memorize' | 'draw' | 'sending'>('memorize');
  protected readonly secondsLeft = signal<number>(BVMT_CONFIG.memorizeSeconds);
  protected readonly tool = signal<Tool>('pencil');
  /** Figure files in grid order (row by row). */
  protected readonly cells = signal<StimulusAsset[]>([]);

  private readonly canvases = viewChildren<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly ui = inject(UiService);
  private readonly injector = inject(Injector);
  private readonly timers = new TestTimers(inject(DestroyRef));
  private drawing: { pointerId: number; x: number; y: number } | null = null;

  constructor() {
    addIcons({ brushOutline, trashOutline });
  }

  ngOnInit(): void {
    // Real test: the stimuli of the server's seed (D-085); a trial makes up its own.
    const ids = this.figures().map((figure) => figure.id);
    const order =
      this.mode() === 'real'
        ? REAL_STIMULI.bvmt(this.rng(), ids)
        : generateBvmtLayout(this.rng(), ids);
    const byId = new Map(this.figures().map((figure) => [figure.id, figure]));
    this.cells.set(order.map((id) => byId.get(id) ?? { id, file: '' }));
    const tick = (): void => {
      const left = this.secondsLeft() - 1;
      if (left <= 0) {
        this.startDrawing();
        return;
      }
      this.secondsLeft.set(left);
      this.timers.after(1000, tick);
    };
    this.timers.after(1000, tick);
  }

  private startDrawing(): void {
    this.phase.set('draw');
    afterNextRender(
      () => {
        for (const ref of this.canvases()) this.setUpCanvas(ref.nativeElement);
      },
      { injector: this.injector },
    );
  }

  /** Crisp lines on high-density screens: back the canvas with devicePixelRatio pixels. */
  private setUpCanvas(canvas: HTMLCanvasElement): void {
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
  }

  protected selectTool(tool: Tool): void {
    this.tool.set(tool);
  }

  protected clearAll(): void {
    for (const ref of this.canvases()) this.setUpCanvas(ref.nativeElement);
  }

  private position(event: PointerEvent, canvas: HTMLCanvasElement): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  protected onPointerDown(event: PointerEvent, canvas: HTMLCanvasElement): void {
    if (this.phase() !== 'draw') return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const { x, y } = this.position(event, canvas);
    this.drawing = { pointerId: event.pointerId, x, y };
    this.paint(canvas, x, y, x, y);
  }

  protected onPointerMove(event: PointerEvent, canvas: HTMLCanvasElement): void {
    if (this.drawing?.pointerId !== event.pointerId) return;
    event.preventDefault();
    const { x, y } = this.position(event, canvas);
    this.paint(canvas, this.drawing.x, this.drawing.y, x, y);
    this.drawing = { pointerId: event.pointerId, x, y };
  }

  protected onPointerUp(event: PointerEvent): void {
    if (this.drawing?.pointerId === event.pointerId) this.drawing = null;
  }

  private paint(canvas: HTMLCanvasElement, x1: number, y1: number, x2: number, y2: number): void {
    const context = canvas.getContext('2d');
    if (!context) return;
    if (this.tool() === 'pencil') {
      context.strokeStyle = '#111111';
      context.lineWidth = PENCIL_WIDTH;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
      return;
    }
    // The eraser paints white in a small area around the pointer.
    context.strokeStyle = '#ffffff';
    context.lineWidth = ERASER_RADIUS * 2;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  protected async send(): Promise<void> {
    const confirmed = await this.ui.confirm({
      header: this.t.confirmTitle,
      message: this.mode() === 'real' ? this.t.confirmReal : this.t.confirmTrial,
      confirmText: ES.common.continue,
      cancelText: this.t.keepDrawing,
    });
    if (!confirmed) return;
    this.phase.set('sending');
    const grid = await this.composeFigures();
    const drawing = this.composeDrawings();
    const toJpeg = (dataUrl: string): JpegImage => ({
      contentType: 'image/jpeg',
      data: dataUrl.slice(dataUrl.indexOf(',') + 1),
    });
    this.completed.emit({
      type: 'bvmt',
      mode: this.mode(),
      submission:
        this.mode() === 'real'
          ? {
              figureIds: this.cells().map((cell) => cell.id),
              grid_image: toJpeg(grid),
              result_image: toJpeg(drawing),
            }
          : null,
      local: { score: null, maxScore: BVMT_CONFIG.maxScore, pending: true },
      images: { grid, drawing },
    });
  }

  private sheet(): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D | null } {
    const canvas = document.createElement('canvas');
    canvas.width = CELL_WIDTH * BVMT_CONFIG.columns;
    canvas.height = CELL_HEIGHT * BVMT_CONFIG.rows;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.strokeStyle = '#b0bec5';
      context.lineWidth = 2;
      for (let i = 0; i < BVMT_CONFIG.figures; i++) {
        const { x, y } = cellOrigin(i);
        context.strokeRect(x + 1, y + 1, CELL_WIDTH - 2, CELL_HEIGHT - 2);
      }
    }
    return { canvas, context };
  }

  /** JPEG of the reference grid (`grid_image`). */
  private async composeFigures(): Promise<string> {
    const { canvas, context } = this.sheet();
    const size = Math.min(CELL_WIDTH, CELL_HEIGHT) - 40;
    for (const [i, cell] of this.cells().entries()) {
      const image = new Image();
      image.src = cell.file;
      try {
        await image.decode();
        const { x, y } = cellOrigin(i);
        context?.drawImage(
          image,
          x + (CELL_WIDTH - size) / 2,
          y + (CELL_HEIGHT - size) / 2,
          size,
          size,
        );
      } catch {
        // A missing figure leaves its cell empty; the professional still sees the layout.
      }
    }
    return encode(canvas);
  }

  /** JPEG of the six drawings in their positions (`result_image`). */
  private composeDrawings(): string {
    const { canvas, context } = this.sheet();
    for (const [i, ref] of this.canvases().entries()) {
      const source = ref.nativeElement;
      if (!source.width || !source.height) continue;
      const scale = Math.min((CELL_WIDTH - 8) / source.width, (CELL_HEIGHT - 8) / source.height);
      const width = source.width * scale;
      const height = source.height * scale;
      const { x, y } = cellOrigin(i);
      context?.drawImage(
        source,
        x + (CELL_WIDTH - width) / 2,
        y + (CELL_HEIGHT - height) / 2,
        width,
        height,
      );
    }
    return encode(canvas);
  }
}

function cellOrigin(index: number): { x: number; y: number } {
  return {
    x: (index % BVMT_CONFIG.columns) * CELL_WIDTH,
    y: Math.floor(index / BVMT_CONFIG.columns) * CELL_HEIGHT,
  };
}

/** JPEG data URL within the size limit accepted by the server. */
function encode(canvas: HTMLCanvasElement): string {
  let quality: number = BVMT_CONFIG.image.jpegQuality;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > BVMT_CONFIG.image.maxBase64Length && quality > 0.3) {
    quality -= 0.15;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}
