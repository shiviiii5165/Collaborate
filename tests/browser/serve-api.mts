/**
 * Browser-test API: an isolated local store (never data/collaborate.db.json), seeded with a student whose career data
 * arrives through the real AI Tathastu import path, another student and an admin. Writes the accounts and the
 * student's public handle to COLLABORATE_E2E_FIXTURES for the specs, then listens like apps/api/src/index.ts.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collaborate-e2e-'));
process.env.COLLABORATE_DATA_FILE = path.join(dir, 'collaborate.db.json');
process.env.COLLABORATE_ALLOW_LOCAL_STORAGE = 'true';
delete process.env.COLLABORATE_ENABLE_FIXTURES;
delete process.env.DATABASE_URL;

const { buildServer } = await import('../../apps/api/src/server');
const { durableDb } = await import('../../src/lib/db/index');
const { parseProjectionV1 } = await import('../../src/integrations/tathastu/contract/projection-v1');
const { applyImportedProjection } = await import('../../src/modules/profile/ownership');

const app = buildServer();
const PASSWORD = 'browser-pass-1234';
const suffix = Math.random().toString(36).slice(2, 8);
async function register(fullName: string, local: string) {
  const email = `${local}_${suffix}@students.pubtest-college.ac.in`;
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ email, password: PASSWORD, fullName }) });
  if (r.statusCode !== 201) throw new Error(`register ${local}: ${r.statusCode} ${r.body}`);
  return { id: JSON.parse(r.body).member.id as string, email };
}

const owner = await register('Asha Rao', 'asha');
const student = await register('Ravi Kumar', 'ravi');
const admin = await register('Ops Admin', 'ops');
durableDb.saveMember({ ...durableDb.getMemberById(admin.id)!, role: 'admin' });

const projection = parseProjectionV1(
  {
    schema: 'ProfessionalProjectionV1',
    version: 1,
    audience: 'collaborate',
    generatedAt: new Date().toISOString(),
    identity: { id: 'ait-e2e-subject', email: owner.email, name: 'Asha Rao', headline: 'Final-year CSE student', avatarUrl: null, careerRole: { id: 'ai_engineer', label: 'AI Engineer' }, careerRoleOther: null, location: { city: 'Pune', country: 'India' } },
    education: [],
    skills: {
      items: [
        { name: 'Python', category: 'language', evidenceStrength: 0.9, verified: true, verificationStatus: 'verified', sources: ['github'], proficiency: 78, level: 'Proficient' },
        { name: 'PyTorch', category: 'ml', evidenceStrength: 0.6, verified: false, verificationStatus: 'claimed', sources: ['resume'], proficiency: 55, level: 'Working' },
        { name: 'Docker', category: 'devops', evidenceStrength: 0.2, verified: false, verificationStatus: 'claimed', sources: ['resume'], proficiency: null, level: null },
      ],
      erisReadiness: null,
    },
    projects: [{ key: 'p_1', title: 'RAG study assistant', description: 'Answers questions over lecture notes.', technologies: ['Python'], links: ['https://github.com/asha/rag-assistant'], status: 'completed', sources: ['github'] }],
    experience: [],
    achievements: [],
    activity: {
      connectedSources: ['github', 'leetcode'],
      github: { repositories: 14, recent: [{ name: 'asha/rag-assistant', url: 'https://github.com/asha/rag-assistant', stars: 12, languages: ['Python'], lastCommitAt: '2026-11-20T10:00:00Z' }] },
      profileUpdatedAt: '2026-11-25T00:00:00Z',
      coding: [{ source: 'leetcode', solved: { total: 240, easy: 120, medium: 100, hard: 20 }, contest: { rating: 1688, attended: 9, topPercentage: 18.5 }, profileRef: 'leetcode.com/u/asha' }],
    },
    goals: {
      targetRole: { id: 'ai_engineer', label: 'AI Engineer' },
      needs: [{ skill: 'Model Deployment', priority: 'High', state: 'missing', expectedLevel: 'Working' }],
      assessed: true,
      assessedAt: '2026-11-25T00:00:00Z',
      collaborationIntents: [],
      market: {
        roleLabel: 'AI Engineer',
        profileVersion: 'v1.3',
        basis: '2,914 deduplicated JDs from 1,602 companies',
        dataQuality: 'normal',
        readiness: { present: { count: 7, of: 12 }, demonstrated: { count: 3, of: 12 } },
        mustHave: [
          { skill: 'Python', share: '85%', have: true, evidence: 'verified' },
          { skill: 'Model Deployment', share: '41%', have: false, evidence: null },
        ],
        missing: [{ skill: 'Model Deployment', share: '41%' }, { skill: 'Kubernetes', share: '28%' }],
        roadmap: { steps: [{ stage: 'core', skill: 'Model Deployment', why: 'Named in 41% of AI Engineer JDs', share: '41%' }], projects: [{ title: 'Deploy the RAG assistant', why: 'Proves deployment', uses: ['Docker'] }] },
      },
    },
    privacy: { scopes: {}, masked: [], hiddenProjects: 0, consentUpdatedAt: null },
  },
  'collaborate',
);
const m = { ...durableDb.getMemberById(owner.id)!, tathastu_user_id: 'ait-e2e-subject', isLinkedWithTathastu: true };
applyImportedProjection(m, projection);
await durableDb.saveMemberAsync(m);
const handle = durableDb.getMemberById(owner.id)!.publicHandle!;

fs.writeFileSync(process.env.COLLABORATE_E2E_FIXTURES!, JSON.stringify({ password: PASSWORD, owner: { ...owner, handle }, student, admin }));
const port = Number(process.env.PORT) || 4410;
await app.listen({ port, host: '127.0.0.1' });
console.log(`[e2e api] listening on ${port}`);
