/* Kazi — optional link reading.
   Sends only the URLs the person asks for. Local parsing still happens first
   and everything returned is editable before it is saved. */

import { extractUrls } from './parse.js';
import { canonicalizeUrl, duplicateKey } from './url.js';

export { canonicalizeUrl, duplicateKey };

const RETRY_STATUS = new Set([502, 504]);
const RETRY_DELAY = 800;

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function extractLinks(text) {
  const seen = new Set();
  const links = [];
  for (const raw of extractUrls(text)) {
    const canonical = canonicalizeUrl(raw);
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    links.push({ url: raw, canonicalUrl: canonical });
  }
  return links;
}

export async function enrichUrl(url, { signal } = {}) {
  try {
    const response = await fetch('/api/enrich', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      credentials: 'same-origin',
      signal
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload?.ok) {
      return {
        ok: false,
        status: response.status,
        error: payload?.error || 'request_failed',
        message: payload?.message || 'That link could not be read.',
        fallback: payload?.fallback || null
      };
    }
    return { ok: true, status: response.status, data: payload.data };
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { ok: false, status: 0, error: 'aborted', message: 'Reading was stopped.', fallback: null };
    }
    return {
      ok: false,
      status: 0,
      error: 'network',
      message: 'Kazi could not reach the server. Check your connection and try again.',
      fallback: null
    };
  }
}

export async function enrichUrls(links, { concurrency = 3, onProgress, signal } = {}) {
  const queue = (Array.isArray(links) ? links : [])
    .map(link => (typeof link === 'string' ? { url: link } : link))
    .filter(link => link && link.url);
  const results = new Array(queue.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < queue.length) {
      if (signal?.aborted) return;
      const index = cursor;
      cursor += 1;
      const link = queue[index];
      let result = await enrichUrl(link.url, { signal });
      if (!result.ok && RETRY_STATUS.has(result.status) && !signal?.aborted) {
        await wait(RETRY_DELAY);
        if (!signal?.aborted) result = await enrichUrl(link.url, { signal });
      }
      results[index] = { ...link, ...result };
      onProgress?.(index, results[index]);
    }
  };

  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, queue.length)) }, worker);
  await Promise.all(workers);
  return results.filter(Boolean);
}

export function mergeEnriched(local = {}, enriched = {}) {
  const merged = { ...local };
  for (const key of ['role', 'company', 'location', 'workMode', 'salary', 'source', 'applicationEmail', 'deadline', 'deadlineTime']) {
    if (enriched[key]) merged[key] = enriched[key];
  }
  merged.url = enriched.canonicalUrl || enriched.inputUrl || local.url || '';
  merged.description = enriched.description || local.description || '';
  merged.tags = [...new Set([...(enriched.tags || []), ...(local.tags || [])])].slice(0, 5);
  merged.warnings = Array.isArray(enriched.warnings) ? [...enriched.warnings] : [];
  if (!merged.role && !merged.warnings.some(item => /job title/i.test(item))) {
    merged.warnings.push('No job title found — add it before saving.');
  }
  if (!merged.company && !merged.warnings.some(item => /company/i.test(item))) {
    merged.warnings.push('Company not stated — add it before saving.');
  }
  return merged;
}

function candidateKey(candidate) {
  return duplicateKey({
    company: candidate?.company || '',
    role: candidate?.role || '',
    location: candidate?.location || ''
  });
}

function candidateUrl(candidate) {
  return canonicalizeUrl(candidate?.canonicalUrl || candidate?.url || '');
}

export function isDuplicate(candidate, applications = [], pending = []) {
  const url = candidateUrl(candidate);
  const key = candidateKey(candidate);
  const pool = [...pending, ...applications].filter(Boolean);

  if (url) {
    for (const app of pool) {
      if (canonicalizeUrl(app.url) === url) return { duplicate: true, by: 'url', existing: app };
    }
  }
  if (key) {
    for (const app of pool) {
      if (candidateKey(app) === key) return { duplicate: true, by: 'details', existing: app };
    }
  }
  return { duplicate: false, by: '', existing: null };
}
