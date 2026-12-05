/**
 * AES-256-GCM encryption of direct-message text at rest (src/lib/security/field-crypto.ts).
 * Real Postgres engine (PGlite, in-process) behind the durable document store. Never touches a real database.
 *
 * Run: npx tsx tests/field_encryption.test.mjs
 */
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

delete process.env.DATABASE_URL;
process.env.COLLABORATE_ALLOW_LOCAL_STORAGE = 'true';
delete process.env.COLLABORATE_ENABLE_FIXTURES;
const KEY = crypto.randomBytes(32).toString('base64');
process.env.COLLABORATE_DATA_KEY = KEY;
delete process.env.COLLABORATE_DATA_KEY_PREVIOUS;

const MIGRATIONS = path.join(process.cwd(), 'src', 'lib', 'db', 'migrations');
const pg = await PGlite.create();
for (const f of fs.readdirSync(MIGRATIONS).filter((x) => /^\d{3}_.+\.sql$/.test(x)).sort()) {
  await pg.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8').replace(/CREATE EXTENSION[^;]+;/gi, ''));
}
let tail = Promise.resolve();
const acquire = () => {
  let release;
  const next = new Promise((r) => (release = r));
  const ready = tail.then(() => release);
  tail = tail.then(() => next);
  return ready;
};
const pool = {
  async query(sql, params = []) {
    const release = await acquire();
    try {
      const r = await pg.query(sql, params);
      return { ...r, rowCount: r.affectedRows ?? r.rows?.length ?? 0 };
    } finally {
      release();
    }
  },
  async connect() {
    const release = await acquire();
    return { query: (sql, params = []) => pg.query(sql, params), release };
  },
};
globalThis.__collaborate_durable_db_options__ = { pool };
const fc = await import('../src/lib/security/field-crypto.ts');
const { DurableCollaborateDatabase } = await import('../src/lib/db/index.ts');
const { encryptPrivateFields } = await import('../src/lib/db/encrypt-private-fields.ts');
const { buildServer } = await import('../apps/api/src/server.ts');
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
const callAs = (cookie) => (method, url, payload) =>
  app.inject({ method, url, headers: { cookie, ...(payload !== undefined ? { 'content-type': 'application/json' } : {}) }, payload: payload !== undefined ? JSON.stringify(payload) : undefined });
async function register(name) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ email: `fe_${crypto.randomBytes(4).toString('hex')}@example.invalid`, password: 'field-enc-pass-1', fullName: name }) });
  assert.strictEqual(r.statusCode, 201, r.body);
  return { id: J(r).member.id, call: callAs(String(r.headers['set-cookie']).split(';')[0]) };
}
const withKeys = (current, previous, fn) => {
  const saved = [process.env.COLLABORATE_DATA_KEY, process.env.COLLABORATE_DATA_KEY_PREVIOUS];
  current === undefined ? delete process.env.COLLABORATE_DATA_KEY : (process.env.COLLABORATE_DATA_KEY = current);
  previous === undefined ? delete process.env.COLLABORATE_DATA_KEY_PREVIOUS : (process.env.COLLABORATE_DATA_KEY_PREVIOUS = previous);
  try {
    return fn();
  } finally {
    process.env.COLLABORATE_DATA_KEY = saved[0];
    saved[1] === undefined ? delete process.env.COLLABORATE_DATA_KEY_PREVIOUS : (process.env.COLLABORATE_DATA_KEY_PREVIOUS = saved[1]);
  }
};

console.log('\n=== Field encryption (AES-256-GCM) ===');

await test('round trip; fresh IV per value; AAD binds row and field; tamper detected', () => {
  const a = fc.sealField('secret plan', 'aad:1');
  const b = fc.sealField('secret plan', 'aad:1');
  assert.ok(a.startsWith('enc:v1:') && a !== b, 'random IV');
  assert.ok(!a.includes('secret'), 'no plaintext');
  assert.strictEqual(fc.openField(a, 'aad:1'), 'secret plan');
  assert.throws(() => fc.openField(a, 'aad:2'), fc.FieldCryptoError, 'moved to another row');
  const raw = Buffer.from(a.slice(7), 'base64');
  raw[20] ^= 1;
  assert.throws(() => fc.openField('enc:v1:' + raw.toString('base64'), 'aad:1'), fc.FieldCryptoError, 'tampered');
  assert.strictEqual(fc.openField('legacy plaintext', 'aad:1'), 'legacy plaintext', 'legacy readable');
  const tag = Buffer.from(a.slice(7), 'base64');
  tag[tag.length - 1] ^= 1;
  assert.throws(() => fc.openField('enc:v1:' + tag.toString('base64'), 'aad:1'), fc.FieldCryptoError, 'bad tag');
  for (const corrupt of ['enc:v1:', 'enc:v1:!!!', 'enc:v9:AAAA', 'enc:v1:' + Buffer.from([9, 1, 2]).toString('base64')]) {
    assert.throws(() => fc.openField(corrupt, 'aad:1'), fc.FieldCryptoError, `corrupt ${corrupt} is never plaintext`);
  }
  // User text that looks like ciphertext is encrypted like any other text and comes back unchanged.
  assert.strictEqual(fc.openField(fc.sealField('enc:v1:hello', 'aad:1'), 'aad:1'), 'enc:v1:hello');
  // Key id is embedded and stable per key.
  assert.strictEqual(fc.currentKeyId().length, 8);
  assert.strictEqual(Buffer.from(a.slice(7), 'base64').subarray(1, 5).toString('hex'), fc.currentKeyId());
});

await test('random IVs do not repeat (20,000 encryptions)', () => {
  const seen = new Set();
  for (let i = 0; i < 20000; i++) {
    const iv = Buffer.from(fc.sealField('x', 'a').slice(7), 'base64').subarray(5, 17).toString('hex');
    assert.ok(!seen.has(iv), 'IV repeated');
    seen.add(iv);
  }
});

await test('production fails closed: no key or a bad key refuses to store private text', () => {
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    withKeys(undefined, undefined, () => {
      assert.throws(() => fc.sealField('secret', 'a'), /refusing to store private text unencrypted/);
      assert.throws(() => fc.sealDocumentJson('message', 'm1', JSON.stringify({ id: 'm1', content: 'secret' })), fc.FieldCryptoError);
      // Non-private collections are untouched.
      assert.strictEqual(fc.sealDocumentJson('member', 'u1', '{"id":"u1"}'), '{"id":"u1"}');
    });
    withKeys('short', undefined, () => assert.throws(() => fc.sealField('secret', 'a'), /32 bytes/));
    assert.ok(fc.sealField('secret', 'a').startsWith('enc:v1:'), 'with the key, production encrypts');
  } finally {
    process.env.NODE_ENV = env;
  }
  // Outside production without a key: plaintext (development), but never text that looks like ciphertext.
  withKeys(undefined, undefined, () => {
    assert.strictEqual(fc.sealField('dev text', 'a'), 'dev text');
    assert.throws(() => fc.sealField('enc:v1:x', 'a'), fc.FieldCryptoError);
  });
});

await test('wrong key fails; previous key decrypts after rotation; no key cannot read', () => {
  const sealed = fc.sealField('rotate me', 'aad:r');
  const other = crypto.randomBytes(32).toString('base64');
  withKeys(other, undefined, () => assert.throws(() => fc.openField(sealed, 'aad:r'), /key that is not configured/));
  withKeys(KEY, KEY, () => assert.strictEqual(fc.openField(sealed, 'aad:r'), 'rotate me'));
  // After rotation, new writes carry the new key id.
  withKeys(other, KEY, () => assert.notStrictEqual(Buffer.from(fc.sealField('n', 'a').slice(7), 'base64').subarray(1, 5).toString('hex'), Buffer.from(sealed.slice(7), 'base64').subarray(1, 5).toString('hex')));
  withKeys(other, KEY, () => assert.strictEqual(fc.openField(sealed, 'aad:r'), 'rotate me'));
  withKeys(undefined, undefined, () => assert.throws(() => fc.openField(sealed, 'aad:r'), /not set/));
  withKeys(Buffer.alloc(16).toString('base64'), undefined, () => assert.throws(() => fc.sealField('x', 'a'), /32 bytes/));
});

const alice = await register('Alice Enc');
const bob = await register('Bob Enc');
const text = `meet at the lab ${crypto.randomBytes(4).toString('hex')}`;

await test('a direct message is stored encrypted and read back as plaintext', async () => {
  const req = await alice.call('POST', '/api/connections', { action: 'send', targetUserId: bob.id });
  assert.ok(req.statusCode < 300, req.body);
  const acc = await bob.call('POST', '/api/connections', { action: 'accept', connectionId: J(req).connection.id });
  assert.ok(acc.statusCode < 300, acc.body);
  const sent = await alice.call('POST', '/api/messages', { recipientId: bob.id, content: text });
  assert.ok(sent.statusCode < 300, sent.body);

  const dump = JSON.stringify((await pg.query(`SELECT doc FROM collaborate_documents WHERE collection IN ('message','conversation')`)).rows);
  assert.ok(!dump.includes(text), 'plaintext must not be in the database');
  const msg = (await pg.query(`SELECT id, doc->>'content' c FROM collaborate_documents WHERE collection='message'`)).rows[0];
  assert.ok(msg.c.startsWith('enc:v1:'));
  const conv = (await pg.query(`SELECT doc->'lastMessage'->>'content' c FROM collaborate_documents WHERE collection='conversation'`)).rows[0];
  assert.ok(conv.c.startsWith('enc:v1:'));

  const list = J(await bob.call('GET', '/api/messages')).conversations;
  const c = list.find((x) => x.participantIds.includes(alice.id));
  assert.strictEqual(c.lastMessage.content, text);
  const thread = J(await bob.call('GET', `/api/messages?conversationId=${c.id}`)).messages;
  assert.strictEqual(thread.at(-1).content, text);
});

await test('a second instance loading from the database sees plaintext', async () => {
  const other = new DurableCollaborateDatabase({ pool });
  await other.syncFromStore();
  const msgs = Object.values(other.getAllConversations()).flatMap((c) => other.getMessagesForConversation(c.id));
  assert.ok(msgs.some((m) => m.content === text));
});

await test('an unrelated write does not re-encrypt unchanged messages (diff is on plaintext)', async () => {
  const before = (await pg.query(`SELECT id, rev FROM collaborate_documents WHERE collection='message'`)).rows;
  const r = await alice.call('POST', '/api/messages', { recipientId: bob.id, content: 'second' });
  assert.ok(r.statusCode < 300, r.body);
  for (const m of before) {
    const now = (await pg.query(`SELECT rev FROM collaborate_documents WHERE collection='message' AND id=$1`, [m.id])).rows[0];
    assert.strictEqual(Number(now.rev), Number(m.rev), `message ${m.id} was rewritten`);
  }
});

await test('migration: dry run counts legacy plaintext, --apply encrypts it, re-run finds nothing', async () => {
  await pg.query(
    `INSERT INTO collaborate_documents (collection, id, doc, rev, updated_at)
     VALUES ('message', 'msg_legacy', $1::jsonb, nextval('collaborate_doc_rev_seq'), now())`,
    [JSON.stringify({ id: 'msg_legacy', conversationId: 'conv_legacy', senderId: alice.id, recipientId: bob.id, content: 'old secret', timestamp: '2026-01-01T00:00:00.000Z', status: 'read' })]
  );
  await pg.query(
    `INSERT INTO collaborate_documents (collection, id, doc, rev, updated_at)
     VALUES ('conversation', 'conv_legacy', $1::jsonb, nextval('collaborate_doc_rev_seq'), now())`,
    [JSON.stringify({ id: 'conv_legacy', participantIds: [alice.id, bob.id], unreadCounts: {}, updatedAt: '2026-01-01T00:00:00.000Z', lastMessage: { content: 'old secret', timestamp: '2026-01-01T00:00:00.000Z', senderId: alice.id } })]
  );
  // Relational mirror rows (written by the app only when DATABASE_URL is set).
  await pg.query(`INSERT INTO members (id, email, full_name) VALUES ('m1','m1@example.invalid','M1'),('m2','m2@example.invalid','M2') ON CONFLICT DO NOTHING`).catch(() => {});
  let relational = true;
  try {
    await pg.query(`INSERT INTO conversations (id, participant_one, participant_two, last_message_content) VALUES ('c_rel','m1','m2','rel secret')`);
    await pg.query(`INSERT INTO direct_messages (id, conversation_id, sender_id, recipient_id, content) VALUES ('d_rel','c_rel','m1','m2','rel secret')`);
  } catch (e) {
    relational = false;
    console.log(`\n    (relational mirror rows not insertable in this schema: ${e.message}; documents only)`);
  }

  const dry = await encryptPrivateFields(pool, { apply: false });
  assert.strictEqual(dry.documents.plaintext, 2);
  if (relational) assert.strictEqual(dry.directMessages.plaintext + dry.conversations.plaintext, 2);
  assert.ok(JSON.stringify((await pg.query(`SELECT doc FROM collaborate_documents WHERE id='msg_legacy'`)).rows).includes('old secret'), 'dry run wrote nothing');

  const refused = withKeys(undefined, undefined, () => encryptPrivateFields(pool, { apply: true }));
  await assert.rejects(refused, /not set/);

  const done = await encryptPrivateFields(pool, { apply: true });
  assert.strictEqual(done.documents.encrypted, 2);
  assert.strictEqual(done.documents.verified, 2, 'every written row is read back and decrypted');
  if (relational) {
    assert.strictEqual(done.directMessages.encrypted, 1);
    assert.strictEqual(done.conversations.encrypted, 1);
    const d = (await pg.query(`SELECT content FROM direct_messages WHERE id='d_rel'`)).rows[0].content;
    assert.strictEqual(fc.openField(d, fc.messageRowAad('d_rel')), 'rel secret');
    const c = (await pg.query(`SELECT last_message_content x FROM conversations WHERE id='c_rel'`)).rows[0].x;
    assert.strictEqual(fc.openField(c, fc.conversationRowAad('m1', 'm2')), 'rel secret');
  }
  const all = JSON.stringify((await pg.query(`SELECT doc FROM collaborate_documents`)).rows);
  assert.ok(!all.includes('old secret'), 'no legacy plaintext left');

  const again = await encryptPrivateFields(pool, { apply: false });
  assert.strictEqual(again.documents.plaintext + again.directMessages.plaintext + again.conversations.plaintext, 0);

  const fresh = new DurableCollaborateDatabase({ pool });
  await fresh.syncFromStore();
  assert.strictEqual(fresh.getMessagesForConversation('conv_legacy')[0]?.content, 'old secret');
  assert.strictEqual(fresh.getConversationById('conv_legacy')?.lastMessage?.content, 'old secret');
});

await test('a ciphertext copied onto another message does not decrypt', async () => {
  const src = (await pg.query(`SELECT doc FROM collaborate_documents WHERE id='msg_legacy'`)).rows[0].doc;
  await pg.query(
    `INSERT INTO collaborate_documents (collection, id, doc, rev, updated_at)
     VALUES ('message', 'msg_copy', $1::jsonb, nextval('collaborate_doc_rev_seq'), now())`,
    [JSON.stringify({ ...src, id: 'msg_copy' })]
  );
  const fresh = new DurableCollaborateDatabase({ pool });
  await assert.rejects(() => fresh.syncFromStore(), fc.FieldCryptoError);
  await pg.query(`DELETE FROM collaborate_documents WHERE id='msg_copy'`);
});

await test('migration reports corrupted ciphertext as unreadable and never treats it as plaintext', async () => {
  await pg.query(
    `INSERT INTO collaborate_documents (collection, id, doc, rev, updated_at)
     VALUES ('message', 'msg_corrupt', $1::jsonb, nextval('collaborate_doc_rev_seq'), now())`,
    [JSON.stringify({ id: 'msg_corrupt', conversationId: 'conv_legacy', senderId: alice.id, recipientId: bob.id, content: 'enc:v1:AAAAAAAAcorrupt', timestamp: '2026-01-02T00:00:00.000Z', status: 'read' })]
  );
  const rep = await encryptPrivateFields(pool, { apply: true, batchSize: 2 });
  assert.strictEqual(rep.documents.unreadable, 1);
  assert.deepStrictEqual(rep.documents.unreadableIds, ['message/msg_corrupt']);
  assert.strictEqual(rep.documents.plaintext, 0);
  const left = (await pg.query(`SELECT doc->>'content' c FROM collaborate_documents WHERE id='msg_corrupt'`)).rows[0].c;
  assert.strictEqual(left, 'enc:v1:AAAAAAAAcorrupt', 'left untouched for investigation');
  await pg.query(`DELETE FROM collaborate_documents WHERE id='msg_corrupt'`);
});

await test('production without a key: the message write is refused and nothing is stored in plaintext', async () => {
  const { durableDb } = await import('../src/lib/db/index.ts');
  const env = process.env.NODE_ENV;
  const saved = process.env.COLLABORATE_DATA_KEY;
  const before = (await pg.query(`SELECT count(*)::int n FROM collaborate_documents WHERE collection='message'`)).rows[0].n;
  await durableDb.syncFromStore();
  const epoch = durableDb.discardEpoch;
  // No current key, production. The old key stays as decrypt-only so reads work and the WRITE is what fails.
  delete process.env.COLLABORATE_DATA_KEY;
  process.env.COLLABORATE_DATA_KEY_PREVIOUS = saved;
  process.env.NODE_ENV = 'production';
  let err;
  try {
    await durableDb.sendMessageAsync(alice.id, bob.id, 'must not be stored');
    await durableDb.flush(true, epoch);
  } catch (e) {
    err = e;
  } finally {
    process.env.NODE_ENV = env;
    process.env.COLLABORATE_DATA_KEY = saved;
    delete process.env.COLLABORATE_DATA_KEY_PREVIOUS;
  }
  assert.ok(err instanceof fc.FieldCryptoError && /refusing to store private text unencrypted/.test(err.message), `got ${err}`);
  assert.ok(!String(err.message).includes('must not be stored'), 'the error does not carry the text');
  const dump = JSON.stringify((await pg.query(`SELECT doc FROM collaborate_documents`)).rows);
  assert.ok(!dump.includes('must not be stored'), 'no plaintext written');
  const after = (await pg.query(`SELECT count(*)::int n FROM collaborate_documents WHERE collection='message'`)).rows[0].n;
  assert.strictEqual(after, before, 'no message row written');
  // The unsaved message was discarded from memory too (a later flush cannot persist it).
  assert.ok(!JSON.stringify(durableDb.getAllConversations().flatMap((c) => durableDb.getMessagesForConversation(c.id))).includes('must not be stored'));
});

await test('verification evidence, reviewer notes and abuse-report details are encrypted at rest', async () => {
  const { durableDb } = await import('../src/lib/db/index.ts');
  await durableDb.syncFromStore();
  const vr = durableDb.submitVerificationRequest(alice.id, 'identity', 'passport no. X1234567');
  const rep = durableDb.submitAbuseReport(alice.id, bob.id, 'harassment', 'he sent threats at 2am');
  await durableDb.flush(true);
  const dump = JSON.stringify((await pg.query(`SELECT doc FROM collaborate_documents WHERE collection IN ('verification_request','abuse_report')`)).rows);
  assert.ok(!dump.includes('X1234567') && !dump.includes('threats'), 'no plaintext at rest');
  const v = (await pg.query(`SELECT doc FROM collaborate_documents WHERE collection='verification_request' AND id=$1`, [vr.id])).rows[0].doc;
  assert.ok(v.evidenceSummary.startsWith('enc:v1:') && v.category === 'identity' && v.status === 'pending', 'only the private field is sealed');

  const other = new DurableCollaborateDatabase({ pool });
  await other.syncFromStore();
  const loaded = other.getAllVerificationRequests?.() ?? Object.values(other['state'].verificationRequests);
  assert.strictEqual(loaded.find((x) => x.id === vr.id).evidenceSummary, 'passport no. X1234567');
  assert.strictEqual(other['state'].abuseReports[rep.id].details, 'he sent threats at 2am');

  // Legacy plaintext abuse report: migrated.
  await pg.query(
    `INSERT INTO collaborate_documents (collection, id, doc, rev, updated_at)
     VALUES ('abuse_report', 'rep_legacy', $1::jsonb, nextval('collaborate_doc_rev_seq'), now())`,
    [JSON.stringify({ id: 'rep_legacy', reporterId: alice.id, reportedMemberId: bob.id, reason: 'spam', details: 'legacy detail text', status: 'pending', createdAt: '2026-01-01T00:00:00.000Z' })]
  );
  const res = await encryptPrivateFields(pool, { apply: true });
  assert.strictEqual(res.documents.encrypted, 1);
  assert.strictEqual(res.documents.verified, 1);
  const after = (await pg.query(`SELECT doc FROM collaborate_documents WHERE id='rep_legacy'`)).rows[0].doc;
  assert.ok(after.details.startsWith('enc:v1:') && after.reason === 'spam');
  const fresh = new DurableCollaborateDatabase({ pool });
  await fresh.syncFromStore();
  assert.strictEqual(fresh['state'].abuseReports['rep_legacy'].details, 'legacy detail text');
});

console.log(`\n${passed}/${total} passed`);
if (passed !== total) process.exitCode = 1;
process.exit(process.exitCode ?? 0);
