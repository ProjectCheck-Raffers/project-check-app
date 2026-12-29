const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'Project-Check-MVP-Master-Build');
const MIG = path.join(ROOT, 'supabase', 'migrations');

const readApp = rel => fs.readFileSync(path.join(APP, rel), 'utf8');
const readMig = name => fs.readFileSync(path.join(MIG, name), 'utf8');

const R = require(path.join(APP, 'api', '_reading.js'));
const S2 = require(path.join(APP, 'api', '_stage2-mode.js'));
const UploadGuard = require(path.join(APP, 'upload-guard.js'));
const stage2Access = require(path.join(APP, 'api', 'stage2-access.js'));
const stripeCheckout = require(path.join(APP, 'api', 'stripe-checkout.js'));
const platformConfig = require(path.join(APP, 'api', 'platform-config.js'));

function makeMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(obj) { this.body = obj; return this; },
    send(s) { this.body = s; return this; },
    end() { return this; }
  };
}

test('Account deletion migration: strictly scoped to auth.uid() with zero args, cascade fixes and matching undo SQL', () => {
  const sql = readMig('20261229_001_account_deletion.sql');
  const undo = readMig('20261229_001_account_deletion.undo.sql');

  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.delete_my_account()'));
  assert.ok(sql.includes('v_uid uuid := auth.uid();'));
  assert.ok(sql.includes("SET search_path = ''"));
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;'));
  assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;'));
  assert.ok(sql.includes('FROM storage.objects') && sql.includes('project-documents'));
  assert.ok(sql.includes('invites_invited_by_fkey') && sql.includes('ON DELETE SET NULL'));
  assert.ok(sql.includes('project_events_actor_id_fkey') && sql.includes('ALTER COLUMN actor_id DROP NOT NULL'));
  assert.ok(sql.includes('DELETE FROM auth.users WHERE id = v_uid;'));
  assert.ok(undo.includes('DROP FUNCTION IF EXISTS public.delete_my_account();'));
});

test('Account deletion UI & platform.js: requires typing DELETE and stops if storage removal fails', () => {
  const platform = readApp('platform.js');
  const app = readApp('app.js');
  assert.ok(platform.includes('async function deleteAccount()'));
  assert.ok(platform.includes('listUserStoragePaths(user.id)'));
  assert.ok(platform.includes('client.rpc("delete_my_account")'));
  assert.ok(app.includes('function openDeleteAccountDialog()'));
  assert.ok(app.includes("input.value.trim()!=='DELETE'"));
  assert.ok(app.includes('Delete my account'));
});

test('AI reading daily cap: default 30, env override, blocks on limit with plain UK English message, resets next UTC day', async () => {
  const prevLimit = process.env.PROJECT_CHECK_AI_DAILY_LIMIT;
  try {
    delete process.env.PROJECT_CHECK_AI_DAILY_LIMIT;
    assert.equal(R.dailyReadingLimit(), 30);

    process.env.PROJECT_CHECK_AI_DAILY_LIMIT = '5';
    assert.equal(R.dailyReadingLimit(), 5);

    R.resetMemoryDailyQuota();
    const day1 = Date.UTC(2026, 11, 29, 10, 0, 0);
    const day2 = Date.UTC(2026, 11, 30, 0, 1, 0);

    for (let i = 1; i <= 3; i++) {
      const r = await R.consumeDailyQuota('user-a', '', { limit: 3, nowMs: day1, supabaseUrl: '', supabaseAnonKey: '' });
      assert.equal(r.ok, true);
      assert.equal(r.used, i);
    }
    const blocked = await R.consumeDailyQuota('user-a', '', { limit: 3, nowMs: day1, supabaseUrl: '', supabaseAnonKey: '' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.limit, 3);

    const otherUser = await R.consumeDailyQuota('user-b', '', { limit: 3, nowMs: day1, supabaseUrl: '', supabaseAnonKey: '' });
    assert.equal(otherUser.ok, true);

    const nextDay = await R.consumeDailyQuota('user-a', '', { limit: 3, nowMs: day2, supabaseUrl: '', supabaseAnonKey: '' });
    assert.equal(nextDay.ok, true);
    assert.equal(nextDay.used, 1);

    const msg = R.dailyQuotaMessage(30);
    assert.ok(msg.includes('30 AI drawing readings'));
    assert.ok(msg.includes('try again tomorrow'));
  } finally {
    if (prevLimit === undefined) delete process.env.PROJECT_CHECK_AI_DAILY_LIMIT;
    else process.env.PROJECT_CHECK_AI_DAILY_LIMIT = prevLimit;
    R.resetMemoryDailyQuota();
  }
});

test('AI reading 8-page server cap: accepts 1..8 and rejects >8 or non-integers', () => {
  assert.deepEqual(R.validateReadingPage(undefined), { ok: true, page: null });
  assert.deepEqual(R.validateReadingPage(1), { ok: true, page: 1 });
  assert.deepEqual(R.validateReadingPage(8), { ok: true, page: 8 });
  const over = R.validateReadingPage(9);
  assert.equal(over.ok, false);
  assert.equal(over.status, 400);
  assert.ok(over.message.includes('first 8 pages'));
  const bad = R.validateReadingPage(0);
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 400);
});

test('Storage upload hardening migration matches UploadGuard allowed extensions and MIME types', () => {
  const sql = readMig('20261229_003_storage_upload_hardening.sql');
  const undo = readMig('20261229_003_storage_upload_hardening.undo.sql');
  for (const ext of ['pdf', 'docx', 'doc', 'rtf', 'dwg', 'png', 'jpg']) {
    assert.ok(sql.includes("'" + ext + "'"), 'Storage migration missing extension ' + ext);
  }
  assert.ok(UploadGuard.DEFAULT_ALLOWED.includes('pdf'));
  assert.ok(UploadGuard.DEFAULT_ALLOWED.includes('dwg'));
  assert.ok(sql.includes('application/pdf'));
  assert.ok(sql.includes('application/msword'));
  assert.ok(sql.includes('application/rtf'));
  assert.ok(sql.includes('image/vnd.dwg'));
  assert.ok(sql.includes('file_size_limit = 26214400'));
  assert.ok(undo.includes('DROP POLICY IF EXISTS "private project document upload"'));
});

test('File delete error handling: never reports Deleted on storage failure and offers Try again', () => {
  const platform = readApp('platform.js');
  const app = readApp('app.js');
  assert.ok(platform.includes('return {removed:false,error:'));
  assert.ok(app.includes('async function deleteProjectDocumentEntry'));
  assert.ok(app.includes('await ProjectCheckPlatform.deleteProjectDocument'));
  assert.ok(app.includes('Could not delete "'));
  assert.ok(app.includes('The file was kept.'));
  assert.ok(app.includes('Try again'));
});

test('STAGE2_MODE resolver: defaults to coming-soon, supports open, allowlist, and paid fail-closed', async () => {
  assert.equal(S2.getStage2Mode({}), 'coming-soon');
  assert.equal(S2.getStage2Mode({ STAGE2_MODE: 'open' }), 'open');
  assert.equal(S2.getStage2Mode({ STAGE2_MODE: 'paid' }), 'paid');
  assert.equal(S2.getStage2Mode({ STAGE2_MODE: 'invalid' }), 'coming-soon');

  const blocked = await S2.resolveStage2Access({ user: { id: 'u1', email: 'client@example.com' }, env: {} });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.mode, 'coming-soon');
  assert.equal(blocked.message, S2.STAGE2_COMING_SOON_MESSAGE);

  const allowedTest = await S2.resolveStage2Access({
    user: { id: 'u2', email: 'Tester@Example.com' },
    env: { STAGE2_MODE: 'coming-soon', STAGE2_ALLOW_EMAILS: 'other@a.com, tester@example.com' }
  });
  assert.equal(allowedTest.ok, true);
  assert.equal(allowedTest.allowed, true);
  assert.equal(allowedTest.mode, 'allowlist');

  const openRes = await S2.resolveStage2Access({ user: null, env: { STAGE2_MODE: 'open' } });
  assert.equal(openRes.ok, true);
  assert.equal(openRes.allowed, true);
  assert.equal(openRes.mode, 'open');

  const paidMissing = await S2.resolveStage2Access({
    user: { id: 'u1', email: 'client@example.com' },
    env: { STAGE2_MODE: 'paid', STRIPE_SECRET_KEY: 'sk_test_x' }
  });
  assert.equal(paidMissing.ok, false);
  assert.equal(paidMissing.allowed, false);
  assert.equal(paidMissing.mode, 'coming-soon');

  const paidActive = await S2.resolveStage2Access({
    user: { id: 'u1', email: 'client@example.com' },
    env: { STAGE2_MODE: 'paid', STRIPE_SECRET_KEY: 'sk', STRIPE_PRICE_ID: 'pr', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'srk' },
    fetchImpl: async () => ({ ok: true, json: async () => [{ status: 'active', active: true, paused: false, cancelled: false }] })
  });
  assert.equal(paidActive.ok, true);
  assert.equal(paidActive.allowed, true);
  assert.equal(paidActive.mode, 'paid');
});

test('API endpoints enforce STAGE2_MODE coming-soon by default', async () => {
  const prev = process.env.STAGE2_MODE;
  const prevAllow = process.env.STAGE2_ALLOW_EMAILS;
  try {
    delete process.env.STAGE2_MODE;
    delete process.env.STAGE2_ALLOW_EMAILS;

    const r1 = makeMockRes();
    await stage2Access({ method: 'GET', headers: {} }, r1);
    assert.equal(r1.statusCode, 200);
    assert.equal(r1.body.allowed, false);
    assert.equal(r1.body.mode, 'coming-soon');
    assert.equal(r1.body.message, S2.STAGE2_COMING_SOON_MESSAGE);

    const r2 = makeMockRes();
    await stripeCheckout({ method: 'POST', headers: {}, body: {} }, r2);
    assert.equal(r2.statusCode, 403);
    assert.equal(r2.body.allowed, false);
    assert.equal(r2.body.mode, 'coming-soon');

    const r3 = makeMockRes();
    platformConfig({ method: 'GET', headers: {} }, r3);
    assert.equal(r3.statusCode, 200);
    assert.ok(r3.body.includes('"stage2Mode":"coming-soon"'));
  } finally {
    if (prev === undefined) delete process.env.STAGE2_MODE; else process.env.STAGE2_MODE = prev;
    if (prevAllow === undefined) delete process.env.STAGE2_ALLOW_EMAILS; else process.env.STAGE2_ALLOW_EMAILS = prevAllow;
  }
});

test('Footer links, Stage 2 AI upload notice, PECR Schedule A1 para 4, US server note, and .vercelignore', () => {
  const app = readApp('app.js');
  const privacy = readApp('privacy.html');
  const terms = readApp('terms.html');
  const index = readApp('index.html');
  const pricing = readApp('pricing.html');
  const stage2 = readApp('stage-2.html');
  const platform = readApp('platform.js');
  const vercelignore = readApp('.vercelignore');
  const perfSql = readMig('20261229_004_performance_indexes_and_rls.sql');
  const perfUndo = readMig('20261229_004_performance_indexes_and_rls.undo.sql');

  for (const [name, content] of [['app.js', app], ['index.html', index], ['pricing.html', pricing], ['stage-2.html', stage2], ['privacy.html', privacy], ['terms.html', terms]]) {
    assert.ok(content.includes('href="/privacy"'), name + ' missing /privacy link');
    assert.ok(content.includes('href="/terms"'), name + ' missing /terms link');
  }

  assert.ok(app.includes('Files you upload are read by AI to check them against your project. See our <a href="/privacy" data-route="privacy">Privacy Policy</a>.'));

  for (const [name, content] of [['privacy.html', privacy], ['app.js', app]]) {
    assert.ok(content.includes('Schedule A1 paragraph 4'), name + ' missing PECR Schedule A1 paragraph 4');
    assert.ok(!content.includes('regulation 6(4)'), name + ' still has old regulation 6(4)');
    assert.ok(content.includes('United States (Vercel iad1)'), name + ' missing US server note');
    assert.ok(content.includes('DRAFT'), name + ' lost DRAFT banner');
    assert.ok(/SOLICITOR TO/i.test(content), name + ' lost SOLICITOR marker');
  }

  assert.ok(platform.includes('pruneExpiredPendingProfile();'));
  assert.ok(vercelignore.trim() === 'tests/');

  for (const idx of ['client_questions_project_id_idx', 'documents_owner_id_idx', 'documents_project_id_idx', 'invites_invited_by_idx', 'project_events_actor_id_idx', 'supplier_quotes_project_id_idx']) {
    assert.ok(perfSql.includes(idx), 'Perf migration missing index ' + idx);
    assert.ok(perfUndo.includes(idx), 'Perf undo missing index ' + idx);
  }
  assert.ok(perfSql.includes('(select auth.uid())'));
});
