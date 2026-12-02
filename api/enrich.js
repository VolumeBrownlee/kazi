/* Kazi link reader — fetch one public job page and return its details.
   Stateless: the page is parsed in memory and never stored. The browser sends
   only the URL the person explicitly asked to read. */

import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

import {
  EnrichError, validateTarget, isBlockedHost, isPrivateAddress, safeHost
} from './_url-safety.js';
import { extractFromHtml, fallbackFor } from './_extract.js';
import { canonicalizeUrl } from '../js/url.js';

export const config = { maxDuration: 15 };

const MAX_BODY = 2048;
const MAX_BYTES = 1.5 * 1024 * 1024;
const MAX_DECLARED = 8 * 1024 * 1024;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;
const USER_AGENT = 'KaziLinkReader/1.0 (+https://github.com/VolumeBrownlee/kazi)';
const RATE = { minute: 20, day: 200 };
const CACHE_TTL = 60 * 60 * 1000;
const CACHE_MAX = 200;

const buckets = new Map();
const cache = new Map();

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

function rateLimit(ip) {
  const now = Date.now();
  let bucket = buckets.get(ip);
  if (!bucket) {
    bucket = { minute: now, minuteCount: 0, day: now, dayCount: 0 };
    buckets.set(ip, bucket);
  }
  if (now - bucket.minute >= 60_000) {
    bucket.minute = now;
    bucket.minuteCount = 0;
  }
  if (now - bucket.day >= 86_400_000) {
    bucket.day = now;
    bucket.dayCount = 0;
  }
  bucket.minuteCount += 1;
  bucket.dayCount += 1;
  if (buckets.size > 5000) buckets.clear();

  if (bucket.minuteCount > RATE.minute) {
    return { ok: false, retry: Math.max(1, Math.ceil((60_000 - (now - bucket.minute)) / 1000)) };
  }
  if (bucket.dayCount > RATE.day) {
    return { ok: false, retry: Math.max(1, Math.ceil((86_400_000 - (now - bucket.day)) / 1000)) };
  }
  return { ok: true, retry: 0 };
}

async function readRequestBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;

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
          reject(new EnrichError('body_too_large', 400, 'The request was too large.'));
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

  if (raw.length > MAX_BODY) throw new EnrichError('body_too_large', 400, 'The request was too large.');
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw new EnrichError('invalid_json', 400, 'The request was not valid JSON.');
  }
}

async function resolveRecords(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHost(host)) {
    throw new EnrichError('blocked_host', 403, 'That site does not allow automatic reading.');
  }

  const literal = net.isIP(host);
  let records;
  if (literal) {
    records = [{ address: host, family: literal }];
  } else {
    try {
      records = await lookup(host, { all: true, verbatim: true });
    } catch {
      throw new EnrichError('fetch_failed', 502, 'That site could not be found.');
    }
  }
  if (!records.length) throw new EnrichError('fetch_failed', 502, 'That site could not be found.');

  for (const record of records) {
    if (isPrivateAddress(record.address)) {
      throw new EnrichError('blocked_host', 403, 'That address is private and cannot be read.');
    }
  }
  return records;
}

function readStream(stream, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;

    const finish = truncated => {
      if (settled) return;
      settled = true;
      resolve({ buffer: Buffer.concat(chunks), truncated });
    };

    stream.on('data', chunk => {
      if (settled) return;
      const room = maxBytes - size;
      if (chunk.length >= room) {
        if (room > 0) chunks.push(chunk.subarray(0, room));
        size = maxBytes;
        finish(true);
        stream.destroy();
        return;
      }
      chunks.push(chunk);
      size += chunk.length;
    });
    stream.on('end', () => finish(false));
    stream.on('error', error => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function requestOnce(url, records, deadline) {
  return new Promise((resolve, reject) => {
    const secure = url.protocol === 'https:';
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const pinned = records.find(record => record.family === 4) || records[0];
    const timeout = Math.max(1, deadline - Date.now());
    const options = {
      protocol: url.protocol,
      hostname,
      port: url.port || (secure ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'Accept-Language': 'en',
        'Accept-Encoding': 'identity',
        Connection: 'close'
      },
      lookup: (host, opts, callback) => {
        if (opts?.all) callback(null, records);
        else callback(null, pinned.address, pinned.family);
      },
      autoSelectFamily: true,
      autoSelectFamilyAttemptTimeout: 1200,
      timeout
    };
    if (secure && !net.isIP(hostname)) options.servername = hostname;

    const request = (secure ? https : http).request(options, response => {
      const status = response.statusCode || 0;

      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        let next;
        try {
          next = new URL(response.headers.location, url);
        } catch {
          reject(new EnrichError('fetch_failed', 502, 'That page sent a broken redirect.'));
          return;
        }
        resolve({ redirect: next.toString() });
        return;
      }

      if (status < 200 || status >= 300) {
        response.resume();
        const message = status === 401 || status === 403
          ? 'That site does not allow automatic reading.'
          : status === 429
            ? 'That site is limiting readers right now. Try again later.'
            : 'That page could not be read.';
        reject(new EnrichError('fetch_failed', 502, message));
        return;
      }

      const contentType = String(response.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (contentType && contentType !== 'text/html' && contentType !== 'application/xhtml+xml') {
        response.resume();
        reject(new EnrichError('unsupported_content_type', 415, 'That link is not a web page we can read.'));
        return;
      }

      const declared = Number(response.headers['content-length'] || 0);
      if (declared > MAX_DECLARED) {
        response.destroy();
        reject(new EnrichError('response_too_large', 413, 'That page is too large to read.'));
        return;
      }

      const encoding = String(response.headers['content-encoding'] || '').toLowerCase();
      let stream = response;
      if (encoding === 'gzip' || encoding === 'x-gzip') stream = response.pipe(zlib.createGunzip());
      else if (encoding === 'deflate') stream = response.pipe(zlib.createInflate());
      else if (encoding === 'br') stream = response.pipe(zlib.createBrotliDecompress());

      readStream(stream, MAX_BYTES).then(
        ({ buffer, truncated }) => resolve({ body: buffer, truncated, finalUrl: url.toString(), status }),
        error => reject(error instanceof EnrichError ? error : new EnrichError('fetch_failed', 502, 'That page could not be read.'))
      );
    });

    request.on('timeout', () => {
      request.destroy(new EnrichError('timeout', 504, 'That page took too long to answer.'));
    });
    request.on('error', error => {
      reject(error instanceof EnrichError ? error : new EnrichError('fetch_failed', 502, 'That page could not be reached.'));
    });
    request.end();
  });
}

async function fetchPage(startUrl) {
  const deadline = Date.now() + TIMEOUT_MS;
  let current = new URL(startUrl.toString());

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (Date.now() >= deadline) {
      throw new EnrichError('timeout', 504, 'That page took too long to answer.');
    }
    const records = await resolveRecords(current);
    const result = await requestOnce(current, records, deadline);
    if (!result.redirect) {
      return { ...result, finalUrl: current.toString() };
    }

    if (hop === MAX_REDIRECTS) {
      throw new EnrichError('fetch_failed', 502, 'That page redirected too many times.');
    }
    let next;
    try {
      next = new URL(result.redirect, current);
    } catch {
      throw new EnrichError('fetch_failed', 502, 'That page sent a broken redirect.');
    }
    if (next.protocol !== 'http:' && next.protocol !== 'https:') {
      throw new EnrichError('blocked_host', 403, 'That redirect is not a web page.');
    }
    if (next.username || next.password) {
      throw new EnrichError('blocked_host', 403, 'That redirect is not safe to follow.');
    }
    if (next.port && next.port !== '80' && next.port !== '443') {
      throw new EnrichError('blocked_host', 403, 'That redirect uses a private port.');
    }
    if (next.toString().length > 2048) {
      throw new EnrichError('fetch_failed', 502, 'That redirect is too long.');
    }
    next.hash = '';
    current = next;
  }

  throw new EnrichError('fetch_failed', 502, 'That page redirected too many times.');
}

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.data;
}

function cacheSet(key, data) {
  cache.set(key, { at: Date.now(), data });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

function errorBody(error, input) {
  const body = { ok: false, error: error.code, message: error.message };
  if (/^https?:\/\//i.test(String(input || ''))) body.fallback = fallbackFor(input);
  return body;
}

function log({ host, status, started, extraction, bytes, cached, error }) {
  console.log(JSON.stringify({
    at: new Date().toISOString(),
    host: host || '',
    status,
    ms: Date.now() - started,
    extraction: extraction || '',
    bytes: bytes || 0,
    cached: Boolean(cached),
    error: error || ''
  }));
}

export default async function handler(req, res) {
  const started = Date.now();
  if (req.method !== 'POST') {
    return json(res, 405, { ok: false, error: 'method_not_allowed', message: 'Use POST to read a link.' }, { Allow: 'POST' });
  }

  const ip = clientIP(req);
  const limit = rateLimit(ip);
  if (!limit.ok) {
    return json(res, 429, {
      ok: false,
      error: 'rate_limited',
      message: 'Too many link reads. Wait a minute and try again.'
    }, { 'Retry-After': String(limit.retry) });
  }

  let input = '';
  let host = '';
  try {
    const body = await readRequestBody(req);
    input = typeof body.url === 'string' ? body.url.trim() : '';
    const target = validateTarget(input);
    host = safeHost(target.toString());
    const key = canonicalizeUrl(target.toString()) || target.toString();

    const cached = cacheGet(key);
    if (cached) {
      log({ host, status: 200, started, extraction: cached.extraction, cached: true });
      return json(res, 200, { ok: true, data: cached, cached: true });
    }

    const page = await fetchPage(target);
    const data = extractFromHtml(page.body.toString('utf8'), page.finalUrl, { truncated: page.truncated });
    data.inputUrl = input;
    if (!data.canonicalUrl) data.canonicalUrl = key;
    cacheSet(key, data);
    log({ host, status: 200, started, extraction: data.extraction, bytes: page.body.length });
    return json(res, 200, { ok: true, data });
  } catch (error) {
    if (!host && /^https?:\/\//i.test(input)) host = safeHost(input);
    const known = error instanceof EnrichError
      ? error
      : new EnrichError('internal_error', 500, 'Kazi could not read that link.');
    log({ host, status: known.status, started, error: known.code });
    return json(res, known.status, errorBody(known, input));
  }
}
