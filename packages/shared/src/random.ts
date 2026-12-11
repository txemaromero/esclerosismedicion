/**
 * Randomness for stimulus generation. Every generator receives an `Rng` so tests can use a seeded
 * one and get reproducible sequences. Stimuli are not secrets: `Math.random` is fine in production.
 */
export type Rng = () => number;

export const defaultRng: Rng = Math.random;

/** Small, fast seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max], both inclusive. */
export function randomInt(rng: Rng, min: number, max: number): number {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError(`Invalid integer range [${min}, ${max}]`);
  }
  return min + Math.floor(rng() * (max - min + 1));
}

/** Float in [min, max). */
export function randomFloat(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

/** One random element. Throws on an empty list. */
export function pickOne<T>(rng: Rng, items: readonly T[]): T {
  if (items.length === 0) {
    throw new RangeError('Cannot pick from an empty list');
  }
  return items[randomInt(rng, 0, items.length - 1)] as T;
}

/** Returns a shuffled copy (Fisher–Yates); the input is not modified. */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(rng, 0, i);
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

/** `count` distinct integers from [min, max], in random order. */
export function distinctInts(rng: Rng, min: number, max: number, count: number): number[] {
  const pool = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  if (count > pool.length) {
    throw new RangeError(`Cannot pick ${count} distinct values from [${min}, ${max}]`);
  }
  return shuffle(rng, pool).slice(0, count);
}
