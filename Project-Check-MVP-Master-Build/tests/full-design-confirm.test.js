// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');

function load(project, state, opts = {}) {
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {} });
  const ctx = { console, Math, Date, JSON, document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} }, navigator: {}, setTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('background-checks.js') + '\n' + read('building-layout.js') + `
;this.h={confirm:buildingDesignConfirmFullDesign,bay:buildingDesignSetFireExitBaySide,roller:buildingDesignSetFireExitSide,doors:buildingDesignAutoFireDoors,
 controls:buildingDesignFireExitSideControls,summary:buildingDesignFullSummaryMarkup,summaryData:buildingDesignFullSummaryData,edit:editConfirmedBuildingDesign,cancel:cancelConfirmedBuildingDesignEdit,
 setState:s=>{activeBuildingDesign=s}}`, ctx);
  ctx.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  ctx.now = () => '2026-12-29T12:00:00.000Z';
  ctx.getP = () => project;
  ctx.save = () => { ctx.saves = (ctx.saves || 0) + 1; };
  ctx.h.setState(state);
  vm.runInContext('buildingDesignRenderInteractive=()=>{};buildingDesignSourceGeometry=()=>({geometry:getP().geometry,dimensionsChanged:false});buildingDesignFingerprint=()=>null;', ctx);
  return ctx;
}
const ROLLER = { type: 'roller', id: 'rd1', ref: 'R1', wall: 'front', offset: 10, width: 4, height: 4 };
const PERSONNEL = { type: 'personnel', id: 'pd1', ref: 'P1', wall: 'right', offset: 12, width: 1, height: 2.1 };
function project(extra) {
  const p = { id: 'p1', stage1Complete: false, facts: { buildingUse: 'warehouse', personnelDoorsAsFireExits: true }, history: [],
    geometry: { width: 50, length: 100, eaveHeight: 8, doors: [{ ...ROLLER }, { ...PERSONNEL }] },
    buildingDesign: { status: 'confirmed', confirmedAt: '2026-12-29T00:00:00Z', sourceFingerprint: '', ...extra } };
  return p;
}
const flip = s => (s === 'left' ? 'right' : 'left');
const sig = doors => JSON.stringify(doors.map(d => [d.ref, d.wall, d.offset, d.bay, d.baySide, d.rollerSide]));

test('button states: Confirm full design is active once fire exits show; locked reads Full design confirmed', () => {
  const src = read('building-layout.js');
  assert.match(src, /Confirm full design/);
  assert.match(src, /Full design confirmed/);
  assert.match(src, /id="buildingDesignConfirmFull"/);
  assert.match(src, /buildingDesignFullSummaryHost/);
});

test('confirm with default positions: flag, timestamp, snapshot, history, no geometry fire exits, Stage 1 untouched', () => {
  const p = project({}), state = { projectId: 'p1', locked: true };
  const c = load(p, state);
  const before = c.h.doors();
  assert.ok(before.length > 1);
  assert.ok(c.h.controls(state, p).includes('buildingDesignFireExitBaySides'), 'controls shown before');
  c.h.confirm();
  const bd = p.buildingDesign;
  assert.strictEqual(bd.fullDesignConfirmed, true);
  assert.strictEqual(bd.fullDesignConfirmedAt, '2026-12-29T12:00:00.000Z');
  assert.strictEqual(bd.fullDesignFireExits.length, before.length);
  assert.strictEqual(sig(bd.fullDesignFireExits), sig(before));
  assert.ok(p.history.some(h => h.text === 'Full design confirmed'));
  assert.strictEqual(p.stage1Complete, false);
  assert.ok(!p.geometry.doors.some(d => d.type === 'fireExit'), 'never in geometry.doors');
  assert.strictEqual(sig(c.h.doors()), sig(before), 'drawn exits unchanged');
});

test('confirm with changed positions locks the changed positions', () => {
  const p = project({}), state = { projectId: 'p1', locked: true };
  const c = load(p, state);
  const free = c.h.doors().find(d => d.bayKey && !d.bayMoveBlocked);
  c.h.bay(free.bayKey, flip(free.baySide));
  assert.strictEqual(c.h.doors().find(d => d.bayKey === free.bayKey).baySide, flip(free.baySide));
  const roller = c.h.doors().find(d => d.rollerAdjacent && d.forRollerId);
  c.h.roller(roller.forRollerId, flip(roller.rollerSide));
  const chosen = c.h.doors();
  assert.strictEqual(chosen.find(d => d.forRollerId === roller.forRollerId).rollerSide, flip(roller.rollerSide));
  assert.ok(p.buildingDesign.fireExitBaySides[free.bayKey], 'bay choice stored');
  c.h.confirm();
  assert.strictEqual(sig(p.buildingDesign.fullDesignFireExits), sig(chosen), 'snapshot is exactly what was on screen');
});

test('controls are hidden and setters blocked while locked; a recalculation cannot move the locked exits', () => {
  const p = project({}), state = { projectId: 'p1', locked: true };
  const c = load(p, state);
  c.h.confirm();
  const locked = c.h.doors();
  const html = c.h.controls(state, p);
  assert.strictEqual(html, '');
  const free = locked.find(d => d.bayKey), roller = locked.find(d => d.rollerAdjacent && d.forRollerId);
  const saves = c.saves;
  c.h.bay(free.bayKey, flip(free.baySide));
  c.h.roller(roller.forRollerId, flip(roller.rollerSide));
  assert.strictEqual(c.saves, saves, 'nothing saved');
  assert.deepStrictEqual(p.buildingDesign.fireExitBaySides || {}, {});
  assert.deepStrictEqual(p.buildingDesign.fireExitRollerSides || {}, {});
  // Force a recalculation with a stored side choice that would otherwise move an exit.
  p.buildingDesign.fireExitBaySides = { [free.bayKey]: flip(free.baySide) };
  p.backgroundChecks.sourceFingerprint = 'stale';
  assert.strictEqual(sig(c.h.doors()), sig(locked), 'snapshot reused');
});

test('summary matches the drawn bays on each wall and lists sizes, doors and fire exits', () => {
  const p = project({}), state = { projectId: 'p1', locked: true };
  const c = load(p, state);
  assert.strictEqual(c.h.summary(p), '', 'no summary before full confirmation');
  c.h.confirm();
  const html = c.h.summary(p), d = c.h.summaryData(p);
  assert.match(html, /Full design summary/);
  assert.match(html, /50\.0 m wide × 100\.0 m long/);
  const cols = vm.runInContext('pcBgColumns', c)(p);
  d.bays.forEach(b => assert.strictEqual(b.count, cols[b.wall].length - 1, 'bay count from drawn columns on ' + b.wall));
  const r = d.rollers[0];
  assert.strictEqual(r.ref, 'R1');
  const fc = cols.front, centre = 12;
  let idx = 0; for (let i = 0; i < fc.length - 1; i++) if (centre >= fc[i]) idx = i;
  assert.match(r.bay, new RegExp('bay ' + (idx + 1) + '$|bays ' + (idx + 1) + '\\u2013'), 'roller bay from drawn gable columns');
  assert.strictEqual(d.others.length, 1);
  assert.match(html, /P1 · Personnel door · Elevation B/);
  assert.strictEqual(d.fires.length, p.buildingDesign.fullDesignFireExits.length);
  d.fires.forEach(f => {
    const door = p.buildingDesign.fullDesignFireExits.find(x => x.ref === f.ref);
    const wc = cols[door.wall], centreX = door.offset + door.width / 2;
    let k = 0; for (let i = 0; i < wc.length - 1; i++) if (centreX >= wc[i]) k = i;
    assert.strictEqual(f.bay, 'bay ' + (k + 1), f.ref + ' bay matches the drawn column bay');
    assert.ok(html.includes(f.ref + ' · Elevation ' + f.elevation));
  });
});

test('persists through reload', () => {
  const p = project({}), c = load(p, { projectId: 'p1', locked: true });
  c.h.confirm();
  const reloaded = JSON.parse(JSON.stringify(p));
  delete reloaded.backgroundChecks; // recalculated on load
  const c2 = load(reloaded, { projectId: 'p1', locked: true });
  assert.strictEqual(sig(c2.h.doors()), sig(p.buildingDesign.fullDesignFireExits));
  assert.strictEqual(c2.h.controls({ projectId: 'p1', locked: true }, reloaded), '');
  assert.match(c2.h.summary(reloaded), /Full design summary/);
});

test('confirm is refused while editing, unconfirmed, or without fire exits', () => {
  const p = project({}), c = load(p, { projectId: 'p1', locked: true, editingConfirmed: true });
  c.h.confirm();
  assert.strictEqual(p.buildingDesign.fullDesignConfirmed, undefined);
  const p2 = project({}), c2 = load(p2, { projectId: 'p1', locked: false });
  c2.h.confirm();
  assert.strictEqual(p2.buildingDesign.fullDesignConfirmed, undefined);
  const p3 = project({}); p3.facts.buildingUse = 'dwelling';
  const c3 = load(p3, { projectId: 'p1', locked: true });
  c3.h.confirm();
  assert.strictEqual(p3.buildingDesign.fullDesignConfirmed, true, 'every enclosed building now gets fire exits (1 Jan 2027)');
});

test('Edit clears the flag; Cancel restores the same locked exits; confirming the update discards them', () => {
  const p = project({}), state = { projectId: 'p1', locked: true, baseline: { geometry: JSON.parse(JSON.stringify(p.geometry)) }, history: [], future: [] };
  const c = load(p, state);
  c.h.confirm();
  const locked = sig(p.buildingDesign.fullDesignFireExits);
  c.h.edit();
  const bd = p.buildingDesign;
  assert.strictEqual(bd.fullDesignConfirmed, undefined);
  assert.strictEqual(bd.fullDesignFireExits, undefined);
  assert.strictEqual(bd.editing, true);
  assert.ok(!p.backgroundChecks || !p.backgroundChecks.fireExits, 'fire exits cleared while editing');
  assert.strictEqual(c.h.summary(p), '');
  c.h.cancel();
  assert.strictEqual(bd.fullDesignConfirmed, true, 'cancel restores the lock');
  assert.strictEqual(sig(bd.fullDesignFireExits), locked);
  assert.strictEqual(bd.editing, undefined);
  assert.strictEqual(bd.fullDesignBeforeEdit, undefined);
  assert.strictEqual(sig(c.h.doors()), locked);
  // Edit then save (reconfirm) discards the stash and the lock.
  c.h.edit();
  vm.runInContext('buildingDesignDropFullDesign', c)(bd, true);
  assert.strictEqual(bd.fullDesignBeforeEdit, undefined);
});

test('saving the design drops any full-design lock', () => {
  const src = read('building-layout.js');
  assert.match(src, /buildingDesignDropFullDesign\(p\.buildingDesign,true\)/);
});

test('cache-bust strings for the changed files', () => {
  ['index.html', 'stage-2.html'].forEach(f => {
    assert.match(read(f), /building-layout\.css\?v=progress-20261229a/);
    assert.match(read(f), /building-layout\.js\?v=fire-restore-20270102/);
    assert.match(read(f), /background-checks\.js\?v=fire-restore-20270102/);
    assert.match(read(f), /drawing\.js\?v=fire-restore-20270102/);
    assert.match(read(f), /app\.js\?v=fire-restore-20270102/);
  });
});

// ---- Roller door count: "3 required · 4 drawn" ----
function loadApp() {
  const el = () => ({ innerHTML: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => '', addEventListener() {}, appendChild() {}, querySelector: () => el(), querySelectorAll: () => [], closest: () => null, remove() {}, replaceChildren() {}, focus() {}, click() {}, scrollIntoView() {}, contains: () => false });
  const m = {}, store = { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
  const ctx = { document: { querySelector: () => el(), querySelectorAll: () => [], getElementById: () => el(), createElement: el, addEventListener() {}, body: el(), head: el(), activeElement: null },
    localStorage: store, sessionStorage: store, location: { hash: '', search: '', pathname: '/' }, history: { replaceState() {} }, URLSearchParams, crypto: require('crypto').webcrypto, console,
    setTimeout: () => 0, clearTimeout() {}, fetch: () => Promise.reject(new Error('offline')), navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, FileReader: function () {}, Blob: function () {}, atob: s => s, btoa: s => s, addEventListener() {}, scrollTo() {}, TextDecoder, TextEncoder, alert() {}, Image: function () { return {}; } };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}
test('roller count: 3 required vs 4 drawn is the real comparison; personnel, double doors and fire exits are never counted as rollers', () => {
  const ctx = loadApp();
  const roller = (i, off) => ({ type: 'roller', id: 'rd' + i, ref: 'R' + i, wall: 'front', offset: off, width: 4, height: 4, access: 'HGV' });
  const p = { id: 'p1', facts: { buildingType: 'Free-standing building', buildingUse: 'warehouse', rollerCount: '3', rollerDoors: [1, 2, 3].map(() => ({ width: '4', height: '4', access: 'HGV' })) },
    geometry: { width: 50, length: 100, eaveHeight: 8, doors: [roller(1, 2), roller(2, 10), roller(3, 18), roller(4, 26), { ...PERSONNEL, access: 'HGV' }, { type: 'personnel', subtype: 'double', id: 'pd2', ref: 'D1', wall: 'back', offset: 5, width: 1.8, height: 2.1 }],
      } };
  ctx.p = p;
  const r = vm.runInContext('stage1RollerOpeningComparison(p)', ctx);
  assert.strictEqual(r.count, '3');
  assert.strictEqual(r.drawn.length, 4, 'only the four roller doors');
  assert.ok(r.needsReview.includes('The roller-door count differs between the requirements and the drawing.'));
  // Placing fire exits never adds rollers to the drawing.
  p.buildingDesign = { status: 'confirmed', confirmedAt: 'x', sourceFingerprint: '' };
  vm.runInContext('pcFireExitRefresh(p)', ctx);
  assert.strictEqual(vm.runInContext('stage1RollerOpeningComparison(p)', ctx).drawn.length, 4);
  assert.ok(!p.geometry.doors.some(d => d.type === 'fireExit'));
  // With a matching count there is nothing to flag.
  p.facts.rollerCount = '4'; p.facts.rollerDoors.push({ width: '4', height: '4', access: 'HGV' });
  assert.ok(!vm.runInContext('stage1RollerOpeningComparison(p)', ctx).needsReview.includes('The roller-door count differs between the requirements and the drawing.'));
  // Refs are unique, so the four drawn doors are four different doors, not a duplicate.
  assert.strictEqual(new Set(r.drawn.map(d => d.id)).size, 4);
});

// ---- Stale roller requirements copied from geometry ----
const STALE_NOTES = ['The roller-door count differs between the requirements and the drawing.', 'Some requirement values were previously copied from geometry. Confirm them with the customer.',
  'The customer vehicle-door count has not been recorded.', 'Some saved roller-door requirements are missing a clear size or access type.', 'The roller-door clear sizes or access types differ between the requirements and the drawing.'];
function founderProject(complete) {
  const r = (i, w, off) => ({ type: 'roller', id: 'rd' + i, ref: 'R' + i, wall: 'front', offset: off, width: w, height: 5, access: '' });
  const copy = (w) => ({ width: String(w), height: '5', access: '', widthSource: 'geometry', heightSource: 'geometry' });
  return { id: 'p1', stage1Complete: complete, facts: { buildingType: 'Free-standing building', buildingUse: 'warehouse', rollerCount: '3', rollerDoors: [copy(4.6), copy(4.6), copy(6)] },
    geometry: { width: 50, length: 100, eaveHeight: 8, doors: [r(1, 6, 2), r(2, 4.6, 12), r(3, 6, 20), r(4, 4.6, 30), { type: 'window', id: 'w1', wall: 'back', offset: 3, width: 1, height: 1 }] } };
}
test('stale copied roller requirements (3 copied, 4 drawn) show the 4 drawn doors with no stale warnings, but still warn about missing access', () => {
  const ctx = loadApp(), p = founderProject(true);
  ctx.p = p;
  const r = vm.runInContext('stage1RollerOpeningComparison(p)', ctx);
  assert.strictEqual(r.drawn.length, 4);
  assert.strictEqual(r.requested.length, 0);
  STALE_NOTES.forEach(n => assert.ok(!r.needsReview.includes(n), n));
  assert.deepStrictEqual([...r.needsReview], ['Some drawing roller doors are missing a clear size or access type.']);
  const html = vm.runInContext('buildingDesignRollerBoxMarkup(p,p.geometry,"Drawing",false,0)', ctx);
  assert.match(html, /Roller doors · 4 drawn/);
  assert.ok(!/3 required|no requirement|copied from geometry|count differs/.test(html));
  assert.match(html, /missing a clear size or access type/);
  // Free Stage 1 keeps the comparison hidden.
  p.stage1Complete = false;
  assert.strictEqual(vm.runInContext('buildingDesignRollerBoxMarkup(p,p.geometry,"Drawing",false,0)', ctx), '');
  // Once access is recorded on every drawn door, nothing is left to flag.
  p.geometry.doors.forEach(d => { if (d.type === 'roller') d.access = 'HGV'; });
  assert.strictEqual(vm.runInContext('stage1RollerOpeningComparison(p)', ctx).needsReview.length, 0);
});
test('genuine customer requirements (including 0) still warn when they differ from the drawing', () => {
  const ctx = loadApp(), p = founderProject(true);
  ctx.p = p;
  p.geometry.doors.forEach(d => { if (d.type === 'roller') d.access = 'HGV'; });
  p.facts.rollerDoors = [1, 2, 3].map(() => ({ width: '4', height: '5', access: 'HGV' }));
  let r = vm.runInContext('stage1RollerOpeningComparison(p)', ctx);
  assert.strictEqual(r.count, '3');
  assert.ok(r.needsReview.includes('The roller-door count differs between the requirements and the drawing.'));
  // A mixed list (one customer-entered entry) is not treated as a copy.
  p.facts.rollerDoors = [{ width: '4', height: '5', access: 'HGV', widthSource: 'geometry', heightSource: 'geometry' }, { width: '4', height: '5', access: 'HGV', widthSource: 'user', heightSource: 'user' }, { width: '4', height: '5', access: 'HGV' }];
  assert.strictEqual(vm.runInContext('stage1RollerFactsAreGeometryCopy(p.facts)', ctx), false);
  // Genuine 0 is preserved.
  p.facts.rollerCount = '0'; p.facts.rollerDoors = [];
  r = vm.runInContext('stage1RollerOpeningComparison(p)', ctx);
  assert.strictEqual(r.count, '0');
  assert.ok(r.needsReview.includes('The roller-door count differs between the requirements and the drawing.'));
});
test('saving a steel free-standing design refreshes a geometry copy but keeps customer requirements', () => {
  const src = read('building-layout.js');
  assert.match(src, /stage1RollerFactsAreGeometryCopy\(buildingDesignProjectFacts\(p\)\)\)\{/);
  assert.match(src, /hadPersonnel/);
  const ctx = loadApp(), p = founderProject(true);
  ctx.p = p;
  p.facts.personnelDoors = '7';
  vm.runInContext("const h=Object.prototype.hasOwnProperty.call(p.facts,'personnelDoors'),k=p.facts.personnelDoors;if(stage1RollerFactsAreGeometryCopy(p.facts)){syncFactsFromGeometry(p);if(h)p.facts.personnelDoors=k}", ctx);
  assert.strictEqual(p.facts.rollerCount, '4');
  assert.strictEqual(p.facts.rollerDoors.length, 4);
  assert.strictEqual(p.facts.personnelDoors, '7');
});
test('full design summary: a 6 m roller at 12 m between columns at 12 and 18 is "bay 3"', () => {
  const c = load(project({}), { projectId: 'p1', locked: true });
  const text = vm.runInContext('buildingDesignDrawnBayText', c);
  const cols = { front: [0, 6, 12, 18, 24, 30] };
  assert.strictEqual(text(cols, { wall: 'front', offset: 12, width: 6 }), 'bay 3');
  assert.strictEqual(text(cols, { wall: 'front', offset: 10, width: 6 }), 'bays 2\u20133');
});
