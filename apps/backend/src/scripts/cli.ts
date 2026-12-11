/** Shared plumbing for the command-line scripts (technical support / development). */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { type Env, loadEnv } from '../config/env.js';
import { createLogger, type Logger } from '../config/logger.js';

export interface ScriptContext {
  env: Env;
  logger: Logger;
}

/** Plain console output for humans running the script (not structured logs). */
export function print(message = ''): void {
  process.stdout.write(`${message}\n`);
}

export function hasFlag(argv: readonly string[], flag: string): boolean {
  return argv.includes(flag);
}

export function flagValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  return index === -1 ? undefined : argv[index + 1];
}

/** Loads the environment, connects to MongoDB, runs `main` and always disconnects. */
export async function runScript(main: (ctx: ScriptContext) => Promise<void>): Promise<void> {
  const env = loadEnv();
  const logger = createLogger({
    ...env,
    LOG_LEVEL: env.LOG_LEVEL === 'info' ? 'warn' : env.LOG_LEVEL,
  });
  try {
    await connectDatabase(env.MONGO_URI, logger, { retries: 2 });
    await main({ env, logger });
  } catch (error) {
    process.stderr.write(`\nError: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
