// The physical toys that stand on the map table: wooden dominoes (a deterministic chain-toppling simulation), cold-war miniature rockets on
// pads with gantries (launch with smoke trails), and jewelled imperial crowns on velvet cushions (roll off and topple, or sit and glint).
// Everything is a pure function of t (and the t0 the film gives): no state is kept between frames. Units are metres, y up, the table's sea
// board is y = 0 and its origin is the middle of the sheet; map coordinates (x right, y north, from europe1914.ts) convert with toScene().
import * as THREE from 'three';
import { box, cyl, mat, sph, tor } from '../titanic/kit';
import { EUROPE } from './europe1914';
import { lonlat, powerAt, slabH } from './mapart1914';

export const W = EUROPE.W, H = EUROPE.H;
/** sheet (x right, y north) -> scene (x, z) on the table */
export const toScene = (x: number, y: number): [number, number] => [x - W / 2, H / 2 - y];
export const fromScene = (x: number, z: number): [number, number] => [x + W / 2, H / 2 - z];
/** slab top height at a sheet point (0 = open sea) */
export const groundAt = (x: number, y: number) => { const p = powerAt(x, y); return p ? slabH(p) : 0; };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const outCubic = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ================================================================================================== DOMINOES
export const DOM = { w: 0.056, h: 0.115, d: 0.022, sp: 0.06, plank: 0.007 };
export type DomMode = 'topple' | 'standing';

interface Node { p: [number, number]; f: [number, number]; parent: number; s: number; y0: number; turn: number }
/** the runs of the chain, as lon/lat waypoints; a run with `from` starts at the node nearest that waypoint (a fork: the parent falls into both) */
export interface DomRun { pts: [number, number][]; fromLL?: [number, number] }
export const DOMINO_RUNS: DomRun[] = [
  { pts: [[18.41, 43.86], [17.7, 45.2], [16.37, 48.21], [14.42, 50.08], [13.4, 52.52]] }, // Sarajevo - Vienna - Prague - Berlin
  { fromLL: [13.4, 52.52], pts: [[13.4, 52.52], [9.0, 51.6], [4.35, 50.85], [2.35, 48.86], [1.1, 49.4], [-0.14, 50.82], [-0.12, 51.5], [-2.24, 53.3], [-1.6, 54.9]] }, // Berlin - Brussels - Paris - Channel - London - Manchester - Newcastle
  { fromLL: [13.4, 52.52], pts: [[13.4, 52.52], [21.0, 52.23], [30.5, 50.45], [34.0, 53.4], [37.6, 55.75]] }, // Berlin - Warsaw - Kiev - Moscow
];

/** the physical domino run: planks on stanchions, ivory dominoes with ebony edges, the first one red lacquer */
export class Dominoes {
  readonly group = new THREE.Group();
  readonly nodes: Node[] = [];
  private pivots: THREE.Group[] = [];
  readonly children: number[][] = [];
  /** the index of the domino nearest to the lon/lat */
  nearest(lon: number, lat: number) { const [x, y] = lonlat(lon, lat); let b = 0, bd = 1e9; this.nodes.forEach((n, i) => { const d = Math.hypot(n.p[0] - x, n.p[1] - y); if (d < bd) { bd = d; b = i; } }); return b; }
  constructor(runs: DomRun[] = DOMINO_RUNS) {
    const mapRuns = runs.map((r) => ({ ...r, xy: r.pts.map(([lo, la]) => lonlat(lo, la)) }));
    for (const r of mapRuns) {
      let parent = -1, first = 0;
      if (r.fromLL) { const [fx, fy] = lonlat(r.fromLL[0], r.fromLL[1]); let bd = 1e9; this.nodes.forEach((n, i) => { const d = Math.hypot(n.p[0] - fx, n.p[1] - fy); if (d < bd) { bd = d; parent = i; } }); first = DOM.sp; }
      const pts = this.pathPoints(r.xy, DOM.sp, first);
      pts.forEach((q, k) => {
        const par = k === 0 ? parent : this.nodes.length - 1;
        let sEff = DOM.sp, turn = 0;
        if (par >= 0) {
          const pn = this.nodes[par], vx = q.p[0] - pn.p[0], vy = q.p[1] - pn.p[1], vl = Math.hypot(vx, vy) || 1;
          const cos = (vx * pn.f[0] + vy * pn.f[1]) / vl; sEff = vl * Math.max(0.55, cos); turn = Math.acos(Math.min(1, Math.max(-1, cos)));
        }
        this.nodes.push({ p: q.p, f: q.f, parent: par, s: sEff, y0: 0, turn });
      });
    }
    this.nodes.forEach((n, i) => { this.children[i] = []; void n; });
    this.nodes.forEach((n, i) => { if (n.parent >= 0) this.children[n.parent].push(i); });
    // heights: the plank rides at the highest slab under its footprint (smoothed), on stanchions over water
    const raw = this.nodes.map((n) => { let m = 0; for (const o of [-0.036, 0, 0.036]) for (const q of [-0.03, 0, 0.03]) m = Math.max(m, groundAt(n.p[0] - n.f[1] * o + n.f[0] * q, n.p[1] + n.f[0] * o + n.f[1] * q)); return m; });
    this.nodes.forEach((n, i) => {
      let m = raw[i];
      for (let o = -2; o <= 2; o++) { const j = i + o; if (j >= 0 && j < raw.length && this.near(i, j)) m = Math.max(m, raw[j] - 0.0); }
      n.y0 = m + DOM.plank + 0.001;
    });
    this.build();
  }
  private near(i: number, j: number) { const a = this.nodes[i], b = this.nodes[j]; return Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < DOM.sp * 2.6; }
  private pathPoints(xy: [number, number][], sp: number, first: number) {
    const out: { p: [number, number]; f: [number, number] }[] = [];
    let off = first;
    for (let i = 0; i + 1 < xy.length; i++) {
      const a = xy[i], b = xy[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
      let d = off;
      while (d <= len + 1e-9) { out.push({ p: [a[0] + dx * d, a[1] + dy * d], f: [dx, dy] }); d += sp; }
      off = d - len;
    }
    return out;
  }
  private build() {
    const g = this.group;
    const ebony = mat('#241a22', { rough: 0.38, flat: true }), ivory = '#f0e6c8';
    const wood = mat('#46301f', { rough: 0.85 }), post = mat('#5b3b22', { rough: 0.8 }), brass = mat('#c9a24a', { rough: 0.35, metal: 0.5, flat: false });
    const pips: Record<number, [number, number][]> = { 0: [], 1: [[0.5, 0.5]], 2: [[0.25, 0.25], [0.75, 0.75]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]], 4: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]], 5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]], 6: [[0.25, 0.2], [0.75, 0.2], [0.25, 0.5], [0.75, 0.5], [0.25, 0.8], [0.75, 0.8]] };
    const faceTex = (a: number, b: number, col: string, pipCol: string) => {
      const cv = document.createElement('canvas'); cv.width = 124; cv.height = 232; const c = cv.getContext('2d')!;
      c.fillStyle = col; c.fillRect(0, 0, 124, 232);
      for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(120,90,50,${0.02 + 0.03 * hash(i)})`; c.fillRect(hash(i * 3.1) * 124, hash(i * 5.7) * 232, 1 + 2 * hash(i), 1 + 2 * hash(i * 2)); }
      c.strokeStyle = '#241a22'; c.lineWidth = 5; c.strokeRect(2.5, 2.5, 119, 227);
      c.fillStyle = '#241a22'; c.fillRect(14, 112, 96, 7); c.fillStyle = '#c9a24a'; c.beginPath(); c.arc(62, 116, 6, 0, 7); c.fill();
      const half = (n: number, y0: number) => { for (const [px, py] of pips[n]) { c.fillStyle = pipCol; c.beginPath(); c.arc(18 + px * 88, y0 + 12 + py * 82, 9.5, 0, 7); c.fill(); } };
      half(a, 0); half(b, 118);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
    };
    const faceMats: THREE.MeshStandardMaterial[] = [];
    const pairs: [number, number][] = [[6, 6], [5, 3], [4, 2], [6, 1], [3, 3], [5, 2], [2, 0], [6, 4], [1, 1], [4, 4], [5, 5], [3, 1]];
    pairs.forEach(([a, b]) => faceMats.push(new THREE.MeshStandardMaterial({ map: faceTex(a, b, ivory, '#241a22'), roughness: 0.55 })));
    const redFace = new THREE.MeshStandardMaterial({ map: faceTex(6, 6, '#b3342f', '#f3ead0'), roughness: 0.45 });
    const redSide = mat('#7c211e', { rough: 0.4 });
    const geo = new THREE.BoxGeometry(DOM.w, DOM.h, DOM.d);
    this.nodes.forEach((n, i) => {
      const p = new THREE.Group();
      const [sx, sz] = toScene(n.p[0], n.p[1]);
      p.position.set(sx, n.y0, sz);
      p.rotation.order = 'YXZ'; p.rotation.y = Math.atan2(n.f[0], -n.f[1]); // fall direction in scene: (fx, -fy)
      const first = i === 0;
      const fm = first ? redFace : faceMats[(i * 5 + 3) % faceMats.length], fb = first ? redFace : faceMats[(i * 7 + 1) % faceMats.length], sm = first ? redSide : ebony;
      const m = new THREE.Mesh(geo, [sm, sm, sm, sm, fm, fb]); // +x -x +y -y +z -z
      m.position.set(0, DOM.h / 2, -DOM.d / 2); m.castShadow = m.receiveShadow = true; p.add(m);
      g.add(p); this.pivots.push(p);
      // the plank under this domino (from the previous pivot to this one), slanted between the two heights, on stanchions
      const pr = n.parent >= 0 ? this.nodes[n.parent] : null;
      const a = pr ? pr : { p: [n.p[0] - n.f[0] * DOM.sp * 0.35, n.p[1] - n.f[1] * DOM.sp * 0.35] as [number, number], y0: n.y0 };
      const [ax, az] = toScene(a.p[0], a.p[1]);
      const len = Math.hypot(sx - ax, sz - az), mx = (sx + ax) / 2, mz = (sz + az) / 2, my = (n.y0 + a.y0) / 2 - DOM.plank / 2 - 0.0005;
      const pl = box(DOM.w + 0.014, DOM.plank, len + 0.004, wood, mx, my, mz, g);
      pl.rotation.order = 'YXZ'; pl.rotation.y = Math.atan2(sx - ax, sz - az); pl.rotation.x = -Math.atan2(n.y0 - a.y0, len);
      // stanchion where the plank is clear of the ground
      const gy = groundAt(n.p[0], n.p[1]), gap = n.y0 - DOM.plank - gy;
      if (gap > 0.004 && i % 2 === 0) box(0.018, gap, 0.018, post, sx, gy + gap / 2, sz, g);
      void brass;
    });
    // a brass cap on the pivot of the very first domino? no: the first one is a red lacquer piece, nothing else
    g.traverse((o) => { const q = o as THREE.Mesh; if (q.isMesh) { q.castShadow = true; q.receiveShadow = true; } });
  }

  /** The chain as a deterministic plan (no solver, so it is exact at any t). Each domino is an inverted pendulum, theta'' = k (sin th - (d/h) cos th),
   *  k = 3g/2h. Pushed past its tipping angle tip = d/h with angular speed v it falls freely: theta = tip + (v/w) sinh(w tau), w = sqrt(k).
   *  Before that its neighbour pushes it (the angle where the neighbour's top touches its back face, push()); when it crosses `tip` it takes
   *  62 % of the lever-amplified speed. A fallen domino then RESTS ON its neighbour: theta = min(free fall, thmax(neighbour)), thmax = the angle
   *  at which its top touches the neighbour's back face. The last dominoes land flat with one small bounce. */
  private plan() {
    if (this.pl) return this.pl;
    const { h, d } = DOM, w = Math.sqrt((3 * 9.81) / (2 * h)), tip = d / h, N = this.nodes.length, ETA = 0.62, V0 = 2.2, T0 = 0.07;
    const Tt = new Float64Array(N), v = new Float64Array(N), thI = new Float64Array(N); Tt[0] = T0; v[0] = V0;
    for (let i = 0; i < N; i++) for (const c of this.children[i]) {
      const s = this.nodes[c].s, dd = Math.asin(Math.max(-1, Math.min(1, (s * Math.cos(tip) - d) / h))); thI[c] = tip + dd; // parent angle when the child is at tip
      const tau = Math.asinh((dd * w) / v[i]) / w;
      const lever = (h * Math.cos(dd)) / (h * Math.cos(dd) - s * Math.sin(tip));
      Tt[c] = Tt[i] + tau; v[c] = ETA * lever * v[i] * Math.cosh(w * tau);
    }
    this.pl = { w, tip, Tt, v, T0, thI };
    return this.pl;
  }
  private pl: { w: number; tip: number; Tt: Float64Array; v: Float64Array; T0: number; thI: Float64Array } | null = null;
  /** seconds after the tap when domino i crosses its tipping angle */
  tipTime(i: number) { return this.plan().Tt[i]; }
  /** seconds from the tap until the last domino starts to fall, and until it has all settled */
  duration() { const p = this.plan(); const start = Math.max(...p.Tt); return { start, end: start + 0.9 }; }
  private push(tp: number, s: number) {
    const { h, d } = DOM, g = (ph: number) => h * Math.sin(tp - ph) - s * Math.cos(ph) + d;
    if (g(0) <= 0) return 0;
    if (g(tp) > 0) return tp;
    let lo = 0, hi = tp; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (g(m) > 0) lo = m; else hi = m; }
    return hi;
  }
  /** the free-fall angle of domino i: pushed by its parent's free angle, then its own fall (ignores its children) */
  private freeAngle(i: number, u: number): number {
    const p = this.plan(), tau = u - p.Tt[i], par = this.nodes[i].parent;
    let a = 0;
    if (tau >= 0) a = p.tip + (p.v[i] / p.w) * Math.sinh(Math.min(25, p.w * tau));
    else if (par < 0) a = p.tip * Math.pow(Math.max(0, u) / p.T0, 2);
    if (par >= 0) a = Math.max(a, this.push(Math.min(this.freeAngle(par, u), p.thI[i]), this.nodes[i].s));
    return a;
  }
  /** angle (rad) of domino i at u seconds after the tap */
  angleAt(i: number, u: number): number {
    if (u <= 0) return 0;
    const { h, d } = DOM, gnd = Math.PI / 2 - 0.035;
    let a = this.freeAngle(i, u);
    if (a >= gnd && this.children[i].length === 0) { const tl = this.landT(i); a = u > tl ? gnd - 0.05 * Math.exp(-(u - tl) * 9) * Math.abs(Math.sin((u - tl) * 17)) : gnd; }
    for (const c of this.children[i]) { const phi = this.angleAt(c, u), s = this.nodes[c].s; a = Math.min(a, phi + Math.asin(Math.max(-1, Math.min(1, (s * Math.cos(phi) - d) / h)))); }
    return Math.min(a, gnd);
  }
  private landT(i: number) { const p = this.plan(); return p.Tt[i] + Math.asinh(((Math.PI / 2 - 0.035 - p.tip) * p.w) / p.v[i]) / p.w; }
  /** the index of the domino at the front of the wave at u seconds (a fractional index along the main run) */
  frontIndex(u: number) { let f = 0; for (let i = 0; i < this.nodes.length; i++) if (this.angleAt(i, u) > 0.12) f = i; return f; }
  /** pose the chain: mode 'topple' (the tap is at t0; `tempo` stretches time, 0.5 = half speed) or 'standing' (a gentle idle) */
  update(t: number, t0: number, mode: DomMode, tempo = 1) {
    const u = (t - t0) * tempo;
    this.pivots.forEach((p, i) => {
      if (mode === 'standing') { p.rotation.x = 0.0105 * Math.sin(t * 1.15 + i * 0.55) + 0.004 * Math.sin(t * 2.3 + i * 1.7); return; }
      const a = this.angleAt(i, u);
      // a fallen chain keeps a hair of life: the leaning dominoes settle (a decaying micro rock after they land)
      p.rotation.x = a;
    });
  }
}

// ================================================================================================== ROCKETS
export type RocketMode = 'standing' | 'launch';
export interface RocketSite { lon: number; lat: number; kind: 0 | 1 | 2; name: string; dir: number }
export const ROCKET_SITES: RocketSite[] = [
  { lon: 28.5, lat: 54.6, kind: 0, name: 'Belarus (Russia)', dir: 0.5 },
  { lon: 35.5, lat: 49.2, kind: 1, name: 'Kharkov (Russia)', dir: -0.8 },
  { lon: 39.8, lat: 52.3, kind: 2, name: 'Voronezh (Russia)', dir: 0.3 },
  { lon: 2.0, lat: 46.2, kind: 1, name: 'Berry (France)', dir: 2.4 },
  { lon: -3.6, lat: 40.2, kind: 0, name: 'Castile (Spain)', dir: 1.2 },
  { lon: 15.6, lat: 58.3, kind: 2, name: 'Sweden', dir: -2.2 },
];
interface Puff { m: THREE.Mesh }
/** one soft thin wisp texture (narrow head, spreading foot, wobbling edge, mottled): billboards, no ink, soft alpha (after titanic2 partD's Wisps) */
let wispTex: THREE.CanvasTexture | null = null;
function wispTexture() {
  if (wispTex) return wispTex;
  const cv = document.createElement('canvas'); cv.width = 96; cv.height = 192;
  const g = cv.getContext('2d')!, im = g.createImageData(96, 192);
  const hs = (x: number, y: number) => { const q = Math.sin(x * 127.1 + y * 311.7 + 5) * 43758.5453; return q - Math.floor(q); };
  const vn = (x: number, y: number) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return hs(ix, iy) * (1 - fx) * (1 - fy) + hs(ix + 1, iy) * fx * (1 - fy) + hs(ix, iy + 1) * (1 - fx) * fy + hs(ix + 1, iy + 1) * fx * fy; };
  for (let y = 0; y < 192; y++) for (let x = 0; x < 96; x++) {
    const v = y / 191, u = (x - 47.5) / 48;
    const wid = 0.42 + 0.5 * Math.pow(v, 0.8) * (0.75 + 0.5 * vn(v * 4, 3)) + (vn(v * 6, 9) - 0.5) * 0.25;
    const edge = Math.max(0, 1 - Math.abs(u) / Math.max(0.12, wid));
    const along = Math.min(1, v * 5) * (1 - Math.pow(Math.max(0, (v - 0.82) / 0.18), 2));
    const a = Math.pow(edge, 1.7) * along * (0.3 + 0.7 * vn(x * 0.11 + 3, y * 0.07 + 8));
    const k = (y * 96 + x) * 4; im.data[k] = 245; im.data[k + 1] = 240; im.data[k + 2] = 250; im.data[k + 3] = Math.round(Math.min(1, a) * 255);
  }
  g.putImageData(im, 0, 0);
  wispTex = new THREE.CanvasTexture(cv); wispTex.colorSpace = THREE.SRGBColorSpace;
  return wispTex;
}
const NO_INK = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
export class Rockets {
  readonly group = new THREE.Group();
  readonly pos: THREE.Vector3[] = [];
  private rk: { g: THREE.Group; arm: THREE.Group; flame: THREE.Group; fo: THREE.Mesh; fi: THREE.Mesh; base: THREE.Vector3; kind: number; dir: number; trail: Puff[]; ground: Puff[]; vent: Puff[]; hgt: number }[] = [];
  readonly gap = 0.55; // seconds between launches
  constructor(sites: RocketSite[] = ROCKET_SITES) {
    const white = mat('#f1ece0', { rough: 0.5, flat: false }), red = mat('#c63a2e', { rough: 0.45, flat: false }), black = mat('#2a2530', { rough: 0.5, flat: false });
    const steel = mat('#8e93a0', { rough: 0.4, metal: 0.5, flat: false }), dark = mat('#3a3640', { rough: 0.5, metal: 0.4 }), concrete = mat('#a9a4a0', { rough: 0.95 });
    const orange = mat('#e07a2c', { rough: 0.6 }), cream = mat('#e8e1d0', { rough: 0.7 });
    const flameO = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a1c').multiplyScalar(1.5) });
    const flameI = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0a0').multiplyScalar(2.2) });
    const pGeo = new THREE.PlaneGeometry(1, 1);
    const lathe = (pts: [number, number][], m: THREE.Material, seg = 20) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m); o.castShadow = o.receiveShadow = true; return o; };
    sites.forEach((s, idx) => {
      const [x, y] = lonlat(s.lon, s.lat), [sx, sz] = toScene(x, y), gy = groundAt(x, y);
      const g = new THREE.Group(); g.position.set(sx, gy, sz); g.rotation.y = s.dir; this.group.add(g);
      // pad: a round concrete slab with a burnt flame ring and four hold-down clamps
      cyl(0.078, 0.082, 0.012, concrete, 0, 0.006, 0, 28, g);
      cyl(0.036, 0.036, 0.0015, dark, 0, 0.0125, 0, 24, g);
      tor(0.06, 0.0035, orange, 0, 0.0125, 0, g, 28).rotation.x = Math.PI / 2;
      for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2 + Math.PI / 4; box(0.012, 0.02, 0.008, steel, Math.cos(a) * 0.026, 0.022, Math.sin(a) * 0.026, g).rotation.y = -a; }
      // the rocket (three kinds: V2-style checker, tall two-stage, strap-on boosters)
      const R = new THREE.Group(); R.position.set(0, 0.02, 0); g.add(R);
      const hgt = s.kind === 1 ? 0.27 : s.kind === 2 ? 0.23 : 0.2, rb = s.kind === 1 ? 0.0155 : 0.0185;
      const body: [number, number][] = [[0.0, 0], [0.0065, 0], [0.011, 0.018]];
      R.add(lathe(body, dark, 16)); // nozzle bell
      if (s.kind === 0) {
        R.add(lathe([[rb, 0.018], [rb, 0.07], [rb * 0.99, 0.0705]], white, 24));
        R.add(lathe([[rb * 1.005, 0.07], [rb * 1.005, 0.095]], black, 24));
        R.add(lathe([[rb, 0.095], [rb, 0.135]], white, 24));
        R.add(lathe([[rb, 0.135], [rb * 0.92, 0.152], [rb * 0.72, 0.17], [rb * 0.42, 0.186], [rb * 0.1, 0.198], [0, 0.2]], red, 24));
      } else if (s.kind === 1) {
        R.add(lathe([[rb, 0.018], [rb, 0.1]], white, 24));
        R.add(lathe([[rb * 1.004, 0.1], [rb * 1.004, 0.112]], red, 24));
        R.add(lathe([[rb * 0.86, 0.112], [rb * 0.86, 0.19]], white, 24));
        R.add(lathe([[rb * 0.86, 0.19], [rb * 0.78, 0.215], [rb * 0.55, 0.245], [rb * 0.2, 0.265], [0, 0.27]], red, 24));
        R.add(lathe([[rb * 0.9, 0.19], [rb * 0.9, 0.194]], black, 24));
      } else {
        R.add(lathe([[rb, 0.018], [rb, 0.15]], white, 24));
        R.add(lathe([[rb, 0.15], [rb * 0.8, 0.185], [rb * 0.4, 0.215], [0, 0.23]], red, 24));
        for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2 + 0.4, bx = Math.cos(a) * (rb + 0.0105), bz = Math.sin(a) * (rb + 0.0105); const b = new THREE.Group(); b.position.set(bx, 0, bz); b.add(lathe([[0, 0.01], [0.0085, 0.02], [0.0105, 0.04], [0.0105, 0.1], [0.008, 0.125], [0.003, 0.138], [0, 0.14]], q % 2 ? white : cream, 16)); b.add(lathe([[0.0105, 0.1], [0.008, 0.125], [0.003, 0.138], [0, 0.14]], red, 16)); R.add(b); }
        R.add(lathe([[rb * 1.004, 0.1], [rb * 1.004, 0.114]], black, 24));
      }
      // fins: four flat trapezoids
      const finShape = new THREE.Shape(); finShape.moveTo(0, 0); finShape.lineTo(0.026, -0.004); finShape.lineTo(0.026, 0.0); finShape.lineTo(0.0, 0.052); finShape.closePath();
      for (let q = 0; q < 4; q++) { const f = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.0035, bevelEnabled: false }), red); f.castShadow = f.receiveShadow = true; const a = (q * Math.PI) / 2; const fg = new THREE.Group(); fg.rotation.y = a; f.position.set(rb - 0.001, 0.006, -0.00175); fg.add(f); R.add(fg); }
      // flame
      const flame = new THREE.Group(); R.add(flame);
      const flameProf = (L: number, w: number): THREE.Vector2[] => [[0.0, 0.0], [0.9, 0.0], [1.0, 0.16], [0.82, 0.42], [0.5, 0.7], [0.18, 0.92], [0.0, 1.0]].map(([r, y]) => new THREE.Vector2(r * w, -y * L));
      const fo = new THREE.Mesh(new THREE.LatheGeometry(flameProf(0.13, 0.0135), 14), flameO), fi = new THREE.Mesh(new THREE.LatheGeometry(flameProf(0.085, 0.0075), 12), flameI);
      const glowM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a30').multiplyScalar(1.2), transparent: true, opacity: 0.32, depthWrite: false });
      const fg2 = new THREE.Mesh(new THREE.LatheGeometry(flameProf(0.16, 0.021), 14), glowM); fg2.layers.set(1); fg2.castShadow = false; flame.add(fg2);
      flame.add(fo, fi); flame.position.y = 0.004; flame.visible = false;
      fo.castShadow = fi.castShadow = false; fo.layers.set(1); fi.layers.set(1); // layer 1: drawn in colour but not in the ink pass (a flame has no outline)
      // the gantry: two posts, cross braces, a platform, and a swing arm that retracts at ignition
      const gt = new THREE.Group(); gt.position.set(0.05, 0, 0); g.add(gt);
      const tallH = hgt * 0.92 + 0.02;
      for (const [px, pz] of [[-0.009, -0.009], [0.009, -0.009], [-0.009, 0.009], [0.009, 0.009]]) box(0.0032, tallH, 0.0032, red, px, tallH / 2 + 0.012, pz, gt);
      for (let lv = 0; lv < 7; lv++) { const yy = 0.02 + lv * (tallH / 7); for (const [rx, rz, w, d2] of [[0, -0.009, 0.021, 0.002], [0, 0.009, 0.021, 0.002], [-0.009, 0, 0.002, 0.021], [0.009, 0, 0.002, 0.021]]) box(w, 0.0024, d2, cream, rx, yy + 0.012, rz, gt); const dg = box(0.0022, 0.03, 0.0022, cream, 0, yy + 0.027, 0.009, gt); dg.rotation.x = lv % 2 ? 0.6 : -0.6; }
      box(0.03, 0.003, 0.03, steel, 0, tallH + 0.014, 0, gt); box(0.022, 0.004, 0.022, red, 0, tallH + 0.018, 0, gt);
      sph(0.0036, mat('#ffd36a', { emissive: '#ffc040', ei: 1.0 }), 0, tallH + 0.024, 0, gt, 10, 6);
      const arm = new THREE.Group(); arm.position.set(-0.009, hgt * 0.62 + 0.02, 0); gt.add(arm);
      box(0.05, 0.004, 0.006, steel, -0.0225, 0, 0, arm); box(0.004, 0.004, 0.012, red, -0.046, 0, 0, arm);
      // smoke pools
      const trail: Puff[] = [], ground: Puff[] = [], vent: Puff[] = [];
      const mk = (arr: Puff[], n: number) => { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ map: wispTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.userData.normalMaterial = NO_INK; m.renderOrder = 40; m.frustumCulled = false; m.visible = false; this.group.add(m); arr.push({ m }); } };
      mk(trail, 34); mk(ground, 12); mk(vent, 3);
      this.rk.push({ g, arm, flame, fo, fi, base: new THREE.Vector3(sx, gy + 0.02, sz), kind: s.kind, dir: s.dir, trail, ground, vent, hgt });
      this.pos.push(new THREE.Vector3(sx, gy + 0.02 + hgt / 2, sz));
      void R; (g.userData as { R?: THREE.Group }).R = R;
    });
  }
  /** the rocket's height above its pad (m) at tau seconds after its own ignition */
  private rise(tau: number) { const s = Math.max(0, tau - 0.55); return 0.5 * 0.7 * s * s + 0.02 * s; }
  private rocketPoseAtTau(i: number, tau: number) {
    const r = this.rk[i], y = this.rise(tau), s = Math.max(0, tau - 0.55), beta = Math.min(0.28, 0.09 * Math.pow(s, 1.4)), off = y * Math.sin(beta) * 0.5;
    return { p: new THREE.Vector3(r.base.x + Math.cos(r.dir) * off, r.base.y + y, r.base.z - Math.sin(r.dir) * off), tilt: beta };
  }
  /** where rocket i is at t (scene, table frame) in mode 'launch' with the first ignition at t0, and its tilt */
  rocketPose(i: number, t: number, t0: number) { return this.rocketPoseAtTau(i, t - t0 - i * this.gap); }
  private cam: THREE.Camera | null = null;
  /** shape one wisp: w x h metres, alpha, a small roll; billboarded to the camera */
  private wisp(p: Puff, w: number, h: number, alpha: number, roll = 0) {
    p.m.scale.set(Math.max(1e-4, w), Math.max(1e-4, h), 1); (p.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, alpha);
    if (this.cam) p.m.quaternion.copy(this.cam.quaternion); p.m.rotateZ(roll);
  }
  update(t: number, t0: number, mode: RocketMode, cam?: THREE.Camera) {
    if (cam) this.cam = cam;
    this.rk.forEach((r, i) => {
      const R = (r.g.userData as { R: THREE.Group }).R;
      const launch = mode === 'launch', tau = t - t0 - i * this.gap;
      const hide = (arr: Puff[]) => arr.forEach((p) => (p.m.visible = false));
      if (!launch || tau < 0) {
        R.position.set(0, 0.02, 0); R.rotation.set(0, 0, 0); R.visible = true; r.flame.visible = false; r.arm.rotation.y = 0;
        // standing: a pad lamp's warmth is in the material; the vent breathes three tiny wisps on a slow loop
        hide(r.trail); hide(r.ground);
        r.vent.forEach((p, k) => { const u = ((t * 0.32 + k / 3 + i * 0.17) % 1), sc = 0.004 + 0.0075 * u; p.m.visible = u < 0.95; this.wisp(p, sc * 2.2, sc * 7, 0.4 * (1 - ss(0.55, 0.95, u)) * ss(0, 0.15, u), 0.15 * Math.sin(k)); p.m.position.set(r.base.x + 0.026 * Math.cos(r.dir) - 0.05 * 0 + 0.0, r.base.y + 0.07 + u * 0.05, r.base.z + 0.026 * Math.sin(r.dir)); p.m.position.x += 0.003 * Math.sin(u * 5 + k); });
        return;
      }
      hide(r.vent);
      // ignition 0..0.55: the rocket shakes, the flame grows, the arm swings away; then it climbs with the gravity-turn tilt
      const pose = this.rocketPose(i, t, t0);
      const shake = tau < 1.2 ? 0.0012 * Math.sin(tau * 90 + i) * ss(0, 0.3, tau) * (1 - ss(0.5, 1.2, tau)) : 0;
      R.position.set(pose.p.x - r.g.position.x + shake, pose.p.y - r.g.position.y, pose.p.z - r.g.position.z - shake * 0.6);
      // the group g is yawed by dir: express the offset in its frame
      const c = Math.cos(-r.dir), sn = Math.sin(-r.dir); const lx = R.position.x * c + R.position.z * sn, lz = -R.position.x * sn + R.position.z * c; R.position.x = lx; R.position.z = lz;
      R.rotation.order = 'ZYX'; R.rotation.set(0, 0.9 * Math.max(0, tau - 0.55), -pose.tilt);
      R.visible = pose.p.y < 4.5;
      r.flame.visible = tau > 0.05 && R.visible;
      const fl = ss(0.05, 0.5, tau) * (0.85 + 0.15 * Math.sin(t * 77 + i * 3) + 0.08 * Math.sin(t * 131));
      r.flame.scale.set(0.8 + 0.35 * fl + 0.1 * Math.sin(t * 61 + i), 0.2 + 1.0 * fl, 0.8 + 0.35 * fl + 0.1 * Math.sin(t * 53 + i * 2)); r.flame.rotation.z = 0.05 * Math.sin(t * 43 + i);
      r.arm.rotation.y = ss(0.1, 0.55, tau) * 1.25;
      // ground cloud: a ring of puffs rolling out over the slab for the first two seconds
      r.ground.forEach((p, k) => {
        const te = 0.08 + k * 0.16, u = (tau - te) / 2.6;
        if (u <= 0 || u >= 1) { p.m.visible = false; return; }
        const a = k * 2.399 + i, rr = 0.02 + 0.13 * outCubic(u) * (0.7 + 0.5 * hash(k + i * 9));
        p.m.visible = true; p.m.position.set(r.base.x + Math.cos(a) * rr, r.base.y - 0.008 + 0.016 + 0.028 * Math.sin(Math.PI * Math.min(1, u * 1.3)) + 0.012 * hash(k * 3), r.base.z + Math.sin(a) * rr);
        this.wisp(p, (0.05 + 0.13 * outCubic(u)) * (0.8 + 0.5 * hash(k)), 0.03 + 0.05 * outCubic(u), 0.55 * (1 - ss(0.45, 1, u)) * ss(0, 0.08, u), 1.5708 + 0.3 * Math.sin(k + i));
      });
      // the trail: puffs shed from the nozzle every 1/16 s, growing, drifting up, shrinking away
      const n = r.trail.length, life = 2.1, rate = 16;
      const k0 = Math.floor((tau - 0.45) * rate);
      for (let j = 0; j < n; j++) {
        const kk = k0 - j, te = 0.45 + kk / rate, u = (tau - te) / life;
        const p = r.trail[kk % n < 0 ? (kk % n) + n : kk % n];
        if (kk < 0 || u < 0 || u >= 1 || te < 0.45) { p.m.visible = false; continue; }
        const pe = this.rocketPoseAtTau(i, te).p;
        const w = hash(kk * 1.7 + i * 11), a = w * 6.283;
        p.m.visible = true;
        p.m.position.set(pe.x + Math.cos(a) * 0.03 * u + 0.02 * u * Math.cos(r.dir), pe.y - 0.012 + 0.025 * u, pe.z + Math.sin(a) * 0.03 * u - 0.02 * u * Math.sin(r.dir));
        { const sz = (0.016 + 0.05 * outCubic(Math.min(1, u * 1.5))) * (0.75 + 0.6 * w); this.wisp(p, sz, sz * 2.8, 0.6 * (1 - ss(0.4, 1, u)) * ss(0, 0.06, u), (w - 0.5) * 0.7); }
      }
    });
  }
}

// ================================================================================================== CROWNS
export type CrownMode = 'on' | 'fall';
export type CrownKind = 'ah' | 'de' | 'ru' | 'ot';
export interface CrownSite { lon: number; lat: number; kind: CrownKind; name: string }
export const CROWN_SITES: CrownSite[] = [
  { lon: 14.6, lat: 46.5, kind: 'ah', name: 'Austria-Hungary' },
  { lon: 9.4, lat: 53.35, kind: 'de', name: 'Germany' },
  { lon: 31.4, lat: 59.55, kind: 'ru', name: 'Russia' },
  { lon: 29.6, lat: 38.6, kind: 'ot', name: 'Ottoman Empire' },
];
const CR = { rb: 0.056, pillowR: 0.086, pillowH: 0.03 };
const PILLOW_TOP = 0.0426; // the crown's base rests here, on top of the cushion (cushion centre 0.0186, half height 0.027, sunk 3 mm)
export class Crowns {
  readonly group = new THREE.Group();
  readonly pos: THREE.Vector3[] = [];
  private cr: { g: THREE.Group; crown: THREE.Group; base: THREE.Vector3; kind: CrownKind; jewels: THREE.MeshStandardMaterial[]; sim: { y: Float32Array; s: Float32Array; a: Float32Array }; dir: number; goldMat: THREE.MeshStandardMaterial; tl: number }[] = [];
  readonly gap = 0.6;
  constructor(sites: CrownSite[] = CROWN_SITES) {
    const velvet = mat('#7d1428', { rough: 1, flat: false }), cord = mat('#d9a93a', { rough: 0.35, metal: 0.4, flat: false });
    sites.forEach((s, idx) => {
      const [x, y] = lonlat(s.lon, s.lat), [sx, sz] = toScene(x, y), gy = groundAt(x, y);
      const g = new THREE.Group(); g.position.set(sx, gy, sz); this.group.add(g);
      // the cushion: a squat velvet pillow with a gold cord and four tassels
      const pil = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14), velvet); pil.scale.set(CR.pillowR, CR.pillowH * 0.9, CR.pillowR); pil.position.y = CR.pillowH * 0.62; pil.castShadow = pil.receiveShadow = true; g.add(pil);
      tor(CR.pillowR * 0.93, 0.0032, cord, 0, CR.pillowH * 0.62, 0, g, 40).rotation.x = Math.PI / 2;
      for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2 + Math.PI / 4, tx = Math.cos(a) * CR.pillowR * 0.93, tz = Math.sin(a) * CR.pillowR * 0.93; sph(0.007, cord, tx, CR.pillowH * 0.55, tz, g, 10, 8); const tc = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.017, 10), cord); tc.position.set(tx * 1.06, CR.pillowH * 0.3, tz * 1.06); tc.rotation.x = Math.PI; tc.castShadow = true; g.add(tc); }
      const { crown, jewels, gold } = this.buildCrown(s.kind);
      crown.position.y = PILLOW_TOP;
      g.add(crown);
      // the roll-off: choose the direction to the nearest edge of the crown's own slab and pre-simulate the whole fall
      const home = powerAt(x, y);
      let bestD = 9, bestA = 0;
      for (let a = 0; a < 24; a++) { const an = (a / 24) * Math.PI * 2; let dd = 0; for (; dd < 1.2; dd += 0.004) if (powerAt(x + Math.cos(an) * dd, y + Math.sin(an) * dd) !== home) break; if (dd < bestD) { bestD = dd; bestA = an; } }
      const dirScene = Math.atan2(Math.cos(bestA), -Math.sin(bestA)); // scene heading from the sheet's (cos, sin)
      const D = bestD + 0.16, vmax = Math.min(0.7, Math.max(0.22, D / 1.25));
      const top = gy + PILLOW_TOP;
      const dtS = 1 / 120, n = 840;
      const ys = new Float32Array(n), ss_ = new Float32Array(n), as = new Float32Array(n);
      let sPos = 0, yv = 0, yPos = PILLOW_TOP, vS = 0;
      const terrain = (sd: number) => { if (sd < CR.pillowR * 0.9) return PILLOW_TOP; return groundAt(x + Math.cos(bestA) * sd, y + Math.sin(bestA) * sd) - gy; };
      for (let k = 0; k < n; k++) {
        const tt = k * dtS, tRoll = 0.6;
        if (tt > tRoll) vS = vmax * ss(tRoll, tRoll + 0.5, tt) * Math.exp(-Math.max(0, tt - tRoll - 0.5) / 1.25) * (1 - ss(2.0, 3.4, tt));
        sPos += vS * dtS;
        const tg = terrain(sPos);
        yv -= 9.81 * dtS; yPos += yv * dtS;
        if (yPos <= tg) { yPos = tg; yv = yv < -0.3 ? -yv * 0.22 : 0; }
        ys[k] = yPos; ss_[k] = sPos; as[k] = tt;
      }
      this.cr.push({ g, crown, base: new THREE.Vector3(sx, gy, sz), kind: s.kind, jewels, sim: { y: ys, s: ss_, a: as }, dir: dirScene, goldMat: gold, tl: bestD });
      this.pos.push(new THREE.Vector3(sx, top + 0.05, sz));
      void idx;
    });
  }
  private buildCrown(kind: CrownKind) {
    const c = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: '#e8b53a', metalness: 0.6, roughness: 0.3, emissive: '#7a4a05', emissiveIntensity: 0.3 });
    const jewelMats: THREE.MeshStandardMaterial[] = [];
    const jm = (col: string, em: string) => { const m = new THREE.MeshStandardMaterial({ color: col, emissive: em, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.1, flatShading: true }); jewelMats.push(m); return m; };
    const ruby = jm('#d12b3d', '#c01028'), emerald = jm('#2a9d5c', '#0f8a4a'), sapphire = jm('#2b5fd1', '#1c48c0'), pearl = new THREE.MeshStandardMaterial({ color: '#fbf4ea', roughness: 0.25, emissive: '#fff3dc', emissiveIntensity: 0.2 });
    const velvet = mat('#7d1428', { rough: 1, flat: false });
    const add = (o: THREE.Object3D, p?: THREE.Object3D) => { (p ?? c).add(o); o.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
    const rb = CR.rb;
    // the band: a lathe ring with rolled moulding top and bottom
    const prof = [[rb - 0.004, 0], [rb + 0.0015, 0], [rb + 0.003, 0.004], [rb + 0.003, 0.03], [rb + 0.0005, 0.0345], [rb - 0.004, 0.0345]].map(([r, y]) => new THREE.Vector2(r, y));
    const band = new THREE.Mesh(new THREE.LatheGeometry(prof, 36), gold); band.material = gold; (gold as THREE.MeshStandardMaterial).side = THREE.DoubleSide; add(band);
    for (const yy of [0.003, 0.0325]) add(tor(rb + 0.0015, 0.0029, gold, 0, yy, 0, undefined, 36)).rotation.x = Math.PI / 2;
    // jewels round the band, a pearl above each
    for (let q = 0; q < 10; q++) { const a = (q / 10) * Math.PI * 2, jx = Math.cos(a) * (rb + 0.003), jz = Math.sin(a) * (rb + 0.003); const m = [ruby, emerald, sapphire, ruby, sapphire][q % 5]; const j = q % 2 ? new THREE.Mesh(new THREE.OctahedronGeometry(0.0078, 0), m) : new THREE.Mesh(new THREE.SphereGeometry(0.0068, 12, 8), m); if (q % 2) j.scale.set(0.85, 1.3, 0.85); j.position.set(jx, 0.0175, jz); j.lookAt(jx * 3, 0.0175, jz * 3); add(j); }
    // crown points (alternating tall/short) with pearl tips, ahead of the arches
    const npts = 10;
    for (let q = 0; q < npts; q++) { const a = (q / npts) * Math.PI * 2 + Math.PI / npts, tall = q % 2 === 0, hh = tall ? 0.03 : 0.019; const cone = new THREE.Mesh(new THREE.ConeGeometry(0.0095, hh, 4), gold); cone.rotation.y = Math.PI / 4; cone.position.set(Math.cos(a) * (rb - 0.001), 0.0345 + hh / 2, Math.sin(a) * (rb - 0.001)); add(cone); const pe = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 10, 8), pearl); pe.position.set(Math.cos(a) * (rb - 0.001), 0.0345 + hh + 0.002, Math.sin(a) * (rb - 0.001)); add(pe); }
    // the velvet cap showing under the arches
    const cap = new THREE.Mesh(new THREE.SphereGeometry(rb - 0.004, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), velvet); cap.scale.set(1, 0.78, 1); cap.position.y = 0.03; add(cap);
    let topY = 0.03 + (rb - 0.004) * 0.78;
    if (kind === 'ru') {
      // a pointed gold dome (a cap of Monomakh) on an ermine band: no arches
      for (const o of c.children.slice()) if ((o as THREE.Mesh).geometry instanceof THREE.ConeGeometry || ((o as THREE.Mesh).material === pearl)) c.remove(o);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(rb - 0.003, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), gold); dome.scale.set(1, 1.05, 1); dome.position.y = 0.032; add(dome);
      for (let q = 0; q < 8; q++) { const a = (q / 8) * Math.PI * 2; const rib = tor(rb - 0.003, 0.0022, gold, 0, 0.032, 0, undefined, 28); rib.rotation.y = a; rib.rotation.x = 0; rib.scale.set(1, 1.05, 1); void rib; c.remove(rib); }
      const fur = new THREE.Mesh(new THREE.TorusGeometry(rb + 0.002, 0.0085, 10, 40), mat('#f4efe6', { rough: 1, flat: false })); fur.rotation.x = Math.PI / 2; fur.position.y = 0.0325; add(fur);
      for (let q = 0; q < 14; q++) { const a = (q / 14) * Math.PI * 2; const sp = new THREE.Mesh(new THREE.SphereGeometry(0.0034, 6, 5), mat('#1f1822')); sp.scale.set(1, 0.5, 1); sp.position.set(Math.cos(a) * (rb + 0.0025), 0.0402, Math.sin(a) * (rb + 0.0025)); add(sp); }
      for (let q = 0; q < 6; q++) { const a = (q / 6) * Math.PI * 2 + 0.3; const j = new THREE.Mesh(new THREE.OctahedronGeometry(0.0075, 0), [ruby, emerald, sapphire][q % 3]); j.position.set(Math.cos(a) * (rb - 0.006) * 0.82, 0.062, Math.sin(a) * (rb - 0.006) * 0.82); j.scale.set(0.9, 1.3, 0.9); add(j); }
      topY = 0.032 + (rb - 0.003) * 1.05;
    } else {
      // two crossed arches, flattened a little
      for (const ry of [0, Math.PI / 2]) { const arch = new THREE.Mesh(new THREE.TorusGeometry(rb - 0.002, 0.0052, 8, 30, Math.PI), gold); arch.rotation.y = ry; arch.scale.set(1, 0.78, 1); arch.position.y = 0.0335; add(arch); const jr = new THREE.Mesh(new THREE.OctahedronGeometry(0.0068, 0), ry ? sapphire : emerald); jr.position.set(ry ? 0 : (rb - 0.002) * 0.7, 0.0335 + (rb - 0.002) * 0.78 * 0.714, ry ? (rb - 0.002) * 0.7 : 0); add(jr); }
    }
    // orb and cross (a crescent on the Ottoman crown)
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 16, 12), gold); orb.position.y = topY + 0.006; add(orb);
    add(tor(0.0115, 0.0018, gold, 0, topY + 0.006, 0, undefined, 18)).rotation.x = Math.PI / 2;
    if (kind === 'ot') {
      const cres = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0028, 8, 22, Math.PI * 1.55), gold); cres.rotation.z = -Math.PI * 0.275 + Math.PI / 2 * 0; cres.position.set(0, topY + 0.027, 0); add(cres);
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.0052, 0), pearl); st.position.set(0.0085, topY + 0.0275, 0); add(st);
    } else {
      const cross = new THREE.Group(); cross.position.y = topY + 0.0175;
      add(box(0.0052, 0.024, 0.0052, gold, 0, 0.012, 0), cross); add(box(0.0165, 0.0052, 0.0052, gold, 0, 0.0155, 0), cross);
      const tipJ = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), ruby); tipJ.position.set(0, 0.0245, 0); add(tipJ, cross);
      if (kind === 'ah') cross.rotation.z = 0.2; // the Holy Crown's famous bent cross
      add(cross);
    }
    return { crown: c, jewels: jewelMats, gold };
  }
  /** pose at t: mode 'on' (upright, glinting) or 'fall' (each crown rolls off its slab, staggered from t0) */
  update(t: number, t0: number, mode: CrownMode) {
    const UP = new THREE.Vector3(0, 1, 0);
    this.cr.forEach((r, i) => {
      // glint: a slow wave of light running through the gold, and each jewel breathing on its own phase
      const wave = 0.5 + 0.5 * Math.sin(t * 1.7 - i * 1.3), spark = Math.pow(0.5 + 0.5 * Math.sin(t * 2.9 + i * 2.1), 6);
      r.goldMat.emissiveIntensity = 0.26 + 0.16 * wave + 0.4 * spark;
      r.jewels.forEach((m, k) => (m.emissiveIntensity = 0.5 + 0.35 * Math.sin(t * 3.1 + k * 1.9 + i) + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.2 + k * 2.7 + i * 0.9), 8)));
      const tau = t - t0 - i * this.gap;
      if (mode === 'on' || tau < 0) {
        // a held crown barely moves; just before it goes the cushion quivers
        const pre = mode === 'fall' ? ss(-0.6, 0, tau) : 0;
        r.crown.position.set(0, PILLOW_TOP, 0); r.crown.quaternion.setFromEuler(new THREE.Euler(0.003 * Math.sin(t * 0.9 + i * 2), 0, 0.004 * Math.sin(t * 1.1 + i) + pre * 0.03 * Math.sin(tau * 40)));
        return;
      }
      const S = r.sim, k = Math.min(S.s.length - 2, Math.max(0, Math.floor(tau * 120))), f = tau * 120 - k;
      const sd = lerp(S.s[k], S.s[k + 1], f), gnd = lerp(S.y[k], S.y[k + 1], f);
      const h = new THREE.Vector3(Math.sin(r.dir), 0, Math.cos(r.dir)), lean = new THREE.Vector3().crossVectors(UP, h);
      // 0-0.6 s it rocks toward the edge; 0.55-1.1 s it tips onto its rim and rolls like a wheel; from 2 s it slows, wobbles and falls over onto its arches
      const rock = ss(0.05, 0.6, tau) * (0.2 + 0.07 * Math.sin(tau * 25)) * (1 - ss(0.55, 1.0, tau));
      const roll = ss(0.55, 1.1, tau) * (Math.PI / 2 - 0.03);
      const fall = ss(2.0, 3.3, tau) * 0.62 + (tau > 2.0 ? 0.06 * Math.exp(-(tau - 2.0) * 1.3) * Math.sin((tau - 2.0) * 22) : 0);
      const qRoll = new THREE.Quaternion().setFromAxisAngle(h, roll + fall), qLean = new THREE.Quaternion().setFromAxisAngle(lean, rock);
      const qSpin = new THREE.Quaternion().setFromAxisAngle(UP, (-sd / CR.rb) * 0.9 * ss(0.5, 1.1, tau));
      r.crown.quaternion.copy(qRoll).multiply(qLean).multiply(qSpin);
      // ground contact: the lowest of the crown's key points rests on the slab / board
      const q = r.crown.quaternion; let minY = 1e9;
      for (const p of this.keyPts) { const y = this.tmp.copy(p).applyQuaternion(q).y; if (y < minY) minY = y; }
      r.crown.position.set(h.x * sd, gnd - minY + 0.0005, h.z * sd);
    });
  }
  private tmp = new THREE.Vector3();
  /** the points that can touch the ground: the two rims, the points' tips, the orb and the cross */
  private keyPts: THREE.Vector3[] = (() => { const o: THREE.Vector3[] = []; for (let a = 0; a < 14; a++) { const an = (a / 14) * Math.PI * 2, x = Math.cos(an) * (CR.rb + 0.003), z = Math.sin(an) * (CR.rb + 0.003); o.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 0.0345, z), new THREE.Vector3(x * 0.98, 0.065, z * 0.98)); } o.push(new THREE.Vector3(0, 0.112, 0), new THREE.Vector3(0.015, 0.1, 0), new THREE.Vector3(-0.015, 0.1, 0)); return o; })();
}
