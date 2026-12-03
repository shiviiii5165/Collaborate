'use client';

/**
 * Analytics: who is noticing your profile and how your posts are doing, from GET /api/stats.
 * Only measured numbers are shown; viewers stay anonymous.
 */
import React, { useEffect, useState } from 'react';
import { Eye, Users, FileText, Heart, MessageCircle, UserPlus, Check, ArrowUpRight, ArrowDownRight } from 'lucide-react';

interface Stats {
  viewsByDay?: { date: string; views: number }[];
  viewsLast7Days?: number;
  viewsPrevious7Days?: number;
  viewsLast30Days?: number;
  totalReceivedViews: number;
  connectionsCount: number;
  pendingInvitations?: number;
  postsCount?: number;
  likesReceived?: number;
  commentsReceived?: number;
  publishedProjects: number;
  listedSkills: number;
  plan: string;
  profileCompleteness?: Record<string, boolean>;
}

const CHECKLIST: [string, string][] = [
  ['photo', 'Add a profile photo'],
  ['headline', 'Write a headline'],
  ['about', 'Write an About section'],
  ['skills', 'List at least 5 skills'],
  ['projects', 'Add a project'],
  ['education', 'Add your education'],
  ['experience', 'Add experience'],
];

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function AnalyticsView({ onEditProfile, onNavigate }: { onEditProfile: () => void; onNavigate: (tab: string) => void }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState(false);

  const load = () => {
    setError(false);
    fetch('/api/stats')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setStats(d.stats ?? d))
      .catch(() => setError(true));
  };
  useEffect(load, []);

  if (error) {
    return (
      <div className="an-card an-center">
        <h2 className="an-h2">Couldn&rsquo;t load your analytics</h2>
        <p className="an-muted">Check your connection and try again.</p>
        <button type="button" className="btn-secondary" onClick={load}>Try again</button>
      </div>
    );
  }
  if (!stats) {
    return <div className="an-card an-center" aria-busy="true"><p className="an-muted">Loading your analytics…</p></div>;
  }

  const days = stats.viewsByDay ?? [];
  const max = Math.max(1, ...days.map((d) => d.views));
  const week = stats.viewsLast7Days ?? 0;
  const prev = stats.viewsPrevious7Days ?? 0;
  const delta = week - prev;
  const checklist = CHECKLIST.filter(([k]) => stats.profileCompleteness && k in stats.profileCompleteness);
  const done = checklist.filter(([k]) => stats.profileCompleteness![k]).length;

  const tiles = [
    { icon: <Eye size={18} />, value: stats.viewsLast30Days ?? stats.totalReceivedViews, label: 'Profile views', sub: 'Past 30 days' },
    { icon: <Users size={18} />, value: stats.connectionsCount, label: 'Connections', sub: stats.pendingInvitations ? `${stats.pendingInvitations} invitation${stats.pendingInvitations > 1 ? 's' : ''} waiting` : 'In your network', action: () => onNavigate('connections') },
    { icon: <FileText size={18} />, value: stats.postsCount ?? 0, label: 'Posts', sub: 'Published' },
    { icon: <Heart size={18} />, value: stats.likesReceived ?? 0, label: 'Likes', sub: 'On your posts' },
    { icon: <MessageCircle size={18} />, value: stats.commentsReceived ?? 0, label: 'Comments', sub: 'On your posts' },
  ];

  return (
    <div className="an">
      <header className="an-head">
        <h1 className="an-title">Analytics</h1>
        <p className="an-muted">Private to you. People who view your profile stay anonymous.</p>
      </header>

      <section className="an-tiles" aria-label="Summary">
        {tiles.map((t) => {
          const Body = (
            <>
              <span className="an-tile-icon" aria-hidden>{t.icon}</span>
              <span className="an-tile-value">{t.value.toLocaleString()}</span>
              <span className="an-tile-label">{t.label}</span>
              <span className="an-tile-sub">{t.sub}</span>
            </>
          );
          return t.action ? (
            <button key={t.label} type="button" className="an-tile an-tile--link" onClick={t.action}>{Body}</button>
          ) : (
            <div key={t.label} className="an-tile">{Body}</div>
          );
        })}
      </section>

      <section className="an-card" aria-labelledby="an-views">
        <div className="an-card-head">
          <div>
            <h2 id="an-views" className="an-h2">Profile views</h2>
            <p className="an-muted">
              <strong className="an-strong">{week}</strong> in the past 7 days
              {(week > 0 || prev > 0) && (
                <span className={`an-delta ${delta >= 0 ? 'is-up' : 'is-down'}`}>
                  {delta >= 0 ? <ArrowUpRight size={14} aria-hidden /> : <ArrowDownRight size={14} aria-hidden />}
                  {Math.abs(delta)} vs. previous 7 days
                </span>
              )}
            </p>
          </div>
        </div>
        {days.length > 0 && (
          <div className="an-chart" role="img" aria-label={`Daily profile views for the past 30 days, ${stats.viewsLast30Days ?? 0} in total`}>
            {days.map((d) => (
              <div key={d.date} className="an-bar-col" title={`${dayLabel(d.date)}: ${d.views} view${d.views === 1 ? '' : 's'}`}>
                <div className="an-bar" style={{ height: `${Math.max(d.views ? 6 : 2, (d.views / max) * 100)}%` }} data-zero={d.views === 0 || undefined} />
              </div>
            ))}
          </div>
        )}
        {days.length > 0 && (
          <div className="an-axis"><span>{dayLabel(days[0].date)}</span><span>Today</span></div>
        )}
        {(stats.viewsLast30Days ?? 0) === 0 && (
          <p className="an-muted an-tip">No views yet. A photo, a clear headline and a few projects help people find and open your profile.</p>
        )}
      </section>

      {checklist.length > 0 && (
        <section className="an-card" aria-labelledby="an-strength">
          <div className="an-card-head">
            <div>
              <h2 id="an-strength" className="an-h2">Profile strength</h2>
              <p className="an-muted">{done === checklist.length ? 'Your profile is complete.' : `${done} of ${checklist.length} done. Complete profiles get more views.`}</p>
            </div>
            {done < checklist.length && <button type="button" className="btn-secondary" onClick={onEditProfile}>Edit profile</button>}
          </div>
          <div className="an-progress" role="progressbar" aria-valuemin={0} aria-valuemax={checklist.length} aria-valuenow={done}>
            <span style={{ width: `${(done / checklist.length) * 100}%` }} />
          </div>
          <ul className="an-checklist">
            {checklist.map(([k, label]) => {
              const ok = stats.profileCompleteness![k];
              return (
                <li key={k} className={ok ? 'is-done' : ''}>
                  <span className="an-check" aria-hidden>{ok ? <Check size={13} /> : null}</span>
                  {label}
                  <span className="sr-only">{ok ? ' (done)' : ' (to do)'}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(stats.pendingInvitations ?? 0) > 0 && (
        <button type="button" className="an-card an-cta" onClick={() => onNavigate('connections')}>
          <UserPlus size={18} aria-hidden /> You have {stats.pendingInvitations} pending invitation{stats.pendingInvitations! > 1 ? 's' : ''}. Review them
        </button>
      )}
    </div>
  );
}
