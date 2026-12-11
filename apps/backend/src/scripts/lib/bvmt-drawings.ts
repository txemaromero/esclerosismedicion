/**
 * Synthetic BVMT-R images for the development seed: the reference grid with the six provisional
 * figures, composed as the frontend does (`tests/bvmt/bvmt-test.ts`), and a patient's drawings
 * that earn exactly the professional's correction. The figures copy the provisional SVGs of
 * `apps/frontend/public/assets/bvmt/real`; if the hospital replaces them, only these seed pictures
 * stop matching.
 */
import {
  BVMT_CONFIG,
  type BvmtCorrection,
  pickOne,
  type Rng,
  randomFloat,
  shuffle,
} from '@esclerosismedicion/shared';
import { encodeGreyscaleJpeg } from './jpeg.js';

type Point = readonly [number, number];

/** A figure in the 80 × 80 box of its SVG. */
interface Figure {
  readonly strokes: readonly { readonly points: readonly Point[]; readonly closed: boolean }[];
  /** Filled dots. */
  readonly dots: readonly { readonly centre: Point; readonly radius: number }[];
}

/** Same cell size as the frontend: 2 × 3 cells → 600 × 720 px. */
const CELL_WIDTH = 300;
const CELL_HEIGHT = 240;
const INK = 0x11;
/** #b0bec5, the cell border, in grey. */
const CELL_BORDER = 187;
/** The SVGs' stroke width (4 in 80 units) at the grid's 200 px. */
const FIGURE_LINE = 10;
const PENCIL_LINE = 3.5;
const JPEG_QUALITY = 85;

const open = (...points: Point[]) => ({ points, closed: false });
const closed = (...points: Point[]) => ({ points, closed: true });

/** Points of an arc of the circle (from and to in radians, y pointing down as in SVG). */
function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
  });
}

const ring = (cx: number, cy: number, r: number) => ({
  points: arc(cx, cy, r, 0, 2 * Math.PI, 48).slice(0, -1),
  closed: true,
});

const FIGURES: Readonly<Record<string, Figure>> = {
  'bvmt-01': { strokes: [ring(40, 40, 30), closed([40, 14], [63, 54], [17, 54])], dots: [] },
  'bvmt-02': {
    strokes: [
      closed([12, 12], [68, 12], [68, 68], [12, 68]),
      open([12, 68], [68, 12]),
      ring(24, 24, 6),
    ],
    dots: [],
  },
  'bvmt-03': {
    strokes: [closed([40, 8], [72, 40], [40, 72], [8, 40]), open([8, 40], [72, 40])],
    dots: [{ centre: [40, 25], radius: 4 }],
  },
  'bvmt-04': { strokes: [ring(30, 40, 20), ring(50, 40, 20)], dots: [] },
  'bvmt-05': {
    strokes: [
      open([40, 70], [40, 12]),
      open([24, 28], [40, 12], [56, 28]),
      open([28, 46], [52, 46]),
      open([28, 58], [52, 58]),
    ],
    dots: [],
  },
  'bvmt-06': {
    strokes: [
      closed([16, 72], ...arc(40, 40, 24, Math.PI, 2 * Math.PI, 24), [64, 72]),
      open([40, 16], [40, 72]),
    ],
    dots: [],
  },
};

/** What a patient may draw instead of a figure they do not remember. */
const INTRUSIONS: readonly Figure[] = [
  { strokes: [open([20, 20], [60, 60]), open([60, 20], [20, 60])], dots: [] },
  { strokes: [open([12, 50], [26, 30], [40, 50], [54, 30], [68, 50])], dots: [] },
];

function figureOf(id: string): Figure {
  const figure = FIGURES[id];
  if (!figure) throw new RangeError(`Unknown BVMT-R figure: ${id}`);
  return figure;
}

/** A greyscale picture on white. */
class Picture {
  readonly pixels: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8Array(width * height).fill(255);
  }

  /** An antialiased line with round ends; a darker pixel is never lightened. */
  line(a: Point, b: Point, width: number, shade: number): void {
    const half = width / 2;
    const [ax, ay] = a;
    const dx = b[0] - ax;
    const dy = b[1] - ay;
    const length2 = dx * dx + dy * dy;
    const minX = Math.max(0, Math.floor(Math.min(ax, b[0]) - half - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(Math.max(ax, b[0]) + half + 1));
    const minY = Math.max(0, Math.floor(Math.min(ay, b[1]) - half - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(ay, b[1]) + half + 1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5 - ax;
        const py = y + 0.5 - ay;
        const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / length2));
        const coverage = Math.min(1, half + 0.5 - Math.hypot(px - t * dx, py - t * dy));
        if (coverage <= 0) continue;
        const value = Math.round(255 - coverage * (255 - shade));
        const index = y * this.width + x;
        if (value < (this.pixels[index] ?? 255)) this.pixels[index] = value;
      }
    }
  }

  polyline(points: readonly Point[], isClosed: boolean, width: number, shade: number): void {
    const path = isClosed && points[0] ? [...points, points[0]] : points;
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1];
      const to = path[i];
      if (from && to) this.line(from, to, width, shade);
    }
  }

  disc(centre: Point, radius: number, shade: number): void {
    this.line(centre, centre, radius * 2, shade);
  }

  jpeg(): Buffer {
    return encodeGreyscaleJpeg(this.pixels, this.width, this.height, JPEG_QUALITY);
  }
}

function cellOrigin(index: number): Point {
  return [
    (index % BVMT_CONFIG.columns) * CELL_WIDTH,
    Math.floor(index / BVMT_CONFIG.columns) * CELL_HEIGHT,
  ];
}

/** White sheet with the outline of every cell, as the frontend composes both images. */
function sheet(): Picture {
  const picture = new Picture(CELL_WIDTH * BVMT_CONFIG.columns, CELL_HEIGHT * BVMT_CONFIG.rows);
  for (let i = 0; i < BVMT_CONFIG.figures; i++) {
    const [x, y] = cellOrigin(i);
    const [left, top, right, bottom] = [x + 1, y + 1, x + CELL_WIDTH - 1, y + CELL_HEIGHT - 1];
    picture.polyline(
      [
        [left, top],
        [right, top],
        [right, bottom],
        [left, bottom],
      ],
      true,
      2,
      CELL_BORDER,
    );
  }
  return picture;
}

/** Where a figure goes: figure units → pixels, and its scale for the dots. */
interface Placement {
  readonly map: (point: Point) => Point;
  readonly scale: number;
}

/** The figure centred in its cell at 200 px, exactly as shown to the patient. */
function exactPlacement(cell: number): Placement {
  const size = Math.min(CELL_WIDTH, CELL_HEIGHT) - 40;
  const scale = size / 80;
  const [x, y] = cellOrigin(cell);
  const left = x + (CELL_WIDTH - size) / 2;
  const top = y + (CELL_HEIGHT - size) / 2;
  return { map: ([px, py]) => [left + px * scale, top + py * scale], scale };
}

/** A freehand copy in the cell: a little smaller or bigger, off-centre, tilted and stretched. */
function freehandPlacement(cell: number, rng: Rng, distortion: number): Placement {
  const scale = randomFloat(rng, 150, 185) / 80;
  const scaleX = scale * (1 + randomFloat(rng, -distortion, distortion));
  const scaleY = scale * (1 + randomFloat(rng, -distortion, distortion));
  const angle = randomFloat(rng, -0.08, 0.08);
  const [x, y] = cellOrigin(cell);
  const cx = x + CELL_WIDTH / 2 + randomFloat(rng, -14, 14);
  const cy = y + CELL_HEIGHT / 2 + randomFloat(rng, -8, 8);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return {
    map: ([px, py]) => {
      const u = (px - 40) * scaleX;
      const v = (py - 40) * scaleY;
      return [cx + u * cos - v * sin, cy + u * sin + v * cos];
    },
    scale,
  };
}

/**
 * A hand-drawn version of a line: points every few pixels that drift smoothly from the ideal
 * path, so a closed outline does not quite meet its start.
 */
function freehand(points: readonly Point[], isClosed: boolean, rng: Rng): Point[] {
  const path = isClosed && points[0] ? [...points, points[0]] : points;
  const amplitude = randomFloat(rng, 0.8, 2);
  const [slow, fast] = [randomFloat(rng, 0.02, 0.05), randomFloat(rng, 0.07, 0.12)];
  const phases = Array.from({ length: 4 }, () => randomFloat(rng, 0, 2 * Math.PI));
  const [p0 = 0, p1 = 0, p2 = 0, p3 = 0] = phases;
  const drift = (d: number, a: number, b: number) =>
    amplitude * (Math.sin(slow * d + a) + 0.5 * Math.sin(fast * d + b));
  const result: Point[] = [];
  let travelled = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1] ?? [0, 0];
    const [bx, by] = path[i] ?? [0, 0];
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(length / 4));
    for (let s = i === 1 ? 0 : 1; s <= steps; s++) {
      const t = s / steps;
      const d = travelled + t * length;
      result.push([ax + t * (bx - ax) + drift(d, p0, p1), ay + t * (by - ay) + drift(d, p2, p3)]);
    }
    travelled += length;
  }
  return result;
}

/**
 * Draws `figure` by hand; `withoutOnePart` leaves out one of its parts, never the first (its main
 * outline), so that it still looks like the figure (a similar one).
 */
function drawFreehand(
  picture: Picture,
  figure: Figure,
  placement: Placement,
  rng: Rng,
  withoutOnePart = false,
): void {
  const parts = figure.strokes.length + figure.dots.length;
  const missing = withoutOnePart && parts > 1 ? 1 + Math.floor(rng() * (parts - 1)) : -1;
  for (const [i, stroke] of figure.strokes.entries()) {
    if (i === missing) continue;
    const points = freehand(stroke.points.map(placement.map), stroke.closed, rng);
    picture.polyline(points, false, PENCIL_LINE, INK);
  }
  for (const [i, dot] of figure.dots.entries()) {
    if (figure.strokes.length + i === missing) continue;
    picture.disc(placement.map(dot.centre), dot.radius * placement.scale, INK);
  }
}

export interface BvmtSeedImages {
  /** JPEG of the figures in their cells (`grid_image`). */
  grid: Buffer;
  /** JPEG of the patient's drawings (`result_image`). */
  drawing: Buffer;
}

/**
 * The BVMT-R images of a synthetic test: the figures of `figureIds` in grid order (row by row)
 * and some drawings that earn exactly `correction`. Correct figures are copied well in their
 * cell; badly placed ones are good copies of a figure from another cell; similar ones lack a
 * part; errors are left blank or hold a shape that is not in the test.
 */
export function bvmtSeedImages(
  figureIds: readonly string[],
  correction: BvmtCorrection,
  rng: Rng,
): BvmtSeedImages {
  const figures = figureIds.map(figureOf);
  const grid = sheet();
  for (const [cell, figure] of figures.entries()) {
    const placement = exactPlacement(cell);
    for (const stroke of figure.strokes) {
      grid.polyline(stroke.points.map(placement.map), stroke.closed, FIGURE_LINE, INK);
    }
    for (const dot of figure.dots) {
      grid.disc(placement.map(dot.centre), dot.radius * placement.scale, INK);
    }
  }

  const drawing = sheet();
  const cells = shuffle(
    rng,
    figures.map((_, i) => i),
  );
  const correct = cells.splice(0, correction.correct);
  const badPlaced = cells.splice(0, correction.correct_badPlaced);
  const similar = cells.splice(0, correction.similar_correctPlaced);
  const errors = cells;
  const figureIn = (cell: number): Figure => figures[cell] ?? figureOf('');

  for (const cell of correct) {
    drawFreehand(drawing, figureIn(cell), freehandPlacement(cell, rng, 0.06), rng);
  }
  for (const [i, cell] of badPlaced.entries()) {
    // The figures of these cells move round one place; a single one comes from another cell.
    const others = errors.length > 0 ? errors : figures.map((_, c) => c).filter((c) => c !== cell);
    const source =
      badPlaced.length > 1 ? (badPlaced[(i + 1) % badPlaced.length] ?? cell) : pickOne(rng, others);
    drawFreehand(drawing, figureIn(source), freehandPlacement(cell, rng, 0.06), rng);
  }
  for (const cell of similar) {
    drawFreehand(drawing, figureIn(cell), freehandPlacement(cell, rng, 0.2), rng, true);
  }
  for (const cell of errors) {
    if (rng() < 0.5) {
      drawFreehand(drawing, pickOne(rng, INTRUSIONS), freehandPlacement(cell, rng, 0.1), rng);
    }
  }
  return { grid: grid.jpeg(), drawing: drawing.jpeg() };
}
