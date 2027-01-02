const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../api/company-lookup.js');

function mockRes() {
  const res = { statusCode: 0, headers: {}, body: '' };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.status = c => { res.statusCode = c; return res; };
  res.send = b => { res.body = b; return res; };
  res.json = () => JSON.parse(res.body);
  return res;
}
async function call(query, method = 'GET', ip = '203.0.113.' + Math.floor(Math.random() * 250)) {
  const res = mockRes();
  await handler({ method, query, url: '/api/company-lookup', headers: { 'x-forwarded-for': ip } }, res);
  return res;
}

test('company number normalisation', () => {
  const n = handler.normaliseCompanyNumber;
  assert.strictEqual(n('12345678'), '12345678');
  assert.strictEqual(n(' 1234567 '), '01234567');
  assert.strictEqual(n('123'), '00000123');
  assert.strictEqual(n('sc123456'), 'SC123456');
  assert.strictEqual(n('ni 123456'), 'NI123456');
  assert.strictEqual(n('SC1234'), 'SC001234');
  assert.strictEqual(n('oc-123456'), 'OC123456');
  assert.ok(handler.isValidCompanyNumber('SC123456'));
  assert.ok(!handler.isValidCompanyNumber('ABC'));
  assert.ok(!handler.isValidCompanyNumber('123456789'));
  assert.ok(!handler.isValidCompanyNumber('<SCRIPT>'));
});

test('registered office address becomes one line', () => {
  assert.strictEqual(handler.formatAddress({ premises: '1', address_line_1: 'High Street', locality: 'Leeds', postal_code: 'LS1 1AA' }), '1, High Street, Leeds, LS1 1AA');
});

test('endpoint rejects bad input and wrong method', async () => {
  handler.resetRateLimit();
  assert.strictEqual((await call({ number: 'not a number!' })).statusCode, 400);
  assert.strictEqual((await call({})).statusCode, 400);
  assert.strictEqual((await call({ number: ['12345678', 'x'] })).statusCode, 400);
  assert.strictEqual((await call({ number: '123456789012345678901' })).statusCode, 400);
  assert.strictEqual((await call({ number: '12345678' }, 'POST')).statusCode, 405);
});

test('missing API key returns unavailable, never blocks', async () => {
  handler.resetRateLimit();
  const saved = process.env.COMPANIES_HOUSE_API_KEY;
  delete process.env.COMPANIES_HOUSE_API_KEY;
  const res = await call({ number: 'sc123456' });
  assert.strictEqual(res.statusCode, 200);
  assert.deepStrictEqual(res.json(), { result: 'unavailable', company_number: 'SC123456', reason: 'not_configured' });
  if (saved !== undefined) process.env.COMPANIES_HOUSE_API_KEY = saved;
});

test('with a key, only the four fields are returned and the key stays server-side', async () => {
  handler.resetRateLimit();
  const saved = process.env.COMPANIES_HOUSE_API_KEY, savedFetch = global.fetch;
  process.env.COMPANIES_HOUSE_API_KEY = 'test-key-value';
  let seen;
  global.fetch = async (url, opts) => { seen = { url, auth: opts.headers.Authorization }; return { status: 200, ok: true, json: async () => ({ company_name: 'EXAMPLE LTD', company_status: 'active', company_number: '01234567', registered_office_address: { address_line_1: '1 High Street', locality: 'Leeds', postal_code: 'LS1 1AA' }, officers: 'secret' }) }; };
  try {
    const res = await call({ number: '1234567' });
    assert.strictEqual(seen.url, 'https://api.company-information.service.gov.uk/company/01234567');
    assert.strictEqual(seen.auth, 'Basic ' + Buffer.from('test-key-value:').toString('base64'));
    assert.deepStrictEqual(res.json(), { result: 'found', company_number: '01234567', company_name: 'EXAMPLE LTD', company_status: 'active', registered_office_address: '1 High Street, Leeds, LS1 1AA', active: true });
    assert.ok(!res.body.includes('test-key-value'));
    global.fetch = async () => ({ status: 200, ok: true, json: async () => ({ company_name: 'OLD LTD', company_status: 'dissolved' }) });
    assert.strictEqual((await call({ number: '07654321' })).json().active, false);
    global.fetch = async () => ({ status: 404, ok: false });
    assert.strictEqual((await call({ number: '09999999' })).json().result, 'not_found');
    global.fetch = async () => ({ status: 401, ok: false });
    assert.strictEqual((await call({ number: '09999999' })).json().result, 'unavailable');
    global.fetch = async () => { throw new Error('timeout'); };
    assert.strictEqual((await call({ number: '09999999' })).json().result, 'unavailable');
  } finally {
    global.fetch = savedFetch;
    if (saved === undefined) delete process.env.COMPANIES_HOUSE_API_KEY; else process.env.COMPANIES_HOUSE_API_KEY = saved;
  }
});

test('endpoint rate limits one IP', async () => {
  handler.resetRateLimit();
  let last;
  for (let i = 0; i < 21; i++) last = await call({ number: '12345678' }, 'GET', '198.51.100.7');
  assert.strictEqual(last.statusCode, 429);
  handler.resetRateLimit();
});

const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
test('create account has the company number question and sole trader path', () => {
  assert.ok(app.includes('Do you have a company number?'));
  assert.ok(app.includes("No, I'm a sole trader or partnership"));
  assert.ok(app.includes('I confirm I trade as a business, not as a private individual.'));
  assert.ok(app.includes('Please use your business email address.'));
  assert.ok(app.includes('/api/company-lookup?number='));
});

test('personal email domains are refused on both paths', () => {
  const m = app.match(/const PERSONAL_EMAIL_DOMAINS=(\[[^\]]*\]);/);
  assert.ok(m, 'domain list present');
  const list = JSON.parse(m[1].replace(/'/g, '"'));
  for (const d of ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com']) assert.ok(list.includes(d), d);
  assert.ok(!list.includes('srathbone.co.uk'));
  const fn = app.match(/const isPersonalEmail=email=>\{[^\n]*\};/)[0];
  const isPersonalEmail = new Function('PERSONAL_EMAIL_DOMAINS', fn + ';return isPersonalEmail')(list);
  assert.ok(isPersonalEmail('bob@gmail.com'));
  assert.ok(isPersonalEmail('bob@hotmail.co.uk'));
  assert.ok(!isPersonalEmail('bob@srathbone.co.uk'));
  assert.ok(!isPersonalEmail('gmail.com@company.co.uk'));
});

test('client normalises company numbers the same way as the server', () => {
  const fn = app.match(/const normaliseCompanyNumber=value=>\{[^\n]*\};/)[0];
  const clientNorm = new Function(fn + ';return normaliseCompanyNumber')();
  for (const v of ['1234567', 'sc123456', 'NI 123456', 'SC1234', '12345678']) assert.strictEqual(clientNorm(v), handler.normaliseCompanyNumber(v), v);
});

test('company check result is stored in auth metadata', () => {
  const platform = fs.readFileSync(path.join(__dirname, '..', 'platform.js'), 'utf8');
  assert.ok(platform.includes('metadata.company_check=companyCheck'));
  assert.ok(platform.includes('metadata.company_number='));
  assert.ok(platform.includes('metadata.company_status='));
});

test('cache-bust strings are company-20270102b', () => {
  for (const f of ['index.html', 'pricing.html', 'terms.html', 'privacy.html', 'stage-2.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.ok(html.includes('app.js?v=company-20270102b'), f);
    assert.ok(html.includes('styles.css?v=company-20270102b'), f);
  }
});

test('email rule keeps genuine business domains and normalises personal ones', () => {
  const list = JSON.parse(app.match(/const PERSONAL_EMAIL_DOMAINS=(\[[^\]]*\]);/)[1].replace(/'/g, '"'));
  const fn = app.match(/const isPersonalEmail=email=>\{[^\n]*\};/)[0];
  const isPersonalEmail = new Function('PERSONAL_EMAIL_DOMAINS', fn + ';return isPersonalEmail')(list);
  for (const e of ['a@notgmail.com', 'a@gmail.com.example.co.uk', 'a@live.mycompany.co.uk', 'a@zoho.com', 'a@me-builders.co.uk', 'a@mail.com-services.co.uk']) assert.strictEqual(isPersonalEmail(e), false, e);
  for (const e of ['A@GMAIL.COM', 'a@gmail.com.', 'a@zohomail.com']) assert.strictEqual(isPersonalEmail(e), true, e);
});

test('endpoint treats missing company status as unavailable and rejects non-string input', async () => {
  handler.resetRateLimit();
  const saved = process.env.COMPANIES_HOUSE_API_KEY, savedFetch = global.fetch;
  process.env.COMPANIES_HOUSE_API_KEY = 'test-key-value';
  try {
    global.fetch = async () => ({ status: 200, ok: true, json: async () => ({ company_name: 'EXAMPLE LTD' }) });
    assert.strictEqual((await call({ number: '12345678' })).json().result, 'unavailable');
    assert.strictEqual((await call({ number: { toString() { throw new Error('bad'); } } })).statusCode, 400);
  } finally {
    global.fetch = savedFetch;
    if (saved === undefined) delete process.env.COMPANIES_HOUSE_API_KEY; else process.env.COMPANIES_HOUSE_API_KEY = saved;
    handler.resetRateLimit();
  }
});
