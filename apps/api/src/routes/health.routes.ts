import type { FastifyInstance } from 'fastify';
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
      service: 'graviton-pulse-api',
      timestamp: new Date().toISOString(),
      integrations: {
        database: dbStatus,
        osv: true,
        astScanner: true,
        gitCorrelator: true,
      },
    };
  });
}
