import { Resend } from 'resend';
import { env } from '../../config/env.js';

export interface SendEmailPayload {
  to: string;
  subject: string;
  html: string;
}

export interface SendEmailResult {
  providerMessageId: string;
  status: 'sent' | 'failed';
  errorMessage?: string;
}

/**
 * Sends structured HTML reports and alerts via Resend.
 */
export async function sendReportEmail(payload: SendEmailPayload): Promise<SendEmailResult> {
  if (!env.RESEND_API_KEY) {
    return {
      providerMessageId: '',
      status: 'failed',
      errorMessage: 'RESEND_API_KEY is not configured in .env',
    };
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
  });

  if (error || !data) {
    return {
      providerMessageId: '',
      status: 'failed',
      errorMessage: error?.message ?? 'Resend rejected email payload',
    };
  }

  return {
    providerMessageId: data.id,
    status: 'sent',
  };
}
