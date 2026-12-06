'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import GalleryLightbox from './GalleryLightbox';

export type GallerySlide = { id: string; url: string; title?: string };

const AUTO_MS = 2500; // ms between slides (lower = faster)

/**
 * Edge-to-edge photo carousel for the Gallery hero. Several photos are visible at once and the next ones peek in,
 * so it reads as part of the page (not a video frame). It nudges forward on its own, but pauses when the visitor
 * touches it, can be dragged/swiped/scrolled, and every card opens a full-screen viewer.
 */
export default function GalleryCarousel({ slides }: { slides: GallerySlide[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const holdTimer = useRef<number | undefined>(undefined);
  const drag = useRef({ down: false, startX: 0, startLeft: 0, moved: false });
  const [open, setOpen] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [hold, setHold] = useState(false);
  const total = slides.length;

  const stepSize = () => {
    const track = trackRef.current;
    const card = track?.firstElementChild as HTMLElement | null;
    if (!track || !card) return 0;
    return card.offsetWidth + (parseFloat(getComputedStyle(track).columnGap) || 0);
  };

  const scrollByCard = useCallback((dir: number) => {
    const track = trackRef.current;
    const size = stepSize();
    if (!track || !size) return;
    const max = track.scrollWidth - track.clientWidth;
    if (dir > 0 && track.scrollLeft >= max - 4) track.scrollTo({ left: 0, behavior: 'smooth' });
    else if (dir < 0 && track.scrollLeft <= 4) track.scrollTo({ left: max, behavior: 'smooth' });
    else track.scrollBy({ left: dir * size, behavior: 'smooth' });
  }, []);

  // gentle auto-advance (off for reduced motion, while held, while the viewer is open, or in a background tab)
  useEffect(() => {
    if (total < 2 || hold || open !== null) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => { if (!document.hidden) scrollByCard(1); }, AUTO_MS);
    return () => window.clearInterval(id);
  }, [total, hold, open, scrollByCard]);

  useEffect(() => () => window.clearTimeout(holdTimer.current), []);

  const onScroll = () => {
    const track = trackRef.current;
    const size = stepSize();
    if (!track || !size) return;
    const atEnd = track.scrollLeft >= track.scrollWidth - track.clientWidth - 4;
    setActive(atEnd ? total - 1 : Math.min(total - 1, Math.round(track.scrollLeft / size)));
  };

  const endDrag = () => {
    const track = trackRef.current;
    const d = drag.current;
    if (!track || !d.down) return;
    d.down = false;
    track.classList.remove('dragging');
    const size = stepSize();
    if (d.moved && size) track.scrollTo({ left: Math.round(track.scrollLeft / size) * size, behavior: 'smooth' });
  };

  if (total === 0) return null;

  return (
    <>
      <div className="tgx-car" role="region" aria-roledescription="carousel" aria-label="Gallery photos">
        <div
          ref={trackRef}
          className="tgx-car-track"
          onScroll={onScroll}
          onPointerEnter={e => { if (e.pointerType === 'mouse') setHold(true); }}
          onPointerLeave={e => { if (e.pointerType === 'mouse') { setHold(false); endDrag(); } }}
          onTouchStart={() => { window.clearTimeout(holdTimer.current); setHold(true); }}
          onTouchEnd={() => { holdTimer.current = window.setTimeout(() => setHold(false), 6000); }}
          onPointerDown={e => {
            if (e.pointerType !== 'mouse' || !trackRef.current) return;
            drag.current = { down: true, startX: e.clientX, startLeft: trackRef.current.scrollLeft, moved: false };
          }}
          onPointerMove={e => {
            const d = drag.current;
            const track = trackRef.current;
            if (!d.down || !track) return;
            const dx = e.clientX - d.startX;
            if (!d.moved && Math.abs(dx) > 6) { d.moved = true; track.classList.add('dragging'); }
            if (d.moved) track.scrollLeft = d.startLeft - dx;
          }}
          onPointerUp={endDrag}
          onClickCapture={e => { if (drag.current.moved) { e.preventDefault(); e.stopPropagation(); drag.current.moved = false; } }}
        >
          {slides.map((slide, i) => (
            <button key={slide.id} type="button" className="tgx-cc" onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1} of ${total}${slide.title ? `, ${slide.title}` : ''}`}>
              <img src={slide.url} alt={slide.title ? `${slide.title} photo` : 'TOP-X gallery photo'} loading={i < 3 ? 'eager' : 'lazy'} draggable={false} />
              {slide.title ? <span className="tgx-cc-cap">{slide.title}</span> : null}
            </button>
          ))}
        </div>
        {total > 1 ? (
          <div className="tgx-car-ctl">
            <button type="button" className="tgx-car-btn" aria-label="Previous photos" onClick={() => scrollByCard(-1)}><ChevronLeft size={20} /></button>
            <span className="tgx-car-count" aria-live="off"><b>{String(active + 1).padStart(2, '0')}</b> / {String(total).padStart(2, '0')}</span>
            <button type="button" className="tgx-car-btn" aria-label="Next photos" onClick={() => scrollByCard(1)}><ChevronRight size={20} /></button>
          </div>
        ) : null}
      </div>
      {open !== null ? <GalleryLightbox slides={slides} index={open} onIndex={setOpen} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
