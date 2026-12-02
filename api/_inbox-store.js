/* Kazi — a tiny Upstash-compatible mailbox.
   One Redis list per token hash, with a 14-day TTL. Only the hash is stored,
   never the token itself. The REST shape keeps this usable from serverless. */

import { InboxError, INBOX_MAX, INBOX_TTL } from './_inbox.js';

const URL_KEYS = ['KAZI_INBOX_REST_URL', 'UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL'];
const TOKEN_KEYS = ['KAZI_INBOX_REST_TOKEN', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_TOKEN'];

export function inboxConfig(env = process.env) {
  const url = URL_KEYS.map(key => env[key]).find(Boolean) || '';
  const token = TOKEN_KEYS.map(key => env[key]).find(Boolean) || '';
  return {
    url: String(url).trim().replace(/\/+$/, ''),
    token: String(token).trim(),
    configured: Boolean(String(url).trim() && String(token).trim())
  };
}

function decodeItem(value) {
  if (typeof value !== 'string') return null;
  try {
    const item = JSON.parse(value);
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') return null;
    return item;
  } catch {
    return null;
  }
}

export function createInboxStore({ url, token, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const base = String(url || '').trim().replace(/\/+$/, '');
  const auth = String(token || '').trim();
  const ready = Boolean(base && auth);

  async function pipeline(commands) {
    if (!ready) {
      throw new InboxError('inbox_not_configured', 503, 'Email capture is not configured on this deployment.');
    }

    let response;
    try {
      response = await fetchImpl(`${base}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(commands),
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      throw new InboxError('inbox_unavailable', 503, 'The email inbox is unavailable right now.');
    }

    if (!response.ok) {
      throw new InboxError('inbox_unavailable', 503, 'The email inbox is unavailable right now.');
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new InboxError('inbox_unavailable', 503, 'The email inbox returned an unreadable answer.');
    }
    if (!Array.isArray(payload)) {
      throw new InboxError('inbox_unavailable', 503, 'The email inbox returned an unreadable answer.');
    }

    for (const entry of payload) {
      if (entry?.error) {
        throw new InboxError('inbox_unavailable', 503, 'The email inbox rejected the request.');
      }
    }
    return payload.map(entry => entry?.result ?? null);
  }

  return {
    ready,

    async add(key, item) {
      await pipeline([
        ['LPUSH', key, JSON.stringify(item)],
        ['LTRIM', key, 0, INBOX_MAX - 1],
        ['EXPIRE', key, INBOX_TTL]
      ]);
    },

    async list(key, limit = INBOX_MAX) {
      const [raw] = await pipeline([['LRANGE', key, 0, Math.max(0, limit - 1)]]);
      return (Array.isArray(raw) ? raw : []).map(decodeItem).filter(Boolean);
    },

    async clear(key) {
      const [count] = await pipeline([['DEL', key]]);
      return Number(count) || 0;
    },

    async rateLimit(key, max, windowSeconds) {
      const [, count] = await pipeline([
        ['SET', key, '0', 'EX', windowSeconds, 'NX'],
        ['INCR', key]
      ]);
      const used = Number(count) || 0;
      return { ok: used <= max, count: used };
    }
  };
}
