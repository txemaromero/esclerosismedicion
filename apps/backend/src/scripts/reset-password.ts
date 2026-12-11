/**
 * Technical support: gives a professional who forgot the password, and cannot use the reset by
 * email, a temporary one, after confirming who is asking (D-087; docs/DESPLIEGUE.md). Their
 * sessions end and they choose their own password at the next login; the second factor stays.
 * Patients ask their professional instead, who resets their credentials in the app.
 * Usage: npm run reset-password -w @esclerosismedicion/backend -- --username <usuario>
 */
import { AuditLog } from '../models/system.model.js';
import { passwordChangedMessage } from '../services/mail-messages.js';
import { createMailer, mailErrorSummary } from '../services/mailer.js';
import { PasswordService } from '../services/password.service.js';
import { resetProfessionalPassword } from '../services/people.service.js';
import { TokenService } from '../services/token.service.js';
import { flagValue, print, runScript } from './cli.js';

await runScript(async ({ env, logger }) => {
  const username = flagValue(process.argv, '--username');
  if (!username) throw new Error('Indica el profesional: -- --username <usuario>');
  const reset = await resetProfessionalPassword(
    username,
    new PasswordService(env.BCRYPT_COST),
    new TokenService(env),
  );
  if (!reset) throw new Error(`No hay ningún profesional con el usuario "${username}".`);
  await AuditLog.create({
    actorType: 'system',
    actorRecordId: null,
    action: 'password_reset',
    targetType: 'professional',
    targetRecordId: reset.recordId,
    at: new Date(),
    ip: null,
  });
  const mailer = createMailer(env);
  if (mailer && reset.email) {
    await mailer
      .send(passwordChangedMessage(reset.email, 'professional', reset.username))
      .catch((error: unknown) => {
        logger.warn({ err: mailErrorSummary(error) }, 'Password change notice not sent');
      });
  }
  print(`Contraseña temporal de ${reset.username} (ID ${String(reset.recordId)}):`);
  print();
  print(`    ${reset.password}`);
  print();
  print(
    'Dásela por un canal de confianza. Se han cerrado sus sesiones; al entrar tendrá que ' +
      'elegir una contraseña nueva. Su verificación en dos pasos no cambia.',
  );
});
