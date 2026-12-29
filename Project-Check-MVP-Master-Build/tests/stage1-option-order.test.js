// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const fn = src.slice(src.indexOf('function stage1OptionsMarkup('), src.indexOf('\n}\n', src.indexOf('function stage1OptionsMarkup(')));
const all = [...fn.matchAll(/<article class="s1-option[^"]*">.*?<\/article>/g)].map(m => m[0]);
const cards = all.filter(c => /Option [12]/.test(c));

test('Stage 1 options: Board sign-off pack is Option 1, Unlock Stage 2 is Option 2', () => {
  assert.ok(cards.length >= 2);
  assert.match(cards[0], /<span class="pill">Option 1<\/span><h3>Board sign-off pack<\/h3>/);
  assert.match(cards[1], /<span class="pill blue">Option 2<\/span><h3>Unlock Stage 2<\/h3>/);
  assert.doesNotMatch(fn, /Option 1<\/span><h3>Unlock|Option 2<\/span><h3>Board/);
});

test('Stage 1 options: button actions are unchanged', () => {
  assert.match(cards[0], /onclick="downloadReport\('\$\{id\}','s1'\)">Download Stage 1 PDF<\/button>/);
  assert.match(cards[0], /class="btn secondary"/);
  assert.match(cards[1], /onclick="unlockStage2\('\$\{id\}',this\)">Unlock Stage 2 – £150 a month ex VAT<\/button>/);
  assert.match(cards[1], /class="btn green"/);
  assert.match(cards[1], /^<article class="s1-option s1-option-primary">/);
});

test('Stage 1 PDF lines do not contain the option cards', () => {
  const lines = src.slice(src.indexOf('function stage1ReportLines('), src.indexOf('const STAGE1_LOCK_ICON'));
  assert.doesNotMatch(lines, /Option [12]|Board sign-off pack/);
});
