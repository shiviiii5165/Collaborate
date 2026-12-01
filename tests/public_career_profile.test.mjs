/**
 * Public career profiles (/p/<handle>, owner decision 2026-12-02), tested as each kind of visitor:
 * anonymous, another student, the owner, and an admin. The owner's career data arrives through the real import path
 * (parseProjectionV1 → applyImportedProjection), so the contract and the ownership merge are exercised too.
 * In-process Fastify inject; isolated local store; no network.
 *
 * Run: npx tsx --import ./tests/setup-isolated-db.mjs tests/public_career_profile.test.mjs
 */
import assert from 'node:assert';
import crypto from 'node:crypto';

process.env.COLLABORATE_ALLOW_LOCAL_STORAGE = 'true';
delete process.env.COLLABORATE_ENABLE_FIXTURES;

const { buildServer } = await import('../apps/api/src/server.ts');
const { durableDb } = await import('../src/lib/db/index.ts');
const { parseProjectionV1 } = await import('../src/integrations/tathastu/contract/projection-v1.ts');
const { applyImportedProjection } = await import('../src/modules/profile/ownership.ts');

const app = buildServer();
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
    process.exitCode = 1;
  }
}
const J = (r) => JSON.parse(r.body);
const call = (cookie) => (method, url, payload) =>
  app.inject({
    method,
    url,
    headers: { ...(cookie ? { cookie } : {}), ...(payload !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: payload !== undefined ? JSON.stringify(payload) : undefined,
    remoteAddress: '203.0.113.7',
  });
const anon = call(null);
const PASSWORD = 'public-pass-1234';
async function register(name) {
  // Not a reserved test domain: the account must behave like a real student's.
  const email = `pp_${crypto.randomBytes(5).toString('hex')}@students.pubtest-college.ac.in`;
  const r = await anon('POST', '/api/auth/register', { email, password: PASSWORD, fullName: name });
  assert.strictEqual(r.statusCode, 201, r.body);
  return { id: J(r).member.id, email, call: call(String(r.headers['set-cookie']).split(';')[0]) };
}

const owner = await register('Asha Rao');
const student = await register('Ravi Kumar');
const named = await register('Meera Iyer');
const adminUser = await register('Ops Admin');
durableDb.saveMember({ ...durableDb.getMemberById(adminUser.id), role: 'admin' });
const login = await anon('POST', '/api/auth/login', { email: adminUser.email, password: PASSWORD });
const admin = { ...adminUser, call: call(String(login.headers['set-cookie']).split(';')[0]) };

// What AI Tathastu sends for Asha (ProfessionalProjectionV1 with the 2026-12 goals.market addition).
const projection = parseProjectionV1(
  {
    schema: 'ProfessionalProjectionV1',
    version: 1,
    audience: 'collaborate',
    generatedAt: new Date().toISOString(),
    identity: { id: 'ait-user-secret-id-123', email: owner.email, name: 'Asha Rao', headline: 'Final-year CSE student', avatarUrl: null, careerRole: { id: 'ai_engineer', label: 'AI Engineer' }, careerRoleOther: null, location: { city: 'Pune', country: 'India' } },
    education: [{ institution: 'Pune Institute', degree: 'B.Tech', fieldOfStudy: 'CSE', dates: '2022-2026', grade: '9.1 CGPA', sources: ['resume'] }],
    skills: {
      items: [
        { name: 'Python', category: 'language', evidenceStrength: 0.9, verified: true, verificationStatus: 'verified', sources: ['github'], proficiency: 78, level: 'Proficient' },
        { name: 'PyTorch', category: 'ml', evidenceStrength: 0.6, verified: false, verificationStatus: 'claimed', sources: ['resume'], proficiency: 55, level: 'Working' },
        { name: 'Docker', category: 'devops', evidenceStrength: 0.2, verified: false, verificationStatus: 'claimed', sources: ['resume'], proficiency: null, level: null },
      ],
      erisReadiness: null,
    },
    projects: [{ key: 'p_1', title: 'RAG study assistant', description: 'Answers questions over lecture notes. Contact asha@example.com or +91 98765 43210.', technologies: ['Python', 'LangChain'], links: ['https://github.com/asha/rag-assistant', 'javascript:alert(1)'], status: 'completed', sources: ['github'] }],
    experience: [{ organization: 'Acme AI', role: 'ML Intern', dates: '2025', description: 'Built evals', sources: ['resume'] }],
    achievements: [{ type: 'certification', title: 'AWS Cloud Practitioner', issuer: 'AWS', date: '2025', description: null, url: null, sources: ['resume'] }],
    activity: {
      connectedSources: ['github', 'leetcode', 'kaggle'],
      github: {
        repositories: 14,
        recent: [
          { name: 'asha/rag-assistant', url: 'https://github.com/asha/rag-assistant', stars: 12, languages: ['Python'], lastCommitAt: '2026-11-20T10:00:00Z' },
          { name: 'not-github', url: 'https://evil.example/x', stars: 0, languages: [], lastCommitAt: '2026-11-19T10:00:00Z' },
        ],
      },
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
        roadmap: { steps: [{ stage: 'core', skill: 'Model Deployment', why: 'Named in 41% of AI Engineer JDs', share: '41%' }], projects: [{ title: 'Deploy the RAG assistant', why: 'Proves deployment', uses: ['Docker', 'FastAPI'] }] },
      },
    },
    privacy: { scopes: { skills: true, projects: true, activity: true, eris: true }, masked: [], hiddenProjects: 0, consentUpdatedAt: null },
  },
  'collaborate',
);
{
  const m = { ...durableDb.getMemberById(owner.id), tathastu_user_id: 'ait-user-secret-id-123', isLinkedWithTathastu: true, phone: '+91 98765 43210' };
  applyImportedProjection(m, projection);
  durableDb.saveMember(m);
}

const me = J(await owner.call('GET', '/api/me/public-profile'));
const HANDLE = me.handle;

await test('every student gets a public profile by default with a random handle and the exact notice', async () => {
  assert.match(HANDLE, /^asha-rao-[a-z0-9]{8}$/);
  assert.strictEqual(me.path, `/p/${HANDLE}`);
  assert.strictEqual(me.isPublic, true);
  assert.strictEqual(me.notice, 'Your career profile is publicly visible to other students and anyone with its link.');
  assert.ok(!HANDLE.includes(owner.id) && !HANDLE.includes(owner.email.split('@')[0]));
});

await test('anonymous visitor: opens the profile with no sign-in and sees the career sections', async () => {
  const r = await anon('GET', `/api/public/profiles/${HANDLE}`);
  assert.strictEqual(r.statusCode, 200, r.body);
  const { profile: p, viewer } = J(r);
  assert.deepStrictEqual(viewer, { signedIn: false, isOwner: false, canReport: false });
  assert.strictEqual(p.careerRole, 'AI Engineer');
  assert.deepStrictEqual(p.skills.slice(0, 3).map((s) => [s.name, s.basis]), [['Python', 'verified'], ['PyTorch', 'assessed'], ['Docker', 'listed']]);
  assert.deepStrictEqual(p.gaps, [{ skill: 'Model Deployment', priority: 'High' }]);
  assert.strictEqual(p.market.basis, '2,914 deduplicated JDs from 1,602 companies');
  assert.deepStrictEqual(p.market.mustHave.map((s) => [s.skill, s.share, s.have]), [['Python', '85%', true], ['Model Deployment', '41%', false]]);
  assert.strictEqual(p.market.roadmap.steps[0].skill, 'Model Deployment');
  assert.deepStrictEqual(p.github.recent.map((x) => x.url), ['https://github.com/asha/rag-assistant']); // non-GitHub link dropped
  assert.strictEqual(p.github.publicRepositories, 14);
  assert.deepStrictEqual(p.coding[0].solved, { total: 240, easy: 120, medium: 100, hard: 20 });
  assert.strictEqual(p.coding[0].profileUrl, 'https://leetcode.com/u/asha');
  assert.ok(p.connectedSources.includes('kaggle'));
  assert.strictEqual(p.projects[0].title, 'RAG study assistant');
  assert.deepStrictEqual(p.projects[0].links, ['https://github.com/asha/rag-assistant']); // javascript: link dropped
});

await test('anonymous visitor: no email, phone, internal ids, tokens, scopes, grades or contact links anywhere in the response', async () => {
  const body = (await anon('GET', `/api/public/profiles/${HANDLE}`)).body;
  for (const secret of [owner.email, owner.id, 'ait-user-secret-id-123', 'asha@example.com', '98765', '9.1 CGPA', 'passwordHash', 'sessionVersion', 'scopes', 'tathastu_user_id', 'importedProfile']) {
    assert.ok(!body.includes(secret), `public response leaks ${secret}`);
  }
  assert.ok(body.includes('[removed]')); // contact details inside free text are scrubbed
});

await test('anonymous visitor: read-only; cannot change the profile, read the owner settings, or report without signing in', async () => {
  assert.strictEqual((await anon('PUT', '/api/me/public-profile', { isPublic: false })).statusCode, 401);
  assert.strictEqual((await anon('GET', '/api/me/public-profile')).statusCode, 401);
  assert.strictEqual((await anon('PUT', '/api/profiles', { id: owner.id, headline: 'hacked' })).statusCode, 401);
  assert.strictEqual((await anon('POST', `/api/public/profiles/${HANDLE}/report`, { reason: 'spam' })).statusCode, 401);
  assert.strictEqual(durableDb.getMemberById(owner.id).careerProfilePublic, undefined);
});

await test('another student: sees the same public profile, cannot change it, and can report it once', async () => {
  const r = await student.call('GET', `/api/public/profiles/${HANDLE}`);
  assert.strictEqual(r.statusCode, 200);
  assert.deepStrictEqual(J(r).viewer, { signedIn: true, isOwner: false, canReport: true });
  assert.strictEqual(J(r).owner, undefined);
  assert.strictEqual((await student.call('PUT', '/api/profiles', { id: owner.id, headline: 'hacked' })).statusCode, 403);
  assert.strictEqual((await student.call('POST', '/api/admin/public-profiles/' + HANDLE, { action: 'hide' })).statusCode, 403);
  const rep = await student.call('POST', `/api/public/profiles/${HANDLE}/report`, { reason: 'Fake credentials' });
  assert.strictEqual(rep.statusCode, 200, rep.body);
  assert.ok(J(rep).reportId);
  assert.strictEqual(J(await student.call('POST', `/api/public/profiles/${HANDLE}/report`, { reason: 'again' })).duplicate, true);
});

await test('view statistics: anonymous views are counts only; a viewer is named only after opting in', async () => {
  const before = J(await owner.call('GET', '/api/me/public-profile')).views;
  assert.strictEqual(before.anonymous, 3, JSON.stringify(before)); // anonymous visitor x2 (tests 2-3) + Ravi (not opted in)
  assert.deepStrictEqual(before.viewers, []);
  // Meera views without opting in: anonymous.
  await named.call('GET', `/api/public/profiles/${HANDLE}`);
  let s = J(await owner.call('GET', '/api/me/public-profile')).views;
  assert.strictEqual(s.anonymous, before.anonymous + 1);
  assert.deepStrictEqual(s.viewers, []);
  // Meera opts in, views again: now she is listed, by name and public handle only.
  assert.strictEqual((await named.call('PUT', '/api/me/public-profile', { identifyWhenViewing: true })).statusCode, 200);
  await named.call('GET', `/api/public/profiles/${HANDLE}`);
  s = J(await owner.call('GET', '/api/me/public-profile')).views;
  assert.strictEqual(s.viewers.length, 1);
  assert.strictEqual(s.viewers[0].fullName, 'Meera Iyer');
  assert.ok(!JSON.stringify(s.viewers).includes(named.id) && !JSON.stringify(s.viewers).includes(named.email));
  assert.strictEqual(s.total, s.anonymous + s.identified);
  // The owner's own visits are not counted.
  const t = s.total;
  await owner.call('GET', `/api/public/profiles/${HANDLE}`);
  assert.strictEqual(J(await owner.call('GET', '/api/me/public-profile')).views.total, t);
});

await test('owner: Private takes the profile off the link and discovery for everyone else; Public restores it', async () => {
  const r = await owner.call('PUT', '/api/me/public-profile', { isPublic: false });
  assert.strictEqual(r.statusCode, 200, r.body);
  assert.strictEqual(J(r).isPublic, false);
  assert.strictEqual((await anon('GET', `/api/public/profiles/${HANDLE}`)).statusCode, 404);
  assert.strictEqual((await student.call('GET', `/api/public/profiles/${HANDLE}`)).statusCode, 404);
  assert.strictEqual((await student.call('GET', `/api/profiles?id=${owner.id}`)).statusCode, 403);
  const own = await owner.call('GET', `/api/public/profiles/${HANDLE}`);
  assert.strictEqual(own.statusCode, 200);
  assert.deepStrictEqual(J(own).owner, { isPublic: false, hiddenByModeration: false });
  assert.strictEqual((await owner.call('PUT', '/api/me/public-profile', { isPublic: true })).statusCode, 200);
  assert.strictEqual((await anon('GET', `/api/public/profiles/${HANDLE}`)).statusCode, 200);
});

await test('owner: invalid or extra fields are refused; the switch cannot be set through profile edits', async () => {
  assert.strictEqual((await owner.call('PUT', '/api/me/public-profile', { isPublic: 'no' })).statusCode, 400);
  assert.strictEqual((await owner.call('PUT', '/api/me/public-profile', { isPublic: true, role: 'admin' })).statusCode, 400);
  await owner.call('PUT', '/api/profiles', { careerProfilePublic: false, publicHandle: 'chosen-handle-aaaaaaaa' });
  const m = durableDb.getMemberById(owner.id);
  assert.notStrictEqual(m.careerProfilePublic, false);
  assert.strictEqual(m.publicHandle, HANDLE);
  assert.strictEqual(m.role ?? 'member', 'member');
});

await test('admin: sees the reported profile with its report, hides it (reports closed, audited), and restores it', async () => {
  const list = J(await admin.call('GET', '/api/admin/public-profiles'));
  const item = list.items.find((i) => i.handle === HANDLE);
  assert.ok(item, JSON.stringify(list));
  assert.strictEqual(item.openReports, 1);
  assert.match(item.reports[0].reason, /Fake credentials/);
  const hide = await admin.call('POST', `/api/admin/public-profiles/${HANDLE}`, { action: 'hide', note: 'Credentials not verifiable' });
  assert.strictEqual(hide.statusCode, 200, hide.body);
  assert.strictEqual(J(hide).closedReports, 1);
  assert.strictEqual((await anon('GET', `/api/public/profiles/${HANDLE}`)).statusCode, 404);
  assert.strictEqual(J(await owner.call('GET', '/api/me/public-profile')).hiddenByModeration, true);
  // The owner cannot undo a moderator's decision with the Public switch.
  await owner.call('PUT', '/api/me/public-profile', { isPublic: true });
  assert.strictEqual((await anon('GET', `/api/public/profiles/${HANDLE}`)).statusCode, 404);
  // Admins can still open it; members never see reviewer ids or notes.
  assert.strictEqual((await admin.call('GET', `/api/public/profiles/${HANDLE}`)).statusCode, 200);
  assert.ok(!(await owner.call('GET', '/api/auth/me')).body.includes('Credentials not verifiable'));
  const after = J(await admin.call('GET', '/api/admin/public-profiles?status=all')).items.find((i) => i.handle === HANDLE);
  assert.strictEqual(after.hiddenByModeration, true);
  assert.strictEqual(after.audit[0].action, 'hide');
  assert.strictEqual(after.audit[0].note, 'Credentials not verifiable');
  assert.strictEqual(after.reports[0].status, 'resolved');
  assert.strictEqual((await admin.call('POST', `/api/admin/public-profiles/${HANDLE}`, { action: 'unhide' })).statusCode, 200);
  assert.strictEqual((await anon('GET', `/api/public/profiles/${HANDLE}`)).statusCode, 200);
  assert.strictEqual((await admin.call('POST', `/api/admin/public-profiles/${HANDLE}`, { action: 'delete' })).statusCode, 400);
});

await test('unknown, malformed and guessed handles are 404; admins and under-18 profiles are never public', async () => {
  for (const h of ['nobody-aaaaaaaa', '../../etc', owner.id, 'ASHA-RAO-AAAAAAAA']) {
    assert.strictEqual((await anon('GET', `/api/public/profiles/${encodeURIComponent(h)}`)).statusCode, 404, h);
  }
  const adminHandle = J(await admin.call('GET', '/api/me/public-profile')).handle;
  assert.strictEqual((await anon('GET', `/api/public/profiles/${adminHandle}`)).statusCode, 404);
  const minor = await register('Young Student');
  const minorHandle = J(await minor.call('GET', '/api/me/public-profile')).handle;
  durableDb.saveMember({ ...durableDb.getMemberById(minor.id), isUnder18: true });
  assert.strictEqual((await anon('GET', `/api/public/profiles/${minorHandle}`)).statusCode, 404);
  assert.strictEqual((await student.call('GET', `/api/public/profiles/${minorHandle}`)).statusCode, 404);
});

await test('a blocked member cannot open the profile of the member who blocked them', async () => {
  const blocker = await register('Blocking Member');
  const handle = J(await blocker.call('GET', '/api/me/public-profile')).handle;
  durableDb.blockMember(blocker.id, student.id);
  assert.strictEqual((await student.call('GET', `/api/public/profiles/${handle}`)).statusCode, 404);
  assert.strictEqual((await anon('GET', `/api/public/profiles/${handle}`)).statusCode, 200);
});

await test('anonymous reads are rate limited per address', async () => {
  const hit = (ip) => app.inject({ method: 'GET', url: `/api/public/profiles/${HANDLE}`, remoteAddress: ip });
  let last = 0;
  for (let i = 0; i < 125; i++) last = (await hit('198.51.100.9')).statusCode;
  assert.strictEqual(last, 429);
  assert.strictEqual((await hit('198.51.100.10')).statusCode, 200);
});

console.log(`\n${passed}/${total} passed`);
