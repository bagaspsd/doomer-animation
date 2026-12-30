// SEA MAP ship: a three-masted CARAVEL (patched cream sails with generic red stripe bands, no cross, no crescent), its closed-form voyage over the map
// (sail west, drift lost in circles inside the fog, then BUMP into the continent) and the foam that goes with it. Every pose is a pure function of t.
import * as THREE from 'three';
import { cyl, mat, sph } from '../titanic/kit';
import { clamp01, lerp } from '../../engine/util';
import { coastC, coastE, foamTexture, SEA_Y, sstep } from './seamap_terrain';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const NO_INK = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
export const noInk = <T extends THREE.Mesh>(m: T) => { m.userData.normalMaterial = NO_INK; return m; };
export const SHIP_L = 0.34; // hull length (m)

// ------------------------------------------------------------------------------------------------ the voyage
export const WAVE = (x: number, z: number, t: number) =>
  0.0026 * Math.sin(5.1 * x + 3.3 * z - 1.6 * t) + 0.0017 * Math.sin(3.1 * x - 6.7 * z - 1.1 * t + 1.7) + 0.0009 * Math.sin(11 * x + 9 * z - 2.3 * t);
/** wave amplitude is nil at the shore so the water never pokes through the land */
export const waveAmp = (x: number, z: number) => sstep(0.0, 0.1, x - coastC(z)) * sstep(0.0, 0.1, coastE(z) - x);
export const waveAt = (x: number, z: number, t: number) => WAVE(x, z, t) * waveAmp(x, z);

export interface ShipPose { x: number; z: number; yaw: number; pitch: number; roll: number; y: number; sx: number; sy: number; sz: number; speed: number; phase: 'dock' | 'sail' | 'lost' | 'dash' | 'beached'; tau: number }
export interface VoyageOpts { lostAt?: number; bumpAt?: number; loops?: number; start?: [number, number] }

const bez = (p0: number[], p1: number[], p2: number[], p3: number[], u: number): [number, number] => {
  const a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
};
/** monotone cubic Hermite through knots (t, s, v) */
function hermite(k: { t: number; s: number; v: number }[], t: number) {
  if (t <= k[0].t) return k[0].s;
  if (t >= k[k.length - 1].t) return k[k.length - 1].s;
  let i = 0; while (i + 1 < k.length - 1 && t >= k[i + 1].t) i++;
  const a = k[i], b = k[i + 1], h = b.t - a.t, u = (t - a.t) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a.s + (u3 - 2 * u2 + u) * h * a.v + (-2 * u3 + 3 * u2) * b.s + (u3 - u2) * h * b.v;
}

export class Voyage {
  readonly t0: number; readonly lostAt: number; readonly bumpAt: number; readonly tC0: number; readonly t1: number;
  readonly bump: { x: number; z: number; heading: number };
  readonly circle: { cx: number; cz: number; r: number };
  private pts: { x: number; z: number }[] = []; private cum: number[] = [];
  private knots: { t: number; s: number; v: number }[];
  private total: number; private lA: number; private lB: number;
  private loops: number;
  constructor(t0: number, t1: number, o: VoyageOpts = {}) {
    const D = t1 - t0;
    this.t0 = t0; this.t1 = t1; this.loops = o.loops ?? 2;
    this.lostAt = o.lostAt ?? t0 + 0.36 * D; this.bumpAt = o.bumpAt ?? t0 + 0.78 * D;
    this.tC0 = Math.max(this.lostAt + 0.6, this.bumpAt - 1.15);
    const [sx, sz] = o.start ?? [0.84, 0.3];
    // A: out of the harbour, an S-curve west to the fog edge (ends heading due west)
    const P0 = [sx, sz], P1 = [sx - 0.3, sz], P2 = [0.25, 0.0], P3 = [-0.15, 0.0];
    const add = (x: number, z: number) => this.pts.push({ x, z });
    for (let i = 0; i <= 500; i++) { const [x, z] = bez(P0, P1, P2, P3, i / 500); add(x, z); }
    const nA = this.pts.length;
    // B: lost in circles (counter-clockwise from the top of a circle, tangent due west there), radius wobbling, centre drifting; closes where it began
    const r = 0.25, cx = -0.15, cz = -0.25; this.circle = { cx, cz, r };
    const NB = 1600;
    for (let i = 1; i <= NB; i++) {
      const u = i / NB, th = Math.PI / 2 + u * Math.PI * 2 * this.loops, env = Math.sin(Math.PI * u);
      const rr = r * (1 + 0.28 * env * Math.sin(u * Math.PI * 2 * 3.0)), ox = 0.09 * env * Math.sin(u * Math.PI * 2 * 1.5), oz = 0.07 * env * Math.sin(u * Math.PI * 2 * 2);
      add(cx + ox + Math.cos(th) * rr, cz + oz + Math.sin(th) * rr);
    }
    const nB = this.pts.length;
    // C: the dash west to the beach (a little weave), ending bow-in on the sand
    const last = this.pts[nB - 1], shoreX = coastC(0.03);
    const ex = shoreX + SHIP_L * 0.5 - 0.085, ez = 0.03;
    for (let i = 1; i <= 600; i++) { const u = i / 600; add(lerp(last.x, ex, u), lerp(last.z, ez, u) + 0.03 * Math.sin(u * 9) * (1 - u)); }
    this.cum = [0]; for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z));
    this.total = this.cum[this.cum.length - 1]; this.lA = this.cum[nA - 1]; this.lB = this.cum[nB - 1] - this.lA;
    const lC = this.total - this.lA - this.lB;
    const avgA = this.lA / (this.lostAt - t0), avgB = this.lB / (this.tC0 - this.lostAt), avgC = lC / (this.bumpAt - this.tC0);
    const vj1 = Math.min(0.5 * (avgA * 1.15 + avgB), 2.8 * avgA, 2.8 * avgB), vj2 = Math.min(0.5 * (avgB + avgC), 2.8 * avgB, 2.8 * avgC), vHit = Math.min(avgC * 1.7, 2.8 * avgC);
    this.knots = [{ t: t0, s: 0, v: 0 }, { t: this.lostAt, s: this.lA, v: vj1 }, { t: this.tC0, s: this.lA + this.lB, v: vj2 }, { t: this.bumpAt, s: this.total, v: vHit }];
    const q = this.pt(this.total); const q2 = this.pt(this.total - 0.02);
    this.bump = { x: q.x, z: q.z, heading: Math.atan2(q.z - q2.z, q.x - q2.x) };
  }
  private pt(s: number) {
    const c = this.cum, n = c.length; s = Math.max(0, Math.min(this.total, s));
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const f = (s - c[lo]) / Math.max(1e-9, c[hi] - c[lo]), a = this.pts[lo], b = this.pts[hi];
    return { x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f) };
  }
  arc(t: number) { return hermite(this.knots, t); }
  /** position, heading (rad, atan2(dz, dx) of travel) and speed along the path at t */
  state(t: number) {
    const s = this.arc(t), p = this.pt(s), ds = 0.03;
    const a = this.pt(s - ds), b = this.pt(s + ds);
    let yaw = Math.atan2(b.z - a.z, b.x - a.x);
    if (s <= 1e-6) { const b2 = this.pt(0.05); yaw = Math.atan2(b2.z - p.z, b2.x - p.x); }
    // a drunken bow while lost
    const inB = sstep(this.lostAt - 0.05, this.lostAt + 0.25, t) * (1 - sstep(this.tC0 - 0.2, this.tC0 + 0.1, t));
    yaw += inB * 0.45 * Math.sin((t - this.lostAt) * 7.5);
    const e = 0.02, v = (this.arc(t + e) - this.arc(t - e)) / (2 * e);
    return { x: p.x, z: p.z, yaw, speed: t >= this.bumpAt ? 0 : v, s, lost: inB };
  }
  /** the whole pose, comic squash and stretch included */
  pose(t: number): ShipPose {
    const st = this.state(t), tb = this.bumpAt, tau = t - tb;
    let { x, z } = st; const yaw = st.yaw;
    let pitch = 0, roll = 0, y = 0, sx = 1, sy = 1, sz = 1;
    const e = 0.03, yr = (this.state(t + e).yaw - this.state(t - e).yaw) / (2 * e);
    const wa = waveAt(x, z, t);
    roll += Math.max(-0.42, Math.min(0.42, -0.1 * yr * Math.min(1, st.speed * 2.2))) + 0.055 * Math.sin(1.7 * t + x * 3) + 0.05 * st.lost * Math.sin(t * 5.3);
    pitch += 0.035 * Math.sin(1.3 * t + z * 2) - 0.02 * Math.min(1, st.speed);
    y += wa + 0.0035 * Math.sin(2.1 * t);
    let phase: ShipPose['phase'] = t < this.t0 ? 'dock' : t < this.lostAt ? 'sail' : t < this.tC0 ? 'lost' : t < tb ? 'dash' : 'beached';
    if (t < tb && t > this.tC0) { // the dash: leans in, stretches toward the beach
      const k = sstep(this.tC0, tb, t); sx = 1 + 0.07 * k; sy = 1 - 0.04 * k; pitch -= 0.03 * k; y += 0.002 * k;
    }
    if (t >= tb) {
      const kk = Math.exp(-6.2 * tau) * Math.cos(25 * tau); // squash, then stretch, then settle
      sx = 1 - 0.26 * kk; sy = 1 + 0.2 * kk; sz = 1 + 0.09 * kk;
      const back = 0.075 * Math.exp(-4.2 * tau) * Math.sin(8.5 * tau); // recoil, then rolls back onto the sand
      x -= Math.cos(yaw) * back; z -= Math.sin(yaw) * back;
      pitch += 0.3 * Math.exp(-4.8 * tau) * Math.cos(12 * tau + 0.3) - 0.04; // stern kicks up, then nose-down settles on the beach
      y += 0.028 * Math.exp(-5 * tau) * Math.abs(Math.sin(10 * tau)) + 0.008;
      roll += 0.16 * Math.exp(-3.6 * tau) * Math.sin(14 * tau) + 0.05;
    }
    return { x, z, yaw, pitch, roll, y: SEA_Y + y, sx, sy, sz, speed: st.speed, phase, tau };
  }
}

// ------------------------------------------------------------------------------------------------ the ship model
const smooth = sstep;
function sailTexture(kind: number) {
  const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
  c.fillStyle = '#f0e3c0'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(120,90,40,${0.02 + 0.04 * ((i * 7.31) % 1)})`; c.fillRect((i * 91.7) % W, (i * 53.3) % H, 2, 2); }
  c.strokeStyle = 'rgba(120,90,50,0.35)'; c.lineWidth = 1.5; for (let x = 32; x < W; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  // generic stripe design (horizontal bands only: never a cross)
  c.fillStyle = '#c8392e';
  if (kind === 0) { c.fillRect(0, 88, W, 56); c.fillRect(0, 70, W, 7); c.fillRect(0, 155, W, 7); }
  else if (kind === 1) { for (let k = 0; k < 4; k++) c.fillRect(0, 36 + k * 56, W, 22); }
  else if (kind === 2) { c.fillRect(0, 150, W, 40); c.fillRect(0, 200, W, 8); }
  else { for (let k = 0; k < 6; k++) c.fillRect(0, 10 + k * 44, W, 20); }
  // patches with stitches
  const P = ['#d6bd84', '#cdb078', '#e3cf9c', '#b9a06a', '#a5b8a0'];
  const spots: [number, number, number, number][] = kind === 0 ? [[26, 22, 52, 46], [168, 160, 56, 60], [90, 188, 40, 40], [200, 28, 42, 34]] : [[20, 150, 50, 56], [150, 30, 56, 44], [186, 170, 44, 50], [80, 100, 36, 36]];
  spots.forEach(([x, y, w, h], i) => { c.fillStyle = P[i % P.length]; c.fillRect(x, y, w, h); c.strokeStyle = '#5a4020'; c.lineWidth = 1.6; c.setLineDash([5, 4]); c.strokeRect(x + 3, y + 3, w - 6, h - 6); c.setLineDash([]); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function hullTexture() {
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
  // v = 0 keel (bottom of the canvas) .. 1 gunwale (top)
  const bands: [number, number, string][] = [[0, 0.3, '#5a2c1c'], [0.3, 0.52, '#8a4426'], [0.52, 0.6, '#e8b840'], [0.6, 0.9, '#c98a52'], [0.9, 1.0, '#4a2616']];
  for (const [a, b, col] of bands) { c.fillStyle = col; c.fillRect(0, H * (1 - b), W, H * (b - a) + 1); }
  c.fillStyle = '#c8392e'; c.fillRect(0, H * (1 - 0.82), W, H * 0.035); // a red stripe
  for (let k = 0; k < 14; k++) { const y = H * (1 - k / 13 * 0.98); c.strokeStyle = 'rgba(30,14,6,0.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  for (let i = 0; i < 160; i++) { const x = (i * 97.3) % W, y = (i * 41.7) % H; c.strokeStyle = 'rgba(30,14,6,0.45)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 18 + (i % 5) * 8, y); c.stroke(); }
  for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(255,220,160,${0.02 + 0.05 * ((i * 7.31) % 1)})`; c.fillRect((i * 91.7) % W, (i * 53.3) % H, 3, 1.5); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function deckTexture() {
  const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
  c.fillStyle = '#c99a62'; c.fillRect(0, 0, W, H);
  for (let k = 0; k < 10; k++) { c.fillStyle = k % 2 ? '#bd8d56' : '#d3a86f'; c.fillRect(0, k * 26, W, 24); c.fillStyle = '#4a2a14'; c.fillRect(0, k * 26 + 24, W, 2); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Ship {
  readonly root = new THREE.Group(); // position + yaw
  readonly body = new THREE.Group(); // roll / pitch / squash
  readonly lantern: THREE.PointLight;
  readonly lanternPos = V(-0.15, 0.17, 0);
  private sails: { geo: THREE.PlaneGeometry; base: Float32Array; w: number; h: number; bulge: number; lateen: boolean; mesh: THREE.Mesh; ph: number }[] = [];
  private flag!: THREE.Mesh; private flagBase!: Float32Array;
  private ring: THREE.Mesh;
  constructor() {
    this.root.add(this.body);
    const L = SHIP_L;
    const Bw = (u: number) => 0.062 * (u < 0.18 ? 0.72 + 0.28 * smooth(0, 0.18, u) : u < 0.6 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.6) / 0.4, 1.7))));
    const Hd = (u: number) => 0.05 + 0.03 * Math.pow(1 - u, 2.2) + 0.014 * Math.pow(u, 3);
    const yb = (u: number) => 0.02 * (smooth(0.7, 1, u) * 1.5 + (1 - smooth(0, 0.15, u)) * 0.8);
    const NS = 26, NL = 8, shell = (inner: boolean) => {
      const rows: THREE.Vector3[][] = [], uvs: THREE.Vector2[][] = [];
      for (let i = 0; i <= NS; i++) {
        const u = i / NS, x = -L / 2 + u * L, row: THREE.Vector3[] = [], uv: THREE.Vector2[] = [];
        const lv = inner ? NL * 0.55 : 0; // inner shell starts at the deck
        const pts: [number, number, number][] = []; // [z, y, v]
        for (let j = NL; j >= Math.floor(lv); j--) { const v = j / NL; const w = Bw(u) * (0.2 + 0.8 * Math.pow(Math.sin(v * Math.PI * 0.5), 0.7)) * (1 - 0.1 * smooth(0.75, 1, v)) * (inner ? 0.9 : 1); pts.push([-w, yb(u) + v * (Hd(u) - yb(u)), v]); }
        for (let j = Math.ceil(lv); j <= NL; j++) { const v = j / NL; const w = Bw(u) * (0.2 + 0.8 * Math.pow(Math.sin(v * Math.PI * 0.5), 0.7)) * (1 - 0.1 * smooth(0.75, 1, v)) * (inner ? 0.9 : 1); pts.push([w, yb(u) + v * (Hd(u) - yb(u)), v]); }
        pts.forEach(([zz, yy, v], k) => { row.push(V(x, yy, zz)); uv.push(new THREE.Vector2(u * 1.3, v)); void k; });
        rows.push(row); uvs.push(uv);
      }
      return { rows, uvs };
    };
    const buildStrip = (rows: THREE.Vector3[][], uvs: THREE.Vector2[][], flip: boolean, m: THREE.Material) => {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = rows[0].length;
      rows.forEach((r, i) => r.forEach((p, k) => { pos.push(p.x, p.y, p.z); uv.push(uvs[i][k].x, uvs[i][k].y); }));
      for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + 1, c = a + n, d = c + 1; if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const mm = new THREE.Mesh(g, m); mm.castShadow = mm.receiveShadow = true; this.body.add(mm); return mm;
    };
    const hullM = new THREE.MeshStandardMaterial({ map: hullTexture(), roughness: 0.78, side: THREE.DoubleSide });
    const outer = shell(false), inner = shell(true);
    buildStrip(outer.rows, outer.uvs, false, hullM);
    buildStrip(inner.rows, inner.uvs, true, new THREE.MeshStandardMaterial({ color: '#8a5a34', roughness: 0.9, side: THREE.DoubleSide }));
    // gunwale cap (outer top edge to inner top edge) and the planked deck
    { const rowsL: THREE.Vector3[][] = [], rowsR: THREE.Vector3[][] = [], uv: THREE.Vector2[][] = [];
      for (let i = 0; i <= NS; i++) { const o = outer.rows[i], n = inner.rows[i]; const oL = o[0], oR = o[o.length - 1], iL = n[0], iR = n[n.length - 1]; rowsL.push([oL, iL]); rowsR.push([iR, oR]); uv.push([new THREE.Vector2(i / NS, 0.9), new THREE.Vector2(i / NS, 0.95)]); }
      const capM = new THREE.MeshStandardMaterial({ color: '#4a2616', roughness: 0.8, side: THREE.DoubleSide });
      buildStrip(rowsL, uv, true, capM); buildStrip(rowsR, uv, true, capM);
      const rows: THREE.Vector3[][] = [], uvd: THREE.Vector2[][] = [];
      for (let i = 0; i <= NS; i++) { const n = inner.rows[i]; const a = n[Math.floor(n.length / 2) - 1], b = n[Math.floor(n.length / 2)]; rows.push([a, b]); uvd.push([new THREE.Vector2(i / NS * 2, 0), new THREE.Vector2(i / NS * 2, 1)]); }
      const dm = deckTexture(); dm.wrapS = dm.wrapT = THREE.RepeatWrapping;
      buildStrip(rows, uvd, false, new THREE.MeshStandardMaterial({ map: dm, roughness: 0.9, side: THREE.DoubleSide })); }
    // stern transom (a flat plate closing the hull behind)
    { const o = outer.rows[0], pos: number[] = [], idx: number[] = []; o.forEach((p) => pos.push(p.x, p.y, p.z)); for (let k = 1; k < o.length - 1; k++) idx.push(0, k + 1, k);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#7a4426', roughness: 0.85, side: THREE.DoubleSide })); m.castShadow = true; this.body.add(m); }
    const wood = mat('#8a5a34', { rough: 0.85, flat: false }), woodD = mat('#4a2a16', { rough: 0.85, flat: false }), brass = mat('#d6a94a', { rough: 0.35, metal: 0.6, flat: false }), rope = mat('#d8c090', { rough: 0.95, flat: false });
    const deckY = (u: number) => yb(u) + 0.55 * (Hd(u) - yb(u));
    const xAt = (u: number) => -L / 2 + u * L;
    // fore- and sterncastle blocks, with little windows, and a taller poop
    { const bx = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; this.body.add(o); return o; };
      const cast = new THREE.MeshStandardMaterial({ map: hullTexture(), roughness: 0.8 });
      bx(0.085, 0.03, 0.086, cast, xAt(0.1), Hd(0.1) + 0.012, 0); bx(0.07, 0.03, 0.07, cast, xAt(0.07), Hd(0.07) + 0.04, 0);
      bx(0.06, 0.024, 0.075, cast, xAt(0.86), Hd(0.86) + 0.012, 0);
      for (const zz of [-0.024, 0, 0.024]) bx(0.004, 0.011, 0.012, mat('#3a2a1a', { emissive: '#ffcf70', ei: 1.2 }), xAt(0.0) - 0.0005, Hd(0.1) + 0.012, zz);
      bx(0.07, 0.004, 0.078, woodD, xAt(0.07), Hd(0.07) + 0.058, 0); bx(0.09, 0.004, 0.09, woodD, xAt(0.1), Hd(0.1) + 0.029, 0); }
    // rudder + stern lantern post
    { const r = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.06, 0.016), woodD); r.position.set(-L / 2 - 0.004, 0.05, 0); this.body.add(r); cyl(0.0025, 0.0025, 0.07, woodD, -L / 2 + 0.01, Hd(0.03) + 0.095, 0, 6, this.body); }
    { const lg = new THREE.Group(); lg.position.set(-L / 2 + 0.01, Hd(0.03) + 0.145, 0); this.body.add(lg);
      cyl(0.011, 0.014, 0.004, brass, 0, -0.012, 0, 8, lg); cyl(0.011, 0.014, 0.004, brass, 0, 0.0145, 0, 8, lg);
      const gl = sph(0.011, mat('#ffe9a0', { emissive: '#ffb840', ei: 2.0 }), 0, 0.001, 0, lg, 10, 8); gl.scale.y = 1.2; gl.castShadow = false;
      sph(0.005, brass, 0, 0.022, 0, lg, 8, 6);
      this.lantern = new THREE.PointLight('#ffc070', 0.012, 0.7, 2); this.lantern.position.set(-L / 2 + 0.01, Hd(0.03) + 0.145, 0); this.body.add(this.lantern);
      const gs = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color('#ffb860').multiplyScalar(0.9), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); gs.scale.setScalar(0.12); gs.layers.set(1); lg.add(gs); }
    // bowsprit
    { const bs = cyl(0.0035, 0.005, 0.12, wood, 0, 0, 0, 7, this.body); bs.rotation.z = -Math.PI / 2 + 0.32; bs.position.set(L / 2 + 0.01, Hd(0.9) + 0.02, 0); }
    // masts, yards, crow's nest
    const masts: [number, number, number][] = [[0.52, 0.31, 0.0052], [0.74, 0.23, 0.0042], [0.2, 0.2, 0.0038]];
    const mastX = masts.map(([u]) => xAt(u));
    masts.forEach(([u, h, r], i) => { cyl(r * 0.8, r, h, wood, mastX[i], deckY(u) + h / 2 - 0.004, 0, 8, this.body); sph(r * 1.5, brass, mastX[i], deckY(u) + h - 0.002, 0, this.body, 8, 6); });
    const yard = (x: number, y: number, len: number, rz = 0) => { const o = cyl(0.0032, 0.0032, len, wood, x, y, 0, 7, this.body); o.rotation.x = Math.PI / 2; o.rotation.y = rz; return o; };
    const dMain = deckY(0.52), dFore = deckY(0.74), dMiz = deckY(0.2);
    yard(mastX[0] + 0.002, dMain + 0.19, 0.16); yard(mastX[0] + 0.002, dMain + 0.27, 0.095); yard(mastX[1] + 0.002, dFore + 0.145, 0.13);
    // main crow's nest
    { const nest = new THREE.Group(); nest.position.set(mastX[0], dMain + 0.225, 0); this.body.add(nest); cyl(0.016, 0.012, 0.016, woodD, 0, 0, 0, 10, nest); const ringM = new THREE.Mesh(new THREE.TorusGeometry(0.0165, 0.0018, 6, 14), brass); ringM.rotation.x = Math.PI / 2; ringM.position.y = 0.008; nest.add(ringM); }
    // the sails (curved cloth meshes, bulged forward and fluttering a little)
    const addSail = (mastIdx: number, x: number, y0: number, w: number, h: number, kind: number, bulge: number, lateen = false) => {
      const g = new THREE.PlaneGeometry(w, h, 12, 10), t = sailTexture(kind);
      const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.position.set(x, y0 + h / 2, 0); mesh.rotation.y = -Math.PI / 2; this.body.add(mesh);
      // plane's local x -> world z (athwart), local y -> up, local z -> world +x (forward)
      this.sails.push({ geo: g, base: new Float32Array(g.attributes.position.array), w, h, bulge, lateen, mesh, ph: mastIdx * 1.7 });
    };
    addSail(0, mastX[0] + 0.006, dMain + 0.075, 0.15, 0.115, 0, 0.026);
    addSail(0, mastX[0] + 0.006, dMain + 0.195, 0.088, 0.072, 3, 0.017);
    addSail(1, mastX[1] + 0.006, dFore + 0.062, 0.12, 0.085, 1, 0.022);
    addSail(2, mastX[2] + 0.004, dMiz + 0.045, 0.15, 0.11, 2, 0.02, true);
    yard(mastX[2] + 0.002, dMiz + 0.15, 0.17, 0.0);
    // the pennant: a red-and-gold striped streamer (stripes only)
    { const fg = new THREE.PlaneGeometry(0.075, 0.024, 10, 3), cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const c = cv.getContext('2d')!;
      c.fillStyle = '#2a8a8a'; c.fillRect(0, 0, 128, 32); c.fillStyle = '#f0e8d0'; c.fillRect(0, 4, 128, 5); c.fillStyle = '#f0c040'; c.fillRect(0, 22, 128, 6);
      const ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace;
      this.flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: ft, roughness: 0.8, side: THREE.DoubleSide })); this.flag.position.set(mastX[0] - 0.037, dMain + 0.318, 0); this.flag.castShadow = true; this.body.add(this.flag); this.flagBase = new Float32Array(fg.attributes.position.array); }
    // rigging: shrouds from each masthead to the gunwale, with a few ratlines
    const tube = (a: THREE.Vector3, b: THREE.Vector3, r = 0.0011) => { const d = b.clone().sub(a), l = d.length(); const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 4), rope); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); this.body.add(o); return o; };
    masts.forEach(([u, h], i) => { const top = V(mastX[i], deckY(u) + h * 0.62, 0), w = Bw(u) * 0.95; for (const s of [-1, 1]) for (const dx of [-0.012, 0.012]) tube(top.clone().add(V(dx * 0.3, 0, 0)), V(mastX[i] + dx, Hd(u) - 0.004, s * w)); });
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const u = 0.52, y = deckY(u) + 0.03 + k * 0.035, f = (y - Hd(u)) / (0.62 * 0.31 + deckY(u) - Hd(u)); const z = s * Bw(u) * 0.95 * (1 - Math.max(0, Math.min(1, f))); tube(V(mastX[0] - 0.012 * (1 - f * 0.3), y, z), V(mastX[0] + 0.012 * (1 - f * 0.3), y, z), 0.0008); }
    tube(V(xAt(1) + 0.01, Hd(0.95), 0), V(mastX[1], dFore + 0.2 * 0.9, 0)); tube(V(mastX[0], dMain + 0.3, 0), V(xAt(0.97), Hd(0.9) + 0.03, 0)); tube(V(mastX[0], dMain + 0.3, 0), V(xAt(0.03), Hd(0.05) + 0.04, 0));
    // deck props: two barrels, a hatch, a coiled rope
    { const barrel = (x: number, z: number) => { const o = new THREE.Mesh(new THREE.LatheGeometry([[0.004, 0], [0.0095, 0.002], [0.0115, 0.012], [0.0095, 0.024], [0.004, 0.026]].map(([r, y]) => new THREE.Vector2(r, y)), 12), mat('#8a5a30', { rough: 0.8, flat: false })); o.position.set(x, deckY(0.4) , z); o.castShadow = true; this.body.add(o); };
      barrel(xAt(0.33), 0.02); barrel(xAt(0.37), 0.032);
      const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.026), woodD); hatch.position.set(xAt(0.64), deckY(0.64) + 0.003, -0.01); this.body.add(hatch); }
    // foam ring round the hull (flat on the water; follows the ship root)
    const ringG = new THREE.RingGeometry(0.78, 1.0, 40); ringG.rotateX(-Math.PI / 2);
    this.ring = noInk(new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3 })));
    this.ring.scale.set(L * 0.62, 1, 0.1); this.ring.renderOrder = 4; this.root.add(this.ring);
  }
  /** put the ship at a pose; t drives the sails */
  apply(p: ShipPose, t: number) {
    this.root.position.set(p.x, p.y, p.z); this.root.rotation.set(0, -p.yaw, 0);
    this.body.rotation.set(p.roll, 0, p.pitch, 'YXZ'); this.body.scale.set(p.sx, p.sy, p.sz);
    // sails: billowed while sailing, slack and flapping while lost / beached
    const sail = p.phase === 'sail' || p.phase === 'dash' ? 1 : p.phase === 'dock' ? 0.55 : p.phase === 'lost' ? 0.6 : 0.7;
    for (const s of this.sails) {
      const pa = s.geo.attributes.position as THREE.BufferAttribute, flap = (p.phase === 'lost' ? 0.9 : p.phase === 'beached' ? 0.12 : 0.3) * 0.004;
      for (let i = 0; i < pa.count; i++) {
        const bx = s.base[i * 3], by = s.base[i * 3 + 1], u = bx / s.w + 0.5, v = by / s.h + 0.5;
        let bl = Math.sin(Math.PI * u) * (s.lateen ? Math.sin(Math.PI * Math.min(1, v * 1.1)) * (0.4 + 0.6 * (1 - u)) : Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.88)));
        bl = Math.max(0, bl) * s.bulge * sail;
        const wob = flap * Math.sin(t * (p.phase === 'lost' ? 9 : 4.2) + u * 6 + v * 3 + s.ph) * (0.3 + v);
        pa.setXYZ(i, bx, by, bl + wob + 0.0015 * Math.sin(t * 1.9 + u * 3 + s.ph));
      }
      pa.needsUpdate = true; s.geo.computeVertexNormals();
    }
    const fp = this.flag.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) { const bx = this.flagBase[i * 3], by = this.flagBase[i * 3 + 1], u = (bx + 0.0375) / 0.075; fp.setXYZ(i, bx, by + 0.0 + 0.003 * u * Math.sin(t * 9 - u * 6), 0.006 * u * Math.sin(t * 9 - u * 7 + 1)); }
    fp.needsUpdate = true;
    this.ring.visible = true; (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.42 + 0.12 * Math.sin(t * 3.1);
    this.ring.scale.set(SHIP_L * 0.64 * (1 + 0.03 * Math.sin(t * 2.4)), 1, 0.105 * (1 + 0.04 * Math.sin(t * 2.9)));
    this.ring.position.y = 0.0; void clamp01;
  }
}

function glowTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
export const makeGlowTex = glowTex;

// ------------------------------------------------------------------------------------------------ the wake (foam trail following the path history)
export class Wake {
  readonly mesh: THREE.Mesh; private N = 26; private dt = 0.07;
  constructor(private voyage: () => Voyage | null) {
    const N = this.N, g = new THREE.BufferGeometry(), pos = new Float32Array(N * 2 * 3), col = new Float32Array(N * 2 * 4), uv = new Float32Array(N * 2 * 2), idx: number[] = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const tx = foamTexture(); tx.wrapT = THREE.RepeatWrapping;
    this.mesh = noInk(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tx, vertexColors: true, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  update(t: number) {
    const v = this.voyage(); const N = this.N, g = this.mesh.geometry as THREE.BufferGeometry;
    const pos = g.attributes.position as THREE.BufferAttribute, col = g.attributes.color as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
    if (!v) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const stern = (tt: number) => { const s = v.state(tt); return { x: s.x - Math.cos(s.yaw) * SHIP_L * 0.35, z: s.z - Math.sin(s.yaw) * SHIP_L * 0.35, yaw: s.yaw, speed: s.speed }; };
    for (let i = 0; i < N; i++) {
      const tau = i * this.dt, tt = Math.min(t - tau, v.bumpAt), p = stern(tt), p2 = stern(tt - 0.02);
      let dx = p.x - p2.x, dz = p.z - p2.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const w = 0.03 + 0.055 * tau, y = SEA_Y + 0.0045 + waveAt(p.x, p.z, t) * 0.7;
      const sp = Math.min(1, Math.max(0, p.speed) / 0.45) * (t - tau > v.t0 ? 1 : 0), al = sp * Math.pow(Math.max(0, 1 - tau / (this.N * this.dt)), 1.25) * 0.8 * Math.min(1, tau / 0.1 + 0.3);
      pos.setXYZ(i * 2, p.x - dz * w, y, p.z + dx * w); pos.setXYZ(i * 2 + 1, p.x + dz * w, y, p.z - dx * w);
      for (const k of [0, 1]) { col.setXYZW(i * 2 + k, 1, 1, 1, al); uv.setXY(i * 2 + k, k, tau * 1.3 + (t * 0.4)); }
    }
    pos.needsUpdate = col.needsUpdate = uv.needsUpdate = true;
  }
}
