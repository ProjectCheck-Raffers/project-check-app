// Plain node tests: manual boundary distance inputs removed, drawing the site boundary is mandatory in Stage 1,
// and the drawn boundary plus per-wall map distances are saved and read in Stage 2 (12 Dec 2026).
// Run: node tests/site-boundary-mandatory.test.js. All values below are made-up example values.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } }
const read = f => fs.readFileSync(path.join(__dirname, '..', 'Project-Check-MVP-Master-Build', f), 'utf8');
const slice = (src, a, b) => { const i = src.indexOf(a); assert(i >= 0, 'missing ' + a); const j = src.indexOf(b, i + a.length); assert(j > i, 'missing ' + b); return src.slice(i, j); };
const APP = read('app.js'), BL = read('building-layout.js'), SL = read('site-layout.js'), CSS = read('building-layout.css');
const CHECKER = require('../Project-Check-MVP-Master-Build/regs-checker/checker.js');
const RULES = JSON.parse(read('regs-checker/rules.json'));
const J = v => JSON.parse(JSON.stringify(v));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- Change 1: manual inputs gone ----
test('Building Design regs card has no manual boundary distance inputs', () => {
  const ctx = { esc, buildingDesignProjectFacts: p => p.facts, projectAdjacentExistingBuilding: () => '' };
  vm.createContext(ctx);
  vm.runInContext(slice(BL, 'function buildingDesignLinksExisting(facts){', 'function buildingDesignRenderRegsCard(){') + '\nthis.markup=buildingDesignRegsCardMarkup;', ctx);
  const html = ctx.markup({ facts: { regsBoundaryDist: { A: 3, B: 4 }, buildingType: 'Extension to an existing building' } });
  [/nearest boundary/, /buildingDesignRegsDist/, /regsBoundaryDist/, /bd-regs-walls/, /Wall A/, /site map gives these/].forEach(re => assert(!re.test(html), String(re)));
  assert(/Existing building floor area/.test(html));
});
test('no handler or CSS left for the manual inputs', () => {
  const saveFn = slice(BL, 'function buildingDesignSaveRegsAnswer(key,value){', 'window.buildingDesignSaveRegsAnswer');
  assert(!/regsBoundaryDist/.test(saveFn));
  assert(!/bd-regs-walls/.test(CSS));
  assert(!/BUILDING_DESIGN_WALLS/.test(BL));
});
test('regs checker ignores old manual f.regsBoundaryDist and uses the map distances only', () => {
  const base = { facts: { regsNation: 'England', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', width: 20, length: 30, height: 6 }, geometry: { width: 20, length: 30, eaveHeight: 6, doors: [] } };
  const near = { A: 0.5, B: 0.5, C: 0.5, D: 0.5 };
  const boundary = p => CHECKER.runChecks(p, RULES, { nation: 'England' }).filter(x => /^B_BOUNDARY/.test(x.ruleId));
  const manualOnly = boundary({ ...base, facts: { ...base.facts, regsBoundaryDist: near } });
  assert(manualOnly.length && manualOnly.every(x => x.result === 'need info'), JSON.stringify(manualOnly.map(x => x.result)));
  const mapped = boundary({ ...base, facts: { ...base.facts, regsBoundaryDist: { A: 50, B: 50, C: 50, D: 50 } }, backgroundChecks: { buildingRegs: { boundaryDistances: near, facingBoundaryDistances: near } } });
  assert(mapped.length && mapped.every(x => x.result === 'potential problem'));
  assert(!/f\.regsBoundaryDist/.test(read('regs-checker/checker.js').replace(/\/\/.*$/gm, '')));
});

// ---- Change 2: forward routes blocked without a drawn boundary ----
const gateCtx = {};
vm.createContext(gateCtx);
vm.runInContext(slice(APP, '// Stage 1: drawing the site boundary on the Site Layout map is mandatory', 'function route(name,id){') + '\nthis.api={stage1SiteBoundaryDrawn,stage1BoundaryGateBlocks,ROUTES:STAGE1_BOUNDARY_GATED_ROUTES,MSG:STAGE1_BOUNDARY_REQUIRED_MESSAGE};', gateCtx);
const G = gateCtx.api;
const line = [{ lat: 51.1, lng: -1.1 }, { lat: 51.2, lng: -1.2 }];
test('gate: blocks without a drawn boundary, including old skipped projects; never blocks completed Stage 1', () => {
  assert.strictEqual(G.stage1BoundaryGateBlocks({ facts: {} }), true);
  assert.strictEqual(G.stage1BoundaryGateBlocks({ facts: { siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'skipped', relevantBoundaries: [] } }), true);
  assert.strictEqual(G.stage1BoundaryGateBlocks({ facts: { siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'confirmed', relevantBoundaries: [[line[0]]] } }), true);
  assert.strictEqual(G.stage1BoundaryGateBlocks({ facts: { siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'confirmed', relevantBoundaries: [line] } }), false);
  assert.strictEqual(G.stage1BoundaryGateBlocks({ stage1Complete: true, facts: { siteBoundaryStatus: 'skipped' } }), false);
  assert.deepStrictEqual(J(G.ROUTES), ['buildingLayout', 'stage1Summary']);
  assert.strictEqual(G.MSG, 'Draw your site boundary on the map to continue.');
});
test('render() guards Building Design and the Stage 1 report before any page runs, and sends the client to Site Layout', () => {
  const render = slice(APP, 'function render(){', 'switch(r){');
  assert(/STAGE1_BOUNDARY_GATED_ROUTES\.includes\(r\)/.test(render));
  assert(/stage1BoundaryGateBlocks\(p\)\)\{siteLayoutGateMessage=STAGE1_BOUNDARY_REQUIRED_MESSAGE;return route\('siteLayout',id\)\}/.test(render));
  assert(/const siteLayoutComplete=facts\.siteLayoutStatus==="confirmed"&&!stage1BoundaryGateBlocks\(p\)/.test(APP));
  assert(/gateMessage\?'<div class="site-layout-warning" role="alert">'/.test(SL));
});

function siteLayoutHarness(project, boundaries) {
  const status = [];
  const ctx = {
    getP: () => project, siteLayoutDims: () => ({ ready: true, width: 20, length: 30 }), alert: m => { throw new Error('alert ' + m); },
    redrawSiteLayoutBoundaries() {}, refreshSiteLayoutBoundaryUI() {}, siteLayoutBoundaryStatus: m => status.push(m), siteLayoutMapViewSnapshot: () => ({}),
    now: () => 'now', save() { ctx.saved = (ctx.saved || 0) + 1; }, route: (n, id) => { ctx.routed = n; },
    stage1BoundaryGateBlocks: G.stage1BoundaryGateBlocks,
    pcBuildingRegsRun: p => { p.backgroundChecks = { buildingRegs: { boundaryDistances: { A: 2.5, B: 7, C: null, D: 12 }, facingBoundaryDistances: { A: 2.5, B: null, C: null, D: 12 } } }; }
  };
  vm.createContext(ctx);
  vm.runInContext('var activeSiteLayoutBoundaries=' + JSON.stringify(boundaries) + ',activeSiteLayoutBoundaryTypes=["Site edge"],activeSiteLayoutBoundaryDraft=[],activeSiteLayoutBuildingConfirmed=true,activeSiteLayoutProjectId="p1";\n' +
    'const SITE_LAYOUT_BOUNDARY_TYPES=["Site edge","Road, railway, canal or river","Another building on this site used by another business"];\n' +
    'function finishSiteLayoutBoundary(){}\n' + slice(SL, 'function siteLayoutStep(){', '// What each boundary line is') +
    slice(SL, '// Drawing the site boundary is mandatory', 'function siteLayout(id){') + '\nthis.api={siteLayoutStep,confirmSiteLayout,skipSiteLayoutBoundaries,siteLayoutMainAction};', ctx);
  return { ctx, api: ctx.api, status };
}
test('Site Layout: confirm and Skip with no boundary do not save and show the message', () => {
  const p = { facts: { buildingFootprint: { center: {} } }, history: [] };
  const h = siteLayoutHarness(p, []);
  h.api.confirmSiteLayout('p1');
  h.api.skipSiteLayoutBoundaries('p1');
  assert.strictEqual(p.facts.siteLayoutStatus, undefined);
  assert.strictEqual(p.facts.siteBoundaryStatus, undefined);
  assert(!h.ctx.saved);
  assert.deepStrictEqual(h.status, ['Draw your site boundary on the map to continue.', 'Draw your site boundary on the map to continue.']);
  assert(!/'skipped'/.test(SL));
});
test('Site Layout: an old skipped project returns to the boundary step instead of Continue to Building Design', () => {
  const p = { facts: { siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'skipped', relevantBoundaries: [], buildingFootprint: { center: {} } }, history: [] };
  const h = siteLayoutHarness(p, []);
  assert.strictEqual(h.api.siteLayoutStep(), 'boundaries');
  h.api.siteLayoutMainAction('p1');
  assert.strictEqual(h.ctx.routed, undefined);
  p.stage1Complete = true;
  assert.strictEqual(h.api.siteLayoutStep(), 'done');
});

// ---- Change 3: saved with the project and read in Stage 2 ----
test('drawn boundary, types and per-wall map distances are saved with the project', () => {
  const p = { facts: { buildingFootprint: { center: {} } }, history: [] };
  const h = siteLayoutHarness(p, [line]);
  h.api.confirmSiteLayout('p1');
  assert.strictEqual(p.facts.siteBoundaryStatus, 'confirmed');
  assert.deepStrictEqual(J(p.facts.relevantBoundaries), [line]);
  assert.deepStrictEqual(J(p.facts.relevantBoundaryTypes), ['Site edge']);
  assert.deepStrictEqual(J(p.backgroundChecks.buildingRegs.boundaryDistances), { A: 2.5, B: 7, C: null, D: 12 });
  assert(h.ctx.saved >= 1);
  const restored = JSON.parse(JSON.stringify(p)); // reload/sync stores the whole project (project_data)
  assert.strictEqual(G.stage1BoundaryGateBlocks(restored), false);
  assert.strictEqual(h.api.siteLayoutStep(), 'done');
});
test('Stage 2 Site boundaries reads the saved boundary and map distances only, never manual figures', () => {
  const ctx = { projectFacts: p => (p && p.facts) || {}, stage1HasValue: v => v !== undefined && v !== null && String(v).trim() !== '' };
  vm.createContext(ctx);
  vm.runInContext(slice(APP, 'function stage2BoundaryGroup(p){', '// Stage 1 boundary line.') + '\nthis.group=stage2BoundaryGroup;', ctx);
  const facts = { relevantBoundaries: [line], relevantBoundaryTypes: ['Site edge'], regsBoundaryDist: { A: 99, B: 99, C: 99, D: 99 } };
  const rows = J(ctx.group({ facts, backgroundChecks: { buildingRegs: { boundaryDistances: { A: 2.5, B: 7, C: null, D: 12 } } } }).rows);
  assert.deepStrictEqual(rows, [['Boundary 1', 'Site edge'], ['Distance from wall A to the nearest boundary', '2.5 m (from your site map)'], ['Distance from wall B to the nearest boundary', '7.0 m (from your site map)'], ['Distance from wall C to the nearest boundary', ''], ['Distance from wall D to the nearest boundary', '12.0 m (from your site map)']]);
  assert(!/entered|99/.test(JSON.stringify(ctx.group({ facts }).rows)));
  ctx.pcBuildingRegsCompute = () => ({ boundaryDistances: { A: 4, B: null, C: null, D: null } });
  assert.strictEqual(J(ctx.group({ facts }).rows)[1][1], '4.0 m (from your site map)');
  assert(!/regsBoundaryDist/.test(APP.replace(/\/\/.*$/gm, '')));
});

console.log(passed + ' passed');
