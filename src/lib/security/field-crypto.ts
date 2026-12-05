/**
 * AES-256-GCM encryption for private text fields stored in Postgres (direct messages and the
 * conversation preview). Node's built-in AES-GCM; same construction as Connect's fieldcrypto package.
 *
 * Stored form (a JSON string, so it fits TEXT and JSONB unchanged):
 *   "enc:v1:" + base64( 0x01 | kid(4) | iv(12) | ciphertext | tag(16) )
 *   kid = first 4 bytes of SHA-256("collaborate-fieldcrypto-kid\0" || key): selects the key on decryption.
 *   AAD = the row and field the value belongs to: a ciphertext moved elsewhere does not decrypt.
 *
 * IVs are random 96-bit values. NIST SP 800-38D caps random IVs at 2^32 encryptions per key, far above
 * message volume; rotating the key (COLLABORATE_DATA_KEY_PREVIOUS) resets the count.
 *
 * Keys: COLLABORATE_DATA_KEY = base64 of exactly 32 random bytes; COLLABORATE_DATA_KEY_PREVIOUS (optional)
 * is decrypt-only, for rotation.
 *
 * Fail-closed: when NODE_ENV=production a missing or malformed key makes every private write throw, so
 * nothing is ever stored in plaintext; the request fails instead. Outside production, without a key,
 * values are written as plaintext with a warning (local development). Legacy plaintext (no "enc:" prefix)
 * is always readable; a value with the prefix that does not authenticate throws and is never shown.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';
const VERSION = 0x01;
const KID_BYTES = 4;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class FieldCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FieldCryptoError';
  }
}

interface Key {
  id: Buffer;
  key: Buffer;
}

function parseKey(raw: string | undefined, name: string): Key | null {
  if (!raw) return null;
  const key = Buffer.from(raw.trim(), 'base64');
  if (key.length !== 32 || key.toString('base64') !== raw.trim()) {
    throw new FieldCryptoError(`${name} must be base64 of exactly 32 bytes`);
  }
  const id = createHash('sha256').update('collaborate-fieldcrypto-kid\0').update(key).digest().subarray(0, KID_BYTES);
  return { id, key };
}

const production = () => process.env.NODE_ENV === 'production';

function keys(): { current: Key | null; all: Key[] } {
  const current = parseKey(process.env.COLLABORATE_DATA_KEY, 'COLLABORATE_DATA_KEY');
  const previous = parseKey(process.env.COLLABORATE_DATA_KEY_PREVIOUS, 'COLLABORATE_DATA_KEY_PREVIOUS');
  return { current, all: [current, previous].filter((k): k is Key => k !== null) };
}

/** True for values in (or claiming) the encrypted form. */
export function isEncrypted(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('enc:');
}

export function encryptionConfigured(): boolean {
  return keys().current !== null;
}

/** Hex id of the current key, for logs and runbooks ('' without a key). Never the key itself. */
export function currentKeyId(): string {
  return keys().current?.id.toString('hex') ?? '';
}

let warned = false;

/** Encrypts `plaintext` for the field named by `aad`. Throws in production without a valid key. */
export function sealField(plaintext: string, aad: string): string {
  const { current } = keys();
  if (!current) {
    if (production()) throw new FieldCryptoError('COLLABORATE_DATA_KEY is not set: refusing to store private text unencrypted');
    // Text that merely looks like ciphertext would later be unreadable: refuse instead of storing it.
    if (isEncrypted(plaintext)) throw new FieldCryptoError('cannot store this value without COLLABORATE_DATA_KEY');
    if (!warned) {
      warned = true;
      console.warn('[field-crypto] COLLABORATE_DATA_KEY is not set (non-production): private message text is stored unencrypted.');
    }
    return plaintext;
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', current.key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([Buffer.from([VERSION]), current.id, iv, body, cipher.getAuthTag()]).toString('base64');
}

/** Decrypts a value written by sealField. Legacy plaintext is returned as is; anything else throws. */
export function openField(value: string, aad: string): string {
  if (!isEncrypted(value)) return value;
  if (!value.startsWith(PREFIX)) throw new FieldCryptoError('unsupported encrypted field format');
  const b64 = value.slice(PREFIX.length);
  const blob = Buffer.from(b64, 'base64');
  if (blob.toString('base64') !== b64 || blob.length < 1 + KID_BYTES + IV_BYTES + TAG_BYTES || blob[0] !== VERSION) {
    throw new FieldCryptoError('unsupported encrypted field format');
  }
  const kid = blob.subarray(1, 1 + KID_BYTES);
  const iv = blob.subarray(1 + KID_BYTES, 1 + KID_BYTES + IV_BYTES);
  const tag = blob.subarray(blob.length - TAG_BYTES);
  const body = blob.subarray(1 + KID_BYTES + IV_BYTES, blob.length - TAG_BYTES);
  const { all } = keys();
  if (all.length === 0) throw new FieldCryptoError('encrypted field found but COLLABORATE_DATA_KEY is not set');
  const k = all.find((x) => x.id.equals(kid));
  if (!k) throw new FieldCryptoError('encrypted field uses a key that is not configured');
  try {
    const decipher = createDecipheriv('aes-256-gcm', k.key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
  } catch {
    throw new FieldCryptoError('encrypted field failed authentication (wrong key, tampered, or moved)');
  }
}

// ─── Document-store fields ───────────────────────────────────────────────────────────────────────
// Private free-text fields of collaborate_documents rows (dotted paths). None is used in SQL filters,
// sorting or search, so encrypting them does not change any query.

export const PRIVATE_DOCUMENT_FIELDS: Readonly<Record<string, readonly string[]>> = {
  message: ['content'],
  conversation: ['lastMessage.content'],
  verification_request: ['evidenceSummary', 'reviewerNotes'], // identity evidence; admin review notes
  verification_audit: ['notes'],
  abuse_report: ['details'], // reporter's account of the abuse
};

export const documentAad = (collection: string, id: string, field: string) => `collaborate:${collection}:${id}:${field}`;

function getPath(doc: any, path: string): any {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), doc);
}
function setPath(doc: any, path: string, value: string) {
  const keys = path.split('.');
  const parent = keys.slice(0, -1).reduce((o, k) => o[k], doc);
  parent[keys[keys.length - 1]] = value;
}

/** Each private field of a document: [path, value] for string values only. */
export function privateFieldsOf(collection: string, doc: any): [string, string][] {
  return (PRIVATE_DOCUMENT_FIELDS[collection] ?? [])
    .map((p) => [p, getPath(doc, p)] as [string, any])
    .filter((e): e is [string, string] => typeof e[1] === 'string');
}

/** The JSON to store for a document: private fields sealed. `json` is the plaintext serialization. */
export function sealDocumentJson(collection: string, id: string, json: string | null): string | null {
  if (json === null || !PRIVATE_DOCUMENT_FIELDS[collection]) return json;
  const doc = JSON.parse(json);
  for (const [path, value] of privateFieldsOf(collection, doc)) setPath(doc, path, sealField(value, documentAad(collection, id, path)));
  return JSON.stringify(doc);
}

/** Decrypts a stored document in place (key order is kept). Returns it for chaining. */
export function openDocument<T>(collection: string, id: string, doc: T): T {
  if (!doc || !PRIVATE_DOCUMENT_FIELDS[collection]) return doc;
  for (const [path, value] of privateFieldsOf(collection, doc)) {
    if (isEncrypted(value)) setPath(doc, path, openField(value, documentAad(collection, id, path)));
  }
  return doc;
}

// ─── Relational mirror (direct_messages / conversations tables) ─────────────────────────────────

export const messageRowAad = (messageId: string) => `collaborate:direct_messages:${messageId}:content`;
/** The conversation row is unique per participant pair; its id is not known before the upsert. */
export const conversationRowAad = (p1: string, p2: string) => `collaborate:conversations:${p1}|${p2}:last_message_content`;
export const verificationNotesAad = (requestId: string) => `collaborate:verification_requests:${requestId}:reviewer_notes`;
export const auditNotesAad = (auditId: string) => `collaborate:verification_audit_logs:${auditId}:notes`;
