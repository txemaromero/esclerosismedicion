/**
 * Development-only MongoDB without Docker (D-006): a real mongod started by
 * mongodb-memory-server, persisted in <repo>/.data/mongo and bound to 127.0.0.1:27017.
 * Usage: npm run dev:db   (then MONGO_URI=mongodb://127.0.0.1:27017/esclerosismedicion)
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { print } from './cli.js';

const dbPath = resolve(import.meta.dirname, '../../../../.data/mongo');
mkdirSync(dbPath, { recursive: true });

const port = Number(process.env.DEV_DB_PORT ?? 27017);
const server = await MongoMemoryServer.create({
  instance: { port, ip: '127.0.0.1', dbPath, storageEngine: 'wiredTiger', launchTimeout: 60_000 },
});

print(`MongoDB de desarrollo escuchando en ${server.getUri()}`);
print(`Datos en ${dbPath} (persisten entre arranques).`);
print(`Usa MONGO_URI=mongodb://127.0.0.1:${port}/esclerosismedicion en .env. Ctrl+C para parar.`);

const stop = (): void => {
  void server.stop({ doCleanup: false }).then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
