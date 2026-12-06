'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export type LightboxSlide = { id: string; url: string; title?: string };

/** Full-screen photo viewer: arrows/keys/swipe, counter, caption, and the page behind does not scroll. */
export default function GalleryLightbox({ slides, index, onIndex, onClose }: { slides: LightboxSlide[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const touchX = useRef<number | null>(null);
  const total = slides.length;
  const slide = slides[index];

  useEffect(() => {
    const step = (d: number) => onIndex((index + d + total) % total);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [index, total, onIndex, onClose]);

  if (!slide || typeof document === 'undefined') return null;
  const step = (d: number) => onIndex((index + d + total) % total);

  return createPortal(
    <div
      className="tgx tgx-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onClick={onClose}
      onTouchStart={ev => { touchX.current = ev.touches[0].clientX; }}
      onTouchEnd={ev => {
        if (touchX.current === null) return;
        const dx = ev.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      }}
    >
      <button type="button" className="tgx-lb-close" onClick={onClose} aria-label="Close"><X size={22} /></button>
      {total > 1 ? <button type="button" className="tgx-lb-nav prev" onClick={e => { e.stopPropagation(); step(-1); }} aria-label="Previous photo"><ChevronLeft size={26} /></button> : null}
      <img src={slide.url} alt={slide.title ? `${slide.title} photo` : 'TOP-X gallery photo'} onClick={e => e.stopPropagation()} />
      {total > 1 ? <button type="button" className="tgx-lb-nav next" onClick={e => { e.stopPropagation(); step(1); }} aria-label="Next photo"><ChevronRight size={26} /></button> : null}
      <span className="tgx-lb-count">{index + 1} / {total}{slide.title ? ` · ${slide.title}` : ''}</span>
    </div>,
    document.body
  );
}
