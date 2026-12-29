// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
// 29 Dec 2026: Confirm full design sits directly under Edit Building Design, and a short plain-English
// next-step note sits under the "Drag an opening" line.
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

function load(project) {
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {} });
  const ctx = { console, Math, Date, JSON, document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} }, navigator: {}, setTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('background-checks.js') + '\n' + src + `
;this.h={helper:buildingDesignHelperMarkup,setState:s=>{activeBuildingDesign=s}}`, ctx);
  ctx.esc = s => String(s == null ? '' : s);
  ctx.getP = () => project;
  ctx.save = () => {};
  return ctx;
}
const project = extra => ({ id: 'p1', facts: { buildingUse: 'warehouse', personnelDoorsAsFireExits: true }, history: [],
  geometry: { width: 50, length: 100, eaveHeight: 8, doors: [{ type: 'roller', id: 'rd1', ref: 'R1', wall: 'front', offset: 10, width: 4, height: 4 }] },
  buildingDesign: { status: 'confirmed', ...extra } });
const text = h => h.replace(/<[^>]+>/g, '');

test('helper note: before the design is confirmed, names the real Confirm Building Design button in bold', () => {
  const c = load(project());
  const h = c.h.helper({ projectId: 'p1', locked: false });
  assert.strictEqual(h, 'Add your roller doors and any other doors by clicking on the drawing. When it looks right, press <strong>Confirm Building Design</strong>.');
  assert.match(src, /onclick="confirmBuildingDesign\(\)">Confirm Building Design<\/button>/);
});

test('helper note: while re-editing, it names the Confirm design button instead', () => {
  const c = load(project());
  const h = c.h.helper({ projectId: 'p1', locked: false, editingConfirmed: true, editSource: 'drawing' });
  assert.match(h, /press <strong>Confirm design<\/strong>\.$/);
  assert.match(src, /class="btn green bd-edit-design is-editing" onclick="confirmBuildingDesign\(\)">Confirm design</);
});

test('helper note: confirmed but not full design shows the fire exit step; wording works on phone and laptop', () => {
  const p = project();
  const c = load(p);
  c.buildingDesignAutoFireDoors = () => [{ ref: 'FE1' }];
  vm.runInContext('buildingDesignAutoFireDoors=()=>[{ref:"FE1"}]', c);
  const h = c.h.helper({ projectId: 'p1', locked: true });
  assert.strictEqual(text(h), "We've added fire exits to your drawing for you. You can move each one to the left or right of its bay or roller door using the fire exit buttons. When you're happy, press Confirm full design to finish Stage 1.");
  assert.match(h, /<strong>Confirm full design<\/strong>/);
  assert.doesNotMatch(h, /on the right/);
});

test('helper note: after full design confirmed shows the complete message with real button names', () => {
  const p = project({ fullDesignConfirmed: true });
  const c = load(p);
  vm.runInContext('buildingDesignAutoFireDoors=()=>[{ref:"FE1"}]', c);
  const h = c.h.helper({ projectId: 'p1', locked: true });
  assert.strictEqual(h, 'Your design is complete. Press <strong>Continue to Project Summary</strong> to see your free Stage 1 report. You can still change things with <strong>Edit Building Design</strong>.');
  assert.match(src, />Continue to Project Summary<\/button>/);
  assert.match(src, />Edit Building Design<\/button>/);
});

test('helper note never mentions the 32 m rule, travel distance or jargon', () => {
  const p = project();
  const c = load(p);
  vm.runInContext('buildingDesignAutoFireDoors=()=>[{ref:"FE1"}]', c);
  for (const s of [{ locked: false }, { locked: false, editingConfirmed: true }, { locked: true }]) {
    const t = text(c.h.helper({ projectId: 'p1', ...s }));
    assert.doesNotMatch(t, /32|travel|distance|Approved Document|regulation|compliance/i);
  }
  const block = src.slice(src.indexOf('const BUILDING_DESIGN_HELPER_BEFORE'), src.indexOf('function buildingDesignRenderActions'));
  assert.doesNotMatch(block, /32 ?m|travel/i);
});

test('helper sits directly under the Drag an opening line, in a span so the phone rule that hides that line does not hide it', () => {
  assert.match(src, /<p>Drag an opening along the elevation or enter exact dimensions in the control panel\.<\/p><span id="buildingDesignHelper" class="bd-helper-note" role="note"><\/span>/);
  assert.match(css, /\.bd-workspace-footer p\{display:none\}/, 'existing line still hidden on phones');
  const helperRule = css.match(/\.bd-helper-note\{[^}]*\}/)[0];
  assert.doesNotMatch(helperRule, /display:none/);
  assert.doesNotMatch(css, /\.bd-helper-note\{[^}]*(#b54708|danger)/);
  assert.match(src, /buildingDesignRenderHelper\(state\)/);
});

test('Confirm full design is built into the stack under Edit Building Design, once, and not in the bottom bar', () => {
  assert.strictEqual((src.match(/id="buildingDesignConfirmFull"/g) || []).length, 2, 'active and locked variants only');
  assert.strictEqual((src.match(/<button[^>]*>Confirm full design</g) || []).length, 1);
  assert.match(src, /<span class="bd-edit-stack"><button id="buildingDesignEdit"[^>]*>Edit Building Design<\/button>'\+confirmButton\+'<\/span>/);
  const start = src.indexOf('const actions=state.locked');
  const bar = src.slice(start, src.indexOf('// 2026-11-19', start));
  assert.doesNotMatch(bar, /confirmButton|Confirm full design|buildingDesignConfirmFull/);
});

test('button states unchanged: active once confirmed, then disabled as Full design confirmed', () => {
  assert.match(src, /\?'<button type="button" class="btn secondary" id="buildingDesignConfirmFull" disabled>Full design confirmed<\/button>'/);
  assert.match(src, /\?'<button type="button" class="btn green" id="buildingDesignConfirmFull" onclick="buildingDesignConfirmFullDesign\(\)">Confirm full design<\/button>'/);
});

test('layout CSS: stack is a column under Edit on laptop and full width on phone; Edit keeps its top position', () => {
  assert.match(css, /\.bd-edit-stack\{flex:none;width:184px;display:flex;flex-direction:column/);
  assert.match(css, /\.bd-workspace-footer>div\{display:flex;align-items:flex-start/);
  assert.match(css, /\.bd-workspace-footer \.bd-edit-stack\{grid-column:1\/-1;width:auto\}/);
  assert.match(css, /\.bd-edit-slot\{display:contents\}/);
  assert.doesNotMatch(css, /:has\(\.bd-edit-slot/);
});

test('cache-bust string updated on every page that loads the changed assets', () => {
  for (const f of ['index.html', 'stage-2.html', 'pricing.html', 'privacy.html', 'terms.html']) {
    const html = read(f);
    assert.match(html, /building-layout\.css\?v=step-help-20261229d/, f);
    assert.match(html, /building-layout\.js\?v=step-help-20261229d/, f);
    assert.doesNotMatch(html, /heat-20261229b/, f);
  }
});
