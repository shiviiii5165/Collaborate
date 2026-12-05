/**
 * AES-256-GCM encryption for private text fields stored in Postgres (direct messages and the
 * conversation preview). Same construction as AI Tathastu's connector token sealing
 * (dev/ai-tathastu src/lib/connectors/crypto.ts): Node's built-in AES-GCM, a fresh random 12-byte IV
 * per value, a 16-byte tag, a version byte, and AAD that binds the ciphertext to the row and field it
 * belongs to, so a ciphertext copied onto another message or field fails to decrypt.
 *
 * Stored form (a JSON string, so it fits TEXT and JSONB unchanged):
 *   "enc:v1:" + base64( 0x01 | iv(12) | ciphertext | tag(16) )
 *
 * Key: COLLABORATE_DATA_KEY, base64 of exactly 32 random bytes (`openssl rand -base64 32`).
 * COLLABORATE_DATA_KEY_PREVIOUS (optional) is tried for decryption only, for key rotation.
 *
 * Rollout: with no key configured, values are written as plaintext (one warning is logged) so a
 * deploy without the variable keeps working; plaintext already stored is always readable. Reading
 * an encrypted value without the key throws: data is never silently dropped or shown as ciphertext.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';
const VERSION = 0x01;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class FieldCryptoError extends Error {}

function parseKey(raw: string | undefined, name: string): Buffer | null {
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new FieldCryptoError(`${name} must be base64 of exactly 32 bytes`);
  return key;
}

let warned = false;
function keys(): { current: Buffer | null; all: Buffer[] } {
  const current = parseKey(process.env.COLLABORATE_DATA_KEY, 'COLLABORATE_DATA_KEY');
  const previous = parseKey(process.env.COLLABORATE_DATA_KEY_PREVIOUS, 'COLLABORATE_DATA_KEY_PREVIOUS');
  return { current, all: [current, previous].filter((k): k is Buffer => k !== null) };
}

export function isEncrypted(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptionConfigured(): boolean {
  return keys().current !== null;
}

/** Encrypts `plaintext` for the field named by `aad`. Already-encrypted values are returned unchanged. */
export function sealField(plaintext: string, aad: string): string {
  if (isEncrypted(plaintext)) return plaintext;
  const { current } = keys();
  if (!current) {
    if (!warned) {
      warned = true;
      console.warn('[field-crypto] COLLABORATE_DATA_KEY is not set: private message text is stored unencrypted.');
    }
    return plaintext;
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', current, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([Buffer.from([VERSION]), iv, body, cipher.getAuthTag()]).toString('base64');
}

/** Decrypts a value written by sealField. Legacy plaintext is returned as is. */
export function openField(value: string, aad: string): string {
  if (!isEncrypted(value)) return value;
  const blob = Buffer.from(value.slice(PREFIX.length), 'base64');
  if (blob.length < 1 + IV_BYTES + TAG_BYTES || blob[0] !== VERSION) {
    throw new FieldCryptoError('unsupported encrypted field format');
  }
  const iv = blob.subarray(1, 1 + IV_BYTES);
  const tag = blob.subarray(blob.length - TAG_BYTES);
  const body = blob.subarray(1 + IV_BYTES, blob.length - TAG_BYTES);
  const { all } = keys();
  if (all.length === 0) throw new FieldCryptoError('encrypted field found but COLLABORATE_DATA_KEY is not set');
  for (const key of all) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
    } catch {
      // wrong key or tampered: try the next key
    }
  }
  throw new FieldCryptoError('encrypted field failed authentication (wrong key, tampered, or moved)');
}

// ─── Document-store fields ───────────────────────────────────────────────────────────────────────
// collaborate_documents rows: message.content and conversation.lastMessage.content.

const docAad = (collection: string, id: string, field: string) => `collaborate:${collection}:${id}:${field}`;

/** The JSON to store for a document: private fields sealed. `json` is the plaintext serialization. */
export function sealDocumentJson(collection: string, id: string, json: string | null): string | null {
  if (json === null || (collection !== 'message' && collection !== 'conversation')) return json;
  const doc = JSON.parse(json);
  if (collection === 'message' && typeof doc.content === 'string') {
    doc.content = sealField(doc.content, docAad(collection, id, 'content'));
  } else if (collection === 'conversation' && typeof doc.lastMessage?.content === 'string') {
    doc.lastMessage.content = sealField(doc.lastMessage.content, docAad(collection, id, 'lastMessage.content'));
  }
  return JSON.stringify(doc);
}

/** Decrypts a stored document in place (key order is kept). Returns it for chaining. */
export function openDocument<T>(collection: string, id: string, doc: T): T {
  const d = doc as any;
  if (!d) return doc;
  if (collection === 'message' && isEncrypted(d.content)) {
    d.content = openField(d.content, docAad(collection, id, 'content'));
  } else if (collection === 'conversation' && isEncrypted(d.lastMessage?.content)) {
    d.lastMessage.content = openField(d.lastMessage.content, docAad(collection, id, 'lastMessage.content'));
  }
  return doc;
}

// ─── Relational mirror (direct_messages / conversations tables) ─────────────────────────────────

export const messageRowAad = (messageId: string) => `collaborate:direct_messages:${messageId}:content`;
/** The conversation row is unique per participant pair; its id is not known before the upsert. */
export const conversationRowAad = (p1: string, p2: string) => `collaborate:conversations:${p1}|${p2}:last_message_content`;
