'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, MessageSquare, MoreHorizontal, UserMinus, Ban, Users } from 'lucide-react';
import { MemberProfile } from '@/lib/types';
import { ownImage } from '@/lib/profile-image-upload';

interface ConnectionsViewProps {
  currentUser: MemberProfile;
  onOpenChatWith: (memberId: string) => void;
  onViewProfile: (memberId: string) => void;
  /** Optional: lets the empty state send people to Discover. */
  onNavigateDiscover?: () => void;
}

type Tab = 'connected' | 'received' | 'sent' | 'blocked';
type Person = { id: string; fullName: string; headline?: string; avatarUrl?: string; isVerified?: boolean };
type Confirm = { kind: 'remove' | 'block' | 'unblock'; person: Person } | null;

const firstName = (n: string) => (n || '').trim().split(/\s+/)[0] || 'this member';
const initials = (n: string) => (n || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

function shortDate(iso?: string) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

export function PersonAvatar({ person, size = 56 }: { person: Person; size?: number }) {
  const src = ownImage(person.avatarUrl);
  return src ? (
    <img src={src} alt="" className="cv-avatar" style={{ width: size, height: size }} />
  ) : (
    <span className="cv-avatar cv-avatar--initials" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(person.fullName)}
    </span>
  );
}

/** A small menu ("More") holding the rarely used, destructive actions, as large networks do. */
function MoreMenu({ items }: { items: { label: string; icon: React.ReactNode; onSelect: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="cv-more" ref={ref}>
      <button type="button" className="cv-icon-btn" aria-haspopup="menu" aria-expanded={open} aria-label="More actions" onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <div className="cv-menu" role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`cv-menu-item ${it.danger ? 'is-danger' : ''}`}
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const CONFIRM_COPY = {
  remove: (n: string) => ({
    title: `Remove ${n} from your connections?`,
    body: `${n} won't be notified. You'll no longer be able to message each other, but you can send a new invitation later.`,
    action: 'Remove',
  }),
  block: (n: string) => ({
    title: `Block ${n}?`,
    body: `${n} won't be able to see your profile, send you invitations or message you, and your connection will end. ${n} won't be notified. You can unblock at any time from Connections › Blocked.`,
    action: 'Block',
  }),
  unblock: (n: string) => ({
    title: `Unblock ${n}?`,
    body: `${n} will be able to see your profile and send you an invitation again. Your previous connection won't be restored automatically.`,
    action: 'Unblock',
  }),
};

export const ConnectionsView: React.FC<ConnectionsViewProps> = ({ currentUser, onOpenChatWith, onViewProfile, onNavigateDiscover }) => {
  const [tab, setTab] = useState<Tab>('connected');
  const [connections, setConnections] = useState<any[]>([]);
  const [received, setReceived] = useState<any[]>([]);
  const [sent, setSent] = useState<any[]>([]);
  const [blocked, setBlocked] = useState<Person[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [working, setWorking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch('/api/connections');
      if (!res.ok) throw new Error();
      const data = await res.json();
      setConnections(data.accepted || []);
      setReceived(data.pendingReceived || []);
      setSent(data.pendingSent || []);
      setBlocked(data.blocked || []);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/connections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.message || 'Something went wrong. Please try again.');
    return data;
  };

  const respond = async (connectionId: string, action: 'accept' | 'reject' | 'withdraw', name: string) => {
    try {
      await post({ action, connectionId });
      setToast(action === 'accept' ? `You and ${firstName(name)} are now connected.` : action === 'reject' ? 'Invitation ignored.' : 'Invitation withdrawn.');
      load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setWorking(true);
    const { kind, person } = confirm;
    try {
      await post({ action: kind, targetUserId: person.id });
      setToast(kind === 'remove' ? `${person.fullName} was removed from your connections.` : kind === 'block' ? `You blocked ${person.fullName}.` : `You unblocked ${person.fullName}.`);
      setConfirm(null);
      load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setWorking(false);
    }
  };

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'connected', label: 'Connections', count: connections.length },
    { id: 'received', label: 'Invitations', count: received.length },
    { id: 'sent', label: 'Sent', count: sent.length },
    { id: 'blocked', label: 'Blocked', count: blocked.length },
  ];

  const Empty = ({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) => (
    <div className="cv-empty">
      <span className="cv-empty-icon" aria-hidden><Users size={26} /></span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );

  const Identity = ({ person, sub }: { person: Person; sub?: React.ReactNode }) => (
    <button type="button" className="cv-identity" onClick={() => onViewProfile(person.id)}>
      <PersonAvatar person={person} />
      <span className="cv-identity-text">
        <span className="cv-name">
          {person.fullName}
          {person.isVerified && <CheckCircle2 size={15} fill="#0a66c2" color="#fff" aria-label="Verified" />}
        </span>
        {person.headline && <span className="cv-headline">{person.headline}</span>}
        {sub && <span className="cv-sub">{sub}</span>}
      </span>
    </button>
  );

  const copy = confirm ? CONFIRM_COPY[confirm.kind](confirm.person.fullName) : null;

  return (
    <div className="cv">
      <div className="cv-card">
        <div className="cv-head">
          <h1 className="cv-title">My network</h1>
          <div className="cv-tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`cv-tab ${tab === t.id ? 'is-active' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}
                {t.count > 0 && <span className="cv-count">{t.count}</span>}
              </button>
            ))}
          </div>
        </div>

        {!loaded ? (
          <ul className="cv-list" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="cv-row cv-skeleton"><span className="cv-avatar" /><span className="cv-skel-lines"><span /><span /></span></li>
            ))}
          </ul>
        ) : loadError ? (
          <Empty title="Couldn't load your network" text="Check your connection and try again." action={<button type="button" className="btn-secondary" onClick={load}>Try again</button>} />
        ) : (
          <>
            {tab === 'connected' &&
              (connections.length === 0 ? (
                <Empty
                  title="Grow your network"
                  text="Connect with classmates and people who share your skills. Your connections appear here, and you can message them directly."
                  action={onNavigateDiscover && <button type="button" className="btn-primary" onClick={onNavigateDiscover}>Find people</button>}
                />
              ) : (
                <ul className="cv-list">
                  {connections.map((c) => {
                    const since = shortDate(c.connectedSince ?? c.updatedAt ?? c.createdAt);
                    return (
                      <li key={c.connectionId} className="cv-row">
                        <Identity person={c.member} sub={since ? `Connected ${since}` : undefined} />
                        <div className="cv-actions">
                          <button type="button" className="btn-secondary cv-msg" onClick={() => onOpenChatWith(c.member.id)}>
                            <MessageSquare size={15} /> <span>Message</span>
                          </button>
                          <MoreMenu
                            items={[
                              { label: 'Remove connection', icon: <UserMinus size={16} />, onSelect: () => setConfirm({ kind: 'remove', person: c.member }) },
                              { label: 'Block', icon: <Ban size={16} />, danger: true, onSelect: () => setConfirm({ kind: 'block', person: c.member }) },
                            ]}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ))}

            {tab === 'received' &&
              (received.length === 0 ? (
                <Empty title="No pending invitations" text="When someone invites you to connect, you'll see it here." />
              ) : (
                <ul className="cv-list">
                  {received.map((r) => (
                    <li key={r.connectionId} className="cv-row cv-row--wrap">
                      <Identity person={r.member} sub={r.introMessage ? <q className="cv-note">{r.introMessage}</q> : undefined} />
                      <div className="cv-actions">
                        <button type="button" className="btn-secondary" onClick={() => respond(r.connectionId, 'reject', r.member.fullName)}>Ignore</button>
                        <button type="button" className="btn-primary" onClick={() => respond(r.connectionId, 'accept', r.member.fullName)}>Accept</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ))}

            {tab === 'sent' &&
              (sent.length === 0 ? (
                <Empty title="No sent invitations" text="Invitations you send stay here until they're accepted or you withdraw them." />
              ) : (
                <ul className="cv-list">
                  {sent.map((r) => {
                    const at = shortDate(r.requestedAt ?? r.createdAt);
                    return (
                      <li key={r.connectionId} className="cv-row">
                        <Identity person={r.member} sub={at ? `Sent ${at}` : undefined} />
                        <div className="cv-actions">
                          <button type="button" className="btn-secondary" onClick={() => respond(r.connectionId, 'withdraw', r.member.fullName)}>Withdraw</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ))}

            {tab === 'blocked' &&
              (blocked.length === 0 ? (
                <Empty title="You haven't blocked anyone" text="People you block can't see your profile, invite you or message you. They'll be listed here so you can unblock them." />
              ) : (
                <ul className="cv-list">
                  {blocked.map((p) => (
                    <li key={p.id} className="cv-row">
                      <div className="cv-identity cv-identity--static">
                        <PersonAvatar person={p} />
                        <span className="cv-identity-text">
                          <span className="cv-name">{p.fullName}</span>
                          {p.headline && <span className="cv-headline">{p.headline}</span>}
                        </span>
                      </div>
                      <div className="cv-actions">
                        <button type="button" className="btn-secondary" onClick={() => setConfirm({ kind: 'unblock', person: p })}>Unblock</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ))}
          </>
        )}
      </div>

      {confirm && copy && (
        <div className="modal-overlay" onClick={() => !working && setConfirm(null)}>
          <div className="modal-dialog cv-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cv-dialog-title" aria-describedby="cv-dialog-body" onClick={(e) => e.stopPropagation()}>
            <h2 id="cv-dialog-title" className="cv-dialog-title">{copy.title}</h2>
            <p id="cv-dialog-body" className="cv-dialog-body">{copy.body}</p>
            <div className="cv-dialog-actions">
              <button type="button" className="btn-secondary" onClick={() => setConfirm(null)} disabled={working} autoFocus>Cancel</button>
              <button type="button" className={`btn-primary ${confirm.kind === 'block' ? 'cv-danger' : ''}`} onClick={runConfirm} disabled={working}>
                {working ? 'Please wait…' : copy.action}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="cv-toast" role="status">{toast}</div>}
    </div>
  );
};
