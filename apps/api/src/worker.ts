import { closePgPool } from './db/postgres.js';
import { registerWorkerHandlers, startPgBoss, stopPgBoss } from './queue/boss.js';

async function main(): Promise<void> {
  const boss = await startPgBoss();
  if (!boss) {
    console.error('[vantage-worker] DATABASE_URL is required to run standalone pg-boss worker');
    process.exit(1);
  }

  await registerWorkerHandlers(boss);
  console.log('[vantage-worker] Listening for background research, job hunter, and stack alert jobs');

  const shutdown = async () => {
    await stopPgBoss();
    await closePgPool();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();
