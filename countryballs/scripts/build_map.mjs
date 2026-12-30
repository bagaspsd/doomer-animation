// Builds engine/mapdata.js from Natural Earth (npm world-atlas countries-10m). Mercator, K px per degree.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const topo = require('world-atlas/countries-10m.json'); const { feature } = require('topojson-client');
const K = 80, LON0 = 88, LATTOP = 28; const rad = Math.PI / 180;
const M = lat => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2)) / rad; // degrees-equivalent
const P = (lon, lat) => [(lon - LON0) * K, (M(LATTOP) - M(lat)) * K];
const KEEP = { 'Indonesia': 'IDN', 'Malaysia': 'MYS', 'Singapore': 'SGP', 'Brunei': 'BRN', 'Timor-Leste': 'TLS', 'Philippines': 'PHL', 'Thailand': 'THA', 'Vietnam': 'VNM', 'Cambodia': 'KHM', 'Laos': 'LAO', 'Myanmar': 'MMR', 'Papua New Guinea': 'PNG', 'Australia': 'AUS', 'China': 'CHN', 'India': 'IND', 'Bangladesh': 'BGD', 'Taiwan': 'TWN', 'Solomon Is.': 'SLB' };
const fc = feature(topo, topo.objects.countries);
function rdp(ring, eps) { let pts = ring.slice(); const f0 = pts[0], l0 = pts[pts.length - 1]; if (f0[0] === l0[0] && f0[1] === l0[1]) pts.pop(); if (pts.length < 4) return pts; let fi = 1, fd = 0; for (let i = 1; i < pts.length; i++) { const dd = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (dd > fd) { fd = dd; fi = i; } } const A = rdp1(pts.slice(0, fi + 1), eps), B = rdp1(pts.slice(fi).concat([pts[0]]), eps); return A.concat(B.slice(1, -1)); }
function rdp1(pts, eps) { if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [x1, y1] = pts[a], [x2, y2] = pts[b]; const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - x1) * dy - (pts[i][1] - y1) * dx) / L; if (d > md) { md = d; mi = i; } } if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]); }
const area = r => { let s = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; s += x1 * y2 - x2 * y1; } return Math.abs(s) / 2; };
const cent = r => { let x = 0, y = 0; r.forEach(p => { x += p[0]; y += p[1]; }); return [x / r.length, y / r.length]; };
const d = r => 'M' + r.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
const out = { K, lon0: LON0, mTop: M(LATTOP), countries: {}, idn: {}, idnCenters: {} };
const inv = (x, y) => { const lon = x / K + LON0; const m = M(LATTOP) - y / K; const lat = (2 * Math.atan(Math.exp(m * rad)) - Math.PI / 2) / rad; return [lon, lat]; };
for (const f of fc.features) { const code = KEEP[f.properties.name]; if (!code) continue; const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates; const rings = [];
  for (const poly of polys) { const outer = poly[0]; let pts = outer.map(([lo, la]) => P(lo, la)); if (code === 'AUS' || code === 'CHN' || code === 'IND') { /* keep */ } const ar = area(pts); if (ar < 6) continue; pts = rdp(pts, 0.7); if (pts.length < 3) continue;
    const holes = poly.slice(1).map(h => rdp(h.map(([lo, la]) => P(lo, la)), 0.7)).filter(h => h.length > 2 && area(h) > 20);
    rings.push({ pts, holes, ar, c: inv(...cent(pts)) }); }
  if (code === 'IDN') { for (const r of rings) { const [lo, la] = r.c; let g = 'other'; if (lo >= 131 && la <= 1) g = 'papua'; else if (lo >= 125.5 && lo < 131 && la > -9) g = 'maluku'; else if (lo >= 118.5 && lo <= 125.6 && la > -6 && la < 2.2) g = 'sulawesi'; else if (lo >= 108 && lo < 119.5 && la > -4.6 && la < 4.6) g = 'kalimantan'; else if (lo >= 95 && lo < 106.6 && la > -6.2 && la < 6.2) g = 'sumatra'; else if (lo >= 105 && lo < 115.2 && la <= -5.4 && la > -9.2) g = 'java'; else if (lo >= 115 && lo < 128 && la <= -8) g = 'nusa'; else if (lo >= 106 && lo < 109 && la > -4 && la < 4) g = 'sumatra'; (out.idn[g] = out.idn[g] || []).push(d(r.pts) + r.holes.map(d).join('')); r.g = g; }
    for (const g in out.idn) { let big = rings.filter(r => r.g === g).sort((a, b) => b.ar - a.ar)[0]; out.idnCenters[g] = big.c; } }
  out.countries[code] = rings.map(r => d(r.pts) + r.holes.map(d).join('')); }
fs.writeFileSync(path.join(ROOT, 'engine/mapdata.js'), 'window.CB_MAPDATA=' + JSON.stringify(out) + ';\n');
console.log('bytes', fs.statSync(path.join(ROOT, 'engine/mapdata.js')).size, Object.keys(out.countries).map(k => k + ':' + out.countries[k].length).join(' '), JSON.stringify(out.idnCenters), Object.keys(out.idn).map(k => k + ':' + out.idn[k].length).join(' '));
