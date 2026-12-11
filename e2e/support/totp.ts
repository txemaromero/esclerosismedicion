/**
 * Codes of the authenticator app for the E2E accounts (RFC 6238: HMAC-SHA1, 6 digits, 30 s).
 * Written independently of the backend on purpose: the suite checks the server against the
 * standard, not against its own code.
 */
import { createHmac } from 'node:crypto';

const PERIOD_MS = 30_000;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32ToBytes(text: string): Buffer {
  let bits = '';
  for (const char of text.replace(/[\s=]/g, '').toUpperCase()) {
    const value = BASE32.indexOf(char);
    if (value === -1) throw new Error(`Invalid base32: ${text}`);
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => parseInt(byte, 2)));
}

export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32ToBytes(secret)).update(counter).digest();
  const offset = (hmac.at(-1) ?? 0) & 0x0f;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const currentStep = (): number => Math.floor(Date.now() / PERIOD_MS);

/** Last period used for each secret: the server never accepts a code twice. */
const lastUsed = new Map<string, number>();

/** Marks every code up to now as used (after the server rejected one as already used). */
export function skipUsedCodes(secret: string): void {
  lastUsed.set(secret, Math.max(lastUsed.get(secret) ?? -1, currentStep() + 1));
}

/**
 * A code the server has not seen: the current period's, else the next one (the server accepts
 * one period of drift), else it waits for the next period.
 */
export async function freshTotp(secret: string): Promise<string> {
  for (;;) {
    const now = currentStep();
    const step = Math.max(now, (lastUsed.get(secret) ?? -1) + 1);
    if (step <= now + 1) {
      lastUsed.set(secret, step);
      return totpAt(secret, step);
    }
    await new Promise((resolve) => setTimeout(resolve, PERIOD_MS - (Date.now() % PERIOD_MS) + 50));
  }
}
