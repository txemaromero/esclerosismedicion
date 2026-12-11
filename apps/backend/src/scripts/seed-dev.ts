/**
 * Fills a development database with synthetic, clearly fictitious data.
 * Usage: npm run seed:dev -w @esclerosismedicion/backend [-- --reset]
 */
import mongoose from 'mongoose';
import { MfaService } from '../services/mfa.service.js';
import { PasswordService } from '../services/password.service.js';
import { hasFlag, print, runScript } from './cli.js';
import { SEED_PASSWORDS, SEED_TOTP_SECRETS, seedDevData } from './lib/seed.js';

await runScript(async ({ env }) => {
  if (env.NODE_ENV === 'production') {
    throw new Error('seed-dev no se puede ejecutar con NODE_ENV=production.');
  }
  if (hasFlag(process.argv, '--reset')) {
    await mongoose.connection.dropDatabase();
    print('Base de datos vaciada.');
  }
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  const summary = await seedDevData(new PasswordService(env.BCRYPT_COST), new MfaService(env));

  print(`\nDatos ficticios creados: ${summary.tests} tests.\n`);
  print(`Profesionales (contraseña ${SEED_PASSWORDS.professional}):`);
  for (const p of summary.professionals) print(`  ${p.username}  (ID ${p.record_id})`);
  print('  Segundo factor: `npm run dev:totp` da sus códigos; o añade a una app de autenticación');
  for (const [username, secret] of Object.entries(SEED_TOTP_SECRETS))
    print(`    ${username}: clave ${secret}`);
  print(`Pacientes (contraseña ${SEED_PASSWORDS.patient}):`);
  for (const p of summary.patients)
    print(`  ${p.username}  (ID ${p.record_id}, profesional ${p.medico})`);
});
