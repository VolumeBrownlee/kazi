/* Kazi public job discovery — fetch fixed public feeds and company boards.
   Stateless: watchlists live in the browser, and the server stores neither the
   request nor the results. Only public source identifiers cross the network. */

import {
  DISCOVERY_FEEDS, DISCOVERY_MAX_BOARDS, DISCOVERY_MAX_ITEMS,
  dedupeDiscovery, feedInfo, isDiscoveryProvider, normaliseBoardSlug
} from '../js/discover.js';
import { DiscoveryError, fetchBoard, fetchFeed } from './_discover.js';

export const config = { maxDuration: 25 };

const MAX_BODY = 16 * 1024;
const RATE = { hour: 30, day: 120 };
const CACHE_TTL = {
  feed: 10 * 60 * 1000,
  board: 15 * 60 * 1000
};
const CACHE_MAX = 120;

const cache = new Map();
const buckets = new Map();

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

async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body)) > MAX_BODY) {
      throw new DiscoveryError('body_too_large', 413, 'That request is too large.');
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
          reject(new DiscoveryError('body_too_large', 413, 'That request is too large.'));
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

  if (raw.length > MAX_BODY) throw new DiscoveryError('body_too_large', 413, 'That request is too large.');
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw new DiscoveryError('invalid_json', 400, 'That request was not valid JSON.');
  }
}

function rateLimit(ip, now) {
  const day = now.toISOString().slice(0, 10);
  const hour = Math.floor(now.getTime() / 3_600_000);
  const key = String(ip || 'unknown');
  let bucket = buckets.get(key);
  if (!bucket || bucket.day !== day) {
    bucket = { day, dayCount: 0, hour, hourCount: 0 };
    buckets.set(key, bucket);
  }
  if (bucket.hour !== hour) {
    bucket.hour = hour;
    bucket.hourCount = 0;
  }
  bucket.hourCount += 1;
  bucket.dayCount += 1;
  if (buckets.size > 5000) {
    for (const [entryKey, value] of buckets) {
      if (value.day !== day) buckets.delete(entryKey);
    }
  }
  return bucket.hourCount <= RATE.hour && bucket.dayCount <= RATE.day;
}

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(key);
    return null;
  }
  return entry;
}

function cacheSet(key, value, ttl) {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { ...value, expires: Date.now() + ttl });
}

function parseRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new DiscoveryError('invalid_request', 400, 'Choose at least one public source.');
  }

  const allowedFeeds = new Set(DISCOVERY_FEEDS.map(feed => feed.id));
  const rawFeeds = Array.isArray(body.feeds) ? body.feeds : [];
  const feeds = [...new Set(rawFeeds.map(value => String(value || '').trim()).filter(Boolean))];
  if (feeds.some(feed => !allowedFeeds.has(feed))) {
    throw new DiscoveryError('unknown_feed', 400, 'That public feed is not supported.');
  }

  const rawBoards = Array.isArray(body.boards) ? body.boards : [];
  if (rawBoards.length > DISCOVERY_MAX_BOARDS) {
    throw new DiscoveryError('too_many_boards', 400, `Choose up to ${DISCOVERY_MAX_BOARDS} watchlists.`);
  }
  const seen = new Set();
  const boards = [];
  for (const raw of rawBoards) {
    if (!raw || typeof raw !== 'object') {
      throw new DiscoveryError('invalid_board', 400, 'That watchlist could not be read.');
    }
    const provider = String(raw.provider || '').toLowerCase();
    const slug = normaliseBoardSlug(raw.slug);
    if (!isDiscoveryProvider(provider) || !slug) {
      throw new DiscoveryError('invalid_board', 400, 'That watchlist could not be read.');
    }
    const key = `${provider}:${slug.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    boards.push({
      provider,
      slug,
      label: String(raw.label || slug).trim().slice(0, 80) || slug
    });
  }

  if (!feeds.length && !boards.length) {
    throw new DiscoveryError('no_sources', 400, 'Choose at least one public source.');
  }

  return { feeds, boards };
}

function feedSource(feed) {
  const info = feedInfo(feed);
  return {
    id: `feed:${feed}`,
    kind: 'feed',
    provider: feed,
    label: info?.label || feed
  };
}

function boardSource(board) {
  return {
    id: `board:${board.provider}:${board.slug}`,
    kind: 'board',
    provider: board.provider,
    slug: board.slug,
    label: board.label
  };
}

async function loadSource(source, now) {
  const key = source.id;
  const cached = cacheGet(key);
  if (cached) {
    return { ...cached, status: 'ok', cached: true };
  }

  const items = source.kind === 'feed'
    ? await fetchFeed(source.provider, { now })
    : await fetchBoard(source, { now });
  const value = {
    id: source.id,
    kind: source.kind,
    provider: source.provider,
    ...(source.slug ? { slug: source.slug } : {}),
    label: source.label,
    items
  };
  cacheSet(key, value, source.kind === 'feed' ? CACHE_TTL.feed : CACHE_TTL.board);
  return { ...value, status: 'ok', cached: false };
}

function publicError(error) {
  if (error instanceof DiscoveryError) {
    return error.message;
  }
  return 'That source could not be read right now.';
}

export default async function handler(req, res) {
  const started = Date.now();
  const method = String(req.method || 'GET').toUpperCase();

  if (method !== 'POST') {
    return json(res, 405, {
      ok: false,
      error: 'method_not_allowed',
      message: 'Use POST to check the selected public sources.'
    }, { Allow: 'POST' });
  }

  if (!rateLimit(clientIP(req), new Date())) {
    return json(res, 429, {
      ok: false,
      error: 'rate_limited',
      message: 'Too many checks from this connection. Wait a little and try again.'
    }, { 'Retry-After': '3600' });
  }

  try {
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type && type !== 'application/json') {
      throw new DiscoveryError('unsupported_content_type', 415, 'Send the sources as JSON.');
    }

    const body = await readBody(req);
    const { feeds, boards } = parseRequest(body);
    const now = new Date();
    const sources = [
      ...feeds.map(feedSource),
      ...boards.map(boardSource)
    ];

    const results = await Promise.allSettled(sources.map(source => loadSource(source, now)));
    const items = [];
    const sourceResults = [];

    results.forEach((result, index) => {
      const source = sources[index];
      if (result.status === 'fulfilled') {
        items.push(...result.value.items);
        sourceResults.push({
          id: source.id,
          kind: source.kind,
          provider: source.provider,
          ...(source.slug ? { slug: source.slug } : {}),
          label: source.label,
          status: 'ok',
          count: result.value.items.length,
          cached: result.value.cached
        });
      } else {
        sourceResults.push({
          id: source.id,
          kind: source.kind,
          provider: source.provider,
          ...(source.slug ? { slug: source.slug } : {}),
          label: source.label,
          status: 'error',
          count: 0,
          message: publicError(result.reason)
        });
      }
    });

    const deduped = dedupeDiscovery(items).slice(0, DISCOVERY_MAX_ITEMS);
    const failed = sourceResults.filter(source => source.status !== 'ok').length;
    console.log(JSON.stringify({
      at: new Date().toISOString(),
      method,
      status: 200,
      ms: Date.now() - started,
      items: deduped.length,
      sources: sourceResults.length,
      failed
    }));

    return json(res, 200, {
      ok: true,
      items: deduped,
      sources: sourceResults,
      fetchedAt: new Date().toISOString()
    });
  } catch (error) {
    const known = error instanceof DiscoveryError
      ? error
      : new DiscoveryError('internal_error', 500, 'The public sources could not answer.');
    console.log(JSON.stringify({
      at: new Date().toISOString(),
      method,
      status: known.status,
      ms: Date.now() - started,
      items: 0,
      error: known.code
    }));
    return json(res, known.status, {
      ok: false,
      error: known.code,
      message: known.message
    });
  }
}
