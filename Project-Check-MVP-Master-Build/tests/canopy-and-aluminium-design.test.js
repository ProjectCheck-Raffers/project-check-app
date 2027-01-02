// Canopy and aluminium Building Design modes (1 Jan 2027). Made-up values only.
// Loads the real app scripts into a Node vm with a small stand-in DOM.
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
    replaceChildren() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {}, insertAdjacentHTML() {},
    querySelector() { return stubElement(); }, querySelectorAll() { return []; }, closest() { return null; }, contains() { return false; }
  };
}
function loadApp() {
  const app = stubElement();
  const store = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
  const host = Object.assign(stubElement(), { insertAdjacentHTML(position, html) { this.innerHTML = position === 'afterbegin' ? html + this.innerHTML : this.innerHTML + html; } });
  const ctx = {
    document: { querySelector: s => (s === '#app' ? app : s === '#buildingDesignControls' ? host : stubElement()), querySelectorAll: () => [], getElementById: () => stubElement(), createElement: () => stubElement(), addEventListener() {}, body: stubElement() },
    localStorage: store(), sessionStorage: store(), location: { hash: '', search: '', pathname: '/' }, history: { replaceState() {} },
    URLSearchParams, crypto: require('crypto').webcrypto, console, setTimeout: () => 0, clearTimeout() {},
    fetch: () => Promise.reject(new Error('offline')), alerts: [], navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, FileReader: function () {}, Image: function () {}, Blob: function () {}, atob: s => s, btoa: s => s,
    addEventListener() {}, scrollTo() {}, TextDecoder, TextEncoder
  };
  ctx.alert = m => ctx.alerts.push(m);
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) vm.runInContext(read(f), ctx, { filename: f });
  ctx.PC_REGS_RULES = RULES;
  ctx.app = app;
  ctx.controlsHost = host;
  ctx.run = code => vm.runInContext(code, ctx);
  ctx.setProjects = list => { ctx.__projects = list; ctx.run('state.projects=__projects'); };
  ctx.run('state.user={id:"u1",name:"Example User",company:"Example Ltd"};state.users=[state.user];buildingDesignRenderInteractive=()=>{};');
  return ctx;
}

const ID = '11111111-2222-4333-8444-555555555555';
const CANOPY_TYPE = 'Loading or dispatch canopy';
const near = (a, b, tolerance = 0.005) => Math.abs(a - b) <= tolerance;
const ridgeFor = (width, eaves, pitch) => Math.round((eaves + (width / 2) * Math.tan(pitch * Math.PI / 180)) * 100) / 100;

// A project opened on Building Design (unlocked, as a client editing it). Settings are tidied exactly as the page does on open.
function start(ctx, facts = {}, design = undefined, view = 'a') {
  const p = {
    id: ID, owner: 'u1', name: 'Example project', address: '1 Example Road, AB1 2CD', postcode: 'AB1 2CD', status: 'Active', stage: 'Stage 1',
    facts: { role: 'Owner', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', width: '20', length: '15', height: '6', roofPitch: '10', ...facts },
    stage2: {}, evidence: [], quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 0, s2: 0 }, stage1Complete: false, stage2Complete: false
  };
  if (design) p.buildingDesign = JSON.parse(JSON.stringify(design));
  ctx.setProjects([p]);
  ctx.run('buildingDesignModeInit(state.projects[0])');
  p.geometry = ctx.run('buildingDesignSourceGeometry(state.projects[0]).geometry');
  p.geometry.doors = [];
  ctx.run(`(()=>{const p=state.projects[0],copy=JSON.parse(JSON.stringify(p.geometry));activeBuildingDesign={projectId:p.id,locked:false,editingConfirmed:false,view:${JSON.stringify(view)},zoom:1,geometry:copy,initialGeometry:JSON.parse(JSON.stringify(copy)),baseline:{geometry:JSON.parse(JSON.stringify(copy)),modeSettings:buildingDesignModeSnapshot(p),selectedDoorId:null,view:${JSON.stringify(view)},snap:true,zoom:1},selectedDoorId:null,snap:true,history:[],future:[],dirty:false,announcement:''}})()`);
  return p;
}
const state = ctx => ctx.run('activeBuildingDesign');
const geometry = ctx => ctx.run('activeBuildingDesign.geometry');
const canopyProject = (ctx, design, view = 'a', facts = {}) => start(ctx, { buildingType: CANOPY_TYPE, ...facts }, design, view);
const aluminiumProject = (ctx, facts = {}, design = undefined, view = 'a') => start(ctx, { buildingType: 'Temporary or demountable building', width: '20', length: '25', height: '5.4', ...facts }, design, view);
function confirm(ctx) {
  ctx.run('confirmBuildingDesign()');
  assert.strictEqual(state(ctx).locked, true, 'design confirmed and locked: ' + JSON.stringify(ctx.alerts));
}
const fireExits = ctx => ctx.run('buildingDesignAutoFireDoors()');
function controlsMarkup(ctx, view) {
  ctx.run(`activeBuildingDesign.view=${JSON.stringify(view)}`);
  ctx.controlsHost.innerHTML = '';
  ctx.run('buildingDesignRenderControls()');
  return ctx.controlsHost.innerHTML;
}
const elevation = (ctx, view) => { ctx.run(`activeBuildingDesign.view=${JSON.stringify(view)}`); return ctx.run('buildingDesignElevationSvg()'); };
const plan = ctx => { ctx.run("activeBuildingDesign.view='plan'"); return ctx.run('buildingDesignPlanSvg()'); };

// ---------------------------------------------------------------------------------------------------------------
// Mode detection
test('mode detection: canopy types, canopy wording, aluminium, and steel as before', () => {
  const ctx = loadApp();
  const mode = facts => ctx.run(`buildingDesignMode({facts:${JSON.stringify(facts)}})`);
  for (const type of ['Loading or dispatch canopy', 'Covered loading bay', 'Service-yard canopy']) assert.strictEqual(mode({ buildingType: type }), 'canopy', type);
  assert.strictEqual(mode({ structure: 'Canopy' }), 'canopy');
  assert.strictEqual(mode({ structureKind: 'canopy' }), 'canopy');
  assert.strictEqual(mode({ buildingType: 'Other building type', structure: 'Open canopies' }), 'canopy');
  assert.strictEqual(mode({ buildingType: 'Temporary or demountable building' }), 'aluminium');
  assert.strictEqual(mode({ buildingType: 'Free-standing building', constructionMaterial: 'Aluminium frame' }), 'aluminium');
  assert.strictEqual(mode({ frameType: 'aluminum' }), 'aluminium');
  assert.strictEqual(mode({ buildingType: 'Loading or dispatch canopy', constructionMaterial: 'Aluminium' }), 'canopy', 'canopy wins');
  assert.strictEqual(mode({ buildingType: 'Free-standing building' }), 'steel');
  assert.strictEqual(mode({}), 'steel');
  const steel = facts => ctx.run(`buildingDesignIsSteelProject({facts:${JSON.stringify(facts)}})`);
  assert.strictEqual(steel({ buildingType: 'Free-standing building' }), true);
  assert.strictEqual(steel({ buildingType: 'Free-standing building', structuralMaterial: 'Lattice truss' }), true);
  assert.strictEqual(steel({ buildingType: 'Other building type', material: 'Aluminium' }), false, 'steel path keeps its old material reading');
  assert.strictEqual(steel({ buildingType: 'Temporary or demountable building' }), false);
  assert.strictEqual(steel({ buildingType: CANOPY_TYPE }), true);
  assert.strictEqual(ctx.run(`buildingDesignIsSteelProject({facts:{buildingType:${JSON.stringify(CANOPY_TYPE)}},buildingDesign:{canopy:{frame:'aluminium'}}})`), false);
  assert.strictEqual(ctx.run(`buildingDesignIsSteelProject({facts:{constructionMaterial:'Aluminium',buildingType:${JSON.stringify(CANOPY_TYPE)}}})`), false, 'canopy frame defaults to aluminium when the material says so');
});

// ---------------------------------------------------------------------------------------------------------------
// a) Canopy pitch rules
test('canopy pitch: aluminium + PVC 18, steel + PVC 22, steel + hard roof 10, 5 with the 5 degree choice, aluminium hard roof blocked', () => {
  const ctx = loadApp();
  const pitch = s => ctx.run(`buildingDesignCanopyPitch(${JSON.stringify(s)})`);
  assert.strictEqual(pitch({ frame: 'aluminium', roof: 'pvc' }), 18);
  assert.strictEqual(pitch({ frame: 'steel', roof: 'pvc' }), 22);
  assert.strictEqual(pitch({ frame: 'steel', roof: 'hard' }), 10);
  assert.strictEqual(pitch({ frame: 'steel', roof: 'hard', hardRoofPitch5: true }), 5);
  assert.strictEqual(pitch({ frame: 'steel', roof: 'pvc', hardRoofPitch5: true }), 22, '5 degrees is for a hard roof only');
  assert.strictEqual(pitch({ frame: 'aluminium', roof: 'hard', hardRoofPitch5: true }), 18);

  const p = canopyProject(ctx);
  const saved = p.buildingDesign.canopy;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(saved)), { frame: 'steel', roof: 'pvc', hardRoofPitch5: false, walls: { front: false, right: false, back: false, left: false } });
  assert.strictEqual(p.facts.roofPitch, '22');
  assert.ok(near(geometry(ctx).ridgeHeight, ridgeFor(20, 6, 22)), 'steel + PVC ridge at 22');

  ctx.run("buildingDesignSetCanopyFrame('aluminium')");
  assert.strictEqual(p.buildingDesign.canopy.frame, 'aluminium');
  assert.strictEqual(p.facts.roofPitch, '18');
  assert.ok(near(geometry(ctx).ridgeHeight, ridgeFor(20, 6, 18)), 'aluminium + PVC ridge at 18');
  ctx.run("buildingDesignSetCanopyRoof('hard')");
  assert.strictEqual(p.buildingDesign.canopy.roof, 'pvc', 'hard roof on aluminium is blocked');
  assert.strictEqual(p.facts.roofPitch, '18');
  const controls = controlsMarkup(ctx, 'a');
  assert.match(controls, /data-value="hard"[^>]*disabled/, 'Hard roof (sheet) is disabled on aluminium');
  assert.match(controls, /Hard roof on aluminium needs a special design/);
  assert.match(controls, /id="buildingDesignPitch5"[^>]*disabled/);

  ctx.run("buildingDesignSetCanopyFrame('steel')");
  assert.strictEqual(p.facts.roofPitch, '22');
  ctx.run("buildingDesignSetCanopyRoof('hard')");
  assert.strictEqual(p.buildingDesign.canopy.roof, 'hard');
  assert.strictEqual(p.facts.roofPitch, '10');
  assert.ok(near(geometry(ctx).ridgeHeight, ridgeFor(20, 6, 10)));
  ctx.run('buildingDesignToggleCanopyPitch5()');
  assert.strictEqual(p.buildingDesign.canopy.hardRoofPitch5, true);
  assert.strictEqual(p.facts.roofPitch, '5');
  assert.ok(near(geometry(ctx).ridgeHeight, ridgeFor(20, 6, 5)));
  assert.match(controlsMarkup(ctx, 'a'), /id="buildingDesignCanopyPitch">5°</);
  ctx.run("buildingDesignSetCanopyRoof('pvc')");
  assert.strictEqual(p.facts.roofPitch, '22');
  ctx.run('buildingDesignToggleCanopyPitch5()');
  assert.strictEqual(p.buildingDesign.canopy.hardRoofPitch5, true, 'the 5 degree choice only works on a hard roof');
  assert.match(controlsMarkup(ctx, 'a'), /id="buildingDesignPitch5"[^>]*disabled/, 'Use 5 degree pitch is disabled on PVC');

  // The header facts card follows the controls.
  ctx.run("buildingDesignSetCanopyRoof('hard')");
  const line = ctx.run('buildingDesignFactsLine(state.projects[0],activeBuildingDesign.geometry)');
  assert.match(line, /20\.0 m wide × 15\.0 m long · Eaves height 6\.0 m · Roof pitch 5° · Indicative ridge 6\.87 m/);
});

test('canopy controls: frame and roof toggles, fixed pitch box and notes', () => {
  const ctx = loadApp();
  canopyProject(ctx);
  const html = controlsMarkup(ctx, 'a');
  assert.match(html, /Steel<\/button>/);
  assert.match(html, /Aluminium<\/button>/);
  assert.match(html, /PVC \(tarpaulin\)<\/button>/);
  assert.match(html, /Hard roof \(sheet\)<\/button>/);
  assert.match(html, /Hard roof on aluminium needs a special design/);
  assert.match(html, /<div class="bd-fixed-box" id="buildingDesignCanopyPitch">22°<\/div>/, 'fixed text box, not a number input');
  assert.ok(!/id="buildingDesignCanopyPitch"[^>]*type="number"/.test(html));
  assert.match(html, /Set by the frame and roof: aluminium \+ PVC 18°, steel \+ PVC 22°, hard roof 10°\./);
  assert.match(html, /Use 5° pitch/);
  assert.match(html, /Hard roof only/);
  assert.match(html, /＋ Add a wall to a side/);
  assert.match(html, /Optional\. If you add a wall to a side, doors and fire exits become available on that side\./);
  for (const side of ['A', 'B', 'C', 'D']) assert.match(html, new RegExp('<b>Side ' + side + '</b><span>Open</span>'));
  assert.match(html, /<p>Front elevation · Canopy<\/p>/);
  assert.ok(!/RAL/.test(html), 'no wall and roof colour boxes on an open canopy');
});

// ---------------------------------------------------------------------------------------------------------------
// b) Canopy open sides and walls
test('open canopy: no doors, no fire exits on Confirm design, and the panel says so', () => {
  const ctx = loadApp();
  const p = canopyProject(ctx);
  const html = controlsMarkup(ctx, 'a');
  assert.match(html, /Doors and fire exits/);
  assert.match(html, /Not available on open sides/);
  assert.match(html, /All four sides are open\. Add a wall to a side to place doors or fire exits there\./);
  assert.ok(!/Add an opening/.test(html) && !/Roller door/.test(html) && !/Personnel door/.test(html), 'no Add an opening buttons on an open side');
  // Doors cannot be added to an open side.
  ctx.run("buildingDesignAddDoor('roller');buildingDesignAddDoor('personnel')");
  assert.strictEqual(geometry(ctx).doors.length, 0);
  assert.match(state(ctx).announcement, /Add a wall/);
  // Plan: no skylight or solar controls for canopies.
  const planHtml = controlsMarkup(ctx, 'plan');
  assert.ok(!/Skylight/.test(planHtml) && !/Solar/.test(planHtml));
  ctx.run('buildingDesignAddSkylight();buildingDesignAddSolarArray()');
  assert.strictEqual((geometry(ctx).skylights || []).length + (geometry(ctx).solarArrays || []).length, 0);
  // Confirm design: no fire exits at all.
  assert.strictEqual(ctx.run('pcFireExitIsIndustrial(state.projects[0])'), false);
  confirm(ctx);
  assert.strictEqual(fireExits(ctx).length, 0);
  assert.ok(!p.backgroundChecks || !p.backgroundChecks.fireExits || p.backgroundChecks.fireExits.doors.length === 0);
  // Tab label and helper note for an open canopy.
  assert.match(ctx.run('buildingDesignHelperMarkup(activeBuildingDesign)'), /This canopy is open-sided, so it has no doors or fire exits\. Add a wall to a side if you need them there\./);
});

test('canopy with one wall: doors on that side only, and fire exits only on that walled side', () => {
  const ctx = loadApp();
  const p = canopyProject(ctx, undefined, 'b');
  ctx.run("buildingDesignAddCanopyWall()");
  assert.strictEqual(p.buildingDesign.canopy.walls.right, true, 'Add a wall toggles the viewed elevation (B = right)');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.buildingDesign.canopy.walls)), { front: false, right: true, back: false, left: false });
  let html = controlsMarkup(ctx, 'b');
  assert.match(html, /<b>Side B<\/b><span>Wall<\/span>/);
  assert.match(html, /Doors and fire exits/);
  assert.match(html, /Roller door/); assert.match(html, /Personnel door/); assert.match(html, /Double door/); assert.match(html, /Casement window/);
  assert.match(html, /Delete opening/);
  assert.match(html, /RAL/, 'wall colours are offered once there is a wall');
  ctx.run("buildingDesignAddDoor('roller');buildingDesignAddDoor('personnel');buildingDesignAddDoor('window')");
  assert.strictEqual(geometry(ctx).doors.length, 3);
  assert.ok(geometry(ctx).doors.every(d => d.wall === 'right'));
  // An open side still refuses doors and shows the message.
  html = controlsMarkup(ctx, 'a');
  assert.match(html, /This side is open\. Add a wall to this side to place doors or fire exits there\./);
  assert.ok(!/Roller door/.test(html));
  ctx.run("activeBuildingDesign.view='a';buildingDesignAddDoor('roller')");
  assert.strictEqual(geometry(ctx).doors.length, 3);
  assert.match(ctx.run('buildingDesignHelperMarkup(activeBuildingDesign)'), /This side is open/);

  assert.strictEqual(ctx.run('pcFireExitIsIndustrial(state.projects[0])'), true);
  confirm(ctx);
  const exits = fireExits(ctx);
  assert.ok(exits.length >= 1, 'fire exits are added for a walled side');
  assert.ok(exits.every(d => d.wall === 'right'), 'every fire exit is on the walled side: ' + JSON.stringify(exits.map(d => d.wall)));
  assert.ok(ctx.run('state.projects[0].backgroundChecks.fireExits.doors').every(d => d.wall === 'right'));
});

test('canopy with two walls: fire exits never land on an open side', () => {
  const ctx = loadApp();
  const p = canopyProject(ctx, { canopy: { frame: 'steel', roof: 'pvc', hardRoofPitch5: false, walls: { front: true, right: false, back: true, left: false } } });
  confirm(ctx);
  const exits = fireExits(ctx);
  assert.ok(exits.length >= 1);
  assert.ok(exits.every(d => d.wall === 'front' || d.wall === 'back'), JSON.stringify(exits.map(d => d.wall)));
  assert.ok(p.buildingDesign.canopy.walls.front && !p.buildingDesign.canopy.walls.right);
});

test('removing a wall removes the doors on that side cleanly', () => {
  const ctx = loadApp();
  const p = canopyProject(ctx, { canopy: { frame: 'steel', roof: 'pvc', hardRoofPitch5: false, walls: { front: false, right: true, back: false, left: true } } }, 'b');
  ctx.run("buildingDesignAddDoor('roller')");
  ctx.run("activeBuildingDesign.view='d';buildingDesignAddDoor('personnel')");
  assert.strictEqual(geometry(ctx).doors.length, 2);
  ctx.run("buildingDesignToggleCanopyWall('right')");
  assert.strictEqual(p.buildingDesign.canopy.walls.right, false);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(geometry(ctx).doors.map(d => d.wall))), ['left']);
  assert.ok(state(ctx).dirty, 'the change counts as unsaved');
  ctx.run('buildingDesignUndo()');
  assert.strictEqual(p.buildingDesign.canopy.walls.right, true, 'Undo brings the wall back');
  assert.strictEqual(geometry(ctx).doors.length, 2, 'and its door');
  // On Plan, Add a wall toggles Side A and switches to Elevation A.
  ctx.run("activeBuildingDesign.view='plan';buildingDesignAddCanopyWall()");
  assert.strictEqual(p.buildingDesign.canopy.walls.front, true);
  assert.strictEqual(state(ctx).view, 'a');
});

test('canopy drawing on Building Design: open side draws posts and roof only; walled side draws wall, doors and the pitch', () => {
  const ctx = loadApp();
  const p = canopyProject(ctx, undefined, 'a');
  let svg = elevation(ctx, 'a');
  assert.match(svg, /data-mode="canopy"/);
  assert.match(svg, /data-open-side="true"/);
  assert.ok(!/class="bd-wall/.test(svg), 'no wall rectangle on an open side');
  assert.ok(!/bd-opening /.test(svg) && !/bd-auto-fire-door/.test(svg) && !/bd-leaf-door/.test(svg), 'no doors or fire exits');
  assert.strictEqual((svg.match(/class="bd-canopy-post"/g) || []).length, 2, 'two posts on an open gable');
  assert.deepStrictEqual([...svg.matchAll(/class="bd-grid-circle-text">(\d+)</g)].map(m => m[1]), ['1', '2']);
  assert.match(svg, /class="bd-pitch-label">22°</);
  assert.match(svg, /data-pitch="22"/);
  assert.match(svg, /20\.0 m overall width/);
  assert.match(svg, /6\.0 m eaves height/);
  assert.match(svg, /INDICATIVE RIDGE 10\.04 m/);
  assert.match(svg, /class="bd-canopy-roof"/);
  assert.match(svg, /Elevation A · Canopy · Steel frame · PVC roof · Roof pitch 22° · No walls/);
  assert.match(svg, /Open sides · posts and roof only · 15\.0 m long/);
  // Ridge label sits clear of the width dimension line (line at y 62, label baseline at 86 or lower).
  assert.ok(Number(svg.match(/y="([\d.]+)" text-anchor="middle" class="bd-ridge-label"/)[1]) >= 86);
  // Side elevation: a post at each bay.
  svg = elevation(ctx, 'b');
  const columns = ctx.run("buildingDesignBayInfo(activeBuildingDesign.geometry,'right').count") + 1;
  assert.strictEqual((svg.match(/class="bd-canopy-post"/g) || []).length, columns);
  assert.ok(!/class="bd-wall/.test(svg));
  assert.ok(!/bd-pitch-label/.test(svg), 'the pitch arc is on the gable elevations');
  // Plan: open sides dashed, posts marked.
  const planSvg = plan(ctx);
  assert.strictEqual((planSvg.match(/class="bd-plan-edge is-open"/g) || []).length, 4);
  assert.ok((planSvg.match(/class="bd-plan-post/g) || []).length >= 4);
  // Add a wall to side A and a door: the wall, the door and the status change.
  ctx.run("buildingDesignToggleCanopyWall('front');activeBuildingDesign.view='a';buildingDesignAddDoor('personnel')");
  svg = elevation(ctx, 'a');
  assert.match(svg, /data-open-side="false"/);
  assert.match(svg, /class="bd-wall"/);
  assert.match(svg, /data-door-id=/);
  assert.match(svg, /Walls: Side A/);
  assert.match(svg, /class="bd-pitch-label">22°</);
  assert.strictEqual((plan(ctx).match(/class="bd-plan-edge is-wall"/g) || []).length, 1);
  // Tab label.
  ctx.run('buildingDesignRenderInteractive=buildingDesignRenderInteractive');
  const label = ctx.run("buildingDesignMode(getP(activeBuildingDesign.projectId))==='canopy'&&!buildingDesignCanopyWalledSides(getP(activeBuildingDesign.projectId)).length");
  assert.strictEqual(label, false, 'with a wall the tab label falls back to the elevation name');
  // Hard roof drawing at 10 and 5.
  ctx.run("buildingDesignSetCanopyRoof('hard')");
  assert.match(elevation(ctx, 'c'), /class="bd-canopy-roof is-hard"/);
  assert.match(elevation(ctx, 'c'), /class="bd-pitch-label">10°</);
  ctx.run('buildingDesignToggleCanopyPitch5()');
  assert.match(elevation(ctx, 'c'), /class="bd-pitch-label">5°</);
  assert.match(elevation(ctx, 'c'), /Roof pitch 5°/);
  assert.ok(p.facts.roofPitch === '5');
});

// ---------------------------------------------------------------------------------------------------------------
// c) Aluminium building
test('aluminium constants and width list', () => {
  const ctx = loadApp();
  assert.deepStrictEqual(JSON.parse(ctx.run('JSON.stringify(ALUMINIUM_WIDTH_OPTIONS)')), [5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30, 35, 40]);
  assert.strictEqual(ctx.run('ALUMINIUM_WIDTH_OPTIONS.length'), 12);
  assert.deepStrictEqual(JSON.parse(ctx.run('JSON.stringify(ALUMINIUM_BAY_SIZES)')), [5, 4]);
  assert.deepStrictEqual(JSON.parse(ctx.run('JSON.stringify(ALUMINIUM_EAVES_OPTIONS)')), [3.4, 4.4, 5.4, 6.4, 7.4]);
  assert.strictEqual(ctx.run('ALUMINIUM_ROOF_PITCH'), 18);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.window.ALUMINIUM_WIDTH_OPTIONS)), [5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30, 35, 40]);

  const p = aluminiumProject(ctx, { width: '22', length: '27', height: '5' });
  assert.strictEqual(p.facts.width, '22.5', 'width snaps to the nearest standard size on opening');
  assert.strictEqual(p.facts.length, '25', 'length snaps to whole 5 m bays');
  assert.strictEqual(p.facts.height, '5.4');
  assert.strictEqual(p.facts.roofPitch, '18');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.buildingDesign.aluminium)), { width: 22.5, baySize: 5, eaveHeight: 5.4, roofCover: 'pvc', wallCladding: 'pvc' });
  assert.strictEqual(geometry(ctx).width, 22.5);
  assert.strictEqual(geometry(ctx).length, 25);
  const html = controlsMarkup(ctx, 'a');
  const widthSelect = html.match(/<select id="buildingDesignAluminiumWidth"[\s\S]*?<\/select>/)[0];
  assert.deepStrictEqual([...widthSelect.matchAll(/<option value="([\d.]+)"/g)].map(m => Number(m[1])), [5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30, 35, 40]);
  assert.match(widthSelect, /<option value="22.5" selected>22\.5 m<\/option>/);
  assert.match(html, /Standard sizes/);
  assert.match(html, /Front elevation · 5 bays along the length/);
});

test('aluminium bays: 5 m and 4 m bay size, length snaps to whole bays, add or remove a bay', () => {
  const ctx = loadApp();
  const p = aluminiumProject(ctx);
  assert.strictEqual(geometry(ctx).length, 25);
  let html = controlsMarkup(ctx, 'a');
  assert.match(html, /data-value="5"[^>]*>5 m<\/button>/);
  assert.match(html, /data-value="4"[^>]*>4 m<\/button>/);
  assert.match(html, /Length builds in bays: 25\.0 m long = 5 bays of 5 m\./);
  assert.match(html, /aria-label="Add a bay"/); assert.match(html, /aria-label="Remove a bay"/);
  ctx.run("buildingDesignSetAluminiumBaySize(4)");
  assert.strictEqual(geometry(ctx).length, 24, '25 m becomes 6 bays of 4 m');
  assert.strictEqual(p.facts.length, '24');
  assert.strictEqual(p.buildingDesign.baySpacing, 4);
  assert.strictEqual(ctx.run("buildingDesignGridForLength(24,state.projects[0]).count"), 6);
  assert.strictEqual(ctx.run("buildingDesignGridForLength(24,state.projects[0]).spacing"), 4);
  assert.strictEqual(ctx.run("buildingDesignBayInfo(activeBuildingDesign.geometry,'right').spacing"), 4, 'sidewall bays are exactly 4 m');
  assert.match(controlsMarkup(ctx, 'a'), /Length builds in bays: 24\.0 m long = 6 bays of 4 m\./);
  ctx.run('buildingDesignAluminiumBays(1)');
  assert.strictEqual(geometry(ctx).length, 28);
  assert.strictEqual(p.facts.length, '28');
  ctx.run('buildingDesignAluminiumBays(-1);buildingDesignAluminiumBays(-1)');
  assert.strictEqual(geometry(ctx).length, 20);
  ctx.run("buildingDesignSetAluminiumBaySize(5)");
  assert.strictEqual(geometry(ctx).length, 20, '20 m is 4 bays of 5 m');
  assert.strictEqual(p.buildingDesign.baySpacing, 5);
  for (let i = 0; i < 6; i++) ctx.run('buildingDesignAluminiumBays(-1)');
  assert.strictEqual(geometry(ctx).length, 5, 'never fewer than one bay');
  assert.ok(ctx.run('activeBuildingDesign.dirty'));
  assert.match(ctx.run('buildingDesignFactsLine(state.projects[0],activeBuildingDesign.geometry)'), /22?0?\.0 m wide × 5\.0 m long/);
});

test('aluminium eaves height 3.4 to 7.4 m, capped at 6.4 m over 25 m wide; pitch fixed at 18', () => {
  const ctx = loadApp();
  const p = aluminiumProject(ctx, { height: '7.4' });
  assert.strictEqual(p.buildingDesign.aluminium.eaveHeight, 7.4);
  let html = controlsMarkup(ctx, 'a');
  assert.deepStrictEqual([...html.match(/<select id="buildingDesignAluminiumEaves"[\s\S]*?<\/select>/)[0].matchAll(/<option value="([\d.]+)"/g)].map(m => Number(m[1])), [3.4, 4.4, 5.4, 6.4, 7.4]);
  assert.match(html, /From 3\.4 m to 7\.4 m\. Max 6\.4 m over 25 m wide\./);
  assert.ok(near(geometry(ctx).ridgeHeight, ridgeFor(20, 7.4, 18)));
  ctx.run('buildingDesignSetAluminiumWidth(30)');
  assert.strictEqual(p.buildingDesign.aluminium.width, 30);
  assert.strictEqual(p.buildingDesign.aluminium.eaveHeight, 6.4, 'eaves capped when the width goes over 25 m');
  assert.strictEqual(geometry(ctx).eaveHeight, 6.4);
  assert.strictEqual(p.facts.height, '6.4');
  assert.strictEqual(p.facts.width, '30');
  assert.ok(near(geometry(ctx).ridgeHeight, ridgeFor(30, 6.4, 18)));
  html = controlsMarkup(ctx, 'a');
  assert.match(html, /<option value="7.4" disabled>7\.4 m<\/option>/, '7.4 m is not selectable over 25 m wide');
  ctx.run('buildingDesignSetAluminiumEaves(7.4)');
  assert.strictEqual(p.buildingDesign.aluminium.eaveHeight, 6.4, 'asking for 7.4 m over 25 m wide stays at 6.4 m');
  ctx.run('buildingDesignSetAluminiumWidth(25)');
  ctx.run('buildingDesignSetAluminiumEaves(7.4)');
  assert.strictEqual(p.buildingDesign.aluminium.eaveHeight, 7.4, '7.4 m is fine at 25 m wide');
  ctx.run('buildingDesignSetAluminiumWidth(40)');
  assert.strictEqual(p.buildingDesign.aluminium.eaveHeight, 6.4);
  // Fixed pitch, always 18.
  assert.strictEqual(p.facts.roofPitch, '18');
  assert.match(html, /<div class="bd-fixed-box" id="buildingDesignAluminiumPitch">18° \(standard for this type of building\)<\/div>/);
  assert.strictEqual(ctx.run('buildingDesignModePitch(state.projects[0])'), 18);
  assert.match(ctx.run('buildingDesignFactsLine(state.projects[0],activeBuildingDesign.geometry)'), /40\.0 m wide × 25\.0 m long · Eaves height 6\.4 m · Roof pitch 18° · Indicative ridge 12\.90 m/);
  // Width snaps to standard sizes only.
  ctx.run('buildingDesignSetAluminiumWidth(23)');
  assert.strictEqual(p.buildingDesign.aluminium.width, 40);
});

test('aluminium defaults: PVC roof, PVC sheet walls, white PVC colour, no steel colour boxes, and both toggles work', () => {
  const ctx = loadApp();
  const p = aluminiumProject(ctx);
  let html = controlsMarkup(ctx, 'a');
  assert.match(html, /data-value="pvc"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-value="pvc"/);
  assert.match(html, />PVC<\/button>/); assert.match(html, />Insulated PVC<\/button>/);
  assert.match(html, />PVC sheet<\/button>/); assert.match(html, />Metal sheet \(trapezoidal\)<\/button>/);
  assert.match(html, /<div class="bd-fixed-box" id="buildingDesignAluminiumColour">White PVC as standard<\/div>/);
  assert.ok(!/RAL/.test(html) && !/Wall colour/.test(html) && !/Roof colour/.test(html), 'no steel RAL colour boxes');
  ctx.run("buildingDesignSetAluminiumRoofCover('insulated-pvc');buildingDesignSetAluminiumCladding('metal')");
  assert.strictEqual(p.buildingDesign.aluminium.roofCover, 'insulated-pvc');
  assert.strictEqual(p.buildingDesign.aluminium.wallCladding, 'metal');
  assert.match(elevation(ctx, 'a'), /Insulated PVC roof and metal sheet walls/);
  assert.match(elevation(ctx, 'a'), /class="bd-alu-rib"/, 'metal sheet shows ribs');
  ctx.run("buildingDesignSetAluminiumRoofCover('pvc');buildingDesignSetAluminiumCladding('pvc')");
  assert.match(elevation(ctx, 'a'), /Elevation A · Aluminium building · 20\.0 m wide × 25\.0 m long · Roof pitch 18° · PVC roof and walls/);
});

test('aluminium doors: pedestrian, steel roller and PVC sliding, with references, sizes and the fire exit note', () => {
  const ctx = loadApp();
  aluminiumProject(ctx, { height: '5.4' });
  const html = controlsMarkup(ctx, 'a');
  assert.match(html, /＋ Pedestrian door/); assert.match(html, /＋ Steel roller door/); assert.match(html, /＋ PVC sliding door/);
  assert.match(html, /Delete opening/);
  assert.match(html, /Fire exits are added automatically when you confirm the design, shown as FE1, FE2 and so on\./);
  assert.ok(!/Casement window/.test(html) && !/Double door/.test(html));
  ctx.run("buildingDesignAddAluminiumDoor('personnel');buildingDesignAddAluminiumDoor('roller');buildingDesignAddAluminiumDoor('sliding');buildingDesignAddAluminiumDoor('roller')");
  const doors = geometry(ctx).doors;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(doors.map(d => d.ref))), ['PD1', 'RD1', 'SD1', 'RD2']);
  const pd = doors[0], rd = doors[1], sd = doors[2];
  assert.strictEqual(pd.type, 'personnel'); assert.strictEqual(pd.width, 1); assert.strictEqual(pd.height, 2.1);
  assert.strictEqual(rd.type, 'roller'); assert.strictEqual(rd.width, 4); assert.strictEqual(rd.height, 4);
  assert.strictEqual(sd.type, 'roller'); assert.strictEqual(sd.subtype, 'pvc-sliding'); assert.strictEqual(sd.width, 3); assert.strictEqual(sd.height, 3.2);
  assert.strictEqual(new Set(doors.map(d => d.id)).size, 4, 'unique ids');
  assert.ok(doors.every(d => /^(rd|pd)\d+$/.test(d.id)));
  assert.ok(doors.every(d => d.wall === 'front'));
  assert.strictEqual(ctx.run('buildingDesignDoorName(activeBuildingDesign.geometry.doors[2])'), 'PVC sliding door 1');
  assert.strictEqual(ctx.run('buildingDesignDoorName(activeBuildingDesign.geometry.doors[1])'), 'Steel roller door 1');
  assert.strictEqual(ctx.run('buildingDesignPlanOpeningRef(activeBuildingDesign.geometry.doors[2])'), 'SD1');
  const svg = elevation(ctx, 'a');
  assert.match(svg, /class="bd-opening-label">SD1</); assert.match(svg, /class="bd-opening-label">RD1</); assert.match(svg, /class="bd-opening-label">PD1</);
  assert.match(svg, /class="bd-pvc-sliding"/);
  assert.match(svg, /class="bd-pvc-sliding-split"/);
  assert.ok((svg.match(/class="bd-pvc-curtain-line"/g) || []).length >= 6);
  assert.match(controlsMarkup(ctx, 'a'), /Openings on this elevation/);
  // A low building caps the roller and sliding door below the eaves.
  const ctx2 = loadApp();
  aluminiumProject(ctx2, { height: '3.4' });
  ctx2.run("buildingDesignAddAluminiumDoor('roller');buildingDesignAddAluminiumDoor('sliding')");
  const low = geometry(ctx2).doors;
  assert.ok(low.every(d => d.height <= 3.2 + 1e-9), JSON.stringify(low.map(d => d.height)));
  assert.strictEqual(ctx2.run('buildingDesignIssues(activeBuildingDesign.geometry).length'), 0);
});

test('aluminium: no skylight or solar anywhere', () => {
  const ctx = loadApp();
  const p = aluminiumProject(ctx);
  const html = controlsMarkup(ctx, 'plan');
  assert.ok(!/Add a roof opening/.test(html) && !/＋ Skylight/.test(html) && !/Solar panels/.test(html) && !/Fill roof with solar/.test(html));
  assert.match(html, /Skylights and solar panels are not available on PVC-roofed aluminium buildings\./);
  ctx.run('buildingDesignAddSkylight();buildingDesignAddSolarArray();buildingDesignFillRoofSolar()');
  assert.strictEqual(geometry(ctx).skylights.length + geometry(ctx).solarArrays.length, 0);
  p.geometry.skylights = [{ id: 'sk1', ref: 'S1', type: 'skylight', width: 1, length: 2, offsetX: 1, offsetY: 1 }];
  assert.strictEqual(ctx.run('buildingDesignSourceGeometry(state.projects[0]).geometry.skylights.length'), 0);
  assert.ok(!/bd-plan-skylight|bd-plan-solar/.test(plan(ctx)));
});

test('aluminium elevations: 18 degree pitch, pale translucent PVC roof, aluminium columns, doors and the bay caption', () => {
  const ctx = loadApp();
  const p = aluminiumProject(ctx);
  ctx.run("buildingDesignAddAluminiumDoor('roller');buildingDesignAddAluminiumDoor('personnel')");
  let svg = elevation(ctx, 'a');
  assert.match(svg, /data-mode="aluminium"/);
  assert.match(svg, /class="bd-alu-roof"/);
  assert.match(svg, /class="bd-pitch-label">18°</);
  assert.match(svg, /INDICATIVE RIDGE 8\.65 m/);
  assert.strictEqual((svg.match(/class="bd-alu-column"/g) || []).length, 2, 'end columns on the gable');
  assert.match(svg, /Aluminium frame at each bay · 5 bays of 5\.0 m along the 25\.0 m length/);
  assert.match(svg, /20\.0 m overall width/);
  // Gable C works the same.
  assert.match(elevation(ctx, 'c'), /class="bd-pitch-label">18°</);
  // Sidewalls: a frame post at each 5 m bay, labels and the frame lines showing through the roof.
  svg = elevation(ctx, 'b');
  assert.strictEqual((svg.match(/class="bd-alu-column"/g) || []).length, 6);
  assert.strictEqual((svg.match(/>B\d+ 5\.0 m</g) || []).length, 5);
  assert.strictEqual((svg.match(/class="bd-alu-frame-line"/g) || []).length, 4);
  assert.match(svg, /25\.0 m overall length/);
  assert.ok(!/bd-pitch-label/.test(svg));
  // Roof drawn with a pale tint at 55 percent in CSS.
  assert.match(read('building-layout.css'), /\.bd-alu-roof\{fill:#d4ecdc;fill-opacity:\.55/);
  // Plan.
  const planSvg = plan(ctx);
  assert.match(planSvg, /data-mode="aluminium"/);
  assert.match(planSvg, /SD PVC sliding door/);
  assert.match(planSvg, /Plan · Aluminium building · Roof pitch 18° · 5 bays of 5 m/);
  assert.strictEqual(p.facts.roofPitch, '18');
});

test('aluminium buildings of every use get fire exits automatically on Confirm design', () => {
  const uses = ['Warehousing and general storage', 'Distribution and logistics', 'Manufacturing or factory use', 'Workshop or vehicle repair', 'Indoor sports or leisure use', 'Other industrial or commercial use', 'Retail unit', 'Office', ''];
  for (const use of uses) {
    const ctx = loadApp();
    const p = aluminiumProject(ctx, { buildingUse: use });
    ctx.run("buildingDesignAddAluminiumDoor('roller')");
    assert.strictEqual(ctx.run('pcFireExitIsIndustrial(state.projects[0])'), true, 'eligible: ' + use);
    confirm(ctx);
    const exits = fireExits(ctx);
    assert.ok(exits.length >= 1, 'fire exits for use "' + use + '"');
    assert.ok(exits.every(d => /^FE\d+$/.test(d.ref)));
    assert.ok(exits.every(d => d.baySide === 'left' || d.baySide === 'right' || d.rollerSide), 'left and right bay controls, as steel');
    // Bays are exactly 5 m so the fire exits sit beside real frame posts.
    assert.ok(ctx.run('pcBgColumns(state.projects[0])').right.every((c, i, list) => i === 0 || Math.abs(c - list[i - 1] - 5) < 1e-6));
    if (use === 'Indoor sports or leisure use') {
      assert.match(controlsMarkup(ctx, 'a'), /Fire exit side|bd-fire-side-controls/);
      assert.match(elevation(ctx, exits[0].wall === 'front' ? 'a' : exits[0].wall === 'right' ? 'b' : exits[0].wall === 'back' ? 'c' : 'd'), /bd-auto-fire-door/);
      assert.match(ctx.run('buildingDesignHelperMarkup(activeBuildingDesign)'), /fire exits to your drawing/);
    }
  }
  // An aluminium building confirmed before these rules: the leisure use had no fire exits; it does now.
  const ctx = loadApp();
  aluminiumProject(ctx, { buildingUse: 'Indoor sports or leisure use' });
  assert.strictEqual(ctx.run("pcFireExitIsIndustrial({facts:{buildingUse:'Indoor sports or leisure use',buildingType:'Free-standing building'}})"), true);
});

test('aluminium settings survive Undo, Redo and Reset and Save draft', () => {
  const ctx = loadApp();
  const p = aluminiumProject(ctx);
  ctx.run('buildingDesignSetAluminiumWidth(30);buildingDesignSetAluminiumBaySize(4)');
  assert.strictEqual(geometry(ctx).width, 30); assert.strictEqual(geometry(ctx).length, 24);
  ctx.run('buildingDesignUndo()');
  assert.strictEqual(p.buildingDesign.aluminium.baySize, 5); assert.strictEqual(geometry(ctx).length, 25); assert.strictEqual(p.facts.length, '25');
  ctx.run('buildingDesignUndo()');
  assert.strictEqual(p.buildingDesign.aluminium.width, 20); assert.strictEqual(p.facts.width, '20'); assert.strictEqual(geometry(ctx).width, 20);
  assert.strictEqual(state(ctx).dirty, false, 'back to the saved design');
  ctx.run('buildingDesignRedo()');
  assert.strictEqual(p.buildingDesign.aluminium.width, 30);
  ctx.run('buildingDesignReset()');
  assert.strictEqual(p.buildingDesign.aluminium.width, 20); assert.strictEqual(geometry(ctx).width, 20);
  ctx.run('buildingDesignSetAluminiumEaves(4.4);saveBuildingDesignDraft()');
  assert.strictEqual(p.buildingDesign.status, 'draft');
  assert.strictEqual(p.geometry.eaveHeight, 4.4);
  assert.strictEqual(p.buildingDesign.aluminium.eaveHeight, 4.4, 'settings stay after saving the design');
  assert.strictEqual(p.buildingDesign.baySpacing, 5);
});

// ---------------------------------------------------------------------------------------------------------------
// d) Steel is unchanged
test('steel building: same controls, no pitch arc, skylight and solar available, fire exits on Confirm design', () => {
  const ctx = loadApp();
  const p = start(ctx, { buildingType: 'Free-standing building', width: '30', length: '60', height: '8' });
  assert.strictEqual(ctx.run('buildingDesignMode(state.projects[0])'), 'steel');
  assert.ok(!p.buildingDesign || (!p.buildingDesign.canopy && !p.buildingDesign.aluminium));
  assert.strictEqual(p.facts.roofPitch, '10', 'steel keeps the project roof pitch');
  const html = controlsMarkup(ctx, 'b');
  assert.match(html, /Add an opening/);
  for (const label of ['＋ Roller door', '＋ Personnel door', '＋ Double door', '＋ Casement window', 'Delete opening', 'Find an opening']) assert.ok(html.includes(label), label);
  assert.match(html, /RAL 9002/); assert.match(html, /RAL 7016/);
  assert.ok(!/Frame<\/div>|bd-seg|Walls<\/div>|Add a wall|White PVC/.test(html));
  assert.match(html, /<p>Right sidewall · \d+ bays<\/p>/);
  const planHtml = controlsMarkup(ctx, 'plan');
  assert.match(planHtml, /＋ Skylight/); assert.match(planHtml, /＋ Solar panels/); assert.match(planHtml, /Fill roof with solar/);
  ctx.run("activeBuildingDesign.view='plan';buildingDesignAddSkylight()");
  assert.strictEqual(geometry(ctx).skylights.length, 1, 'skylights still work on steel');
  ctx.run('buildingDesignAddSolarArray()');
  assert.strictEqual(geometry(ctx).solarArrays.length, 1);
  const svg = elevation(ctx, 'a');
  assert.ok(!/bd-pitch|data-mode=|bd-ground-line|bd-alu-|bd-canopy-/.test(svg), 'steel elevation has none of the new drawing parts');
  assert.match(svg, /class="bd-wall"/);
  assert.ok(!/data-mode=/.test(plan(ctx)));
  ctx.run("activeBuildingDesign.view='b';buildingDesignAddDoor('roller');buildingDesignAddDoor('personnel')");
  confirm(ctx);
  assert.ok(fireExits(ctx).length >= 1, 'fire exits on Confirm design');
  // Fire exits for every enclosed use, steel too (sports and leisure).
  assert.strictEqual(ctx.run("pcFireExitIsIndustrial({facts:{buildingUse:'Indoor sports or leisure use',buildingType:'Free-standing building'}})"), true);
  assert.strictEqual(ctx.run("pcFireExitIsIndustrial({facts:{buildingType:'Extension to an existing building'}})"), true);
  assert.strictEqual(ctx.run('pcFireExitIsIndustrial({facts:{}})'), true);
});

// ---------------------------------------------------------------------------------------------------------------
// e) Report drawings match Building Design
const reportView = (svg, key) => svg.split(`<g data-report-view="${key}"`)[1].split('<g data-report-view="')[0];
function saveConfirmedCopy(ctx) { confirm(ctx); }

test('report drawing, canopy: exact pitch (22, 18, 10, 5) and ridge from Building Design, not a fixed 10 degrees', () => {
  const cases = [
    { design: { frame: 'steel', roof: 'pvc', hardRoofPitch5: false }, pitch: 22 },
    { design: { frame: 'aluminium', roof: 'pvc', hardRoofPitch5: false }, pitch: 18 },
    { design: { frame: 'steel', roof: 'hard', hardRoofPitch5: false }, pitch: 10 },
    { design: { frame: 'steel', roof: 'hard', hardRoofPitch5: true }, pitch: 5 }
  ];
  for (const c of cases) {
    const ctx = loadApp();
    const p = canopyProject(ctx, { canopy: { ...c.design, walls: { front: false, right: false, back: false, left: false } } });
    confirm(ctx);
    const svg = ctx.buildingDrawingSVG(p);
    assert.ok(svg.includes('data-report-source="building-design"'), 'uses the shared report renderer');
    assert.ok(!/Saddle canopy|canopy roof material\/pitch has not yet been confirmed/.test(svg), 'the old hard-coded canopy sheet is gone');
    const pitches = [...svg.matchAll(/data-report-pitch="(\d+)"/g)].map(m => Number(m[1]));
    assert.deepStrictEqual(pitches, [c.pitch, c.pitch], 'pitch arc on A and C at ' + c.pitch);
    const ridge = ridgeFor(20, 6, c.pitch);
    assert.ok(near(p.geometry.ridgeHeight, ridge), 'geometry ridge');
    for (const key of ['a', 'b', 'c', 'd']) assert.ok(reportView(svg, key).includes(`INDICATIVE RIDGE ${ridge.toFixed(2)} m`), `${c.pitch}° elevation ${key} ridge ${ridge.toFixed(2)}`);
    assert.ok(new RegExp('>' + c.pitch + '°<').test(svg));
    assert.match(svg, new RegExp(`Canopy · ${c.design.frame === 'aluminium' ? 'Aluminium' : 'Steel'} frame · ${c.design.roof === 'hard' ? 'Hard' : 'PVC'} roof · Roof pitch ${c.pitch}° · No walls`));
    assert.ok(!/Skylight|PV Solar array/.test(svg), 'legend has no skylight or solar');
    assert.ok(!/data-report-opening/.test(svg), 'no doors or fire exits on an open canopy');
    // The Building Design page shows the same pitch and ridge.
    assert.match(elevation(ctx, 'a'), new RegExp(`bd-pitch-label">${c.pitch}°<`));
    assert.match(elevation(ctx, 'a'), new RegExp(`INDICATIVE RIDGE ${ridge.toFixed(2)} m`));
  }
});

test('report drawing, canopy: open sides draw posts and roof only, walled sides draw the wall, doors and fire exits', () => {
  const ctx = loadApp();
  const p = canopyProject(ctx, { canopy: { frame: 'steel', roof: 'pvc', hardRoofPitch5: false, walls: { front: false, right: true, back: false, left: false } } }, 'b');
  ctx.run("buildingDesignAddDoor('roller');buildingDesignAddDoor('personnel')");
  confirm(ctx);
  const exits = fireExits(ctx);
  assert.ok(exits.length >= 1 && exits.every(d => d.wall === 'right'));
  const svg = ctx.buildingDrawingSVG(p);
  const a = reportView(svg, 'a'), b = reportView(svg, 'b'), c = reportView(svg, 'c'), d = reportView(svg, 'd');
  for (const open of [a, c, d]) {
    assert.match(open, /data-side="open"/);
    assert.ok(!/data-report-opening/.test(open), 'no doors or fire exits on an open side');
    assert.ok(!/fill="#ffffff" stroke="#101828" stroke-width="1.3"/.test(open), 'no wall rectangle on an open side');
  }
  assert.match(a, /data-report-pitch="22"/);
  assert.match(b, /data-side="wall"/);
  assert.match(b, /fill="#ffffff" stroke="#101828" stroke-width="1.3"/);
  const refs = [...b.matchAll(/data-report-opening="([^"]*)"/g)].map(m => m[1]);
  assert.ok(refs.includes('R1') || refs.some(r => /^R/.test(r)), 'the roller door is drawn on the walled side: ' + refs);
  assert.ok(refs.some(r => /^FE\d+$/.test(r)), 'fire exits are drawn on the walled side');
  // Same door and fire exit labels as Building Design.
  const bd = [...elevation(ctx, 'b').matchAll(/class="bd-opening-label[^"]*">([^<]+)</g)].map(m => m[1]).sort();
  const shown = [...b.matchAll(/data-report-opening="[^"]*" data-wall="right"><[^>]*>.*?<text[^>]*>([^<]+)<\/text><\/g>/g)].map(m => m[1]);
  assert.deepStrictEqual(refs.length, bd.length, 'same number of doors and fire exits as Building Design');
  assert.ok(bd.every(label => shown.includes(label) || refs.includes(label)), 'same labels: ' + bd + ' vs ' + refs);
  // Plan: open sides dashed, the wall solid, posts drawn, doors and fire exits on the walled side only.
  const planPart = svg.split('<g data-report-view="a"')[0];
  assert.deepStrictEqual([...planPart.matchAll(/data-report-edge="(\w+)" data-side="(\w+)"/g)].map(m => m[1] + ':' + m[2]), ['front:open', 'right:wall', 'back:open', 'left:open']);
  assert.ok((planPart.match(/data-report-post="1"/g) || []).length >= 4);
  assert.ok([...planPart.matchAll(/data-report-opening="[^"]*" data-wall="(\w+)"/g)].every(m => m[1] === 'right'));
});

test('report drawing, aluminium: 18 degree pitch, translucent PVC roof, frame columns, doors, sliding door and fire exits', () => {
  const ctx = loadApp();
  const p = aluminiumProject(ctx);
  ctx.run("buildingDesignAddAluminiumDoor('roller');buildingDesignAddAluminiumDoor('sliding');buildingDesignAddAluminiumDoor('personnel')");
  confirm(ctx);
  const exits = fireExits(ctx);
  assert.ok(exits.length >= 1);
  const svg = ctx.buildingDrawingSVG(p);
  assert.deepStrictEqual([...svg.matchAll(/data-report-pitch="(\d+)"/g)].map(m => Number(m[1])), [18, 18]);
  const ridge = ridgeFor(20, 5.4, 18);
  assert.ok(near(p.geometry.ridgeHeight, ridge));
  for (const key of ['a', 'b', 'c', 'd']) assert.ok(reportView(svg, key).includes(`INDICATIVE RIDGE ${ridge.toFixed(2)} m`), 'elevation ' + key);
  for (const key of ['a', 'b', 'c', 'd']) assert.match(reportView(svg, key), /fill-opacity="0\.55"/, 'translucent pale PVC roof ' + key);
  assert.strictEqual((reportView(svg, 'a').match(/fill="#e6e9ee" stroke="#8a94a3"/g) || []).length, 2, 'gable end columns');
  assert.strictEqual((reportView(svg, 'b').match(/fill="#e6e9ee" stroke="#8a94a3"/g) || []).length, 6, 'a column at each 5 m bay');
  const a = reportView(svg, 'a');
  assert.match(a, /data-report-opening="RD1"/); assert.match(a, /data-report-opening="SD1"/); assert.match(a, /data-report-opening="PD1"/);
  assert.match(a, />SD1</);
  for (const fe of exits) assert.ok(reportView(svg, { front: 'a', right: 'b', back: 'c', left: 'd' }[fe.wall]).includes(`data-report-opening="${fe.ref}"`), fe.ref + ' drawn');
  assert.match(svg, /SD PVC sliding door/);
  assert.match(svg, /Aluminium building · PVC roof and walls · Roof pitch 18°/);
  assert.ok(!/Skylight|PV Solar array/.test(svg));
  assert.match(svg, /Drawing: Aluminium building plan &amp; elevations/);
  const planPart = svg.split('<g data-report-view="a"')[0];
  assert.ok(/data-report-post="1"/.test(planPart));
  assert.match(planPart, />SD1</);
  // Same door labels and fire exit labels as the Building Design elevation.
  const bd = [...elevation(ctx, 'a').matchAll(/class="bd-opening-label[^"]*">([^<]+)</g)].map(m => m[1]).sort();
  assert.deepStrictEqual([...a.matchAll(/data-report-opening="([^"]+)"/g)].map(m => m[1]).sort(), bd);
  // Phone layout uses the same renderer.
  const narrow = ctx.buildingDrawingSVG(p, { narrow: true });
  assert.match(narrow, /data-narrow="1"/);
  assert.match(narrow, /SD PVC sliding door/);
  assert.match(narrow, /Aluminium building · PVC roof · 18° · 5 m bays/);
  assert.deepStrictEqual([...narrow.matchAll(/data-report-pitch="(\d+)"/g)].map(m => Number(m[1])), [18, 18]);
});

test('report drawing, steel: unchanged (no pitch arc, skylight and solar in the key, standard title)', () => {
  const ctx = loadApp();
  const p = start(ctx, { buildingType: 'Free-standing building', width: '30', length: '60', height: '8' });
  ctx.run("activeBuildingDesign.view='b';buildingDesignAddDoor('roller');buildingDesignAddDoor('personnel')");
  confirm(ctx);
  const svg = ctx.buildingDrawingSVG(p);
  assert.ok(svg.includes('data-report-source="building-design"'));
  assert.ok(!/data-report-pitch|data-mode=|data-report-edge|data-report-post/.test(svg));
  assert.match(svg, /Skylight/); assert.match(svg, /PV Solar array/);
  assert.match(svg, /Drawing: Preliminary plan &amp; elevations/);
  assert.match(svg, /Roof: 0 skylights · 0 solar arrays/);
  assert.ok(!/bd-types/.test(svg));
  // Steel drawings keep the structure-type free path: structureType 'canopy' on old saved geometry no longer switches steel drawings.
});

test('cache-bust: changed files carry the same version on every page', () => {
  for (const f of ['index.html', 'pricing.html', 'stage-2.html', 'privacy.html', 'terms.html']) {
    const html = read(f);
    for (const file of ['building-layout.css', 'building-layout.js', 'drawing.js', 'background-checks.js']) {
      assert.ok(html.includes(`${file}?v=bd-types-20270102a`), `${f} ${file}`);
    }
  }
});
