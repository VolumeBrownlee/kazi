import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DISCOVERY_MAX_BOARDS,
  deadlineLabel,
  dedupeDiscovery,
  isEastAfrica,
  normaliseDiscoverySettings,
  normaliseWatchlist,
  parseBoardReference,
  rankDiscovery
} from '../js/discover.js';
import {
  parseAtsPayload,
  parseJobwebFeed,
  parseReliefWebFeed,
  parseUndpFeed,
  feedLimit,
  feedUrl
} from '../api/_discover.js';

const NOW = new Date('2026-12-04T09:00:00.000Z');

const reliefWebXml = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel>
  <item>
    <title>WASH Officer</title>
    <link>https://reliefweb.int/job/123/wash-officer</link>
    <guid>https://reliefweb.int/job/123/wash-officer</guid>
    <pubDate>Fri, 04 Dec 2026 05:26:54 +0000</pubDate>
    <description>&lt;div&gt;Country: Uganda&lt;/div&gt;&lt;div&gt;Organization: Savanna Health Initiative&lt;/div&gt;&lt;div&gt;Closing date: 15 Jan 2027&lt;/div&gt;&lt;p&gt;Support water and sanitation work.&lt;/p&gt;</description>
  </item>
  <item>
    <title>Analyst</title>
    <link>https://reliefweb.int/job/456/analyst</link>
    <pubDate>Thu, 03 Dec 2026 08:00:00 +0000</pubDate>
    <description>&lt;div&gt;Country: Panama&lt;/div&gt;&lt;div&gt;Organization: Example Org&lt;/div&gt;&lt;div&gt;Closing date: 20 Dec 2026&lt;/div&gt;</description>
  </item>
</channel></rss>`;

const undpXml = `<?xml version="1.0" encoding="ISO-8859-1" ?>
<rss version="0.91"><channel>
  <item>
    <title>Programme Analyst - Nairobi, Kenya</title>
    <link>https://jobs.undp.org/requisitions/job/12345</link>
    <description>Application Deadline: 22 December 2026&lt;br/&gt;</description>
    <pubDate>Fri, 04 Dec 2026 02:14:59 EST</pubDate>
  </item>
  <item>
    <title>Project Assistant - Santiago, Chile</title>
    <link>https://jobs.undp.org/requisitions/job/67890</link>
    <description>Application Deadline: 10 December 2026&lt;br/&gt;</description>
    <pubDate>Thu, 03 Dec 2026 02:14:59 EST</pubDate>
  </item>
</channel></rss>`;

const jobwebXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>F and B Manager at Fountain Palace Hotel &amp; Suites</title>
    <link>https://jobwebuganda.com/jobs/f-b-manager-fountain-palace-hotel-suites/</link>
    <pubDate>Fri, 04 Dec 2026 07:36:44 +0000</pubDate>
    <description><![CDATA[<p>JOB VACANCY: FOOD AND BEVERAGE (F&amp;B) MANAGER Company: Fountain Palace Hotel &amp; Suites Location: Kampala, Uganda Employment Type: Full-Time Application Deadline: 10th December 2026 Job Purpose The Food and Beverage Manager will oversee all food and beverage operations.</p><p>The post <a href="https://jobwebuganda.com/jobs/f-b-manager-fountain-palace-hotel-suites/">F and B Manager</a> appeared first on <a href="https://jobwebuganda.com">Jobweb Uganda</a>.</p>]]></description>
  </item>
  <item>
    <title>Driver at Example Logistics</title>
    <link>https://jobwebuganda.com/jobs/driver-example/</link>
    <pubDate>Thu, 03 Dec 2026 08:00:00 +0000</pubDate>
    <description><![CDATA[<p>JOB VACANCY: DRIVER Organisation: Example Logistics Duty Station: Jinja, Uganda Closing Date: 20 December 2026 About Example Logistics We move goods safely.</p>]]></description>
  </item>
</channel></rss>`;

test('company board links are parsed without trusting arbitrary hosts', () => {
  assert.deepEqual(parseBoardReference('https://boards.greenhouse.io/acme'), { provider: 'greenhouse', slug: 'acme' });
  assert.deepEqual(parseBoardReference('https://job-boards.greenhouse.io/acme/jobs/12'), { provider: 'greenhouse', slug: 'acme' });
  assert.deepEqual(parseBoardReference('https://jobs.lever.co/acme'), { provider: 'lever', slug: 'acme' });
  assert.deepEqual(parseBoardReference('https://jobs.ashbyhq.com/acme'), { provider: 'ashby', slug: 'acme' });
  assert.deepEqual(parseBoardReference('https://acme.workable.com'), { provider: 'workable', slug: 'acme' });
  assert.deepEqual(parseBoardReference('https://jobs.smartrecruiters.com/Acme'), { provider: 'smartrecruiters', slug: 'Acme' });
  assert.deepEqual(parseBoardReference('acme', 'lever'), { provider: 'lever', slug: 'acme' });
  assert.ok(parseBoardReference('https://example.com/acme').error);
  assert.ok(parseBoardReference('javascript:alert(1)').error);
  assert.ok(parseBoardReference('').error);
});

test('discovery settings drop unsupported feeds, boards and duplicates', () => {
  const settings = normaliseDiscoverySettings({
    feeds: ['reliefweb', 'reliefweb', 'unknown', 'undp', 'jobweb'],
    watchlists: [
      { provider: 'greenhouse', slug: 'acme', label: 'Acme' },
      { provider: 'greenhouse', slug: 'ACME', label: 'Duplicate' },
      { provider: 'not-a-board', slug: 'x' },
      { provider: 'lever', slug: 'bad slug!' }
    ]
  });
  assert.deepEqual(settings.feeds, ['reliefweb', 'undp', 'jobweb']);
  assert.equal(settings.watchlists.length, 1);
  assert.equal(settings.watchlists[0].slug, 'acme');

  const many = normaliseDiscoverySettings({
    watchlists: Array.from({ length: DISCOVERY_MAX_BOARDS + 5 }, (_, index) => ({
      provider: 'lever',
      slug: `board-${index}`
    }))
  });
  assert.equal(many.watchlists.length, DISCOVERY_MAX_BOARDS);
  assert.equal(normaliseWatchlist({ provider: 'lever', slug: 'bad slug!' }), null);
});

test('ReliefWeb items keep country, organisation and closing date', () => {
  const items = parseReliefWebFeed(reliefWebXml, { now: NOW });
  assert.equal(items.length, 2);
  const first = items[0];
  assert.equal(first.title, 'WASH Officer');
  assert.equal(first.company, 'Savanna Health Initiative');
  assert.equal(first.location, 'Uganda');
  assert.equal(first.deadline, '2027-01-15');
  assert.equal(first.eastAfrica, true);
  assert.equal(first.source, 'ReliefWeb');
  assert.equal(first.sourceId, 'feed:reliefweb');
  assert.match(first.url, /^https:\/\/reliefweb\.int\/job\/123\//);
  assert.ok(first.description.includes('water and sanitation'));
  assert.ok(!first.description.includes('Country:'));
  assert.ok(!first.description.includes('Closing date:'));
  assert.equal(items[1].eastAfrica, false);
});

test('UNDP filters to East Africa and reads the application deadline', () => {
  const items = parseUndpFeed(undpXml, { now: NOW });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Programme Analyst');
  assert.equal(items[0].location, 'Nairobi, Kenya');
  assert.equal(items[0].company, 'UNDP');
  assert.equal(items[0].deadline, '2026-12-22');
  assert.equal(items[0].eastAfrica, true);
});

test('Jobweb Uganda reads local facts from the job-only RSS feed', () => {
  assert.equal(feedUrl('jobweb'), 'https://jobwebuganda.com/feed/?post_type=job_listing');
  assert.ok(feedLimit('jobweb') >= 500_000);

  const items = parseJobwebFeed(jobwebXml, { now: NOW });
  assert.equal(items.length, 2);
  const first = items[0];
  assert.equal(first.title, 'F and B Manager at Fountain Palace Hotel & Suites');
  assert.equal(first.company, 'Fountain Palace Hotel & Suites');
  assert.equal(first.location, 'Kampala, Uganda');
  assert.equal(first.deadline, '2026-12-10');
  assert.equal(first.postedAt, '2026-12-04T07:36:44.000Z');
  assert.equal(first.eastAfrica, true);
  assert.equal(first.source, 'Jobweb Uganda');
  assert.equal(first.sourceId, 'feed:jobweb');
  assert.match(first.url, /^https:\/\/jobwebuganda\.com\/jobs\//);
  assert.ok(first.description.includes('Food and Beverage Manager'));
  assert.ok(!first.description.includes('Company:'));
  assert.ok(!first.description.includes('appeared first'));

  const second = items[1];
  assert.equal(second.company, 'Example Logistics');
  assert.equal(second.location, 'Jinja, Uganda');
  assert.equal(second.deadline, '2026-12-20');
  assert.ok(second.description.includes('We move goods safely.'));
});

test('Greenhouse, Lever, Ashby, Workable and SmartRecruiters normalise to one shape', () => {
  const greenhouse = parseAtsPayload('greenhouse', {
    jobs: [{
      id: 1,
      title: 'Data Analyst',
      absolute_url: 'https://boards.greenhouse.io/acme/jobs/1',
      location: { name: 'Kampala, Uganda' },
      content: '<p>Analyse programme data.</p>',
      first_published: '2026-12-01T08:00:00Z',
      application_deadline: '2027-01-15'
    }]
  }, { label: 'Acme', slug: 'acme', now: NOW });
  assert.equal(greenhouse.length, 1);
  assert.equal(greenhouse[0].company, 'Acme');
  assert.equal(greenhouse[0].deadline, '2027-01-15');
  assert.equal(greenhouse[0].kind, 'board');
  assert.equal(greenhouse[0].sourceId, 'board:greenhouse:acme');

  const lever = parseAtsPayload('lever', [{
    id: 'abc',
    text: 'Programme Officer',
    hostedUrl: 'https://jobs.lever.co/acme/abc',
    categories: { location: 'Kigali, Rwanda' },
    createdAt: 1764576000000,
    descriptionPlain: 'Run the programme.',
    workplaceType: 'remote',
    salaryRange: { min: 1000, max: 2000, currency: 'USD', interval: 'per-year-salary' }
  }], { label: 'Acme', slug: 'acme', now: NOW });
  assert.equal(lever[0].workMode, 'Remote');
  assert.equal(lever[0].salary, 'USD 1,000 – 2,000 / year');
  assert.equal(lever[0].url, 'https://jobs.lever.co/acme/abc');

  const ashby = parseAtsPayload('ashby', {
    jobs: [{
      id: 'a1',
      title: 'Machine Learning Engineer',
      location: 'Remote',
      jobUrl: 'https://jobs.ashbyhq.com/acme/a1',
      publishedAt: '2026-12-02T08:00:00Z',
      isRemote: true,
      workplaceType: 'Remote',
      descriptionPlain: 'Build models.',
      compensation: { compensationTierSummary: '$100K – $150K' }
    }]
  }, { label: 'Acme', slug: 'acme', now: NOW });
  assert.equal(ashby[0].workMode, 'Remote');
  assert.equal(ashby[0].salary, '$100K – $150K');

  const workable = parseAtsPayload('workable', {
    name: 'Acme',
    jobs: [{
      id: 7,
      title: 'Researcher',
      url: 'https://apply.workable.com/j/XYZ',
      published_on: '2026-12-01',
      telecommuting: true,
      locations: [{ city: 'Nairobi', region: '', country: 'Kenya', hidden: false }],
      description: '<p>Research.</p>'
    }]
  }, { label: '', slug: 'acme', now: NOW });
  assert.equal(workable[0].company, 'Acme');
  assert.equal(workable[0].location, 'Nairobi, Kenya');
  assert.equal(workable[0].workMode, 'Remote');

  const smartrecruiters = parseAtsPayload('smartrecruiters', {
    content: [{
      id: '744000',
      name: 'Field Coordinator',
      company: { identifier: 'Acme', name: 'Acme' },
      releasedDate: '2026-12-01T08:00:00Z',
      location: { fullLocation: 'Mogadishu, Somalia', remote: false, hybrid: false }
    }]
  }, { label: '', slug: 'Acme', now: NOW });
  assert.equal(smartrecruiters[0].company, 'Acme');
  assert.equal(smartrecruiters[0].url, 'https://jobs.smartrecruiters.com/Acme/744000');
});

test('dedupe prefers the richer copy and collapses tracking links', () => {
  const items = dedupeDiscovery([
    { title: 'Analyst', company: 'Acme', location: 'Nairobi', url: 'https://example.com/job?utm_source=x' },
    { title: 'Analyst', company: 'Acme', location: 'Nairobi', url: 'https://example.com/job', deadline: '2027-01-15', description: 'Long description' },
    { title: 'Different role', company: 'Acme', location: 'Nairobi', url: 'https://example.com/other' }
  ]);
  assert.equal(items.length, 2);
  assert.equal(items[0].deadline, '2027-01-15');
  assert.ok(items[0].description);
});

test('ranking puts East Africa, profile matches and near deadlines first', () => {
  const ranked = rankDiscovery([
    { id: 'generic', title: 'Generalist', company: 'Global Co', location: 'London', postedAt: '2026-12-03T00:00:00Z' },
    { id: 'match', title: 'Data Analyst', company: 'Kampala Co', location: 'Kampala, Uganda', deadline: '2026-12-08', postedAt: '2026-12-03T00:00:00Z', description: 'SQL and evaluation' }
  ], { profile: { skills: ['SQL'], headline: 'Data analyst' }, now: NOW });
  assert.equal(ranked[0].id, 'match');
  assert.ok(ranked[0].eastAfrica);
  assert.ok(ranked[0].reasons.includes('East Africa'));
  assert.ok(ranked[0].reasons.some(reason => reason.toLowerCase().includes('sql') || reason.toLowerCase().includes('data analyst')));
});

test('deadline labels and East Africa detection are predictable', () => {
  assert.equal(deadlineLabel('2026-12-04', '2026-12-04'), 'Closes today');
  assert.equal(deadlineLabel('2026-12-05', '2026-12-04'), 'Closes tomorrow');
  assert.equal(deadlineLabel('2026-12-11', '2026-12-04'), 'Closes in 7 days');
  assert.ok(deadlineLabel('2026-12-01', '2026-12-04').startsWith('Closed'));
  assert.equal(isEastAfrica('Nairobi, Kenya'), true);
  assert.equal(isEastAfrica('Kigali'), true);
  assert.equal(isEastAfrica('London, United Kingdom'), false);
});

test('the discovery endpoint returns partial results when one source fails', async () => {
  const { default: handler } = await import('../api/discover.js');
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const board = {
    jobs: [{
      id: 9,
      title: 'Programme Data Officer',
      absolute_url: 'https://boards.greenhouse.io/acme/jobs/9',
      location: { name: 'Kampala, Uganda' },
      content: '<p>Support programme data.</p>',
      first_published: '2026-12-02T08:00:00Z'
    }]
  };

  globalThis.fetch = async url => {
    const target = String(url);
    if (target.includes('reliefweb.int')) {
      return new Response(reliefWebXml, { status: 200, headers: { 'content-type': 'application/rss+xml' } });
    }
    if (target.includes('jobwebuganda.com')) {
      return new Response(jobwebXml, { status: 200, headers: { 'content-type': 'application/rss+xml' } });
    }
    if (target.includes('greenhouse') && target.includes('/acme/')) {
      return new Response(JSON.stringify(board), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('nope', { status: 503 });
  };
  console.log = () => {};

  const invoke = body => new Promise(resolve => {
    const headers = { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 200) + 1}` };
    const res = {
      statusCode: 0,
      headers: {},
      setHeader(key, value) { this.headers[key] = value; },
      end(raw) { resolve({ status: this.statusCode, body: JSON.parse(raw) }); }
    };
    handler({ method: 'POST', headers, body }, res);
  });

  try {
    const ok = await invoke({
      feeds: ['reliefweb'],
      boards: [{ provider: 'greenhouse', slug: 'acme', label: 'Acme' }]
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.ok, true);
    assert.ok(ok.body.items.length >= 3);
    assert.ok(ok.body.sources.every(source => source.status === 'ok'));
    assert.ok(ok.body.items.some(item => item.company === 'Acme'));

    const partial = await invoke({
      feeds: ['reliefweb'],
      boards: [{ provider: 'greenhouse', slug: 'unreachable', label: 'Unreachable' }]
    });
    assert.equal(partial.status, 200);
    assert.equal(partial.body.ok, true);
    assert.ok(partial.body.items.length >= 2);
    const failed = partial.body.sources.find(source => source.slug === 'unreachable');
    assert.equal(failed.status, 'error');
    assert.ok(failed.message);

    const local = await invoke({ feeds: ['jobweb'], boards: [] });
    assert.equal(local.status, 200);
    assert.ok(local.body.items.length >= 2);
    assert.ok(local.body.items.every(item => item.sourceId === 'feed:jobweb'));
    assert.equal(local.body.sources[0].status, 'ok');
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }
});
