'use client';

/**
 * Settings → Privacy: the member's one Public/Private switch for their career profile, its shareable link, whether
 * they are named when viewing other profiles, and who viewed theirs (owner decision 2026-12-02).
 * Backed by GET/PUT /api/me/public-profile; the server is the source of truth for every value shown.
 */
import { useEffect, useState } from 'react';

type Owner = {
  handle: string;
  path: string;
  isPublic: boolean;
  hiddenByModeration: boolean;
  notice: string;
  identifyWhenViewing: boolean;
  views: {
    windowDays: number;
    total: number;
    anonymous: number;
    identified: number;
    viewers: { fullName: string; headline: string; handle: string | null; viewedAt: string }[];
  };
};

const box = { padding: 16, background: '#F8FAFC', borderRadius: 10, border: '1px solid #E2E8F0' } as const;
const title = { fontWeight: 700, fontSize: '0.9rem', color: '#0F172A' } as const;
const body = { fontSize: '0.8rem', color: '#475569', marginTop: 2 } as const;

export function PublicProfileSettings() {
  const [data, setData] = useState<Owner | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/me/public-profile', { credentials: 'include', cache: 'no-store' })
      .then(async (r) => (r.ok ? setData(await r.json()) : setError('Your public profile settings could not be loaded.')))
      .catch(() => setError('Your public profile settings could not be loaded.'));
  }, []);

  const save = async (patch: { isPublic?: boolean; identifyWhenViewing?: boolean }) => {
    setSaving(true);
    setError(null);
    try {
      const r = await fetch('/api/me/public-profile', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!r.ok) throw new Error();
      setData(await r.json());
    } catch {
      setError('The change was not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return (
      <div style={box} data-testid="public-profile-settings" aria-busy={!error}>
        <div style={title}>Public career profile</div>
        <div style={body} role={error ? 'alert' : 'status'}>{error ?? 'Loading…'}</div>
      </div>
    );
  }

  const url = typeof window === 'undefined' ? data.path : `${window.location.origin}${data.path}`;
  return (
    <div style={{ ...box, display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="public-profile-settings">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <div style={title} id="pp-visibility-label">Public career profile</div>
          <div style={body} data-testid="public-profile-notice">
            {data.isPublic ? data.notice : 'Your career profile is private. Only you can open its link.'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={data.isPublic}
          aria-labelledby="pp-visibility-label"
          disabled={saving}
          onClick={() => save({ isPublic: !data.isPublic })}
          className={data.isPublic ? 'btn-primary' : 'btn-secondary'}
          style={{ minWidth: 96 }}
        >
          {data.isPublic ? 'Public' : 'Private'}
        </button>
      </div>

      {data.hiddenByModeration && (
        <div role="alert" style={{ ...body, color: '#B45309' }}>
          A moderator hid your profile after a report. It is not visible to others until a moderator restores it.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <a href={data.path} target="_blank" rel="noopener" style={{ color: '#4F46E5', fontSize: '0.85rem', wordBreak: 'break-all' }} data-testid="public-profile-link">
          {url}
        </a>
        <button
          type="button"
          className="btn-secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              setError('Copy failed. Select the link and copy it instead.');
            }
          }}
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>

      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.82rem', color: '#0F172A' }}>
        <input
          type="checkbox"
          checked={data.identifyWhenViewing}
          disabled={saving}
          onChange={(e) => save({ identifyWhenViewing: e.target.checked })}
        />
        <span>Show my name to people whose profiles I view. When off, my views are counted anonymously.</span>
      </label>

      <div data-testid="public-profile-views">
        <div style={title}>
          {data.views.total} profile {data.views.total === 1 ? 'view' : 'views'} in the last {data.views.windowDays} days
        </div>
        <div style={body}>
          {data.views.anonymous} anonymous · {data.views.identified} from members who chose to be identified
        </div>
        {data.views.viewers.length > 0 && (
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: '0.82rem' }}>
            {data.views.viewers.map((v) => (
              <li key={`${v.handle}-${v.viewedAt}`}>
                {v.handle ? <a href={`/p/${v.handle}`} style={{ color: '#4F46E5' }}>{v.fullName}</a> : v.fullName}
                <span style={{ color: '#475569' }}> · {new Date(v.viewedAt).toLocaleDateString('en-IN')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <div role="alert" style={{ ...body, color: '#B91C1C' }}>{error}</div>}
    </div>
  );
}
