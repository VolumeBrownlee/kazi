/* Kazi — read a public job page.
   JSON-LD JobPosting first, then Open Graph and readable text, then the URL
   slug. No browser, no JavaScript execution and no page storage. */

import { parseJobMessage, parseLink, detectSource } from '../js/parse.js';
import { canonicalizeUrl } from '../js/url.js';

const MAX_DESCRIPTION = 20000;
const MAX_PAGE_TEXT = 60000;
const MAX_SALARY = 100000000000;

const BOARD_NAMES = [
  'linkedin', 'indeed', 'glassdoor', 'greenhouse', 'lever', 'workable',
  'ashby', 'workday', 'smartrecruiters', 'bamboohr', 'recruitee',
  'teamtailor', 'reliefweb', 'brightermonday', 'devex', 'unjobs',
  'facebook', 'instagram', 'twitter', 'tiktok', 'youtube', 'whatsapp'
];

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', bull: '•', middot: '·', euro: '€',
  pound: '£', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™',
  deg: '°', times: '×', divide: '÷', laquo: '«', raquo: '»'
};

export function decodeEntities(value) {
  return String(value || '').replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, code) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X';
      const number = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (Number.isFinite(number) && number > 0 && number <= 0x10ffff) {
        try { return String.fromCodePoint(number); } catch { return match; }
      }
      return match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

export function htmlToText(html) {
  let text = String(html || '');
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  text = text.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<li\b[^>]*>/gi, '• ');
  text = text.replace(/<\/li>/gi, '\n');
  text = text.replace(/<\/(ul|ol)>/gi, '\n');
  text = text.replace(/<\/(p|div|section|article|main|header|footer|h[1-6]|tr|table|blockquote|pre)>/gi, '\n');
  text = text.replace(/<[^>]+>/g, ' ');
  text = decodeEntities(text);
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanText(value) {
  return decodeEntities(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function firstText(...values) {
  for (const value of values) {
    const text = cleanText(value);
    if (text) return text;
  }
  return '';
}

function firstBlock(...values) {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text) return text;
  }
  return '';
}

function attrMap(tag) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match;
  while ((match = re.exec(tag))) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

function readMeta(html) {
  const meta = new Map();
  const metaRe = /<meta\b[^>]*>/gi;
  let match;
  while ((match = metaRe.exec(html))) {
    const attrs = attrMap(match[0]);
    const key = String(attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content != null) meta.set(key, cleanText(attrs.content));
  }

  let canonical = '';
  const linkRe = /<link\b[^>]*>/gi;
  while ((match = linkRe.exec(html))) {
    const attrs = attrMap(match[0]);
    if (/\bcanonical\b/i.test(attrs.rel || '') && attrs.href) {
      canonical = cleanText(attrs.href);
      break;
    }
  }

  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1Tag = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);

  return {
    ogTitle: meta.get('og:title') || meta.get('twitter:title') || '',
    ogDescription: meta.get('og:description') || meta.get('twitter:description') || meta.get('description') || '',
    ogSiteName: meta.get('og:site_name') || meta.get('application-name') || '',
    ogUrl: meta.get('og:url') || '',
    articlePublished: meta.get('article:published_time') || '',
    title: titleTag ? htmlToText(titleTag[1]) : '',
    h1: h1Tag ? htmlToText(h1Tag[1]) : '',
    canonical
  };
}

function collectNodes(value, out, seen, depth = 0) {
  if (!value || depth > 5) return;
  if (Array.isArray(value)) {
    for (const item of value) collectNodes(item, out, seen, depth + 1);
    return;
  }
  if (typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  out.push(value);
  if (value['@graph']) collectNodes(value['@graph'], out, seen, depth + 1);
  if (value.mainEntity) collectNodes(value.mainEntity, out, seen, depth + 1);
  if (value.itemListElement) collectNodes(value.itemListElement, out, seen, depth + 1);
}

function cleanJsonLd(raw) {
  return String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/^\s*<!--/, '')
    .replace(/-->\s*$/, '')
    .replace(/;\s*$/, '')
    .trim();
}

export function parseJsonLd(html) {
  const nodes = [];
  const byId = new Map();
  const blocks = [];
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html))) blocks.push(match[1]);

  for (const block of blocks) {
    let parsed;
    try {
      parsed = JSON.parse(cleanJsonLd(block));
    } catch {
      continue;
    }
    collectNodes(parsed, nodes, new Set());
  }
  for (const node of nodes) {
    if (typeof node['@id'] === 'string') byId.set(node['@id'], node);
  }
  return { nodes, byId };
}

function typeList(node) {
  const raw = node && typeof node === 'object' ? node['@type'] : null;
  const list = Array.isArray(raw) ? raw : [raw];
  return list
    .filter(value => typeof value === 'string')
    .map(value => value.split(/[/#:]/).pop().toLowerCase());
}

function resolveRef(value, byId, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 4) return value;
  if (typeof value['@id'] === 'string' && Object.keys(value).length <= 3 && byId.has(value['@id'])) {
    return resolveRef(byId.get(value['@id']), byId, depth + 1);
  }
  return value;
}

function postingScore(posting) {
  const weights = {
    title: 4,
    hiringOrganization: 3,
    description: 2,
    jobLocation: 2,
    validThrough: 2,
    baseSalary: 1,
    datePosted: 1,
    employmentType: 1,
    applicationContact: 1,
    url: 1
  };
  let score = 0;
  for (const [key, weight] of Object.entries(weights)) {
    const value = posting[key];
    if (value !== undefined && value !== null && value !== '') score += weight;
  }
  return score;
}

export function pickJobPosting(nodes) {
  const postings = nodes.filter(node => typeList(node).includes('jobposting'));
  if (!postings.length) return null;
  return postings.slice().sort((a, b) => postingScore(b) - postingScore(a))[0];
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 && value <= MAX_SALARY ? value : null;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[^\d.]/g, '');
    if (!cleaned) return null;
    const number = Number(cleaned);
    return Number.isFinite(number) && number > 0 && number <= MAX_SALARY ? number : null;
  }
  return null;
}

function unitKey(value) {
  const text = String(value || '').toUpperCase();
  if (text.includes('HOUR')) return 'hour';
  if (text.includes('DAY')) return 'day';
  if (text.includes('WEEK')) return 'week';
  if (text.includes('MONTH')) return 'month';
  if (text.includes('YEAR') || text.includes('ANNUAL')) return 'year';
  return '';
}

function formatSalary({ min, max, currency, unit }) {
  const format = value => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
  const money = value => `${currency ? `${currency} ` : ''}${format(value)}`;
  const low = min ?? max;
  const high = max ?? min;
  let text = low != null && high != null && high !== low
    ? `${money(low)} – ${format(high)}`
    : money(low);
  if (unit) text += ` / ${unit}`;
  return text.trim();
}

function salaryFrom(raw) {
  if (raw == null) return null;
  const base = Array.isArray(raw) ? raw[0] : raw;
  if (typeof base === 'number' || typeof base === 'string') {
    const value = toNumber(base);
    if (value == null) return null;
    const salary = { min: value, max: null, currency: '', unit: '' };
    return { ...salary, text: formatSalary(salary) };
  }
  if (typeof base !== 'object') return null;

  const value = base.value;
  const spec = value && typeof value === 'object' ? value : base;
  const currency = cleanText(base.currency || base.priceCurrency || spec.currency || '').toUpperCase();
  let min = toNumber(spec.minValue ?? spec.min ?? spec.value ?? base.price ?? value);
  let max = toNumber(spec.maxValue ?? spec.max ?? (typeof value === 'number' || typeof value === 'string' ? null : value));
  if (min == null) min = max;
  if (max == null) max = null;
  if (min == null) return null;
  const unit = unitKey(spec.unitText || spec.unit || base.unitText || '');
  const salary = { min, max, currency, unit };
  return { ...salary, text: formatSalary(salary) };
}

function orgName(value, byId) {
  const org = resolveRef(value, byId);
  if (typeof org === 'string') return cleanText(org);
  if (org && typeof org === 'object') return cleanText(org.name || org.legalName || '');
  return '';
}

function countryName(value) {
  const country = Array.isArray(value) ? value[0] : value;
  if (typeof country === 'string') return cleanText(country);
  if (country && typeof country === 'object') return cleanText(country.name || country['@id'] || '');
  return '';
}

function locationText(value, byId) {
  const list = Array.isArray(value) ? value : [value];
  const parts = [];
  for (const raw of list) {
    const place = resolveRef(raw, byId);
    if (!place) continue;
    if (typeof place === 'string') {
      const text = cleanText(place);
      if (text) parts.push(text);
      continue;
    }
    if (typeof place !== 'object') continue;
    const address = resolveRef(place.address, byId);
    if (typeof address === 'string') {
      const text = cleanText(address);
      if (text) parts.push(text);
      continue;
    }
    const bits = address && typeof address === 'object'
      ? [address.addressLocality, address.addressRegion, countryName(address.addressCountry)]
        .map(cleanText)
        .filter(Boolean)
      : [];
    const unique = bits.filter((bit, index, all) => all.indexOf(bit) === index);
    if (unique.length) parts.push(unique.join(', '));
    else if (place.name) parts.push(cleanText(place.name));
  }
  return [...new Set(parts)].filter(Boolean).slice(0, 2).join(' · ');
}

function workModeFrom(posting, byId) {
  const raw = posting.jobLocationType;
  const type = Array.isArray(raw) ? raw.join(' ') : raw;
  if (/telecommute/i.test(String(type || ''))) return 'Remote';
  const list = Array.isArray(posting.jobLocation) ? posting.jobLocation : [posting.jobLocation];
  for (const item of list) {
    const place = resolveRef(item, byId);
    if (typeList(place).includes('virtuallocation')) return 'Remote';
  }
  return '';
}

function emailFrom(posting, byId) {
  const contact = resolveRef(posting.applicationContact, byId);
  const list = Array.isArray(contact) ? contact : [contact];
  for (const entry of list) {
    const email = typeof entry === 'string' ? entry : entry?.email;
    const text = cleanText(email);
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return text;
  }
  return '';
}

function resolveUrl(value, pageUrl) {
  if (!value) return '';
  try {
    const url = new URL(String(value), pageUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function employmentLabel(value) {
  const list = Array.isArray(value) ? value : [value];
  const map = {
    FULL_TIME: 'Full-time',
    PART_TIME: 'Part-time',
    CONTRACTOR: 'Contract',
    TEMPORARY: 'Temporary',
    INTERN: 'Internship',
    VOLUNTEER: 'Volunteer',
    PER_DIEM: 'Per diem',
    OTHER: 'Other'
  };
  return [...new Set(list.map(item => map[String(item || '').toUpperCase()] || cleanText(item)).filter(Boolean))].join(', ');
}

function dateOnly(value) {
  const text = String(value || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!match) return '';
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== match[0]) return '';
  return match[0];
}

function isoDate(date) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return '';
  const pad = number => String(number).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

const GENERIC_TITLES = new Set([
  'careers', 'career', 'jobs', 'job', 'vacancies', 'vacancy', 'openings',
  'open positions', 'current openings', 'job details', 'job description',
  'about us', 'about', 'home', 'welcome', 'apply', 'apply now',
  'work with us', 'join us', 'join our team'
]);

function usableTitle(value) {
  const text = cleanText(value);
  if (!text || text.length < 3 || text.length > 90) return '';
  if (text.split(/\s+/).length > 12) return '';
  if (!/[a-z]/i.test(text)) return '';
  if (GENERIC_TITLES.has(text.toLowerCase())) return '';
  return text;
}

function h1Role(value) {
  const text = cleanText(value);
  if (!text) return '';
  const parsed = parseJobMessage(text);
  if (parsed.role) return parsed.role;
  const first = text.split(/\s*[|–—]\s*|\s+-\s+/)[0].trim();
  return usableTitle(first);
}

function isBoardOrEmpty(value) {
  const name = cleanText(value).toLowerCase();
  if (!name) return true;
  return BOARD_NAMES.some(board => name === board || name.includes(board));
}

function inferWorkMode(text) {
  const value = String(text || '').toLowerCase();
  if (/\b(hybrid (?:role|position|job|work)|this (?:role|position) is hybrid)\b/.test(value)) return 'Hybrid';
  if (/\b(fully remote|remote[- ]first|remote (?:role|position|job|work)|this (?:role|position) is remote|work from home|telecommute|teleworking)\b/.test(value)) return 'Remote';
  if (/\b(on[- ]site (?:role|position|job|work)|this (?:role|position) is on[- ]site|in[- ]person role|office[- ]based role)\b/.test(value)) return 'On-site';
  return '';
}

function cleanLocation(value) {
  const text = cleanText(value);
  if (!text || text.length > 70) return '';
  if (text.split(/\s+/).length > 8) return '';
  if (/[.!?;]/.test(text)) return '';
  return text;
}

function looksLikePlace(value) {
  const text = cleanText(value);
  if (!text || text.length > 60) return false;
  if (/\b(remote|hybrid|on[- ]?site|full[- ]?time|part[- ]?time|contract|temporary|internship|volunteer|m\/f|d\/f|all genders|multiple positions?)\b/i.test(text)) return false;
  if (/[.!?;]/.test(text)) return false;
  if (/\d{4}/.test(text)) return false;
  const words = text.split(/\s+/);
  if (words.length > 4) return false;
  if (text.includes(',')) return true;
  return words.length >= 2 && words.every(word => /^[A-Z][a-z]/.test(word));
}

function splitRoleLocation(value) {
  const text = cleanText(value);
  const match = /^(.*\S)\s*\(([^()]{2,60})\)\s*$/.exec(text);
  if (!match) return { role: text, location: '' };
  const inner = cleanText(match[2]);
  if (!looksLikePlace(inner)) return { role: text, location: '' };
  return { role: cleanText(match[1]), location: inner };
}

function looksClientRendered(html, pageText, hasJsonLd) {
  if (hasJsonLd) return false;
  if (pageText.length >= 700) return false;
  return /<div[^>]+id=["'](?:root|app|__next|__nuxt)["']/i.test(html);
}

function fromPosting(posting, pageUrl, byId) {
  return {
    role: cleanText(posting.title || posting.name),
    company: orgName(posting.hiringOrganization, byId),
    location: locationText(posting.jobLocation, byId),
    workMode: workModeFrom(posting, byId),
    salary: salaryFrom(posting.baseSalary),
    deadline: dateOnly(posting.validThrough),
    postedAt: dateOnly(posting.datePosted),
    employmentType: employmentLabel(posting.employmentType),
    description: htmlToText(posting.description).slice(0, MAX_DESCRIPTION),
    applicationEmail: emailFrom(posting, byId),
    applyUrl: resolveUrl(posting.url, pageUrl),
    directApply: posting.directApply === true
  };
}

export function fallbackFor(rawUrl) {
  const url = String(rawUrl || '');
  const link = parseLink(url);
  return {
    role: link.role || '',
    company: link.company || '',
    location: link.location || '',
    source: detectSource(url) || link.source || 'Direct',
    url,
    extraction: 'link',
    warnings: []
  };
}

export function extractFromHtml(html, pageUrl, { refDate = new Date(), truncated = false, now = new Date() } = {}) {
  const source = String(html || '');
  const meta = readMeta(source);
  const { nodes, byId } = parseJsonLd(source);
  const posting = pickJobPosting(nodes);
  const ld = posting ? fromPosting(posting, pageUrl, byId) : null;
  const pageText = htmlToText(source).slice(0, MAX_PAGE_TEXT);

  const textSample = [meta.ogTitle, meta.ogDescription, meta.h1, pageText.slice(0, MAX_DESCRIPTION)]
    .filter(Boolean)
    .join('\n');
  const textParse = textSample.trim() ? parseJobMessage(textSample, { refDate }) : null;
  const titleParse = meta.ogTitle ? parseJobMessage(meta.ogTitle, { refDate }) : null;
  const slug = parseLink(pageUrl);
  const h1 = h1Role(meta.h1);
  const pageTitleRole = h1Role(meta.title);
  const board = isBoardOrEmpty(meta.ogSiteName);

  const roleParts = splitRoleLocation(firstText(ld?.role, titleParse?.role, h1, pageTitleRole, slug.role));
  const role = roleParts.role;
  const company = firstText(
    ld?.company,
    titleParse?.company,
    board ? '' : meta.ogSiteName,
    slug.company,
    textParse?.company
  );
  const location = firstText(
    ld?.location,
    cleanLocation(textParse?.location),
    cleanLocation(slug.location),
    roleParts.location
  );
  const deadline = firstText(ld?.deadline, textParse?.deadline);
  const salary = ld?.salary?.text || cleanText(textParse?.salary);
  const applicationEmail = firstText(ld?.applicationEmail, textParse?.applicationEmail);
  const workMode = firstText(
    ld?.workMode,
    inferWorkMode([role, meta.ogDescription, pageText.slice(0, 1200)].join(' '))
  );
  const description = firstBlock(
    ld?.description,
    meta.ogDescription.length >= 20 ? meta.ogDescription : '',
    pageText.slice(0, 2000)
  ).slice(0, MAX_DESCRIPTION);

  let canonicalUrl = canonicalizeUrl(meta.canonical || meta.ogUrl || pageUrl) || canonicalizeUrl(pageUrl);
  if (canonicalUrl.startsWith('http://') && String(pageUrl).startsWith('https://')) {
    canonicalUrl = `https://${canonicalUrl.slice(7)}`;
  }
  const sourceName = detectSource(pageUrl, pageText.slice(0, 3000)) || slug.source || 'Direct';
  const tags = [...new Set([...(textParse?.tags || []), workMode].filter(Boolean))].slice(0, 5);

  let extraction = 'slug';
  if (ld && (ld.role || ld.company || ld.description)) extraction = 'jsonld';
  else if (meta.ogTitle || meta.ogDescription || meta.ogSiteName) extraction = 'opengraph';
  else if (h1 || pageTitleRole || textParse?.deadline || textParse?.location || textParse?.salary || textParse?.applicationEmail) extraction = 'html';

  const warnings = [];
  if (!role) warnings.push('No job title found — add it before saving.');
  if (!company) warnings.push('Company not stated — add it before saving.');
  if (!deadline) warnings.push('No deadline found — add one so Kazi can chase it.');
  else if (isoDate(refDate) && deadline < isoDate(refDate)) warnings.push('This page says the deadline has passed.');
  if (truncated) warnings.push('The page was too large; only the first part was read.');
  if (extraction === 'slug' && (role || company)) {
    warnings.push('This page had no readable job details. We filled what the link shows.');
  }
  if (looksClientRendered(source, pageText, Boolean(ld))) {
    warnings.push('This page is rendered by JavaScript; some details may be missing.');
  }

  const confidence = {
    role: ld?.role ? 0.95 : titleParse?.role ? 0.8 : h1 ? 0.7 : pageTitleRole ? 0.65 : slug.role ? 0.5 : 0,
    company: ld?.company ? 0.95 : titleParse?.company ? 0.8 : (!board && meta.ogSiteName) ? 0.7 : slug.company ? 0.5 : textParse?.company ? 0.6 : 0,
    deadline: ld?.deadline ? 0.95 : textParse?.deadline ? 0.75 : 0,
    location: ld?.location ? 0.9 : cleanLocation(textParse?.location) ? 0.7 : roleParts.location ? 0.65 : 0
  };

  return {
    inputUrl: String(pageUrl || ''),
    canonicalUrl,
    source: sourceName,
    host: (() => {
      try { return new URL(pageUrl).hostname.replace(/^www\./, ''); } catch { return ''; }
    })(),
    extraction,
    role,
    company,
    location,
    workMode,
    salary,
    salaryStructured: ld?.salary
      ? { min: ld.salary.min, max: ld.salary.max, currency: ld.salary.currency, unit: ld.salary.unit.toUpperCase() }
      : null,
    deadline,
    deadlineConfidence: ld?.deadline ? 'high' : textParse?.deadline ? (textParse.deadlineConfidence || 'medium') : null,
    postedAt: ld?.postedAt || dateOnly(meta.articlePublished),
    employmentType: ld?.employmentType || '',
    description,
    applicationEmail,
    applyUrl: ld?.applyUrl || canonicalUrl,
    directApply: Boolean(ld?.directApply),
    tags,
    confidence,
    warnings,
    fetchedAt: now.toISOString()
  };
}
