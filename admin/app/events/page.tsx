'use client';

import { useEffect, useState } from 'react';
import { AdminLayout } from '../../src/components/AdminLayout';
import { checkInEventRegistration, exportEventRegistrations, getEventRegistrations, getEvents, saveEvent, deleteEvent, sendEventRegistrationEmail, sendAllEventRegistrationEmails } from '../../src/services/api';
import { EventField, EventFieldType, EventRecord, EventRegistration } from '../../src/types';
import { CalendarDays, Check, CircleAlert, Download, Plus, QrCode, ScanLine, Search, Send, Trash2, X } from 'lucide-react';
import { AttendanceScanner } from './AttendanceScanner';
import styles from './events.module.css';

const defaultFields: EventField[] = [
  { id: 'full-name', key: 'full_name', label: 'Full name', type: 'text', required: true, options: [] },
  { id: 'email-address', key: 'email', label: 'Email address', type: 'email', required: true, options: [] },
  { id: 'phone-number', key: 'phone', label: 'Phone number', type: 'phone', required: false, options: [] }
];

const defaultEmailSubject = 'Registration confirmed: {{eventTitle}}';
const defaultEmailBody = [
  'Hi {{name}},',
  '',
  'You are registered for {{eventTitle}}.',
  'Date: {{eventDate}}',
  'Location: {{location}}',
  'Ticket number: {{ticketNumber}}',
  '',
  '{{qrCode}}',
  '',
  '- TOP-X'
].join('\n');

async function compressImageToJpeg(file: File, targetBytes: number, maxBytes = targetBytes) {
  const bitmap = await createImageBitmap(file);
  try {
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser could not prepare this image.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let quality = 0.82;
    let blob: Blob | null = null;
    for (let attempt = 0; attempt < 7; attempt++) {
      blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= targetBytes) break;
      quality = Math.max(0.45, quality - 0.08);
    }
    if (!blob || blob.size > maxBytes) {
      throw new Error('This image could not be compressed small enough. Choose a simpler or smaller image.');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the compressed image.'));
      reader.onerror = () => reject(new Error('Could not read the compressed image.'));
      reader.readAsDataURL(blob);
    });
    return { dataUrl, width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

type EventForm = {
  title: string;
  description: string;
  location: string;
  startsDate: string;
  startsTime: string;
  imageUrl: string;
  imageData: string;
  ticketPrefix: string;
  includeTicketQr: boolean;
  ticketTemplateData: string;
  ticketQrX: number;
  ticketQrY: number;
  ticketQrSize: number;
  eventUrl: string;
  eventLinkType: 'linkedin' | 'custom';
  eventLinkLabel: string;
  status: 'open' | 'closed';
  showOnWebsite: boolean;
  fields: EventField[];
  emailMode: 'immediate' | 'scheduled' | 'manual';
  emailScheduledAt: string;
  emailSubject: string;
  emailBody: string;
};

function dateTimeLocalValue(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function eventDateValue(value: string) {
  return String(value || '').match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || '';
}

function eventTimeValue(value: string) {
  return String(value || '').match(/[T ](\d{2}:\d{2})/)?.[1] || '';
}

function formatEventDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : 'To be announced';
}

function ensureEventTimePlaceholder(template: string) {
  if (/\{\{\s*eventTime\s*\}\}/.test(template)) return template;
  const dateLine = /^([ \t]*Date:[ \t]*\{\{\s*eventDate\s*\}\}[ \t]*)$/m;
  if (dateLine.test(template)) return template.replace(dateLine, '$1\nTime: {{eventTime}}');
  return `${template.trimEnd()}\nTime: {{eventTime}}`;
}

function blankEvent(): EventForm {
  return {
    title: '',
    description: '',
    location: '',
    startsDate: '',
    startsTime: '',
    imageUrl: '',
    imageData: '',
    ticketPrefix: 'TOPX',
    includeTicketQr: true,
    ticketTemplateData: '',
    ticketQrX: 50,
    ticketQrY: 50,
    ticketQrSize: 38,
    eventUrl: '',
    eventLinkType: 'custom',
    eventLinkLabel: 'Event details',
    status: 'open',
    showOnWebsite: true,
    fields: defaultFields.map(field => ({ ...field })),
    emailMode: 'immediate',
    emailScheduledAt: '',
    emailSubject: defaultEmailSubject,
    emailBody: defaultEmailBody
  };
}

function eventToForm(event: EventRecord): EventForm {
  const storedMode = event.emailMode || 'immediate';
  const storedSchedule = event.emailScheduledAt || '';
  const scheduleIsFuture = Number.isFinite(Date.parse(storedSchedule)) && Date.parse(storedSchedule) > Date.now();
  const emailMode = storedMode === 'scheduled' && !scheduleIsFuture ? 'immediate' : storedMode;
  return {
    title: event.title,
    description: event.description || '',
    location: event.location || '',
    startsDate: eventDateValue(event.startsAt),
    startsTime: eventTimeValue(event.startsAt),
    imageUrl: event.imageUrl || '',
    imageData: event.imageData || '',
    ticketPrefix: event.ticketPrefix || 'TOPX',
    includeTicketQr: event.includeTicketQr !== false,
    ticketTemplateData: event.ticketTemplateData || '',
    ticketQrX: typeof event.ticketQrX === 'number' && Number.isInteger(event.ticketQrX) ? event.ticketQrX : 50,
    ticketQrY: typeof event.ticketQrY === 'number' && Number.isInteger(event.ticketQrY) ? event.ticketQrY : 50,
    ticketQrSize: typeof event.ticketQrSize === 'number' && Number.isInteger(event.ticketQrSize) ? event.ticketQrSize : 38,
    eventUrl: event.eventUrl || '',
    eventLinkType: event.eventLinkType === 'linkedin' ? 'linkedin' : 'custom',
    eventLinkLabel: event.eventLinkLabel || 'Event details',
    status: event.status || 'open',
    showOnWebsite: event.showOnWebsite !== false,
    fields: event.fields.map(field => ({ ...field, options: [...(field.options || [])] })),
    emailMode,
    emailScheduledAt: emailMode === 'scheduled' ? dateTimeLocalValue(storedSchedule) : '',
    emailSubject: event.emailSubject || defaultEmailSubject,
    emailBody: ensureEventTimePlaceholder(event.emailBody || defaultEmailBody)
  };
}

export default function EventsAdminPage() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<EventForm>(blankEvent);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [search, setSearch] = useState('');
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingRegistrations, setLoadingRegistrations] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [compressingImage, setCompressingImage] = useState(false);
  const [preparingTicketTemplate, setPreparingTicketTemplate] = useState(false);
  const [ticketTemplateSize, setTicketTemplateSize] = useState<{ width: number; height: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [sendingRegistrationId, setSendingRegistrationId] = useState('');
  const [queueingAllEmails, setQueueingAllEmails] = useState(false);
  const [attendanceScannerOpen, setAttendanceScannerOpen] = useState(false);
  const [bulkEmailScope, setBulkEmailScope] = useState<'all' | 'sent' | 'unsent'>('unsent');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedEvent = events.find(event => event.id === selectedId) || null;
  const ticketQrPreview = ticketTemplateSize && form.ticketTemplateData
    ? (() => {
      const { width, height } = ticketTemplateSize;
      const side = Math.min(width, height) * form.ticketQrSize / 100;
      return {
        width: side / width * 100,
        x: clamp(form.ticketQrX, side / width * 50, 100 - side / width * 50),
        y: clamp(form.ticketQrY, side / height * 50, 100 - side / height * 50)
      };
    })()
    : null;

  useEffect(() => {
    let active = true;
    getEvents()
      .then(result => {
        if (!active) return;
        const items = result.events || [];
        setEvents(items);
        if (items.length) {
          setSelectedId(items[0].id);
          setForm(eventToForm(items[0]));
        }
      })
      .catch(err => { if (active) setError(err.message || 'Could not load events.'); })
      .finally(() => { if (active) setLoadingEvents(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setRegistrations([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingRegistrations(true);
      getEventRegistrations(selectedId, search)
        .then(result => { if (active) setRegistrations(result.registrations || []); })
        .catch(err => { if (active) setError(err.message || 'Could not load registrations.'); })
        .finally(() => { if (active) setLoadingRegistrations(false); });
    }, search ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [selectedId, search]);

  const startNewEvent = () => {
    setSelectedId('');
    setForm(blankEvent());
    setTicketTemplateSize(null);
    setSearch('');
    setError('');
    setNotice('');
  };

  const chooseEvent = (event: EventRecord) => {
    setSelectedId(event.id);
    setForm(eventToForm(event));
    setTicketTemplateSize(null);
    setSearch('');
    setError('');
    setNotice('');
  };

  const updateField = (id: string, updates: Partial<EventField>) => {
    setForm(current => ({
      ...current,
      fields: current.fields.map(field => field.id === id ? { ...field, ...updates } : field)
    }));
  };

  const addField = () => {
    if (form.fields.length >= 30) {
      setError('An event can have at most 30 registration fields.');
      return;
    }
    const id = `field-${crypto.randomUUID()}`;
    setForm(current => ({
      ...current,
      fields: [...current.fields, { id, key: `field_${id.slice(6).replace(/-/g, '')}`, label: '', type: 'text', required: false, options: [] }]
    }));
    setError('');
  };

  const removeField = (field: EventField) => {
    if (field.type === 'email') return;
    setForm(current => ({ ...current, fields: current.fields.filter(item => item.id !== field.id) }));
  };

  const handleImageFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Choose an image smaller than 12 MB.');
      return;
    }

    setError('');
    setCompressingImage(true);
    try {
      const image = await compressImageToJpeg(file, 500 * 1024, 600 * 1024);
      setForm(current => ({ ...current, imageData: image.dataUrl, imageUrl: '' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare the selected image.');
    } finally {
      setCompressingImage(false);
    }
  };

  const handleTicketTemplateFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP ticket template.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Choose a ticket template smaller than 12 MB.');
      return;
    }

    setError('');
    setPreparingTicketTemplate(true);
    try {
      const image = await compressImageToJpeg(file, 500 * 1024);
      if (Math.min(image.width, image.height) < 320) {
        throw new Error('Ticket templates must be at least 320 pixels on their shortest side.');
      }
      setForm(current => ({ ...current, ticketTemplateData: image.dataUrl }));
      setTicketTemplateSize({ width: image.width, height: image.height });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare the ticket template.');
    } finally {
      setPreparingTicketTemplate(false);
    }
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const fields = form.fields.map(field => ({
        ...field,
        key: field.type === 'email' ? 'email' : field.key,
        options: field.type === 'select' ? field.options : []
      }));
      const emailScheduledAt = form.emailMode === 'scheduled'
        ? new Date(form.emailScheduledAt).toISOString()
        : '';
      const { startsDate, startsTime, ...eventForm } = form;
      const startsAt = startsDate ? `${startsDate}${startsTime ? `T${startsTime}` : ''}` : '';
      const result = await saveEvent({ ...eventForm, startsAt, emailScheduledAt, fields }, selectedId || undefined);
      const saved = { ...result.event, registrationCount: selectedEvent?.registrationCount || 0 };
      setEvents(current => selectedId
        ? current.map(item => item.id === selectedId ? saved : item)
        : [saved, ...current]);
      setSelectedId(saved.id);
      setForm(eventToForm(saved));
      setNotice('Event settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the event.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId || !selectedEvent) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete "${selectedEvent.title}"?\n\nThis will permanently delete this event and its registrations.`
    );
    if (!confirmed) return;

    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await deleteEvent(selectedId);
      const remainingEvents = events.filter(item => item.id !== selectedId);
      setEvents(remainingEvents);
      if (remainingEvents.length) {
        setSelectedId(remainingEvents[0].id);
        setForm(eventToForm(remainingEvents[0]));
      } else {
        startNewEvent();
      }
      setNotice(`Event "${selectedEvent.title}" has been deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the event.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = async () => {
    if (!selectedId || !selectedEvent) return;
    setError('');
    setNotice('');
    setExporting(true);
    try {
      const response = await exportEventRegistrations(selectedId);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `CSV export failed (${response.status}).`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const filename = selectedEvent.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
      anchor.href = url;
      anchor.download = `${filename}-registrations.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice('Downloaded a CSV containing all registrations for this event.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleSendRegistrationEmail = async (registration: EventRegistration) => {
    if (!selectedId) return;
    setSendingRegistrationId(registration.id);
    setError('');
    setNotice('');
    try {
      await sendEventRegistrationEmail(selectedId, registration.id);
      setRegistrations(current => current.map(item => item.id === registration.id
        ? { ...item, emailStatus: 'sent', emailSentAt: new Date().toISOString(), emailError: '', emailRetryAfter: '' }
        : item));
      setNotice(`Confirmation email sent to ${registration.email}.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not send this confirmation email.';
      setError(message);
      try {
        const result = await getEventRegistrations(selectedId, search);
        setRegistrations(result.registrations || []);
      } catch (refreshError) {
        const refreshMessage = refreshError instanceof Error ? refreshError.message : 'Could not refresh registration status.';
        setError(`${message} ${refreshMessage}`);
      }
    } finally {
      setSendingRegistrationId('');
    }
  };

  const handleSendAllRegistrationEmails = async () => {
    if (!selectedId || !selectedEvent) return;
    const total = selectedEvent.registrationCount || 0;
    if (!total) return;
    const confirmation = bulkEmailScope === 'all'
      ? `Queue confirmation emails for all ${total} registrations? Candidates who have already received one will get another email.`
      : bulkEmailScope === 'sent'
        ? 'Resend confirmation emails only to candidates who have already received one?'
        : 'Queue confirmation emails only for candidates who have not yet received one?';
    if (!window.confirm(confirmation)) return;
    setQueueingAllEmails(true);
    setError('');
    setNotice('');
    try {
      const result = await sendAllEventRegistrationEmails(selectedId, bulkEmailScope);
      setNotice(`${result.queued} confirmation emails queued. They will be sent in batches as the scheduler runs.`);
      try {
        const refreshed = await getEventRegistrations(selectedId, search);
        setRegistrations(refreshed.registrations || []);
      } catch (refreshError) {
        const message = refreshError instanceof Error ? refreshError.message : 'Could not refresh registration status.';
        setError(message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not queue confirmation emails.');
    } finally {
      setQueueingAllEmails(false);
    }
  };

  const handleCheckIn = async (ticketNumber: string) => {
    if (!selectedId) throw new Error('Select an event before checking in a ticket.');
    const result = await checkInEventRegistration(selectedId, ticketNumber);
    setRegistrations(current => current.map(registration => registration.id === result.attendee.id
      ? { ...registration, checkedInAt: result.checkedInAt }
      : registration));
    return result;
  };

  const typeOptions: Array<{ value: EventFieldType; label: string }> = [
    { value: 'text', label: 'Short text' },
    { value: 'email', label: 'Email' },
    { value: 'phone', label: 'Phone' },
    { value: 'number', label: 'Number' },
    { value: 'textarea', label: 'Long text' },
    { value: 'select', label: 'Dropdown' },
    { value: 'checkbox', label: 'Checkbox' }
  ];

  return (
    <AdminLayout title="Event Registration">
      <div className={styles.page}>
        <div className={styles.pageHeader}>
          <div>
            <span className={styles.eyebrow}>COMMUNITY OPERATIONS</span>
            <h1><CalendarDays size={25} /> Event Registration</h1>
            <p>Create events, configure their registration forms, and review submissions.</p>
          </div>
          <button className={styles.primaryButton} type="button" onClick={startNewEvent}><Plus size={17} /> New event</button>
        </div>

        {error ? <div className={styles.errorBanner} role="alert"><CircleAlert size={17} />{error}</div> : null}
        {notice ? <div className={styles.successBanner} role="status"><Check size={17} />{notice}</div> : null}

        <div className={styles.columns}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div><h2>Event setup</h2><p>Configure what visitors see and what they must provide.</p></div>
              {events.length ? (
                <select className={styles.eventSelect} value={selectedId} onChange={event => {
                  const selected = events.find(item => item.id === event.target.value);
                  if (selected) chooseEvent(selected);
                }}>
                  {events.map(event => <option key={event.id} value={event.id}>{event.title}</option>)}
                </select>
              ) : null}
            </div>

            <form onSubmit={handleSave}>
              <div className={styles.formGrid}>
                <label className={styles.control}>
                  <span>Event name *</span>
                  <input required maxLength={120} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} />
                </label>
                <label className={styles.control}>
                  <span>Event date (DD/MM/YYYY)</span>
                  <input type="date" value={form.startsDate} onChange={event => setForm(current => ({ ...current, startsDate: event.target.value }))} />
                  {form.startsDate ? <small>{formatEventDate(form.startsDate)}</small> : null}
                </label>
                <label className={styles.control}>
                  <span>Event time</span>
                  <input type="time" value={form.startsTime} onChange={event => setForm(current => ({ ...current, startsTime: event.target.value }))} />
                </label>
                <label className={styles.control}>
                  <span>Location</span>
                  <input maxLength={200} value={form.location} onChange={event => setForm({ ...form, location: event.target.value })} placeholder="Venue or online" />
                </label>
                <label className={styles.control}>
                  <span>Registration</span>
                  <select value={form.status} onChange={event => setForm({ ...form, status: event.target.value as 'open' | 'closed' })}>
                    <option value="open">Open (accepting entries)</option>
                    <option value="closed">Closed (no new entries)</option>
                  </select>
                </label>
                <label className={styles.control}>
                  <span>Website visibility</span>
                  <select
                    value={form.showOnWebsite ? 'visible' : 'hidden'}
                    onChange={event => setForm({ ...form, showOnWebsite: event.target.value === 'visible' })}
                  >
                    <option value="visible">Show on website</option>
                    <option value="hidden">Hide from website (admin panel only)</option>
                  </select>
                </label>
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Description</span>
                  <textarea maxLength={3000} rows={3} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} />
                </label>
              </div>

              <div className={styles.fieldsHeading}>
                <div><h3>Event image &amp; link</h3><p>Upload an image directly or paste an image URL. Add an optional destination such as your LinkedIn event page.</p></div>
              </div>
              <div className={styles.formGrid}>
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Upload event image (JPG, PNG, or WebP)</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageFile} disabled={compressingImage} />
                </label>
                {compressingImage ? <p className={`${styles.helpText} ${styles.fullWidth}`}>Preparing image…</p> : null}
                {form.imageData ? (
                  <button className={`${styles.secondaryButton} ${styles.fullWidth}`} type="button" onClick={() => setForm(current => ({ ...current, imageData: '' }))}>Remove uploaded image</button>
                ) : null}
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Or use an event image URL</span>
                  <input type="url" maxLength={2048} value={form.imageUrl} onChange={event => setForm({ ...form, imageUrl: event.target.value, imageData: '' })} placeholder="https://example.com/event-image.jpg" />
                </label>
                {form.imageData || form.imageUrl ? (
                  <div className={`${styles.imagePreview} ${styles.fullWidth}`}>
                    <img src={form.imageData || form.imageUrl} alt="Preview of the event image" onError={event => { event.currentTarget.hidden = true; }} onLoad={event => { event.currentTarget.hidden = false; }} />
                    <span>Image preview</span>
                  </div>
                ) : null}
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Event information URL</span>
                  <input type="url" maxLength={2048} value={form.eventUrl} onChange={event => setForm({ ...form, eventUrl: event.target.value })} placeholder="https://www.linkedin.com/events/…" />
                </label>
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Public link name</span>
                  <select value={form.eventLinkType} onChange={event => setForm({ ...form, eventLinkType: event.target.value as 'linkedin' | 'custom' })}>
                    <option value="linkedin">LinkedIn profile</option>
                    <option value="custom">Custom name</option>
                  </select>
                </label>
                {form.eventLinkType === 'custom' ? (
                  <label className={`${styles.control} ${styles.fullWidth}`}>
                    <span>Custom link name</span>
                    <input maxLength={40} value={form.eventLinkLabel} onChange={event => setForm({ ...form, eventLinkLabel: event.target.value })} placeholder="e.g. View event details" />
                  </label>
                ) : null}
              </div>

              <div className={styles.fieldsHeading}>
                <div><h3>Registration fields</h3><p>Add or remove fields and choose which are required.</p></div>
                <button className={styles.secondaryButton} type="button" onClick={addField}><Plus size={15} /> Add field</button>
              </div>
              <div className={styles.fieldList}>
                {form.fields.map(field => (
                  <div className={styles.fieldRow} key={field.id}>
                    <label className={styles.control}>
                      <span>Field label</span>
                      <input
                        required
                        maxLength={80}
                        value={field.label}
                        onChange={event => updateField(field.id, { label: event.target.value })}
                        placeholder="e.g. College"
                      />
                    </label>
                    <label className={styles.control}>
                      <span>Type</span>
                      <select
                        value={field.type}
                        disabled={field.type === 'email'}
                        onChange={event => {
                          const type = event.target.value as EventFieldType;
                          updateField(field.id, { type, options: [], required: type === 'email' || field.required });
                        }}
                      >
                        {typeOptions.filter(option => option.value !== 'email' || field.type === 'email').map(option => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                    {field.type === 'select' ? (
                      <label className={styles.control}>
                        <span>Options (comma-separated)</span>
                        <input
                          required
                          value={field.options.join(', ')}
                          onChange={event => updateField(field.id, { options: event.target.value.split(',').map(option => option.trim()).filter(Boolean) })}
                          placeholder="Student, Professional"
                        />
                      </label>
                    ) : <div className={styles.controlSpacer} />}
                    <label className={styles.requiredToggle}>
                      <input
                        type="checkbox"
                        checked={field.required}
                        disabled={field.type === 'email'}
                        onChange={event => updateField(field.id, { required: event.target.checked })}
                      />
                      Required
                    </label>
                    <button className={styles.iconButton} type="button" onClick={() => removeField(field)} disabled={field.type === 'email'} aria-label={`Remove ${field.label || 'field'}`} title={field.type === 'email' ? 'Email is required for duplicate checking' : 'Remove field'}>
                      <X size={17} />
                    </button>
                  </div>
                ))}
              </div>
              <p className={styles.helpText}>Email is required to identify each registration.</p>
              <div className={styles.fieldsHeading}>
                <div>
                  <h3>Ticket number &amp; QR design</h3>
                  <p>Each new registration gets this event prefix and a unique four-digit random suffix.</p>
                </div>
              </div>
              <div className={styles.formGrid}>
                <label className={`${styles.ticketQrToggle} ${styles.fullWidth}`}>
                  <input
                    type="checkbox"
                    checked={form.includeTicketQr}
                    onChange={event => setForm(current => ({ ...current, includeTicketQr: event.target.checked }))}
                  />
                  Attach the QR ticket to confirmation emails
                </label>
                <p className={`${styles.helpText} ${styles.fullWidth}`}>
                  When disabled, the email still includes the ticket number but no QR image is generated or attached.
                </p>
                <label className={styles.control}>
                  <span>Ticket prefix</span>
                  <input
                    required
                    maxLength={16}
                    pattern="[A-Za-z0-9]{2,16}"
                    value={form.ticketPrefix}
                    onChange={event => setForm(current => ({
                      ...current,
                      ticketPrefix: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                    }))}
                    placeholder="TOPX"
                  />
                </label>
                <div className={styles.ticketFormatPreview}>
                  Example: <code>{`${form.ticketPrefix || 'TOPX'}-1234`}</code>
                </div>
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Upload ticket template (JPG, PNG, or WebP)</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleTicketTemplateFile}
                    disabled={preparingTicketTemplate || saving}
                  />
                </label>
                {preparingTicketTemplate ? (
                  <p className={`${styles.helpText} ${styles.fullWidth}`}>Preparing ticket template…</p>
                ) : null}
                {form.ticketTemplateData ? (
                  <>
                    <button
                      className={`${styles.secondaryButton} ${styles.fullWidth}`}
                      type="button"
                      onClick={() => {
                        setForm(current => ({ ...current, ticketTemplateData: '' }));
                        setTicketTemplateSize(null);
                      }}
                    >
                      Remove ticket template
                    </button>
                    <div className={`${styles.ticketTemplatePreview} ${styles.fullWidth}`}>
                      <img
                        src={form.ticketTemplateData}
                        alt="Ticket template preview"
                        onLoad={event => setTicketTemplateSize({
                          width: event.currentTarget.naturalWidth,
                          height: event.currentTarget.naturalHeight
                        })}
                      />
                      {ticketQrPreview ? (
                        <div
                          className={styles.ticketQrOverlay}
                          style={{
                            left: `${ticketQrPreview.x}%`,
                            top: `${ticketQrPreview.y}%`,
                            width: `${ticketQrPreview.width}%`
                          }}
                          role="img"
                          aria-label="QR code placement preview"
                        >
                          <QrCode aria-hidden="true" />
                        </div>
                      ) : null}
                    </div>
                    <label className={styles.control}>
                      <span>QR horizontal center: {form.ticketQrX}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={form.ticketQrX}
                        onChange={event => setForm(current => ({ ...current, ticketQrX: Number(event.target.value) }))}
                      />
                    </label>
                    <label className={styles.control}>
                      <span>QR vertical center: {form.ticketQrY}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={form.ticketQrY}
                        onChange={event => setForm(current => ({ ...current, ticketQrY: Number(event.target.value) }))}
                      />
                    </label>
                    <label className={styles.control}>
                      <span>QR panel size: {form.ticketQrSize}% of shorter edge</span>
                      <input
                        type="range"
                        min={30}
                        max={65}
                        value={form.ticketQrSize}
                        onChange={event => setForm(current => ({ ...current, ticketQrSize: Number(event.target.value) }))}
                      />
                    </label>
                    <p className={`${styles.helpText} ${styles.fullWidth}`}>
                      Use a template with clear space for the QR. The final image attaches to each confirmation email, with the QR generated from that registration’s ticket number.
                    </p>
                  </>
                ) : (
                  <p className={`${styles.helpText} ${styles.fullWidth}`}>
                    Without a template, confirmation emails continue to attach a plain QR image. Each prefix supports up to 10,000 unique ticket numbers. Templates must be at least 320 pixels on the shorter side and under 500 KB after compression.
                  </p>
                )}
              </div>
              <div className={styles.fieldsHeading}>
                <div>
                  <h3>Confirmation emails</h3>
                  <p>Choose when the confirmation is sent and customize the message for this event.</p>
                </div>
              </div>
              <div className={styles.formGrid}>
                <label className={styles.control}>
                  <span>Delivery timing</span>
                  <select
                    value={form.emailMode}
                    onChange={event => {
                      const emailMode = event.target.value as EventForm['emailMode'];
                      setForm(current => ({
                        ...current,
                        emailMode,
                        emailScheduledAt: emailMode === 'scheduled' ? current.emailScheduledAt : ''
                      }));
                    }}
                  >
                    <option value="immediate">Send immediately after registration</option>
                    <option value="scheduled">Send at a scheduled date and time</option>
                    <option value="manual">Hold for an admin to send later</option>
                  </select>
                </label>
                {form.emailMode === 'scheduled' ? (
                  <label className={styles.control}>
                    <span>Send date and time</span>
                    <input
                      type="datetime-local"
                      required
                      min={dateTimeLocalValue(new Date().toISOString())}
                      value={form.emailScheduledAt}
                      onChange={event => setForm(current => ({ ...current, emailScheduledAt: event.target.value }))}
                    />
                  </label>
                ) : null}
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Email subject</span>
                  <input
                    required
                    maxLength={150}
                    value={form.emailSubject}
                    onChange={event => setForm(current => ({ ...current, emailSubject: event.target.value }))}
                  />
                </label>
                <label className={`${styles.control} ${styles.fullWidth}`}>
                  <span>Email message</span>
                  <textarea
                    required
                    maxLength={6000}
                    rows={8}
                    value={form.emailBody}
                    onChange={event => setForm(current => ({ ...current, emailBody: event.target.value }))}
                  />
                </label>
                <div className={`${styles.emailHelp} ${styles.fullWidth}`}>
                  <p>
                    Placeholders: <code>{'{{name}}'}</code>, <code>{'{{email}}'}</code>, <code>{'{{eventTitle}}'}</code>,{' '}
                    <code>{'{{eventDate}}'}</code>, <code>{'{{eventTime}}'}</code>, <code>{'{{location}}'}</code>,{' '}
                    <code>{'{{ticketNumber}}'}</code>,{' '}
                    <code>{'{{qrCode}}'}</code>.
                  </p>
                  <p>The event time is added on its own line, including for older email templates.</p>
                  <p>{form.includeTicketQr
                    ? 'Every registration gets a unique ticket number and a matching QR code attached to the email.'
                    : 'The ticket number remains in the email, but no QR code is attached.'}</p>
                  {form.emailMode === 'scheduled' ? <p>Scheduled messages are processed about every five minutes.</p> : null}
                  {form.emailMode === 'manual' ? <p>Use “Send now” beside a registration when you are ready.</p> : null}
                  <div className={styles.emailPreview}>
                    <strong>Preview</strong>
                    <b>{form.emailSubject.replace(/\{\{\s*eventTitle\s*\}\}/g, form.title || 'Event title')}</b>
                    <pre>{ensureEventTimePlaceholder(form.emailBody)
                      .replace(/\{\{\s*name\s*\}\}/g, 'Alex Morgan')
                      .replace(/\{\{\s*email\s*\}\}/g, 'alex@example.com')
                      .replace(/\{\{\s*eventTitle\s*\}\}/g, form.title || 'Event title')
                      .replace(/\{\{\s*eventDate\s*\}\}/g, formatEventDate(form.startsDate))
                      .replace(/\{\{\s*eventTime\s*\}\}/g, form.startsTime || 'To be announced')
                      .replace(/\{\{\s*location\s*\}\}/g, form.location || 'To be announced')
                      .replace(/\{\{\s*ticketNumber\s*\}\}/g, `${form.ticketPrefix || 'TOPX'}-1234`)
                      .replace(/\{\{\s*qrCode\s*\}\}/g, form.includeTicketQr ? 'Your unique QR ticket is attached. Please show it at check-in.' : '')
                      .replace(/Your unique QR ticket is attached\. Please show it at check-in\./g, form.includeTicketQr ? 'Your unique QR ticket is attached. Please show it at check-in.' : '')}</pre>
                  </div>
                </div>
              </div>
              <div className={styles.formActions}>
                {selectedId ? (
                  <button
                    className={styles.dangerButton}
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting || saving || loadingEvents}
                    title="Permanently delete this event and all its registrations"
                  >
                    <Trash2 size={15} />
                    {deleting ? 'Deleting…' : 'Delete event'}
                  </button>
                ) : <div />}
                <button className={styles.primaryButton} type="submit" disabled={saving || deleting || loadingEvents || compressingImage || preparingTicketTemplate}>
                  {compressingImage || preparingTicketTemplate ? 'Preparing image…' : saving ? 'Saving…' : selectedId ? 'Save event' : 'Create event'}
                </button>
              </div>
            </form>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div><h2>Registrations</h2><p>{selectedEvent ? `${selectedEvent.registrationCount || 0} total for ${selectedEvent.title}` : 'Create an event to start collecting registrations.'}</p></div>
            </div>
            {selectedEvent ? (
              <>
                <div className={styles.attendanceToolbar}>
                  <span>
                    <strong>{registrations.filter(registration => registration.checkedInAt).length}</strong>
                    {' checked in out of '}
                    <strong>{registrations.length}</strong>
                    {search ? ' matching registrations' : ' registrations'}
                  </span>
                  <button
                    className={attendanceScannerOpen ? styles.secondaryButton : styles.primaryButton}
                    type="button"
                    onClick={() => setAttendanceScannerOpen(open => !open)}
                  >
                    <ScanLine size={15} /> {attendanceScannerOpen ? 'Close scanner' : 'Open attendance scanner'}
                  </button>
                </div>
                {attendanceScannerOpen ? <AttendanceScanner onCheckIn={handleCheckIn} /> : null}
                <div className={styles.registrationTools}>
                  <label className={styles.searchBox}>
                    <Search size={16} />
                    <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search registration details" />
                  </label>
                  <button className={styles.exportButton} type="button" onClick={handleExport} disabled={exporting}>
                    <Download size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}
                  </button>
                  <select
                    className={styles.eventSelect}
                    aria-label="Bulk email recipients"
                    value={bulkEmailScope}
                    onChange={event => {
                      const scope = event.target.value;
                      setBulkEmailScope(scope === 'all' || scope === 'sent' ? scope : 'unsent');
                    }}
                    disabled={queueingAllEmails}
                  >
                    <option value="unsent">Only not-yet-sent</option>
                    <option value="sent">Only already-sent (resend)</option>
                    <option value="all">Everyone</option>
                  </select>
                  <button
                    className={styles.primaryButton}
                    type="button"
                    onClick={handleSendAllRegistrationEmails}
                    disabled={queueingAllEmails || Boolean(sendingRegistrationId) || !selectedEvent.registrationCount}
                  >
                    <Send size={15} /> {queueingAllEmails ? 'Queueing…' : bulkEmailScope === 'sent' ? 'Resend to already-sent' : bulkEmailScope === 'all' ? 'Send to everyone' : 'Send to not-yet-sent'}
                  </button>
                </div>
                <p className={styles.csvHelp}>
                  Choose already-sent candidates to resend, candidates without a sent confirmation, or everyone. Emails are queued and delivered in batches.
                </p>
                {loadingRegistrations ? <p className={styles.emptyState}>Loading registrations…</p> : registrations.length ? (
                  <div className={styles.registrationList}>
                    {registrations.map(registration => (
                      <article className={styles.registrationCard} key={registration.id}>
                        <div className={styles.registrationTop}>
                          <strong>{String(registration.values.full_name || registration.values.name || registration.email)}</strong>
                          <time>{new Date(registration.createdAt).toLocaleString()}</time>
                        </div>
                        <dl>
                          {Object.entries(registration.values || {}).map(([key, value]) => {
                            const field = selectedEvent.fields.find(item => item.key === key);
                            const label = field?.label || key.replace(/_/g, ' ').replace(/\b\w/g, character => character.toUpperCase());
                            const displayValue = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value || '—');
                            return (
                              <div key={key}>
                                <dt>{label}</dt>
                                <dd>{displayValue}</dd>
                              </div>
                            );
                          })}
                        </dl>
                        <div className={styles.registrationEmail}>
                          <span><strong>Ticket:</strong> {registration.ticketNumber || 'Not assigned'}</span>
                          <span className={registration.checkedInAt ? styles.checkedInLabel : styles.notCheckedInLabel}>
                            <strong>Attendance:</strong>{' '}
                            {registration.checkedInAt
                              ? `Checked in at ${new Date(registration.checkedInAt).toLocaleString()}`
                              : 'Not checked in'}
                          </span>
                          <span>
                            <strong>Email:</strong>{' '}
                            <span className={`${styles.emailStatus} ${styles[`emailStatus_${registration.emailStatus || 'legacy'}`]}`}>
                              {registration.emailStatus === 'sent' ? 'Sent'
                                : registration.emailStatus === 'scheduled' ? 'Scheduled'
                                  : registration.emailStatus === 'queued' ? 'Queued to send'
                                  : registration.emailStatus === 'manual' ? 'Waiting for admin'
                                    : registration.emailStatus === 'sending' ? 'Sending'
                                      : registration.emailStatus === 'failed' ? 'Failed'
                                        : 'Not sent'}
                            </span>
                            {registration.emailStatus === 'scheduled' && registration.emailScheduledAt
                              ? ` for ${new Date(registration.emailScheduledAt).toLocaleString()}`
                              : ''}
                          </span>
                          {registration.emailError ? <small>{registration.emailError}</small> : null}
                          {registration.emailRetryAfter ? (
                            <small>
                              Automatic retry after {new Date(registration.emailRetryAfter).toLocaleString()}
                            </small>
                          ) : null}
                          {['manual', 'failed', 'legacy', 'scheduled', 'sent', 'queued'].includes(registration.emailStatus || 'legacy')
                            || (registration.emailStatus === 'sending' && registration.emailStartedAt
                              && Date.now() - Date.parse(registration.emailStartedAt) > 10 * 60 * 1000) ? (
                            <button
                              className={styles.sendEmailButton}
                              type="button"
                              disabled={sendingRegistrationId === registration.id}
                              onClick={() => handleSendRegistrationEmail(registration)}
                            >
                              {sendingRegistrationId === registration.id
                                ? 'Sending…'
                                : registration.emailStatus === 'sent' ? 'Resend email'
                                  : registration.emailStatus === 'failed' || registration.emailStatus === 'sending' ? 'Retry email' : 'Send now'}
                            </button>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className={styles.emptyState}>{search ? 'No registrations match your search.' : 'No registrations yet. Share the public events page to get started.'}</p>
                )}
              </>
            ) : (
              <p className={styles.emptyState}>{loadingEvents ? 'Loading events…' : 'Create an event to view its registrations.'}</p>
            )}
          </section>
        </div>
      </div>
    </AdminLayout>
  );
}
