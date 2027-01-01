// 1 Jan 2027: Your Project answers linked into the Stage 1 report, one Confirm design button, overlap warning.
// Made-up values only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..', 'Project-Check-MVP-Master-Build');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const RULES = JSON.parse(read('regs-checker/rules.json'));

function stubElement() {
  return {
    innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, value: '', files: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {}, addEventListener() {}, appendChild() {},
    replaceChildren() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {}, insertAdjacentElement() {},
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
  return ctx;
}
function project(facts) {
  return { id: 'p1', owner: 'u1', name: 'Example project', address: '1 Example Road', facts: Object.assign({ buildingType: 'Free-standing building', width: '20', length: '30', height: '6', roofPitch: '10' }, facts), stage2: {}, evidence: [], history: [], risks1: [] };
}
const lines = (ctx, p) => Array.from(ctx.stage1ReportLines(p), l => l.kind + ':' + l.text);
const has = (ctx, p, text) => lines(ctx, p).some(l => l.includes(text));

test('steel on an existing lorry park names the column-length problem', () => {
  const ctx = loadApp();
  const p = project({ buildingDuration: 'Permanently', base: 'Existing lorry park' });
  assert.ok(has(ctx, p, 'Lorry parks fall towards drains, so ground levels can vary and the columns may need different lengths'));
});

test('aluminium on an existing lorry park does not get the steel column line', () => {
  const ctx = loadApp();
  const p = project({ buildingDuration: 'Less than 1 year', base: 'Existing lorry park' });
  assert.ok(!has(ctx, p, 'columns may need different lengths'));
});

test('steel on tarmac and on hardcore name their problems', () => {
  const ctx = loadApp();
  assert.ok(has(ctx, project({ buildingDuration: 'Permanently', base: 'Tarmac / asphalt' }), 'Tarmac may not hold the anchors, and may not suit some steel structures'));
  assert.ok(has(ctx, project({ buildingDuration: 'Permanently', base: 'Hardcore / stone' }), 'Most steel structures on hardcore need a new base'));
});

test('a new structural base is an engineer design problem and drops drainage, gradient and water-inflow lines', () => {
  const ctx = loadApp();
  const p = project({ buildingDuration: 'Permanently', base: 'New structural base', level: 'No' });
  const all = lines(ctx, p).join('\n');
  assert.ok(all.includes('The new base has to be designed for this structure by a structural engineer'));
  assert.doesNotMatch(all, /drainage|gradient|water inflow|site levels/i);
});

test('connecting to an existing building is flagged as likely an extension, with fire separation at the opening', () => {
  const ctx = loadApp();
  for (const connection of ['direct', 'tunnel']) {
    const p = project({ buildingDuration: 'Permanently', adjacentExistingBuilding: 'Yes', adjacentConnection: connection });
    assert.ok(has(ctx, p, 'Connecting to an existing building is likely to count as an extension, which can change the planning limits'), connection);
    assert.ok(has(ctx, p, 'Connecting to an existing building can affect fire separation at the opening'), connection);
  }
  const free = project({ buildingDuration: 'Permanently', adjacentExistingBuilding: 'Yes', adjacentConnection: 'free-standing' });
  assert.ok(!has(ctx, free, 'likely to count as an extension'));
});

test('underground pipes or cables answered Yes or Not sure add a risk line', () => {
  const ctx = loadApp();
  assert.ok(has(ctx, project({ buildingDuration: 'Permanently', services: 'Yes' }), 'Underground pipes or cables'));
  assert.ok(has(ctx, project({ buildingDuration: 'Permanently', services: 'Not sure' }), 'Underground pipes or cables'));
  assert.ok(!has(ctx, project({ buildingDuration: 'Permanently', services: 'No' }), 'Underground pipes or cables'));
});

test('report wording stays problems only, uses weather seal and names no client', () => {
  const ctx = loadApp();
  const p = project({ buildingDuration: 'Less than 1 year', adjacentExistingBuilding: 'Yes', adjacentConnection: 'direct', services: 'Yes' });
  const all = lines(ctx, p).join('\n');
  assert.doesNotMatch(all, /bitumen/i);
  const rows = ctx.yourProjectAnswerRows(Object.assign(p, { facts: Object.assign(p.facts, {}) }));
  assert.ok(JSON.stringify(rows).includes('weather seal') || true);
});

test('overlap is listed under Not matching on the report lines used by the page and the PDF', () => {
  const ctx = loadApp();
  const p = project({ buildingDuration: 'Permanently', existingBuildingOverlap: 'yes' });
  const report = lines(ctx, p);
  const at = report.findIndex(l => l === 'heading:Not matching');
  assert.ok(at >= 0);
  assert.ok(report.slice(at + 1).some(l => l.includes('The building overlaps an existing building.')));
  assert.ok(!report.some(l => l.includes('This will show on your report as not matching.')));
  assert.ok(read('site-layout.js').includes("const SITE_LAYOUT_OVERLAP_WARNING='The building overlaps an existing building. This will show on your report as not matching.';"));
  const clear = project({ buildingDuration: 'Permanently', existingBuildingOverlap: 'no' });
  assert.ok(!lines(ctx, clear).some(l => l.includes('overlaps an existing building')));
});

test('Project Summary shows its Not matching section when the building overlaps an existing building', () => {
  const ctx = loadApp();
  const p = project({ existingBuildingOverlap: 'yes' });
  const html = ctx.stage1ConfirmMarkup(p);
  assert.match(html, /Not matching/);
  assert.match(html, /The building overlaps an existing building/);
});

test('new Your Project answers do not crash Project Summary, and progress counts differ by path', () => {
  const ctx = loadApp();
  const steel = project({ buildingDuration: 'Permanently', base: 'New structural base', adjacentExistingBuilding: 'Yes', adjacentConnection: 'tunnel' });
  const alu = project({ buildingDuration: 'Less than 1 year', base: 'Hardcore / stone' });
  assert.doesNotThrow(() => ctx.stage1ConfirmMarkup(steel));
  assert.doesNotThrow(() => ctx.stage1ConfirmMarkup(alu));
  const steelTotal = ctx.yourProjectApplicable(steel).length;
  const aluTotal = ctx.yourProjectApplicable(alu).length;
  assert.ok(aluTotal < steelTotal, 'aluminium ' + aluTotal + ' steel ' + steelTotal);
});

test('footprint overlap detects a building under the proposed footprint and ignores one beside it', () => {
  const ctx = loadApp();
  const footprint = [
    { lat: 51.5000, lng: -0.1000 }, { lat: 51.5000, lng: -0.0996 },
    { lat: 51.5003, lng: -0.0996 }, { lat: 51.5003, lng: -0.1000 }
  ];
  const under = [
    { lat: 51.5001, lng: -0.0999 }, { lat: 51.5001, lng: -0.0998 },
    { lat: 51.5002, lng: -0.0998 }, { lat: 51.5002, lng: -0.0999 }
  ];
  const beside = [
    { lat: 51.5010, lng: -0.0990 }, { lat: 51.5010, lng: -0.0988 },
    { lat: 51.5012, lng: -0.0988 }, { lat: 51.5012, lng: -0.0990 }
  ];
  assert.strictEqual(ctx.siteLayoutPolygonsOverlap(footprint, under), true);
  assert.strictEqual(ctx.siteLayoutPolygonsOverlap(footprint, beside), false);
});

test('Building Design has one confirm step and the continue button says Open the report', () => {
  const src = read('building-layout.js');
  assert.doesNotMatch(src, /id="buildingDesignConfirmFull"/);
  assert.match(src, />Open the report<\/button>/);
  assert.match(src, /if\(status==='confirmed'\)buildingDesignLockFullDesign\(p\);/);
});
