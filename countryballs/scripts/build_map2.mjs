// Builds engine2/mapdata2.js for the clean Vioball-style flat map (CB2.map).
// Source: Natural Earth 1:10m countries via npm `world-atlas` (topojson arcs, shared borders drawn ONCE).
// World coords = Mercator, K = 70 px/deg, origin (92E, 14N): wx=(lon-92)*70, wy=-(merc(lat)-merc(14))*70.
// Per zoom bucket (LOD): every arc is Douglas-Peucker simplified in SCREEN px tolerance (tol / bucketZoom in world px),
// gets a tiny deterministic hand wobble, then is converted to cubic Beziers through the kept vertices
// (chord-scaled Catmull-Rom tangents, no overshoot).  Fill rings, coast ink and border ink are all assembled from the SAME
// smoothed arcs, so ink and fill always match and neighbours never get double lines.
// Usage: node scripts/build_map2.mjs   (env: EPS=1.9 WOBBLE=0.6 to tune)
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const topo = require('world-atlas/countries-10m.json');

const K = 70, LON0 = 92, LAT0 = 14, rad = Math.PI / 180;
const EPS = +(process.env.EPS || 2.2);      // DP tolerance in screen px @1080 (reference 1 px @576 = 1.875 px @1080)
const WOBBLE = +(process.env.WOBBLE || 0.6); // hand wobble amplitude (screen px, uniform in +-)
const AMIN = +(process.env.AMIN || 10);     // min islet area in screen px^2 (reference: 4 px @576 ~ 14 px^2 @1080)
const BUCKETS = [0.55, 0.75, 1.0, 1.3, 1.7, 2.2];
const M = lat => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2)) / rad;
const M0 = M(LAT0);
const proj = (lon, lat) => [(lon - LON0) * K, -(M(lat) - M0) * K];
const WIN = { lon0: 78, lon1: 165, lat0: -33, lat1: 42 }; // cull polygons completely outside

const KEEP = {
  'Indonesia': 'IDN', 'Malaysia': 'MYS', 'Singapore': 'SGP', 'Brunei': 'BRN', 'Timor-Leste': 'TLS', 'Philippines': 'PHL',
  'Thailand': 'THA', 'Vietnam': 'VNM', 'Cambodia': 'KHM', 'Laos': 'LAO', 'Myanmar': 'MMR', 'Papua New Guinea': 'PNG',
  'Australia': 'AUS', 'China': 'CHN', 'India': 'IND', 'Bangladesh': 'BGD', 'Taiwan': 'TWN', 'Hong Kong': 'CHN', 'Macao': 'CHN',
  'Nepal': 'NPL', 'Bhutan': 'BTN', 'Sri Lanka': 'LKA', 'Solomon Is.': 'SLB', 'Japan': 'JPN', 'North Korea': 'PRK', 'South Korea': 'KOR',
  'Palau': 'PLW', 'Micronesia': 'FSM', 'Guam': 'GUM', 'Vanuatu': 'VUT', 'Indian Ocean Ter.': 'CXR',
};
const SIMPLE_REGION = { SGP: 'singapore', BRN: 'brunei', TLS: 'timor', PHL: 'philippines', THA: 'thailand', VNM: 'vietnam', KHM: 'cambodia', LAO: 'laos',
  MMR: 'myanmar', PNG: 'png', AUS: 'australia', CHN: 'china', IND: 'india', BGD: 'bangladesh', TWN: 'taiwan', NPL: 'nepal', BTN: 'bhutan', LKA: 'srilanka',
  SLB: 'solomon', JPN: 'japan', PRK: 'korea', KOR: 'korea', PLW: 'pacific', FSM: 'pacific', GUM: 'pacific', VUT: 'pacific', CXR: 'indianocean' };

// ---- decode arcs (absolute lon/lat -> world) ----
const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
const rawArcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return proj(x * sx + tx, y * sy + ty); }); });
const rawLL = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
const arcPts = (i) => i >= 0 ? rawArcs[i] : rawArcs[~i].slice().reverse();
const arcLL = (i) => i >= 0 ? rawLL[i] : rawLL[~i].slice().reverse();
const ringPts = (ring, f = arcPts) => { const out = []; ring.forEach((ai, k) => { const p = f(ai); for (let j = (k ? 1 : 0); j < p.length; j++) out.push(p[j]); }); return out; };
const shoelace = pts => { let s = 0, cx = 0, cy = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; const c = x1 * y2 - x2 * y1; s += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c; } s /= 2; return { a: Math.abs(s), cx: cx / (6 * s || 1), cy: cy / (6 * s || 1) }; };

// ---- collect geometries / polygons / region assignment ----
const polys = []; // {country, region, rings:[ [arcIdx..] ...], area(world px^2), cLL:[lon,lat], c:[x,y], bboxLL}
const arcUsers = new Map(); // arc id -> Set(country code)
for (const g of topo.objects.countries.geometries) {
  const code = KEEP[g.properties.name]; if (!code) continue;
  const ps = g.type === 'Polygon' ? [g.arcs] : g.arcs;
  for (const rings of ps) {
    const outerLL = ringPts(rings[0], arcLL);
    let lo0 = 1e9, lo1 = -1e9, la0 = 1e9, la1 = -1e9; outerLL.forEach(([lo, la]) => { lo0 = Math.min(lo0, lo); lo1 = Math.max(lo1, lo); la0 = Math.min(la0, la); la1 = Math.max(la1, la); });
    if (lo1 < WIN.lon0 || lo0 > WIN.lon1 || la1 < WIN.lat0 || la0 > WIN.lat1) continue;
    const sh = shoelace(ringPts(rings[0]));
    const shLL = shoelace(outerLL);
    polys.push({ country: code, gname: g.properties.name, rings, area: sh.a, c: [sh.cx, sh.cy], cLL: [shLL.cx, shLL.cy], areaLL: shLL.a, bboxLL: [lo0, la0, lo1, la1] });
    for (const r of rings) for (const ai of r) { const k = ai >= 0 ? ai : ~ai; if (!arcUsers.has(k)) arcUsers.set(k, new Set()); arcUsers.get(k).add(code === 'CHN' ? 'CHN' : code); }
  }
}
function idnGroup(p) {
  const [lo, la] = p.cLL, ar = p.areaLL;
  if (lo >= 114.8 && lo < 128 && la <= -8) return 'nusatenggara';
  if (lo >= 130.2 && lo < 136 && la < -5 && ar < 8) return 'maluku';
  if (lo >= 131 && la <= 1) return 'papua';
  if (lo >= 125.5 && lo < 131 && la > -9) return 'maluku';
  if (lo >= 118.5 && lo <= 125.6 && la > -6 && la < 2.2) return 'sulawesi';
  if (lo >= 108 && lo < 119.5 && la > -4.6 && la < 4.6) return 'kalimantan';
  if (lo >= 95 && lo < 106.6 && la > -6.2 && la < 6.2) return 'sumatra';
  if (lo >= 105 && lo < 115.2 && la <= -5.4 && la > -9.2) return 'java';
  if (lo >= 106 && lo < 109 && la > -4 && la < 4) return 'sumatra';
  if (lo >= 115 && lo < 128 && la <= -8) return 'nusatenggara';
  return null;
}
const idnCentres = {};
for (const p of polys) if (p.country === 'IDN') { p.region = idnGroup(p); if (p.region) { const o = idnCentres[p.region]; if (!o || p.area > o.area) idnCentres[p.region] = { area: p.area, c: p.cLL }; } }
for (const p of polys) {
  if (p.country === 'IDN' && !p.region) { let best = null, bd = 1e9; for (const g in idnCentres) { const d = Math.hypot(idnCentres[g].c[0] - p.cLL[0], idnCentres[g].c[1] - p.cLL[1]); if (d < bd) { bd = d; best = g; } } p.region = best; }
  else if (p.country === 'MYS') p.region = p.cLL[0] < 105 ? 'malaya' : 'sabah_sarawak';
  else if (!p.region) p.region = SIMPLE_REGION[p.country];
}
const regionCountry = {}; polys.forEach(p => regionCountry[p.region] = regionCountry[p.region] || p.country);

// ---- geometry helpers ----
function dp(pts, tol) { // iterative Douglas-Peucker on an open polyline, endpoints kept
  const n = pts.length; if (n < 3) return pts.slice(); const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [x1, y1] = pts[a], [x2, y2] = pts[b]; const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) { const d = L < 1e-9 ? Math.hypot(pts[i][0] - x1, pts[i][1] - y1) : Math.abs((pts[i][0] - x1) * dy - (pts[i][1] - y1) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]);
}
function hash2(x, y) { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); }
function wob(p, amp) { return [p[0] + (hash2(p[0], p[1]) - 0.5) * 2 * amp, p[1] + (hash2(p[1] + 17.3, p[0] - 5.1) - 0.5) * 2 * amp]; }
function bezierize(P, closed) { // P kept vertices (closed: P[0]==P[n-1]). returns segs [[c1x,c1y,c2x,c2y,x,y]...] from P[0] to P[n-1]
  const n = P.length, segs = [];
  const tan = i => { // unit tangent at vertex i
    let a, b;
    if (closed && (i === 0 || i === n - 1)) { a = P[n - 2]; b = P[1]; } else if (i === 0) { a = P[0]; b = P[1]; } else if (i === n - 1) { a = P[n - 2]; b = P[n - 1]; } else { a = P[i - 1]; b = P[i + 1]; }
    let dx = b[0] - a[0], dy = b[1] - a[1]; const L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
  for (let i = 0; i < n - 1; i++) { const p = P[i], q = P[i + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]); const t0 = tan(i), t1 = tan(i + 1);
    segs.push([p[0] + t0[0] * L / 3, p[1] + t0[1] * L / 3, q[0] - t1[0] * L / 3, q[1] - t1[1] * L / 3, q[0], q[1]]); }
  return segs;
}
const f1 = v => (Math.round(v * 10) / 10).toString();

function buildLOD(Zb) {
  const tol = EPS / Zb, amp = WOBBLE / Zb; const memo = new Map();
  const arcSeg = (k) => { // smoothed forward arc: {start:[x,y], segs, end}
    if (memo.has(k)) return memo.get(k);
    const raw = rawArcs[k]; const closed = raw.length > 3 && raw[0][0] === raw[raw.length - 1][0] && raw[0][1] === raw[raw.length - 1][1];
    let P;
    if (closed) { // split at the farthest point for DP
      let fi = 1, fd = 0; for (let i = 1; i < raw.length - 1; i++) { const d = Math.hypot(raw[i][0] - raw[0][0], raw[i][1] - raw[0][1]); if (d > fd) { fd = d; fi = i; } }
      const A = dp(raw.slice(0, fi + 1), tol), B = dp(raw.slice(fi), tol); P = A.concat(B.slice(1));
      if (P.length < 6) { P = []; const m = 6; for (let j = 0; j < m; j++) P.push(raw[Math.floor(j * (raw.length - 1) / m)]); P.push(raw[0]); }
    } else P = dp(raw, tol);
    const first = P[0], last = P[P.length - 1];
    P = P.map((p, i) => (p === first && i === 0) || (closed && i === P.length - 1) ? wob(p, amp) : wob(p, amp)); // same hash => identical at shared endpoints
    if (closed) P[P.length - 1] = P[0];
    const segs = bezierize(P, closed); const o = { start: P[0], segs, end: P[P.length - 1], np: P.length };
    memo.set(k, o); return o;
  };
  const used = {}; const use = (k) => { if (!used[k]) { const a = arcSeg(k); const f = [a.start[0], a.start[1]]; a.segs.forEach(g => g.forEach(v => f.push(v))); used[k] = f.map(f1).map(Number); } };
  const regions = {}, borders = {}, doneBorder = new Set(); let nv = 0;
  const grow = (bb, a) => { for (const q of [a.start, ...a.segs.map(g => [g[4], g[5]])]) { bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[0]); bb[3] = Math.max(bb[3], q[1]); } };
  for (const p of polys) {
    if (p.area * Zb * Zb < AMIN && p.rings[0].length === 1) continue; // dropped islet
    const R = regions[p.region] = regions[p.region] || { rings: [], coast: [], bb: [1e9, 1e9, -1e9, -1e9], bbc: [1e9, 1e9, -1e9, -1e9] };
    p.rings.forEach((ring, ri) => {
      if (ri > 0) { const sh = shoelace(ringPts(ring)); if (sh.a * Zb * Zb < 40) return; }
      R.rings.push(ring); ring.forEach(ai => { const k = ai >= 0 ? ai : ~ai; use(k); const a = arcSeg(k); nv += a.np; grow(R.bb, a); });
      for (const ai of ring) { const k = ai >= 0 ? ai : ~ai; const users = [...(arcUsers.get(k) || [])];
        if (users.length >= 2) { if (doneBorder.has(k)) continue; doneBorder.add(k); const key = users.sort().slice(0, 2).join('|'); const b = borders[key] = borders[key] || { arcs: [], bb: [1e9, 1e9, -1e9, -1e9] }; b.arcs.push(k); grow(b.bb, arcSeg(k)); }
        else { R.coast.push(k); grow(R.bbc, arcSeg(k)); } }
    });
  }
  for (const r of Object.values(regions)) { r.bb = r.bb.map(Math.round); r.bbc = r.bbc.map(Math.round); }
  for (const b of Object.values(borders)) b.bb = b.bb.map(Math.round);
  return { z: Zb, arcs: used, regions, borders, nv };
}

const out = { K, lon0: LON0, lat0: LAT0, mercY0: M0, eps: EPS, wobble: WOBBLE, buckets: BUCKETS, regionCountry, regions: {}, adj: [], lods: [] };
// region meta (centroid of biggest polygon, bboxes) from raw geometry
for (const p of polys) { const r = out.regions[p.region] = out.regions[p.region] || { country: p.country, bbox: [1e9, 1e9, -1e9, -1e9], ll: [1e9, 1e9, -1e9, -1e9], big: 0, c: [0, 0], n: 0 };
  r.n++; const pts = ringPts(p.rings[0]); for (const [x, y] of pts) { r.bbox[0] = Math.min(r.bbox[0], x); r.bbox[1] = Math.min(r.bbox[1], y); r.bbox[2] = Math.max(r.bbox[2], x); r.bbox[3] = Math.max(r.bbox[3], y); }
  r.ll[0] = Math.min(r.ll[0], p.bboxLL[0]); r.ll[1] = Math.min(r.ll[1], p.bboxLL[1]); r.ll[2] = Math.max(r.ll[2], p.bboxLL[2]); r.ll[3] = Math.max(r.ll[3], p.bboxLL[3]);
  if (p.area > r.big) { r.big = p.area; r.c = p.c; } }
for (const r of Object.values(out.regions)) { r.bbox = r.bbox.map(v => Math.round(v * 10) / 10); r.c = r.c.map(v => Math.round(v * 10) / 10); r.ll = r.ll.map(v => Math.round(v * 100) / 100); delete r.big; }
const adj = new Set(); for (const [k, u] of arcUsers) { const a = [...u]; if (a.length >= 2) adj.add(a.sort().join('|')); } out.adj = [...adj];
for (const z of BUCKETS) { const l = buildLOD(z); out.lods.push(l); console.log('LOD', z, 'vertices', l.nv, 'arcs', Object.keys(l.arcs).length); }
// compact: drop duplicate payload? keep as is
fs.writeFileSync(path.join(ROOT, 'engine2/mapdata2.js'), 'window.CB2_MAPDATA=' + JSON.stringify(out) + ';\n');
console.log('wrote engine2/mapdata2.js', (fs.statSync(path.join(ROOT, 'engine2/mapdata2.js')).size / 1e6).toFixed(2), 'MB; regions:', Object.keys(out.regions).join(','));
