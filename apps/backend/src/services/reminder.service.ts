import {
  effectivePeriodDays,
  TEST_TYPES,
  testAvailability,
  type TestType,
} from '@esclerosismedicion/shared';
import { type Logger } from '../config/logger.js';
import { Patient } from '../models/people.model.js';
import { TEST_MODELS } from '../models/tests.model.js';
import { type AuditService } from './audit.service.js';
import { type BackgroundTasks } from './background.js';
import { periodicityOf } from './dto.js';
import { testsDueMessage } from './mail-messages.js';
import { type Mailer, mailErrorSummary } from './mailer.js';

const DAY_MS = 86_400_000;

/** When reminders go out (D-090). */
export interface ReminderOptions {
  /** At least this many days between two reminders to the same patient. */
  minIntervalDays: number;
  /** Local hours when emails may be sent: from `fromHour` to before `untilHour`. */
  fromHour: number;
  untilHour: number;
  timeZone: string;
}

export const REMINDER_DEFAULTS: ReminderOptions = {
  minIntervalDays: 7,
  fromHour: 10,
  untilHour: 19,
  timeZone: 'Europe/Madrid',
};

/** How often the server looks for patients to remind. */
export const REMINDER_CHECK_MS = 60 * 60 * 1000;

export interface ReminderRun {
  sent: number;
  /** Emails that could not be sent; those patients are tried again at the next run. */
  failed: number;
  firstError: unknown;
}

interface Candidate {
  record_id: number;
  username: string;
  email: string;
  periodicidad?: Partial<Record<TestType, number>>;
  recordatorio_enviado?: Date | null;
}

/**
 * Email reminders when a test a patient took is due again (D-090), if the hospital turns them on
 * (`TEST_REMINDERS`). Only patients under follow-up with an email and reminders on; one email
 * for each time something becomes due, at most one a week, in daytime. The email names no test.
 */
export class ReminderService {
  constructor(
    private readonly mailer: Mailer,
    private readonly publicUrl: string,
    private readonly defaultPeriodDays: number,
    private readonly audit: AuditService,
    private readonly options: ReminderOptions = REMINDER_DEFAULTS,
  ) {}

  private inSendingHours(now: Date): boolean {
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: this.options.timeZone,
        hour: 'numeric',
        hourCycle: 'h23',
      }).format(now),
    );
    return hour >= this.options.fromHour && hour < this.options.untilHour;
  }

  /** Date of the latest real test of each type, for these patients. */
  private async lastTests(recordIds: number[]): Promise<Map<number, Map<TestType, Date>>> {
    const byPatient = new Map<number, Map<TestType, Date>>();
    for (const type of TEST_TYPES) {
      const rows = await TEST_MODELS[type].aggregate<{ _id: number; last: Date }>([
        { $match: { record_id: { $in: recordIds } } },
        { $group: { _id: '$record_id', last: { $max: '$date' } } },
      ]);
      for (const { _id, last } of rows) {
        const dates = byPatient.get(_id) ?? new Map<TestType, Date>();
        dates.set(type, last);
        byPatient.set(_id, dates);
      }
    }
    return byPatient;
  }

  /**
   * Whether a test the patient took became due after the last reminder (or ever, if none was
   * sent): never-taken tests and tests without a period do not count.
   */
  private somethingNewIsDue(
    patient: Candidate,
    lastTests: Map<TestType, Date> | undefined,
    now: Date,
  ): boolean {
    const periodicity = periodicityOf(patient);
    const reminded = patient.recordatorio_enviado ?? null;
    return [...(lastTests ?? new Map<TestType, Date>())].some(([type, last]) => {
      const days = effectivePeriodDays(periodicity, type, this.defaultPeriodDays);
      if (days <= 0 || !testAvailability(last, now, days).available) return false;
      const dueAt = new Date(last.getTime() + days * DAY_MS);
      return reminded === null || dueAt > reminded;
    });
  }

  /**
   * Sends the reminders due at `now`. A failed email does not stop the others; that patient is
   * tried again at the next run.
   */
  async run(now: Date = new Date()): Promise<ReminderRun> {
    const result: ReminderRun = { sent: 0, failed: 0, firstError: null };
    if (!this.inSendingHours(now)) return result;
    const candidates = await Patient.find({
      fecha_baja: null,
      email: { $ne: null },
      recordatorios: { $ne: false },
      $or: [
        { recordatorio_enviado: null },
        {
          recordatorio_enviado: {
            $lte: new Date(now.getTime() - this.options.minIntervalDays * DAY_MS),
          },
        },
      ],
    })
      .select('record_id username email periodicidad recordatorio_enviado')
      .lean<Candidate[]>();
    if (candidates.length === 0) return result;
    const lastTests = await this.lastTests(candidates.map((patient) => patient.record_id));

    for (const patient of candidates) {
      if (!this.somethingNewIsDue(patient, lastTests.get(patient.record_id), now)) continue;
      // Claimed first: another instance, or a run still in progress, does not send it twice.
      const previous = patient.recordatorio_enviado ?? null;
      const claimed = await Patient.updateOne(
        { record_id: patient.record_id, recordatorio_enviado: previous },
        { $set: { recordatorio_enviado: now } },
      );
      if (claimed.modifiedCount === 0) continue;
      try {
        await this.mailer.send(
          testsDueMessage(patient.email, patient.username, `${this.publicUrl}/login/patient`),
        );
      } catch (error) {
        await Patient.updateOne(
          { record_id: patient.record_id, recordatorio_enviado: now },
          { $set: { recordatorio_enviado: previous } },
        );
        result.failed++;
        result.firstError ??= error;
        continue;
      }
      await this.audit.record({
        actorType: 'system',
        action: 'test_reminder_sent',
        targetType: 'patient',
        targetRecordId: patient.record_id,
      });
      result.sent++;
    }
    return result;
  }

  /**
   * Looks for patients to remind every hour, starting a minute after the server, in the
   * background (shutting down waits for a run in progress). Returns the function that stops it.
   */
  schedule(background: BackgroundTasks, logger: Logger): () => void {
    const tick = (): void => {
      background.run('test-reminders', async () => {
        const { sent, failed, firstError } = await this.run();
        if (sent > 0) logger.info({ sent }, 'Test reminders sent');
        if (failed > 0) {
          logger.error({ failed, err: mailErrorSummary(firstError) }, 'Test reminders not sent');
        }
      });
    };
    const first = setTimeout(tick, 60_000);
    const every = setInterval(tick, REMINDER_CHECK_MS);
    first.unref();
    every.unref();
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }
}
