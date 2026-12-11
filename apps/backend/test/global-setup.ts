import { MongoMemoryServer } from 'mongodb-memory-server';
import { type TestProject } from 'vitest/node';

/** One in-memory MongoDB for the whole run; each test file uses its own database. */
let server: MongoMemoryServer | undefined;

export async function setup(project: TestProject): Promise<void> {
  // mongod can take more than the default 10 s to start on a busy Windows machine.
  server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  project.provide('mongoUri', server.getUri());
}

export async function teardown(): Promise<void> {
  await server?.stop();
}

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
