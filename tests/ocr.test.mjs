import test from 'node:test';
import assert from 'node:assert/strict';

import { groupOcrRows, ocrItemsToText } from '../js/ocr.js';

function item(text, x, y, width, height, score = 0.98) {
  return {
    text,
    score,
    poly: [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height]
    ]
  };
}

test('reads boxes from top to bottom and left to right', () => {
  const items = [
    item('Application Deadline: 20th December 2026', 50, 600, 760, 50),
    item('JOB VACANCY', 50, 60, 420, 60),
    item('Programme Officer', 50, 240, 590, 70),
    item('Savanna Health Initiative', 50, 340, 570, 55),
    item('Location: Kampala, Uganda', 50, 460, 500, 50)
  ];

  assert.equal(
    ocrItemsToText(items),
    [
      'JOB VACANCY',
      'Programme Officer',
      'Savanna Health Initiative',
      'Location: Kampala, Uganda',
      'Application Deadline: 20th December 2026'
    ].join('\n')
  );
});

test('joins boxes that share a visual line', () => {
  const items = [
    item('Application Deadline:', 50, 600, 300, 48),
    item('20th December 2026', 360, 602, 380, 46),
    item('Location:', 50, 500, 140, 48),
    item('Kampala, Uganda', 200, 499, 300, 50)
  ];

  assert.equal(
    ocrItemsToText(items),
    'Location: Kampala, Uganda\nApplication Deadline: 20th December 2026'
  );
});

test('separates lines with small vertical differences', () => {
  const items = [
    item('Line one', 50, 100, 200, 40),
    item('Line two', 50, 150, 200, 40),
    item('Line three', 50, 200, 200, 40)
  ];

  assert.equal(ocrItemsToText(items), 'Line one\nLine two\nLine three');
  assert.equal(groupOcrRows(items).length, 3);
});

test('drops low-confidence, empty and malformed boxes', () => {
  const items = [
    item('Keep this', 50, 100, 200, 40, 0.7),
    item('Too uncertain', 50, 150, 200, 40, 0.1),
    item('', 50, 200, 200, 40),
    { text: 'No polygon', score: 0.99 },
    item('Keep this too', 50, 250, 220, 40, 0.31)
  ];

  assert.equal(ocrItemsToText(items), 'Keep this\nKeep this too');
  assert.equal(ocrItemsToText(null), '');
  assert.deepEqual(groupOcrRows([], { minScore: 0 }), []);
});

test('handles a small score threshold override', () => {
  const items = [
    item('Barely readable', 50, 100, 200, 40, 0.12),
    item('Clear text', 50, 150, 200, 40, 0.9)
  ];

  assert.equal(ocrItemsToText(items, { minScore: 0.1 }), 'Barely readable\nClear text');
});
