'use client';

import React from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import './landing.css';

type Props = {
  error: string;
  redirecting: boolean;
  ssoAvailable: boolean | null;
  onContinue: () => void;
  onBack: () => void;
  /** Shown only when a verified AI Tathastu sign-in must be linked to an older Collaborate account. */
  linkSlot?: React.ReactNode;
};

const FACES = [
  ['AK', '#7C5CFF'],
  ['KS', '#FF6B5B'],
  ['MR', '#14B8A6'],
  ['RV', '#F5A524'],
  ['ZF', '#EC4899'],
];

export function SignIn({ error, redirecting, ssoAvailable, onContinue, onBack, linkSlot }: Props) {
  return (
    <div className="lp-auth">
      <main className="lp-auth-card">
        <button type="button" className="lp-auth-back" onClick={onBack}>
          <ArrowLeft size={15} /> Back
        </button>

        <div className="lp-auth-avatars" aria-hidden="true">
          {FACES.map(([i, c], n) => (
            <span key={i} style={{ background: c, animationDelay: `${n * 0.08}s` }}>
              {i}
            </span>
          ))}
        </div>

        <h1>Welcome to Collaborate.</h1>
        <p>Sign in with your AI Tathastu account to find people and start building together.</p>

        {error && (
          <div className="lp-auth-error" role="alert" aria-live="assertive">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {linkSlot}

        <button
          type="button"
          className="lp-btn lp-btn-primary lp-auth-sso"
          onClick={onContinue}
          disabled={redirecting}
          aria-busy={redirecting}
          aria-describedby={ssoAvailable === false ? 'sso-unavailable-hint' : undefined}
        >
          {redirecting ? 'Taking you to AI Tathastu…' : 'Continue with AI Tathastu'}
          {!redirecting && <ArrowRight size={18} />}
        </button>
        {ssoAvailable === false && (
          <p id="sso-unavailable-hint" className="lp-auth-hint">
            AI Tathastu sign-in is not enabled on this environment yet.
          </p>
        )}

        <div className="lp-auth-new">
          <strong>New to AI Tathastu?</strong> Use the same button. You&apos;ll create your free AI Tathastu
          account first, then come straight back here, signed in.
        </div>

        <div className="lp-auth-foot">
          <ShieldCheck size={14} color="#0fa596" aria-hidden="true" />
          <span>One secure account for AI Tathastu, Avsar and Collaborate</span>
        </div>
      </main>
    </div>
  );
}
