'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Check, ShieldCheck, Sparkles } from 'lucide-react';
import { createAvatar } from '@dicebear/core';
import { notionists } from '@dicebear/collection';
import './signin.css';

type Props = {
  error: string;
  redirecting: boolean;
  ssoAvailable: boolean | null;
  onContinue: () => void;
  /** Shown only when a verified AI Tathastu sign-in must be linked to an older Collaborate account. */
  linkSlot?: React.ReactNode;
};

type Look = { seed: string; bg: string };

const avatarCache = new Map<string, string>();
function avatarUri({ seed, bg }: Look) {
  const key = seed + bg;
  let uri = avatarCache.get(key);
  if (!uri) {
    uri = createAvatar(notionists, { seed, backgroundColor: [bg] }).toDataUri();
    avatarCache.set(key, uri);
  }
  return uri;
}

/** Hand-drawn illustrated avatar (DiceBear Notionists, generated locally). Decorative. */
function Face({ look, size = 64 }: { look: Look; size?: number; id?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="ca-av" src={avatarUri(look)} width={size} height={size} alt="" aria-hidden="true" />;
}

const CROWD: Look[] = [
  { seed: 'Ananya', bg: 'c0aede' },
  { seed: 'Riya', bg: 'ffd5dc' },
  { seed: 'Leela', bg: 'b6e3f4' },
  { seed: 'Zoya', bg: 'ffdfbf' },
  { seed: 'Arjun', bg: 'd1f4d9' },
];

const PEOPLE: { name: string; role: string; why: string; msg: string; look: Look }[] = [
  {
    name: 'Ananya Rao',
    role: 'LLM Apps · Bengaluru',
    why: 'Can help with your goal: RAG',
    msg: 'Hi! Happy to pair on your RAG demo this weekend?',
    look: CROWD[0],
  },
  {
    name: 'Kabir Shah',
    role: 'Backend · Pune',
    why: 'Complements your skills: APIs',
    msg: 'Saw your project. I can build the API side.',
    look: CROWD[1],
  },
  {
    name: 'Meera Iyer',
    role: 'Product Design · Chennai',
    why: '3 mutual connections',
    msg: 'Love the idea! Want me to sketch the UI?',
    look: CROWD[2],
  },
];

/* Phases of one story: 0 browse, 1 cursor on Connect, 2 request sent, 3 accepted, 4 typing, 5 message. */
const PHASE_MS = [900, 1100, 1300, 1500, 1100, 2600];

function useStory() {
  const [s, setS] = useState({ who: 0, phase: 0 });
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setS({ who: 0, phase: 5 });
      return;
    }
    const t = setTimeout(() => {
      setS(({ who, phase }) =>
        phase === PHASE_MS.length - 1 ? { who: (who + 1) % PEOPLE.length, phase: 0 } : { who, phase: phase + 1 },
      );
    }, PHASE_MS[s.phase]);
    return () => clearTimeout(t);
  }, [s]);
  return s;
}

function AppWindow() {
  const { who, phase } = useStory();
  const p = PEOPLE[who];
  return (
    <div className="ca-win">
      <div className="ca-win-bar">
        <i /><i /><i />
        <span>collaborate.aitathastu.com</span>
      </div>
      <div className="ca-win-body">
        <div className="ca-win-head">
          <Sparkles size={13} /> People you may know
        </div>
        {PEOPLE.map((x, i) => {
          const active = i === who;
          const sent = active && phase >= 2;
          return (
            <div key={x.name} className={`ca-row${active ? ' is-active' : ''}`}>
              <Face look={x.look} size={38} id={`w${i}`} />
              <div className="ca-row-txt">
                <b>{x.name}</b>
                <small>{x.why}</small>
              </div>
              <span className={`ca-cta${sent ? ' is-sent' : ''}${active && phase === 1 ? ' is-press' : ''}`}>
                {sent ? (<><Check size={12} /> Sent</>) : 'Connect'}
              </span>
            </div>
          );
        })}
        <svg
          className={`ca-cursor${phase >= 1 && phase <= 2 ? ' is-on' : ''}`}
          style={{ ['--row' as string]: who }}
          width="20" height="20" viewBox="0 0 24 24"
        >
          <path d="M4 2l16 9-7 2-3 7z" fill="#1f1a3d" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </div>

      <div className={`ca-toast${phase >= 3 ? ' is-on' : ''}`} key={`t${who}`}>
        <Face look={p.look} size={30} id={`t${who}`} />
        <div>
          <b>{p.name.split(' ')[0]} accepted</b>
          <small>You can message now</small>
        </div>
      </div>

      <div className={`ca-bubble${phase >= 4 ? ' is-on' : ''}`} key={`b${who}`}>
        {phase === 4 ? (
          <span className="ca-dots"><i /><i /><i /></span>
        ) : (
          p.msg
        )}
      </div>
    </div>
  );
}

const INK = '#1d2030';
const STUDENT: Look = { seed: 'Arjun', bg: 'transparent' };

/** Student behind a desk, typing on an open laptop. Sketch style to match the avatars. */
function DeskScene() {
  const ln = { stroke: INK, strokeWidth: 2.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <svg className="ca-scene" viewBox="0 0 520 300" aria-hidden="true">
      {/* wall shelf + frame */}
      <path d="M392 64h96" {...ln} strokeWidth={3} />
      <rect x="400" y="38" width="12" height="26" fill="#ff9fb2" {...ln} />
      <rect x="414" y="32" width="12" height="32" fill="#b9ecd0" {...ln} />
      <rect x="428" y="42" width="12" height="22" fill="#c9c1ff" {...ln} />
      <path d="M452 64c0-14 6-22 14-22s14 8 14 22z" fill="#ffd66b" {...ln} />

      {/* chair back */}
      <rect x="176" y="40" width="168" height="160" rx="32" fill="#7c6fe0" {...ln} />

      {/* the student (illustrated avatar) */}
      <clipPath id="ca-cut">
        <rect x="0" y="-20" width="520" height="216" />
      </clipPath>
      <g className="ca-student" clipPath="url(#ca-cut)">
        <image href={avatarUri(STUDENT)} x="145" y="-6" width="230" height="230" />
      </g>

      {/* desk */}
      <rect x="40" y="194" width="440" height="16" rx="4" fill="#f6dcb4" {...ln} />
      <path d="M70 210v78M450 210v78" {...ln} strokeWidth={3} />
      <path d="M20 289h480" {...ln} strokeWidth={2} />

      {/* laptop (back of the lid faces us) */}
      <g className="ca-laptop">
        <path d="M196 146h128a8 8 0 018 8v38H188v-38a8 8 0 018-8z" fill="#eef0f5" {...ln} />
        <circle cx="260" cy="170" r="13" fill="#fff" {...ln} />
        <text x="260" y="176"textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontWeight="800" fontSize="16" fill="#4f46e5">C</text>
        <path d="M168 192h184l-6 6H174z" fill="#d5d9e3" {...ln} />
      </g>

      {/* hands typing */}
      <ellipse className="ca-hand-l" cx="180" cy="190" rx="11" ry="7" fill="#f2c9a8" {...ln} />
      <ellipse className="ca-hand-r" cx="340" cy="190" rx="11" ry="7" fill="#f2c9a8" {...ln} />

      {/* mug */}
      <path d="M100 160h26v28a6 6 0 01-6 6h-14a6 6 0 01-6-6z" fill="#ff9fb2" {...ln} />
      <path d="M126 168a7 7 0 010 14" fill="none" {...ln} />
      <path className="ca-steam" d="M108 152c-4-6 4-8 0-14M118 152c-4-6 4-8 0-14" fill="none" {...ln} strokeWidth={2} stroke="#9a97b0" />

      {/* notebook + pencil */}
      <path d="M380 186l50-8 6 14-50 4z" fill="#b9ecd0" {...ln} />
      <path d="M392 176l40-14" {...ln} strokeWidth={4} stroke="#ffd66b" />

      {/* plant */}
      <g className="ca-plant">
        <path d="M454 150c-10-18-6-36 6-44 4 16 4 30-6 44z" fill="#6fcf97" {...ln} />
        <path d="M458 152c6-18 20-28 30-26-6 14-16 22-30 26z" fill="#9be3b9" {...ln} />
        <path d="M452 152c-14-6-24-18-24-30 12 4 20 16 24 30z" fill="#9be3b9" {...ln} />
      </g>
      <path d="M440 152h34l-4 42h-26z" fill="#ff9f7a" {...ln} />
    </svg>
  );
}

function Showcase() {
  return (
    <section className="ca-show" aria-hidden="true">
      <span className="ca-shape ca-s1" />
      <span className="ca-shape ca-s2" />
      <span className="ca-shape ca-s3" />
      <span className="ca-dotgrid" />
      <div className="ca-skill">
        <small>Why you match</small>
        <div className="ca-tags">
          <span className="t-v">RAG ✓ verified</span>
          <span className="t-g">LangChain</span>
          <span className="t-y">Same goal</span>
        </div>
      </div>
      <div className="ca-stage">
        <AppWindow />
        <DeskScene />
      </div>
      <p className="ca-quote">&ldquo;Alone we can do so little; together we can do so much.&rdquo; <span>Helen Keller</span></p>
    </section>
  );
}

/** The only way into Collaborate: AI Tathastu sign-in (it also creates the account for new users). */
export function SignIn({ error, redirecting, ssoAvailable, onContinue, linkSlot }: Props) {
  return (
    <div className="ca-auth">
      <Showcase />

      <section className="ca-side">
        <main className="ca-card">
          <div className="ca-logo">
            Collaborate<span>.</span>
          </div>
          <div className="ca-faces" aria-hidden="true">
            {CROWD.map((l) => (
              <Face key={l.seed} look={l} size={44} />
            ))}
            <span className="ca-faces-txt">Builders, mentors<br />and co-founders</span>
          </div>
          <h1>
            Great work begins with the <em>right people.</em>
          </h1>

          {error && (
            <div className="ca-error" role="alert" aria-live="assertive">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {linkSlot}

          <button
            type="button"
            className="ca-btn"
            onClick={onContinue}
            disabled={redirecting}
            aria-busy={redirecting}
            aria-describedby={ssoAvailable === false ? 'sso-unavailable-hint' : undefined}
          >
            {redirecting ? 'Taking you to AI Tathastu…' : 'Continue with AI Tathastu'}
            {!redirecting && <ArrowRight size={18} aria-hidden="true" />}
          </button>
          {ssoAvailable === false && (
            <p id="sso-unavailable-hint" className="ca-hint">
              AI Tathastu sign-in is not enabled on this environment yet.
            </p>
          )}

          <p className="ca-new">
            New here? Same button. You&apos;ll make a free AI Tathastu account and come right back.
          </p>

          <div className="ca-foot">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>One account for AI Tathastu, Avsar and Collaborate</span>
          </div>
        </main>
      </section>
    </div>
  );
}
