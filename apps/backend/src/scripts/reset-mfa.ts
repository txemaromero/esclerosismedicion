/**
 * Technical support: removes the second factor of a professional who lost both the phone and the
 * recovery codes, after confirming who is asking; or, with --all, of every professional (after
 * changing a leaked MFA_ENCRYPTION_KEY). Their sessions are closed and they set up the second
 * factor again at the next login (D-080, D-081; docs/DESPLIEGUE.md).
 * Usage: npm run reset-mfa -w @esclerosismedicion/backend -- --username <usuario> | --all
 */
import { AuditLog } from '../models/system.model.js';
import { MfaService } from '../services/mfa.service.js';
import { TokenService } from '../services/token.service.js';
import { flagValue, hasFlag, print, runScript } from './cli.js';

await runScript(async ({ env }) => {
  const username = flagValue(process.argv, '--username');
  const all = hasFlag(process.argv, '--all');
  if (Boolean(username) === all) {
    throw new Error('Indica un profesional (-- --username <usuario>) o todos (-- --all).');
  }
  const mfa = new MfaService(env);
  let recordIds: number[];
  if (username) {
    const recordId = await mfa.reset(username);
    if (recordId === null)
      throw new Error(`No hay ningún profesional con el usuario "${username}".`);
    recordIds = [recordId];
  } else {
    recordIds = await mfa.resetAll();
  }
  const tokens = new TokenService(env);
  for (const recordId of recordIds) {
    await tokens.revokeAllSessions('professional', recordId);
    await AuditLog.create({
      actorType: 'system',
      actorRecordId: null,
      action: 'mfa_reset',
      targetType: 'professional',
      targetRecordId: recordId,
      at: new Date(),
      ip: null,
    });
  }
  print(
    `Segundo factor eliminado para ${String(recordIds.length)} profesional(es) ` +
      `(ID ${recordIds.join(', ') || '—'}). Se han cerrado sus sesiones; lo configurarán de ` +
      'nuevo en su próximo acceso.',
  );
});
