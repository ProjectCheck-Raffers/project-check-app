// Founder rule, 29 Dec 2026: "everything should match the building design page seamlessly through the SaaS".
// Every drawing of the building (free Stage 1 report on screen, Stage 1 PDF illustration, Stage 2 drawings, the
// quotation card, Doors & drawing review, Stage 2 site plan) must show the same fire exits (FE labels and
// positions, Left/Right choices, locked full-design snapshot), doors and gable bays as the Building Design page.
// Loads the real app scripts into a Node vm with a small stand-in DOM. All values are made up.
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
const NOTE = 'Indicative fire exit, final positions depend on internal layout and fire strategy';
const OLD_NOTE = /for quotation only|full fire strategy/;
const STAGE2_ONLY = /32 m rule|one fire exit every|travel distance|travel-distance|Fire exits and escape routes|Approved Document B|Left of bay|Right of bay|Confirm full design/i;

function stubElement() {
  return {
    innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, value: '', files: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {}, addEventListener() {}, appendChild() {},
    replaceChildren() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {}, insertAdjacentHTML() {},
    querySelector() { return stubElement(); }, querySelectorAll() { return []; }, closest() { return null; }, contains() { return false; }
  };
}
function loadApp(extra = {}) {
  const app = stubElement();
  const store = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
  const ctx = {
    document: { querySelector: s => (s === '#app' ? app : stubElement()), querySelectorAll: () => [], getElementById: () => stubElement(), createElement: () => stubElement(), addEventListener() {}, body: stubElement() },
    localStorage: store(), sessionStorage: store(), location: { hash: '', search: '', pathname: '/' }, history: { replaceState() {} },
    URLSearchParams, crypto: require('crypto').webcrypto, console, setTimeout: () => 0, clearTimeout() {},
    fetch: () => Promise.reject(new Error('offline')), alerts: [], navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, FileReader: function () {}, Image: function () {}, Blob: function () {}, atob: s => s, btoa: s => s,
    addEventListener() {}, scrollTo() {}, TextDecoder, TextEncoder, ...extra
  };
  ctx.alert = m => ctx.alerts.push(m);
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) vm.runInContext(read(f), ctx, { filename: f });
  ctx.PC_REGS_RULES = RULES;
  ctx.app = app;
  ctx.run = code => vm.runInContext(code, ctx);
  ctx.setProjects = list => { ctx.__projects = list; ctx.run('state.projects=__projects'); };
  ctx.run('state.user={id:"u1",name:"Example User",company:"Example Ltd"};state.users=[state.user];buildingDesignRenderInteractive=()=>{};');
  return ctx;
}

const ID = '11111111-2222-4333-8444-555555555555', OTHER_ID = '99999999-2222-4333-8444-555555555555';
const DOORS = () => [
  { id: 'd1', ref: 'R1', type: 'roller', wall: 'front', offset: 12, width: 6, height: 4, source: 'customer' },
  { id: 'd2', ref: 'P1', type: 'personnel', wall: 'right', offset: 12, width: 1, height: 2.1, source: 'customer' },
  { id: 'd3', ref: 'W1', type: 'window', wall: 'left', offset: 20, width: 1.2, height: 1, sillHeight: 1, source: 'customer' },
  { id: 'd4', ref: 'R2', type: 'roller', wall: 'back', offset: 12, width: 6, height: 4, source: 'customer' }
];
// A confirmed industrial design, as the Building Design page leaves it: geometry from the source facts, the confirmed
// fingerprint, and the page open on the project (locked).
function confirmedDesign(ctx, facts = {}, id = ID) {
  const p = {
    id, owner: 'u1', name: 'Example project', address: '1 Example Road, AB1 2CD', postcode: 'AB1 2CD', status: 'Active', stage: 'Stage 1 complete',
    facts: { role: 'Owner', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', length: '60', width: '30', height: '8', roofPitch: '10', ...facts },
    stage2: {}, evidence: [], quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 0, s2: 0 }, stage1Complete: true, stage1SummaryConfirmed: true, stage2Complete: false
  };
  p.geometry = ctx.buildGeometry(p);
  ctx.setProjects([p]);
  p.geometry = ctx.run('buildingDesignSourceGeometry(state.projects[0]).geometry');
  p.geometry.doors = DOORS();
  p.buildingDesign = { status: 'confirmed', sourceFingerprint: ctx.run('buildingDesignFingerprint(state.projects[0],state.projects[0].geometry)') };
  open(ctx, p);
  return p;
}
function open(ctx, p) {
  ctx.run(`activeBuildingDesign={projectId:${JSON.stringify(p.id)},locked:true,editingConfirmed:false,view:'plan',zoom:1,geometry:state.projects[0].geometry,selectedDoorId:null,rotation:0,snap:true}`);
}
// What the free Stage 1 report and the PDF do: a copy of the project with a few facts overridden, plus the real project.
function stage1Copy(ctx, p) { return { ...p, facts: { ...p.facts, structure: ctx.stage1KnownValue(p, 'structure'), use: ctx.stage1KnownValue(p, 'use') } }; }

// ---- readers: Building Design page vs report sheet, compared as fractions of the wall (same positions at any scale) ----
const num = s => Number(s);
function bdElevation(ctx, p, key) {
  open(ctx, p);
  ctx.run(`activeBuildingDesign.view='${key}'`);
  const svg = ctx.run('buildingDesignElevationSvg()');
  const wall = svg.match(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="[\d.]+" class="bd-wall"\/>/);
  const x0 = num(wall[1]), w = num(wall[2]);
  const fire = {};
  for (const m of svg.matchAll(/data-fire-exit="([^"]+)"[^>]*>(?:<title>[^<]*<\/title>)?<g class="bd-leaf-door[^"]*"><rect x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)"/g)) fire[m[1]] = [(num(m[2]) - x0) / w, num(m[3]) / w];
  const labels = [...svg.matchAll(/class="bd-opening-label">([^<]+)</g)].map(m => m[1]).sort();
  const bays = [...svg.matchAll(/class="bd-bay-label">([^<]+)</g)].map(m => m[1]);
  return { fire, labels, bays };
}
function reportElevation(svg, key) {
  const part = svg.split(`<g data-report-view="${key}"`)[1].split('<g data-report-view="')[0];
  const wall = part.match(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/);
  const x0 = num(wall[1]), w = num(wall[2]);
  const fire = {}, labels = [];
  for (const m of part.matchAll(/<g data-report-opening="([^"]*)" data-wall="[^"]*"><rect x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)"/g)) {
    if (/^FE/.test(m[1])) fire[m[1]] = [(num(m[2]) - x0) / w, num(m[3]) / w]; else labels.push(m[1]);
  }
  const bays = [...part.matchAll(/>(B\d+ [\d.]+ m)</g)].map(m => m[1]);
  return { fire, labels: labels.sort(), bays };
}
const near = (a, b) => Math.abs(a - b) < 0.004;
function assertSameFire(report, bd, where) {
  assert.deepStrictEqual(Object.keys(report.fire).sort(), Object.keys(bd.fire).sort(), where + ': same FE labels');
  for (const k of Object.keys(bd.fire)) assert(near(report.fire[k][0], bd.fire[k][0]) && near(report.fire[k][1], bd.fire[k][1]), `${where}: ${k} position ${report.fire[k]} vs Building Design ${bd.fire[k]}`);
}
function assertMatchesBuildingDesign(ctx, p, svg, { bays = true, where = '' } = {}) {
  let total = 0;
  for (const key of ['a', 'b', 'c', 'd']) {
    const bd = bdElevation(ctx, p, key), rep = reportElevation(svg, key);
    assertSameFire(rep, bd, `${where} elevation ${key}`);
    total += Object.keys(bd.fire).length;
    assert.deepStrictEqual(rep.labels, bd.labels.filter(l => !/^FE/.test(l)), `${where} elevation ${key}: same door and window labels`);
    assert(bd.bays.length > 0, `${where} elevation ${key}: Building Design shows bays`);
    assert.deepStrictEqual(rep.bays, bd.bays, `${where} elevation ${key}: same bay labels`);
  }
  // Plan: same FE tags
  open(ctx, p); ctx.run("activeBuildingDesign.view='plan'");
  const plan = ctx.run('buildingDesignPlanSvg()');
  const planFE = [...plan.matchAll(/data-fire-exit="([^"]+)"/g)].map(m => m[1]).sort();
  const repPlan = svg.split('<g data-report-view="a"')[0];
  const repFE = [...repPlan.matchAll(/data-report-opening="(FE\d+)"/g)].map(m => m[1]).sort();
  assert.deepStrictEqual(repFE, planFE, `${where} plan: same FE labels`);
  const planDoors = [...plan.matchAll(/class="bd-plan-opening-label"[^>]*>([^<]+)</g)].map(m => m[1]).sort();
  const repDoors = [...repPlan.matchAll(/data-report-opening="((?!FE)[^"]+)"[^>]*>.*?<text[^>]*>([^<]+)<\/text><\/g>/g)].map(m => m[2]).sort();
  assert.deepStrictEqual(repDoors, planDoors, `${where} plan: same door and window labels`);
  // Plan frame lines (dashed, across the length) and gable post ticks (short, on the front/back edges) as on Building Design.
  const frameLines = (repPlan.match(/stroke-dasharray="2,1.5"/g) || []).length;
  const bdFrames = (plan.match(/bd-roof-frame-line/g) || []).length;
  assert.strictEqual(frameLines, bdFrames, `${where} plan: same frame lines`);
  assert(bdFrames > 0, `${where} plan: Building Design has frame lines`);
  const bdTicks = (plan.match(/bd-gable-grid-line/g) || []).length;
  const repTicks = (repPlan.match(/stroke-width="0\.[69]"\/>/g) || []).length;
  assert(bdTicks > 0 && repTicks >= bdTicks, `${where} plan: gable post ticks drawn (${repTicks} vs ${bdTicks})`);
  return total;
}
const fireOf = p => ((p.backgroundChecks && p.backgroundChecks.fireExits && p.backgroundChecks.fireExits.doors) || []).map(d => d.ref + '@' + d.wall + ':' + d.offset);

test('Stage 1 on-screen drawing: same fire exits, doors and positions as Building Design, with the one neutral note and nothing from Stage 2', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx);
  const opts = { stage1: true, designProject: p };
  const svg = ctx.buildingDrawingForScreen(stage1Copy(ctx, p), opts);
  const total = assertMatchesBuildingDesign(ctx, p, svg, { bays: false, where: 'Stage 1 screen' });
  assert(total >= 4, 'several fire exits drawn: ' + total);
  assert(svg.includes('FE Fire exit'), 'FE key');
  // Neutral note, and no Stage 2 content
  const note = ctx.pcDrawingFireNoteHtml(p, opts);
  assert(note.includes(NOTE) && !OLD_NOTE.test(note));
  assert(!STAGE2_ONLY.test(svg + note));
  assert(!/Roof frames|data-narrow/.test(svg));
  // never in geometry.doors
  assert(!p.geometry.doors.some(d => d.type === 'fireExit' || /^FE/.test(d.ref)));
  assert.strictEqual(JSON.stringify(p.geometry.doors), JSON.stringify(DOORS()));
});

test('Stage 1 on-screen drawing, phone layout: same labels', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx);
  const wide = ctx.buildingDrawingSVG(stage1Copy(ctx, p), { stage1: true, designProject: p });
  const narrow = ctx.buildingDrawingSVG(stage1Copy(ctx, p), { stage1: true, designProject: p, narrow: true });
  assert(narrow.includes('data-narrow="1"') && narrow.includes('FE Fire exit'));
  const labels = svg => [...svg.matchAll(/data-report-opening="([^"]*)" data-wall="([^"]*)"/g)].map(m => m[1] + '|' + m[2]).sort();
  assert.deepStrictEqual(labels(narrow), labels(wide));
  const bayLabels = svg => [...svg.matchAll(/>(B\d+ [\d.]+ m)</g)].map(m => m[1]);
  assert(bayLabels(wide).length > 0, 'bay labels drawn');
  assert.deepStrictEqual(bayLabels(narrow), bayLabels(wide), 'phone: same bay labels');
  assert(labels(narrow).some(l => /^FE/.test(l)));
});

test('the Stage 1 screen uses the real project for exits even though the report passes a modified copy', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx);
  const copy = stage1Copy(ctx, p);
  copy.facts.use = 'Something else'; // would change industrial detection on the copy
  const withReal = ctx.pcDrawingFireExits(copy, { stage1: true, designProject: p });
  assert.strictEqual(withReal.length, ctx.run('buildingDesignAutoFireDoors()').length);
  assert(withReal.length > 0);
  assert(/stage1DrawingOpts=\{stage1:true,designProject:p\}/.test(read('app.js')));
  assert(/pcDrawingFireNoteHtml\(p,stage1DrawingOpts\)/.test(read('app.js')));
});

test('Stage 1 PDF illustration: same sheet (plan, A, B, C, D), same fire exits and note; there is no 3D view', async () => {
  const captured = { svgs: [], text: [] };
  const docStub = new Proxy({}, { get: (t, k) => {
    if (k === 'splitTextToSize') return s => [String(s)];
    if (k === 'text') return (lines) => { captured.text.push([].concat(lines).join(' ')); };
    if (k === 'internal') return { pageSize: { getWidth: () => 210, getHeight: () => 297 }, getNumberOfPages: () => 1 };
    return () => {};
  } });
  const ctx = loadApp({ jspdf: { jsPDF: function () { return docStub; } } });
  const p = confirmedDesign(ctx);
  ctx.run('stage1SteelReportGaps=()=>[]');
  ctx.svgToPngDataUrl = svg => { captured.svgs.push(svg); return Promise.resolve('data:image/png;base64,AA=='); };
  ctx.run('svgToPngDataUrl=window.svgToPngDataUrl');
  await ctx.downloadReport(ID, 's1');
  assert.strictEqual(captured.svgs.length, 1, 'one illustration in the PDF');
  const svg = captured.svgs[0];
  assert(captured.text.some(t => t === 'PRELIMINARY BUILDING ILLUSTRATION'), 'illustration heading');
  assertMatchesBuildingDesign(ctx, p, svg, { bays: false, where: 'Stage 1 PDF' });
  ['PLAN', 'ELEVATION A', 'ELEVATION B', 'ELEVATION C', 'ELEVATION D', 'PRELIMINARY PROJECT CHECK DRAWING'].forEach(t => assert(svg.includes(t), 'PDF sheet has ' + t));
  assert(!/\b3D\b|isometric|perspective/i.test(svg), 'there is no 3D view');
  assert(!/isometric|perspective view/i.test(read('app.js') + read('drawing.js') + read('building-layout.js')), 'no 3D view anywhere in the app code');
  assert(captured.text.includes(NOTE), 'neutral note printed under the illustration');
  assert(!captured.text.some(t => STAGE2_ONLY.test(t)), 'no Stage 2 guidance in the Stage 1 PDF');
  // The PDF sheet is exactly the on-screen sheet.
  assert.strictEqual(svg.replace(/Date: [\d/]+/, ''), ctx.buildingDrawingForScreen(stage1Copy(ctx, p), { stage1: true, designProject: p }).replace(/Date: [\d/]+/, ''));
});

test('Stage 1 PDF: no fire exits and no note for an unconfirmed design', async () => {
  const captured = { svgs: [], text: [] };
  const docStub = new Proxy({}, { get: (t, k) => k === 'splitTextToSize' ? s => [String(s)] : k === 'text' ? l => { captured.text.push([].concat(l).join(' ')); } : k === 'internal' ? { pageSize: { getWidth: () => 210, getHeight: () => 297 }, getNumberOfPages: () => 1 } : () => {} });
  const ctx = loadApp({ jspdf: { jsPDF: function () { return docStub; } } });
  const p = confirmedDesign(ctx);
  p.buildingDesign = { ...p.buildingDesign, status: 'draft' };
  ctx.run('stage1SteelReportGaps=()=>[]');
  ctx.svgToPngDataUrl = svg => { captured.svgs.push(svg); return Promise.resolve('data:image/png;base64,AA=='); };
  ctx.run('svgToPngDataUrl=window.svgToPngDataUrl');
  await ctx.downloadReport(ID, 's1');
  assert.strictEqual(captured.svgs.length, 1);
  assert(!/FE Fire exit|data-fire-exit|>FE\d</.test(captured.svgs[0]));
  assert(!captured.text.includes(NOTE));
  assert(captured.svgs[0].includes('>R1<') && captured.svgs[0].includes('>P1<'), 'doors still drawn');
});

test('unconfirmed design, design being edited, and open canopies show no automatic fire exits on any drawing', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx);
  const everywhere = () => [
    ctx.buildingDrawingForScreen(stage1Copy(ctx, p), { stage1: true, designProject: p }),
    ctx.buildingDrawingSVG(p), ctx.buildingDrawingSVG(p, { narrow: true }), ctx.pcBackgroundChecksMarkup(p), ctx.pcDrawingFireNoteHtml(p, { stage1: true })
  ].join('');
  assert(/FE Fire exit/.test(everywhere()), 'confirmed baseline shows them');
  p.buildingDesign = { ...p.buildingDesign, status: 'draft' };
  assert(!/FE Fire exit|data-fire-exit|>FE\d</.test(everywhere()) && !everywhere().includes(NOTE), 'unconfirmed');
  p.buildingDesign = { status: 'confirmed', sourceFingerprint: ctx.run('buildingDesignFingerprint(state.projects[0],state.projects[0].geometry)'), editing: true };
  assert(!/FE Fire exit|data-fire-exit|>FE\d</.test(everywhere()) && !everywhere().includes(NOTE), 'Edit Building Design clicked');
  const ctx2 = loadApp(), q = confirmedDesign(ctx2, { buildingUse: 'Sports hall', buildingType: 'Service-yard canopy' });
  assert(!/FE Fire exit|data-fire-exit|>FE\d</.test(ctx2.buildingDrawingForScreen(stage1Copy(ctx2, q), { stage1: true, designProject: q })), 'open canopy');
  const ctx3 = loadApp(), sports = confirmedDesign(ctx3, { buildingUse: 'Sports hall' });
  assert(/FE Fire exit/.test(ctx3.buildingDrawingForScreen(stage1Copy(ctx3, sports), { stage1: true, designProject: sports })), 'enclosed sports building');
});

test('Left/Right of bay choices and the roller-side choice show identically on the Stage 1 drawing, the Stage 2 drawing and the card', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx, { personnelDoorsAsFireExits: true });
  ctx.pcBackgroundChecksFor(p);
  const before = fireOf(p);
  const free = ctx.run('buildingDesignAutoFireDoors()').find(d => d.bayKey && !d.bayMoveBlocked);
  const roller = ctx.run('buildingDesignAutoFireDoors()').find(d => d.rollerAdjacent && d.forRollerId);
  assert(free && roller, 'a free-bay exit and a roller-side exit exist');
  const flip = s => (s === 'left' ? 'right' : 'left');
  ctx.buildingDesignSetFireExitBaySide(free.bayKey, flip(free.baySide));
  ctx.buildingDesignSetFireExitSide(roller.forRollerId, flip(roller.rollerSide));
  const after = ctx.run('buildingDesignAutoFireDoors()');
  assert.strictEqual(after.find(d => d.bayKey === free.bayKey).baySide, flip(free.baySide));
  assert.strictEqual(after.find(d => d.forRollerId === roller.forRollerId).rollerSide, flip(roller.rollerSide));
  assert.notStrictEqual(JSON.stringify(fireOf(p)), JSON.stringify(before), 'choices moved the exits');
  const stage1 = ctx.buildingDrawingForScreen(stage1Copy(ctx, p), { stage1: true, designProject: p });
  const stage2 = ctx.buildingDrawingSVG(p);
  assertMatchesBuildingDesign(ctx, p, stage1, { bays: false, where: 'Stage 1 after Left/Right' });
  assertMatchesBuildingDesign(ctx, p, stage2, { bays: true, where: 'Stage 2 after Left/Right' });
  const card = ctx.pcBackgroundChecksMarkup(p);
  assert(card.includes(NOTE) && card.includes('>FE1<'));
  assert(!card.includes('for quotation only'));
});

test('after Confirm full design the locked snapshot is what every drawing shows, even if choices or fingerprints later change', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx);
  const free = ctx.run('buildingDesignAutoFireDoors()').find(d => d.bayKey && !d.bayMoveBlocked);
  ctx.buildingDesignSetFireExitBaySide(free.bayKey, free.baySide === 'left' ? 'right' : 'left');
  ctx.buildingDesignConfirmFullDesign();
  assert.strictEqual(p.buildingDesign.fullDesignConfirmed, true);
  const snapshot = JSON.stringify(p.buildingDesign.fullDesignFireExits.map(d => [d.ref, d.wall, d.offset]));
  // a stored choice that would otherwise move an exit, and a stale fingerprint forcing a recalculation
  p.buildingDesign.fireExitBaySides = { [free.bayKey]: free.baySide };
  p.backgroundChecks.sourceFingerprint = 'stale';
  const drawn = JSON.stringify(ctx.pcDrawingFireExits(p, { stage1: true, designProject: p }).map(d => [d.ref, d.wall, d.offset]));
  assert.strictEqual(drawn, snapshot, 'Stage 1 drawing = locked snapshot');
  p.backgroundChecks.sourceFingerprint = 'stale';
  assertMatchesBuildingDesign(ctx, p, ctx.buildingDrawingForScreen(stage1Copy(ctx, p), { stage1: true, designProject: p }), { bays: false, where: 'Stage 1 after full confirm' });
  p.backgroundChecks.sourceFingerprint = 'stale';
  assertMatchesBuildingDesign(ctx, p, ctx.buildingDrawingSVG(p), { bays: true, where: 'Stage 2 after full confirm' });
  assert.strictEqual(JSON.stringify(p.buildingDesign.fullDesignFireExits.map(d => [d.ref, d.wall, d.offset])), snapshot, 'snapshot untouched');
});

test('other report drawings (Stage 2 sheet, phone layout, quotation card, Doors & drawing review) match Building Design, doors and bays included', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx);
  const wide = ctx.buildingDrawingSVG(p);
  assert(assertMatchesBuildingDesign(ctx, p, wide, { bays: true, where: 'Stage 2 sheet' }) >= 4);
  const narrow = ctx.buildingDrawingSVG(p, { narrow: true });
  assertMatchesBuildingDesign(ctx, p, narrow, { bays: true, where: 'Stage 2 phone sheet' });
  // quotation card (also used by the Stage 2 summary, the Quotations page and the quotation summary)
  const card = ctx.pcBackgroundChecksMarkup(p, { drawingOpen: true });
  assertMatchesBuildingDesign(ctx, p, card, { bays: true, where: 'card' });
  assert.strictEqual((card.match(new RegExp(NOTE, 'g')) || []).length, 1, 'one note under the card drawing');
  // Doors & drawing review
  ctx.run('state.user.id="u1"');
  ctx.renderDoorReview(ID);
  const review = ctx.app.innerHTML;
  assertMatchesBuildingDesign(ctx, p, review, { bays: true, where: 'Doors & drawing review' });
  assert(review.includes(`<p class="meta pc-fire-exit-note">${NOTE}</p>`));
  // moving a door redraws the same sheet
  assert(!OLD_NOTE.test(review + card + wide));
});

test('Stage 2 site plan draws the same fire exits and note; the note is added to exported images', () => {
  const lat = 51.15, lng = -1.15, dLat = 30 / 111320, dLng = 60 / (111320 * Math.cos(lat * Math.PI / 180));
  const corners = [{ lat: lat - dLat / 2, lng: lng - dLng / 2 }, { lat: lat - dLat / 2, lng: lng + dLng / 2 }, { lat: lat + dLat / 2, lng: lng + dLng / 2 }, { lat: lat + dLat / 2, lng: lng - dLng / 2 }];
  const ctx = loadApp(), p = confirmedDesign(ctx, { buildingFootprint: { corners, center: { lat, lng }, width: 30, length: 60, angle: 0 } });
  p.buildingDesign.sourceFingerprint = ctx.run('buildingDesignFingerprint(state.projects[0],state.projects[0].geometry)');
  const data = ctx.stage2SitePlanData(p);
  const fire = Array.from(data.openings).filter(o => o.kind === 'fire').map(o => o.ref).sort();
  const onPage = ctx.run('buildingDesignAutoFireDoors()').map(d => d.ref).sort();
  assert(fire.length >= 4);
  assert.deepStrictEqual(Array.from(fire), Array.from(onPage), 'same FE labels as Building Design');
  assert.deepStrictEqual(Array.from(data.openings).filter(o => o.kind === 'door').map(o => o.ref).sort(), ['P1', 'R1', 'R2']);
  assert.strictEqual(data.fireNote, NOTE);
  assert(ctx.stage2SitePlanMarkup(p).includes(NOTE));
  assert(!p.geometry.doors.some(d => d.type === 'fireExit'));
  p.buildingDesign.status = 'draft';
  const off = ctx.stage2SitePlanData(p);
  assert.strictEqual(Array.from(off.openings).filter(o => o.kind === 'fire').length, 0);
  assert.strictEqual(off.fireNote, '');
});

test('reports opened after a reload, or while another project is open in Building Design, draw this project\'s own gable posts', () => {
  const ctx = loadApp();
  // Aluminium: even bays, no roller-adjusted gable posts. Steel: posts move to the roller jambs.
  const alu = confirmedDesign(ctx, { constructionMaterial: 'Aluminium' });
  const steel = { ...confirmedDesign(ctx, {}, OTHER_ID), id: OTHER_ID };
  ctx.setProjects([alu, steel]);
  const labelsFor = (proj, active) => {
    ctx.run(active === null ? 'activeBuildingDesign=null' : `activeBuildingDesign={projectId:${JSON.stringify(active)},locked:true,view:'a',zoom:1,geometry:state.projects[0].geometry}`);
    const g = ctx.run(`buildingDesignSourceGeometry(getP(${JSON.stringify(proj.id)})).geometry`);
    return JSON.stringify(['front', 'back'].map(w => Array.from(ctx.pcColumnPositions(proj, g, w)).map(c => Math.round(c.metres * 1000) / 1000)));
  };
  const own = labelsFor(alu, ID), reload = labelsFor(alu, null), other = labelsFor(alu, OTHER_ID);
  assert.strictEqual(reload, own, 'after a reload (no Building Design open)');
  assert.strictEqual(other, own, 'another project open in Building Design');
  const even = JSON.stringify([[0, 5, 10, 15, 20, 25, 30], [0, 5, 10, 15, 20, 25, 30]]);
  assert.strictEqual(own, even, 'aluminium keeps even bays whatever Building Design has open');
  // The posts the fire exits sit beside come from the same code.
  ctx.run(`activeBuildingDesign={projectId:${JSON.stringify(OTHER_ID)},locked:true,view:'a',zoom:1,geometry:state.projects[0].geometry}`);
  const cols = ctx.pcBgColumns(alu);
  assert.deepStrictEqual(Array.from(cols.front), [0, 5, 10, 15, 20, 25, 30]);
  // and a steel project still gets its adjusted posts when drawn while another project is open
  steel.facts = { ...steel.facts };
  ctx.run('activeBuildingDesign=null');
  const gs = ctx.run(`buildingDesignSourceGeometry(getP(${JSON.stringify(OTHER_ID)})).geometry`);
  const steelCols = Array.from(ctx.pcColumnPositions(steel, gs, 'front')).map(c => c.metres);
  assert(steelCols.includes(12) && steelCols.includes(18), 'roller jamb posts at 12 m and 18 m');
});

test('bay labels for personnel doors and windows on a gable follow the drawn gable bays, without moving the opening', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx);
  const g = JSON.parse(JSON.stringify(p.geometry));
  g.doors.push({ id: 'd9', ref: 'P2', type: 'personnel', wall: 'front', offset: 20, width: 1, height: 2.1, bayIndex: 0, source: 'customer' });
  g.doors.push({ id: 'd10', ref: 'W2', type: 'window', wall: 'front', offset: 3, width: 1, height: 1, bayIndex: 4, sillHeight: 1, source: 'customer' });
  const label = d => ctx.run(`buildingDesignBayLabel(${JSON.stringify(d)},${JSON.stringify(g)})`);
  const cols = Array.from(ctx.run(`buildingDesignGableColumnPositions(${JSON.stringify(g)},'front',buildingDesignBayInfo(${JSON.stringify(g)},'front'))`)).map(c => c.metres);
  const bayOf = centre => { let i = 0; for (let k = 0; k < cols.length - 1; k++) if (centre >= cols[k]) i = k; return 'B' + (i + 1); };
  assert.strictEqual(label(g.doors.find(d => d.ref === 'P2')), bayOf(20.5));
  assert.strictEqual(label(g.doors.find(d => d.ref === 'W2')), bayOf(3.5));
  assert.strictEqual(g.doors.find(d => d.ref === 'P2').offset, 20, 'not moved');
  // side walls keep their stored bay
  const side = { id: 'd11', ref: 'P3', type: 'personnel', wall: 'right', offset: 12, width: 1, bayIndex: 2 };
  assert.strictEqual(label(side), 'B3');
});

test('the checks version is bumped so unlocked saved projects recalculate; saved Left/Right choices and a locked snapshot are preserved', () => {
  const ctx = loadApp(), p = confirmedDesign(ctx, { personnelDoorsAsFireExits: true });
  assert.strictEqual(ctx.PC_BG_CHECKS_VERSION, 'bg-checks-20270101a');
  const free = ctx.run('buildingDesignAutoFireDoors()').find(d => d.bayKey && !d.bayMoveBlocked);
  ctx.buildingDesignSetFireExitBaySide(free.bayKey, free.baySide === 'left' ? 'right' : 'left');
  const choice = JSON.stringify(p.buildingDesign.fireExitBaySides), chosen = JSON.stringify(fireOf(p));
  // A project saved under the previous version: stored checks carry the old fingerprint and the old gable positions.
  p.backgroundChecks.version = 'bg-checks-20261229b';
  p.backgroundChecks.sourceFingerprint = 'saved-under-20261229b';
  p.backgroundChecks.fireExits.doors = p.backgroundChecks.fireExits.doors.map(d => ({ ...d, offset: 0.123 }));
  const recalculated = ctx.pcBackgroundChecksFor(p);
  assert.strictEqual(recalculated.version, 'bg-checks-20270101a');
  assert.notStrictEqual(recalculated.sourceFingerprint, 'saved-under-20261229b');
  assert.strictEqual(JSON.stringify(p.buildingDesign.fireExitBaySides), choice, 'client side choices kept');
  assert.strictEqual(JSON.stringify(fireOf(p)), chosen, 'recalculated with the choices applied');
  // Locked full design: the snapshot survives a recalculation untouched.
  ctx.buildingDesignConfirmFullDesign();
  const snap = JSON.stringify(p.buildingDesign.fullDesignFireExits);
  p.backgroundChecks.sourceFingerprint = 'saved-under-20261229b';
  ctx.pcBackgroundChecksFor(p);
  assert.strictEqual(JSON.stringify(p.buildingDesign.fullDesignFireExits), snap);
  assert.strictEqual(JSON.stringify(p.backgroundChecks.fireExits.doors.map(d => d.offset)), JSON.stringify(JSON.parse(snap).map(d => d.offset)));
});

test('the one agreed wording replaces the old general note everywhere', () => {
  assert(read('background-checks.js').includes(`var PC_FIRE_EXIT_NOTE = '${NOTE}';`));
  for (const f of ['app.js', 'drawing.js', 'background-checks.js', 'building-layout.js', 'stage2-content.js']) assert(!/Indicative fire exits for quotation only/.test(read(f)), f);
  const ctx = loadApp();
  assert.strictEqual(ctx.PC_FIRE_EXIT_NOTE, NOTE);
});

test('cache-bust strings for every changed file on every page that loads them', () => {
  for (const f of ['index.html', 'stage-2.html', 'pricing.html', 'privacy.html', 'terms.html']) {
    const html = read(f);
    for (const js of ['drawing.js', 'background-checks.js']) assert(html.includes(`${js}?v=fire-exits-20270101a`), `${f} ${js}`);
    assert(html.includes('app.js?v=fire-exits-20270101a'), f + ' app.js');
    assert(html.includes('building-layout.js?v=fire-exits-20270101a'), f + ' building-layout.js');
  }
});
