'use client';

/**
 * Profile photo / cover image editor, following LinkedIn's model:
 *   - one fixed shape per slot: cover 4:1 (saved at 1584 × 396), photo 1:1 shown as a circle
 *     (saved at 400 × 400), so every profile looks consistent whatever was uploaded;
 *   - the member drags to position and uses Zoom to frame the picture, then Apply;
 *   - the current image can be changed or deleted from the same dialog.
 * The crop is rendered in the browser (canvas) and the result is uploaded as a JPEG.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, ImagePlus, Trash2, ZoomIn, ZoomOut } from 'lucide-react';

export type ImageSlot = 'avatar' | 'banner';

const SPEC: Record<ImageSlot, { ratio: number; outW: number; outH: number; title: string; noun: string; tip: string }> = {
  banner: { ratio: 4, outW: 1584, outH: 396, title: 'Cover image', noun: 'cover image', tip: 'Recommended: a wide image of at least 1584 × 396 pixels.' },
  avatar: { ratio: 1, outW: 400, outH: 400, title: 'Profile photo', noun: 'photo', tip: 'Use a clear photo of your face. At least 400 × 400 pixels works best.' },
};
const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_BYTES = 10 * 1024 * 1024;

interface Props {
  slot: ImageSlot;
  currentUrl: string | null;
  onClose: () => void;
  /** Upload the cropped image; resolves when saved. */
  onApply: (file: File) => Promise<void>;
  /** Remove the current image; resolves when saved. */
  onDelete: () => Promise<void>;
}

export function ProfileImageEditor({ slot, currentUrl, onClose, onApply, onDelete }: Props) {
  const spec = SPEC[slot];
  const fileInput = useRef<HTMLInputElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [frameW, setFrameW] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // top-left of the image inside the frame, px
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState<'apply' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const frameH = frameW / spec.ratio;

  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => setFrameW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [img]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  // Scale at zoom 1 = the smallest that still covers the whole frame.
  const base = img && frameW ? Math.max(frameW / img.naturalWidth, frameH / img.naturalHeight) : 1;
  const dispW = img ? img.naturalWidth * base * zoom : 0;
  const dispH = img ? img.naturalHeight * base * zoom : 0;

  const clamp = useCallback(
    (p: { x: number; y: number }, w = dispW, h = dispH) => ({
      x: Math.min(0, Math.max(frameW - w, p.x)),
      y: Math.min(0, Math.max(frameH - h, p.y)),
    }),
    [dispW, dispH, frameW, frameH]
  );

  // Centre a newly chosen image.
  useEffect(() => {
    if (img && frameW) setPos({ x: (frameW - dispW) / 2, y: (frameH - dispH) / 2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, frameW]);

  const setZoomKeepCentre = (z: number) => {
    if (!img) return;
    const nz = Math.min(3, Math.max(1, z));
    const cx = frameW / 2 - pos.x;
    const cy = frameH / 2 - pos.y;
    const k = nz / zoom;
    const w = img.naturalWidth * base * nz;
    const h = img.naturalHeight * base * nz;
    setZoom(nz);
    setPos(clamp({ x: frameW / 2 - cx * k, y: frameH / 2 - cy * k }, w, h));
  };

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError(null);
    if (!ACCEPT.split(',').includes(f.type)) return setError('Choose a JPEG, PNG or WebP image.');
    if (f.size > MAX_BYTES) return setError('This image is larger than 10 MB. Choose a smaller one.');
    const url = URL.createObjectURL(f);
    const el = new Image();
    el.onload = () => {
      if (el.naturalWidth < 100 || el.naturalHeight < 100) {
        URL.revokeObjectURL(url);
        setError('This image is too small. Choose one at least 400 pixels wide.');
        return;
      }
      setZoom(1);
      setImg(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      setError('This file could not be opened as an image.');
    };
    el.src = url;
  };

  useEffect(() => () => { if (img) URL.revokeObjectURL(img.src); }, [img]);

  const apply = async () => {
    if (!img || !frameW) return;
    setBusy('apply');
    setError(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = spec.outW;
      canvas.height = spec.outH;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, spec.outW, spec.outH);
      ctx.imageSmoothingQuality = 'high';
      const s = spec.outW / frameW; // frame px → output px
      ctx.drawImage(img, pos.x * s, pos.y * s, dispW * s, dispH * s);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
      if (!blob) throw new Error('The image could not be prepared. Please try another one.');
      await onApply(new File([blob], `${slot}.jpg`, { type: 'image/jpeg' }));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the image. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('delete');
    setError(null);
    try {
      await onDelete();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the image. Please try again.');
      setConfirmDelete(false);
    } finally {
      setBusy(null);
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!img) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setPos(clamp({ x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }));
  };
  const onPointerUp = () => { drag.current = null; };
  const onKeyNudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 5;
    const m: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const v = m[e.key];
    if (!v || !img) return;
    e.preventDefault();
    setPos((p) => clamp({ x: p.x + v[0], y: p.y + v[1] }));
  };

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal-dialog pie-dialog" role="dialog" aria-modal="true" aria-labelledby="pie-title" onClick={(e) => e.stopPropagation()}>
        <div className="pe-header">
          <h2 id="pie-title" className="pe-title">{img ? `Edit ${spec.noun}` : spec.title}</h2>
          <button type="button" className="pe-close" onClick={onClose} aria-label="Close" disabled={busy !== null}>
            <X size={20} />
          </button>
        </div>

        <div className="pie-body">
          <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={pick} />
          {img ? (
            <>
              <div
                ref={frameRef}
                className={`pie-frame pie-frame--${slot}`}
                style={{ aspectRatio: String(spec.ratio) }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onKeyDown={onKeyNudge}
                tabIndex={0}
                role="img"
                aria-label={`Preview of your ${spec.noun}. Drag or use the arrow keys to reposition.`}
              >
                <img src={img.src} alt="" draggable={false} style={{ width: dispW, height: dispH, transform: `translate(${pos.x}px, ${pos.y}px)` }} />
                {slot === 'avatar' && <span className="pie-circle" aria-hidden />}
              </div>
              <p className="pe-hint pie-center">Drag to reposition</p>
              <div className="pie-zoom">
                <button type="button" className="pe-close" onClick={() => setZoomKeepCentre(zoom - 0.1)} aria-label="Zoom out"><ZoomOut size={18} /></button>
                <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => setZoomKeepCentre(Number(e.target.value))} aria-label="Zoom" />
                <button type="button" className="pe-close" onClick={() => setZoomKeepCentre(zoom + 0.1)} aria-label="Zoom in"><ZoomIn size={18} /></button>
              </div>
            </>
          ) : (
            <>
              <div className={`pie-current pie-current--${slot}`} style={{ aspectRatio: String(spec.ratio) }}>
                {currentUrl ? <img src={currentUrl} alt={`Your current ${spec.noun}`} /> : <span className="pie-placeholder"><ImagePlus size={28} aria-hidden /> No {spec.noun} yet</span>}
              </div>
              <p className="pe-hint pie-center">{spec.tip}</p>
            </>
          )}
          {confirmDelete && (
            <div className="tf-confirm" role="alertdialog" aria-labelledby="pie-del">
              <p id="pie-del" className="pe-label" style={{ margin: 0 }}>Delete your {spec.noun}?</p>
              <p className="pe-hint">{slot === 'avatar' ? 'Your initials will be shown instead.' : 'A plain background will be shown instead.'}</p>
              <div className="pe-add-actions pe-add-actions--end">
                <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(false)} disabled={busy !== null}>Cancel</button>
                <button type="button" className="btn-primary cv-danger" onClick={remove} disabled={busy !== null}>{busy === 'delete' ? 'Deleting…' : 'Delete'}</button>
              </div>
            </div>
          )}
          {error && <p className="pe-error" role="alert">{error}</p>}
        </div>

        <div className="pe-footer" style={{ justifyContent: 'space-between' }}>
          {img ? (
            <>
              <button type="button" className="btn-secondary" onClick={() => fileInput.current?.click()} disabled={busy !== null}>Choose another</button>
              <button type="button" className="btn-primary" onClick={apply} disabled={busy !== null}>{busy === 'apply' ? 'Saving…' : 'Apply'}</button>
            </>
          ) : (
            <>
              {currentUrl ? (
                <button type="button" className="btn-secondary pie-delete" onClick={() => setConfirmDelete(true)} disabled={busy !== null || confirmDelete}>
                  <Trash2 size={15} /> Delete
                </button>
              ) : <span />}
              <button type="button" className="btn-primary" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
                <ImagePlus size={16} /> {currentUrl ? `Change ${spec.noun}` : `Upload ${spec.noun}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
