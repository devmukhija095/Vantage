import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';
import { getPgPool } from '../db/postgres.js';

export function registerHealthRoutes(app: FastifyInstance): void {
  app.get('/api/health', async () => {
    const pool = getPgPool();
    let dbStatus: 'connected' | 'not_configured' | 'error' = 'not_configured';

    if (pool) {
      try {
        await pool.query('SELECT 1');
        dbStatus = 'connected';
      } catch {
        dbStatus = 'error';
      }
    }

    return {
      status: 'ok',
      service: 'vantage-api',
      timestamp: new Date().toISOString(),
      integrations: {
        database: dbStatus,
        gemini: Boolean(env.GEMINI_API_KEY),
        livekit: Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET),
        tavily: Boolean(env.TAVILY_API_KEY),
        resend: Boolean(env.RESEND_API_KEY),
        adzuna: Boolean(env.ADZUNA_APP_ID && env.ADZUNA_APP_KEY),
      },
    };
  });
}
