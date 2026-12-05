/**
 * One-time encryption of message text stored before field encryption existed
 * (scripts/encrypt_private_fields.ts). Idempotent, resumable and safe while the app is running:
 *   - rows are read in keyset batches (ordered by key), so a stopped run resumes from its checkpoint;
 *   - documents are updated with the app's optimistic check (WHERE rev = <read rev>) and get a new rev, so
 *     running instances pull and decrypt them; a row changed meanwhile is skipped (the app wrote it
 *     encrypted) and counted;
 *   - relational rows are updated only WHERE the value is still the plaintext that was read;
 *   - every written value is read back and decrypted before it counts as verified; a mismatch stops the run;
 *   - a value that has the enc: prefix but does not decrypt is reported as unreadable and left alone: it is
 *     never treated as legacy plaintext.
 * Plaintext is never logged; only counts and row ids are returned.
 */
import {
  conversationRowAad,
  documentAad,
  encryptionConfigured,
  isEncrypted,
  messageRowAad,
  openField,
  sealDocumentJson,
  sealField,
} from '../security/field-crypto';

interface Counts {
  scanned: number;
  alreadyEncrypted: number;
  plaintext: number;
  encrypted: number;
  verified: number;
  skippedConcurrent: number;
  unreadable: number;
  unreadableIds: string[];
}
const counts = (): Counts => ({ scanned: 0, alreadyEncrypted: 0, plaintext: 0, encrypted: 0, verified: 0, skippedConcurrent: 0, unreadable: 0, unreadableIds: [] });

export interface EncryptReport {
  documents: Counts;
  directMessages: Counts & { available: boolean };
  conversations: Counts & { available: boolean };
}

export interface EncryptOptions {
  apply: boolean;
  batchSize?: number;
}

function readable(value: string, aad: string): boolean {
  try {
    openField(value, aad);
    return true;
  } catch {
    return false;
  }
}

async function tableExists(pool: any, table: string): Promise<boolean> {
  const r = await pool.query('SELECT to_regclass($1) AS t', [table]);
  return Boolean(r.rows?.[0]?.t);
}

const affected = (res: any) => res.rowCount ?? res.affectedRows ?? 0;

/** Classifies one value; returns true when it is legacy plaintext that should be sealed. */
function classify(c: Counts, id: string, value: string, aad: string, canCheck: boolean): boolean {
  c.scanned++;
  if (isEncrypted(value)) {
    if (canCheck && !readable(value, aad)) {
      c.unreadable++;
      c.unreadableIds.push(id);
    } else c.alreadyEncrypted++;
    return false;
  }
  c.plaintext++;
  return true;
}

function verify(c: Counts, stored: string, expected: string, aad: string, what: string) {
  if (openField(stored, aad) !== expected) throw new Error(`verification failed for ${what}: stopping`);
  c.verified++;
}

export async function encryptPrivateFields(pool: any, { apply, batchSize = 500 }: EncryptOptions): Promise<EncryptReport> {
  const canCheck = encryptionConfigured();
  if (apply && !canCheck) {
    throw new Error('COLLABORATE_DATA_KEY is not set: refusing to run with --apply (nothing would be encrypted).');
  }
  const report: EncryptReport = {
    documents: counts(),
    directMessages: { ...counts(), available: false },
    conversations: { ...counts(), available: false },
  };

  // Documents: keyset over (collection, id).
  let after: [string, string] = ['', ''];
  for (;;) {
    const res = await pool.query(
      `SELECT collection, id, doc, rev FROM collaborate_documents
        WHERE collection IN ('message', 'conversation') AND doc IS NOT NULL AND (collection, id) > ($1, $2)
        ORDER BY collection, id LIMIT $3`,
      [after[0], after[1], batchSize]
    );
    const rows = res.rows || [];
    if (rows.length === 0) break;
    for (const r of rows) {
      const doc = typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc;
      const field = r.collection === 'message' ? 'content' : 'lastMessage.content';
      const value = r.collection === 'message' ? doc?.content : doc?.lastMessage?.content;
      if (typeof value !== 'string') continue;
      const aad = documentAad(r.collection, r.id, field);
      if (!classify(report.documents, `${r.collection}/${r.id}`, value, aad, canCheck) || !apply) continue;
      const sealed = sealDocumentJson(r.collection, r.id, JSON.stringify(doc));
      const upd = await pool.query(
        `UPDATE collaborate_documents SET doc = $3::jsonb, rev = nextval('collaborate_doc_rev_seq'), updated_at = now()
          WHERE collection = $1 AND id = $2 AND rev = $4 RETURNING rev`,
        [r.collection, r.id, sealed, r.rev]
      );
      if (!upd.rows?.length) {
        report.documents.skippedConcurrent++;
        continue;
      }
      report.documents.encrypted++;
      const back = (await pool.query('SELECT doc FROM collaborate_documents WHERE collection = $1 AND id = $2', [r.collection, r.id])).rows[0]?.doc;
      const b = typeof back === 'string' ? JSON.parse(back) : back;
      verify(report.documents, r.collection === 'message' ? b?.content : b?.lastMessage?.content, value, aad, `${r.collection}/${r.id}`);
    }
    const last = rows[rows.length - 1];
    after = [last.collection, last.id];
  }

  // Relational mirror (present only where the legacy tables exist).
  if ((report.directMessages.available = await tableExists(pool, 'direct_messages'))) {
    let afterId = '';
    for (;;) {
      const rows = (await pool.query('SELECT id, content FROM direct_messages WHERE id > $1 ORDER BY id LIMIT $2', [afterId, batchSize])).rows || [];
      if (rows.length === 0) break;
      for (const r of rows) {
        const aad = messageRowAad(r.id);
        if (!classify(report.directMessages, r.id, r.content, aad, canCheck) || !apply) continue;
        const upd = await pool.query('UPDATE direct_messages SET content = $2 WHERE id = $1 AND content = $3', [r.id, sealField(r.content, aad), r.content]);
        if (affected(upd) !== 1) {
          report.directMessages.skippedConcurrent++;
          continue;
        }
        report.directMessages.encrypted++;
        const back = (await pool.query('SELECT content FROM direct_messages WHERE id = $1', [r.id])).rows[0]?.content;
        verify(report.directMessages, back, r.content, aad, `direct_messages/${r.id}`);
      }
      afterId = rows[rows.length - 1].id;
    }
  }

  if ((report.conversations.available = await tableExists(pool, 'conversations'))) {
    let afterId = '';
    for (;;) {
      const rows =
        (
          await pool.query(
            `SELECT id, participant_one, participant_two, last_message_content FROM conversations
              WHERE id > $1 AND last_message_content IS NOT NULL ORDER BY id LIMIT $2`,
            [afterId, batchSize]
          )
        ).rows || [];
      if (rows.length === 0) break;
      for (const r of rows) {
        const aad = conversationRowAad(r.participant_one, r.participant_two);
        if (!classify(report.conversations, r.id, r.last_message_content, aad, canCheck) || !apply) continue;
        const upd = await pool.query('UPDATE conversations SET last_message_content = $2 WHERE id = $1 AND last_message_content = $3', [
          r.id,
          sealField(r.last_message_content, aad),
          r.last_message_content,
        ]);
        if (affected(upd) !== 1) {
          report.conversations.skippedConcurrent++;
          continue;
        }
        report.conversations.encrypted++;
        const back = (await pool.query('SELECT last_message_content x FROM conversations WHERE id = $1', [r.id])).rows[0]?.x;
        verify(report.conversations, back, r.last_message_content, aad, `conversations/${r.id}`);
      }
      afterId = rows[rows.length - 1].id;
    }
  }
  return report;
}
