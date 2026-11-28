'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Check, ShieldCheck, Sparkles } from 'lucide-react';
import './signin.css';

type Props = {
  error: string;
  redirecting: boolean;
  ssoAvailable: boolean | null;
  onContinue: () => void;
  /** Shown only when a verified AI Tathastu sign-in must be linked to an older Collaborate account. */
  linkSlot?: React.ReactNode;
};

type Look = { bg: string; skin: string; hair: string; style: 'short' | 'long' | 'bun' | 'curly' | 'wave'; shirt: string };

/** Flat illustrated portrait. Purely decorative. */
function Face({ look, size = 64, id }: { look: Look; size?: number; id: string }) {
  const { bg, skin, hair, style, shirt } = look;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <clipPath id={`f-${id}`}>
        <circle cx="32" cy="32" r="32" />
      </clipPath>
      <circle cx="32" cy="32" r="32" fill={bg} />
      <g clipPath={`url(#f-${id})`}>
        {style === 'long' && <path d="M15 30c0-12 8-19 17-19s17 7 17 19v22H15z" fill={hair} />}
        <path d="M10 64c0-12 10-19 22-19s22 7 22 19z" fill={shirt} />
        <rect x="27" y="38" width="10" height="9" rx="4" fill={skin} />
        <ellipse cx="32" cy="29" rx="11" ry="12.5" fill={skin} />
        {style === 'short' && <path d="M20.5 27c0-9 5-14 11.5-14s12 4 11.5 13c-3-5-8-6-13-6-4 0-7 2-10 7z" fill={hair} />}
        {style === 'long' && <path d="M20 28c0-9 5-15 12-15s12 6 12 15c-5-1-10-5-12-9-2 4-7 8-12 9z" fill={hair} />}
        {style === 'bun' && (
          <>
            <circle cx="32" cy="12" r="6" fill={hair} />
            <path d="M20.5 28c0-9 5-14 11.5-14s11.5 5 11.5 14c-4-4-8-6-11.5-6s-7.5 2-11.5 6z" fill={hair} />
          </>
        )}
        {style === 'curly' && (
          <g fill={hair}>
            <circle cx="22" cy="21" r="5" /><circle cx="28" cy="16" r="5.5" /><circle cx="35" cy="15.5" r="5.5" />
            <circle cx="41" cy="20" r="5" /><circle cx="43" cy="26" r="3.5" /><circle cx="21" cy="26" r="3.5" />
          </g>
        )}
        {style === 'wave' && <path d="M20.5 26c1-8 6-12 12-12 7 0 11 5 11 11-4-1-6-5-7-7-3 4-9 7-16 8z" fill={hair} />}
        <circle cx="27.5" cy="30" r="1.4" fill="#2b2240" />
        <circle cx="36.5" cy="30" r="1.4" fill="#2b2240" />
        <path d="M28.5 35.5q3.5 3 7 0" stroke="#2b2240" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <circle cx="25" cy="34" r="2" fill="#ff8fa3" opacity=".45" />
        <circle cx="39" cy="34" r="2" fill="#ff8fa3" opacity=".45" />
      </g>
    </svg>
  );
}

const PEOPLE: { name: string; role: string; why: string; msg: string; look: Look }[] = [
  {
    name: 'Ananya Rao',
    role: 'LLM Apps · Bengaluru',
    why: 'Can help with your goal: RAG',
    msg: 'Hi! Happy to pair on your RAG demo this weekend?',
    look: { bg: '#e9ddff', skin: '#f1c7a5', hair: '#3a2a4f', style: 'long', shirt: '#8b6cff' },
  },
  {
    name: 'Kabir Shah',
    role: 'Backend · Pune',
    why: 'Complements your skills: APIs',
    msg: 'Saw your project. I can build the API side.',
    look: { bg: '#d6f5e3', skin: '#c98e64', hair: '#22202b', style: 'short', shirt: '#2fb67c' },
  },
  {
    name: 'Meera Iyer',
    role: 'Product Design · Chennai',
    why: '3 mutual connections',
    msg: 'Love the idea! Want me to sketch the UI?',
    look: { bg: '#ffe9b8', skin: '#ffd9bd', hair: '#b4572e', style: 'bun', shirt: '#f2a93b' },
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
      <ellipse cx="270" cy="286" rx="250" ry="12" fill="#e9dcf7" opacity=".7" />
      {/* plant */}
      <g className="ca-plant">
        <path d="M60 200c-20-30-10-60 6-70 2 26 4 46-6 70z" fill="#7fd6a4" />
        <path d="M66 205c10-34 36-52 52-50-12 22-28 40-52 50z" fill="#5fc28e" />
        <path d="M62 205c-26-16-40-40-36-56 18 10 32 28 36 56z" fill="#9be3b9" />
      </g>
      <path d="M40 205h50l-8 76H48z" fill="#ffb4a8" />
      {/* chair */}
      <rect x="108" y="96" width="16" height="112" rx="8" fill="#b8a6ff" />
      <rect x="108" y="200" width="104" height="14" rx="7" fill="#9e88ff" />
      <rect x="152" y="214" width="8" height="52" fill="#8a76e8" />
      <path d="M124 274h64" stroke="#8a76e8" strokeWidth="8" strokeLinecap="round" />
      {/* desk */}
      <rect x="236" y="168" width="270" height="12" rx="6" fill="#ffd27a" />
      <rect x="252" y="180" width="10" height="100" rx="4" fill="#f0bd5c" />
      <rect x="478" y="180" width="10" height="100" rx="4" fill="#f0bd5c" />
      {/* lamp */}
      <path d="M470 168v-58l-26-22" stroke="#7aa8ff" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M428 74l30 12-14 20z" fill="#7aa8ff" />
      <path className="ca-light" d="M437 96L380 168h80z" fill="#fff3b0" opacity=".45" />
      <rect x="456" y="162" width="28" height="7" rx="3" fill="#5f8de8" />
      {/* mug */}
      <rect x="418" y="146" width="20" height="22" rx="4" fill="#ff8fb1" />
      <path d="M438 152a6 6 0 010 12" stroke="#ff8fb1" strokeWidth="4" fill="none" />
      <path className="ca-steam" d="M424 140c-4-6 4-8 0-14M432 140c-4-6 4-8 0-14" stroke="#c7b8e8" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {/* legs */}
      <path d="M176 204h70" stroke="#3f4a8a" strokeWidth="26" strokeLinecap="round" />
      <path d="M246 206v66" stroke="#3f4a8a" strokeWidth="22" strokeLinecap="round" />
      <path d="M240 278h30" stroke="#2b2240" strokeWidth="12" strokeLinecap="round" />
      {/* torso & head (gently breathing) */}
      <g className="ca-body">
        <path d="M150 210c-4-40 4-80 30-92 24-10 44 6 46 34l2 58z" fill="#ff7aa2" />
        <rect x="186" y="92" width="16" height="22" rx="6" fill="#e9b48f" />
        <g className="ca-head">
          <circle cx="200" cy="76" r="26" fill="#e9b48f" />
          <path d="M172 76c-2-24 14-38 32-36 16 2 26 14 24 26-10-6-20-6-30-2-6 2-10 8-12 14-4 0-8 0-14-2z" fill="#2b2240" />
          <circle cx="216" cy="78" r="2.4" fill="#2b2240" className="ca-eye" />
          <path d="M214 90q6 3 10-1" stroke="#2b2240" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="210" cy="86" r="4" fill="#ff8fa3" opacity=".4" />
          {/* headphones */}
          <path d="M176 64c4-22 40-28 50-6" stroke="#7c5cff" strokeWidth="5" fill="none" strokeLinecap="round" />
          <rect x="170" y="64" width="14" height="20" rx="7" fill="#7c5cff" />
        </g>
      </g>
      {/* arm typing */}
      <g className="ca-arm">
        <path d="M196 132l34 30h56" stroke="#ff7aa2" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <circle cx="292" cy="162" r="8" fill="#e9b48f" />
      </g>
      {/* laptop */}
      <path className="ca-glow" d="M392 104L240 70v90l152 4z" fill="url(#ca-glow)" />
      <rect x="282" y="162" width="118" height="7" rx="3" fill="#cfc6e6" />
      <path d="M392 166l20-72a4 4 0 017 1l-19 71z" fill="#3a3560" />
      <circle cx="405" cy="130" r="3" fill="#b8a6ff" />
      <defs>
        <linearGradient id="ca-glow" x1="1" x2="0">
          <stop offset="0" stopColor="#c9b8ff" stopOpacity=".55" />
          <stop offset="1" stopColor="#c9b8ff" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function Showcase() {
  return (
    <section className="ca-show" aria-hidden="true">
      <div className="ca-sun" />
      <div className="ca-cloud ca-c1" />
      <div className="ca-cloud ca-c2" />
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
            {PEOPLE.map((p, i) => (
              <Face key={p.name} look={p.look} size={36} id={`s${i}`} />
            ))}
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
