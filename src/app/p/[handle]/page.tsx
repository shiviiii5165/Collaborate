'use client';

/**
 * Public career profile, /p/<handle> (owner decision 2026-12-02). Read-only and open to anyone with the link: no
 * sign-in. Everything shown comes from GET /api/public/profiles/:handle, an allow-listed projection
 * (src/modules/profile/public-career-profile.ts) — never contact details, internal ids, tokens or resume files.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { PublicCareerProfile } from '@/modules/profile/public-career-profile';
import styles from './public-profile.module.css';

type Response = {
  profile: PublicCareerProfile;
  viewer: { signedIn: boolean; isOwner: boolean; canReport: boolean };
  owner?: { isPublic: boolean; hiddenByModeration: boolean };
};

type State = { kind: 'loading' } | { kind: 'missing' } | { kind: 'error'; message: string } | { kind: 'ready'; data: Response };

const BASIS_LABEL = { verified: 'Verified', assessed: 'Assessed from evidence', listed: 'Listed' } as const;
const EVIDENCE_LABEL = { verified: 'verified', demonstrated: 'demonstrated', claimed: 'claimed', inferred: 'inferred' } as const;

export default function PublicProfilePage() {
  const { handle } = useParams<{ handle: string }>();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let live = true;
    fetch(`/api/public/profiles/${encodeURIComponent(handle)}`, { credentials: 'include', cache: 'no-store' })
      .then(async (r) => {
        if (!live) return;
        if (r.status === 404) return setState({ kind: 'missing' });
        if (!r.ok) return setState({ kind: 'error', message: r.status === 429 ? 'Too many requests. Please wait a moment and reload.' : 'This profile could not be loaded. Please try again.' });
        setState({ kind: 'ready', data: (await r.json()) as Response });
      })
      .catch(() => live && setState({ kind: 'error', message: 'This profile could not be loaded. Check your connection and try again.' }));
    return () => {
      live = false;
    };
  }, [handle]);

  if (state.kind === 'loading') {
    return (
      <main className={styles.page} aria-busy="true">
        <p className={styles.status} role="status">Loading profile…</p>
      </main>
    );
  }
  if (state.kind === 'missing') {
    return (
      <main className={styles.page}>
        <section className={styles.card} data-testid="public-profile-missing">
          <h1 className={styles.name}>Profile not available</h1>
          <p className={styles.muted}>This profile does not exist or is not public.</p>
          <a className={styles.link} href="/">Go to Collaborate</a>
        </section>
      </main>
    );
  }
  if (state.kind === 'error') {
    return (
      <main className={styles.page}>
        <p className={styles.error} role="alert">{state.message}</p>
      </main>
    );
  }

  const { profile: p, viewer, owner } = state.data;
  return (
    <main className={styles.page} data-testid="public-profile">
      {owner && (
        <aside className={styles.ownerBar} aria-label="Your profile visibility">
          {owner.hiddenByModeration
            ? 'Your profile has been hidden by a moderator after a report. Only you and administrators can see it.'
            : owner.isPublic
              ? 'Your career profile is publicly visible to other students and anyone with its link.'
              : 'Your profile is private. Only you can see this page.'}{' '}
          <a className={styles.link} href="/?view=settings">Change in Settings</a>
        </aside>
      )}

      <section className={styles.card} aria-labelledby="pp-name">
        <div className={styles.header}>
          {p.avatarUrl && <img className={styles.avatar} src={p.avatarUrl} alt="" width={88} height={88} />}
          <div>
            <h1 id="pp-name" className={styles.name}>
              {p.fullName}
              {p.isVerified && <span className={styles.verified} title={p.verifiedCategory ?? 'Verified'}>Verified</span>}
            </h1>
            {p.headline && <p className={styles.headline}>{p.headline}</p>}
            <p className={styles.muted}>
              {[p.careerRole && `Working towards ${p.careerRole}`, p.location].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        {p.about && <p className={styles.about}>{p.about}</p>}
        <p className={styles.small}>Read-only public profile. Sign-in is never needed to view it.</p>
      </section>

      <section className={styles.card} aria-labelledby="pp-skills">
        <h2 id="pp-skills" className={styles.h2}>Skills</h2>
        {p.skills.length === 0 ? (
          <p className={styles.muted}>No skills shared yet.</p>
        ) : (
          <ul className={styles.chips} data-testid="public-skills">
            {p.skills.map((s) => (
              <li key={s.name} className={`${styles.chip} ${styles[`chip_${s.basis}`]}`}>
                {s.name}
                <span className={styles.chipMeta}>{s.level && s.basis !== 'listed' ? `${s.level} · ` : ''}{BASIS_LABEL[s.basis]}</span>
              </li>
            ))}
          </ul>
        )}
        <p className={styles.small}>“Listed” skills are named by the member or their documents and are not proof of proficiency.</p>
      </section>

      {p.market && (
        <section className={styles.card} aria-labelledby="pp-market" data-testid="public-market">
          <h2 id="pp-market" className={styles.h2}>Market alignment: {p.market.roleLabel}</h2>
          <p className={styles.small}>
            Demand = share of {p.market.roleLabel} job descriptions naming the skill. Based on {p.market.basis} (market profile {p.market.profileVersion}).
            {p.market.dataQuality && p.market.dataQuality !== 'normal' ? ` Data is ${p.market.dataQuality}; treat percentages as estimates.` : ''}
          </p>
          {p.market.readiness && (
            <p className={styles.stat}>
              Has {p.market.readiness.present.count} of {p.market.readiness.present.of} required skills · demonstrated {p.market.readiness.demonstrated.count} of {p.market.readiness.demonstrated.of}
            </p>
          )}
          <table className={styles.table}>
            <caption className={styles.srOnly}>Required skills for {p.market.roleLabel} and whether this member has them</caption>
            <thead>
              <tr><th scope="col">Skill</th><th scope="col">Demand</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {p.market.mustHave.map((s) => (
                <tr key={s.skill}>
                  <th scope="row">{s.skill}</th>
                  <td>{s.share}</td>
                  <td>{s.have ? `Has it (${s.evidence ? EVIDENCE_LABEL[s.evidence] : 'unverified'})` : 'Gap'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {(p.gaps.length > 0 || (p.market?.missing.length ?? 0) > 0) && (
        <section className={styles.card} aria-labelledby="pp-gaps" data-testid="public-gaps">
          <h2 id="pp-gaps" className={styles.h2}>Skill gaps</h2>
          <ul className={styles.list}>
            {p.gaps.map((g) => (
              <li key={`n-${g.skill}`}>{g.skill} <span className={styles.muted}>· {g.priority} priority</span></li>
            ))}
            {p.market?.missing
              .filter((m) => !p.gaps.some((g) => g.skill.toLowerCase() === m.skill.toLowerCase()))
              .map((m) => (
                <li key={`m-${m.skill}`}>{m.skill} <span className={styles.muted}>· in {m.share} of JDs</span></li>
              ))}
          </ul>
          <p className={styles.small}>A gap means no evidence for the skill was found yet, not that the member lacks it.</p>
        </section>
      )}

      {p.market?.roadmap && p.market.roadmap.steps.length > 0 && (
        <section className={styles.card} aria-labelledby="pp-roadmap" data-testid="public-roadmap">
          <h2 id="pp-roadmap" className={styles.h2}>Career roadmap</h2>
          <ol className={styles.list}>
            {p.market.roadmap.steps.map((s) => (
              <li key={`${s.stage}-${s.skill}`}>
                <strong>{s.skill}</strong> <span className={styles.muted}>({s.stage}, {s.share} of JDs)</span> — {s.why}
              </li>
            ))}
          </ol>
          {p.market.roadmap.projects.length > 0 && (
            <>
              <h3 className={styles.h3}>Suggested projects</h3>
              <ul className={styles.list}>
                {p.market.roadmap.projects.map((pr) => (
                  <li key={pr.title}><strong>{pr.title}</strong> — {pr.why}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {p.projects.length > 0 && (
        <section className={styles.card} aria-labelledby="pp-projects">
          <h2 id="pp-projects" className={styles.h2}>Projects</h2>
          <ul className={styles.list} data-testid="public-projects">
            {p.projects.map((pr) => (
              <li key={pr.title}>
                <strong>{pr.title}</strong>
                {pr.description && <p className={styles.muted}>{pr.description}</p>}
                {pr.links.map((u) => <a key={u} className={styles.link} href={u} rel="noopener noreferrer nofollow" target="_blank">{new URL(u).hostname}</a>)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(p.github || p.coding.length > 0) && (
        <section className={styles.card} aria-labelledby="pp-activity">
          <h2 id="pp-activity" className={styles.h2}>Public coding activity</h2>
          {p.github && (
            <>
              <h3 className={styles.h3}>GitHub · {p.github.publicRepositories} public repositories</h3>
              <ul className={styles.list} data-testid="public-github">
                {p.github.recent.map((r) => (
                  <li key={r.url!}>
                    <a className={styles.link} href={r.url!} rel="noopener noreferrer nofollow" target="_blank">{r.name}</a>
                    <span className={styles.muted}> {r.languages.join(', ')}{r.stars ? ` · ${r.stars}★` : ''}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {p.coding.map((c) => (
            <div key={c.source} data-testid={`public-coding-${c.source}`}>
              <h3 className={styles.h3}>{c.source === 'leetcode' ? 'LeetCode' : 'HackerRank'}</h3>
              <p className={styles.stat}>
                {c.solved.total !== null ? `${c.solved.total} problems solved` : 'Problems solved not reported'}
                {c.solved.easy !== null && ` (Easy ${c.solved.easy} · Medium ${c.solved.medium ?? '—'} · Hard ${c.solved.hard ?? '—'})`}
                {c.contest && ` · contest rating ${Math.round(c.contest.rating)}`}
              </p>
              {c.profileUrl && <a className={styles.link} href={c.profileUrl} rel="noopener noreferrer nofollow" target="_blank">View public profile</a>}
            </div>
          ))}
          {p.connectedSources.includes('kaggle') && <p className={styles.small}>Kaggle connected on AI Tathastu; Kaggle activity is not yet shown here.</p>}
        </section>
      )}

      {(p.experience.length > 0 || p.education.length > 0) && (
        <section className={styles.card} aria-labelledby="pp-background">
          <h2 id="pp-background" className={styles.h2}>Experience and education</h2>
          <ul className={styles.list}>
            {p.experience.map((e, i) => <li key={`x${i}`}><strong>{e.role}</strong> · {e.company} <span className={styles.muted}>{e.period}</span></li>)}
            {p.education.map((e, i) => <li key={`e${i}`}><strong>{e.degree}</strong> · {e.institution} <span className={styles.muted}>{e.period}</span></li>)}
          </ul>
        </section>
      )}

      <footer className={styles.footer}>
        {p.profileUpdatedAt && <span>Career data updated {new Date(p.profileUpdatedAt).toLocaleDateString('en-IN')}. </span>}
        {viewer.canReport ? <ReportButton handle={p.handle} /> : !viewer.signedIn && <span>Sign in to Collaborate to report this profile.</span>}
      </footer>
    </main>
  );
}

function ReportButton({ handle }: { handle: string }) {
  const [state, setState] = useState<'idle' | 'open' | 'sending' | 'sent' | 'error'>('idle');
  const [reason, setReason] = useState('');
  if (state === 'sent') return <span role="status">Thanks. A moderator will review this profile.</span>;
  if (state === 'idle') return <button className={styles.textButton} onClick={() => setState('open')}>Report profile</button>;
  return (
    <form
      className={styles.report}
      onSubmit={async (e) => {
        e.preventDefault();
        setState('sending');
        const r = await fetch(`/api/public/profiles/${encodeURIComponent(handle)}/report`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ reason }),
        }).catch(() => null);
        setState(r?.ok ? 'sent' : 'error');
      }}
    >
      <label htmlFor="pp-report">Why are you reporting this profile?</label>
      <input id="pp-report" value={reason} maxLength={100} required onChange={(e) => setReason(e.target.value)} />
      <button className={styles.textButton} type="submit" disabled={state === 'sending' || !reason.trim()}>{state === 'sending' ? 'Sending…' : 'Send report'}</button>
      {state === 'error' && <span role="alert">The report could not be sent. Please try again.</span>}
    </form>
  );
}
