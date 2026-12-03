'use client';

/**
 * Settings, organised like large consumer products (Google / LinkedIn):
 * a section list on the left (tabs on small screens), plain-language rows, switches that save
 * immediately, and confirmation dialogs for anything destructive.
 */
import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { MemberProfile } from '@/lib/types';
import { PublicProfileSettings } from '@/components/PublicProfileSettings';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface SettingsViewProps {
  currentUser: MemberProfile;
  onProfileUpdated: (updated: MemberProfile) => void;
  onOpenUpgradeModal: () => void;
  onOpenFederationModal: () => void;
}

type Section = 'visibility' | 'notifications' | 'tathastu' | 'plan' | 'verification' | 'security' | 'data';

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'visibility', label: 'Visibility' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'tathastu', label: 'AI Tathastu' },
  { id: 'plan', label: 'Plan' },
  { id: 'verification', label: 'Verification' },
  { id: 'security', label: 'Sign-in & security' },
  { id: 'data', label: 'Your data' },
];

const NOTIFICATION_ROWS = [
  { key: 'connections', title: 'Invitations', desc: 'When someone invites you to connect or accepts your invitation.' },
  { key: 'messages', title: 'Messages', desc: 'When one of your connections sends you a message.' },
  { key: 'verifications', title: 'Verification', desc: 'Updates on your verification request.' },
  { key: 'recommendations', title: 'People you may know', desc: 'When someone who matches your skills or goals joins.' },
  { key: 'securityAlerts', title: 'Security', desc: 'Password changes, new sign-ins and other account alerts.' },
] as const;

const SYNC_ROWS = [
  { key: 'autoSyncProjects', title: 'Projects', desc: 'Add new projects from AI Tathastu to your profile.' },
  { key: 'autoSyncSkills', title: 'Skills', desc: 'Add new skills from AI Tathastu to your profile.' },
  { key: 'autoSyncAchievements', title: 'Achievements and certificates', desc: 'Show new certificates and awards from AI Tathastu.' },
] as const;

function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`st-switch ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)} disabled={disabled}>
      <span className="st-switch-knob" />
    </button>
  );
}

function Row({ title, desc, children, htmlFor }: { title: string; desc?: React.ReactNode; children?: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="st-row">
      <div className="st-row-text">
        {htmlFor ? <label htmlFor={htmlFor} className="st-row-title">{title}</label> : <div className="st-row-title">{title}</div>}
        {desc && <div className="st-row-desc">{desc}</div>}
      </div>
      {children && <div className="st-row-control">{children}</div>}
    </div>
  );
}

function Msg({ msg }: { msg: { type: 'success' | 'error'; text: string } | null }) {
  if (!msg) return null;
  return <p className={msg.type === 'success' ? 'st-msg st-msg--ok' : 'st-msg st-msg--err'} role={msg.type === 'success' ? 'status' : 'alert'}>{msg.text}</p>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ currentUser, onProfileUpdated, onOpenUpgradeModal, onOpenFederationModal }) => {
  const [section, setSection] = useState<Section>('visibility');
  const [toast, setToast] = useState<string | null>(null);
  const [account, setAccount] = useState<{ hasPassword: boolean } | null>(null);
  const [viewsUsed, setViewsUsed] = useState<number | null>(null);

  const [contactVisibility, setContactVisibility] = useState(currentUser.contactVisibility || 'connections_only');
  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>(
    (currentUser.notificationPreferences as any) || { connections: true, messages: true, verifications: true, recommendations: true, securityAlerts: true }
  );
  const [syncSettings, setSyncSettings] = useState<Record<string, boolean>>(
    (currentUser.tathastuSyncSettings as any) || { autoSyncProjects: true, autoSyncSkills: true, autoSyncAchievements: true }
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [verificationEvidence, setVerificationEvidence] = useState('');
  const [verificationCategory, setVerificationCategory] = useState<'identity' | 'institution' | 'organization'>('institution');
  const [verificationMsg, setVerificationMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isRestricted, setIsRestricted] = useState(Boolean(currentUser.isRestricted));
  const [confirmRestrict, setConfirmRestrict] = useState(false);
  const [restrictBusy, setRestrictBusy] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    fetch('/api/settings/account').then((r) => (r.ok ? r.json() : null)).then((d) => d && setAccount(d)).catch(() => {});
    fetch('/api/stats').then((r) => (r.ok ? r.json() : null)).then((d) => d && setViewsUsed((d.stats ?? d).dailyViewsUsed ?? null)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const putSettings = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(typeof data.error === 'string' ? data.error : 'Your change was not saved. Please try again.');
    return data;
  };

  /** Switches and selects save immediately and roll back if the save fails. */
  const saveContact = async (value: 'connections_only' | 'hidden') => {
    const prev = contactVisibility;
    setContactVisibility(value);
    try {
      await putSettings({ action: 'update_privacy', privacy: { contactVisibility: value } });
      onProfileUpdated({ ...currentUser, contactVisibility: value });
      setToast('Saved');
    } catch (err) {
      setContactVisibility(prev);
      setToast(err instanceof Error ? err.message : 'Not saved');
    }
  };

  const toggleNotif = async (key: string, value: boolean) => {
    const prev = notifPrefs;
    const next = { ...notifPrefs, [key]: value };
    setNotifPrefs(next);
    try {
      await putSettings({ action: 'update_notifications', notificationPreferences: { [key]: value } });
      onProfileUpdated({ ...currentUser, notificationPreferences: next as any });
      setToast('Saved');
    } catch (err) {
      setNotifPrefs(prev);
      setToast(err instanceof Error ? err.message : 'Not saved');
    }
  };

  const toggleSync = async (key: string, value: boolean) => {
    const prev = syncSettings;
    const next = { ...syncSettings, [key]: value };
    setSyncSettings(next);
    try {
      await putSettings({ action: 'update_federation_sync', tathastuSyncSettings: { [key]: value } });
      onProfileUpdated({ ...currentUser, tathastuSyncSettings: next as any });
      setToast('Saved');
    } catch (err) {
      setSyncSettings(prev);
      setToast(err instanceof Error ? err.message : 'Not saved');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    if (newPassword.length < 8) return setPasswordMsg({ type: 'error', text: 'Use at least 8 characters for your new password.' });
    if (newPassword !== confirmPassword) return setPasswordMsg({ type: 'error', text: "The new passwords don't match." });
    setPasswordBusy(true);
    try {
      await putSettings({ action: 'change_password', passwordChange: { currentPassword, newPassword } });
      setPasswordMsg({ type: 'success', text: 'Your password was changed.' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordMsg({ type: 'error', text: err instanceof Error ? err.message : 'Your password was not changed.' });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRequestVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerificationMsg(null);
    if (!verificationEvidence.trim()) return setVerificationMsg({ type: 'error', text: 'Tell us how we can confirm who you are.' });
    try {
      const res = await fetch('/api/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: currentUser.id, category: verificationCategory, evidenceSummary: verificationEvidence.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(typeof data.error === 'string' ? data.error : 'Your request was not sent. Please try again.');
      setVerificationMsg({ type: 'success', text: "Request sent. We'll review it and notify you of the result." });
      setVerificationEvidence('');
    } catch (err) {
      setVerificationMsg({ type: 'error', text: err instanceof Error ? err.message : 'Your request was not sent.' });
    }
  };

  const handleToggleRestriction = async () => {
    const nextState = !isRestricted;
    setRestrictBusy(true);
    try {
      await putSettings({ action: 'restrict_account', isRestricted: nextState });
      setIsRestricted(nextState);
      onProfileUpdated({ ...currentUser, isRestricted: nextState, ...(nextState ? { profileVisibility: 'private' as const } : {}) });
      setToast(nextState ? 'Your profile is now hidden.' : 'Your profile is visible again.');
      setConfirmRestrict(false);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Not saved');
    } finally {
      setRestrictBusy(false);
    }
  };

  const handleExportData = async () => {
    setExportBusy(true);
    try {
      const data = await putSettings({ action: 'export_data' });
      const blob = new Blob([JSON.stringify(data.export, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `collaborate-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setToast('Your data was downloaded.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setExportBusy(false);
    }
  };

  const needsPassword = account?.hasPassword ?? true;
  const handleDeleteAccount = async () => {
    setDeleteMsg(null);
    if (deleteConfirmation.trim() !== 'DELETE MY ACCOUNT') return setDeleteMsg('Type DELETE MY ACCOUNT exactly as shown.');
    if (needsPassword && !deletePassword) return setDeleteMsg('Enter your password.');
    setDeleteBusy(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation: deleteConfirmation.trim(), password: deletePassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(res.status === 401 ? 'That password is incorrect.' : typeof data.error === 'string' ? data.error : 'Your account was not deleted. Please try again.');
      window.location.href = '/';
    } catch (err) {
      setDeleteMsg(err instanceof Error ? err.message : 'Your account was not deleted.');
      setDeleteBusy(false);
    }
  };

  const linked = Boolean(currentUser.isLinkedWithTathastu);
  const premium = currentUser.plan === 'premium';
  const used = Math.min(3, viewsUsed ?? 0);

  return (
    <div className="st">
      <header className="st-head">
        <h1 className="st-title">Settings</h1>
      </header>

      <div className="st-layout">
        <nav className="st-nav" aria-label="Settings sections">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" className={`st-nav-item ${section === s.id ? 'is-active' : ''}`} aria-current={section === s.id ? 'page' : undefined} onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>

        <div className="st-panel">
          {section === 'visibility' && (
            <section aria-labelledby="st-visibility">
              <h2 id="st-visibility" className="st-h2">Visibility</h2>
              <p className="st-lead">Choose who can see your profile and contact details.</p>
              <div className="st-group">
                <div className="st-embed"><PublicProfileSettings /></div>
                <Row title="Contact details" desc="Who can see your email address and links such as GitHub or your website." htmlFor="st-contact">
                  <select id="st-contact" className="st-select" value={contactVisibility} onChange={(e) => saveContact(e.target.value as 'connections_only' | 'hidden')}>
                    <option value="connections_only">Your connections</option>
                    <option value="hidden">Only you</option>
                  </select>
                </Row>
              </div>
              {currentUser.isUnder18 && (
                <div className="st-note">
                  <strong>Extra protection is on.</strong> Because you&rsquo;re under 18, adults can&rsquo;t find you in search or message you unless you&rsquo;re connected.
                </div>
              )}
            </section>
          )}

          {section === 'notifications' && (
            <section aria-labelledby="st-notifications">
              <h2 id="st-notifications" className="st-h2">Notifications</h2>
              <p className="st-lead">Choose what you&rsquo;re notified about on Collaborate.</p>
              <div className="st-group">
                {NOTIFICATION_ROWS.map((row) => (
                  <Row key={row.key} title={row.title} desc={row.desc}>
                    <Switch label={row.title} checked={Boolean(notifPrefs[row.key])} onChange={(v) => toggleNotif(row.key, v)} />
                  </Row>
                ))}
              </div>
            </section>
          )}

          {section === 'tathastu' && (
            <section aria-labelledby="st-tathastu">
              <h2 id="st-tathastu" className="st-h2">AI Tathastu</h2>
              <p className="st-lead">Use the skills, projects and education you added in AI Tathastu on your Collaborate profile.</p>
              <div className="st-group">
                <Row
                  title={linked ? 'Connected' : 'Not connected'}
                  desc={linked ? 'Your profile shows the information you chose to share from AI Tathastu. Your password, messages and resume file are never shared.' : 'Connect to fill your profile without typing it all again.'}
                >
                  <button type="button" className="btn-secondary" onClick={onOpenFederationModal}>{linked ? 'Manage' : 'Connect'}</button>
                </Row>
              </div>
              {linked && (
                <>
                  <h3 className="st-h3">Update automatically</h3>
                  <div className="st-group">
                    {SYNC_ROWS.map((row) => (
                      <Row key={row.key} title={row.title} desc={row.desc}>
                        <Switch label={row.title} checked={Boolean(syncSettings[row.key])} onChange={(v) => toggleSync(row.key, v)} />
                      </Row>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {section === 'plan' && (
            <section aria-labelledby="st-plan">
              <h2 id="st-plan" className="st-h2">Plan</h2>
              <p className="st-lead">{premium ? 'You have Collaborate Premium.' : 'You’re on the free plan.'}</p>
              <div className="st-group">
                <Row title={premium ? 'Premium' : 'Free'} desc={premium ? 'Open as many full profiles as you like.' : 'Open up to 3 full profiles a day. Opening the same profile again on the same day doesn’t count.'}>
                  <button type="button" className={premium ? 'btn-secondary' : 'btn-primary'} onClick={onOpenUpgradeModal}>{premium ? 'Manage plan' : 'Upgrade'}</button>
                </Row>
                {!premium && (
                  <div className="st-row st-row--stack">
                    <div className="st-row-title">Full profiles opened today</div>
                    <div className="st-meter" role="progressbar" aria-valuemin={0} aria-valuemax={3} aria-valuenow={used} aria-label="Full profiles opened today">
                      <span style={{ width: `${(used / 3) * 100}%` }} />
                    </div>
                    <div className="st-row-desc">{viewsUsed === null ? 'Loading…' : `${used} of 3 used · resets at midnight (India time)`}</div>
                  </div>
                )}
              </div>
            </section>
          )}

          {section === 'verification' && (
            <section aria-labelledby="st-verification">
              <h2 id="st-verification" className="st-h2">Verification</h2>
              <p className="st-lead">A verified badge shows people that we&rsquo;ve confirmed who you are. It&rsquo;s free and reviewed by our team.</p>
              {currentUser.isVerified ? (
                <div className="st-group">
                  <Row title="You're verified" desc={`Verified as: ${currentUser.verifiedCategory || 'identity'}`}>
                    <CheckCircle2 size={22} color="#0a66c2" aria-hidden />
                  </Row>
                </div>
              ) : (
                <form onSubmit={handleRequestVerification} className="st-form">
                  <label className="st-field">
                    <span className="st-row-title">What should we verify?</span>
                    <select className="st-select st-select--full" value={verificationCategory} onChange={(e) => setVerificationCategory(e.target.value as any)}>
                      <option value="institution">I&rsquo;m a student or staff member at a school or university</option>
                      <option value="organization">I work at a company or organization</option>
                      <option value="identity">My identity</option>
                    </select>
                  </label>
                  <label className="st-field">
                    <span className="st-row-title">How can we confirm it?</span>
                    <span className="st-row-desc">For example, your student or employee ID and your official email address.</span>
                    <textarea className="st-input" rows={3} value={verificationEvidence} onChange={(e) => setVerificationEvidence(e.target.value)} maxLength={1000} />
                  </label>
                  <Msg msg={verificationMsg} />
                  <div><button type="submit" className="btn-primary">Send request</button></div>
                </form>
              )}
            </section>
          )}

          {section === 'security' && (
            <section aria-labelledby="st-security">
              <h2 id="st-security" className="st-h2">Sign-in &amp; security</h2>
              <div className="st-group">
                <Row title="Email" desc={currentUser.email} />
                <Row
                  title="How you sign in"
                  desc={account === null ? 'Loading…' : account.hasPassword ? (linked ? 'Password, or AI Tathastu' : 'Email and password') : 'With your AI Tathastu account'}
                />
              </div>
              {account?.hasPassword && (
                <>
                  <h3 className="st-h3">Change password</h3>
                  <form onSubmit={handleChangePassword} className="st-form">
                    <label className="st-field">
                      <span className="st-row-title">Current password</span>
                      <input className="st-input" type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
                    </label>
                    <div className="st-grid">
                      <label className="st-field">
                        <span className="st-row-title">New password</span>
                        <input className="st-input" type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                        <span className="st-row-desc">At least 8 characters.</span>
                      </label>
                      <label className="st-field">
                        <span className="st-row-title">Confirm new password</span>
                        <input className="st-input" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
                      </label>
                    </div>
                    <Msg msg={passwordMsg} />
                    <div><button type="submit" className="btn-primary" disabled={passwordBusy}>{passwordBusy ? 'Saving…' : 'Change password'}</button></div>
                  </form>
                </>
              )}
              {account && !account.hasPassword && (
                <p className="st-lead st-lead--small">To change your password or security settings, go to your AI Tathastu account.</p>
              )}
            </section>
          )}

          {section === 'data' && (
            <section aria-labelledby="st-data">
              <h2 id="st-data" className="st-h2">Your data</h2>
              <div className="st-group">
                <Row title="Download your data" desc="A file with your profile, connections and message history.">
                  <button type="button" className="btn-secondary" onClick={handleExportData} disabled={exportBusy}>
                    <Download size={15} /> {exportBusy ? 'Preparing…' : 'Download'}
                  </button>
                </Row>
                <Row
                  title="Hide your profile"
                  desc={isRestricted ? 'Your profile is hidden. People can’t find it or send you invitations.' : 'Take a break without deleting anything. People won’t be able to find your profile or invite you.'}
                >
                  <button type="button" className="btn-secondary" onClick={() => (isRestricted ? handleToggleRestriction() : setConfirmRestrict(true))} disabled={restrictBusy}>
                    {isRestricted ? 'Show my profile' : 'Hide'}
                  </button>
                </Row>
                <Row title="Delete account" desc="Permanently remove your profile and personal information from Collaborate.">
                  <button type="button" className="btn-secondary st-danger-text" onClick={() => setDeleteOpen(true)}>Delete</button>
                </Row>
              </div>
            </section>
          )}
        </div>
      </div>

      {confirmRestrict && (
        <ConfirmDialog
          title="Hide your profile?"
          body="People won't be able to find your profile or send you invitations. Your connections and messages stay, and you can show your profile again at any time."
          actionLabel="Hide profile"
          busy={restrictBusy}
          onConfirm={handleToggleRestriction}
          onCancel={() => setConfirmRestrict(false)}
        />
      )}

      {deleteOpen && (
        <div className="modal-overlay" onClick={() => !deleteBusy && setDeleteOpen(false)}>
          <div className="modal-dialog cv-dialog" role="alertdialog" aria-modal="true" aria-labelledby="st-del-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="st-del-title" className="cv-dialog-title">Delete your account?</h2>
            <p className="cv-dialog-body">
              Your profile, posts, connections and personal information will be removed and you&rsquo;ll be signed out. This can&rsquo;t be undone.
              {linked ? ' Your AI Tathastu account is not affected.' : ''}
            </p>
            <div className="st-form" style={{ marginBottom: 16 }}>
              <label className="st-field">
                <span className="st-row-title">Type DELETE MY ACCOUNT to confirm</span>
                <input className="st-input" value={deleteConfirmation} onChange={(e) => setDeleteConfirmation(e.target.value)} autoComplete="off" />
              </label>
              {needsPassword && (
                <label className="st-field">
                  <span className="st-row-title">Password</span>
                  <input className="st-input" type="password" autoComplete="current-password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
                </label>
              )}
              {deleteMsg && <p className="st-msg st-msg--err" role="alert">{deleteMsg}</p>}
            </div>
            <div className="cv-dialog-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteOpen(false)} disabled={deleteBusy}>Cancel</button>
              <button type="button" className="btn-primary cv-danger" onClick={handleDeleteAccount} disabled={deleteBusy || deleteConfirmation.trim() !== 'DELETE MY ACCOUNT'}>
                {deleteBusy ? 'Deleting…' : 'Delete account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="cv-toast" role="status">{toast}</div>}
    </div>
  );
};
