// Uploads only happen in Stage 2 (29 Dec 2026). Stage 1 pages have no file input; Stage 2 still does.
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
const ID = '11111111-2222-4333-8444-555555555555';
const NOTE = 'Got drawings or planning documents? You can upload them in Stage 2 for us to check.';

function stubElement() {
  return {
    innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, value: '', files: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {}, addEventListener() {}, appendChild() {},
    replaceChildren() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {},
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
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'upload-guidance.js', 'app.js']) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  ctx.PC_REGS_RULES = RULES;
  ctx.app = app;
  ctx.run = code => vm.runInContext(code, ctx);
  ctx.setProjects = list => { ctx.__projects = list; ctx.run('state.projects=__projects'); };
  ctx.run('state.user={id:"u1",name:"Example User",company:"Example Ltd"};state.users=[state.user];');
  return ctx;
}
function project(extra = {}) {
  return Object.assign({
    id: ID, owner: 'u1', name: 'Example project', address: '1 Example Road, AB1 2CD', postcode: 'AB1 2CD', status: 'Active', stage: 'Stage 1',
    facts: { role: 'Owner', buildingUse: 'Warehousing and general storage', buildingType: 'Free-standing building', length: '30', width: '20', height: '6', roofPitch: '10', alreadyHave: ['planningDrawings'] },
    stage2: {}, quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 1, s2: 0 }, stage1Complete: false, stage2Complete: false,
    // A file uploaded earlier in Stage 1 (legacy), including one that could not be read.
    evidence: [
      { name: 'legacy-plan.pdf', stage: 'Stage 1', extractionStatus: 'EXTRACTED', uploadFor: 'planningDrawings' },
      { name: 'legacy-scan.pdf', stage: 'Stage 1', extractionStatus: 'OCR_REQUIRED', uploadFor: 'sitePlan' }
    ]
  }, extra);
}
const fileInputs = html => (html.match(/type="file"/g) || []).length;
function render(ctx, routeName) {
  ctx.location.hash = `#${routeName}/${ID}`;
  ctx.run(`route('${routeName}','${ID}')`);
  return ctx.app.innerHTML;
}

test('Stage 1 pages have no file input and point to Stage 2 instead', () => {
  const ctx = loadApp();
  const p = project({ stage1SummaryConfirmed: true });
  ctx.setProjects([p]);
  for (const r of ['dashboard', 'stage1Workspace', 'yourProject', 'projectSettings', 'projectDocuments', 'stage1Confirm']) {
    const html = r === 'dashboard' ? (ctx.location.hash = '#dashboard', ctx.run('dashboard()'), ctx.app.innerHTML) : render(ctx, r);
    assert(html.length > 0, r + ' rendered');
    assert.strictEqual(fileInputs(html), 0, r + ' has no file input');
    assert(!/Upload documents here|Upload what you have|upload drawings you already have|Add any drawings you have/.test(html), r + ' has no Stage 1 upload prompt');
  }
  assert(render(ctx, 'stage1Workspace').includes(NOTE), 'stage1Workspace shows the Stage 2 line');
  // 30 Dec 2026: Your Project is questions only, with no "Your documents" section.
  assert(!/Your documents/.test(render(ctx, 'yourProject')), 'yourProject has no documents section');
  const dash = (ctx.location.hash = '#dashboard', ctx.run('dashboard()'), ctx.app.innerHTML);
  assert(dash.includes('Continue your project check'), 'dashboard rendered');
  assert(!/upload/i.test(dash), 'dashboard no longer mentions uploads');
});

test('Stage 1 report and Project Summary do not depend on files uploaded earlier in Stage 1', () => {
  const ctx = loadApp();
  const p = project({ stage1Complete: true, stage1SummaryConfirmed: true, stage: 'Stage 1 complete' });
  ctx.setProjects([p]);
  const withFiles = ctx.stage1ReportLines(p).map(l => l.text).join('\n');
  const summaryWith = render(ctx, 'stage1Confirm');
  const statusWith = ctx.stage1ReportStatus(p);
  assert(!/could not be read|could not be checked against your answers|legacy-scan\.pdf|legacy-plan\.pdf/.test(withFiles), 'report ignores legacy uploads');
  assert(!/could not be read|legacy-scan\.pdf/.test(summaryWith), 'summary ignores legacy uploads');
  const saved = p.evidence; p.evidence = [];
  const without = ctx.stage1ReportLines(p).map(l => l.text).join('\n');
  assert.strictEqual(withFiles, without, 'same Stage 1 report with or without earlier uploads');
  assert.strictEqual(ctx.stage1ReportStatus(p), statusWith);
  p.evidence = saved;
  assert.strictEqual(p.evidence.length, 2, 'legacy files stay stored');
  assert.strictEqual(fileInputs(render(ctx, 'stage1Summary')), 0, 'Stage 1 report has no file input');
});

test('Stage 2 still has its uploads, and earlier Stage 1 files are listed there', () => {
  const ctx = loadApp();
  const p = project({ stage1Complete: true, stage1SummaryConfirmed: true, stage2Complete: true, stage: 'Stage 2' });
  ctx.setProjects([p]);
  const docs = render(ctx, 'projectDocuments');
  assert(docs.includes('id="projectDocumentFiles"'), 'Project Documents upload in Stage 2');
  assert(docs.includes('legacy-plan.pdf') && docs.includes('legacy-scan.pdf'), 'legacy files listed');
  const panel = ctx.run(`stage2EvidencePanelHTML(state.projects[0])`);
  assert(panel.includes('id="s2files"'), 'Stage 2 evidence upload');
  const s2 = render(ctx, 'stage2Summary');
  assert(s2.includes('legacy-plan.pdf'), 'Stage 2 summary lists the earlier Stage 1 file');
});

test('uploads are refused while Stage 2 is not open, and no reading starts', async () => {
  const ctx = loadApp();
  const p = project();
  ctx.setProjects([p]);
  assert.strictEqual(ctx.run('stage2UploadsOpen(state.projects[0])'), false);
  let reads = 0;
  ctx.drawingReading = { start() { reads++; } };
  const input = { files: [{ name: 'new.pdf', size: 10, type: 'application/pdf' }], value: 'new.pdf', disabled: false };
  await ctx.uploadProjectFiles(p, input, () => {}, null);
  assert.strictEqual(p.evidence.length, 2, 'nothing stored in Stage 1');
  assert.strictEqual(reads, 0, 'no reading started');
  p.stage1Complete = true; p.stage = 'Stage 1 complete';
  assert.strictEqual(ctx.run('stage2UploadsOpen(state.projects[0])'), false, 'Stage 1 complete but Stage 2 not opened');
  p.stage2Complete = true;
  assert.strictEqual(ctx.run('stage2UploadsOpen(state.projects[0])'), true, 'Stage 2 open');
});
