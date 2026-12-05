/**
 * Per-client budget for the unauthenticated CSP report collector (src/app/csp-report/route.ts).
 * In memory and per server instance: it bounds how fast one client can write log lines, it is not an
 * access control. Under a flood of distinct clients it drops reports rather than growing without bound.
 */
export const WINDOW_MS = 60_000;
export const MAX_POSTS_PER_WINDOW = 30;
const MAX_TRACKED_CLIENTS = 5_000;
const buckets = new Map<string, { start: number; count: number }>();

export function clientKey(request: Request): string {
  // Vercel sets x-real-ip / x-forwarded-for itself; the value only scopes a log budget, never access.
  return (request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown')
    .trim()
    .slice(0, 64);
}

/** True when this client is over its budget for the current window. */
export function overBudget(key: string, now = Date.now()): boolean {
  const b = buckets.get(key);
  if (!b || now - b.start >= WINDOW_MS) {
    if (!b && buckets.size >= MAX_TRACKED_CLIENTS) {
      for (const [k, v] of buckets) if (now - v.start >= WINDOW_MS) buckets.delete(k);
      if (buckets.size >= MAX_TRACKED_CLIENTS) return true;
    }
    buckets.set(key, { start: now, count: 1 });
    return false;
  }
  b.count += 1;
  return b.count > MAX_POSTS_PER_WINDOW;
}
