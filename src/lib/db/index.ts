import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  MemberProfile,
  ConnectionRecord,
  DirectMessage,
  Conversation,
  VerificationRequest,
  VerificationAuditLog,
  AbuseReport,
  ProfileViewLedgerEntry,
  PublicProfileViewDay,
} from '@/lib/types';
import { assertDatabaseAvailable, isNeonConfigured, getNeonPool } from './neon';
import { openDocument, sealDocumentJson } from '../security/field-crypto';
import { applyDocument, docKey, emptyDocumentState, ensureSocialState, enumerateDocuments, splitKey, type DocKey } from './documents';
import { MembersRepository } from './repositories/members';
import { ConnectionsRepository } from './repositories/connections';
import { MessagesRepository } from './repositories/messages';
import { QuotaRepository } from './repositories/quota';
import { VerificationRepository } from './repositories/verification';
import { NotificationsRepository } from './repositories/notifications';

/** Premium counts only until planExpiresAt (a paid month ends; it is never premium forever). */
export function isPremiumActive(m: Pick<MemberProfile, 'plan' | 'planExpiresAt'> | null | undefined, now = Date.now()): boolean {
  if (!m || m.plan !== 'premium') return false;
  if (!m.planExpiresAt) return true; // legacy/admin-granted premium without an end date
  const end = Date.parse(m.planExpiresAt);
  return Number.isFinite(end) && end > now;
}

export function getKolkataDateKey(): string {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export interface ExternalIdentityMapping {
  id: string;
  memberId: string;
  provider: 'aitathastu_oidc' | 'google';
  externalSubjectId: string;
  externalEmail: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  actorId?: string;
  type: 'connection_request' | 'connection_accepted' | 'message' | 'verification_approved' | 'system' | 'post_activity';
  /** For post_activity: the post the notification is about. */
  postId?: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

/**
 * Public career profiles (owner decisions 2026-11-21 and 2026-12-02: Collaborate works like a professional network).
 * Every member's profile is public and discoverable by default, with a shareable link (/p/<publicHandle>). The member
 * has exactly one switch, Public/Private (careerProfilePublic). Exceptions that always stay hidden: deactivated
 * (deleted) or moderation-restricted accounts, and under-18 accounts, which keep their safeguarding defaults.
 * Contact details keep their own setting, and blocks still apply. Applied on every save, so the stored
 * visibility always matches the member's one switch and no other code path can change it.
 */
export function applyOpenProfilePolicy(member: MemberProfile): MemberProfile {
  if (!member.publicHandle) member.publicHandle = newPublicHandle(member.fullName);
  if (member.deactivated || member.isRestricted || member.isUnder18) return member;
  const isPublic = member.careerProfilePublic !== false;
  member.discoverable = isPublic;
  member.profileVisibility = isPublic ? 'public' : 'private';
  return member;
}

/**
 * "asha-rao-7f3k9q2m": a readable slug of the display name plus 8 random base-36 characters. Never derived from the
 * internal id or email, so a link reveals neither; the random part makes handles unguessable and unique.
 */
export function newPublicHandle(fullName: string | undefined): string {
  const slug = (fullName || 'member')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'member';
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(8);
  let suffix = '';
  for (const b of bytes) suffix += alphabet[b % alphabet.length];
  return `${slug}-${suffix}`;
}

export const PUBLIC_HANDLE_PATTERN = /^[a-z0-9-]{1,40}-[a-z0-9]{8}$/;

interface DatabaseState {
  members: Record<string, MemberProfile>;
  credentials: Record<string, { passwordHash: string; salt: string }>;
  identityMappings: Record<string, ExternalIdentityMapping>;
  connections: Record<string, ConnectionRecord>;
  conversations: Record<string, Conversation>;
  messages: DirectMessage[];
  verificationRequests: Record<string, VerificationRequest>;
  verificationAuditLogs: VerificationAuditLog[];
  abuseReports: Record<string, AbuseReport>;
  profileViewLedger: ProfileViewLedgerEntry[];
  blockedUsers: string[]; // "blockerId:blockedId"
  notifications: AppNotification[];
  savedMembers?: Record<string, string[]>; // "userId -> [savedMemberId1, ...]"
  // Social feed documents (see src/modules/social and SOCIAL_COLLECTIONS in ./documents).
  posts?: Record<string, any>;
  postComments?: Record<string, any>;
  postLikes?: Record<string, any>;
  postBookmarks?: Record<string, any>;
  postShares?: Record<string, any>;
  postVotes?: Record<string, any>;
  postViews?: Record<string, any>;
  moderationAudit?: Record<string, any>;
  mediaObjects?: Record<string, any>;
  publicProfileViewDays?: Record<string, PublicProfileViewDay>;
  webhookEvents?: Record<
    string,
    {
      provider: string;
      eventId: string;
      eventType: string;
      processedAt: string;
      status?: 'processing' | 'processed' | 'failed';
      attempts?: number;
      lockedUntil?: number;
      lastError?: string;
    }
  >;
}

// COLLABORATE_DATA_FILE lets automated tests use an isolated store instead of the tracked
// data/collaborate.db.json. Default path is unchanged.
const DATA_FILE_PATH = process.env.COLLABORATE_DATA_FILE
  ? path.resolve(process.env.COLLABORATE_DATA_FILE)
  : path.join(process.cwd(), 'data', 'collaborate.db.json');

/** Another instance changed a document this request also changed; nothing was written. */
export class ConcurrentModificationError extends Error {
  public readonly keys: string[];
  constructor(keys: string[]) {
    super(`CONCURRENT_MODIFICATION: ${keys.length} document(s) were changed by another instance. Retry the request.`);
    this.name = 'ConcurrentModificationError';
    this.keys = keys;
  }
}

/** Changes made during this request were discarded by a failed write; the request must fail. */
export class StorageWriteDiscardedError extends Error {
  constructor() {
    super('STORAGE_WRITE_DISCARDED: a concurrent write failed and unsaved changes were discarded. Retry the request.');
    this.name = 'StorageWriteDiscardedError';
  }
}

/** Postgres holds legacy relational data but no documents yet: refuse to serve an empty network. */
export class BackfillRequiredError extends Error {
  constructor() {
    super(
      'BACKFILL_REQUIRED: collaborate_documents is empty but the legacy members table has rows. ' +
        'Run scripts/backfill_documents.ts before serving traffic (docs/architecture/PHASE2_DURABLE_STORAGE_MIGRATION.md).'
    );
    this.name = 'BackfillRequiredError';
  }
}

const DOC_LOCK_KEY = 7314001; // pg_advisory_xact_lock key serializing document writes

export class DurableCollaborateDatabase {
  private state: DatabaseState;
  private isPersisting = false;

  // --- Shared document store (Postgres mode) ---
  private readonly docMode: boolean;
  private readonly injectedPool: any | null;
  private persisted = new Map<DocKey, string>(); // last JSON known to be stored
  private revs = new Map<DocKey, number>(); // revision of that stored JSON
  private lastSeenRev = 0;
  private loaded = false;
  private mutated = false;
  private syncing: Promise<void> | null = null;
  private flushing: Promise<void> = Promise.resolve();

  /**
   * options.pool: a pg-compatible pool (tests inject PGlite). Without it, Postgres mode is
   * enabled by DATABASE_URL; otherwise the local JSON file store is used (dev/tests only).
   */
  constructor(options: { pool?: any } = {}) {
    this.injectedPool = options.pool ?? null;
    this.docMode = Boolean(this.injectedPool) || isNeonConfigured();
    if (process.env.NODE_ENV === 'production' && !this.injectedPool) {
      assertDatabaseAvailable();
    }
    // Postgres mode starts empty and is loaded by syncFromStore(); it never reads or seeds the JSON file.
    this.state = this.docMode ? (emptyDocumentState() as DatabaseState) : this.loadFromDisk();
  }

  private get pool(): any {
    const pool = this.injectedPool ?? getNeonPool();
    if (!pool) throw new Error('STORAGE_UNAVAILABLE: database pool is not configured.');
    return pool;
  }

  public get usesSharedStore(): boolean {
    return this.docMode;
  }

  /**
   * Pulls documents changed by any instance since the last sync (first call loads everything).
   * Call before handling a request. No-op for the local file store.
   */
  public async syncFromStore(): Promise<void> {
    if (!this.docMode) return;
    if (this.syncing) return this.syncing;
    this.syncing = (this.loaded ? this.pullChanges() : this.loadAll()).finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async loadAll(): Promise<void> {
    const res = await this.pool.query(
      'SELECT collection, id, doc, rev FROM collaborate_documents ORDER BY rev'
    );
    const rows: any[] = res.rows || [];
    if (rows.length === 0 && (await this.legacyMembersExist())) {
      throw new BackfillRequiredError();
    }
    const fresh = emptyDocumentState() as DatabaseState;
    this.persisted.clear();
    this.revs.clear();
    let max = 0;
    for (const r of rows) {
      const rev = Number(r.rev);
      max = Math.max(max, rev);
      const key = docKey(r.collection, r.id);
      this.revs.set(key, rev);
      if (r.doc === null || r.doc === undefined) continue;
      const doc = openDocument(r.collection, r.id, typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc);
      applyDocument(fresh, r.collection, r.id, doc);
      this.persisted.set(key, JSON.stringify(doc));
    }
    this.state = fresh;
    this.lastSeenRev = max;
    this.loaded = true;
  }

  private async legacyMembersExist(): Promise<boolean> {
    try {
      const res = await this.pool.query('SELECT 1 FROM members LIMIT 1');
      return Boolean(res.rows && res.rows.length > 0);
    } catch {
      return false; // legacy table absent: a fresh database
    }
  }

  private async pullChanges(): Promise<void> {
    const res = await this.pool.query(
      'SELECT collection, id, doc, rev FROM collaborate_documents WHERE rev > $1 ORDER BY rev',
      [this.lastSeenRev]
    );
    const current = this.mutated ? enumerateDocuments(this.state) : null;
    for (const r of res.rows || []) {
      const rev = Number(r.rev);
      this.lastSeenRev = Math.max(this.lastSeenRev, rev);
      const key = docKey(r.collection, r.id);
      if ((this.revs.get(key) ?? 0) >= rev) continue; // our own write, already applied
      // A document this instance changed but has not flushed keeps its local version; the
      // flush will detect the conflict (its base revision is now behind) and reject it.
      if (current && current.get(key) !== this.persisted.get(key)) continue;
      const doc = r.doc === null || r.doc === undefined ? null : openDocument(r.collection, r.id, typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc);
      applyDocument(this.state, r.collection, r.id, doc);
      this.revs.set(key, rev);
      if (doc === null) this.persisted.delete(key);
      else this.persisted.set(key, JSON.stringify(doc));
    }
  }

  /**
   * Writes every changed document in one transaction with optimistic concurrency.
   * Throws ConcurrentModificationError (nothing written, conflicting documents reloaded)
   * if another instance changed one of them first. No-op for the local file store.
   */
  public async flush(force = false, sinceDiscardEpoch?: number): Promise<void> {
    if (!this.docMode) return;
    const run = this.flushing.then(async () => {
      await this.flushNow(force);
      // Another request's failed flush discarded unsaved changes after this request began; those
      // may have included this request's changes, so it must not report success.
      if (sinceDiscardEpoch !== undefined && this.discardEpoch > sinceDiscardEpoch) {
        throw new StorageWriteDiscardedError();
      }
    });
    this.flushing = run.catch(() => undefined);
    return run;
  }

  /**
   * Incremented whenever unsaved changes are discarded after a failed write. A request records
   * it when it starts and passes it to flush(); see StorageWriteDiscardedError.
   */
  public discardEpoch = 0;

  /**
   * After a failed or conflicting write nothing from that flush is kept pending: every changed
   * document is put back to the version last known to be stored (conflicting ones are reloaded
   * from the database first). A write reported as failed can therefore never be persisted later
   * by an unrelated request.
   */
  private discardUnsaved(keys: DocKey[]): void {
    for (const key of keys) {
      const [collection, id] = splitKey(key);
      const stored = this.persisted.get(key);
      applyDocument(this.state, collection, id, stored === undefined ? null : JSON.parse(stored));
    }
    this.mutated = false;
    this.discardEpoch++;
    this.socialVersion++;
  }

  private async flushNow(force: boolean): Promise<void> {
    if (!this.loaded) return;
    if (!this.mutated && !force) return;
    const current = enumerateDocuments(this.state);
    const changes: { key: DocKey; json: string | null }[] = [];
    for (const [key, json] of current) if (this.persisted.get(key) !== json) changes.push({ key, json });
    for (const key of this.persisted.keys()) if (!current.has(key)) changes.push({ key, json: null });
    this.mutated = false;
    if (changes.length === 0) return;

    let client: any;
    try {
      client = await this.pool.connect();
    } catch (err) {
      this.discardUnsaved(changes.map((c) => c.key));
      throw err;
    }
    const written: { key: DocKey; json: string | null; rev: number }[] = [];
    const conflicts: DocKey[] = [];
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [DOC_LOCK_KEY]);
      for (const { key, json } of changes) {
        const [collection, id] = splitKey(key);
        const base = this.revs.get(key);
        // Private fields are encrypted only on the way to the database. `persisted` keeps the plaintext
        // JSON, so change detection is not defeated by the random IV.
        const stored = sealDocumentJson(collection, id, json);
        const res =
          base === undefined
            ? await client.query(
                `INSERT INTO collaborate_documents (collection, id, doc, rev, updated_at)
                 VALUES ($1, $2, $3::jsonb, nextval('collaborate_doc_rev_seq'), now())
                 ON CONFLICT (collection, id) DO NOTHING RETURNING rev`,
                [collection, id, stored]
              )
            : await client.query(
                `UPDATE collaborate_documents SET doc = $3::jsonb, rev = nextval('collaborate_doc_rev_seq'), updated_at = now()
                 WHERE collection = $1 AND id = $2 AND rev = $4 RETURNING rev`,
                [collection, id, stored, base]
              );
        if (!res.rows || res.rows.length === 0) conflicts.push(key);
        else written.push({ key, json, rev: Number(res.rows[0].rev) });
      }
      if (conflicts.length > 0) {
        await client.query('ROLLBACK');
      } else {
        await client.query('COMMIT');
      }
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* connection already failed */
      }
      this.discardUnsaved(changes.map((c) => c.key)); // nothing was written: drop it all
      throw err;
    } finally {
      client.release();
    }

    if (conflicts.length > 0) {
      this.discardUnsaved(changes.map((c) => c.key)); // rolled back: nothing was written
      try {
        await this.reloadDocuments(conflicts); // adopt the other instance's versions
      } catch (err) {
        console.error('[Storage] Reload after conflict failed; next sync will refresh:', (err as any)?.message || err);
      }
      throw new ConcurrentModificationError(conflicts.map((k) => splitKey(k).join('/')));
    }
    for (const w of written) {
      this.revs.set(w.key, w.rev);
      if (w.json === null) this.persisted.delete(w.key);
      else this.persisted.set(w.key, w.json);
    }
  }

  /** Replaces local copies of `keys` with the stored versions (discarding local changes). */
  private async reloadDocuments(keys: DocKey[]): Promise<void> {
    for (const key of keys) {
      const [collection, id] = splitKey(key);
      const res = await this.pool.query('SELECT doc, rev FROM collaborate_documents WHERE collection = $1 AND id = $2', [collection, id]);
      const row = res.rows?.[0];
      const doc = !row || row.doc === null ? null : openDocument(collection, id, typeof row.doc === 'string' ? JSON.parse(row.doc) : row.doc);
      applyDocument(this.state, collection, id, doc);
      if (row) this.revs.set(key, Number(row.rev));
      else this.revs.delete(key);
      if (doc === null) this.persisted.delete(key);
      else this.persisted.set(key, JSON.stringify(doc));
    }
  }

  private loadFromDisk(): DatabaseState {
    try {
      if (fs.existsSync(DATA_FILE_PATH)) {
        const raw = fs.readFileSync(DATA_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.members && Object.keys(parsed.members).length > 0) {
          if (!parsed.savedMembers) parsed.savedMembers = {};
          if (!parsed.webhookEvents) parsed.webhookEvents = {};
          ensureSocialState(parsed);
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Could not read existing database file, falling back to seed', err);
    }

    return this.createInitialSeed();
  }

  private persistToDisk(): void {
    if (this.docMode) {
      // Shared store: changes are written by flush() (before the response, or immediately by
      // *Async methods). Never write the instance-local JSON file in Postgres mode.
      this.mutated = true;
      return;
    }
    if (this.isPersisting) return;
    this.isPersisting = true;
    try {
      const dir = path.dirname(DATA_FILE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${DATA_FILE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
      try {
        fs.renameSync(tmpPath, DATA_FILE_PATH);
      } catch {
        fs.copyFileSync(tmpPath, DATA_FILE_PATH);
        try { fs.unlinkSync(tmpPath); } catch {}
      }
    } catch (err) {
      console.error('Failed to persist database state to disk', err);
    } finally {
      this.isPersisting = false;
    }
  }

  private createInitialSeed(): DatabaseState {
    const rahul: MemberProfile = {
      id: 'usr_rahul',
      email: 'rahulsharma@gmail.com',
      fullName: 'Rahul Sharma',
      headline: 'AI/ML Builder | GenAI Enthusiast | Final Year CSE @ LPU',
      avatarUrl: '/images/rahul_avatar.jpg',
      bannerUrl: '/images/campus_banner.jpg',
      isVerified: true,
      verifiedCategory: 'institution',
      verifiedAt: '2026-08-15T10:00:00Z',
      plan: 'free',
      statusBadges: ['Student', 'GenAI Engineer (Goal)', 'Open to internships'],
      location: 'Phagwara, Punjab, India',
      about:
        'Final year Computer Science student passionate about building real-world AI/ML applications. I love working on Generative AI, RAG systems, and practical ML solutions that create impact. Always eager to learn, collaborate, and contribute to meaningful projects.',
      contextTags: ['LPU', 'rahulsharma.dev', 'rahulsharma@gmail.com'],
      socialLinks: {
        github: 'https://github.com/rahulsharma-ai',
        linkedin: 'https://linkedin.com/in/rahulsharma-ai',
        leetcode: 'https://leetcode.com/rahulsharma_dev',
        portfolio: 'https://rahulsharma.dev',
      },
      metrics: {
        projects: 12,
        skills: 28,
        achievements: 4,
        githubContributions: '320+',
        leetcodeProblems: '850+',
        publications: 2,
      },
      skills: [
        'Python',
        'Machine Learning',
        'Deep Learning',
        'GenAI',
        'RAG',
        'LangChain',
        'Pinecone',
        'FastAPI',
        'React',
        'Docker',
        'AWS',
        'PostgreSQL',
        'Git',
        'PyTorch',
        'Transformers',
        'Vector DBs',
        'Next.js',
        'TypeScript',
      ],
      projects: [
        {
          id: 'proj_1',
          title: 'Tathastu AI Assistant',
          featured: true,
          description:
            'A RAG-based AI assistant for students with multi-source document understanding.',
          tags: ['Python', 'RAG', 'OpenAI', 'FastAPI'],
          stars: 112,
          forks: 28,
          demoUrl: 'https://tathastu-assistant.demo.aitathastu.com',
          imageUrl: '/images/tathastu_robot.jpg',
          sourceOrigin: 'collaborate',
        },
        {
          id: 'proj_2',
          title: 'Autonomous Code Review Agent',
          featured: false,
          description:
            'Multi-agent review system using AST parsing and LLM feedback to detect security vulnerabilities.',
          tags: ['TypeScript', 'LangChain', 'Next.js'],
          stars: 45,
          forks: 12,
          demoUrl: 'https://codereview-agent.demo.app',
          sourceOrigin: 'tathastu_core',
        },
      ],
      experience: [
        {
          id: 'exp_1',
          role: 'AI/ML Research Intern',
          company: 'Tathastu Labs (Remote)',
          period: 'Jun 2024 – Aug 2024',
          bullets: [
            'Worked on RAG-based academic assistant.',
            'Built data pipeline and evaluation framework.',
            'Deployed prototype using FastAPI and Docker.',
          ],
        },
      ],
      education: [
        {
          id: 'edu_1',
          institution: 'Lovely Professional University (LPU)',
          period: '2021 – 2025 (Expected)',
          degree: 'B.Tech in Computer Science and Engineering',
          score: 'CGPA: 8.4 / 10',
        },
      ],
      recentActivity: [
        {
          id: 'act_1',
          type: 'github',
          title: 'Pushed new commit to tathastu-ai',
          timeAgo: '2 hours ago',
        },
        {
          id: 'act_2',
          type: 'leetcode',
          title: 'Solved a LeetCode problem (Hard)',
          timeAgo: '5 hours ago',
        },
        {
          id: 'act_3',
          type: 'project',
          title: 'Updated project: RAG Chatbot',
          timeAgo: 'yesterday',
        },
      ],
      aiSpecializations: ['Generative AI', 'Retrieval-Augmented Generation', 'LLM Agent Architectures'],
      collaborationInterests: [
        'Open-source AI tooling',
        'Model evaluation pipelines',
        'Research paper implementations',
      ],
      discoverable: true,
      profileVisibility: 'public',
      contactVisibility: 'connections_only',
      isLinkedWithTathastu: true,
      tathastuSyncStatus: 'synced',
      tathastuSyncSettings: {
        autoSyncProjects: true,
        autoSyncSkills: true,
        autoSyncAchievements: true,
      },
      isDemo: true,
      role: 'member',
    };

    const priya: MemberProfile = {
      id: 'usr_priya',
      email: 'priya.mehta@iiitd.ac.in',
      fullName: 'Priya Mehta',
      headline: 'AI Researcher @ IIITD | Computer Vision & Medical Diagnostics',
      avatarUrl: '/images/priya_avatar.jpg',
      bannerUrl: '/images/campus_banner.jpg',
      isVerified: true,
      verifiedCategory: 'institution',
      verifiedAt: '2026-07-10T12:00:00Z',
      plan: 'free',
      statusBadges: ['Researcher', 'PhD Scholar', 'Vision Transformers'],
      location: 'New Delhi, India',
      about:
        'Doctoral researcher at IIIT Delhi specializing in self-supervised computer vision models and federated medical diagnostics.',
      contextTags: ['IIITD', 'priyamehta.ai', 'priya.mehta@iiitd.ac.in'],
      socialLinks: {
        github: 'https://github.com/priyamehta-vision',
        linkedin: 'https://linkedin.com/in/priyamehta-ai',
      },
      metrics: {
        projects: 8,
        skills: 24,
        achievements: 6,
        githubContributions: '410+',
        leetcodeProblems: '340+',
        publications: 5,
      },
      skills: ['PyTorch', 'Computer Vision', 'Vision Transformers', 'Medical Imaging', 'Python'],
      projects: [],
      experience: [],
      education: [
        {
          id: 'edu_p1',
          institution: 'Indraprastha Institute of Information Technology Delhi (IIITD)',
          period: '2023 – 2027',
          degree: 'Ph.D. in Computer Science',
          score: 'CGPA: 9.2 / 10',
        },
      ],
      recentActivity: [],
      aiSpecializations: ['Computer Vision', 'Medical Diagnostics'],
      collaborationInterests: ['Model-evaluation collaborations', 'Clinical dataset curation'],
      discoverable: true,
      profileVisibility: 'public',
      contactVisibility: 'connections_only',
      isLinkedWithTathastu: true,
      tathastuSyncStatus: 'synced',
      tathastuSyncSettings: { autoSyncProjects: true, autoSyncSkills: true, autoSyncAchievements: true },
      isDemo: true,
      role: 'member',
    };

    const aman: MemberProfile = {
      id: 'usr_aman',
      email: 'aman.verma@google.com',
      fullName: 'Aman Verma',
      headline: 'ML Engineer @ Google | Distributed Systems & Ray Architecture',
      avatarUrl: '/images/aman_avatar.jpg',
      bannerUrl: '/images/campus_banner.jpg',
      isVerified: true,
      verifiedCategory: 'organization',
      verifiedAt: '2026-06-20T11:00:00Z',
      plan: 'premium',
      statusBadges: ['Google', 'ML Infrastructure', 'Distributed Training'],
      location: 'Bengaluru, Karnataka, India',
      about: 'Building high-scale distributed training orchestration and GPU cluster optimization pipelines.',
      contextTags: ['Google', 'IIT Bombay'],
      socialLinks: {},
      metrics: { projects: 15, skills: 35, achievements: 9, githubContributions: '650+', leetcodeProblems: '920+', publications: 3 },
      skills: ['Distributed Systems', 'Ray', 'CUDA', 'TensorRT', 'Kubernetes', 'Python'],
      projects: [],
      experience: [],
      education: [],
      recentActivity: [],
      aiSpecializations: ['Distributed ML Systems', 'Inference Acceleration'],
      collaborationInterests: ['Open source distributed training', 'Mentoring young engineers'],
      discoverable: true,
      profileVisibility: 'public',
      contactVisibility: 'connections_only',
      isLinkedWithTathastu: true,
      tathastuSyncStatus: 'synced',
      tathastuSyncSettings: { autoSyncProjects: true, autoSyncSkills: true, autoSyncAchievements: true },
      isDemo: true,
      role: 'member',
    };

    const neha: MemberProfile = {
      id: 'usr_neha',
      email: 'neha.kapoor@lpu.in',
      fullName: 'Neha Kapoor',
      headline: 'GenAI Builder | LPU | LangChain & Vector Systems Specialist',
      avatarUrl: '/images/neha_avatar.jpg',
      bannerUrl: '/images/campus_banner.jpg',
      isVerified: false,
      plan: 'free',
      statusBadges: ['Student', 'GenAI Builder', 'Open to collaborations'],
      location: 'Phagwara, Punjab, India',
      about: 'Building next-gen conversational workflows, agentic memory networks, and multi-tenant RAG systems.',
      contextTags: ['LPU', 'neha.dev'],
      socialLinks: {},
      metrics: { projects: 9, skills: 22, achievements: 3, githubContributions: '280+', leetcodeProblems: '510+', publications: 1 },
      skills: ['LangChain', 'FastAPI', 'Pinecone', 'Next.js', 'Python', 'Vector DBs', 'RAG'],
      projects: [],
      experience: [],
      education: [],
      recentActivity: [],
      aiSpecializations: ['Agentic RAG', 'Hybrid Search', 'Vector Embeddings'],
      collaborationInterests: ['GenAI hackathons', 'RAG evaluation frameworks'],
      discoverable: true,
      profileVisibility: 'public',
      contactVisibility: 'connections_only',
      isLinkedWithTathastu: true,
      tathastuSyncStatus: 'synced',
      tathastuSyncSettings: { autoSyncProjects: true, autoSyncSkills: true, autoSyncAchievements: true },
      isDemo: true,
      role: 'member',
    };

    const admin: MemberProfile = {
      id: 'usr_admin',
      email: 'admin@aitathastu.com',
      fullName: 'Tathastu Trust & Safety Admin',
      headline: 'Platform Verification & Moderation Authority @ Tathastu Collaborate',
      avatarUrl: '/images/rahul_avatar.jpg',
      bannerUrl: '/images/campus_banner.jpg',
      isVerified: true,
      verifiedCategory: 'organization',
      plan: 'premium',
      statusBadges: ['Platform Admin', 'Trust & Safety', 'Audit Reviewer'],
      location: 'New Delhi, India',
      about: 'Authorized safety and credential verification administrator for Tathastu Collaborate.',
      contextTags: ['Tathastu Ops', 'Security Admin'],
      socialLinks: {},
      metrics: { projects: 0, skills: 10, achievements: 0, githubContributions: '0', leetcodeProblems: '0', publications: 0 },
      skills: ['Moderation', 'Audit Compliance', 'OIDC Federation'],
      projects: [],
      experience: [],
      education: [],
      recentActivity: [],
      aiSpecializations: ['Security', 'Identity'],
      collaborationInterests: [],
      discoverable: false,
      profileVisibility: 'private',
      contactVisibility: 'hidden',
      isLinkedWithTathastu: true,
      tathastuSyncStatus: 'synced',
      tathastuSyncSettings: { autoSyncProjects: false, autoSyncSkills: false, autoSyncAchievements: false },
      role: 'admin',
    };

    const initial: DatabaseState = {
      members: {
        [rahul.id]: rahul,
        [priya.id]: priya,
        [aman.id]: aman,
        [neha.id]: neha,
        [admin.id]: admin,
      },
      credentials: {},
      identityMappings: {},
      connections: {
        conn_rahul_priya: {
          id: 'conn_rahul_priya',
          requesterId: 'usr_priya',
          recipientId: 'usr_rahul',
          status: 'accepted',
          introMessage: 'Hi Rahul, I noticed your RAG assistant project and would love to connect!',
          createdAt: '2026-09-15T10:00:00Z',
          updatedAt: '2026-09-15T12:30:00Z',
        },
      },
      conversations: {
        conv_rahul_priya: {
          id: 'conv_rahul_priya',
          participantIds: ['usr_rahul', 'usr_priya'],
          lastMessage: {
            content: 'I would love to run a test on your benchmark datasets this weekend!',
            timestamp: '2026-10-09T14:15:00Z',
            senderId: 'usr_priya',
          },
          unreadCounts: { usr_rahul: 1, usr_priya: 0 },
          updatedAt: '2026-10-09T14:15:00Z',
        },
      },
      messages: [
        {
          id: 'msg_1',
          conversationId: 'conv_rahul_priya',
          senderId: 'usr_priya',
          recipientId: 'usr_rahul',
          content: 'Hi Rahul! Congratulations on the Tathastu AI Assistant project!',
          timestamp: '2026-10-09T14:00:00Z',
          status: 'read',
        },
        {
          id: 'msg_2',
          conversationId: 'conv_rahul_priya',
          senderId: 'usr_rahul',
          recipientId: 'usr_priya',
          content: 'Thanks Priya! Your recent CVPR workshop paper on MedVision looked super inspiring.',
          timestamp: '2026-10-09T14:05:00Z',
          status: 'read',
        },
        {
          id: 'msg_3',
          conversationId: 'conv_rahul_priya',
          senderId: 'usr_priya',
          recipientId: 'usr_rahul',
          content: 'I would love to run a test on your benchmark datasets this weekend!',
          timestamp: '2026-10-09T14:15:00Z',
          status: 'delivered',
        },
      ],
      verificationRequests: {
        vreq_neha: {
          id: 'vreq_neha',
          memberId: 'usr_neha',
          memberName: 'Neha Kapoor',
          memberEmail: 'neha.kapoor@lpu.in',
          category: 'institution',
          evidenceSummary:
            'Official LPU student registration card (Registration ID: 12108745) valid through June 2026.',
          status: 'pending',
          createdAt: '2026-10-08T09:30:00Z',
        },
      },
      verificationAuditLogs: [],
      abuseReports: {},
      profileViewLedger: [],
      blockedUsers: [],
      notifications: [
        {
          id: 'notif_1',
          recipientId: 'usr_rahul',
          actorId: 'usr_priya',
          type: 'message',
          title: 'New message from Priya Mehta',
          body: 'I would love to run a test on your benchmark datasets this weekend!',
          isRead: false,
          createdAt: '2026-10-09T14:15:00Z',
        },
      ],
      savedMembers: {},
      webhookEvents: {},
    };

    const dir = path.dirname(DATA_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_FILE_PATH, JSON.stringify(initial, null, 2), 'utf-8');

    return initial;
  }

  // --- Map-like Compatibility Getters for legacy callers ---
  public get members() {
    return {
      get: (id: string): MemberProfile | undefined => this.getMemberById(id) || undefined,
      values: (): MemberProfile[] => this.getAllMembers(),
      entries: (): [string, MemberProfile][] => Object.entries(this.state.members),
    };
  }

  public get connections() {
    return {
      get: (id: string): ConnectionRecord | undefined => this.state.connections[id] || undefined,
      values: (): ConnectionRecord[] => this.getAllConnections(),
      entries: (): [string, ConnectionRecord][] => Object.entries(this.state.connections),
    };
  }

  public get conversations() {
    return {
      get: (id: string): Conversation | undefined => this.getConversationById(id) || undefined,
      values: (): Conversation[] => this.getAllConversations(),
      entries: (): [string, Conversation][] => Object.entries(this.state.conversations),
    };
  }

  public get messages(): DirectMessage[] {
    return this.state.messages;
  }

  public get verificationRequests() {
    return {
      get: (id: string): VerificationRequest | undefined =>
        this.state.verificationRequests[id] || undefined,
      values: (): VerificationRequest[] => this.getAllVerificationRequests(),
    };
  }

  public get verificationAuditLogs(): VerificationAuditLog[] {
    return this.state.verificationAuditLogs;
  }

  // --- Members ---
  public getMemberById(id: string): MemberProfile | null {
    return this.state.members[id] || null;
  }

  public getMemberByEmail(email: string): MemberProfile | null {
    const cleanEmail = email.toLowerCase().trim();
    for (const m of Object.values(this.state.members)) {
      if (m.email.toLowerCase() === cleanEmail) return m;
    }
    return null;
  }

  public getMemberByTathastuUserId(tathastuUserId: string): MemberProfile | null {
    if (!tathastuUserId) return null;
    for (const m of Object.values(this.state.members)) {
      if (m.tathastu_user_id === tathastuUserId) return m;
    }
    const mapping = this.getMappingByExternalSub('aitathastu_oidc', tathastuUserId);
    if (mapping) {
      return this.getMemberById(mapping.memberId);
    }
    return null;
  }

  public saveMember(member: MemberProfile): void {
    applyOpenProfilePolicy(member);
    this.state.members[member.id] = member;
    this.persistToDisk();
    if (isNeonConfigured()) {
      MembersRepository.saveMember(member).catch((err) => {
        console.error('Failed to sync member to PostgreSQL:', err);
      });
    }
  }

  /** Saves and, in Postgres mode, durably writes before returning. */
  public async saveMemberAsync(member: MemberProfile): Promise<void> {
    applyOpenProfilePolicy(member);
    const previous = this.state.members[member.id];
    this.state.members[member.id] = member;
    this.persistToDisk();
    try {
      await this.flush();
    } catch (err) {
      // Not durable: do not leave an unsaved version visible to later requests.
      if (this.state.members[member.id] === member) {
        if (previous) this.state.members[member.id] = previous;
        else delete this.state.members[member.id];
      }
      throw err;
    }
    if (isNeonConfigured() && !this.injectedPool) {
      // Legacy relational copy (secondary; nothing reads it). Never fails the request.
      await MembersRepository.saveMember(member).catch((err) => {
        console.error('Failed to sync member to legacy relational tables:', err?.message || err);
      });
    }
  }

  public getAllMembers(): MemberProfile[] {
    return Object.values(this.state.members);
  }

  // --- Password Credentials ---
  public setCredential(userId: string, hash: string, salt: string): void {
    this.state.credentials[userId] = { passwordHash: hash, salt };
    this.persistToDisk();
  }

  /** Removes a password (account deletion). In Postgres mode the next flush writes the tombstone, as eraseMemberAsync does. */
  public deleteCredential(userId: string): void {
    if (!this.state.credentials[userId]) return;
    delete this.state.credentials[userId];
    this.persistToDisk();
  }

  public getCredential(userId: string): { passwordHash: string; salt: string } | null {
    return this.state.credentials[userId] || null;
  }

  // --- External Identity Mapping (OIDC / SSO) ---
  public getMappingByExternalSub(
    provider: 'aitathastu_oidc' | 'google',
    externalSub: string
  ): ExternalIdentityMapping | null {
    for (const m of Object.values(this.state.identityMappings)) {
      if (m.provider === provider && m.externalSubjectId === externalSub) return m;
    }
    return null;
  }

  public getMappingByMemberId(
    provider: 'aitathastu_oidc' | 'google',
    memberId: string
  ): ExternalIdentityMapping | null {
    for (const m of Object.values(this.state.identityMappings)) {
      if (m.provider === provider && m.memberId === memberId) return m;
    }
    return null;
  }

  public setMapping(mapping: ExternalIdentityMapping): void {
    this.state.identityMappings[mapping.id] = mapping;
    this.persistToDisk();
  }

  public removeMapping(mappingId: string): void {
    delete this.state.identityMappings[mappingId];
    this.persistToDisk();
  }

  /**
   * Erases a member and everything that identifies them: the profile, password credential, identity
   * mappings, connections, conversations and messages, notifications, saved lists, blocks, profile
   * views and social records they authored. Used when an AI Tathastu account that Collaborate created
   * automatically is deleted. Durable before returning (Postgres mode writes tombstones that other
   * instances observe). Idempotent: erasing an unknown id changes nothing. Returns what was removed.
   */
  public async eraseMemberAsync(memberId: string): Promise<{ removed: Record<string, number> }> {
    const s = this.state;
    const removed: Record<string, number> = {};
    const count = (k: string, n: number) => { if (n) removed[k] = (removed[k] ?? 0) + n; };
    const dropWhere = <T>(rec: Record<string, T> | undefined, k: string, hit: (v: T) => boolean) => {
      if (!rec) return;
      for (const [id, v] of Object.entries(rec)) if (hit(v)) { delete rec[id]; count(k, 1); }
    };
    const involves = (v: any) =>
      Boolean(v) && [v.authorId, v.userId, v.memberId, v.ownerId, v.actorId, v.viewerId, v.reporterId].includes(memberId);

    if (s.members[memberId]) { delete s.members[memberId]; count('member', 1); }
    if (s.credentials[memberId]) { delete s.credentials[memberId]; count('credential', 1); }
    dropWhere(s.identityMappings, 'identity_mapping', (m) => m.memberId === memberId);
    dropWhere(s.connections, 'connection', (c) => c.requesterId === memberId || c.recipientId === memberId);
    const convIds = new Set<string>();
    dropWhere(s.conversations, 'conversation', (c) => {
      const hit = c.participantIds.includes(memberId);
      if (hit) convIds.add(c.id);
      return hit;
    });
    const msgBefore = s.messages.length;
    s.messages = s.messages.filter((m) => !convIds.has(m.conversationId) && m.senderId !== memberId && m.recipientId !== memberId);
    count('message', msgBefore - s.messages.length);
    const notifBefore = s.notifications.length;
    s.notifications = s.notifications.filter((n) => n.recipientId !== memberId && n.actorId !== memberId);
    count('notification', notifBefore - s.notifications.length);
    const viewBefore = s.profileViewLedger.length;
    s.profileViewLedger = s.profileViewLedger.filter((v) => v.viewerId !== memberId && v.targetId !== memberId);
    count('profile_view', viewBefore - s.profileViewLedger.length);
    const blockBefore = s.blockedUsers.length;
    s.blockedUsers = s.blockedUsers.filter((b) => !b.split(':').includes(memberId));
    count('block', blockBefore - s.blockedUsers.length);
    if (s.savedMembers) {
      if (s.savedMembers[memberId]) { delete s.savedMembers[memberId]; count('saved_members', 1); }
      for (const [owner, list] of Object.entries(s.savedMembers)) {
        if (list.includes(memberId)) s.savedMembers[owner] = list.filter((id) => id !== memberId);
      }
    }
    for (const k of ['posts', 'postComments', 'postLikes', 'postBookmarks', 'postShares', 'postVotes', 'postViews', 'mediaObjects'] as const) {
      dropWhere(s[k], k, involves);
    }
    if (Object.keys(removed).length) this.markSocialChanged();
    this.persistToDisk();
    await this.flush();
    return { removed };
  }

  // --- Webhook delivery ledger (shared by all instances in Postgres mode) ---

  /**
   * Claims a delivery for processing.
   *   'claimed'      new delivery, or a previously failed / abandoned one: process it now.
   *   'processed'    already handled successfully: acknowledge as duplicate.
   *   'in_progress'  another instance (or request) is processing it right now.
   * A delivery stays retryable until completeWebhookDelivery() is called.
   */
  public async beginWebhookDelivery(
    provider: string,
    eventId: string,
    eventType: string,
    lockSeconds = 120
  ): Promise<'claimed' | 'processed' | 'in_progress'> {
    if (this.docMode) {
      const hookId = `wh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const res = await this.pool.query(
        `INSERT INTO webhook_events (id, provider, event_id, event_type, payload, processed_at, status, attempts, locked_until)
         VALUES ($1, $2, $3, $4, '{}'::jsonb, now(), 'processing', 1, now() + make_interval(secs => $5))
         ON CONFLICT (provider, event_id) DO UPDATE
           SET status = 'processing', attempts = webhook_events.attempts + 1,
               locked_until = now() + make_interval(secs => $5), last_error = NULL
         WHERE webhook_events.status = 'failed'
            OR (webhook_events.status = 'processing' AND webhook_events.locked_until < now())
         RETURNING id`,
        [hookId, provider, eventId, eventType, lockSeconds]
      );
      if (res.rows && res.rows.length > 0) return 'claimed';
      const cur = await this.pool.query('SELECT status FROM webhook_events WHERE provider = $1 AND event_id = $2', [provider, eventId]);
      return cur.rows?.[0]?.status === 'processed' ? 'processed' : 'in_progress';
    }

    if (!this.state.webhookEvents) this.state.webhookEvents = {};
    const key = `${provider}:${eventId}`;
    const existing = this.state.webhookEvents[key];
    const now = Date.now();
    if (existing) {
      const status = existing.status ?? 'processed'; // pre-ledger entries were processed
      if (status === 'processed') return 'processed';
      if (status === 'processing' && existing.lockedUntil && existing.lockedUntil > now) return 'in_progress';
    }
    this.state.webhookEvents[key] = {
      provider,
      eventId,
      eventType,
      processedAt: new Date().toISOString(),
      status: 'processing',
      attempts: (existing?.attempts ?? 0) + 1,
      lockedUntil: now + lockSeconds * 1000,
    };
    this.persistToDisk();
    return 'claimed';
  }

  public async completeWebhookDelivery(provider: string, eventId: string): Promise<void> {
    if (this.docMode) {
      await this.pool.query(
        `UPDATE webhook_events SET status = 'processed', processed_at = now(), locked_until = NULL, last_error = NULL
         WHERE provider = $1 AND event_id = $2`,
        [provider, eventId]
      );
      return;
    }
    const entry = this.state.webhookEvents?.[`${provider}:${eventId}`];
    if (entry) {
      entry.status = 'processed';
      entry.processedAt = new Date().toISOString();
      delete entry.lockedUntil;
      delete entry.lastError;
      this.persistToDisk();
    }
  }

  public async failWebhookDelivery(provider: string, eventId: string, error: string): Promise<void> {
    const lastError = error.slice(0, 500);
    if (this.docMode) {
      await this.pool.query(
        `UPDATE webhook_events SET status = 'failed', locked_until = NULL, last_error = $3 WHERE provider = $1 AND event_id = $2`,
        [provider, eventId, lastError]
      );
      return;
    }
    const entry = this.state.webhookEvents?.[`${provider}:${eventId}`];
    if (entry) {
      entry.status = 'failed';
      entry.lastError = lastError;
      delete entry.lockedUntil;
      this.persistToDisk();
    }
  }

  /** Delivery state for operators and tests (never includes payloads). */
  public async getWebhookDelivery(provider: string, eventId: string): Promise<{ status: string; attempts: number; lastError?: string | null } | null> {
    if (this.docMode) {
      const res = await this.pool.query(
        'SELECT status, attempts, last_error FROM webhook_events WHERE provider = $1 AND event_id = $2',
        [provider, eventId]
      );
      const r = res.rows?.[0];
      return r ? { status: r.status, attempts: Number(r.attempts), lastError: r.last_error } : null;
    }
    const e = this.state.webhookEvents?.[`${provider}:${eventId}`];
    return e ? { status: e.status ?? 'processed', attempts: e.attempts ?? 1, lastError: e.lastError ?? null } : null;
  }

  // --- Webhook Events (payment provider: claim-once semantics, unchanged) ---
  public async isWebhookProcessedAsync(provider: string, eventId: string): Promise<boolean> {
    if (isNeonConfigured()) {
      try {
        const pool = getNeonPool();
        if (pool) {
          const res = await pool.query(
            'SELECT id FROM webhook_events WHERE provider = $1 AND event_id = $2',
            [provider, eventId]
          );
          if (res.rows && res.rows.length > 0) return true;
        }
      } catch (err) {
        console.warn('[DurableDB] Postgres webhook query failed, checking local state:', err);
      }
    }
    return this.isWebhookProcessed(provider, eventId);
  }

  public isWebhookProcessed(provider: string, eventId: string): boolean {
    if (!this.state.webhookEvents) this.state.webhookEvents = {};
    const key = `${provider}:${eventId}`;
    const entry = this.state.webhookEvents[key];
    // Pre-ledger entries have no status and were processed; failed/in-progress ones are not.
    return Boolean(entry) && (entry.status ?? 'processed') === 'processed';
  }

  public async recordWebhookEventAsync(
    provider: string,
    eventId: string,
    eventType: string = 'webhook',
    payload: any = {}
  ): Promise<void> {
    this.recordWebhookEvent(provider, eventId, eventType);

    if (isNeonConfigured()) {
      try {
        const pool = getNeonPool();
        if (pool) {
          const hookId = `wh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
          await pool.query(
            `INSERT INTO webhook_events (id, provider, event_id, event_type, payload, processed_at)
             VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)
             ON CONFLICT (provider, event_id) DO NOTHING`,
            [hookId, provider, eventId, eventType, JSON.stringify(payload)]
          );
        }
      } catch (err) {
        console.warn('[DurableDB] Postgres webhook record failed:', err);
      }
    }
  }

  /**
   * Atomically claims a webhook event ID. Returns true exactly once per (provider, eventId).
   * - Postgres: INSERT ... ON CONFLICT DO NOTHING RETURNING relies on UNIQUE(provider, event_id),
   *   so concurrent deliveries across instances cannot both win. DB errors propagate
   *   (callers must fail closed).
   * - Local store: synchronous check-and-set (atomic within this single-threaded process).
   */
  public async claimWebhookEventAsync(
    provider: string,
    eventId: string,
    eventType: string = 'webhook',
    payload: any = {}
  ): Promise<boolean> {
    if (isNeonConfigured()) {
      const pool = getNeonPool();
      if (!pool) throw new Error('WEBHOOK_STORE_UNAVAILABLE');
      const hookId = `wh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const res = await pool.query(
        `INSERT INTO webhook_events (id, provider, event_id, event_type, payload, processed_at)
         VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)
         ON CONFLICT (provider, event_id) DO NOTHING
         RETURNING id`,
        [hookId, provider, eventId, eventType, JSON.stringify(payload)]
      );
      const claimed = Boolean(res.rows && res.rows.length > 0);
      if (claimed) this.recordWebhookEvent(provider, eventId, eventType);
      return claimed;
    }
    if (this.isWebhookProcessed(provider, eventId)) return false;
    this.recordWebhookEvent(provider, eventId, eventType);
    return true;
  }

  public recordWebhookEvent(provider: string, eventId: string, eventType: string = 'generic'): void {
    if (!this.state.webhookEvents) this.state.webhookEvents = {};
    const key = `${provider}:${eventId}`;
    this.state.webhookEvents[key] = {
      provider,
      eventId,
      eventType,
      processedAt: new Date().toISOString(),
    };
    this.persistToDisk();
  }

  // --- Profile Quota Ledger (Atomic 3-profile daily limit in Asia/Kolkata) ---
  public getDistinctDailyViews(viewerId: string, dateKey?: string): ProfileViewLedgerEntry[] {
    const key = dateKey || getKolkataDateKey();
    return this.state.profileViewLedger.filter(
      (entry) => entry.viewerId === viewerId && entry.dateKey === key
    );
  }

  public recordProfileView(
    viewerId: string,
    targetId: string
  ): { allowed: boolean; remaining: number; alreadyViewedToday: boolean } {
    if (viewerId === targetId) {
      return { allowed: true, remaining: 3, alreadyViewedToday: true };
    }

    const viewer = this.getMemberById(viewerId);
    if (!viewer) return { allowed: false, remaining: 0, alreadyViewedToday: false };

    if (isPremiumActive(viewer)) {
      return { allowed: true, remaining: 9999, alreadyViewedToday: false };
    }

    const dateKey = getKolkataDateKey();
    const todayEntries = this.getDistinctDailyViews(viewerId, dateKey);
    const existing = todayEntries.find((e) => e.targetId === targetId);

    if (existing) {
      const uniqueTargets = new Set(todayEntries.map((e) => e.targetId));
      return {
        allowed: true,
        remaining: Math.max(0, 3 - uniqueTargets.size),
        alreadyViewedToday: true,
      };
    }

    const uniqueTargets = new Set(todayEntries.map((e) => e.targetId));
    if (uniqueTargets.size >= 3) {
      return { allowed: false, remaining: 0, alreadyViewedToday: false };
    }

    const entry: ProfileViewLedgerEntry = {
      id: `view_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      viewerId,
      targetId,
      dateKey,
      viewedAt: new Date().toISOString(),
    };
    this.state.profileViewLedger.push(entry);
    uniqueTargets.add(targetId);
    this.persistToDisk();

    if (isNeonConfigured()) {
      QuotaRepository.recordViewIfEligible(viewerId, targetId, dateKey, false).catch((err) => {
        console.error('Failed to sync profile view to Neon:', err);
      });
    }

    return { allowed: true, remaining: Math.max(0, 3 - uniqueTargets.size), alreadyViewedToday: false };
  }

  // --- Public career profiles (/p/<handle>) ---
  public getMemberByPublicHandle(handle: string): MemberProfile | null {
    if (typeof handle !== 'string' || !PUBLIC_HANDLE_PATTERN.test(handle)) return null;
    for (const m of Object.values(this.state.members)) if (m.publicHandle === handle) return m;
    return null;
  }

  /**
   * Counts one view of `ownerId`'s public profile. A viewer's identity is stored only when they are signed in AND
   * chose to be identified (identifyWhenViewing); every other view is an anonymous count. Owners viewing their own
   * profile are not counted. One document per (owner, Kolkata day), never the member document.
   */
  public recordPublicProfileView(ownerId: string, viewer: MemberProfile | null): void {
    if (viewer && viewer.id === ownerId) return;
    const dateKey = getKolkataDateKey();
    const id = `${ownerId}|${dateKey}`;
    const days = (this.state.publicProfileViewDays ??= {});
    const day: PublicProfileViewDay = days[id] ? structuredClone(days[id]) : { ownerId, dateKey, anonymous: 0, identified: [] };
    const at = new Date().toISOString();
    if (viewer && viewer.identifyWhenViewing === true) {
      const seen = day.identified.find((v) => v.memberId === viewer.id);
      if (seen) seen.at = at;
      else if (day.identified.length < 500) day.identified.push({ memberId: viewer.id, at });
      else day.anonymous++; // a single day's identified list is capped; further views still count
    } else {
      day.anonymous++;
    }
    days[id] = day;
    this.persistToDisk();
  }

  /** The owner's public-profile views over the last `days` Kolkata days (identified viewers newest first). */
  public getPublicProfileViewStats(ownerId: string, days = 90) {
    const since = new Date(Date.now() - days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    let anonymous = 0;
    const daily: Record<string, number> = {};
    const identified = new Map<string, string>();
    for (const d of Object.values(this.state.publicProfileViewDays ?? {}) as PublicProfileViewDay[]) {
      if (d.ownerId !== ownerId || d.dateKey < since) continue;
      anonymous += d.anonymous;
      daily[d.dateKey] = d.anonymous + d.identified.length;
      for (const v of d.identified) if ((identified.get(v.memberId) ?? '') < v.at) identified.set(v.memberId, v.at);
    }
    const identifiedViews = Object.values(daily).reduce((a, b) => a + b, 0) - anonymous;
    return {
      total: anonymous + identifiedViews,
      anonymous,
      identifiedViews,
      viewers: [...identified.entries()].sort((a, b) => b[1].localeCompare(a[1])).map(([memberId, at]) => ({ memberId, at })),
      daily,
      windowDays: days,
    };
  }

  // --- Connections ---
  public getConnectionState(userA: string, userB: string): ConnectionRecord | null {
    for (const conn of Object.values(this.state.connections)) {
      if (
        (conn.requesterId === userA && conn.recipientId === userB) ||
        (conn.requesterId === userB && conn.recipientId === userA)
      ) {
        return conn;
      }
    }
    return null;
  }

  public sendConnectionRequest(
    fromId: string,
    toId: string,
    introMessage?: string
  ): ConnectionRecord {
    if (fromId === toId) throw new Error('Cannot connect with yourself');
    if (this.isBlocked(fromId, toId)) {
      throw new Error('Action blocked due to safety settings');
    }
    const existing = this.getConnectionState(fromId, toId);
    if (existing) {
      if (existing.status === 'blocked') throw new Error('Cannot connect with this member');
      if (existing.status === 'accepted') throw new Error('Already connected');
      if (existing.status === 'request_sent') throw new Error('Request already pending');
      // Rejected / withdrawn / removed: reuse the one record for this pair (a second record would
      // leave two states for the same two people, and lookups could return the stale one).
      existing.requesterId = fromId;
      existing.recipientId = toId;
      existing.status = 'request_sent';
      existing.introMessage = introMessage?.trim();
      existing.updatedAt = new Date().toISOString();
      this.persistToDisk();
      if (isNeonConfigured()) {
        ConnectionsRepository.setStatus(fromId, toId, 'request_sent', introMessage).catch((err) => {
          console.error('Failed to sync connection request to Neon:', err);
        });
      }
      return existing;
    }

    const record: ConnectionRecord = {
      id: `conn_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      requesterId: fromId,
      recipientId: toId,
      status: 'request_sent',
      introMessage: introMessage?.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.state.connections[record.id] = record;
    this.persistToDisk();
    if (isNeonConfigured()) {
      ConnectionsRepository.setStatus(fromId, toId, 'request_sent', introMessage).catch((err) => {
        console.error('Failed to sync connection request to Neon:', err);
      });
    }
    return record;
  }

  public respondToConnection(
    connectionId: string,
    responderId: string,
    action: 'accept' | 'reject' | 'withdraw'
  ): ConnectionRecord {
    const conn = this.state.connections[connectionId];
    if (!conn) throw new Error('Connection request not found');
    // Only a pending request can be answered or withdrawn (no reviving a rejected/withdrawn one).
    if (conn.status !== 'request_sent') throw new Error('Request is no longer pending');

    if (action === 'withdraw') {
      if (conn.requesterId !== responderId) throw new Error('Only sender can withdraw');
      conn.status = 'withdrawn';
    } else {
      if (conn.recipientId !== responderId) throw new Error('Unauthorized responder');
      conn.status = action === 'accept' ? 'accepted' : 'rejected';
    }
    conn.updatedAt = new Date().toISOString();
    this.persistToDisk();
    if (isNeonConfigured()) {
      ConnectionsRepository.setStatus(conn.requesterId, conn.recipientId, conn.status).catch((err) => {
        console.error('Failed to sync connection response to PostgreSQL:', err);
      });
    }
    return conn;
  }

  public async sendConnectionRequestAsync(
    fromId: string,
    toId: string,
    introMessage?: string
  ): Promise<ConnectionRecord> {
    const conn = this.sendConnectionRequest(fromId, toId, introMessage);
    if (isNeonConfigured()) {
      await ConnectionsRepository.setStatus(fromId, toId, 'request_sent', introMessage);
    }
    return conn;
  }

  public async respondToConnectionAsync(
    connectionId: string,
    responderId: string,
    action: 'accept' | 'reject' | 'withdraw'
  ): Promise<ConnectionRecord> {
    const conn = this.respondToConnection(connectionId, responderId, action);
    if (isNeonConfigured()) {
      await ConnectionsRepository.setStatus(conn.requesterId, conn.recipientId, conn.status);
    }
    return conn;
  }

  public removeConnection(userId1: string, userId2: string): boolean {
    const conn = this.getConnectionState(userId1, userId2);
    if (conn) {
      conn.status = 'removed';
      conn.updatedAt = new Date().toISOString();
      this.persistToDisk();
      return true;
    }
    return false;
  }

  public getAllConnections(): ConnectionRecord[] {
    return Object.values(this.state.connections);
  }

  // --- Blocking ---
  public blockMember(blockerId: string, blockedId: string): void {
    const key = `${blockerId}:${blockedId}`;
    if (!this.state.blockedUsers.includes(key)) {
      this.state.blockedUsers.push(key);
    }
    const conn = this.getConnectionState(blockerId, blockedId);
    if (conn) {
      conn.status = 'blocked';
      conn.updatedAt = new Date().toISOString();
    }
    this.persistToDisk();
    if (isNeonConfigured()) {
      ConnectionsRepository.blockUser(blockerId, blockedId).catch((err) => {
        console.error('Failed to sync block to Neon:', err);
      });
    }
  }

  public unblockMember(blockerId: string, blockedId: string): void {
    const key = `${blockerId}:${blockedId}`;
    const idx = this.state.blockedUsers.indexOf(key);
    if (idx !== -1) {
      this.state.blockedUsers.splice(idx, 1);
    }
    const conn = this.getConnectionState(blockerId, blockedId);
    if (conn && conn.status === 'blocked') {
      conn.status = 'removed';
      conn.updatedAt = new Date().toISOString();
    }
    this.persistToDisk();
  }

  /** Unblock, also in the relational mirror (messaging checks user_blocks there). */
  public async unblockMemberAsync(blockerId: string, blockedId: string): Promise<void> {
    this.unblockMember(blockerId, blockedId);
    if (isNeonConfigured()) {
      await ConnectionsRepository.unblockUser(blockerId, blockedId);
    }
  }

  /** Ids this member blocked (not the members who blocked them). */
  public getMembersBlockedBy(blockerId: string): string[] {
    return this.state.blockedUsers.flatMap((key) => {
      const [a, b] = key.split(':');
      return a === blockerId && b ? [b] : [];
    });
  }

  public isBlocked(userA: string, userB: string): boolean {
    return (
      this.state.blockedUsers.includes(`${userA}:${userB}`) ||
      this.state.blockedUsers.includes(`${userB}:${userA}`)
    );
  }

  // --- Messaging ---
  public sendMessage(senderId: string, recipientId: string, content: string): DirectMessage {
    if (this.isBlocked(senderId, recipientId)) {
      throw new Error('Message blocked by privacy boundary');
    }

    const conn = this.getConnectionState(senderId, recipientId);
    if (!conn || conn.status !== 'accepted') {
      throw new Error('Direct messages permitted only between accepted connections');
    }

    let conv: Conversation | undefined;
    for (const c of Object.values(this.state.conversations)) {
      if (
        (c.participantIds[0] === senderId && c.participantIds[1] === recipientId) ||
        (c.participantIds[0] === recipientId && c.participantIds[1] === senderId)
      ) {
        conv = c;
        break;
      }
    }

    if (!conv) {
      conv = {
        id: `conv_${senderId}_${recipientId}_${Date.now()}`,
        participantIds: [senderId, recipientId],
        unreadCounts: { [senderId]: 0, [recipientId]: 1 },
        updatedAt: new Date().toISOString(),
      };
      this.state.conversations[conv.id] = conv;
    } else {
      conv.unreadCounts[recipientId] = (conv.unreadCounts[recipientId] || 0) + 1;
      conv.updatedAt = new Date().toISOString();
    }

    const msg: DirectMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      conversationId: conv.id,
      senderId,
      recipientId,
      content: content.trim(),
      timestamp: new Date().toISOString(),
      status: 'delivered',
    };

    conv.lastMessage = {
      content: msg.content,
      timestamp: msg.timestamp,
      senderId,
    };

    this.state.messages.push(msg);
    this.persistToDisk();
    // The relational mirror is written once, by sendMessageAsync (it was also fired here, so every message
    // was inserted into direct_messages twice).
    return msg;
  }

  public async blockMemberAsync(blockerId: string, blockedId: string): Promise<void> {
    this.blockMember(blockerId, blockedId);
    if (isNeonConfigured()) {
      await ConnectionsRepository.blockUser(blockerId, blockedId);
    }
  }

  public async sendMessageAsync(senderId: string, recipientId: string, content: string): Promise<DirectMessage> {
    const msg = this.sendMessage(senderId, recipientId, content);
    if (isNeonConfigured()) {
      // The document store above is authoritative (it is what every read uses, and the request's flush makes it
      // durable). The relational mirror re-checks the connection against its own tables; when those lag, it must
      // not turn an already-saved message into an error for the sender.
      try {
        await MessagesRepository.sendMessage(senderId, recipientId, content);
      } catch (err: any) {
        console.error('[messages] relational mirror write failed:', err?.message || err);
      }
    }
    return msg;
  }

  public getMessagesForConversation(conversationId: string): DirectMessage[] {
    return this.state.messages.filter((m) => m.conversationId === conversationId);
  }

  public getAllConversations(): Conversation[] {
    return Object.values(this.state.conversations);
  }

  public getConversationById(id: string): Conversation | null {
    return this.state.conversations[id] || null;
  }

  public markMessagesRead(conversationId: string, readerId: string): void {
    const conv = this.state.conversations[conversationId];
    if (conv) {
      conv.unreadCounts[readerId] = 0;
    }
    for (const msg of this.state.messages) {
      if (msg.conversationId === conversationId && msg.recipientId === readerId) {
        msg.status = 'read';
      }
    }
    this.persistToDisk();
  }

  // --- Verification Reviews ---
  public submitVerificationRequest(
    memberId: string,
    category: 'identity' | 'institution' | 'organization',
    evidenceSummary: string
  ): VerificationRequest {
    const member = this.getMemberById(memberId);
    if (!member) throw new Error('Member not found');

    const req: VerificationRequest = {
      id: `vreq_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      memberId: member.id,
      memberName: member.fullName,
      memberEmail: member.email,
      category,
      evidenceSummary,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.state.verificationRequests[req.id] = req;
    this.persistToDisk();
    return req;
  }

  public reviewVerification(
    requestId: string,
    reviewerId: string,
    decision: 'approved' | 'rejected',
    notes: string
  ): VerificationRequest {
    const req = this.state.verificationRequests[requestId];
    if (!req) throw new Error('Verification request not found');

    req.status = decision;
    req.reviewerNotes = notes;
    req.reviewedBy = reviewerId;
    req.reviewedAt = new Date().toISOString();

    const member = this.getMemberById(req.memberId);
    if (member) {
      if (decision === 'approved') {
        member.isVerified = true;
        member.verifiedCategory = req.category;
        member.verifiedAt = req.reviewedAt;
      } else {
        member.isVerified = false;
      }
    }

    const audit: VerificationAuditLog = {
      id: `audit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      requestId,
      memberId: req.memberId,
      action: decision,
      reviewer: reviewerId,
      category: req.category,
      notes,
      timestamp: new Date().toISOString(),
    };
    this.state.verificationAuditLogs.push(audit);
    this.persistToDisk();
    if (isNeonConfigured()) {
      VerificationRepository.recordDecision(requestId, reviewerId, decision, notes).catch((err) => {
        console.error('Failed to sync verification decision to Neon:', err);
      });
    }
    return req;
  }

  public revokeVerification(memberId: string, reviewerId: string, reason: string): void {
    const member = this.getMemberById(memberId);
    if (!member) throw new Error('Member not found');
    member.isVerified = false;
    member.verifiedCategory = undefined;
    member.verifiedAt = undefined;

    const audit: VerificationAuditLog = {
      id: `audit_revoke_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      requestId: 'revocation',
      memberId,
      action: 'revoked',
      reviewer: reviewerId,
      category: 'identity',
      notes: reason,
      timestamp: new Date().toISOString(),
    };
    this.state.verificationAuditLogs.push(audit);
    this.persistToDisk();
    if (isNeonConfigured()) {
      VerificationRepository.recordRevocation(memberId, reviewerId, reason).catch((err) => {
        console.error('Failed to sync verification revocation to Neon:', err);
      });
    }
  }

  public getAllVerificationRequests(): VerificationRequest[] {
    return Object.values(this.state.verificationRequests);
  }

  public getVerificationAuditLogs(): VerificationAuditLog[] {
    return this.state.verificationAuditLogs;
  }

  // --- Abuse Reports & Moderation ---
  public submitAbuseReport(
    reporterId: string,
    reportedMemberId: string,
    reason: string,
    details?: string
  ): AbuseReport {
    const report: AbuseReport = {
      id: `rep_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      reporterId,
      reportedMemberId,
      reason,
      details: details || '',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    if (!this.state.abuseReports) {
      this.state.abuseReports = {};
    }
    this.state.abuseReports[report.id] = report;
    this.persistToDisk();
    return report;
  }

  public getAbuseReports(): AbuseReport[] {
    return Object.values(this.state.abuseReports || {});
  }

  // --- Notifications ---
  public addNotification(
    recipientId: string,
    type: AppNotification['type'],
    title: string,
    body: string,
    actorId?: string
  ): AppNotification {
    const notif: AppNotification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      recipientId,
      actorId,
      type,
      title,
      body,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.state.notifications.unshift(notif);
    this.persistToDisk();
    if (isNeonConfigured()) {
      NotificationsRepository.addNotification(recipientId, type, title, body, actorId).catch((err) => {
        console.error('Failed to sync notification to Neon:', err);
      });
    }
    return notif;
  }

  public getNotificationsForUser(userId: string): AppNotification[] {
    return this.state.notifications.filter((n) => n.recipientId === userId);
  }

  public markNotificationRead(notifId: string): void {
    const n = this.state.notifications.find((notif) => notif.id === notifId);
    if (n) {
      n.isRead = true;
      this.persistToDisk();
    }
  }

  // --- Saved Profiles ---
  public saveMemberBookmark(userId: string, targetMemberId: string): boolean {
    if (userId === targetMemberId) return false;
    if (!this.state.savedMembers) this.state.savedMembers = {};
    if (!this.state.savedMembers[userId]) this.state.savedMembers[userId] = [];
    if (!this.state.savedMembers[userId].includes(targetMemberId)) {
      this.state.savedMembers[userId].push(targetMemberId);
      this.persistToDisk();
      return true;
    }
    return false;
  }

  public removeMemberBookmark(userId: string, targetMemberId: string): boolean {
    if (!this.state.savedMembers || !this.state.savedMembers[userId]) return false;
    const idx = this.state.savedMembers[userId].indexOf(targetMemberId);
    if (idx !== -1) {
      this.state.savedMembers[userId].splice(idx, 1);
      this.persistToDisk();
      return true;
    }
    return false;
  }

  public getSavedMembers(userId: string): MemberProfile[] {
    if (!this.state.savedMembers || !this.state.savedMembers[userId]) return [];
    const targetIds = this.state.savedMembers[userId];
    const list: MemberProfile[] = [];
    for (const tid of targetIds) {
      const member = this.getMemberById(tid);
      if (!member) continue;
      // Privacy and safety filter: never show blocked, restricted, or private profiles
      if (this.isBlocked(userId, tid) || member.isRestricted) continue;
      if (member.profileVisibility === 'private') continue;
      list.push(member);
    }
    return list;
  }

  public isMemberSaved(userId: string, targetMemberId: string): boolean {
    return Boolean(this.state.savedMembers?.[userId]?.includes(targetMemberId));
  }

  // --- Social feed storage (logic lives in src/modules/social) ---
  /** Live social records. Callers that mutate them must call markSocialChanged(). */
  public getSocialState(): Required<
    Pick<DatabaseState, 'posts' | 'postComments' | 'postLikes' | 'postBookmarks' | 'postShares' | 'postVotes' | 'postViews' | 'moderationAudit' | 'mediaObjects'>
  > {
    ensureSocialState(this.state);
    return this.state as any;
  }

  public markSocialChanged(): void {
    this.socialVersion++;
    this.persistToDisk();
  }

  /** Bumped on every social write; lets derived indexes know when to rebuild. */
  public socialVersion = 0;

  /** Post / comment reports go through the same moderation queue as member reports. */
  public submitContentReport(
    reporterId: string,
    reportedMemberId: string,
    targetType: 'post' | 'comment',
    targetId: string,
    reason: string,
    details?: string
  ): AbuseReport {
    const report = this.submitAbuseReport(reporterId, reportedMemberId, reason, details);
    report.targetType = targetType;
    report.targetId = targetId;
    this.persistToDisk();
    return report;
  }

  /** Replaces a stored report (moderation review). */
  public updateAbuseReport(report: AbuseReport): void {
    if (!this.state.abuseReports[report.id]) throw new Error('Report not found');
    this.state.abuseReports[report.id] = report;
    this.socialVersion++;
    this.persistToDisk();
  }

  public getAbuseReportById(id: string): AbuseReport | null {
    return this.state.abuseReports?.[id] ?? null;
  }

  public getBlockedIdsFor(userId: string): Set<string> {
    const out = new Set<string>();
    for (const key of this.state.blockedUsers) {
      const [a, b] = key.split(':');
      if (a === userId) out.add(b);
      else if (b === userId) out.add(a);
    }
    return out;
  }

  public addPostNotification(recipientId: string, actorId: string, postId: string, title: string, body: string): void {
    if (recipientId === actorId) return;
    const prefs = (this.getMemberById(recipientId) as any)?.notificationPreferences;
    if (prefs && prefs.postActivity === false) return;
    const n = this.addNotification(recipientId, 'post_activity', title, body, actorId);
    n.postId = postId;
    this.persistToDisk();
  }

  // --- Authentic Profile Stats ---
  public getProfileStats(userId: string) {
    const member = this.getMemberById(userId);
    const publishedProjects = member?.projects?.length || 0;
    const listedSkills = member?.skills?.length || 0;

    let connectionsCount = 0;
    for (const conn of Object.values(this.state.connections)) {
      if (conn.status === 'accepted' && (conn.requesterId === userId || conn.recipientId === userId)) {
        connectionsCount++;
      }
    }

    const dateKey = getKolkataDateKey();
    const todayEntries = this.getDistinctDailyViews(userId, dateKey);
    const dailyViewsUsed = new Set(todayEntries.map((e) => e.targetId)).size;

    // Legitimate distinct views received from other users
    const receivedViews = this.state.profileViewLedger.filter(
      (e) => e.targetId === userId && e.viewerId !== userId
    ).length;

    // Profile views by day for the last 30 days (distinct viewers per day, never the member themselves).
    const DAY = 86_400_000;
    const now = Date.now();
    const dayKeys = Array.from({ length: 30 }, (_, i) => new Date(now - (29 - i) * DAY).toISOString().slice(0, 10));
    const viewersByDay = new Map<string, Set<string>>(dayKeys.map((k) => [k, new Set()]));
    for (const e of this.state.profileViewLedger) {
      if (e.targetId !== userId || e.viewerId === userId) continue;
      const k = (e.viewedAt || '').slice(0, 10) || e.dateKey;
      viewersByDay.get(k)?.add(e.viewerId);
    }
    const viewsByDay = dayKeys.map((date) => ({ date, views: viewersByDay.get(date)!.size }));
    const sum = (n: number) => viewsByDay.slice(-n).reduce((a, d) => a + d.views, 0);

    // Posts and the engagement they received (others' likes and comments only).
    const social = this.getSocialState() as any;
    const myPosts = Object.values(social.posts || {}).filter((p: any) => p.authorId === userId && !p.deletedAt && !p.moderation) as any[];
    const postIds = new Set(myPosts.map((p) => p.id));
    const likesReceived = Object.values(social.postLikes || {}).filter((l: any) => postIds.has(l.postId) && l.userId !== userId).length;
    const commentsReceived = Object.values(social.postComments || {}).filter((c: any) => postIds.has(c.postId) && c.authorId !== userId && !c.deletedAt).length;
    let pendingInvitations = 0;
    for (const conn of Object.values(this.state.connections)) {
      if (conn.status === 'request_sent' && conn.recipientId === userId) pendingInvitations++;
    }

    return {
      viewsByDay,
      viewsLast7Days: sum(7),
      viewsLast30Days: sum(30),
      viewsPrevious7Days: viewsByDay.slice(-14, -7).reduce((a, d) => a + d.views, 0),
      postsCount: myPosts.length,
      likesReceived,
      commentsReceived,
      pendingInvitations,
      profileCompleteness: {
        photo: Boolean(member?.avatarUrl && !/^\/images\//.test(member.avatarUrl)),
        headline: Boolean(member?.headline?.trim()),
        about: Boolean(member?.about?.trim()),
        skills: listedSkills >= 5,
        projects: publishedProjects > 0,
        education: (member?.education?.length || 0) > 0,
        experience: (member?.experience?.length || 0) > 0,
      },
      fullName: member?.fullName || 'Member',
      headline: member?.headline || '',
      publishedProjects,
      listedSkills,
      connectionsCount,
      dailyViewsUsed,
      dailyViewsRemaining: Math.max(0, 3 - dailyViewsUsed),
      totalReceivedViews: receivedViews,
      isVerified: Boolean(member?.isVerified),
      verifiedCategory: member?.verifiedCategory || null,
      plan: member?.plan || 'free',
    };
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __collaborate_durable_db__: DurableCollaborateDatabase | undefined;
  // Test seam: lets a test build the singleton on an injected pool (e.g. PGlite). Unset in production.
  // eslint-disable-next-line no-var
  var __collaborate_durable_db_options__: { pool?: any } | undefined;
}

export const durableDb: DurableCollaborateDatabase =
  globalThis.__collaborate_durable_db__ ||
  (globalThis.__collaborate_durable_db__ = new DurableCollaborateDatabase(globalThis.__collaborate_durable_db_options__ ?? {}));
