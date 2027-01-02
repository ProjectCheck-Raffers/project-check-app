// Project Check — Stage 2 background checks (quotation / design summary only).
//
// Founder instruction, 14 Nov 2026, updated 29 Dec 2026. These checks run after
// Building Design is confirmed and are shown on the Stage 2 design summary
// (#quotationSummary), the Stage 2 summary and the Quotations page. From 29 Dec
// 2026 the indicative fire exits (every enclosed building, from 1 Jan 2027) are ALSO drawn on the Building
// Design plan and elevations once the design is confirmed, and, so every drawing
// matches Building Design, on every other drawing of the building: the free Stage 1
// report and its PDF illustration, this card, the Doors & drawing review and the
// Stage 2 site plan. All use pcDrawingFireExits (drawing.js), each with the one note
// PC_FIRE_EXIT_NOTE shown only when exits are drawn. They are removed when Edit
// Building Design is clicked, and never drawn for an unconfirmed design. The free
// Stage 1 drawing shows only the exits, doors and that note (no guidance, no 32 m
// rule, no controls). Site Layout does not draw the building's doors.
//
// 1) Distance to boundary — per wall (Elevation A–D, as Building Design), minimum
//    segment-to-segment distance from the saved footprint corners to the user-drawn
//    boundary lines, in a local equirectangular projection around the footprint
//    centroid. Skipped / no boundary lines -> null, nothing shown.
//    Flag: < 1 m high.
// 2) Indicative fire exits (every enclosed building) — founder's "32 m rule": one exit
//    every 32 m around the perimeter (closed loop, ceil(perimeter / 32) exits),
//    each snapped into a bay beside a steel column (0.4 m from the column
//    centreline, never on a column line or mid-bay), clear of customer openings,
//    0.4 m from corner columns, every perimeter gap 32 m or less. Customer personnel, double and
//    roller doors are not counted. Stored apart from user openings and deleted on
//    any building edit.
// 3) Other flags — length or width over 45 m: "May need additional exits."; any
//    wall over 30 m long with no customer doors (windows ignored): possible
//    travel-distance issue; internal racking is never modelled (always noted).
//
// Everything is stored at project.backgroundChecks (never in p.geometry.doors).
//
// Plan coordinates follow the Building Design plan (building-layout.js
// buildingDesignPlanOpeningGeometry): x runs along the length (0..L), y across the
// width (0..W). Elevation A (front) is the right-hand edge (x=L), C (back) the
// left-hand edge (x=0), D (left) the top edge (y=0) and B (right) the bottom edge
// (y=W). Offsets are the stored opening offsets on each wall.

var PC_FIRE_EXIT_MAX_TRAVEL = 32;
// 29 Dec 2026: no extra corner clearance for fire exits. In an end bay the door sits 0.4 m clear of the
// corner column, the same as beside any other column (0.4-1.4 m and len-1.4 to len-0.4 for a 1 m door).
var PC_FIRE_EXIT_CORNER_CLEARANCE = 0.4;
var PC_FIRE_EXIT_SNAP_TOLERANCE = 1.5; // column-snap tolerance: gaps up to 33.5 m on a ~5 m bay grid
var PC_FIRE_EXIT_COLUMN_CLEARANCE = 0.4; // 0.3 m clear of an indicative 0.2 m column (0.1 m half-width)
var PC_FIRE_EXIT_DOOR_WIDTH = 1.0;
// Bumped whenever placement inputs change (gable post spacing, grid rule), so saved projects that are
// not locked recalculate. Saved Left/Right choices and a locked full-design snapshot are kept.
var PC_BG_CHECKS_VERSION = 'bg-checks-20270101a';
// The one fire-exit label, used under every drawing that shows fire exits (29 Dec 2026).
var PC_FIRE_EXIT_NOTE = 'Indicative fire exit, final positions depend on internal layout and fire strategy';
var PC_BG_RACKING_NOTE = 'Internal racking, partitions and fit-out are not modelled. Distances are straight-line, so real travel routes around racking may be longer. Review once racking/layout documents are uploaded.';
var PC_BG_BOUNDARY_NOTE = 'Wall close to boundary — check fire protection.';
var PC_BG_ADDITIONAL_EXITS_NOTE = 'May need additional exits.';
var PC_BG_LONG_WALL_M = 30;
var PC_BG_LARGE_BUILDING_M = 45;
var PC_BG_WALL_LETTER = { front: 'A', right: 'B', back: 'C', left: 'D' };
var PC_FIRE_EXIT_WALL_LABEL = { front: 'Elevation A', right: 'Elevation B', back: 'Elevation C', left: 'Elevation D' };

function pcFireExitWallLength(wall, W, L) { return wall === 'front' || wall === 'back' ? W : L; }
function pcBgEsc(s) { return typeof esc === 'function' ? esc(s) : String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m])); }
if (typeof pcEscXml !== 'function') { var pcEscXml = pcBgEsc; }

// Door segment [start, end] on the plan for a wall offset, plus the outward normal.
function pcFireExitSegment(wall, offset, width, W, L) {
  const a = offset, b = offset + width;
  if (wall === 'front') return { x1: L, y1: a, x2: L, y2: b, nx: 1, ny: 0 };
  if (wall === 'back') return { x1: 0, y1: W - a, x2: 0, y2: W - b, nx: -1, ny: 0 };
  if (wall === 'left') return { x1: L - a, y1: 0, x2: L - b, y2: 0, nx: 0, ny: -1 };
  return { x1: a, y1: W, x2: b, y2: W, nx: 0, ny: 1 };
}
function pcFireExitCentre(wall, offset, width, W, L) {
  const sgm = pcFireExitSegment(wall, offset, width, W, L);
  return { x: (sgm.x1 + sgm.x2) / 2, y: (sgm.y1 + sgm.y2) / 2 };
}

// Fire-exit eligibility depends only on the structure type, never on the building use.
// Client option (stored at p.facts.personnelDoorsAsFireExits): use personnel
// doors as fire exits — fire doors placed next to roller doors first.
var PC_FIRE_EXIT_PD_NOTE = 'Fire exits can double as personnel doors. Indicative fire exits are placed beside roller doors; further exits are added once the design is confirmed.';
// Client side choice for each roller-adjacent fire exit, stored with the project
// at p.buildingDesign.fireExitRollerSides = { [rollerDoorId]: 'left'|'right' }.
// It survives Edit (the fire exits are deleted, the preference is kept).
function pcFireExitRollerSides(p) { const s = p && p.buildingDesign && p.buildingDesign.fireExitRollerSides; return s && typeof s === 'object' ? s : {}; }
// Client side choice for exits that are NOT beside a roller door, stored at
// p.buildingDesign.fireExitBaySides = { ['<wall>:<bay>']: 'left'|'right' } (bay is
// zero-based inside the key, e.g. 'left:3'; shown to the client as bay 4). Like
// the roller choice it survives Edit (exits deleted, preference kept).
function pcFireExitBayKey(wall, bay) { return wall + ':' + bay; }
function pcFireExitBaySides(p) { const s = p && p.buildingDesign && p.buildingDesign.fireExitBaySides; return s && typeof s === 'object' ? s : {}; }
function pcFireExitBayAnchors(p) { const s = p && p.buildingDesign && p.buildingDesign.fireExitBayAnchors; return s && typeof s === 'object' ? s : {}; }
// Saved side choices are keyed by wall + bay index, and the index can move when the
// gable bays are re-spaced. A choice saved with an anchor (metres along the wall) is
// re-pointed to the bay that now holds that point; the anchored choice wins over an
// unanchored one on the same key. Returns { sides, anchors } with the current keys,
// so stale keys never linger beside a newer choice.
function pcFireExitResolveBayChoices(columns, sides, anchors) {
  const inSides = sides && typeof sides === 'object' ? sides : {}, inAnchors = anchors && typeof anchors === 'object' ? anchors : {};
  const out = { sides: {}, anchors: {} }, moved = [];
  Object.keys(inSides).forEach(key => {
    const a = inAnchors[key], side = inSides[key], cols = a && (columns[a.wall] || []).slice().sort((x, y) => x - y);
    let idx = -1;
    if (cols && cols.length) for (let i = 0; i < cols.length - 1; i++) if (Number(a.at) >= cols[i] - 1e-9 && Number(a.at) < cols[i + 1] - 1e-9) { idx = i; break; }
    if (idx >= 0 && (side === 'left' || side === 'right')) moved.push([pcFireExitBayKey(a.wall, idx), side, a]);
    else { out.sides[key] = side; if (a) out.anchors[key] = a; }
  });
  moved.forEach(([key, side, a]) => { out.sides[key] = side; out.anchors[key] = a; });
  return out;
}
function pcFireExitPersonnelOption(p) { return Boolean(p && p.facts && p.facts.personnelDoorsAsFireExits === true); }
// Unconfirmed preview for the option: only the roller-adjacent fire doors,
// derived live from the current geometry (never stored).
function pcFireExitRollerAdjacentPreview(p, geometry) {
  const g = geometry || (p && p.geometry);
  if (!g || !pcFireExitPersonnelOption(p) || !pcFireExitIsIndustrial(p)) return [];
  return pcFireExitPlace(g.width, g.length, g.doors || [], { columns: pcBgColumns({ ...p, geometry: g }), rollerAdjacent: true, rollerAdjacentOnly: true, allowedWalls: pcFireExitAllowedWalls(p) }).doors;
}
// Founder rule, 1 Jan 2027: fire exits are ALWAYS added automatically on Confirm design
// for EVERY enclosed building, whatever its use (sports/leisure, retail, office, agricultural,
// industrial, blank or unknown), steel or aluminium framed. A canopy is enclosed only on the
// sides where the client added a wall (p.buildingDesign.canopy.walls): no walls = no fire exits,
// and exits are only ever placed on the walled sides. The original function name is kept for existing callers.
function pcBgIsCanopy(p) {
  if (!p) return false;
  if (typeof buildingDesignMode === 'function') return buildingDesignMode(p) === 'canopy';
  const facts = p.facts || {}, text = /canopy|canopies|covered loading bay/i;
  return ['Loading or dispatch canopy', 'Covered loading bay', 'Service-yard canopy'].includes(facts.buildingType) ||
    [facts.buildingType, facts.structure, facts.structureKind].some(v => text.test(String(v == null ? '' : v)));
}
function pcBgCanopyWalls(p) {
  const walls = p && p.buildingDesign && p.buildingDesign.canopy && p.buildingDesign.canopy.walls;
  return walls && typeof walls === 'object' ? walls : {};
}
function pcBgCanopyWalledSides(p) {
  const walls = pcBgCanopyWalls(p);
  return ['front', 'right', 'back', 'left'].filter(wall => walls[wall] === true);
}
function pcFireExitIsIndustrial(p) {
  if (!p) return false;
  if (pcBgIsCanopy(p)) return pcBgCanopyWalledSides(p).length > 0;
  return true;
}
// Walls fire exits may use: every wall, or only the walled sides of a canopy.
function pcFireExitAllowedWalls(p) { return pcBgIsCanopy(p) ? pcBgCanopyWalledSides(p) : null; }

// Existing openings block a stretch of wall (with a small clearance). Windows
// whose sill sits above a door head do not block a door below them.
function pcFireExitBlocked(wall, start, end, openings) {
  const clearance = 0.3;
  return (openings || []).some(o => {
    if (!o || o.wall !== wall) return false;
    if (o.type === 'window' && (Number(o.sillHeight) || 0) >= 2.3) return false;
    const os = Number(o.offset) || 0, oe = os + (Number(o.width) || 0);
    return start < oe + clearance && end > os - clearance;
  });
}

// Existing openings block a stretch of wall (with a small clearance). Windows
// whose sill sits above a door head do not block a door below them.
function pcFireExitBlocked(wall, start, end, openings) {
  const clearance = 0.3;
  return (openings || []).some(o => {
    if (!o || o.wall !== wall) return false;
    if (o.type === 'window' && (Number(o.sillHeight) || 0) >= 2.3) return false;
    const os = Number(o.offset) || 0, oe = os + (Number(o.width) || 0);
    return start < oe + clearance && end > os - clearance;
  });
}

function pcFireExitCandidates(W, L, openings, step, doorWidth, cornerClearance) {
  const out = [], margin = Number(cornerClearance) || 0.5;
  ['front', 'right', 'back', 'left'].forEach(wall => {
    const len = pcFireExitWallLength(wall, W, L);
    const last = len - doorWidth - margin;
    if (last < margin) return;
    const offsets = [];
    for (let o = margin; o <= last + 1e-9; o += step) offsets.push(Math.round(o * 100) / 100);
    const mid = Math.round((len - doorWidth) / 2 * 100) / 100;
    if (!offsets.some(o => Math.abs(o - mid) < 1e-6)) offsets.push(mid);
    offsets.forEach(offset => {
      if (pcFireExitBlocked(wall, offset, offset + doorWidth, openings)) return;
      const c = pcFireExitCentre(wall, offset, doorWidth, W, L);
      out.push({ wall, offset, width: doorWidth, x: c.x, y: c.y });
    });
  });
  return out;
}

// Grid over the floor in plan coordinates (x along the length, y across the width).
function pcFireExitGrid(W, L, step) {
  const pts = [], nx = Math.max(1, Math.ceil(L / step)), ny = Math.max(1, Math.ceil(W / step));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) pts.push({ x: Math.min(L, i * L / nx), y: Math.min(W, j * W / ny) });
  return pts;
}

function pcFireExitMaxDistance(points, exits) {
  let worst = 0;
  points.forEach(pt => {
    let best = Infinity;
    exits.forEach(e => { const d = Math.hypot(pt.x - e.x, pt.y - e.y); if (d < best) best = d; });
    if (best > worst) worst = best;
  });
  return worst;
}

// Grid over the floor in plan coordinates (x along the length, y across the width).
function pcFireExitGrid(W, L, step) {
  const pts = [], nx = Math.max(1, Math.ceil(L / step)), ny = Math.max(1, Math.ceil(W / step));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) pts.push({ x: Math.min(L, i * L / nx), y: Math.min(W, j * W / ny) });
  return pts;
}

function pcFireExitMaxDistance(points, exits) {
  let worst = 0;
  points.forEach(pt => {
    let best = Infinity;
    exits.forEach(e => { const d = Math.hypot(pt.x - e.x, pt.y - e.y); if (d < best) best = d; });
    if (best > worst) worst = best;
  });
  return worst;
}

// Loop position (m) of a plan point, clockwise from the top-left corner:
// D (left, y=0) -> A (front, x=L) -> B (right, y=W) -> C (back, x=0).
function pcFireExitLoopT(pt, W, L) {
  const e = 1e-6;
  if (Math.abs(pt.y) < e) return pt.x;
  if (Math.abs(pt.x - L) < e) return L + pt.y;
  if (Math.abs(pt.y - W) < e) return L + W + (L - pt.x);
  return 2 * L + W + (W - pt.y);
}

// Steel frame column positions (metres along each wall's offset axis), read from
// the Building Design grid code for this project: side walls use the bay grid
// (buildingDesignGridForLength, ~5 m bays); gables use the gable column positions
// (buildingDesignGableColumnPositions, which shifts columns round roller doors).
// Falls back to ~5 m bays when Building Design code is not loaded (node tests).
function pcFireExitDefaultColumns(W, L) {
  const cols = len => { const n = Math.max(1, Math.round(len / 5)); return Array.from({ length: n + 1 }, (_, i) => Math.round(i * len / n * 1000) / 1000); };
  return { front: cols(W), back: cols(W), left: cols(L), right: cols(L) };
}
function pcBgColumns(p) {
  const g = p && p.geometry, W = Number(g && g.width) || 0, L = Number(g && g.length) || 0;
  if (!(W > 0 && L > 0) || typeof buildingDesignGridForLength !== 'function') return pcFireExitDefaultColumns(W, L);
  const out = {};
  // The same grid the Building Design page and every drawing use (no Stage 2 wind rule), with this
  // project passed explicitly, so the posts the exits sit beside are the posts that are drawn,
  // whichever project (or none) Building Design has open.
  try {
    ['front', 'right', 'back', 'left'].forEach(wall => {
      const len = pcFireExitWallLength(wall, W, L), bay = buildingDesignGridForLength(len, p);
      const gable = wall === 'front' || wall === 'back';
      const positions = gable && typeof buildingDesignGableColumnPositions === 'function'
        ? buildingDesignGableColumnPositions({ ...g, doors: Array.isArray(g.doors) ? g.doors : [] }, wall, bay, p).map(c => Number(c.metres))
        : Array.from({ length: bay.count + 1 }, (_, i) => i * bay.spacing);
      out[wall] = positions.map(m => Math.round(m * 1000) / 1000);
    });
  } catch (e) { return pcFireExitDefaultColumns(W, L); }
  return out;
}

// Pure placement rule — the founder's "32 m rule": one fire exit every 32 m
// around the perimeter, ceil(perimeter / 32) exits on the closed wall loop, each
// SNAPPED into a bay right beside a steel column: the door leaf starts 0.4 m from
// the column centreline (0.3 m clearance + half an indicative 0.2 m column), on
// either side — never on a column line, never mid-bay. Positions must stay 1 m
// from the corner column and clear of customer openings (0.3 m clearance).
// Snapping to columns allows a small tolerance: perimeter gaps may reach 32 m
// plus PC_FIRE_EXIT_SNAP_TOLERANCE (33.5 m — half a 5 m bay plus clearance), so
// the count stays at ceil(perimeter / 32); the column-side arrangement with the
// smallest largest gap is chosen. Only if no arrangement fits within the
// tolerance is one more exit added (reported as countIncreased). Customer personnel, double and roller doors are not exits.
function pcFireExitPlace(width, length, openings, options) {
  const opts = options || {};
  const W = Number(width) || 0, L = Number(length) || 0;
  const spacing = Number(opts.spacing) || PC_FIRE_EXIT_MAX_TRAVEL;
  const doorWidth = Number(opts.doorWidth) || PC_FIRE_EXIT_DOOR_WIDTH;
  const tolerance = opts.tolerance != null ? Number(opts.tolerance) : PC_FIRE_EXIT_SNAP_TOLERANCE;
  const allowed = spacing + tolerance;
  const base = { rule: '32m', limit: spacing, tolerance, allowedGap: allowed };
  if (!(W > 0 && L > 0)) return { ...base, doors: [], maxPerimeterGap: null, feasible: false, reason: 'Building dimensions missing.' };
  const columns = opts.columns || pcFireExitDefaultColumns(W, L);
  const P = 2 * (W + L), minCount = Math.max(1, Math.ceil(P / spacing - 1e-9));
  const clearance = PC_FIRE_EXIT_COLUMN_CLEARANCE, corner = PC_FIRE_EXIT_CORNER_CLEARANCE;
  // cornerOnly: spots held at the corner limit beside a corner column (normally empty now the corner limit is 0.4 m). They are
  // never chosen by the 32 m rule itself, only offered as a Left/Right of bay move.
  const candidates = [], cornerOnly = [];
  const allowedWalls = Array.isArray(opts.allowedWalls) ? opts.allowedWalls : null;
  ['front', 'right', 'back', 'left'].forEach(wall => {
    // A canopy with open sides: never a candidate spot on an open side.
    if (allowedWalls && !allowedWalls.includes(wall)) return;
    const len = pcFireExitWallLength(wall, W, L), cols = (columns[wall] || []).slice().sort((a, b) => a - b);
    cols.forEach(c => {
      // A column inside the corner clearance (the corner column itself) cannot
      // hold a door 0.4 m from it: the door sits at the corner limit instead.
      [['after', Math.max(c + clearance, corner)], ['before', Math.min(c - clearance - doorWidth, len - corner - doorWidth)]].forEach(([side, offset]) => {
        offset = Math.round(offset * 1000) / 1000;
        if (side === 'after' && offset - c < clearance - 1e-9) return;
        if (side === 'before' && c - (offset + doorWidth) < clearance - 1e-9) return;
        if (offset < corner - 1e-9 || offset + doorWidth > len - corner + 1e-9) return;
        // Never across a column line.
        if (cols.some(k => k > offset - 1e-9 && k < offset + doorWidth + 1e-9)) return;
        if (pcFireExitBlocked(wall, offset, offset + doorWidth, openings)) return;
        const pt = pcFireExitCentre(wall, offset, doorWidth, W, L);
        const ci = cols.indexOf(c), bay = side === 'after' ? ci : ci - 1;
        const natural = side === 'after' ? c + clearance : c - clearance - doorWidth;
        const nearCorner = Math.abs(natural - offset) > 1e-9;
        // A spot held at the corner limit must stay inside its own bay, 0.4 m clear of the next column too.
        if (nearCorner && cols.some(k => k !== c && (side === 'after' ? k > c && offset + doorWidth > k - clearance + 1e-9 : k < c && offset < k + clearance - 1e-9))) return;
        (nearCorner ? cornerOnly : candidates).push({ wall, offset, width: doorWidth, x: pt.x, y: pt.y, t: pcFireExitLoopT(pt, W, L), column: c, columnSide: side, bay, baySide: side === 'after' ? 'left' : 'right' });
      });
    });
  });
  if (!candidates.length) return { ...base, doors: [], maxPerimeterGap: null, feasible: false, reason: 'No clear column-side wall space for a fire exit door.' };
  candidates.sort((a, b) => a.t - b.t);
  const n = candidates.length;
  // Unwrapped loop positions (two laps) for look-ups.
  const lap = candidates.map((c, i) => ({ i, t: c.t })).concat(candidates.map((c, i) => ({ i, t: c.t + P })));
  const sep = doorWidth + 0.5;
  // Fewest further exits needed to get from position `from` to `end` (the start
  // exit, one lap on) with every gap <= 32 m (greedy farthest jump; optimal).
  const exitsToClose = (from, end) => {
    let cur = from, c = 0;
    while (end - cur > allowed + 1e-9) {
      let next = -Infinity;
      for (const e of lap) if (e.t > cur + sep - 1e-9 && e.t <= cur + allowed + 1e-9 && e.t < end - sep + 1e-9 && e.t > next) next = e.t;
      if (next === -Infinity) return Infinity;
      cur = next; c++;
    }
    return c;
  };
  // For each start spot: every next exit is the column-side spot nearest the
  // even target that is within 32 m of the previous exit and still lets the loop
  // close within the count. Keep the most even result.
  const tryCount = count => {
    let best = null;
    for (let s = 0; s < n; s++) {
      const t0 = candidates[s].t, end = t0 + P, chosen = [s];
      let prevT = t0, ok = true;
      for (let k = 1; k < count; k++) {
        const target = t0 + k * P / count;
        let pick = null, bd = Infinity;
        for (const e of lap) {
          if (e.t <= prevT + sep - 1e-9 || e.t > prevT + allowed + 1e-9 || e.t >= end - sep) continue;
          if (exitsToClose(e.t, end) > count - 1 - k) continue;
          const d = Math.abs(e.t - target);
          if (d < bd) { bd = d; pick = e; }
        }
        if (!pick) { ok = false; break; }
        chosen.push(pick.i); prevT = pick.t;
      }
      if (!ok || end - prevT > allowed + 1e-9) continue;
      const ts = chosen.map(i => candidates[i].t).sort((a, b) => a - b);
      const gs = ts.map((t, k) => (k === ts.length - 1 ? ts[0] + P : ts[k + 1]) - t);
      const gap = Math.max(...gs), spread = gap - Math.min(...gs);
      if (!best || gap < best.gap - 1e-9 || (Math.abs(gap - best.gap) <= 1e-9 && spread < best.spread - 1e-9)) best = { chosen, gap, spread };
    }
    return best;
  };
  const wallOrder = { front: 0, right: 1, back: 2, left: 3 };
  const toDoors = list => list
    .sort((a, b) => wallOrder[a.wall] - wallOrder[b.wall] || a.offset - b.offset)
    .map((c, i) => ({ id: 'fe' + (i + 1), ref: 'FE' + (i + 1), type: 'fireExit', wall: c.wall, elevation: PC_BG_WALL_LETTER[c.wall], offset: c.offset, width: c.width, column: c.column, columnSide: c.columnSide, x: Math.round(c.x * 100) / 100, y: Math.round(c.y * 100) / 100, auto: true, ...(!c.forRoller && c.bay != null ? { bay: c.bay + 1, bayKey: pcFireExitBayKey(c.wall, c.bay), baySide: c.baySide, ...(c.bayMoveBlocked ? { bayMoveBlocked: c.bayMoveBlocked } : {}), ...(c.bayPreferred ? { bayPreferred: c.bayPreferred } : {}) } : {}), ...(c.forRoller ? { forRoller: c.forRoller, forRollerId: c.forRollerId, rollerSide: c.rollerSide, rollerAdjacent: true, ...(c.rollerSidePreferred ? { rollerSidePreferred: c.rollerSidePreferred } : {}), ...(c.sideFallback ? { sideFallback: true } : {}) } : {}) }));
  const gapsOf = list => { const ts = list.map(c => c.t).sort((a, b) => a - b); return ts.map((t, k) => (k === ts.length - 1 ? ts[0] + P : ts[k + 1]) - t); };
  // Client choice for exits NOT beside a roller door: within its current bay an
  // exit can sit on the left or right column side (viewed from outside; left =
  // lower offset). A move is only made when the target spot is a clear
  // column-side candidate, does not touch another exit, and keeps every
  // perimeter gap within the allowed 32 m limit. Otherwise the exit stays put
  // and bayMoveBlocked records a short reason for the other side.
  const applyBaySides = list => {
    const prefs = pcFireExitResolveBayChoices(columns, opts.baySides, opts.bayAnchors).sides, out = list.slice();
    const gapOk = arr => { const g = gapsOf(arr); return g.length < 2 ? true : Math.max(...g) <= allowed + 1e-9; };
    const clash = (arr, self, cand) => arr.some((o, k) => k !== self && (o.wall === cand.wall
      ? cand.offset < o.offset + o.width + 0.3 - 1e-9 && cand.offset + cand.width > o.offset - 0.3 + 1e-9
      : Math.abs(o.t - cand.t) < sep - 1e-9 || Math.abs(Math.abs(o.t - cand.t) - P) < sep - 1e-9));
    const target = (c, side) => candidates.concat(cornerOnly).find(k => k.wall === c.wall && k.bay === c.bay && k.baySide === side);
    const reasonFor = (arr, idx, side) => {
      const c = arr[idx], t = target(c, side);
      if (!t) return 'no clear space on the ' + side + ' of this bay';
      if (clash(arr, idx, t)) return 'another fire exit is there';
      const trial = arr.slice(); trial[idx] = { ...t };
      if (!gapOk(trial)) return 'it would leave more than ' + spacing + ' m between fire exits';
      return '';
    };
    const startOk = gapOk(out);
    out.forEach((c, idx) => {
      if (c.forRoller || c.bay == null) return;
      const want = prefs[pcFireExitBayKey(c.wall, c.bay)];
      if (want !== 'left' && want !== 'right') return;
      c.bayPreferred = want;
      if (c.baySide === want || !startOk) return;
      if (!reasonFor(out, idx, want)) out[idx] = { ...target(c, want), bayPreferred: want };
    });
    out.forEach((c, idx) => {
      if (c.forRoller || c.bay == null) return;
      const other = c.baySide === 'left' ? 'right' : 'left', why = reasonFor(out, idx, other);
      if (why) out[idx] = { ...c, bayMoveBlocked: { [other]: why } };
    });
    return out;
  };

  // Personnel-door option: one fire door next to each roller door first
  // (nearest clear column-side spot on the same wall), then extra exits only
  // where a perimeter gap would exceed 32 m (+ tolerance).
  if (opts.rollerAdjacent) {
    const fixed = pcFireExitRollerPicks(candidates, openings, doorWidth, opts.rollerSides);
    if (opts.rollerAdjacentOnly) {
      const doors = toDoors(fixed.slice());
      return { ...base, doors, maxPerimeterGap: null, feasible: true, perimeter: P, minimumCount: minCount, rollerAdjacentCount: fixed.length };
    }
    if (fixed.length) {
      const ft = fixed.slice().sort((a, b) => a.t - b.t);
      const extras = [];
      for (let k = 0; k < ft.length; k++) {
        const from = ft[k].t, end = k === ft.length - 1 ? ft[0].t + P : ft[k + 1].t;
        const need = exitsToClose(from, end);
        if (need === Infinity) return { ...base, doors: toDoors(fixed.slice()), maxPerimeterGap: null, feasible: false, reason: 'Column-side wall space does not allow a fire exit at least every 32 m (plus snap tolerance).' };
        let prevT = from;
        for (let j = 1; j <= need; j++) {
          const target = from + j * (end - from) / (need + 1);
          let pick = null, bd = Infinity;
          for (const e of lap) {
            if (e.t <= prevT + sep - 1e-9 || e.t > prevT + allowed + 1e-9 || e.t >= end - sep) continue;
            if (exitsToClose(e.t, end) > need - j) continue;
            const d = Math.abs(e.t - target);
            if (d < bd) { bd = d; pick = e; }
          }
          if (!pick) break;
          extras.push(candidates[pick.i]); prevT = pick.t;
        }
      }
      const all = applyBaySides(fixed.concat(extras)), gap = Math.max(...gapsOf(all));
      return { ...base, doors: toDoors(all), maxPerimeterGap: Math.round(gap * 10) / 10, feasible: gap <= allowed + 1e-9, perimeter: P, minimumCount: minCount, rollerAdjacentCount: fixed.length, additionalCount: extras.length };
    }
  }

  let count = minCount, best = null;
  for (; count <= minCount + 6 && !best; count++) best = tryCount(count);
  if (!best && allowedWalls && allowedWalls.length && allowedWalls.length < 4) {
    // Partly walled canopy: the 32 m loop cannot close over an open side, so each walled side gets one
    // fire exit per 32 m of its own length (at least one), on the column-side spots nearest even spacing.
    const picks = [];
    allowedWalls.forEach(wall => {
      const len = pcFireExitWallLength(wall, W, L), need = Math.max(1, Math.ceil(len / spacing - 1e-9));
      for (let k = 0; k < need; k++) {
        const target = (k + 0.5) * len / need;
        let pick = null, bd = Infinity;
        candidates.forEach(c => {
          if (c.wall !== wall || picks.includes(c) || picks.some(q => q.wall === c.wall && c.offset < q.offset + q.width + 0.3 && c.offset + c.width > q.offset - 0.3)) return;
          const d = Math.abs(c.offset + c.width / 2 - target);
          if (d < bd) { bd = d; pick = c; }
        });
        if (pick) picks.push({ ...pick, bayMoveBlocked: { left: 'this canopy has open sides', right: 'this canopy has open sides' } });
      }
    });
    if (picks.length) return { ...base, doors: toDoors(picks), maxPerimeterGap: null, feasible: true, perimeter: P, minimumCount: picks.length, partialWalls: true };
  }
  if (!best) return { ...base, doors: [], maxPerimeterGap: null, feasible: false, reason: 'Column-side wall space does not allow a fire exit at least every 32 m (plus snap tolerance).' };
  const used = best.chosen.length;
  const chosenList = applyBaySides(best.chosen.map(i => candidates[i]));
  const doors = toDoors(chosenList);
  return { ...base, doors, maxPerimeterGap: Math.round(Math.max(...gapsOf(chosenList)) * 10) / 10, feasible: true, perimeter: P, minimumCount: minCount, countIncreased: used > minCount, ...(opts.rollerAdjacent ? { rollerAdjacentCount: 0, additionalCount: doors.length } : {}) };
}

// For each roller door, the clear column-side spot on the same wall nearest the
// roller (edge to edge), not overlapping another pick.
function pcFireExitRollerPicks(candidates, openings, doorWidth, sides) {
  // sides: optional client preference per roller door, { [rollerId]: 'left'|'right' }
  // ('left' = lower offset, i.e. left of the roller viewed from outside). Without
  // a preference, the nearest side wins. If the preferred side has no clear
  // column-side spot, the other side is used (sideFallback: true).
  const picks = [], prefs = sides || {};
  (Array.isArray(openings) ? openings : []).filter(o => o && o.type === 'roller').forEach((r, index) => {
    const a = Number(r.offset) || 0, b = a + (Number(r.width) || 0);
    const rollerId = String(r.id || r.ref || 'R' + (index + 1));
    const nearest = side => {
      let best = null, bd = Infinity;
      candidates.forEach(c => {
        if (c.wall !== r.wall) return;
        if (picks.some(q => q.wall === c.wall && c.offset < q.offset + q.width + 0.3 && c.offset + c.width > q.offset - 0.3)) return;
        const after = c.offset >= b, before = c.offset + c.width <= a;
        if (!after && !before) return;
        if (side === 'left' && !before) return;
        if (side === 'right' && !after) return;
        const d = after ? c.offset - b : a - (c.offset + c.width);
        if (d < bd - 1e-9) { bd = d; best = c; }
      });
      return best;
    };
    const preferred = prefs[rollerId] === 'left' || prefs[rollerId] === 'right' ? prefs[rollerId] : null;
    let best = preferred ? nearest(preferred) : nearest(null), fallback = false;
    if (!best && preferred) { best = nearest(preferred === 'left' ? 'right' : 'left'); fallback = Boolean(best); }
    if (best) picks.push({ ...best, forRoller: String(r.ref || 'R' + (index + 1)), forRollerId: rollerId, rollerSide: best.offset + best.width <= a ? 'left' : 'right', ...(preferred ? { rollerSidePreferred: preferred } : {}), ...(fallback ? { sideFallback: true } : {}) });
  });
  return picks;
}

// ---- 1) Distance to boundary ----
function pcFireExitLocal(point, origin) {
  const mLat = 111320, mLng = Math.max(1, 111320 * Math.cos(origin.lat * Math.PI / 180));
  return { x: (Number(point.lng) - origin.lng) * mLng, y: (Number(point.lat) - origin.lat) * mLat };
}
function pcFireExitSegDist(p1, p2, q1, q2) {
  const pt = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy; let t = len ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)); };
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = cross(p1, p2, q1), d2 = cross(p1, p2, q2), d3 = cross(q1, q2, p1), d4 = cross(q1, q2, p2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(pt(p1, q1, q2), pt(p2, q1, q2), pt(q1, p1, p2), pt(q2, p1, p2));
}
function pcFireExitSegDist(p1, p2, q1, q2) {
  const pt = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy; let t = len ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)); };
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = cross(p1, p2, q1), d2 = cross(p1, p2, q2), d3 = cross(q1, q2, p1), d4 = cross(q1, q2, p2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(pt(p1, q1, q2), pt(p2, q1, q2), pt(q1, p1, p2), pt(q2, p1, p2));
}
function pcFireExitFootprintCorners(fp) {
  if (Array.isArray(fp.corners) && fp.corners.length === 4) return fp.corners.map(c => ({ lat: Number(c.lat), lng: Number(c.lng) }));
  if (!fp.center) return null;
  const lat = Number(fp.center.lat), lng = Number(fp.center.lng), mLat = 111320, mLng = Math.max(1, 111320 * Math.cos(lat * Math.PI / 180));
  const hw = (Number(fp.width) || 0) / 2, hl = (Number(fp.length) || 0) / 2, th = (Number(fp.angle) || 0) * Math.PI / 180;
  return [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([x, y]) => { const xr = x * Math.cos(th) - y * Math.sin(th), yr = x * Math.sin(th) + y * Math.cos(th); return { lat: lat + yr / mLat, lng: lng + xr / mLng }; });
}
// True when a marked boundary line lies on the side a wall faces: the line crosses the strip
// running straight out from that wall (as wide as the wall). A side with no such line is
// "unmarked" and its distance is unknown (need info), never assumed far enough.
function pcBgWallHasBoundary(a, b, centroid, lines) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (!len) return false;
  const ux = dx / len, uy = dy / len;
  let nx = -uy, ny = ux;
  if (nx * ((a.x + b.x) / 2 - centroid.x) + ny * ((a.y + b.y) / 2 - centroid.y) < 0) { nx = -nx; ny = -ny; }
  const toWall = q => ({ l: (q.x - a.x) * ux + (q.y - a.y) * uy, t: (q.x - a.x) * nx + (q.y - a.y) * ny });
  return lines.some(line => {
    for (let i = 0; i < line.length - 1; i++) {
      const p1 = toWall(line[i]), p2 = toWall(line[i + 1]);
      let t0 = 0, t1 = 1;
      const clip = (p, q) => { // keep the part where p + t*q >= 0
        if (q === 0) return p >= 0;
        const r = -p / q;
        if (q > 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
        return true;
      };
      const dl = p2.l - p1.l, dt = p2.t - p1.t;
      if (clip(p1.l, dl) && clip(len - p1.l, -dl) && clip(p1.t, dt) && t0 <= t1) return true;
    }
    return false;
  });
}
// Boundary lines with one closed outline treated as covering every side. A single drawn line of three or more points that
// goes round the building (the building centre is inside it when closed) gets its closing side added if it was not already
// closed, so the last side is never reported as "not marked". Other lines stay exactly as drawn.
function pcBgPointInRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (((a.y > pt.y) !== (b.y > pt.y)) && (pt.x < (b.x - a.x) * (pt.y - a.y) / ((b.y - a.y) || 1e-12) + a.x)) inside = !inside;
  }
  return inside;
}
function pcBgBoundaryLinesClosed(lines, origin, centre) {
  return lines.map(line => {
    if (line.length < 3) return line;
    const first = line[0], last = line[line.length - 1];
    if (Number(first.lat) === Number(last.lat) && Number(first.lng) === Number(last.lng)) return line;
    const ring = line.map(pt => pcFireExitLocal(pt, origin));
    return pcBgPointInRing(centre, ring) ? line.concat([first]) : line;
  });
}
// Per-wall minimum distance (m) to the nearest user-drawn boundary line, keyed by
// elevation letter (A front, B right, C back, D left — footprint corner order
// used by Site Layout and the Building Design site reference). Returns null when
// boundaries were skipped, not yet confirmed, or no lines exist. A wall with no
// marked boundary on the side it faces is null (unmarked = need info).
function pcBgBoundaryDistances(p) {
  // Each wall is measured to the boundary on its outward side (the same measure as the facing distances below), so a
  // boundary that runs past a corner is never counted as "nearest" to the next wall.
  return pcBgFacingBoundaryDistances(p);
}

// Building Regulations (ADB Vol 2 13.5, Diagram 13.2): each wall is measured only to the
// boundary it FACES. Uses the same faces test as pcBgBoundaryDistances (pcBgWallHasBoundary),
// applied to each boundary segment on its own, plus the 80 degree rule: a segment at more than
// 80 degrees to the wall does not count. The distance is measured at right angles from the wall
// to the part of each facing segment that lies straight out from the wall, so a line passing a
// corner is not measured diagonally to that corner. A side with no facing segment is null
// (need info), never "far enough". Returns null when boundaries are not confirmed or none exist.
function pcBgFacingBoundaryDistances(p) {
  const facts = (p && p.facts) || {}, fp = facts.buildingFootprint || {};
  if (facts.siteBoundaryStatus !== 'confirmed') return null;
  const lines = (Array.isArray(facts.relevantBoundaries) ? facts.relevantBoundaries : []).filter(line => Array.isArray(line) && line.length >= 2);
  const corners = pcFireExitFootprintCorners(fp);
  if (!lines.length || !corners) return null;
  const origin = { lat: corners.reduce((t, c) => t + c.lat, 0) / 4, lng: corners.reduce((t, c) => t + c.lng, 0) / 4 };
  const local = corners.map(c => pcFireExitLocal(c, origin));
  const walls = [['A', local[0], local[1]], ['B', local[1], local[2]], ['C', local[2], local[3]], ['D', local[3], local[0]]];
  const segs = [];
  pcBgBoundaryLinesClosed(lines, origin, { x: 0, y: 0 }).forEach(line => { for (let i = 0; i < line.length - 1; i++) segs.push([pcFireExitLocal(line[i], origin), pcFireExitLocal(line[i + 1], origin)]); });
  const maxAngle = 80 * Math.PI / 180;
  const out = {};
  walls.forEach(([letter, a, b]) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (!len) { out[letter] = null; return; }
    const ux = dx / len, uy = dy / len;
    let nx = -uy, ny = ux;
    if (nx * (a.x + b.x) / 2 + ny * (a.y + b.y) / 2 < 0) { nx = -nx; ny = -ny; } // outward (centroid at 0,0)
    let min = Infinity;
    segs.forEach(([q1, q2]) => {
      const sx = q2.x - q1.x, sy = q2.y - q1.y, sl = Math.hypot(sx, sy);
      if (!sl) return;
      const angle = Math.acos(Math.min(1, Math.abs(sx * ux + sy * uy) / sl)); // 0 = parallel
      if (angle > maxAngle + 1e-9) return;
      if (!pcBgWallHasBoundary(a, b, { x: 0, y: 0 }, [[q1, q2]])) return;
      // Clip the segment to the strip straight out from the wall (0 <= l <= len, t >= 0) and take the smallest t.
      const P1 = { l: (q1.x - a.x) * ux + (q1.y - a.y) * uy, t: (q1.x - a.x) * nx + (q1.y - a.y) * ny };
      const P2 = { l: (q2.x - a.x) * ux + (q2.y - a.y) * uy, t: (q2.x - a.x) * nx + (q2.y - a.y) * ny };
      let t0 = 0, t1 = 1;
      const clip = (pv, qv) => { if (qv === 0) return pv >= 0; const r = -pv / qv; if (qv > 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
      const dl = P2.l - P1.l, dt = P2.t - P1.t;
      if (!(clip(P1.l, dl) && clip(len - P1.l, -dl) && clip(P1.t, dt) && t0 <= t1)) return;
      const d = Math.min(P1.t + dt * t0, P1.t + dt * t1);
      if (d < min) min = d;
    });
    out[letter] = Number.isFinite(min) ? Math.round(Math.max(0, min) * 100) / 100 : null;
  });
  return out;
}

// ---- Fingerprint: building, openings and site the checks were run against ----
function pcFireExitHash(text) { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function pcBgSourceFingerprint(p) {
  const g = p.geometry || {}, facts = p.facts || {}, fp = facts.buildingFootprint || {};
  const doors = (Array.isArray(g.doors) ? g.doors : []).map(d => [d.type, d.subtype || '', d.wall, Number(d.offset) || 0, Number(d.width) || 0, Number(d.height) || 0, Number(d.sillHeight) || 0]);
  return pcFireExitHash(JSON.stringify([
    PC_BG_CHECKS_VERSION, Number(g.width) || 0, Number(g.length) || 0, Number(g.eaveHeight) || 0, doors,
    (p.buildingDesign && p.buildingDesign.sourceFingerprint) || '', (p.buildingDesign && p.buildingDesign.confirmedAt) || '',
    fp.center || null, fp.corners || null, Number(fp.angle) || 0, facts.siteBoundaryStatus || '', facts.relevantBoundaries || null,
    facts.buildingUse || facts.use || '', facts.buildingType || '', facts.personnelDoorsAsFireExits === true, pcFireExitRollerSides(p), pcFireExitBaySides(p), pcFireExitBayAnchors(p),
    !!(p.buildingDesign && p.buildingDesign.fullDesignConfirmed),
    facts.structure || '', facts.structureKind || '',
    ...(pcBgIsCanopy(p) ? ['canopy', pcBgCanopyWalledSides(p)] : [])
  ]));
}

// Locked full-design snapshots saved before 29 Dec 2026 hold end-bay fire exits 1 m from the corner column
// (offset 1 on the first column, len-2 on the last). Move ONLY those to the 0.4 m position (same ref, wall,
// order and bay) when the new spot is clear of client openings and other exits; everything else is untouched.
// Position-based, so repeat runs change nothing. Covers fullDesignFireExits and fullDesignBeforeEdit.
function pcFireExitMigrateList(list, p) {
  if (!Array.isArray(list) || !list.length) return false;
  const g = p.geometry || {}, W = Number(g.width) || 0, L = Number(g.length) || 0;
  if (!(W > 0 && L > 0)) return false;
  const openings = Array.isArray(g.doors) ? g.doors : [], eps = 1e-6, P = 2 * (W + L);
  let changed = false;
  list.forEach((d, i) => {
    if (!d || d.type !== 'fireExit' || !PC_BG_WALL_LETTER[d.wall]) return;
    const len = pcFireExitWallLength(d.wall, W, L), w = Number(d.width) || PC_FIRE_EXIT_DOOR_WIDTH, off = Number(d.offset), col = Number(d.column);
    if (!Number.isFinite(off) || !Number.isFinite(col)) return;
    let target = null;
    if (d.columnSide === 'after' && Math.abs(col) < eps && Math.abs(off - 1) < 1e-3) target = col + PC_FIRE_EXIT_COLUMN_CLEARANCE;
    else if (d.columnSide === 'before' && Math.abs(col - len) < eps && Math.abs(off - (len - 1 - w)) < 1e-3) target = len - PC_FIRE_EXIT_COLUMN_CLEARANCE - w;
    if (target == null) return;
    target = Math.round(target * 1000) / 1000;
    if (pcFireExitBlocked(d.wall, target, target + w, openings)) return;
    const pt = pcFireExitCentre(d.wall, target, w, W, L), t = pcFireExitLoopT(pt, W, L);
    const clash = list.some((o, k) => {
      if (k === i || !o || !o.wall) return false;
      const ow = Number(o.width) || w, oo = Number(o.offset) || 0;
      if (o.wall === d.wall) return target < oo + ow + 0.3 - 1e-9 && target + w > oo - 0.3 + 1e-9;
      const gap = Math.abs(pcFireExitLoopT(pcFireExitCentre(o.wall, oo, ow, W, L), W, L) - t);
      return Math.min(gap, P - gap) < w + 0.5 - 1e-9;
    });
    if (clash) return;
    d.offset = target; d.x = Math.round(pt.x * 100) / 100; d.y = Math.round(pt.y * 100) / 100;
    changed = true;
  });
  return changed;
}
function pcFireExitMigrateLockedSnapshots(p) {
  const bd = p && p.buildingDesign;
  if (!bd) return false;
  const a = pcFireExitMigrateList(bd.fullDesignFireExits, p);
  const b = bd.fullDesignBeforeEdit ? pcFireExitMigrateList(bd.fullDesignBeforeEdit.fireExits, p) : false;
  return a || b;
}

// Full design confirmed: the fire exits saved with it are reused as they are, so a later
// recalculation (new fingerprint, reload, Stage 2) cannot move them. null = not locked.
function pcFireExitFullDesignDoors(p) {
  const bd = p && p.buildingDesign;
  pcFireExitMigrateLockedSnapshots(p);
  if (!bd || bd.fullDesignConfirmed !== true || bd.editing || !Array.isArray(bd.fullDesignFireExits) || !bd.fullDesignFireExits.length) return null;
  return JSON.parse(JSON.stringify(bd.fullDesignFireExits));
}

function pcFireExitDesignConfirmed(p) {
  const bd = p && p.buildingDesign;
  if (!bd || bd.status !== 'confirmed' || !p.geometry || !(Number(p.geometry.width) > 0)) return false;
  // Edit Building Design clicked: unlocked for editing, so no fire exits anywhere.
  if (bd.editing) return false;
  if (typeof buildingDesignSourceGeometry === 'function' && typeof buildingDesignFingerprint === 'function') {
    try {
      const source = buildingDesignSourceGeometry(p);
      if (source.dimensionsChanged) return false;
      if (bd.sourceFingerprint && bd.sourceFingerprint !== buildingDesignFingerprint(p, source.geometry)) return false;
    } catch (e) { return false; }
  }
  return true;
}

// ---- 3) Other flags ----
function pcBgOtherFlags(p) {
  const g = p.geometry || {}, W = Number(g.width) || 0, L = Number(g.length) || 0, flags = [];
  if (W > PC_BG_LARGE_BUILDING_M || L > PC_BG_LARGE_BUILDING_M) flags.push({ kind: 'large-building', level: 'amber', text: PC_BG_ADDITIONAL_EXITS_NOTE + ' The building is ' + W + ' m wide × ' + L + ' m long (over ' + PC_BG_LARGE_BUILDING_M + ' m).' });
  const doors = (Array.isArray(g.doors) ? g.doors : []).filter(d => d && d.type !== 'window');
  ['front', 'right', 'back', 'left'].forEach(wall => {
    const len = pcFireExitWallLength(wall, W, L);
    if (len > PC_BG_LONG_WALL_M && !doors.some(d => d.wall === wall)) flags.push({ kind: 'long-wall', level: 'amber', wall, elevation: PC_BG_WALL_LETTER[wall], text: PC_FIRE_EXIT_WALL_LABEL[wall] + ' is a ' + len + ' m wall with no customer doors — possible travel-distance issue.' });
  });
  return flags;
}

// Delete auto-placed fire exits / checks (any building edit, unlock or draft save).
function pcFireExitClear(p) {
  let changed = false;
  const bg = p && p.backgroundChecks;
  if (bg) {
    // Keep only the building-regs results, with fire exits deleted and marked
    // stale until the calculation re-runs (pcBuildingRegsRun).
    const regs = bg.buildingRegs;
    // Nothing to delete when only unconfirmed building-regs results are stored.
    const alreadyStale = regs && !regs.fireExits && Object.keys(bg).length === 1;
    if (!alreadyStale) {
      if (regs) p.backgroundChecks = { buildingRegs: { ...regs, fireExits: null, stale: true, staleSince: new Date().toISOString() } };
      else delete p.backgroundChecks;
      changed = true;
    }
  }
  if (p && p.buildingDesign && p.buildingDesign.autoFireExits) { delete p.buildingDesign.autoFireExits; changed = true; }
  return changed;
}

// Run all background checks after Building Design is confirmed.
function pcFireExitRefresh(p) {
  if (!p) return null;
  pcFireExitMigrateLockedSnapshots(p);
  if (!pcFireExitDesignConfirmed(p)) { pcFireExitClear(p); return null; }
  const g = p.geometry, industrial = pcFireExitIsIndustrial(p);
  let fireExits = null;
  if (industrial) {
    const rollerAdjacent = pcFireExitPersonnelOption(p);
    const placement = pcFireExitPlace(g.width, g.length, g.doors || [], { columns: pcBgColumns(p), rollerAdjacent, rollerSides: pcFireExitRollerSides(p), baySides: pcFireExitBaySides(p), bayAnchors: pcFireExitBayAnchors(p), allowedWalls: pcFireExitAllowedWalls(p) });
    fireExits = {
      rule: '32 m rule: one fire exit every 32 m around the perimeter',
      limit: placement.limit || PC_FIRE_EXIT_MAX_TRAVEL, maxPerimeterGap: placement.maxPerimeterGap,
      feasible: placement.feasible, reason: placement.reason || null,
      doors: pcFireExitFullDesignDoors(p) || placement.doors, note: PC_FIRE_EXIT_NOTE,
      personnelDoorsAsFireExits: rollerAdjacent, rollerAdjacentCount: placement.rollerAdjacentCount || 0
    };
  }
  // A design confirmed before 1 Jan 2027 may have locked an empty fire-exit snapshot
  // because its use was not industrial. Fill that empty snapshot; keep existing locked positions.
  const bd = p.buildingDesign;
  if (industrial && fireExits && fireExits.doors.length && bd && bd.fullDesignConfirmed === true && !bd.editing &&
      (!Array.isArray(bd.fullDesignFireExits) || !bd.fullDesignFireExits.length)) {
    bd.fullDesignFireExits = JSON.parse(JSON.stringify(fireExits.doors));
  }
  const keepRegsChecker = p.backgroundChecks && p.backgroundChecks.regsChecker;
  p.backgroundChecks = {
    version: PC_BG_CHECKS_VERSION,
    sourceFingerprint: pcBgSourceFingerprint(p),
    generatedAt: new Date().toISOString(),
    industrial,
    boundaryDistances: pcBgBoundaryDistances(p),
    fireExits,
    otherFlags: pcBgOtherFlags(p),
    rackingNote: PC_BG_RACKING_NOTE
  };
  p.backgroundChecks.buildingRegs = pcBuildingRegsCompute(p, fireExits);
  if (keepRegsChecker) p.backgroundChecks.regsChecker = keepRegsChecker;
  if (p.buildingDesign) delete p.buildingDesign.autoFireExits;
  return p.backgroundChecks;
}

// Summary entry point: valid stored checks, rerun when stale, none when unconfirmed.
function pcBackgroundChecksFor(p) {
  if (!p) return null;
  pcFireExitMigrateLockedSnapshots(p);
  if (!pcFireExitDesignConfirmed(p)) { pcFireExitClear(p); return null; }
  const stored = p.backgroundChecks;
  const eligible = pcFireExitIsIndustrial(p);
  if (stored && stored.version === PC_BG_CHECKS_VERSION && stored.sourceFingerprint === pcBgSourceFingerprint(p)) {
    // Never trust stored checks that disagree with the rule for every enclosed building.
    const bd = p.buildingDesign;
    const missingLocked = eligible && stored.fireExits && Array.isArray(stored.fireExits.doors) && stored.fireExits.doors.length &&
      bd && bd.fullDesignConfirmed === true && !bd.editing &&
      (!Array.isArray(bd.fullDesignFireExits) || !bd.fullDesignFireExits.length);
    const matches = eligible
      ? stored.industrial === true && stored.fireExits && Array.isArray(stored.fireExits.doors) && !missingLocked
      : stored.industrial === false && !stored.fireExits;
    if (matches) return stored;
  }
  return pcFireExitRefresh(p);
}

// ---- Building-regs calculation (runs after every relevant input) ----
// Re-run from each save/confirm point for building position, building size,
// boundary lines and openings (Site Layout confirm, Map 1/2 saves, project
// size edits, Building Design save/confirm). Stored at
// project.backgroundChecks.buildingRegs = {
//   version, computedAt, inputsFingerprint, stale, designConfirmed,
//   boundaryDistances {A,B,C,D} | null, boundaryContact {A:'corner'|'wall'|null,…},
//   travel { spacing, perimeter, maxRun, flags[] },
//   fireExits (confirmed design only) | null,
// }
var PC_BG_REGS_VERSION = 'bregs-20261126';
function pcBuildingRegsDims(p) {
  const g = (p && p.geometry) || {}, f = (p && p.facts) || {};
  return { W: Number(g.width) || Number(f.width) || 0, L: Number(g.length) || Number(f.length) || 0, doors: Array.isArray(g.doors) ? g.doors.filter(Boolean) : [] };
}
function pcBuildingRegsFingerprint(p) {
  const f = (p && p.facts) || {}, fp = f.buildingFootprint || {}, d = pcBuildingRegsDims(p);
  return pcFireExitHash(JSON.stringify([PC_BG_REGS_VERSION, d.W, d.L,
    d.doors.map(o => [o.type, o.subtype || '', o.wall, Number(o.offset) || 0, Number(o.width) || 0, Number(o.sillHeight) || 0]),
    fp.center || null, fp.corners || null, Number(fp.angle) || 0, f.buildingPositionStatus || '',
    f.siteBoundaryStatus || '', f.relevantBoundaries || null, f.buildingUse || f.use || '', f.buildingType || '',
    f.personnelDoorsAsFireExits === true, pcFireExitDesignConfirmed(p)]));
}
// Footprint corners in local metres, A = c0→c1, B = c1→c2, C = c2→c3, D = c3→c0
// (the same lettering as the Building Design site reference). Offsets on each
// elevation run from its first corner (left-hand corner viewed from outside).
function pcBuildingRegsSite(p) {
  const f = (p && p.facts) || {};
  if (f.siteBoundaryStatus !== 'confirmed') return null;
  const lines = (Array.isArray(f.relevantBoundaries) ? f.relevantBoundaries : []).filter(l => Array.isArray(l) && l.length >= 2);
  const corners = pcFireExitFootprintCorners(f.buildingFootprint || {});
  if (!lines.length || !corners) return null;
  const origin = { lat: corners.reduce((t, c) => t + c.lat, 0) / 4, lng: corners.reduce((t, c) => t + c.lng, 0) / 4 };
  const local = corners.map(c => pcFireExitLocal(c, origin));
  const segs = [];
  pcBgBoundaryLinesClosed(lines, origin, { x: 0, y: 0 }).forEach(l => { for (let i = 0; i < l.length - 1; i++) segs.push([pcFireExitLocal(l[i], origin), pcFireExitLocal(l[i + 1], origin)]); });
  const dist = (a, b) => segs.reduce((m, q) => Math.min(m, pcFireExitSegDist(a, b, q[0], q[1])), Infinity);
  const wall = { A: [local[0], local[1]], B: [local[1], local[2]], C: [local[2], local[3]], D: [local[3], local[0]] };
  const along = (letter, m) => { const [a, b] = wall[letter], len = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = Math.max(0, Math.min(1, m / len)); return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; };
  return { wall, dist, along };
}
function pcBuildingRegsBoundary(site) {
  if (!site) return { distances: null, contact: null };
  const distances = {}, contact = {};
  Object.keys(site.wall).forEach(k => {
    const [a, b] = site.wall[k], d = site.dist(a, b), len = Math.hypot(b.x - a.x, b.y - a.y);
    distances[k] = Number.isFinite(d) ? Math.round(d * 100) / 100 : null;
    // Where the nearest point is: a building corner (shared with the next wall) or along the wall.
    let at = null;
    if (Number.isFinite(d) && len > 1.2) {
      const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
      const inner = site.dist({ x: a.x + ux * 0.5, y: a.y + uy * 0.5 }, { x: b.x - ux * 0.5, y: b.y - uy * 0.5 });
      at = inner > d + 0.05 ? 'corner' : 'wall';
    }
    contact[k] = at;
  });
  return { distances, contact };
}
// Perimeter runs longer than 32 m with no exit or customer door.
function pcBuildingRegsTravel(W, L, doors, fireExits) {
  const P = 2 * (W + L), spacing = PC_FIRE_EXIT_MAX_TRAVEL;
  const ranges = [['D', 0, L], ['A', L, L + W], ['B', L + W, 2 * L + W], ['C', 2 * L + W, P]];
  const pts = doors.filter(d => d.type !== 'window' && d.wall).map((d, i) => ({ ref: String(d.ref || (d.type === 'roller' ? 'R' : d.subtype === 'double' ? 'D' : 'P') + (i + 1)), elevation: PC_BG_WALL_LETTER[d.wall], t: pcFireExitLoopT(pcFireExitCentre(d.wall, Number(d.offset) || 0, Number(d.width) || 0, W, L), W, L) }));
  (fireExits || []).forEach(d => pts.push({ ref: d.ref, elevation: PC_BG_WALL_LETTER[d.wall], t: pcFireExitLoopT(pcFireExitCentre(d.wall, d.offset, d.width, W, L), W, L), fire: true }));
  pts.sort((a, b) => a.t - b.t);
  const covered = (t1, t2) => ranges.filter(([, a, b]) => { const s = t1 % P, e = s + (t2 - t1); return (b > s && a < e) || (b + P > s && a + P < e); }).map(r => r[0]);
  const flags = [];
  let maxRun = pts.length ? 0 : P;
  if (!pts.length && P > 0) flags.push({ kind: 'travel', level: 'amber', length: Math.round(P * 10) / 10, elevations: ['A', 'B', 'C', 'D'], text: 'No exits or customer doors: the whole ' + Math.round(P) + ' m perimeter is over 32 m from an exit — possible travel-distance issue.' });
  pts.forEach((pt, k) => {
    const next = k === pts.length - 1 ? pts[0] : pts[k + 1], run = (k === pts.length - 1 ? next.t + P : next.t) - pt.t;
    if (pts.length === 1 && k === 0) { maxRun = P; } else maxRun = Math.max(maxRun, run);
    const length = pts.length === 1 ? P : run;
    if (length > spacing + 1e-6) flags.push({ kind: 'travel', level: 'amber', length: Math.round(length * 10) / 10, from: pt.ref, to: next.ref, elevations: covered(pt.t, pt.t + length), text: (pts.length === 1 ? 'Only one exit or customer door (' + pt.ref + ', Elevation ' + pt.elevation + '): the perimeter run back round to it is ' + (Math.round(length * 10) / 10) + ' m' : 'Perimeter run of ' + (Math.round(length * 10) / 10) + ' m with no exit or customer door between ' + pt.ref + ' (Elevation ' + pt.elevation + ') and ' + next.ref + ' (Elevation ' + next.elevation + ')') + ' — over 32 m.' });
  });
  return { spacing, perimeter: P, maxRun: Math.round(maxRun * 10) / 10, countsFireExits: Boolean(fireExits && fireExits.length), flags };
}
function pcBuildingRegsCompute(p, fireExits) {
  const { W, L, doors } = pcBuildingRegsDims(p), site = pcBuildingRegsSite(p), b = pcBuildingRegsBoundary(site);
  // Distances are to the boundary on each wall's outward side; 'contact' still says where the nearest point lies.
  if (site) b.distances = pcBgFacingBoundaryDistances(p);
  const fe = fireExits && fireExits.doors ? fireExits.doors : null;
  return {
    version: PC_BG_REGS_VERSION,
    computedAt: new Date().toISOString(),
    inputsFingerprint: pcBuildingRegsFingerprint(p),
    stale: false,
    designConfirmed: pcFireExitDesignConfirmed(p),
    boundaryDistances: b.distances,
    boundaryContact: b.contact,
    // Per wall, to the boundary that wall faces (null = no facing boundary marked). Read by the regs checker.
    facingBoundaryDistances: pcBgFacingBoundaryDistances(p),
    travel: W > 0 && L > 0 ? pcBuildingRegsTravel(W, L, doors, null) : null,
    fireExits: fe ? { count: fe.length, maxPerimeterGap: fireExits.maxPerimeterGap, doors: fe, personnelDoorsAsFireExits: Boolean(fireExits.personnelDoorsAsFireExits) } : null
  };
}
// Entry point for the save/confirm hooks. Confirmed design: full refresh (fire
// exits + Stage 2 flags + buildingRegs). Otherwise only buildingRegs, no exits.
function pcBuildingRegsRun(p) {
  if (!p) return null;
  if (pcFireExitDesignConfirmed(p)) return pcFireExitRefresh(p).buildingRegs;
  const regs = pcBuildingRegsCompute(p, null);
  regs.designConfirmed = false;
  // Keep the saved regs-checker results (the caller re-runs them); only the building-regs block is replaced.
  const keepRegsChecker = p.backgroundChecks && p.backgroundChecks.regsChecker;
  p.backgroundChecks = { buildingRegs: regs };
  if (keepRegsChecker) p.backgroundChecks.regsChecker = keepRegsChecker;
  return regs;
}

// ---- Drawing: simple fire-exit door symbol (door leaf, outward swing arc, FE tag) ----
// ox/oy = plan origin in px, s = px per metre. minWidth keeps tiny doors legible.
function pcFireExitSymbol(door, ox, oy, s, W, L, opts) {
  const o = opts || {}, green = '#0a7a35';
  const g = pcFireExitSegment(door.wall, door.offset, door.width, W, L);
  const realW = door.width * s, dw = Math.max(realW, o.minWidth || 0), grow = (dw - realW) / 2 / s;
  const ux = (g.x2 - g.x1) / door.width, uy = (g.y2 - g.y1) / door.width;
  const ax = ox + (g.x1 - ux * grow) * s, ay = oy + (g.y1 - uy * grow) * s;
  const bx = ox + (g.x2 + ux * grow) * s, by = oy + (g.y2 + uy * grow) * s;
  const ex = ax + g.nx * dw, ey = ay + g.ny * dw;
  // Sweep so the arc bulges outward from the hinge (a) between leaf end (e) and jamb (b).
  const sweep = (ux * g.ny - uy * g.nx) > 0 ? 1 : 0;
  const size = o.tag || 7, font = o.font || 6;
  const tx = (ax + bx) / 2 + g.nx * (dw + size * (g.nx ? 1.8 : 1.2)), ty = (ay + by) / 2 + g.ny * (dw + size * 1.2);
  const f = v => v.toFixed(1);
  return `<g class="pc-fire-exit" data-fire-exit="${pcEscXml(door.ref)}">` +
    `<line x1="${f(ax)}" y1="${f(ay)}" x2="${f(bx)}" y2="${f(by)}" stroke="#ffffff" stroke-width="3"/>` +
    `<line x1="${f(ax)}" y1="${f(ay)}" x2="${f(ex)}" y2="${f(ey)}" stroke="${green}" stroke-width="1.6"/>` +
    `<path d="M${f(ex)},${f(ey)} A${f(dw)},${f(dw)} 0 0 ${sweep} ${f(bx)},${f(by)}" fill="none" stroke="${green}" stroke-width=".9" stroke-dasharray="2,1.5"/>` +
    `<rect x="${f(tx - size * 1.1)}" y="${f(ty - size * .6)}" width="${f(size * 2.2)}" height="${f(size * 1.2)}" rx="1.5" fill="${green}"/>` +
    `<text x="${f(tx)}" y="${f(ty + font * .36)}" font-size="${font}" font-weight="800" text-anchor="middle" fill="#ffffff">${pcEscXml(door.ref)}</text></g>`;
}

// Dedicated plan for the quotation design summary, in the Building Design plan
// orientation (length left-right, Elevation A on the right) and drawn to scale.
function pcFireExitPlanSVG(p, fire) {
  const g = p.geometry || {}, W = Number(g.width) || 0, L = Number(g.length) || 0;
  if (!(W > 0 && L > 0) || !fire) return '';
  const vw = 760, vh = 440, padX = 90, top = 70, bottom = 60;
  const s = Math.min((vw - 2 * padX) / L, (vh - top - bottom) / W);
  const pw = L * s, ph = W * s, ox = (vw - pw) / 2, oy = top + (vh - top - bottom - ph) / 2;
  const f = v => v.toFixed(1);
  const clipId = 'pcFireClip' + pcFireExitHash(String(p.id || 'x'));
  const coverage = '';
  const user = (Array.isArray(g.doors) ? g.doors : []).filter(d => ['front', 'back', 'left', 'right'].includes(d.wall)).map(d => {
    const sg = pcFireExitSegment(d.wall, Number(d.offset) || 0, Number(d.width) || 0, W, L);
    return `<line x1="${f(ox + sg.x1 * s)}" y1="${f(oy + sg.y1 * s)}" x2="${f(ox + sg.x2 * s)}" y2="${f(oy + sg.y2 * s)}" stroke="#98a2b3" stroke-width="4"/>`;
  }).join('');
  const exits = (fire.doors || []).map(d => pcFireExitSymbol(d, ox, oy, s, W, L, { tag: 8, font: 7, minWidth: 16 })).join('');
  const label = (t, x, y, weight) => `<text x="${f(x)}" y="${f(y)}" font-size="9" ${weight ? 'font-weight="700" ' : ''}fill="#667085" text-anchor="middle">${pcEscXml(t)}</text>`;
  return `<svg class="pc-fire-exit-plan" viewBox="0 0 ${vw} ${vh}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Indicative fire exit plan" style="width:100%;height:auto;background:#fff">` +
    `<text x="${vw / 2}" y="20" font-size="12" font-weight="800" text-anchor="middle" fill="#101828">INDICATIVE FIRE EXITS — PLAN (QUOTATION ONLY)</text>` +
    `<defs><clipPath id="${clipId}"><rect x="${f(ox)}" y="${f(oy)}" width="${f(pw)}" height="${f(ph)}"/></clipPath></defs>` +
    `<g clip-path="url(#${clipId})">${coverage}</g>` +
    `<rect x="${f(ox)}" y="${f(oy)}" width="${f(pw)}" height="${f(ph)}" fill="none" stroke="#101828" stroke-width="2"/>${user}${exits}` +
    label(L + ' m length', ox + pw / 2, top - 30) + `<text x="${f(ox - 62)}" y="${f(oy + ph / 2)}" font-size="9" fill="#667085" text-anchor="middle" transform="rotate(-90 ${f(ox - 62)} ${f(oy + ph / 2)})">${W} m width</text>` +
    label('D', ox + pw / 2, oy - 26, true) + label('B', ox + pw / 2, oy + ph + 32, true) + label('C', ox - 38, oy + ph / 2 + 3, true) + label('A', ox + pw + 38, oy + ph / 2 + 3, true) +
    `<text x="14" y="${vh - 12}" font-size="8.5" fill="#667085">Same orientation as the Building Design plan. 32 m rule: one fire exit (FE) every 32 m around the perimeter. Grey: customer doors and windows (not fire exits).</text>` +
    `</svg>`;
}

function pcBgBoundaryFlags(distances) {
  if (!distances) return [];
  return Object.keys(distances).filter(k => distances[k] != null && distances[k] < 1).map(k => ({ kind: 'boundary', level: 'high', elevation: k, distance: distances[k] }));
}

// Card for the Stage 2 / quotation / design summary. Returns '' when the design
// is not confirmed. Saving is left to the caller.
function pcBackgroundChecksMarkup(p, options) {
  const opts = options || {};
  const bg = pcBackgroundChecksFor(p);
  if (!bg) return '';
  const e = pcBgEsc;
  const boundaryFlags = pcBgBoundaryFlags(bg.boundaryDistances);
  const flag = (level, html) => '<div class="pc-bg-flag is-' + level + '" style="border-left:4px solid ' + (level === 'high' ? '#b42318' : '#dc6803') + ';background:' + (level === 'high' ? '#fef3f2' : '#fffaeb') + ';padding:8px 12px;margin:6px 0;border-radius:6px">' + html + '</div>';
  let html = '<div class="card pc-bg-card" id="stage2BackgroundChecks" style="margin-top:18px"><span class="pill">Stage 2 · Quotation only</span><h3>Background checks on your confirmed design</h3>';
  // 1) Boundary
  if (bg.boundaryDistances) {
    html += boundaryFlags.map(f => flag(f.level, '<b>' + e(PC_BG_BOUNDARY_NOTE) + '</b> Elevation ' + e(f.elevation) + ' is within 1 m of the boundary.')).join('');
  }
  // 2) Fire exits
  const fire = bg.fireExits;
  if (fire) {
    // The indicative exits are drawn on the plan and elevations below (with PC_FIRE_EXIT_NOTE); the text here is guidance only.
    html += '<h4 id="quotationFireExits">Fire exits</h4><p>Fire exits: see \'Fire exits and escape routes\' for the travel-distance guidance for your nation. Your building designer or fire engineer confirms the final exits.</p>';
  }
  // 3) Other flags
  if ((bg.otherFlags || []).length) html += '<h4>Other flags</h4>' + bg.otherFlags.map(f => flag(f.level || 'amber', e(f.text))).join('');
  html += '<p class="meta pc-bg-racking"><b>Note:</b> ' + e(bg.rackingNote || PC_BG_RACKING_NOTE) + ' Full compartmentation and space separation are not calculated.</p>';
  if (typeof buildingDrawingSVG === 'function') {
    const drawFn = typeof buildingDrawingForScreen === 'function' ? buildingDrawingForScreen : buildingDrawingSVG;
    const drawn = typeof pcDrawingFireExits === 'function' && pcDrawingFireExits(p, {}).length > 0;
    html += '<details class="pc-fire-exit-drawing"' + (opts.drawingOpen ? ' open' : '') + '><summary>' + (drawn ? 'Preliminary plan &amp; elevations (openings and indicative fire exits)' : 'Preliminary plan &amp; elevations (customer openings)') + '</summary><div class="svg-wrap">' + drawFn(p, {}) + '</div>' + (typeof pcDrawingFireNoteHtml === 'function' ? pcDrawingFireNoteHtml(p, {}) : '') + '</details>';
  }
  return html + '</div>';
}

// Persist when the checks were created, refreshed or cleared during rendering.
function pcBackgroundChecksRender(p, options) {
  const before = p && p.backgroundChecks ? p.backgroundChecks.sourceFingerprint : null;
  const legacy = Boolean(p && p.buildingDesign && p.buildingDesign.autoFireExits);
  const beforeChecks = p && p.backgroundChecks;
  const markup = pcBackgroundChecksMarkup(p, options);
  const after = p && p.backgroundChecks ? p.backgroundChecks.sourceFingerprint : null;
  if ((before !== after || legacy || (p && p.backgroundChecks !== beforeChecks)) && typeof save === 'function') save();
  return markup;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { pcBuildingRegsCompute, pcBuildingRegsTravel, pcBuildingRegsRun, pcFireExitPlace, pcFireExitRollerPicks, PC_FIRE_EXIT_PD_NOTE, pcFireExitDefaultColumns, pcFireExitLoopT, pcFireExitIsIndustrial, pcBgBoundaryDistances, pcBgFacingBoundaryDistances, pcBgOtherFlags, pcFireExitMaxDistance, pcFireExitGrid, PC_FIRE_EXIT_NOTE };
}
