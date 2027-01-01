// Stage 1 progress (29 Dec 2026). Uses the real app scripts with made-up project data.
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
function answered(facts = {}) {
  return Object.assign({ buildingDuration: 'Permanent', hazardous: 'No', peopleOver60: 'No', heatingLevel: 'not-heated', heated: 'No', mezzanine: 'No', adjacentExistingBuilding: 'No — stands clear of other buildings', base: 'Concrete slab', services: 'No', siteInUseDuringBuild: 'No', alreadyHave: ['none'] }, facts);
}
function withBoundary(facts) { return Object.assign(facts, { siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'confirmed', buildingPositionStatus: 'confirmed', relevantBoundaries: [LINE], relevantBoundaryTypes: ['Road'], buildingDesignStatus: 'confirmed' }); }
// A finished Stage 1 with boundary fire findings, a planning result that has boundary reasons and an uploaded document.

function completeProject(ctx) {
  const p = baseProject({ stage1SummaryConfirmed: true });
  Object.assign(p.facts, withBoundary(answered()));
  p.facts.relevantBoundaries = [[{ lat: 51.1, lng: -1.1 }, { lat: 51.2, lng: -1.1 }, { lat: 51.2, lng: -1.2 }, { lat: 51.1, lng: -1.1 }]];
  p.facts.buildingFootprint = { center: { lat: 51.15, lng: -1.15 }, width: 20, length: 30, angle: 0 };
  p.facts.siteLayoutSiteAddress = p.address;
  p.geometry = ctx.buildGeometry(p);
  p.buildingDesign = { status: 'confirmed', fullDesignConfirmed: true, fullDesignFireExits: [] };
  ctx.setProjects([p]);
  return p;
}
const list = (ctx, p) => Array.from(ctx.stage1Progress(p).remaining, item => item.route + ': ' + item.label);
function setup() { const ctx = loadApp(); return { ctx, p: completeProject(ctx) }; }

test('all four parts complete gives 100%, including without uploaded documents', () => {
  const { ctx, p } = setup();
  assert.deepStrictEqual(Array.from(ctx.yourProjectMissing(p)), []);
  p.stage1SummaryConfirmed = false;
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 100);
  assert.strictEqual(ctx.stage1Progress(p).status, 'Stage 1 complete');
  assert.strictEqual(ctx.stage1ProgressRemaining(p), '');
});

test('an empty project is 0% and not started', () => {
  const ctx = loadApp();
  const p = baseProject({ address: '', facts: {} });
  ctx.setProjects([p]);
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 0);
  assert.strictEqual(ctx.stage1Progress(p).status, 'Stage 1 not started');
});

test('a blank Your Project answer reduces progress and links to that page', () => {
  const { ctx, p } = setup();
  delete p.facts.services;
  // All unanswered questions on the chosen path count.
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 96);
  assert.deepStrictEqual(list(ctx, p), ['yourProject: 1 question on Your Project']);
  const html = ctx.stage1ProgressRemaining(p);
  assert.match(html, /Still to do: <a href="#yourProject\/11111111-2222-4333-8444-555555555555"/);
  assert.strictEqual(ctx.stage1Progress(p).status, 'Stage 1 in progress');
  p.facts.services = 'No';
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 100);
});

test('a required follow-up leaves its question incomplete', () => {
  const { ctx, p } = setup();
  p.facts.adjacentExistingBuilding = 'Yes';
  // Close to an existing building opens "Do you want to connect to it?", which is still to answer.
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 96);
  assert.deepStrictEqual(list(ctx, p), ['yourProject: 1 question on Your Project']);
});

test('Site Layout not confirmed loses 20%, as does a missing building position or boundary', () => {
  for (const change of [
    p => { p.facts.siteLayoutStatus = 'in_progress'; },
    p => { p.facts.buildingPositionStatus = 'in_progress'; },
    p => { delete p.facts.buildingFootprint; },
    p => { p.facts.siteBoundaryStatus = 'in_progress'; },
    p => { p.facts.relevantBoundaries = []; }
  ]) {
    const { ctx, p } = setup();
    change(p);
    assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 80);
    assert.deepStrictEqual(list(ctx, p), ['siteLayout: confirm your Site Layout']);
  }
});

test('a confirmed Building Design counts even without the old full-design step; an unconfirmed design loses 20%', () => {
  const { ctx, p } = setup();
  delete p.buildingDesign.fullDesignConfirmed;
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 100);
  assert.deepStrictEqual(list(ctx, p), []);
  p.buildingDesign = { status: 'confirmed', fullDesignConfirmed: true, editing: true };
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 80);
  assert.deepStrictEqual(list(ctx, p), ['buildingLayout: confirm your Building Design']);
  p.buildingDesign = { status: 'confirmed', fullDesignConfirmed: true };
  p.facts.buildingDesignStatus = 'needs_reconfirmation';
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 80);
});

test('project details count for 30%, scores round down, and uploads add nothing', () => {
  const { ctx, p } = setup();
  delete p.facts.role;
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 96);
  assert.deepStrictEqual(list(ctx, p), ['projectSettings: 1 project detail']);
  delete p.facts.width;
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 90); // width and calculated ridge height
  const before = ctx.stage1WorkspaceReadiness(p);
  p.evidence = [{ name: 'a.pdf', stage: 'Stage 1' }, { name: 'b.pdf', stage: 'Stage 1' }];
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), before);
  const empty = baseProject({ address: '', evidence: p.evidence, facts: {} });
  assert.strictEqual(ctx.stage1WorkspaceReadiness(empty), 0);

  const only = setup();
  only.p.facts.siteLayoutStatus = 'in_progress';
  only.p.buildingDesign.status = 'draft';
  assert.strictEqual(ctx.stage1WorkspaceReadiness(only.p), 60);
});

test('legacy completed project with gaps stays open and shows the report banner without losing data', () => {
  const { ctx, p } = setup();
  p.stage1Complete = true;
  p.stage = 'Stage 1 complete';
  delete p.facts.services;
  delete p.facts.role;
  p.facts.siteLayoutStatus = 'in_progress';
  p.buildingDesign.editing = true;
  delete p.buildingDesign.fullDesignConfirmed;
  ctx.stage1Summary(ID);
  const html = ctx.app.innerHTML;
  assert.match(html, /Project Check — Stage 1 Free Report/);
  assert.match(html, /Some answers have changed – finish these to update your report/);
  assert(html.indexOf('stage1-changed-banner') < html.indexOf('class="pagehead"'));
  assert(html.includes(ctx.stage1ProgressRemaining(p)));
  assert.doesNotMatch(html, /<div class="eyebrow">Stage 1 complete · Free report/);
  assert(ctx.stage1WorkspaceReadiness(p) < 100);
  assert.strictEqual(p.stage1Complete, true);
  assert.strictEqual(p.stage, 'Stage 1 complete');
  assert.deepStrictEqual(list(ctx, p), [
    'projectSettings: 1 project detail',
    'yourProject: 1 question on Your Project',
    'siteLayout: confirm your Site Layout',
    'buildingLayout: confirm your Building Design'
  ]);

  const done = setup();
  done.p.stage1Complete = true;
  done.ctx.stage1Summary(ID);
  assert.match(done.ctx.app.innerHTML, /Project Check — Stage 1 Free Report/);
  assert.doesNotMatch(done.ctx.app.innerHTML, /stage1-changed-banner/);
});

test('a project that has not completed Stage 1 is still blocked from an incomplete report', () => {
  const { ctx, p } = setup();
  delete p.facts.role;
  ctx.stage1Summary(ID);
  assert.match(ctx.app.innerHTML, /Complete the outstanding information/);
  assert.strictEqual(p.stage1Complete, false);
});

test('dashboard and overview show the same percentage, status and remaining links', () => {
  const { ctx, p } = setup();
  p.stage1Complete = true;
  delete p.facts.services;
  p.buildingDesign.fullDesignConfirmed = false;
  const remaining = ctx.stage1ProgressRemaining(p);
  ctx.dashboard();
  assert(ctx.app.innerHTML.includes('Stage 1 progress · 96%'));
  assert(ctx.app.innerHTML.includes('Stage 1 in progress'));
  assert(ctx.app.innerHTML.includes(remaining));
  ctx.stage1Workspace(ID);
  assert.match(ctx.app.innerHTML, /<strong>96%<\/strong>/);
  assert(ctx.app.innerHTML.includes('<p>Stage 1 in progress</p>'));
  assert(ctx.app.innerHTML.includes(remaining));
});

test('buildings that do not offer Confirm full design finish when their design is confirmed', () => {
  const { ctx, p } = setup();
  p.facts.buildingType = 'Loading or dispatch canopy';
  delete p.buildingDesign.fullDesignConfirmed;
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 100);
  p.buildingDesign.status = 'draft';
  assert.strictEqual(ctx.stage1WorkspaceReadiness(p), 80);
});
