/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // No next/image remote sources: the app renders avatars with plain <img>. A `hostname: '**'`
  // pattern made /_next/image an open proxy that fetched and resized any HTTPS image.
  // API routing is handled exclusively by the Unified Vercel API Gateway
  // at src/app/api/[[...path]]/route.ts to preserve host-only session cookies,
  // SSE streaming propagation, and cold-start 503 fallback handling.
  // Conflicting duplicate Next.js rewrites are disabled.
  async rewrites() {
    return [];
  },
  // Baseline browser protections (nothing frames Collaborate; AI Tathastu and Avsar send the same set).
  // The enforced CSP below is the baseline for every response (API included). Pages also get the strict
  // per-request nonce policy from src/proxy.ts: report-only in production, enforced on previews.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
      {
        // Vercel's CDN adds `Access-Control-Allow-Origin: *` to pages and assets. Nothing reads them
        // cross-origin, so pin them to our own origin (as AI Tathastu does). /api sets its own CORS.
        source: '/((?!api/).*)',
        headers: [{ key: 'Access-Control-Allow-Origin', value: 'https://collaborate.aitathastu.com' }],
      },
      {
        // Personal data must never sit in a shared or browser cache.
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }],
      },
    ];
  },
};

export default nextConfig;
