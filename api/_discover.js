/* Kazi — public discovery adapters.
   Fixed, allowlisted source URLs only. The server normalises what the source
   publishes, caps every field and returns a small item list. It does not store
   feed results, watchlists or request bodies. */

import { findDeadline } from '../js/parse.js';
import { canonicalizeUrl, normaliseKey } from '../js/url.js';
import {
  boardApiUrl, feedInfo, providerLabel, isEastAfrica, normaliseBoardSlug
} from '../js/discover.js';
import { decodeEntities, htmlToText } from './_extract.js';

export const DISCOVERY_MAX_TEXT = 4000;
export const DISCOVERY_PER_BOARD = 30;

const FEED_URLS = {
  reliefweb: 'https://reliefweb.int/jobs/rss.xml?search=country%3A(Kenya%20OR%20Uganda%20OR%20Tanzania%20OR%20Rwanda%20OR%20Burundi%20OR%20Ethiopia%20OR%20%22South%20Sudan%22%20OR%20Somalia)',
  undp: 'https://jobs.undp.org/rss_feeds/rss.xml',
  jobweb: 'https://jobwebuganda.com/feed/?post_type=job_listing'
};

const FEED_LIMITS = {
  reliefweb: 2_000_000,
  undp: 2_000_000,
  jobweb: 1_000_000
};

const BOARD_LIMITS = {
  greenhouse: 5_000_000,
  lever: 6_000_000,
  ashby: 20_000_000,
  workable: 5_000_000,
  smartrecruiters: 6_000_000
};

/* ReliefWeb's edge blocks unknown automated clients. Keep Kazi identifiable
   and the contact URL visible, but include the compatibility token their feed
   allowlist accepts for read-only RSS clients. */
const USER_AGENT = 'KaziDiscovery/1.0 (+https://github.com/VolumeBrownlee/kazi; curl-compatible)';

export class DiscoveryError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'DiscoveryError';
    this.code = code;
    this.status = status;
  }
}

function cleanText(value) {
  return htmlToText(decodeEntities(String(value ?? '')))
    .replace(/\s+/g, ' ')
    .trim();
}

function capText(value, max = DISCOVERY_MAX_TEXT) {
  const text = String(value || '').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function cleanUrl(value) {
  const url = canonicalizeUrl(String(value || '').trim());
  return /^https?:\/\//i.test(url) ? url : '';
}

function safeDate(value) {
  if (value == null || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString();
}

function dateFromText(value, now = new Date()) {
  const deadline = value ? findDeadline(String(value), now) : null;
  return deadline?.iso || '';
}

function unwrapCdata(value) {
  const text = String(value || '').trim();
  const match = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(text);
  return match ? match[1] : text;
}

function xmlTag(block, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = re.exec(String(block || ''));
  if (!match) return '';
  return decodeEntities(unwrapCdata(match[1])).trim();
}

function rssItems(xml) {
  return [...String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(match => match[1]);
}

function descriptionText(block) {
  const raw = xmlTag(block, 'description');
  return capText(htmlToText(decodeEntities(raw)));
}

function withoutFeedMeta(text) {
  return String(text || '')
    .replace(/^(?:Country|Organization|Organisation|Closing date|Application Deadline|Deadline):[^\n]*(?:\n+|$)/gim, '')
    .trim();
}

function lineValue(text, label) {
  const match = new RegExp(`${label}\\s*:\\s*([^\\n]+)`, 'i').exec(String(text || ''));
  return match ? cleanText(match[1]) : '';
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* WP Job Manager feeds put the labelled facts on one line. Read a value up to
   the next known label instead of to the end of the line. */
function labelledValue(text, label, stops = []) {
  const source = String(text || '');
  const others = stops
    .filter(stop => String(stop).toLowerCase() !== String(label).toLowerCase())
    .map(escapeRegExp);
  const stopPattern = others.length ? others.join('|') : '(?!)';
  const re = new RegExp(
    `(?:^|\\s)${escapeRegExp(label)}\\s*:\\s*([\\s\\S]*?)(?=\\s+(?:${stopPattern})\\b\\s*:|\\s+Job Purpose\\b|\\s+The post\\b|$)`,
    'i'
  );
  const match = re.exec(source);
  return match ? cleanText(match[1]) : '';
}

function companyFromTitle(title) {
  const text = String(title || '');
  const split = text.lastIndexOf(' at ');
  return split > 0 ? cleanText(text.slice(split + 4)) : '';
}

const JOBWEB_FIELD_STOPS = [
  'Company', 'Organisation', 'Organization', 'Employer', 'Location',
  'Duty Station', 'Department', 'Employment Type', 'Job Category', 'Industry',
  'Number of Vacancies', 'Reports To', 'Supervises', 'Experience Required',
  'Minimum Education', 'Sector', 'Programme', 'Project', 'Regional Coverage',
  'Reporting', 'Contract Type', 'Contract Length', 'Duration',
  'Application Deadline', 'Deadline', 'Closing Date', 'Job Purpose',
  'Job Summary', 'Job Description', 'Company Background', 'About',
  'The Role', 'Responsibilities', 'Key Duties', 'The post'
];

function jobwebSummary(text) {
  const source = String(text || '');
  const marker = /\b(?:Job Purpose|Job Summary|Job Description|Company Background|About|The Role|Responsibilities|Key Duties)\b\s*/i.exec(source);
  const body = (marker ? source.slice(marker.index + marker[0].length) : source)
    .replace(/\s*The post\b[\s\S]*$/i, '')
    .trim();
  return capText(cleanText(body), 600);
}

function itemId(provider, slug, rawId, fallback) {
  const suffix = String(rawId || fallback || '').trim();
  return `${provider}:${slug}:${suffix}`.slice(0, 220);
}

function sourceItemBase({ provider, slug, kind, label, sourceId }) {
  return {
    provider,
    slug,
    kind,
    source: feedInfo(provider)?.label || providerLabel(provider),
    sourceLabel: label || feedInfo(provider)?.label || providerLabel(provider),
    sourceId: sourceId || (kind === 'board' ? `board:${provider}:${slug}` : `feed:${provider}`)
  };
}

function remoteFrom(...values) {
  return /\b(remote|home[- ]?based|home based|telework|work from home|anywhere)\b/i.test(values.filter(Boolean).join(' '));
}

function salaryFrom(value) {
  if (!value) return '';
  if (typeof value === 'string') return capText(cleanText(value), 120);
  if (typeof value !== 'object') return '';
  const min = value.min ?? value.minValue ?? value.minimum;
  const max = value.max ?? value.maxValue ?? value.maximum;
  const currency = value.currency || value.currencyCode || '';
  const interval = String(value.interval || '')
    .replace(/^per[- ]/i, '')
    .replace(/-salary$/i, '')
    .replace(/^year$/i, 'year');
  if (min == null && max == null) return '';
  const money = number => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(number);
  const range = min != null && max != null && min !== max
    ? `${money(min)} – ${money(max)}`
    : money(min ?? max);
  return `${currency ? `${currency} ` : ''}${range}${interval ? ` / ${interval}` : ''}`;
}

/* ------------------------------------------------------------------ */
/* RSS feeds                                                           */
/* ------------------------------------------------------------------ */

export function parseReliefWebFeed(xml, { now = new Date() } = {}) {
  const items = [];
  for (const block of rssItems(xml)) {
    const title = cleanText(xmlTag(block, 'title'));
    const url = cleanUrl(xmlTag(block, 'link') || xmlTag(block, 'guid'));
    if (!title || !url) continue;
    const description = descriptionText(block);
    const country = lineValue(description, 'Country');
    const organisation = lineValue(description, 'Organization');
    const closing = lineValue(description, 'Closing date');
    const postedAt = safeDate(xmlTag(block, 'pubDate'));
    const remote = remoteFrom(title, description);
    const idMatch = url.match(/\/job\/(\d+)/i);
    const sourceId = 'feed:reliefweb';
    const item = {
      ...sourceItemBase({
        provider: 'reliefweb',
        slug: '',
        kind: 'feed',
        label: 'ReliefWeb',
        sourceId
      }),
      id: itemId('reliefweb', 'feed', idMatch?.[1], normaliseKey(`${title}|${url}`)),
      title,
      company: organisation || 'ReliefWeb listing',
      location: country,
      workMode: remote ? 'Remote' : '',
      remote,
      salary: '',
      deadline: dateFromText(closing ? `Closing date: ${closing}` : '', now),
      postedAt,
      description: withoutFeedMeta(description),
      url,
      eastAfrica: isEastAfrica(`${country} ${title}`)
    };
    items.push(item);
  }
  return items;
}

export function parseUndpFeed(xml, { now = new Date() } = {}) {
  const items = [];
  for (const block of rssItems(xml)) {
    const rawTitle = cleanText(xmlTag(block, 'title'));
    const url = cleanUrl(xmlTag(block, 'link') || xmlTag(block, 'guid'));
    if (!rawTitle || !url) continue;

    let title = rawTitle;
    let location = '';
    const split = rawTitle.lastIndexOf(' - ');
    if (split > 0) {
      title = rawTitle.slice(0, split).trim();
      location = rawTitle.slice(split + 3).trim();
    }

    const description = descriptionText(block);
    const deadlineLine = lineValue(description, 'Application Deadline')
      || lineValue(description, 'Deadline');
    const deadline = dateFromText(deadlineLine ? `Application Deadline: ${deadlineLine}` : description, now);
    if (!isEastAfrica(`${location} ${title}`)) continue;
    const remote = remoteFrom(title, location);
    const sourceId = 'feed:undp';
    items.push({
      ...sourceItemBase({
        provider: 'undp',
        slug: '',
        kind: 'feed',
        label: 'UNDP',
        sourceId
      }),
      id: itemId('undp', 'feed', url.match(/(\d{4,})\/?$/)?.[1], normaliseKey(`${title}|${location}|${url}`)),
      title: title || rawTitle,
      company: 'UNDP',
      location,
      workMode: remote ? 'Remote' : '',
      remote,
      salary: '',
      deadline,
      postedAt: safeDate(xmlTag(block, 'pubDate')),
      description: withoutFeedMeta(description),
      url,
      eastAfrica: true
    });
  }
  return items;
}

export function parseJobwebFeed(xml, { now = new Date() } = {}) {
  const items = [];
  for (const block of rssItems(xml)) {
    const title = cleanText(xmlTag(block, 'title'));
    const url = cleanUrl(xmlTag(block, 'link') || xmlTag(block, 'guid'));
    if (!title || !url) continue;

    const description = descriptionText(block);
    const company = labelledValue(description, 'Company', JOBWEB_FIELD_STOPS)
      || labelledValue(description, 'Organisation', JOBWEB_FIELD_STOPS)
      || labelledValue(description, 'Organization', JOBWEB_FIELD_STOPS)
      || labelledValue(description, 'Employer', JOBWEB_FIELD_STOPS)
      || companyFromTitle(title)
      || 'Jobweb Uganda';
    const location = labelledValue(description, 'Location', JOBWEB_FIELD_STOPS)
      || labelledValue(description, 'Duty Station', JOBWEB_FIELD_STOPS)
      || 'Uganda';
    const deadlineLine = labelledValue(description, 'Application Deadline', JOBWEB_FIELD_STOPS)
      || labelledValue(description, 'Deadline', JOBWEB_FIELD_STOPS)
      || labelledValue(description, 'Closing Date', JOBWEB_FIELD_STOPS);
    const remote = remoteFrom(title, location, description);
    const slug = url.match(/\/jobs\/([^/?#]+)/i)?.[1] || normaliseKey(`${title}|${url}`);

    items.push({
      ...sourceItemBase({
        provider: 'jobweb',
        slug: '',
        kind: 'feed',
        label: 'Jobweb Uganda',
        sourceId: 'feed:jobweb'
      }),
      id: itemId('jobweb', 'feed', slug, normaliseKey(`${title}|${url}`)),
      title,
      company,
      location,
      workMode: remote ? 'Remote' : '',
      remote,
      salary: '',
      deadline: dateFromText(deadlineLine ? `Application Deadline: ${deadlineLine}` : '', now),
      postedAt: safeDate(xmlTag(block, 'pubDate')),
      description: jobwebSummary(description),
      url,
      eastAfrica: true
    });
  }
  return items;
}

export function feedUrl(feedId) {
  return FEED_URLS[feedId] || '';
}

export function feedLimit(feedId) {
  return FEED_LIMITS[feedId] || 1_500_000;
}

export function boardLimit(provider) {
  return BOARD_LIMITS[provider] || 5_000_000;
}

/* ------------------------------------------------------------------ */
/* ATS boards                                                          */
/* ------------------------------------------------------------------ */

function atsRows(provider, payload) {
  if (!payload || typeof payload !== 'object') return [];
  if (provider === 'greenhouse') return Array.isArray(payload.jobs) ? payload.jobs : [];
  if (provider === 'lever') return Array.isArray(payload) ? payload : [];
  if (provider === 'ashby') return Array.isArray(payload.jobs) ? payload.jobs : [];
  if (provider === 'workable') return Array.isArray(payload.jobs) ? payload.jobs : [];
  if (provider === 'smartrecruiters') return Array.isArray(payload.content) ? payload.content : [];
  return [];
}

function atsCompany(provider, payload, raw, label, slug) {
  if (provider === 'greenhouse') return cleanText(raw.company_name) || label || slug;
  if (provider === 'workable') return cleanText(payload.name) || label || slug;
  if (provider === 'smartrecruiters') return cleanText(raw.company?.name) || label || slug;
  return label || slug;
}

function atsLocation(provider, raw) {
  if (provider === 'greenhouse') {
    const primary = cleanText(raw.location?.name);
    const offices = Array.isArray(raw.offices) ? raw.offices.map(office => cleanText(office?.name)).filter(Boolean) : [];
    return [...new Set([primary, ...offices].filter(Boolean))].join(' · ');
  }
  if (provider === 'lever') return cleanText(raw.categories?.location);
  if (provider === 'ashby') {
    const values = [raw.location, ...(Array.isArray(raw.secondaryLocations) ? raw.secondaryLocations : [])];
    return [...new Set(values.map(value => cleanText(value)).filter(Boolean))].join(' · ');
  }
  if (provider === 'workable') {
    const values = Array.isArray(raw.locations)
      ? raw.locations.filter(item => !item?.hidden).map(item => [item?.city, item?.region, item?.country].map(cleanText).filter(Boolean).join(', '))
      : [];
    return [...new Set([...values, [raw.city, raw.state, raw.country].map(cleanText).filter(Boolean).join(', ')].filter(Boolean))].join(' · ');
  }
  if (provider === 'smartrecruiters') return cleanText(raw.location?.fullLocation);
  return '';
}

function atsWorkMode(provider, raw) {
  if (provider === 'lever') {
    const mode = cleanText(raw.workplaceType);
    if (/remote/i.test(mode)) return 'Remote';
    if (/hybrid/i.test(mode)) return 'Hybrid';
    if (/on[- ]?site|office/i.test(mode)) return 'On-site';
  }
  if (provider === 'ashby') {
    const mode = cleanText(raw.workplaceType);
    if (raw.isRemote || /remote/i.test(mode)) return 'Remote';
    if (/hybrid/i.test(mode)) return 'Hybrid';
  }
  if (provider === 'workable' && raw.telecommuting) return 'Remote';
  if (provider === 'smartrecruiters') {
    if (raw.location?.remote) return 'Remote';
    if (raw.location?.hybrid) return 'Hybrid';
  }
  return '';
}

function atsDescription(provider, raw) {
  if (provider === 'greenhouse') return capText(htmlToText(decodeEntities(raw.content || '')));
  if (provider === 'lever') return capText(cleanText(raw.descriptionPlain || htmlToText(decodeEntities(raw.description || ''))));
  if (provider === 'ashby') return capText(cleanText(raw.descriptionPlain || htmlToText(decodeEntities(raw.descriptionHtml || ''))));
  if (provider === 'workable') return capText(htmlToText(decodeEntities(raw.description || '')));
  return '';
}

function atsUrl(provider, raw, slug, companyIdentifier) {
  if (provider === 'greenhouse') return cleanUrl(raw.absolute_url);
  if (provider === 'lever') return cleanUrl(raw.hostedUrl || raw.applyUrl);
  if (provider === 'ashby') return cleanUrl(raw.jobUrl || raw.applyUrl);
  if (provider === 'workable') return cleanUrl(raw.url || raw.shortlink || raw.application_url);
  if (provider === 'smartrecruiters') {
    const identifier = normaliseBoardSlug(companyIdentifier || slug);
    if (!identifier || !raw.id) return '';
    return `https://jobs.smartrecruiters.com/${encodeURIComponent(identifier)}/${encodeURIComponent(raw.id)}`;
  }
  return '';
}

function atsPosted(provider, raw) {
  if (provider === 'greenhouse') return safeDate(raw.first_published || raw.updated_at);
  if (provider === 'lever') return safeDate(raw.createdAt);
  if (provider === 'ashby') return safeDate(raw.publishedAt);
  if (provider === 'workable') return safeDate(raw.published_on || raw.created_at);
  if (provider === 'smartrecruiters') return safeDate(raw.releasedDate);
  return '';
}

function atsDeadline(provider, raw, now) {
  if (provider === 'greenhouse' && raw.application_deadline) {
    return dateFromText(`Deadline: ${raw.application_deadline}`, now);
  }
  return '';
}

export function normaliseAtsItem(provider, raw, {
  label = '', slug = '', now = new Date(), payload = null
} = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const title = cleanText(raw.title || raw.text || raw.name);
  if (!title) return null;
  const companyIdentifier = provider === 'smartrecruiters' ? raw.company?.identifier : '';
  const url = atsUrl(provider, raw, slug, companyIdentifier);
  if (!url) return null;

  const location = atsLocation(provider, raw);
  const workMode = atsWorkMode(provider, raw);
  const remote = workMode === 'Remote';
  const description = atsDescription(provider, raw);
  const sourceId = `board:${provider}:${slug}`;
  const rawId = raw.id || raw.shortcode || raw.internal_job_id || raw.jobId || '';
  const company = atsCompany(provider, payload || {}, raw, label, slug);

  let salary = '';
  if (provider === 'lever') salary = salaryFrom(raw.salaryRange);
  if (provider === 'ashby') salary = cleanText(raw.compensation?.compensationTierSummary || raw.compensation?.scrapeableCompensationSalarySummary || '');
  salary = capText(salary, 120);

  return {
    ...sourceItemBase({ provider, slug, kind: 'board', label, sourceId }),
    id: itemId(provider, slug, rawId, normaliseKey(`${title}|${url}`)),
    title,
    company,
    location,
    workMode,
    remote,
    salary,
    deadline: atsDeadline(provider, raw, now),
    postedAt: atsPosted(provider, raw),
    description,
    url,
    eastAfrica: isEastAfrica(`${location} ${title}`)
  };
}

export function parseAtsPayload(provider, payload, {
  label = '', slug = '', now = new Date()
} = {}) {
  const rows = atsRows(provider, payload).slice(0, DISCOVERY_PER_BOARD);
  return rows
    .map(raw => normaliseAtsItem(provider, raw, { label, slug, now, payload }))
    .filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Network                                                             */
/* ------------------------------------------------------------------ */

async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared && declared > maxBytes) {
    throw new DiscoveryError('source_too_large', 502, 'That board is too large to refresh at once.');
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        try { await reader.cancel(); } catch { /* ignore */ }
        throw new DiscoveryError('source_too_large', 502, 'That board is too large to refresh at once.');
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function getText(url, { maxBytes, timeoutMs = 12_000, accept }) {
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: accept,
        'User-Agent': USER_AGENT
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new DiscoveryError('source_timeout', 504, 'That source took too long to answer.');
    }
    throw new DiscoveryError('source_unavailable', 502, 'That source could not be reached.');
  }

  if (!response.ok) {
    throw new DiscoveryError('source_unavailable', 502, 'That source did not answer successfully.');
  }

  try {
    const expected = new URL(url).hostname.replace(/^www\./, '');
    const final = new URL(response.url || url).hostname.replace(/^www\./, '');
    const sameSite = final === expected
      || final.endsWith(`.${expected}`)
      || expected.endsWith(`.${final}`);
    if (!sameSite) {
      throw new DiscoveryError('source_unavailable', 502, 'That source redirected somewhere unexpected.');
    }
  } catch (error) {
    if (error instanceof DiscoveryError) throw error;
    throw new DiscoveryError('source_unreadable', 502, 'That source returned an unreadable answer.');
  }

  try {
    return await readLimited(response, maxBytes);
  } catch (error) {
    if (error instanceof DiscoveryError) throw error;
    throw new DiscoveryError('source_unreadable', 502, 'That source returned an unreadable answer.');
  }
}

export async function fetchFeed(feedId, { now = new Date() } = {}) {
  const url = feedUrl(feedId);
  if (!url) throw new DiscoveryError('unknown_feed', 400, 'That public feed is not supported.');
  const xml = await getText(url, {
    maxBytes: feedLimit(feedId),
    accept: 'application/rss+xml, application/xml, text/xml'
  });
  const parser = feedId === 'reliefweb'
    ? parseReliefWebFeed
    : feedId === 'undp'
      ? parseUndpFeed
      : parseJobwebFeed;
  return parser(xml, { now });
}

export async function fetchBoard({ provider, slug, label }, { now = new Date() } = {}) {
  const cleanSlug = normaliseBoardSlug(slug);
  const url = boardApiUrl(provider, cleanSlug);
  if (!url) throw new DiscoveryError('unknown_board', 400, 'That board provider is not supported.');
  const payloadText = await getText(url, {
    maxBytes: boardLimit(provider),
    accept: 'application/json'
  });
  let payload;
  try {
    payload = JSON.parse(payloadText);
  } catch {
    throw new DiscoveryError('source_unreadable', 502, 'That board returned an unreadable answer.');
  }
  return parseAtsPayload(provider, payload, { label, slug: cleanSlug, now });
}
