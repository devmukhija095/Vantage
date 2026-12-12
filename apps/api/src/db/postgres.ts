import { Pool } from 'pg';
import { env } from '../config/env.js';

let pool: Pool | null = null;

/**
 * Lazily returns a shared PostgreSQL connection pool when DATABASE_URL is configured.
 */
export function getPgPool(): Pool | null {
  if (!env.DATABASE_URL) {
    return null;
  }
  if (!pool) {
    pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
    });
  }
  return pool;
}

export async function closePgPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
