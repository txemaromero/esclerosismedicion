import { type Logger } from '../config/logger.js';
import { mailErrorSummary } from './mailer.js';

/**
 * Work that goes on after the response, such as sending an email (D-087): the answer neither
 * waits for the mail server nor takes longer when there is something to send, so its timing
 * does not tell whether an email is in a record. Failures are logged without their message
 * (it may quote an address); shutting down waits for the tasks in progress.
 */
export class BackgroundTasks {
  private readonly running = new Set<Promise<void>>();

  constructor(private readonly logger: Logger) {}

  run(task: string, work: () => Promise<void>): void {
    const promise: Promise<void> = work()
      .catch((error: unknown) => {
        this.logger.error({ task, err: mailErrorSummary(error) }, 'Background task failed');
      })
      .finally(() => this.running.delete(promise));
    this.running.add(promise);
  }

  /** Resolves when no task is running, including the ones started meanwhile. */
  async idle(): Promise<void> {
    while (this.running.size > 0) await Promise.allSettled([...this.running]);
  }
}
