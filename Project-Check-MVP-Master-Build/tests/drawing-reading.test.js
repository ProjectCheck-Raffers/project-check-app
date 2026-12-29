// Drawing reading: pure functions in drawing-reading.js, plus placement checks (figures on Stage 2 pages only). All values are made up.
// Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..');
const DR = require('../drawing-reading.js');
const app = fs.readFileSync(path.join(DIR, 'app.js'), 'utf8');

const shown = (value, unit, confidence) => ({ status: 'shown', value, unit, confidence: confidence || 'high', text: '' });
const page = (n, facts, doors) => ({ page: n, result: { facts, doors: doors || [], titleBlock: {}, revision: '', elevationsShown: [] } });

// The body of a top-level function, from its "function name(" line to the next top-level "function" or "const ... =" line.
function body(name) {
  const start = app.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' not found');
  const rest = app.slice(start + 10);
  const next = rest.search(/\n(?:async )?function |\nconst [A-Z_0-9]+=/);
  return rest.slice(0, next < 0 ? undefined : next);
}

test('mergePages keeps the most confident value and both rows when two high-confidence pages disagree', () => {
  const rec = DR.mergePages('a.pdf', [
    page(1, { buildingWidth: shown(12, 'm', 'low') }),
    page(2, { buildingWidth: shown(15, 'm', 'high'), eavesHeight: shown(4.5, 'm', 'medium') }),
    page(3, { buildingWidth: shown(18, 'm', 'high') })
  ]);
  const widths = rec.facts.filter(f => f.key === 'buildingWidth');
  assert.deepStrictEqual(widths.map(f => f.value), [15, 18]);
  assert.strictEqual(widths[0].source.page, 2);
  assert.strictEqual(rec.facts.filter(f => f.key === 'eavesHeight').length, 1);
});

test('mergePages ignores facts that are not shown and de-duplicates doors', () => {
  const door = { type: 'personnel', width: 0.9, height: 2.1, elevation: 'North' };
  const rec = DR.mergePages('a.pdf', [
    page(1, { roofPitch: { status: 'not shown', value: null } }, [door]),
    page(2, {}, [door])
  ]);
  assert.strictEqual(rec.facts.length, 0);
  assert.strictEqual(rec.doors.length, 1);
});

test('buildRecord status: failed, nothing, done', () => {
  assert.strictEqual(DR.buildRecord('a.pdf', [null]).status, 'failed');
  assert.strictEqual(DR.buildRecord('a.dwg', [], { dwg: true }).kind, 'dwg');
  assert.strictEqual(DR.buildRecord('a.pdf', [page(1, {})]).status, 'nothing');
  assert.strictEqual(DR.buildRecord('a.pdf', [page(1, { buildingLength: shown(30) })]).status, 'done');
});

test('compareFact uses the length and pitch tolerances and never matches a missing answer', () => {
  assert.strictEqual(DR.compareFact('buildingWidth', 15, 15.05), 'matches');
  assert.strictEqual(DR.compareFact('buildingWidth', 15, 16), 'check');
  assert.strictEqual(DR.compareFact('roofPitch', 15, 16), 'matches');
  assert.strictEqual(DR.compareFact('roofPitch', 15, 18), 'check');
  assert.strictEqual(DR.compareFact('buildingLength', 30, null), 'check');
});

test('compareDoors compares sizes regardless of order', () => {
  const read = [{ width: 0.9, height: 2.1 }, { width: 4, height: 4.5 }];
  assert.strictEqual(DR.compareDoors(read, [{ width: 4, height: 4.5 }, { width: 0.9, height: 2.1 }]), 'matches');
  assert.strictEqual(DR.compareDoors(read, [{ width: 4, height: 4 }, { width: 0.9, height: 2.1 }]), 'check');
  assert.strictEqual(DR.compareDoors(read, null), 'check');
});

test('clientAnswers reads the saved answers and never changes them', () => {
  const p = { facts: { width: 15, length: 30, height: 4.5, roofPitch: 15 } };
  const before = JSON.stringify(p);
  const a = DR.clientAnswers(p);
  assert.strictEqual(a.buildingWidth, 15);
  assert.ok(Math.abs(a.ridgeHeight - (4.5 + 7.5 * Math.tan(15 * Math.PI / 180))) < 1e-9);
  assert.strictEqual(JSON.stringify(p), before);
});

test('panel markup shows the figure, the client answer, Matches or Check this, and the source', () => {
  const rec = DR.buildRecord('plan.pdf', [page(2, { buildingWidth: shown(15), buildingLength: shown(33) })]);
  const p = { id: 'p1', facts: { width: 15, length: 30 }, evidence: [{ name: 'plan.pdf', drawingReading: rec }] };
  const html = DR.panelInner(p, '', null);
  assert.match(html, /From your drawings/);
  assert.match(html, /Matches/);
  assert.match(html, /Check this/);
  assert.match(html, /plan\.pdf, page 2/);
  assert.match(html, /Your answers are not changed/);
  assert.strictEqual(DR.panelInner({ id: 'p1', evidence: [{ name: 'x.pdf' }] }, '', null), '');
});

test('panel markup can be limited to one upload slot', () => {
  const rec = DR.buildRecord('w.pdf', [page(1, { buildingWidth: shown(15) })]);
  const p = { id: 'p1', facts: {}, evidence: [{ name: 'w.pdf', uploadFor: 'windSnowFigures', drawingReading: rec }, { name: 'o.pdf', uploadFor: 'other', drawingReading: rec }] };
  const html = DR.panelInner(p, 'windSnowFigures', null);
  assert.match(html, /w\.pdf/);
  assert.doesNotMatch(html, /o\.pdf/);
});

test('unread drawings give plain messages and are detected for the Stage 1 line', () => {
  assert.strictEqual(DR.hasUnreadDrawings({ evidence: [{ name: 'a.pdf', drawingReading: { status: 'failed' } }] }), true);
  assert.strictEqual(DR.hasUnreadDrawings({ evidence: [{ name: 'a.pdf', drawingReading: { status: 'done' } }] }), false);
  assert.strictEqual(DR.hasUnreadDrawings({ evidence: [{ name: 'a.dwg' }] }), true);
  assert.strictEqual(DR.hasUnreadDrawings({ evidence: [{ name: 'a.pdf', stage: 'Quotation', drawingReading: { status: 'failed' } }] }), false);
  assert.match(DR.plainFileStatus({ name: 'a.dwg', drawingReading: { status: 'failed' } }), /could not be read/);
  assert.strictEqual(DR.plainFileStatus({ name: 'a.pdf', drawingReading: { status: 'done' } }), 'Drawing read.');
});

test('Stage 1 pages never contain the figures panel; Stage 2 pages do', () => {
  ['yourProjectUploadPanel', 'stage1Workspace', 'stage1ReportLines', 'stage1ReportMarkup', 'projectDocuments'].forEach(name => {
    assert.doesNotMatch(body(name), /drawingReadingHost|drawingReading\.panelInner|stage2SpottedMarkup/, name + ' must not show reading figures');
  });
  ['stage2EvidencePanelHTML', 'stage2WindSnowMarkup', 'stage2PackSections'].forEach(name => {
    assert.match(body(name), /drawingReadingHost/, name + ' should host the panel');
  });
  assert.match(body('stage2PackSections'), /stage2SpottedMarkup/);
  // 29 Dec 2026: uploads only happen in Stage 2, so the Stage 1 report no longer reports unread uploads.
  assert.doesNotMatch(body('stage1ReportLines'), /STAGE1_UNREAD_TEXT/);
  assert.match(app, /const STAGE1_UNREAD_TEXT='Need info – your uploaded drawings could not be checked against your answers\.'/);
});

test('every upload path starts a reading after the file is stored', () => {
  const upload = body('uploadProjectFiles');
  assert.ok(upload.indexOf('storagePath=path') < upload.indexOf('drawingReading.start'));
  assert.match(body('projectDocuments'), /drawingReading\.start\(p,p\.evidence\[index\]/);
});

test('pure server modules load and export', () => {
  const R = require('../api/_reading.js');
  assert.strictEqual(typeof R.makeRateLimiter, 'function');
  assert.strictEqual(typeof R.featureOn, 'function');
  const D = require('../api/_dwg/dxf-summary.js');
  assert.ok(D !== undefined);
  assert.strictEqual(typeof require('../api/upload-reading.js'), 'function');
});

// ---- Paid Stage 2 gate on the reading routes (fetch and env are faked; no network) ----
async function withPlan(row, run, opts) {
  const keep = { fetch: global.fetch, env: Object.assign({}, process.env) };
  Object.assign(process.env, { PROJECT_CHECK_UPLOAD_READING: 'on', STAGE2_MODE: 'paid', STRIPE_SECRET_KEY: 'k', STRIPE_PRICE_ID: 'p', SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc' });
  if (opts && opts.preview) { process.env.STAGE2_MODE = 'open'; delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_PRICE_ID; }
  const calls = [];
  global.fetch = async (url) => {
    calls.push(String(url));
    if (/\/auth\/v1\/user$/.test(url)) return { ok: true, status: 200, json: async () => ({ id: 'user-1' }) };
    if (/\/rest\/v1\/subscriptions/.test(url)) return { ok: true, status: 200, json: async () => (row ? [row] : []) };
    throw new Error('unexpected fetch ' + url);
  };
  try { return await run(calls); } finally { global.fetch = keep.fetch; process.env = keep.env; }
}
function fakeRes() {
  const r = { code: 0, headers: {}, body: '', setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, send(b) { r.body = b; return r; }, json(b) { r.body = JSON.stringify(b); return r; }, end() { return r; } };
  return r;
}
const authed = { method: 'POST', headers: { authorization: 'Bearer abcdefghijklmnop', 'x-forwarded-for': '203.0.113.9' }, body: { name: 'a.png', dataUrl: 'data:image/png;base64,AAAA' } };

test('requireStage2Entitlement: only active, unpaused, uncancelled plans pass', async () => {
  const R = require('../api/_reading.js');
  const good = await withPlan({ active: true, paused: false, cancelled: false }, () => R.requireStage2Entitlement('user-1'));
  assert.strictEqual(good.ok, true);
  for (const row of [null, { active: false, paused: false, cancelled: false }, { active: true, paused: true, cancelled: false }, { active: true, paused: false, cancelled: true }]) {
    const r = await withPlan(row, () => R.requireStage2Entitlement('user-1'));
    assert.deepStrictEqual([r.ok, r.status], [false, 403], JSON.stringify(row));
  }
});

test('upload-reading and drawing-dwg return 403 JSON for a free user, and the AI is never reached', async () => {
  for (const file of ['../api/upload-reading.js', '../api/drawing-dwg.js']) {
    const handler = require(file);
    const res = fakeRes();
    await withPlan({ active: false, paused: false, cancelled: false }, (calls) => handler(authed, res).then(() => {
      assert.strictEqual(res.code, 403, file);
      assert.match(JSON.parse(res.body).error, /Stage 2/);
      assert.ok(calls.every((u) => !/gemini|ai-gateway/.test(u)));
    }));
  }
});

test('an entitled user passes the gate (upload-reading goes on to the 400 body check, not 403)', async () => {
  const handler = require('../api/upload-reading.js');
  const res = fakeRes();
  await withPlan({ active: true, paused: false, cancelled: false }, () => handler(Object.assign({}, authed, { body: {} }), res));
  assert.strictEqual(res.code, 400);
  const dwg = require('../api/drawing-dwg.js'), res2 = fakeRes();
  await withPlan({ active: true, paused: false, cancelled: false }, () => dwg(Object.assign({}, authed, { body: {} }), res2));
  assert.strictEqual(res2.code, 400);
});
