import { PgBoss } from 'pg-boss';
import { env } from '../config/env.js';
import { shouldUseRelaxedSsl } from '../db/postgres.js';
import { executeRepoScanNow } from '../services/pulse-pipeline.service.js';

export const REPO_SCAN_QUEUE = 'graviton-pulse-repo-scan';

export interface RepoScanQueuePayload {
  projectId: string;
  userId: string;
  repoPath: string;
}

let bossInstance: PgBoss | null = null;

export async function startPgBoss(): Promise<PgBoss | null> {
  if (!env.DATABASE_URL) {
    return null;
  }

  if (!bossInstance) {
    const boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      ssl: shouldUseRelaxedSsl(env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
    });
    boss.on('error', (err) => {
      console.error('[pg-boss] error:', err);
    });
    await boss.start();
    await boss.createQueue(REPO_SCAN_QUEUE);
    bossInstance = boss;
  }

  return bossInstance;
}

export async function dispatchRepoScan(payload: RepoScanQueuePayload): Promise<void> {
  if (bossInstance) {
    await bossInstance.send(REPO_SCAN_QUEUE, payload, {
      retryLimit: 2,
      retryDelay: 5,
    });
    return;
  }

  await executeRepoScanNow(payload);
}

export async function registerWorkerHandlers(boss: PgBoss): Promise<void> {
  await boss.work<RepoScanQueuePayload>(REPO_SCAN_QUEUE, async (jobs) => {
    for (const job of jobs) {
      await executeRepoScanNow(job.data);
    }
  });
}

export async function stopPgBoss(): Promise<void> {
  if (bossInstance) {
    await bossInstance.stop();
    bossInstance = null;
  }
}
