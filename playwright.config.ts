/**
 * Browser tests (tests/browser). Two local servers, nothing external: the Fastify API on an isolated, seeded store
 * (tests/browser/serve-api.mts) and the Next.js gateway in front of it, exactly as deployed (Vercel → Render).
 * Run: npx playwright test
 */
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const API_PORT = 4410;
const WEB_PORT = 3410;
export const FIXTURES = path.join(os.tmpdir(), `collaborate-e2e-fixtures-${API_PORT}.json`);
process.env.COLLABORATE_E2E_FIXTURES = FIXTURES;

export default defineConfig({
  testDir: 'tests/browser',
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${WEB_PORT}`, trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npx tsx tests/browser/serve-api.mts',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      // The gateway's exact origin, as production configures its own (src/lib/http/cors-policy.ts).
      env: { PORT: String(API_PORT), COLLABORATE_E2E_FIXTURES: FIXTURES, NODE_ENV: 'development', CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${WEB_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npx next dev -p ${WEB_PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${WEB_PORT}/p/healthcheck-aaaaaaaa`,
      env: { COLLABORATE_BACKEND_URL: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
