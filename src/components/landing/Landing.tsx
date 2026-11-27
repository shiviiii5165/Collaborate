'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Compass,
  Handshake,
  MessageCircle,
  Newspaper,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
} from 'lucide-react';
import './landing.css';

type Props = {
  /** Opens the sign-in screen. */
  onSignIn: () => void;
};

const ROLES = [
  'ML engineers',
  'Product designers',
  'Researchers',
  'Founders',
  'Students',
  'Data scientists',
  'Writers',
  'Full-stack developers',
  'Mentors',
  'Open-source maintainers',
];

const FEATURES = [
  {
    icon: Compass,
    tone: 'violet',
    title: 'Find the right people',
    body: 'Search by skill, interest or what someone is building. Every suggestion tells you why it was made — shared skills, the same goals, the same city.',
  },
  {
    icon: Handshake,
    tone: 'coral',
    title: 'Connect with a note',
    body: 'Every request carries a short introduction, so people know why you are reaching out before they say yes.',
  },
  {
    icon: MessageCircle,
    tone: 'teal',
    title: 'Talk without the noise',
    body: 'Messages open only between people who have connected. No cold spam in your inbox, ever.',
  },
  {
    icon: Newspaper,
    tone: 'sun',
    title: 'Show what you are working on',
    body: 'Post progress, ask for help, share a win. Your work is the best introduction you have.',
  },
];

const QUOTES = [
  { text: 'Alone we can do so little; together we can do so much.', by: 'Helen Keller' },
  { text: 'If you want to go fast, go alone. If you want to go far, go together.', by: 'African proverb' },
  { text: 'Talent wins games, but teamwork and intelligence win championships.', by: 'Michael Jordan' },
  { text: 'Coming together is a beginning, staying together is progress, and working together is success.', by: 'Henry Ford' },
];

const PEOPLE = [
  { id: 'a', initials: 'AK', name: 'Ananya', role: 'Voice AI', x: 18, y: 22, color: '#7C5CFF' },
  { id: 'b', initials: 'KS', name: 'Kabir', role: 'Backend', x: 74, y: 14, color: '#FF6B5B' },
  { id: 'c', initials: 'MR', name: 'Meera', role: 'Design', x: 84, y: 58, color: '#14B8A6' },
  { id: 'd', initials: 'RV', name: 'Rohan', role: 'Research', x: 46, y: 50, color: '#F5A524' },
  { id: 'e', initials: 'ZF', name: 'Zoya', role: 'Founder', x: 14, y: 72, color: '#EC4899' },
  { id: 'f', initials: 'DT', name: 'Dev', role: 'Student', x: 58, y: 86, color: '#3B82F6' },
];

const LINKS: Array<[string, string]> = [
  ['a', 'd'],
  ['d', 'b'],
  ['d', 'c'],
  ['a', 'e'],
  ['e', 'f'],
  ['f', 'c'],
];

/** Adds `is-in` to elements marked `data-reveal` as they scroll into view. */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const targets = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (!('IntersectionObserver' in window)) {
      targets.forEach((t) => t.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.18, rootMargin: '0px 0px -40px 0px' }
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [root]);
}

function NetworkScene() {
  const byId = Object.fromEntries(PEOPLE.map((p) => [p.id, p]));
  return (
    <div className="lp-scene" aria-hidden="true">
      <div className="lp-blob lp-blob-1" />
      <div className="lp-blob lp-blob-2" />
      <div className="lp-blob lp-blob-3" />

      <svg className="lp-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
        {LINKS.map(([from, to], i) => {
          const a = byId[from];
          const b = byId[to];
          return (
            <line
              key={`${from}-${to}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              pathLength={1}
              className="lp-line"
              style={{ animationDelay: `${0.5 + i * 0.35}s` }}
            />
          );
        })}
      </svg>

      {PEOPLE.map((p, i) => (
        <div
          key={p.id}
          className="lp-person"
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            animationDelay: `${0.15 + i * 0.12}s, ${i * 0.7}s`,
          }}
        >
          <span className="lp-avatar" style={{ background: p.color }}>
            {p.initials}
          </span>
          <span className="lp-person-label">
            <strong>{p.name}</strong>
            <em>{p.role}</em>
          </span>
        </div>
      ))}

      <div className="lp-float lp-match">
        <span className="lp-match-dot" />
        <div>
          <strong>Ananya &amp; Rohan</strong>
          <span>Both working on Hindi speech models</span>
        </div>
      </div>

      <div className="lp-float lp-chat">
        <span className="lp-chat-name">Kabir</span>
        Free to pair on the API this Saturday?
        <span className="lp-typing">
          <i />
          <i />
          <i />
        </span>
      </div>

      <div className="lp-float lp-badge">
        <BadgeCheck size={15} /> Verified profile
      </div>
    </div>
  );
}

export function Landing({ onSignIn }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  useReveal(rootRef);

  useEffect(() => {
    const t = setInterval(() => setQuote((q) => (q + 1) % QUOTES.length), 6000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onScroll = () => setScrolled(el.scrollTop > 12);
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="lp" ref={rootRef}>
      <a className="lp-skip" href="#lp-main">
        Skip to content
      </a>

      <header className={`lp-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="lp-wrap lp-nav-inner">
          <a href="#top" className="lp-logo" aria-label="Collaborate home">
            Collaborate<span>.</span>
          </a>
          <nav className="lp-nav-links" aria-label="Page sections">
            <a href="#what">What you can do</a>
            <a href="#how">How it works</a>
            <a href="#trust">Safety</a>
          </nav>
          <button type="button" className="lp-btn lp-btn-dark lp-btn-sm" onClick={onSignIn}>
            Sign in
          </button>
        </div>
      </header>

      <main id="lp-main">
        {/* Hero */}
        <section id="top" className="lp-hero">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-copy">
              <p className="lp-eyebrow lp-rise" style={{ animationDelay: '0.05s' }}>
                <Sparkles size={14} /> Part of the AI Tathastu family
              </p>
              <h1 className="lp-h1 lp-rise" style={{ animationDelay: '0.15s' }}>
                Great work begins with the <em className="lp-scribble">right people.</em>
              </h1>
              <p className="lp-lead lp-rise" style={{ animationDelay: '0.3s' }}>
                Collaborate is where builders, researchers, designers and students find each other — and start
                making things together.
              </p>
              <div className="lp-cta-row lp-rise" style={{ animationDelay: '0.45s' }}>
                <button type="button" className="lp-btn lp-btn-primary" onClick={onSignIn}>
                  Get started <ArrowRight size={18} />
                </button>
                <a href="#what" className="lp-link">
                  See what you can do
                </a>
              </div>
              <p className="lp-small lp-rise" style={{ animationDelay: '0.6s' }}>
                Free to join. One sign-in with your AI Tathastu account.
              </p>
            </div>
            <NetworkScene />
          </div>
        </section>

        {/* Roles marquee */}
        <section className="lp-marquee" aria-label="Who is on Collaborate">
          <div className="lp-marquee-track">
            {[...ROLES, ...ROLES].map((r, i) => (
              <span key={i} className="lp-marquee-item" aria-hidden={i >= ROLES.length}>
                {r}
                <i />
              </span>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="what" className="lp-section">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal>
              <p className="lp-kicker">What you can do</p>
              <h2 className="lp-h2">Less scrolling. More building together.</h2>
              <p className="lp-sub">
                Collaborate does a few things, and does them well. Everything here exists to help you meet someone
                worth working with.
              </p>
            </div>
            <div className="lp-features">
              {FEATURES.map((f, i) => (
                <article
                  key={f.title}
                  className={`lp-card lp-tone-${f.tone}`}
                  data-reveal
                  style={{ transitionDelay: `${i * 90}ms` }}
                >
                  <span className="lp-card-icon">
                    <f.icon size={22} />
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Quote */}
        <section className="lp-quote-band" aria-label="On working together">
          <div className="lp-wrap">
            <figure className="lp-quote" data-reveal>
              <span className="lp-quote-mark" aria-hidden="true">
                &ldquo;
              </span>
              <div className="lp-quote-stage" aria-live="polite">
                {QUOTES.map((q, i) => (
                  <div key={q.by} className={`lp-quote-item ${i === quote ? 'is-active' : ''}`} aria-hidden={i !== quote}>
                    <blockquote>{q.text}</blockquote>
                    <figcaption>— {q.by}</figcaption>
                  </div>
                ))}
              </div>
              <div className="lp-dots" role="tablist" aria-label="Choose a quote">
                {QUOTES.map((q, i) => (
                  <button
                    key={q.by}
                    type="button"
                    role="tab"
                    aria-selected={i === quote}
                    aria-label={`Quote by ${q.by}`}
                    className={i === quote ? 'is-active' : ''}
                    onClick={() => setQuote(i)}
                  />
                ))}
              </div>
            </figure>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="lp-section">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal>
              <p className="lp-kicker">How it works</p>
              <h2 className="lp-h2">Three steps. About a minute.</h2>
            </div>
            <ol className="lp-steps">
              {[
                {
                  t: 'Sign in with AI Tathastu',
                  b: 'One account across AI Tathastu, Avsar and Collaborate. New here? It takes a few seconds to create.',
                },
                {
                  t: 'Your profile is ready',
                  b: 'Your skills and interests come across from AI Tathastu. Add anything else you want people to know.',
                },
                {
                  t: 'Meet your people',
                  b: 'See who fits what you are working on, send a note, and start talking.',
                },
              ].map((s, i) => (
                <li key={s.t} className="lp-step" data-reveal style={{ transitionDelay: `${i * 120}ms` }}>
                  <span className="lp-step-num">{i + 1}</span>
                  <h3>{s.t}</h3>
                  <p>{s.b}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Trust */}
        <section id="trust" className="lp-trust">
          <div className="lp-wrap lp-trust-grid">
            <div data-reveal>
              <p className="lp-kicker">Safety</p>
              <h2 className="lp-h2">A network you can trust.</h2>
              <p className="lp-sub">
                People come here to do real work. We keep it that way.
              </p>
            </div>
            <ul className="lp-trust-list">
              {[
                { icon: BadgeCheck, t: 'Verified profiles', b: 'A badge means we have checked the person is who they say they are.' },
                { icon: ShieldCheck, t: 'Students are protected', b: 'Under-18 accounts are private by default and shielded from unsolicited adult contact.' },
                { icon: UserRoundCheck, t: 'You decide who reaches you', b: 'Nobody can message you until you accept their request.' },
              ].map((x, i) => (
                <li key={x.t} data-reveal style={{ transitionDelay: `${i * 100}ms` }}>
                  <span className="lp-trust-icon">
                    <x.icon size={20} />
                  </span>
                  <div>
                    <strong>{x.t}</strong>
                    <p>{x.b}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Final CTA */}
        <section className="lp-final">
          <div className="lp-wrap">
            <div className="lp-final-card" data-reveal>
              <h2>Your next teammate is already here.</h2>
              <p>Sign in and see who you could be building with this week.</p>
              <button type="button" className="lp-btn lp-btn-light" onClick={onSignIn}>
                Continue with AI Tathastu <ArrowRight size={18} />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <span className="lp-logo lp-logo-sm">
            Collaborate<span>.</span>
          </span>
          <nav aria-label="AI Tathastu apps">
            <a href="https://www.aitathastu.com" target="_blank" rel="noopener noreferrer">
              AI Tathastu
            </a>
            <a href="https://avsar.aitathastu.com" target="_blank" rel="noopener noreferrer">
              Avsar
            </a>
          </nav>
          <span className="lp-footer-note">© {new Date().getFullYear()} AI Tathastu</span>
        </div>
      </footer>
    </div>
  );
}
