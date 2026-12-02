/* Kazi — token inbox helpers.
   Pure functions for validating tokens, hashing them and turning a forwarded
   email into a small record. No storage and no network here. */

import { createHash, randomUUID } from 'node:crypto';

import { decodeEntities, htmlToText } from './_extract.js';

export const TOKEN_RE = /^kzi_[A-Za-z0-9_-]{43}$/;
export const INBOX_TTL = 14 * 24 * 60 * 60;
export const INBOX_MAX = 20;
export const MAX_TEXT = 12000;
export const MAX_HTML = 60000;
export const MAX_SUBJECT = 300;
export const MAX_FROM = 320;

export class InboxError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'InboxError';
    this.code = code;
    this.status = status;
  }
}

export function isInboxToken(value) {
  return TOKEN_RE.test(String(value || ''));
}

export function hashInboxToken(value) {
  return createHash('sha256').update(String(value || '')).digest('hex');
}

export function inboxKey(hash, suffix = '') {
  return `kazi:inbox:${hash}${suffix}`;
}

export function inboxRateKey(bucket, hash) {
  return `kazi:rate:inbox:${bucket}:${hash}`;
}

function stripControls(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\r\n?/g, '\n');
}

export function cleanLine(value, max) {
  return stripControls(value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function normaliseEmailText(value) {
  return stripControls(value)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_TEXT);
}

function linkHref(attributes) {
  const match = String(attributes || '').match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  if (!match) return '';
  return decodeEntities(match[1] || match[2] || match[3] || '').trim();
}

export function emailHtmlToText(html) {
  let value = String(html || '').slice(0, MAX_HTML);
  value = value.replace(/<!--[\s\S]*?-->/g, ' ');
  value = value.replace(/<(script|style|noscript|template|svg|picture|video|audio)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  value = value.replace(/<img\b[^>]*>/gi, ' ');
  value = value.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (match, attributes, label) => {
    const text = htmlToText(label);
    const href = linkHref(attributes);
    if (!/^https?:\/\//i.test(href)) return text;
    return text && text !== href ? `${text}\n${href}` : href;
  });
  return normaliseEmailText(htmlToText(value));
}

function emailDate(value, now) {
  if (!value) return now;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return now;
  // A clock-skewed sender should not push an email into the future.
  if (date.getTime() > now.getTime() + 86_400_000) return now;
  return date;
}

export function normaliseEmail(input, { now = new Date(), id = randomUUID() } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InboxError('invalid_email', 400, 'That email could not be read.');
  }

  const plain = normaliseEmailText(input.text);
  const rich = emailHtmlToText(input.html);
  const text = rich.length > plain.length ? rich : plain;

  if (text.length < 20) {
    throw new InboxError('empty_email', 400, 'That email had no readable text.');
  }

  return {
    id,
    subject: cleanLine(input.subject, MAX_SUBJECT) || '(no subject)',
    from: cleanLine(input.from || input.sender, MAX_FROM),
    text,
    receivedAt: emailDate(input.receivedAt, now).toISOString()
  };
}
