'use client';

import React, { useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { MemberProfile, ProjectItem, EducationItem, ExperienceItem, SocialLinks } from '@/lib/types';

interface ProfileEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: MemberProfile;
  onSaveSuccess: (updated: MemberProfile) => void;
}

type Tab = 'intro' | 'skills' | 'projects' | 'education' | 'experience' | 'links';

const TABS: { id: Tab; label: string }[] = [
  { id: 'intro', label: 'Intro' },
  { id: 'skills', label: 'Skills' },
  { id: 'projects', label: 'Projects' },
  { id: 'education', label: 'Education' },
  { id: 'experience', label: 'Experience' },
  { id: 'links', label: 'Links' },
];

const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const splitList = (s: string, sep: RegExp) => s.split(sep).map((t) => t.trim()).filter(Boolean);

/** Label + optional hint + control, laid out the same way everywhere. */
function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="pe-field">
      <label htmlFor={htmlFor} className="pe-label">{label}</label>
      {children}
      {hint && <p className="pe-hint">{hint}</p>}
    </div>
  );
}

/** A list of short text values (skills, status, interests) with add and remove. */
function TagEditor({ id, values, onChange, placeholder, addLabel }: { id: string; values: string[]; onChange: (v: string[]) => void; placeholder: string; addLabel: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v]);
    setDraft('');
  };
  return (
    <>
      {values.length > 0 && (
        <ul className="pe-chips">
          {values.map((v) => (
            <li key={v} className="pe-chip">
              <span>{v}</span>
              <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Remove ${v}`}>
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="pe-row">
        <input
          id={id}
          className="pe-input"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn-secondary" onClick={add} disabled={!draft.trim()}>
          {addLabel}
        </button>
      </div>
    </>
  );
}

export const ProfileEditModal: React.FC<ProfileEditModalProps> = ({ isOpen, onClose, currentUser, onSaveSuccess }) => {
  const [tab, setTab] = useState<Tab>('intro');

  const [headline, setHeadline] = useState(currentUser.headline || '');
  const [about, setAbout] = useState(currentUser.about || '');
  const [location, setLocation] = useState(currentUser.location || '');
  const [contactVisibility, setContactVisibility] = useState<'connections_only' | 'hidden'>(currentUser.contactVisibility || 'connections_only');
  const [statusBadges, setStatusBadges] = useState<string[]>([...(currentUser.statusBadges || [])]);
  const [skills, setSkills] = useState<string[]>([...(currentUser.skills || [])]);
  const [interests, setInterests] = useState<string[]>([...(currentUser.collaborationInterests || [])]);
  const [projects, setProjects] = useState<ProjectItem[]>([...(currentUser.projects || [])]);
  const [education, setEducation] = useState<EducationItem[]>([...(currentUser.education || [])]);
  const [experience, setExperience] = useState<ExperienceItem[]>([...(currentUser.experience || [])]);
  const [socialLinks, setSocialLinks] = useState<SocialLinks>({ ...currentUser.socialLinks });

  // "Add" forms: start empty; nothing is filled in for the member.
  const [proj, setProj] = useState({ title: '', description: '', tags: '', demoUrl: '', featured: false });
  const [edu, setEdu] = useState({ institution: '', degree: '', period: '', score: '' });
  const [exp, setExp] = useState({ role: '', company: '', period: '', bullets: '' });
  const [formError, setFormError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!isOpen) return null;

  const addProject = () => {
    if (!proj.title.trim()) return setFormError('Enter a project name.');
    setFormError(null);
    setProjects([
      {
        id: newId('proj'),
        title: proj.title.trim(),
        description: proj.description.trim(),
        tags: splitList(proj.tags, /,/),
        demoUrl: proj.demoUrl.trim() || undefined,
        featured: proj.featured,
        sourceOrigin: 'collaborate',
      },
      ...projects,
    ]);
    setProj({ title: '', description: '', tags: '', demoUrl: '', featured: false });
  };

  const addEducation = () => {
    if (!edu.institution.trim()) return setFormError('Enter a school or university.');
    setFormError(null);
    setEducation([{ id: newId('edu'), institution: edu.institution.trim(), degree: edu.degree.trim(), period: edu.period.trim(), score: edu.score.trim() }, ...education]);
    setEdu({ institution: '', degree: '', period: '', score: '' });
  };

  const addExperience = () => {
    if (!exp.role.trim()) return setFormError('Enter a title.');
    setFormError(null);
    setExperience([{ id: newId('exp'), role: exp.role.trim(), company: exp.company.trim(), period: exp.period.trim(), bullets: splitList(exp.bullets, /\n/) }, ...experience]);
    setExp({ role: '', company: '', period: '', bullets: '' });
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch('/api/profiles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: currentUser.id,
          updates: {
            headline,
            about,
            location,
            skills,
            statusBadges,
            collaborationInterests: interests,
            contactVisibility,
            projects,
            education,
            experience,
            socialLinks,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        onSaveSuccess(data.member);
        onClose();
      } else {
        setSaveError(typeof data.error === 'string' ? data.error : 'Your changes could not be saved. Please try again.');
      }
    } catch {
      setSaveError('Your changes could not be saved. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const fromTathastu = (origin?: string) => origin === 'tathastu_core' && <span className="pe-source">From AI Tathastu</span>;
  const meta = (...parts: (string | undefined)[]) => parts.filter((p) => p && p.trim()).join(' · ');

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-dialog pe-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pe-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pe-header">
          <h2 id="pe-title" className="pe-title">Edit profile</h2>
          <button type="button" className="pe-close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="pe-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`pe-tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => {
                setTab(t.id);
                setFormError(null);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="pe-body">
          {tab === 'intro' && (
            <>
              <Field label="Headline" htmlFor="pe-headline" hint="A short line under your name. For example: Computer Science student at your university, or Assistant Professor, Computer Science.">
                <input id="pe-headline" className="pe-input" maxLength={220} value={headline} onChange={(e) => setHeadline(e.target.value)} />
              </Field>
              <Field label="About" htmlFor="pe-about" hint="What you work on, what you're good at, and what you're looking for.">
                <textarea id="pe-about" className="pe-input" rows={5} value={about} onChange={(e) => setAbout(e.target.value)} />
              </Field>
              <Field label="Location" htmlFor="pe-location" hint="City and country, for example Jalandhar, India.">
                <input id="pe-location" className="pe-input" value={location} onChange={(e) => setLocation(e.target.value)} />
              </Field>
              <Field label="Status" htmlFor="pe-status" hint="Short labels shown under your headline, such as Open to internships.">
                <TagEditor id="pe-status" values={statusBadges} onChange={setStatusBadges} placeholder="Add a status" addLabel="Add" />
              </Field>
              <Field label="Who can see your contact info" htmlFor="pe-contact">
                <select id="pe-contact" className="pe-input" value={contactVisibility} onChange={(e) => setContactVisibility(e.target.value as 'connections_only' | 'hidden')}>
                  <option value="connections_only">Your connections</option>
                  <option value="hidden">Only you</option>
                </select>
              </Field>
              <p className="pe-hint">To change your photo or cover image, close this window and select the camera or pen on your profile.</p>
            </>
          )}

          {tab === 'skills' && (
            <>
              <Field label="Skills" htmlFor="pe-skill" hint="Tools, languages and methods you can use, for example Python or SQL.">
                <TagEditor id="pe-skill" values={skills} onChange={setSkills} placeholder="Add a skill" addLabel="Add" />
              </Field>
              <Field label="Interested in working on" htmlFor="pe-interest" hint="Helps people find you for projects, for example Open source or Hackathons.">
                <TagEditor id="pe-interest" values={interests} onChange={setInterests} placeholder="Add an interest" addLabel="Add" />
              </Field>
            </>
          )}

          {tab === 'projects' && (
            <>
              <fieldset className="pe-add">
                <legend className="pe-add-title">Add a project</legend>
                <Field label="Project name" htmlFor="pe-proj-title">
                  <input id="pe-proj-title" className="pe-input" value={proj.title} onChange={(e) => setProj({ ...proj, title: e.target.value })} />
                </Field>
                <Field label="Description" htmlFor="pe-proj-desc" hint="What it does and your part in it.">
                  <textarea id="pe-proj-desc" className="pe-input" rows={3} value={proj.description} onChange={(e) => setProj({ ...proj, description: e.target.value })} />
                </Field>
                <div className="pe-grid">
                  <Field label="Skills used" htmlFor="pe-proj-tags" hint="Separate with commas.">
                    <input id="pe-proj-tags" className="pe-input" value={proj.tags} onChange={(e) => setProj({ ...proj, tags: e.target.value })} />
                  </Field>
                  <Field label="Link" htmlFor="pe-proj-url" hint="Optional. Starts with https://">
                    <input id="pe-proj-url" type="url" className="pe-input" value={proj.demoUrl} onChange={(e) => setProj({ ...proj, demoUrl: e.target.value })} />
                  </Field>
                </div>
                <div className="pe-add-actions">
                  <label className="pe-check">
                    <input type="checkbox" checked={proj.featured} onChange={(e) => setProj({ ...proj, featured: e.target.checked })} />
                    Feature this project at the top
                  </label>
                  <button type="button" className="btn-secondary" onClick={addProject}>
                    <Plus size={14} /> Add project
                  </button>
                </div>
              </fieldset>
              {formError && <p className="pe-error" role="alert">{formError}</p>}
              <ItemList
                empty="No projects yet."
                items={projects.map((p) => ({
                  id: p.id,
                  title: p.title,
                  badges: <>{p.featured && <span className="pe-source">Featured</span>}{fromTathastu(p.sourceOrigin)}</>,
                  lines: [p.description, p.tags.join(', ')],
                }))}
                onRemove={(id) => setProjects(projects.filter((p) => p.id !== id))}
              />
            </>
          )}

          {tab === 'education' && (
            <>
              <fieldset className="pe-add">
                <legend className="pe-add-title">Add education</legend>
                <Field label="School or university" htmlFor="pe-edu-inst">
                  <input id="pe-edu-inst" className="pe-input" value={edu.institution} onChange={(e) => setEdu({ ...edu, institution: e.target.value })} />
                </Field>
                <Field label="Degree and field of study" htmlFor="pe-edu-degree" hint="For example: B.Tech, Computer Science and Engineering.">
                  <input id="pe-edu-degree" className="pe-input" value={edu.degree} onChange={(e) => setEdu({ ...edu, degree: e.target.value })} />
                </Field>
                <div className="pe-grid">
                  <Field label="Dates" htmlFor="pe-edu-period" hint="For example: 2023 – 2027.">
                    <input id="pe-edu-period" className="pe-input" value={edu.period} onChange={(e) => setEdu({ ...edu, period: e.target.value })} />
                  </Field>
                  <Field label="Grade" htmlFor="pe-edu-score" hint="Optional.">
                    <input id="pe-edu-score" className="pe-input" value={edu.score} onChange={(e) => setEdu({ ...edu, score: e.target.value })} />
                  </Field>
                </div>
                <div className="pe-add-actions pe-add-actions--end">
                  <button type="button" className="btn-secondary" onClick={addEducation}>
                    <Plus size={14} /> Add education
                  </button>
                </div>
              </fieldset>
              {formError && <p className="pe-error" role="alert">{formError}</p>}
              <ItemList
                empty="No education added yet."
                items={education.map((e) => ({ id: e.id, title: e.institution, badges: fromTathastu(e.sourceOrigin), lines: [meta(e.degree, e.period), e.score] }))}
                onRemove={(id) => setEducation(education.filter((e) => e.id !== id))}
              />
            </>
          )}

          {tab === 'experience' && (
            <>
              <fieldset className="pe-add">
                <legend className="pe-add-title">Add experience</legend>
                <div className="pe-grid">
                  <Field label="Title" htmlFor="pe-exp-role" hint="For example: Software Engineering Intern.">
                    <input id="pe-exp-role" className="pe-input" value={exp.role} onChange={(e) => setExp({ ...exp, role: e.target.value })} />
                  </Field>
                  <Field label="Company or organization" htmlFor="pe-exp-company">
                    <input id="pe-exp-company" className="pe-input" value={exp.company} onChange={(e) => setExp({ ...exp, company: e.target.value })} />
                  </Field>
                </div>
                <Field label="Dates" htmlFor="pe-exp-period" hint="For example: May 2025 – Present.">
                  <input id="pe-exp-period" className="pe-input" value={exp.period} onChange={(e) => setExp({ ...exp, period: e.target.value })} />
                </Field>
                <Field label="Description" htmlFor="pe-exp-bullets" hint="Put each point on a new line.">
                  <textarea id="pe-exp-bullets" className="pe-input" rows={3} value={exp.bullets} onChange={(e) => setExp({ ...exp, bullets: e.target.value })} />
                </Field>
                <div className="pe-add-actions pe-add-actions--end">
                  <button type="button" className="btn-secondary" onClick={addExperience}>
                    <Plus size={14} /> Add experience
                  </button>
                </div>
              </fieldset>
              {formError && <p className="pe-error" role="alert">{formError}</p>}
              <ItemList
                empty="No experience added yet."
                items={experience.map((x) => ({ id: x.id, title: meta(x.role, x.company), badges: fromTathastu(x.sourceOrigin), lines: [x.period, ...x.bullets] }))}
                onRemove={(id) => setExperience(experience.filter((x) => x.id !== id))}
              />
            </>
          )}

          {tab === 'links' && (
            <>
              {(
                [
                  ['github', 'GitHub', 'https://github.com/username'],
                  ['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/username'],
                  ['leetcode', 'LeetCode', 'https://leetcode.com/u/username'],
                  ['portfolio', 'Website', 'https://yourname.com'],
                ] as const
              ).map(([key, label, example]) => (
                <Field key={key} label={label} htmlFor={`pe-link-${key}`} hint={`For example: ${example}`}>
                  <input
                    id={`pe-link-${key}`}
                    type="url"
                    className="pe-input"
                    value={socialLinks[key] || ''}
                    onChange={(e) => setSocialLinks({ ...socialLinks, [key]: e.target.value })}
                  />
                </Field>
              ))}
            </>
          )}
        </div>

        <div className="pe-footer">
          {saveError && <p className="pe-error pe-footer-error" role="alert">{saveError}</p>}
          <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};

function ItemList({ items, empty, onRemove }: { items: { id: string; title: string; badges?: React.ReactNode; lines: (string | undefined)[] }[]; empty: string; onRemove: (id: string) => void }) {
  if (items.length === 0) return <p className="pe-hint">{empty}</p>;
  return (
    <ul className="pe-items">
      {items.map((it) => (
        <li key={it.id} className="pe-item">
          <div>
            <div className="pe-item-title">
              {it.title}
              {it.badges}
            </div>
            {it.lines.filter((l) => l && l.trim()).map((l, i) => (
              <div key={i} className="pe-item-line">{l}</div>
            ))}
          </div>
          <button type="button" className="pe-remove" onClick={() => onRemove(it.id)} aria-label={`Remove ${it.title}`} title="Remove">
            <Trash2 size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}
