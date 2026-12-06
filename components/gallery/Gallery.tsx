'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CalendarDays, Images } from 'lucide-react';
import AppHeader from '../legacy-src/components/shell/AppHeader.jsx';
import AppFooter from '../legacy-src/components/shell/AppFooter.jsx';
import GalleryCta from './GalleryCta';
import { formatGalleryDate, type GalleryCategory, type GalleryEventSummary, type GallerySponsor } from './gallery-shared';
import GalleryBackground from './GalleryBackground';
import GalleryCarousel, { type GallerySlide } from './GalleryCarousel';
import './gallery.css';
import './gallery-polish.css';

type Filter = string;

export default function Gallery() {
  const router = useRouter();
  const [events, setEvents] = useState<GalleryEventSummary[]>([]);
  const [sponsors, setSponsors] = useState<GallerySponsor[]>([]);
  const [categories, setCategories] = useState<GalleryCategory[]>([]);
  const [slides, setSlides] = useState<GallerySlide[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/gallery', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not load the gallery.');
        if (!active) return;
        setEvents(data.events || []);
        setSponsors(data.sponsors || []);
        setCategories(data.categories || []);
        setSlides(Array.isArray(data.slides) ? data.slides : []);
      })
      .catch(err => { if (active) setError(err.message || 'Could not load the gallery.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const photoTotal = events.reduce((sum, event) => sum + event.photoCount, 0);
  const count = (key: Filter) => key === 'all' ? events.length : events.filter(event => event.category === key).length;
  const shown = filter === 'all' ? events : events.filter(event => event.category === filter);
  const tabs: [Filter, string][] = [['all', 'All events'], ...categories.map(category => [category.id, category.label] as [Filter, string])];

  return (
    <div className="topx-react-app tgx">
      <AppHeader onOpenAuth={() => router.push('/login')} />
      <main>
        <section className="tgx-hero">
          <div className="tgx-bg" aria-hidden="true">
            <GalleryBackground />
          </div>
          <div className="tgx-wrap tgx-hero-in">
            <span className="tgx-eyebrow">Moments &amp; Memories</span>
            <h1>Our <em>Gallery</em></h1>
            <span className="tgx-rule" aria-hidden="true" />
            <p>Events, learning sessions and late-night debugging, captured. Every photo is a problem someone solved together.</p>
            <div className="tgx-actions">
              <a className="tgx-btn" href="#explore">Explore gallery</a>
            </div>
            <GalleryCarousel slides={slides} />
            <ul className="tgx-stats">
              <li><b>{events.length}</b>Events</li>
              <li><b>{photoTotal}</b>Photos</li>
              {sponsors.length > 0 ? <li><b>{sponsors.length}</b>Sponsors</li> : null}
            </ul>
          </div>
        </section>

        <section id="explore" className="tgx-sec" aria-labelledby="tgx-explore">
          <div className="tgx-wrap">
            <h2 id="tgx-explore">Explore by category</h2>
            <p className="tgx-sub">Choose a category, then open any event to see its full photo collection.</p>
            <div className="tgx-tabs" role="tablist" aria-label="Gallery categories">
              {tabs.map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={filter === key} className={filter === key ? 'on' : ''} onClick={() => setFilter(key)}>
                  {label} <span>{count(key)}</span>
                </button>
              ))}
            </div>
            {loading ? <p className="tgx-note">Loading gallery…</p> : null}
            {!loading && !error && shown.length === 0 ? (
              <p className="tgx-note">No events here yet. New photos appear as soon as the TOP-X team uploads them.</p>
            ) : null}
            <div className="tgx-grid">
              {shown.map(event => (
                <Link key={event.id} href={`/gallery/${event.id}`} className={`tgx-card ${event.category}`}>
                  <div className="tgx-img">
                    {event.coverUrl ? <img src={event.coverUrl} alt={event.title} loading="lazy" /> : <div className="tgx-ph"><Images size={34} /></div>}
                    <b className="tgx-badge">{categories.find(category => category.id === event.category)?.label || event.category}</b>
                    <i className="tgx-date"><CalendarDays size={13} /> {formatGalleryDate(event.date)}</i>
                  </div>
                  <div className="tgx-body">
                    <h3>{event.title}</h3>
                    {event.description ? <p>{event.description}</p> : null}
                    <div className="tgx-foot">
                      <span className="tgx-count">{event.photoCount} {event.photoCount === 1 ? 'photo' : 'photos'}</span>
                      <span className="tgx-more">View album <ArrowRight size={15} aria-hidden="true" /></span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {sponsors.length > 0 ? (
        <section className="tgx-sec tgx-alt" aria-labelledby="tgx-sponsors">
          <div className="tgx-wrap">
            <h2 id="tgx-sponsors">Our sponsors</h2>
            <p className="tgx-sub">The organisations behind our events and prizes. Thank you for investing in student developers.</p>
            <div className="tgx-spons">
              {sponsors.map(sponsor => {
                const inner = (
                  <>
                    {sponsor.logoUrl ? <img src={sponsor.logoUrl} alt={`${sponsor.name} logo`} loading="lazy" /> : <span className="tgx-mono">{sponsor.name.slice(0, 2).toUpperCase()}</span>}
                    <strong>{sponsor.name}</strong>
                    {sponsor.tagline ? <small>{sponsor.tagline}</small> : null}
                  </>
                );
                return sponsor.website
                  ? <a key={sponsor.id} href={sponsor.website} target="_blank" rel="noreferrer noopener">{inner}</a>
                  : <div key={sponsor.id}>{inner}</div>;
              })}
            </div>
          </div>
        </section>
        ) : null}

        <GalleryCta />
      </main>
      <AppFooter />
    </div>
  );
}
