// Existing building outlines near a point, from OpenStreetMap (Overpass).
// GET /api/existing-buildings?lat=..&lng=..[&radiusM=80]
// The Site Layout base maps are raster tiles, so they do not expose building shapes.
// This returns the OpenStreetMap building outlines that those street tiles draw.
// If the lookup fails, status is "unavailable" (never treated as "no overlap").
const UA = 'ProjectCheck/1.0 (site layout existing building check)';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

function validLatLng(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 49 && lat <= 61 && lng >= -9 && lng <= 2.5;
}

function ringFromGeometry(geometry) {
  if (!Array.isArray(geometry) || geometry.length < 3) return null;
  const ring = geometry.map(pt => ({ lat: Number(pt.lat), lng: Number(pt.lon) })).filter(pt => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
  return ring.length >= 3 ? ring : null;
}

function buildingsFromOverpass(data) {
  const out = [];
  const elements = Array.isArray(data && data.elements) ? data.elements : [];
  for (const el of elements) {
    if (!el || !el.tags || !el.tags.building || el.tags.building === 'no') continue;
    if (el.type === 'way') {
      const ring = ringFromGeometry(el.geometry);
      if (ring) out.push({ id: 'way/' + el.id, ring });
    } else if (el.type === 'relation' && Array.isArray(el.members)) {
      for (const member of el.members) {
        if (!member || member.role !== 'outer') continue;
        const ring = ringFromGeometry(member.geometry);
        if (ring) out.push({ id: 'relation/' + el.id, ring });
      }
    }
    if (out.length >= 80) break;
  }
  return out;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    return res.end(JSON.stringify({ status: 'unavailable', buildings: [] }));
  }
  const url = new URL(req.url, 'http://localhost');
  const lat = Number(url.searchParams.get('lat'));
  const lng = Number(url.searchParams.get('lng'));
  let radius = Number(url.searchParams.get('radiusM'));
  if (!Number.isFinite(radius)) radius = 80;
  radius = Math.max(20, Math.min(180, radius));
  if (!validLatLng(lat, lng)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ status: 'unavailable', buildings: [] }));
  }
  const query = '[out:json][timeout:12];(way["building"](around:' + radius + ',' + lat + ',' + lng + ');relation["building"](around:' + radius + ',' + lat + ',' + lng + '););out geom;';
  try {
    let data = null, lastError = null;
    for (const endpoint of [...OVERPASS, ...OVERPASS]) {
      if (data) break;
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: 'data=' + encodeURIComponent(query),
          signal: AbortSignal.timeout(9000)
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        data = await response.json();
        break;
      } catch (err) { lastError = err; }
    }
    if (!data) throw lastError || new Error('unavailable');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ status: 'ok', source: 'OpenStreetMap', buildings: buildingsFromOverpass(data) }));
  } catch (err) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ status: 'unavailable', buildings: [] }));
  }
};
