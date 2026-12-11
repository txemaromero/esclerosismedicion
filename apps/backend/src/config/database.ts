import mongoose from 'mongoose';
import { type Logger } from './logger.js';

mongoose.set('strictQuery', true);

export interface ConnectOptions {
  retries?: number;
  initialDelayMs?: number;
  dbName?: string;
}

/** Host part only, so credentials in the URI never reach the logs. */
function describeUri(uri: string): string {
  try {
    const url = new URL(uri.replace(/^mongodb(\+srv)?:/, 'http:'));
    return `${url.hostname}${url.port ? `:${url.port}` : ''}${url.pathname}`;
  } catch {
    return '(unparseable URI)';
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Connects with exponential back-off (the database may start after the API in Compose). */
export async function connectDatabase(
  uri: string,
  logger: Logger,
  { retries = 10, initialDelayMs = 500, dbName }: ConnectOptions = {},
): Promise<typeof mongoose> {
  const target = describeUri(uri);
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
        ...(dbName ? { dbName } : {}),
      });
      logger.info({ target }, 'Connected to MongoDB');
      return mongoose;
    } catch (error) {
      if (attempt > retries) {
        logger.error({ target, err: error }, 'Could not connect to MongoDB');
        throw error;
      }
      const delay = Math.min(initialDelayMs * 2 ** (attempt - 1), 15_000);
      logger.warn({ target, attempt, delayMs: delay }, 'MongoDB connection failed, retrying');
      await sleep(delay);
    }
  }
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
