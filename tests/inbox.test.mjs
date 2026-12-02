import test from 'node:test';
import assert from 'node:assert/strict';

import {
  INBOX_MAX,
  INBOX_TTL,
  InboxError,
  cleanLine,
  emailHtmlToText,
  hashInboxToken,
  inboxKey,
  isInboxToken,
  normaliseEmail
} from '../api/_inbox.js';
import { createInboxStore, inboxConfig } from '../api/_inbox-store.js';
import { createInboxHandler } from '../api/inbox.js';
import {
  emailTextForCapture,
  generateInboxToken,
  maskInboxToken,
  mergeSeenIds,
  unseenInboxItems
} from '../js/inbox.js';

const NOW = new Date('2026-12-02T09:00:00.000Z');

test('generated inbox tokens are 256-bit and unique', () => {
  const tokens = Array.from({ length: 20 }, () => generateInboxToken());
  assert.equal(new Set(tokens).size, tokens.length);
  for (const token of tokens) {
    assert.match(token, /^kzi_[A-Za-z0-9_-]{43}$/);
    assert.equal(isInboxToken(token), true);
  }
});

test('inbox tokens are validated, masked and hashed', () => {
  const token = generateInboxToken();
  assert.equal(isInboxToken(''), false);
  assert.equal(isInboxToken('kzi_short'), false);
  assert.equal(isInboxToken(`${token}x`), false);
  assert.equal(maskInboxToken(token).includes(token.slice(11, 40)), false);
  assert.equal(maskInboxToken(token).startsWith('kzi_'), true);

  const hash = hashInboxToken(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hashInboxToken(token), hash);
  assert.notEqual(hashInboxToken(generateInboxToken()), hash);
  assert.equal(inboxKey(hash), `kazi:inbox:${hash}`);
});

test('plain text email is kept, cleaned and dated', () => {
  const item = normaliseEmail({
    subject: '  Two new jobs for you  ',
    from: '  Alerts <alerts@example.com> ',
    text: 'Hello\r\n\r\n\r\n\r\nWe found two roles for you.\r\nApply here: https://example.com/job/1',
    receivedAt: '2026-12-01T08:30:00.000Z'
  }, { now: NOW, id: 'mail_1' });

  assert.equal(item.id, 'mail_1');
  assert.equal(item.subject, 'Two new jobs for you');
  assert.equal(item.from, 'Alerts <alerts@example.com>');
  assert.equal(item.receivedAt, '2026-12-01T08:30:00.000Z');
  assert.match(item.text, /two roles/);
  assert.match(item.text, /https:\/\/example\.com\/job\/1/);
  assert.doesNotMatch(item.text, /\r/);
  assert.doesNotMatch(item.text, /\n{3,}/);
});

test('HTML email keeps job links and drops scripts, styles and pixels', () => {
  const text = emailHtmlToText(`
    <style>body { color: red }</style>
    <script>alert('x')</script>
    <p>New role at <strong>Acme</strong></p>
    <a href="https://jobs.example.com/role/42">Apply now</a>
    <a href="https://example.com/unsubscribe">Unsubscribe</a>
    <img src="https://tracker.example.com/pixel.gif" width="1" height="1">
  `);

  assert.match(text, /New role at Acme/);
  assert.match(text, /Apply now\nhttps:\/\/jobs\.example\.com\/role\/42/);
  assert.match(text, /https:\/\/example\.com\/unsubscribe/);
  assert.doesNotMatch(text, /alert/);
  assert.doesNotMatch(text, /color: red/);
  assert.doesNotMatch(text, /tracker\.example\.com/);
});

test('the longer of plain text and HTML is used', () => {
  const plain = 'Short note with https://example.com/a';
  const html = `<p>${'A much longer HTML body. '.repeat(20)}</p><a href="https://example.com/b">Apply</a>`;
  const item = normaliseEmail({ subject: 'Jobs', text: plain, html }, { now: NOW, id: 'mail_2' });
  assert.match(item.text, /https:\/\/example\.com\/b/);
  assert.ok(item.text.length > plain.length);
});

test('email text and subjects are capped', () => {
  const item = normaliseEmail({
    subject: 's'.repeat(500),
    from: 'f'.repeat(500),
    text: `start ${'body '.repeat(4000)}`
  }, { now: NOW, id: 'mail_3' });

  assert.equal(item.subject.length, 300);
  assert.equal(item.from.length, 320);
  assert.ok(item.text.length <= 12_000);
  assert.equal(cleanLine('a\nb\tc', 10), 'a b c');
});

test('future and invalid dates fall back safely', () => {
  const future = normaliseEmail({ text: 'A role is available for you today.', receivedAt: '2027-01-01T00:00:00Z' }, { now: NOW, id: 'mail_4' });
  assert.equal(future.receivedAt, NOW.toISOString());

  const broken = normaliseEmail({ text: 'A role is available for you today.', receivedAt: 'not a date' }, { now: NOW, id: 'mail_5' });
  assert.equal(broken.receivedAt, NOW.toISOString());
});

test('empty emails and invalid payloads are rejected', () => {
  assert.throws(() => normaliseEmail(null), InboxError);
  assert.throws(() => normaliseEmail({ subject: 'Only a subject' }), error => error.code === 'empty_email');
  assert.throws(() => normaliseEmail('a string'), error => error.code === 'invalid_email');
});

test('inbox items are filtered and summarised for the capture form', () => {
  const items = [
    { id: 'b', subject: 'Second', from: 'B', receivedAt: '2026-12-02T08:00:00Z', text: 'Second body' },
    { id: 'a', subject: 'First', from: 'A', receivedAt: '2026-12-01T08:00:00Z', text: 'First body' },
    { id: 'seen', subject: 'Old', from: 'C', receivedAt: '2026-11-30T08:00:00Z', text: 'Old body' }
  ];

  const fresh = unseenInboxItems(items, ['seen']);
  assert.deepEqual(fresh.map(item => item.id), ['b', 'a']);

  const text = emailTextForCapture(fresh);
  assert.ok(text.indexOf('Email 1 — First') < text.indexOf('Email 2 — Second'));
  assert.match(text, /From: A/);
  assert.match(text, /First body/);
  assert.ok(!text.includes('Old body'));

  const seen = mergeSeenIds(['seen'], fresh, 3);
  assert.deepEqual(seen, ['seen', 'b', 'a']);
  assert.deepEqual(mergeSeenIds(['1', '2'], [{ id: '3' }, { id: '4' }], 3), ['2', '3', '4']);
});

test('unsubscribe and preference links are left out of the capture text', () => {
  const text = emailTextForCapture([{
    id: 'noise',
    subject: 'One role',
    from: 'Alerts',
    receivedAt: '2026-12-02T08:00:00Z',
    text: [
      'Role at Acme: https://example.com/jobs/1',
      'Privacy Policy Analyst at Acme — https://example.com/jobs/2',
      'Unsubscribe: https://example.com/unsubscribe',
      'Manage preferences',
      'https://example.com/preferences',
      'Privacy policy: https://example.com/privacy'
    ].join('\n')
  }]);

  assert.match(text, /https:\/\/example\.com\/jobs\/1/);
  assert.match(text, /Privacy Policy Analyst at Acme/);
  assert.match(text, /https:\/\/example\.com\/jobs\/2/);
  assert.doesNotMatch(text, /unsubscribe/i);
  assert.doesNotMatch(text, /preferences/i);
  assert.doesNotMatch(text, /privacy policy:/i);
});

test('inbox config reads the supported environment variable names', () => {
  assert.deepEqual(
    inboxConfig({ KAZI_INBOX_REST_URL: 'https://example.com/', KAZI_INBOX_REST_TOKEN: 'secret' }),
    { url: 'https://example.com', token: 'secret', configured: true }
  );
  assert.equal(inboxConfig({}).configured, false);
  assert.equal(inboxConfig({ UPSTASH_REDIS_REST_URL: 'https://upstash', UPSTASH_REDIS_REST_TOKEN: 't' }).configured, true);
});

test('the store writes, lists, clears and rate limits', async () => {
  const calls = [];
  const replies = [
    [{ result: 'OK' }, { result: 1 }, { result: 1 }],
    [{ result: [JSON.stringify({ id: '1', text: 'one' }), '{bad json', JSON.stringify({ nope: true })] }],
    [{ result: 2 }],
    [{ result: 'OK' }, { result: 3 }]
  ];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      async json() {
        return replies.shift();
      }
    };
  };
  const store = createInboxStore({ url: 'https://redis.example.com/', token: 'secret', fetchImpl });
  assert.equal(store.ready, true);

  await store.add('kazi:inbox:hash', { id: '1', text: 'one' });
  assert.equal(calls[0].url, 'https://redis.example.com/pipeline');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer secret');
  assert.deepEqual(JSON.parse(calls[0].options.body), [
    ['LPUSH', 'kazi:inbox:hash', JSON.stringify({ id: '1', text: 'one' })],
    ['LTRIM', 'kazi:inbox:hash', 0, INBOX_MAX - 1],
    ['EXPIRE', 'kazi:inbox:hash', INBOX_TTL]
  ]);

  const items = await store.list('kazi:inbox:hash');
  assert.deepEqual(items, [{ id: '1', text: 'one' }]);

  assert.equal(await store.clear('kazi:inbox:hash'), 2);

  const limited = await store.rateLimit('kazi:rate:test', 2, 60);
  assert.deepEqual(limited, { ok: false, count: 3 });
});

function fakeRequest({ method = 'GET', token = '', body, headers = {} } = {}) {
  return {
    method,
    body,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      'x-forwarded-for': '203.0.113.7',
      ...headers
    },
    socket: { remoteAddress: '203.0.113.7' }
  };
}

function fakeResponse() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    payload: null,
    setHeader(name, value) { headers[String(name).toLowerCase()] = value; },
    end(value) { this.payload = JSON.parse(String(value)); }
  };
}

function fakeInboxStore({ ready = true, limited = false } = {}) {
  const calls = [];
  let items = [];
  return {
    ready,
    calls,
    async rateLimit(key, max, windowSeconds) {
      calls.push(['rateLimit', key, max, windowSeconds]);
      return { ok: !limited, count: limited ? max + 1 : 1 };
    },
    async add(key, item) {
      calls.push(['add', key, item]);
      items = [item, ...items];
    },
    async list(key, limit) {
      calls.push(['list', key, limit]);
      return items.slice(0, limit);
    },
    async clear(key) {
      calls.push(['clear', key]);
      const count = items.length;
      items = [];
      return count;
    }
  };
}

async function run(handler, request) {
  const response = fakeResponse();
  await handler(request, response);
  return response;
}

test('the inbox endpoint rejects bad methods and tokens before touching storage', async () => {
  const store = fakeInboxStore();
  const handler = createInboxHandler(store, { logger: { log() {} } });

  const method = await run(handler, fakeRequest({ method: 'PUT', token: generateInboxToken() }));
  assert.equal(method.statusCode, 405);
  assert.equal(method.payload.error, 'method_not_allowed');
  assert.equal(method.headers.allow, 'GET, POST, DELETE');

  const token = await run(handler, fakeRequest());
  assert.equal(token.statusCode, 401);
  assert.equal(token.payload.error, 'invalid_token');

  const bad = await run(handler, fakeRequest({ token: 'kzi_short' }));
  assert.equal(bad.statusCode, 401);
  assert.equal(store.calls.length, 0);
});

test('the inbox endpoint adds, lists and clears a private mailbox', async () => {
  const store = fakeInboxStore();
  const handler = createInboxHandler(store, {
    logger: { log() {} },
    now: () => new Date('2026-12-02T09:00:00.000Z')
  });
  const token = generateInboxToken();

  const posted = await run(handler, fakeRequest({
    method: 'POST',
    token,
    body: {
      subject: 'A role for you',
      from: 'Alerts <alerts@example.com>',
      text: 'Programme Associate at Example Co. Apply: https://example.com/jobs/1'
    }
  }));
  assert.equal(posted.statusCode, 201);
  assert.equal(posted.payload.ok, true);
  assert.match(posted.payload.id, /^[0-9a-f-]{36}$/);

  const added = store.calls.find(call => call[0] === 'add');
  assert.equal(added[2].receivedAt, '2026-12-02T09:00:00.000Z');
  assert.match(added[1], /^kazi:inbox:[a-f0-9]{64}$/);

  const listed = await run(handler, fakeRequest({ token }));
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.payload.count, 1);
  assert.equal(listed.payload.items[0].subject, 'A role for you');

  const cleared = await run(handler, fakeRequest({ method: 'DELETE', token }));
  assert.equal(cleared.statusCode, 200);
  assert.equal(cleared.payload.cleared, 1);
  assert.equal((await run(handler, fakeRequest({ token }))).payload.count, 0);
});

test('the inbox endpoint reports limits, missing configuration and bad email', async () => {
  const limited = createInboxHandler(fakeInboxStore({ limited: true }), { logger: { log() {} } });
  const limitedResponse = await run(limited, fakeRequest({ method: 'POST', token: generateInboxToken(), body: { text: 'A role is available for you today.' } }));
  assert.equal(limitedResponse.statusCode, 429);
  assert.equal(limitedResponse.headers['retry-after'], '3600');

  const off = createInboxHandler(fakeInboxStore({ ready: false }), { logger: { log() {} } });
  const offResponse = await run(off, fakeRequest({ token: generateInboxToken() }));
  assert.equal(offResponse.statusCode, 503);
  assert.equal(offResponse.payload.error, 'inbox_not_configured');

  const store = fakeInboxStore();
  const handler = createInboxHandler(store, { logger: { log() {} } });
  const empty = await run(handler, fakeRequest({ method: 'POST', token: generateInboxToken(), body: { subject: 'Empty' } }));
  assert.equal(empty.statusCode, 400);
  assert.equal(empty.payload.error, 'empty_email');

  const wrongType = await run(handler, fakeRequest({
    method: 'POST',
    token: generateInboxToken(),
    body: { text: 'A role is available for you today.' },
    headers: { 'content-type': 'text/plain' }
  }));
  assert.equal(wrongType.statusCode, 415);
});

test('the store fails closed when not configured or unreachable', async () => {
  const store = createInboxStore({ url: '', token: '', fetchImpl: fetch });
  assert.equal(store.ready, false);
  await assert.rejects(() => store.list('key'), error => error.code === 'inbox_not_configured');

  const broken = createInboxStore({
    url: 'https://redis.example.com',
    token: 'secret',
    fetchImpl: async () => ({ ok: false, async json() { return {}; } })
  });
  await assert.rejects(() => broken.list('key'), error => error.code === 'inbox_unavailable');
});
