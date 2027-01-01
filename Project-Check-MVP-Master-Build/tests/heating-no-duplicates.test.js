// No duplicate size, heating or heating need-info (29 Dec 2026).
// Loads the real app scripts into a Node vm with a small stand-in DOM. All values are made up.
// Run: node --test Project-Check-MVP-Master-Build/tests/heating-no-duplicates.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const RULES = JSON.parse(read('regs-checker/rules.json'));
const CHECKER = require('../regs-checker/checker.js');

function stubElement() {
  return {
    innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, value: '', files: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {}, addEventListener() {}, appendChild() {},
    replaceChildren() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {},
    querySelector() { return stubElement(); }, querySelectorAll() { return []; }, closest() { return null; }, contains() { return false; }
  };
}
function loadApp() {
  const app = stubElement();
  const store = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
  const ctx = {
    document: { querySelector: s => (s === '#app' ? app : stubElement()), querySelectorAll: () => [], getElementById: () => stubElement(), createElement: () => stubElement(), addEventListener() {}, body: stubElement(), head: stubElement(), activeElement: null },
    localStorage: store(), sessionStorage: store(), location: { hash: '', search: '', pathname: '/' }, history: { replaceState() {} },
    URLSearchParams, crypto: require('crypto').webcrypto, console, setTimeout: () => 0, clearTimeout() {},
    fetch: () => Promise.reject(new Error('offline')), alerts: [], navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, FileReader: function () {}, Image: function () {}, Blob: function () {}, atob: s => s, btoa: s => s,
    addEventListener() {}, scrollTo() {}, TextDecoder, TextEncoder
  };
  ctx.alert = m => ctx.alerts.push(m);
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  ctx.PC_REGS_RULES = RULES;
  ctx.app = app;
  ctx.setProjects = list => { ctx.__projects = list; vm.runInContext('state.projects=__projects', ctx); };
  vm.runInContext('state.user={id:"u1",name:"Example User",company:"Example Ltd"};state.users=[state.user];', ctx);
  return ctx;
}
const ID = '11111111-2222-4333-8444-555555555555';
function baseProject(facts = {}) {
  return {
    id: ID, owner: 'u1', name: 'Example project', address: '1 Example Road, AB1 2CD', postcode: 'AB1 2CD', status: 'Active', stage: 'Stage 1',
    facts: Object.assign({ role: 'Owner', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', length: '50', width: '30', height: '6', roofPitch: '10',
      // Steel path with the questions before heating answered, so heating is the next question on the page.
      buildingDuration: 'Permanently', base: 'Concrete slab', adjacentExistingBuilding: 'No — stands clear of other buildings' }, facts),
    stage2: {}, evidence: [], quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 0, s2: 0 }, stage1Complete: false, stage2Complete: false
  };
}
const LEVELS = ['not-heated', 'frost-protection', 'kept-warm', 'fully-heated', 'temperature-controlled'];
const count = (text, needle) => text.split(needle).length - 1;
const SIZE = '30 m wide × 50 m long';
const strip = (ctx, p, opts) => ctx.stage2HeaderStripMarkup(p, ID, opts);

// ---- 1. Stage 2: size and heating once ------------------------------------------------------------------------------------------

test('Stage 2 summary page (strip only): size and heating show once, width before length', () => {
  const ctx = loadApp();
  const p = baseProject({ heatingLevel: 'fully-heated' }); ctx.setProjects([p]);
  const html = strip(ctx, p);
  assert.strictEqual(count(html, SIZE), 1);
  assert.strictEqual(count(html, 'Heating: Fully heated'), 1);
  assert.ok(html.indexOf('wide') < html.indexOf('long'));
});

test('Stage 2 report page: strip leaves size and heating to the Your building section, and keeps everything else', () => {
  const ctx = loadApp();
  const p = baseProject({ heatingLevel: 'temperature-controlled', requiredTemperatureC: '-18', frameType: 'Portal frame' }); ctx.setProjects([p]);
  const full = strip(ctx, p), short = strip(ctx, p, { sizeShownBelow: true });
  // Nothing is lost: every line the full strip shows apart from size and heating is still there.
  assert.ok(!short.includes(SIZE) && !short.includes('Heating:') && !short.includes('s2-spec-size'));
  for (const kept of ['Eaves 6 m', 'Ridge ', 'Portal frame', 'Postcode AB1 2CD', 'UK nation', 'Action needed', 'Download Stage 2 PDF']) {
    assert.ok(full.includes(kept) && short.includes(kept), kept);
  }
  // Whole page body (strip + report cards): size once, heating once.
  const body = short + ctx.stage2ReportMarkup(p);
  assert.strictEqual(count(body, SIZE), 1, 'size appears once on the page');
  assert.strictEqual(count(body, 'Temperature-controlled (-18°C)'), 1, 'heating appears once on the page');
  assert.ok(body.includes('Your building'));
  assert.ok(body.indexOf('30 m wide') < body.indexOf('50 m long'));
});

test('Stage 2 PDF lines show size and heating once, width before length', () => {
  const ctx = loadApp();
  const p = baseProject({ heatingLevel: 'kept-warm' }); ctx.setProjects([p]);
  const lines = Array.from(ctx.stage2ReportLines(p));
  assert.strictEqual(lines.filter(l => l.label === 'Size' && l.text === SIZE).length, 1);
  assert.strictEqual(lines.filter(l => l.label === 'Heating' && l.text === 'Kept warm').length, 1);
  assert.strictEqual(lines.filter(l => l.kind === 'heading' && l.text === 'Your building').length, 1);
  // The PDF is built from these lines alone, so the strip is never part of it.
  assert.ok(!lines.some(l => /Heating:/.test(l.text || '')));
});

test('app.js: the report page passes sizeShownBelow and the summary page does not', () => {
  const app = read('app.js');
  assert.strictEqual(count(app, 'stage2HeaderStripMarkup(p,id,{sizeShownBelow:true})}\n${stage2ReportMarkup(p)}'), 1);
  assert.strictEqual(count(app, 'stage2HeaderStripMarkup(p,id)}\n${questionsCard}'), 1);
});

// ---- 2. Regs checker: no second heating line -----------------------------------------------------------------------------------

const run = facts => CHECKER.runChecks({ facts: Object.assign({ regsNation: 'England', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', width: 20, length: 30, height: 6, services: 'No' }, facts) }, RULES, { includeUnapproved: true });
const rule = (results, id) => results.find(x => x.ruleId === id);

test('regs checker: energy result is unchanged for all five levels', () => {
  const want = { 'not-heated': 'ok', 'frost-protection': 'ok', 'kept-warm': 'note', 'fully-heated': 'note', 'temperature-controlled': 'note' };
  for (const level of LEVELS) {
    const results = run({ heatingLevel: level, requiredTemperatureC: '5' });
    assert.strictEqual(rule(results, 'L_ENERGY').result, want[level], level);
    assert.strictEqual(rule(results, 'L_ENERGY').needInfo, '', level);
    assert.ok(!rule(results, 'L_ENERGY').coveredBy, level);
  }
});

test('regs checker: no level chosen stays need info but adds no line of its own', () => {
  for (const facts of [{}, { heated: 'Yes' }, { heatingLevel: 'bogus' }]) {
    const results = run(facts);
    for (const id of ['L_ENERGY', 'L_2027_HEATED']) {
      const e = rule(results, id);
      assert.strictEqual(e.result, 'need info', id);
      assert.strictEqual(e.needInfo, '', id + ' has no line of its own');
      assert.strictEqual(e.coveredBy, 'heatingLevel', id);
    }
    assert.ok(!results.some(x => /heated or cooled/i.test(x.needInfo || '')));
  }
  assert.ok(!/heated or cooled/i.test(JSON.stringify(RULES.rules.find(r => r.id === 'L_ENERGY'))));
});

test('app: a missing level gives one heating line (the Stage 1 prompt), none from the checker, and counts once', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  p.backgroundChecks = { regsChecker: { nation: 'England', results: JSON.parse(JSON.stringify(run({}))) } };
  const found = ctx.stage1RegsFindings(p);
  assert.ok(!found.needInfo.some(t => /heated/i.test(t)), 'checker card shows no heating line');
  assert.ok(!found.needInfoIds.includes('L_ENERGY'));
  const groups = ctx.stage1RiskGroups(p);
  assert.strictEqual(Array.from(groups.needInfo).filter(t => /heated/i.test(t)).length, 1);
  assert.ok(Array.from(groups.needInfo).includes('How the building will be heated'));
  assert.ok(!Array.from(groups.needInfo).includes('Energy rules'));
  assert.ok(ctx.yourProjectMarkup(p).includes('How will the building be heated?'));
  const missing = Array.from(ctx.yourProjectMissing(p));
  assert.strictEqual(missing.filter(t => /heated/i.test(t)).length, 1);
  const withLevel = ctx.stage2StatusCounts(p).need;
  p.facts.heatingLevel = 'fully-heated';
  p.backgroundChecks.regsChecker.results = JSON.parse(JSON.stringify(run({ heatingLevel: 'fully-heated' })));
  assert.strictEqual(ctx.stage2StatusCounts(p).need, withLevel - 1, 'the missing level counts once, and not once the level is chosen');
  const after = ctx.stage1RiskGroups(p);
  assert.ok(!Array.from(after.needInfo).some(t => /heated/i.test(t)));
});

test('regs checker: once a level is chosen no rule asks again whether the building is heated', () => {
  for (const level of LEVELS) {
    const results = run({ heatingLevel: level, requiredTemperatureC: '5' });
    assert.ok(!results.some(x => /heated/i.test(x.needInfo || '')), level);
  }
  // Rooflights and condensation keep their own question, without the heating half.
  assert.strictEqual(rule(run({ heatingLevel: 'fully-heated' }), 'L_ROOFLIGHT_U_QUOTE').needInfo, 'Whether there are rooflights');
  assert.strictEqual(rule(run({ heatingLevel: 'not-heated' }), 'F_CONDENSATION').needInfo, 'Whether vehicles or wet goods are used');
});

// ---- 3. Results saved before this fix ------------------------------------------------------------------------------------------

test('saved old results: the old heating need-info line is hidden in Stage 1, Stage 2 and the counts, other lines stay', () => {
  const OLD = 'Whether the building will be heated or cooled';
  const saved = () => ({ nation: 'England', results: [
    { ruleId: 'L_ENERGY', result: 'need info', scope: 'customer', needInfo: OLD },
    { ruleId: 'L_2027_HEATED', result: 'need info', scope: 'customer', needInfo: 'Whether the building is heated' },
    { ruleId: 'L_ROOFLIGHT_U_QUOTE', result: 'need info', scope: 'building', needInfo: 'Whether there are rooflights, and whether the building is heated' },
    { ruleId: 'F_CONDENSATION', result: 'need info', scope: 'building', needInfo: 'Whether the building is heated, and whether vehicles or wet goods are used' },
    { ruleId: 'M_ACCESS', result: 'need info', scope: 'building', needInfo: 'Whether the building will have heating, toilets, offices or any services' }
  ] });
  for (const facts of [{}, { heatingLevel: 'kept-warm' }]) {
    const ctx = loadApp();
    const p = baseProject(facts); ctx.setProjects([p]);
    p.backgroundChecks = { regsChecker: saved() };
    const found = ctx.stage1RegsFindings(p);
    const lines = Array.from(found.needInfo);
    assert.ok(!lines.some(t => /heated/i.test(t)), 'Stage 1: ' + lines.join(' | '));
    assert.ok(lines.includes('Whether there are rooflights'));
    assert.ok(lines.includes('Whether vehicles or wet goods are used'));
    assert.ok(lines.includes('Whether the building will have heating, toilets, offices or any services'), 'other lines kept');
    assert.ok(!found.needInfoIds.includes('L_ENERGY') && !found.needInfoIds.includes('L_2027_HEATED'));
    const s2 = ctx.stage2RegsFindingsBlock(p);
    assert.ok(!/heated or cooled/i.test(s2) && !/building is heated/i.test(s2), 'Stage 2');
    assert.ok(s2.includes('Whether there are rooflights'));
    // Counts: 3 other lines plus 1 for the unconfirmed planning route, plus the missing level once (and not twice).
    assert.strictEqual(ctx.stage2StatusCounts(p).need, 4 +(facts.heatingLevel ? 0 : 1));
    // The saved result itself is untouched: unknown heating is still "need info", never ok.
    assert.strictEqual(p.backgroundChecks.regsChecker.results[0].needInfo, OLD);
    assert.strictEqual(p.backgroundChecks.regsChecker.results[0].result, 'need info');
    // Stage 1 report (and so the PDF): one heating line when missing, none when chosen.
    const names = Array.from(ctx.stage1RiskGroups(p).needInfo);
    assert.strictEqual(names.filter(t => /heated/i.test(t)).length, facts.heatingLevel ? 0 : 1);
  }
});
