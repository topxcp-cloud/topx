'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const sharp = require('sharp');
const {
  DEFAULT_EMAIL_BODY,
  DEFAULT_EMAIL_SUBJECT,
  formatEventDateTime,
  isGmailDailyLimitError,
  renderEventRegistrationTemplate,
  sendEventRegistrationEmail
} = require('../lib/email/gmail.cjs');
const {
  createEventTicketImage,
  createTicketNumber,
  normalizeTicketPrefix,
  normalizeTicketSettings
} = require('../lib/email/event-ticket.cjs');

const event = {
  title: 'TOP-X Build Day',
  startsAt: '2026-12-20 10:00',
  location: 'Community Hall',
  fields: [{ key: 'full_name', label: 'Full name', type: 'text' }]
};

function registration(ticketNumber) {
  return {
    id: `registration-${ticketNumber}`,
    email: 'alex@example.com',
    ticketNumber,
    values: { full_name: 'Alex Morgan' }
  };
}

test('event templates personalize registration details and keep unknown placeholders visible', () => {
  const rendered = renderEventRegistrationTemplate(
    '{{name}} {{email}} {{eventTitle}} {{eventDate}} {{eventTime}} {{location}} {{ticketNumber}} {{qrCode}} {{unknown}}',
    event,
    registration('TOPX-ABC123')
  );
  assert.equal(
    rendered,
    'Alex Morgan alex@example.com TOP-X Build Day 20/12/2026 10:00 Community Hall TOPX-ABC123 Your unique QR ticket is attached. Please show it at check-in. {{unknown}}'
  );
  assert.match(DEFAULT_EMAIL_SUBJECT, /{{eventTitle}}/);
  assert.match(DEFAULT_EMAIL_BODY, /{{ticketNumber}}/);
  assert.match(DEFAULT_EMAIL_BODY, /{{eventTime}}/);
  assert.deepEqual(formatEventDateTime('2026-12-20'), { date: '20/12/2026', time: 'To be announced' });
  assert.equal(
    renderEventRegistrationTemplate('Date: {{eventDate}}', event, registration('TOPX-ABC123')),
    'Date: 20/12/2026\nTime: 10:00'
  );
});

test('ticket prefixes create unique, formatted ticket numbers', () => {
  assert.equal(normalizeTicketPrefix(' guidance2026 '), 'GUIDANCE2026');
  assert.equal(normalizeTicketPrefix('BAD PREFIX'), '');
  const first = createTicketNumber('guide2026');
  const second = createTicketNumber('guide2026');
  assert.match(first, /^GUIDE2026-\d{4}$/);
  assert.match(second, /^GUIDE2026-\d{4}$/);
  assert.throws(() => createTicketNumber('bad prefix'), /Ticket prefix/);
});

test('ticket template settings validate image data and QR placement bounds', async () => {
  const defaults = normalizeTicketSettings({});
  assert.equal(defaults.settings.ticketPrefix, 'TOPX');
  assert.equal(defaults.settings.ticketQrSize, 38);
  assert.equal(defaults.settings.includeTicketQr, true);
  const jpeg = await sharp({
    create: { width: 640, height: 400, channels: 3, background: '#7faacc' }
  }).jpeg().toBuffer();
  const ticketTemplateData = `data:image/jpeg;base64,${jpeg.toString('base64')}`;

  const normalized = normalizeTicketSettings({
    ticketPrefix: 'BUILD26',
    ticketTemplateData,
    ticketQrX: 75,
    ticketQrY: 28,
    ticketQrSize: 45,
    includeTicketQr: false
  });
  assert.equal(normalized.settings.ticketPrefix, 'BUILD26');
  assert.equal(normalized.settings.ticketQrX, 75);
  assert.equal(normalized.settings.includeTicketQr, false);
  assert.equal(normalizeTicketSettings({ ticketPrefix: 'bad prefix' }).error, 'Ticket prefix must contain 2-16 letters or numbers.');
  assert.match(normalizeTicketSettings({ ticketPrefix: 'OK', ticketQrSize: 99 }).error, /size must be from 30 to 65/);
  assert.match(normalizeTicketSettings({ ticketPrefix: 'OK', ticketTemplateData: 'data:image/jpeg;base64,Zm9v' }).error, /valid JPEG/);
});

test('designed ticket attachment overlays a ticket-specific QR at the configured position', async () => {
  const jpeg = await sharp({
    create: { width: 640, height: 400, channels: 3, background: '#7faacc' }
  }).jpeg().toBuffer();
  const eventWithTemplate = {
    ticketTemplateData: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
    ticketQrX: 75,
    ticketQrY: 28,
    ticketQrSize: 45
  };
  const first = await createEventTicketImage('BUILD26-1111222233334444', eventWithTemplate);
  const second = await createEventTicketImage('BUILD26-AAAABBBBCCCCDDDD', eventWithTemplate);
  const moved = await createEventTicketImage('BUILD26-1111222233334444', {
    ...eventWithTemplate,
    ticketQrX: 25,
    ticketQrY: 75
  });
  const metadata = await sharp(first).metadata();

  assert.equal(metadata.format, 'png');
  assert.equal(metadata.width, 640);
  assert.equal(metadata.height, 400);
  assert.notDeepEqual(first, second);
  assert.notDeepEqual(first, moved);
  assert.notDeepEqual(first, jpeg);
});

test('Gmail SMTP sends personalized emails with unique QR attachments', async () => {
  const transports = [];
  const createTransportImpl = options => {
    const transport = {
      options,
      messages: [],
      sendMail: async message => {
        transport.messages.push(message);
        return { accepted: [message.to], rejected: [], messageId: `gmail-${transports.length}` };
      },
      close() {}
    };
    transports.push(transport);
    return transport;
  };
  const env = {
    GMAIL_USER: 'topx@gmail.com',
    GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
    EMAIL_FROM_NAME: 'TOP-X Events'
  };
  const template = await sharp({
    create: { width: 640, height: 400, channels: 3, background: '#7faacc' }
  }).jpeg().toBuffer();

  const first = await sendEventRegistrationEmail({
    event,
    registration: registration('TOPX-AAAA1111'),
    env,
    createTransportImpl
  });
  const second = await sendEventRegistrationEmail({
    event: {
      ...event,
      ticketTemplateData: `data:image/jpeg;base64,${template.toString('base64')}`,
      ticketQrX: 75,
      ticketQrY: 28,
      ticketQrSize: 45
    },
    registration: registration('TOPX-BBBB2222'),
    env,
    createTransportImpl
  });

  assert.equal(first.status, 'sent');
  assert.equal(second.status, 'sent');
  assert.equal(transports[0].options.host, 'smtp.gmail.com');
  assert.equal(transports[0].options.port, 465);
  assert.equal(transports[0].options.secure, true);
  assert.equal(transports[0].options.auth.user, 'topx@gmail.com');
  assert.equal(transports[0].options.auth.pass, 'abcdefghijklmnop');
  const firstMessage = transports[0].messages[0];
  const secondMessage = transports[1].messages[0];
  assert.equal(firstMessage.from.address, 'topx@gmail.com');
  assert.equal(firstMessage.to, 'alex@example.com');
  assert.match(firstMessage.text, /TOPX-AAAA1111/);
  assert.match(firstMessage.text, /Date: 20\/12\/2026/);
  assert.match(firstMessage.text, /Time: 10:00/);
  assert.equal(firstMessage.attachments[0].filename, 'TOPX-AAAA1111.png');
  assert.equal(secondMessage.attachments[0].filename, 'TOPX-BBBB2222.png');
  const qrBytes = firstMessage.attachments[0].content;
  assert.deepEqual([...qrBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.notDeepEqual(firstMessage.attachments[0].content, secondMessage.attachments[0].content);
  const designedAttachment = await sharp(secondMessage.attachments[0].content).metadata();
  assert.equal(designedAttachment.width, 640);
  assert.equal(designedAttachment.height, 400);
});

test('QR ticket attachment can be disabled for an event', async () => {
  let sentMessage;
  await sendEventRegistrationEmail({
    event: { ...event, includeTicketQr: false, emailBody: DEFAULT_EMAIL_BODY },
    registration: registration('TOPX-1234'),
    env: { GMAIL_USER: 'topx@gmail.com', GMAIL_APP_PASSWORD: 'app-password' },
    createTransportImpl: () => ({
      sendMail: async message => {
        sentMessage = message;
        return { accepted: [message.to], rejected: [], messageId: 'gmail-no-qr' };
      },
      close() {}
    })
  });

  assert.deepEqual(sentMessage.attachments, []);
  assert.match(sentMessage.text, /Ticket number: TOPX-1234/);
  assert.doesNotMatch(sentMessage.text, /QR ticket is attached/i);
});

test('email delivery requires Gmail credentials and reports rejected SMTP recipients', async () => {
  await assert.rejects(
    sendEventRegistrationEmail({ event, registration: registration('TOPX-ABC'), env: {} }),
    /GMAIL_USER and GMAIL_APP_PASSWORD/
  );
  await assert.rejects(
    sendEventRegistrationEmail({
      event,
      registration: registration('TOPX-ABC'),
      env: { GMAIL_USER: 'topx@gmail.com', GMAIL_APP_PASSWORD: 'app-password' },
      createTransportImpl: () => ({
        sendMail: async () => ({ accepted: [], rejected: ['alex@example.com'], messageId: 'message-id' }),
        close() {}
      })
    }),
    /Gmail SMTP did not accept the recipient alex@example.com/
  );
});

test('only Gmail daily quota failures qualify for automatic delayed retry', () => {
  assert.equal(isGmailDailyLimitError({
    response: '550-5.4.5 Daily user sending quota exceeded.'
  }), true);
  assert.equal(isGmailDailyLimitError({
    message: 'You have reached a limit for sending mail.'
  }), true);
  assert.equal(isGmailDailyLimitError({
    message: 'Invalid login: 535-5.7.8 Username and Password not accepted.'
  }), false);
  assert.equal(isGmailDailyLimitError({
    message: 'Gmail SMTP did not accept the recipient alex@example.com.'
  }), false);
});

test('daily quota information from rejected SMTP recipients is preserved', async () => {
  const quotaError = Object.assign(new Error('Daily user sending quota exceeded.'), {
    response: '550-5.4.5 Daily user sending quota exceeded.'
  });
  await assert.rejects(
    sendEventRegistrationEmail({
      event: { ...event, includeTicketQr: false },
      registration: registration('TOPX-1234'),
      env: { GMAIL_USER: 'topx@gmail.com', GMAIL_APP_PASSWORD: 'app-password' },
      createTransportImpl: () => ({
        sendMail: async () => ({
          accepted: [],
          rejected: ['alex@example.com'],
          rejectedErrors: [quotaError]
        }),
        close() {}
      })
    }),
    error => isGmailDailyLimitError(error)
  );
});

test('scheduled and manual email workflows are protected and retryable', () => {
  const registry = fs.readFileSync(path.join(__dirname, '..', 'lib', 'api', 'route-registry.cjs'), 'utf8');
  assert.match(registry, /createTicketNumber\(event\.ticketPrefix\)/);
  assert.match(registry, /attempt < 100/);
  assert.match(registry, /ON CONFLICT \(event_id, \(lower\(email\)\)\) DO NOTHING RETURNING id/);
  assert.match(registry, /isUniqueConstraintViolation\(error, 'topx_event_registration_ticket_uidx'\)/);
  assert.match(registry, /email_status IN \('manual', 'failed', 'legacy', 'scheduled', 'sent', 'queued'\)/);
  assert.match(registry, /app\.use\('\/api\/admin'.*requireAdmin/);
  assert.match(registry, /email_status = 'scheduled' AND email_scheduled_at <= now\(\)/);
  assert.match(registry, /email_started_at <= now\(\) - interval '10 minutes'/);
  assert.match(registry, /email_retry_after <= now\(\)/);
  assert.match(registry, /email_retry_after timestamptz/);
  assert.match(registry, /GMAIL_LIMIT_RETRY_DELAY_MS = 24 \* 60 \* 60 \* 1000/);
  assert.match(registry, /isGmailDailyLimitError\(error\)/);
  assert.match(registry, /\/api\/admin\/events\/:id\/registrations\/send-all/);
  assert.match(registry, /const scope = req\.body\?\.scope \|\| 'all'/);
  assert.match(registry, /!?\['all', 'sent', 'unsent'\]\.includes\(scope\)/);
  assert.match(registry, /email_status = 'sent'/);
  assert.match(registry, /email_status <> 'sent'/);
  assert.match(registry, /email_status = 'queued'/);
  assert.match(registry, /WHERE email_status = 'queued'/);
  assert.match(registry, /email_status IN \('queued', 'scheduled', 'failed'\)/);
  assert.match(registry, /FOR UPDATE SKIP LOCKED/);
  assert.match(registry, /Unauthorized cron request/);
  const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'send-event-emails.yml'), 'utf8');
  assert.match(workflow, /cron: '\*\/5 \* \* \* \*'/);
});

test('event attendance check-in is event-scoped and prevents duplicate scans', () => {
  const registry = fs.readFileSync(path.join(__dirname, '..', 'lib', 'api', 'route-registry.cjs'), 'utf8');
  assert.match(registry, /ADD COLUMN IF NOT EXISTS checked_in_at timestamptz/);
  const start = registry.indexOf("app.post('/api/admin/events/:id/registrations/check-in'");
  const end = registry.indexOf("app.post('/api/admin/events/:id/registrations/send-all'", start);
  assert.ok(start >= 0 && end > start, 'attendance check-in route exists before bulk email route');
  const route = registry.slice(start, end);
  assert.match(route, /WHERE event_id = \$\{event\.id\} AND ticket_number = \$\{ticketNumber\}/);
  assert.match(route, /AND checked_in_at IS NULL/);
  assert.match(route, /alreadyCheckedIn/);
  assert.match(registry, /checkedInAt: row\.checked_in_at/);
  assert.match(registry, /'Attendance status', 'Checked in at'/);
});
