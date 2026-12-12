import { createHash } from 'node:crypto';
import type {
  AgentRole,
  BackgroundJobType,
  JobProgressStep,
  ResearchJob,
} from '@vantage/shared';
import { wsHub } from '../services/ws-hub.js';

export function buildJobDedupeHash(userId: string, jobType: BackgroundJobType, query: string): string {
  const normalized = `${userId}:${jobType}:${query.trim().toLowerCase()}`;
  return createHash('sha256').update(normalized).digest('hex').slice(0, 24);
}

/**
 * Tracks active and recent research jobs in memory (mirrors Postgres `research_jobs` table in dev mode)
 * and broadcasts step transitions over WebSocket to Mission Control.
 */
export class ResearchJobTracker {
  private readonly jobs = new Map<string, ResearchJob>();

  public findActiveDuplicate(userId: string, dedupeHash: string): ResearchJob | undefined {
    for (const job of this.jobs.values()) {
      if (
        job.userId === userId &&
        (job.status === 'queued' || job.status === 'running') &&
        buildJobDedupeHash(job.userId, job.jobType, job.query) === dedupeHash
      ) {
        return job;
      }
    }
    return undefined;
  }

  public create(params: {
    id: string;
    userId: string;
    jobType: BackgroundJobType;
    query: string;
  }): ResearchJob {
    const now = new Date().toISOString();
    const job: ResearchJob = {
      id: params.id,
      userId: params.userId,
      jobType: params.jobType,
      query: params.query,
      status: 'queued',
      activeAgent: 'commander',
      currentStep: 'Queued for background crew',
      progressSteps: [
        {
          agent: 'commander',
          label: 'Task queued for background crew',
          status: 'done',
          timestamp: now,
        },
      ],
      createdAt: now,
    };

    this.jobs.set(job.id, job);
    wsHub.emitToUser(job.userId, { type: 'job_progress', job });
    return job;
  }

  public updateStep(
    jobId: string,
    agent: AgentRole,
    label: string,
    status: ResearchJob['status'] = 'running',
  ): ResearchJob | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;

    const now = new Date().toISOString();
    const completedPrevious: JobProgressStep[] = job.progressSteps.map((step) =>
      step.status === 'active' ? { ...step, status: 'done' as const } : step,
    );

    const updated: ResearchJob = {
      ...job,
      status,
      activeAgent: agent,
      currentStep: label,
      progressSteps: [
        ...completedPrevious,
        {
          agent,
          label,
          status: status === 'completed' ? 'done' : status === 'failed' ? 'failed' : 'active',
          timestamp: now,
        },
      ],
      completedAt: status === 'completed' || status === 'failed' ? now : job.completedAt,
    };

    this.jobs.set(jobId, updated);
    wsHub.emitToUser(updated.userId, { type: 'job_progress', job: updated });
    wsHub.emitToUser(updated.userId, {
      type: 'agent_activity',
      agent,
      message: label,
      timestamp: now,
    });
    return updated;
  }

  public complete(jobId: string, resultReportId?: string): ResearchJob | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;
    const updated = this.updateStep(jobId, 'publisher', 'Report saved to Vault', 'completed');
    if (updated && resultReportId) {
      updated.resultReportId = resultReportId;
      this.jobs.set(jobId, updated);
      wsHub.emitToUser(updated.userId, { type: 'job_progress', job: updated });
    }
    return updated;
  }

  public fail(jobId: string, errorMessage: string): ResearchJob | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;
    const updated = this.updateStep(jobId, job.activeAgent ?? 'analyst', errorMessage, 'failed');
    if (updated) {
      updated.errorMessage = errorMessage;
      this.jobs.set(jobId, updated);
      wsHub.emitToUser(updated.userId, { type: 'job_progress', job: updated });
    }
    return updated;
  }

  public cancel(jobId: string): ResearchJob | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;
    const updated: ResearchJob = {
      ...job,
      status: 'cancelled',
      currentStep: 'Cancelled by user',
      completedAt: new Date().toISOString(),
    };
    this.jobs.set(jobId, updated);
    wsHub.emitToUser(updated.userId, { type: 'job_progress', job: updated });
    return updated;
  }

  public listForUser(userId: string): ResearchJob[] {
    return Array.from(this.jobs.values())
      .filter((j) => j.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public get(jobId: string): ResearchJob | undefined {
    return this.jobs.get(jobId);
  }
}

export const jobTracker = new ResearchJobTracker();
