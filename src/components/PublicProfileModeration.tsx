'use client';

/**
 * Admin → Reported Profiles: public career profiles with reports, their status and moderation audit; hide or restore.
 * Backed by GET /api/admin/public-profiles and POST /api/admin/public-profiles/:handle (session + stored admin role).
 */
import { useCallback, useEffect, useState } from 'react';

type Item = {
  handle: string | null;
  fullName: string;
  isPublic: boolean;
  hiddenByModeration: boolean;
  unavailableReason: string | null;
  openReports: number;
  reports: { id: string; reason: string; details: string; status: string; createdAt: string }[];
  audit: { action: string; at: string; note: string | null; closedReports: string[] }[];
};

export function PublicProfileModeration() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch('/api/admin/public-profiles', { credentials: 'include', cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      setItems((await r.json()).items);
    } catch {
      setError('Reported profiles could not be loaded.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (handle: string, action: 'hide' | 'unhide') => {
    setBusy(handle);
    try {
      const r = await fetch(`/api/admin/public-profiles/${encodeURIComponent(handle)}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...(notes[handle] ? { note: notes[handle] } : {}) }),
      });
      if (!r.ok) throw new Error();
      await load();
    } catch {
      setError('The decision was not saved. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="info-card" data-testid="admin-public-profiles">
      <h2 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 8 }}>Reported public profiles</h2>
      {error && <p role="alert" style={{ color: '#B91C1C' }}>{error}</p>}
      {items === null && !error && <p role="status">Loading…</p>}
      {items?.length === 0 && <p>No profiles have been reported.</p>}
      {items && items.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr>
              <th scope="col" style={{ textAlign: 'left' }}>Profile</th>
              <th scope="col" style={{ textAlign: 'left' }}>Status</th>
              <th scope="col" style={{ textAlign: 'left' }}>Reports</th>
              <th scope="col" style={{ textAlign: 'left' }}>Decision</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.handle ?? it.fullName} style={{ borderTop: '1px solid #E2E8F0', verticalAlign: 'top' }}>
                <th scope="row" style={{ textAlign: 'left', padding: '8px 4px' }}>
                  {it.handle ? <a href={`/p/${it.handle}`} target="_blank" rel="noopener">{it.fullName}</a> : it.fullName}
                </th>
                <td style={{ padding: '8px 4px' }}>
                  {it.hiddenByModeration ? 'Hidden by moderator' : it.isPublic ? 'Public' : 'Private (member choice)'}
                  {it.audit[0] && <div style={{ color: '#475569' }}>Last: {it.audit[0].action} on {new Date(it.audit[0].at).toLocaleString('en-IN')}</div>}
                </td>
                <td style={{ padding: '8px 4px' }}>
                  {it.openReports} open
                  <ul style={{ margin: 0, paddingLeft: 16 }}>
                    {it.reports.slice(0, 3).map((r) => <li key={r.id}>{r.reason} <span style={{ color: '#475569' }}>({r.status})</span></li>)}
                  </ul>
                </td>
                <td style={{ padding: '8px 4px' }}>
                  {it.handle && (
                    <>
                      <input
                        aria-label={`Note for ${it.fullName}`}
                        placeholder="Note (optional)"
                        maxLength={1000}
                        value={notes[it.handle] ?? ''}
                        onChange={(e) => setNotes({ ...notes, [it.handle!]: e.target.value })}
                        style={{ width: '100%', marginBottom: 4 }}
                      />
                      <button
                        className="btn-secondary"
                        disabled={busy === it.handle}
                        onClick={() => decide(it.handle!, it.hiddenByModeration ? 'unhide' : 'hide')}
                      >
                        {it.hiddenByModeration ? 'Restore profile' : 'Hide profile'}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
