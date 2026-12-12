import { buildApp } from './app.js';
import { env } from './config/env.js';
import { closePgPool } from './db/postgres.js';
import { startPgBoss, stopPgBoss } from './queue/boss.js';

async function main(): Promise<void> {
  try {
    const boss = await startPgBoss();
    if (!boss) {
      console.log('[vantage-api] DATABASE_URL not set; running with in-memory store & inline async worker');
    }
  } catch (err) {
    console.warn('[vantage-api] pg-boss startup skipped; falling back to inline async worker:', err);
  }

  const app = await buildApp();
  await app.listen({ port: env.PORT, host: env.HOST });

  const shutdown = async () => {
    await app.close();
    await stopPgBoss();
    await closePgPool();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();
