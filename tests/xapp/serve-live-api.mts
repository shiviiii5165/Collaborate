/**
 * Cross-app journey API (ai-tathastu load/xapp-journey.mts): the real Collaborate API with LIVE AI Tathastu SSO
 * against a LOCAL AI Tathastu, on an isolated local store (never data/collaborate.db.json). Registers a second
 * student and an admin through the real register route, writes their credentials to XAPP_ACCOUNTS, then listens.
 * Every AIT_* variable comes from the caller; COLLABORATE_DEPLOY_ENV=staging makes the staging-isolation guard
 * refuse any production AI Tathastu endpoint.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collaborate-xapp-'));
process.env.COLLABORATE_DATA_FILE = path.join(dir, 'collaborate.db.json');
process.env.COLLABORATE_ALLOW_LOCAL_STORAGE = 'true';
delete process.env.COLLABORATE_ENABLE_FIXTURES;
delete process.env.DATABASE_URL;

const { buildServer } = await import('../../apps/api/src/server');
const { durableDb } = await import('../../src/lib/db/index');
const { getConfigDiagnostics } = await import('../../src/integrations/tathastu/config');

const diag = getConfigDiagnostics();
if (!diag.ssoEnabled) throw new Error(`live SSO is not enabled: ${JSON.stringify({ mode: diag.mode, missing: diag.missingSsoVariables, staging: diag.stagingViolations })}`);

const app = buildServer();
const PASSWORD = 'xapp-pass-1234';
const suffix = Math.random().toString(36).slice(2, 8);
async function register(fullName: string, local: string) {
  const email = `${local}_${suffix}@students.pubtest-college.ac.in`;
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ email, password: PASSWORD, fullName }) });
  if (r.statusCode !== 201) throw new Error(`register ${local}: ${r.statusCode} ${r.body}`);
  return { id: JSON.parse(r.body).member.id as string, email, password: PASSWORD };
}
const viewer = await register('Meera Iyer', 'meera');
const admin = await register('Ops Admin', 'ops');
durableDb.saveMember({ ...durableDb.getMemberById(admin.id)!, role: 'admin' });
fs.writeFileSync(process.env.XAPP_ACCOUNTS!, JSON.stringify({ viewer, admin }));

const port = Number(process.env.PORT ?? 4500);
await app.listen({ port, host: '127.0.0.1' });
console.log(`[xapp api] listening on ${port}, live SSO enabled, deploy env ${diag.deployEnv}`);
