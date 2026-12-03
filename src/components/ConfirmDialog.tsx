'use client';

import React from 'react';

/** In-app confirmation (replaces window.confirm): title, plain explanation, Cancel + action. */
export function ConfirmDialog({
  title,
  body,
  actionLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  actionLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog cv-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-title" className="cv-dialog-title">{title}</h2>
        <p id="confirm-body" className="cv-dialog-body">{body}</p>
        <div className="cv-dialog-actions">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" className={`btn-primary ${danger ? 'cv-danger' : ''}`} onClick={onConfirm} disabled={busy}>
            {busy ? 'Please wait…' : actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
