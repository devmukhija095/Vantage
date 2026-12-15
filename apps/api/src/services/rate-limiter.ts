const minuteBuckets = new Map<string, { windowStart: number; count: number }>();

export function checkRateLimit(
  key: string,
  maxPerMinute: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const bucket = minuteBuckets.get(key);

  if (!bucket || now - bucket.windowStart >= 60_000) {
    minuteBuckets.set(key, { windowStart: now, count: 1 });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (bucket.count >= maxPerMinute) {
    const retryAfterSeconds = Math.max(1, Math.ceil((60_000 - (now - bucket.windowStart)) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
