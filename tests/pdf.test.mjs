import test from 'node:test';
import assert from 'node:assert/strict';

import { pdfItemsToText } from '../js/pdf.js';

function item(text, x, y, { width = 120, height = 12, hasEOL = false } = {}) {
  return {
    str: text,
    width,
    height,
    transform: [1, 0, 0, 1, x, y],
    hasEOL
  };
}

test('joins PDF text items into visual lines', () => {
  const items = [
    item('Programme', 50, 700, { width: 85 }),
    item('Officer', 140, 700, { width: 60 }),
    item('Savanna Health Initiative', 50, 670, { width: 220 }),
    item('Application Deadline:', 50, 640, { width: 140 }),
    item('20th December 2026', 195, 640, { width: 130 })
  ];

  assert.equal(
    pdfItemsToText(items),
    [
      'Programme Officer',
      'Savanna Health Initiative',
      'Application Deadline: 20th December 2026'
    ].join('\n')
  );
});

test('starts a new line when the baseline moves', () => {
  const items = [
    item('JOB VACANCY', 50, 760, { height: 24 }),
    item('Programme Officer', 50, 700, { height: 20 }),
    item('Kampala, Uganda', 50, 680)
  ];

  assert.equal(pdfItemsToText(items), 'JOB VACANCY\nProgramme Officer\nKampala, Uganda');
});

test('honours explicit end-of-line items and removes blank runs', () => {
  const items = [
    item('First line', 50, 700, { hasEOL: true }),
    item('', 50, 688, { hasEOL: true }),
    item('Second line', 50, 676, { width: 90 }),
    item('Still second line', 160, 676)
  ];

  assert.equal(pdfItemsToText(items), 'First line\nSecond line Still second line');
});

test('keeps adjacent fragments together and separates gapped words', () => {
  const items = [
    item('Applica', 50, 700, { width: 40 }),
    item('tion', 90, 700, { width: 22 }),
    item('Deadline:', 160, 700, { width: 55 }),
    item('20', 230, 700, { width: 18 }),
    item('December', 260, 700, { width: 55 })
  ];

  assert.equal(pdfItemsToText(items), 'Application Deadline: 20 December');
});

test('tolerates missing transforms, empty input and non-array values', () => {
  assert.equal(pdfItemsToText([{ str: 'No position' }, { str: 'Still here' }]), 'No position Still here');
  assert.equal(pdfItemsToText([]), '');
  assert.equal(pdfItemsToText(null), '');
  assert.equal(pdfItemsToText([{ str: '   ' }, {}]), '');
});
