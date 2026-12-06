'use client';

import { useEffect, useState } from 'react';
import { Check, CircleAlert, Images, Plus, Trash2 } from 'lucide-react';
import { AdminLayout } from '../../src/components/AdminLayout';
import {
  deleteGalleryCategory, deleteGalleryEvent, deleteGalleryPhoto, deleteGallerySponsor, getGallery,
  saveGalleryCategory, saveGalleryEvent, saveGallerySponsor, uploadGalleryPhoto
} from '../../src/services/api';
import { compressImage } from '../../src/utils/image';
import type { GalleryCategoryRecord, GalleryEventRecord, GallerySponsorRecord } from '../../src/types';
import events from '../events/events.module.css';
import styles from './gallery.module.css';

type EventForm = { title: string; category: string; date: string; description: string; showOnWebsite: boolean };
type SponsorForm = { name: string; website: string; tagline: string; logoUrl: string; logoData: string; removeLogo: boolean };

const blankEvent = (category = ''): EventForm => ({ title: '', category, date: new Date().toISOString().slice(0, 10), description: '', showOnWebsite: true });
const blankSponsor = (): SponsorForm => ({ name: '', website: '', tagline: '', logoUrl: '', logoData: '', removeLogo: false });
const errText = (err: unknown, fallback: string) => err instanceof Error ? err.message : fallback;

export default function GalleryAdminPage() {
  const [tab, setTab] = useState<'events' | 'categories' | 'sponsors'>('events');
  const [items, setItems] = useState<GalleryEventRecord[]>([]);
  const [categories, setCategories] = useState<GalleryCategoryRecord[]>([]);
  const [sponsors, setSponsors] = useState<GallerySponsorRecord[]>([]);
  const [eventId, setEventId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sponsorId, setSponsorId] = useState('');
  const [eventForm, setEventForm] = useState<EventForm>(blankEvent);
  const [categoryLabel, setCategoryLabel] = useState('');
  const [sponsorForm, setSponsorForm] = useState<SponsorForm>(blankSponsor);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const current = items.find(item => item.id === eventId) || null;
  const coverId = current ? current.coverImageId || current.photos[0]?.id || '' : '';

  const reload = async () => {
    const data = await getGallery();
    setItems(data.events || []);
    setCategories(data.categories || []);
    setSponsors(data.sponsors || []);
    setEventForm(form => ({
      ...form,
      category: data.categories?.some(category => category.id === form.category)
        ? form.category
        : data.categories?.[0]?.id || ''
    }));
    return data;
  };

  useEffect(() => {
    reload().catch(err => setError(errText(err, 'Could not load the gallery.'))).finally(() => setLoading(false));
  }, []);

  const clearMessages = () => { setError(''); setNotice(''); };
  const pickEvent = (item: GalleryEventRecord | null) => {
    clearMessages();
    setEventId(item?.id || '');
    setEventForm(item ? { title: item.title, category: item.category, date: item.date, description: item.description || '', showOnWebsite: item.showOnWebsite !== false } : blankEvent(categories[0]?.id || ''));
  };
  const pickCategory = (item: GalleryCategoryRecord | null) => {
    clearMessages();
    setCategoryId(item?.id || '');
    setCategoryLabel(item?.label || '');
  };
  const pickSponsor = (item: GallerySponsorRecord | null) => {
    clearMessages();
    setSponsorId(item?.id || '');
    setSponsorForm(item ? { name: item.name, website: item.website || '', tagline: item.tagline || '', logoUrl: item.logoUrl?.startsWith('/api/') ? '' : item.logoUrl || '', logoData: '', removeLogo: false } : blankSponsor());
  };

  const run = async (label: string, task: () => Promise<void>) => {
    clearMessages();
    setBusy(label);
    try { await task(); } catch (err) { setError(errText(err, 'Something went wrong.')); } finally { setBusy(''); }
  };

  const saveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    run('save-event', async () => {
      const result = await saveGalleryEvent(eventForm, eventId || undefined);
      const data = await reload();
      const saved = data.events.find(item => item.id === (eventId || result.event.id));
      if (saved) setEventId(saved.id);
      setNotice(eventId ? 'Event updated.' : 'Event created. You can now add photos.');
    });
  };

  const removeEvent = () => {
    if (!current || !window.confirm(`Delete "${current.title}" and all of its photos?`)) return;
    run('delete-event', async () => { await deleteGalleryEvent(current.id); await reload(); pickEvent(null); setNotice('Event deleted.'); });
  };

  const saveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    run('save-category', async () => {
      const result = await saveGalleryCategory(categoryLabel, categoryId || undefined);
      const data = await reload();
      const saved = data.categories.find(item => item.id === (categoryId || result.category.id));
      setCategoryId(saved?.id || '');
      setCategoryLabel(saved?.label || '');
      setNotice(categoryId ? 'Category updated.' : 'Category added.');
    });
  };

  const removeCategory = (item: GalleryCategoryRecord) => {
    if (items.some(event => event.category === item.id) || categories.length <= 1) return;
    if (!window.confirm(`Delete category "${item.label}"?`)) return;
    run('delete-category', async () => {
      await deleteGalleryCategory(item.id);
      await reload();
      if (categoryId === item.id) pickCategory(null);
      setNotice('Category deleted.');
    });
  };

  const addPhotos = (files: FileList | null) => {
    if (!files || !files.length || !current) return;
    const list = Array.from(files);
    run('photos', async () => {
      let done = 0;
      for (const file of list) {
        setNotice(`Uploading photo ${done + 1} of ${list.length}…`);
        const imageData = await compressImage(file, { maxDimension: 1600, maxBytes: 500 * 1024, mime: 'image/jpeg' });
        await uploadGalleryPhoto(current.id, imageData);
        done += 1;
      }
      await reload();
      setNotice(`${done} ${done === 1 ? 'photo' : 'photos'} added.`);
    });
  };

  const removePhoto = (id: string) => run('photo', async () => { await deleteGalleryPhoto(id); await reload(); setNotice('Photo deleted.'); });
  const makeCover = (id: string) => current && run('cover', async () => {
    await saveGalleryEvent({ title: current.title, category: current.category, date: current.date, description: current.description || '', showOnWebsite: current.showOnWebsite !== false, coverImageId: id }, current.id);
    await reload();
    setNotice('Cover photo updated.');
  });

  const chooseLogo = (file: File | undefined) => {
    if (!file) return;
    run('logo', async () => {
      const logoData = await compressImage(file, { maxDimension: 400, maxBytes: 250 * 1024, mime: 'image/webp' });
      setSponsorForm(form => ({ ...form, logoData, logoUrl: '', removeLogo: false }));
    });
  };

  const saveSponsor = (e: React.FormEvent) => {
    e.preventDefault();
    run('save-sponsor', async () => {
      await saveGallerySponsor({ ...sponsorForm, logoData: sponsorForm.logoData || undefined }, sponsorId || undefined);
      await reload();
      pickSponsor(null);
      setNotice(sponsorId ? 'Sponsor updated.' : 'Sponsor added.');
    });
  };

  const removeSponsor = (item: GallerySponsorRecord) => {
    if (!window.confirm(`Remove sponsor "${item.name}"?`)) return;
    run('delete-sponsor', async () => { await deleteGallerySponsor(item.id); await reload(); if (sponsorId === item.id) pickSponsor(null); setNotice('Sponsor removed.'); });
  };

  const sponsorPreview = sponsorForm.logoData || (sponsorForm.removeLogo ? '' : sponsorForm.logoUrl || sponsors.find(s => s.id === sponsorId)?.logoUrl || '');

  return (
    <AdminLayout title="Gallery">
      <div className={events.page}>
        <div className={events.pageHeader}>
          <div>
            <span className={events.eyebrow}>PUBLIC WEBSITE</span>
            <h1><Images size={25} /> Gallery</h1>
            <p>Manage gallery categories, events, photos and sponsors shown on the TOP-X Gallery page.</p>
          </div>
          <div className={styles.tabs} role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'events'} className={`${styles.tab} ${tab === 'events' ? styles.tabOn : ''}`} onClick={() => { clearMessages(); setTab('events'); }}>Events &amp; photos</button>
            <button type="button" role="tab" aria-selected={tab === 'categories'} className={`${styles.tab} ${tab === 'categories' ? styles.tabOn : ''}`} onClick={() => { clearMessages(); setTab('categories'); }}>Categories</button>
            <button type="button" role="tab" aria-selected={tab === 'sponsors'} className={`${styles.tab} ${tab === 'sponsors' ? styles.tabOn : ''}`} onClick={() => { clearMessages(); setTab('sponsors'); }}>Sponsors</button>
          </div>
        </div>

        {error ? <div className={events.errorBanner} role="alert"><CircleAlert size={17} />{error}</div> : null}
        {notice ? <div className={events.successBanner} role="status"><Check size={17} />{notice}</div> : null}
        {loading ? <p className={styles.hint}>Loading gallery…</p> : null}

        {tab === 'events' ? (
          <div className={events.columns}>
            <form className={events.panel} onSubmit={saveEvent}>
              <div className={events.panelHeading}>
                <div><h2>{eventId ? 'Edit event' : 'New event'}</h2><p>Shown as a card on the Gallery page.</p></div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {items.length ? (
                    <select className={events.eventSelect} value={eventId} onChange={e => pickEvent(items.find(item => item.id === e.target.value) || null)} aria-label="Choose event">
                      <option value="">New event…</option>
                      {items.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                    </select>
                  ) : null}
                  <button type="button" className={events.secondaryButton} onClick={() => pickEvent(null)}><Plus size={15} /> New</button>
                </div>
              </div>
              <div className={events.formGrid}>
                <label className={`${events.control} ${events.fullWidth}`}>Title
                  <input required maxLength={120} value={eventForm.title} onChange={e => setEventForm({ ...eventForm, title: e.target.value })} />
                </label>
                <label className={events.control}>Category
                  <select required value={eventForm.category} onChange={e => setEventForm({ ...eventForm, category: e.target.value })}>
                    <option value="">Select category…</option>
                    {categories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
                  </select>
                </label>
                <label className={events.control}>Date
                  <input type="date" required value={eventForm.date} onChange={e => setEventForm({ ...eventForm, date: e.target.value })} />
                </label>
                <label className={`${events.control} ${events.fullWidth}`}>Short description
                  <textarea rows={5} maxLength={1500} value={eventForm.description} onChange={e => setEventForm({ ...eventForm, description: e.target.value })} />
                </label>
                <label className={`${events.requiredToggle} ${events.fullWidth}`}>
                  <input type="checkbox" checked={eventForm.showOnWebsite} onChange={e => setEventForm({ ...eventForm, showOnWebsite: e.target.checked })} /> Show on the public Gallery page
                </label>
              </div>
              <div className={events.formActions}>
                {current ? <button type="button" className={events.dangerButton} disabled={!!busy} onClick={removeEvent}><Trash2 size={15} /> Delete event</button> : <span />}
                <button className={events.primaryButton} type="submit" disabled={!!busy}>{busy === 'save-event' ? 'Saving…' : eventId ? 'Save changes' : 'Create event'}</button>
              </div>
            </form>

            <section className={events.panel}>
              <div className={events.panelHeading}><div><h2>Photos</h2><p>Visitors see these under “Photo collection”.</p></div></div>
              {!current ? <p className={styles.hint}>Save the event first, then add photos to it.</p> : (
                <>
                  <label className={events.control}>Add photos (JPG, PNG or WebP — resized automatically)
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={!!busy} onChange={e => { addPhotos(e.target.files); e.target.value = ''; }} />
                  </label>
                  {current.photos.length === 0 ? <p className={styles.hint} style={{ marginTop: 14 }}>No photos yet.</p> : (
                    <div className={styles.photoGrid}>
                      {current.photos.map(photo => (
                        <div key={photo.id} className={styles.photo}>
                          <img src={photo.url} alt="" loading="lazy" />
                          {photo.id === coverId ? <span className={styles.coverTag}>Cover</span> : null}
                          <div className={styles.photoBar}>
                            {photo.id === coverId ? <span /> : <button type="button" className={styles.photoBtn} disabled={!!busy} onClick={() => makeCover(photo.id)}>Make cover</button>}
                            <button type="button" className={`${styles.photoBtn} ${styles.photoBtnDanger}`} disabled={!!busy} onClick={() => removePhoto(photo.id)} aria-label="Delete photo">Delete</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        ) : tab === 'sponsors' ? (
          <div className={events.columns}>
            <form className={events.panel} onSubmit={saveSponsor}>
              <div className={events.panelHeading}>
                <div><h2>{sponsorId ? 'Edit sponsor' : 'Add sponsor'}</h2><p>Shown under “Our sponsors”.</p></div>
                {sponsorId ? <button type="button" className={events.secondaryButton} onClick={() => pickSponsor(null)}><Plus size={15} /> New</button> : null}
              </div>
              <div className={events.formGrid}>
                <label className={events.control}>Name
                  <input required maxLength={80} value={sponsorForm.name} onChange={e => setSponsorForm({ ...sponsorForm, name: e.target.value })} />
                </label>
                <label className={events.control}>Website (optional)
                  <input type="url" placeholder="https://" value={sponsorForm.website} onChange={e => setSponsorForm({ ...sponsorForm, website: e.target.value })} />
                </label>
                <label className={`${events.control} ${events.fullWidth}`}>Tagline (optional)
                  <input maxLength={160} value={sponsorForm.tagline} onChange={e => setSponsorForm({ ...sponsorForm, tagline: e.target.value })} />
                </label>
                <label className={events.control}>Logo file
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={e => { chooseLogo(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                <label className={events.control}>…or logo URL
                  <input type="url" placeholder="https://" value={sponsorForm.logoUrl} onChange={e => setSponsorForm({ ...sponsorForm, logoUrl: e.target.value, logoData: '', removeLogo: false })} />
                </label>
                {sponsorPreview ? (
                  <div className={`${events.imagePreview} ${events.fullWidth}`} style={{ height: 110 }}>
                    <img src={sponsorPreview} alt="Logo preview" style={{ objectFit: 'contain', background: '#fff' }} />
                  </div>
                ) : null}
                {sponsorId && sponsorPreview ? (
                  <label className={`${events.requiredToggle} ${events.fullWidth}`}>
                    <input type="checkbox" checked={sponsorForm.removeLogo} onChange={e => setSponsorForm({ ...sponsorForm, removeLogo: e.target.checked, logoData: '', logoUrl: '' })} /> Remove current logo
                  </label>
                ) : null}
              </div>
              <div className={events.formActions}>
                <span />
                <button className={events.primaryButton} type="submit" disabled={!!busy}>{busy === 'save-sponsor' ? 'Saving…' : sponsorId ? 'Save changes' : 'Add sponsor'}</button>
              </div>
            </form>

            <section className={events.panel}>
              <div className={events.panelHeading}><div><h2>Sponsors</h2><p>{sponsors.length} on the website.</p></div></div>
              {sponsors.length === 0 ? <p className={styles.hint}>No sponsors yet.</p> : (
                <div className={styles.list}>
                  {sponsors.map(item => (
                    <div key={item.id} className={`${styles.row} ${item.id === sponsorId ? styles.rowOn : ''}`}>
                      <button type="button" className={styles.rowMain} onClick={() => pickSponsor(item)}>
                        {item.logoUrl ? <img src={item.logoUrl} alt="" /> : null}
                        <span>{item.name}</span>
                      </button>
                      <button type="button" className={events.iconButton} onClick={() => removeSponsor(item)} aria-label={`Remove ${item.name}`}><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className={events.columns}>
            <form className={events.panel} onSubmit={saveCategory}>
              <div className={events.panelHeading}>
                <div><h2>{categoryId ? 'Edit category' : 'New category'}</h2><p>Categories become filters on the public Gallery page.</p></div>
                {categoryId ? <button type="button" className={events.secondaryButton} onClick={() => pickCategory(null)}><Plus size={15} /> New</button> : null}
              </div>
              <div className={events.formGrid}>
                <label className={`${events.control} ${events.fullWidth}`}>Category name
                  <input required maxLength={60} value={categoryLabel} onChange={e => setCategoryLabel(e.target.value)} />
                </label>
              </div>
              <div className={events.formActions}>
                <span />
                <button className={events.primaryButton} type="submit" disabled={!!busy}>{busy === 'save-category' ? 'Saving…' : categoryId ? 'Save changes' : 'Add category'}</button>
              </div>
            </form>

            <section className={events.panel}>
              <div className={events.panelHeading}>
                <div><h2>Categories</h2><p>{categories.length} available on the website.</p></div>
              </div>
              {categories.length === 0 ? <p className={styles.hint}>No categories yet. Add one before creating a gallery event.</p> : (
                <div className={styles.list}>
                  {categories.map(item => {
                    const used = items.some(event => event.category === item.id);
                    return (
                      <div key={item.id} className={`${styles.row} ${item.id === categoryId ? styles.rowOn : ''}`}>
                        <button type="button" className={styles.rowMain} onClick={() => pickCategory(item)}>
                          <span>{item.label}</span>
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className={styles.rowMeta}>{items.filter(event => event.category === item.id).length} events</span>
                          <button
                            type="button"
                            className={events.iconButton}
                            onClick={() => removeCategory(item)}
                            disabled={!!busy || used || categories.length <= 1}
                            aria-label={`Delete ${item.label}`}
                            title={used ? 'Move events to another category before deleting this category.' : categories.length <= 1 ? 'At least one category must remain.' : 'Delete category'}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
