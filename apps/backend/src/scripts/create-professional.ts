/**
 * Interactive CLI for technical support: creates a professional account (there is no public
 * sign-up). Usage: npm run create-professional -w @esclerosismedicion/backend
 */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { checkPasswordPolicy, createProfessionalSchema } from '@esclerosismedicion/shared';
import { AppError } from '../errors.js';
import { AuditLog } from '../models/system.model.js';
import { PasswordService } from '../services/password.service.js';
import { createProfessional } from '../services/people.service.js';
import { print, runScript } from './cli.js';

let muted = false;
const output = new Writable({
  write(chunk: Buffer, _encoding, callback) {
    if (!muted) process.stdout.write(chunk);
    callback();
  },
});

await runScript(async ({ env }) => {
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  const ask = async (question: string, optional = false): Promise<string | undefined> => {
    for (;;) {
      const answer = (await rl.question(question)).trim();
      if (answer || optional) return answer || undefined;
      print('  Este dato es obligatorio.');
    }
  };
  const askHidden = async (question: string): Promise<string> => {
    process.stdout.write(question);
    muted = true;
    const answer = await rl.question('');
    muted = false;
    print();
    return answer;
  };

  try {
    print('Alta de profesional sanitario — esclerosismedicion');
    print('Los campos marcados con (opcional) se pueden dejar en blanco.\n');
    const nombre = await ask('Nombre: ');
    const apellidos = await ask('Apellidos: ');
    const username = await ask('Usuario de acceso: ');
    const sexo = await ask('Sexo [Hombre/Mujer/Otro] (opcional): ', true);
    const nacimiento = await ask('Fecha de nacimiento AAAA-MM-DD (opcional): ', true);
    const email = await ask('Email (opcional): ', true);
    const telefono = await ask('Teléfono (opcional): ', true);

    let password = '';
    for (;;) {
      password = await askHidden('Contraseña (mín. 7 caracteres, una mayúscula y un símbolo): ');
      const issues = checkPasswordPolicy(password);
      if (issues.length > 0) {
        print(`  La contraseña no cumple la política: ${issues.join(', ')}`);
        continue;
      }
      if ((await askHidden('Repite la contraseña: ')) === password) break;
      print('  Las contraseñas no coinciden.');
    }

    const parsed = createProfessionalSchema.safeParse({
      nombre,
      apellidos,
      username,
      password,
      sexo,
      nacimiento,
      email,
      telefono,
    });
    if (!parsed.success) {
      const problems = parsed.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      );
      throw new Error(`Datos no válidos — ${problems.join('; ')}`);
    }

    try {
      const professional = await createProfessional(
        parsed.data,
        new PasswordService(env.BCRYPT_COST),
      );
      await AuditLog.create({
        actorType: 'system',
        actorRecordId: null,
        action: 'professional_created',
        targetType: 'professional',
        targetRecordId: professional.record_id,
        at: new Date(),
        ip: null,
      });
      print(
        `\nProfesional creado con ID ${professional.record_id} y usuario "${professional.username}".`,
      );
    } catch (error) {
      if (error instanceof AppError && error.code === 'USERNAME_TAKEN') {
        throw new Error('Ese usuario ya existe. Elige otro.', { cause: error });
      }
      if (error instanceof AppError) {
        throw new Error(`No se pudo crear: ${error.code}`, { cause: error });
      }
      throw error;
    }
  } finally {
    rl.close();
  }
});
