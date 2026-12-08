'use strict';

const crypto = require('node:crypto');
const QRCode = require('qrcode');
const sharp = require('sharp');

const DEFAULT_TICKET_PREFIX = 'TOPX';
const DEFAULT_QR_POSITION = { x: 50, y: 50, size: 38 };
const MAX_TEMPLATE_BYTES = 500 * 1024;
const MAX_TEMPLATE_PIXELS = 16_000_000;

function normalizeTicketPrefix(value) {
  const prefix = String(value == null ? DEFAULT_TICKET_PREFIX : value).trim().toUpperCase();
  return /^[A-Z0-9]{2,16}$/.test(prefix) ? prefix : '';
}

function normalizeTicketSettings(input) {
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const ticketPrefix = normalizeTicketPrefix(body.ticketPrefix);
  if (!ticketPrefix) return { error: 'Ticket prefix must contain 2-16 letters or numbers.' };

  const ticketTemplateData = typeof body.ticketTemplateData === 'string' ? body.ticketTemplateData.trim() : '';
  if (ticketTemplateData) {
    const match = ticketTemplateData.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) return { error: 'Ticket template must be a valid JPEG image.' };
    const templateBuffer = Buffer.from(match[1], 'base64');
    if (templateBuffer.length > MAX_TEMPLATE_BYTES) {
      return { error: 'Ticket template must be 500 KB or smaller after compression.' };
    }
    if (templateBuffer[0] !== 0xff || templateBuffer[1] !== 0xd8 || templateBuffer[2] !== 0xff) {
      return { error: 'Ticket template is not a valid JPEG image.' };
    }
  }

  const ticketQrX = body.ticketQrX == null ? DEFAULT_QR_POSITION.x : Number(body.ticketQrX);
  const ticketQrY = body.ticketQrY == null ? DEFAULT_QR_POSITION.y : Number(body.ticketQrY);
  const ticketQrSize = body.ticketQrSize == null ? DEFAULT_QR_POSITION.size : Number(body.ticketQrSize);
  if (!Number.isInteger(ticketQrX) || ticketQrX < 0 || ticketQrX > 100) {
    return { error: 'Ticket QR horizontal position must be from 0 to 100.' };
  }
  if (!Number.isInteger(ticketQrY) || ticketQrY < 0 || ticketQrY > 100) {
    return { error: 'Ticket QR vertical position must be from 0 to 100.' };
  }
  if (!Number.isInteger(ticketQrSize) || ticketQrSize < 30 || ticketQrSize > 65) {
    return { error: 'Ticket QR size must be from 30 to 65.' };
  }

  return {
    settings: {
      ticketPrefix,
      ticketTemplateData,
      ticketQrX,
      ticketQrY,
      ticketQrSize,
      includeTicketQr: body.includeTicketQr !== false
    }
  };
}

function createTicketNumber(prefix) {
  const normalizedPrefix = normalizeTicketPrefix(prefix);
  if (!normalizedPrefix) throw new Error('Ticket prefix must be 2-16 letters or numbers.');
  const randomNumber = String(crypto.randomInt(0, 10_000)).padStart(4, '0');
  return `${normalizedPrefix}-${randomNumber}`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

async function createEventTicketImage(ticketNumber, event = {}) {
  const templateData = String(event.ticketTemplateData || '').trim();
  if (!templateData) {
    return QRCode.toBuffer(ticketNumber, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320
    });
  }

  const match = templateData.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) throw new Error('Ticket template must be a valid JPEG image.');
  const templateBuffer = Buffer.from(match[1], 'base64');
  if (
    templateBuffer.length > MAX_TEMPLATE_BYTES ||
    templateBuffer[0] !== 0xff ||
    templateBuffer[1] !== 0xd8 ||
    templateBuffer[2] !== 0xff
  ) {
    throw new Error('Ticket template must be a valid JPEG image no larger than 500 KB.');
  }

  const { data: background, info } = await sharp(templateBuffer, {
    limitInputPixels: MAX_TEMPLATE_PIXELS
  }).rotate().png().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  if (!width || !height || Math.min(width, height) < 320) {
    throw new Error('Ticket template must be at least 320 pixels on its shortest side.');
  }

  const sizePercent = clamp(
    Number.isFinite(Number(event.ticketQrSize)) ? Number(event.ticketQrSize) : DEFAULT_QR_POSITION.size,
    30,
    65
  );
  const panelSize = Math.max(1, Math.round(Math.min(width, height) * sizePercent / 100));
  const padding = Math.max(4, Math.round(panelSize * 0.1));
  const qrSize = Math.max(1, panelSize - padding * 2);
  const qrBuffer = await QRCode.toBuffer(ticketNumber, {
    errorCorrectionLevel: 'H',
    margin: 1,
    width: qrSize
  });
  const panelSvg = Buffer.from(
    `<svg width="${panelSize}" height="${panelSize}" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="${panelSize - 2}" height="${panelSize - 2}" rx="${Math.round(panelSize * 0.08)}" fill="#fff" stroke="#d1d5db" stroke-width="2"/></svg>`
  );
  const panel = await sharp(panelSvg)
    .composite([{ input: qrBuffer, left: padding, top: padding }])
    .png()
    .toBuffer();

  const xPercent = clamp(
    Number.isFinite(Number(event.ticketQrX)) ? Number(event.ticketQrX) : DEFAULT_QR_POSITION.x,
    0,
    100
  );
  const yPercent = clamp(
    Number.isFinite(Number(event.ticketQrY)) ? Number(event.ticketQrY) : DEFAULT_QR_POSITION.y,
    0,
    100
  );
  const left = clamp(Math.round(width * xPercent / 100 - panelSize / 2), 0, width - panelSize);
  const top = clamp(Math.round(height * yPercent / 100 - panelSize / 2), 0, height - panelSize);

  return sharp(background)
    .composite([{ input: panel, left, top }])
    .png()
    .toBuffer();
}

module.exports = {
  DEFAULT_TICKET_PREFIX,
  DEFAULT_QR_POSITION,
  normalizeTicketPrefix,
  normalizeTicketSettings,
  createTicketNumber,
  createEventTicketImage
};
