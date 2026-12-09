// Plain node tests for project-sections.js (section map, validation, save rules). Run: node tests/project-sections.test.js
// All text below is made-up example text. No real names, addresses or references.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const S = require('../Project-Check-MVP-Master-Build/project-sections.js');

let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } }
const read = f => fs.readFileSync(path.join(__dirname, '..', 'Project-Check-MVP-Master-Build', f), 'utf8');

const MOVED = ['buildingDuration', 'tempOver60Days', 'regsFlammable', 'base', 'regsMezzanine', 'regsMezzanineUse', 'regsPeopleBusiest', 'undergroundServices', 'otherFirms', 'siteInUseDuringBuild'];
const needsOver60 = (nation, duration) => nation === 'Scotland' && ['Up to 1 year', '1 to 5 years', 'Not sure'].includes(duration);

test('three sections with the exact names, in order', () => {
  assert.deepStrictEqual(S.ORDER, ['planning', 'regs', 'cdm']);
  assert.strictEqual(S.SECTIONS.planning.name, 'Planning');
  assert.strictEqual(S.SECTIONS.regs.name, 'Building Regulations');
  assert.strictEqual(S.SECTIONS.cdm.name, 'Health and safety on site');
  assert.deepStrictEqual(S.ORDER.map(k => S.SECTIONS[k].route), ['sectionPlanning', 'sectionRegs', 'sectionCdm']);
  assert.strictEqual(S.SECTIONS.planning.next, 'regs');
  assert.strictEqual(S.SECTIONS.regs.next, 'cdm');
  assert.strictEqual(S.SECTIONS.cdm.next, '');
});
test('each moved key is in exactly one section list', () => {
  MOVED.forEach(k => {
    const n = S.ORDER.filter(s => S.SECTIONS[s].keys.includes(k));
    assert.strictEqual(n.length, 1, k);
    assert.strictEqual(S.sectionOfKey(k), n[0]);
    assert(S.FIELD_IDS[k], 'field id for ' + k);
  });
  assert.deepStrictEqual(S.allKeys().slice().sort(), MOVED.slice().sort());
});
test('keys stay where the brief put them', () => {
  assert.deepStrictEqual(S.SECTIONS.planning.keys.slice().sort(), ['buildingDuration', 'regsFlammable', 'tempOver60Days']);
  assert.deepStrictEqual(S.SECTIONS.regs.keys.slice().sort(), ['base', 'regsMezzanine', 'regsMezzanineUse', 'regsPeopleBusiest']);
  assert.deepStrictEqual(S.SECTIONS.cdm.keys.slice().sort(), ['otherFirms', 'siteInUseDuringBuild', 'undergroundServices']);
  ['hsManager', 'regsPeopleInside', 'regsSleeping', 'regsOfficesWelfare', 'regsFireWall', 'regsFinish', 'regsCrane', 'regsRacking', 'servicesDistance', 'buildingNeededBy'].forEach(k => assert.strictEqual(S.sectionOfKey(k), '', k));
});
test('no moved key remains in the Stage 1 question list (read from app.js)', () => {
  const src = read('app.js');
  const block = /const steelInitialQuestions=\[([\s\S]*?)\n\];/.exec(src);
  assert(block, 'steelInitialQuestions found');
  const defined = [...block[1].matchAll(/^\['(\w+)'/gm)].map(m => m[1]);
  ['regsFlammable', 'regsPeopleBusiest', 'regsMezzanine', 'regsMezzanineUse', 'undergroundServices'].forEach(k => assert(defined.includes(k), 'definition kept: ' + k));
  const remaining = defined.filter(k => !S.ownsKey(k));
  MOVED.forEach(k => assert(!remaining.includes(k), 'still in Stage 1 list: ' + k));
  assert.deepStrictEqual(remaining, ['regsPeopleInside', 'regsSleeping', 'regsOfficesWelfare', 'regsFireWall', 'regsFinish', 'regsCrane', 'regsRacking']);
  // the live list really is built with that same filter, and the definitions are kept in SECTION_QUESTIONS
  assert(src.includes('...steelInitialQuestions.filter(([key])=>!sectionOwnsKey(key))]'));
  assert(src.includes('const SECTION_QUESTIONS=steelInitialQuestions.filter(([key])=>sectionOwnsKey(key))'));
});
test('moved items are gone from the Edit project details page and the Building Design card', () => {
  const src = read('app.js');
  ['psDuration', 'psOver60', 'psExistingBase', 'psOtherFirms', 'psSiteInUse'].forEach(id => {
    // only allowed in the old-id to new-screen edit-link table (the Edit buttons), never as a field id in a template
    const hits = src.split(id).length - 1;
    assert(hits <= 1, id + ' used ' + hits + ' times');
  });
  assert(!/buildingControlBlockMarkup\(facts\.regsNation/.test(read('building-layout.js')));
  assert(/id="psHsManager"|sel\('psHsManager'/.test(src), 'hsManager stays in the Safety duties card');
});
test('every old edit-field id points at a real section field', () => {
  Object.keys(S.OLD_FIELD_TARGETS).forEach(k => {
    const t = S.OLD_FIELD_TARGETS[k];
    assert(S.SECTIONS[t.section], k);
    assert(Object.values(S.FIELD_IDS).includes(t.field), k);
  });
});

test('save: blank clears the key on this page, same as setOrClear', () => {
  const facts = { buildingDuration: 'Permanent', regsFlammable: 'No', regsNation: 'England' };
  const next = S.applyAnswers(facts, 'planning', { buildingDuration: '', tempOver60Days: '', regsFlammable: '' }, { needsOver60 });
  assert(!('buildingDuration' in next) && !('regsFlammable' in next) && !('tempOver60Days' in next));
  assert.strictEqual(next.regsNation, 'England');
});
test('save: values are written and trimmed', () => {
  const next = S.applyAnswers({}, 'regs', { base: 'Existing building', regsMezzanine: 'No', regsPeopleBusiest: ' 25 ' }, { needsOver60 });
  assert.strictEqual(next.base, 'Existing building');
  assert.strictEqual(next.regsMezzanine, 'No');
  assert.strictEqual(next.regsPeopleBusiest, '25');
});
test('save: answers that are not on the page are kept', () => {
  const facts = { buildingDuration: 'Permanent', regsFlammable: 'Yes', base: 'Soil or grass', regsMezzanine: 'Yes', regsMezzanineUse: 'Storage', regsPeopleBusiest: '12', otherFirms: ['Electrician'], undergroundServices: 'No', siteInUseDuringBuild: 'Yes' };
  // planning save with only planning fields
  let next = S.applyAnswers(facts, 'planning', { buildingDuration: 'Up to 1 year', tempOver60Days: '', regsFlammable: 'No' }, { needsOver60 });
  ['base', 'regsMezzanine', 'regsMezzanineUse', 'regsPeopleBusiest', 'undergroundServices', 'siteInUseDuringBuild'].forEach(k => assert.deepStrictEqual(next[k], facts[k], k));
  assert.deepStrictEqual(next.otherFirms, ['Electrician']);
  // regs save when the base question is not on the page (not a free-standing building): base is not read, not wiped
  next = S.applyAnswers(facts, 'regs', { regsMezzanine: 'Yes', regsMezzanineUse: 'Workshop or light assembly', regsPeopleBusiest: '30' }, { needsOver60 });
  assert.strictEqual(next.base, 'Soil or grass');
  assert.strictEqual(next.regsMezzanineUse, 'Workshop or light assembly');
  // a key from another section in the values is ignored
  next = S.applyAnswers(facts, 'cdm', { undergroundServices: 'Yes', regsFlammable: 'No' }, { needsOver60 });
  assert.strictEqual(next.regsFlammable, 'Yes');
  assert.strictEqual(next.undergroundServices, 'Yes');
});
test('save: hsManager and other unrelated facts are untouched, input is not mutated', () => {
  const facts = { hsManager: 'Our own staff', intendsToReuseExistingBase: 'No — a new base is planned', siteEvidenceAvailability: 'No', servicesDistance: 'Over 30m', buildingNeededBy: 'Not sure', protectedLand: 'No', regsPeopleInside: 'Yes', regsNation: 'Wales', otherFirms: ['Drainage'] };
  const copy = JSON.parse(JSON.stringify(facts));
  ['planning', 'regs', 'cdm'].forEach(sec => {
    const next = S.applyAnswers(facts, sec, S.SECTIONS[sec].keys.reduce((o, k) => { o[k] = k === 'otherFirms' ? [] : ''; return o; }, {}), { needsOver60 });
    ['hsManager', 'intendsToReuseExistingBase', 'siteEvidenceAvailability', 'servicesDistance', 'buildingNeededBy', 'protectedLand', 'regsPeopleInside', 'regsNation'].forEach(k => assert.strictEqual(next[k], facts[k], sec + ' ' + k));
  });
  assert.deepStrictEqual(facts, copy);
});
test('save: Scottish 60 days follow-up only kept when it applies', () => {
  const scot = { regsNation: 'Scotland' };
  let next = S.applyAnswers(scot, 'planning', { buildingDuration: 'Up to 1 year', tempOver60Days: 'Yes', regsFlammable: '' }, { needsOver60 });
  assert.strictEqual(next.tempOver60Days, 'Yes');
  next = S.applyAnswers({ regsNation: 'Scotland', tempOver60Days: 'Yes' }, 'planning', { buildingDuration: '28 days or less', tempOver60Days: 'Yes', regsFlammable: '' }, { needsOver60 });
  assert(!('tempOver60Days' in next));
  next = S.applyAnswers({ regsNation: 'England' }, 'planning', { buildingDuration: 'Up to 1 year', tempOver60Days: 'Yes', regsFlammable: '' }, { needsOver60 });
  assert(!('tempOver60Days' in next));
});
test('save: mezzanine use is read only when mezzanine is Yes, and kept otherwise', () => {
  let next = S.applyAnswers({ regsMezzanineUse: 'Storage' }, 'regs', { regsMezzanine: 'No', regsMezzanineUse: 'Other', regsPeopleBusiest: '' }, { needsOver60 });
  assert.strictEqual(next.regsMezzanineUse, 'Storage');
  next = S.applyAnswers({ regsMezzanineUse: 'Storage' }, 'regs', { regsMezzanine: 'Yes', regsMezzanineUse: '', regsPeopleBusiest: '' }, { needsOver60 });
  assert(!('regsMezzanineUse' in next));
});
test('save: other firms keep the same array shape; none ticked clears', () => {
  assert.deepStrictEqual(S.applyAnswers({}, 'cdm', { otherFirms: ['Groundworks', 'Racking'] }, {}).otherFirms, ['Groundworks', 'Racking']);
  assert(!('otherFirms' in S.applyAnswers({ otherFirms: ['Groundworks'] }, 'cdm', { otherFirms: [] }, {})));
});
test('validate: blank is allowed, whole numbers only for the headcount', () => {
  assert.strictEqual(S.validate({ regsPeopleBusiest: '' }), '');
  assert.strictEqual(S.validate({}), '');
  assert.strictEqual(S.validate({ regsPeopleBusiest: '0' }), '');
  assert.strictEqual(S.validate({ regsPeopleBusiest: '61' }), '');
  ['2.5', '-1', 'abc', '1e3', '12 people'].forEach(v => assert.strictEqual(S.validate({ regsPeopleBusiest: v }), 'Enter a whole number, 0 or more.', v));
});
test('other firms: "None yet" and "Not sure" stand alone', () => {
  assert.deepStrictEqual(S.firmsAfterTick(['Groundworks'], 'None yet', true), ['None yet']);
  assert.deepStrictEqual(S.firmsAfterTick(['None yet'], 'Electrician', true), ['Electrician']);
  assert.deepStrictEqual(S.firmsAfterTick(['Not sure'], 'Drainage', true), ['Drainage']);
  assert.deepStrictEqual(S.firmsAfterTick(['Groundworks'], 'Racking', true), ['Groundworks', 'Racking']);
  assert.deepStrictEqual(S.firmsAfterTick(['Groundworks', 'Racking'], 'Racking', false), ['Groundworks']);
});
test('collect: reads only the fields that are on the page', () => {
  const els = { '#psecBase': { value: 'Existing building' }, '#psecMezzanine': { value: 'Yes' }, '#psecPeople': { value: '7' } };
  const scope = { querySelector: s => els[s] || null, querySelectorAll: () => [] };
  assert.deepStrictEqual(S.collect('regs', scope), { base: 'Existing building', regsMezzanine: 'Yes', regsPeopleBusiest: '7' });
  const cdm = { querySelector: s => ({ '#psecOtherFirms': {}, '#psecUnderground': { value: 'No' } })[s] || null, querySelectorAll: () => [{ value: 'Electrician' }] };
  assert.deepStrictEqual(S.collect('cdm', cdm), { undergroundServices: 'No', otherFirms: ['Electrician'] });
});
test('drawer step: done only when every question on the page is answered', () => {
  assert.strictEqual(S.sectionDone('planning', { buildingDuration: 'Permanent', regsFlammable: 'No' }, { needsOver60 }), true);
  assert.strictEqual(S.sectionDone('planning', { buildingDuration: 'Permanent' }, { needsOver60 }), false);
  assert.strictEqual(S.sectionDone('planning', { buildingDuration: 'Up to 1 year', regsFlammable: 'No', regsNation: 'Scotland' }, { needsOver60 }), false);
  assert.strictEqual(S.sectionDone('regs', { regsMezzanine: 'No', regsPeopleBusiest: '5' }, { needsOver60, steelFree: false }), true);
  assert.strictEqual(S.sectionDone('regs', { regsMezzanine: 'No', regsPeopleBusiest: '5' }, { needsOver60, steelFree: true, baseValue: '' }), false);
  assert.strictEqual(S.sectionDone('regs', { regsMezzanine: 'Yes', regsPeopleBusiest: '5' }, { needsOver60, steelFree: false }), false);
  assert.strictEqual(S.sectionDone('cdm', { undergroundServices: 'No', otherFirms: ['None yet'], siteInUseDuringBuild: 'No' }, {}), true);
  assert.strictEqual(S.sectionDone('cdm', { undergroundServices: 'No', otherFirms: [], siteInUseDuringBuild: 'No' }, {}), false);
});
test('client-facing copy rules: no name, no fees, no forbidden words in the new files', () => {
  const text = read('project-sections.js').replace(/\/\*[\s\S]*?\*\//, '');
  assert(!/first-time buyer/i.test(text));
  assert(!/\b(approved|compliant)\b/i.test(text.replace(/^\s*\/\/.*$/gm, '')));
  assert(!/no planning needed/i.test(text));
});

console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
