// Batch 1 pre-launch fixes: auth redirects, password recovery, idempotent profile, compact PDF images, small UI and copy fixes.
// platform.js runs in a Node vm with a made-up Supabase client. All values are made up.
// Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');

// ---- platform.js with a recording stand-in Supabase client ----
function loadPlatform({ search = '', hash = '', profileRow = null, origin = 'https://app.example.test' } = {}) {
  const calls = { signUp: [], resend: [], reset: [], upsert: [], insert: [] };
  let authListener = null;
  const user = { id: 'u-1', email: 'a@b.test', user_metadata: {}, identities: [{}] };
  const builder = table => {
    const b = {
      select() { return b; }, eq() { return b; }, order() { return b; },
      maybeSingle() { return Promise.resolve({ data: table === 'profiles' ? profileRow : null, error: null }); },
      then(res) { return Promise.resolve({ data: [], error: null }).then(res); },
      upsert(row, opts) { calls.upsert.push({ table, row, opts }); return Promise.resolve({ error: null }); },
      insert(row) { calls.insert.push({ table, row }); return Promise.resolve({ error: null }); }
    };
    return b;
  };
  const client = {
    auth: {
      signUp: async a => { calls.signUp.push(a); return { data: { user, session: { access_token: 't' } }, error: null }; },
      resend: async a => { calls.resend.push(a); return { error: null }; },
      resetPasswordForEmail: async (e, o) => { calls.reset.push({ e, o }); return { error: null }; },
      onAuthStateChange: cb => { authListener = cb; return { data: { subscription: {} } }; },
      getSession: async () => ({ data: { session: { user, access_token: 't' } }, error: null }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { nextLevel: 'aal1', currentLevel: 'aal1' }, error: null }) }
    },
    from: builder
  };
  const ctx = {
    console, URL, URLSearchParams, Date, JSON, Promise, setTimeout, clearTimeout,
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }
  };
  ctx.window = ctx;
  ctx.location = { origin, href: origin + '/' + search + hash, search, hash, pathname: '/' };
  ctx.PROJECT_CHECK_PLATFORM_CONFIG = { supabaseUrl: 'https://x.example.test', supabaseAnonKey: 'k' };
  ctx.supabase = { createClient: () => client };
  vm.createContext(ctx);
  vm.runInContext(read('platform.js'), ctx);
  return { platform: ctx.ProjectCheckPlatform, calls, fire: ev => authListener && authListener(ev) };
}
const tick = () => new Promise(r => setTimeout(r, 5));

test('sign-up sends emailRedirectTo as the site origin', async () => {
  const { platform, calls } = loadPlatform();
  await platform.signUp({ email: ' A@B.test ', password: 'x', name: 'n', company: 'c', companyAddress: 'a', mobile: 'm' });
  assert.strictEqual(calls.signUp[0].options.emailRedirectTo, 'https://app.example.test');
  assert.strictEqual(calls.signUp[0].email, 'a@b.test');
});

test('sign-up profile write is an upsert on id, never a plain insert', async () => {
  const { platform, calls } = loadPlatform();
  await platform.signUp({ email: 'a@b.test', password: 'x', name: 'n', company: 'c', companyAddress: 'a', mobile: 'm' });
  assert.strictEqual(calls.insert.length, 0);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(calls.upsert[0].opts)), { onConflict: 'id' });
});

test('password reset redirects to /?recovery=1 on the current origin', async () => {
  const { platform, calls } = loadPlatform({ origin: 'https://www.example.test' });
  await platform.requestPasswordReset('a@b.test');
  assert.strictEqual(calls.reset[0].o.redirectTo, 'https://www.example.test/?recovery=1');
});

test('resendConfirmation calls auth.resend for signup with the redirect', async () => {
  const { platform, calls } = loadPlatform();
  await platform.resendConfirmation(' A@B.test ');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(calls.resend[0])), { type: 'signup', email: 'a@b.test', options: { emailRedirectTo: 'https://app.example.test' } });
  await assert.rejects(() => platform.resendConfirmation('  '));
});

test('hydrate creates a missing profile idempotently (ignoreDuplicates, no insert, so no 409)', async () => {
  const { platform, calls } = loadPlatform({ profileRow: null });
  const state = await platform.hydrateState();
  assert.strictEqual(calls.insert.filter(c => c.table === 'profiles').length, 0);
  const create = calls.upsert.find(c => c.table === 'profiles');
  assert.ok(create, 'profile upsert');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(create.opts)), { onConflict: 'id', ignoreDuplicates: true });
  assert.strictEqual(state.user.id, 'u-1');
});

test('recovery is detected from ?recovery=1, #type=recovery and the PASSWORD_RECOVERY event', async () => {
  assert.strictEqual(loadPlatform({ search: '?recovery=1' }).platform.isRecovering(), true);
  assert.strictEqual(loadPlatform({ hash: '#access_token=a&type=recovery' }).platform.isRecovering(), true);
  assert.strictEqual(loadPlatform().platform.isRecovering(), false);
  const t = loadPlatform();
  let opened = 0;
  t.platform.onPasswordRecovery(() => { opened++; });
  t.fire('SIGNED_IN'); await tick();
  assert.strictEqual(opened, 0);
  t.fire('PASSWORD_RECOVERY'); await tick();
  assert.strictEqual(opened, 1);
  assert.strictEqual(t.platform.isRecovering(), true);
  t.platform.clearRecovery();
  assert.strictEqual(t.platform.isRecovering(), false);
});

// ---- app.js source checks ----
const app = read('app.js');
const authModalSrc = app.slice(app.indexOf("function authModal("), app.indexOf('// Business Terms & Conditions'));

test('authModal has no native alert() and uses status/alert banners', () => {
  assert.ok(!/[^.\w]alert\(/.test(authModalSrc), 'no alert( in authModal');
  assert.match(authModalSrc, /id="authStatus" role="status"/);
  assert.match(authModalSrc, /id="authError" role="alert"/);
  assert.match(authModalSrc, /Resend confirmation email/);
  assert.match(authModalSrc, /ProjectCheckPlatform\.resendConfirmation\(/);
});

test('reset form reuses the sign-up password rules', () => {
  assert.ok(!/at least 8 characters/i.test(authModalSrc));
  assert.match(authModalSrc, /<h2>Choose a new password<\/h2><p class="meta auth-center">\$\{PASSWORD_RULE_TEXT\}/);
  const reset = authModalSrc.slice(authModalSrc.indexOf("#resetPasswordBtn').onclick=async"));
  assert.match(reset.slice(0, 500), /passwordProblem\(password\)/);
  assert.ok(!/password\.length<8/.test(authModalSrc));
});

test('sign-up and reset pre-fill the sign-in email and show a persistent message', () => {
  assert.match(authModalSrc, /goSignin\(email,'Account created\./);
  assert.match(authModalSrc, /goSignin\(email,'If a Project Check account exists/);
  assert.match(authModalSrc, /goSignin\(d\.querySelector\('#caEmail'\)/);
});

test('session restore no longer redraws the sign-in page (cause of the lost first click)', () => {
  const restore = app.slice(app.indexOf('async function restorePlatformSession'), app.indexOf('setTimeout(restorePlatformSession,0)'));
  assert.match(restore, /\['signin','create'\]\.includes\(current\)&&!state\.user&&!mfaPending\)return;/);
  assert.match(restore, /isRecovering\?\.\(\)\)\{render\(\);openPasswordReset\(\)/);
  assert.match(app, /onPasswordRecovery\?\.\(/);
});

test('a recovery link always opens the reset panel', () => {
  assert.match(app, /function openPasswordReset\(\)/);
  assert.match(app, /isRecovering\?\.\(\):new[^;]*;?[^;]*setTimeout\(openPasswordReset,0\)/);
});

test('budget quote button asks for confirmation and lists what is shared', () => {
  assert.match(app, /onclick="confirmBudgetQuotes\('\$\{id\}'\)">Request 3 free budget quotes/);
  assert.ok(!/onclick="requestBudgetQuotes\(/.test(app));
  const fn = app.slice(app.indexOf('function confirmBudgetQuotes'), app.indexOf('async function requestBudgetQuotes'));
  assert.match(fn, /role="dialog" aria-modal="true"/);
  assert.match(fn, /budgetQuoteDetails\(p\)/);
  assert.match(fn, /Not shared:<\/b> your name, company, project name or address/);
  assert.match(fn, /#bqConfirm'\)\.onclick=async\(\)=>\{[^}]*requestBudgetQuotes\(id\)/);
  const details = app.slice(app.indexOf('function budgetQuoteDetails'), app.indexOf('function budgetQuoteCardMarkup'));
  for (const label of ['Length', 'Roller doors', 'Personnel doors', 'Heated or unheated', 'On the area now', 'Mezzanine', 'Postcode area']) assert.ok(details.includes(`'${label}'`), label);
  assert.ok(!/p\.name|customerName|user\.|company/i.test(details), 'no name or company in shared details');
  assert.ok((details.match(/p\.address/g) || []).length === 1 && details.includes('extractProjectPostcode(p.address)'), 'address only feeds the postcode area');
});

// ---- PDF images ----
const A = f => path.join(DIR, 'assets', f);
function pngSize(file) { const b = fs.readFileSync(A(file)); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bpp: b[25] === 6 ? 4 : 3 }; }

test('PDF embeds compact JPEGs, not the full-size PNG artwork', () => {
  assert.ok(!/addImage\(PC_LOGO_DATA_URL/.test(app));
  assert.ok(!/addImage\(PC_BUILDING_REPORT_DATA_URL,'PNG'/.test(app));
  assert.match(app, /addImage\(PC_LOGO_PDF_DATA_URL,'JPEG'/);
  assert.match(app, /addImage\(PC_BUILDING_REPORT_DATA_URL,'JPEG'/);
  assert.match(app, /addImage\(img,'PNG',left,y,imgW,imgH,'pc-illustration','FAST'\)/);
  assert.match(app, /fetch\(path\)/);
});

test('compact PDF image assets are real JPEGs and small', () => {
  let total = 0;
  for (const f of ['project-check-logo-pdf.jpg', 'project-check-building-reports-pdf.jpg']) {
    const b = fs.readFileSync(A(f));
    assert.deepStrictEqual([...b.subarray(0, 3)], [0xff, 0xd8, 0xff], f + ' is a JPEG');
    assert.ok(b.length < 150 * 1024, f + ' under 150 KB');
    total += b.length;
  }
  assert.ok(total < 300 * 1024);
  const raw = f => { const s = pngSize(f); return s.w * s.h * s.bpp; };
  // jsPDF wrote these PNGs out uncompressed, which is where the 17.8 MB came from.
  assert.ok(raw('project-check-logo.png') + raw('project-check-building-reports.png') > 15 * 1024 * 1024);
});

test('generated PDF stays under 500 KB (runs when jsPDF is installed)', t => {
  let jsPDF;
  try { ({ jsPDF } = require('jspdf')); } catch (e) { return t.skip('jspdf is not installed here'); }
  const uri = (f, m) => 'data:' + m + ';base64,' + fs.readFileSync(A(f)).toString('base64');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.addImage(uri('project-check-logo-pdf.jpg', 'image/jpeg'), 'JPEG', 18, 20, 22, 22, 'pc-logo', 'FAST');
  doc.addImage(uri('project-check-building-reports-pdf.jpg', 'image/jpeg'), 'JPEG', 18, 60, 80, 53, 'pc-reference', 'FAST');
  assert.ok(doc.output('arraybuffer').byteLength < 500 * 1024);
});

// ---- Static pages and styles ----
test('Stage 2 compare link goes to /pricing like the header links', () => {
  assert.match(read('stage-2.html'), /<a class="seo-btn seo-btn-outline" href="\/pricing" data-route="pricing">Compare Stage 1 and Stage 2/);
});

test('the phone menu button is hidden on desktop for signed-out visitors', () => {
  const css = read('styles.css');
  assert.match(css, /@media\(min-width:769px\)\{body:not\(\[data-signed-in="true"\]\) \.menu-button\{display:none!important\}\}/);
  assert.match(css, /@media\(max-width:768px\)\{\.topbar-nav\{display:none\}\}/);
  assert.match(app, /document\.body\.dataset\.signedIn=/);
  for (const f of ['index.html', 'pricing.html', 'stage-2.html', 'terms.html', 'privacy.html']) assert.match(read(f), /id="menuBtn"/, f);
});

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'vendor', 'playwright'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(js|html|css|json|txt|xml|md)$/.test(e.name)) out.push(p);
  }
  return out;
}

test('no old step label and no old preview domain anywhere in the app', () => {
  for (const f of walk(DIR)) {
    if (path.basename(f) === 'batch1-prelaunch.test.js') continue;
    const text = fs.readFileSync(f, 'utf8');
    assert.ok(!text.includes('Initial Questions'), 'Initial Questions in ' + f);
    assert.ok(!text.includes('project-check-mvp-master-build.vercel.app'), 'old domain in ' + f);
  }
  assert.match(app, /DRAWER_STAGE1_STEPS=\["Project Overview","Project Details","Your project"/);
});

test('banned terms are not introduced in the changed files', () => {
  for (const f of ['platform.js', 'app.js', 'stage-2.html', 'styles.css']) {
    const text = read(f);
    // app.js already holds one RAMS in an internal word-matching pattern (not shown to customers); nothing new may be added.
    const allowed = f === 'app.js' ? { RAMS: 1 } : {};
    for (const term of ['first-time buyers', 'RAMS', 'Stuart', 'text-searchable']) assert.strictEqual(text.split(term).length - 1, allowed[term] || 0, term + ' in ' + f);
  }
});
