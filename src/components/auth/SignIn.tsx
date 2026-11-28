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
    look: { bg: '#e6e4f2', skin: '#e8b996', hair: '#2e2420', style: 'long', shirt: '#5a5fc4' },
  },
  {
    name: 'Kabir Shah',
    role: 'Backend · Pune',
    why: 'Complements your skills: APIs',
    msg: 'Saw your project. I can build the API side.',
    look: { bg: '#e1ece5', skin: '#b97a55', hair: '#22202b', style: 'short', shirt: '#3f7d5c' },
  },
  {
    name: 'Meera Iyer',
    role: 'Product Design · Chennai',
    why: '3 mutual connections',
    msg: 'Love the idea! Want me to sketch the UI?',
    look: { bg: '#f2e9da', skin: '#f0cdb0', hair: '#7a3f22', style: 'bun', shirt: '#c47a45' },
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
        <path d="M170 118c6-8 22-10 30-4" stroke="#335c60" strokeWidth="7" strokeLinecap="round" fill="none" />
        <path d="M188 96h14v22c-4 3-10 3-14 0z" fill="#b97a55" />
        <g className="ca-head">
          <path d="M180 78c0-15 10-26 24-26 13 0 22 10 22 24 0 6-1 10-3 13l4 6-5 2c0 8-6 12-14 12-14 0-28-12-28-31z" fill="#c68863" />
          <path d="M176 80c-4-22 10-36 28-36 14 0 24 8 24 20-6-2-14-2-20 2-4 3-6 8-8 14l-6 4c-6-2-12-2-18-4z" fill="#2a211c" />
          <ellipse cx="195" cy="84" rx="4" ry="6" fill="#b97a55" />
          <path className="ca-eye" d="M213 77h5" stroke="#2a211c" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M210 70l8-1" stroke="#2a211c" strokeWidth="2" strokeLinecap="round" />
          <path d="M214 97q5 1 8-2" stroke="#7a4a35" strokeWidth="1.8" fill="none" strokeLinecap="round" />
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
      <rect x="276" y="160" width="112" height="6" rx="2" fill="#a9adb8" />
      <path d="M386 165l18-68a3 3 0 016 1l-17 67z" fill="#5b606d" />

      {/* arm, typing */}
      <g className="ca-arm">
        <path d="M194 132c10 14 24 24 38 26l52 0" stroke="#3f6f73" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M284 158h10" stroke="#c68863" strokeWidth="11" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function Showcase() {
  return (
    <section className="ca-show" aria-hidden="true">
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
