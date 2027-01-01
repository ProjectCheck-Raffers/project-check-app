// Heating level (replaces "Will the building be heated?") and Width before Length everywhere (29 Dec 2026).
// Loads the real app scripts into a Node vm with a small stand-in DOM. All values are made up.
// Run: node --test Project-Check-MVP-Master-Build/tests/heating-level-and-width-first.test.js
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
const plain = value => JSON.parse(JSON.stringify(value));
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
const idx = (text, a, b) => { const i = text.indexOf(a), j = text.indexOf(b); assert.ok(i >= 0, `missing ${a}`); assert.ok(j >= 0, `missing ${b}`); return i < j; };

test('heating question: exactly five options, short label plus explanation, no Not sure, no second question', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  assert.deepStrictEqual(plain(plain(vm.runInContext('HEATING_LEVELS', ctx)).map(l => l[0])), LEVELS);
  assert.deepStrictEqual(plain(plain(vm.runInContext('HEATING_LEVEL_OPTIONS', ctx)).map(o => o[1])), [
    'Not heated: storage only, nobody working inside for long',
    'Frost protection only: kept just above freezing to protect stock, pipes or the floor',
    'Kept warm: heaters take the chill off, doors often open (below the HSE 13–16°C level)',
    'Fully heated: held at 16°C or more for people working inside',
    'Temperature-controlled: held at a set temperature, hot or chilled'
  ]);
  const html = ctx.yourProjectMarkup(p);
  const select = html.match(/<div class="yp-options"[^>]*id="yp_heatingLevel"[\s\S]*?<\/div>/)[0];
  assert.strictEqual((select.match(/<button /g) || []).length, 5, 'five levels as tap options');
  assert.ok(!/Not sure/i.test(select));
  assert.ok(html.includes('How will the building be heated?'));
  assert.ok(!html.includes('Will the building be heated?'), 'old question is gone');
  assert.strictEqual((html.match(/be heated\?/g) || []).length, 1, 'one heating question only');
  assert.ok(!/Choose Not sure if you do not know/.test(html), 'intro no longer implies the heating question has Not sure');
  // The legacy stage1Questions row is never asked.
  assert.ok(!plain(ctx.stage1QuestionsFor(p)).some(q => q[0] === 'heated'));
});

test('heating level is required; Temperature-controlled needs a valid set temperature (negatives allowed)', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  assert.ok(Array.from(ctx.yourProjectMissing(p)).includes('How will the building be heated?'));
  assert.strictEqual(ctx.yourProjectPrompt('How will the building be heated?'), 'Please choose: How will the building be heated?');
  assert.strictEqual(ctx.yourProjectPrompt('Set temperature (°C)'), 'Please enter the set temperature (°C)');
  ctx.yourProjectApply(p, { heatingLevel: 'fully-heated' });
  assert.ok(!Array.from(ctx.yourProjectMissing(p)).includes('How will the building be heated?'));
  // Temperature-controlled without a number is still missing.
  ctx.yourProjectApply(p, { heatingLevel: 'temperature-controlled', requiredTemperatureC: '' });
  assert.ok(Array.from(ctx.yourProjectMissing(p)).includes('Set temperature (°C)'));
  assert.strictEqual(ctx.projectHeatingGap(p.facts), 'temperature');
  ctx.yourProjectApply(p, { heatingLevel: 'temperature-controlled', requiredTemperatureC: 'cold' });
  assert.ok(Array.from(ctx.yourProjectMissing(p)).includes('Set temperature (°C)'), 'not a number');
  ctx.yourProjectApply(p, { heatingLevel: 'temperature-controlled', requiredTemperatureC: '-18' });
  assert.ok(!Array.from(ctx.yourProjectMissing(p)).includes('Set temperature (°C)'));
  assert.strictEqual(p.facts.requiredTemperatureC, '-18');
  // The number field is on the page, hidden unless Temperature-controlled is chosen.
  let html = ctx.yourProjectMarkup(p);
  assert.ok(/<label for="yp_requiredTemperatureC">Set temperature \(°C\)<\/label><input id="yp_requiredTemperatureC" type="number"/.test(html));
  ctx.yourProjectApply(p, { heatingLevel: 'kept-warm', requiredTemperatureC: '-18' });
  html = ctx.yourProjectMarkup(p);
  assert.ok(!/yp_requiredTemperatureC/.test(html), 'not on the page for every other level');
  assert.strictEqual(p.facts.requiredTemperatureC, undefined, 'a stale temperature is not kept');
});

test('facts.heated follows the level; the old temperature condition is removed so it cannot override', () => {
  const ctx = loadApp();
  const p = baseProject({ temperatureCondition: 'Ambient storage — unheated', heated: 'No' }); ctx.setProjects([p]);
  const expected = { 'not-heated': 'No', 'frost-protection': 'No', 'kept-warm': 'Yes', 'fully-heated': 'Yes', 'temperature-controlled': 'Yes' };
  for (const level of LEVELS) {
    ctx.yourProjectApply(p, { heatingLevel: level, requiredTemperatureC: '4' });
    assert.strictEqual(p.facts.heatingLevel, level);
    assert.strictEqual(p.facts.heated, expected[level], level);
    assert.strictEqual(p.facts.temperatureCondition, undefined, 'stale legacy condition cleared');
    assert.strictEqual(ctx.projectHeatingLevel(p.facts), level);
  }
  // Clearing the choice clears the lot, so the old value cannot bring a level back.
  ctx.yourProjectApply(p, { heatingLevel: '' });
  assert.strictEqual(ctx.projectHeatingLevel(p.facts), '');
  assert.strictEqual(p.facts.heated, undefined);
  // A saved level beats a stale legacy condition that was written directly.
  p.facts.heatingLevel = 'fully-heated'; p.facts.temperatureCondition = 'Ambient storage — unheated';
  assert.strictEqual(ctx.projectHeatingLevel(p.facts), 'fully-heated');
});

test('legacy mapping: only an explicit stored condition maps; everything else must be chosen again', () => {
  const ctx = loadApp();
  const level = f => ctx.projectHeatingLevel(f);
  assert.strictEqual(level({ temperatureCondition: 'Ambient storage — unheated' }), 'not-heated');
  assert.strictEqual(level({ temperatureCondition: 'Ambient storage — unheated', heated: 'No' }), 'not-heated');
  assert.strictEqual(level({ temperatureCondition: 'Other temperature requirement', requiredTemperatureC: '-18' }), 'temperature-controlled');
  assert.strictEqual(level({ temperatureCondition: 'Other temperature requirement', requiredTemperatureC: '' }), '');
  assert.strictEqual(level({ temperatureCondition: 'Other temperature requirement' }), '');
  for (const f of [
    { heated: 'Yes' }, { heated: 'No' }, { heated: 'Not sure' }, {},
    { temperatureCondition: 'Not sure yet' }, { temperatureCondition: 'Ambient working temperature — heated' },
    { temperatureCondition: 'Ambient working temperature — heated', heated: 'Yes' }, { heatingLevel: 'junk', heated: 'Yes' }
  ]) assert.strictEqual(level(f), '', JSON.stringify(f));
  // The derived fallback is not used: an old heated Yes / No leaves the heating item missing.
  const p = baseProject({ heated: 'No' }); ctx.setProjects([p]);
  assert.ok(Array.from(ctx.yourProjectMissing(p)).includes('How will the building be heated?'));
  // A mapped legacy answer loads into the form and counts as answered.
  const q = baseProject({ temperatureCondition: 'Other temperature requirement', requiredTemperatureC: '-18' });
  assert.ok(!Array.from(ctx.yourProjectMissing(q)).includes('How will the building be heated?'));
  assert.ok(/class="yp-option is-selected" role="radio" aria-checked="true" data-yp-key="heatingLevel" data-yp-value="temperature-controlled"/.test(ctx.yourProjectMarkup(q)));
  assert.strictEqual(ctx.projectHeatingSummary(q.facts), 'Temperature-controlled (-18°C)');
});

test('Stage 1 is blocked until a level (and °C for Temperature-controlled) is chosen', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  const gaps = () => Array.from(ctx.stage1SteelReportGaps(p));
  assert.ok(gaps().includes('Please choose: How will the building be heated?'));
  assert.ok(Array.from(ctx.stage1RiskGroups(p).needInfo).includes('How the building will be heated'));
  assert.ok(/Stage 1 – still needed/.test(ctx.stage1ReportStatus(p)));
  ctx.yourProjectApply(p, { heatingLevel: 'temperature-controlled', requiredTemperatureC: '' });
  assert.ok(gaps().includes('Please enter the set temperature (°C)'));
  assert.ok(!gaps().includes('Please choose: How will the building be heated?'));
  ctx.yourProjectApply(p, { heatingLevel: 'temperature-controlled', requiredTemperatureC: '21' });
  assert.ok(!gaps().some(g => /heated|set temperature/i.test(g)));
});

test('HSE risk line: only for Not heated, Frost protection only or Kept warm with a working-inside use', () => {
  const ctx = loadApp();
  const LINE = 'People working inside may need the building to reach at least 16°C (13°C for hard physical work) under HSE workplace guidance.';
  const lineFor = (use, level) => {
    const p = baseProject({ buildingUse: use }); ctx.setProjects([p]);
    if (level) ctx.yourProjectApply(p, { heatingLevel: level, requiredTemperatureC: '10' });
    return Array.from(ctx.stage1RiskGroups(p).hs).includes(LINE);
  };
  const working = ['Distribution and logistics', 'Manufacturing or factory use', 'Workshop or vehicle repair', 'Vehicle or plant wash facility', 'Food production or chilled storage', 'Spray room or process enclosure', 'Indoor sports or leisure use', 'Other industrial or commercial use'];
  for (const use of working) {
    for (const level of ['not-heated', 'frost-protection', 'kept-warm']) assert.ok(lineFor(use, level), `${use} / ${level}`);
    for (const level of ['fully-heated', 'temperature-controlled']) assert.ok(!lineFor(use, level), `${use} / ${level}`);
    assert.ok(!lineFor(use, ''), `${use} / no level yet`);
  }
  for (const use of ['Warehousing and general storage', 'Timber or materials storage']) {
    for (const level of ['not-heated', 'frost-protection', 'kept-warm']) assert.ok(!lineFor(use, level), `${use} / ${level}`);
  }
  assert.strictEqual(vm.runInContext('HEATING_HSE_RISK_LINE', ctx), LINE);
});

test('Stage 1 stays risks only: no envelope card and no panel or insulation advice', () => {
  const ctx = loadApp();
  const p = baseProject({ buildingUse: 'Manufacturing or factory use' }); ctx.setProjects([p]);
  for (const level of LEVELS) {
    ctx.yourProjectApply(p, { heatingLevel: level, requiredTemperatureC: '-18' });
    const text = Array.from(ctx.stage1ReportLines(p)).map(l => l.text).join('\n');
    assert.ok(!/insulat|panel|envelope|cladding/i.test(text), level);
    assert.ok(!text.includes('Building envelope context'));
  }
  // The envelope card is built only for Stage 2 notes.
  const app = read('app.js');
  assert.ok(!/stage1SteelEnvelopeMarkup\(/.test(app.slice(app.indexOf('function stage1ReportMarkup'), app.indexOf('function stage1OptionsMarkup'))));
  assert.ok(/function stage2EnvelopeNotesMarkup\(p\)\{return stage1SteelEnvelopeMarkup\(p\)\}/.test(app));
});

test('regs checker: Not heated and Frost protection = unheated (exempt); Kept warm, Fully heated, Temperature-controlled = heated note; none = need info', () => {
  const energy = facts => CHECKER.runChecks({ facts: Object.assign({ regsNation: 'England', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', width: 20, length: 30, height: 6, services: 'No' }, facts) }, RULES, { includeUnapproved: true }).find(x => x.ruleId === 'L_ENERGY').result;
  assert.strictEqual(energy({ heatingLevel: 'not-heated' }), 'ok');
  assert.strictEqual(energy({ heatingLevel: 'frost-protection' }), 'ok');
  assert.strictEqual(energy({ heatingLevel: 'kept-warm' }), 'note');
  assert.strictEqual(energy({ heatingLevel: 'fully-heated' }), 'note');
  assert.strictEqual(energy({ heatingLevel: 'temperature-controlled', requiredTemperatureC: '-18' }), 'note');
  assert.strictEqual(energy({}), 'need info');
  assert.strictEqual(energy({ heated: 'Yes' }), 'need info', 'old heated answer alone is not used');
  assert.strictEqual(energy({ temperatureCondition: 'Ambient storage — unheated' }), 'ok');
  assert.strictEqual(energy({ temperatureCondition: 'Other temperature requirement', requiredTemperatureC: '5' }), 'note');
  assert.strictEqual(energy({ heatingLevel: 'fully-heated', temperatureCondition: 'Ambient storage — unheated' }), 'note', 'level beats stale condition');
});

test('Stage 2 energy guidance follows the level', () => {
  const ctx = loadApp();
  const todo = (level, temp) => { const p = baseProject(); ctx.setProjects([p]); if (level) ctx.yourProjectApply(p, { heatingLevel: level, requiredTemperatureC: temp }); return ctx.stage2EnergyTodo(p, 'fallback'); };
  assert.ok(/will not be heated, so the roller doors can be non-insulated/.test(todo('not-heated')));
  const frost = todo('frost-protection');
  assert.ok(/frost protection only/.test(frost) && /non-insulated roller doors are normally fine/i.test(frost) && /tell your supplier about the frost protection/.test(frost));
  const warm = todo('kept-warm');
  assert.ok(/low-level heating/.test(warm) && /supplier, who decides the envelope/.test(warm));
  assert.ok(/quote an insulated envelope/.test(todo('fully-heated')));
  const controlled = todo('temperature-controlled', '-18');
  assert.ok(/quote an insulated envelope/.test(controlled) && /-18°C/.test(controlled));
  assert.ok(/Need info: tell us on the Your project page how the building will be heated/.test(todo('')));
  // Not heated shows no energy item; Frost protection only shows its short note.
  const p = baseProject(); ctx.setProjects([p]);
  ctx.yourProjectApply(p, { heatingLevel: 'not-heated' }); assert.strictEqual(ctx.stage2EnergyUnheated(p), true);
  ctx.yourProjectApply(p, { heatingLevel: 'frost-protection' }); assert.strictEqual(ctx.stage2EnergyUnheated(p), false); assert.strictEqual(ctx.stage2EnergyFrostNote(p), true);
});

test('heating level shows in every summary of the building, or "Not chosen yet"', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  // Not chosen yet.
  assert.strictEqual(ctx.projectHeatingSummary(p.facts), 'Not chosen yet');
  assert.ok(Array.from(ctx.stage1ReportLines(p)).some(l => l.text === 'Heating: Not chosen yet'));
  assert.ok(ctx.quotationBuildingMarkup(p).includes('<dt>Heating</dt><dd>Not chosen yet</dd>'));
  assert.strictEqual(ctx.stage2SpecSummary(p).heating, 'Not chosen yet');
  ctx.yourProjectApply(p, { heatingLevel: 'temperature-controlled', requiredTemperatureC: '-18' });
  const want = 'Temperature-controlled (-18°C)';
  // Stage 1 report (screen and PDF share these lines).
  assert.ok(Array.from(ctx.stage1ReportLines(p)).some(l => l.text === `Heating: ${want}`));
  assert.ok(/Heating: Temperature-controlled \(-18°C\)/.test(ctx.stage1ReportMarkup(p)));
  // Budget quotes card.
  const details = plain(ctx.budgetQuoteDetails(p));
  assert.strictEqual(details.Heating, want);
  assert.ok(!('Heated or unheated' in details));
  assert.ok(ctx.budgetQuoteCardMarkup(p).includes('<dt>Heating</dt><dd>Temperature-controlled (-18°C)</dd>'));
  // Project Summary rows and page.
  const rows = Object.fromEntries(Array.from(ctx.yourProjectAnswerRows(p), r => Array.from(r)));
  assert.strictEqual(rows['How will the building be heated?'], want);
  ctx.stage1Confirm(ID);
  assert.ok(ctx.app.innerHTML.includes(want));
  // Stage 2 strip, report lines (PDF), Quotations page and Stage 2 design summary.
  assert.strictEqual(ctx.stage2SpecSummary(p).heating, want);
  const s2 = Array.from(ctx.stage2ReportLines(p));
  assert.ok(s2.some(l => l.kind === 'heading' && l.text === 'Your building'));
  assert.ok(s2.some(l => l.label === 'Heating' && l.text === want));
  assert.ok(ctx.quotationBuildingMarkup(p).includes(`<dt>Heating</dt><dd>${want}</dd>`));
  const app = read('app.js');
  assert.ok(app.includes('${quotationBuildingMarkup(p)}${fireExitCard}'), 'Quotations page');
  assert.ok(app.includes(':quotationBuildingMarkup(p)+card'), 'Stage 2 design summary');
  // Building Design header and Full design summary.
  assert.strictEqual(ctx.buildingDesignHeatingText(p), want);
  const layout = read('building-layout.js');
  assert.ok(layout.includes("' · Heating: '+esc(buildingDesignHeatingText(p))"), 'header');
  assert.ok(layout.includes("'<div><dt>Heating</dt><dd>'+esc(buildingDesignHeatingText(p))"), 'Full design summary');
  // Every level has a plain label.
  for (const [level, label] of [['not-heated', 'Not heated'], ['frost-protection', 'Frost protection only'], ['kept-warm', 'Kept warm'], ['fully-heated', 'Fully heated']]) {
    ctx.yourProjectApply(p, { heatingLevel: level });
    assert.strictEqual(ctx.projectHeatingSummary(p.facts), label);
  }
});

test('Width comes before Length in every listing', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  ctx.yourProjectApply(p, { heatingLevel: 'not-heated' });
  // Stage 1 report "Your building" (screen and PDF).
  const texts = Array.from(ctx.stage1ReportLines(p)).map(l => l.text);
  assert.ok(texts.indexOf('Width: 30 m') >= 0 && texts.indexOf('Width: 30 m') < texts.indexOf('Length: 50 m'));
  // Budget quotes.
  const keys = Object.keys(plain(ctx.budgetQuoteDetails(p)));
  assert.ok(keys.indexOf('Width') >= 0 && keys.indexOf('Width') < keys.indexOf('Length'));
  assert.ok(idx(ctx.budgetQuoteCardMarkup(p), '<dt>Width</dt>', '<dt>Length</dt>'));
  // Stage 2 summary strip and quotation summary.
  assert.strictEqual(ctx.stage2SpecSummary(p).size, '30 m wide × 50 m long');
  assert.ok(ctx.quotationBuildingMarkup(p).includes('30 m wide × 50 m long'));
  // Project Summary and Project details page.
  ctx.stage1Confirm(ID);
  assert.ok(idx(ctx.app.innerHTML, '<dt>Width</dt>', '<dt>Length</dt>'));
  ctx.stage1Workspace(ID);
  assert.ok(idx(ctx.app.innerHTML, '<dt>Clear span / width</dt>', '<dt>Length</dt>'));
  // Project details card.
  const app = read('app.js');
  assert.ok(idx(app, '<dt>Width</dt><dd>${projectMeasure(facts.width)}</dd></div><div><dt>Length</dt>', '<dt>Eaves height</dt><dd>${projectMeasure(facts.height)}'));
  // New project and Edit project details forms: Width input first, ids unchanged.
  assert.ok(idx(app, 'id="npWidth"', 'id="npLength"'));
  assert.ok(idx(app, 'id="psWidth"', 'id="psLength"'));
  // Building Design header, Full design summary, fire-exit note and Site Layout.
  const layout = read('building-layout.js');
  assert.ok(layout.includes("' m wide × '+Number(geometry.length).toFixed(1)+' m long"), 'Building Design header');
  assert.ok(layout.includes("d.width.toFixed(1)+' m wide × '+d.length.toFixed(1)+' m long'"), 'Full design summary');
  assert.ok(!/m long × /.test(layout) && !/' m × '\+Number\(geometry\.width\)/.test(layout));
  assert.ok(read('background-checks.js').includes("' The building is ' + W + ' m wide × ' + L + ' m long"));
  assert.ok(read('site-layout.js').includes('${esc(String(dims.width))} m wide × ${esc(String(dims.length))} m long'));
  // Stored data and field meaning are unchanged.
  assert.strictEqual(p.facts.width, '30');
  assert.strictEqual(p.facts.length, '50');
});

test('cache-bust version is the same on every page for every changed script and style', () => {
  const pages = ['index.html', 'stage-2.html', 'pricing.html', 'privacy.html', 'terms.html'].map(read);
  const old = 'fire-exits-20261229o';
  for (const html of pages) assert.ok(!html.includes(old), 'old version left behind');
  for (const html of pages) {
    for (const file of ['building-layout.css', 'drawing.js', 'background-checks.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) {
      assert.ok(html.includes(file + (['app.js','building-layout.js','drawing.js','background-checks.js'].includes(file) ? '?v=fire-exits-20270101a' : ['site-layout.js','regs-checker/checker.js'].includes(file) ? '?v=stage1-20270101' : '?v=progress-20261229a')), file);
    }
  }
});
