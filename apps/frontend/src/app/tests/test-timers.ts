import { type DestroyRef } from '@angular/core';

/**
 * setTimeout/setInterval bookkeeping for a test: everything is cleared when the component is
 * destroyed (leaving the test), so nothing keeps running in the background.
 */
export class TestTimers {
  private readonly timeouts = new Set<ReturnType<typeof setTimeout>>();
  private readonly intervals = new Set<ReturnType<typeof setInterval>>();

  constructor(destroyRef?: DestroyRef) {
    destroyRef?.onDestroy(() => {
      this.clearAll();
    });
  }

  after(ms: number, callback: () => void): ReturnType<typeof setTimeout> {
    const handle = setTimeout(
      () => {
        this.timeouts.delete(handle);
        callback();
      },
      Math.max(0, ms),
    );
    this.timeouts.add(handle);
    return handle;
  }

  every(ms: number, callback: () => void): ReturnType<typeof setInterval> {
    const handle = setInterval(callback, ms);
    this.intervals.add(handle);
    return handle;
  }

  cancel(handle: ReturnType<typeof setTimeout> | undefined): void {
    if (handle === undefined) return;
    clearTimeout(handle);
    clearInterval(handle);
    this.timeouts.delete(handle);
    this.intervals.delete(handle);
  }

  clearAll(): void {
    for (const handle of this.timeouts) clearTimeout(handle);
    for (const handle of this.intervals) clearInterval(handle);
    this.timeouts.clear();
    this.intervals.clear();
  }
}

/** Milliseconds since an arbitrary origin; monotonic (unaffected by clock changes). */
export const now = (): number => performance.now();
