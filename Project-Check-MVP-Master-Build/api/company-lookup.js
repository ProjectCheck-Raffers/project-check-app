// Companies House company-number check for Create account.
// GET /api/company-lookup?number=12345678
// Calls the official Companies House Public Data API with HTTP Basic auth
// (COMPANIES_HOUSE_API_KEY as the username, blank password). The key never
// reaches the browser. Only four fields are returned.
//
// Responses (JSON):
//   200 {result:'found', company_number, company_name, company_status, registered_office_address, active}
//   200 {result:'not_found', company_number}
//   200 {result:'unavailable', company_number, reason}   key missing, API error or timeout: sign-up is not blocked
//   400 {result:'invalid'}                               bad company number
//   405 / 429                                            wrong method / too many requests

const CH_BASE = 'https://api.company-information.service.gov.uk/company/';
const CH_TIMEOUT_MS = 8000;
const RATE_LIMIT = 20, RATE_WINDOW_MS = 60000, RATE_MAX_KEYS = 5000;

// Normalise: trim, drop spaces and hyphens, uppercase; pad all-digit numbers to 8;
// pad the digits after a 2-letter prefix (SC, NI, OC, ...) to 6.
function normaliseCompanyNumber(value) {
  let s = String(value == null ? '' : value).toUpperCase().replace(/[\s-]+/g, '');
  if (/^\d{1,8}$/.test(s)) s = s.padStart(8, '0');
  const m = s.match(/^([A-Z]{2})(\d{1,6})$/);
  if (m) s = m[1] + m[2].padStart(6, '0');
  return s;
}
function isValidCompanyNumber(s) { return /^[A-Z0-9]{8}$/.test(s); }

function formatAddress(a) {
  if (!a || typeof a !== 'object') return '';
  return [a.premises, a.address_line_1, a.address_line_2, a.locality, a.region, a.postal_code, a.country]
    .map(v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(', ')
    .slice(0, 300);
}
function cleanText(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 200); }

const rateHits = new Map();
function clientIp(req) {
  const h = (req.headers || {}), xff = h['x-forwarded-for'];
  const first = String(Array.isArray(xff) ? xff[0] : xff || '').split(',')[0].trim();
  if (first) return first;
  const real = String(Array.isArray(h['x-real-ip']) ? h['x-real-ip'][0] : h['x-real-ip'] || '').trim();
  return real || String((req.socket && req.socket.remoteAddress) || 'unknown');
}
function rateCheck(req, now) {
  const ip = clientIp(req).slice(0, 64);
  if (!rateHits.has(ip) && rateHits.size >= RATE_MAX_KEYS) {
    for (const [k, v] of rateHits) if (v.reset <= now) rateHits.delete(k);
    while (rateHits.size >= RATE_MAX_KEYS) rateHits.delete(rateHits.keys().next().value);
  }
  let e = rateHits.get(ip);
  if (!e || e.reset <= now) { e = { count: 0, reset: now + RATE_WINDOW_MS }; rateHits.set(ip, e); }
  e.count++;
  return e.count > RATE_LIMIT ? Math.max(1, Math.ceil((e.reset - now) / 1000)) : 0;
}
function resetRateLimit() { rateHits.clear(); }

function sendJson(res, status, body, extra) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  Object.keys(extra || {}).forEach(k => res.setHeader(k, extra[k]));
  res.status(status).send(JSON.stringify(body));
}

function readNumber(req) {
  if (req.query && typeof req.query === 'object' && req.query.number !== undefined) {
    const q = req.query.number;
    return typeof q === 'string' ? q : '';
  }
  try { return new URL(req.url || '', 'http://localhost').searchParams.get('number') || ''; } catch (e) { return ''; }
}

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendJson(res, 405, { result: 'error', error: 'Method Not Allowed' });
  }
  const wait = rateCheck(req, Date.now());
  if (wait) return sendJson(res, 429, { result: 'rate_limited', error: 'Too many checks. Please wait a moment.' }, { 'Retry-After': String(wait) });

  const raw = readNumber(req);
  if (raw.length > 20) return sendJson(res, 400, { result: 'invalid', error: 'Enter a valid company number.' });
  const number = normaliseCompanyNumber(raw);
  if (!isValidCompanyNumber(number)) return sendJson(res, 400, { result: 'invalid', error: 'Enter a valid company number, for example 12345678, SC123456 or NI123456.' });

  const key = String(process.env.COMPANIES_HOUSE_API_KEY || '').trim();
  if (!key) return sendJson(res, 200, { result: 'unavailable', company_number: number, reason: 'not_configured' });

  let response;
  try {
    response = await fetch(CH_BASE + encodeURIComponent(number), {
      method: 'GET',
      headers: { Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'), Accept: 'application/json' },
      signal: AbortSignal.timeout(CH_TIMEOUT_MS),
      redirect: 'error'
    });
  } catch (e) {
    return sendJson(res, 200, { result: 'unavailable', company_number: number, reason: 'error' });
  }
  if (response.status === 404) return sendJson(res, 200, { result: 'not_found', company_number: number });
  if (!response.ok) return sendJson(res, 200, { result: 'unavailable', company_number: number, reason: 'error' });
  let data;
  try { data = await response.json(); } catch (e) { return sendJson(res, 200, { result: 'unavailable', company_number: number, reason: 'error' }); }
  if (!data || typeof data !== 'object' || !data.company_name) return sendJson(res, 200, { result: 'unavailable', company_number: number, reason: 'error' });
  const status = cleanText(data.company_status, 60).toLowerCase();
  if (!status) return sendJson(res, 200, { result: 'unavailable', company_number: number, reason: 'error' });
  return sendJson(res, 200, {
    result: 'found',
    company_number: number,
    company_name: cleanText(data.company_name, 200),
    company_status: status,
    registered_office_address: formatAddress(data.registered_office_address),
    active: status === 'active'
  });
}

module.exports = handler;
module.exports.normaliseCompanyNumber = normaliseCompanyNumber;
module.exports.isValidCompanyNumber = isValidCompanyNumber;
module.exports.formatAddress = formatAddress;
module.exports.resetRateLimit = resetRateLimit;
