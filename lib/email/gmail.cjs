'use strict';

const nodemailer = require('nodemailer');
const { createEventTicketImage } = require('./event-ticket.cjs');

const DEFAULT_EMAIL_SUBJECT = 'Registration confirmed: {{eventTitle}}';
const DEFAULT_EMAIL_BODY = [
  'Hi {{name}},',
  '',
  'You are registered for {{eventTitle}}.',
  'Date: {{eventDate}}',
  'Time: {{eventTime}}',
  'Location: {{location}}',
  'Ticket number: {{ticketNumber}}',
  '',
  '{{qrCode}}',
  '',
  '- TOP-X'
].join('\n');
const QR_EMAIL_NOTICE = 'Your unique QR ticket is attached. Please show it at check-in.';

function formatEventDateTime(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!match) return { date: 'To be announced', time: 'To be announced' };
  return {
    date: `${match[3]}/${match[2]}/${match[1]}`,
    time: match[4] ? `${match[4]}:${match[5]}` : 'To be announced'
  };
}

function ensureEventTimePlaceholder(template) {
  const text = String(template || '');
  if (/\{\{\s*eventTime\s*\}\}/.test(text)) return text;
  const dateLine = /^([ \t]*Date:[ \t]*\{\{\s*eventDate\s*\}\}[ \t]*)$/m;
  if (dateLine.test(text)) return text.replace(dateLine, '$1\nTime: {{eventTime}}');
  return `${text.trimEnd()}\nTime: {{eventTime}}`;
}

function getRegistrationName(event, registration) {
  const values = registration.values || {};
  const field = (event.fields || []).find(item =>
    item.type !== 'email' && /name/i.test(`${item.key} ${item.label}`)
  );
  const name = field ? values[field.key] : values.full_name || values.name;
  return String(name || registration.email || 'there');
}

function renderEventRegistrationTemplate(template, event, registration) {
  const eventDateTime = formatEventDateTime(event.startsAt);
  const tokens = {
    name: getRegistrationName(event, registration),
    email: registration.email || '',
    eventTitle: event.title || 'TOP-X event',
    eventDate: eventDateTime.date,
    eventTime: eventDateTime.time,
    location: event.location || 'To be announced',
    ticketNumber: registration.ticketNumber || '',
    registrationId: registration.id || '',
    qrCode: event.includeTicketQr === false ? '' : QR_EMAIL_NOTICE
  };
  return ensureEventTimePlaceholder(template).replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9]*)\s*\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(tokens, key) ? String(tokens[key]) : match
  );
}

function isGmailDailyLimitError(error) {
  const details = [];
  const seen = new Set();
  for (let current = error; current && typeof current === 'object' && !seen.has(current); current = current.cause) {
    seen.add(current);
    for (const key of ['message', 'code', 'response', 'responseCode']) {
      const value = current[key];
      if (typeof value === 'string' || typeof value === 'number') details.push(String(value));
    }
  }
  const text = details.join(' ');
  return /\b5\.4\.5\b/i.test(text)
    || /daily user sending quota exceeded/i.test(text)
    || /reached a limit for sending (?:mail|email)/i.test(text)
    || /daily.{0,80}(?:sending|mail|email).{0,60}(?:quota|limit)/i.test(text)
    || /(?:quota|limit).{0,60}(?:exceeded|reached)/i.test(text);
}

async function sendEventRegistrationEmail({
  event,
  registration,
  env = process.env,
  createTransportImpl = nodemailer.createTransport
}) {
  const gmailUser = String(env.GMAIL_USER || '').trim();
  const appPassword = String(env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
  const fromName = String(env.EMAIL_FROM_NAME || 'TOP-X Events').trim();
  if (!gmailUser || !appPassword) {
    throw new Error('Email delivery is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD.');
  }
  if (typeof createTransportImpl !== 'function') {
    throw new Error('Gmail SMTP email delivery is unavailable in this runtime.');
  }

  const subject = renderEventRegistrationTemplate(
    event.emailSubject || DEFAULT_EMAIL_SUBJECT,
    event,
    registration
  ).replace(/[\r\n]+/g, ' ').trim().slice(0, 150);
  let text = renderEventRegistrationTemplate(
    event.emailBody || DEFAULT_EMAIL_BODY,
    event,
    registration
  ).slice(0, 10000);
  if (event.includeTicketQr === false) {
    text = text.replace(QR_EMAIL_NOTICE, '').trim();
  }
  const ticketNumber = String(registration.ticketNumber || '');
  if (!ticketNumber) throw new Error('This registration does not have a ticket number.');

  const attachments = event.includeTicketQr === false
    ? []
    : [{
        filename: `${ticketNumber}.png`,
        content: await createEventTicketImage(ticketNumber, event),
        contentType: 'image/png'
      }];
  const transporter = createTransportImpl({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: gmailUser,
      pass: appPassword
    },
  });
  let result;
  try {
    result = await transporter.sendMail({
      from: { name: fromName, address: gmailUser },
      to: registration.email,
      subject: subject || DEFAULT_EMAIL_SUBJECT,
      text,
      attachments
    });
  } finally {
    if (typeof transporter.close === 'function') transporter.close();
  }

  const accepted = Array.isArray(result.accepted) ? result.accepted : [];
  if (!accepted.some(address => String(address).toLowerCase() === String(registration.email).toLowerCase())) {
    const rejectedError = Array.isArray(result.rejectedErrors) ? result.rejectedErrors[0] : null;
    const error = new Error(`Gmail SMTP did not accept the recipient ${registration.email}.`);
    if (rejectedError && typeof rejectedError === 'object') {
      for (const key of ['code', 'response', 'responseCode', 'command']) {
        if (rejectedError[key] != null) error[key] = rejectedError[key];
      }
      error.cause = rejectedError;
    }
    throw error;
  }
  if (typeof result.messageId !== 'string' || !result.messageId) {
    throw new Error('Gmail SMTP did not return a message ID.');
  }
  return { providerId: result.messageId, status: 'sent' };
}

module.exports = {
  DEFAULT_EMAIL_SUBJECT,
  DEFAULT_EMAIL_BODY,
  formatEventDateTime,
  ensureEventTimePlaceholder,
  renderEventRegistrationTemplate,
  isGmailDailyLimitError,
  sendEventRegistrationEmail
};
