// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
// 29 Dec 2026: the Edit button that was pressed stays in its spot as "Confirm design" with "Cancel editing" beside it,
// then reverts to Edit after confirming or cancelling. The bottom bar keeps only Back to Site Layout and its status.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const src = read('building-layout.js');
const css = read('building-layout.css');

function load(project, state) {
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {} });
  const ctx = { console, Math, Date, JSON, document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} }, navigator: {}, setTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('background-checks.js') + '\n' + src + `
;this.h={edit:editConfirmedBuildingDesign,cancel:cancelConfirmedBuildingDesignEdit,get:()=>activeBuildingDesign,setState:s=>{activeBuildingDesign=s}}`, ctx);
  ctx.esc = s => String(s == null ? '' : s);
  ctx.getP = () => project;
  ctx.save = () => {};
  ctx.h.setState(state);
  vm.runInContext('buildingDesignRenderInteractive=()=>{};', ctx);
  return ctx;
}
const project = () => ({ id: 'p1', facts: { buildingUse: 'warehouse' }, history: [], geometry: { width: 50, length: 100, eaveHeight: 8, doors: [] }, buildingDesign: { status: 'confirmed' } });
const lockedState = () => ({ projectId: 'p1', locked: true, baseline: { geometry: { width: 50, length: 100, doors: [] }, view: 'b' }, geometry: { width: 50, length: 100, doors: [] }, history: [], future: [] });

test('drawing Edit button remembers its spot, and cancelling clears it', () => {
  const c = load(project(), lockedState());
  c.h.edit('drawing');
  const s = c.h.get();
  assert.strictEqual(s.editingConfirmed, true);
  assert.strictEqual(s.editSource, 'drawing');
  c.h.cancel();
  assert.strictEqual(s.editSource, null);
  assert.strictEqual(s.locked, true);
});

test('side-panel Edit button remembers its spot, and cancelling clears it', () => {
  const c = load(project(), lockedState());
  c.h.edit('panel');
  assert.strictEqual(c.h.get().editSource, 'panel');
  c.h.cancel();
  assert.strictEqual(c.h.get().editSource, null);
});

test('no argument defaults to the drawing button; unknown values are not trusted', () => {
  const c = load(project(), lockedState());
  c.h.edit();
  assert.strictEqual(c.h.get().editSource, 'drawing');
  const d = load(project(), lockedState());
  d.h.edit('whatever');
  assert.strictEqual(d.h.get().editSource, 'drawing');
});

test('reconfirming clears the remembered spot', () => {
  assert.match(src, /activeBuildingDesign\.editOrigin=null;\s*activeBuildingDesign\.editSource=null;/);
});

test('each Edit button passes its own spot, and shows Confirm design plus Cancel editing in place', () => {
  assert.match(src, /bd-edit-confirmed" onclick="editConfirmedBuildingDesign\(\\'panel\\'\)">Edit confirmed design/);
  assert.match(src, /onclick="editConfirmedBuildingDesign\(\\'drawing\\'\)">Edit Building Design/);
  assert.match(src, /state\.editingConfirmed&&state\.editSource==='panel'\?'<div class="bd-edit-confirmed-slot"><button[^>]*bd-edit-confirmed is-editing" onclick="confirmBuildingDesign\(\)">Confirm design<\/button><button[^>]*onclick="cancelConfirmedBuildingDesignEdit\(\)">Cancel editing/);
  assert.match(src, /id="buildingDesignEdit" type="button" class="btn green bd-edit-design is-editing" onclick="confirmBuildingDesign\(\)">Confirm design/);
  assert.match(src, /id="buildingDesignEditCancel"[^>]*onclick="cancelConfirmedBuildingDesignEdit\(\)">Cancel editing/);
});

test('bottom bar in edit mode has no duplicate confirm or cancel; the long label is gone', () => {
  const start = src.indexOf('const actions=state.locked');
  const lines = src.slice(start, src.indexOf('// 2026-11-19', start)).split('\n');
  const at = lines.findIndex(l => l.trim() === ':editingConfirmed');
  assert.ok(at > 0);
  const editing = lines[at + 1];
  assert.match(editing, /Back to Site Layout/);
  assert.doesNotMatch(editing, /Cancel editing|confirmBuildingDesign|Confirm/);
  assert.doesNotMatch(src, /Confirm Updated Building Design/);
});

test('the page is scrolled so the pressed button does not move on screen', () => {
  assert.match(src, /buildingDesignEditAnchor/);
  assert.match(src, /window\.scrollTo\(\{left:window\.scrollX,top:window\.scrollY\+shift,behavior:'instant'\}\)/);
});

test('Cancel editing is its own last row, never absolutely positioned over other controls; Edit/Confirm size is fixed', () => {
  assert.match(css, /\.bd-edit-slot\{display:contents\}/);
  assert.match(css, /\.bd-edit-slot \.bd-edit-design\{[^}]*width:184px/);
  assert.match(css, /\.bd-edit-slot \.bd-edit-cancel\{order:99;flex:0 0 100%/);
  assert.doesNotMatch(css, /bd-edit-cancel\{[^}]*position:absolute/);
  assert.doesNotMatch(css, /:has\(\.bd-edit-slot/);
  assert.match(css, /\.bd-workspace-footer \.bd-edit-slot \.btn\{grid-column:1\/-1;width:auto/);
});

test('the pressed edit button is saved with the design so a reload keeps it in the same spot', () => {
  assert.match(src, /bd\.editSource=activeBuildingDesign\.editSource/);
  assert.match(src, /editSource=saved\.editSource==='panel'\?'panel':'drawing'/);
  assert.match(src, /editing:undefined,editSource:undefined/);
  assert.match(src, /delete bd\.editing;delete bd\.editSource/);
  const c = load(project(), lockedState());
  c.h.edit('panel');
  assert.strictEqual(c.getP().buildingDesign.editSource, 'panel');
  c.h.cancel();
  assert.strictEqual(c.getP().buildingDesign.editSource, undefined);
});

test('Stage 1 only and first-time confirmation are untouched: no Stage 2 text added, first confirm still in the bar', () => {
  assert.match(src, /Save draft/);
  assert.match(src, /Confirm Building Design<\/button>/);
  assert.doesNotMatch(src.slice(src.indexOf('function editConfirmedBuildingDesign'), src.indexOf('function cancelConfirmedBuildingDesignEdit')), /Stage 2/);
});
