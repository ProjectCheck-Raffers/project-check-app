// Stage 2 site plan: confirmed Building Design doors only, satellite background kept on wide sites with fallbacks,
// and UK-nation fire exit / travel-distance guidance (Stage 2 only). Made-up values only.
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
    replaceChildren() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {},
    querySelector() { return stubElement(); }, querySelectorAll() { return []; }, closest() { return null; }, contains() { return false; }
  };
}
// mode: 'load' = every tile / image loads, 'fail' = every tile / image errors.
function loadApp() {
  const app = stubElement();
  const store = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
  const ctx = {
    document: { querySelector: s => (s === '#app' ? app : stubElement()), querySelectorAll: () => [], getElementById: () => stubElement(), createElement: () => stubElement(), addEventListener() {}, body: stubElement(), head: stubElement(), activeElement: null },
    localStorage: store(), sessionStorage: store(), location: { hash: '', search: '', pathname: '/' }, history: { replaceState() {} },
    URLSearchParams, crypto: require('crypto').webcrypto, console, setTimeout: () => 0, clearTimeout() {},
    fetch: () => Promise.reject(new Error('offline')), alerts: [], navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, FileReader: function () {}, Blob: function () {}, atob: s => s, btoa: s => s,
    addEventListener() {}, scrollTo() {}, TextDecoder, TextEncoder
  };
  ctx.mode = 'load'; ctx.requested = [];
  ctx.Image = function () {
    const img = { naturalWidth: 256, naturalHeight: 256 };
    Object.defineProperty(img, 'src', { set(v) { ctx.requested.push(v); Promise.resolve().then(() => (ctx.mode === 'load' ? img.onload && img.onload() : img.onerror && img.onerror())); } });
    return img;
  };
  ctx.alert = m => ctx.alerts.push(m);
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  ctx.PC_REGS_RULES = RULES;
  ctx.run = code => vm.runInContext(code, ctx);
  ctx.app = app;
  ctx.setProjects = list => { ctx.__projects = list; ctx.run('state.projects=__projects'); };
  ctx.run('state.user={id:"u1",name:"Example User",company:"Example Ltd"};state.users=[state.user];');
  return ctx;
}

const ID = '11111111-2222-4333-8444-555555555555';
const LAT = 51.1, LNG = -1.1;
function footprint() {
  const dLat = 20 / 111320, dLng = 30 / (111320 * Math.cos(LAT * Math.PI / 180));
  return { corners: [{ lat: LAT - dLat / 2, lng: LNG - dLng / 2 }, { lat: LAT - dLat / 2, lng: LNG + dLng / 2 }, { lat: LAT + dLat / 2, lng: LNG + dLng / 2 }, { lat: LAT + dLat / 2, lng: LNG - dLng / 2 }] };
}
function project(nation, extraFacts = {}) {
  return {
    id: ID, owner: 'u1', name: 'Example project', address: '1 Example Road, AB1 2CD', postcode: 'AB1 2CD', status: 'Active', stage: 'Stage 1 complete',
    facts: Object.assign({
      role: 'Owner', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', length: '30', width: '20', height: '6', roofPitch: '10',
      regsNation: nation, siteLayoutStatus: 'confirmed', siteBoundaryStatus: 'confirmed', buildingPositionStatus: 'confirmed', buildingDesignStatus: 'confirmed',
      buildingDuration: 'Permanent', hazardous: 'No', peopleOver60: 'No', heated: 'No', mezzanine: 'No', base: 'Concrete slab', services: 'No', alreadyHave: ['none'],
      buildingFootprint: footprint()
    }, extraFacts),
    geometry: {
      width: 20, length: 30, height: 6,
      doors: [
        { ref: 'R1', type: 'roller', wall: 'front', offset: 2, width: 4 },
        { ref: 'P1', type: 'personnel', wall: 'right', offset: 3, width: 1 },
        { ref: 'D1', type: 'personnel', subtype: 'double', wall: 'back', offset: 3, width: 1.8 },
        { ref: 'W1', type: 'window', wall: 'left', offset: 3, width: 1.2 }
      ]
    },
    buildingDesign: { status: 'confirmed' },
    stage2: {}, evidence: [], quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 0, s2: 0 }, stage1Complete: true, stage1SummaryConfirmed: true, stage2Complete: false,
    backgroundChecks: {
      fireExits: { doors: [{ ref: 'FE1', type: 'fireExit', wall: 'left', offset: 5, width: 1 }, { ref: 'FE3', type: 'fireExit', wall: 'back', offset: 12, width: 1 }] },
      buildingRegs: { boundaryDistances: { A: 3.7, B: 0.6, C: 41.3, D: 27.9 } }
    }
  };
}

test('1) site plan data excludes auto fire exits and keeps confirmed roller, personnel and double doors', () => {
  const ctx = loadApp(), p = project('England'); ctx.setProjects([p]);
  const data = ctx.stage2SitePlanData(p);
  const refs = Array.from(data.openings).map(o => o.ref);
  assert.deepStrictEqual(refs.sort(), ['D1', 'P1', 'R1']);
  data.openings.forEach(o => { assert.notStrictEqual(o.kind, 'fire'); assert(!/^FE/.test(o.ref)); assert.strictEqual(o.kind, 'door'); });
  // saved background data is untouched
  assert.strictEqual(p.backgroundChecks.fireExits.doors.length, 2);
  // a door typed fireExit in the Building Design list is not drawn either
  p.geometry.doors.push({ ref: 'X9', type: 'fireExit', wall: 'left', offset: 1, width: 1 }, { ref: 'FE7', type: 'personnel', wall: 'left', offset: 8, width: 1 });
  assert.deepStrictEqual(Array.from(ctx.stage2SitePlanData(p).openings).map(o => o.ref).sort(), ['D1', 'P1', 'R1']);
});

test('2a) tiles step the zoom down instead of dropping the background on wide sites', async () => {
  const ctx = loadApp();
  const data = { origin: { lat: LAT, lng: LNG } };
  const W = 1200, H = 800, initialZoom = ppm => { let z = 1; while (z < 19 && 256 * 2 ** z / (40075016.686 * Math.cos(LAT * Math.PI / 180)) < ppm) z++; return z; };
  const gridAt = (ppm, z) => {
    const mLat = 111320, mLng = 111320 * Math.cos(LAT * Math.PI / 180), n = 2 ** z;
    const tx = lng => (lng + 180) / 360 * n, ty = lat => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n;
    const w = LNG - (W / 2) / ppm / mLng, e = LNG + (W / 2) / ppm / mLng, no = LAT + (H / 2) / ppm / mLat, so = LAT - (H / 2) / ppm / mLat;
    return (Math.floor(tx(e)) - Math.floor(tx(w)) + 1) * (Math.floor(ty(so)) - Math.floor(ty(no)) + 1);
  };
  let stepped = 0;
  for (let ppm = 3; ppm > 0.002; ppm *= 0.93) {
    const z0 = initialZoom(ppm);
    if (gridAt(ppm, z0) <= 36) continue;
    ctx.requested.length = 0;
    const tiles = await ctx.stage2SitePlanTiles(data, W, H, ppm, 0, 0);
    assert(tiles.length > 0, 'background kept at ppm ' + ppm);
    const zooms = ctx.requested.map(u => Number(u.split('/tile/')[1].split('/')[0]));
    assert(zooms.every(z => z < z0), 'lower zoom used');
    assert(ctx.requested.length <= 36);
    stepped++;
  }
  assert(stepped > 0, 'found at least one view whose grid exceeds 36 tiles');
});

function wireHarness(ctx, p) {
  const calls = [];
  const canvas = Object.assign(stubElement(), { width: 1200, height: 800, getContext: () => new Proxy({}, { get: (t, k) => (k === 'drawImage' ? (...a) => calls.push(a) : () => {}), set: () => true }) });
  const status = stubElement();
  ctx.document.querySelector = s => (s === '#s2SitePlanCanvas' ? canvas : s === '#s2SitePlanStatus' ? status : s === '#app' ? ctx.app : stubElement());
  ctx.document.body.contains = () => true;
  ctx.setProjects([p]);
  return { canvas, status, calls };
}
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };

test('2b) fallbacks: saved snapshot image, saved map view tiles, then the unavailable message', async () => {
  const MSG = 'Background map unavailable — supply a measured/OS site plan.';
  // snapshot image wins when live tiles fail
  let ctx = loadApp(), p = project('England', { siteLayoutMapView: { center: { lat: LAT, lng: LNG }, zoom: 17, bearing: 0, imageDataUrl: 'data:image/png;base64,AAAA' } });
  let h = wireHarness(ctx, p);
  ctx.mode = 'fail';
  // Live tiles fail, the snapshot data URL loads
  ctx.Image = function () {
    const img = { naturalWidth: 400, naturalHeight: 300 };
    Object.defineProperty(img, 'src', { set(v) { ctx.requested.push(v); Promise.resolve().then(() => (v.startsWith('data:') ? img.onload() : img.onerror())); } });
    return img;
  };
  ctx.wireStage2SitePlan(p); await settle();
  assert(ctx.requested.some(u => u.startsWith('data:image/png')));
  assert.strictEqual(h.status.textContent, '');
  assert(h.calls.length >= 1 && h.calls.some(a => a[0].naturalWidth === 400), 'snapshot drawn');

  // saved map view tiles when live tiles fail: first batch fails, later batch loads
  ctx = loadApp(); p = project('England', { siteLayoutMapView: { center: { lat: LAT, lng: LNG }, zoom: 18, bearing: 0 } });
  h = wireHarness(ctx, p);
  ctx.Image = function () {
    const img = { naturalWidth: 256, naturalHeight: 256 };
    Object.defineProperty(img, 'src', { set(v) { ctx.requested.push(v); Promise.resolve().then(() => (ctx.phase === 'fallback' ? img.onload() : img.onerror())); } });
    return img;
  };
  ctx.phase = 'live';
  ctx.run('var __orig=stage2SitePlanTiles;stage2SitePlanTiles=function(){return __orig.apply(null,arguments).then(function(t){phase="fallback";return t})}');
  ctx.wireStage2SitePlan(p); await settle();
  assert.strictEqual(h.status.textContent, 'Background from your saved Site Layout map view.');
  assert(h.calls.length > 0, 'saved view tiles drawn');

  // rotated saved view (bearing 40) is still used: tiles are north up
  ctx = loadApp(); p = project('England', { siteLayoutMapView: { center: { lat: LAT, lng: LNG }, zoom: 18, bearing: 40 } });
  h = wireHarness(ctx, p);
  ctx.Image = function () {
    const img = { naturalWidth: 256, naturalHeight: 256 };
    Object.defineProperty(img, 'src', { set(v) { ctx.requested.push(v); Promise.resolve().then(() => (ctx.phase === 'fallback' ? img.onload() : img.onerror())); } });
    return img;
  };
  ctx.phase = 'live';
  ctx.run('var __orig=stage2SitePlanTiles;stage2SitePlanTiles=function(){return __orig.apply(null,arguments).then(function(t){phase="fallback";return t})}');
  ctx.wireStage2SitePlan(p); await settle();
  assert.strictEqual(h.status.textContent, 'Background from your saved Site Layout map view.');
  assert(h.calls.length > 0, 'rotated saved view tiles drawn');

  // live tiles and saved view tiles all fail -> message (also in the catch path)
  ctx = loadApp(); p = project('England', { siteLayoutMapView: { center: { lat: LAT, lng: LNG }, zoom: 18, bearing: 40 } });
  h = wireHarness(ctx, p); ctx.mode = 'fail';
  ctx.wireStage2SitePlan(p); await settle();
  assert.strictEqual(h.status.textContent, MSG);
  assert.strictEqual(h.calls.length, 0);
  ctx = loadApp(); p = project('England'); h = wireHarness(ctx, p);
  ctx.run('stage2SitePlanTiles=function(){return Promise.reject(new Error("x"))}');
  ctx.wireStage2SitePlan(p); await settle();
  assert.strictEqual(h.status.textContent, MSG);
});

const BANNED = [/Stuart/, /first-time buyer/i, /RAMS/, /text-searchable/i, /\d\s*ha\b/, /m²/, /32 m rule/i];

test('3) fire exit guidance covers all four nations and the Stage 2 pack carries it', () => {
  const ctx = loadApp();
  const all = JSON.stringify(Array.from(ctx.s2cFireExitGuidanceLines('')));
  ['England', 'Wales', 'Scotland', 'Northern Ireland', '45 m', '25 m', '18 m', 'Technical Booklet E', 'Standard 2.9', 'Approved Document B', 'two-thirds', 'retaining wall', 'existing building', 'Need info', 'topographical or laser survey', 'racking'].forEach(t => assert(all.includes(t), t));
  BANNED.forEach(re => assert(!re.test(all), String(re)));
  const eng = JSON.stringify(Array.from(ctx.s2cFireExitGuidanceLines('England')));
  assert(eng.includes('25 m') && !eng.includes('Standard 2.9') && !eng.includes('Technical Booklet E'));

  const p = project('England'); ctx.setProjects([p]);
  const html = ctx.stage2PackSections(p, {});
  assert(html.includes('Fire exits and escape routes'));
  assert(!/32 m rule/i.test(html) && !/indicative fire exit/i.test(html) && !/one fire exit every/.test(html));
  assert(!/<li><b>FE\d/.test(html) && !/>FE[13]</.test(html));
  assert(html.includes('indicative briefing plan') && html.includes('not a formal scaled OS submission plan'));
  BANNED.slice(0, 4).forEach(re => assert(!re.test(html), String(re)));
  // the Stage 2 card keeps the guidance text; its drawing now carries the indicative exits (test 3b)
  ctx.__bg = { boundaryDistances: { A: 3.7, B: 0.6, C: 41.3, D: 27.9 }, fireExits: { doors: [{ ref: 'FE1', wall: 'left', offset: 5, width: 1 }, { ref: 'FE3', wall: 'back', offset: 12, width: 1 }], reason: '' }, otherFlags: [] };
  ctx.run('pcBackgroundChecksFor = function () { return __bg; }');
  const card = ctx.pcBackgroundChecksMarkup(p);
  assert(card.includes('Background checks on your confirmed design'), 'card shown: ' + card.slice(0, 200));
  assert(card.includes('Fire exits and escape routes') && !/32 m/.test(card), card);
});

test('3b) every drawing shows the indicative fire exits; the free Stage 1 drawing shows them too, with no Stage 2 guidance', () => {
  const ctx = loadApp(), p = project('England'); p.geometry.eaveHeight = 6; ctx.setProjects([p]);
  const doorsBefore = JSON.stringify(p.geometry.doors);
  ctx.__bg = { boundaryDistances: { A: 3.7, B: 0.6, C: 41.3, D: 27.9 }, fireExits: { doors: [{ ref: 'FE1', wall: 'left', offset: 5, width: 1 }, { ref: 'FE3', wall: 'back', offset: 12, width: 1 }], reason: '' }, otherFlags: [] };
  ctx.run('pcBackgroundChecksFor = function () { return __bg; }; pcFireExitDesignConfirmed = function () { return true; }');
  const NOTE = 'Indicative fire exit, final positions depend on internal layout and fire strategy';
  assert.strictEqual(ctx.PC_FIRE_EXIT_NOTE, NOTE, 'the one agreed wording');
  // Confirmed: the card drawing shows the exits, the key, the note and the updated label.
  const card = ctx.pcBackgroundChecksMarkup(p);
  assert(card.includes('pc-fire-exit-drawing') && card.includes('<svg'), 'drawing present in card');
  assert(card.includes('FE Fire exit') && /data-fire-exit|>FE1</.test(card), 'fire exits drawn in card');
  assert(card.includes(NOTE), 'note shown with the drawing');
  assert(card.includes('openings and indicative fire exits') && !card.includes('(customer openings)'), 'label updated');
  // The Quotations page and design summary use the same card (open drawing option too).
  assert(ctx.pcBackgroundChecksMarkup(p, { drawingOpen: true }).includes(NOTE));
  // Not stored in geometry.doors, not counted as client doors.
  assert.strictEqual(JSON.stringify(p.geometry.doors), doorsBefore);
  assert(!p.geometry.doors.some(d => d.type === 'fireExit'));
  // Stage 2 doors review drawing (default options) shows them too.
  assert(ctx.buildingDrawingSVG(p).includes('FE Fire exit'));
  // Free Stage 1 report and PDF drawing (stage1:true) match Building Design: same exits and bay labels; only the "Roof frames" caption is left out.
  assert.strictEqual(ctx.pcDrawingFireExits(p, { stage1: true }).length, 2);
  const free = ctx.buildingDrawingSVG(p, { stage1: true });
  assert(free.includes('FE Fire exit') && free.includes('>FE1<') && free.includes('>FE3<') && !/Roof frames/.test(free) && />B1 [\d.]+ m</.test(free));
  assert(ctx.buildingDrawingForScreen(p, { stage1: true }).includes('FE Fire exit'));
  // Not confirmed (or after Edit Building Design): no exits, no note, old label.
  ctx.run('pcFireExitDesignConfirmed = function () { return false; }');
  const off = ctx.pcBackgroundChecksMarkup(p);
  assert(!off.includes('FE Fire exit') && !off.includes(NOTE));
  assert(!ctx.buildingDrawingSVG(p).includes('FE Fire exit'));
  // Non-industrial: no exits stored, none drawn, no note.
  ctx.run('pcFireExitDesignConfirmed = function () { return true; }; __bg = { boundaryDistances: null, fireExits: null, otherFlags: [] }');
  const non = ctx.pcBackgroundChecksMarkup(p);
  assert(non.includes('<svg') && !non.includes('FE Fire exit') && !non.includes(NOTE));
  assert(non.includes('(customer openings)'));
});

test('3c) real design flow: exits drawn only while confirmed, cleared on edit, never in geometry.doors', () => {
  const ctx = loadApp(), p = project('England'); delete p.backgroundChecks; ctx.setProjects([p]); { const src = ctx.buildingDesignSourceGeometry(p).geometry; p.geometry.eaveHeight = src.eaveHeight; p.geometry.ridgeHeight = src.ridgeHeight; }
  const NOTE = ctx.PC_FIRE_EXIT_NOTE;
  const card = ctx.pcBackgroundChecksMarkup(p);
  const industrial = ctx.pcFireExitIsIndustrial(p);
  assert.strictEqual(industrial, true, 'every enclosed building gets fire exits');
  if (industrial) {
    assert(card.includes('FE Fire exit') && card.includes(NOTE), 'industrial confirmed shows exits and note');
    assert(!p.geometry.doors.some(d => d.type === 'fireExit'));
    p.buildingDesign.editing = true;
    const edited = ctx.pcBackgroundChecksMarkup(p);
    assert(!edited.includes('FE Fire exit') && !edited.includes(NOTE) && !(p.backgroundChecks && p.backgroundChecks.fireExits), 'cleared on edit');
  }
});

test('4) Stage 1 report does not carry the new guidance', () => {
  const ctx = loadApp(), p = project('England'); ctx.setProjects([p]);
  const html = ctx.stage1ReportMarkup(p);
  assert(!html.includes('Fire exits and escape routes'));
  assert(!html.includes('two-thirds of the direct distance'));
});
