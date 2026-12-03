/**
 * Project Check - site wind and snow loads (guidance only).
 * Plain JavaScript (JSDoc types), no build step. Works in the browser (global
 * ProjectCheckWindSnow) and in Node (module.exports). Faithful port of the
 * reference tool (postcode_loads, vbmap_point, snowzone_point and the parts of
 * site_lookup / wind_snow_calc they use).
 *
 * Approved settings: qp at ze = h (ridge); terrain town when the point is in an
 * ONS 2022 built-up area and ceT applies (>= 0.1 km in), else country; Northern
 * Ireland always country; vb,map read at the exact point; snow zone at the exact
 * point, highest zone within 5 km; sk = 0.1Z+0.2 + (A-100)/525 with real altitude
 * (no 100 m floor); roof snow = mu1 x sk; cdir = cseason = cprob = 1.
 * Anything missing or invalid is UNKNOWN with a reason; nothing is guessed.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ProjectCheckWindSnow = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UNKNOWN = 'UNKNOWN';
  const H_MAX = 50;
  const BUILDING_KEYS = ['width', 'length', 'eaves', 'ridge', 'pitch'];
  const GUIDANCE = 'Estimate using the method of BS EN 1991-1-3/1-4 and the UK NA. Final design loads confirmed by the building supplier.';
  const CREDITS = [
    'Postcode and map position: postcodes.io, using OS Open Postcodes data under the Open Government Licence v3.0. Contains OS data © Crown copyright and database right.',
    'Built-up areas: Office for National Statistics, Built-up Areas 2022, Open Government Licence v3.0. Contains OS data © Crown copyright 2022.',
    'Distance to the sea: © OpenStreetMap contributors, Open Database Licence (ODbL) 1.0, simplified.',
    'Site height: EU-DEM v1.1, produced using Copernicus data and information funded by the European Union (via OpenTopoData); Open-Meteo elevation (Copernicus DEM, CC BY 4.0) as back-up.',
    'Wind and snow maps: BS EN 1991-1-4 and 1991-1-3 UK National Annex maps (NA.1), read by Project Check to an accuracy of a few km.'
  ];

  /* ------------------------------------------------------------ helpers */
  /** Round like the reference (n decimal places). @param {number} v @param {number} n */
  function rnd(v, n) {
    if (typeof v !== 'number' || !isFinite(v)) return v;
    return Number(v.toFixed(n));
  }
  /** Python-style round() to an integer (half to even). */
  function pyRoundInt(v) {
    const f = Math.floor(v), d = v - f;
    if (d < 0.5) return f;
    if (d > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
  }
  const hypot = Math.hypot;

  /* ------------------------------------------------------------ WGS84 -> OSGB36 */
  /**
   * Helmert transform + Transverse Mercator (OS guide). About 5 m.
   * @param {number} lat @param {number} lon @returns {[number, number]} [E, N]
   */
  function wgs84ToOsgb(lat, lon) {
    let a = 6378137.0, b = 6356752.3141;
    let e2 = 1 - b * b / (a * a);
    const p = lat * Math.PI / 180, l = lon * Math.PI / 180;
    let nu = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
    const x = nu * Math.cos(p) * Math.cos(l), y = nu * Math.cos(p) * Math.sin(l), z = (1 - e2) * nu * Math.sin(p);
    const tx = -446.448, ty = 125.157, tz = -542.060, s = 20.4894e-6;
    const [rx, ry, rz] = [-0.1502, -0.2470, -0.8421].map(v => (v / 3600) * Math.PI / 180);
    const x2 = tx + (1 + s) * x - rz * y + ry * z;
    const y2 = ty + rz * x + (1 + s) * y - rx * z;
    const z2 = tz - ry * x + rx * y + (1 + s) * z;
    a = 6377563.396; b = 6356256.909;
    e2 = 1 - b * b / (a * a);
    const pp = hypot(x2, y2);
    let phi = Math.atan2(z2, pp * (1 - e2));
    for (let i = 0; i < 10; i++) {
      nu = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
      phi = Math.atan2(z2 + e2 * nu * Math.sin(phi), pp);
    }
    const lam = Math.atan2(y2, x2);
    const F0 = 0.9996012717, phi0 = 49 * Math.PI / 180, lam0 = -2 * Math.PI / 180, N0 = -100000, E0 = 400000;
    const n = (a - b) / (a + b);
    const sp = Math.sin(phi), cp = Math.cos(phi);
    nu = a * F0 / Math.sqrt(1 - e2 * sp ** 2);
    const rho = a * F0 * (1 - e2) / (1 - e2 * sp ** 2) ** 1.5;
    const eta2 = nu / rho - 1;
    const dp = phi - phi0, sm = phi + phi0;
    const M = b * F0 * ((1 + n + 1.25 * n ** 2 + 1.25 * n ** 3) * dp
      - (3 * n + 3 * n ** 2 + 21 / 8 * n ** 3) * Math.sin(dp) * Math.cos(sm)
      + (15 / 8 * n ** 2 + 15 / 8 * n ** 3) * Math.sin(2 * dp) * Math.cos(2 * sm)
      - 35 / 24 * n ** 3 * Math.sin(3 * dp) * Math.cos(3 * sm));
    const t = Math.tan(phi);
    const I = M + N0, II = nu / 2 * sp * cp, III = nu / 24 * sp * cp ** 3 * (5 - t ** 2 + 9 * eta2);
    const IIIA = nu / 720 * sp * cp ** 5 * (61 - 58 * t ** 2 + t ** 4);
    const IV = nu * cp, V = nu / 6 * cp ** 3 * (nu / rho - t ** 2);
    const VI = nu / 120 * cp ** 5 * (5 - 18 * t ** 2 + t ** 4 + 14 * eta2 - 58 * t ** 2 * eta2);
    const dl = lam - lam0;
    return [E0 + IV * dl + V * dl ** 3 + VI * dl ** 5, I + II * dl ** 2 + III * dl ** 4 + IIIA * dl ** 6];
  }

  /** UK area the lookups cover. */
  function inUk(lat, lon) {
    return typeof lat === 'number' && typeof lon === 'number' && isFinite(lat) && isFinite(lon)
      && lat >= 49.0 && lat <= 61.5 && lon >= -9.0 && lon <= 2.5;
  }
  /** Northern Ireland box used by the reference (ONS built-up areas are GB only). */
  function inNorthernIreland(lat, lon) {
    return lat >= 54.0 && lat <= 55.4 && lon >= -8.3 && lon <= -5.4;
  }

  /* ------------------------------------------------------------ building */
  /**
   * Validate the building (same checks as parse_building).
   * @param {Object} b width/length/eaves/ridge/pitch (optionally with _m/_deg suffix)
   * @returns {{status:string, reason?:string, width_m?:number, length_m?:number, eaves_m?:number, ridge_m?:number, pitch_deg?:number, pitch_from_geometry_deg?:number, pitch_note?:string}}
   */
  function parseBuilding(b) {
    b = Object.assign({}, b || {});
    const vals = {}, missing = [], bad = [];
    for (const k of BUILDING_KEYS) {
      let v = null;
      for (const x of [k, k + '_m', k + '_deg']) {
        if (b[x] !== null && b[x] !== undefined && b[x] !== '') { v = b[x]; break; }
      }
      if (v === null) { missing.push(k); continue; }
      const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
      if (typeof v === 'boolean' || !isFinite(n)) bad.push(k + '=' + JSON.stringify(v)); else vals[k] = n;
    }
    if (missing.length || bad.length) {
      const r = [];
      if (missing.length) r.push('missing input: ' + missing.join(', '));
      if (bad.length) r.push('not a number: ' + bad.join(', '));
      return { status: UNKNOWN, reason: r.join('; ') };
    }
    const w = vals.width, l = vals.length, e = vals.eaves, h = vals.ridge, a = vals.pitch;
    if (Math.min(w, l, e, h) <= 0 || !(a >= 0 && a < 90)) return { status: UNKNOWN, reason: 'sizes must be > 0 m and pitch 0-90 deg' };
    if (h < e) return { status: UNKNOWN, reason: 'ridge ' + h + ' m is below eaves ' + e + ' m' };
    if (h > H_MAX) return { status: UNKNOWN, reason: 'ridge ' + h + ' m is above ' + H_MAX + ' m: out of scope' };
    const out = { status: 'ok', width_m: w, length_m: l, eaves_m: e, ridge_m: h, pitch_deg: a };
    const geo = Math.atan2(h - e, w / 2) * 180 / Math.PI;
    out.pitch_from_geometry_deg = rnd(geo, 1);
    if (Math.abs(geo - a) > 1.0) out.pitch_note = 'Input pitch ' + a + ' deg differs from (ridge - eaves)/(width/2) = ' + geo.toFixed(1) + ' deg (duopitch); input pitch used.';
    return out;
  }

  /* ------------------------------------------------------------ vb,map (NA Fig NA.1 contours) */
  function nearSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
    const q = [a[0] + t * dx, a[1] + t * dy];
    return [hypot(p[0] - q[0], p[1] - q[1]), q];
  }
  function nearLine(p, pts) {
    let best = [Infinity, null];
    for (let i = 0; i + 1 < pts.length; i++) {
      const r = nearSeg(p, pts[i], pts[i + 1]);
      if (r[0] < best[0]) best = r;
    }
    return best;
  }
  function orient(u, v, w) { return (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); }
  function cross(p1, p2, a, b) {
    return (orient(a, b, p1) * orient(a, b, p2) < 0) && (orient(p1, p2, a) * orient(p1, p2, b) < 0);
  }
  function crossesLine(p, q, pts) {
    for (let i = 0; i + 1 < pts.length; i++) if (cross(p, q, pts[i], pts[i + 1])) return true;
    return false;
  }
  function inside(p, ring) {
    const x = p[0], y = p[1];
    let c = false;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) c = !c;
    }
    return c;
  }
  /** Contours as [value, id, [[x,y]...], uncertainty_km], built once per data object. */
  function vbLines(data) {
    if (!data._vbLines) {
      data._vbLines = data.vbmap.lines.map(l => {
        const pts = [];
        for (let i = 0; i < l.p.length; i += 2) pts.push([l.p[i], l.p[i + 1]]);
        return [l.v, l.id, pts, l.u || 0];
      });
    }
    return data._vbLines;
  }
  /**
   * vb,map at an exact OSGB36 point: straight-line interpolation by distance between the two
   * bracketing contours (as vbmap_point.py).
   * @returns {{status:string, vb_map_ms?:number, method?:string, between?:Object[], reason?:string}}
   */
  function vbMapAt(E, N, data) {
    const lines = vbLines(data);
    const p = [Number(E), Number(N)];
    const lo = lines.find(l => l[0] === 21.5);
    if (lo && inside(p, lo[2])) return { status: 'ok', vb_map_ms: 21.5, method: 'inside the closed 21.5 m/s loop (map minimum)' };
    const near = lines.map(l => { const r = nearLine(p, l[2]); return { d: r[0], q: r[1], v: l[0], id: l[1], pts: l[2], u: l[3] }; })
      .sort((a, b) => a.d - b.d);
    const n1 = near[0];
    for (let i = 1; i < near.length; i++) {
      const n2 = near[i];
      if (n2.v === n1.v) continue;
      if (lines.some(l => l[1] !== n2.id && crossesLine(p, n2.q, l[2]))) continue;
      const v = n1.v + (n2.v - n1.v) * n1.d / (n1.d + n2.d);
      return {
        status: 'ok', vb_map_ms: rnd(v, 2),
        between: [{ contour: n1.v, km: rnd(n1.d / 1000, 1) }, { contour: n2.v, km: rnd(n2.d / 1000, 1) }],
        uncertainty_km: Math.max(n1.u, n2.u),
        method: 'straight-line interpolation by distance between the two bracketing NA Fig NA.1 contours'
      };
    }
    return { status: UNKNOWN, reason: 'No second contour brackets this point (nearest ' + n1.v + ' m/s at ' + (n1.d / 1000).toFixed(1) + ' km).' };
  }

  /* ------------------------------------------------------------ snow zone (NA Fig NA.1 raster) */
  const SNOW_ZONE = { '1': 1.0, '2': 2.0, '3': 3.0, '4': 4.0, '5': 5.0, 'X': 6.5 };
  /** Decode the run-length encoded raster once. */
  function snowGrid(data) {
    if (!data._snow) {
      const s = data.snowZones, g = new Array(s.w * s.h);
      let k = 0;
      for (const [ch, n] of s.rle) for (let i = 0; i < n; i++) g[k++] = ch;
      data._snow = g;
    }
    return data._snow;
  }
  /**
   * Snow zone at an exact OSGB36 point; the zone used is the highest within 5 km (map tolerance).
   * @returns {{status:string, snow_zone?:number, point_zone?:number, sk100_kNm2?:number, raised?:boolean, note?:string, reason?:string}}
   */
  function snowZoneAt(E, N, data) {
    const g = snowGrid(data), s = data.snowZones, M = s.m, W = s.w, H = s.h;
    const x = E * M[0][0] + N * M[1][0] + M[2][0];
    const y = E * M[0][1] + N * M[1][1] + M[2][1];
    const i = pyRoundInt(y), j = pyRoundInt(x);
    if (!(i >= 0 && i < H && j >= 0 && j < W) || !(g[i * W + j] in SNOW_ZONE)) {
      return { status: UNKNOWN, reason: 'Point off the digitised snow map or no data (px ' + j + ',' + i + ').' };
    }
    const Zp = SNOW_ZONE[g[i * W + j]];
    const kx = 1.0 / Math.abs(M[0][0]) / 1000.0, ky = 1.0 / Math.abs(M[1][1]) / 1000.0;
    const r = Math.trunc(5.0 / Math.min(kx, ky)) + 1;
    const near = new Set();
    for (let a = Math.max(0, i - r); a < Math.min(H, i + r + 1); a++) {
      for (let b = Math.max(0, j - r); b < Math.min(W, j + r + 1); b++) {
        const ch = g[a * W + b];
        if (ch in SNOW_ZONE && ((b - x) * kx) ** 2 + ((a - y) * ky) ** 2 <= 25.0) near.add(SNOW_ZONE[ch]);
      }
    }
    const Z = Math.max(Zp, ...near);
    const out = { status: 'ok', snow_zone: Z, point_zone: Zp, sk100_kNm2: rnd(0.1 * Z + 0.2, 2), raised: Z > Zp, zones_within_5km: [...near].sort((p, q) => p - q) };
    if (Z > Zp) out.note = 'zone raised from ' + Zp + ' to ' + Z + ': within 5 km of a zone boundary (Project Check map tolerance)';
    return out;
  }

  /* ------------------------------------------------------------ coast (bundled, simplified) */
  /** Flat segment array [x0,y0,x1,y1,...] in metres, built once. */
  function coastSegs(data) {
    if (!data._coast) {
      const u = data.coast.unit_m, out = [];
      for (const l of data.coast.lines) {
        let x = l[0], y = l[1];
        for (let i = 2; i < l.length; i += 2) {
          const nx = x + l[i], ny = y + l[i + 1];
          out.push(x * u, y * u, nx * u, ny * u);
          x = nx; y = ny;
        }
      }
      data._coast = out;
    }
    return data._coast;
  }
  /** Shortest distance (m) to the coastline in any direction; null if beyond maxM. */
  function distanceToCoastM(E, N, data, maxM) {
    maxM = maxM || 101000;
    const s = coastSegs(data);
    let best = Infinity;
    for (let k = 0; k < s.length; k += 4) {
      const dx = s[k + 2] - s[k], dy = s[k + 3] - s[k + 1], L = dx * dx + dy * dy;
      const t = L === 0 ? 0 : Math.max(0, Math.min(1, ((E - s[k]) * dx + (N - s[k + 1]) * dy) / L));
      const ex = s[k] + t * dx - E, ey = s[k + 1] + t * dy - N, d2 = ex * ex + ey * ey;
      if (d2 < best) best = d2;
    }
    const d = Math.sqrt(best);
    return d <= maxM ? d : null;
  }
  /** Coast distance in km as the reference reports it (100 km if beyond 100 km). */
  function coastKm(E, N, data) {
    const d = distanceToCoastM(E, N, data);
    return d === null ? 100.0 : rnd(d / 1000, 3);
  }

  /* ------------------------------------------------------------ ce / ceT tables */
  /**
   * Read a Figure NA.7 / NA.8 table at z (m) and x (km): bilinear in log z, log x, edges clamped.
   * @returns {[number|string, string]} [value or UNKNOWN, note]
   */
  function interpTable(table, z, x) {
    const cs = table.cols, rows = table.rows;
    const hs = rows.map(r => r[0]);
    if (z > hs[hs.length - 1] + 1e-9) return [UNKNOWN, 'z=' + z + ' m is above the table (' + hs[hs.length - 1] + ' m)'];
    const notes = [];
    if (z < hs[0]) { notes.push('z=' + z + ' m below ' + hs[0] + ' m row: ' + hs[0] + ' m used (safe side)'); z = hs[0]; }
    if (x < cs[0]) { notes.push(x + ' km below ' + cs[0] + ' km: left edge used'); x = cs[0]; }
    if (x > cs[cs.length - 1]) { notes.push(x + ' km above ' + cs[cs.length - 1] + ' km: right edge used'); x = cs[cs.length - 1]; }
    const lz = Math.log10(z), lx = Math.log10(x);
    const lhs = hs.map(Math.log10), lcs = cs.map(Math.log10);
    let k, i;
    if (z >= hs[hs.length - 1]) k = hs.length - 2; else { k = 0; for (let j = 0; j < hs.length - 1; j++) if (hs[j] <= z) k = j; }
    if (x >= cs[cs.length - 1]) i = cs.length - 2; else { i = 0; for (let j = 0; j < cs.length - 1; j++) if (cs[j] <= x) i = j; }
    const c = [rows[k][i + 1], rows[k][i + 2], rows[k + 1][i + 1], rows[k + 1][i + 2]];
    if (c.some(v => v === null || v === undefined)) return [UNKNOWN, 'table cell(s) around this point not filled'];
    const tx = (lx - lcs[i]) / (lcs[i + 1] - lcs[i]), tz = (lz - lhs[k]) / (lhs[k + 1] - lhs[k]);
    const v = c[0] * (1 - tx) * (1 - tz) + c[1] * tx * (1 - tz) + c[2] * (1 - tx) * tz + c[3] * tx * tz;
    notes.push('log-log interpolation between z ' + hs[k] + '-' + hs[k + 1] + ' m and ' + cs[i] + '-' + cs[i + 1] + ' km');
    return [v, notes.join('; ')];
  }

  /* ------------------------------------------------------------ wind and snow */
  /** Wind at reference height z (ze = h). townKm: number (km into town) or null/NaN for country. */
  function windAt(vbMap, altitude, z, coast, townKm, data) {
    const calt = 1 + 0.001 * altitude;          // UK NA Eq NA.2a
    const vb = 1 * 1 * 1 * (vbMap * calt);      // cdir = cseason = cprob = 1
    const qb = 0.613 * vb ** 2;                 // Pa
    const [ce, ceSrc] = interpTable(data.ce, z, coast);
    const inTown = typeof townKm === 'number' && townKm >= 0.1;
    let ceT = 1.0, ceTSrc = 'country (1.0)';
    if (inTown) {
      const [v, src] = interpTable(data.ceT, z, townKm);
      if (v === UNKNOWN) { ceT = 1.0; ceTSrc = 'UNKNOWN (' + src + '); 1.0 used as safe upper bound'; } else { ceT = Math.min(v, 1.0); ceTSrc = src; }
    }
    const country = ce === UNKNOWN ? UNKNOWN : ce * qb / 1000;
    const town = ce === UNKNOWN ? UNKNOWN : ce * ceT * qb / 1000;
    return { z_m: z, c_alt: calt, vb, qb_Pa: qb, ce, ce_source: ceSrc, ceT, ceT_source: ceTSrc,
      qp_country_unrounded: country, qp_town_unrounded: town,
      qp_country_kNm2: rnd(country, 2), qp_town_kNm2: rnd(town, 2) };
  }

  /** EN 1991-1-3 Table 5.2 mu1 (snow free to slide off). */
  function muUndrifted(alpha) {
    if (alpha <= 30) return 0.8;
    if (alpha < 60) return 0.8 * (60 - alpha) / 30;
    return 0.0;
  }
  /** Ground and roof snow, uniform case: sk = 0.1Z+0.2 + (A-100)/525 (no floor), s = mu1 x sk. */
  function snowLoads(zone, altitude, pitch) {
    if (altitude > 1500) return { status: UNKNOWN, reason: 'Above 1500 m the ground snow load needs the Met Office (NA.2.1).' };
    const sk = (0.15 + (0.1 * zone + 0.05)) + (altitude - 100) / 525;
    const mu1 = muUndrifted(pitch);
    const s = mu1 * (1.0 * 1.0 * sk);
    return { status: 'ok', sk_unrounded: sk, sk_kNm2: rnd(sk, 2), mu1: rnd(mu1, 3), roof_snow_unrounded: s, roof_snow_kNm2: rnd(s, 2) };
  }

  /**
   * Full calculation from already-looked-up inputs (no network).
   * @param {Object} inp
   * @param {number} inp.lat @param {number} inp.lon
   * @param {number|string|null} inp.altitude_m site height (m), or null/UNKNOWN
   * @param {number|string|null} inp.town_km km into a built-up area (0 = not in one), 'NI' for Northern Ireland, null/UNKNOWN if the lookup failed
   * @param {Object} inp.building width/length/eaves/ridge/pitch
   * @param {number} [inp.coast_km] override (otherwise computed from the bundled coastline)
   * @param {Object} data from loadData()
   */
  function compute(inp, data) {
    const out = { schema: 'project-check-wind-snow/1', guidance: GUIDANCE, status: UNKNOWN, reason: '', missing: [],
      wind: { status: UNKNOWN }, snow: { status: UNKNOWN }, altitude_m: null };
    const bld = parseBuilding(inp.building);
    out.building = bld;
    if (bld.status !== 'ok') { out.reason = 'Building ' + bld.reason; out.missing.push('building sizes (' + bld.reason + ')'); return out; }
    if (!inUk(inp.lat, inp.lon)) { out.reason = 'The site position is missing or outside the UK area covered.'; out.missing.push('site position'); return out; }
    const [E0, N0] = wgs84ToOsgb(inp.lat, inp.lon);
    const E = Math.round(E0), N = Math.round(N0);
    out.lat = inp.lat; out.lon = inp.lon; out.osgb = [E, N];
    const A = inp.altitude_m;
    const haveA = typeof A === 'number' && isFinite(A);
    out.altitude_m = haveA ? A : UNKNOWN;
    const ck = typeof inp.coast_km === 'number' ? inp.coast_km : coastKm(E, N, data);
    out.coast_km = ck;
    const tk = inp.town_km;
    const ni = tk === 'NI';
    const haveTown = ni || typeof tk === 'number';
    out.town_km = haveTown ? tk : UNKNOWN;

    const reasons = [];
    if (!haveA) { reasons.push('the site height could not be looked up'); out.missing.push('site height'); }
    const pt = vbMapAt(E, N, data);
    out.vb_map = pt;
    if (pt.status !== 'ok') { reasons.push('the basic wind speed could not be read from the map here'); out.missing.push('basic wind speed'); }
    const sz = snowZoneAt(E, N, data);
    out.snow_zone = sz;
    if (sz.status !== 'ok') { reasons.push('the snow zone could not be read from the map here'); out.missing.push('snow zone'); }
    if (!haveTown) { reasons.push('whether the site is in a built-up area could not be checked'); out.missing.push('town or country check'); }
    const pitch = bld.pitch_deg, h = bld.ridge_m;

    if (haveA && sz.status === 'ok') {
      const sn = snowLoads(sz.snow_zone, A, pitch);
      out.snow = Object.assign({ snow_zone_Z: sz.snow_zone, snow_zone_note: sz.note || null, sk100_kNm2: sz.sk100_kNm2, pitch_deg: pitch }, sn);
      if (sn.status !== 'ok') reasons.push(sn.reason);
    }
    if (haveA && pt.status === 'ok' && haveTown) {
      const at = windAt(pt.vb_map_ms, A, h, ck, ni ? null : tk, data);
      if (at.ce === UNKNOWN) reasons.push('wind coefficient not available at ' + h + ' m (' + at.ce_source + ')');
      else {
        const town = !ni && tk >= 0.1;
        out.wind = { status: 'ok', terrain: town ? 'town' : 'country', vb_map_ms: pt.vb_map_ms, ze_m: h, at_ze: at,
          qp_country_kNm2: at.qp_country_kNm2, qp_town_kNm2: at.qp_town_kNm2,
          qp_kNm2: town ? at.qp_town_kNm2 : at.qp_country_kNm2, ni_country: ni };
      }
    }
    if (out.wind.status === 'ok' && out.snow.status === 'ok') { out.status = 'ok'; out.reason = ''; }
    else out.reason = reasons.length ? 'Not worked out because ' + reasons.join('; ') + '.' : 'Not worked out.';
    return out;
  }

  /* ------------------------------------------------------------ data loading */
  const DATA_FILES = { vbmap: 'vbmap-na1.json', snowZones: 'snow-zones-na1.json', ce: 'ce-na7.json', ceT: 'cet-na8.json', coast: 'coast-gb.json' };
  let dataPromise = null;
  /**
   * Load the bundled data once. Browser: fetch from baseUrl (default 'wind-snow/data/'). Node: read from disk.
   * @param {string} [baseUrl]
   * @returns {Promise<Object>}
   */
  function loadData(baseUrl) {
    if (dataPromise) return dataPromise;
    const names = Object.keys(DATA_FILES);
    if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof require === 'function') {
      const fs = require('fs'), path = require('path');
      const dir = baseUrl || path.join(__dirname, 'data');
      dataPromise = Promise.resolve(Object.fromEntries(names.map(k => [k, JSON.parse(fs.readFileSync(path.join(dir, DATA_FILES[k]), 'utf8'))])));
    } else {
      const base = baseUrl || 'wind-snow/data/';
      dataPromise = Promise.all(names.map(k => fetch(base + DATA_FILES[k]).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })))
        .then(arr => Object.fromEntries(names.map((k, i) => [k, arr[i]])))
        .catch(e => { dataPromise = null; throw e; });
    }
    return dataPromise;
  }

  /* ------------------------------------------------------------ online lookups (browser) */
  /** Fetch with a timeout. */
  async function fetchJson(url, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), ms || 20000) : null;
    try {
      const r = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { if (timer) clearTimeout(timer); }
  }

  /** Postcode -> lat/long via postcodes.io (live, then terminated postcodes). Returns {lat, lon} or null. */
  async function geocodePostcode(postcode) {
    const compact = String(postcode || '').replace(/\s+/g, '').toUpperCase();
    if (compact.length < 5) return null;
    for (const ep of ['postcodes', 'terminated_postcodes']) {
      try {
        const d = await fetchJson('https://api.postcodes.io/' + ep + '/' + encodeURIComponent(compact));
        const r = d && d.status === 200 && d.result;
        if (r && typeof r.latitude === 'number' && typeof r.longitude === 'number') return { lat: r.latitude, lon: r.longitude };
      } catch (e) { /* try next */ }
    }
    return null;
  }

  /** Site height from the Project Check server function. Returns {value_m, source} or null. */
  async function lookupAltitude(lat, lon, apiUrl) {
    try {
      const d = await fetchJson((apiUrl || 'api/site-height') + '?lat=' + lat.toFixed(5) + '&lon=' + lon.toFixed(5));
      return d && typeof d.value_m === 'number' && isFinite(d.value_m) ? d : null;
    } catch (e) { return null; }
  }

  function pip(x, y, ring) {
    let ins = false;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins;
    }
    return ins;
  }
  const BUA_URL = 'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/BUA_2022_GB/FeatureServer/0/query?';
  /**
   * Distance into town (km): shortest distance from the site to a point outside every ONS 2022
   * built-up area, any direction (same logic as lookup_town). 0 = not in a built-up area.
   * @returns {Promise<{value_km:number|string, in_built_up_area?:string|null, reason?:string}>}
   */
  async function lookupTown(E, N, opts) {
    const maxKm = (opts && opts.maxKm) || 20.0, stepM = 100.0, ndir = 36;
    const R = maxKm * 1000 + 500;
    const q = { f: 'json', geometry: [E - R, N - R, E + R, N + R].map(v => v.toFixed(0)).join(','), geometryType: 'esriGeometryEnvelope',
      inSR: 27700, outSR: 27700, spatialRel: 'esriSpatialRelIntersects', outFields: 'BUA22NM', returnGeometry: 'true',
      maxAllowableOffset: 25, resultRecordCount: 2000 };
    let d;
    try { d = await fetchJson(BUA_URL + new URLSearchParams(q).toString(), 60000); } catch (e) { return { value_km: UNKNOWN, reason: 'ONS built-up area query failed: ' + e.message }; }
    if (!d || !Array.isArray(d.features)) return { value_km: UNKNOWN, reason: 'ONS query error' };
    const polys = d.features.map(f => {
      const rings = f.geometry.rings;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const r of rings) for (const p of r) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      return { bb: [x0, y0, x1, y1], rings, name: f.attributes && f.attributes.BUA22NM };
    });
    const insideBua = (x, y) => {
      for (const pg of polys) {
        if (pg.bb[0] <= x && x <= pg.bb[2] && pg.bb[1] <= y && y <= pg.bb[3]) {
          let n = 0; for (const r of pg.rings) if (pip(x, y, r)) n++;
          if (n % 2) return pg.name || 'built-up area';
        }
      }
      return null;
    };
    const here = insideBua(E, N);
    if (here === null) return { value_km: 0.0, in_built_up_area: null };
    for (let r = stepM; r <= maxKm * 1000; r += stepM) {
      for (let k = 0; k < ndir; k++) {
        const a = 2 * Math.PI * k / ndir;
        if (insideBua(E + r * Math.sin(a), N + r * Math.cos(a)) === null) return { value_km: rnd(r / 1000, 2), in_built_up_area: here };
      }
    }
    return { value_km: maxKm, in_built_up_area: here };
  }

  /** compute() on the server (api/wind-snow), so the map data never reaches the browser. */
  async function computeRemote(inp, api) {
    const r = await fetch(api || 'api/wind-snow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inp) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  /**
   * Everything for one site: position (pin, else postcode), height, town; then compute().
   * @param {Object} o
   * @param {{lat:number, lon:number}|null} [o.pin] map pin from Site Layout
   * @param {string} [o.postcode]
   * @param {Object} o.building width/length/eaves/ridge/pitch
   * @param {string} [o.altitudeApi]
   */
  async function assess(o) {
    let pos = o.pin && inUk(o.pin.lat, o.pin.lon) ? { lat: o.pin.lat, lon: o.pin.lon, from: 'pin' } : null;
    if (!pos) {
      const g = o.postcode ? await geocodePostcode(o.postcode) : null;
      if (g) pos = { lat: g.lat, lon: g.lon, from: 'postcode' };
    }
    if (!pos || !inUk(pos.lat, pos.lon)) {
      const r = await computeRemote({ building: o.building, lat: null, lon: null }, o.computeApi);
      if (r.building.status === 'ok') { r.reason = 'The site position could not be found (no map pin and the postcode could not be looked up).'; r.missing = ['site position']; }
      return r;
    }
    const [E, N] = wgs84ToOsgb(pos.lat, pos.lon);
    const [alt, town] = await Promise.all([
      lookupAltitude(pos.lat, pos.lon, o.altitudeApi),
      inNorthernIreland(pos.lat, pos.lon) ? Promise.resolve({ value_km: 'NI' }) : lookupTown(Math.round(E), Math.round(N))
    ]);
    const r = await computeRemote({ lat: pos.lat, lon: pos.lon, altitude_m: alt ? alt.value_m : null,
      town_km: typeof town.value_km === 'number' || town.value_km === 'NI' ? town.value_km : null, building: o.building }, o.computeApi);
    r.position_from = pos.from;
    r.altitude_source = alt ? alt.source : null;
    r.town_name = town.in_built_up_area || null;
    return r;
  }

  return { UNKNOWN, H_MAX, GUIDANCE, CREDITS, BUILDING_KEYS, rnd, wgs84ToOsgb, inUk, inNorthernIreland, parseBuilding, vbMapAt, snowZoneAt,
    distanceToCoastM, coastKm, interpTable, windAt, muUndrifted, snowLoads, compute, loadData, geocodePostcode, lookupAltitude,
    lookupTown, assess };
});
