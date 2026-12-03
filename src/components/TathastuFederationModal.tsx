'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { MemberProfile } from '@/lib/types';

interface TathastuFederationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: MemberProfile;
  onSyncComplete: () => void;
}

/** "12 items", "Not shared" (member chose not to share it) or "None yet". Never an invented number. */
function describe(value: unknown, noun: string): string {
  if (value === null) return 'Not shared';
  const n = Array.isArray(value) ? value.length : Array.isArray((value as any)?.items) ? (value as any).items.length : undefined;
  if (n === undefined) return 'Not shared';
  if (n === 0) return 'None yet';
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

const formatDate = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

/**
 * The member's AI Tathastu connection: what is shared into Collaborate (real counts from the last
 * update), what never is, the two update options, and Refresh / Disconnect.
 */
export const TathastuFederationModal: React.FC<TathastuFederationModalProps> = ({ isOpen, onClose, currentUser, onSyncComplete }) => {
  const [autoSyncProjects, setAutoSyncProjects] = useState(currentUser.tathastuSyncSettings?.autoSyncProjects ?? true);
  const [autoSyncSkills, setAutoSyncSkills] = useState(currentUser.tathastuSyncSettings?.autoSyncSkills ?? true);
  const [busy, setBusy] = useState<'refresh' | 'disconnect' | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  if (!isOpen) return null;

  const linked = Boolean(currentUser.isLinkedWithTathastu);
  const tp: any = currentUser.tathastuProfile;
  const syncedAt = formatDate(tp?.syncedAt);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/federation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser.id, ...body }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(typeof data.error === 'string' ? data.error : 'Something went wrong. Please try again.');
    return data;
  };

  const refresh = async () => {
    setBusy('refresh');
    setMessage(null);
    try {
      await post({ action: 'one_click_import', syncSettings: { autoSyncProjects, autoSyncSkills, autoSyncAchievements: true } });
      setMessage({ kind: 'ok', text: 'Your profile was updated from AI Tathastu.' });
      onSyncComplete();
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not update your profile. Please try again.' });
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    setMessage(null);
    try {
      await post({ action: 'revoke_link' });
      setConfirmDisconnect(false);
      onSyncComplete();
      onClose();
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not disconnect. Please try again.' });
    } finally {
      setBusy(null);
    }
  };

  const rows: [string, string][] = tp
    ? [
        ['Skills', describe(tp.skills, 'skill')],
        ['Projects', describe(tp.projects, 'project')],
        ['Education', describe(tp.education, 'entry')],
        ['Experience', describe(tp.experience, 'role')],
        ['Achievements and certificates', describe(tp.achievements, 'item')],
        ['GitHub and LeetCode activity', tp.activity === null ? 'Not shared' : tp.activity ? 'Shared' : 'None yet'],
      ]
    : [];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-dialog pe-dialog" role="dialog" aria-modal="true" aria-labelledby="tf-title" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
        <div className="pe-header">
          <h2 id="tf-title" className="pe-title">AI Tathastu connection</h2>
          <button type="button" className="pe-close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="pe-body">
          {!linked ? (
            <>
              <p className="tf-text">
                Connect your AI Tathastu account to fill your Collaborate profile with the skills, projects and education you
                already added there. You choose what to share in AI Tathastu, and you can disconnect at any time.
              </p>
              <a className="btn-primary" href="/api/auth/tathastu/start" style={{ alignSelf: 'flex-start' }}>
                Connect AI Tathastu
              </a>
            </>
          ) : (
            <>
              <p className="tf-text">
                Your profile shows information you chose to share from AI Tathastu.
                {syncedAt ? ` Last updated ${syncedAt}.` : ''}
              </p>

              {rows.length > 0 && (
                <section>
                  <h3 className="pe-label" style={{ margin: '0 0 6px' }}>Shared with Collaborate</h3>
                  <dl className="tf-list">
                    {rows.map(([k, v]) => (
                      <div key={k} className="tf-row">
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="pe-hint" style={{ marginTop: 6 }}>To change what is shared, update your sharing settings in AI Tathastu.</p>
                </section>
              )}

              <section>
                <h3 className="pe-label" style={{ margin: '0 0 6px' }}>Never shared</h3>
                <p className="pe-hint">Your resume file, password, private messages, and assessment scores stay in AI Tathastu.</p>
              </section>

              <section className="pe-field">
                <h3 className="pe-label" style={{ margin: 0 }}>Automatic updates</h3>
                <label className="pe-check">
                  <input type="checkbox" checked={autoSyncProjects} onChange={(e) => setAutoSyncProjects(e.target.checked)} />
                  Add new projects from AI Tathastu to my profile
                </label>
                <label className="pe-check">
                  <input type="checkbox" checked={autoSyncSkills} onChange={(e) => setAutoSyncSkills(e.target.checked)} />
                  Add new skills from AI Tathastu to my profile
                </label>
              </section>

              {confirmDisconnect && (
                <div className="tf-confirm" role="alertdialog" aria-labelledby="tf-confirm-title">
                  <p id="tf-confirm-title" className="pe-label" style={{ margin: 0 }}>Disconnect AI Tathastu?</p>
                  <p className="pe-hint">
                    Information from AI Tathastu will be removed from your profile. Your Collaborate account, connections and
                    messages stay. You can connect again later by signing in with AI Tathastu.
                  </p>
                  <div className="pe-add-actions pe-add-actions--end">
                    <button type="button" className="btn-secondary" onClick={() => setConfirmDisconnect(false)} disabled={busy !== null}>
                      Cancel
                    </button>
                    <button type="button" className="btn-secondary tf-danger" onClick={disconnect} disabled={busy !== null}>
                      {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {message && (
            <p className={message.kind === 'ok' ? 'pv-status' : 'pe-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
              {message.text}
            </p>
          )}
        </div>

        {linked && (
          <div className="pe-footer" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn-secondary tf-danger" onClick={() => setConfirmDisconnect(true)} disabled={busy !== null || confirmDisconnect}>
              Disconnect
            </button>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn-secondary" onClick={onClose}>
                Close
              </button>
              <button type="button" className="btn-primary" onClick={refresh} disabled={busy !== null}>
                {busy === 'refresh' ? 'Updating…' : 'Update now'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
