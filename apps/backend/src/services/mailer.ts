import { type Transporter } from 'nodemailer';
import { type Env } from '../config/env.js';

/** A plain-text email. Plain text only: nothing to render, nothing to inject. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Sends through the hospital's mail server (D-087). nodemailer is loaded with the first email:
 * without a mail server (and in the tests) it is never loaded.
 */
export class SmtpMailer implements Mailer {
  private transport: Promise<Transporter> | null = null;

  constructor(private readonly env: Env) {}

  private connect(): Promise<Transporter> {
    const { env } = this;
    this.transport ??= import('nodemailer').then(({ createTransport }) =>
      createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        requireTLS: !env.SMTP_SECURE && env.SMTP_REQUIRE_TLS,
        ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
        // A slow mail server never holds a request: emails are sent in the background, and
        // these limits keep them from piling up.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      }),
    );
    return this.transport;
  }

  async send({ to, subject, text }: MailMessage): Promise<void> {
    const transport = await this.connect();
    await transport.sendMail({ from: this.env.MAIL_FROM, to, subject, text });
  }
}

/** Keeps the messages instead of sending them: API tests and the E2E server. */
export class MemoryMailer implements Mailer {
  readonly messages: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.messages.push(message);
    return Promise.resolve();
  }

  /** Messages sent to `to`, oldest first. */
  sentTo(to: string): MailMessage[] {
    return this.messages.filter((message) => message.to === to.trim().toLowerCase());
  }
}

/** The mail server of the configuration, or none: then no emails are sent. */
export function createMailer(env: Env): Mailer | null {
  return env.SMTP_HOST ? new SmtpMailer(env) : null;
}

/**
 * What can be logged of a failed send. Mail server answers often quote the recipient's address,
 * so the message is never logged: only codes.
 */
export function mailErrorSummary(error: unknown): Record<string, unknown> {
  if (typeof error !== 'object' || error === null) return { type: typeof error };
  const { name, code, responseCode, command } = error as Record<string, unknown>;
  return { name, code, responseCode, command };
}
