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
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'app.js']) {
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
function answered(facts = {}) {
  return Object.assign({ buildingDuration: 'Permanent', hazardous: 'No', peopleOver60: 'No', heated: 'No', mezzanine: 'No', adjacentExistingBuilding: 'No — stands clear of other buildings', base: 'Concrete slab', services: 'No', siteInUseDuringBuild: 'No', alreadyHave: ['none'] }, facts);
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

test('Your project page: items 3-12 in plain English, upload prompts, no removed questions', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  const html = ctx.yourProjectMarkup(p);
  ['How long do you need the building?', 'Will anything flammable or hazardous be stored or used inside?', 'Will more than 60 people be inside at the busiest time?',
    'Will the building be heated?', 'Is a mezzanine or upper floor planned?', 'Will it link to, or sit close to, an existing building?', 'What is on the area now?',
    'Are there any underground services or overhead power lines near where the building will go?', 'Will your business keep working on site during the build?',
    'What do you already have?', 'Planning decision', 'Building Control approval', 'None yet', 'Site photos', 'Service drawings'].forEach(text => assert(html.includes(text), text));
  ['28 days or less', 'Up to 1 year', 'Permanent'].forEach(text => assert(html.includes(text), text));
  [/temperature/i, /°C/, /existing surface if it proves suitable/i, /drawings, surveys/i, /Who is the building for/i, /agricultur/i, /first-time buyer/i].forEach(re => assert(!re.test(html), String(re)));
  // Upload prompts follow the ticked items.
  const panel = ctx.yourProjectUploadPanel(p, ['planningDecision', 'civils']);
  assert(panel.includes('Your planning decision') && panel.includes('Your civils quote or drawings') && !panel.includes('Your Building Control approval'));
  assert(/Uploads \(0\/2\)/.test(panel), 'existing per-stage upload limit');
});

test('Your project page: follow-ups only after Yes, and the answers are required', () => {
  const ctx = loadApp();
  const p = baseProject(); ctx.setProjects([p]);
  let html = ctx.yourProjectMarkup(p);
  assert(/id="yp_mezzanineUse_wrap" hidden/.test(html));
  assert(/id="yp_adjacentKind_wrap" hidden/.test(html));
  assert.strictEqual(ctx.yourProjectMissing(p).length, 10);
  ctx.yourProjectApply(p, { buildingDuration: 'Permanent', hazardous: 'No', peopleOver60: 'No', heated: 'Yes', mezzanine: 'Yes', mezzanineUse: 'Storage', adjacentExisting: 'Yes', adjacentKind: '', base: 'Tarmac / asphalt', services: 'Not sure', siteInUseDuringBuild: 'No', alreadyHave: ['none'] });
  assert.deepStrictEqual(Array.from(ctx.yourProjectMissing(p)), ['Does it link to it, or sit close to it?']);
  html = ctx.yourProjectMarkup(p);
  assert(!/id="yp_mezzanineUse_wrap" hidden/.test(html) && /value="Storage"/.test(html));
  assert(!/id="yp_adjacentKind_wrap" hidden/.test(html));
  ctx.yourProjectApply(p, { adjacentExisting: 'Yes', adjacentKind: 'Yes — links or joins to an existing building' });
  assert.strictEqual(ctx.yourProjectMissing(p).length, 0);
  // Existing fact keys reused.
  assert.strictEqual(p.facts.heated, 'Yes');
  assert.strictEqual(p.facts.base, 'Tarmac / asphalt');
  assert.strictEqual(p.facts.adjacentExistingBuilding, 'Yes — links or joins to an existing building');
  assert.strictEqual(p.facts.mezzanine, 'Yes');
  ctx.yourProjectApply(p, { mezzanine: 'No' });
  assert.strictEqual(p.facts.mezzanineUse, undefined);
});

test('Your project: old saved values load; heated drives the old temperature fact; checker reads the answers', () => {
  const ctx = loadApp();
  const p = baseProject(); p.facts.base = 'Tarmac or asphalt'; p.facts.temperatureCondition = 'Ambient storage — unheated'; p.facts.heated = 'No'; p.facts.adjacentExistingBuilding = 'Yes — sits close to an existing building (within about 1 m)';
  ctx.setProjects([p]);
  const html = ctx.yourProjectMarkup(p);
  assert(/<option value="Tarmac \/ asphalt" selected>/.test(html));
  assert(/<option value="Yes — sits close to an existing building \(within about 1 m\)" selected>/.test(html));
  ctx.yourProjectApply(p, { heated: 'Yes' });
  assert.strictEqual(p.facts.temperatureCondition, 'Ambient working temperature — heated');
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
    assert.strictEqual(ctx.run('siteLayoutGateMessage'), 'Draw your site boundary on the map to continue.');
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
  assert.strictEqual(status, 'Draw your site boundary on the map to continue.');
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
  assert(/Eaves height/.test(html) && /Calculated ridge height/.test(html) && /What is on the area now\?/.test(html));
  [/example-plan\.pdf/, /EXTRACTED/, /Evidence needing confirmation/, /Documents and evidence/, /page 2/, />22</, /3\.7/, /0\.6/, /Site boundaries/, /Boundary 1/].forEach(re => assert(!re.test(html), String(re)));
  const matches = html.match(/Not matching – we will go through this in Stage 2\./g) || [];
  assert.strictEqual(matches.length, 1, 'one line for the one area (Building size)');
  assert(/<strong>Building size<\/strong>/.test(html));
  assert(/Open Stage 1 Free Report/.test(html) && /Back to Building Design/.test(html));
});

test('Stage 1 report page: risk names grouped, no figures, sources or explanations, DECIDE block', () => {
  const ctx = loadApp();
  reportProject(ctx);
  ctx.stage1Summary(ID);
  const html = stripSvg(ctx.app.innerHTML);
  GROUPS.forEach(title => assert(html.includes(`<h3>${title}</h3>`), title));
  assert.strictEqual((html.match(/Potential design fault: fire regulations/g) || []).length, 1);
  assert(html.includes('Planning probably needed'));
  assert(html.includes('Energy rules (Part L) – Get professional support'));
  assert(html.includes('Flammable or hazardous materials inside'));
  assert(html.includes('Your duties as the client (CDM 2015)'));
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
  assert.strictEqual((body.match(/Potential design fault: fire regulations/g) || []).length, 1);
  assert(body.includes('Planning probably needed'));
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
  assert(html.includes('3.7 m (from your site map)') && html.includes('Boundary 1') && html.includes('Road'));
  assert(html.includes('example-plan.pdf') && html.includes('EXTRACTED') && html.includes('22 x 31'));
  assert(html.includes("within the 5 m limit"), "PD: " + (html.match(/stage1-pd-[^<]*/) || [""])[0]);
  const team = ['Planning consultant', 'Structural engineer', 'Building inspector (Building Control)', 'Civils contractor', 'Building supplier'].map(t => html.indexOf(t));
  assert(team.every(i => i > 0) && team.every((i, n) => n === 0 || i > team[n - 1]), 'team in order');
  assert(html.includes('Get Building Control approval before you order the building.'));
  assert(html.includes('Project Check can introduce you to'));
  assert(html.includes('CDM 2015') && html.includes('Your business keeps working during the build'));
  assert(/route\('quotes'/.test(html) && /Supplier quotations/.test(html));
  [/£/, /\bfee/i, /lead/i, /first-time buyer/i, /crane cost/i].forEach(re => assert(!re.test(html.replace(/lead time/gi, '')), String(re)));
});

test('Stage 2 questions: moved Building Design inputs, existing building only after a Yes', () => {
  const ctx = loadApp();
  const p = reportProject(ctx);
  let keys = Array.from(ctx.stage2QuestionsFor(p)).map(q => q[0]);
  assert(keys.includes('regsStored') && keys.includes('regsServices') && keys.includes('beneathSurface'));
  assert(!keys.includes('regsExistingArea') && !keys.includes('regsExistingHeight'));
  p.facts.adjacentExistingBuilding = 'Yes — sits close to an existing building (within about 1 m)';
  keys = Array.from(ctx.stage2QuestionsFor(p)).map(q => q[0]);
  assert(keys.includes('regsExistingArea') && keys.includes('regsExistingHeight'));
  assert.strictEqual(ctx.stage2Value(p, 'hazardous'), 'Yes', 'Stage 1 answer pre-fills Stage 2');
  p.facts.regsStored = 'flammable';
  assert.strictEqual(ctx.stage2Value(p, 'regsStored'), 'Flammable liquids, gases or spirits');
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
    [...detail, /28-day limit/, /in Stage 2/].forEach(re => assert(!re.test(html), `${r}: ${re}`));
  }
  const src = read('site-layout.js') + read('building-layout.js');
  assert(!/stage1SteelEnvelopeMarkup|stage1SteelSiteMarkup/.test(src), 'not on Site Layout or Building Design');
  const guidance = ctx.stage2GuidanceMarkup(p);
  assert(guidance.includes('Building envelope context') && guidance.includes('Stage 1 site observations'), 'shown in Stage 2 guidance');
  assert(guidance.indexOf('Building envelope context') > guidance.indexOf('What your risks mean'));
});
