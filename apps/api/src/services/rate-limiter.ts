import { env } from '../config/env.js';

interface CounterEntry {
  dateKey: string;
  count: number;
}

/**
 * In-memory fallback quota tracker for local dev; backed by Postgres queries in production.
 */
export class DailyRateLimiter {
  private readonly counters = new Map<string, CounterEntry>();

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  public checkAndIncrement(
    userId: string,
    bucket: 'research_job' | 'email_send',
  ): { allowed: boolean; remaining: number; limit: number } {
    const limit =
      bucket === 'research_job' ? env.DAILY_RESEARCH_JOB_LIMIT : env.DAILY_EMAIL_LIMIT;
    const key = `${userId}:${bucket}`;
    const today = this.todayKey();
    const existing = this.counters.get(key);

    if (!existing || existing.dateKey !== today) {
      this.counters.set(key, { dateKey: today, count: 1 });
      return { allowed: true, remaining: Math.max(0, limit - 1), limit };
    }

    if (existing.count >= limit) {
      return { allowed: false, remaining: 0, limit };
    }

    existing.count += 1;
    return { allowed: true, remaining: Math.max(0, limit - existing.count), limit };
  }
}

export const rateLimiter = new DailyRateLimiter();
