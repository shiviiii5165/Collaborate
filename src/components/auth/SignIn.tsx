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

/** Student at a desk working on a laptop. */
function DeskScene() {
  return (
    <svg className="ca-scene" viewBox="0 0 520 300" aria-hidden="true">
      <path d="M0 286h520" stroke="#e4ded3" strokeWidth="2" />
      {/* plant */}
      <g className="ca-plant">
        <path d="M64 206c-16-28-12-58 2-70 4 24 6 46-2 70z" fill="#6f9a72" />
        <path d="M68 208c8-30 30-48 46-48-10 22-24 38-46 48z" fill="#5c8a61" />
        <path d="M62 208c-22-14-36-36-34-52 16 10 30 28 34 52z" fill="#82ac84" />
      </g>
      <path d="M44 206h44l-6 78H50z" fill="#c9805f" />
      <path d="M44 206h44v8H44z" fill="#b56f50" />

      {/* chair */}
      <rect x="116" y="108" width="14" height="104" rx="7" fill="#3b3f4c" />
      <rect x="116" y="198" width="100" height="12" rx="6" fill="#3b3f4c" />
      <rect x="160" y="210" width="7" height="58" fill="#4a4f5e" />
      <path d="M130 278l33-10 33 10" stroke="#4a4f5e" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />

      {/* legs (jeans) */}
      <path d="M170 196h80" stroke="#33415c" strokeWidth="26" strokeLinecap="round" />
      <path d="M252 200l-2 72" stroke="#33415c" strokeWidth="21" strokeLinecap="round" />
      <path d="M241 280h30a6 6 0 000-12h-26z" fill="#e8e4dc" />
      <path d="M240 281h33" stroke="#9b958a" strokeWidth="3" strokeLinecap="round" />

      {/* torso + head, one figure */}
      <g className="ca-body">
        <path d="M146 206c-6-34-2-70 20-86 10-7 28-8 38-2 14 8 20 26 20 48l2 40z" fill="#3f6f73" />
        {/* hood folded behind the neck */}
        <path d="M160 126c-4-14 6-24 20-24 6 0 10 2 12 6-10 2-20 8-32 18z" fill="#335c60" />
        {/* sleeve seam + pocket */}
        <path d="M168 176h40" stroke="#335c60" strokeWidth="2" strokeLinecap="round" />
        <path d="M188 96h14v22c-4 3-10 3-14 0z" fill="#b97a55" />
        {/* drawstrings */}
        <path d="M204 120v16M210 120v13" stroke="#e8e4dc" strokeWidth="2" strokeLinecap="round" />
        <g className="ca-head">
          <path d="M180 78c0-15 10-26 24-26 13 0 22 10 22 24 0 6-1 10-3 13l4 6-5 2c0 8-6 12-14 12-14 0-28-12-28-31z" fill="#c68863" />
          {/* jaw shading */}
          <path d="M186 96c6 8 14 13 22 14-8 2-18-2-24-10z" fill="#b97a55" />
          {/* hair with volume */}
          <path d="M174 82c-6-24 8-42 30-42 16 0 28 10 26 24-6-4-14-4-20 0-5 3-8 9-9 15l-7 4c-7-1-13-1-20-1z" fill="#2a211c" />
          <path d="M196 46c10-4 22-2 28 6" stroke="#4a3a30" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <ellipse cx="195" cy="84" rx="4.5" ry="6.5" fill="#b97a55" />
          <path d="M194 81q2 3 0 6" stroke="#8c5a3e" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          {/* eyebrow, eye, nose, mouth */}
          <path d="M209 68q5-2 10 0" stroke="#2a211c" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <g className="ca-eye">
            <ellipse cx="215" cy="77" rx="2.6" ry="2.8" fill="#fff" />
            <circle cx="216" cy="77.4" r="1.7" fill="#2a211c" />
          </g>
          <path d="M224 79l4 9-4 1" stroke="#8c5a3e" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M215 97q5 2 9-1" stroke="#7a4a35" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          {/* glasses */}
          <circle cx="215" cy="77" r="6.5" fill="#ffffff" fillOpacity=".18" stroke="#1d2030" strokeWidth="1.8" />
          <path d="M208.5 76l-10 2" stroke="#1d2030" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      </g>

      {/* desk */}
      <rect x="236" y="166" width="270" height="10" rx="2" fill="#c9a27c" />
      <rect x="236" y="176" width="270" height="4" fill="#b28c67" />
      <rect x="296" y="180" width="8" height="104" fill="#a88360" />
      <rect x="484" y="180" width="8" height="104" fill="#a88360" />

      {/* lamp */}
      <path d="M470 166v-56l-24-20" stroke="#2f3441" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M430 78l28 10-12 18z" fill="#2f3441" />
      <path className="ca-light" d="M440 98L392 166h76z" fill="#fff4cf" />
      <rect x="458" y="161" width="26" height="6" rx="2" fill="#2f3441" />

      {/* mug */}
      <rect x="420" y="144" width="18" height="22" rx="3" fill="#f4f1ea" stroke="#d8d1c4" />
      <path d="M438 150a6 6 0 010 12" stroke="#d8d1c4" strokeWidth="3" fill="none" />
      <path className="ca-steam" d="M425 138c-4-6 4-8 0-14M433 138c-4-6 4-8 0-14" stroke="#cfc8bb" strokeWidth="2" fill="none" strokeLinecap="round" />

      {/* laptop */}
      <g className="ca-laptop">
        {/* lid, turned toward us so the screen is visible */}
        <path d="M318 162l12-74a4 4 0 014-3h66a3 3 0 013 4l-14 73z" fill="#2f3441" />
        <path d="M325 156l10-63h60l-12 63z" fill="#ffffff" />
        {/* tiny Collaborate UI on screen */}
        <path d="M336 99h52l-1 6h-52z" fill="#4f46e5" />
        <circle cx="339" cy="116" r="4.5" fill="#c0aede" />
        <path d="M346 114h20M346 119h13" stroke="#c9ccd6" strokeWidth="2.4" strokeLinecap="round" />
        <path className="ca-scr-btn" d="M370 112h12l-1 7h-12z" fill="#4f46e5" />
        <circle cx="336" cy="133" r="4.5" fill="#ffd5dc" />
        <path d="M343 131h20M343 136h13" stroke="#c9ccd6" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M367 129h12l-1 7h-12z" fill="#e9e5ff" />
        <circle cx="333" cy="149" r="4" fill="#b6e3f4" />
        <path d="M340 147h18" stroke="#c9ccd6" strokeWidth="2.4" strokeLinecap="round" />
        {/* base + keyboard */}
        <path d="M272 160h120l6 6H266z" fill="#c4c8d2" />
        <path d="M266 166h132v3H266z" fill="#9ea3b0" />
      </g>

      {/* arm, typing */}
      <g className="ca-arm">
        <path d="M194 132c10 14 24 24 38 26l52 0" stroke="#3f6f73" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M278 157h4" stroke="#335c60" strokeWidth="15" strokeLinecap="round" />
        <path d="M284 156h12" stroke="#c68863" strokeWidth="10" strokeLinecap="round" />
        <path d="M296 153l4 1M297 157l4 0" stroke="#b97a55" strokeWidth="1.6" strokeLinecap="round" />
      </g>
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
