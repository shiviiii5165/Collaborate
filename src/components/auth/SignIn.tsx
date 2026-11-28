'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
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

/** Hand-drawn style SVG portrait. Purely decorative. */
function Face({ look, size = 64 }: { look: Look; size?: number }) {
  const { bg, skin, hair, style, shirt } = look;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill={bg} />
      <clipPath id={`c-${bg.slice(1)}-${style}`}>
        <circle cx="32" cy="32" r="32" />
      </clipPath>
      <g clipPath={`url(#c-${bg.slice(1)}-${style})`}>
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

const PEOPLE: { look: Look; skill: string; x: number; y: number; tone: string }[] = [
  { look: { bg: '#e9ddff', skin: '#f1c7a5', hair: '#3a2a4f', style: 'long', shirt: '#8b6cff' }, skill: 'ML Research', x: 18, y: 16, tone: 'purple' },
  { look: { bg: '#d6f5e3', skin: '#c98e64', hair: '#22202b', style: 'short', shirt: '#2fb67c' }, skill: 'Backend', x: 70, y: 10, tone: 'green' },
  { look: { bg: '#ffe9b8', skin: '#ffd9bd', hair: '#b4572e', style: 'bun', shirt: '#f2a93b' }, skill: 'Product Design', x: 80, y: 46, tone: 'yellow' },
  { look: { bg: '#ffd9df', skin: '#8d5a3b', hair: '#1d1820', style: 'curly', shirt: '#ff6b81' }, skill: 'Computer Vision', x: 62, y: 80, tone: 'red' },
  { look: { bg: '#d8ecff', skin: '#e9b48f', hair: '#4a3020', style: 'wave', shirt: '#4c9bff' }, skill: 'LLM Apps', x: 14, y: 72, tone: 'blue' },
  { look: { bg: '#ffdcf1', skin: '#f6cfb0', hair: '#5b2a5e', style: 'long', shirt: '#ec5fb4' }, skill: 'Data Science', x: 40, y: 44, tone: 'pink' },
];

const LINKS: [number, number][] = [[0, 5], [5, 1], [5, 2], [5, 3], [5, 4], [0, 1], [2, 3], [4, 0]];

const QUOTES = [
  { text: 'Alone we can do so little; together we can do so much.', by: 'Helen Keller' },
  { text: 'Coming together is a beginning, staying together is progress, working together is success.', by: 'Henry Ford' },
  { text: 'If you want to go fast, go alone. If you want to go far, go together.', by: 'African proverb' },
];

function Showcase() {
  const [q, setQ] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setQ((n) => (n + 1) % QUOTES.length), 6000);
    return () => clearInterval(t);
  }, []);

  return (
    <section className="ca-show" aria-hidden="true">
      <div className="ca-blob ca-b1" />
      <div className="ca-blob ca-b2" />
      <div className="ca-blob ca-b3" />

      <div className="ca-net">
        <svg className="ca-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
          {LINKS.map(([a, b], i) => (
            <line
              key={i}
              x1={PEOPLE[a].x} y1={PEOPLE[a].y} x2={PEOPLE[b].x} y2={PEOPLE[b].y}
              style={{ animationDelay: `${i * 0.35}s` }}
            />
          ))}
        </svg>
        {PEOPLE.map((p, i) => (
          <div
            key={p.skill}
            className={`ca-node ca-t-${p.tone}${i === 5 ? ' ca-hub' : ''}`}
            style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${i * 0.12}s, ${i * 0.7}s` }}
          >
            <span className="ca-ring"><Face look={p.look} size={i === 5 ? 84 : 62} /></span>
            <span className="ca-chip">{p.skill}</span>
          </div>
        ))}
        <div className="ca-match">
          <Sparkles size={14} />
          <span>Matched on shared goals</span>
        </div>
      </div>

      <figure className="ca-quote" key={q}>
        <blockquote>&ldquo;{QUOTES[q].text}&rdquo;</blockquote>
        <figcaption>{QUOTES[q].by}</figcaption>
      </figure>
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
            {PEOPLE.slice(0, 5).map((p) => (
              <Face key={p.skill} look={p.look} size={36} />
            ))}
          </div>
          <h1>
            Great work begins with the <em>right people.</em>
          </h1>
          <p>Find teammates, mentors and co-founders who fit what you&apos;re building.</p>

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
