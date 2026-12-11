/** `mm:ss` with both parts zero-padded, as stored in the `times` arrays. Seconds are truncated. */
export function formatMmSs(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Parses `mm:ss` (or `m:ss`) back to seconds. Throws on malformed input. */
export function parseMmSs(value: string): number {
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(value);
  if (!match) {
    throw new RangeError(`Invalid mm:ss value: ${value}`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * `m:ss` for the "TIEMPO RESTANTE DE TEST" bar. Rounds up so the bar shows 0:00 only when the
 * time is really over.
 */
export function formatRemaining(remainingSeconds: number): string {
  const whole = Math.max(0, Math.ceil(remainingSeconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
