// Gable post spacing beside roller doors (even, mirrored) -- made-up values only.
// Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {} });
const ctx = { console, Math, Date, JSON, document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener() {} },
  localStorage: { getItem: () => null, setItem() {} }, navigator: {}, setTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(DIR, 'building-layout.js'), 'utf8') + ';buildingDesignCurrent=()=>({project:{}});buildingDesignIsSteelProject=()=>true;this.api={buildingDesignGableColumnPositions,buildingDesignGridForLength}', ctx);
const api = ctx.api;
const widths = (width, doors, wall) => {
  const geometry = { width, length: 60, doors };
  const cols = api.buildingDesignGableColumnPositions(geometry, wall, api.buildingDesignGridForLength(width)).map(c => c.metres);
  return cols.slice(1).map((m, i) => Math.round((m - cols[i]) * 1000) / 1000);
};
const roller = (wall, offset, width) => ({ type: 'roller', id: 'r' + offset, wall, offset, width });

for (const wall of ['front', 'back']) {
  test(wall + ' gable: centred 6 m door in 30 m gives mirrored equal bays', () => {
    assert.strictEqual(JSON.stringify(widths(30, [roller(wall, 12, 6)], wall)), '[6,6,6,6,6]');
  });
  test(wall + ' gable: a few mm of drift in the door position does not give 6,6 | 4,4,4', () => {
    const w = widths(30, [roller(wall, 12.0001, 5.9999)], wall);
    assert.strictEqual(w.length, 5);
    assert.ok(Math.max(...w) <= 6.01);
    assert.ok(Math.abs(w[0] - w[4]) < 0.01 && Math.abs(w[1] - w[3]) < 0.01);
  });
  test(wall + ' gable: both sides of an off-centre door share one spacing and stay within 6 m', () => {
    const w = widths(30, [roller(wall, 11.6, 6)], wall);
    assert.ok(Math.max(...w) <= 6.01);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 30) < 0.01);
    const door = w.findIndex(x => Math.abs(x - 6) < 1e-6);
    const left = w.slice(0, door), right = w.slice(door + 1);
    assert.strictEqual(left.length, right.length, 'same number of bays either side of the door');
    assert.ok(Math.abs(Math.max(...left) - Math.min(...left)) < 1e-6 && Math.abs(Math.max(...right) - Math.min(...right)) < 1e-6, 'each side is even');
  });
  test(wall + ' gable: door plus jamb posts keep their own bay width', () => {
    const w = widths(30, [roller(wall, 12, 4)], wall);
    assert.ok(w.some(x => Math.abs(x - 4) < 1e-6), 'door bay is the door width');
    assert.ok(Math.max(...w) <= 6.01);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 30) < 0.01);
  });
}
test('two roller doors: gaps share one spacing and total width is kept', () => {
  const w = widths(40, [roller('front', 8, 4), roller('front', 28, 4)], 'front');
  assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 40) < 0.01);
  assert.ok(Math.max(...w) <= 6.01);
});
test('no roller door: plain even grid', () => {
  assert.strictEqual(JSON.stringify(widths(30, [], 'front')), '[5,5,5,5,5,5]');
});
test('off-centre door does not multiply posts: 40 m gable, 5 m door at 7 m', () => {
  assert.strictEqual(JSON.stringify(widths(40, [roller('front', 7, 5)], 'front')), '[3.5,3.5,5,5.6,5.6,5.6,5.6,5.6]');
});
test('50 m gable with 5 m doors at 8 m and 30 m keeps about 5 m bays', () => {
  const w = widths(50, [roller('front', 8, 5), roller('front', 30, 5)], 'front');
  assert.ok(w.length <= 10, 'at most 10 bays, got ' + w.length);
  assert.ok(Math.max(...w) <= 6.01);
  assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 50) < 0.01);
});
test('nearly centred door (11.98 m, 5.98 m wide) gives matching sides', () => {
  const w = widths(30, [roller('front', 11.98, 5.98)], 'front');
  assert.strictEqual(w.length, 5);
  assert.ok(Math.abs(w[0] - w[4]) < 0.1 && Math.abs(w[1] - w[3]) < 0.1);
  assert.ok(Math.max(...w) <= 6.1);
});
for (const wall of ['front', 'back']) {
  test(wall + ' gable: 11.99 m start, 6 m door in 30 m gives 6,6,door,6,6 (not 4,4,4)', () => {
    const w = widths(30, [roller(wall, 11.99, 6)], wall);
    assert.strictEqual(w.length, 5);
    assert.ok(w.every((x, i) => Math.abs(x - 6) < 0.05), 'bays ' + w);
    assert.strictEqual(JSON.stringify(w.map(x => x.toFixed(1))), '["6.0","6.0","6.0","6.0","6.0"]');
    assert.ok(Math.abs(w[2] - 6) < 1e-6, 'door bay unchanged');
  });
  test(wall + ' gable: exactly centred 12 m start, 6 m door gives 6,6,door,6,6', () => {
    assert.strictEqual(JSON.stringify(widths(30, [roller(wall, 12, 6)], wall)), '[6,6,6,6,6]');
  });
  test(wall + ' gable: clearly off-centre door (8 m start) stays even per side, within 6.1 m', () => {
    const w = widths(30, [roller(wall, 8, 6)], wall);
    assert.ok(Math.max(...w) <= 6.1);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 30) < 0.01);
    assert.ok(w.length > 5, 'left 8 m and right 16 m gaps need more posts than the centred case');
  });
}
