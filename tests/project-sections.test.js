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

const SEVEN = ['regsPeopleInside', 'regsSleeping', 'regsOfficesWelfare', 'regsFireWall', 'regsFinish', 'regsCrane', 'regsRacking'];
const MOVED = ['buildingDuration', 'tempOver60Days', 'regsFlammable', 'base', 'regsMezzanine', 'regsMezzanineUse', 'regsPeopleBusiest', 'undergroundServices', 'otherFirms', 'siteInUseDuringBuild'].concat(SEVEN);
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
  assert.deepStrictEqual(S.SECTIONS.regs.keys.slice().sort(), ['base', 'regsFinish', 'regsFireWall', 'regsMezzanine', 'regsMezzanineUse', 'regsOfficesWelfare', 'regsPeopleBusiest', 'regsPeopleInside', 'regsRacking', 'regsSleeping']);
  assert.deepStrictEqual(S.SECTIONS.cdm.keys.slice().sort(), ['otherFirms', 'regsCrane', 'siteInUseDuringBuild', 'undergroundServices']);
  ['hsManager', 'servicesDistance', 'buildingNeededBy'].forEach(k => assert.strictEqual(S.sectionOfKey(k), '', k));
});
test('no moved key remains in the Stage 1 question list (read from app.js)', () => {
  const src = read('app.js');
  const block = /const steelInitialQuestions=\[([\s\S]*?)\n\];/.exec(src);
  assert(block, 'steelInitialQuestions found');
  const defined = [...block[1].matchAll(/^\['(\w+)'/gm)].map(m => m[1]);
  ['regsFlammable', 'regsPeopleBusiest', 'regsMezzanine', 'regsMezzanineUse', 'undergroundServices'].concat(SEVEN).forEach(k => assert(defined.includes(k), 'definition kept: ' + k));
  const remaining = defined.filter(k => !S.ownsKey(k));
  MOVED.forEach(k => assert(!remaining.includes(k), 'still in Stage 1 list: ' + k));
  // 10 Dec 2026: the last 7 one-per-page questions moved to section pages, so no Initial Question page is left.
  assert.deepStrictEqual(remaining, []);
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
    ['hsManager', 'intendsToReuseExistingBase', 'siteEvidenceAvailability', 'servicesDistance', 'buildingNeededBy', 'protectedLand', 'regsNation'].forEach(k => assert.strictEqual(next[k], facts[k], sec + ' ' + k));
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
  const regsAll = { regsMezzanine: 'No', regsPeopleBusiest: '5', regsPeopleInside: 'Yes', regsSleeping: 'No', regsOfficesWelfare: 'No', regsFireWall: 'No', regsFinish: 'Insulated panel', regsRacking: 'No' };
  assert.strictEqual(S.sectionDone('regs', regsAll, { needsOver60, steelFree: false }), true);
  assert.strictEqual(S.sectionDone('regs', regsAll, { needsOver60, steelFree: true, baseValue: '' }), false);
  assert.strictEqual(S.sectionDone('regs', Object.assign({}, regsAll, { regsMezzanine: 'Yes' }), { needsOver60, steelFree: false }), false);
  assert.strictEqual(S.sectionDone('regs', Object.assign({}, regsAll, { regsFinish: '' }), { needsOver60, steelFree: false }), false);
  assert.strictEqual(S.sectionDone('cdm', { undergroundServices: 'No', otherFirms: ['None yet'], siteInUseDuringBuild: 'No', regsCrane: 'No' }, {}), true);
  assert.strictEqual(S.sectionDone('cdm', { undergroundServices: 'No', otherFirms: ['None yet'], siteInUseDuringBuild: 'No' }, {}), false);
  assert.strictEqual(S.sectionDone('cdm', { undergroundServices: 'No', otherFirms: [], siteInUseDuringBuild: 'No', regsCrane: 'No' }, {}), false);
});
test('client-facing copy rules: no name, no fees, no forbidden words in the new files', () => {
  const text = read('project-sections.js').replace(/\/\*[\s\S]*?\*\//, '');
  assert(!/first-time buyer/i.test(text));
  assert(!/\b(approved|compliant)\b/i.test(text.replace(/^\s*\/\/.*$/gm, '')));
  assert(!/no planning needed/i.test(text));
});

// ---------- 10 Dec 2026: Stage 1 mode and Stage 2 mode ----------
const P = require('../Project-Check-MVP-Master-Build/project-status.js');
const APP = read('app.js');
const QUESTIONS = (() => {
  const block = /const steelInitialQuestions=(\[[\s\S]*?\n\]);/.exec(APP)[1];
  const list = new Function('INITIAL_FINISH_OPTIONS', 'return ' + block)(['Single skin steel', 'Insulated panel', 'PVC or fabric', 'Not sure']);
  return Object.fromEntries(list.map(q => [q[0], q]));
})();
const escHtml = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const deps = () => ({
  esc: escHtml, projectFacts: p => p.facts || {}, projectIsSteelFreeStanding: () => true, projectExistingBase: f => f.base || '',
  needsOver60, peopleBusiestCount: v => /^\d+$/.test(String(v == null ? '' : v).trim()) ? Number(v) : null,
  options: { duration: ['28 days or less', 'Up to 1 year', '1 to 5 years', 'Permanent', 'Not sure'], base: ['Soil or grass', 'Existing building'], otherFirms: ['Groundworks', 'None yet'], yesNoNotSure: ['Yes', 'No', 'Not sure'] },
  questions: QUESTIONS, projectStatus: P,
  projectJourneyNav: (p, cur, back) => '<nav data-current="' + cur + '" data-back="' + back + '"></nav>',
  evidenceHint: () => '<div class="evidence-assist">We found this in your uploaded documents</div>',
  buildingControlBlockMarkup: () => '<div class="pc-bc-block"><button class="pc-help-btn">?</button><p class="pc-help-panel">5 weeks</p><div class="pc-bc-referral"><p>Project Check recommends you appoint an independent Building Control approver before work starts.</p><ul class="pc-bc-links"><li><a href="#">Guide</a></li></ul></div></div>'
});
const project = (complete) => ({
  id: 'p1', name: 'Example', stage1Complete: complete, history: [],
  facts: { regsNation: 'England', regsPeopleBusiest: '61', buildingDuration: 'Permanent' },
  evidence: [{ name: 'grant.pdf', type: 'application/pdf', extractionStatus: 'EXTRACTED', extractedText: 'Planning permission is granted. Date of decision: 12 March 2024.' },
    { name: 'f10.pdf', type: 'application/pdf', extractionStatus: 'EXTRACTED', extractedText: 'F10 notification. Start date: 1 June 2025.' }, { name: 'site.jpg', type: 'image/jpeg' }]
});
const STAGE2_ONLY = [/Project status from your documents/, /ps-row/, /ps-card/, /To go through/, /pc-bc-block/, /pc-help-panel/, /independent Building Control approver/, /pc-bc-links/, /Stage 2/, /extra fire exits/, /evidence-assist/, /We found this in your uploaded documents/, /Planning granted|Start planned|Photos to check/];

test('modes: Stage 1 and Stage 2 have separate route names', () => {
  assert.deepStrictEqual(S.ORDER.map(k => S.SECTIONS[k].stage2Route), ['stage2Planning', 'stage2Regs', 'stage2Cdm']);
  S.ORDER.forEach(k => {
    assert.strictEqual(S.modeOfRoute(S.SECTIONS[k].route), 'stage1');
    assert.strictEqual(S.modeOfRoute(S.SECTIONS[k].stage2Route), 'stage2');
    assert.strictEqual(S.sectionOfRoute(S.SECTIONS[k].stage2Route), k);
  });
  assert.strictEqual(S.nextRoute('planning', 'stage1'), 'sectionRegs');
  assert.strictEqual(S.nextRoute('cdm', 'stage1'), 'stage1Confirm');
  assert.strictEqual(S.nextRoute('planning', 'stage2'), 'stage2Regs');
  assert.strictEqual(S.nextRoute('cdm', 'stage2'), 'stage2Summary');
  ["case 'sectionPlanning':sectionScreen('planning',id);", "case 'sectionRegs':sectionScreen('regs',id);", "case 'sectionCdm':sectionScreen('cdm',id);",
   "case 'stage2Planning':sectionScreen('planning',id,'stage2');", "case 'stage2Regs':sectionScreen('regs',id,'stage2');", "case 'stage2Cdm':sectionScreen('cdm',id,'stage2');"].forEach(c => assert(APP.includes(c), c));
  assert(!/stage1Complete&&current\.startsWith\("section"\)/.test(APP), 'nav label no longer follows stage1Complete');
});
test('Stage 1 mode: questions only, before and after Stage 1 is complete', () => {
  [false, true].forEach(complete => S.ORDER.forEach(sec => {
    const html = S.pageMarkup(sec, project(complete), 'p1', 'stage1', deps());
    STAGE2_ONLY.forEach(re => assert(!re.test(html), sec + ' complete=' + complete + ' has ' + re));
    assert(html.includes('Stage 1 · ' + S.SECTIONS[sec].name), sec);
    assert(html.includes('data-current="' + S.SECTIONS[sec].route + '" data-back="stage1Workspace"'), sec + ' nav');
  }));
  // unknown or missing mode is Stage 1
  assert(!/Stage 2/.test(S.pageMarkup('regs', project(true), 'p1', undefined, deps())));
});
test('Stage 1 mode: people over 60 is the short risk note and the booking link only', () => {
  const html = S.pageMarkup('regs', project(false), 'p1', 'stage1', deps());
  assert(html.includes('More than 60 people inside is a fire safety risk for this building.'));
  assert(html.includes('Book a free 10-minute consultation with our team'));
  assert(!/fire exits|design checks/.test(html));
  assert.strictEqual(S.peopleOver60Markup(60, 'stage1'), '');
  assert.strictEqual(S.peopleOver60Markup(null, 'stage1'), '');
  assert(!/fire exits/.test(S.peopleOver60Markup(61)));
  assert(/More than 60 people inside is a fire safety risk/.test(APP.match(/const PEOPLE_OVER_60_TEXT='[^']*'/)[0]) && !/fire exits/.test(APP.match(/const PEOPLE_OVER_60_TEXT='[^']*'/)[0]), 'Stage 1 report note');
});
test('Stage 2 mode: Stage 2 label, Building Control help, referral, links, upload help, status rows', () => {
  const regs = S.pageMarkup('regs', project(true), 'p1', 'stage2', deps());
  [/Stage 2 · Building Regulations/, /pc-bc-block/, /pc-help-panel/, /independent Building Control approver/, /pc-bc-links/, /extra fire exits/, /evidence-assist/, /Project status from your documents/, /ps-row/].forEach(re => assert(re.test(regs), 'regs missing ' + re));
  assert(regs.includes('data-current="stage2Regs" data-back="stage2Summary"'));
  const planning = S.pageMarkup('planning', project(true), 'p1', 'stage2', deps());
  assert(/Planning granted/.test(planning) && /Stage 2 · Planning/.test(planning) && !/pc-bc-block/.test(planning));
  const cdm = S.pageMarkup('cdm', project(true), 'p1', 'stage2', deps());
  assert(/Start planned/.test(cdm) && /Photos to check on call/.test(cdm) && !/Planning granted/.test(cdm));
});
test('Stage 2 route before Stage 1 is complete goes to the Stage 1 page', () => {
  const calls = [];
  const d = Object.assign(deps(), { requireUser: () => true, getP: () => project(false), route: (r, id) => calls.push([r, id]), setPage: () => { throw new Error('should not draw'); } });
  S.render('regs', 'p1', d, 'stage2');
  assert.deepStrictEqual(calls, [['sectionRegs', 'p1']]);
});
test('the 7 questions are on their section pages with the same keys, wording and options', () => {
  const where = { regsPeopleInside: 'regs', regsSleeping: 'regs', regsOfficesWelfare: 'regs', regsFireWall: 'regs', regsFinish: 'regs', regsRacking: 'regs', regsCrane: 'cdm' };
  const p = project(false);
  p.facts.regsFinish = 'Insulated panel'; p.facts.regsCrane = 'Yes';
  SEVEN.forEach(k => {
    assert.strictEqual(S.sectionOfKey(k), where[k], k);
    const html = S.pageMarkup(where[k], p, 'p1', 'stage1', deps());
    assert(html.includes('id="' + S.FIELD_IDS[k] + '"'), k + ' field');
    assert(html.includes(escHtml(QUESTIONS[k][1])), k + ' wording');
    QUESTIONS[k][3].forEach(o => assert(html.includes('value="' + escHtml(o) + '"'), k + ' option ' + o));
    S.ORDER.filter(s => s !== where[k]).forEach(s => assert(!S.pageMarkup(s, p, 'p1', 'stage1', deps()).includes('id="' + S.FIELD_IDS[k] + '"'), k + ' not on ' + s));
  });
  assert(/<option value="Insulated panel" selected>/.test(S.pageMarkup('regs', p, 'p1', 'stage1', deps())), 'saved finish loads');
  assert(/<option value="Yes" selected>/.test(S.pageMarkup('cdm', p, 'p1', 'stage1', deps()).split('<select id="psecCrane">')[1]), 'saved crane loads');
  // saving keeps the same fact keys
  const next = S.applyAnswers({}, 'regs', { regsFinish: 'Single skin steel', regsSleeping: 'No' }, { needsOver60 });
  assert.deepStrictEqual(next, { regsFinish: 'Single skin steel', regsSleeping: 'No' });
  assert.deepStrictEqual(S.applyAnswers({}, 'cdm', { regsCrane: 'Not sure' }, {}), { regsCrane: 'Not sure' });
});
test('Planning Stage 1: only duration (28 days first), the Scotland follow-up and flammable', () => {
  const html = S.pageMarkup('planning', project(false), 'p1', 'stage1', Object.assign(deps(), { options: Object.assign(deps().options, { duration: ['28 days or less', 'Up to 1 year'] }) }));
  const labels = [...html.matchAll(/<label for="(\w+)"/g)].map(m => m[1]);
  assert.deepStrictEqual(labels, ['psecDuration', 'psecOver60', 'psecFlammable']);
  assert(/<select id="psecDuration"><option value="">[^<]*<\/option><option value="28 days or less"/.test(html));
});
test('Stage 2 summary: renders once Stage 1 is complete, status card, call list and links to the Stage 2 section pages', () => {
  assert(/if\(p&&!\(r==='stage2Summary'&&p\.stage1Complete\)\)return route\('stage1Workspace',id\)/.test(APP));
  const fn = APP.slice(APP.indexOf('function stage2Summary(id){'), APP.indexOf('function quotes(id){'));
  assert(fn.includes('<h1>Deeper Project Check</h1>') && fn.includes("'Stage 2 complete':'Stage 2'"));
  assert(fn.includes('window.pcProjectStatus.summaryMarkup(window.pcProjectStatus.assess(p))'));
  assert(fn.includes('SECTIONS[key].stage2Route'));
  assert(fn.includes("if(!p.stage1Complete)return route('stage1Workspace',id)"));
});
test('Stage 1 report and Project Summary show no upload status, call list or Stage 2 labels', () => {
  const confirm = APP.slice(APP.indexOf('function stage1Confirm(id){'), APP.indexOf('// Evidence-help banner for one question'));
  assert(confirm.length > 100);
  [/pcProjectStatus/, /Stage 2/, /To go through/].forEach(re => assert(!re.test(confirm), 'confirm ' + re));
  const report = APP.slice(APP.indexOf('function stage1Summary(id){'));
  const reportFn = report.slice(0, report.indexOf('\nfunction ', 10));
  [/pcProjectStatus/, /To go through/].forEach(re => assert(!re.test(reportFn), 'report ' + re));
});

console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
