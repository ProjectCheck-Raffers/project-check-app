// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');

// Pull named top-level functions out of app.js so the real code runs without the whole page.
function grab(src, names) {
  return names.map(name => {
    const start = src.indexOf(`function ${name}(`);
    assert(start >= 0, name);
    let i = src.indexOf('{', start), depth = 0;
    for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
    return src.slice(start, i + 1);
  }).join('\n');
}
function load() {
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {} });
  const ctx = { console, Math, Date, JSON, document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} }, navigator: {}, setTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  const app = read('app.js');
  vm.runInContext(read('background-checks.js') + '\n' + read('building-layout.js') + '\n' + read('geometry.js') + '\n' +
    grab(app, ['projectFacts', 'projectIsSteelFreeStanding', 'stage1HasValue', 'stage1RollerFactsAreGeometryCopy', 'stage1RollerOpeningComparison']) + `
;this.h={save:buildingDesignSaveModel,setState:s=>{activeBuildingDesign=s},box:buildingDesignRollerBoxMarkup,cmp:stage1RollerOpeningComparison}`, ctx);
  ctx.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  ctx.now = () => '2026-12-29T12:00:00.000Z';
  ctx.save = () => {};
  return ctx;
}
const roller = (id, offset, extra) => ({ type: 'roller', id, ref: id.toUpperCase(), wall: 'front', offset, width: 4, height: 4.5, access: 'HGV', ...extra });
const personnel = { type: 'personnel', id: 'pd1', ref: 'P1', wall: 'right', offset: 12, width: 1, height: 2.1 };
function setup(doors, facts, bd, type) {
  const ctx = load();
  const p = { id: 'p1', stage1Complete: true, facts: { buildingType: 'Free-standing building', structure: 'Steel portal frame', buildingUse: 'warehouse', ...facts },
    history: [], geometry: { width: 50, length: 100, eaveHeight: 8, doors: doors.map(d => ({ ...d })) }, buildingDesign: bd };
  ctx.getP = () => p;
  vm.runInContext('buildingDesignRenderInteractive=()=>{};buildingDesignFingerprint=()=>null;', ctx);
  if (type) vm.runInContext(`projectIsSteelFreeStanding=()=>${type === 'steel'}`, ctx);
  const geometry = () => JSON.parse(JSON.stringify(p.geometry));
  ctx.h.setState({ geometry: geometry(), initialGeometry: geometry(), view: 'front' });
  const saveWith = d => { ctx.h.setState({ geometry: { ...geometry(), doors: d.map(x => ({ ...x })) }, initialGeometry: geometry(), view: 'front' }); return ctx.h.save('draft'); };
  return { ctx, p, saveWith };
}
const STEEL = 'steel';

test('steel: no customer count -> layout count recorded and flagged; later saves follow, including to zero', () => {
  const { p, saveWith } = setup([roller('r1', 5), roller('r2', 20), personnel], {}, undefined, STEEL);
  saveWith(p.geometry.doors);
  assert.equal(p.facts.rollerCount, '2');
  assert.equal(p.buildingDesign.rollerCountFromLayout, true);
  saveWith([roller('r1', 5), roller('r2', 20), roller('r3', 40), personnel]);
  assert.equal(p.facts.rollerCount, '3');
  saveWith([personnel]);
  assert.equal(p.facts.rollerCount, '0');
  assert.equal(p.buildingDesign.rollerCountFromLayout, true);
  assert.equal(p.facts.rollerDoors, undefined);
  assert.equal(p.facts.personnelDoors, undefined);
});

test('steel: customer-entered counts (including explicit 0) are never replaced', () => {
  for (const entered of ['3', '0', 0]) {
    const { p, saveWith } = setup([roller('r1', 5)], { rollerCount: entered, personnelDoors: '2' }, undefined, STEEL);
    saveWith(p.geometry.doors);
    assert.equal(String(p.facts.rollerCount), String(entered));
    assert.notEqual(p.buildingDesign.rollerCountFromLayout, true);
    assert.equal(p.facts.personnelDoors, '2');
  }
});

test('steel: customer roller requirements are kept and difference checks still fire', () => {
  const req = [{ width: '4', height: '4.5', access: 'HGV' }, { width: '4', height: '4.5', access: 'HGV' }, { width: '5', height: '5', access: 'Van' }];
  const { ctx, p, saveWith } = setup([roller('r1', 5)], { rollerCount: '3', rollerDoors: req, personnelDoors: '4' }, undefined, STEEL);
  saveWith(p.geometry.doors);
  assert.equal(p.facts.rollerDoors.length, 3);
  assert.equal(p.facts.personnelDoors, '4');
  const cmp = ctx.h.cmp(p, p.geometry);
  assert.equal(cmp.layoutDerived, false);
  assert(cmp.needsReview.includes('The roller-door count differs between the requirements and the drawing.'));
});

test('steel: stale geometry-copy roller facts are refreshed and personnelDoors is preserved', () => {
  const copy = [{ width: '4', height: '4.5', access: 'HGV', widthSource: 'geometry', heightSource: 'geometry' }];
  const a = setup([roller('r1', 5), roller('r2', 20)], { rollerCount: '1', rollerDoors: copy, personnelDoors: '7' }, undefined, STEEL);
  a.saveWith(a.p.geometry.doors);
  assert.equal(a.p.facts.rollerCount, '2');
  assert.equal(a.p.facts.rollerDoors.length, 2);
  assert.equal(a.p.facts.personnelDoors, '7');
  const b = setup([roller('r1', 5)], { rollerCount: '1', rollerDoors: copy }, undefined, STEEL);
  b.saveWith(b.p.geometry.doors);
  assert.equal(Object.prototype.hasOwnProperty.call(b.p.facts, 'personnelDoors'), false);
});

test('other building types are unchanged: facts still follow the layout', () => {
  const { p, saveWith } = setup([roller('r1', 5), personnel, { ...personnel, id: 'pd2', ref: 'P2', offset: 30 }], { rollerCount: '9', personnelDoors: '9' }, undefined, 'other');
  saveWith(p.geometry.doors);
  assert.equal(p.facts.rollerCount, '1');
  assert.equal(p.facts.personnelDoors, '2');
  assert.equal(p.buildingDesign.rollerCountFromLayout, undefined);
});

test('badge: layout-derived count reads "Roller doors · N drawn" with no separate requirement', () => {
  const { ctx, p, saveWith } = setup([roller('r1', 5), roller('r2', 20), roller('r3', 30), roller('r4', 40)], {}, undefined, STEEL);
  saveWith(p.geometry.doors);
  const html = ctx.h.box(p, p.geometry, 'Drawing', false, 0);
  assert(html.includes('Roller doors · 4 drawn'), html.slice(0, 400));
  assert(!/required/.test(html.split('</summary>')[0]));
  assert(!/to check|needs checking/.test(html.split('</summary>')[0]));
});

test('badge: genuine customer-entered requirements and checks are still shown', () => {
  const { ctx, p, saveWith } = setup([roller('r1', 5), roller('r2', 20)], { rollerCount: '3' }, undefined, STEEL);
  saveWith(p.geometry.doors);
  const head = ctx.h.box(p, p.geometry, 'Drawing', false, 0).split('</summary>')[0];
  assert(head.includes('3 required') && head.includes('2 drawn') && head.includes('to check'), head);
  const zero = setup([roller('r1', 5)], { rollerCount: '0' }, undefined, STEEL);
  zero.saveWith(zero.p.geometry.doors);
  assert(ctx.h.box(zero.p, zero.p.geometry, 'Drawing', false, 0).includes('0 required'));
});

test('badge: geometry-copy and a layout count with genuine requirement doors', () => {
  const copy = [{ width: '4', height: '4.5', access: 'HGV', widthSource: 'geometry', heightSource: 'geometry' }];
  const a = setup([roller('r1', 5)], { rollerCount: '1', rollerDoors: copy }, undefined, STEEL);
  a.saveWith(a.p.geometry.doors);
  assert(!/required/.test(a.ctx.h.box(a.p, a.p.geometry, 'Drawing', false, 0).split('</summary>')[0]));
});

test('Stage 1 view of the badge is not added; html cache-busts changed files', () => {
  const { ctx, p } = setup([roller('r1', 5)], {}, undefined, STEEL);
  p.stage1Complete = false;
  assert.equal(ctx.h.box(p, p.geometry, 'Drawing', false, 0), '');
  for (const f of ['index.html', 'stage-2.html', 'pricing.html', 'privacy.html', 'terms.html']) {
    assert(read(f).includes('app.js?v=fire-exits-20270101a') && read(f).includes('building-layout.js?v=fire-exits-20270101a'), f);
  }
});
