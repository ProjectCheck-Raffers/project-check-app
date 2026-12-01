/* Quick unit check (Node, no network): node wind-snow/check.js
 * Inputs are pinned from the reference tool's output (lat/lon, site height, km into town); coast distance
 * is computed from the bundled coastline. Prints app vs reference for each step. Exit 1 on a mismatch. */
'use strict';
const WS = require('./wind-snow.js');

const CASES = [
  { name: 'DE55 7RA', lat: 53.088741, lon: -1.382586, alt: 126.5, town: 0.1,
    b: { width: 30, length: 50, eaves: 10, ridge: 11.31, pitch: 5 },
    py: { vb_map: 21.93, zone: 3, coast_km: 88.499, ce: 2.4161, ceT: 1.0, qp_country: 0.9, qp_town: 0.9, sk: 0.55, roof: 0.44, terrain: 'town' } },
  { name: 'WA12 9RG', lat: 53.45329, lon: -2.629231, alt: 30.0, town: 0.3,
    b: { width: 35, length: 90, eaves: 12, ridge: 15, pitch: 9.7 },
    py: { vb_map: 22.82, zone: 3, coast_km: 8.292, ce: 2.7844, ceT: 1.0, qp_country: 0.94, qp_town: 0.94, sk: 0.37, roof: 0.29, terrain: 'town' } }
];

(async () => {
  const data = await require('../api/wind-snow.js').loadData();
  let fail = 0;
  const rows = [];
  for (const c of CASES) {
    const r = WS.compute({ lat: c.lat, lon: c.lon, altitude_m: c.alt, town_km: c.town, building: c.b }, data);
    const at = r.wind.at_ze || {};
    const app = {
      vb_map: r.vb_map.vb_map_ms, zone: r.snow_zone.snow_zone, coast_km: r.coast_km, ce: WS.rnd(at.ce, 4), ceT: WS.rnd(at.ceT, 4),
      qp_country: at.qp_country_kNm2, qp_town: at.qp_town_kNm2, sk: r.snow.sk_kNm2, roof: r.snow.roof_snow_kNm2, terrain: r.wind.terrain
    };
    // tolerances: coast +/-0.5 km (simplified coastline); ce follows coast so +/-0.002; the rest exact
    const tol = { coast_km: 0.5, ce: 0.002, ceT: 0.0005 };
    for (const k of Object.keys(c.py)) {
      const ok = typeof c.py[k] === 'string' ? app[k] === c.py[k] : Math.abs(app[k] - c.py[k]) <= (tol[k] || 1e-9);
      if (!ok) fail++;
      rows.push({ case: c.name, item: k, app: app[k], python: c.py[k], diff: typeof app[k] === 'number' ? WS.rnd(app[k] - c.py[k], 4) : '', ok: ok ? 'ok' : 'MISMATCH' });
    }
    if (r.status !== 'ok') { fail++; console.log(c.name, 'status', r.status, r.reason); }
  }
  console.table(rows);

  // UNKNOWN cases
  const noRidge = WS.compute({ lat: 53.088741, lon: -1.382586, altitude_m: 126.5, town_km: 0.1, building: { width: 30, length: 50, eaves: 10, pitch: 5 } }, data);
  const noAlt = WS.compute({ lat: 53.088741, lon: -1.382586, altitude_m: null, town_km: 0.1, building: CASES[0].b }, data);
  const tall = WS.compute({ lat: 53.088741, lon: -1.382586, altitude_m: 126.5, town_km: 0.1, building: { width: 30, length: 50, eaves: 40, ridge: 51, pitch: 5 } }, data);
  const unk = [['missing ridge', noRidge], ['no site height', noAlt], ['ridge 51 m', tall]];
  for (const [n, r] of unk) {
    const ok = r.status === 'UNKNOWN' && r.wind.status === 'UNKNOWN' && r.snow.status === 'UNKNOWN';
    if (!ok) fail++;
    console.log('UNKNOWN case (' + n + '):', r.status, '-', r.reason, ok ? '[ok]' : '[MISMATCH]');
  }
  console.log(fail ? fail + ' mismatch(es)' : 'All checks passed.');
  process.exit(fail ? 1 : 0);
})();
