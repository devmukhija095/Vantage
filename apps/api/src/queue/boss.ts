import { PgBoss } from 'pg-boss';
import type { BackgroundJobType } from '@vantage/shared';
import { crewOrchestrator } from '../agents/crew.orchestrator.js';
import { env } from '../config/env.js';

export const RESEARCH_QUEUE = 'vantage-background-research';

export interface ResearchQueuePayload {
  jobId: string;
  userId: string;
  jobType: BackgroundJobType;
  query: string;
}

let bossInstance: PgBoss | null = null;

/**
 * Starts pg-boss backed by PostgreSQL when DATABASE_URL is configured.
 * Returns null in offline/no-DB scaffold mode so API can still execute async tasks locally.
 */
export async function startPgBoss(): Promise<PgBoss | null> {
  if (!env.DATABASE_URL) {
    return null;
  }

  if (!bossInstance) {
    const boss = new PgBoss(env.DATABASE_URL);
    boss.on('error', (err) => {
      console.error('[pg-boss] error:', err);
    });
    await boss.start();
    await boss.createQueue(RESEARCH_QUEUE);
    bossInstance = boss;
  }

  return bossInstance;
}

export async function dispatchBackgroundJob(payload: ResearchQueuePayload): Promise<void> {
  if (bossInstance) {
    await bossInstance.send(RESEARCH_QUEUE, payload, {
      retryLimit: 2,
      retryDelay: 5,
    });
    return;
  }

  // Local dev fallback when Postgres/DATABASE_URL is not configured yet
  setImmediate(() => {
    void crewOrchestrator.executeBackgroundJob(payload);
  });
}

export async function registerWorkerHandlers(boss: PgBoss): Promise<void> {
  await boss.work<ResearchQueuePayload>(RESEARCH_QUEUE, async (jobs) => {
    for (const job of jobs) {
      await crewOrchestrator.executeBackgroundJob(job.data);
    }
  });
}

export async function stopPgBoss(): Promise<void> {
  if (bossInstance) {
    await bossInstance.stop();
    bossInstance = null;
  }
}
