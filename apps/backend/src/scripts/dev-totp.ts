/**
 * Development only: the current second-factor codes of the fictitious seed professionals, so
 * that logging in does not need an authenticator app (D-083). Their secrets are public.
 * Usage: npm run dev:totp
 */
import { MFA_CONFIG } from '@esclerosismedicion/shared';
import { base32Decode, timeStep, totpCode } from '../services/totp.js';
import { print } from './cli.js';
import { SEED_TOTP_SECRETS } from './lib/seed.js';

const now = Date.now();
const secondsLeft = MFA_CONFIG.periodSeconds - (Math.floor(now / 1000) % MFA_CONFIG.periodSeconds);
print(`Códigos del segundo factor (cuentas ficticias del seed), válidos ${String(secondsLeft)} s:`);
for (const [username, secret] of Object.entries(SEED_TOTP_SECRETS)) {
  print(`  ${username}: ${totpCode(base32Decode(secret), timeStep(now))}`);
}
