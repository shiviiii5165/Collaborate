import { NextResponse, type NextRequest } from 'next/server';

import { CSP_NONCE_HEADER, cspMode, newNonce, strictCsp } from './lib/security/csp';

/**
 * Next 16 "proxy" (formerly middleware): adds the per-request nonce CSP to pages.
 *
 * The REQUEST header `content-security-policy` is only Next's input for stamping the nonce on its own
 * scripts (browsers never see it; client-supplied values are overwritten). The RESPONSE header decides
 * enforce vs report-only. Pages are rendered per request for this (src/app/layout.tsx), since a static
 * page has no request to take a nonce from. /api (the Render gateway) and build assets are not matched.
 */
export function proxy(request: NextRequest) {
  const nonce = newNonce();
  const csp = strictCsp(nonce, { dev: process.env.NODE_ENV !== 'production' });
  const mode = cspMode(process.env);

  const headers = new Headers(request.headers);
  headers.delete('content-security-policy-report-only');
  headers.set('content-security-policy', csp);
  headers.set(CSP_NONCE_HEADER, nonce);

  const res = NextResponse.next({ request: { headers } });
  res.headers.set(mode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only', csp);
  return res;
}

export const config = {
  matcher: [
    {
      source: '/((?!api/|_next/static|_next/image|csp-report|favicon.ico|icon|apple-icon).*)',
      // Router prefetches carry no HTML to protect.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
