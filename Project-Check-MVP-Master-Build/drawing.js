
// Project Check — preliminary drawing renderer.
// Standard buildings: reads the saved Building Design geometry (building-layout.js
// buildingDesignSourceGeometry) so the report matches the Plan / A / B / C / D views.
// Canopy and aluminium buildings use the same renderer and the same saved Building Design settings
// (exact pitch, walls, frame). renderCanopyDrawingSVG below is the old fixed 10° sheet and is no longer
// used for reports or PDFs. No geometry/business logic lives here —
// this file can be swapped for a better rendering/CAD engine later without touching
// the geometry model or the customer journey (see Sprint 2 note 12).
//
// Structure-aware: buildingDrawingSVG(p) branches purely on geom.structureType (never
// re-reads p.facts.structure itself), so structure-derived decisions live in one place
// (geometry.js) and this file only renders what geometry.js gives it.

function pcEscXml(s) { return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m])); }

// Set by app.js once the approved logo asset (assets/project-check-logo.png, square,
// 1254x1254) has been loaded and inlined as a data URI — see loadLogoDataUrl() in
// app.js. Embedding the exact unaltered artwork here (never redrawn) so the title
// block carries the real approved identity, on-screen and when rasterised for PDF.
var PC_LOGO_DATA_URL = null;

// Approved-logo mark for the drawing title block, at natural 1:1 aspect ratio.
// Falls back to no mark (never a substitute symbol) if the asset hasn't loaded yet.
function pcMonogramSVG(x, y, size) {
  if (!PC_LOGO_DATA_URL) return '';
  return `<image href="${PC_LOGO_DATA_URL}" x="${x}" y="${y}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`;
}

// ---- Shared drawing primitives (used by both the standard and canopy renderers) ----
const PC_INK = '#101828', PC_DIM = '#667085', PC_GREEN = '#207a3d', PC_GROUND = '#475467';

function pcDimLine(x1, y1, x2, y2) { return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${PC_DIM}" stroke-width="1" marker-start="url(#pcArrow)" marker-end="url(#pcArrow)"/>`; }
function pcWitness(x1, y1, x2, y2) { return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${PC_DIM}" stroke-width=".6" stroke-dasharray="2,2"/>`; }
function pcGroundLine(x1, x2, y) { let hatch = ''; for (let x = x1; x < x2; x += 8) hatch += `<line x1="${x}" y1="${y}" x2="${x - 5}" y2="${y + 6}" stroke="${PC_GROUND}" stroke-width="1"/>`; return `<line x1="${x1 - 4}" y1="${y}" x2="${x2 + 4}" y2="${y}" stroke="${PC_GROUND}" stroke-width="1.6"/>${hatch}`; }
// Vertical hatch fill for a wall face (trapezoidal-sheet-cladding representation) —
// structurally distinct from pcGroundLine()'s diagonal earth-hatch, not a duplicate.
function pcCladdingHatch(x1, y1, x2, y2, spacing) { spacing = spacing || 6; let out = ''; for (let x = x1; x <= x2; x += spacing) out += `<line x1="${x.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${PC_GROUND}" stroke-width=".6"/>`; return out; }

// Doors on a flat/eaves-height elevation (used for every elevation panel — the
// triangular gable outline sits behind these, but doors are always drawn as rects
// sitting on the ground line regardless of the outline above them).
function pcElevationDoors(doors, wall, ox, groundY, scale) {
  let out = '';
  doors.filter(d => d.wall === wall).forEach(d => {
    const dw = (Number(d.width) || 0) * scale, dh = (Number(d.height) || 0) * scale;
    const x = ox + (Number(d.offset) || 0) * scale;
    out += `<rect x="${x.toFixed(1)}" y="${(groundY - dh).toFixed(1)}" width="${dw.toFixed(1)}" height="${dh.toFixed(1)}" fill="none" stroke="${PC_GREEN}" stroke-width="1.3"/><text x="${(x + dw / 2).toFixed(1)}" y="${(groundY - dh - 4).toFixed(1)}" font-size="6" text-anchor="middle" fill="${PC_INK}">${pcEscXml(d.ref)}</text>`;
  });
  return out;
}

// Doors marked on the plan view — reused unchanged for both structure types.
function pcPlanDoors(doors, planOx, planOy, pw, pl, planScale) {
  let out = '';
  doors.forEach(d => {
    const dw = (Number(d.width) || 0) * planScale;
    if (d.wall === 'front' || d.wall === 'back') {
      const x = planOx + (Number(d.offset) || 0) * planScale;
      const y = d.wall === 'front' ? planOy + pl : planOy;
      out += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + dw).toFixed(1)}" y2="${y.toFixed(1)}" stroke="${PC_GREEN}" stroke-width="4"/><text x="${(x + dw / 2).toFixed(1)}" y="${(y + (d.wall === 'front' ? 13 : -5)).toFixed(1)}" font-size="6.5" text-anchor="middle" fill="${PC_INK}">${pcEscXml(d.ref)}</text>`;
    } else if (d.wall === 'left' || d.wall === 'right') {
      const y = planOy + (Number(d.offset) || 0) * planScale;
      const x = d.wall === 'left' ? planOx : planOx + pw;
      out += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + dw).toFixed(1)}" stroke="${PC_GREEN}" stroke-width="4"/><text x="${(x + (d.wall === 'left' ? -9 : 9)).toFixed(1)}" y="${(y + dw / 2 + 2).toFixed(1)}" font-size="6.5" text-anchor="middle" fill="${PC_INK}">${pcEscXml(d.ref)}</text>`;
    }
  });
  return out;
}

// Flat/eaves-height elevation panel (side elevations on the standard building; both
// clad side elevations on the canopy). Returns { svg, ox, groundY, eaveY, scale }.
function pcFlatElevationPanel(x, y, maxW, maxH, l, h, doors, wall, title, opts) {
  opts = opts || {};
  const scale = Math.min(maxW / l, (maxH - 14) / h);
  const sw = l * scale, seave = h * scale;
  const ox = x + (maxW - sw) / 2, groundY = y + maxH - 6, eaveY = groundY - seave;
  const clad = opts.clad ? pcCladdingHatch(ox, eaveY, ox + sw, groundY, 6) : '';
  const doorsSvg = pcElevationDoors(doors, wall, ox, groundY, scale);
  const svg = `${clad}<rect x="${ox}" y="${eaveY}" width="${sw}" height="${seave}" fill="none" stroke="${PC_INK}" stroke-width="1.6"/>${doorsSvg}
    ${pcGroundLine(ox - 10, ox + sw + 10, groundY)}
    ${pcWitness(ox - 14, eaveY, ox - 4, eaveY)}${pcWitness(ox - 14, groundY, ox - 4, groundY)}${pcDimLine(ox - 9, eaveY, ox - 9, groundY)}
    <text x="${ox - 19}" y="${(eaveY + groundY) / 2}" font-size="8" text-anchor="middle" fill="${PC_DIM}" transform="rotate(-90 ${ox - 19} ${(eaveY + groundY) / 2})">${h} m clear</text>
    ${opts.note ? `<text x="${ox}" y="${eaveY - 6}" font-size="6.5" fill="${PC_DIM}">${pcEscXml(opts.note)}</text>` : ''}
    <text x="${x + maxW / 2}" y="${y + maxH + 24}" font-size="9" text-anchor="middle" fill="${PC_INK}" font-weight="700">${pcEscXml(title)}</text>`;
  return { svg, ox, groundY, eaveY, scale };
}

// Triangular gable/ridge elevation panel (gable elevations on the standard building;
// front/rear elevations on the canopy — same duo-pitch ridge construction either way,
// the canopy's "saddle" ridge running the depth of the building means both its front
// and rear ends share one ridge/eaves height, exactly like this shape reused twice).
function pcGableElevationPanel(x, y, maxW, maxH, w, h, rh, doors, wall, title, opts) {
  opts = opts || {};
  const scale = Math.min(maxW / w, (maxH - 22) / rh);
  const gw = w * scale, geave = h * scale, gridge = rh * scale;
  const ox = x + (maxW - gw) / 2, groundY = y + maxH - 6, eaveY = groundY - geave, apexY = groundY - gridge;
  const clad = opts.clad ? pcCladdingHatch(ox, eaveY, ox + gw, groundY, 6) : '';
  const doorsSvg = pcElevationDoors(doors, wall, ox, groundY, scale);
  const svg = `${clad}<polyline points="${ox},${eaveY} ${ox},${groundY} ${ox + gw},${groundY} ${ox + gw},${eaveY} ${ox + gw / 2},${apexY} ${ox},${eaveY}" fill="none" stroke="${PC_INK}" stroke-width="1.6"/>${doorsSvg}
    ${pcGroundLine(ox - 10, ox + gw + 10, groundY)}
    ${pcWitness(ox, eaveY - 12, ox, eaveY - 2)}${pcWitness(ox + gw, eaveY - 12, ox + gw, eaveY - 2)}${pcDimLine(ox, eaveY - 7, ox + gw, eaveY - 7)}
    <text x="${ox + gw / 2}" y="${eaveY - 11}" font-size="8" text-anchor="middle" fill="${PC_DIM}">${w} m</text>
    ${pcWitness(ox - 14, eaveY, ox - 4, eaveY)}${pcWitness(ox - 14, groundY, ox - 4, groundY)}${pcDimLine(ox - 9, eaveY, ox - 9, groundY)}
    <text x="${ox - 19}" y="${(eaveY + groundY) / 2}" font-size="7.5" text-anchor="middle" fill="${PC_DIM}" transform="rotate(-90 ${ox - 19} ${(eaveY + groundY) / 2})">${h} m clear</text>
    ${pcWitness(ox + gw + 14, apexY, ox + gw + 4, apexY)}${pcWitness(ox + gw + 14, groundY, ox + gw + 4, groundY)}${pcDimLine(ox + gw + 9, apexY, ox + gw + 9, groundY)}
    <text x="${ox + gw + 24}" y="${(apexY + groundY) / 2}" font-size="7.5" text-anchor="middle" fill="${PC_DIM}" transform="rotate(-90 ${ox + gw + 24} ${(apexY + groundY) / 2})">ridge ${rh} m (indicative)</text>
    ${opts.note ? `<text x="${ox}" y="${apexY - 8}" font-size="6.5" fill="${PC_DIM}">${pcEscXml(opts.note)}</text>` : ''}
    <text x="${x + maxW / 2}" y="${y + maxH + 24}" font-size="9" text-anchor="middle" fill="${PC_INK}" font-weight="700">${pcEscXml(title)}</text>`;
  return { svg, ox, groundY, eaveY, apexY, scale };
}

function pcBanner(subtitle, narrowW) {
  const bw = narrowW || 900, mid = bw / 2;
  return `<rect x="0" y="0" width="${bw}" height="40" fill="${PC_INK}"/>
    <text x="${mid}" y="17" font-size="${narrowW ? 10.5 : 13}" font-weight="800" text-anchor="middle" fill="#ffffff">PRELIMINARY PROJECT CHECK DRAWING</text>
    <text x="${mid}" y="32" font-size="${narrowW ? 7 : 9.5}" text-anchor="middle" fill="#b9dfbf">${pcEscXml(subtitle)}</text>`;
}

// Title block — identical content/position contract for both structure types, always
// in the row-2, column-3 grid slot so svgToPngDataUrl() never needs to branch.
function pcTitleBlock(p, tbX, tbY, tbW, tbH) {
  const logoSize = 84;
  const ref = 'PC-' + String(p.id || 'DRAFT').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
  const stageLabel = p.stage2Complete ? 'Stage 2' : (p.stage1Complete ? 'Stage 1' : 'Draft');
  const textX = tbX + logoSize + 22;
  // Keep the address inside the title block (long addresses ran past the border).
  const fullAddress = String(p.address || 'Address not confirmed');
  const addrMax = 76;
  const address = fullAddress.length > addrMax ? fullAddress.slice(0, addrMax - 1).trimEnd() + '…' : fullAddress;
  const logoBlock = PC_LOGO_DATA_URL
    ? pcMonogramSVG(tbX + 8, tbY + (tbH - logoSize) / 2, logoSize)
    : `<text x="${tbX + 8}" y="${tbY + tbH / 2}" font-size="11" font-weight="800" fill="${PC_INK}">PROJECT CHECK</text>`;
  return `<rect x="${tbX}" y="${tbY}" width="${tbW}" height="${tbH}" fill="none" stroke="${PC_INK}" stroke-width="1"/>
    <line x1="${textX - 10}" y1="${tbY + 6}" x2="${textX - 10}" y2="${tbY + tbH - 6}" stroke="${PC_INK}" stroke-width=".6"/>
    ${logoBlock}
    <text x="${textX}" y="${tbY + 18}" font-size="8" font-weight="700" fill="${PC_INK}">${pcEscXml(p.name || 'Project')}</text>
    <text x="${textX}" y="${tbY + 30}" font-size="${address.length > 62 ? 5.4 : 6.5}" fill="${PC_DIM}">${pcEscXml(address)}</text>
    <text x="${textX}" y="${tbY + 44}" font-size="6.5" fill="${PC_DIM}">Drawing: ${pcDrawingTitleName(p)}plan &amp; elevations</text>
    <text x="${textX}" y="${tbY + 56}" font-size="6.5" fill="${PC_DIM}">Ref: ${ref}</text>
    <text x="${textX}" y="${tbY + 68}" font-size="6.5" fill="${PC_DIM}">Date: ${new Date().toLocaleDateString('en-GB')}</text>
    <text x="${textX}" y="${tbY + 80}" font-size="6.5" fill="${PC_DIM}">Status: ${stageLabel} — preliminary</text>
    <text x="${textX}" y="${tbY + 94}" font-size="6.5" font-weight="700" fill="#a15c00">Not for construction. Not structurally verified.</text>`;
}

// Phone title block: logo + project details on top, then the key on its own full-width rows (2 columns), so nothing touches.
// Text sizes are ~8.7 viewBox units (about 11px on a 390px screen; the viewBox is 270 wide).
const PC_NARROW_TB = { H: 176, detail: 8.7, name: 10.5 };
function pcTitleBlockNarrow(p, geom, tbX, tbY, tbW, tbH, opts, hasFireExits) {
  const logoSize = 44, ref = 'PC-' + String(p.id || 'DRAFT').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
  const stageLabel = p.stage2Complete ? 'Stage 2' : (p.stage1Complete ? 'Stage 1' : 'Draft');
  const trunc = (t, n) => t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
  const textX = tbX + logoSize + 20, fs = PC_NARROW_TB.detail;
  const name = trunc(String(p.name || 'Project'), 28), address = trunc(String(p.address || 'Address not confirmed'), 40);
  const logo = PC_LOGO_DATA_URL ? pcMonogramSVG(tbX + 8, tbY + 14, logoSize) : `<text x="${tbX + 8}" y="${tbY + 38}" font-size="9" font-weight="800" fill="${PC_INK}">PROJECT CHECK</text>`;
  const line = (i, t) => `<text x="${textX}" y="${tbY + 40 + i * 12.5}" font-size="${fs}" fill="${PC_DIM}">${t}</text>`;
  const top = `<rect x="${tbX}" y="${tbY}" width="${tbW}" height="${tbH}" fill="none" stroke="${PC_INK}" stroke-width="1"/>
    <line x1="${textX - 10}" y1="${tbY + 6}" x2="${textX - 10}" y2="${tbY + 90}" stroke="${PC_INK}" stroke-width=".6"/>${logo}
    <text x="${textX}" y="${tbY + 17}" font-size="${PC_NARROW_TB.name}" font-weight="700" fill="${PC_INK}">${pcEscXml(name)}</text>
    <text x="${textX}" y="${tbY + 29}" font-size="${fs}" fill="${PC_DIM}">${pcEscXml(address)}</text>
    ${line(0, 'Drawing: ' + pcDrawingTitleName(p) + 'plan &amp; elevations')}${line(1, 'Ref: ' + ref)}${line(2, 'Date: ' + new Date().toLocaleDateString('en-GB'))}${line(3, 'Status: ' + stageLabel + ' — preliminary')}
    <text x="${tbX + 8}" y="${tbY + 106}" font-size="${fs}" font-weight="700" fill="#a15c00">Not for construction. Not structurally verified.</text>
    <line x1="${tbX + 6}" y1="${tbY + 114}" x2="${tbX + tbW - 6}" y2="${tbY + 114}" stroke="${PC_INK}" stroke-width=".4"/>`;
  return top + pcDesignLegendNarrow(geom, tbX + 10, tbY + 120, hasFireExits, p);
}
function pcDesignLegendNarrow(geom, x, y, hasFireExits, p) {
  if (p && pcDrawingMode(p) !== 'steel') return pcModeLegendNarrow(p, geom, x, y, hasFireExits);
  const showFire = !!hasFireExits || geom.doors.some(d => d && d.type === 'fireExit'), fs = PC_NARROW_TB.detail, c2 = 124, rh = 14;
  const panels = geom.solarArrays.reduce((t, a) => t + Math.max(1, Math.floor(Number(a.columns) || 1)) * Math.max(1, Math.floor(Number(a.rows) || 1)), 0);
  const roofLine = `Roof: ${geom.skylights.length} skylight${geom.skylights.length === 1 ? '' : 's'} · ${geom.solarArrays.length} solar array${geom.solarArrays.length === 1 ? '' : 's'}${panels ? ' (' + panels + ' panels)' : ''}`;
  const t = (cx, ry, s) => `<text x="${cx + 17}" y="${ry + 7}" font-size="${fs}" fill="${PC_INK}">${s}</text>`;
  const r1 = y, r2 = y + rh, r3 = y + 2 * rh, x2 = x + c2;
  return `<g data-report-legend="1">
    <path d="M${x} ${r1 + 8} L${x} ${r1 - 1} L${x + 9} ${r1 + 8}" fill="none" stroke="${PC_INK}" stroke-width=".9"/>${t(x, r1, 'PD Personnel door')}
    <line x1="${x2}" y1="${r1 + 2}" x2="${x2 + 13}" y2="${r1 + 2}" stroke="${PC_WINDOW}" stroke-width="1.2"/><line x1="${x2}" y1="${r1 + 6}" x2="${x2 + 13}" y2="${r1 + 6}" stroke="${PC_WINDOW}" stroke-width="1.2"/>${t(x2, r1, 'W Casement window')}
    <line x1="${x}" y1="${r2 + 4}" x2="${x + 13}" y2="${r2 + 4}" stroke="${PC_INK}" stroke-width="3.2"/>${t(x, r2, 'RD Roller door')}
    <rect x="${x2}" y="${r2}" width="13" height="8" fill="#e6f4fb" stroke="${PC_SKY}" stroke-width=".8"/>${t(x2, r2, 'Skylight')}
    <rect x="${x}" y="${r3}" width="13" height="8" fill="${PC_SOLAR}" stroke="#d99a1e" stroke-width=".7"/>${t(x, r3, 'PV Solar array')}
    ${showFire ? `<path d="M${x2} ${r3 + 8} L${x2} ${r3 - 1} L${x2 + 9} ${r3 + 8}" fill="none" stroke="${PC_GREEN}" stroke-width=".9"/>${t(x2, r3, 'FE Fire exit')}` : ''}
    <text x="${x}" y="${y + 3 * rh + 8}" font-size="${fs}" fill="${PC_DIM}">${pcEscXml(roofLine)}</text></g>`;
}

// ---- Shared grid layout (3 columns x 2 rows) used by both renderers ----
// Phone layout only: label/caption sizes (viewBox units; viewBox is 270 wide, so x1.3-1.44 on a 360-390px screen) and caption block height under each panel.
const PC_NARROW = { W: 270, label: 9, capTitle: 9.5, capSub: 8.5, capBlock: 36 };
const PC_GRID = { row1Y: 64, row2Y: 264, maxH: 148, maxW: 230, cols: [44, 300, 560] };

// opts.stage1: the Stage 1 report and PDF. Draws the same bays, frame lines and bay labels as Building Design; only the extra "Roof frames" caption is left out.
// Doors and the confirmed design's indicative fire exits (FE1, FE2 ...) ARE drawn, exactly as on Building
// Design (founder rule 29 Dec 2026: every drawing matches the Building Design page); nothing else is added.
// opts.designProject: the real saved project when p is a modified copy (see buildingDrawingSVG).
// On-screen drawings: stacked phone layout at narrow widths. Not used for the PDF.
function pcIsNarrowScreen() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches;
}
function buildingDrawingForScreen(p, opts) { return buildingDrawingSVG(p, pcIsNarrowScreen() ? { ...(opts || {}), narrow: true } : opts); }

function buildingDrawingSVG(p, opts) {
  const geom = buildGeometry(p);
  const w = geom.width, l = geom.length, h = geom.eaveHeight;
  if (!w || !l || !h) return '';
  // Canopies and aluminium buildings use the same report renderer as steel (pcReportDesignGeometry keeps their exact pitch and ridge).
  const design = pcReportDesignGeometry(p, geom);
  // opts.designProject: the real saved project, when the caller passes a modified copy of it (the Stage 1
  // report overrides a few facts). Fire exits, bays and gable posts always come from the real project.
  return renderStandardDrawingSVG((opts && opts.designProject) || p, design, opts || {});
}

// ---- One source with Building Design (building-layout.js) ----
// The report sheet reads the SAME saved Building Design geometry the Plan / A / B
// / C / D views load (buildingDesignSourceGeometry: doors, windows, skylights,
// solar arrays, current dimensions and ridge). The report is rebuilt from
// p.geometry every time it is opened or downloaded, so confirming Building
// Design is all it takes for the sheet to match what the client just saw.
// Falls back to buildGeometry() (plus any persisted roof openings) only when
// building-layout.js has not loaded.
function pcReportDesignGeometry(p, fallback) {
  let geom = null;
  if (typeof buildingDesignSourceGeometry === 'function') {
    try { geom = buildingDesignSourceGeometry(p).geometry; } catch (e) { geom = null; }
  }
  if (!geom || !Number(geom.width) || !Number(geom.length) || !Number(geom.eaveHeight)) {
    geom = JSON.parse(JSON.stringify(fallback || buildGeometry(p)));
    geom.skylights = Array.isArray(p?.geometry?.skylights) ? JSON.parse(JSON.stringify(p.geometry.skylights)) : [];
    geom.solarArrays = Array.isArray(p?.geometry?.solarArrays) ? JSON.parse(JSON.stringify(p.geometry.solarArrays)) : [];
  }
  if (!Array.isArray(geom.doors)) geom.doors = [];
  if (!Array.isArray(geom.skylights)) geom.skylights = [];
  if (!Array.isArray(geom.solarArrays)) geom.solarArrays = [];
  return geom;
}

// Same names as the Building Design tabs: A = front, B = right, C = back, D = left.
const PC_DESIGN_VIEWS = [
  { key: 'a', wall: 'front', title: 'ELEVATION A — FRONT ELEVATION' },
  { key: 'b', wall: 'right', title: 'ELEVATION B — RIGHT SIDEWALL' },
  { key: 'c', wall: 'back', title: 'ELEVATION C — REAR ELEVATION' },
  { key: 'd', wall: 'left', title: 'ELEVATION D — LEFT SIDEWALL' }
];
const PC_WINDOW = '#3a8fb7', PC_SKY = '#7cc4e4', PC_SOLAR = '#1d3f8f';

function pcWallLength(geom, wall) { return wall === 'front' || wall === 'back' ? Number(geom.width) || 0 : Number(geom.length) || 0; }
function pcOpeningKind(d) { return d?.type === 'window' ? 'window' : d?.type === 'roller' ? (d.subtype === 'pvc-sliding' ? 'sliding' : 'roller') : d?.type === 'fireExit' ? 'fire' : d?.subtype === 'double' ? 'double' : 'personnel'; }
function pcPlanRef(d) {
  const n = String(d?.ref || '').match(/\d+/)?.[0] || '';
  const k = pcOpeningKind(d);
  return k === 'fire' ? String(d.ref || 'FE') : k === 'window' ? 'W' + n : k === 'roller' ? 'RD' + n : k === 'sliding' ? 'SD' + n : k === 'double' ? 'DD' + n : 'PD' + n;
}
function pcFootprintAngle(p) {
  const facts = typeof projectFacts === 'function' ? projectFacts(p) : (p?.facts || {});
  return Number(facts?.buildingFootprint?.angle) || 0;
}
// Same bearing rule as buildingDesignWallBearing(): front 0°, right 90°, back 180°, left 270°.
function pcWallBearing(p, wall) {
  const deg = (((pcFootprintAngle(p) + ({ front: 0, right: 90, back: 180, left: 270 }[wall] || 0)) % 360) + 360) % 360;
  const points = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return `Facing ${points[Math.round(deg / 45) % 8]} ${Math.round(deg)}°`;
}
// Structural bays: the confirmed Building Design grid when saved, otherwise the
// same grid rule the page uses.
function pcBayInfo(p, geom, wall) {
  const len = pcWallLength(geom, wall);
  const grid = p?.buildingDesign?.structuralGrid;
  const gable = wall === 'front' || wall === 'back';
  const savedCount = grid ? Number(gable ? grid.gableBayCount : grid.lengthBayCount) : 0;
  if (savedCount >= 1 && p?.buildingDesign?.sourceFingerprint && typeof buildingDesignFingerprint === 'function') {
    try { if (buildingDesignFingerprint(p, geom) === p.buildingDesign.sourceFingerprint) return { count: savedCount, spacing: len / savedCount }; } catch (e) { /* fall through */ }
  }
  if (typeof buildingDesignGridForLength === 'function') {
    // Same rule as the Building Design page (no Stage 2 wind rule), so unsaved designs draw the same bays.
    try { const g = buildingDesignGridForLength(len, p); if (g && g.count >= 1) return { count: g.count, spacing: len / g.count }; } catch (e) { /* fall through */ }
  }
  const count = Math.max(1, Math.round(len / 5.2));
  return { count, spacing: len / count };
}
function pcColumnPositions(p, geom, wall) {
  const bay = pcBayInfo(p, geom, wall);
  if ((wall === 'front' || wall === 'back') && typeof buildingDesignGableColumnPositions === 'function') {
    // p is passed so the posts are those of THIS project, not of whichever project Building Design has open
    // (or none, after a reload).
    try { const cols = buildingDesignGableColumnPositions(geom, wall, bay, p); if (Array.isArray(cols) && cols.length >= 2) return cols; } catch (e) { /* fall through */ }
  }
  return Array.from({ length: bay.count + 1 }, (_, i) => ({ metres: i * bay.spacing, adjusted: false }));
}
// ---- Plan (same axes as the Building Design plan: length across, width down;
// front on the right edge, back on the left, left wall along the top, right
// wall along the bottom) ----
function pcPlanOpeningLine(d, geom, x, y, pw, ph) {
  const len = pcWallLength(geom, d.wall) || 1, off = Number(d.offset) || 0, ow = Number(d.width) || 0;
  if (d.wall === 'front') return { x1: x + pw, y1: y + off / len * ph, x2: x + pw, y2: y + (off + ow) / len * ph, nx: -1, ny: 0 };
  if (d.wall === 'back') return { x1: x, y1: y + ph - off / len * ph, x2: x, y2: y + ph - (off + ow) / len * ph, nx: 1, ny: 0 };
  if (d.wall === 'left') return { x1: x + pw - off / len * pw, y1: y, x2: x + pw - (off + ow) / len * pw, y2: y, nx: 0, ny: 1 };
  return { x1: x + off / len * pw, y1: y + ph, x2: x + (off + ow) / len * pw, y2: y + ph, nx: 0, ny: -1 };
}
function pcPlanOpening(d, geom, x, y, pw, ph, lane, narrow) {
  const g = pcPlanOpeningLine(d, geom, x, y, pw, ph), k = pcOpeningKind(d);
  const { x1, y1, x2, y2, nx, ny } = g, f = n => n.toFixed(1);
  let sym = '', doorLeaf = 0;
  if (k === 'window') {
    sym = `<line x1="${f(x1 + nx * 1.5)}" y1="${f(y1 + ny * 1.5)}" x2="${f(x2 + nx * 1.5)}" y2="${f(y2 + ny * 1.5)}" stroke="${PC_WINDOW}" stroke-width="1"/><line x1="${f(x1 + nx * 3)}" y1="${f(y1 + ny * 3)}" x2="${f(x2 + nx * 3)}" y2="${f(y2 + ny * 3)}" stroke="${PC_WINDOW}" stroke-width="1"/>`;
  } else if (k === 'roller' || k === 'sliding') {
    sym = `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${PC_INK}" stroke-width="3.2"/>`;
  } else {
    const colour = k === 'fire' ? PC_GREEN : PC_INK, leaf = Math.min(7, Math.max(3, Math.hypot(x2 - x1, y2 - y1)));
    doorLeaf = leaf;
    const ex = x1 - nx * leaf, ey = y1 - ny * leaf;
    sym = `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="#ffffff" stroke-width="2"/><line x1="${f(x1)}" y1="${f(y1)}" x2="${f(ex)}" y2="${f(ey)}" stroke="${colour}" stroke-width="1"/><path d="M ${f(x2)} ${f(y2)} Q ${f(x1)} ${f(y1)} ${f(ex)} ${f(ey)}" fill="none" stroke="${colour}" stroke-width=".6" stroke-dasharray="1.5,1"/>`;
  }
  // Label outside the wall, staggered into lanes so close openings stay legible.
  // Phone: door leaves swing outside the wall, so the label starts beyond the leaf and no line crosses the text.
  const clr = narrow ? doorLeaf : 0;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, step = (narrow ? 11 : 6) * (lane || 0), hstep = narrow ? 20 * (lane || 0) : step * 2;
  let lx = cx, ly = cy, anchor = 'middle';
  if (d.wall === 'left') ly = y1 - 4 - clr - step;
  else if (d.wall === 'right') ly = y1 + (narrow ? 12 : 8) + clr + step;
  else if (d.wall === 'back') { lx = x1 - 4 - clr - hstep; anchor = 'end'; ly = cy + (narrow ? 3 : 2); }
  else { lx = x1 + 4 + clr + hstep; anchor = 'start'; ly = cy + (narrow ? 3 : 2); }
  const fill = k === 'fire' ? PC_GREEN : PC_INK;
  let fs = 4.6;
  if (narrow) {
    // Phone: bigger label, kept inside the drawing width.
    fs = PC_NARROW.label;
    const tw = fs * 0.62 * String(pcPlanRef(d)).length;
    if (anchor === 'start') lx = Math.min(lx, PC_NARROW.W - 3 - tw);
    else if (anchor === 'end') lx = Math.max(lx, 3 + tw);
    else lx = Math.min(Math.max(lx, 3 + tw / 2), PC_NARROW.W - 3 - tw / 2);
  }
  return `<g data-report-opening="${pcEscXml(d.ref || '')}" data-wall="${pcEscXml(d.wall)}">${sym}<text x="${f(lx)}" y="${f(ly)}" font-size="${fs}" text-anchor="${anchor}" fill="${fill}">${pcEscXml(pcPlanRef(d))}</text></g>`;
}
function pcPlanLanes(openings, geom, x, y, pw, ph, narrow) {
  const lanes = {};
  ['front', 'back', 'left', 'right'].forEach(wall => {
    const across = wall === 'left' || wall === 'right';
    const items = openings.filter(d => d.wall === wall).map(d => { const g = pcPlanOpeningLine(d, geom, x, y, pw, ph); return { d, pos: across ? (g.x1 + g.x2) / 2 : (g.y1 + g.y2) / 2 }; }).sort((a, b) => a.pos - b.pos);
    const last = [-Infinity, -Infinity, -Infinity], gap = narrow ? (across ? 22 : 12) : (across ? 14 : 7);
    items.forEach(it => { let lane = last.findIndex(v => it.pos - v >= gap); if (lane < 0) lane = last.indexOf(Math.min(...last)); lanes[it.d.ref + '|' + it.d.wall + '|' + it.d.offset] = lane; last[lane] = it.pos; });
  });
  return lanes;
}
function pcPlanRoofItem(item, geom, x, y, pw, ph, kind) {
  const L = Number(geom.length) || 1, W = Number(geom.width) || 1, f = n => n.toFixed(1);
  const sx = x + (Number(item.offsetY) || 0) / L * pw, sy = y + (Number(item.offsetX) || 0) / W * ph;
  const sw = Math.max(2, (Number(item.length) || 0) / L * pw), sh = Math.max(2, (Number(item.width) || 0) / W * ph);
  if (kind === 'solar') {
    const cols = Math.max(1, Math.floor(Number(item.columns) || 1)), rows = Math.max(1, Math.floor(Number(item.rows) || 1));
    let grid = '';
    for (let i = 1; i < cols; i++) grid += `<line x1="${f(sx + sw * i / cols)}" y1="${f(sy)}" x2="${f(sx + sw * i / cols)}" y2="${f(sy + sh)}" stroke="#9fb4e6" stroke-width=".4"/>`;
    for (let i = 1; i < rows; i++) grid += `<line x1="${f(sx)}" y1="${f(sy + sh * i / rows)}" x2="${f(sx + sw)}" y2="${f(sy + sh * i / rows)}" stroke="#9fb4e6" stroke-width=".4"/>`;
    return `<g data-report-solar="${pcEscXml(item.ref || 'PV')}"><rect x="${f(sx)}" y="${f(sy)}" width="${f(sw)}" height="${f(sh)}" fill="${PC_SOLAR}" stroke="#d99a1e" stroke-width=".8"/>${grid}<text x="${f(sx + sw / 2)}" y="${f(sy + sh / 2 + 1.8)}" font-size="4.6" font-weight="700" text-anchor="middle" fill="#ffffff">${pcEscXml(item.ref || 'PV')}</text></g>`;
  }
  return `<g data-report-skylight="${pcEscXml(item.ref || 'S')}"><rect x="${f(sx)}" y="${f(sy)}" width="${f(sw)}" height="${f(sh)}" fill="#e6f4fb" stroke="${PC_SKY}" stroke-width=".8"/><line x1="${f(sx + sw * .25)}" y1="${f(sy)}" x2="${f(sx + sw * .25)}" y2="${f(sy + sh)}" stroke="${PC_SKY}" stroke-width=".4"/><line x1="${f(sx + sw * .75)}" y1="${f(sy)}" x2="${f(sx + sw * .75)}" y2="${f(sy + sh)}" stroke="${PC_SKY}" stroke-width=".4"/><text x="${f(sx + sw / 2)}" y="${f(Math.max(y + 5, sy - 1.5))}" font-size="4.4" text-anchor="middle" fill="${PC_INK}">${pcEscXml(item.ref || 'S')}</text></g>`;
}
function pcDesignPlanPanel(p, geom, fireExits, slotX, slotY, maxW, maxH, opts) {
  opts = opts || {};
  const L = Number(geom.length), W = Number(geom.width);
  const nw = !!opts.narrow;
  const scale = nw ? Math.min((maxW - 80) / L, (maxH - 44) / W) : Math.min((maxW - 24) / L, (maxH - 26) / W);
  const pw = L * scale, ph = W * scale;
  const x = slotX + (maxW - pw) / 2 + (nw ? 0 : 6), y = slotY + (maxH - ph) / 2 + 4, f = n => n.toFixed(1);
  let frames = '';
  const lengthBay = pcBayInfo(p, geom, 'right');
  for (let i = 1; i < lengthBay.count; i++) { const xx = x + pw * i / lengthBay.count; frames += `<line x1="${f(xx)}" y1="${f(y)}" x2="${f(xx)}" y2="${f(y + ph)}" stroke="${PC_GREEN}" stroke-width=".6" stroke-dasharray="2,1.5"/>`; }
  // Canopy / aluminium buildings: posts on every frame line; a canopy's open sides are dashed and its walls solid.
  const planMode = pcDrawingMode(p), canopyWalls = planMode === 'canopy' ? pcCanopySettings(p).walls : null;
  let modePosts = '';
  if (planMode !== 'steel') {
    const pz = nw ? 4 : 3.2, postFill = planMode === 'canopy' && pcCanopySettings(p).frame !== 'aluminium' ? PC_INK : PC_ALU;
    for (let i = 0; i <= lengthBay.count; i++) [y, y + ph].forEach(yy => { modePosts += `<rect x="${f(x + pw * i / lengthBay.count - pz / 2)}" y="${f(yy - pz / 2)}" width="${f(pz)}" height="${f(pz)}" fill="${postFill}" data-report-post="1"/>`; });
  }
  // Gable posts on the plan edges (front on the right, back on the left), as on the Building Design plan.
  {
    const W = Number(geom.width) || 1, tick = nw ? 6 : 8;
    ['back', 'front'].forEach(wall => (planMode === 'aluminium' || (canopyWalls && !canopyWalls[wall]) ? [] : pcColumnPositions(p, geom, wall).slice(1, -1)).forEach(c => {
      const yy = wall === 'back' ? y + ph * (1 - c.metres / W) : y + ph * c.metres / W, x1 = wall === 'back' ? x : x + pw - tick;
      frames += `<line x1="${f(x1)}" y1="${f(yy)}" x2="${f(x1 + tick)}" y2="${f(yy)}" stroke="${PC_GREEN}" stroke-width="${c.adjusted ? .9 : .6}"/>`;
    }));
  }
  const openings = geom.doors.concat(fireExits);
  const lanes = pcPlanLanes(openings, geom, x, y, pw, ph, nw);
  const order = { window: 0, personnel: 1, double: 1, fire: 1, roller: 2, sliding: 2 };
  const openingSvg = openings.slice().sort((a, b) => (order[pcOpeningKind(a)] || 0) - (order[pcOpeningKind(b)] || 0)).map(d => pcPlanOpening(d, geom, x, y, pw, ph, lanes[d.ref + '|' + d.wall + '|' + d.offset] || 0, nw)).join('');
  const solar = geom.solarArrays.map(a => pcPlanRoofItem(a, geom, x, y, pw, ph, 'solar')).join('');
  const skylights = geom.skylights.map(s => pcPlanRoofItem(s, geom, x, y, pw, ph, 'skylight')).join('');
  // North arrow and building orientation, as on the Building Design plan.
  const nx = nw ? x + pw - 9 : x + pw + 12, ny = nw ? y + 9 : y + 6, angle = pcFootprintAngle(p);
  const north = `<g><circle cx="${nx}" cy="${ny}" r="6" fill="#ffffff" stroke="${PC_DIM}" stroke-width=".6"/><text x="${nx}" y="${ny - 1}" font-size="4.6" font-weight="700" text-anchor="middle" fill="${PC_GREEN}">N</text><text x="${nx}" y="${ny + 4}" font-size="4.6" text-anchor="middle" fill="${PC_INK}">↑</text></g>`;
  const cx = x + pw / 2, cy = y + ph / 2;
  const axis = `<g transform="rotate(${Math.round(angle)} ${f(cx)} ${f(cy)})"><line x1="${f(cx)}" y1="${f(cy - 6)}" x2="${f(cx)}" y2="${f(cy + 8)}" stroke="${PC_GREEN}" stroke-width=".9"/><path d="M${f(cx)} ${f(cy - 10)} l-2.5 5 h5 z" fill="${PC_GREEN}"/></g>`;
  let outline = `<rect x="${f(x)}" y="${f(y)}" width="${f(pw)}" height="${f(ph)}" fill="#ffffff" stroke="${PC_INK}" stroke-width="1.4"/>`;
  if (canopyWalls) {
    const edges = { front: [x + pw, y, x + pw, y + ph], back: [x, y, x, y + ph], left: [x, y, x + pw, y], right: [x, y + ph, x + pw, y + ph] };
    outline = `<rect x="${f(x)}" y="${f(y)}" width="${f(pw)}" height="${f(ph)}" fill="#ffffff" stroke="none"/>` + ['front', 'right', 'back', 'left'].map(w => `<line x1="${f(edges[w][0])}" y1="${f(edges[w][1])}" x2="${f(edges[w][2])}" y2="${f(edges[w][3])}" stroke="${PC_INK}" stroke-width="${canopyWalls[w] ? 1.6 : .9}"${canopyWalls[w] ? '' : ' stroke-dasharray="3,2"'} data-report-edge="${w}" data-side="${canopyWalls[w] ? 'wall' : 'open'}"/>`).join('');
  }
  const svg = `${outline}${frames}${modePosts}${solar}${skylights}${openingSvg}${axis}${north}
    ${pcDimLine(x, y - (nw ? 28 : 17), x + pw, y - (nw ? 28 : 17))}<text x="${f(x + pw / 2)}" y="${f(y - (nw ? 31 : 20))}" font-size="${nw ? 8 : 6.5}" text-anchor="middle" fill="${PC_DIM}">${L} m length</text>
    ${pcDimLine(x - (nw ? 32 : 18), y, x - (nw ? 32 : 18), y + ph)}<text x="${f(x - (nw ? 35 : 21))}" y="${f(y + ph / 2)}" font-size="${nw ? 8 : 6.5}" text-anchor="middle" fill="${PC_DIM}" transform="rotate(-90 ${f(x - (nw ? 35 : 21))} ${f(y + ph / 2)})">${W} m width</text>
    <text x="${slotX + maxW / 2}" y="${slotY + maxH + (nw ? 14 : 24)}" font-size="${nw ? PC_NARROW.capTitle : 9}" text-anchor="middle" fill="${PC_INK}" font-weight="700">PLAN</text>
    <text x="${slotX + maxW / 2}" y="${slotY + maxH + (nw ? 25 : 33)}" font-size="${nw ? PC_NARROW.capSub : 6}" text-anchor="middle" fill="${PC_DIM}">${opts.stage1 ? '' : 'Roof frames ' + lengthBay.count + ' × ' + lengthBay.spacing.toFixed(2) + ' m · '}Rotation ${Math.round(angle)}°</text>`;
  return svg;
}

// ---- Elevations A / B / C / D (same construction as buildingDesignElevationSvg) ----
function pcLeafDoor(x, y, w, h, opts) {
  const leaves = opts.double ? 2 : 1, lw = w / leaves, f = n => n.toFixed(1), stroke = opts.fire ? PC_GREEN : PC_INK;
  let out = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="#ffffff" stroke="${stroke}" stroke-width=".8"/>`;
  for (let i = 0; i < leaves; i++) {
    const lx = x + i * lw;
    out += `<rect x="${f(lx + lw * .14)}" y="${f(y + h * .11)}" width="${f(lw * .72)}" height="${f(h * .78)}" fill="#e3f1e6" stroke="${PC_GREEN}" stroke-width=".4"/>`;
  }
  if (opts.double) out += `<line x1="${f(x + w / 2)}" y1="${f(y)}" x2="${f(x + w / 2)}" y2="${f(y + h)}" stroke="${stroke}" stroke-width=".5"/>`;
  if (opts.fire) out += `<line x1="${f(x + w * .08)}" y1="${f(y + h * .47)}" x2="${f(x + w * .92)}" y2="${f(y + h * .47)}" stroke="${PC_GREEN}" stroke-width="1"/>`;
  return out;
}
function pcElevationOpening(d, geom, x0, x1, yFloor, yEave, len, lab) {
  const eave = Number(geom.eaveHeight) || 1, sx = (x1 - x0) / len, sy = (yFloor - yEave) / eave, f = n => n.toFixed(1);
  const k = pcOpeningKind(d);
  const w = Math.max(2, (Number(d.width) || 0) * sx), h = Math.max(3, (Number(d.height) || 0) * sy);
  const bottom = k === 'window' ? Math.max(0, Number(d.sillHeight) || 0) * sy : 0;
  const x = x0 + (Number(d.offset) || 0) * sx, y = yFloor - bottom - h;
  let body;
  if (k === 'window') body = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="#eaf5fb" stroke="${PC_WINDOW}" stroke-width=".7"/><line x1="${f(x + w / 2)}" y1="${f(y)}" x2="${f(x + w / 2)}" y2="${f(y + h)}" stroke="${PC_WINDOW}" stroke-width=".4"/><line x1="${f(x)}" y1="${f(y + h / 2)}" x2="${f(x + w)}" y2="${f(y + h / 2)}" stroke="${PC_WINDOW}" stroke-width=".4"/>`;
  else if (k === 'sliding') { body = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${PC_PVC}" stroke="${PC_GREEN}" stroke-width=".9"/>`; for (let i = 1; i <= 3; i++) body += `<line x1="${f(x + w / 2 * i / 4)}" y1="${f(y)}" x2="${f(x + w / 2 * i / 4)}" y2="${f(y + h)}" stroke="${PC_GREEN}" stroke-width=".3"/><line x1="${f(x + w / 2 + w / 2 * i / 4)}" y1="${f(y)}" x2="${f(x + w / 2 + w / 2 * i / 4)}" y2="${f(y + h)}" stroke="${PC_GREEN}" stroke-width=".3"/>`; body += `<line x1="${f(x + w / 2)}" y1="${f(y)}" x2="${f(x + w / 2)}" y2="${f(y + h)}" stroke="${PC_GREEN}" stroke-width=".8"/>`; }
  else if (k === 'roller') { body = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="#e3f1e6" stroke="${PC_GREEN}" stroke-width=".9"/>`; for (let i = 1; i <= 6; i++) body += `<line x1="${f(x + 1)}" y1="${f(y + i * h / 7)}" x2="${f(x + w - 1)}" y2="${f(y + i * h / 7)}" stroke="${PC_GREEN}" stroke-width=".35"/>`; }
  else body = pcLeafDoor(x, y, w, h, { double: k === 'double', fire: k === 'fire' });
  const label = k === 'fire' ? String(d.ref || 'FE') : String(d.ref || pcPlanRef(d));
  let lx = x + w / 2, ly = Math.max(yEave - 2, y - 2), fs = 4.6;
  if (lab) {
    // Phone: bigger label; stagger upwards when it would touch a neighbouring label; stay inside the drawing width.
    fs = PC_NARROW.label;
    const tw = fs * 0.62 * label.length;
    lx = Math.min(Math.max(lx, 3 + tw / 2), PC_NARROW.W - 3 - tw / 2);
    let row = 0;
    while (lab.placed.some(q => q.row === row && Math.abs(q.x - lx) < (q.tw + tw) / 2 + 2)) row++;
    lab.placed.push({ x: lx, tw, row });
    ly -= row * (fs + 1);
  }
  return `<g data-report-opening="${pcEscXml(d.ref || '')}" data-wall="${pcEscXml(d.wall)}">${body}<text x="${f(lx)}" y="${f(ly)}" font-size="${fs}" text-anchor="middle" fill="${k === 'fire' ? PC_GREEN : PC_INK}">${pcEscXml(label)}</text></g>`;
}
function pcDesignElevationPanel(p, geom, view, fireExits, slotX, slotY, maxW, maxH, opts) {
  opts = opts || {};
  const designMode = pcDrawingMode(p);
  if (designMode !== 'steel') return pcModeElevationPanel(p, geom, view, fireExits, slotX, slotY, maxW, maxH, opts, designMode);
  const wall = view.wall, len = Math.max(.1, pcWallLength(geom, wall));
  const eave = Math.max(.1, Number(geom.eaveHeight) || 0), ridge = Math.max(eave, Number(geom.ridgeHeight) || eave);
  const gable = wall === 'front' || wall === 'back', f = n => n.toFixed(1);
  const scale = Math.min((maxW - 30) / len, (maxH - 34) / ridge);
  const dw = len * scale;
  const x0 = slotX + (maxW - dw) / 2 + 8, x1 = x0 + dw, yFloor = slotY + maxH - 14, yEave = yFloor - eave * scale, ridgeY = yFloor - ridge * scale;
  const rise = Math.max(0, yEave - ridgeY), inset = Math.min(8, rise);
  const roof = gable
    ? `<path d="M ${f(x0)} ${f(yEave)} L ${f((x0 + x1) / 2)} ${f(ridgeY)} L ${f(x1)} ${f(yEave)} Z" fill="#e3f1e6" stroke="${PC_GREEN}" stroke-width=".9"/>`
    : `<path d="M ${f(x0)} ${f(yEave)} L ${f(x0 + inset)} ${f(ridgeY)} L ${f(x1 - inset)} ${f(ridgeY)} L ${f(x1)} ${f(yEave)} Z" fill="#e3f1e6" stroke="${PC_GREEN}" stroke-width=".9"/>`;
  const cols = pcColumnPositions(p, geom, wall);
  let bays = '';
  cols.forEach((c, i) => {
    const x = x0 + dw * c.metres / len, edge = i === 0 || i === cols.length - 1;
    if (!edge) bays += `<line x1="${f(x)}" y1="${f(yEave)}" x2="${f(x)}" y2="${f(yFloor)}" stroke="${c.adjusted ? PC_GREEN : '#d0d5dd'}" stroke-width="${c.adjusted ? .8 : .5}"/>`;
    if (i < cols.length - 1) { const nx = x0 + dw * cols[i + 1].metres / len; bays += `<text x="${f((x + nx) / 2)}" y="${f(yFloor + 12)}" font-size="3.8" text-anchor="middle" fill="${PC_DIM}">B${i + 1} ${(cols[i + 1].metres - c.metres).toFixed(1)} m</text>`; }
  });
  const lab = opts.narrow ? { placed: [] } : null;
  const openings = geom.doors.filter(d => d.wall === wall).map(d => pcElevationOpening(d, geom, x0, x1, yFloor, yEave, len, lab)).join('')
    + fireExits.filter(d => d.wall === wall).map(d => pcElevationOpening(d, geom, x0, x1, yFloor, yEave, len, lab)).join('');
  const svg = `<g data-report-view="${view.key}" data-wall="${wall}">
    <rect x="${f(x0)}" y="${f(yEave)}" width="${f(dw)}" height="${f(yFloor - yEave)}" fill="#ffffff" stroke="${PC_INK}" stroke-width="1.3"/>${roof}${bays}${openings}
    ${pcGroundLine(x0 - 6, x1 + 6, yFloor)}
    ${pcDimLine(x0, ridgeY - 9, x1, ridgeY - 9)}<text x="${f((x0 + x1) / 2)}" y="${f(ridgeY - 12)}" font-size="6" text-anchor="middle" fill="${PC_DIM}">${len.toFixed(1)} m overall ${gable ? 'width' : 'length'}</text>
    <text x="${f((x0 + x1) / 2)}" y="${f(ridgeY - 2)}" font-size="4.4" font-weight="700" text-anchor="middle" fill="${PC_GREEN}">INDICATIVE RIDGE ${Number(geom.ridgeHeight || ridge).toFixed(2)} m</text>
    ${pcDimLine(x0 - 9, yEave, x0 - 9, yFloor)}<text x="${f(x0 - 13)}" y="${f((yEave + yFloor) / 2)}" font-size="5.5" text-anchor="middle" fill="${PC_DIM}" transform="rotate(-90 ${f(x0 - 13)} ${f((yEave + yFloor) / 2)})">${eave.toFixed(1)} m clear</text>
    <text x="${slotX + maxW / 2}" y="${slotY + maxH + (opts.narrow ? 14 : 24)}" font-size="${opts.narrow ? PC_NARROW.capTitle : 8}" text-anchor="middle" fill="${PC_INK}" font-weight="700">${pcEscXml(view.title)}</text>
    <text x="${slotX + maxW / 2}" y="${slotY + maxH + (opts.narrow ? 25 : 33)}" font-size="${opts.narrow ? PC_NARROW.capSub : 6}" text-anchor="middle" fill="${PC_DIM}">${pcEscXml(pcWallBearing(p, wall))}</text></g>`;
  return svg;
}

// ---- Canopy and aluminium buildings in the report drawings (1 Jan 2027) ----
// Same saved Building Design settings as the Building Design page (building-layout.js): canopy frame, roof,
// pitch and walls, and the aluminium building's 18° translucent PVC roof. Steel drawings never reach this code.
function pcDrawingMode(p) {
  try { return typeof buildingDesignMode === 'function' ? buildingDesignMode(p) : 'steel'; } catch (e) { return 'steel'; }
}
function pcCanopySettings(p) {
  return typeof buildingDesignCanopySettings === 'function' ? buildingDesignCanopySettings(p) : { frame: 'steel', roof: 'pvc', hardRoofPitch5: false, walls: {} };
}
function pcModePitch(p) {
  try { return typeof buildingDesignModePitch === 'function' ? buildingDesignModePitch(p) : null; } catch (e) { return null; }
}
const PC_PVC = '#d4ecdc', PC_ALU = '#8a94a3', PC_ALU_FILL = '#e6e9ee', PC_HARD = '#2f4a66';
function pcModeSummary(p, geom) {
  const mode = pcDrawingMode(p);
  if (mode === 'canopy') {
    const s = pcCanopySettings(p), walled = ['front', 'right', 'back', 'left'].filter(w => s.walls[w]), letters = { front: 'A', right: 'B', back: 'C', left: 'D' };
    return `Canopy · ${s.frame === 'aluminium' ? 'Aluminium' : 'Steel'} frame · ${s.roof === 'hard' ? 'Hard' : 'PVC'} roof · Roof pitch ${pcModePitch(p)}° · ${walled.length ? 'Walls: ' + walled.map(w => letters[w]).join(', ') : 'No walls'}`;
  }
  const s = typeof buildingDesignAluminiumSettings === 'function' ? buildingDesignAluminiumSettings(p) : { roofCover: 'pvc', wallCladding: 'pvc', baySize: 5 };
  const cover = s.roofCover === 'insulated-pvc' ? 'Insulated PVC' : 'PVC', clad = s.wallCladding === 'metal' ? 'metal sheet' : 'PVC';
  return `Aluminium building · ${cover === 'PVC' && clad === 'PVC' ? 'PVC roof and walls' : cover + ' roof and ' + clad + ' walls'} · Roof pitch 18°`;
}
function pcModeSummaryShort(p, geom) {
  const mode = pcDrawingMode(p);
  if (mode === 'canopy') {
    const s = pcCanopySettings(p), walled = ['front', 'right', 'back', 'left'].filter(w => s.walls[w]), letters = { front: 'A', right: 'B', back: 'C', left: 'D' };
    return `Canopy · ${s.frame === 'aluminium' ? 'Aluminium' : 'Steel'} · ${s.roof === 'hard' ? 'Hard' : 'PVC'} roof · ${pcModePitch(p)}° · ${walled.length ? 'Walls ' + walled.map(w => letters[w]).join(', ') : 'No walls'}`;
  }
  const s = typeof buildingDesignAluminiumSettings === 'function' ? buildingDesignAluminiumSettings(p) : { baySize: 5 };
  return `Aluminium building · PVC roof · 18° · ${s.baySize} m bays`;
}
// Legend for canopy / aluminium drawings: no skylight or solar key; SD PVC sliding door when drawn.
function pcModeLegendItems(p, geom, hasFireExits) {
  const mode = pcDrawingMode(p), doors = (geom.doors || []).filter(d => d && d.wall);
  const has = fn => doors.some(fn);
  const items = [['pd', mode === 'aluminium' ? 'PD Pedestrian door' : 'PD Personnel door']];
  if (mode === 'canopy' && has(d => d.type === 'window')) items.push(['w', 'W Casement window']);
  items.push(['rd', mode === 'aluminium' ? 'RD Steel roller door' : 'RD Roller door']);
  if (mode === 'aluminium' && has(d => d.subtype === 'pvc-sliding')) items.push(['sd', 'SD PVC sliding door']);
  if (hasFireExits || has(d => d.type === 'fireExit')) items.push(['fe', 'FE Fire exit']);
  return items;
}
function pcModeLegendIcon(kind, x, y, narrow) {
  const w = narrow ? 13 : 10, h = narrow ? 8 : 5, cy = y + (narrow ? 4 : 2.5);
  if (kind === 'pd') return `<path d="M${x} ${y + h} L${x} ${y - (narrow ? 1 : 2)} L${x + (narrow ? 9 : 6)} ${y + h}" fill="none" stroke="${PC_INK}" stroke-width=".8"/>`;
  if (kind === 'fe') return `<path d="M${x} ${y + h} L${x} ${y - (narrow ? 1 : 2)} L${x + (narrow ? 9 : 6)} ${y + h}" fill="none" stroke="${PC_GREEN}" stroke-width=".8"/>`;
  if (kind === 'w') return `<line x1="${x}" y1="${cy - 1.5}" x2="${x + w}" y2="${cy - 1.5}" stroke="${PC_WINDOW}" stroke-width="1"/><line x1="${x}" y1="${cy + 1.5}" x2="${x + w}" y2="${cy + 1.5}" stroke="${PC_WINDOW}" stroke-width="1"/>`;
  if (kind === 'sd') return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PC_PVC}" stroke="${PC_GREEN}" stroke-width=".6"/><line x1="${x + w / 2}" y1="${y}" x2="${x + w / 2}" y2="${y + h}" stroke="${PC_GREEN}" stroke-width=".6"/>`;
  return `<line x1="${x}" y1="${cy}" x2="${x + w}" y2="${cy}" stroke="${PC_INK}" stroke-width="3"/>`;
}
function pcModeLegend(p, geom, x, y, hasFireExits) {
  const items = pcModeLegendItems(p, geom, hasFireExits), colW = 92, rows = Math.max(1, Math.ceil(items.length / 2)), out = items.map((it, i) => {
    const cx = x + (i % 2) * colW, cy = y + Math.floor(i / 2) * 9;
    return `${pcModeLegendIcon(it[0], cx, cy, false)}<text x="${cx + 12}" y="${cy + 5}" font-size="5.5" fill="${PC_INK}">${pcEscXml(it[1])}</text>`;
  }).join('');
  return `<g data-report-legend="1">${out}<text x="${x}" y="${y + rows * 9 + 6}" font-size="5.5" fill="${PC_DIM}">${pcEscXml(pcModeSummary(p, geom))}</text></g>`;
}
function pcModeLegendNarrow(p, geom, x, y, hasFireExits) {
  const items = pcModeLegendItems(p, geom, hasFireExits), fs = PC_NARROW_TB.detail, c2 = 124, rh = 14;
  const out = items.map((it, i) => {
    const cx = x + (i % 2) * c2, cy = y + Math.floor(i / 2) * rh;
    return `${pcModeLegendIcon(it[0], cx, cy, true)}<text x="${cx + 17}" y="${cy + 7}" font-size="${fs}" fill="${PC_INK}">${pcEscXml(it[1])}</text>`;
  }).join('');
  return `<g data-report-legend="1">${out}<text x="${x}" y="${y + 3 * rh + 8}" font-size="${fs}" fill="${PC_DIM}">${pcEscXml(pcModeSummaryShort(p, geom))}</text></g>`;
}
function pcModePitchArc(x0, yEave, cx, ridgeY, pitch, narrow) {
  const run = cx - x0, rise = yEave - ridgeY;
  if (!(run > 0 && rise > 0.5)) return '';
  const f = n => n.toFixed(1), theta = Math.atan2(rise, run), r = Math.max(10, Math.min(22, run * .3)), ex = x0 + r * Math.cos(theta), ey = yEave - r * Math.sin(theta);
  const fs = narrow ? PC_NARROW.label - 1 : 4.6, below = theta < .17;
  return `<g data-report-pitch="${pcEscXml(pitch)}"><line x1="${f(x0)}" y1="${f(yEave)}" x2="${f(x0 + r + 12)}" y2="${f(yEave)}" stroke="${PC_DIM}" stroke-width=".5" stroke-dasharray="2,1.5"/><path d="M ${f(x0 + r)} ${f(yEave)} A ${f(r)} ${f(r)} 0 0 0 ${f(ex)} ${f(ey)}" fill="none" stroke="${PC_INK}" stroke-width=".7"/><text x="${f(x0 + r + 3)}" y="${f(below ? yEave + fs + 2 : yEave - 2)}" font-size="${fs}" font-weight="700" fill="${PC_INK}">${pcEscXml(pitch)}°</text></g>`;
}
function pcModeElevationPanel(p, geom, view, fireExits, slotX, slotY, maxW, maxH, opts, mode) {
  const wall = view.wall, len = Math.max(.1, pcWallLength(geom, wall)), f = n => n.toFixed(1);
  const eave = Math.max(.1, Number(geom.eaveHeight) || 0), ridge = Math.max(eave, Number(geom.ridgeHeight) || eave), gable = wall === 'front' || wall === 'back';
  const canopy = mode === 'canopy', settings = canopy ? pcCanopySettings(p) : null, enclosed = canopy ? settings.walls[wall] === true : true;
  const hard = canopy && settings.roof === 'hard', aluFrame = canopy ? settings.frame === 'aluminium' : true, pitch = pcModePitch(p);
  const scale = Math.min((maxW - 30) / len, (maxH - 34) / ridge), dw = len * scale;
  const x0 = slotX + (maxW - dw) / 2 + 8, x1 = x0 + dw, cx = (x0 + x1) / 2, yFloor = slotY + maxH - 14, yEave = yFloor - eave * scale, ridgeY = yFloor - ridge * scale;
  const rise = Math.max(0, yEave - ridgeY), inset = Math.min(8, rise), roofColour = hard ? PC_HARD : PC_GREEN;
  const cols = pcColumnPositions(p, geom, wall), xAt = m => x0 + dw * m / len;
  let roof, wallRect = '', bays = '', caption = '';
  const translucent = `fill="${PC_PVC}" fill-opacity="0.55"`;
  if (gable) {
    const apex = `M ${f(x0)} ${f(yEave)} L ${f(cx)} ${f(ridgeY)} L ${f(x1)} ${f(yEave)}`;
    roof = canopy && !enclosed
      ? `<path d="${apex}" fill="none" stroke="${roofColour}" stroke-width="2.2"/>`
      : `<path d="${apex} Z" ${canopy ? `fill="${hard ? '#e3e8ee' : '#e3f1e6'}"` : translucent} stroke="${roofColour}" stroke-width=".9"/>`;
  } else {
    const path = `M ${f(x0)} ${f(yEave)} L ${f(x0 + inset)} ${f(ridgeY)} L ${f(x1 - inset)} ${f(ridgeY)} L ${f(x1)} ${f(yEave)} Z`;
    roof = `<path d="${path}" ${canopy ? `fill="${hard ? '#e3e8ee' : '#e3f1e6'}"` : translucent} stroke="${roofColour}" stroke-width="${canopy && !enclosed ? 1.6 : .9}"/>`;
    if (!canopy) cols.forEach((c, i) => { if (i === 0 || i === cols.length - 1) return; const x = xAt(c.metres), top = x0 + inset + (x - x0) * ((dw - 2 * inset) / dw); roof += `<line x1="${f(x)}" y1="${f(yEave)}" x2="${f(top)}" y2="${f(ridgeY)}" stroke="${PC_ALU}" stroke-width=".4"/>`; });
  }
  if (enclosed) wallRect = `<rect x="${f(x0)}" y="${f(yEave)}" width="${f(dw)}" height="${f(yFloor - yEave)}" fill="#ffffff" stroke="${PC_INK}" stroke-width="1.3"/>`;
  const post = (x, n) => `<rect x="${f(x - 1.6)}" y="${f(yEave)}" width="3.2" height="${f(yFloor - yEave)}" fill="${aluFrame ? PC_ALU_FILL : '#ffffff'}" stroke="${aluFrame ? PC_ALU : PC_INK}" stroke-width=".7"/><rect x="${f(x - 3.4)}" y="${f(yFloor - 1.4)}" width="6.8" height="1.8" fill="${PC_INK}"/>${n ? `<circle cx="${f(x)}" cy="${f(yFloor + 8)}" r="3.4" fill="#ffffff" stroke="${PC_GREEN}" stroke-width=".6"/><text x="${f(x)}" y="${f(yFloor + 9.4)}" font-size="3.8" text-anchor="middle" fill="${PC_GREEN}">${n}</text>` : ''}`;
  if (canopy && !enclosed) {
    (gable ? [0, len] : cols.map(c => c.metres)).forEach((m, i) => { bays += post(xAt(m), i + 1); });
    caption = `<text x="${f(cx)}" y="${f(yFloor + (gable ? 10 : 17))}" font-size="4.2" text-anchor="middle" fill="${PC_DIM}">Open side · posts and roof only</text>`;
  } else if (!canopy) {
    (gable ? [0, len] : cols.map(c => c.metres)).forEach(m => { const x = xAt(m); bays += `<rect x="${f(x - 1.6)}" y="${f(yEave)}" width="3.2" height="${f(yFloor - yEave)}" fill="${PC_ALU_FILL}" stroke="${PC_ALU}" stroke-width=".7"/>`; });
  }
  if (enclosed && (canopy || !gable)) cols.forEach((c, i) => {
    const x = xAt(c.metres), edge = i === 0 || i === cols.length - 1;
    if (canopy && !edge) bays += `<line x1="${f(x)}" y1="${f(yEave)}" x2="${f(x)}" y2="${f(yFloor)}" stroke="${c.adjusted ? PC_GREEN : '#d0d5dd'}" stroke-width="${c.adjusted ? .8 : .5}"/>`;
    if (i < cols.length - 1) bays += `<text x="${f((x + xAt(cols[i + 1].metres)) / 2)}" y="${f(yFloor + 12)}" font-size="3.8" text-anchor="middle" fill="${PC_DIM}">B${i + 1} ${(cols[i + 1].metres - c.metres).toFixed(1)} m</text>`;
  });
  const lab = opts.narrow ? { placed: [] } : null;
  const openings = enclosed
    ? geom.doors.filter(d => d.wall === wall).map(d => pcElevationOpening(d, geom, x0, x1, yFloor, yEave, len, lab)).join('') + fireExits.filter(d => d.wall === wall).map(d => pcElevationOpening(d, geom, x0, x1, yFloor, yEave, len, lab)).join('')
    : '';
  const arc = gable ? pcModePitchArc(x0, yEave, cx, ridgeY, pitch, !!opts.narrow) : '';
  return `<g data-report-view="${view.key}" data-wall="${wall}" data-mode="${mode}"${canopy ? ` data-side="${enclosed ? 'wall' : 'open'}"` : ''}>
    ${wallRect}${roof}${bays}${openings}${arc}${caption}
    ${pcGroundLine(x0 - 6, x1 + 6, yFloor)}
    ${pcDimLine(x0, ridgeY - 9, x1, ridgeY - 9)}<text x="${f(cx)}" y="${f(ridgeY - 12)}" font-size="6" text-anchor="middle" fill="${PC_DIM}">${len.toFixed(1)} m overall ${gable ? 'width' : 'length'}</text>
    <text x="${f(cx)}" y="${f(ridgeY - 2)}" font-size="4.4" font-weight="700" text-anchor="middle" fill="${PC_GREEN}">INDICATIVE RIDGE ${Number(geom.ridgeHeight || ridge).toFixed(2)} m</text>
    ${pcDimLine(x0 - 9, yEave, x0 - 9, yFloor)}<text x="${f(x0 - 13)}" y="${f((yEave + yFloor) / 2)}" font-size="5.5" text-anchor="middle" fill="${PC_DIM}" transform="rotate(-90 ${f(x0 - 13)} ${f((yEave + yFloor) / 2)})">${eave.toFixed(1)} m eaves</text>
    <text x="${slotX + maxW / 2}" y="${slotY + maxH + (opts.narrow ? 14 : 24)}" font-size="${opts.narrow ? PC_NARROW.capTitle : 8}" text-anchor="middle" fill="${PC_INK}" font-weight="700">${pcEscXml(view.title)}</text>
    <text x="${slotX + maxW / 2}" y="${slotY + maxH + (opts.narrow ? 25 : 33)}" font-size="${opts.narrow ? PC_NARROW.capSub : 6}" text-anchor="middle" fill="${PC_DIM}">${pcEscXml(pcWallBearing(p, wall))}</text></g>`;
}
function pcDrawingTitleName(p) {
  const mode = pcDrawingMode(p);
  return mode === 'canopy' ? 'Canopy ' : mode === 'aluminium' ? 'Aluminium building ' : 'Preliminary ';
}
// Legend + roof summary under the title block text.
function pcDesignLegend(geom, x, y, opts, hasFireExits, p) {
  if (p && pcDrawingMode(p) !== 'steel') return pcModeLegend(p, geom, x, y, hasFireExits);
  const showFire = !!hasFireExits || geom.doors.some(d => d && d.type === 'fireExit');
  const panels = geom.solarArrays.reduce((t, a) => t + Math.max(1, Math.floor(Number(a.columns) || 1)) * Math.max(1, Math.floor(Number(a.rows) || 1)), 0);
  const roofLine = `Roof: ${geom.skylights.length} skylight${geom.skylights.length === 1 ? '' : 's'} · ${geom.solarArrays.length} solar array${geom.solarArrays.length === 1 ? '' : 's'}${panels ? ' (' + panels + ' panels)' : ''}`;
  return `<g data-report-legend="1">
    <path d="M${x} ${y + 4} L${x} ${y - 2} L${x + 6} ${y + 4}" fill="none" stroke="${PC_INK}" stroke-width=".7"/><text x="${x + 9}" y="${y + 4}" font-size="5.5" fill="${PC_INK}">PD Personnel door</text>
    <line x1="${x + 66}" y1="${y}" x2="${x + 76}" y2="${y}" stroke="${PC_WINDOW}" stroke-width="1"/><line x1="${x + 66}" y1="${y + 2.5}" x2="${x + 76}" y2="${y + 2.5}" stroke="${PC_WINDOW}" stroke-width="1"/><text x="${x + 79}" y="${y + 4}" font-size="5.5" fill="${PC_INK}">W Casement window</text>
    <line x1="${x + 140}" y1="${y + 1}" x2="${x + 152}" y2="${y + 1}" stroke="${PC_INK}" stroke-width="3"/><text x="${x + 155}" y="${y + 4}" font-size="5.5" fill="${PC_INK}">RD Roller door</text>
    <rect x="${x}" y="${y + 9}" width="8" height="5" fill="#e6f4fb" stroke="${PC_SKY}" stroke-width=".7"/><text x="${x + 11}" y="${y + 14}" font-size="5.5" fill="${PC_INK}">Skylight</text>
    <rect x="${x + 66}" y="${y + 9}" width="8" height="5" fill="${PC_SOLAR}" stroke="#d99a1e" stroke-width=".6"/><text x="${x + 77}" y="${y + 14}" font-size="5.5" fill="${PC_INK}">PV Solar array</text>
    ${showFire ? `<path d="M${x + 140} ${y + 13} L${x + 140} ${y + 7} L${x + 146} ${y + 13}" fill="none" stroke="${PC_GREEN}" stroke-width=".7"/><text x="${x + 149}" y="${y + 14}" font-size="5.5" fill="${PC_INK}">FE Fire exit</text>` : ''}
    <text x="${x}" y="${y + 24}" font-size="5.5" fill="${PC_DIM}">${pcEscXml(roofLine)}</text></g>`;
}

// Indicative fire exits for project p, mapped as buildingDesignAutoFireDoors does (same source:
// the project's stored checks, including its Left/Right choices and any locked full-design
// snapshot). Used by EVERY drawing, free Stage 1 included. [] when the design is unconfirmed or
// being edited, or the structure is an open canopy or covered loading bay with no walls. Never written into geometry.doors.
function pcDrawingFireExits(p, opts) {
  if (opts && opts.autoFireExits === false) return [];
  p = (opts && opts.designProject) || p;
  if (!p || typeof pcBackgroundChecksFor !== 'function') return [];
  if (typeof pcFireExitDesignConfirmed === 'function' && !pcFireExitDesignConfirmed(p)) return [];
  const before = (p.backgroundChecks && p.backgroundChecks.sourceFingerprint) || null;
  const beforeChecks = p.backgroundChecks;
  let checks = null;
  try { checks = pcBackgroundChecksFor(p); } catch (e) { return []; }
  if ((((checks && checks.sourceFingerprint) || null) !== before || p.backgroundChecks !== beforeChecks) && typeof save === 'function') save();
  return ((checks && checks.fireExits && checks.fireExits.doors) || [])
    .map(d => ({ ...d, type: 'fireExit', height: Number(d.height) || 2.1 }));
}
// The one fire-exit note, as HTML, for under any on-screen drawing; '' when no exits are drawn.
function pcDrawingFireNoteHtml(p, opts) {
  if (typeof PC_FIRE_EXIT_NOTE !== 'string' || !pcDrawingFireExits(p, opts || {}).length) return '';
  return `<p class="meta pc-fire-exit-note">${pcEscXml(PC_FIRE_EXIT_NOTE)}</p>`;
}
// ---- STANDARD BUILDING: Plan + Elevations A/B/C/D, matching the Building Design
// page views (building-layout.js) and read from the same confirmed geometry ----
function renderStandardDrawingSVG(p, geom, opts) {
  opts = opts || {};
  const h = geom.eaveHeight, g = PC_GRID;
  // Customer openings plus the project's own confirmed indicative fire exits
  // (same source as Building Design). Read from the project p, never page state,
  // and never stored in geometry.doors. Empty when unconfirmed or unavailable.
  const fireExits = pcDrawingFireExits(p, opts);
  const defs = `<defs><marker id="pcArrow" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 Z" fill="${PC_DIM}"/></marker></defs>`;

  if (opts.narrow) return renderStandardDrawingNarrowSVG(p, geom, opts, fireExits, defs, h);

  // Row 1: Plan, A (front), B (right). Row 2: C (back), D (left), title block.
  const plan = pcDesignPlanPanel(p, geom, fireExits, g.cols[0], g.row1Y, g.maxW, g.maxH, opts);
  const slots = [[g.cols[1], g.row1Y], [g.cols[2], g.row1Y], [g.cols[0], g.row2Y], [g.cols[1], g.row2Y]];
  const elevations = PC_DESIGN_VIEWS.map((v, i) => pcDesignElevationPanel(p, geom, v, fireExits, slots[i][0], slots[i][1], g.maxW, g.maxH, opts)).join('');

  const tbX = g.cols[2], tbY = g.row2Y, tbW = 300, tbH = g.maxH;
  const titleBlock = pcTitleBlock(p, tbX, tbY, tbW, tbH) + pcDesignLegend(geom, tbX + 106, tbY + 108, opts, fireExits.length > 0, p);

  const notes = `<text x="44" y="460" font-size="7" fill="${PC_DIM}">FACT: eaves height (${h} m) and openings are from your confirmed Building Design. INFERENCE: roof form and ridge height are a Project Check</text>
    <text x="44" y="471" font-size="7" fill="${PC_DIM}">indicative preliminary assumption only, not a surveyed or engineered eaves/roof design — final roof geometry requires professional design.</text>`;

  return `<svg viewBox="0 0 900 480" xmlns="http://www.w3.org/2000/svg" data-report-source="building-design" style="width:100%;height:auto;background:#fff">${defs}${pcBanner('For early project assessment only — not for construction.')}${plan}${elevations}${titleBlock}${notes}</svg>`;
}

// Phone layout (opts.narrow, set only for the on-screen drawing at narrow widths; never for the PDF):
// the same panels stacked in one column, then the title block and key, so nothing needs sideways scrolling.
function renderStandardDrawingNarrowSVG(p, geom, opts, fireExits, defs, h) {
  const g = PC_GRID, W = PC_NARROW.W, x = (W - g.maxW) / 2, nopts = { ...opts, narrow: true };
  // Each panel's pitch includes its caption block, so the next panel / title block always starts below the caption.
  const pitch = g.maxH + PC_NARROW.capBlock;
  let y = 56;
  const plan = pcDesignPlanPanel(p, geom, fireExits, 4, y, W - 8, g.maxH, nopts);
  y += pitch;
  const elevations = PC_DESIGN_VIEWS.map(v => { const out = pcDesignElevationPanel(p, geom, v, fireExits, x, y, g.maxW, g.maxH, nopts); y += pitch; return out; }).join('');
  const tbW = W - 16, tbX = 8, tbY = y, tbH = PC_NARROW_TB.H;
  const titleBlock = pcTitleBlockNarrow(p, geom, tbX, tbY, tbW, tbH, opts, fireExits.length > 0);
  const wrap = (t, n) => { const lines = []; let cur = ''; t.split(' ').forEach(w => { if ((cur + ' ' + w).trim().length > n) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }); if (cur) lines.push(cur); return lines; };
  const noteLines = wrap(`FACT: eaves height (${h} m) and openings are from your confirmed Building Design. INFERENCE: roof form and ridge height are a Project Check indicative preliminary assumption only, not a surveyed or engineered eaves/roof design — final roof geometry requires professional design.`, 62);
  const ny = tbY + tbH + 16;
  const notes = noteLines.map((t, i) => `<text x="${tbX}" y="${ny + i * 10}" font-size="6.5" fill="${PC_DIM}">${pcEscXml(t)}</text>`).join('');
  const H = ny + noteLines.length * 10 + 6;
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" data-report-source="building-design" data-narrow="1" style="width:100%;height:auto;background:#fff">${defs}${pcBanner('For early project assessment only — not for construction.', W)}${plan}${elevations}${titleBlock}${notes}</svg>`;
}

// ---- CANOPY: 5-view drawing (roof plan, clad left/right sides, open front, connection
// rear) matching the approved reference (design-reference/canopy-drawing-reference.png).
// PROPOSED architecture per the current Architect governance status — see geometry.js
// deriveCanopyGeometryFromFacts() for what is/isn't approved knowledge here. Uses the
// customer's own captured dimensions throughout, never the reference's 20x12x5 example. ----
function renderCanopyDrawingSVG(p, geom) {
  const w = geom.width, l = geom.length, h = geom.eaveHeight, rh = geom.ridgeHeight, doors = geom.doors || [];
  const openWall = geom.openWall || 'front', connectionWall = geom.connectionWall || 'back';
  const g = PC_GRID;

  const defs = `<defs><marker id="pcArrow" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 Z" fill="${PC_DIM}"/></marker></defs>`;

  // ---- PLAN VIEW / ROOF PLAN (row 1, col 1) ----
  const planX = g.cols[0], planY = g.row1Y;
  const planScale = Math.min(g.maxW / w, g.maxH / l);
  const pw = w * planScale, pl = l * planScale;
  const planOx = planX + (g.maxW - pw) / 2, planOy = planY + (g.maxH - pl) / 2;
  const planDoors = pcPlanDoors(doors, planOx, planOy, pw, pl, planScale);
  // Ridge runs the depth of the building (front-to-back), centred on the width —
  // matches both gable ends sharing one ridge/eaves height below.
  const ridgeIndicator = `<line x1="${(planOx + pw / 2).toFixed(1)}" y1="${planOy}" x2="${(planOx + pw / 2).toFixed(1)}" y2="${(planOy + pl).toFixed(1)}" stroke="${PC_DIM}" stroke-width="1" stroke-dasharray="5,3"/>`;
  // Perimeter drawn as 4 explicit edges (not a single closed <rect> with a dashed
  // line overlaid on it) so the open wall reads as genuinely dashed rather than a
  // dashed line sitting on top of an unbroken solid stroke underneath it (Copilot
  // review finding — the rect's solid stroke was filling in the dash gaps). The
  // connection wall similarly gets its own solid green edge directly, instead of a
  // green overlay on top of a separate ink-coloured rect edge.
  const edgeY = w2 => w2 === 'front' ? planOy + pl : planOy;
  const planEdgeStyle = wall => wall === openWall ? { stroke: PC_INK, width: 1.6, dash: '6,4' }
    : wall === connectionWall ? { stroke: PC_GREEN, width: 3, dash: null }
    : { stroke: PC_INK, width: 1.6, dash: null };
  const planEdgeLine = (wall, x1, y1, x2, y2) => {
    const s = planEdgeStyle(wall);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s.stroke}" stroke-width="${s.width}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
  };
  const connectionLabel = `<text x="${(planOx + pw / 2).toFixed(1)}" y="${(edgeY(connectionWall) + (connectionWall === 'front' ? -6 : 12)).toFixed(1)}" font-size="6" text-anchor="middle" fill="${PC_GREEN}">CONNECTION TO EXISTING BUILDING</text>`;
  const planPerimeter = planEdgeLine('back', planOx, planOy, planOx + pw, planOy)
    + planEdgeLine('front', planOx, planOy + pl, planOx + pw, planOy + pl)
    + planEdgeLine('left', planOx, planOy, planOx, planOy + pl)
    + planEdgeLine('right', planOx + pw, planOy, planOx + pw, planOy + pl);
  const planSvg = `${planPerimeter}${ridgeIndicator}${connectionLabel}${planDoors}
    ${pcWitness(planOx, planOy - 14, planOx, planOy - 4)}${pcWitness(planOx + pw, planOy - 14, planOx + pw, planOy - 4)}${pcDimLine(planOx, planOy - 9, planOx + pw, planOy - 9)}
    <text x="${planOx + pw / 2}" y="${planOy - 13}" font-size="8" text-anchor="middle" fill="${PC_DIM}">${w} m</text>
    ${pcWitness(planOx - 14, planOy, planOx - 4, planOy)}${pcWitness(planOx - 14, planOy + pl, planOx - 4, planOy + pl)}${pcDimLine(planOx - 9, planOy, planOx - 9, planOy + pl)}
    <text x="${planOx - 19}" y="${planOy + pl / 2}" font-size="8" text-anchor="middle" fill="${PC_DIM}" transform="rotate(-90 ${planOx - 19} ${planOy + pl / 2})">${l} m</text>
    <text x="${planX + g.maxW / 2}" y="${planY + g.maxH + 24}" font-size="9" text-anchor="middle" fill="${PC_INK}" font-weight="700">PLAN VIEW (ROOF PLAN)</text>
    <text x="${planX + g.maxW / 2}" y="${planY + g.maxH + 33}" font-size="6.5" text-anchor="middle" fill="${PC_DIM}">Open front for loading/unloading — connection to existing building along rear edge</text>`;

  // ---- LEFT SIDE ELEVATION (CLAD SIDE) / RIGHT SIDE ELEVATION (CLAD SIDE) — flat eaves-height,
  // trapezoidal-sheet cladding hatch (row 1, cols 2/3) ----
  const sideL = pcFlatElevationPanel(g.cols[1], g.row1Y, g.maxW, g.maxH, l, h, doors, 'left', 'LEFT SIDE ELEVATION (CLAD SIDE)', { clad: true });
  const sideR = pcFlatElevationPanel(g.cols[2], g.row1Y, g.maxW, g.maxH, l, h, doors, 'right', 'RIGHT SIDE ELEVATION (CLAD SIDE)', { clad: true });

  // ---- FRONT ELEVATION (OPEN LOADING BAY) / REAR ELEVATION (CONNECTION TO EXISTING BUILDING) —
  // one shared ridge/eaves roof geometry drawn from each gable end (row 2, cols 1/2) ----
  const frontPanel = pcGableElevationPanel(g.cols[0], g.row2Y, g.maxW, g.maxH, w, h, rh, doors, openWall, 'FRONT ELEVATION (OPEN LOADING BAY)', { clad: false, note: 'Open front — no wall cladding shown' });
  const rearPanel = pcGableElevationPanel(g.cols[1], g.row2Y, g.maxW, g.maxH, w, h, rh, doors, connectionWall, 'REAR ELEVATION (CONNECTION TO EXISTING BUILDING)', { clad: true, note: 'Connects to existing building along this edge' });

  const titleBlock = pcTitleBlock(p, g.cols[2], g.row2Y, 300, g.maxH);

  const notes = `<text x="44" y="452" font-size="7.5" fill="${PC_DIM}">FACT: eaves height (${h} m) is the figure you supplied. INFERENCE: saddle-roof pitch (indicative 10°) and ridge height are a Project</text>
    <text x="44" y="464" font-size="7.5" fill="${PC_DIM}">Check indicative preliminary assumption only — canopy roof material/pitch has not yet been confirmed by the customer.</text>`;

  return `<svg viewBox="0 0 900 480" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;background:#fff">${defs}${pcBanner('CANOPY (SADDLE ROOF) — for early project assessment only, not for construction.')}${planSvg}${sideL.svg}${sideR.svg}${frontPanel.svg}${rearPanel.svg}${titleBlock}${notes}</svg>`;
}

function svgToPngDataUrl(svg, w, h) {
  return new Promise((resolve, reject) => {
    let img = new Image();
    let svg64 = btoa(unescape(encodeURIComponent(svg)));
    img.onload = () => { let c = document.createElement('canvas'); c.width = w; c.height = h; let ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h); resolve(c.toDataURL('image/png')); };
    img.onerror = reject;
    img.src = 'data:image/svg+xml;base64,' + svg64;
  });
}
