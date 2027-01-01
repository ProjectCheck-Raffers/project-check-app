// Journey redesign (12 Dec 2026): Your project page, mandatory site boundary, Project Summary, Stage 1 report/PDF and
// the Stage 2 summary. Loads the real app scripts into a Node vm with a small stand-in DOM. All values are made up.
// Run: node --test tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..', 'Project-Check-MVP-Master-Build');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const RULES = JSON.parse(read('regs-checker/rules.json'));
const CHECKER = require('../Project-Check-MVP-Master-Build/regs-checker/checker.js');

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
  ctx.run = code => vm.runInContext(code, ctx);
  ctx.setProjects = list => { ctx.__projects = list; ctx.run('state.projects=__projects'); };
  ctx.run('state.user={id:"u1",name:"Example User",company:"Example Ltd"};state.users=[state.user];');
  return ctx;
}

const ID = '11111111-2222-4333-8444-555555555555';
const LINE = [{ lat: 51.1, lng: -1.1 }, { lat: 51.2, lng: -1.2 }];
const NEAR = { A: 3.7, B: 0.6, C: 41.3, D: 27.9 };
function baseProject(extra = {}) {
  return Object.assign({
    id: ID, owner: 'u1', name: 'Example project', address: '1 Example Road, AB1 2CD', postcode: 'AB1 2CD', status: 'Active', stage: 'Stage 1',
    facts: { role: 'Owner', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', length: '30', width: '20', height: '6', roofPitch: '10' },
    stage2: {}, evidence: [], quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 0, s2: 0 }, stage1Complete: false, stage2Complete: false
  }, extra);
}
function withFacts(facts) { const p = baseProject(); Object.assign(p.facts, facts); return p; }
function answered(facts = {}) {
  return Object.assign({ buildingDuration: 'Permanent', hazardous: 'No', peopleOver60: 'No', heatingLevel: 'not-heated', heated: 'No', mezzanine: 'No', adjacentExistingBuilding: 'No — stands clear of other buildings', base: 'Concrete slab', services: 'No', siteInUseDuringBuild: 'No', alreadyHave: ['none'] }, facts);
}
function withBoundary(facts) { return Object.assign(facts, { siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'confirmed', buildingPositionStatus: 'confirmed', relevantBoundaries: [LINE], relevantBoundaryTypes: ['Road'], buildingDesignStatus: 'confirmed' }); }
// A finished Stage 1 with boundary fire findings, a planning result that has boundary reasons and an uploaded document.
function reportProject(ctx) {
  const p = baseProject({ stage1Complete: true, stage1SummaryConfirmed: true, stage: 'Stage 1 complete' });
  Object.assign(p.facts, withBoundary(answered({ regsNation: 'England', hazardous: 'Yes', services: 'Yes', siteInUseDuringBuild: 'Yes' })));
  const rule = id => RULES.rules.find(r => r.id === id);
  p.backgroundChecks = {
    buildingRegs: { boundaryDistances: NEAR, facingBoundaryDistances: NEAR },
    regsChecker: { nation: 'England', pdApproved: true, results: [
      { ruleId: 'B_BOUNDARY', result: 'potential problem', scope: 'building', measured: { elevation: 'A', distance: 3.7 }, stage1Problem: 'A fire-rated wall may be needed on elevation A (3.7 m from the boundary)', stage1WhyItMatters: rule('B_BOUNDARY').stage1WhyItMatters },
      { ruleId: 'B_BOUNDARY_1M', result: 'potential problem', scope: 'building', measured: { elevation: 'B', distance: 0.6 }, stage1Problem: 'Elevation B is 0.6 m from the boundary', stage1WhyItMatters: rule('B_BOUNDARY_1M').stage1WhyItMatters },
      { ruleId: 'PLAN_PD', result: 'potential problem', scope: 'customer', measured: { status: 'not-pd', reasons: ['elevation B is 0.6 m from the boundary, within the 5 m limit'], missing: [] } },
      { ruleId: 'L_ENERGY', result: 'potential problem', scope: 'customer', stage1Problem: 'Unheated building used for storage', stage1WhyItMatters: rule('L_ENERGY').stage1WhyItMatters }
    ] }
  };
  p.evidence = [{ name: 'example-plan.pdf', stage: 'Stage 1', extractionStatus: 'EXTRACTED', uploadFor: 'planningDrawings' }];
  p.evidenceRecords = [{ source_file: 'example-plan.pdf', subject: 'building_footprint_dimensions', extracted_value: '22 x 31' }];
  ctx.setProjects([p]);
  return p;
}
const FORBIDDEN_STAGE1 = p => [/3\.7/, /0\.6/, /41\.3/, /27\.9/, /why it matters/i, /Source:/, /within the 5 m limit/,
  ...['B_BOUNDARY', 'B_BOUNDARY_1M', 'L_ENERGY'].map(id => RULES.rules.find(r => r.id === id).stage1WhyItMatters).filter(Boolean).map(t => new RegExp(t.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
  ...RULES.rules.map(r => r.regsRef).filter(Boolean).map(t => new RegExp(String(t).slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))];
const GROUPS = ['Your planning risks', 'Your fire risks', 'Your building regulations risks', 'Your groundworks risks', 'Your health and safety duties', 'Not matching', 'Need info'];
const stripSvg = html => html.replace(/<svg[\s\S]*?<\/svg>/g, '');

test('Your project page: starts with Q1 only, tap options, no uploads, no removed questions', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  const html = ctx.yourProjectMarkup(p);
  assert(html.includes('How long do you need the building for?'));
  ['Less than 1 year', 'More than 1 year (temporary)', 'Permanently', 'Not sure'].forEach(text => assert(html.includes(text), text));
  ['28 days or less', 'Will a lot of people', 'What do you already have?', 'Your documents', 'type="file"', 'Upload what you have', '<select', 'Site photos'].forEach(text => assert(!html.includes(text), text));
  assert(!/How will the building be heated/.test(html), 'later questions are not shown yet');
  assert(/<button type="button" class="yp-option"[^>]*data-yp-value="Permanently"/.test(html));
  assert(html.includes('Save and continue to Site Layout'));
  assert.strictEqual(ctx.yourProjectMissing(p).length, 1);
});

test('Your project: Q1 chooses the branch; Not sure shows the one-line note then asks which to use', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  const path = () => ctx.yourProjectContext(p).path;
  ctx.yourProjectApply(p, { buildingDuration: 'Less than 1 year' }); assert.strictEqual(path(), 'aluminium');
  ctx.yourProjectApply(p, { buildingDuration: 'More than 1 year' }); assert.strictEqual(path(), 'aluminium');
  ctx.yourProjectApply(p, { buildingDuration: 'Permanently' }); assert.strictEqual(path(), 'steel');
  ctx.yourProjectApply(p, { buildingDuration: 'Not sure' });
  assert.strictEqual(path(), '');
  let html = ctx.yourProjectMarkup(p);
  assert(html.includes('Aluminium buildings are temporary and can go on most surfaces. Steel buildings are permanent.'));
  assert(/data-yp-value="aluminium"/.test(html) && /data-yp-value="steel"/.test(html));
  assert(!/built on\?/.test(html), 'nothing else until the client picks');
  ctx.yourProjectApply(p, { durationPath: 'unsure' });
  assert.strictEqual(path(), 'steel'); assert.strictEqual(ctx.yourProjectContext(p).durationUnknown, true);
  ctx.yourProjectApply(p, { durationPath: 'aluminium' });
  assert.strictEqual(path(), 'aluminium'); assert.strictEqual(ctx.yourProjectContext(p).durationUnknown, false);
  // Old saved durations load without being rewritten.
  const old = withFacts({ buildingDuration: 'Up to 1 year' });
  assert.strictEqual(ctx.yourProjectValue(old, 'buildingDuration'), 'Less than 1 year');
  assert.strictEqual(old.facts.buildingDuration, 'Up to 1 year');
});

test('Your project: questions appear one after another per branch', () => {
  const ctx = loadApp();
  const p = withFacts({ buildingType: 'Temporary or demountable building' }); ctx.setProjects([p]);
  const keys = () => Array.from(ctx.yourProjectVisible(p), e => e.item.key);
  ctx.yourProjectApply(p, { buildingDuration: 'Less than 1 year' });
  assert.deepStrictEqual(keys(), ['buildingDuration', 'structureKind']);
  ctx.yourProjectApply(p, { structureKind: 'Canopy', base: 'Existing lorry park' });
  assert.deepStrictEqual(keys(), ['buildingDuration', 'structureKind', 'base', 'adjacentExisting']);
  ctx.yourProjectApply(p, { adjacentExisting: 'Yes' });
  assert.deepStrictEqual(keys(), ['buildingDuration', 'structureKind', 'base', 'adjacentExisting', 'adjacentConnection']);
  ctx.yourProjectApply(p, { adjacentConnection: 'tunnel' });
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentConnection'), '', 'no tunnel on the aluminium path');
  ctx.yourProjectApply(p, { adjacentConnection: 'direct' });
  assert.strictEqual(p.facts.adjacentExistingBuilding, 'Yes — links or joins to an existing building');
  assert(ctx.yourProjectMarkup(p).includes('Yes, connect directly (weather seal)'));
  assert.deepStrictEqual(keys().slice(-1), ['planningTimeLimit']);
  ctx.yourProjectApply(p, { planningTimeLimit: 'Not sure' });
  assert.deepStrictEqual(keys().slice(-2), ['planningTimeLimit', 'services']);
  ctx.yourProjectApply(p, { services: 'No', hazardous: 'No', siteInUseDuringBuild: 'No' });
  assert.strictEqual(ctx.yourProjectMissing(p).length, 0);
  assert(!keys().includes('heatingLevel') && !keys().includes('mezzanine'), 'no heating or mezzanine on aluminium');
  // Definite building type skips the building or canopy question.
  const q = withFacts({ buildingType: 'Loading or dispatch canopy' }); ctx.setProjects([q]);
  ctx.yourProjectApply(q, { buildingDuration: 'Permanently' });
  assert(!Array.from(ctx.yourProjectVisible(q), e => e.item.key).includes('structureKind'));
});

test('Your project: steel path asks heating (with °C) and mezzanine; changing branch clears the old branch only', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  ctx.yourProjectApply(p, { buildingDuration: 'Permanently', base: 'New structural base', adjacentExisting: 'No', heatingLevel: 'temperature-controlled', requiredTemperatureC: '-18', mezzanine: 'Yes', mezzanineUse: 'Storage', services: 'Not sure', hazardous: 'No', siteInUseDuringBuild: 'Yes' });
  assert.strictEqual(ctx.yourProjectMissing(p).length, 0);
  assert.strictEqual(p.facts.mezzanineUse, 'Storage');
  assert.deepStrictEqual(Array.from(ctx.yourProjectTrail(p)).slice(0, 3), ['Permanent', 'Steel', 'New structural base designed for the structure']);
  // Steel to aluminium: steel answers and the branch's surface answer go; shared answers stay.
  ctx.yourProjectApply(p, { buildingDuration: 'Less than 1 year' });
  ['heatingLevel', 'heated', 'requiredTemperatureC', 'mezzanine', 'mezzanineUse', 'base'].forEach(k => assert.strictEqual(p.facts[k], undefined, k));
  assert.strictEqual(p.facts.services, 'Not sure'); assert.strictEqual(p.facts.hazardous, 'No'); assert.strictEqual(p.facts.siteInUseDuringBuild, 'Yes');
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentExisting'), 'No');
  ctx.yourProjectApply(p, { base: 'Hardcore / stone', planningTimeLimit: 'set-period' });
  // Aluminium to steel: aluminium answers go. Switching between the two temporary durations keeps them.
  ctx.yourProjectApply(p, { buildingDuration: 'More than 1 year' });
  assert.strictEqual(p.facts.base, 'Hardcore / stone'); assert.strictEqual(p.facts.planningTimeLimit, 'set-period');
  ctx.yourProjectApply(p, { buildingDuration: 'Permanently' });
  assert.strictEqual(p.facts.planningTimeLimit, undefined); assert.strictEqual(p.facts.base, undefined);
  // Old projects: stored values for questions that no longer apply are not rewritten just by loading.
  const old = withFacts({ buildingDuration: 'Permanent', peopleOver60: 'Yes', alreadyHave: ['civils'], base: 'Soil / grass' }); ctx.setProjects([old]);
  ctx.yourProjectMarkup(old);
  assert.strictEqual(old.facts.peopleOver60, 'Yes'); assert.deepStrictEqual(Array.from(old.facts.alreadyHave), ['civils']); assert.strictEqual(old.facts.base, 'Soil / grass');
});

test('Your project: Not sure for the existing building reads back as Not sure, not No', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  ctx.yourProjectApply(p, { buildingDuration: 'Permanently', base: 'Concrete slab', adjacentExisting: 'Not sure' });
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentExisting'), 'Not sure');
  assert(!Array.from(ctx.yourProjectVisible(p), e => e.item.key).includes('adjacentConnection'), 'no connection question when Not sure');
  ctx.yourProjectApply(p, { adjacentExisting: 'No' });
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentExisting'), 'No');
});

test('Your project: old saved values load; heated drives the old temperature fact; checker reads the answers', () => {
  const ctx = loadApp();
  const p = baseProject(); p.facts.base = 'Tarmac or asphalt'; p.facts.temperatureCondition = 'Ambient storage — unheated'; p.facts.heated = 'No'; p.facts.adjacentExistingBuilding = 'Yes — sits close to an existing building (within about 1 m)';
  ctx.setProjects([p]);
  Object.assign(p.facts, { buildingDuration: 'Permanent' });
  assert.strictEqual(ctx.yourProjectValue(p, 'base'), 'Tarmac / asphalt');
  // The old saved answer carried a figure; it loads as a plain Yes, and the connection reads as free-standing.
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentExisting'), 'Yes');
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentConnection'), 'free-standing');
  assert(!/within about 1 m/.test(ctx.yourProjectMarkup(p)));
  ctx.yourProjectApply(p, { heatingLevel: 'fully-heated' });
  assert.strictEqual(p.facts.temperatureCondition, undefined, 'the old condition is removed so it cannot override the level');
  assert.strictEqual(p.facts.heated, 'Yes');
  assert.strictEqual(ctx.projectTemperatureCondition(p.facts), 'Ambient working temperature — heated');
  // Regs checker inputs: hazardous stands in for "what will be stored"; "28 days or less" gives 28 days.
  const facts = { regsNation: 'England', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', width: 20, length: 30, height: 6 };
  const travel = f => CHECKER.runChecks({ facts: f, geometry: { width: 20, length: 30, eaveHeight: 6, doors: [] } }, RULES, { includeUnapproved: true }).find(x => x.ruleId === 'B_TRAVEL');
  assert.strictEqual(travel(facts).measured, null);
  assert.deepStrictEqual(travel({ ...facts, hazardous: 'Yes' }).measured, { exits: 0 });
  const sched = f => CHECKER.runChecks({ facts: f }, RULES, { includeUnapproved: true }).find(x => x.ruleId === 'BR_SCHED2_EXEMPT');
  assert.strictEqual(sched({ ...facts, buildingDuration: '28 days or less' }).result, 'note');
  assert.strictEqual(sched({ ...facts, buildingDuration: 'Permanent' }).result, 'ok');
});

test('Project Details: removed questions gone, eaves height label, same field key', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  ctx.projectSettings(ID);
  const html = ctx.app.innerHTML;
  assert(/<label for="psHeight">Eaves height \(m\)<\/label>/.test(html));
  assert(!/Clear height needed/.test(html));
  [/temperature conditions/i, /internal temperature/i, /existing surface if it proves suitable/i, /drawings, surveys or other information/i].forEach(re => assert(!re.test(html), String(re)));
  assert(/psPitch/.test(html) && /psRidgeHeight/.test(html));
});

test('Boundary guard: Building Design, Project Summary and the report send the client back to Site Layout', () => {
  const ctx = loadApp();
  const p = baseProject(); Object.assign(p.facts, answered({ siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'skipped', relevantBoundaries: [] }));
  ctx.setProjects([p]);
  for (const r of ['buildingLayout', 'stage1Confirm', 'stage1Summary']) {
    ctx.location.hash = `#${r}/${ID}`;
    ctx.render();
    assert.strictEqual(ctx.location.hash, `siteLayout/${ID}`, r);
    assert.strictEqual(ctx.run('siteLayoutGateMessage'), 'Please finish your boundary all the way round and click your first point to close it.');
    ctx.run("siteLayoutGateMessage=''");
  }
  // A drawn boundary opens them; a completed Stage 1 is never locked.
  assert.strictEqual(ctx.stage1BoundaryGateBlocks({ facts: withBoundary({}) }), false);
  assert.strictEqual(ctx.stage1BoundaryGateBlocks({ stage1Complete: true, facts: { siteBoundaryStatus: 'skipped' } }), false);
  assert.strictEqual(ctx.stage1BoundaryGateBlocks({ facts: { siteBoundaryStatus: 'confirmed', relevantBoundaries: [[LINE[0]]] } }), true);
  // Old completed projects keep their report even without the new Your project answers.
  const old = baseProject({ stage1Complete: true }); Object.assign(old.facts, { siteBoundaryStatus: 'skipped', buildingPositionStatus: 'confirmed' });
  assert(!Array.from(ctx.stage1SteelReportGaps(old)).some(g => /Your project|boundary|Building Design/.test(g)));
  assert(Array.from(ctx.stage1SteelReportGaps(p)).some(g => /draw your site boundary/.test(g)));
});

test('Site Layout: confirming with no boundary is blocked; a drawn boundary and per-wall distances are saved', () => {
  const ctx = loadApp();
  const p = baseProject(); p.facts.buildingFootprint = { center: { lat: 51.15, lng: -1.15 }, width: 20, length: 30, angle: 0 }; p.facts.buildingPositionStatus = 'confirmed';
  ctx.setProjects([p]);
  let status = '';
  ctx.siteLayoutBoundaryStatus = text => { status = text; };
  ctx.refreshSiteLayoutBoundaryUI = () => {};
  ctx.run('activeSiteLayoutBuildingConfirmed=true;activeSiteLayoutBoundaries=[];activeSiteLayoutBoundaryDraft=[];');
  ctx.confirmSiteLayout(ID);
  assert.strictEqual(status, 'Please finish your boundary all the way round and click your first point to close it.');
  assert.notStrictEqual(p.facts.siteLayoutStatus, 'confirmed');
  ctx.run(`activeSiteLayoutBoundaries=[${JSON.stringify(LINE)}];`);
  ctx.confirmSiteLayout(ID);
  assert.strictEqual(p.facts.siteLayoutStatus, 'confirmed');
  assert.strictEqual(p.facts.siteBoundaryStatus, 'confirmed');
  assert.strictEqual(p.facts.relevantBoundaries.length, 1);
  assert.deepStrictEqual(Array.from(p.facts.relevantBoundaryTypes), ['']);
  assert(p.backgroundChecks.buildingRegs && 'boundaryDistances' in p.backgroundChecks.buildingRegs && 'facingBoundaryDistances' in p.backgroundChecks.buildingRegs);
  const src = read('site-layout.js') + read('building-layout.js');
  assert(!/skipSiteLayoutBoundaries|>Skip</.test(src), 'no Skip');
  assert(!/regsBoundaryDist|buildingDesignRegsCard/.test(src), 'no manual wall distance inputs or Building Design regs block');
});

test('Project Summary: answers and sizes only, one not-matching line per area', () => {
  const ctx = loadApp();
  const p = reportProject(ctx); p.stage1Complete = false;
  ctx.assessStage1QuestionEvidence = (proj, key) => (key === 'width' || key === 'length' ? { status: 'CONFLICTING_EVIDENCE', conflictProposedValue: key === 'width' ? '22' : '31', conflictingRecord: { source_file: 'example-plan.pdf', source_page_or_section: 'page 2' } } : null);
  ctx.stage1Confirm(ID);
  const html = ctx.app.innerHTML;
  assert(/Eaves height/.test(html) && /Calculated ridge height/.test(html) && /What will the structure be built on\?/.test(html));
  [/example-plan\.pdf/, /EXTRACTED/, /Evidence needing confirmation/, /Documents and evidence/, /page 2/, />22</, /3\.7/, /0\.6/, /Site boundaries/, /Boundary 1/].forEach(re => assert(!re.test(html), String(re)));
  const matches = html.match(/Not matching – we will go through this in Stage 2\./g) || [];
  // 29 Dec 2026: uploads only happen in Stage 2, so the Stage 1 Project Summary no longer compares answers with documents.
  assert.strictEqual(matches.length, 0, 'no document comparison in Stage 1');
  assert(!/<strong>Building size<\/strong>/.test(html));
  assert(/Open Stage 1 Free Report/.test(html) && /Back to Building Design/.test(html));
});

test('Stage 1 report page: risk names grouped, no figures, sources or explanations, DECIDE block', () => {
  const ctx = loadApp();
  reportProject(ctx);
  ctx.stage1Summary(ID);
  const html = stripSvg(ctx.app.innerHTML);
  GROUPS.forEach(title => assert(html.includes(`<h3>${title}</h3>`), title));
  assert.strictEqual((html.match(/Fire spread to the boundary/g) || []).length, 1);
  assert(html.includes('Planning – probably needed'));
  assert(html.includes('Energy rules – Get professional support'));
  assert(html.includes('Flammable or hazardous materials inside'));
  assert(html.includes('Your duties as the client') && !html.includes('CDM 2015'));
  assert(html.includes('Stage 2 shows what each risk means for your project, what to do about it and who can help.'));
  assert(/route\('stage2Summary'/.test(html) && /Go to Stage 2/.test(html));
  FORBIDDEN_STAGE1().forEach(re => assert(!re.test(html), String(re)));
  [/£/, /\bfee/i, /Base and foundations<\/h2>/, /Building envelope context/, /site observations/i, /Roller doors/, /Assumptions/].forEach(re => assert(!re.test(html), String(re)));
  assert(/Calculated ridge height: 7\.76 m/.test(html) && /Eaves height: 6 m/.test(html));
});

test('Stage 1 PDF: same names and group headings, no figures, sources or explanations', async () => {
  const ctx = loadApp();
  reportProject(ctx);
  const lines = [];
  ctx.jspdf = { jsPDF: function () { return { setDrawColor() {}, setLineWidth() {}, rect() {}, addImage() {}, setFont() {}, setFontSize() {}, splitTextToSize: t => [t], text: l => lines.push(...l), line() {}, addPage() {}, save() {} }; } };
  ctx.run('svgToPngDataUrl=async()=>{throw new Error("no canvas")};PC_LOGO_DATA_URL=null;PC_BUILDING_REPORT_DATA_URL=null;');
  await ctx.downloadReport(ID, 's1');
  const body = lines.slice(lines.findIndex(l => l === 'YOUR BUILDING')).join('\n');
  assert(body.length > 0, 'PDF body printed');
  GROUPS.forEach(title => assert(body.includes(title.toUpperCase()), title));
  assert.strictEqual((body.match(/Fire spread to the boundary/g) || []).length, 1);
  assert(body.includes('Planning – probably needed'));
  assert(body.includes('Stage 2 shows what each risk means for your project, what to do about it and who can help.'));
  FORBIDDEN_STAGE1().forEach(re => assert(!re.test(body), String(re)));
  [/£/, /BASE AND FOUNDATIONS/, /NEEDS CHECKING/, /ASSUMPTIONS/, /Requested door/].forEach(re => assert(!re.test(body), String(re)));
});

test('Stage 2 summary: guidance, Site boundaries, Documents and evidence, Your project team', () => {
  const ctx = loadApp();
  reportProject(ctx);
  ctx.location.hash = `#stage2Summary/${ID}`;
  ctx.render();
  const html = ctx.app.innerHTML;
  ['Site boundaries', 'Documents and evidence', 'Your project team', 'What your risks mean'].forEach(text => assert(html.includes(text), text));
  assert(!html.includes('from your site map') && !html.includes('Wall A to the') && html.includes('Site boundaries') && html.includes('Boundary 1') && html.includes('Road'));
  assert(html.includes('example-plan.pdf') && !html.includes('EXTRACTED') && html.includes('22 x 31'));
  assert(html.includes("within the 5 m limit"), "PD: " + (html.match(/stage1-pd-[^<]*/) || [""])[0]);
  const teamHtml = html.slice(html.indexOf('stage2-team-list'));
  const team = ['Planning consultant', 'Structural engineer', 'Building inspector (Building Control)', 'Civils contractor', 'Building supplier'].map(t => teamHtml.indexOf(t));
  assert(team.every(i => i > 0) && team.every((i, n) => n === 0 || i > team[n - 1]), 'team in order');
  assert(html.includes('Get Building Control approval before you order the building.'));
  assert(html.includes('Project Check can help you find'));
  assert(html.includes('CDM 2015') && html.includes('Your business keeps working during the build'));
  assert(/route\('quotes'/.test(html) && /Supplier quotations/.test(html));
  [/£/, /\bfee/i, /lead/i, /first-time buyer/i, /crane cost/i].forEach(re => assert(!re.test(html.replace(/lead time/gi, '')), String(re)));
});

test('Stage 2 questions: moved Building Design inputs, existing building only after a Yes', () => {
  const ctx = loadApp();
  const p = reportProject(ctx);
  let keys = Array.from(ctx.stage2QuestionsFor(p)).map(q => q[0]);
  assert(!keys.includes('regsStored') && keys.includes('regsServices') && keys.includes('beneathSurface'), 'regsStored prefilled from the Stage 1 hazardous answer');
  p.facts.hazardous = 'Not sure';
  assert(Array.from(ctx.stage2QuestionsFor(p)).map(q => q[0]).includes('regsStored'), 'asked only when Not sure');
  p.facts.hazardous = 'Yes';
  assert(!keys.includes('regsExistingArea') && !keys.includes('regsExistingHeight'));
  p.facts.adjacentExistingBuilding = 'Yes — sits close to an existing building (within about 1 m)';
  keys = Array.from(ctx.stage2QuestionsFor(p)).map(q => q[0]);
  assert(keys.includes('regsExistingArea') && keys.includes('regsExistingHeight'));
  assert.strictEqual(ctx.stage2Value(p, 'hazardous'), 'Yes', 'Stage 1 answer pre-fills Stage 2');
  assert.strictEqual(ctx.stage2Value(p, 'regsStored'), 'Flammable liquids, gases or spirits');
  p.facts.regsStored = 'general';
  assert.strictEqual(ctx.stage2Value(p, 'regsStored'), 'General storage');
});

test('Drawer journey: Your project after Project Details and before Site Layout', () => {
  const src = read('app.js');
  assert(src.includes('const DRAWER_STAGE1_STEPS=["Project Overview","Project Details","Your project","Site Layout","Building Design","Project Summary","Stage 1 Free Report"];'));
  const steps = src.slice(src.indexOf('const steps=['), src.indexOf('steps.push({key:"stage1Summary"'));
  const order = ['projectSettings', 'yourProject', 'siteLayout', 'buildingLayout', 'stage1Confirm'].map(k => steps.indexOf(`key:"${k}"`));
  assert(order.every((i, n) => i >= 0 && (n === 0 || i > order[n - 1])), JSON.stringify(order));
  assert(!/first-time buyer|Who is the building for/i.test(src));
});

test('Stage 1 screens name risks only: envelope and site observations moved to Stage 2 guidance', () => {
  const ctx = loadApp();
  const p = reportProject(ctx); p.stage1Complete = false; p.stage1SummaryConfirmed = false;
  p.facts.buildingFootprint = { center: { lat: 51.15, lng: -1.15 }, width: 20, length: 30, angle: 0 };
  const detail = [/Building envelope context/, /site observations/i, /stage1-envelope-context/, /stage1-site-observations/];
  for (const r of ['yourProject', 'siteLayout', 'buildingLayout', 'stage1Confirm']) {
    ctx.location.hash = `#${r}/${ID}`;
    ctx.render();
    const html = stripSvg(ctx.app.innerHTML);
    assert(html.length > 0, r);
    // 29 Dec 2026: the one agreed Stage 1 line about uploads in Stage 2 is allowed; any other "in Stage 2" wording is still caught.
    const checked = html.split('Got drawings or planning documents? You can upload them in Stage 2 for us to check.').join('');
    [...detail, /28-day limit/, /in Stage 2/].forEach(re => assert(!re.test(checked), `${r}: ${re}`));
  }
  const src = read('site-layout.js') + read('building-layout.js');
  assert(!/stage1SteelEnvelopeMarkup|stage1SteelSiteMarkup/.test(src), 'not on Site Layout or Building Design');
  const guidance = ctx.stage2GuidanceMarkup(p);
  assert(guidance.includes('Building envelope context') && guidance.includes('Stage 1 site observations'), 'shown in Stage 2 guidance');
  assert(guidance.indexOf('Building envelope context') > guidance.indexOf('What your risks mean'));
});


// ---- Fix pass 2 (12 Dec 2026) -------------------------------------------------------------------------------------------
const STAGE1_BANNED = [/60 people/, /within about 1 m/, /indicative ridge height of/, /CDM 2015/, /\(Part L\)/, /2027 energy/, /Potential design fault/, /Building regulations exemption/,
  /Wind load not yet recorded/, /Indicative steel grid/, /Clear height/, /Your services/, /Your safety duties/, /Page 14/, /permitted development/i, /\bFE[1-4]\b/, /Roof frames/, /first-time buyer/i, /\bStuart\b/, /kWp/, /7\.0 m/, /\(Part [A-Z]\)/, /Building Regulations/, /\bCDM\b/, /Wind /, /kN\/m/, /Permitted development possible/];

test('Stage 1 screens and report carry none of the removed wording; fire exits only if the client added them', () => {
  const ctx = loadApp();
  const p = reportProject(ctx); p.stage1Complete = false; p.stage1SummaryConfirmed = false;
  p.facts.buildingFootprint = { center: { lat: 51.15, lng: -1.15 }, width: 20, length: 30, angle: 0 };
  p.facts.adjacentExistingBuilding = 'Yes — sits close to an existing building (within about 1 m)';
  for (const r of ['projectSettings', 'yourProject', 'siteLayout', 'buildingLayout', 'stage1Confirm', 'stage1Workspace']) {
    ctx.location.hash = `#${r}/${ID}`; ctx.render();
    const html = stripSvg(ctx.app.innerHTML);
    STAGE1_BANNED.forEach(re => assert(!re.test(html), `${r}: ${re}`));
  }
  const p2 = reportProject(ctx);
  ctx.stage1Summary(ID);
  const report = stripSvg(ctx.app.innerHTML);
  STAGE1_BANNED.forEach(re => assert(!re.test(report), `report: ${re}`));
  ['Fire spread to the boundary', 'Guidance only, not professional advice.'].forEach(text => assert(report.includes(text), text));
  assert(!/Building regulations exemption|Accessible access \(Part M\)/.test(report));
  // The free report drawing (stage1:true) matches Building Design: unconfirmed design shows no fire exits or FE key; no roof frame or steel grid figures.
  p2.geometry = ctx.buildGeometry(p2);
  const draw = ctx.buildingDrawingSVG(p2, { stage1: true });
  assert(draw.length > 0 && !/Roof frames/.test(draw) && />B1 [\d.]+ m</.test(draw), 'Stage 1 drawing: bay labels, no Roof frames caption');
  const full = ctx.buildingDrawingSVG(p2);
  assert(!/FE Fire exit/.test(draw), 'unconfirmed design: free report drawing has no fire exit key');
  assert.strictEqual(ctx.pcDrawingFireExits(p2, { stage1: true }).length, 0, 'unconfirmed design: no fire exits');
  assert(/Roof frames/.test(full), 'Stage 2 drawing keeps the frames caption');
  assert.deepStrictEqual(draw.match(/>B\d+ [\d.]+ m</g), full.match(/>B\d+ [\d.]+ m</g), 'Stage 1 and Stage 2 drawings carry the same bay labels');
  // Building Design (Stage 1): no roller-door warning, no steel grid or wind line.
  assert.strictEqual(ctx.buildingDesignStage1Only({ stage1Complete: false }), true);
  assert.strictEqual(ctx.buildingDesignStage1Only({ stage1Complete: true }), false);
  assert.strictEqual(ctx.buildingDesignRollerBoxMarkup({ stage1Complete: false, facts: {} }, {}, 'Drawing', false, 0), '');
  const bd = read('building-layout.js');
  assert(!/Wind load not yet recorded/.test(bd) && !/Design wind pressure/.test(bd) && !/Page 14/.test(bd));
});

// ---- Fix pass 3, group A (12 Dec 2026): Stage 1 rule breaks ----------------------------------------------------------
test('Group A: Stage 1 steel grid works from size only; the 0.85 wind rule is Stage 2 only', () => {
  const ctx = loadApp();
  const project = { facts: { windLoad: 1.2, constructionMaterial: 'steel' } };
  const stage1 = ctx.buildingDesignGridForLength(40, project);
  assert.strictEqual(stage1.highWind, false);
  assert.strictEqual(stage1.count, Math.max(Math.ceil(40 / 6), Math.round(40 / 5.2)));
  const stage2 = ctx.buildingDesignGridForLength(40, project, { stage2: true });
  assert.strictEqual(stage2.highWind, true);
  assert.strictEqual(stage2.count, Math.floor(40 / 5) + 1);
  // The saved Building Design fingerprint and grid do not depend on the wind value.
  const a = ctx.buildingDesignFingerprint({ facts: { windLoad: 1.2 } }, { width: 20, length: 40, eaveHeight: 6, ridgeHeight: 7 });
  const b = ctx.buildingDesignFingerprint({ facts: {} }, { width: 20, length: 40, eaveHeight: 6, ridgeHeight: 7 });
  assert.strictEqual(a, b);
});

test('Group A: Building Design source carries no Stage 1 wind, 7.0 m, kWp or regulation wording', () => {
  const bd = read('building-layout.js');
  [/may be up to 7\.0 m wide/, /cannot exceed 7\.0 m/, /up to 7\.0 metres/, /kWp\)?['"]\)/, /Assumes panels of/, /per kWp\.<\/p>/, /Indicative steel grid/, /Wind '\+/, /Building Regulations or surveyed/]
    .forEach(re => assert(!re.test(bd), String(re)));
  assert(/too wide for a gable wall/.test(bd));
  const app = read('app.js');
  [/Part L\)/, /Part M\)/, /\(CDM 2015\)'\);/].forEach(re => assert(!re.test(app.slice(app.indexOf('const STAGE1_REPORT_GROUPS'), app.indexOf('// Stage 1 report as lines')))));
});

test('Report status: "STAGE 1 COMPLETE" only when nothing is still needed', () => {
  const ctx = loadApp();
  const p = reportProject(ctx);
  p.backgroundChecks.regsChecker.results = [];
  p.risks1 = [];
  // 29 Dec 2026: the old fixture has no placed building or full design confirmation.
  assert.strictEqual(ctx.stage1ReportStatus(p), 'Stage 1 – still needed · Free report');
  p.facts.buildingFootprint = { center: { lat: 51.15, lng: -1.15 }, width: 20, length: 30, angle: 0 };
  p.buildingDesign = { status: 'confirmed', fullDesignConfirmed: true, fullDesignFireExits: [] };
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 100);
  const clean = ctx.stage1ReportStatus(p);
  assert.strictEqual(ctx.stage1RiskGroups(p).needInfo.length + ctx.stage1RiskGroups(p).notMatching.length, 0);
  assert(/Stage 1 complete/.test(clean));
  delete p.facts.heatingLevel; delete p.facts.heated;
  assert.strictEqual(ctx.stage1ReportStatus(p), 'Stage 1 – still needed · Free report');
});

test('Your project: tap answers are read from the page, and the connection clears unless the close answer is Yes', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  // A tap group holds its answer in data-value; a stale follow-up answer is ignored when the parent says No.
  const els = { '#yp_adjacentExisting': { dataset: { value: 'No' } }, '#yp_adjacentConnection': { dataset: { value: 'tunnel' } }, '#yp_heatingLevel': { dataset: { value: 'temperature-controlled' } }, '#yp_requiredTemperatureC': { value: '-5' } };
  const root = { querySelector: sel => els[sel] || null, querySelectorAll: () => [] };
  const got = ctx.yourProjectCollect(root);
  assert.strictEqual(got.adjacentExisting, 'No'); assert.strictEqual(got.requiredTemperatureC, '-5');
  assert.deepStrictEqual(Object.keys(ctx.yourProjectCollect(root, 'heatingLevel')).sort(), ['heatingLevel', 'requiredTemperatureC']);
  ctx.yourProjectApply(p, { buildingDuration: 'Permanently', base: 'Concrete slab', adjacentExisting: 'Yes', adjacentConnection: 'tunnel' });
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentConnection'), 'tunnel');
  assert.strictEqual(ctx.projectAdjacentBuildingNeedsJunction(p.facts), true);
  ctx.yourProjectApply(p, { adjacentExisting: 'No' });
  assert.strictEqual(ctx.yourProjectValue(p, 'adjacentConnection'), '');
  assert.strictEqual(p.facts.adjacentConnection, undefined);
  assert.strictEqual(ctx.projectAdjacentBuildingNeedsJunction(p.facts), false);
});

test('Every Stage 1 answer saves and shows on the Project Summary; Not sure is never "no information missing"', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  Object.assign(p.facts, withBoundary({ regsNation: 'England' }));
  const all = { buildingDuration: 'Permanently', hazardous: 'Yes', heatingLevel: 'fully-heated', mezzanine: 'Yes', mezzanineUse: 'Storage', adjacentExisting: 'Yes', adjacentConnection: 'tunnel', base: 'Hardcore / stone', services: 'Yes', siteInUseDuringBuild: 'Yes' };
  ctx.yourProjectApply(p, all);
  const rows = Object.fromEntries(Array.from(ctx.yourProjectAnswerRows(p), r => Array.from(r)));
  assert.strictEqual(rows['How will the building be heated?'], 'Fully heated');
  assert.strictEqual(rows['Will anything flammable or hazardous be stored or used inside?'], 'Yes');
  assert.strictEqual(rows['What will the structure be built on?'], 'Hardcore');
  assert.strictEqual(rows['Is it close to an existing building?'], 'Yes');
  assert.strictEqual(rows['Do you want to connect to it?'], 'Yes, with a tunnel or tunnels');
  assert.strictEqual(rows['What will it be used for? (optional)'], 'Storage');
  assert(!('What do you already have?' in rows));
  assert.strictEqual(Array.from(ctx.yourProjectMissing(p)).length, 0);
  ctx.stage1Confirm(ID);
  let html = ctx.app.innerHTML;
  assert(/How will the building be heated\?<\/dt><dd>Fully heated</.test(html));
  assert(/route\('yourProject','/.test(html) && /editProjectField\('/.test(html), 'Change links back to the source pages');
  // Not sure: listed as still needed, and the "no information is missing" line is not shown.
  ctx.yourProjectApply(p, { mezzanine: 'Not sure' });
  ctx.stage1Confirm(ID);
  html = ctx.app.innerHTML;
  assert(!/No information is missing/.test(html), 'not sure');
  assert(/Is a mezzanine or upper floor planned\? – you answered Not sure/.test(html));
  ctx.yourProjectApply(p, { mezzanine: 'Yes', heatingLevel: '' });
  ctx.stage1Confirm(ID);
  assert(/Please choose: How will the building be heated\?/.test(ctx.app.innerHTML), 'heating prompt shown until a level is chosen');
  // Blank answers are listed too.
  ctx.yourProjectApply(p, { heatingLevel: 'fully-heated', services: '' });
  ctx.stage1Confirm(ID);
  assert(!/No information is missing/.test(ctx.app.innerHTML));
});

test('Wall-to-boundary distances: a rectangle building inside a rectangle boundary gives four correct non-zero distances', () => {
  const ctx = loadApp();
  const lat0 = 51.15, lng0 = -1.15, mLat = 111320, mLng = 111320 * Math.cos(lat0 * Math.PI / 180);
  const pt = (x, y) => ({ lat: lat0 + y / mLat, lng: lng0 + x / mLng });
  const W = 30, H = 20, left = 8, right = 12, bottom = 5, top = 9; // building 30 x 20 m, margins in metres
  const corners = [pt(-W / 2, -H / 2), pt(W / 2, -H / 2), pt(W / 2, H / 2), pt(-W / 2, H / 2)]; // A bottom, B right, C top, D left
  const R = [pt(-W / 2 - left, -H / 2 - bottom), pt(W / 2 + right, -H / 2 - bottom), pt(W / 2 + right, H / 2 + top), pt(-W / 2 - left, H / 2 + top)];
  const expected = { A: bottom, B: right, C: top, D: left };
  const shapes = { 'four lines': [[R[0], R[1]], [R[1], R[2]], [R[2], R[3]], [R[3], R[0]]], 'one closed outline': [[...R, R[0]]], 'one outline, last side not clicked': [R] };
  for (const [name, lines] of Object.entries(shapes)) {
    const p = { facts: { siteBoundaryStatus: 'confirmed', buildingFootprint: { corners, center: pt(0, 0), width: H, length: W, angle: 0 }, relevantBoundaries: lines } };
    ctx.p__ = p;
    const near = ctx.run('pcBgBoundaryDistances(p__)'), facing = ctx.run('pcBgFacingBoundaryDistances(p__)');
    for (const k of ['A', 'B', 'C', 'D']) {
      assert(near[k] > 0.5, `${name}: ${k} not zero`);
      assert(Math.abs(near[k] - expected[k]) < 0.05, `${name}: ${k} ${near[k]} vs ${expected[k]}`);
      assert(Math.abs(facing[k] - expected[k]) < 0.05, `${name} facing ${k}`);
    }
    const regs = ctx.run('pcBuildingRegsCompute(p__, null)');
    for (const k of ['A', 'B', 'C', 'D']) assert(Math.abs(regs.boundaryDistances[k] - expected[k]) < 0.05, `${name}: stored ${k}`);
  }
  // A line that does not go round the building is left as drawn: the side it never faces stays "not marked".
  const one = { facts: { siteBoundaryStatus: 'confirmed', buildingFootprint: { corners, center: pt(0, 0), width: H, length: W, angle: 0 }, relevantBoundaries: [[R[0], R[1]]] } };
  ctx.p__ = one;
  assert.strictEqual(ctx.run('pcBgBoundaryDistances(p__)').C, null);
});

test('Site Layout: footprint sides are true metres (longitude scaled by cos latitude) and a new building lies along east-west', () => {
  const ctx = loadApp();
  for (const lat of [0, 51.15, 57.5]) {
    const c = ctx.metresToFootprintCorners({ lat, lng: -1 }, 20, 30, 90).map(([la, ln]) => ({ lat: la, lng: ln }));
    const m = (a, b) => Math.hypot((b.lng - a.lng) * 111320 * Math.cos(lat * Math.PI / 180), (b.lat - a.lat) * 111320);
    assert(Math.abs(m(c[0], c[1]) - 20) < 0.05 && Math.abs(m(c[1], c[2]) - 30) < 0.05, `sides at ${lat}`);
    const eastWest = Math.abs(c[1].lng - c[2].lng) * 111320 * Math.cos(lat * Math.PI / 180), northSouth = Math.abs(c[1].lat - c[2].lat) * 111320;
    assert(eastWest > northSouth, 'length runs east-west by default');
  }
  const src = read('site-layout.js'), css = read('site-layout-presentation.css');
  assert(/SITE_LAYOUT_DEFAULT_ANGLE=90/.test(src));
  assert(!src.includes('Draw one line around your whole site boundary. Click each corner, then click the first point to close it.'));
  assert(src.includes('<p id="siteLayoutBoundaryStatus" class="map-status"></p>'));
  assert(src.includes('Now draw your full site boundary.'));
  assert(/site-layout-map-key i\.is-boundary\{border-color:#a15c00\}/.test(css) && /'line-color':'#a15c00'/.test(src), 'legend colour matches the line');
  assert(/scrollTo\(keepX,keepY\)/.test(src), 'Done keeps the page position');
  const app = read('app.js');
  assert(/function pcMapWheelGuard/.test(app) && /event\.ctrlKey\|\|event\.metaKey/.test(app) && !/scrollZoom\.enable\(\);\n/.test(src));
});

test('Pricing page: two items, no monthly figure, no fee text, VAT note; linked from menu and footer; in the sitemap', () => {
  const ctx = loadApp();
  ctx.location.hash = '#pricing'; ctx.render();
  const html = ctx.app.innerHTML;
  ['Pricing: free check and monthly plan', 'Free check – £0', 'See the likely risks with your prefabricated building project before you buy.', 'Monthly plan', 'Starts at Stage 2 and runs for the life of your project.', 'Price to be confirmed',
    'All prices exclude VAT.', 'Councils, and any professionals you appoint, charge their own fees.'].forEach(text => assert(html.includes(text), text));
  assert.deepStrictEqual(html.match(/£\s?[\d,.]+/g), ['£0'], 'only £0 appears');
  assert(!/per month|a month|referral|introduction|supplier fee|commission|consultation|no fees/i.test(html));
  assert.strictEqual((html.replace('Councils, and any professionals you appoint, charge their own fees.', '').match(/\bfees?\b/gi) || []).length, 0, 'no other fee text');
  const index = read('index.html');
  assert(/data-route="pricing"/.test(index) && (index.match(/data-route="pricing"/g) || []).length >= 2, 'menu and footer');
  assert(read('sitemap.xml').includes('/pricing'));
  const vercel = JSON.parse(read('vercel.json'));
  assert(vercel.rewrites.some(r => /pricing/.test(r.source) && r.destination === '/index.html'), 'deep links');
  assert(vercel.rewrites.some(r => /stage2/.test(r.source) && /:rest/.test(r.source)), 'nested deep links');
  assert(/<base href="\/">/.test(index));
});

test('Home and Contact: SEO wording restored, wording softened, enquiries closed behind one flag', () => {
  const ctx = loadApp();
  ctx.home();
  const html = ctx.app.innerHTML;
  assert(html.includes('Know the risks before you buy your prefabricated building') && html.includes('Start your free check'));
  assert(!html.includes('Often cheaper than a traditional build') && html.includes('can often go up in weeks rather than months'));
  assert(!/compared to months/.test(html));
  assert(html.includes('30%') && html.includes('Built from more than 200 real industrial building projects'));
  assert(!/consultation/i.test(html), 'no free consultation button');
  assert(!/Power, water and drains/.test('') && html.includes('Power, water and drains') && html.includes('Your duties as the client') && !/Your services|Your safety duties/.test(html));
  ctx.contactPage();
  const contact = ctx.app.innerHTML;
  assert(contact.includes('Enquiries open soon. Please check back.') && !/<form|>Send</.test(contact));
  const index = read('index.html');
  assert(index.includes('<title>Prefabricated and industrial building risks | Project Check</title>') && index.includes('<h1>Know the risks before you buy your prefabricated building</h1>'));
  assert(/id="drawerContact"[^>]*hidden/.test(index));
  assert(/const CONTACT_ENQUIRIES_ON=false;/.test(read('app.js')));
});

test('Sign-in, Terms and quotations: internal wording removed', () => {
  const src = read('app.js');
  [/Secure test-platform authentication/, /Access is by invitation/, />CEO Admin Access</, /sent securely to Supabase/, /prototype records the request/, /supplier-matching workflow/,
    /Supplier Agreement/, /non-circumvention/, /supplier commercial arrangements/, /commercial arrangements with suppliers/].forEach(re => assert(!re.test(src), String(re)));
  const ctx = loadApp();
  ctx.termsPage();
  assert(!/Supplier Agreement|non-circumvention|commercial arrangements/i.test(ctx.app.innerHTML));
  const p = reportProject(ctx); p.stage2Complete = false;
  ctx.quotes(ID);
  const html = ctx.app.innerHTML;
  assert(html.includes('Supplier quotations') && html.includes('Back to Stage 2'), 'quotations render without a pop-up');
  assert(!/prototype|production will/.test(html));
  assert(/"quotes","quotationSummary","pricing"/.test(src), 'header and menu on the quotations page');
  assert(/body\[data-review-shell\]\.dc-active \.topbar/.test(read('site-layout-presentation.css')), 'logo no longer overlaps the menu');
});

test('Dashboard: Start a new project; exempt accounts can have several projects', () => {
  const ctx = loadApp();
  ctx.run('state.user.email="home@srathbone.co.uk"');
  const a = baseProject(), b = baseProject({ id: '99999999-2222-4333-8444-555555555555', name: 'Second project' });
  ctx.setProjects([a, b]);
  ctx.dashboard();
  const html = ctx.app.innerHTML;
  assert(html.includes('Start a new project') && html.includes('Example project') && html.includes('Second project'));
  assert(/onclick="newProject\(\)"/.test(html));
  assert.strictEqual(ctx.run('myProjects().length'), 2);
  assert(/case 'createProject':.*projectBriefModal\(undefined,false,true\)/.test(read('app.js')));
  assert(/crypto\.randomUUID\(\),owner:state\.user\.id/.test(read('app.js')), 'a fresh project, nothing overwritten');
});

test('Stage 2: planning notice upload and permission type, I do not know, prefill from Stage 1, wind and snow, CDM and sources', () => {
  const ctx = loadApp();
  const p = reportProject(ctx);
  const qs = Array.from(ctx.stage2QuestionsFor(p));
  const perm = qs.find(q => q[0] === 'planningPermissionType');
  assert.deepStrictEqual(Array.from(perm[3]), ['Temporary', 'Full', 'Not applied yet', 'Not sure']);
  assert(perm[1] === 'Is your permission temporary or full?');
  assert(ctx.stage2ExtraPanel(p, perm).includes('Planning decision notice'));
  assert(ctx.stage2ExtraPanel(p, ['topo']) === '');
  // Every select has a way to say it is not known; the "If known" and number questions have the tick and can be left blank.
  qs.filter(q => q[2] === 'select').forEach(q => assert(Array.from(q[3]).some(o => /not sure|unknown|not assessed|not yet|i don't know|not applicable/i.test(o)), q[0]));
  const stored = Array.from(ctx.run('stage2Questions')).find(q => q[0] === 'regsStored');
  assert(stored[3].some(o => /Not sure/.test(o)) && stored[3].length === 3, 'Q23 full options');
  assert(ctx.stage2Control(['slabThicknessDetail', 'If known…', 'text', ''], '').includes("I don't know"));
  ['slabThicknessDetail', 'planningDetail', 'occupancy'].forEach(key => assert(ctx.run('STAGE2_OPTIONAL_KEYS').includes(key), key));
  assert(!qs.some(q => /heating/i.test(q[1])), 'heating is not asked again');
  // Stage 1 answers pre-filled.
  p.facts.mezzanine = 'Yes'; p.stage2 = {};
  assert(ctx.stage2FromStage1Note(p, ['mezzanine']).includes('From Stage 1 – confirm or change'));
  assert.strictEqual(ctx.stage2FromStage1Note(p, ['topo']), '');
  // Hazardous warning only after Yes.
  p.stage2 = { hazardous: 'No' }; p.facts.hazardous = 'No'; ctx.runStage2Risks(p);
  assert(!p.risks2.some(r => /Hazardous\/unusual/.test(r)));
  p.stage2 = { hazardous: 'Yes' }; ctx.runStage2Risks(p);
  assert(p.risks2.some(r => /Hazardous\/unusual/.test(r)));
  p.stage2 = { hazardous: 'Not sure', surfaceCondition: "I don't know" }; ctx.runStage2Risks(p);
  assert(!p.risks2.some(r => /Hazardous\/unusual|Footprint condition/.test(r)));
  // Summary: wind and snow, example image, trades, sources in plain words, Planning – Need info.
  p.stage2 = {}; p.postcode = 'AB1 2CD';
  ctx.location.hash = `#stage2Summary/${ID}`; ctx.render();
  let html = ctx.app.innerHTML;
  ['Wind and snow loads', 'Example image – not your building', 'Apart from the building supplier, who else will work on site?',
    'Groundworks/civils', 'Electrician', 'Plumber/drainage', 'Mezzanine installer', 'Racking installer', 'Fire protection', 'Other', 'Not sure yet',
    'Fire spread to neighbouring buildings (Approved Document B)', 'Construction (Design and Management) Regulations 2015',
    'Health and Safety Executive (HSE)'].forEach(text => assert(html.includes(text), text));
  assert(/supplier(&#039;|')s wind and snow figures/.test(html));
  assert(!/Industrial building reference visual|Source: ADB/.test(html));
  assert(!/permitted development/i.test(html), 'banned phrase');
  assert(!/\d\s?(m\/s|kN)/.test(html.split('Wind and snow loads')[1].split('</div>')[0]), 'no invented wind or snow values');
  assert.strictEqual(ctx.stage2SourceText(RULES.rules.find(r => r.id === 'H_DRAINAGE_QUOTE')), 'Drainage and rainwater (Approved Document H)');
  p.backgroundChecks.regsChecker = { nation: 'England', pdApproved: false, results: [] };
  assert(ctx.stage2GuidanceMarkup(p).includes('Planning – Need info'));
  p.postcode = 'BT1 1AA';
  ctx.location.hash = `#stage2Summary/${ID}`; ctx.render();
  html = ctx.app.innerHTML;
  assert(html.includes('Construction (Design and Management) Regulations (Northern Ireland) 2016') && html.includes('HSENI') && !html.includes('(HSE)'));
});

// ---- Fix pass 3, group B (12 Dec 2026): Terms, Privacy and internal screens -------------------------------------------
test('Group B: Terms and Privacy carry no fee, protected-payment, prototype or internal wording; DRAFT and placeholders stay', () => {
  const ctx = loadApp();
  ctx.termsPage();
  const terms = ctx.app.innerHTML.replace(/<[^>]+>/g, ' ');
  [/Protected Payment/i, /protected supplier/i, /Supplier Confirmation Period/i, /transaction-administration/i, /payment-provider charge/i,
    /Required work before production launch/, /must be completed before production launch/, /supplier introduction/i, /non-circumvention/i, /Supplier Agreement/i]
    .forEach(re => assert(!re.test(terms), String(re)));
  assert(terms.includes('Stage 2 costs £150 a month, excluding VAT.'));
  assert(terms.includes('Project Check is independent. Our findings do not depend on which supplier you choose.'));
  assert(terms.includes('Any contract for the building itself is between you and the supplier.'));
  assert(/DRAFT/.test(terms) && terms.includes('[COMPANY LEGAL NAME]') && terms.includes('[EFFECTIVE DATE]'));
  // Numbering stays in order with no gaps, and clause references still point at a clause that exists.
  const numbers = [...ctx.app.innerHTML.matchAll(/<h2>(\d+)\. /g)].map(m => Number(m[1]));
  assert.deepStrictEqual(numbers, numbers.map((_, i) => i + 1));
  const sources = [...ctx.app.innerHTML.matchAll(/<p>(\d+)\.\d+ /g)].map(m => Number(m[1]));
  assert(sources.every(n => n >= 1 && n <= numbers.length));
  ctx.privacyPage();
  const privacy = ctx.app.innerHTML.replace(/<[^>]+>/g, ' ');
  [/prototype/i, /review build/i, /pre-launch compliance programme/i, /final legal approval/i, /Cyber Essentials/i, /recorded internally/i, /supplier introduction/i, /Pre-launch compliance status/i]
    .forEach(re => assert(!re.test(privacy), String(re)));
  assert(/DRAFT/.test(privacy) && privacy.includes('[PROJECT CHECK LEGAL ENTITY / TRADING NAME]') && privacy.includes('supplier quotation'));
});

test('Group B: evidence ledger is for admin accounts only; contact shows no "not switched on" text', () => {
  const ctx = loadApp();
  const p = reportProject(ctx);
  ctx.run("state.user.isCeo=false");
  ctx.location.hash = `#evidenceLedger/${ID}`; ctx.render();
  assert(ctx.app.innerHTML.includes('Page not found') && !/Evidence ledger|Stage 3 Impact Register/.test(ctx.app.innerHTML));
  ctx.checkPlanningPortalSource(ID);
  assert(!/Evidence ledger/.test(ctx.app.innerHTML));
  assert(!/evidenceLedger/.test(read('vercel.json')));
  const src = read('app.js');
  assert(!/Enquiries are not switched on yet/.test(src) && !/test platform/i.test(src.replace(/\/\/.*$/gm, '')));
});

// ---- Fix pass 3, group C (12 Dec 2026): home, SEO and pricing ----------------------------------------------------------
function seoContext() {
  const ctx = loadApp(), tags = {};
  const keyOf = t => t.id ? '#' + t.id : t.name ? `meta[name="${t.name}"]` : `meta[property="${t.property}"]`;
  const plain = ctx.document.querySelector;
  ctx.document.querySelector = s => (s === '#app' ? ctx.app : /^meta\[|^#faqJsonLd|^link\[rel/.test(s) ? (tags[s] || null) : plain(s));
  const plainCreate = ctx.document.createElement;
  ctx.document.createElement = tagName => Object.assign(plainCreate(tagName), { tagName, setAttribute(k, v) { this[k] = v; }, remove() { delete tags[keyOf(this)]; } });
  ctx.document.head.appendChild = t => { tags[keyOf(t)] = t; };
  ctx.tags = tags;
  return ctx;
}
test('Group C: per-route title and description; only home and pricing indexed; contact noindex', () => {
  const ctx = seoContext();
  const src = read('app.js');
  const routes = [...src.slice(src.indexOf('const ROUTE_META={'), src.indexOf('const NOT_FOUND_META')).matchAll(/^(\w+):\['/gm)].map(m => m[1]);
  assert(routes.length >= 25, 'one entry per client route: ' + routes.length);
  const seen = new Set();
  for (const r of routes) {
    ctx.location.hash = '#' + r; ctx.render();
    const title = ctx.document.title, desc = ctx.tags['meta[name="description"]'].content;
    assert(/ \| Project Check$/.test(title) && desc.length > 40, r);
    assert.strictEqual(ctx.tags['meta[property="og:title"]'].content, title, 'og:title matches ' + r);
    assert(!seen.has(desc), 'distinct description ' + r); seen.add(desc);
    const robots = ctx.tags['meta[name="robots"]'];
    if (['home', 'pricing'].includes(r)) assert(!robots, r + ' is indexed'); else assert(robots && /noindex/.test(robots.content), r + ' is noindex');
  }
  ctx.location.hash = '#pricing'; ctx.render();
  assert.strictEqual(ctx.document.title, 'Pricing: free check and monthly plan | Project Check');
  assert(!/no fees/i.test(ctx.tags['meta[name="description"]'].content));
  ctx.location.hash = '#nowhere'; ctx.render();
  assert(/^Page not found/.test(ctx.document.title) && /noindex/.test(ctx.tags['meta[name="robots"]'].content));
});

test('Group C: FAQPage JSON-LD on home only, six questions, 30% answer word for word', () => {
  const ctx = seoContext();
  ctx.location.hash = '#home'; ctx.render();
  const ld = JSON.parse(ctx.tags['#faqJsonLd'].textContent);
  assert.strictEqual(ld['@type'], 'FAQPage'); assert.strictEqual(ld.mainEntity.length, 6);
  assert.strictEqual(ld.mainEntity[2].acceptedAnswer.text, 'In our experience, these can add up to 30% to the combined cost of the building and its base, and hold a project up for six months.');
  assert(!/consultation|no fees/i.test(JSON.stringify(ld)));
  ctx.location.hash = '#pricing'; ctx.render();
  assert(!ctx.tags['#faqJsonLd'], 'removed off the home page');
  const index = read('index.html');
  const staticLd = JSON.parse(index.match(/id="faqJsonLd">(.*?)<\/script>/)[1]);
  assert.deepStrictEqual(staticLd, ld);
  assert(index.includes('<meta property="og:title" content="Prefabricated and industrial building risks | Project Check">'));
});

// ---- Fix pass 3b, group D (12 Dec 2026): Stage 2 content, plain-word sources, prefill ---------------------------------------
test('Group D: stage2-content.js is linked before app.js; the text carries no fee, price or name', () => {
  const html = read('index.html');
  assert(html.indexOf('stage2-content.js?v=') > 0 && html.indexOf('stage2-content.js?v=') < html.indexOf('app.js?v='));
  const ctx = loadApp();
  const everything = JSON.stringify(ctx.run('[S2C_SOLUTIONS,S2C_CDM_GB,S2C_CDM_NI,S2C_CDM_TODO,S2C_WIND_SNOW,S2C_UPLOAD_PROMPTS,S2C_UPLOAD_NOTE]'));
  [/£/, /\bfees?\b/i, /Stuart/, /first-time/i, /permitted development/i, /RAMS/].forEach(re => assert(!re.test(everything), String(re)));
  assert(!/\d\s?(m\/s)/.test(everything));
  assert(!/Clear height/i.test(read('app.js') + read('stage2-content.js')), 'Eaves height everywhere');
});

test('Group D: every client-visible ADB / ADH reference has a plain-word label, shown in Stage 2 only', () => {
  RULES.rules.filter(r => /^(ADB|Approved Document H)/.test(r.regsRef || '')).forEach(r => assert(r.clientSourceLabel && /Approved Document [BH]\)$/.test(r.clientSourceLabel), r.id));
  const ctx = loadApp();
  const p = reportProject(ctx);
  const labels = RULES.rules.map(r => r.clientSourceLabel).filter(Boolean);
  ctx.location.hash = `#stage1Summary/${ID}`; ctx.render();
  labels.forEach(l => assert(!ctx.app.innerHTML.includes(l), 'Stage 1 report: ' + l));
  ctx.location.hash = `#stage2Summary/${ID}`; ctx.render();
  assert(ctx.app.innerHTML.includes('Source: Fire spread to neighbouring buildings (Approved Document B) (England)'));
  assert(!/ADB Vol|Section 13\b(?!\))/.test(ctx.app.innerHTML.replace('Section 13 (Table 13.1', '')), 'no raw ADB reference');
  ctx.run(`getP('${ID}')`).backgroundChecks = { buildingRegs: {}, regsChecker: { nation: 'Wales', pdApproved: true, results: [{ ruleId: 'B_BOUNDARY', result: 'potential problem', stage1Problem: 'A fire-rated wall may be needed on elevation A', stage1WhyItMatters: 'x' }] } };
  ctx.location.hash = `#stage2Summary/${ID}`; ctx.render();
  assert(!ctx.app.innerHTML.includes('Source: Fire spread to neighbouring buildings'), 'no source invented for Wales');
  assert(ctx.app.innerHTML.includes('Confirm them with Building Control.'));
});

test('Group D: solution text per risk on the Stage 2 summary; Planning - Need info; nations not invented', () => {
  const ctx = loadApp();
  const p = reportProject(ctx);
  p.stage2 = { planning: 'Approved', planningPermissionType: 'Temporary', siteTrades: ['Groundworks/civils', 'Electrician'] };
  ctx.location.hash = `#stage2Summary/${ID}`; ctx.render();
  const html = ctx.app.innerHTML;
  ['What to do about each risk', 'Fire spread to the boundary', 'get the distance from each wall to the boundary'.replace('get', 'Get'),
    'Energy and insulation rules', 'Building Control route', 'Your decision notice', 'Temporary or full permission',
    'Time to start, unless your notice says otherwise (the notice wins)', '3 years from the decision.',
    'More than one contractor means you need a principal designer', 'Share the services drawings.',
    'Waiting for supplier calculations', 'Upload supplier calculations', 'Calculated to BS EN 1991-1-3 and 1991-1-4 with UK National Annexes. Final design loads confirmed by the building supplier.'
  ].forEach(text => assert(html.includes(text.replace(/'/g, '&#039;')) || html.includes(text), text));
  assert(html.includes('PDFs with selectable text can be read.'));
  const sol = ctx.run('S2C_SOLUTIONS');
  const lines = Array.from(ctx.s2cSolutionLines(sol.fireBoundary, 'Scotland'));
  assert(lines.some(l => l.text === 'We have not yet confirmed this for Scotland.'), 'unknown nation stays unknown');
  assert(Array.from(ctx.s2cSolutionLines(sol.decisionNotice, '')).some(l => /^Scotland: 3 years, and you must tell the council/.test(l.text)), 'no nation: every confirmed nation listed');
  assert(!/permitted development/i.test(html));
  // Northern Ireland: CDM (NI) 2016 and HSENI only.
  p.postcode = 'BT1 1AA';
  ctx.location.hash = `#stage2Summary/${ID}`; ctx.render();
  assert(ctx.app.innerHTML.includes('Your health and safety duties (CDM (NI) 2016)') && !ctx.app.innerHTML.includes('form F10'));
});

test('Group D: Stage 2 prefill from Stage 1 answers', () => {
  const ctx = loadApp();
  const p = reportProject(ctx);
  p.facts.alreadyHave = ['buildingControl', 'buildingQuote'];
  p.facts.base = 'Soil / grass'; p.facts.services = 'No'; p.facts.peopleOver60 = 'Yes'; p.stage2 = {};
  assert.strictEqual(ctx.stage2Value(p, 'buildingControl'), 'Approved / accepted stage reached');
  assert.strictEqual(ctx.stage2Value(p, 'supplierQuotes'), 'Yes — one');
  assert.strictEqual(ctx.stage2Value(p, 'slabThickness'), 'Not applicable');
  assert.strictEqual(ctx.stage2Value(p, 'reinforcement'), 'Not applicable');
  assert.strictEqual(ctx.stage2Value(p, 'regsStored'), 'Flammable liquids, gases or spirits');
  const keys = Array.from(ctx.stage2QuestionsFor(p)).map(q => q[0]);
  assert(!keys.includes('serviceInfo') && !keys.includes('regsStored'));
  assert(Array.from(ctx.run('stage2Questions')).find(q => q[0] === 'regsServices')[1] === 'Will there be offices, toilets or a canteen inside?');
  p.facts.services = 'Not sure';
  assert(Array.from(ctx.stage2QuestionsFor(p)).map(q => q[0]).includes('serviceInfo'));
  assert(ctx.stage2FromStage1Note(p, ['buildingControl']).includes('From Stage 1'));
  // Occupancy: asked, with the Stage 1 answer beside it; "Not matching" when they disagree.
  assert(ctx.stage2FromStage1Note(p, ['occupancy']).includes('In Stage 1 you said:') && !ctx.stage2FromStage1Note(p, ['occupancy']).includes('Not matching'));
  p.stage2.occupancy = '20';
  assert(ctx.stage2FromStage1Note(p, ['occupancy']).includes('Not matching'));
  // A different base is not defaulted.
  p.facts.base = 'Concrete slab'; p.stage2 = {};
  assert.strictEqual(ctx.stage2Value(p, 'slabThickness'), '');
  // Stage 2 upload prompt per question.
  assert(ctx.run('S2C_UPLOAD_PROMPTS').topo.startsWith('Upload a topographical'));
});

// ---- Fix pass 3b, group E (12 Dec 2026): Stage 2 report page and PDF ---------------------------------------------------------
function stage2ReportProject(ctx) {
  const p = reportProject(ctx);
  p.stage2 = { planning: 'Approved', planningPermissionType: 'Temporary', slabThickness: 'No', siteTrades: ['Groundworks/civils'], occupancy: '12' };
  p.stage2Complete = true; p.risks2 = ['Example answer-based risk.']; p.actions2 = [];
  p.evidence.push({ name: 'decision-notice.pdf', stage: 'Stage 2', uploadFor: 'planningDecisionNotice' }, { name: 'supplier-calcs.pdf', stage: 'Stage 2', uploadFor: 'windSnowFigures' }, { name: 'misc-photo.jpg', stage: 'Stage 2' });
  return p;
}
test('Group E: Stage 2 report page lists each risk with solution text, answers and uploaded document names', () => {
  const ctx = loadApp();
  stage2ReportProject(ctx);
  ctx.location.hash = `#stage2Report/${ID}`; ctx.render();
  const html = ctx.app.innerHTML;
  ['Project Check — Stage 2 Report', 'Fire spread to the boundary', 'Walls close to the site boundary can let fire spread', 'Your Stage 2 answers', 'Your decision notice',
    'decision-notice.pdf', 'supplier-calcs.pdf', 'misc-photo.jpg', 'Other documents you uploaded', 'Wind and snow loads', 'Your health and safety duties (CDM 2015 (HSE))', 'Guidance only, not professional advice.',
    'Download Stage 2 PDF'].forEach(text => assert(html.includes(text), text));
  assert(/What is the planning position\? Approved/.test(html), 'client answer shown');
  const team = html.indexOf('Your project team, in order');
  const order = ['Planning consultant:', 'Structural engineer', 'Building inspector (Building Control):', 'Civils contractor:', 'Building supplier:'].map(t => html.indexOf(t, team));
  assert(order.every(i => i > 0) && order.every((i, n) => n === 0 || i > order[n - 1]), 'team order');
  assert(html.indexOf('Alongside') > team, 'CDM alongside the team');
  [/£/, /\bfees?\b/i, /Stuart/, /first-time/i, /permitted development/i, /RAMS/, /Customer:/].forEach(re => assert(!re.test(html), String(re)));
});
test('Group E: Stage 2 report route is gated by Stage 1, linked from the end of Stage 2, and not indexed', () => {
  const ctx = loadApp();
  const p = stage2ReportProject(ctx);
  ctx.location.hash = `#stage2Summary/${ID}`; ctx.render();
  const html = ctx.app.innerHTML;
  assert(html.includes(`route('stage2Report','${ID}')`) && html.includes('Open your Stage 2 report'));
  p.stage1Complete = false;
  ctx.location.hash = `#stage2Report/${ID}`; ctx.render();
  assert(!ctx.app.innerHTML.includes('Project Check — Stage 2 Report'), 'blocked until Stage 1 is complete');
  assert(/stage2Report/.test(read('vercel.json')));
  p.stage1Complete = true;
  ctx.location.hash = `#stage2Report/${ID}`; ctx.render();
  assert(ctx.app.innerHTML.includes('Stage 2 Report'));
});
test('Group E: Stage 2 PDF prints the same lines as the report page', async () => {
  const ctx = loadApp();
  stage2ReportProject(ctx);
  const lines = [];
  ctx.jspdf = { jsPDF: function () { return { setDrawColor() {}, setLineWidth() {}, rect() {}, addImage() {}, setFont() {}, setFontSize() {}, splitTextToSize: t => [t], text: l => lines.push(...l), line() {}, addPage() {}, save(name) { lines.push('FILE ' + name); } }; } };
  ctx.run('PC_LOGO_DATA_URL=null;PC_BUILDING_REPORT_DATA_URL=null;');
  await ctx.downloadReport(ID, 's2');
  const body = lines.join('\n');
  ['Stage 2 Deeper Project Check', 'FIRE SPREAD TO THE BOUNDARY', 'YOUR DECISION NOTICE', '• decision-notice.pdf', '• supplier-calcs.pdf', '• misc-photo.jpg', 'WIND AND SNOW LOADS',
    'YOUR PROJECT TEAM, IN ORDER', 'Guidance only, not professional advice.', 'FILE Project-Check-Example-project-Stage-2.pdf'].forEach(text => assert(body.includes(text), text));
  [/£/, /\bfees?\b/i, /Stuart/, /Customer:/, /Example User/].forEach(re => assert(!re.test(body), String(re)));
  // Not allowed before Stage 1 is complete.
  ctx.run('getP("' + ID + '")').stage1Complete = false;
  const before = lines.length;
  await ctx.downloadReport(ID, 's2');
  assert.strictEqual(lines.length, before);
});

// ---- Live fixes 14 Dec 2026 ----
test('Live fix: phone drawing stacks in one column, wide drawing and PDF path unchanged', () => {
  const ctx = loadApp();
  const p = baseProject();
  p.geometry = ctx.buildGeometry(p);
  const wide = ctx.buildingDrawingSVG(p, { stage1: true });
  const narrow = ctx.buildingDrawingSVG(p, { stage1: true, narrow: true });
  assert(/viewBox="0 0 900 480"/.test(wide) && !/data-narrow/.test(wide), 'wide drawing unchanged');
  const box = narrow.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert(box && Number(box[1]) < 400 && Number(box[2]) > Number(box[1]), 'narrow drawing is a tall single column');
  assert(/data-narrow="1"/.test(narrow) && /PRELIMINARY PROJECT CHECK DRAWING/.test(narrow), 'narrow drawing has banner');
  // The screen helper falls back to the wide drawing when the screen is not narrow (matchMedia stub says it is not).
  assert.strictEqual(ctx.buildingDrawingForScreen(p, { stage1: true }), wide);
  assert(!/buildingDrawingForScreen/.test(read('app.js').split('async function downloadReport')[1] || ''), 'PDF path does not use the screen helper');
  assert(/\.svg-wrap svg\[data-narrow\]\{min-width:0/.test(read('styles.css')), 'narrow svg not forced to 640px');
  assert(/app\.js\?v=audit-20261217a/.test(read('index.html')) && /drawing\.js\?v=audit-20261217a/.test(read('index.html')));
});

test('Live fix: phone drawing captions clear the next panel/title block and labels are phone-sized', () => {
  const ctx = loadApp();
  const p = baseProject();
  p.geometry = ctx.buildGeometry(p);
  const narrow = ctx.buildingDrawingSVG(p, { stage1: true, narrow: true });
  const wide = ctx.buildingDrawingSVG(p, { stage1: true });
  const tb = narrow.match(/<rect x="8" y="([\d.]+)" width="254"/);
  assert(tb, 'title block found');
  const caps = [...narrow.matchAll(/<text x="[\d.]+" y="([\d.]+)" font-size="([\d.]+)" text-anchor="middle" fill="[^"]+"( font-weight="700")?>(PLAN|ELEVATION [A-D][^<]*|[^<]*(?:Rotation|Facing)[^<]*)</g)];
  assert(caps.length >= 10, 'plan + 4 elevations each have title and sub caption');
  const top = Number(tb[1]);
  caps.forEach(c => assert(Number(c[1]) + 4 < top || Number(c[1]) < top - 4, 'caption above title block'));
  const lastCap = Math.max(...caps.map(c => Number(c[1])));
  assert(lastCap + 4 <= top, 'last caption (elevation D) ends above the title block, got ' + lastCap + ' vs ' + top);
  caps.forEach(c => assert(Number(c[2]) >= 8.5, 'caption font >= 8.5 viewBox units'));
  [...narrow.matchAll(/data-report-opening[^>]*><[\s\S]*?<text [^>]*font-size="([\d.]+)"/g)].forEach(m => assert(Number(m[1]) >= 9, 'opening label font >= 9'));
  assert(/viewBox="0 0 900 480"/.test(wide) && !/font-size="9" text-anchor="start"/.test(wide), 'wide unchanged');
});

test('Live fix: Building Design opening finder counts the indicative fire exits that are drawn', () => {
  const ctx = loadApp();
  ctx.run('activeBuildingDesign={geometry:{doors:[],skylights:[],solarArrays:[]},selectedDoorId:null}');
  ctx.run('buildingDesignAutoFireDoors=function(){return [{id:"fe2",ref:"FE2",type:"fireExit",wall:"right"}]}');
  const html = ctx.run('buildingDesignFindOpeningMarkup()');
  assert(!/No openings yet|disabled/.test(html) && /Choose from 1 item/.test(html) && /value="fe2"/.test(html), html);
  ctx.run('buildingDesignAutoFireDoors=function(){return []}');
  assert(/No openings yet/.test(ctx.run('buildingDesignFindOpeningMarkup()')));
});

test('Live fix: refresh waits for the stored session before any protected route is decided', () => {
  const ctx = loadApp();
  assert.strictEqual(ctx.routeWaitsForSession('dashboard', true), true);
  assert.strictEqual(ctx.routeWaitsForSession('stage2', true), true);
  assert.strictEqual(ctx.routeWaitsForSession('home', true), false);
  assert.strictEqual(ctx.routeWaitsForSession('signin', true), false);
  assert.strictEqual(ctx.routeWaitsForSession('dashboard', false), false);
  const src = read('app.js');
  assert(/if\(routeWaitsForSession\(r,sessionRestoring\)\)\{app\.replaceChildren\(\);return\}/.test(src), 'render gate');
  // Batch 1: the sign-in/create pages already on screen are not drawn again (that swallowed the first click on Sign in); every other route is.
  assert(/finally\{\s*sessionRestoring=false;syncAuth\(\);[\s\S]*?\n\s*render\(\);\s*\}\s*\}/.test(src), 'render after restore, success or not');
  assert(/persistSession:true,autoRefreshToken:true/.test(read('platform.js')));
});

test('Live fix: phone title block rows, key/detail text size, plan door labels clear of symbols', () => {
  const ctx = loadApp();
  const p = baseProject();
  p.geometry = ctx.buildGeometry(p);
  const narrow = ctx.buildingDrawingSVG(p, { stage1: true, narrow: true });
  const H = Number(narrow.match(/viewBox="0 0 270 (\d+)"/)[1]);
  const tb = narrow.match(/<rect x="8" y="([\d.]+)" width="254" height="(\d+)"/);
  assert(tb && Number(tb[2]) >= 170, 'narrow title block is taller');
  const leg = narrow.match(/data-report-legend[\s\S]*?<\/g>/)[0];
  [...leg.matchAll(/<text [^>]*font-size="([\d.]+)"/g)].forEach(m => assert(Number(m[1]) >= 8.5, 'key text >= 8.5 units'));
  const tbTop = Number(tb[1]), keyYs = [...leg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map(m => Number(m[1]));
  assert(Math.max(...keyYs) < tbTop + Number(tb[2]), 'key inside title block');
  assert(H > tbTop + Number(tb[2]), 'svg height covers title block and notes');
  const wide = ctx.buildingDrawingSVG(p, { stage1: true });
  assert(/font-size="5.5"/.test(wide), 'wide key unchanged');
});

test('drawing title-block date is UK DD/MM/YYYY', () => {
  const ctx = loadApp();
  const p = baseProject();
  p.geometry = ctx.buildGeometry(p);
  const uk = /Date: \d{2}\/\d{2}\/\d{4}</;
  assert(uk.test(ctx.buildingDrawingSVG(p, { stage1: true, narrow: true })), 'narrow date DD/MM/YYYY');
  assert(uk.test(ctx.buildingDrawingSVG(p, { stage1: true })), 'wide date DD/MM/YYYY');
});

// 29 Dec 2026: indicative fire exits are drawn on the Building Design plan and elevations once the design is confirmed.
function confirmedDesign(ctx, facts = {}) {
  const p = baseProject({ facts: Object.assign(baseProject().facts, facts) });
  p.geometry = ctx.buildGeometry(p);
  ctx.setProjects([p]);
  // Confirm as the page does: geometry from the source facts, fingerprint of that geometry.
  p.geometry = ctx.run('buildingDesignSourceGeometry(state.projects[0]).geometry');
  p.buildingDesign = { status: 'confirmed', sourceFingerprint: ctx.run('buildingDesignFingerprint(state.projects[0],state.projects[0].geometry)') };
  ctx.run(`activeBuildingDesign={projectId:${JSON.stringify(ID)},locked:true,editingConfirmed:false,view:'plan',zoom:1,geometry:state.projects[0].geometry,selectedDoorId:null,rotation:0}`);
  return p;
}
test('29 Dec: confirmed industrial design shows indicative fire exits on Building Design (plan and elevations), even before Stage 1 is complete', () => {
  const ctx = loadApp();
  const p = confirmedDesign(ctx);
  assert.strictEqual(p.stage1Complete, false);
  const doors = ctx.run('buildingDesignAutoFireDoors()');
  assert(doors.length > 0 && doors.every(d => d.type === 'fireExit'), 'fire exits returned');
  assert(/bd-auto-fire-door/.test(ctx.run('buildingDesignPlanSvg()')) && /Fire exit \(indicative\)/.test(ctx.run('buildingDesignPlanSvg()')), 'plan');
  const all = ['a', 'b', 'c', 'd'].map(v => { ctx.run(`activeBuildingDesign.view='${v}'`); return ctx.run('buildingDesignElevationSvg()'); }).join('');
  assert(/bd-auto-fire-door/.test(all) && /bd-fire-pushbar/.test(all), 'elevations');
  assert.strictEqual(JSON.stringify(p.geometry.doors.filter(d => d.type === 'fireExit' || /fire/i.test(d.id || ''))), '[]', 'never in geometry.doors');
  assert(/PC_FIRE_EXIT_NOTE/.test(read('building-layout.js')) && /id="buildingDesignFireNote"/.test(read('building-layout.js')), 'note element wired');
});
test('29 Dec: no Building Design fire exits before confirmation, after Edit Building Design, or for open canopies', () => {
  const ctx = loadApp();
  const p = confirmedDesign(ctx);
  const confirmed = p.buildingDesign;
  p.buildingDesign = { status: 'draft' };
  assert.strictEqual(ctx.run('buildingDesignAutoFireDoors()').length, 0, 'before confirmation');
  p.buildingDesign = confirmed;
  ctx.run('activeBuildingDesign.editingConfirmed=true');
  assert.strictEqual(ctx.run('buildingDesignAutoFireDoors()').length, 0, 'after Edit Building Design');
  ctx.run('activeBuildingDesign.editingConfirmed=false;activeBuildingDesign.locked=false');
  assert.strictEqual(ctx.run('buildingDesignAutoFireDoors()').length, 0, 'unlocked');
  const ctx2 = loadApp();
  confirmedDesign(ctx2, { buildingUse: 'Sports hall', buildingType: 'Service-yard canopy' });
  assert.strictEqual(ctx2.run('buildingDesignAutoFireDoors()').length, 0, 'open canopy');
  assert(!/bd-auto-fire-door/.test(ctx2.run('buildingDesignPlanSvg()')));
  const ctx3 = loadApp();
  confirmedDesign(ctx3, { buildingUse: 'Sports hall' });
  assert(ctx3.run('buildingDesignAutoFireDoors()').length > 0, 'enclosed sports building');
  assert(/bd-auto-fire-door/.test(ctx3.run('buildingDesignPlanSvg()')));
});
test('29 Dec: Stage 1 report drawing carries the same indicative fire exits as Building Design (superseding commit 1a63aa1)', () => {
  const ctx = loadApp();
  const p = confirmedDesign(ctx);
  const onPage = ctx.run('buildingDesignAutoFireDoors()');
  const drawn = ctx.pcDrawingFireExits(p, { stage1: true });
  assert(drawn.length > 0);
  assert.strictEqual(JSON.stringify(drawn.map(d => [d.ref, d.wall, d.offset])), JSON.stringify(onPage.map(d => [d.ref, d.wall, d.offset])));
});

test('Your project: other pages render new answers on every branch', () => {
  const cases = [
    ['Less than 1 year', { buildingDuration: 'Less than 1 year', base: 'Existing lorry park', planningTimeLimit: 'set-period' }],
    ['More than 1 year', { buildingDuration: 'More than 1 year', base: 'Concrete slab', planningTimeLimit: 'Not sure' }],
    ['Permanently', { buildingDuration: 'Permanently', base: 'New structural base', heatingLevel: 'temperature-controlled', requiredTemperatureC: '-5', mezzanine: 'Yes', mezzanineUse: 'Storage' }],
    ['Permanently', { buildingDuration: 'Permanently', base: 'Existing lorry park', heatingLevel: 'not-heated', mezzanine: 'No' }],
    ['Not sure', { buildingDuration: 'Not sure', durationPath: 'unsure', base: 'Existing building / structure', heatingLevel: 'not-heated', mezzanine: 'Not sure' }]
  ];
  for (const [, first] of cases) {
    const ctx = loadApp();
    const p = reportProject(ctx);
    ctx.yourProjectApply(p, { ...first, adjacentExisting: 'Yes', adjacentConnection: first.buildingDuration === 'Permanently' ? 'tunnel' : 'direct', services: 'Yes', hazardous: 'No', siteInUseDuringBuild: 'No' });
    assert.strictEqual(ctx.yourProjectMissing(p).length, 0);
    const checks = {
      report: () => ctx.stage1ReportMarkup(p),
      lines: () => ctx.stage1ReportLines(p),
      quotes: () => ctx.budgetQuoteDetails(p),
      summary: () => ctx.stage1Summary(ID),
      overview: () => ctx.stage1Workspace(ID),
      answers: () => ctx.yourProjectAnswerRows(p),
      progress: () => ctx.stage1Progress(p),
      layout: () => ctx.siteLayout(ID),
      design: () => ctx.buildingLayout(ID),
      stage2: () => ctx.stage2Summary(ID)
    };
    for (const [name, fn] of Object.entries(checks)) assert.doesNotThrow(fn, name + ': ' + first.buildingDuration);
    assert.deepStrictEqual(Array.from(p.facts.alreadyHave), Array.from(answered().alreadyHave));
  }
});
