/**
 * Stage 1 free report card: "Wind and snow at your site". Plain JS, global ProjectCheckWindSnowCard
 * (also module.exports for Node). Needs wind-snow.js loaded first.
 * Sizes come from where the building design page saves them (project.geometry, project.facts).
 */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./wind-snow.js') : root.ProjectCheckWindSnow);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ProjectCheckWindSnowCard = api;
})(typeof self !== 'undefined' ? self : this, function (WS) {
  'use strict';

  /** Allowance added to the saved clear height to get the eaves height (m). Stated, not hidden. */
  const EAVES_ALLOWANCE_M = 0;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return isFinite(n) ? n : null; };
  const pos = v => { const n = num(v); return n !== null && n > 0 ? n : null; };
  const fmt = n => String(Math.round(n * 100) / 100);

  /**
   * Read the building sizes and site position the app has saved for a project.
   * width, length: facts.width / facts.length (geometry.* as back-up). Eaves: geometry.eaveHeight, else the
   * clear height (facts.height); the app stores the clear height as the eaves height, so the line is marked
   * "engineer to confirm". Ridge: geometry.ridgeHeight. Pitch: facts.roofPitch, else atan((ridge-eaves)/(width/2)).
   * Position: confirmed Site Layout pin (facts.buildingPosition / buildingFootprint.center), else the postcode.
   * @param {Object} p project
   * @returns {{building:Object, notes:string[], pin:{lat:number,lon:number}|null, postcode:string}}
   */
  function fromProject(p) {
    p = p || {};
    const f = p.facts || {}, g = p.geometry || {}, notes = [];
    const width = pos(f.width) || pos(g.width), length = pos(f.length) || pos(g.length);
    let eaves = pos(g.eaveHeight), fromClear = false;
    if (eaves === null && pos(f.height) !== null) { eaves = pos(f.height) + EAVES_ALLOWANCE_M; fromClear = true; }
    else if (eaves !== null && pos(f.height) !== null && Math.abs(eaves - pos(f.height)) < 1e-6) fromClear = true;
    let ridge = pos(g.ridgeHeight);
    let pitch = pos(f.roofPitch);
    if (ridge === null && pitch !== null && width && eaves) ridge = Math.round((eaves + (width / 2) * Math.tan(pitch * Math.PI / 180)) * 100) / 100;
    if (pitch === null && ridge !== null && width && eaves !== null && ridge >= eaves) pitch = Math.round(Math.atan((ridge - eaves) / (width / 2)) * 180 / Math.PI * 10) / 10;
    if (fromClear) notes.push('Eaves height is taken from the clear height you entered' + (EAVES_ALLOWANCE_M ? ' plus ' + EAVES_ALLOWANCE_M + ' m' : ' (no allowance added)') + ': engineer to confirm.');
    const c = f.buildingPositionStatus === 'confirmed' ? ((f.buildingFootprint && f.buildingFootprint.center) || f.buildingPosition) : null;
    const lat = c ? num(c.lat) : null, lon = c ? num(c.lng != null ? c.lng : c.lon) : null;
    return {
      building: { width, length, eaves, ridge, pitch }, notes, eavesFromClear: fromClear,
      pin: lat !== null && lon !== null ? { lat, lon } : null,
      postcode: p.postcode || ((String(p.address || '').toUpperCase().match(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/) || [''])[0])
    };
  }

  const sizesLine = (b, eavesFromClear) => fmt(b.width_m) + ' × ' + fmt(b.length_m) + ' m, eaves ' + fmt(b.eaves_m) + ' m, ridge ' + fmt(b.ridge_m) + ' m, pitch ' + fmt(b.pitch_deg) + '°'
    + (eavesFromClear ? ' (eaves from clear height: engineer to confirm)' : '');

  /** Plain-English "why" text (array of paragraphs, already HTML-escaped). */
  function whyParagraphs(r, ctx) {
    const out = [];
    if (r.status !== 'ok') {
      out.push(esc(r.reason || 'These figures could not be worked out.') + ' No figure is guessed.');
      if (r.missing && r.missing.length) out.push('Still needed: ' + esc(r.missing.join('; ')) + '.');
    }
    const w = r.wind || {}, s = r.snow || {};
    if (w.status === 'ok') {
      const a = w.at_ze, A = r.altitude_m;
      out.push('<strong>Wind.</strong> The basic wind speed is ' + w.vb_map_ms + ' m/s, read from the UK map (BS EN 1991-1-4 National Annex, Figure NA.1) at the exact point of your site. It is raised for the site height (' + pyRound(A) + ' m), giving ' + WS.rnd(a.vb, 1) + ' m/s, then adjusted for the height of the top of the building (' + fmt(w.ze_m) + ' m) and the distance to the sea (' + (r.coast_km >= 100 ? '100 km or more' : WS.rnd(r.coast_km, 1) + ' km') + '). '
        + (w.ni_country ? 'Northern Ireland is always worked out as open country.' : w.terrain === 'town' ? 'Your site is inside a built-up area' + (r.town_name ? ' (' + esc(r.town_name) + ')' : '') + ', which gives some shelter, so the town figure is shown.' : 'Your site is not in a built-up area, so the open country figure is shown.'));
    }
    if (s.status === 'ok') {
      out.push('<strong>Snow.</strong> Your site is in snow zone ' + s.snow_zone_Z + ' on the UK map (BS EN 1991-1-3 National Annex, Figure NA.1). With the site height of ' + pyRound(r.altitude_m) + ' m, the snow on the ground is ' + s.sk_kNm2.toFixed(2) + ' kN/m². For a ' + fmt(s.pitch_deg) + '° roof, snow on the roof is ' + s.mu1 + ' × that, ' + s.roof_snow_kNm2.toFixed(2) + ' kN/m² (even snow cover; drifts against walls, parapets and valleys are not included).'
        + (s.snow_zone_note ? ' The zone was raised because the map is only accurate to about 5 km and your site is close to a zone boundary (Project Check map tolerance).' : ''));
    }
    if (ctx && ctx.position === 'postcode') out.push('The site position was taken from the postcode because no map pin has been placed.');
    return out;
  }

  /** Card HTML for a result. @param {Object} r compute()/assess() result @param {Object} ctx {eavesFromClear, notes, id} */
  function renderHtml(r, ctx) {
    ctx = ctx || {};
    const id = 'wsWhy' + (ctx.id || '');
    const w = r.wind || {}, s = r.snow || {}, b = r.building || {};
    const tile = (val, unit, label) => '<div class="ws-tile"><strong>' + val + '</strong><span>' + unit + '</span><small>' + label + '</small></div>';
    const unk = '<span class="ws-unknown">Not worked out</span>';
    const wind = w.status === 'ok' ? tile(w.qp_kNm2.toFixed(2), 'kN/m²', 'Wind (' + w.terrain + ')') : tile('—', '', 'Wind');
    const snow = s.status === 'ok' ? tile(s.roof_snow_kNm2.toFixed(2), 'kN/m²', 'Snow (roof)') : tile('—', '', 'Snow');
    const ht = typeof r.altitude_m === 'number' ? tile(String(pyRound(r.altitude_m)), 'm', 'Site height') : tile('—', '', 'Site height');
    let h = '<section class="card ws-card" aria-labelledby="wsTitle' + esc(ctx.id || '') + '"><h3 id="wsTitle' + esc(ctx.id || '') + '">Wind and snow at your site</h3>'
      + '<div class="ws-tiles">' + wind + snow + ht + '</div>';
    if (b.status === 'ok') h += '<p class="ws-sizes">Sizes from your building design: ' + esc(sizesLine(b, ctx.eavesFromClear)) + '</p>';
    if (r.status !== 'ok') h += '<p class="ws-missing" role="status">' + esc(r.reason || 'These figures could not be worked out.') + ' Nothing has been guessed.</p>';
    h += '<p class="ws-guidance">' + esc(WS.GUIDANCE) + '</p>'
      + '<button type="button" class="ws-why-btn" aria-expanded="false" aria-controls="' + id + '"><span>Tap to see why</span><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'
      + '<div class="ws-why" id="' + id + '" hidden>' + whyParagraphs(r, ctx).map(t => '<p>' + t + '</p>').join('')
      + (ctx.notes || []).map(n => '<p>' + esc(n) + '</p>').join('')
      + '<p class="ws-credits">' + WS.CREDITS.map(esc).join(' ') + '</p></div></section>';
    return h;
  }
  const pyRound = v => { const f = Math.floor(v), d = v - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : (f % 2 === 0 ? f : f + 1); };

  function wire(el) {
    const btn = el.querySelector('.ws-why-btn'), box = el.querySelector('.ws-why');
    if (!btn || !box) return;
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      box.hidden = open;
    });
  }

  const cache = {};
  /**
   * Fill `el` with the card for project p. Shows a short "checking" line while the lookups run.
   * @param {HTMLElement|null} el @param {Object} p project @param {Object} [opts] {altitudeApi}
   */
  async function mount(el, p, opts) {
    if (!el || !WS) return;
    const src = fromProject(p);
    const ctx = { eavesFromClear: src.eavesFromClear, notes: src.notes, id: '', position: src.pin ? 'pin' : 'postcode' };
    const key = JSON.stringify([src.building, src.pin, src.postcode]);
    el.innerHTML = '<section class="card ws-card"><h3>Wind and snow at your site</h3><p class="ws-sizes" role="status">Checking wind, snow and site height…</p></section>';
    let r = cache[key];
    if (!r) {
      try { r = await WS.assess(Object.assign({ pin: src.pin, postcode: src.postcode, building: src.building }, opts || {})); }
      catch (e) { r = { status: 'UNKNOWN', reason: 'The lookups could not be completed just now.', missing: ['site lookups'], building: WS.parseBuilding(src.building), wind: {}, snow: {}, altitude_m: null }; }
      if (r.status === 'ok' || (r.building && r.building.status !== 'ok')) cache[key] = r;
    }
    if (!el.isConnected) return;
    ctx.position = r.position_from || ctx.position;
    el.innerHTML = renderHtml(r, ctx);
    wire(el);
  }

  return { EAVES_ALLOWANCE_M, fromProject, renderHtml, mount, sizesLine };
});
