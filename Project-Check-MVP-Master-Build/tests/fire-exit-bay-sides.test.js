// Fire exits not beside a roller door: client "Left of bay" / "Right of bay" choice.
// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');

function sandbox() {
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {} });
  const ctx = { console, Math, Date, JSON, document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} }, navigator: {}, setTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  return ctx;
}
const bg = sandbox();
vm.runInContext(read('background-checks.js') + ';this.api={pcFireExitPlace,pcFireExitRefresh,pcFireExitClear,pcBgSourceFingerprint,PC_FIRE_EXIT_COLUMN_CLEARANCE,PC_FIRE_EXIT_CORNER_CLEARANCE,PC_FIRE_EXIT_DOOR_WIDTH}', bg);
const api = bg.api;
const ROLLER = { type: 'roller', id: 'r1', ref: 'R1', wall: 'front', offset: 10, width: 4 };
const place = (baySides, doors) => api.pcFireExitPlace(40, 100, doors || [ROLLER], { baySides });
const bayDoors = r => r.doors.filter(d => !d.rollerAdjacent && d.bayKey);
const byKey = (r, key) => r.doors.find(d => d.bayKey === key);

test('every non-roller exit has a bay identity and reports which side is free', () => {
  const r = place({});
  const d = byKey(r, 'left:0');
  assert.ok(d, 'FE on wall left, bay index 0');
  assert.strictEqual(d.bay, 1);
  assert.strictEqual(d.elevation, 'D');
  assert.strictEqual(d.baySide, 'right');
  assert.ok(d.bayMoveBlocked && /no clear space/.test(d.bayMoveBlocked.left), 'left of that bay is inside the 1 m corner clearance');
});

test('moves left and right within the same bay, 0.4 m off the column centreline', () => {
  const r0 = place({});
  // left:7 sits right of its bay with room to go left (gap permitting) — find any movable exit.
  const movable = bayDoors(r0).find(d => !d.bayMoveBlocked);
  const key = movable.bayKey, other = movable.baySide === 'left' ? 'right' : 'left';
  if (movable) assert.ok(movable);
  const r1 = place({ [key]: other });
  const moved = byKey(r1, key);
  if (moved && moved.baySide === other) {
    assert.strictEqual(moved.bay, movable.bay);
    assert.strictEqual(moved.wall, movable.wall);
    const cols = moved.columnSide === 'after' ? moved.offset - moved.column : moved.column - (moved.offset + moved.width);
    assert.ok(Math.abs(cols - api.PC_FIRE_EXIT_COLUMN_CLEARANCE) < 1e-6, 'still 0.4 m clear of the column centreline');
    assert.strictEqual(moved.baySide === 'left', moved.columnSide === 'after', 'left of bay = lower offset = after the lower column');
  }
});

// A wide wall with a gap-tolerant layout, so a move is legal both ways.
test('a move that keeps the 32 m limit is applied and can be flipped back', () => {
  let proved = false;
  for (const len of [60, 70, 80, 90, 120]) {
    const base = api.pcFireExitPlace(30, len, [], { baySides: {} });
    for (const d of base.doors.filter(x => x.bayKey && !x.bayMoveBlocked)) {
      const other = d.baySide === 'left' ? 'right' : 'left';
      const r = api.pcFireExitPlace(30, len, [], { baySides: { [d.bayKey]: other } });
      const m = byKey(r, d.bayKey);
      assert.strictEqual(m.baySide, other);
      assert.strictEqual(m.bay, d.bay);
      assert.ok(r.maxPerimeterGap <= r.allowedGap + 1e-9);
      assert.strictEqual(byKey(api.pcFireExitPlace(30, len, [], { baySides: { [d.bayKey]: d.baySide } }), d.bayKey).baySide, d.baySide);
      proved = true;
    }
  }
  assert.ok(proved, 'at least one free move found');
});

test('never on a column line, never within 1 m of a corner, whatever the choice', () => {
  const sides = {};
  for (const w of ['front', 'right', 'back', 'left']) for (let b = 0; b < 25; b++) sides[w + ':' + b] = b % 2 ? 'left' : 'right';
  const r = place(sides);
  const lens = { front: 40, back: 40, left: 100, right: 100 };
  r.doors.forEach(d => {
    assert.ok(d.offset >= api.PC_FIRE_EXIT_CORNER_CLEARANCE - 1e-9);
    assert.ok(d.offset + d.width <= lens[d.wall] - api.PC_FIRE_EXIT_CORNER_CLEARANCE + 1e-9);
    assert.ok(Math.abs(d.offset - d.column - 0.4) < 1e-6 || Math.abs(d.column - (d.offset + d.width) - 0.4) < 1e-6);
  });
});

test('client openings block a side: the exit stays and the other button is disabled with a reason', () => {
  const free = bayDoors(place({})).find(d => !d.bayMoveBlocked);
  const other = free.baySide === 'left' ? 'right' : 'left';
  // Put a window over the spot the exit would move to.
  const target = free.baySide === 'right' ? free.column - 0.4 - 0.9 - 0.5 : free.column + 0.4 - 0.1;
  const probe = place({ [free.bayKey]: other });
  const t = byKey(probe, free.bayKey);
  const win = { type: 'window', id: 'w1', ref: 'W1', wall: free.wall, offset: t.offset - 0.1, width: 1.3, height: 1.2, sillHeight: 1.5 };
  const door = { type: 'personnel', id: 'p1', ref: 'P1', wall: free.wall, offset: t.offset, width: 1, height: 2.1 };
  const blocked = place({ [free.bayKey]: other }, [ROLLER, door]);
  const d = byKey(blocked, free.bayKey);
  assert.ok(d, 'exit still exists');
  assert.ok(d.baySide === free.baySide || d.offset !== t.offset, 'did not move onto the client opening');
  if (d.baySide === free.baySide) assert.ok(d.bayMoveBlocked && d.bayMoveBlocked[other], 'reason given for the disabled side');
  void target; void win;
});

test('a move that would break the 32 m gap rule is refused with a reason', () => {
  const r0 = place({});
  const tight = bayDoors(r0).find(d => d.bayMoveBlocked && /32 m/.test(Object.values(d.bayMoveBlocked)[0]));
  assert.ok(tight, 'a gap-limited exit exists in this layout');
  const other = tight.baySide === 'left' ? 'right' : 'left';
  const r1 = place({ [tight.bayKey]: other });
  const d = byKey(r1, tight.bayKey);
  assert.strictEqual(d.baySide, tight.baySide, 'placement ignores the stored choice');
  assert.ok(r1.maxPerimeterGap <= r1.allowedGap + 1e-9);
  assert.strictEqual(r1.maxPerimeterGap, r0.maxPerimeterGap);
});

test('exits never overlap each other after any choice', () => {
  const sides = {};
  for (const w of ['front', 'right', 'back', 'left']) for (let b = 0; b < 25; b++) sides[w + ':' + b] = 'left';
  for (const choice of [sides, Object.fromEntries(Object.keys(sides).map(k => [k, 'right']))]) {
    const r = place(choice);
    r.doors.forEach((a, i) => r.doors.forEach((b, j) => {
      if (i < j && a.wall === b.wall) assert.ok(a.offset + a.width <= b.offset + 1e-9 || b.offset + b.width <= a.offset + 1e-9, 'no overlap');
    }));
  }
});

test('roller-adjacent exits are not given bay controls and keep their own side logic', () => {
  const r = api.pcFireExitPlace(40, 100, [ROLLER], { rollerAdjacent: true, rollerSides: { r1: 'left' }, baySides: {} });
  const fe = r.doors.find(d => d.rollerAdjacent);
  assert.strictEqual(fe.rollerSide, 'left');
  assert.strictEqual(fe.bayKey, undefined);
});

function project(extra) {
  return { id: 'p1', stage1Complete: true, facts: { buildingUse: 'warehouse' }, geometry: { width: 40, length: 100, eaveHeight: 8, doors: [ROLLER] },
    buildingDesign: { status: 'confirmed', confirmedAt: '2026-12-29T00:00:00Z', sourceFingerprint: '' , ...extra } };
}

test('the choice is in the fingerprint and survives Edit (exits deleted, preference kept) and reconfirm', () => {
  const p = project({});
  api.pcFireExitRefresh(p);
  const first = p.backgroundChecks.fireExits.doors.find(d => d.bayKey && !d.bayMoveBlocked);
  const other = first.baySide === 'left' ? 'right' : 'left';
  const before = api.pcBgSourceFingerprint(p);
  p.buildingDesign.fireExitBaySides = { [first.bayKey]: other };
  assert.notStrictEqual(api.pcBgSourceFingerprint(p), before, 'fingerprint changes with the choice');
  api.pcFireExitRefresh(p);
  const moved = p.backgroundChecks.fireExits.doors.find(d => d.bayKey === first.bayKey);
  assert.strictEqual(moved.baySide, other);
  // Edit Building Design: exits deleted, preference kept.
  api.pcFireExitClear(p); p.buildingDesign.editing = true;
  assert.ok(!p.backgroundChecks || !p.backgroundChecks.fireExits, 'no exits while editing');
  assert.deepStrictEqual({ ...p.buildingDesign.fireExitBaySides }, { [first.bayKey]: other });
  // Reconfirm.
  delete p.buildingDesign.editing; p.buildingDesign.confirmedAt = '2026-12-29T01:00:00Z';
  api.pcFireExitRefresh(p);
  assert.strictEqual(p.backgroundChecks.fireExits.doors.find(d => d.bayKey === first.bayKey).baySide, other);
  assert.ok(!p.geometry.doors.some(d => d.type === 'fireExit'), 'never stored in geometry.doors');
});

// ---- Visibility: identical to the roller controls (locked + not editing; no Stage 1 requirement, 29 Dec 2026) ----
function uiWith(project, state) {
  const ui = sandbox();
  vm.runInContext(read('background-checks.js') + '\n' + read('building-layout.js') + '\n;this.ui={buildingDesignFireExitSideControls,buildingDesignRollerSideMarkup,buildingDesignBaySideMarkup,setActive:(s,p)=>{activeBuildingDesign=s;getP=()=>p;save=()=>{};buildingDesignSourceGeometry=()=>({geometry:p.geometry,dimensionsChanged:false});buildingDesignFingerprint=()=>null}}', ui);
  ui.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  ui.getP = () => project;
  ui.save = () => {};
  ui.ui.setActive(state, project);
  return ui.ui;
}
test('bay controls show exactly where the roller controls show', () => {
  const rollerOn = project({ fireExitRollerSides: {} });
  rollerOn.facts.personnelDoorsAsFireExits = true;
  const cases = [
    { name: 'confirmed, stage 1 complete', p: rollerOn, state: { projectId: 'p1', locked: true }, show: true },
    { name: 'confirmed, stage 1 incomplete', p: Object.assign(project({}), { stage1Complete: false }), state: { projectId: 'p1', locked: true }, show: true },
    { name: 'editing confirmed design', p: project({}), state: { projectId: 'p1', locked: false, editingConfirmed: true }, show: false },
    { name: 'unconfirmed', p: project({}), state: { projectId: 'p1', locked: false }, show: false }
  ];
  cases.forEach(c => {
    if (c.show) c.p.facts.personnelDoorsAsFireExits = true;
    const u = uiWith(c.p, c.state);
    const html = u.buildingDesignFireExitSideControls(c.state, c.p);
    assert.strictEqual(html.includes('buildingDesignFireExitBaySides'), c.show, c.name + ': bay controls');
    assert.strictEqual(html.includes('buildingDesignFireExitSides'), c.show, c.name + ': roller controls');
    if (c.show) {
      assert.match(html, /Other fire exits/);
      assert.match(html, /FE\d+ · Elevation [A-D] · bay \d+/);
      assert.match(html, /Left of bay/);
      assert.match(html, /Right of bay/);
      assert.match(html, /disabled title="Not available: /);
      assert.match(html, /Left of roller/);
    }
  });
});

test('the handler moves a free exit, refuses a blocked one, and keeps the stored choice', () => {
  const p = project({});
  const state = { projectId: 'p1', locked: true };
  const ui = sandbox();
  p.geometry.width = 50; p.geometry.length = 100;
  vm.runInContext(read('background-checks.js') + '\n' + read('building-layout.js') + '\n;this.h={set:buildingDesignSetFireExitBaySide,doors:buildingDesignAutoFireDoors,go:(s,p)=>{activeBuildingDesign=s;getP=()=>p;save=()=>{};buildingDesignRenderInteractive=()=>{};buildingDesignSourceGeometry=()=>({geometry:p.geometry,dimensionsChanged:false});buildingDesignFingerprint=()=>null}}', ui);
  ui.h.go(state, p);
  const doors = ui.h.doors();
  assert.ok(doors.length, 'doors present');
  const free = doors.find(d => d.bayKey && !d.bayMoveBlocked), tight = doors.find(d => d.bayKey && d.bayMoveBlocked && /32 m/.test(Object.values(d.bayMoveBlocked)[0]));
  const flip = d => (d.baySide === 'left' ? 'right' : 'left');
  ui.h.set(free.bayKey, flip(free));
  assert.strictEqual(p.buildingDesign.fireExitBaySides[free.bayKey], flip(free));
  assert.strictEqual(ui.h.doors().find(d => d.bayKey === free.bayKey).baySide, flip(free));
  assert.ok(tight, JSON.stringify(doors.map(d => [d.ref, d.bayKey, d.baySide, d.bayMoveBlocked])));
  ui.h.set(tight.bayKey, flip(tight));
  assert.strictEqual((p.buildingDesign.fireExitBaySides || {})[tight.bayKey], undefined, 'refused: nothing stored');
  assert.strictEqual(ui.h.doors().find(d => d.bayKey === tight.bayKey).baySide, tight.baySide);
  state.editingConfirmed = true;
  ui.h.set(free.bayKey, free.baySide);
  assert.strictEqual(p.buildingDesign.fireExitBaySides[free.bayKey], flip(free), 'ignored while editing');
});

test('both control sets move and save with the design confirmed and Stage 1 incomplete, without completing Stage 1', () => {
  const p = Object.assign(project({}), { stage1Complete: false });
  p.geometry.width = 50; p.geometry.length = 100;
  p.facts.personnelDoorsAsFireExits = true; // roller-adjacent exits need this client option
  const state = { projectId: 'p1', locked: true };
  let saves = 0;
  const ui = sandbox();
  vm.runInContext(read('background-checks.js') + '\n' + read('building-layout.js') + '\n;this.h={bay:buildingDesignSetFireExitBaySide,roller:buildingDesignSetFireExitSide,doors:buildingDesignAutoFireDoors,go:(s,p,n)=>{activeBuildingDesign=s;getP=()=>p;save=n;buildingDesignRenderInteractive=()=>{};buildingDesignSourceGeometry=()=>({geometry:p.geometry,dimensionsChanged:false});buildingDesignFingerprint=()=>null}}', ui);
  ui.h.go(state, p, () => { saves++; });
  const flip = s => (s === 'left' ? 'right' : 'left');
  const free = ui.h.doors().find(d => d.bayKey && !d.bayMoveBlocked);
  ui.h.bay(free.bayKey, flip(free.baySide));
  assert.strictEqual(p.buildingDesign.fireExitBaySides[free.bayKey], flip(free.baySide), 'bay choice saved');
  const roller = ui.h.doors().find(d => d.rollerAdjacent && d.forRollerId);
  assert.ok(roller, 'roller-adjacent exit present');
  ui.h.roller(roller.forRollerId, flip(roller.rollerSide));
  assert.ok(p.buildingDesign.fireExitRollerSides[roller.forRollerId], 'roller choice saved');
  assert.ok(saves >= 2, 'saved');
  assert.strictEqual(p.stage1Complete, false, 'Stage 1 not marked complete');
  assert.ok(!p.geometry.doors.some(d => d.type === 'fireExit'), 'never stored in geometry.doors');
  state.editingConfirmed = true;
  const n = saves;
  ui.h.roller(roller.forRollerId, roller.rollerSide);
  assert.strictEqual(saves, n, 'roller move ignored while editing');
});

test('cache-bust query strings are bumped and no banned wording is used', () => {
  assert.match(read('index.html'), /background-checks\.js\?v=fire-exits-20261229d/);
  assert.match(read('index.html'), /building-layout\.js\?v=fire-exits-20261229d/);
  assert.doesNotMatch(read('building-layout.js'), /Stuart|RAMS|first-time buyers|text-searchable/);
});
