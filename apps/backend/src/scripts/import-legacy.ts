/**
 * Imports a mongodump of the original prototype into an EMPTY database.
 * Usage: npm run import-legacy -w @esclerosismedicion/backend -- --dump <dir> [--dry-run]
 *   <dir> is the folder with the .bson files of the prototype database (e.g. dump/msdb).
 */
import mongoose from 'mongoose';
import { PasswordService } from '../services/password.service.js';
import { flagValue, hasFlag, print, runScript } from './cli.js';
import { importLegacyDump, LegacyImportError, type LegacyImportReport } from './lib/legacy.js';

function printReport(report: LegacyImportReport): void {
  print(`Profesionales: ${report.professionals}`);
  print(`Pacientes: ${report.patients}`);
  for (const [type, count] of Object.entries(report.tests)) print(`Tests ${type}: ${count}`);
  for (const warning of report.warnings) print(`AVISO: ${warning}`);
  for (const error of report.errors) print(`ERROR: ${error}`);
}

await runScript(async ({ env }) => {
  const dir = flagValue(process.argv, '--dump');
  if (!dir) throw new Error('Indica la carpeta del volcado con --dump <carpeta>.');
  const dryRun = hasFlag(process.argv, '--dry-run');
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  try {
    const report = await importLegacyDump({
      dir,
      dryRun,
      passwords: new PasswordService(env.BCRYPT_COST),
    });
    printReport(report);
    print(dryRun ? '\nSimulación correcta: no se ha escrito nada.' : '\nImportación completada.');
    if (!dryRun) {
      print('Todas las cuentas importadas deberán cambiar la contraseña en su próximo acceso.');
    }
  } catch (error) {
    if (error instanceof LegacyImportError) printReport(error.report);
    throw error;
  }
});
