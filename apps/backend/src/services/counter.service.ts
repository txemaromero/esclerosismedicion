import { type TestType } from '@esclerosismedicion/shared';
import { Counter } from '../models/system.model.js';

export const COUNTERS = {
  patient: 'patient',
  professional: 'professional',
  test: (type: TestType, recordId: number) => `${type}:${recordId}`,
} as const;

export function isDuplicateKeyError(error: unknown): error is { code: 11000; keyPattern?: object } {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

/**
 * Next value of a sequence, atomically (findOneAndUpdate + $inc). Two concurrent upserts of a
 * brand-new counter can collide on `_id`; the loser simply retries.
 */
export async function nextSequence(name: string): Promise<number> {
  for (let attempt = 1; ; attempt++) {
    try {
      const counter = await Counter.findOneAndUpdate(
        { _id: name },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after', lean: true },
      );
      if (!counter) throw new Error(`Counter ${name} was not returned`);
      return counter.seq;
    } catch (error) {
      if (attempt < 5 && isDuplicateKeyError(error)) continue;
      throw error;
    }
  }
}

/** Raises a counter to at least `value` (used when importing legacy data). */
export async function ensureSequenceAtLeast(name: string, value: number): Promise<void> {
  await Counter.updateOne({ _id: name }, { $max: { seq: value } }, { upsert: true });
}
