/* Kazi — public job discovery.
   Watchlists stay in local storage. The browser sends only the public feed
   names and board slugs the person chose; the server fetches those fixed
   sources and stores nothing. Pure normalisation lives here so the same shape
   is used by the API, the UI and the tests. */

import { canonicalizeUrl, duplicateKey, normaliseKey } from './url.js';
import { daysUntil, nowISO, todayISO, uid } from './utils.js';

export const DISCOVERY_VERSION = 1;
export const DISCOVERY_MAX_BOARDS = 8;
export const DISCOVERY_MAX_ITEMS = 120;
export const DISCOVERY_CACHE_KEY = 'kazi.discover.v1';
export const DISCOVERY_CACHE_TTL = 6 * 60 * 60 * 1000;

export const DISCOVERY_FEEDS = [
  {
    id: 'reliefweb',
    label: 'ReliefWeb',
    copy: 'Humanitarian and development roles, starting with East Africa.',
    url: 'https://reliefweb.int/jobs'
  },
  {
    id: 'undp',
    label: 'UNDP',
    copy: 'United Nations Development Programme vacancies in East Africa.',
    url: 'https://jobs.undp.org'
  },
  {
    id: 'jobweb',
    label: 'Jobweb Uganda',
    copy: 'Ugandan vacancies from Jobweb Uganda, refreshed only when you ask.',
    url: 'https://jobwebuganda.com'
  }
];

export const DISCOVERY_PROVIDERS = {
  greenhouse: {
    label: 'Greenhouse',
    example: 'https://boards.greenhouse.io/company',
    copy: 'Many tech and nonprofit teams use Greenhouse.'
  },
  lever: {
    label: 'Lever',
    example: 'https://jobs.lever.co/company',
    copy: 'Paste the company page from jobs.lever.co.'
  },
  ashby: {
    label: 'Ashby',
    example: 'https://jobs.ashbyhq.com/company',
    copy: 'Paste the company page from jobs.ashbyhq.com.'
  },
  workable: {
    label: 'Workable',
    example: 'https://apply.workable.com/company',
    copy: 'Paste the company page from apply.workable.com.'
  },
  smartrecruiters: {
    label: 'SmartRecruiters',
    example: 'https://jobs.smartrecruiters.com/company',
    copy: 'Paste the company page from jobs.smartrecruiters.com.'
  }
};

export const EAST_AFRICA_COUNTRIES = [
  'kenya', 'uganda', 'tanzania', 'rwanda', 'burundi', 'ethiopia',
  'south sudan', 'somalia', 'djibouti', 'eritrea', 'democratic republic of the congo',
  'drc'
];

const EAST_AFRICA_CITIES = [
  'nairobi', 'mombasa', 'kisumu', 'eldoret', 'kampala', 'entebbe', 'jinja',
  'mbarara', 'gulu', 'lira', 'mbale', 'kigali', 'bujumbura', 'dar es salaam',
  'dodoma', 'arusha', 'zanzibar', 'addis ababa', 'juba', 'mogadishu', 'hargeisa'
];

const PROVIDER_HOSTS = {
  greenhouse: ['boards.greenhouse.io', 'job-boards.greenhouse.io', 'boards-api.greenhouse.io'],
  lever: ['jobs.lever.co', 'api.lever.co'],
  ashby: ['jobs.ashbyhq.com', 'api.ashbyhq.com'],
  workable: ['apply.workable.com', 'www.workable.com'],
  smartrecruiters: ['jobs.smartrecruiters.com', 'careers.smartrecruiters.com', 'api.smartrecruiters.com']
};

const DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export function providerInfo(provider) {
  return DISCOVERY_PROVIDERS[provider] || null;
}

export function providerLabel(provider) {
  return providerInfo(provider)?.label || 'Job board';
}

export function feedInfo(id) {
  return DISCOVERY_FEEDS.find(feed => feed.id === id) || null;
}

export function isDiscoveryProvider(value) {
  return Boolean(providerInfo(String(value || '')));
}

export function normaliseBoardSlug(value) {
  const slug = String(value || '').trim().replace(/^\/+|\/+$/g, '');
  if (!slug || slug.length > 80) return '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug)) return '';
  if (/^[.-]+$/.test(slug)) return '';
  return slug;
}

function providerFromHost(hostname, segments) {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '');
  const path = segments.map(part => decodeURIComponent(part)).filter(Boolean);

  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    return { provider: 'greenhouse', slug: path[0] };
  }
  if (host === 'boards-api.greenhouse.io' && path[0] === 'v1' && path[1] === 'boards') {
    return { provider: 'greenhouse', slug: path[2] };
  }

  if (host === 'jobs.lever.co') return { provider: 'lever', slug: path[0] };
  if (host === 'api.lever.co' && path[0] === 'v0' && path[1] === 'postings') {
    return { provider: 'lever', slug: path[2] };
  }

  if (host === 'jobs.ashbyhq.com') return { provider: 'ashby', slug: path[0] };
  if (host === 'api.ashbyhq.com' && path[0] === 'posting-api' && path[1] === 'job-board') {
    return { provider: 'ashby', slug: path[2] };
  }

  if (host === 'apply.workable.com') {
    if (path[0] === 'api' && path[1] === 'v1' && path[2] === 'widget' && path[3] === 'accounts') {
      return { provider: 'workable', slug: path[4] };
    }
    return { provider: 'workable', slug: path[0] };
  }
  if (host === 'www.workable.com' && path[0] === 'api' && path[1] === 'accounts') {
    return { provider: 'workable', slug: path[2] };
  }
  if (host.endsWith('.workable.com') && host !== 'workable.com') {
    return { provider: 'workable', slug: host.slice(0, -'.workable.com'.length) };
  }

  if (host === 'jobs.smartrecruiters.com' || host === 'careers.smartrecruiters.com') {
    return { provider: 'smartrecruiters', slug: path[0] };
  }
  if (host === 'api.smartrecruiters.com' && path[0] === 'v1' && path[1] === 'companies') {
    return { provider: 'smartrecruiters', slug: path[2] };
  }

  return null;
}

export function parseBoardReference(value, providerHint = '') {
  const raw = String(value || '').trim();
  if (!raw) return { error: 'Paste a company board link or name.' };

  const hintedProvider = isDiscoveryProvider(providerHint) ? String(providerHint) : '';
  let provider = hintedProvider;
  let slug = '';

  if (/^https?:\/\//i.test(raw)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      return { error: 'That link could not be read.' };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { error: 'Only http and https links can be added.' };
    }
    const segments = url.pathname.split('/').filter(Boolean);
    const found = providerFromHost(url.hostname, segments);
    if (!found) {
      return { error: 'That link is not from a supported job board.' };
    }
    provider = found.provider;
    slug = found.slug || '';
  } else {
    const prefixed = raw.match(/^([a-z][a-z0-9-]*)\s*:\s*(.+)$/i);
    if (prefixed && isDiscoveryProvider(prefixed[1])) {
      provider = prefixed[1].toLowerCase();
      slug = prefixed[2];
    } else if (hintedProvider) {
      slug = raw;
    } else {
      return { error: 'Choose a board provider, or paste a full board link.' };
    }
  }

  const cleanSlug = normaliseBoardSlug(slug);
  if (!cleanSlug) return { error: 'That board name looks invalid.' };
  if (!provider) return { error: 'Choose a board provider.' };

  return { provider, slug: cleanSlug };
}

export function boardApiUrl(provider, slug) {
  const clean = normaliseBoardSlug(slug);
  if (!providerInfo(provider) || !clean) return '';
  const encoded = encodeURIComponent(clean);
  if (provider === 'greenhouse') {
    return `https://boards-api.greenhouse.io/v1/boards/${encoded}/jobs?content=true`;
  }
  if (provider === 'lever') {
    return `https://api.lever.co/v0/postings/${encoded}?mode=json`;
  }
  if (provider === 'ashby') {
    return `https://api.ashbyhq.com/posting-api/job-board/${encoded}?includeCompensation=true`;
  }
  if (provider === 'workable') {
    return `https://apply.workable.com/api/v1/widget/accounts/${encoded}?details=true`;
  }
  if (provider === 'smartrecruiters') {
    return `https://api.smartrecruiters.com/v1/companies/${encoded}/postings?limit=100`;
  }
  return '';
}

export function isEastAfrica(value) {
  const text = normaliseKey(value);
  if (!text) return false;
  return EAST_AFRICA_COUNTRIES.some(country => text.includes(country))
    || EAST_AFRICA_CITIES.some(city => text.includes(city));
}

export function normaliseWatchlist(value = {}) {
  const provider = String(value.provider || '').toLowerCase();
  const slug = normaliseBoardSlug(value.slug);
  if (!providerInfo(provider) || !slug) return null;
  const label = String(value.label || '').trim().slice(0, 80) || slug;
  return {
    id: typeof value.id === 'string' && value.id ? value.id : uid('watch'),
    provider,
    slug,
    label,
    addedAt: typeof value.addedAt === 'string' && value.addedAt ? value.addedAt : nowISO()
  };
}

export function normaliseDiscoverySettings(value = {}) {
  const raw = value && typeof value === 'object' ? value : {};
  const allowedFeeds = new Set(DISCOVERY_FEEDS.map(feed => feed.id));
  const feeds = Array.isArray(raw.feeds)
    ? [...new Set(raw.feeds.map(feed => String(feed || '').trim()).filter(feed => allowedFeeds.has(feed)))]
    : DISCOVERY_FEEDS.map(feed => feed.id);
  const seen = new Set();
  const watchlists = [];
  for (const item of Array.isArray(raw.watchlists) ? raw.watchlists : []) {
    const watch = normaliseWatchlist(item);
    if (!watch) continue;
    const key = `${watch.provider}:${watch.slug.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    watchlists.push(watch);
    if (watchlists.length >= DISCOVERY_MAX_BOARDS) break;
  }
  return { feeds, watchlists };
}

export function discoverySourceId(item) {
  if (!item) return '';
  if (item.sourceId) return item.sourceId;
  if (item.kind === 'board' && item.provider && item.slug) {
    return `board:${item.provider}:${item.slug}`;
  }
  return item.provider ? `feed:${item.provider}` : '';
}

export function discoveryItemText(item = {}) {
  return [
    item.title, item.company, item.location, item.workMode, item.salary,
    item.description, ...(Array.isArray(item.tags) ? item.tags : [])
  ].join(' ').toLowerCase();
}

export function dedupeDiscovery(items = []) {
  const kept = [];
  const byUrl = new Map();
  const byDetails = new Map();

  const quality = item => {
    let score = 0;
    if (item.url) score += 3;
    if (item.deadline) score += 2;
    if (item.description) score += Math.min(12, item.description.length / 500);
    if (item.kind === 'board') score += 1;
    return score;
  };

  for (const raw of Array.isArray(items) ? items : []) {
    if (!raw || !raw.title) continue;
    const item = { ...raw };
    const url = canonicalizeUrl(item.url);
    const details = duplicateKey({ company: item.company, role: item.title, location: item.location });
    const urlMatch = url ? byUrl.get(url) : null;
    const detailMatch = details ? byDetails.get(details) : null;
    const existing = urlMatch || detailMatch;
    if (existing) {
      if (quality(item) > quality(existing)) {
        const index = kept.indexOf(existing);
        if (index >= 0) kept[index] = item;
        if (url) byUrl.set(url, item);
        if (details) byDetails.set(details, item);
      }
      continue;
    }
    kept.push(item);
    if (url) byUrl.set(url, item);
    if (details) byDetails.set(details, item);
  }

  return kept;
}

function profileTerms(profile = {}) {
  const raw = [
    ...(Array.isArray(profile.skills) ? profile.skills : []),
    profile.headline || ''
  ];
  const terms = [];
  for (const value of raw) {
    const text = String(value || '').trim().toLowerCase();
    if (text.length < 3) continue;
    if (text.length <= 40) terms.push(text);
  }
  return [...new Set(terms)].slice(0, 18);
}

export function rankDiscovery(items = [], { profile = {}, now = new Date() } = {}) {
  const today = todayISO();
  const terms = profileTerms(profile);
  const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();

  return (Array.isArray(items) ? items : []).map(item => {
    let score = 0;
    const reasons = [];
    const days = item.deadline ? daysUntil(item.deadline, today) : null;

    if (days != null && days >= 0) {
      score += Math.max(0, 28 - days * 2);
      if (days <= 14) {
        reasons.push(days === 0 ? 'Closes today' : days === 1 ? 'Closes tomorrow' : `Closes in ${days} days`);
      }
    }

    const eastAfrica = item.eastAfrica !== undefined ? item.eastAfrica : isEastAfrica(`${item.location || ''} ${item.title || ''}`);
    if (eastAfrica) {
      score += 30;
      reasons.push('East Africa');
    }

    const text = discoveryItemText(item);
    const matches = terms.filter(term => text.includes(term)).slice(0, 3);
    if (matches.length) {
      score += matches.length * 7;
      reasons.push(`Matches ${matches.join(', ')}`);
    }

    if (item.remote || item.workMode === 'Remote') {
      score += 8;
      if (!reasons.includes('Remote')) reasons.push('Remote');
    }

    if (item.postedAt) {
      const posted = new Date(item.postedAt).getTime();
      if (Number.isFinite(posted) && posted <= nowTime) {
        const postedDays = Math.floor((nowTime - posted) / 86_400_000);
        if (postedDays <= 30) {
          score += Math.max(0, 18 - postedDays);
          if (postedDays <= 7) reasons.push(postedDays === 0 ? 'Posted today' : `Posted ${postedDays} day${postedDays === 1 ? '' : 's'} ago`);
        }
      }
    }

    if (item.kind === 'board') score += 6;
    if (item.description) score += Math.min(6, item.description.length / 1200);

    return {
      ...item,
      score,
      eastAfrica,
      reasons: reasons.slice(0, 3)
    };
  }).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aDays = a.deadline ? daysUntil(a.deadline, today) : null;
    const bDays = b.deadline ? daysUntil(b.deadline, today) : null;
    if (aDays != null && bDays != null && aDays !== bDays) return aDays - bDays;
    return new Date(b.postedAt || 0) - new Date(a.postedAt || 0);
  });
}

export function deadlineLabel(deadline, fromISO = todayISO()) {
  const days = deadline ? daysUntil(deadline, fromISO) : null;
  if (days == null) return '';
  if (days < 0) return `Closed ${DATE_FORMATTER.format(new Date(`${deadline}T12:00:00`))}`;
  if (days === 0) return 'Closes today';
  if (days === 1) return 'Closes tomorrow';
  if (days <= 14) return `Closes in ${days} days`;
  return `Closes ${DATE_FORMATTER.format(new Date(`${deadline}T12:00:00`))}`;
}

export function readDiscoveryCache() {
  try {
    const storage = globalThis.sessionStorage;
    if (!storage) return null;
    const raw = storage.getItem(DISCOVERY_CACHE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const fetched = new Date(value.fetchedAt || 0).getTime();
    if (!Number.isFinite(fetched) || Date.now() - fetched > DISCOVERY_CACHE_TTL) return null;
    if (!Array.isArray(value.items)) return null;
    return {
      items: value.items.filter(item => item && typeof item.title === 'string').slice(0, DISCOVERY_MAX_ITEMS),
      sources: Array.isArray(value.sources) ? value.sources.filter(item => item && typeof item === 'object') : [],
      fetchedAt: value.fetchedAt,
      cached: true
    };
  } catch {
    return null;
  }
}

export function writeDiscoveryCache({ items, sources, fetchedAt }) {
  try {
    const storage = globalThis.sessionStorage;
    if (!storage) return;
    storage.setItem(DISCOVERY_CACHE_KEY, JSON.stringify({
      items: (Array.isArray(items) ? items : []).slice(0, DISCOVERY_MAX_ITEMS),
      sources: Array.isArray(sources) ? sources : [],
      fetchedAt: fetchedAt || nowISO()
    }));
  } catch {
    /* A full or unavailable session store should not stop discovery. */
  }
}

export function clearDiscoveryCache() {
  try {
    globalThis.sessionStorage?.removeItem(DISCOVERY_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

export async function fetchDiscovery({ feeds = [], watchlists = [] } = {}, { signal } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 22_000);
  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forwardAbort, { once: true });
  }

  try {
    const response = await fetch('/api/discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        feeds: Array.isArray(feeds) ? feeds : [],
        boards: (Array.isArray(watchlists) ? watchlists : []).map(item => ({
          provider: item.provider,
          slug: item.slug,
          label: item.label
        }))
      }),
      signal: controller.signal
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
        message: payload?.message || 'The public job sources could not be reached.'
      };
    }

    return {
      ok: true,
      status: response.status,
      items: Array.isArray(payload.items) ? payload.items : [],
      sources: Array.isArray(payload.sources) ? payload.sources : [],
      fetchedAt: typeof payload.fetchedAt === 'string' ? payload.fetchedAt : nowISO()
    };
  } catch (error) {
    if (timedOut) {
      return {
        ok: false,
        status: 0,
        error: 'timeout',
        message: 'The sources took too long to answer. Try again.'
      };
    }
    if (error?.name === 'AbortError') {
      return { ok: false, status: 0, error: 'aborted', message: 'Checking was stopped.' };
    }
    return {
      ok: false,
      status: 0,
      error: 'network',
      message: 'Kazi could not reach the server. Check your connection and try again.'
    };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', forwardAbort);
  }
}
