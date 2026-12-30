// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/one-project-limit.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const MSG = 'Your free plan covers one project. Open your existing project to carry on.';

function load(email, count) {
  const make = () => {
    const children = {};
    return {
      innerHTML: '', textContent: '', hidden: false, style: {}, dataset: {}, value: '', files: [],
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {}, addEventListener() {}, appendChild() {},
      replaceChildren(child) { this.innerHTML = child ? child.innerHTML : ''; this.child = child; },
      remove() {}, focus() {}, click() {}, scrollIntoView() {},
      querySelector(s) { return children[s] || (children[s] = make()); },
      querySelectorAll() { return []; }, closest() { return null; }, contains() { return false; }
    };
  };
  const app = make(), created = [];
  const store = () => ({ getItem() { return null; }, setItem() {}, removeItem() {} });
  const ctx = {
    document: { querySelector: s => s === '#app' ? app : make(), querySelectorAll: () => [], getElementById: () => make(),
      createElement: () => { const e = make(); created.push(e); return e; }, addEventListener() {}, body: make(), head: make(), activeElement: null },
    localStorage: store(), sessionStorage: store(), location: { hash: '', search: '', pathname: '/' }, history: { replaceState() {} },
    URLSearchParams, crypto: require('crypto').webcrypto, console, setTimeout: () => 0, clearTimeout() {},
    fetch: () => Promise.reject(new Error('offline')), alerts: [], navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, FileReader: function () {}, Image: function () {}, Blob: function () {}, atob: s => s, btoa: s => s,
    addEventListener() {}, scrollTo() {}, TextDecoder, TextEncoder, PROJECT_CHECK_PLATFORM_CONFIG: {}
  };
  ctx.alert = m => ctx.alerts.push(m);
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['geometry.js', 'drawing.js', 'background-checks.js', 'evidence.js', 'site-layout.js', 'building-layout.js', 'regs-checker/checker.js', 'stage2-content.js', 'app.js']) vm.runInContext(read(f), ctx, { filename: f });
  const run = code => vm.runInContext(code, ctx);
  ctx.__email = email;
  run('state.user={id:"u1",email:__email,name:"Example User"};state.users=[state.user];');
  const projects = n => Array.from({ length: n }, (_, i) => ({
    id: '11111111-2222-4333-8444-55555555555' + i, owner: 'u1', name: 'Example project ' + (i + 1), address: '1 Example Road',
    status: 'Active', stage: 'Stage 1', facts: { buildingUse: 'Warehousing and general storage' }, stage2: {}, evidence: [], quotes: [], history: []
  }));
  const setCount = n => { ctx.__p = projects(n); run('state.projects=__p'); };
  setCount(count);
  ctx.PC_REGS_RULES = JSON.parse(read('regs-checker/rules.json'));
  ctx.routes = [];
  ctx.syncAuth = () => {};
  return { ctx, run, app, created, setCount };
}

for (const email of ['home@srathbone.co.uk', 'stuart@srathbone.co.uk', 'customer@example.com']) {
  for (const count of [0, 1, 2]) {
    const blocked = email === 'customer@example.com' && count > 0;
    test(email + ' with ' + count + ' project(s): ' + (blocked ? 'blocked' : 'can create'), () => {
      const { ctx, run, app, setCount } = load(email, count);
      assert.strictEqual(run('canCreateProject()'), !blocked);
      ctx.dashboard();
      assert.strictEqual(app.innerHTML.includes('id="dashStartNew"'), count > 0 && !blocked);
      assert.strictEqual(app.innerHTML.includes(MSG), blocked);
      if (count === 0) assert(app.innerHTML.includes('No projects yet'));
      for (let i = 1; i <= count; i++) assert(app.innerHTML.includes('Example project ' + i));

      ctx.location.hash = '#createProject';
      app.innerHTML = '';
      ctx.render();
      assert.strictEqual(app.innerHTML.includes('id="npCreate"'), !blocked, 'direct create route');
      assert.strictEqual(app.innerHTML.includes(MSG), blocked);

      app.innerHTML = '';
      ctx.location.hash = '#dashboard';
      ctx.newProject();
      if (blocked) {
        assert(app.innerHTML.includes(MSG));
        assert(!app.innerHTML.includes('id="npCreate"'));
      } else {
        assert.strictEqual(ctx.location.hash.replace(/^#/, ''), 'createProject');
      }
      assert.strictEqual(run('myProjects().length'), count, 'existing projects are kept');

      // A form opened before another project appeared must refuse on submit.
      setCount(0);
      ctx.projectBriefModal(undefined, false, true);
      const form = app.child;
      assert(form.innerHTML.includes('id="npCreate"'));
      setCount(count);
      ctx.alerts.length = 0;
      const fields = {
        '#npName': 'New example project', '#npRole': 'Owner', '#npUse': 'Warehousing and general storage',
        '#npType': 'Free-standing building', '#npAddress': '2 Example Road', '#npPitch': '10', 'input[name="npSiteSame"]:checked': 'no'
      };
      for (const [k, v] of Object.entries(fields)) form.querySelector(k).value = v;
      ctx.save = () => {};
      ctx.route = () => {};
      form.querySelector('#npCreate').onclick();
      if (blocked) {
        assert.deepStrictEqual(ctx.alerts, [MSG]);
        assert.strictEqual(run('myProjects().length'), count);
      } else {
        assert.deepStrictEqual(ctx.alerts.filter(a => a === MSG), []);
        assert.strictEqual(run('myProjects().length'), count + 1, ctx.alerts.join(' | '));
      }
    });
  }
}

test('Exemption uses the sign-in email, ignoring case, and supports the config override', () => {
  const { ctx, run } = load('HOME@SRATHBONE.CO.UK', 1);
  assert.strictEqual(run('canCreateProject()'), true);
  run('state.user={id:"u1",email:"home@srathbone.co.uk",authEmail:"customer@example.com"}');
  assert.strictEqual(run('canCreateProject()'), false);

  const config = require('../api/platform-config.js');
  const previous = process.env.PROJECT_LIMIT_EXEMPT_EMAILS;
  const get = () => {
    let body;
    config({ method: 'GET' }, { setHeader() {}, status() { return this; }, send(b) { body = b; } });
    const out = { window: {} }; vm.runInNewContext(body, out);
    return out.window.PROJECT_CHECK_PLATFORM_CONFIG;
  };
  try {
    delete process.env.PROJECT_LIMIT_EXEMPT_EMAILS;
    assert.strictEqual(get().projectLimitExemptEmails, undefined);
    process.env.PROJECT_LIMIT_EXEMPT_EMAILS = ' Customer@Example.com , ';
    const value = get();
    assert.deepStrictEqual(Array.from(value.projectLimitExemptEmails), ['customer@example.com']);
    ctx.PROJECT_CHECK_PLATFORM_CONFIG = value;
    assert.strictEqual(run('canCreateProject()'), true);
    run('state.user.authEmail="home@srathbone.co.uk"');
    assert.strictEqual(run('canCreateProject()'), false);
  } finally {
    if (previous === undefined) delete process.env.PROJECT_LIMIT_EXEMPT_EMAILS;
    else process.env.PROJECT_LIMIT_EXEMPT_EMAILS = previous;
  }
});
