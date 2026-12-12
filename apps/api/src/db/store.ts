import { randomUUID } from 'node:crypto';
import type {
  EmailDeliveryLog,
  JobLead,
  ReportVaultItem,
  StackAlert,
  StackDependency,
  UserProfile,
} from '@vantage/shared';
import { env } from '../config/env.js';

/**
 * Unified data store used across API routes and background agents.
 * Works immediately in-memory during local setup and maps 1:1 to Supabase tables.
 */
class VantageStore {
  private readonly profiles = new Map<string, UserProfile>();
  private readonly stacks = new Map<string, StackDependency[]>();
  private readonly reports = new Map<string, ReportVaultItem>();
  private readonly leads = new Map<string, JobLead[]>();
  private readonly alerts = new Map<string, StackAlert[]>();
  private readonly emailLogs = new Map<string, EmailDeliveryLog[]>();

  public getOrCreateProfile(userId: string): UserProfile {
    const existing = this.profiles.get(userId);
    if (existing) return existing;

    const fallback: UserProfile = {
      id: userId,
      email: env.DEFAULT_NOTIFICATION_EMAIL,
      emailVerified: true,
      fullName: 'Dev',
      skillLevel: 'intermediate',
      rolePack: 'developer',
      techStack: ['Angular', 'TypeScript', 'Node.js', 'GenAI'],
      digestSchedule: 'daily',
      onboardingCompleted: false,
    };
    this.profiles.set(userId, fallback);
    return fallback;
  }

  public upsertProfile(userId: string, patch: Partial<UserProfile>): UserProfile {
    const current = this.getOrCreateProfile(userId);
    const updated: UserProfile = { ...current, ...patch, id: userId };
    this.profiles.set(userId, updated);
    return updated;
  }

  public getStackDependencies(userId: string): StackDependency[] {
    return this.stacks.get(userId) ?? [];
  }

  public saveStackDependencies(userId: string, deps: StackDependency[]): StackDependency[] {
    this.stacks.set(userId, deps);
    return deps;
  }

  public saveReport(
    item: Omit<ReportVaultItem, 'id' | 'createdAt'> & { id?: string },
  ): ReportVaultItem {
    const saved: ReportVaultItem = {
      ...item,
      id: item.id ?? randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.reports.set(saved.id, saved);
    return saved;
  }

  public listReports(userId: string): ReportVaultItem[] {
    return Array.from(this.reports.values())
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public getReport(reportId: string): ReportVaultItem | undefined {
    return this.reports.get(reportId);
  }

  public getReportByShareToken(shareToken: string): ReportVaultItem | undefined {
    for (const report of this.reports.values()) {
      if (report.isPublic && report.shareToken === shareToken) {
        return report;
      }
    }
    return undefined;
  }

  public updateReportSharing(
    reportId: string,
    isPublic: boolean,
  ): ReportVaultItem | undefined {
    const report = this.reports.get(reportId);
    if (!report) return undefined;
    const shareToken = isPublic
      ? report.shareToken || randomUUID().replace(/-/g, '').slice(0, 16)
      : report.shareToken;
    const updated: ReportVaultItem = { ...report, isPublic, shareToken };
    this.reports.set(reportId, updated);
    return updated;
  }

  public saveJobLeads(userId: string, newLeads: JobLead[]): JobLead[] {
    const existing = this.leads.get(userId) ?? [];
    const byUrl = new Map(existing.map((l) => [l.applyUrl, l]));
    for (const lead of newLeads) {
      if (!byUrl.has(lead.applyUrl)) {
        byUrl.set(lead.applyUrl, lead);
      }
    }
    const merged = Array.from(byUrl.values()).sort((a, b) => b.matchScore - a.matchScore);
    this.leads.set(userId, merged);
    return merged;
  }

  public listJobLeads(userId: string): JobLead[] {
    return this.leads.get(userId) ?? [];
  }

  public updateJobLeadStatus(
    userId: string,
    leadId: string,
    status: JobLead['status'],
  ): JobLead | undefined {
    const list = this.leads.get(userId) ?? [];
    const idx = list.findIndex((l) => l.id === leadId);
    if (idx === -1) return undefined;
    const updated: JobLead = { ...list[idx]!, status };
    list[idx] = updated;
    this.leads.set(userId, list);
    return updated;
  }

  public saveStackAlerts(userId: string, newAlerts: StackAlert[]): StackAlert[] {
    const existing = this.alerts.get(userId) ?? [];
    const merged = [...newAlerts, ...existing];
    this.alerts.set(userId, merged);
    return merged;
  }

  public listStackAlerts(userId: string): StackAlert[] {
    return this.alerts.get(userId) ?? [];
  }

  public acknowledgeAlert(userId: string, alertId: string): StackAlert | undefined {
    const list = this.alerts.get(userId) ?? [];
    const idx = list.findIndex((a) => a.id === alertId);
    if (idx === -1) return undefined;
    const updated: StackAlert = { ...list[idx]!, acknowledged: true };
    list[idx] = updated;
    this.alerts.set(userId, list);
    return updated;
  }

  public addEmailLog(log: EmailDeliveryLog): void {
    const list = this.emailLogs.get(log.userId) ?? [];
    list.unshift(log);
    this.emailLogs.set(log.userId, list);
  }

  public listEmailLogs(userId: string): EmailDeliveryLog[] {
    return this.emailLogs.get(userId) ?? [];
  }
}

export const store = new VantageStore();
