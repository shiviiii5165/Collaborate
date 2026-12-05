import { clientKey, overBudget } from '@/lib/security/report-budget';

/**
 * Collector for CSP violation reports (policy: src/lib/security/csp.ts, sent by src/proxy.ts).
 *
 * Accepts both formats browsers send: `application/csp-report` (report-uri) and
 * `application/reports+json` (Reporting API, report-to). It is unauthenticated by design, so it:
 *  - reads at most MAX_BYTES and ignores anything larger;
 *  - logs only the violated directive and the ORIGIN of the blocked resource and page, never full URLs
 *    (query strings can carry tokens or personal data), script samples or user agents;
 *  - accepts a bounded number of posts per client per minute (src/lib/security/report-budget.ts);
 *  - stores nothing and always answers 204, so it cannot be used to probe or amplify.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 16 * 1024;
const MAX_REPORTS = 20;

function originOf(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  if (/^(inline|eval|self|data|blob|wasm-eval|trusted-types-[a-z-]+)$/i.test(value)) return value;
  try {
    return new URL(value).origin;
  } catch {
    return value.slice(0, 32).replace(/[^\w:.-]/g, '');
  }
}

function summarize(body: Record<string, unknown>) {
  return {
    directive: String(body['effectiveDirective'] ?? body['effective-directive'] ?? body['violated-directive'] ?? '').slice(0, 64),
    blocked: originOf(body['blockedURL'] ?? body['blocked-uri']),
    page: originOf(body['documentURL'] ?? body['document-uri']),
    path: (() => {
      try {
        return new URL(String(body['documentURL'] ?? body['document-uri'])).pathname.slice(0, 128);
      } catch {
        return '';
      }
    })(),
    disposition: String(body['disposition'] ?? '').slice(0, 16),
  };
}

export async function POST(request: Request) {
  const noContent = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > MAX_BYTES) return noContent;
  if (overBudget(clientKey(request))) return noContent;

  let text: string;
  try {
    text = await request.text();
  } catch {
    return noContent;
  }
  if (text.length > MAX_BYTES) return noContent;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return noContent;
  }

  const bodies: Record<string, unknown>[] = Array.isArray(parsed)
    ? parsed.filter((r) => r && typeof r === 'object' && (r as { type?: string }).type === 'csp-violation').map((r) => (r as { body?: Record<string, unknown> }).body ?? {})
    : parsed && typeof parsed === 'object' && 'csp-report' in parsed
      ? [((parsed as Record<string, unknown>)['csp-report'] ?? {}) as Record<string, unknown>]
      : [];

  for (const body of bodies.slice(0, MAX_REPORTS)) {
    console.warn('[csp-report]', JSON.stringify(summarize(body)));
  }
  return noContent;
}
