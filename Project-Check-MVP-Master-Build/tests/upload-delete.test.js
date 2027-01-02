// Deleting an uploaded project document. Loads the real app scripts into a Node vm with a small stand-in DOM. All values are made up.
// Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const ID = '11111111-2222-4333-8444-555555555555';

// Stand-in element: records innerHTML and finds buttons (by id, or by data attribute) from the markup.
function el(id) {
  const e = {
    id: id || '', _html: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, value: '', files: [], onclick: null, onchange: null,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {}, addEventListener() {}, appendChild() {}, insertBefore() {},
    remove() {}, focus() {}, click() {}, closest() { return { dataset: {} }; }, contains() { return false; },
    get firstChild() { return null; },
    querySelector(sel) { return e._find(sel)[0] || null; },
    querySelectorAll(sel) { return e._find(sel); },
    _find(sel) {
      const out = [];
      const m = /^\[(data-[a-z-]+)\]$/.exec(sel);
      if (m) {
        const attr = m[1], re = new RegExp('<button[^>]*' + attr + '="([^"]*)"', 'g');
        let x; while ((x = re.exec(e._html))) { const k = attr + '=' + x[1]; const b = e._kids[k] || (e._kids[k] = el()); b.dataset[attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = x[1]; out.push(b); }
      } else if (sel[0] === '#') {
        const key = sel.slice(1);
        if (e._html.includes('id="' + key + '"')) { if (!e._kids[key]) {
            e._kids[key] = el(key);
            const sec = new RegExp('<(section|button|p|input)[^>]*id="' + key + '"[^>]*>([\\s\\S]*?)</\\1>').exec(e._html);
            if (sec) e._kids[key]._html = sec[2];
            else e._kids[key]._html = '';
          }
          out.push(e._kids[key]); }
      }
      return out;
    },
    _kids: {}
  };
  Object.defineProperty(e, 'innerHTML', { get() { return e._html; }, set(v) { e._html = v; e._kids = {}; } });
  return e;
}

function loadApp(platform) {
  const app = el('app'), registry = {};
  const byId = id => (registry[id] = registry[id] || el(id));
  const store = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
  const ctx = {
    document: {
      querySelector: s => (s === '#app' ? app : s[0] === '#' ? byId(s.slice(1)) : el()), querySelectorAll: () => [], getElementById: byId,
      createElement: () => el(), addEventListener() {}, body: el(), head: el(), activeElement: null
    },
    localStorage: store(), sessionStorage: store(), location: { hash: '', search: '', pathname: '/' }, history: { replaceState() {} },
    URLSearchParams, crypto: require('crypto').webcrypto, console, setTimeout: () => 0, clearTimeout() {},
    fetch: () => Promise.reject(new Error('offline')), navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, FileReader: function () {}, Image: function () {}, Blob: function () {}, atob: s => s, btoa: s => s,
    addEventListener() {}, scrollTo() {}, TextDecoder, TextEncoder, alert() {}
  };
  ctx.confirms = []; ctx.confirmAnswer = true;
  ctx.confirm = m => { ctx.confirms.push(m); return ctx.confirmAnswer; };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  if (platform) ctx.ProjectCheckPlatform = Object.assign({ captureState: async () => ({}) }, platform);
  vm.createContext(ctx);
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  ctx.app = app; ctx.byId = byId;
  ctx.run = code => vm.runInContext(code, ctx);
  return ctx;
}

function setup(platform, evidence) {
  const ctx = loadApp(platform);
  const p = {
    id: ID, owner: 'u1', name: 'Example project', address: '1 Example Road', status: 'Active', stage: 'Stage 1',
    facts: { alreadyHave: ['none'] }, stage2: {}, quotes: [], history: [], risks1: [], actions1: [], risks2: [], actions2: [], uploads: { s1: 2, s2: 0 },
    evidence: evidence || [
      { name: 'plan-a.pdf', size: 10, type: 'application/pdf', at: '2026-12-01T10:00:00Z', storagePath: 'u1/' + ID + '/a.pdf', uploadFor: 'sitePlan', versions: [{ name: 'plan-a-old.pdf', storagePath: 'u1/' + ID + '/a-old.pdf' }] },
      { name: 'photo-b.png', size: 10, type: 'image/png', at: '2026-12-02T10:00:00Z', storagePath: 'u1/' + ID + '/b.png', uploadFor: 'sitePhotos' },
      { name: 'old-c.pdf', size: 10, type: 'application/pdf', at: '2026-12-03T10:00:00Z' }
    ]
  };
  ctx.__p = p; ctx.run('state.user={id:"u1",name:"Example User"};state.users=[state.user];state.projects=[__p]');
  return { ctx, p };
}
const names = p => p.evidence.map(e => e.name);

test('Project Documents shows Download, Replace and Delete for each file once Stage 2 is open', () => {
  const { ctx, p } = setup();
  // 29 Dec 2026: uploads (and Replace) only happen in Stage 2.
  p.stage1Complete = true; p.stage2Complete = true; p.stage = 'Stage 2';
  ctx.run(`projectDocuments("${ID}")`);
  const html = ctx.app.innerHTML;
  assert.strictEqual((html.match(/class="btn secondary document-delete"/g) || []).length, 3);
  assert.strictEqual((html.match(/>Download</g) || []).length, 3);
  assert.strictEqual((html.match(/>Replace</g) || []).length, 3);
  assert(html.includes('aria-label="Delete plan-a.pdf"'));
  assert(html.includes(`deleteProjectDocumentEntry('${ID}',2)`));
});

test('cancelling the confirmation changes nothing', () => {
  const calls = [];
  const { ctx, p } = setup({ enabled: true, deleteProjectDocument: async (...a) => { calls.push(a); } });
  ctx.confirmAnswer = false;
  ctx.run(`deleteProjectDocumentEntry("${ID}",0)`);
  assert.deepStrictEqual(names(p), ['plan-a.pdf', 'photo-b.png', 'old-c.pdf']);
  assert.strictEqual(p.history.length, 0);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(ctx.confirms[0], 'Delete "plan-a.pdf" from this project?');
});

test('confirming removes only that document, logs it, calls the platform and re-renders', async () => {
  const calls = [];
  const { ctx, p } = setup({ enabled: true, deleteProjectDocument: async (...a) => { calls.push(a); return { removed: true }; } });
  const entry = p.evidence[0];
  await ctx.run(`deleteProjectDocumentEntry("${ID}",0)`);
  assert.deepStrictEqual(names(p), ['photo-b.png', 'old-c.pdf']);
  assert(p.history.some(h => h.text === 'Project document deleted: plan-a.pdf'));
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0][0], ID);
  assert.strictEqual(calls[0][1], entry);
  assert(ctx.app.innerHTML.includes('2 document(s) recorded'));
  assert(!ctx.app.innerHTML.includes('plan-a.pdf'));
  assert.strictEqual(ctx.byId('projectDocumentUploadStatus').textContent, 'Deleted plan-a.pdf.');
});

test('an older record without a stored path is only removed from the project', () => {
  const calls = [];
  const { ctx, p } = setup({ enabled: true, deleteProjectDocument: async (...a) => { calls.push(a); } });
  ctx.run(`deleteProjectDocumentEntry("${ID}",2)`);
  assert.deepStrictEqual(names(p), ['plan-a.pdf', 'photo-b.png']);
  assert.strictEqual(calls.length, 0);
});

test('a failing or throwing platform delete keeps the document, shows an error and never says Deleted', async () => {
  for (const make of [() => Promise.reject(new Error('storage down')), () => { throw new Error('sync boom'); }, async () => ({ removed: false, error: 'storage timeout' })]) {
    const { ctx, p } = setup({ enabled: true, deleteProjectDocument: make });
    await ctx.run(`deleteProjectDocumentEntry("${ID}",1)`);
    assert.deepStrictEqual(names(p), ['plan-a.pdf', 'photo-b.png', 'old-c.pdf']);
    assert(!p.history.some(h => h.text === 'Project document deleted: photo-b.png'));
    const status = ctx.byId('projectDocumentUploadStatus').textContent;
    assert(status.includes('Could not delete "photo-b.png"'), status);
    assert(!status.startsWith('Deleted '), status);
  }
});

test('Your project panel no longer offers uploads or deletes, and keeps earlier files stored', () => {
  // 29 Dec 2026: uploads only happen in Stage 2. Files uploaded earlier in Stage 1 stay stored.
  const { ctx, p } = setup({ enabled: true, deleteProjectDocument: async () => {} });
  const panel = ctx.run('yourProjectUploadPanel()');
  assert(panel.includes('Got drawings or planning documents? You can upload them in Stage 2 for us to check.'));
  assert(!panel.includes('data-yp-delete') && !panel.includes('data-yp-upload') && !panel.includes('type="file"'));
  ctx.run(`yourProject("${ID}")`);
  const uploads = ctx.app.querySelector('#ypUploads');
  assert(uploads.innerHTML.includes('Got drawings or planning documents? You can upload them in Stage 2 for us to check.'));
  assert(!uploads.innerHTML.includes('type="file"'));
  assert.deepStrictEqual(names(p), ['plan-a.pdf', 'photo-b.png', 'old-c.pdf']);
});

test('Project Documents in Stage 1 lists earlier files with Download and Delete, but no upload or Replace', () => {
  const { ctx, p } = setup();
  ctx.run(`projectDocuments("${ID}")`);
  const html = ctx.app.innerHTML;
  assert(!html.includes('type="file"'), 'no file input in Stage 1');
  assert(!html.includes('>Replace<'));
  assert(html.includes('Got drawings or planning documents? You can upload them in Stage 2 for us to check.'));
  assert.strictEqual((html.match(/>Download</g) || []).length, 3);
  assert.strictEqual((html.match(/class="btn secondary document-delete"/g) || []).length, 3);
  assert.deepStrictEqual(names(p), ['plan-a.pdf', 'photo-b.png', 'old-c.pdf']);
});

test('upload counter is untouched by deletion and the cap code is unchanged', () => {
  const { ctx, p } = setup({ enabled: true, deleteProjectDocument: async () => {} });
  ctx.run(`deleteProjectDocumentEntry("${ID}",0)`);
  ctx.run(`deleteProjectDocumentEntry("${ID}",0)`);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.uploads)), { s1: 2, s2: 0 });
  const src = read('app.js');
  for (const line of [
    'const STAGE1_UPLOAD_LIMIT=2;', 'const UPLOAD_LIMIT=2;',
    "function uploadKey(stage){return stage==='Stage 1'?'s1':(typeof stage==='string'&&/^Stage (1 complete|2)/.test(stage))?'s2':null}",
    "function uploadsUsed(p,stage){let k=uploadKey(stage);return k?((p.uploads&&p.uploads[k])||0):0}",
    "function uploadsLabel(p,stage){return `Uploads (${Math.min(uploadsUsed(p,stage),UPLOAD_LIMIT)}/${UPLOAD_LIMIT})`}"
  ]) assert(src.includes(line), line);
  const del = src.slice(src.indexOf('function deleteProjectDocumentEntry'), src.indexOf('async function viewProjectDocument'));
  assert(!/uploads/.test(del.replace(/uploadNote/g, '')), 'delete code never touches p.uploads');
});

test('platform deleteProjectDocument never throws and checks ownership', async () => {
  const src = read('platform.js');
  assert(/deleteProjectDocument,uploadProjectDocument\}/.test(src));
  const body = src.slice(src.indexOf('async function deleteProjectDocument'), src.indexOf('async function projectDocumentUrl'));
  const removed = [], rows = [];
  const mk = (user, fail) => new Function('enabled', 'client', 'assert', 'console', body + '; return deleteProjectDocument;')(true, {
    auth: { getSession: async () => ({ data: { session: user ? {} : null } }), getUser: async () => ({ data: { user } }) },
    storage: { from: () => ({ remove: async p => { if (fail) throw new Error('x'); removed.push(...p); return { error: null }; } }) },
    from: () => ({ delete: () => ({ in: (c, v) => ({ eq: async () => { rows.push(...v); return { error: null }; } }) }) })
  }, e => { if (e) throw e; }, { warn() {} });
  const entry = { storagePath: 'u1/' + ID + '/a.pdf', versions: [{ storagePath: 'u1/' + ID + '/old.pdf' }, { storagePath: 'other/' + ID + '/x.pdf' }] };
  assert.strictEqual((await mk(null)(ID, entry)).removed, false);
  assert.strictEqual((await mk({ id: 'u1' }, true)(ID, entry)).removed, false);
  assert.strictEqual((await mk({ id: 'u1' })(ID, { storagePath: 'other/' + ID + '/a.pdf' })).removed, false);
  assert.strictEqual((await mk({ id: 'u1' })(ID, entry)).removed, true);
  assert.deepStrictEqual(removed, ['u1/' + ID + '/a.pdf', 'u1/' + ID + '/old.pdf']);
  assert.deepStrictEqual(rows, removed);
});
