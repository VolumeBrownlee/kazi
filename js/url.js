/* Kazi — URL canonicalisation and duplicate keys.
   Shared by the browser and the link-reading function. */

const TRACKING = new Set([
  'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'referrer', 'refid',
  'source', 'trk', 'trackingid', 'lever-source', 'gh_src', 'originalsubdomain'
]);

const KEEP = new Set([
  'jk', 'gh_jid', 'jobid', 'job_id', 'job', 'vacancy', 'vacancyid',
  'postingid', 'id'
]);

export function canonicalizeUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    url.hash = '';
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    if ((url.protocol === 'http:' && url.port === '80') || (url.protocol === 'https:' && url.port === '443')) {
      url.port = '';
    }
    const params = [];
    for (const [key, val] of url.searchParams.entries()) {
      const lower = key.toLowerCase();
      if (KEEP.has(lower) || !(TRACKING.has(lower) || lower.startsWith('utm_'))) {
        params.push([key, val]);
      }
    }
    params.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    url.search = '';
    for (const [key, val] of params) url.searchParams.append(key, val);
    if (url.pathname !== '/' && url.pathname.endsWith('/')) {
      url.pathname = url.pathname.slice(0, -1);
    }
    return url.toString();
  } catch {
    return '';
  }
}

export function normaliseKey(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function duplicateKey({ company, role, location } = {}) {
  const companyKey = normaliseKey(company);
  const roleKey = normaliseKey(role);
  if (!companyKey || !roleKey) return '';
  return `${companyKey}|${roleKey}|${normaliseKey(location)}`;
}
