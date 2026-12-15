import { Pool } from 'pg';
import { env } from '../config/env.js';

let pool: Pool | null = null;

export function shouldUseRelaxedSsl(connectionString: string): boolean {
  return (
    connectionString.includes('supabase') ||
    connectionString.includes('sslmode=require') ||
    connectionString.includes('pooler.')
  );
}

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
      ssl: shouldUseRelaxedSsl(env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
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
