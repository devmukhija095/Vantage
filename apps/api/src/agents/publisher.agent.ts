import { randomUUID } from 'node:crypto';
import type {
  AgentRole,
  Citation,
  EmailDeliveryLog,
  ReportVaultItem,
} from '@vantage/shared';
import { store } from '../db/store.js';
import { sendReportEmail } from '../services/sources/resend.client.js';
import { wsHub } from '../services/ws-hub.js';

/**
 * Publisher Agent: formats clean HTML emails, saves reports into Reports Vault,
 * and logs email delivery status.
 */
export class PublisherAgent {
  public saveToVault(params: {
    userId: string;
    title: string;
    category: ReportVaultItem['category'];
    tldr: string;
    markdownBody: string;
    citations: Citation[];
    agentsUsed: AgentRole[];
  }): ReportVaultItem {
    const htmlBody = this.buildHtmlEmail({
      title: params.title,
      tldr: params.tldr,
      markdownBody: params.markdownBody,
      citations: params.citations,
      agentsUsed: params.agentsUsed,
    });

    const saved = store.saveReport({
      userId: params.userId,
      title: params.title,
      category: params.category,
      tldr: params.tldr,
      markdownBody: params.markdownBody,
      htmlBody,
      citations: params.citations,
      agentsUsed: params.agentsUsed,
      isPublic: false,
    });

    wsHub.emitToUser(params.userId, {
      type: 'report_ready',
      report: {
        id: saved.id,
        title: saved.title,
        category: saved.category,
        tldr: saved.tldr,
        createdAt: saved.createdAt,
      },
    });

    return saved;
  }

  public async deliverEmail(params: {
    userId: string;
    recipientEmail: string;
    subject: string;
    htmlBody: string;
    reportId?: string;
  }): Promise<EmailDeliveryLog> {
    const result = await sendReportEmail({
      to: params.recipientEmail,
      subject: params.subject,
      html: params.htmlBody,
    });

    const log: EmailDeliveryLog = {
      id: randomUUID(),
      userId: params.userId,
      reportId: params.reportId,
      recipientEmail: params.recipientEmail,
      subject: params.subject,
      status: result.status,
      errorMessage: result.errorMessage,
      createdAt: new Date().toISOString(),
      sentAt: result.status === 'sent' ? new Date().toISOString() : undefined,
    };

    store.addEmailLog(log);
    wsHub.emitToUser(params.userId, { type: 'email_status', log });
    return log;
  }

  public buildHtmlEmail(params: {
    title: string;
    tldr: string;
    markdownBody: string;
    citations: Citation[];
    agentsUsed: AgentRole[];
  }): string {
    const escapedBody = params.markdownBody
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');

    const citationsHtml = params.citations
      .map(
        (c) =>
          `<li style="margin-bottom:6px;"><a href="${c.url}" style="color:#38bdf8;">${c.title}</a> <span style="color:#94a3b8;font-size:12px;">(${c.source}${c.publishedAt ? ` • ${c.publishedAt}` : ''})</span></li>`,
      )
      .join('');

    return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0b1120;color:#e2e8f0;font-family:Inter,Segoe UI,Arial,sans-serif;">
    <div style="max-width:640px;margin:0 auto;background:#111827;border:1px solid #1e293b;border-radius:12px;padding:24px;">
      <p style="margin:0 0 8px;color:#38bdf8;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">
        Vantage Multi-Agent Brief • Crew: ${params.agentsUsed.join(' → ')}
      </p>
      <h1 style="margin:0 0 12px;font-size:22px;color:#f8fafc;">${params.title}</h1>
      <div style="background:#0f172a;border-left:3px solid #38bdf8;padding:12px 16px;margin-bottom:18px;border-radius:6px;">
        <strong>TL;DR:</strong> ${params.tldr}
      </div>
      <div style="line-height:1.6;font-size:14px;color:#cbd5e1;margin-bottom:20px;">
        ${escapedBody}
      </div>
      ${
        citationsHtml
          ? `<h3 style="margin:18px 0 8px;font-size:14px;color:#f8fafc;">Verified Sources</h3><ul style="padding-left:18px;margin:0;">${citationsHtml}</ul>`
          : ''
      }
    </div>
  </body>
</html>`;
  }
}

export const publisherAgent = new PublisherAgent();
