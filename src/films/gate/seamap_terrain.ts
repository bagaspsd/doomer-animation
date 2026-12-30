// SEA MAP terrain: the shared maths of the parchment sea map (Gate episode, scene 2 and the final reveal) and the painted sheets.
// Map frame (table-local, metres): x east (+) / west (-), z south (+, toward the camera) / north (-), y up, the parchment top at y = 0.
// West: open ocean fading into fog, and (hidden under the fog) the giant green continent. East: the old land with the little stone gate tower.
// NO TEXT anywhere on the sheets: only decorative symbols (compass roses, sea serpents, wave marks, ticks).
import * as THREE from 'three';
import { clamp01, lerp } from '../../engine/util';

export const MW = 4.0, MH = 2.0; // sea board size: x in [-2, 2], z in [-1, 1]
export const SEA_Y = 0.008; // mean sea level above the parchment
export const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------------------------ deterministic noise
const h2 = (x: number, y: number, s: number) => { const q = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return q - Math.floor(q); };
export function vnoise(x: number, y: number, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return h2(ix, iy, s) * (1 - fx) * (1 - fy) + h2(ix + 1, iy, s) * fx * (1 - fy) + h2(ix, iy + 1, s) * (1 - fx) * fy + h2(ix + 1, iy + 1, s) * fx * fy;
}
export function fbm(x: number, y: number, s = 0, oct = 4) { let a = 0.5, f = 1, v = 0, n = 0; for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, y * f, s + i * 3.7); n += a; a *= 0.5; f *= 2.03; } return v / n; }
/** periodic value noise (period p cells in both axes): tileable fog textures */
export function pnoise(x: number, y: number, p: number, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const g = (a: number, b: number) => h2(((a % p) + p) % p, ((b % p) + p) % p, s);
  return g(ix, iy) * (1 - fx) * (1 - fy) + g(ix + 1, iy) * fx * (1 - fy) + g(ix, iy + 1) * (1 - fx) * fy + g(ix + 1, iy + 1) * fx * fy;
}

// ------------------------------------------------------------------------------------------------ coasts
/** x of the east land's west coast at z (land lies to the east of it) */
export const coastE = (z: number) => 1.16 + 0.07 * Math.sin(z * 3.1 + 0.5) + 0.04 * Math.sin(z * 7.3 + 1.2) + 0.1 * Math.exp(-(((z - 0.3) / 0.2) ** 2));
/** x of the continent's east coast at z (land lies to the west of it); a sandy cove opens round z = 0.05 */
export const coastC = (z: number) => -1.02 + 0.06 * Math.sin(z * 2.7 + 1) + 0.04 * Math.sin(z * 6.1 + 0.3) - 0.1 * Math.exp(-(((z - 0.05) / 0.24) ** 2));
const zExt = (x: number) => 0.9 + 0.06 * Math.sin(x * 3.7 + 1.3) + 0.03 * Math.sin(x * 9.1);
/** signed distance (approx, m) from the continent: > 0 outside */
export const distC = (x: number, z: number) => Math.max(x - coastC(z), Math.abs(z) - zExt(x));
export const distE = (x: number, z: number) => coastE(z) - x;

export const TOWER = { x: 1.62, z: -0.2 };
export const PIER = { x0: 1.4, x1: 1.0, z: 0.32 };
const ROAD: [number, number][] = [[1.1, 0.32], [1.3, 0.3], [1.42, 0.12], [1.5, -0.08], [1.56, -0.2]];
export const FALL = { z: -0.3 }; // the waterfall's z (the river is cut across the mesa edge there)
const x0Cliff = (z: number) => -1.5 + 0.05 * Math.sin(z * 5.0);
const riverPts: [number, number][] = [[-1.98, -0.32], [-1.85, -0.36], [-1.7, -0.3], [-1.62, -0.31], [-1.5, -0.3], [-1.42, -0.27], [-1.34, -0.3], [-1.24, -0.27], [-1.15, -0.29], [-1.07, -0.3]];
export const RIVER = riverPts;
function distPoly(pts: [number, number][], x: number, z: number) {
  let best = 1e9;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const u = l2 ? clamp01(((x - ax) * dx + (z - az) * dz) / l2) : 0; const px = ax + dx * u, pz = az + dz * u; best = Math.min(best, Math.hypot(x - px, z - pz));
  }
  return best;
}
const edgeTaper = (x: number, z: number) => sstep(0.0, 0.07, Math.min(MW / 2 - Math.abs(x), MH / 2 - Math.abs(z)));

/** the continent's terrain height (m above the parchment) */
export function hC(x: number, z: number) {
  const d = coastC(z) - x;
  const mz = sstep(0, 0.13, zExt(x) - Math.abs(z));
  const m = Math.min(sstep(-0.03, 0.1, d), mz);
  let h = lerp(-0.02, 0.022, m);
  const inland = clamp01(d / 0.9);
  h += m * (0.03 * fbm(x * 3.2, z * 3.2, 1) + 0.045 * inland);
  const x0 = x0Cliff(z); h += m * 0.07 * sstep(x0 + 0.012, x0 - 0.012, x); // the mesa edge: the waterfall drops over it
  const ridge = Math.pow(1 - Math.abs(2 * fbm(x * 2.4 + 3, z * 2.4, 7, 3) - 1), 2.2);
  h += m * sstep(-1.62, -1.9, x) * 0.12 * ridge * (0.4 + 0.8 * fbm(x * 1.4, z * 1.4, 9, 2));
  // the river channel
  const rv = distPoly(riverPts, x, z); h -= m * 0.016 * Math.exp(-((rv / 0.028) ** 2));
  const e = edgeTaper(x, z);
  return lerp(Math.min(h, 0.01), h, e);
}
/** the east land's terrain height */
export function hE(x: number, z: number) {
  const d = x - coastE(z);
  const m = sstep(-0.03, 0.1, d);
  let h = lerp(-0.02, 0.02, m);
  h += m * (0.026 * fbm(x * 3, z * 3, 21) + 0.075 * sstep(0.12, 0.8, d) * (0.4 + 0.9 * fbm(x * 1.7, z * 1.7, 22, 3)));
  const dt = Math.hypot(x - TOWER.x, z - TOWER.z); h = lerp(h, 0.052, m * (1 - sstep(0.1, 0.2, dt)));
  const dr = distPoly(ROAD, x, z); h = lerp(h, Math.min(h, 0.03), m * Math.exp(-((dr / 0.04) ** 2)) * 0.5);
  const e = edgeTaper(x, z);
  return lerp(Math.min(h, 0.01), h, e);
}
export const roadDist = (x: number, z: number) => distPoly(ROAD, x, z);
export const riverDist = (x: number, z: number) => distPoly(riverPts, x, z);
export const cliffX = x0Cliff;
export const hAny = (x: number, z: number) => Math.max(hC(x, z), hE(x, z));
/** where the land is (above the water line) */
export const isLand = (x: number, z: number) => hAny(x, z) > 0.0055;

// ------------------------------------------------------------------------------------------------ colours
const C = (h: string) => new THREE.Color(h);
const cSand = C('#f0d890'), cWet = C('#d8b868'), cGrass1 = C('#8fd05a'), cGrass2 = C('#58b040'), cDeep = C('#2f8a46'), cRock = C('#9a9690'), cSnow = C('#f6f8fb'), cDirt = C('#b68a54');
const cField1 = C('#b8b060'), cField2 = C('#86a850'), cField3 = C('#b8a060'), cHill = C('#5f8c46');
export function colC(x: number, z: number, h: number, slope: number): THREE.Color {
  const d = coastC(z) - x;
  const c = cGrass2.clone();
  const n = fbm(x * 9, z * 9, 4, 3);
  c.lerp(cGrass1, sstep(0.35, 0.7, n) * 0.8);
  c.lerp(cDeep, sstep(0.45, 0.75, fbm(x * 4.5 + 9, z * 4.5, 12, 3)) * 0.65);
  c.lerp(cSand, 1 - sstep(0.05, 0.12, d + 0.012 * Math.sin(z * 30)));
  c.lerp(cWet, (1 - sstep(0.03, 0.07, d)) * 0.7);
  if (h > 0.19) c.lerp(cRock, sstep(0.19, 0.26, h) * 0.9);
  c.lerp(cRock, sstep(0.4, 0.85, slope) * 0.7);
  if (h > 0.25) c.lerp(cSnow, sstep(0.25, 0.3, h));
  const rv = riverDist(x, z); c.lerp(C('#3aa6e6'), Math.exp(-((rv / 0.02) ** 2)) * (h < 0.17 ? 0.95 : 0));
  return c;
}
export function colE(x: number, z: number, h: number, slope: number): THREE.Color {
  const d = x - coastE(z);
  const cell = fbm(x * 2.2 + 11, z * 2.2, 31, 2), b = Math.floor(cell * 6 + 0.5 * Math.sin(x * 13) + 0.5 * Math.sin(z * 17));
  const c = [cField1, cField2, cField3, cHill, cField1, cField2][((b % 6) + 6) % 6].clone();
  c.lerp(cHill, sstep(0.06, 0.12, h) * 0.8);
  c.lerp(cSand, 1 - sstep(0.05, 0.1, d));
  c.lerp(cWet, (1 - sstep(0.03, 0.07, d)) * 0.7);
  c.lerp(cRock, sstep(0.4, 0.9, slope) * 0.6);
  const rd = roadDist(x, z); c.lerp(cDirt, Math.exp(-((rd / 0.016) ** 2)) * 0.95);
  return c;
}

// ------------------------------------------------------------------------------------------------ mesh builder
export function terrainMesh(x0: number, x1: number, z0: number, z1: number, step: number, hf: (x: number, z: number) => number, cf: (x: number, z: number, h: number, slope: number) => THREE.Color, material?: THREE.Material) {
  const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array((nx + 1) * (nz + 1) * 3), idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = (j * (nx + 1) + i) * 3; pos[k] = x0 + (i / nx) * (x1 - x0); pos[k + 2] = z0 + (j / nz) * (z1 - z0); pos[k + 1] = hf(pos[k], pos[k + 2]); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal as THREE.BufferAttribute;
  for (let v = 0; v < nr.count; v++) { const c = cf(pos[v * 3], pos[v * 3 + 2], pos[v * 3 + 1], 1 - nr.getY(v)); col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  m.castShadow = m.receiveShadow = true; return m;
}

// ------------------------------------------------------------------------------------------------ painted sheets (no text anywhere)
function mkCanvas(w: number, h: number) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; }
function tex(cv: HTMLCanvasElement, aniso = 8) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; }
function rnd(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** a many-pointed decorative compass rose (a star, rings and a fleur pointer: no letters) */
export function drawRose(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, ink = '#4a2e18', fill1 = '#e6c070', fill2 = '#b04a38') {
  c.save(); c.translate(cx, cy); c.lineJoin = 'round';
  c.strokeStyle = ink; c.lineWidth = r * 0.025;
  for (const rr of [1.0, 0.86, 0.5]) { c.beginPath(); c.arc(0, 0, r * rr, 0, 7); c.stroke(); }
  for (let k = 0; k < 72; k++) { const a = (k / 72) * Math.PI * 2, l = k % 6 === 0 ? 0.14 : 0.07; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); c.lineTo(Math.cos(a) * r * (0.86 + l), Math.sin(a) * r * (0.86 + l)); c.stroke(); }
  const star = (n: number, len: number, wid: number, col: string, off: number) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + off; c.fillStyle = k % 2 ? fill1 : col; c.beginPath();
      c.moveTo(Math.cos(a) * r * len, Math.sin(a) * r * len); c.lineTo(Math.cos(a + wid) * r * len * 0.2, Math.sin(a + wid) * r * len * 0.2); c.lineTo(0, 0); c.lineTo(Math.cos(a - wid) * r * len * 0.2, Math.sin(a - wid) * r * len * 0.2); c.closePath(); c.fill(); c.stroke();
    }
  };
  star(16, 0.62, 0.38, '#8a3a2a', Math.PI / 16); star(8, 0.84, 0.3, fill2, 0); star(4, 1.0, 0.26, fill2, -Math.PI / 2);
  c.fillStyle = fill1; c.beginPath(); c.arc(0, 0, r * 0.07, 0, 7); c.fill(); c.stroke();
  // fleur-de-lis style pointer at the top (decorative, no letter)
  c.fillStyle = ink; c.beginPath(); c.moveTo(0, -r * 1.2); c.quadraticCurveTo(r * 0.12, -r * 1.07, 0, -r * 1.0); c.quadraticCurveTo(-r * 0.12, -r * 1.07, 0, -r * 1.2); c.fill();
  c.restore();
}
/** a sea serpent drawn in ink (humps rising from the water) */
export function drawSerpent(c: CanvasRenderingContext2D, x: number, y: number, s: number, flip = 1, ink = '#254a2a') {
  c.save(); c.translate(x, y); c.scale(flip * s, s); c.lineJoin = c.lineCap = 'round';
  c.fillStyle = '#5fb46a'; c.strokeStyle = ink; c.lineWidth = 3;
  for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(k * 70, 0); c.bezierCurveTo(k * 70 + 8, -46, k * 70 + 52, -46, k * 70 + 60, 0); c.bezierCurveTo(k * 70 + 48, -14, k * 70 + 18, -14, k * 70, 0); c.fill(); c.stroke(); }
  c.beginPath(); c.moveTo(-6, 0); c.bezierCurveTo(-22, -34, -38, -70, -22, -92); c.bezierCurveTo(-12, -104, 10, -98, 14, -88); c.bezierCurveTo(4, -86, -4, -72, 0, -52); c.bezierCurveTo(4, -34, 10, -18, 8, 0); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(-8, -88, 4, 0, 7); c.fill(); c.fillStyle = ink; c.beginPath(); c.arc(-7, -88, 2, 0, 7); c.fill();
  c.restore();
}

/** the sea board's painted top: shallow turquoise near both coasts, deep blue between, greyed toward the fog, ink wave marks, two roses and a serpent. */
export function paintSea(): THREE.CanvasTexture {
  const W = 2048, H = 1024, cv = mkCanvas(W, H), c = cv.getContext('2d')!;
  const im = c.createImageData(W, H);
  const shallow = [88, 214, 206], mid = [46, 150, 222], deep = [30, 96, 184], mist = [150, 170, 200];
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const x = (px / W - 0.5) * MW, z = (py / H - 0.5) * MH;
    const sh = Math.min(distE(x, z), distC(x, z)) + 0.05;
    const nz = fbm(x * 5, z * 5, 40, 3);
    const t1 = 1 - sstep(0.0, 0.2, sh + (nz - 0.5) * 0.05), t2 = sstep(0.02, 0.5, sh);
    let r = lerp(mid[0], shallow[0], t1), g = lerp(mid[1], shallow[1], t1), b = lerp(mid[2], shallow[2], t1);
    r = lerp(r, deep[0], t2 * 0.8); g = lerp(g, deep[1], t2 * 0.8); b = lerp(b, deep[2], t2 * 0.8);
    const fogK = sstep(0.55, -0.4, x) * 0.62; r = lerp(r, mist[0], fogK); g = lerp(g, mist[1], fogK); b = lerp(b, mist[2], fogK);
    // light and dark swells
    const sw = 0.5 + 0.5 * Math.sin(x * 22 + 3 * Math.sin(z * 5) + z * 9); const k = 1 + 0.05 * (sw - 0.5);
    // foam line at the shore, scalloped
    const foam = Math.exp(-(((sh - 0.024 - 0.008 * Math.sin(z * 90 + x * 40)) / 0.007) ** 2)) * (sh > -0.005 ? 1 : 0);
    const foam2 = Math.exp(-(((sh - 0.06 - 0.01 * Math.sin(z * 55)) / 0.004) ** 2)) * 0.5;
    const f = Math.max(foam, foam2);
    const o = (py * W + px) * 4; im.data[o] = lerp(r * k, 255, f); im.data[o + 1] = lerp(g * k, 255, f); im.data[o + 2] = lerp(b * k, 255, f); im.data[o + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  const R = rnd(11), X = (x: number) => (x / MW + 0.5) * W, Z = (z: number) => (z / MH + 0.5) * H, S = W / MW;
  // ink wave marks: little scalloped strokes, only on open water
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (let i = 0; i < 900; i++) {
    const x = (R() - 0.5) * MW, z = (R() - 0.5) * MH; if (Math.min(distE(x, z), distC(x, z)) < 0.05) continue;
    const mistK = sstep(0.55, -0.4, x), w = (0.05 + 0.04 * R()) * S, px = X(x), pz = Z(z);
    c.strokeStyle = `rgba(${mistK > 0.5 ? '70,100,150' : '24,70,140'},${0.55 - 0.3 * mistK})`; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(px - w, pz); c.quadraticCurveTo(px - w / 2, pz - w * 0.4, px, pz); c.quadraticCurveTo(px + w / 2, pz - w * 0.4, px + w, pz); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(px - w * 0.55, pz + 3); c.quadraticCurveTo(px - w * 0.25, pz - w * 0.12 + 3, px, pz + 3); c.stroke();
  }
  // decorative symbols (no letters): a big compass rose in the north-east sea, a small one in the south-west (under the fog), two serpents
  drawRose(c, X(0.62), Z(-0.62), 0.27 * S, '#3a2a28', '#f2dfa4', '#c25a3c');
  drawRose(c, X(-0.35), Z(0.72), 0.16 * S, '#3a2a28', '#f2dfa4', '#c25a3c');
  drawSerpent(c, X(0.15), Z(0.78), 0.55);
  drawSerpent(c, X(1.0), Z(-0.85), 0.34, -1);
  // faint latitude and longitude lines
  return tex(cv, 16);
}

/** the parchment margin round the sea (aged paper, stains, double border with ticks, corner roses; no letters) */
export function paintParchment(): THREE.CanvasTexture {
  const W = 2048, H = 1138, cv = mkCanvas(W, H), c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#e2c488'); g.addColorStop(0.5, '#ead2a0'); g.addColorStop(1, '#d9b878'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const R = rnd(5);
  for (let i = 0; i < 60; i++) { const x = R() * W, y = R() * H, r = 30 + R() * 120, gr = c.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, `rgba(150,100,40,${0.05 + 0.08 * R()})`); gr.addColorStop(1, 'rgba(150,100,40,0)'); c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(90,60,20,${0.03 + 0.05 * R()})`; c.fillRect(R() * W, R() * H, 2, 2); }
  const edge = c.createLinearGradient(0, 0, 0, H); edge.addColorStop(0, 'rgba(110,60,20,0.35)'); edge.addColorStop(0.06, 'rgba(110,60,20,0)'); edge.addColorStop(0.94, 'rgba(110,60,20,0)'); edge.addColorStop(1, 'rgba(110,60,20,0.35)'); c.fillStyle = edge; c.fillRect(0, 0, W, H);
  // the sea board sits inside: margins in px
  const mx = (W * 0.12) / (MW + 0.24) * 1, my = mx; // 0.12 m
  c.strokeStyle = '#4a2e18'; c.lineWidth = 6; c.strokeRect(mx * 0.45, my * 0.45, W - mx * 0.9, H - my * 0.9); c.lineWidth = 2.5; c.strokeRect(mx * 0.62, my * 0.62, W - mx * 1.24, H - my * 1.24);
  c.lineWidth = 2;
  for (let k = 0; k <= 40; k++) { const x = mx * 0.62 + (k / 40) * (W - mx * 1.24); for (const y of [mx * 0.45, H - mx * 0.45]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + (y < H / 2 ? 1 : -1) * mx * (k % 5 === 0 ? 0.17 : 0.09)); c.stroke(); } }
  for (let k = 0; k <= 22; k++) { const y = my * 0.62 + (k / 22) * (H - my * 1.24); for (const x of [mx * 0.45, W - mx * 0.45]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + (x < W / 2 ? 1 : -1) * mx * (k % 5 === 0 ? 0.17 : 0.09), y); c.stroke(); } }
  for (const [x, y] of [[mx * 0.5, my * 0.5], [W - mx * 0.5, my * 0.5], [mx * 0.5, H - my * 0.5], [W - mx * 0.5, H - my * 0.5]]) drawRose(c, x, y, mx * 0.34, '#3a2a28', '#f2dfa4', '#c25a3c');
  return tex(cv, 16);
}

/** soft round puff alpha (fog billboards, smoke) */
export function puffTexture(seed = 3) {
  const S = 128, cv = mkCanvas(S, S), c = cv.getContext('2d')!, im = c.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x - 63.5) / 64, v = (y - 63.5) / 64, r = Math.hypot(u, v), n = fbm(x * 0.06, y * 0.06, seed, 3);
    const a = Math.pow(Math.max(0, 1 - (r + (n - 0.5) * 0.45)), 1.5) * (1 - sstep(0.7, 0.98, r));
    const o = (y * S + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = Math.round(clamp01(a) * 255);
  }
  c.putImageData(im, 0, 0); return tex(cv, 4);
}
export function foamTexture() {
  const W = 64, H = 128, cv = mkCanvas(W, H), c = cv.getContext('2d')!, im = c.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - 31.5) / 32, n = pnoise(x * 0.16, y * 0.16, 8, 4);
    const a = clamp01(Math.pow(Math.max(0, 1 - Math.abs(u)), 0.9) * (0.35 + 1.1 * n) - 0.18);
    const o = (y * W + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = Math.round(clamp01(a) * 255);
  }
  c.putImageData(im, 0, 0); const t = tex(cv, 4); t.wrapT = THREE.RepeatWrapping; return t;
}
