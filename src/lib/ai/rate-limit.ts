/**
 * In-memory sliding-window rate limiter, per key (visitor IP).
 * It lives in one server instance, so it's a speed bump, not a guarantee.
 */
export interface RateLimitResult {
  ok: boolean;
  /** Seconds until the next request would be allowed (0 when ok). */
  retryAfter: number;
}

export function createRateLimiter({ perMinute, perDay }: { perMinute: number; perDay: number }) {
  const MINUTE = 60_000;
  const DAY = 86_400_000;
  const hits = new Map<string, number[]>();

  return function check(key: string, now: number = Date.now()): RateLimitResult {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < DAY);
    const lastMinute = recent.filter((t) => now - t < MINUTE);

    let retryAfter = 0;
    if (lastMinute.length >= perMinute) retryAfter = Math.ceil((lastMinute[0] + MINUTE - now) / 1000);
    else if (recent.length >= perDay) retryAfter = Math.ceil((recent[0] + DAY - now) / 1000);

    if (retryAfter > 0) {
      hits.set(key, recent);
      return { ok: false, retryAfter };
    }
    recent.push(now);
    hits.set(key, recent);
    // Keep memory bounded: drop idle keys now and then.
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > DAY) hits.delete(k);
    }
    return { ok: true, retryAfter: 0 };
  };
}
