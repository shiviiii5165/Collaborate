/**
 * The public career profile at /p/<publicHandle> (owner decision 2026-12-02): a read-only, LinkedIn-style page that
 * anyone with the link can open without signing in.
 *
 * An explicit allow-list, like toPublicMember: a field added to MemberProfile later is NOT exposed until listed here.
 * Never included: the internal member id, email, phone, contact/social links, AI Tathastu identifiers, imported
 * provenance or consent scopes, raw resume content, private repositories (AI Tathastu's GitHub connector only has
 * the read:user scope, and only github.com repository links are kept), billing, moderation and safeguarding flags.
 */
import type { MemberProfile } from '@collaborate/contracts';
import { codingProfileLink } from './public-member';
import { ensureOwnershipModel, isCodingActivityAchievement } from './ownership';

export const PUBLIC_PROFILE_NOTICE = 'Your career profile is publicly visible to other students and anyone with its link.';

const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_LIKE = /(?:\+?\d[\s-]?){10,}/;
const STRONG = new Set(['proficient', 'advanced']);

/** Free text from a profile: emails and phone-number-like runs are removed before it goes public. */
function scrub(text: string | null | undefined, max = 2000): string {
  return String(text ?? '')
    .replace(new RegExp(EMAIL_LIKE, 'g'), '[removed]')
    .replace(new RegExp(PHONE_LIKE, 'g'), '[removed]')
    .slice(0, max);
}

/** https links only (no javascript:, data:, mailto: or plain-http tracking links). */
function httpsUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function githubRepoUrl(u: string | null | undefined): string | null {
  const url = httpsUrl(u);
  if (!url) return null;
  return new URL(url).hostname.toLowerCase() === 'github.com' ? url : null;
}

export type PublicCareerProfile = ReturnType<typeof toPublicCareerProfile>;

export function toPublicCareerProfile(raw: MemberProfile) {
  const m = raw.localProfile ? raw : (() => { const c = structuredClone(raw); ensureOwnershipModel(c); return c; })();
  const imp = m.importedProfile ?? null;
  const hiddenSkills = new Set(m.localProfile?.hiddenImported.skills ?? []);
  const importedSkills = (imp?.skills ?? []).filter((s) => !hiddenSkills.has(s.name.trim().toLowerCase()));
  const importedNames = new Set(importedSkills.map((s) => s.name.trim().toLowerCase()));
  const goals = imp?.goals ?? null;
  const market = goals?.market ?? null;
  const activity = imp?.activity ?? null;

  // Every skill says what backs it: "verified" (AI Tathastu verified it), "assessed" (a level AI Tathastu derived from
  // evidence), or "listed" (named by the member or their documents, not assessed). Listing is not proof of proficiency.
  const skills = [
    ...importedSkills.map((s) => ({
      name: s.name,
      category: s.category,
      level: s.level ?? null,
      basis: s.verified ? ('verified' as const) : s.level ? ('assessed' as const) : ('listed' as const),
      sources: (s.sources ?? []).filter((x) => /^[a-z_]{2,30}$/.test(x)),
    })),
    ...(m.localProfile?.skills ?? [])
      .filter((n) => !importedNames.has(n.trim().toLowerCase()))
      .map((name) => ({ name, category: null, level: null, basis: 'listed' as const, sources: ['collaborate'] })),
  ].slice(0, 120);

  return {
    handle: m.publicHandle!,
    path: `/p/${m.publicHandle}`,
    fullName: m.fullName,
    headline: scrub(m.headline, 200),
    avatarUrl: m.avatarUrl || null,
    bannerUrl: m.bannerUrl || null,
    location: scrub(m.location, 120),
    about: scrub(m.about, 3000),
    isVerified: Boolean(m.isVerified),
    verifiedCategory: m.verifiedCategory ?? null,
    careerRole: goals?.targetRole?.label ?? imp?.identity.careerRoleLabel ?? null,
    skills,
    strengths: importedSkills
      .filter((s) => s.level && STRONG.has(s.level.toLowerCase()))
      .sort((a, b) => (b.proficiency ?? 0) - (a.proficiency ?? 0))
      .slice(0, 8)
      .map((s) => s.name),
    projects: (m.projects || []).slice(0, 30).map((p) => ({
      title: scrub(p.title, 160),
      description: scrub(p.description, 1200),
      tags: (p.tags || []).slice(0, 15),
      stars: typeof p.stars === 'number' ? p.stars : null,
      links: [...new Set([p.demoUrl, ...(p.links || [])].map(httpsUrl).filter((u): u is string => Boolean(u)))].slice(0, 5),
    })),
    experience: (m.experience || []).slice(0, 20).map((e) => ({ role: scrub(e.role, 160), company: scrub(e.company, 160), period: scrub(e.period, 60) })),
    // Grades/scores are left out of the public view.
    education: (m.education || []).slice(0, 10).map((e) => ({ institution: scrub(e.institution, 160), degree: scrub(e.degree, 160), period: scrub(e.period, 60) })),
    achievements: (imp?.achievements ?? [])
      .filter((a) => !isCodingActivityAchievement(a))
      .slice(0, 30)
      .map((a) => ({ type: a.type, title: scrub(a.title, 200), issuer: a.issuer ? scrub(a.issuer, 160) : null, date: a.date, url: httpsUrl(a.url), selfReported: true })),
    github: activity
      ? {
          publicRepositories: activity.githubRepositories,
          recent: (activity.recentRepositories ?? [])
            .map((r) => ({ name: r.name, url: githubRepoUrl(r.url), stars: r.stars, languages: r.languages.slice(0, 8), updatedAt: r.lastCommitAt }))
            .filter((r) => r.url),
        }
      : null,
    coding: (activity?.coding ?? []).map((c) => {
      const link = codingProfileLink(c.source, c.profileRef);
      return { source: c.source, solved: { ...c.solved }, contest: c.contest ? { ...c.contest } : null, profileUrl: link.url, username: link.username };
    }),
    connectedSources: (activity?.connectedSources ?? []).filter((s) => /^[a-z_]{2,30}$/.test(s)),
    gaps: goals?.assessed ? goals.needs.slice(0, 12).map((n) => ({ skill: n.skill, priority: n.priority })) : [],
    assessed: Boolean(goals?.assessed),
    assessedAt: goals?.assessedAt ?? null,
    market: market
      ? {
          roleLabel: market.roleLabel,
          profileVersion: market.profileVersion,
          basis: market.basis,
          dataQuality: market.dataQuality,
          readiness: market.readiness,
          mustHave: market.mustHave,
          missing: market.missing,
          roadmap: market.roadmap,
        }
      : null,
    profileUpdatedAt: imp?.syncedAt ?? null,
  };
}

/** Who may open /p/<handle>. Returns null when visible, otherwise why not (always shown to the visitor as 404). */
export function publicProfileBlock(
  m: MemberProfile,
  viewer: { id: string; role?: string } | null,
): null | 'private' | 'unavailable' {
  if (viewer && (viewer.id === m.id || viewer.role === 'admin')) return null;
  if (m.deactivated || m.isRestricted || m.role === 'admin' || m.publicProfileModeration?.hidden) return 'unavailable';
  // Safeguarding: under-18 profiles are never public. Automatically created profiles whose AI Tathastu link is gone
  // are not anyone's live profile.
  if (m.isUnder18 || (m.autoProvisioned === true && !m.tathastu_user_id)) return 'unavailable';
  if (m.careerProfilePublic === false) return 'private';
  return null;
}
