/* Kazi token inbox — receive forwarded job-alert email and hold it briefly.
   The token is a capability, not an account. Only its SHA-256 hash is used as
   the Redis key. Email text is capped, stripped of HTML and expires in 14 days.
   Nothing is read from a mailbox: a user-owned Gmail script sends the messages
   the person explicitly labelled. */

import { createHash } from 'node:crypto';

import {
  InboxError, hashInboxToken, inboxKey, inboxRateKey, isInboxToken, normaliseEmail, INBOX_MAX
} from './_inbox.js';
import { createInboxStore, inboxConfig } from './_inbox-store.js';

export const config = { maxDuration: 10 };

const MAX_BODY = 96 * 1024;
const RATE = {
  requestsDay: 5000,
  globalDay: 500,
  ipHour: 40,
  writeHour: 60,
  readHour: 120,
  clearHour: 10
};

function json(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  res.end(JSON.stringify(body));
}

function clientIP(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function ipHash(ip) {
  return createHash('sha256').update(String(ip || 'unknown')).digest('hex').slice(0, 16);
}

function bearer(req) {
  const raw = req.headers.authorization;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || !value.startsWith('Bearer ')) return '';
  return value.slice(7).trim();
}

async function readRequestBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body)) > MAX_BODY) {
      throw new InboxError('body_too_large', 413, 'That email is too large.');
    }
    return req.body;
  }

  let raw = '';
  if (typeof req.body === 'string') raw = req.body;
  else if (Buffer.isBuffer(req.body)) raw = req.body.toString('utf8');
  else {
    raw = await new Promise((resolve, reject) => {
      let data = '';
      let size = 0;
      let done = false;
      req.on('data', chunk => {
        if (done) return;
        size += chunk.length;
        if (size > MAX_BODY) {
          done = true;
          reject(new InboxError('body_too_large', 413, 'That email is too large.'));
          req.destroy();
          return;
        }
        data += chunk;
      });
      req.on('end', () => {
        if (!done) {
          done = true;
          resolve(data);
        }
      });
      req.on('error', error => {
        if (!done) {
          done = true;
          reject(error);
        }
      });
    });
  }

  if (raw.length > MAX_BODY) throw new InboxError('body_too_large', 413, 'That email is too large.');
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw new InboxError('invalid_json', 400, 'That request was not valid JSON.');
  }
}

export function createInboxHandler(inboxStore, { logger = console, now = () => new Date() } = {}) {
  async function limit(key, max, windowSeconds, message) {
    const result = await inboxStore.rateLimit(key, max, windowSeconds);
    if (!result.ok) {
      throw new InboxError('rate_limited', 429, message);
    }
  }

  function log({ method, status, started, count, error }) {
    logger.log(JSON.stringify({
      at: now().toISOString(),
      method,
      status,
      ms: Date.now() - started,
      count: count || 0,
      error: error || ''
    }));
  }

  return async function handler(req, res) {
    const started = Date.now();
    const method = String(req.method || 'GET').toUpperCase();

    if (!['GET', 'POST', 'DELETE'].includes(method)) {
      return json(res, 405, {
        ok: false,
        error: 'method_not_allowed',
        message: 'Use GET to check, POST to add or DELETE to clear the inbox.'
      }, { Allow: 'GET, POST, DELETE' });
    }

    const token = bearer(req);
    if (!isInboxToken(token)) {
      log({ method, status: 401, started, error: 'invalid_token' });
      return json(res, 401, {
        ok: false,
        error: 'invalid_token',
        message: 'That inbox token is not valid.'
      });
    }
    const hash = hashInboxToken(token);
    const key = inboxKey(hash);

    try {
      if (!inboxStore.ready) {
        throw new InboxError('inbox_not_configured', 503, 'Email capture is not configured on this deployment.');
      }

      const day = now().toISOString().slice(0, 10);
      await limit(inboxRateKey('requests', day), RATE.requestsDay, 172_800,
        'The shared inbox is busy. Try again tomorrow.');

      if (method === 'POST') {
        const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        if (type && type !== 'application/json') {
          throw new InboxError('unsupported_content_type', 415, 'Send the email as JSON.');
        }

        await limit(inboxRateKey('global', day), RATE.globalDay, 172_800,
          'The shared inbox is at its daily limit. Try again tomorrow.');
        await limit(inboxRateKey('ip', ipHash(clientIP(req))), RATE.ipHour, 3600,
          'Too many emails from this connection. Wait a minute and try again.');
        await limit(inboxRateKey('write', hash), RATE.writeHour, 3600,
          'This inbox is receiving too quickly. Wait a minute and try again.');

        const body = await readRequestBody(req);
        const item = normaliseEmail(body, { now: now() });
        await inboxStore.add(key, item);
        log({ method, status: 201, started, count: 1 });
        return json(res, 201, { ok: true, id: item.id });
      }

      if (method === 'GET') {
        await limit(inboxRateKey('read', hash), RATE.readHour, 3600,
          'This inbox was checked too often. Wait a minute and try again.');
        const items = await inboxStore.list(key, INBOX_MAX);
        log({ method, status: 200, started, count: items.length });
        return json(res, 200, { ok: true, items, count: items.length });
      }

      await limit(inboxRateKey('clear', hash), RATE.clearHour, 3600,
        'This inbox was cleared too often. Wait a minute and try again.');
      const cleared = await inboxStore.clear(key);
      log({ method, status: 200, started, count: cleared });
      return json(res, 200, { ok: true, cleared });
    } catch (error) {
      const known = error instanceof InboxError
        ? error
        : new InboxError('internal_error', 500, 'The email inbox could not answer.');
      log({ method, status: known.status, started, error: known.code });
      const headers = known.status === 429 ? { 'Retry-After': '3600' } : {};
      return json(res, known.status, {
        ok: false,
        error: known.code,
        message: known.message
      }, headers);
    }
  };
}

const store = createInboxStore(inboxConfig());

export default createInboxHandler(store);
