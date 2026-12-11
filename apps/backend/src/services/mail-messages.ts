/**
 * Texts of the emails (D-087), in Spanish like the interface. They never name the application,
 * the illness or the hospital service, and carry no names or clinical data: a mailbox may be
 * shared. The sender (MAIL_FROM) and the address of the links are the hospital's choice.
 */
import { PASSWORD_RESET_CONFIG, type UserType } from '@esclerosismedicion/shared';
import { type MailMessage } from './mailer.js';

export interface ResetLink {
  username: string;
  url: string;
}

const FOOTER = 'Este mensaje se ha enviado automáticamente. No respondas a él.';

/** The username and a reset link of each account with this email in its record. */
export function resetLinksMessage(to: string, links: readonly ResetLink[]): MailMessage {
  const accounts = links.length === 1 ? 'la cuenta asociada' : 'las cuentas asociadas';
  return {
    to,
    subject: 'Recuperar el acceso a tu cuenta',
    text: [
      'Hola:',
      `Hemos recibido una petición para recuperar el acceso a ${accounts} a este correo.`,
      ...links.map(
        ({ username, url }) =>
          `Usuario: ${username}\nPara elegir una contraseña nueva, abre este enlace:\n${url}`,
      ),
      `Cada enlace sirve una sola vez y caduca en ${String(PASSWORD_RESET_CONFIG.linkTtlMinutes)} ` +
        'minutos. Si caduca, vuelve a pedirlo desde la pantalla de acceso.',
      'Si no lo has pedido tú, ignora este mensaje: tu contraseña no cambia.',
      FOOTER,
    ].join('\n\n'),
  };
}

/** Notice after any change of the password (ASVS: users are told of credential changes). */
export function passwordChangedMessage(
  to: string,
  userType: UserType,
  username: string,
): MailMessage {
  const help =
    userType === 'patient'
      ? 'Si has sido tú, o te la ha cambiado tu profesional sanitario, no tienes que hacer nada. ' +
        'Si no, avísale cuanto antes para que restablezca tus credenciales.'
      : 'Si has sido tú, o el soporte técnico a petición tuya, no tienes que hacer nada. Si no, ' +
        'avisa cuanto antes al soporte técnico para que restablezca tus credenciales.';
  return {
    to,
    subject: 'Se ha cambiado tu contraseña',
    text: [
      'Hola:',
      `Se ha cambiado la contraseña de tu cuenta con el usuario «${username}».`,
      help,
      FOOTER,
    ].join('\n\n'),
  };
}

/** A test the patient took is due again (D-090). Says nothing about which tests. */
export function testsDueMessage(to: string, username: string, loginUrl: string): MailMessage {
  return {
    to,
    subject: 'Ya puedes volver a hacer tus tests',
    text: [
      'Hola:',
      `Ya puedes volver a hacer los tests de tu cuenta con el usuario «${username}». Entra ` +
        'cuando te venga bien:',
      loginUrl,
      'Si ya los has hecho, no tienes que hacer nada.',
      'Si no quieres recibir estos avisos, desactívalos en «Mi perfil» o díselo a tu profesional ' +
        'sanitario.',
      FOOTER,
    ].join('\n\n'),
  };
}
