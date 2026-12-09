import nodemailer, { type Transporter } from 'nodemailer';
import { env, isTest } from '../config/env';
import { logger } from './logger';

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/** In tests, sent mail is captured here instead of being delivered. */
export const testOutbox: Mail[] = [];

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (transporter) return transporter;
  transporter = env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      })
    : nodemailer.createTransport({ jsonTransport: true });
  return transporter;
}

export async function sendMail(mail: Mail): Promise<void> {
  if (isTest) {
    testOutbox.push(mail);
    return;
  }
  try {
    await getTransporter().sendMail({ from: env.MAIL_FROM, ...mail });
    if (!env.SMTP_HOST)
      logger.info(
        { to: mail.to, subject: mail.subject, text: mail.text },
        'email (not sent: SMTP_HOST empty)',
      );
  } catch (err) {
    // Email failures must not break the user action; they are retried by jobs in a later phase.
    logger.error({ err, to: mail.to, subject: mail.subject }, 'failed to send email');
  }
}
