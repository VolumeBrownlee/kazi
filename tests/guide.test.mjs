import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GUIDE_VERSION,
  GUIDE_RELEASES,
  GUIDE_TOPICS,
  GUIDE_CATEGORIES,
  guideTopic,
  guideTopicsByCategory,
  guideSearchText,
  guideTopicIsNew,
  guideUnseenTopics,
  guideChecklist,
  guideProgress
} from '../js/guide.js';

function topicIds() {
  return new Set(GUIDE_TOPICS.map(topic => topic.id));
}

function baseState(overrides = {}) {
  return {
    meta: {},
    profile: { name: '', headline: '', summary: '', skills: [], experience: [] },
    applications: [],
    cvs: [],
    ...overrides
  };
}

const completeState = () => baseState({
  meta: { lastExportAt: '2026-12-01T09:00:00.000Z', profileIsDemo: false },
  profile: {
    name: 'Amina Okoro',
    headline: 'Data analyst',
    summary: 'I turn messy data into decisions.',
    skills: ['SQL'],
    experience: [{ role: 'Analyst' }]
  },
  applications: [{
    id: 'a1',
    role: 'Data Analyst',
    company: 'Kampala Coffee Co.',
    status: 'interview',
    deadline: '2026-12-10',
    cvId: 'cv2',
    replies: [{ id: 'r1', intent: 'interview' }],
    archived: false
  }],
  cvs: [
    { id: 'cv1', kind: 'master', name: 'Master CV' },
    { id: 'cv2', kind: 'tailored', name: 'Kampala CV' }
  ]
});

test('the guide registry has one well-formed entry per topic', () => {
  assert.ok(GUIDE_TOPICS.length >= 17, 'the guide should cover every current area');
  const seen = new Set();
  for (const topic of GUIDE_TOPICS) {
    assert.match(topic.id, /^[a-z0-9-]+$/, `${topic.id} must be a URL-safe id`);
    assert.ok(!seen.has(topic.id), `duplicate topic id: ${topic.id}`);
    seen.add(topic.id);
    assert.ok(GUIDE_CATEGORIES.some(category => category.id === topic.category), `${topic.id} has an unknown category`);
    assert.ok(topic.title.trim(), `${topic.id} needs a title`);
    assert.ok(topic.summary.trim(), `${topic.id} needs a summary`);
    assert.ok(Array.isArray(topic.steps) && topic.steps.length >= 2, `${topic.id} needs practical steps`);
    assert.ok(Number.isInteger(topic.version) && topic.version >= 1, `${topic.id} needs a version`);
    assert.ok(topic.version <= GUIDE_VERSION, `${topic.id} is newer than the registry version`);
    assert.ok(Array.isArray(topic.keywords) && topic.keywords.length >= 2, `${topic.id} needs search keywords`);
    assert.ok(topic.route === '' || topic.route.startsWith('#/'), `${topic.id} route must be a hash route`);
    if (topic.action) assert.ok(topic.routeLabel, `${topic.id} action needs a label`);
    if (topic.route) assert.ok(topic.routeLabel, `${topic.id} route needs a label`);
  }
});

test('every category is populated and every current feature area is covered', () => {
  const grouped = guideTopicsByCategory();
  assert.equal(grouped.length, GUIDE_CATEGORIES.length);
  for (const category of grouped) {
    assert.ok(category.topics.length > 0, `${category.label} has no topics`);
  }
  const ids = topicIds();
  for (const required of [
    'start', 'install', 'privacy', 'discover', 'capture', 'pipeline', 'job', 'replies',
    'profile', 'cv-studio', 'cover-letters', 'today', 'calendar', 'people',
    'insights', 'email', 'ai', 'backup', 'settings'
  ]) {
    assert.ok(ids.has(required), `missing guide topic: ${required}`);
  }
});

test('releases are ordered and the latest release matches the registry version', () => {
  assert.ok(GUIDE_RELEASES.length > 0);
  let previous = 0;
  for (const release of GUIDE_RELEASES) {
    assert.ok(Number.isInteger(release.version) && release.version > previous, 'release versions must increase');
    assert.match(release.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(release.title.trim() && release.summary.trim());
    previous = release.version;
  }
  assert.equal(GUIDE_RELEASES[GUIDE_RELEASES.length - 1].version, GUIDE_VERSION);
});

test('topic lookup and search text are stable', () => {
  const topic = guideTopic('capture');
  assert.ok(topic);
  assert.equal(topic.title, 'Capture a job from anywhere');
  assert.equal(guideTopic('does-not-exist'), null);
  const text = guideSearchText(topic);
  assert.ok(text.includes('capture'));
  assert.ok(text.includes('whatsapp'));
  assert.ok(!text.includes('<'), 'search text must be plain text');
});

test('new topics are calculated from the last seen version', () => {
  assert.equal(guideUnseenTopics(GUIDE_VERSION).length, 0);
  assert.equal(guideUnseenTopics(GUIDE_VERSION + 5).length, 0);
  assert.equal(guideUnseenTopics(0).length, GUIDE_TOPICS.length);
  assert.ok(guideUnseenTopics(-1).length === GUIDE_TOPICS.length);
  assert.equal(guideUnseenTopics('nonsense').length, 0);
});

test('a first-run guide announcement does not stamp every topic as new', () => {
  const topic = GUIDE_TOPICS[0];
  assert.equal(guideTopicIsNew(topic, 0), false);
  assert.equal(guideTopicIsNew(topic, 1), false);
  assert.equal(guideTopicIsNew({ ...topic, version: 2 }, 1), true);
  assert.equal(guideTopicIsNew({ ...topic, version: 2 }, 2), false);
  assert.equal(guideTopicIsNew(topic, 'nonsense'), false);
});

test('the start-here checklist begins unfinished and completes from real records', () => {
  const empty = guideChecklist(baseState());
  assert.equal(empty.length, 7);
  assert.ok(empty.every(item => item.done === false));
  assert.deepEqual(guideProgress(baseState()).next.id, 'profile');

  const complete = guideChecklist(completeState());
  assert.ok(complete.every(item => item.done === true), complete.filter(item => !item.done).map(item => item.id).join(', '));
  const progress = guideProgress(completeState());
  assert.equal(progress.done, progress.total);
  assert.equal(progress.percent, 100);
  assert.equal(progress.next, null);
  assert.equal(progress.complete, true);
});

test('the checklist ignores sample records and demo profiles', () => {
  const demos = baseState({
    meta: { profileIsDemo: true },
    profile: { name: 'Amina', headline: 'Analyst', summary: '', skills: ['SQL'], experience: [] },
    applications: [{ id: 'demo', role: 'Analyst', company: 'Sample', status: 'applied', isDemo: true, deadline: '2026-12-10' }],
    cvs: [{ id: 'dcv', kind: 'master', isDemo: true }]
  });
  const items = guideChecklist(demos);
  assert.ok(items.every(item => item.done === false));

  const realProfileDemoApps = baseState({
    profile: { name: 'Joshua', headline: 'Developer', summary: '', skills: ['JavaScript'], experience: [] },
    applications: [{ id: 'demo', role: 'Analyst', company: 'Sample', status: 'applied', isDemo: true }]
  });
  const real = guideChecklist(realProfileDemoApps);
  assert.equal(real.find(item => item.id === 'profile').done, true);
  assert.equal(real.find(item => item.id === 'capture').done, false);

  const educationOnly = baseState({
    profile: { name: 'Sam', headline: 'Graduate', summary: '', skills: [], experience: [], education: [{ school: 'University' }] }
  });
  assert.equal(guideChecklist(educationOnly).find(item => item.id === 'profile').done, true);
});

test('checklist detection covers dates, replies, tailoring and backups', () => {
  const state = baseState({
    meta: { lastExportAt: '2026-12-01T09:00:00.000Z' },
    applications: [{
      id: 'a1',
      role: 'Analyst',
      company: 'Co',
      status: 'reply',
      nextActionDate: '2026-12-05',
      cvId: 'cv1'
    }],
    cvs: [{ id: 'cv1', kind: 'master' }]
  });
  const items = Object.fromEntries(guideChecklist(state).map(item => [item.id, item.done]));
  assert.equal(items.schedule, true);
  assert.equal(items.reply, true);
  assert.equal(items.master, true);
  assert.equal(items.tailor, true);
  assert.equal(items.backup, true);
  assert.equal(items.capture, true);
});

test('the first unfinished checklist item has a valid destination', () => {
  const progress = guideProgress(baseState());
  assert.ok(progress.next);
  assert.ok(progress.next.topic && guideTopic(progress.next.topic), 'each step should point at a guide topic');
  assert.ok(progress.next.href.startsWith('#/') || progress.next.action);
});
