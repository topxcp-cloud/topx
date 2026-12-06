'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarDays, ChevronLeft, ChevronRight, Images, X } from 'lucide-react';
import AppHeader from '../legacy-src/components/shell/AppHeader.jsx';
import AppFooter from '../legacy-src/components/shell/AppFooter.jsx';
import GalleryCta from './GalleryCta';
import { formatGalleryDate, type GalleryCategory, type GalleryEventDetail } from './gallery-shared';
import './gallery.css';
import './gallery-polish.css';

export default function GalleryEvent({ id }: { id: string }) {
  const router = useRouter();
  const [event, setEvent] = useState<GalleryEventDetail | null>(null);
  const [categories, setCategories] = useState<GalleryCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/gallery/events/${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not load this event.');
        if (active) {
          setEvent(data.event);
          setCategories(data.categories || []);
        }
      })
      .catch(err => { if (active) setError(err.message || 'Could not load this event.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const total = event?.photos.length || 0;
  const step = useCallback((delta: number) => setOpen(current => current === null || !total ? current : (current + delta + total) % total), [total]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // page behind the viewer must not scroll
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [open, step]);

  return (
    <div className="topx-react-app tgx">
      <AppHeader onOpenAuth={() => router.push('/login')} />
      <main>
        {loading ? <p className="tgx-note tgx-pad">Loading event…</p> : null}
        {error ? (
          <div className="tgx-wrap tgx-pad">
            <p className="tgx-note tgx-error" role="alert">{error}</p>
            <p className="tgx-note"><Link href="/gallery" className="tgx-link">Back to the gallery</Link></p>
          </div>
        ) : null}
        {event ? (
          <>
            <section className="tgx-ev">
              <div className="tgx-wrap tgx-ev-in">
                <div>
                  <div className="tgx-meta">
                    <b className={`tgx-badge static ${event.category}`}>{categories.find(category => category.id === event.category)?.label || event.category}</b>
                    <span><CalendarDays size={14} /> {formatGalleryDate(event.date)}</span>
                  </div>
                  <h1>{event.title}</h1>
                  {event.description ? <p>{event.description}</p> : null}
                  <div className="tgx-actions">
                    <a className="tgx-btn" href="#photos">View photos</a>
                    <Link className="tgx-btn tgx-btn-ghost" href="/gallery">More from gallery</Link>
                  </div>
                </div>
                {event.coverUrl ? <img className="tgx-cover" src={event.coverUrl} alt={event.title} /> : <div className="tgx-cover tgx-ph"><Images size={44} /></div>}
              </div>
            </section>
            <section id="photos" className="tgx-sec" aria-labelledby="tgx-photos">
              <div className="tgx-wrap">
                <h2 id="tgx-photos">Photo collection</h2>
                {total === 0 ? <p className="tgx-note">No photos have been uploaded for this event yet.</p> : (
                  <div className="tgx-photos">
                    {event.photos.map((photo, index) => (
                      <button key={photo.id} type="button" onClick={() => setOpen(index)} aria-label={`Open photo ${index + 1} of ${total}`}>
                        <img src={photo.url} alt={`${event.title} photo ${index + 1}`} loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        ) : null}
        {open !== null && event ? (
          <div
            className="tgx-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="Photo viewer"
            onClick={() => setOpen(null)}
            onTouchStart={ev => { touchX.current = ev.touches[0].clientX; }}
            onTouchEnd={ev => {
              if (touchX.current === null) return;
              const dx = ev.changedTouches[0].clientX - touchX.current;
              touchX.current = null;
              if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
            }}
          >
            <button type="button" className="tgx-lb-close" onClick={() => setOpen(null)} aria-label="Close"><X size={22} /></button>
            {total > 1 ? <button type="button" className="tgx-lb-nav prev" onClick={e => { e.stopPropagation(); step(-1); }} aria-label="Previous photo"><ChevronLeft size={26} /></button> : null}
            <span className="tgx-lb-count">{open + 1} / {total}</span>
            <img src={event.photos[open].url} alt={`${event.title} photo ${open + 1}`} onClick={e => e.stopPropagation()} />
            {total > 1 ? <button type="button" className="tgx-lb-nav next" onClick={e => { e.stopPropagation(); step(1); }} aria-label="Next photo"><ChevronRight size={26} /></button> : null}
          </div>
        ) : null}
        <GalleryCta />
      </main>
      <AppFooter />
    </div>
  );
}
