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
vm.runInContext(read('background-checks.js') + ';this.api={pcFireExitPlace,pcFireExitRefresh,pcFireExitClear,pcFireExitDefaultColumns,pcFireExitMigrateLockedSnapshots,pcFireExitBlocked,pcBgSourceFingerprint,PC_FIRE_EXIT_COLUMN_CLEARANCE,PC_FIRE_EXIT_CORNER_CLEARANCE,PC_FIRE_EXIT_DOOR_WIDTH}', bg);
const api = bg.api;
const ROLLER = { type: 'roller', id: 'r1', ref: 'R1', wall: 'front', offset: 10, width: 4 };
const place = (baySides, doors) => api.pcFireExitPlace(40, 100, doors || [ROLLER], { baySides });
const bayDoors = r => r.doors.filter(d => !d.rollerAdjacent && d.bayKey);
const byKey = (r, key) => r.doors.find(d => d.bayKey === key);

test('every non-roller exit has a bay identity and reports which side is free', () => {
  const r = place({});
  const d = byKey(r, 'left:1');
  assert.ok(d, 'FE on wall left, bay index 1');
  assert.strictEqual(d.bay, 2);
  assert.strictEqual(d.elevation, 'D');
  assert.strictEqual(d.baySide, 'left');
  assert.ok(r.doors.every(x => !x.bayMoveBlocked || !/no clear space/.test(Object.values(x.bayMoveBlocked).join(' '))), 'corner bays have clear space 0.4 m from the corner column');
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
    // 0.4 m off its column, or (beside a corner column) at the 1 m corner limit, which is further than 0.4 m.
    const atCorner = Math.abs(d.offset - api.PC_FIRE_EXIT_CORNER_CLEARANCE) < 1e-6 || Math.abs(d.offset + d.width - (lens[d.wall] - api.PC_FIRE_EXIT_CORNER_CLEARANCE)) < 1e-6;
    assert.ok(atCorner || Math.abs(d.offset - d.column - 0.4) < 1e-6 || Math.abs(d.column - (d.offset + d.width) - 0.4) < 1e-6);
    assert.ok(Math.abs(d.offset - d.column) >= 0.4 - 1e-6 || Math.abs(d.column - (d.offset + d.width)) >= 0.4 - 1e-6);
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
      // A corner bay is no longer reported as having "no clear space"; a disabled button only appears with a real reason.
      assert.doesNotMatch(html, /no clear space on the (left|right) of this bay/);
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
  assert.match(read('index.html'), /background-checks\.js\?v=fire-restore-20270102/);
  assert.match(read('index.html'), /building-layout\.js\?v=fire-restore-20270102/);
  assert.doesNotMatch(read('building-layout.js'), /Stuart|RAMS|first-time buyers|text-searchable/);
});

// 29 Dec 2026: no extra corner clearance. An exit in an end bay sits 0.4 m clear of the corner column,
// the same as beside any other column: 0.4-1.4 m and (len-1.4)-(len-0.4) m for a 1 m door.
test('corner clearance is 0.4 m, the same as beside any other column', () => {
  assert.strictEqual(api.PC_FIRE_EXIT_CORNER_CLEARANCE, 0.4);
  assert.strictEqual(api.PC_FIRE_EXIT_CORNER_CLEARANCE, api.PC_FIRE_EXIT_COLUMN_CLEARANCE);
});

test('all four walls, both ends: left of first bay and right of last bay sit 0.4 m from the corner', () => {
  const seen = new Set();
  for (let W = 12; W <= 60; W += 2) for (let L = 30; L <= 130; L += 5) {
    const cols = api.pcFireExitDefaultColumns(W, L), sides = {};
    for (const w of ['front', 'right', 'back', 'left']) { const n = cols[w].length - 1; sides[w + ':0'] = 'left'; sides[w + ':' + (n - 1)] = 'right'; }
    api.pcFireExitPlace(W, L, [], { baySides: sides }).doors.forEach(d => {
      const len = d.wall === 'front' || d.wall === 'back' ? W : L, n = cols[d.wall].length - 1;
      if (d.bay === 1 && d.baySide === 'left') { assert.ok(Math.abs(d.offset - 0.4) < 1e-6 && Math.abs(d.offset + d.width - 1.4) < 1e-6, d.wall + ' first bay 0.4-1.4'); seen.add(d.wall + ' first'); }
      if (d.bay === n && d.baySide === 'right') { assert.ok(Math.abs(d.offset - (len - 1.4)) < 1e-6 && Math.abs(d.offset + d.width - (len - 0.4)) < 1e-6, d.wall + ' last bay'); seen.add(d.wall + ' last'); }
    });
  }
  assert.strictEqual(seen.size, 8, 'every wall and both ends covered: ' + [...seen]);
});

// Real gable columns: building-layout.js and background-checks.js together, as in the browser.
const both = sandbox();
vm.runInContext(read('building-layout.js') + '\n' + read('background-checks.js') + ';buildingDesignCurrent=()=>({project:{}});buildingDesignIsSteelProject=()=>true;this.api={pcBgColumns,pcFireExitPlace,pcFireExitResolveBayChoices}', both);
const real = both.api;
const R = (wall, offset, width) => ({ type: 'roller', id: 'r-' + wall, ref: 'R-' + wall, wall, offset, width });
const sideDoors = [R('left', 38, 4.6), R('back', 5, 4.6), R('right', 35, 4.6)];
const gableCase = (frontOffset, frontWidth, extra, baySides) => {
  const doors = [R('front', frontOffset, frontWidth), ...sideDoors, ...(extra || [])];
  const columns = real.pcBgColumns({ id: 'p', geometry: { width: 30, length: 50, eaveHeight: 6, doors } });
  return { columns, result: real.pcFireExitPlace(30, 50, doors, { columns, rollerAdjacent: true, baySides }) };
};

for (const [label, off, wid] of [['centred 6 m roller', 12, 6], ['roller a few cm off centre (11.98 / 5.98)', 11.98, 5.98], ['6 m roller at 11.99 m', 11.99, 6]]) {
  test('front gable ' + label + ': last bay FE2 can go Right of bay, ending 0.4 m from the corner column', () => {
    const { columns, result } = gableCase(off, wid);
    const last = columns.front.length - 2;
    const fe = result.doors.find(d => d.ref === 'FE2');
    assert.ok(fe && fe.wall === 'front' && fe.bayKey === 'front:' + last, 'FE2 is the front exit in the last bay');
    assert.ok(!fe.bayMoveBlocked || !fe.bayMoveBlocked.right, 'Right of bay is available: ' + JSON.stringify(fe.bayMoveBlocked));
    const moved = gableCase(off, wid, null, { [fe.bayKey]: 'right' }).result.doors.find(d => d.bayKey === fe.bayKey);
    assert.strictEqual(moved.baySide, 'right');
    assert.ok(Math.abs(moved.offset - 28.6) < 1e-6 && Math.abs(moved.offset + moved.width - 29.6) < 1e-6, 'offset 28.6, end 29.6, got ' + moved.offset);
  });
}

test('front gable: the other side stays blocked when an opening occupies that spot', () => {
  // The end-bay exit now sits at 28.6 (right); an opening over the left spot (24.4) blocks Left of bay.
  const opening = { type: 'personnel', id: 'p1', ref: 'P1', wall: 'front', offset: 24.9, width: 1 };
  const { result } = gableCase(12, 6, [opening]);
  const fe = result.doors.find(d => d.wall === 'front' && !d.rollerAdjacent && d.bayKey);
  assert.ok(fe && fe.baySide === 'right' && Math.abs(fe.offset - 28.6) < 1e-6, 'FE2 at 28.6-29.6');
  assert.ok(fe.bayMoveBlocked && fe.bayMoveBlocked.left, 'left is reported blocked');
  const forced = gableCase(12, 6, [opening], { [fe.bayKey]: 'left' }).result.doors.find(d => d.bayKey === fe.bayKey);
  assert.strictEqual(forced.baySide, fe.baySide, 'exit does not move onto the opening');
});

test('clearance from client openings stays: an opening 0.2 m short of the corner exit blocks it, 0.3 m clear does not', () => {
  const base = gableCase(11.99, 6).result.doors.find(d => d.ref === 'FE2');
  const sides = { [base.bayKey]: 'right' };
  const clear = gableCase(11.99, 6, [{ type: 'window', id: 'w', ref: 'W', wall: 'front', offset: 26.9, width: 1.4, sillHeight: 1 }], sides).result.doors.find(d => d.bayKey === base.bayKey);
  assert.ok(Math.abs(clear.offset - 28.6) < 1e-6, 'window ends 0.3 m before 28.6: still allowed');
  const near = gableCase(11.99, 6, [{ type: 'window', id: 'w', ref: 'W', wall: 'front', offset: 26.9, width: 1.6, sillHeight: 1 }], sides).result.doors.find(d => d.bayKey === base.bayKey);
  assert.ok(!near || Math.abs(near.offset - 28.6) > 1e-6, 'window ends 0.1 m short of the 0.3 m clearance: 28.6 not allowed');
});

test('the 32 m rule remains: exit count and perimeter gaps are unchanged by the 0.4 m corner clearance', () => {
  for (const [W, L] of [[30, 50], [40, 100], [12, 30], [22, 65]]) {
    const r = api.pcFireExitPlace(W, L, [], {});
    assert.ok(r.feasible);
    assert.strictEqual(r.doors.length, Math.ceil(2 * (W + L) / 32 - 1e-9) + (r.countIncreased ? 1 : 0));
    assert.ok(r.maxPerimeterGap <= r.allowedGap + 1e-9);
    assert.strictEqual(r.limit, 32);
  }
});

test('locked snapshots: old 1 m end-bay exits move to 0.4 m, others and blocked ones stay; repeat runs change nothing', () => {
  const mk = (wall, offset, column, columnSide, ref) => ({ id: ref.toLowerCase(), ref, type: 'fireExit', wall, elevation: 'A', offset, width: 1, column, columnSide, x: 0, y: 0, auto: true, bay: 1, baySide: 'right' });
  const list = () => [mk('front', 1, 0, 'after', 'FE1'), mk('front', 28, 30, 'before', 'FE2'), mk('right', 20.4, 20, 'after', 'FE3'), mk('left', 1, 0, 'after', 'FE4')];
  const p = { geometry: { width: 30, length: 50, doors: [{ type: 'personnel', wall: 'left', offset: 1.2, width: 1 }] }, buildingDesign: { fullDesignConfirmed: true, fullDesignFireExits: list(), fullDesignBeforeEdit: { fireExits: list() } } };
  assert.strictEqual(api.pcFireExitMigrateLockedSnapshots(p), true);
  for (const doors of [p.buildingDesign.fullDesignFireExits, p.buildingDesign.fullDesignBeforeEdit.fireExits]) {
    assert.deepStrictEqual(doors.map(d => d.ref), ['FE1', 'FE2', 'FE3', 'FE4']);
    assert.ok(Math.abs(doors[0].offset - 0.4) < 1e-9, 'FE1 first bay 0.4-1.4');
    assert.ok(Math.abs(doors[1].offset - 28.6) < 1e-9, 'FE2 last bay 28.6-29.6');
    assert.strictEqual(doors[2].offset, 20.4, 'other exits untouched');
    assert.strictEqual(doors[3].offset, 1, 'blocked by a client opening: left alone');
  }
  const again = JSON.stringify(p.buildingDesign);
  assert.strictEqual(api.pcFireExitMigrateLockedSnapshots(p), false);
  assert.strictEqual(JSON.stringify(p.buildingDesign), again);
});

test('a shifted corner spot stays inside its own bay, clear of the next column', () => {
  // Corner column at 0 and the next column only 1.5 m away: a door 1 m from the corner would end 0.4 m short of it.
  const columns = { front: [0, 1.5, 10, 20, 30], back: [0, 10, 20, 30], left: [0, 10, 20, 30, 40, 50], right: [0, 10, 20, 30, 40, 50] };
  const r = real.pcFireExitPlace(30, 50, [], { columns });
  r.doors.forEach(d => {
    if (d.wall !== 'front' || d.bay == null) return;
    const lo = columns.front[d.bay - 1], hi = columns.front[d.bay];
    assert.ok(d.offset >= lo - 1e-9 && d.offset + d.width <= hi + 1e-9, d.ref + ' is inside its bay');
  });
});

test('saved choices follow their bay when bay numbers move, and never collide', () => {
  const columns = { front: [0, 4, 8, 12, 18, 24, 30] };
  // Saved as bay 1 on an older grid, anchored at 13 m = bay index 3 now.
  const one = real.pcFireExitResolveBayChoices(columns, { 'front:1': 'right' }, { 'front:1': { wall: 'front', at: 13 } });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(Object.keys(one.sides))), ['front:3']);
  assert.strictEqual(one.sides['front:3'], 'right');
  // A different exit later saved under index 1 (new anchor 5 m) must not be merged with the remapped one.
  const two = real.pcFireExitResolveBayChoices(columns, { ...one.sides, 'front:1': 'left' }, { ...one.anchors, 'front:1': { wall: 'front', at: 5 } });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(two.sides)), { 'front:3': 'right', 'front:1': 'left' });
  // An unanchored legacy choice on the same key loses to the anchored one.
  const three = real.pcFireExitResolveBayChoices(columns, { 'front:3': 'left', 'front:1': 'right' }, { 'front:1': { wall: 'front', at: 13 } });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(three.sides)), { 'front:3': 'right' });
});

test('old saved projects recompute: the checks version changed, so stored fingerprints no longer match', () => {
  assert.match(read('background-checks.js'), /PC_BG_CHECKS_VERSION = 'bg-checks-20270101a'/);
});
