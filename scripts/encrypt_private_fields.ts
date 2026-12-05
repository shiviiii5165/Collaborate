/**
 * One-time AES-256-GCM encryption of direct-message text stored before field encryption existed.
 * Operator-run, never automatic. Dry run by default: prints counts only, writes nothing.
 *
 *   DATABASE_URL=... COLLABORATE_DATA_KEY=... npx tsx scripts/encrypt_private_fields.ts           # dry run
 *   DATABASE_URL=... COLLABORATE_DATA_KEY=... npx tsx scripts/encrypt_private_fields.ts --apply   # encrypt
 *
 * Re-running resumes: rows already encrypted are skipped. --batch <n> sets rows per batch (default 500).
 * A non-zero "unreadable" count means ciphertext that does not decrypt with the configured keys: investigate.
 * Order: (1) back up the database and test-restore it; (2) deploy the app with the SAME COLLABORATE_DATA_KEY, so every instance
 * can read encrypted values before any exist; (3) dry run; (4) --apply; (5) re-run the dry run: it must
 * report 0 plaintext. Idempotent and safe to re-run. Prints counts only, never message text.
 * Rollback: restore the backup, or keep the key and leave the data encrypted (the app reads both forms).
 */
import { getNeonPool } from '../src/lib/db/neon';
import { encryptPrivateFields } from '../src/lib/db/encrypt-private-fields';
import { currentKeyId } from '../src/lib/security/field-crypto';

const apply = process.argv.includes('--apply');
const batchArg = process.argv.indexOf('--batch');
const batchSize = batchArg > -1 ? Number(process.argv[batchArg + 1]) : 500;

async function main() {
  const pool = getNeonPool();
  if (!pool) {
    console.error('DATABASE_URL is not configured.');
    process.exit(1);
  }
  const report = await encryptPrivateFields(pool, { apply, batchSize });
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', keyId: currentKeyId(), ...report }, null, 2));
  await pool.end?.();
}

main().catch((err) => {
  console.error('encrypt_private_fields failed:', err?.message || err);
  process.exit(1);
});
