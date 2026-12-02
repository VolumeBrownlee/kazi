import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  extractFromHtml,
  fallbackFor,
  htmlToText,
  parseJsonLd,
  pickJobPosting
} from '../api/_extract.js';
import {
  EnrichError,
  isBlockedHost,
  isPrivateAddress,
  isPrivateHostname,
  validateTarget
} from '../api/_url-safety.js';
import { canonicalizeUrl, duplicateKey } from '../js/url.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = name => readFileSync(join(here, 'fixtures/enrich', name), 'utf8');
const REF = new Date(2026, 10, 28); // Saturday, 28 November 2026

test('reads a complete Greenhouse JobPosting', () => {
  const data = extractFromHtml(
    fixture('greenhouse-jsonld.html'),
    'https://boards.greenhouse.io/nilefintech/jobs/123456',
    { refDate: REF }
  );

  assert.equal(data.extraction, 'jsonld');
  assert.equal(data.role, 'Programme Associate');
  assert.equal(data.company, 'Nile Fintech');
  assert.equal(data.location, 'Kampala, Uganda');
  assert.equal(data.salary, 'UGX 3,500,000 – 4,200,000 / month');
  assert.deepEqual(data.salaryStructured, {
    min: 3500000,
    max: 4200000,
    currency: 'UGX',
    unit: 'MONTH'
  });
  assert.equal(data.deadline, '2026-12-05');
  assert.equal(data.postedAt, '2026-11-20');
  assert.equal(data.employmentType, 'Full-time');
  assert.equal(data.applicationEmail, 'jobs@nilefintech.example');
  assert.equal(data.directApply, true);
  assert.equal(data.applyUrl, 'https://boards.greenhouse.io/nilefintech/jobs/123456');
  assert.equal(data.canonicalUrl, 'https://boards.greenhouse.io/nilefintech/jobs/123456');
  assert.match(data.description, /Monitor field activities/);
  assert.equal(data.warnings.length, 0);
});

test('resolves @graph references and multiple locations', () => {
  const data = extractFromHtml(
    fixture('graph-jsonld.html'),
    'https://savanna.example/careers/me-officer',
    { refDate: REF }
  );

  assert.equal(data.role, 'Monitoring & Evaluation Officer');
  assert.equal(data.company, 'Savanna Health');
  assert.equal(data.location, 'Jinja, Uganda · Mbale, Uganda');
  assert.equal(data.deadline, '2026-12-01');
  assert.equal(data.extraction, 'jsonld');
});

test('picks the most complete JobPosting from an array', () => {
  const data = extractFromHtml(
    fixture('lever-jsonld.html'),
    'https://jobs.lever.co/acme/senior-data-analyst',
    { refDate: REF }
  );

  assert.equal(data.role, 'Senior Data Analyst');
  assert.equal(data.company, 'Acme');
  assert.equal(data.location, 'Nairobi, Kenya');
  assert.equal(data.workMode, 'Remote');
  assert.equal(data.salary, 'USD 60,000 / year');
  assert.deepEqual(data.salaryStructured, {
    min: 60000,
    max: null,
    currency: 'USD',
    unit: 'YEAR'
  });
});

test('reads ReliefWeb salary range, datetime deadline and employment types', () => {
  const data = extractFromHtml(
    fixture('reliefweb-jsonld.html'),
    'https://reliefweb.int/job/1234567/shelter-cluster-coordinator',
    { refDate: REF }
  );

  assert.equal(data.company, 'International Rescue Committee');
  assert.equal(data.location, 'Mogadishu, Somalia');
  assert.equal(data.salary, 'USD 45,000 – 60,000 / year');
  assert.equal(data.deadline, '2026-12-15');
  assert.equal(data.postedAt, '2026-11-01');
  assert.equal(data.employmentType, 'Full-time, Contract');
  assert.equal(data.source, 'ReliefWeb');
});

test('falls back to Open Graph and page text', () => {
  const data = extractFromHtml(
    fixture('generic-og.html'),
    'https://acme.example/careers/programme-officer?utm_source=alert',
    { refDate: REF }
  );

  assert.equal(data.extraction, 'opengraph');
  assert.equal(data.role, 'Programme Officer');
  assert.equal(data.company, 'Acme Foundation');
  assert.equal(data.location, 'Kampala');
  assert.equal(data.deadline, '2026-12-12');
  assert.equal(data.canonicalUrl, 'https://acme.example/careers/programme-officer');
});

test('ignores malformed JSON-LD and uses Open Graph', () => {
  const data = extractFromHtml(
    fixture('malformed-jsonld.html'),
    'https://helpuganda.example/jobs/field-coordinator',
    { refDate: REF }
  );

  assert.equal(data.extraction, 'opengraph');
  assert.equal(data.role, 'Field Coordinator');
  assert.equal(data.company, 'Help Uganda');
  assert.equal(data.location, 'Gulu');
});

test('falls back to the link slug when a page has no job data', () => {
  const data = extractFromHtml(
    fixture('no-data.html'),
    'https://jobs.nilefintech.com/jobs/programme-associate',
    { refDate: REF }
  );

  assert.equal(data.extraction, 'slug');
  assert.equal(data.role, 'Programme Associate');
  assert.equal(data.company, 'Nilefintech');
  assert.ok(data.warnings.some(warning => /no readable job details/i.test(warning)));
  assert.ok(data.warnings.some(warning => /No deadline found/i.test(warning)));
});

test('does not use a job board name as the company', () => {
  const data = extractFromHtml(
    fixture('brightermonday-og.html'),
    'https://www.brightermonday.co.ug/jobs/programme-officer-at-nile-fintech-12345',
    { refDate: REF }
  );

  assert.equal(data.role, 'Programme Officer');
  assert.equal(data.company, 'Nile Fintech');
  assert.notEqual(data.company, 'BrighterMonday');
});

test('warns when the deadline has passed', () => {
  const data = extractFromHtml(
    fixture('expired.html'),
    'https://example.org/jobs/old-programme-role',
    { refDate: REF }
  );

  assert.equal(data.deadline, '2020-01-31');
  assert.ok(data.warnings.some(warning => /deadline has passed/i.test(warning)));
});

test('warns when a page was truncated', () => {
  const data = extractFromHtml(
    fixture('greenhouse-jsonld.html'),
    'https://boards.greenhouse.io/nilefintech/jobs/123456',
    { refDate: REF, truncated: true }
  );

  assert.ok(data.warnings.some(warning => /too large/i.test(warning)));
});

test('parses JSON-LD blocks independently', () => {
  const html = `
    <script type="application/ld+json">{ broken </script>
    <script type="application/ld+json">{"@type":"JobPosting","title":"Data Officer"}</script>`;
  const { nodes } = parseJsonLd(html);
  const posting = pickJobPosting(nodes);
  assert.equal(posting.title, 'Data Officer');
});

test('converts HTML descriptions to readable text', () => {
  assert.equal(
    htmlToText('<p>Hello &amp; welcome</p><p>Second&nbsp;line</p>'),
    'Hello & welcome\nSecond line'
  );
  assert.equal(
    htmlToText('<ul><li>One</li><li>Two</li></ul>'),
    '• One\n• Two'
  );
});

test('builds a useful fallback from a LinkedIn link', () => {
  const fallback = fallbackFor(
    'https://www.linkedin.com/jobs/view/programme-associate-at-nile-fintech-1234567890'
  );
  assert.equal(fallback.source, 'LinkedIn');
  assert.equal(fallback.role, 'Programme Associate');
  assert.equal(fallback.company, 'Nile Fintech');
  assert.equal(fallback.extraction, 'link');
});

test('canonicalises tracking links for dedupe', () => {
  assert.equal(
    canonicalizeUrl('https://www.Example.com/jobs/role/?utm_source=x&gh_jid=12&b=2#top'),
    'https://example.com/jobs/role?b=2&gh_jid=12'
  );
  assert.equal(
    canonicalizeUrl('https://example.com:443/jobs/role'),
    'https://example.com/jobs/role'
  );
  assert.equal(canonicalizeUrl('ftp://example.com/jobs/role'), '');
  assert.equal(canonicalizeUrl('not a link'), '');
});

test('builds duplicate keys from company, role and location', () => {
  assert.equal(
    duplicateKey({ company: 'Nile Fintech', role: 'Programme Associate', location: 'Kampala' }),
    'nile fintech|programme associate|kampala'
  );
  assert.equal(duplicateKey({ company: '', role: 'Programme Associate' }), '');
});

test('blocks known job boards without fetching', () => {
  assert.equal(isBlockedHost('linkedin.com'), true);
  assert.equal(isBlockedHost('www.linkedin.com'), true);
  assert.equal(isBlockedHost('jobs.linkedin.com'), true);
  assert.equal(isBlockedHost('notlinkedin.com'), false);
  assert.equal(isBlockedHost('linkedin.com.evil.example'), false);
  assert.equal(isBlockedHost('indeed.com'), true);
  assert.equal(isBlockedHost('glassdoor.com'), true);
});

test('rejects private and reserved addresses', () => {
  for (const address of [
    '127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.0.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fc00::1', 'fe80::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1'
  ]) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateAddress(address), false, address);
  }
  assert.equal(isPrivateHostname('metadata.google.internal'), true);
  assert.equal(isPrivateHostname('printer.local'), true);
  assert.equal(isPrivateHostname('example.com'), false);
});

test('validates URLs before any network work', () => {
  const rejects = (value, code) => {
    assert.throws(
      () => validateTarget(value),
      error => error instanceof EnrichError && error.code === code,
      value
    );
  };

  rejects('http://127.0.0.1/', 'blocked_host');
  rejects('http://localhost/', 'blocked_host');
  rejects('http://[::1]/', 'blocked_host');
  rejects('http://169.254.169.254/latest/meta-data/', 'blocked_host');
  rejects('http://10.0.0.1/', 'blocked_host');
  rejects('http://192.168.1.1/', 'blocked_host');
  rejects('http://172.16.0.1/', 'blocked_host');
  rejects('http://100.64.0.1/', 'blocked_host');
  rejects('http://0.0.0.0/', 'blocked_host');
  rejects('http://metadata.google.internal/', 'blocked_host');
  rejects('http://[::ffff:127.0.0.1]/', 'blocked_host');
  rejects('http://2130706433/', 'blocked_host');
  rejects('https://example.com@127.0.0.1/', 'invalid_url');
  rejects('file:///etc/passwd', 'invalid_url');
  rejects('ftp://example.com/', 'invalid_url');
  rejects('https://example.com:8080/', 'invalid_url');
  rejects('', 'invalid_url');
  rejects('https://linkedin.com/jobs/view/123', 'blocked_host');

  const valid = validateTarget('https://example.com/jobs/role?x=1#fragment');
  assert.equal(valid.toString(), 'https://example.com/jobs/role?x=1');
});
