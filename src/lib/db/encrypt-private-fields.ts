/**
 * One-time encryption of message text that was stored before field encryption existed
 * (scripts/encrypt_private_fields.ts). Idempotent: values already in the `enc:v1:` form are skipped,
 * so it can be re-run, and it is safe while the app is running:
 *   - documents are updated with the same optimistic check the app uses (WHERE rev = <read rev>) and get
 *     a new rev, so running instances pull them and decrypt; a row changed meanwhile is skipped and
 *     counted, and a re-run picks it up;
 *   - relational rows are updated only WHERE the value is still the plaintext that was read.
 * Plaintext is never logged; only counts are returned.
 */
import {
  conversationRowAad,
  encryptionConfigured,
  isEncrypted,
  messageRowAad,
  sealDocumentJson,
  sealField,
} from '../security/field-crypto';

export interface EncryptReport {
  documents: { scanned: number; plaintext: number; encrypted: number; skippedConcurrent: number };
  directMessages: { plaintext: number; encrypted: number; available: boolean };
  conversations: { plaintext: number; encrypted: number; available: boolean };
}

const docNeedsSealing = (collection: string, doc: any) =>
  collection === 'message'
    ? typeof doc?.content === 'string' && !isEncrypted(doc.content)
    : typeof doc?.lastMessage?.content === 'string' && !isEncrypted(doc.lastMessage.content);

async function tableExists(pool: any, table: string): Promise<boolean> {
  const r = await pool.query('SELECT to_regclass($1) AS t', [table]);
  return Boolean(r.rows?.[0]?.t);
}

export async function encryptPrivateFields(pool: any, { apply }: { apply: boolean }): Promise<EncryptReport> {
  if (apply && !encryptionConfigured()) {
    throw new Error('COLLABORATE_DATA_KEY is not set: refusing to run with --apply (nothing would be encrypted).');
  }
  const report: EncryptReport = {
    documents: { scanned: 0, plaintext: 0, encrypted: 0, skippedConcurrent: 0 },
    directMessages: { plaintext: 0, encrypted: 0, available: false },
    conversations: { plaintext: 0, encrypted: 0, available: false },
  };

  const docs = await pool.query(
    `SELECT collection, id, doc, rev FROM collaborate_documents
      WHERE collection IN ('message', 'conversation') AND doc IS NOT NULL ORDER BY rev`
  );
  for (const r of docs.rows || []) {
    report.documents.scanned++;
    const doc = typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc;
    if (!docNeedsSealing(r.collection, doc)) continue;
    report.documents.plaintext++;
    if (!apply) continue;
    const sealed = sealDocumentJson(r.collection, r.id, JSON.stringify(doc));
    const res = await pool.query(
      `UPDATE collaborate_documents SET doc = $3::jsonb, rev = nextval('collaborate_doc_rev_seq'), updated_at = now()
        WHERE collection = $1 AND id = $2 AND rev = $4 RETURNING rev`,
      [r.collection, r.id, sealed, r.rev]
    );
    if (res.rows?.length) report.documents.encrypted++;
    else report.documents.skippedConcurrent++;
  }

  if ((report.directMessages.available = await tableExists(pool, 'direct_messages'))) {
    const rows = await pool.query(`SELECT id, content FROM direct_messages WHERE content NOT LIKE 'enc:v1:%'`);
    for (const r of rows.rows || []) {
      report.directMessages.plaintext++;
      if (!apply) continue;
      const res = await pool.query('UPDATE direct_messages SET content = $2 WHERE id = $1 AND content = $3', [
        r.id,
        sealField(r.content, messageRowAad(r.id)),
        r.content,
      ]);
      report.directMessages.encrypted += res.rowCount ?? res.affectedRows ?? 0;
    }
  }

  if ((report.conversations.available = await tableExists(pool, 'conversations'))) {
    const rows = await pool.query(
      `SELECT id, participant_one, participant_two, last_message_content FROM conversations
        WHERE last_message_content IS NOT NULL AND last_message_content NOT LIKE 'enc:v1:%'`
    );
    for (const r of rows.rows || []) {
      report.conversations.plaintext++;
      if (!apply) continue;
      const res = await pool.query(
        'UPDATE conversations SET last_message_content = $2 WHERE id = $1 AND last_message_content = $3',
        [r.id, sealField(r.last_message_content, conversationRowAad(r.participant_one, r.participant_two)), r.last_message_content]
      );
      report.conversations.encrypted += res.rowCount ?? res.affectedRows ?? 0;
    }
  }
  return report;
}
