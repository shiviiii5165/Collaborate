/**
 * Collaborate. by AI Tathastu — Shared Contracts Package
 * @package @collaborate/contracts
 *
 * Defines the canonical data schemas, domain entities, and API contracts
 * shared between the Next.js frontend (Vercel) and Fastify backend (Render).
 */

export type UserPlan = 'free' | 'premium';

export type VerificationCategory = 'identity' | 'institution' | 'organization';

export type ConnectionStatus =
  | 'not_connected'
  | 'request_sent'
  | 'request_received'
  | 'accepted'
  | 'rejected'
  | 'withdrawn'
  | 'removed'
  | 'blocked';

export interface ProjectItem {
  id: string;
  title: string;
  featured?: boolean;
  description: string;
  tags: string[];
  stars?: number;
  forks?: number;
  demoUrl?: string;
  imageUrl?: string;
  links?: string[];
  sourceOrigin?: 'collaborate' | 'tathastu_core';
  /** Imported item the member edited in Collaborate (the AI Tathastu source is unchanged). */
  locallyEdited?: boolean;
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  period: string;
  bullets: string[];
  sourceOrigin?: 'collaborate' | 'tathastu_core';
  locallyEdited?: boolean;
}

export interface EducationItem {
  id: string;
  institution: string;
  period: string;
  degree: string;
  score: string;
  /**
   * Imported rows only (additive, 2026-11): AI Tathastu's fieldOfStudy kept separately so the UI can
   * show qualification and specialisation apart. `degree` still holds "Degree, Field" for older readers.
   */
  fieldOfStudy?: string;
  sourceOrigin?: 'collaborate' | 'tathastu_core';
  locallyEdited?: boolean;
}

// ---------------------------------------------------------------------------
// Profile ownership (Phase 2). Collaborate-authored and AI Tathastu-imported data
// are stored separately; MemberProfile.skills/projects/experience/education hold
// the deterministic merge of the two (see src/modules/profile/ownership.ts).
// ---------------------------------------------------------------------------

export interface ImportedSkill {
  name: string;
  category: string | null;
  evidenceStrength: number | null;
  verified: boolean;
  verificationStatus: string | null;
  sources: string[];
  /** AI Tathastu's evidence-based 0-100 assessment; null/absent = not assessed (older rows lack it). */
  proficiency?: number | null;
  level?: string | null;
}

/** What the member is working towards (AI Tathastu "eris" scope). Used to find people who can help. */
export interface ImportedGoals {
  targetRole: { id: string; label: string } | null;
  /** Skills the target role still needs from the member's evidence, highest priority first. */
  needs: { skill: string; priority: 'High' | 'Medium' | 'Low'; state: string; expectedLevel: string | null }[];
  /** False when AI Tathastu had too little evidence to assess; needs is then empty (not "no gaps"). */
  assessed: boolean;
  /** When AI Tathastu's career intelligence engine last assessed the member; absent on older rows. */
  assessedAt?: string | null;
  collaborationIntents: string[];
  /**
   * Additive (2026-12): the member's skills against the target role's JD-derived market profile and the
   * roadmap AI Tathastu built from it. Shares are JD-level percentages ("92%"); their denominator is in `basis`
   * (e.g. "3,288 deduplicated JDs from 1,925 companies") and must be shown with them.
   * null/absent = not computed for this member or sent by an older AI Tathastu.
   */
  market?: ImportedMarketAlignment | null;
}

export interface ImportedMarketSkill {
  skill: string;
  /** Share of the role's own JDs naming the skill, as AI Tathastu formats it ("92%"); see ImportedMarketAlignment.basis. */
  share: string;
  have: boolean;
  /** Strongest evidence AI Tathastu holds; null when the skill is missing. Presence is not proficiency. */
  evidence: 'verified' | 'demonstrated' | 'claimed' | 'inferred' | null;
}

export interface ImportedMarketAlignment {
  roleLabel: string;
  profileVersion: string;
  /** How the market profile was built (sample, sources, date range), verbatim from AI Tathastu. */
  basis: string;
  dataQuality: 'normal' | 'moderate' | 'low' | null;
  readiness: { present: { count: number; of: number }; demonstrated: { count: number; of: number } } | null;
  mustHave: ImportedMarketSkill[];
  missing: { skill: string; share: string }[];
  roadmap: {
    steps: { stage: 'foundations' | 'core' | 'tools'; skill: string; why: string; share: string }[];
    projects: { title: string; why: string; uses: string[] }[];
  } | null;
}

/**
 * One owner's public-profile views on one Kolkata day (document `public_profile_view_day`, id "<ownerId>|<dateKey>").
 * Viewer identity is stored only for signed-in viewers who chose to be identified; everyone else is a count.
 */
export interface PublicProfileViewDay {
  ownerId: string;
  dateKey: string;
  anonymous: number;
  /** Identified views, at most one per viewer per day (repeat visits that day update `at`). */
  identified: { memberId: string; at: string }[];
}

/** Problem-solving stats from a coding platform's public profile (via AI Tathastu). Null = not returned. */
export interface ImportedCodingStats {
  source: 'leetcode' | 'hackerrank';
  solved: { total: number | null; easy: number | null; medium: number | null; hard: number | null };
  contest: { rating: number; attended: number | null; topPercentage: number | null } | null;
  profileRef: string | null;
}

export interface ImportedAchievement {
  type: 'achievement' | 'certification' | 'publication';
  title: string;
  issuer: string | null;
  date: string | null;
  url: string | null;
  /** Additive (2026-11): the source's description, and where AI Tathastu got the entry (e.g. "resume"). */
  description?: string | null;
  sources?: string[];
}

export interface ImportedErisReadiness {
  score: number;
  role: string | null;
  gaps: unknown[];
  computedAt: string | null;
}

/** Normalized, consent-filtered copy of the latest accepted ProfessionalProjectionV1. */
export interface ImportedTathastuProfile {
  schema: 'ProfessionalProjectionV1';
  version: 1;
  sourceSubject: string;
  generatedAt: string;
  consentUpdatedAt: string | null;
  syncedAt: string;
  scopes: Record<string, boolean>;
  masked: string[];
  identity: {
    name: string | null;
    headline: string | null;
    avatarUrl: string | null;
    location: string | null;
    careerRoleLabel: string | null;
    /** AI Tathastu career-direction id (e.g. "ml_engineer"); absent on older rows. */
    careerRoleId?: string | null;
  };
  /** Goals (target role, open needs, intents); null/absent = not shared. */
  goals?: ImportedGoals | null;
  /** null = section not shared by the member. */
  skills: ImportedSkill[] | null;
  erisReadiness: ImportedErisReadiness | null;
  projects: ProjectItem[] | null;
  experience: ExperienceItem[] | null;
  education: EducationItem[] | null;
  achievements: ImportedAchievement[] | null;
  /** Recent activity from connected sources (refreshed weekly by AI Tathastu). Optional for older rows. */
  activity?: ImportedActivity | null;
}

export interface ImportedActivity {
  connectedSources: string[];
  githubRepositories: number;
  recentRepositories: { name: string; url: string | null; stars: number | null; languages: string[]; lastCommitAt: string | null }[];
  profileUpdatedAt: string | null;
  /** Coding-platform stats; absent on rows imported before 2026-11-11 (unknown, not zero). */
  coding?: ImportedCodingStats[];
}

export interface LocalProfileSections {
  skills: string[];
  projects: ProjectItem[];
  experience: ExperienceItem[];
  education: EducationItem[];
  /** Imported entries the member chose to hide in Collaborate (skills: lower-cased names; others: ids). */
  hiddenImported: { skills: string[]; projects: string[]; experience: string[]; education: string[] };
  /** Member edits of imported entries, keyed by imported id. Never written back to AI Tathastu. */
  importedOverrides: {
    projects: Record<string, ProjectItem>;
    experience: Record<string, ExperienceItem>;
    education: Record<string, EducationItem>;
  };
  /** Locally entered counters used when the matching section is not imported. */
  metrics: { achievements?: number; publications?: number };
}

/** Values Collaborate filled from the import into otherwise empty identity fields. */
export type ImportedIdentityFills = Partial<Record<'headline' | 'avatarUrl' | 'location' | 'statusBadge', string>>;

export interface ActivityItem {
  id: string;
  type: 'github' | 'leetcode' | 'project' | 'publication';
  title: string;
  timeAgo: string;
  /** ISO timestamp of the activity; when present, timeAgo is recomputed on every read. */
  at?: string;
  url?: string;
  sourceOrigin?: 'collaborate' | 'tathastu_core';
}

export interface MemberMetrics {
  projects: number;
  skills: number;
  achievements: number;
  githubContributions: string;
  leetcodeProblems: string;
  publications: number;
}

export interface SocialLinks {
  github?: string;
  linkedin?: string;
  leetcode?: string;
  portfolio?: string;
}

export interface TathastuSyncSettings {
  autoSyncProjects: boolean;
  autoSyncSkills: boolean;
  autoSyncAchievements: boolean;
}

export interface NotificationPreferences {
  connections: boolean;
  messages: boolean;
  verifications: boolean;
  recommendations: boolean;
  securityAlerts: boolean;
}

export interface MemberProfile {
  id: string;
  email: string;
  fullName: string;
  headline: string;
  avatarUrl: string;
  bannerUrl: string;
  isVerified: boolean;
  verifiedCategory?: VerificationCategory;
  verifiedAt?: string;
  plan: UserPlan;
  planExpiresAt?: string;
  statusBadges: string[];
  location: string;
  about: string;
  contextTags: string[];
  socialLinks: SocialLinks;
  metrics: MemberMetrics;
  skills: string[];
  projects: ProjectItem[];
  experience: ExperienceItem[];
  education: EducationItem[];
  recentActivity: ActivityItem[];
  aiSpecializations: string[];
  collaborationInterests: string[];
  discoverable: boolean;
  profileVisibility: 'public' | 'connections_only' | 'private';
  contactVisibility: 'connections_only' | 'hidden';
  isLinkedWithTathastu: boolean;
  tathastuSyncStatus: 'synced' | 'draft' | 'pending_conflict' | 'unlinked';
  /** Last AI Tathastu profile update Collaborate could not accept; cleared by the next accepted sync. */
  tathastuLastSyncError?: { at: string; code: string };
  tathastuSyncSettings: TathastuSyncSettings;
  tathastuDraftProposal?: Partial<MemberProfile>;
  notificationPreferences?: NotificationPreferences;
  isUnder18?: boolean;
  safeguardingApproved?: boolean;
  /** Server-only. Bumped to revoke every session issued before (password change, deactivation, deletion). */
  sessionVersion?: number;
  institutionDomain?: string;
  isDemo?: boolean;
  role?: 'member' | 'admin';
  isRestricted?: boolean;
  deactivated?: boolean;
  tathastu_user_id?: string;
  /**
   * Legacy (pre-Phase 2): raw projection as received. Migrated into importedProfile on first
   * touch and then removed. In API responses this key carries only the sanitized
   * TathastuProfileView produced by src/modules/profile/public-member.ts.
   */
  tathastuProfile?: any;
  tathastuLastSyncedAt?: string;
  importedProfile?: ImportedTathastuProfile | null;
  localProfile?: LocalProfileSections;
  importedIdentity?: ImportedIdentityFills;
  /** True once the member explicitly chose whether to appear in discovery. */
  discoveryChoiceMade?: boolean;
  /** True once the member changed any privacy setting here (visibility, contact, discovery). From then on their
   *  Collaborate settings win and AI Tathastu's "Show me in Collaborate discovery" choice no longer changes them. */
  privacyChoiceMade?: boolean;
  /** Set when discovery (and the public profile it needs) was turned on from the member's AI Tathastu choice, so
   *  withdrawing that choice or the link can turn it off again. Never set for a choice made here. */
  discoverySetByTathastu?: boolean;
  /** When the current AI Tathastu link was established; revocations sent before it are stale. */
  tathastuLinkedAt?: string;
  /** Created automatically from AI Tathastu (private until the member turns on visibility). */
  autoProvisioned?: boolean;
  /** AI Tathastu subjects this member disconnected; automatic re-creation is refused for them. */
  unlinkedTathastuSubjects?: string[];
  /**
   * Public career profile (owner decision 2026-12-02). Every student has one at /p/<publicHandle>, readable by
   * anyone with the link and no sign-in. `careerProfilePublic` false = the owner switched it to Private;
   * absent or true = public. The handle is random and never derived from the internal id or email.
   */
  publicHandle?: string;
  careerProfilePublic?: boolean;
  /** When this member views other public profiles while signed in, the owners may see their name. Default off. */
  identifyWhenViewing?: boolean;
  /**
   * Admin moderation of the public profile (reported profiles). `hidden` takes it off /p/<handle> and discovery for
   * everyone but the owner and admins; the member cannot change it. `history` is the append-only audit (newest last).
   */
  publicProfileModeration?: {
    hidden: boolean;
    history: { action: 'hide' | 'unhide'; by: string; at: string; note: string | null; closedReports: string[] }[];
  };
  /** Collaborate-owned recommendation controls. */
  recommendationPreferences?: {
    /** Never show me in other members' recommendations (search/discovery follow `discoverable`). */
    hideFromRecommendations?: boolean;
    /** Members I dismissed; never recommended to me again. */
    dismissedMemberIds?: string[];
  };
}

export interface ConnectionRecord {
  id: string;
  requesterId: string;
  recipientId: string;
  status: ConnectionStatus;
  introMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  content: string;
  timestamp: string;
  status: 'sent' | 'delivered' | 'read';
}

export interface Conversation {
  id: string;
  participantIds: [string, string];
  lastMessage?: {
    content: string;
    timestamp: string;
    senderId: string;
  };
  unreadCounts: Record<string, number>;
  updatedAt: string;
}

export interface VerificationRequest {
  id: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  category: VerificationCategory;
  evidenceSummary: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface VerificationAuditLog {
  id: string;
  requestId: string;
  memberId: string;
  action: 'approved' | 'rejected' | 'revoked';
  reviewer: string;
  category: VerificationCategory;
  notes: string;
  timestamp: string;
}

export interface AbuseReport {
  id: string;
  reporterId: string;
  reportedMemberId: string;
  reason: string;
  details: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
  /** Set when the report is about a post or comment rather than the member as a whole. */
  targetType?: 'post' | 'comment';
  targetId?: string;
  /** Set when a moderator reviews the report. */
  reviewedBy?: string;
  reviewedAt?: string;
  decision?: 'dismiss' | 'remove' | 'restore';
  reviewNote?: string;
}

export interface ProfileViewLedgerEntry {
  id: string;
  viewerId: string;
  targetId: string;
  dateKey: string; // YYYY-MM-DD
  viewedAt: string;
}

export interface RecommendationMatch {
  member: MemberProfile;
  /** Relative ranking value (0-100) within the result set; not a probability. */
  matchScore: number;
  reason: string;
  sharedInterests: string[];
  mutualCount: number;
  /** Evidence-backed explanation (src/modules/intelligence/matching.ts). */
  explanation?: {
    summary: string;
    sharedSkills: string[];
    complementarySkills: string[];
    helpsWith: { skill: string; evidence: string }[];
    /** Concrete collaboration idea, only when evidence supports one; otherwise null. */
    possibleCollaboration?: string | null;
  };
  categories?: string[];
}

export interface ProfileStatsResponse {
  projectsPublished: number;
  skillsListed: number;
  acceptedConnections: number;
  profileViewsUsedToday: number;
  dailyViewQuota: number;
  viewsRemainingToday: number;
  profileViewsReceived: number;
  tier: UserPlan;
  isVerified: boolean;
  role: 'member' | 'admin';
}
