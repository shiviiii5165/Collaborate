/**
 * Strict nonce CSP (src/lib/security/csp.ts, src/proxy.ts) and the CSP report collector
 * (src/app/csp-report/route.ts). Pure functions and the route handler, in process; no network.
 *
 * Run: npx tsx tests/csp_and_report_collector.test.mjs
 */
import assert from 'node:assert';

const { strictCsp, cspMode, newNonce } = await import('../src/lib/security/csp.ts');
const { overBudget, MAX_POSTS_PER_WINDOW, WINDOW_MS } = await import('../src/lib/security/report-budget.ts');
const { POST } = await import('../src/app/csp-report/route.ts');

let passed = 0;
let total = 0;
async function test(title, fn) {
  total++;
  process.stdout.write(`  [TEST ${total}] ${title}... `);
  try {
    await fn();
    passed++;
    console.log('PASSED');
  } catch (err) {
    console.log('FAILED');
    console.error(err);
  }
}
const directive = (csp, name) => csp.split(';').map((d) => d.trim()).find((d) => d.split(' ')[0] === name) ?? '';

console.log('=== CSP and report collector ===');

await test('production policy: script-src is nonce + strict-dynamic, never unsafe-inline/unsafe-eval', () => {
  const n = newNonce();
  const csp = strictCsp(n, { dev: false });
  assert.strictEqual(directive(csp, 'script-src'), `script-src 'self' 'nonce-${n}' 'strict-dynamic'`);
  assert.ok(!csp.includes('unsafe-eval'));
  assert.strictEqual(directive(csp, 'script-src-attr'), "script-src-attr 'none'");
  for (const d of ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'", 'upgrade-insecure-requests', 'report-uri /csp-report']) {
    assert.ok(csp.includes(d), d);
  }
  assert.ok(!csp.includes('report-to'), 'report-to is not used (delivery unverified)');
  assert.ok(!/\b(ws|wss|http):(?!\/\/)/.test(directive(csp, 'connect-src')), 'no scheme-wide connect-src in production');
});

await test('development policy adds only unsafe-eval (React dev) and ws: for HMR', () => {
  const csp = strictCsp(newNonce(), { dev: true });
  assert.ok(directive(csp, 'script-src').endsWith("'unsafe-eval'"));
  assert.ok(directive(csp, 'connect-src').includes('ws:'));
  assert.ok(!csp.includes('upgrade-insecure-requests'));
});

await test('a malformed nonce is refused (no header injection through the nonce)', () => {
  assert.throws(() => strictCsp("abc'; script-src *", { dev: false }));
  assert.throws(() => strictCsp('short', { dev: false }));
});

await test('nonces are unique and 128-bit', () => {
  const seen = new Set(Array.from({ length: 200 }, () => newNonce()));
  assert.strictEqual(seen.size, 200);
  assert.strictEqual(Buffer.from(newNonce(), 'base64').length, 16);
});

await test('mode: report-only in production by default, enforce on previews, explicit setting wins', () => {
  assert.strictEqual(cspMode({ VERCEL_ENV: 'production' }), 'report-only');
  assert.strictEqual(cspMode({}), 'report-only');
  assert.strictEqual(cspMode({ VERCEL_ENV: 'preview' }), 'enforce');
  assert.strictEqual(cspMode({ VERCEL_ENV: 'production', COLLABORATE_CSP_MODE: 'enforce' }), 'enforce');
  assert.strictEqual(cspMode({ VERCEL_ENV: 'preview', COLLABORATE_CSP_MODE: 'report-only' }), 'report-only');
  assert.strictEqual(cspMode({ COLLABORATE_CSP_MODE: 'bogus' }), 'report-only');
});

await test('report budget: one client gets MAX_POSTS_PER_WINDOW per window, then is dropped until the window ends', () => {
  const t0 = 1_000_000;
  for (let i = 0; i < MAX_POSTS_PER_WINDOW; i++) assert.strictEqual(overBudget('client-a', t0 + i), false);
  assert.strictEqual(overBudget('client-a', t0 + 100), true);
  assert.strictEqual(overBudget('client-b', t0 + 100), false, 'other clients are unaffected');
  assert.strictEqual(overBudget('client-a', t0 + WINDOW_MS + 1), false, 'a new window resets');
});

function capture(fn) {
  const lines = [];
  const orig = console.warn;
  console.warn = (...a) => lines.push(a.join(' '));
  return Promise.resolve(fn()).then((r) => ((console.warn = orig), { r, lines }), (e) => ((console.warn = orig), Promise.reject(e)));
}
const post = (body, headers = {}) =>
  POST(new Request('https://collaborate.aitathastu.com/csp-report', { method: 'POST', headers: { 'x-real-ip': `198.51.100.${Math.floor(Math.random() * 250)}`, ...headers }, body }));

await test('legacy application/csp-report: 204, logs directive + origins + path only (no query, tokens or emails)', async () => {
  const { r, lines } = await capture(() =>
    post(JSON.stringify({ 'csp-report': { 'document-uri': 'https://collaborate.aitathastu.com/feed?token=SECRET1', 'effective-directive': 'script-src-elem', 'blocked-uri': 'https://evil.example/x.js?email=a@b.c', 'script-sample': 'steal(SECRET2)' } }), { 'content-type': 'application/csp-report' }),
  );
  assert.strictEqual(r.status, 204);
  assert.strictEqual(lines.length, 1);
  const logged = lines[0];
  for (const leak of ['SECRET1', 'SECRET2', 'a@b.c', 'token=', 'x.js', 'steal']) assert.ok(!logged.includes(leak), `leaked ${leak}`);
  assert.ok(logged.includes('"blocked":"https://evil.example"') && logged.includes('"path":"/feed"') && logged.includes('script-src-elem'));
});

await test('Reporting API application/reports+json: only csp-violation entries are logged, at most 20', async () => {
  const many = Array.from({ length: 30 }, () => ({ type: 'csp-violation', body: { documentURL: 'https://collaborate.aitathastu.com/x', effectiveDirective: 'connect-src', blockedURL: 'https://api.other.example/v1', disposition: 'report' } }));
  const { r, lines } = await capture(() => post(JSON.stringify([{ type: 'deprecation', body: { id: 'x' } }, ...many]), { 'content-type': 'application/reports+json' }));
  assert.strictEqual(r.status, 204);
  assert.strictEqual(lines.length, 20);
});

await test('oversized, malformed and non-report bodies: 204 and nothing logged', async () => {
  for (const [body, headers] of [['x'.repeat(40_000), {}], ['not json', {}], [JSON.stringify({ hello: 'world' }), {}], ['{}', { 'content-length': '999999' }]]) {
    const { r, lines } = await capture(() => post(body, headers));
    assert.strictEqual(r.status, 204);
    assert.strictEqual(lines.length, 0, `logged for ${String(body).slice(0, 20)}`);
  }
});

await test('the collector answers no-store and exposes nothing', async () => {
  const r = await post('{}');
  assert.strictEqual(r.headers.get('cache-control'), 'no-store');
  assert.strictEqual(await r.text(), '');
});

console.log(`=== ${passed}/${total} passed ===`);
if (passed !== total) process.exit(1);
