// Site boundary measurements stay in the background (owner decision, 21 Dec 2026): none are shown on client-facing pages.
// Loads the real app scripts into a Node vm with a small stand-in DOM. All values are made up.
// Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const RULES = JSON.parse(read('regs-checker/rules.json'));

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
function project(nation, extraFacts = {}) {
  const rule = id => RULES.rules.find(r => r.id === id);
  const p = {
    id: ID, owner: 'u1', name: 'Example project', address: '1 Example Road, AB1 2CD', postcode: 'AB1 2CD', status: 'Active', stage: 'Stage 1 complete',
    facts: Object.assign({
      role: 'Owner', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', length: '30', width: '20', height: '6', roofPitch: '10',
      regsNation: nation, siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'confirmed', buildingPositionStatus: 'confirmed',
      buildingDuration: 'Permanent', hazardous: 'No', peopleOver60: 'No', heated: 'No', mezzanine: 'No', adjacentExistingBuilding: 'No — stands clear of other buildings', base: 'Concrete slab', services: 'No', siteInUseDuringBuild: 'No', alreadyHave: ['none'],
      relevantBoundaries: [LINE], relevantBoundaryTypes: ['Road'], buildingDesignStatus: 'confirmed', siteAreaM2: 5965
    }, extraFacts),
    stage2: {}, evidence: [], quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 0, s2: 0 }, stage1Complete: true, stage1SummaryConfirmed: true, stage2Complete: false,
    backgroundChecks: {
      buildingRegs: { boundaryDistances: NEAR, facingBoundaryDistances: NEAR },
      regsChecker: { nation, pdApproved: true, results: [
        { ruleId: 'B_BOUNDARY_1M', result: 'potential problem', scope: 'building', measured: { elevation: 'B', distance: 0.6 }, stage1Problem: 'Elevation B is 0.6 m from the boundary', stage1WhyItMatters: rule('B_BOUNDARY_1M').stage1WhyItMatters },
        { ruleId: 'PLAN_PD', result: 'potential problem', scope: 'customer', measured: { status: 'not-pd', reasons: ['elevation B is 0.6 m from the boundary, within the 5 m limit'], missing: [] } }
      ] }
    }
  };
  return p;
}

test('a) Your planning checks lines never show the site area', () => {
  const ctx = loadApp();
  ['England', 'Wales', 'Scotland', 'Northern Ireland', ''].forEach(nation => [true, false].forEach(major => {
    const text = JSON.stringify(Array.from(ctx.s2cPlanningChecksLines(nation, major, 5965)));
    assert(!text.includes('Site area from your site layout'), nation);
    assert(!text.includes('5,965') && !text.includes('5965'), nation);
    assert(!text.includes('ha (') && !/about [\d.,]+ ha/.test(text), nation);
    assert(!/(site area|site layout)[^"]{0,60}m²/i.test(text), nation);
  }));
});

test('b) Site boundaries rows: drawn boundary lines only, no metre figures', () => {
  const ctx = loadApp();
  const p = project('England'); ctx.setProjects([p]);
  const rows = Array.from(ctx.stage2BoundaryRows(p)).map(r => Array.from(r));
  assert.deepStrictEqual(rows, [['Boundary 1', 'Road']]);
  rows.flat().forEach(t => {
    assert(!/from your site map/.test(t) && !/to the (nearest )?boundary/.test(t) && !/\d\s*m\b/.test(t), t);
  });
  const none = project('England', { relevantBoundaries: [], relevantBoundaryTypes: [] });
  assert.strictEqual(ctx.stage2BoundaryRows(none).length, 0);
  const card = ctx.stage2BoundariesMarkup(none);
  assert(card.includes('Site boundaries') && !card.includes('<dl'), 'no empty dl');
});

test('c) Stage 2 summary page shows no boundary measurements', () => {
  const ctx = loadApp();
  ctx.setProjects([project('Wales')]);
  ctx.location.hash = `#stage2Summary/${ID}`;
  ctx.render();
  // render() can bounce to the home page in this stand-in DOM (no session to restore), so call the page function directly.
  if (!ctx.app.innerHTML.includes('Site boundaries')) ctx.stage2Summary(ID);
  const html = ctx.app.innerHTML;
  assert(html.includes('Site boundaries') && html.includes('Boundary 1'));
  assert(!html.includes('from your site map') && !html.includes('Site area from your site layout'));
  assert(!html.includes('5,965'));
});

test('d) Background checks card: no boundary metre figures, warning kept', () => {
  const ctx = loadApp();
  const p = project('England'); ctx.setProjects([p]);
  ctx.__bg = { boundaryDistances: { A: 3.7, B: 0.6, C: 41.3, D: null }, fireExits: null };
  ctx.run('pcBackgroundChecksFor = function () { return __bg; }');
  [ctx.pcBackgroundChecksMarkup(p), ctx.pcBackgroundChecksRender(p)].forEach(html => {
    assert(html.includes('Background checks on your confirmed design'));
    assert(!html.includes('m to the nearest marked boundary') && !html.includes('Distance to boundary'));
    assert(!/approx\. [\d.]+ m/.test(html.replace(/approx\. [\d.]+ m from the left-hand corner/g, '')));
    // Drawing coordinates (SVG tags and attributes) are not boundary figures, but any text written inside a drawing
    // (labels, captions) is kept and checked, so a boundary figure drawn as text would still fail.
    const text = html.replace(/<svg[\s\S]*?<\/svg>/g, svg => svg.replace(/<[^>]*>/g, ' '));
    assert(!text.includes('0.6') && !text.includes('3.7') && !text.includes('41.3'));
    assert(html.includes('Wall close to boundary') && html.includes('Elevation B is within 1 m of the boundary.'));
  });
});

test('e) Background calculations still work', () => {
  const ctx = loadApp();
  assert.strictEqual(ctx.siteAreaM2FromFacts({ siteAreaM2: 5965 }), 5965);
  const big = project('Wales', { siteAreaM2: 12000, length: '10', width: '8' });
  const small = project('Wales', { siteAreaM2: 5965, length: '10', width: '8' });
  ctx.setProjects([big]);
  assert.strictEqual(ctx.stage1PlanningConsultationLikely(big), true);
  assert.strictEqual(ctx.stage1PlanningConsultationLikely(small), false);
  assert.strictEqual(ctx.projectSiteAreaM2(small), 5965);
  assert.strictEqual(ctx.stage1PermittedDevelopment(small).status, 'not-pd');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(small.backgroundChecks.buildingRegs.boundaryDistances)), NEAR);
});
