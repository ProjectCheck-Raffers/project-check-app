// Founder rule, 1 Jan 2027: every enclosed building gets automatic fire exits on Confirm design, whatever its use.
// Only open canopies or covered loading bays with no walls get none. Made-up values only.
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

const J = v => JSON.stringify(v);
const sig = list => J((list || []).map(d => [d.ref, d.wall, d.offset, d.width]));

function confirm(facts = {}, setup = () => {}) {
  const captured = { svgs: [], text: [] };
  const docStub = new Proxy({}, { get: (t, k) => {
    if (k === 'splitTextToSize') return s => [String(s)];
    if (k === 'text') return lines => { captured.text.push([].concat(lines).join(' ')); };
    if (k === 'internal') return { pageSize: { getWidth: () => 210, getHeight: () => 297 }, getNumberOfPages: () => 1 };
    return () => {};
  } });
  const ctx = loadApp({ jspdf: { jsPDF: function () { return docStub; } } });
  const p = confirmedDesign(ctx, facts);
  p.buildingDesign = { status: 'draft' };
  setup(p, ctx);
  ctx.saves = 0;
  const setItem = ctx.localStorage.setItem;
  ctx.localStorage.setItem = (k, v) => { ctx.saves++; return setItem(k, v); };
  open(ctx, p);
  ctx.run('activeBuildingDesign.locked=false;activeBuildingDesign.initialGeometry=buildingDesignClone(activeBuildingDesign.geometry)');
  assert.strictEqual(ctx.run("buildingDesignSaveModel('confirmed')"), true);
  open(ctx, p);
  ctx.run('stage1SteelReportGaps=()=>[]');
  ctx.svgToPngDataUrl = svg => { captured.svgs.push(svg); return Promise.resolve('data:image/png;base64,AA=='); };
  ctx.run('svgToPngDataUrl=window.svgToPngDataUrl');
  return { ctx, p, captured };
}

async function checkEnclosed(ctx, p, captured) {
  open(ctx, p);
  const bd = ctx.run('buildingDesignAutoFireDoors()');
  assert(bd.length > 0, 'Building Design has fire exits');
  assert(p.backgroundChecks.fireExits && p.backgroundChecks.fireExits.doors.length > 0, 'stored exits');
  assert.strictEqual(sig(p.buildingDesign.fullDesignFireExits), sig(bd), 'locked summary');
  assert.strictEqual(sig(ctx.pcDrawingFireExits(p, {})), sig(bd), 'all drawings');
  const screen = ctx.buildingDrawingForScreen(stage1Copy(ctx, p), { stage1: true, designProject: p });
  assert(assertMatchesBuildingDesign(ctx, p, screen, { bays: false, where: 'Stage 1 report' }) > 0);
  const wide = ctx.buildingDrawingSVG(p);
  assert(assertMatchesBuildingDesign(ctx, p, wide, { bays: false, where: 'standard drawing' }) > 0);
  const card = ctx.pcBackgroundChecksMarkup(p);
  assert(card.includes('FE Fire exit') && card.includes(NOTE));
  await ctx.downloadReport(ID, 's1');
  assert.strictEqual(captured.svgs.length, 1);
  assert(assertMatchesBuildingDesign(ctx, p, captured.svgs[0], { bays: false, where: 'Stage 1 PDF' }) > 0);
  assert(captured.text.includes(NOTE));
  assert(!p.geometry.doors.some(d => d.type === 'fireExit'));
  return bd;
}


const useCases = [
  { label: 'Indoor sports or leisure use', facts: { buildingUse: 'Indoor sports or leisure use' } },
  { label: 'retail', facts: { buildingUse: 'Retail' } },
  { label: 'office', facts: { buildingUse: 'Office' } },
  { label: 'agricultural', facts: { buildingUse: 'Agricultural' } },
  { label: 'blank', facts: { buildingUse: '' } },
  { label: 'missing', facts: {}, setup: p => { delete p.facts.buildingUse; delete p.facts.use; } },
  { label: 'unknown', facts: { buildingUse: 'Something unknown' } },
  { label: 'legacy use only', facts: {}, setup: p => { delete p.facts.buildingUse; p.facts.use = 'Retail shop'; } },
  ...['Warehousing and general storage', 'Distribution and logistics', 'Manufacturing or factory use', 'Workshop or vehicle repair', 'Vehicle or plant wash facility', 'Timber or materials storage', 'Food production or chilled storage', 'Spray room or process enclosure', 'Other industrial or commercial use']
    .map(use => ({ label: use, facts: { buildingUse: use } }))
];

for (const c of useCases) {
  test('enclosed building gets matching fire exits after confirm: ' + c.label, async () => {
    const { ctx, p, captured } = confirm(c.facts, c.setup);
    await checkEnclosed(ctx, p, captured);
  });
}

test('every enclosed building type gets fire exits after confirm', () => {
  for (const buildingType of ['Free-standing building', 'Extension to an existing building', 'Building linked to existing premises', 'Enclosed workshop or process building', 'Temporary or demountable building', 'Other building type', '']) {
    const { ctx, p } = confirm({ buildingUse: 'Office', buildingType });
    assert(ctx.run('buildingDesignAutoFireDoors()').length > 0, buildingType || 'unspecified type');
    assert(p.buildingDesign.fullDesignFireExits.length > 0);
  }
});

test('open canopies and covered loading bays get no fire exits after confirm', async () => {
  const cases = [];
  for (const buildingType of ['Loading or dispatch canopy', 'Covered loading bay', 'Service-yard canopy', 'Canopy'])
    for (const buildingUse of ['Warehousing and general storage', 'Indoor sports or leisure use', ''])
      cases.push({ buildingType, buildingUse });
  cases.push({ buildingType: '', structure: 'Canopy', buildingUse: 'Retail' });
  cases.push({ buildingType: 'Other building type', structureKind: 'Canopy', buildingUse: 'Retail' });
  for (const facts of cases) {
    const { ctx, p, captured } = confirm({ ...facts, personnelDoorsAsFireExits: true });
    const where = J(facts);
    assert.strictEqual(p.backgroundChecks.fireExits, null, where);
    assert.strictEqual(p.buildingDesign.fullDesignFireExits.length, 0, where);
    assert.strictEqual(ctx.run('buildingDesignAutoFireDoors()').length, 0, where);
    assert.strictEqual(ctx.pcDrawingFireExits(p, {}).length, 0, where);
    assert.strictEqual(ctx.run('activeBuildingDesign.locked=false;' + 'pcFireExitRollerAdjacentPreview(state.projects[0]).length'), 0, where);
    open(ctx, p);
    const screen = ctx.buildingDrawingForScreen(stage1Copy(ctx, p), { stage1: true, designProject: p });
    assert(!/FE Fire exit|data-fire-exit|>FE\d</.test(screen), where);
    if (facts.structure !== 'Canopy') {
      await ctx.downloadReport(ID, 's1');
      assert.strictEqual(captured.svgs.length, 1, where);
      assert(!/FE Fire exit|data-fire-exit|>FE\d</.test(captured.svgs[0]), where);
    }
  }
});

function makeStale(p, keepCurrentFingerprint = false) {
  p.backgroundChecks.industrial = false;
  p.backgroundChecks.fireExits = null;
  p.buildingDesign.fullDesignFireExits = [];
  if (!keepCurrentFingerprint) {
    p.backgroundChecks.version = 'bg-checks-20261229l';
    p.backgroundChecks.sourceFingerprint = '1h6rqc7';
  }
}

for (const first of ['Building Design', 'report', 'summary', 'PDF']) {
  test('saved sports building with stale checks is recalculated when first opened: ' + first, async () => {
    const { ctx, p, captured } = confirm({ buildingUse: 'Indoor sports or leisure use', width: '21', length: '49', height: '5.4' });
    const expected = sig(p.buildingDesign.fullDesignFireExits);
    const lockedAt = p.buildingDesign.fullDesignConfirmedAt;
    makeStale(p);
    const reloaded = JSON.parse(J(p));
    ctx.setProjects([reloaded]);
    open(ctx, reloaded);
    ctx.saves = 0;
    if (first === 'Building Design') ctx.run('buildingDesignAutoFireDoors()');
    if (first === 'report') ctx.buildingDrawingForScreen(stage1Copy(ctx, reloaded), { stage1: true, designProject: reloaded });
    if (first === 'summary') assert(ctx.buildingDesignFullSummaryMarkup(reloaded).includes('Fire exits ('));
    if (first === 'PDF') await ctx.downloadReport(ID, 's1');
    assert.strictEqual(reloaded.backgroundChecks.version, ctx.PC_BG_CHECKS_VERSION);
    assert.strictEqual(reloaded.backgroundChecks.industrial, true);
    assert(reloaded.backgroundChecks.fireExits.doors.length > 0);
    assert.strictEqual(sig(reloaded.buildingDesign.fullDesignFireExits), expected);
    assert.strictEqual(reloaded.buildingDesign.fullDesignConfirmedAt, lockedAt);
    assert(ctx.saves > 0, 'recalculated checks are saved');
    captured.svgs.length = 0;
    await checkEnclosed(ctx, reloaded, captured);
  });
}

test('stored checks that contradict the fire-exit rule are recalculated even with a current fingerprint', async () => {
  const { ctx, p, captured } = confirm({ buildingUse: 'Office' });
  makeStale(p, true);
  await checkEnclosed(ctx, p, captured);
});

test('non-industrial enclosed buildings offer the personnel-door option outside Stage 1', () => {
  const { ctx } = confirm({ buildingUse: 'Retail', personnelDoorsAsFireExits: true });
  const options = ctx.run('[buildingDesignFireExitOptionMarkup(activeBuildingDesign), buildingDesignFireExitInfoMarkup(activeBuildingDesign), pcFireExitRollerAdjacentPreview(state.projects[0]).length]');
  assert(options[0].includes('buildingDesignPdFireExits'));
  assert(options[1].includes('buildingDesignFireExitInfo'));
  assert(options[2] > 0);
});
