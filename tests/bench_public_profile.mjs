/**
 * Latency of GET /api/public/profiles/:handle in-process (Fastify inject, isolated local store; no network, so this is
 * server time only). Prints P50/P95/P99 and throughput for anonymous and signed-in viewers.
 * Run: npx tsx --import ./tests/setup-isolated-db.mjs tests/bench_public_profile.mjs
 */
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';

process.env.COLLABORATE_ALLOW_LOCAL_STORAGE = 'true';
const { buildServer } = await import('../apps/api/src/server.ts');
const app = buildServer();
const reg = async (name) => {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ email: `b_${crypto.randomBytes(4).toString('hex')}@students.pubtest-college.ac.in`, password: 'bench-pass-1234', fullName: name }) });
  return String(r.headers['set-cookie']).split(';')[0];
};
const owner = await reg('Bench Owner');
const viewer = await reg('Bench Viewer');
const handle = JSON.parse((await app.inject({ method: 'GET', url: '/api/me/public-profile', headers: { cookie: owner } })).body).handle;

async function bench(label, cookie, n = 1000) {
  const t = [];
  for (let i = 0; i < 50; i++) await app.inject({ method: 'GET', url: `/api/public/profiles/${handle}`, headers: cookie ? { cookie } : {}, remoteAddress: `10.0.${i}.1` });
  const start = performance.now();
  for (let i = 0; i < n; i++) {
    const s = performance.now();
    const r = await app.inject({ method: 'GET', url: `/api/public/profiles/${handle}`, headers: cookie ? { cookie } : {}, remoteAddress: `10.1.${i % 250}.${Math.floor(i / 250)}` });
    t.push(performance.now() - s);
    if (r.statusCode !== 200) throw new Error(`${r.statusCode} ${r.body}`);
  }
  const total = performance.now() - start;
  t.sort((a, b) => a - b);
  const q = (p) => t[Math.min(t.length - 1, Math.floor(p * t.length))].toFixed(2);
  console.log(`${label}: n=${n} p50=${q(0.5)}ms p95=${q(0.95)}ms p99=${q(0.99)}ms throughput=${(n / (total / 1000)).toFixed(0)} req/s rss=${(process.memoryUsage().rss / 2 ** 20).toFixed(0)}MB`);
}
await bench('anonymous', null);
await bench('signed-in', viewer);
