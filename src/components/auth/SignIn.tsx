'use client';

import React from 'react';
import { AlertCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import './signin.css';

type Props = {
  error: string;
  redirecting: boolean;
  ssoAvailable: boolean | null;
  onContinue: () => void;
  /** Shown only when a verified AI Tathastu sign-in must be linked to an older Collaborate account. */
  linkSlot?: React.ReactNode;
};

/** The only way into Collaborate: AI Tathastu sign-in (it also creates the account for new users). */
export function SignIn({ error, redirecting, ssoAvailable, onContinue, linkSlot }: Props) {
  return (
    <div className="ca-auth">
      <main className="ca-card">
        <div className="ca-logo">
          Collaborate<span>.</span>
        </div>
        <h1>Great work begins with the right people.</h1>
        <p>Sign in with your AI Tathastu account to find people and start building together.</p>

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

        <div className="ca-new">
          <strong>New to AI Tathastu?</strong> Use the same button. You&apos;ll create your free AI Tathastu
          account first, then come straight back here, signed in.
        </div>

        <div className="ca-foot">
          <ShieldCheck size={14} color="#0fa596" aria-hidden="true" />
          <span>One account for AI Tathastu, Avsar and Collaborate</span>
        </div>
      </main>
    </div>
  );
}
