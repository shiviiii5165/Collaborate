/**
 * Strict, nonce-based Content-Security-Policy for Collaborate (same design as Avsar's src/server/csp.ts).
 *
 * Stage 1 of the rollout is REPORT-ONLY in production: browsers report what the strict policy WOULD block
 * to /csp-report, nothing is blocked. The policy is the one intended for enforcement: script-src has no
 * 'unsafe-inline', so inline scripts without the per-request nonce are reported too.
 *
 * Mode (cspMode): ENFORCED on Vercel preview deployments, REPORT-ONLY in production until
 * COLLABORATE_CSP_MODE=enforce is set after the reports are clean. An explicit setting always wins.
 *
 * Origins, from the code: Google Fonts (src/app/layout.tsx, globals.css), presigned R2 media
 * (src/lib/media/r2.ts), avatars from external profiles (plain <img>, any https host).
 */
export const CSP_NONCE_HEADER = 'x-nonce';
export const CSP_REPORT_PATH = '/csp-report';

export type CspMode = 'enforce' | 'report-only';

export function cspMode(env: Record<string, string | undefined>): CspMode {
  const v = env.COLLABORATE_CSP_MODE?.trim().toLowerCase();
  if (v === 'enforce' || v === 'report-only') return v;
  return env.VERCEL_ENV === 'preview' ? 'enforce' : 'report-only';
}

export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function strictCsp(nonce: string, opts: { dev: boolean }): string {
  if (!/^[A-Za-z0-9+/=]{16,64}$/.test(nonce)) throw new Error('invalid nonce');
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ''}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https://*.r2.cloudflarestorage.com",
    `connect-src 'self' https://*.r2.cloudflarestorage.com${opts.dev ? ' ws: wss:' : ''}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(opts.dev ? [] : ['upgrade-insecure-requests']),
    // report-uri only: with report-to present Chromium ignores report-uri and uses the Reporting API, whose
    // delivery could not be verified (headless Chromium sent nothing in 75 s); report-uri delivery was
    // verified end to end and works in Chrome, Firefox and Safari. /csp-report accepts both formats.
    `report-uri ${CSP_REPORT_PATH}`,
  ].join('; ');
}
