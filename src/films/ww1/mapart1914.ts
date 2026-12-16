// The painted sheet of the war-room map table: Europe on 1 July 1914, printed on one canvas that is the sea board AND the top of every
// raised country slab (same planar UVs), so the painting lines up with the physical relief. Everything is drawn from the generated
// europe1914.ts (Natural Earth, regrouped into the 1914 powers): stepped shallow-water bands round the coasts (nautical-chart style),
// muted period colours per power, a darker inner band along every power's border, hachured mountains, rivers, graticule, city dots and
// letter-spaced names. Printed lettering is allowed here: it is a map, a physical sheet (docs/motion/PROPS_CHECKLIST.md B8).
import { EUROPE } from './europe1914';

export const POWERS = ['ru', 'de', 'ah', 'fr', 'gb', 'it', 'ot', 'sr'] as const;
/** muted period colours (one hue family each, ~0.35-0.5 saturation) */
export const POWER_COL: Record<string, string> = {
  ru: '#7d9a58', de: '#8d8aa8', ah: '#e2a85e', fr: '#6f9ccb', gb: '#d1766d', it: '#6fb59a', ot: '#c27a4a', sr: '#b9608f',
  es: '#dccb97', pt: '#c9bb8d', be: '#e1d5a6', nl: '#d6c391', ch: '#e8e0c4', dk: '#d8c9a0', se: '#cdd0a2', no: '#d6cfb4', ro: '#d9a98d', bg: '#cdb27c',
  gr: '#d5d9bd', al: '#d8c1a5', me: '#d9bf98', lu: '#e3d8b0', ma: '#d3be93', ad: '#e1d5a6', li: '#e1d5a6', sm: '#e1d5a6',
};
/** slab heights (m above the sea board): the great powers stand highest so their shadows and edges read */
export const SLAB_H: Record<string, number> = { ru: 0.032, de: 0.036, ah: 0.042, fr: 0.038, gb: 0.034, it: 0.036, ot: 0.03, sr: 0.048 };
export const MINOR_H = 0.022;
export const slabH = (p: string) => SLAB_H[p] ?? MINOR_H;
export const SEA = '#3f7088';

const { proj } = EUROPE;
const R = Math.PI / 180;
const CN = Math.log(Math.cos(proj.p1 * R) / Math.cos(proj.p2 * R)) / Math.log(Math.tan(Math.PI / 4 + (proj.p2 * R) / 2) / Math.tan(Math.PI / 4 + (proj.p1 * R) / 2));
const CF = (Math.cos(proj.p1 * R) * Math.tan(Math.PI / 4 + (proj.p1 * R) / 2) ** CN) / CN;
const rho = (lat: number) => CF / Math.tan(Math.PI / 4 + (lat * R) / 2) ** CN;
const RHO0 = rho(proj.lat0);
/** lon/lat -> table-sheet metres (x right, y north, origin lower-left), the same projection as europe1914.ts */
export function lonlat(lon: number, lat: number): [number, number] {
  const t = CN * (lon - proj.lon0) * R, r = rho(lat);
  return [(r * Math.sin(t) - proj.X0) * proj.SC, (RHO0 - r * Math.cos(t) - proj.Y0) * proj.SC];
}
/** is the sheet point (x, y) inside a power's slab (not in a hole)? */
export function inPoly(rings: [number, number][][], x: number, y: number) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
export function powerAt(x: number, y: number): string | null {
  for (const k of Object.keys(EUROPE.powers)) for (const p of EUROPE.powers[k]) if (inPoly(p, x, y)) return k;
  return null;
}

function hash(n: number) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const MOUNTAINS: [number, number][][] = [
  [[6.8, 44.2], [7.6, 45.8], [9.3, 46.4], [11.5, 46.6], [13.5, 46.6], [15.4, 47.2]], // Alps
  [[-1.6, 43.1], [0.5, 42.7], [2.0, 42.5], [3.1, 42.4]], // Pyrenees
  [[8.7, 44.5], [10.5, 44.2], [12.5, 43.3], [14, 42], [15.5, 40.6], [16.2, 38.7]], // Apennines
  [[18.8, 49.4], [20.2, 49.2], [22.5, 49.0], [24.3, 48.4], [25.5, 47.3], [25.5, 45.8], [24.5, 45.4], [23, 45.3], [22.3, 44.6]], // Carpathians
  [[22.5, 43.4], [24.8, 42.9], [27.5, 42.8]], // Balkan range
  [[14.3, 45.5], [16, 44.2], [18, 43.2], [19.5, 42.3], [20.6, 41.4]], // Dinaric Alps
  [[20.7, 40.5], [21.5, 39.4], [22.2, 38.8]], // Pindus
  [[5.5, 60.6], [7.5, 61.0], [9.5, 61.0]], // Scandes
  [[-2.1, 55.0], [-2.0, 53.5]], // Pennines
  [[-5.5, 57.0], [-4.0, 56.8]], // Highlands
  [[30, 37], [33, 36.8], [37, 37.2], [40, 38]], // Taurus
  [[-5, 35.3], [-1, 34.9], [3, 35.8]], // Atlas
  [[-5.5, 37.1], [-2.5, 37.0]], // Sierra Nevada
  [[39, 43.9], [42, 43.1]], // Caucasus
  [[10.5, 50.6], [12.6, 50.3], [14.3, 50.8]], // Ore Mts
  [[-4.5, 40.9], [-2.5, 41.0], [-4, 40.7]], // Sierra de Guadarrama
];
const RIVERS: [number, number][][] = [
  [[8.5, 48.0], [10, 48.4], [13, 48.6], [16.4, 48.2], [19, 47.5], [19.1, 46], [20.3, 45.1], [20.5, 44.8], [22.4, 44.6], [24, 43.7], [27, 44.1], [29.6, 45.2]], // Danube
  [[9.5, 47.5], [7.6, 47.6], [7.8, 49], [8.4, 49.6], [8, 50.0], [6.9, 51.2], [6, 51.8], [4.4, 52]], // Rhine
  [[19, 49.7], [21, 50.2], [21.8, 50.6], [21.2, 52.2], [19, 53], [18.8, 54.2]], // Vistula
  [[14.4, 50.6], [13.5, 51], [12.2, 52], [11, 53.3], [9.5, 53.9]], // Elbe
  [[30.5, 53], [30.5, 50.4], [34, 48.5], [33, 46.6]], // Dnieper
  [[4.9, 47], [2.3, 47.4], [1.2, 47.5], [-1.5, 47.3]], // Loire
  [[4.8, 46], [4.8, 44], [4.7, 43.4]], // Rhone
  [[2.5, 49], [0.2, 49.4]], // Seine
  [[-8, 41.1], [-6, 41.4], [-4, 41.8], [-2, 41.7], [0.5, 41]], // Duero/Ebro-ish
  [[31, 30.2], [31.2, 31.5]], // Nile delta
];
const NAMES: [string, number, number, number, number, number?][] = [ // text, lon, lat, size px, angle deg, spacing
  ['RUSSIAN EMPIRE', 36, 56.6, 82, 0, 16], ['GERMAN EMPIRE', 10.6, 52.0, 52, -4, 9], ['AUSTRIA-HUNGARY', 18.2, 46.6, 38, -2, 6], ['FRANCE', 2.2, 46.6, 58, 0, 12],
  ['UNITED KINGDOM', -2.2, 53.6, 27, 70, 4], ['ITALY', 12.0, 43.0, 36, -52, 12], ['OTTOMAN EMPIRE', 33.5, 38.6, 56, 0, 10], ['SERBIA', 20.8, 43.6, 17, 0, 2], ['SPAIN', -3.8, 39.8, 50, 0, 10], ['PORTUGAL', -8.2, 39.6, 17, 90, 3],
  ['ROMANIA', 25.0, 45.5, 27, 0, 4], ['BULGARIA', 25.2, 42.6, 18, 0, 2], ['GREECE', 22.2, 39.3, 17, -50, 2], ['NORWAY', 9.6, 60.0, 28, -80, 4], ['SWEDEN', 15.8, 59.9, 30, -72, 4],
  ['DENMARK', 9.4, 56.1, 12, 90, 1], ['SWITZ.', 8.1, 46.75, 10, 0, 1], ['ALGERIA', 3.5, 34.6, 40, 0, 8], ['LIBYA', 16.5, 33.9, 36, 0, 8], ['EGYPT', 29.5, 29.5, 30, 0, 8], ['MOROCCO', -6.2, 34.2, 22, 0, 4], ['TUNIS', 9.2, 34.2, 17, 0, 2],
];
const SEAS: [string, number, number, number, number][] = [
  ['ATLANTIC OCEAN', -9.8, 45.0, 44, 90], ['NORTH SEA', 3.3, 56.2, 26, 0], ['BALTIC SEA', 19.0, 57.6, 20, -80], ['BLACK SEA', 34.5, 43.2, 30, 0], ['MEDITERRANEAN SEA', 12.5, 36.0, 34, 0], ['ADRIATIC', 15.4, 43.1, 11, -35],
  ['AEGEAN SEA', 25.4, 38.8, 12, 0], ['BAY OF BISCAY', -5.0, 45.8, 14, 0], ['IRISH SEA', -4.6, 53.5, 8, 80],
];

let cached: HTMLCanvasElement | null = null;
export const SHEET_PX = 4096;
/** the sheet canvas: W px across (default 4096), H px = W * H/W */
export function paintSheet(Wpx = SHEET_PX): HTMLCanvasElement {
  if (cached && cached.width === Wpx) return cached;
  const { W, H } = EUROPE;
  const K = Wpx / W, Hpx = Math.round(H * K);
  const cv = document.createElement('canvas');
  cv.width = Wpx; cv.height = Hpx;
  const c = cv.getContext('2d')!;
  const px = (x: number) => x * K, py = (y: number) => (H - y) * K;
  const pathOf = (polys: [number, number][][][]) => {
    const p = new Path2D();
    for (const poly of polys) for (const ring of poly) { ring.forEach(([x, y], i) => (i ? p.lineTo(px(x), py(y)) : p.moveTo(px(x), py(y)))); p.closePath(); }
    return p;
  };
  const allLand = pathOf(Object.values(EUROPE.powers).flat() as never);
  // ---- the sea: a flat deep blue, stepped shallow bands round every coast (4 tones, like a nautical chart), a lighter pool under the lamp
  c.fillStyle = SEA; c.fillRect(0, 0, Wpx, Hpx);
  c.lineJoin = 'round';
  const bands: [number, string][] = [[0.052, '#477a93'], [0.036, '#4f849d'], [0.022, '#5a90a7'], [0.01, '#6a9fb3']];
  for (const [w, col] of bands) { c.strokeStyle = col; c.lineWidth = 2 * w * K; c.stroke(allLand); }
  // wave ticks on the open sea (small inked dashes in a staggered grid)
  c.strokeStyle = 'rgba(190,225,235,0.28)'; c.lineWidth = 2.2; c.lineCap = 'round';
  for (let gy = 0.05; gy < H; gy += 0.075) for (let gx = 0.04 + ((Math.round(gy / 0.075) % 2) * 0.05); gx < W; gx += 0.1) {
    const j = hash(gx * 91 + gy * 17), x = gx + (j - 0.5) * 0.03, y = gy + (hash(j * 13) - 0.5) * 0.03;
    if (c.isPointInPath(allLand, px(x), py(y))) continue;
    c.save(); c.lineWidth = 2 * 0.058 * K; const near = c.isPointInStroke(allLand, px(x), py(y)); c.restore();
    if (near) continue; // keep the shallow bands clean
    c.beginPath(); c.moveTo(px(x) - 11, py(y)); c.quadraticCurveTo(px(x), py(y) - 6, px(x) + 11, py(y)); c.stroke();
  }
  // ---- land: each unit in its power's colour (tiny per-unit tone shifts so neighbours of one power separate at the thin border)
  for (const u of EUROPE.units) {
    const base = POWER_COL[u.power] ?? '#d9ccaa';
    c.fillStyle = shade(base, 0.97 + 0.06 * hash(u.key.charCodeAt(0) * 7 + u.key.charCodeAt(1 % u.key.length)));
    c.fill(pathOf(u.polys as never), 'evenodd');
  }
  // paper grain
  for (let i = 0; i < 90000; i++) {
    const x = hash(i * 1.37) * Wpx, y = hash(i * 7.11 + 3) * Hpx, v = hash(i * 3.3 + 9);
    c.fillStyle = v < 0.5 ? 'rgba(70,50,40,0.05)' : 'rgba(255,248,230,0.05)';
    c.fillRect(x, y, 1.5 + v * 3, 1.5 + (1 - v) * 3);
  }
  // ---- unit borders (thin) and a darker band inside every power's own border
  c.lineWidth = 3; c.strokeStyle = 'rgba(52,36,44,0.55)'; c.setLineDash([]);
  for (const u of EUROPE.units) c.stroke(pathOf(u.polys as never));
  for (const key of Object.keys(EUROPE.powers)) {
    const col = POWER_COL[key] ?? '#d9ccaa', pth = pathOf(EUROPE.powers[key] as never);
    c.save(); c.clip(pth, 'evenodd');
    c.strokeStyle = shade(col, 0.72); c.lineWidth = POWERS.includes(key as never) ? 30 : 16; c.globalAlpha = 0.55; c.stroke(pth);
    c.globalAlpha = 1; c.strokeStyle = shade(col, 0.55); c.lineWidth = POWERS.includes(key as never) ? 12 : 8; c.stroke(pth);
    c.restore();
    c.strokeStyle = '#2d1f2a'; c.lineWidth = POWERS.includes(key as never) ? 6 : 4; c.stroke(pth);
  }
  // ---- mountains: hachure carets along the ranges
  for (let r = 0; r < MOUNTAINS.length; r++) {
    const line = MOUNTAINS[r].map(([lo, la]) => lonlat(lo, la));
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(len / 0.0105));
      for (let k = 0; k <= n; k++) {
        const t = k / n, j = hash(r * 100 + i * 10 + k);
        const x = a[0] + (b[0] - a[0]) * t + (hash(j * 77) - 0.5) * 0.04, y = a[1] + (b[1] - a[1]) * t + (hash(j * 33) - 0.5) * 0.04, s = (0.0042 + 0.0045 * j) * K;
        if (!powerAt(x, y)) continue;
        c.lineWidth = 2.6; c.lineCap = 'round'; c.lineJoin = 'round';
        c.strokeStyle = 'rgba(80,58,40,0.62)'; c.beginPath(); c.moveTo(px(x) - s, py(y) + s * 0.55); c.lineTo(px(x), py(y) - s * 0.75); c.lineTo(px(x) + s, py(y) + s * 0.55); c.stroke();
        c.strokeStyle = 'rgba(255,245,215,0.5)'; c.beginPath(); c.moveTo(px(x) - s * 0.6, py(y) + s * 0.15); c.lineTo(px(x) - s * 0.05, py(y) - s * 0.55); c.stroke();
      }
    }
  }
  // ---- rivers
  c.strokeStyle = '#4b7a92'; c.lineWidth = 4.4; c.lineJoin = 'round'; c.lineCap = 'round';
  for (const rv of RIVERS) { c.beginPath(); rv.forEach(([lo, la], i) => { const [x, y] = lonlat(lo, la); i ? c.lineTo(px(x), py(y)) : c.moveTo(px(x), py(y)); }); c.stroke(); }
  // ---- graticule (every 5 degrees, thin, printed over everything)
  c.strokeStyle = 'rgba(25,20,35,0.22)'; c.lineWidth = 1.8;
  for (let lo = -10; lo <= 45; lo += 5) { c.beginPath(); for (let la = 30; la <= 64; la += 1) { const [x, y] = lonlat(lo, la); la === 30 ? c.moveTo(px(x), py(y)) : c.lineTo(px(x), py(y)); } c.stroke(); }
  for (let la = 35; la <= 60; la += 5) { c.beginPath(); for (let lo = -14; lo <= 48; lo += 1) { const [x, y] = lonlat(lo, la); lo === -14 ? c.moveTo(px(x), py(y)) : c.lineTo(px(x), py(y)); } c.stroke(); }
  // ---- lettering
  const text = (s: string, lo: number, la: number, size: number, ang: number, spacing: number, col: string, font = 'Georgia, "DejaVu Serif", serif', style = 'bold') => {
    const [x, y] = lonlat(lo, la);
    c.save(); c.translate(px(x), py(y)); c.rotate((ang * Math.PI) / 180);
    c.font = `${style} ${size}px ${font}`; (c as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, 0, 0); c.restore();
  };
  for (const [s, lo, la, sz, ang, sp] of NAMES) text(s, lo, la, sz, ang, sp ?? 4, 'rgba(38,26,34,0.68)');
  for (const [s, lo, la, sz, ang] of SEAS) text(s, lo, la, sz, ang, sz * 0.22, 'rgba(210,232,240,0.62)', 'Georgia, "DejaVu Serif", serif', 'italic');
  // cities: ink dot with a pale ring, name beside it
  c.font = 'bold 21px Georgia, "DejaVu Serif", serif'; (c as unknown as { letterSpacing: string }).letterSpacing = '0px';
  for (const ct of EUROPE.cities) {
    const big = ['Vienna', 'Berlin', 'Paris', 'London', 'Moscow', 'St Petersburg', 'Constantinople', 'Rome', 'Sarajevo', 'Belgrade'].includes(ct.n);
    if (!powerAt(ct.x, ct.y) && ct.n !== 'Constantinople') continue;
    c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(px(ct.x), py(ct.y), big ? 12 : 8, 0, 7); c.fill();
    c.fillStyle = '#2a1a22'; c.beginPath(); c.arc(px(ct.x), py(ct.y), big ? 7.5 : 4.5, 0, 7); c.fill();
    c.fillStyle = 'rgba(36,24,30,0.9)'; c.font = `${big ? 'bold 25' : '19'}px Georgia, "DejaVu Serif", serif`; c.textAlign = 'left'; c.textBaseline = 'middle';
    if (ct.n === 'Paris' || ct.n === 'London' || ct.n === 'Brussels' || ct.n === 'Amsterdam' || ct.n === 'Berne' || ct.n === 'Madrid' || ct.n === 'Lisbon' || ct.n === 'Dublin') { c.textAlign = 'right'; c.fillText(ct.n, px(ct.x) - 18, py(ct.y)); } else c.fillText(ct.n, px(ct.x) + 18, py(ct.y) + 1);
  }
  // Sarajevo: a red ring on the paper, where it began
  { const s = EUROPE.cities.find((q) => q.n === 'Sarajevo')!; c.strokeStyle = '#b3342f'; c.lineWidth = 7; c.beginPath(); c.arc(px(s.x), py(s.y), 30, 0, 7); c.stroke(); }
  // compass rose in the Atlantic
  { const [x, y] = lonlat(-5.6, 38.6); c.save(); c.translate(px(x), py(y)); c.globalAlpha = 0.9;
    for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, L = i % 4 === 0 ? 150 : i % 2 === 0 ? 100 : 66; c.fillStyle = i % 2 ? '#d9cfae' : '#2f2430'; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a - 0.16) * L * 0.34, Math.sin(a - 0.16) * L * 0.34); c.lineTo(Math.cos(a) * L, Math.sin(a) * L); c.lineTo(Math.cos(a + 0.16) * L * 0.34, Math.sin(a + 0.16) * L * 0.34); c.closePath(); c.fill(); }
    c.strokeStyle = '#2f2430'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 70, 0, 7); c.stroke(); c.beginPath(); c.arc(0, 0, 128, 0, 7); c.stroke();
    c.fillStyle = '#e8dfc0'; c.font = 'bold 34px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', 0, -172); c.restore(); }
  // title cartouche in the North Sea corner, scale bar in the Atlantic
  { const [x, y] = lonlat(-9.0, 58.9); c.save(); c.translate(px(x), py(y)); c.fillStyle = 'rgba(232,222,190,0.92)'; c.strokeStyle = '#2d1f2a'; c.lineWidth = 5; c.fillRect(-150, -52, 330, 104); c.strokeRect(-150, -52, 330, 104); c.strokeRect(-140, -42, 310, 84);
    c.fillStyle = '#2b1c24'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 44px Georgia, serif'; c.fillText('EUROPE', 15, -10); c.font = 'italic 28px Georgia, serif'; c.fillText('July 1914', 15, 26); c.restore(); }
  cached = cv;
  return cv;
}
