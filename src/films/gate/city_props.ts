// Props for the 2026 crossroads city (all procedural 3D, cel-shaded Core look, pure functions of t).
// Units: metres, +y up, the front of a prop faces +z. Every prop returns { group, update(t, cam?) }.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Parts } from '../../engine/kit/props';
import { metricUVs } from '../../engine/kit/materials';
import { canvasTexture } from '../../engine/paint';
import { lerp, rng } from '../../engine/util';
import { Prop, glowMat } from '../run/island_props';

export type { Prop };
const HP = Math.PI / 2, TAU = Math.PI * 2;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const FONT = (px: number) => `900 ${px}px "CapSans","Inter",sans-serif`;
const sm = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const clearInk = () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
const std = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
const shadowed = <T extends THREE.Object3D>(o: T, cast = true) => { o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = cast; me.receiveShadow = true; } }); return o; };

// ------------------------------------------------------------------------------------------------ glass curtain-wall facades
export interface Palette { glassA: string; glassB: string; mull: string; spandrel: string; roof: string; trim: string; lit: string }
export const PALETTES: Palette[] = [
  { glassA: '#9fe8ff', glassB: '#2fa0d8', mull: '#e8f6ff', spandrel: '#3f8fc0', roof: '#d6e6ee', trim: '#ffffff', lit: '#fff0b0' }, // sky blue
  { glassA: '#ffd0e4', glassB: '#e0589a', mull: '#fff0f6', spandrel: '#c04a86', roof: '#f0d8e4', trim: '#ffffff', lit: '#fff0b0' }, // pink
  { glassA: '#b8ffe0', glassB: '#26b88a', mull: '#eafff6', spandrel: '#22987a', roof: '#d6eee4', trim: '#ffffff', lit: '#fff0b0' }, // mint
  { glassA: '#ffe6a0', glassB: '#f09a28', mull: '#fff6dc', spandrel: '#d08020', roof: '#f0e4c4', trim: '#ffffff', lit: '#fffbd0' }, // amber
  { glassA: '#d8ccff', glassB: '#7a58e0', mull: '#f2eeff', spandrel: '#6a4cc0', roof: '#e0dcf0', trim: '#ffffff', lit: '#fff0b0' }, // violet
  { glassA: '#ffc8a8', glassB: '#f0603a', mull: '#fff0e8', spandrel: '#c8482a', roof: '#f0ddd0', trim: '#ffffff', lit: '#fff0b0' }, // coral
  { glassA: '#c8f0ff', glassB: '#5a8ce8', mull: '#f0f8ff', spandrel: '#4a70c0', roof: '#dce6f4', trim: '#ffffff', lit: '#fff0b0' }, // cobalt
  { glassA: '#e8ffa8', glassB: '#7ac820', mull: '#f8ffe6', spandrel: '#5aa018', roof: '#e6f0d0', trim: '#ffffff', lit: '#fff0b0' }, // lime
];
const bayM = 2.4, floorM = 3.4;
const glassCache = new Map<string, { map: THREE.CanvasTexture; emi: THREE.CanvasTexture }>();
/** a tile of 8 bays x 8 floors of curtain wall: sky-gradient glass, mullions, spandrels, big diagonal sky reflections, some lit/blinded windows */
function glassTex(pi: number, seed: number) {
  const key = `${pi}:${seed % 3}`; const hit = glassCache.get(key); if (hit) return hit;
  const pal = PALETTES[pi % PALETTES.length]; const bw = 48, fh = 68, cols = 8, rows = 8, W = bw * cols, H = fh * rows; const r = rng(seed * 31 + pi * 7 + 1);
  const lit: number[] = []; for (let i = 0; i < cols * rows; i++) lit.push(r());
  const map = canvasTexture(W, H, (c) => {
    c.fillStyle = pal.spandrel; c.fillRect(0, 0, W, H);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i * bw + 3, y = j * fh + 5, w = bw - 6, h = fh * 0.74;
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, pal.glassA); g.addColorStop(1, pal.glassB); c.fillStyle = g; c.fillRect(x, y, w, h);
      const v = lit[j * cols + i];
      if (v < 0.1) { c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(x, y, w, h * 0.55); for (let k = 0; k < 5; k++) c.fillRect(x, y + h * 0.55 + k * h * 0.09, w, 2); } // blinds
      if (v > 0.9) { c.fillStyle = pal.lit; c.globalAlpha = 0.85; c.fillRect(x, y, w, h); c.globalAlpha = 1; }
    }
    // big diagonal sky reflections across several bays
    c.globalAlpha = 0.34; c.fillStyle = '#ffffff';
    for (let k = 0; k < 3; k++) { const x0 = ((k * 0.37 + seed * 0.13) % 1) * W; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 + 70, 0); c.lineTo(x0 - 120, H); c.lineTo(x0 - 190, H); c.closePath(); c.fill(); }
    c.globalAlpha = 1;
    c.fillStyle = pal.mull; for (let i = 0; i <= cols; i++) c.fillRect(i * bw - 1.5, 0, 3, H);
    for (let j = 0; j <= rows; j++) c.fillRect(0, j * fh - 1.5, W, 3);
  }, [1, 1]);
  const emi = canvasTexture(W, H, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (lit[j * cols + i] > 0.9) { c.fillStyle = pal.lit; c.globalAlpha = 0.5; c.fillRect(i * bw + 3, j * fh + 5, bw - 6, fh * 0.74); c.globalAlpha = 1; }
  }, [1, 1]);
  for (const t of [map, emi]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / (cols * bayM), 1 / (rows * floorM)); t.anisotropy = 8; }
  const res = { map, emi }; glassCache.set(key, res); return res;
}
export function glassMat(pi: number, seed = 0, glow = 0.45) {
  const t = glassTex(pi, seed);
  return new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emi, emissive: '#ffffff', emissiveIntensity: glow, roughness: 0.32, metalness: 0.1, envMapIntensity: 1.3 });
}
function metricBox(w: number, d: number, y0: number, y1: number, wall: THREE.Material, roof: THREE.Material, x = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, y1 - y0, d); g.translate(x, (y0 + y1) / 2, z); metricUVs(g, { scale: 1 });
  return new THREE.Mesh(g, [wall, wall, roof, roof, wall, wall]);
}

// ------------------------------------------------------------------------------------------------ the generic tower
export type TowerKind = 'slab' | 'step' | 'wedge' | 'cyl' | 'spire' | 'crown' | 'twin' | 'low';
export interface TowerOpts { w: number; d: number; h: number; pal: number; seed: number; kind: TowerKind; garden?: boolean; crane?: boolean; podium?: boolean; neon?: { text: string; col: string } }
export interface TowerProp extends Prop { height: number; craneTop?: THREE.Group; roofAt: THREE.Vector3 }
const treeBlobGeo = new THREE.IcosahedronGeometry(1, 1);
export function tower(o: TowerOpts): TowerProp {
  const G = new THREE.Group(); const r = rng(o.seed * 19 + 3); const pal = PALETTES[o.pal % PALETTES.length];
  const wall = glassMat(o.pal, o.seed); const roofM = std(pal.roof, { roughness: 0.85 }); const trimM = std(pal.trim, { roughness: 0.5 });
  const floors = Math.max(4, Math.round(o.h / floorM)); const h = floors * floorM;
  const P = new Parts(); P.ao = null;
  let top = h, topW = o.w, topD = o.d;
  const cor = (w: number, d: number, y: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.5, d + 0.5), trimM); m.position.y = y + 0.1; G.add(m); };
  if (o.kind === 'cyl') {
    const R = Math.min(o.w, o.d) / 2; const g = new THREE.CylinderGeometry(R, R, h, 28, 1, true); g.translate(0, h / 2, 0);
    const p = g.attributes.position, uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.atan2(p.getZ(i), p.getX(i)) / TAU + 0.5) * TAU * R, p.getY(i));
    G.add(new THREE.Mesh(g, wall)); const cap = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.3, R + 0.3, 0.6, 28), trimM); cap.position.y = h + 0.1; G.add(cap);
    P.cyl(R * 0.72, R * 0.72, 0.35, pal.glassB, 'paint', { p: [0, h + 0.7, 0] }, 24); P.tor(R * 0.62, 0.12, '#ffffff', 'paint', { p: [0, h + 0.9, 0], r: [HP, 0, 0] }, 24, 6); P.box(R * 0.5, 1.6, R * 0.5, pal.trim, 'paint', { p: [0, h + 1.6, 0] }, 0.1); P.rod([0, h + 2.4, 0], [0, h + 9.5, 0], 0.1, '#e8e8f0', 'paint', 6);
    top = h + 0.6; topW = R * 2; topD = R * 2;
  } else if (o.kind === 'step' || o.kind === 'spire' || o.kind === 'crown') {
    const tiers = [[1, 0, 0.55], [0.74, 0.55, 0.8], [0.5, 0.8, 1]];
    for (const [k, a, b] of tiers) { const y0 = Math.round(h * a / floorM) * floorM, y1 = Math.round(h * b / floorM) * floorM; if (y1 <= y0) continue; G.add(metricBox(o.w * k, o.d * k, y0, y1, wall, roofM)); cor(o.w * k, o.d * k, y1); top = y1; topW = o.w * k; topD = o.d * k; }
    if (o.kind === 'spire') { P.box(topW * 0.5, 2.6, topD * 0.5, pal.trim, 'paint', { p: [0, top + 1.4, 0] }, 0.08); P.box(topW * 0.3, 1.8, topD * 0.3, pal.glassA, 'paint', { p: [0, top + 3.6, 0] }, 0.08); P.rod([0, top + 4.5, 0], [0, top + 15, 0], 0.16, '#e8e8f0', 'paint', 6, 0.05); P.sph(0.3, '#ff4040', 'paint', { p: [0, top + 15.2, 0] }, 8, 6); }
    if (o.kind === 'crown') { for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(topW * 0.16, 5.5, topD * 0.16, pal.trim, 'paint', { p: [sx * topW * 0.34, top + 2.75, sz * topD * 0.34] }, 0.06); P.box(topW * 0.8, 0.5, topD * 0.8, pal.glassA, 'paint', { p: [0, top + 5.7, 0] }, 0.06); P.rod([0, top + 5.9, 0], [0, top + 11, 0], 0.12, '#e8e8f0', 'paint', 6, 0.04); }
  } else if (o.kind === 'wedge') { // slanted roof: the box with a sloped top
    G.add(metricBox(o.w, o.d, 0, h, wall, roofM));
    const sh = new THREE.Shape(); sh.moveTo(-o.d / 2, 0); sh.lineTo(o.d / 2, 0); sh.lineTo(o.d / 2, 0.2); sh.lineTo(-o.d / 2, o.w * 0.55); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: o.w, bevelEnabled: false }); g.rotateY(HP); g.translate(-o.w / 2, h, 0); metricUVs(g, { scale: 1 }); const m = new THREE.Mesh(g, [wall, roofM]); G.add(m);
    top = h + o.w * 0.5; cor(o.w, o.d, h);
  } else if (o.kind === 'twin') { // two slender towers joined by a skybridge
    const w2 = o.w * 0.42; G.add(metricBox(w2, o.d, 0, h, wall, roofM, -o.w * 0.29, 0)); G.add(metricBox(w2, o.d, 0, h * 0.86, wall, roofM, o.w * 0.29, 0));
    G.add(metricBox(o.w * 0.2, o.d * 0.7, h * 0.55, h * 0.62, wall, roofM, 0, 0)); cor(w2, o.d, h); top = h; topW = w2;
    P.rod([-o.w * 0.29, h, 0], [-o.w * 0.29, h + 8, 0], 0.1, '#e8e8f0', 'paint', 6); P.box(w2, 0.5, o.d, pal.trim, 'paint', { p: [o.w * 0.29, h * 0.86 + 0.1, 0] }, 0.05);
  } else { // slab / low
    G.add(metricBox(o.w, o.d, 0, h, wall, roofM)); cor(o.w, o.d, h);
  }
  const roofAt = V(0, top + 0.4, 0);
  // rooftop garden: green lawn, round trees, a pool and parasols
  if (o.garden && (o.kind === 'slab' || o.kind === 'low' || o.kind === 'wedge' && false)) {
    P.box(o.w * 0.84, 0.3, o.d * 0.84, '#7ed44a', 'paint', { p: [0, top + 0.3, 0] }, 0.1);
    P.box(o.w * 0.3, 0.12, o.d * 0.28, '#4ac8f0', 'paint', { p: [o.w * 0.18, top + 0.52, o.d * 0.1] }, 0.03);
    for (let i = 0; i < 5; i++) { const x = (r() - 0.5) * o.w * 0.66, z = (r() - 0.5) * o.d * 0.66; if (Math.abs(x - o.w * 0.18) < o.w * 0.17 && Math.abs(z - o.d * 0.1) < o.d * 0.15) continue; P.cyl(0.1, 0.14, 1.3, '#7a5430', 'paint', { p: [x, top + 1.0, z] }, 6); P.add(treeBlobGeo, ['#3fae48', '#58c85a', '#2f9a44'][i % 3], 'paint', { p: [x, top + 2.3, z], s: [1.2 + r() * 0.4, 1.0 + r() * 0.3, 1.2 + r() * 0.4] }); }
    for (let i = 0; i < 2; i++) { const x = -o.w * 0.25 + i * 0.7, z = o.d * 0.2; P.rod([x, top + 0.4, z], [x, top + 2.0, z], 0.04, '#e8e8e8', 'paint', 5); P.cyl(0.0, 0.9, 0.35, i ? '#ff5a7a' : '#ffd23a', 'paint', { p: [x, top + 2.1, z] }, 8); }
  } else if (!o.crane && o.kind !== 'cyl' && o.kind !== 'spire' && o.kind !== 'crown' && o.kind !== 'twin') {
    P.box(topW * 0.26, 0.9, topD * 0.22, '#a8aab8', 'paint', { p: [topW * 0.2, top + 0.7, -topD * 0.18] }, 0.06);
    P.cyl(0.55, 0.55, 1.2, '#cdbfa6', 'paint', { p: [-topW * 0.24, top + 0.9, topD * 0.2] }, 12); P.cyl(0.0, 0.6, 0.4, '#8a6a4a', 'paint', { p: [-topW * 0.24, top + 1.7, topD * 0.2] }, 12);
  }
  // podium: a wider two-storey shop base with awnings and a glowing sign band
  if (o.podium) {
    const ph = 6.4; const pw = o.w + 3.2, pd = o.d + 3.2;
    P.box(pw, ph, pd, '#f1eadc', 'paint', { p: [0, ph / 2, 0] }, 0.1);
    for (const [sx, sz, len, ry] of [[0, 1, pw, 0], [0, -1, pw, 0], [1, 0, pd, HP], [-1, 0, pd, HP]] as number[][]) {
      const px = sx * (pw / 2 + 0.04), pz = sz * (pd / 2 + 0.04);
      P.box(len * 0.92, 2.1, 0.12, '#3a5a78', 'paint', { p: [px, 1.7, pz], r: [0, ry, 0] }, 0.02);
      const n = Math.max(2, Math.round(len / 3.2)); for (let i = 0; i < n; i++) { const off = (i + 0.5 - n / 2) * (len * 0.92 / n); P.box(len * 0.92 / n - 0.2, 0.7, 1.5, ['#ff5a5a', '#ffd23a', '#3ac8ff', '#ff9a3a', '#7ae05a'][(i + o.seed) % 5], 'paint', { p: [px + (ry ? sx * 0.7 : off), 3.0, pz + (ry ? off : sz * 0.7)], r: [sz ? 0.35 * sz : 0, ry, sx ? 0.0 : 0] }, 0.04); }
    }
    P.box(pw + 0.4, 0.4, pd + 0.4, '#d8d0be', 'paint', { p: [0, ph + 0.1, 0] }, 0.05);
  }
  if (o.neon) { const sg = neonBoard(o.neon.text, o.neon.col, Math.min(o.w, 9) * 0.9, Math.min(o.w, 9) * 0.28); sg.group.position.set(0, o.podium ? 8.1 : 5.2, o.d / 2 + (o.podium ? 1.7 : 0.3)); G.add(sg.group); (G.userData.upd ??= []).push(sg.update); }
  // tower crane on top of unfinished buildings
  let craneTop: THREE.Group | undefined;
  if (o.crane) { const cr = towerCrane(8 + r() * 3); cr.group.position.set((r() - 0.5) * o.w * 0.4, top + 0.3, (r() - 0.5) * o.d * 0.4); G.add(cr.group); craneTop = cr.top; (G.userData.upd ??= []).push(cr.update); P.box(o.w * 0.8, 0.5, o.d * 0.8, '#8a8a94', 'paint', { p: [0, top + 0.25, 0] }, 0.04); for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * o.w * 0.3, z = (i < 3 ? -1 : 1) * o.d * 0.3; P.rod([x, top + 0.5, z], [x, top + 3.4, z], 0.05, '#4a4a54', 'iron', 5); } }
  G.add(P.build());
  shadowed(G);
  const ups = (G.userData.upd ?? []) as ((t: number) => void)[];
  return { group: G, height: top, craneTop, roofAt, update(t) { for (const u of ups) u(t); } };
}

// ------------------------------------------------------------------------------------------------ tower crane (slews slowly)
export function towerCrane(H = 9): { group: THREE.Group; top: THREE.Group; update: (t: number) => void } {
  const G = new THREE.Group(); const yel = '#ffc21a', P = new Parts(); P.ao = null;
  const Hm = H * 2.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.rod([sx * 0.45, 0, sz * 0.45], [sx * 0.45, Hm, sz * 0.45], 0.07, yel, 'paint', 5);
  for (let i = 0; i < Hm / 1.4; i++) { const y = i * 1.4; for (const [a, b] of [[[1, 1], [-1, 1]], [[-1, 1], [-1, -1]], [[-1, -1], [1, -1]], [[1, -1], [1, 1]]] as number[][][]) P.rod([a[0] * 0.45, y, a[1] * 0.45], [b[0] * 0.45, y + 1.4, b[1] * 0.45], 0.035, yel, 'paint', 4); }
  G.add(P.build());
  const top = new THREE.Group(); top.position.y = Hm; G.add(top);
  const Q = new Parts(); Q.ao = null;
  Q.box(1.2, 1.2, 1.2, '#e8e8ee', 'paint', { p: [0, 0.6, 0] }, 0.1); Q.box(0.9, 0.8, 0.8, '#5a8ab8', 'paint', { p: [0.0, 1.0, 0.8] }, 0.1);
  const jibL = 17, cjL = 6; // jib (+x) and counter jib (-x)
  Q.rod([0, 1.3, 0.0], [0, 3.8, 0], 0.1, yel, 'paint', 6); // tower head
  for (const sz of [-0.3, 0.3]) { Q.rod([-cjL, 1.2, sz], [jibL, 1.2, sz], 0.07, yel, 'paint', 5); }
  Q.rod([-cjL, 1.2, 0], [jibL, 1.2, 0], 0.06, yel, 'paint', 5);
  Q.rod([-cjL, 1.2, 0.3], [-cjL, 1.2, -0.3], 0.05, yel, 'paint', 5);
  for (let i = 0; i < 11; i++) { const x0 = -cjL + i * (jibL + cjL) / 11, x1 = x0 + (jibL + cjL) / 22; Q.rod([x0, 1.2, 0.3], [x1, 1.55, 0], 0.03, yel, 'paint', 4); Q.rod([x1, 1.55, 0], [x1 + (jibL + cjL) / 22, 1.2, -0.3], 0.03, yel, 'paint', 4); }
  Q.rod([0, 3.8, 0], [jibL * 0.9, 1.25, 0], 0.025, '#3a3a44', 'iron', 4); Q.rod([0, 3.8, 0], [-cjL * 0.9, 1.25, 0], 0.025, '#3a3a44', 'iron', 4);
  Q.box(2.4, 1.4, 1.2, '#7a7a86', 'paint', { p: [-cjL + 1.4, 0.7, 0] }, 0.08);
  top.add(Q.build());
  const hook = new THREE.Group(); hook.position.set(jibL * 0.62, 1.1, 0); top.add(hook);
  { const Hq = new Parts(); Hq.ao = null; Hq.rod([0, 0, 0], [0, -1, 0], 0.012, '#2a2a30', 'iron', 3); Hq.box(0.4, 0.3, 0.3, '#ff7a1a', 'paint', { p: [0, -1.1, 0] }, 0.04); hook.add(Hq.build()); }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), glowMat('#ff3030', 2.2, '#300')); lamp.position.set(0, 3.9, 0); lamp.userData.normalMaterial = clearInk(); top.add(lamp);
  const cable = hook.children[0] as THREE.Object3D;
  shadowed(G);
  return { group: G, top, update(t) { top.rotation.y = 0.5 * Math.sin(t * 0.09 + H) + 0.6; hook.position.x = jibL * (0.55 + 0.25 * Math.sin(t * 0.21 + H * 2)); cable.scale.y = 3 + 2 * Math.sin(t * 0.33 + H); (lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(t * 3) > 0 ? 2.4 : 0.3; } };
}

// ------------------------------------------------------------------------------------------------ neon boards (physical emissive panels)
export function neonBoard(text: string, col: string, w = 6, h = 1.8, opt: { bg?: string; sub?: string } = {}): Prop {
  const W = 512, H = Math.max(64, Math.round(512 * h / w));
  const tex = canvasTexture(W, H, (c) => {
    c.fillStyle = opt.bg ?? '#10121c'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
    let px = H * 0.7; c.font = FONT(px); while (c.measureText(text).width > W * 0.86) { px *= 0.94; c.font = FONT(px); }
    c.shadowColor = col; c.shadowBlur = 26; c.strokeStyle = col; c.lineWidth = 10; c.lineJoin = 'round'; c.strokeText(text, W / 2, H * 0.54); c.shadowBlur = 0; c.strokeStyle = '#ffffff'; c.lineWidth = 3.5; c.strokeText(text, W / 2, H * 0.54);
    c.strokeStyle = col; c.lineWidth = 9; c.strokeRect(7, 7, W - 14, H - 14);
  });
  const G = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: '#10121c', map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 1.7, roughness: 0.5 });
  const side = std('#1a1a26');
  G.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), [side, side, side, side, m, side]));
  shadowed(G);
  return { group: G, update(t) { m.emissiveIntensity = 1.65 + 0.3 * (Math.sin(t * 6.3 + text.length * 1.7) > 0.8 ? 0 : 1) * 0.5; } };
}
/** a freestanding rooftop / roadside billboard on a steel frame: a glowing panel with a bold word (no flat overlays: it is a prop) */
export function billboardRoof(text: string, col: string, bg: string, w = 9, h = 4, leg = 3.2, sub?: string): Prop {
  const G = new THREE.Group(); const P = new Parts(); P.ao = null;
  const W = 512, H = Math.round(512 * h / w);
  const tex = canvasTexture(W, H, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
    let px = H * (sub ? 0.5 : 0.62); c.font = FONT(px); while (c.measureText(text).width > W * 0.88) { px *= 0.93; c.font = FONT(px); }
    c.lineJoin = 'round'; c.lineWidth = px * 0.14; c.strokeStyle = '#1a1020'; c.strokeText(text, W / 2, H * (sub ? 0.4 : 0.52)); c.fillStyle = col; c.fillText(text, W / 2, H * (sub ? 0.4 : 0.52));
    if (sub) { let p2 = H * 0.2; c.font = FONT(p2); while (c.measureText(sub).width > W * 0.84) { p2 *= 0.94; c.font = FONT(p2); } c.fillStyle = '#ffffff'; c.fillText(sub, W / 2, H * 0.78); }
    c.strokeStyle = col; c.lineWidth = 10; c.strokeRect(8, 8, W - 16, H - 16);
    c.fillStyle = col; for (let i = 0; i < 26; i++) { const x = 14 + (W - 28) * i / 25; c.beginPath(); c.arc(x, 14, 3.5, 0, TAU); c.arc(x, H - 14, 3.5, 0, TAU); c.fill(); }
  });
  const fm = new THREE.MeshStandardMaterial({ color: '#202020', map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 1.35, roughness: 0.45 });
  for (const sx of [-1, 1]) P.rod([sx * w * 0.3, 0, 0], [sx * w * 0.3, leg + 0.4, 0], 0.12, '#4a4858', 'iron', 6);
  P.box(w + 0.5, h + 0.5, 0.4, '#2a2733', 'paint', { p: [0, leg + h / 2 + 0.4, -0.1] }, 0.05);
  G.add(P.build());
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fm); face.position.set(0, leg + h / 2 + 0.4, 0.14); G.add(face);
  const neon = glowMat(col, 2.2); const ny = leg + h / 2 + 0.4;
  for (const [ww, hh, x, y] of [[w + 0.3, 0.12, 0, h / 2 + 0.2], [w + 0.3, 0.12, 0, -h / 2 - 0.2]] as number[][]) { const m = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.14), neon); m.position.set(x, ny + y, 0.2); m.userData.normalMaterial = clearInk(); G.add(m); }
  shadowed(G);
  return { group: G, update(t) { fm.emissiveIntensity = 1.35 + 0.18 * Math.sin(t * 4.1 + text.length); neon.emissiveIntensity = 2.0 + 0.8 * (Math.sin(t * 8 + w) > 0.2 ? 1 : 0); } };
}

// ------------------------------------------------------------------------------------------------ vehicles (instanced prototypes)
/** a cartoon car prototype, +x forward, body in WHITE vertex colour (tinted per instance), glass dark, lights, wheels */
export function carGeo(kind: 'car' | 'taxi' | 'van' | 'bus' | 'tram'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, col: string, m: THREE.Matrix4 | null = null) => { const o = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k); if (m) o.applyMatrix4(m); const c = new THREE.Color(col); const p = o.attributes.position; const a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } o.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(o); };
  const T = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V(sx, sy, sz));
  const rbox = (w: number, h: number, d: number, rad: number) => { const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3); const p = g.attributes.position; const v = V(0, 0, 0); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const hx = w / 2 - rad, hy = h / 2 - rad, hz = d / 2 - rad; const c = V(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z))); const dd = v.clone().sub(c); if (dd.lengthSq() > 0) dd.normalize().multiplyScalar(rad); p.setXYZ(i, c.x + dd.x, c.y + dd.y, c.z + dd.z); } g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m; };
  const wheel = (x: number, z: number, R = 0.34) => { const g = new THREE.CylinderGeometry(R, R, 0.26, 12); g.rotateX(HP); paint(g, '#26222c', T(x, R, z)); const h = new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.28, 8); h.rotateX(HP); paint(h, '#cfd2da', T(x, R, z)); };
  if (kind === 'bus' || kind === 'tram') {
    const L = kind === 'tram' ? 15 : 9.5, Wd = 2.5, Hh = kind === 'tram' ? 3.1 : 3.2;
    paint(rbox(L, Hh * 0.78, Wd, 0.28), '#ffffff', T(0, 0.65 + Hh * 0.39, 0)); // body (tinted)
    paint(rbox(L - 0.2, 0.9, Wd + 0.04, 0.2), '#26384a', T(0, 2.0, 0)); // window band
    for (let i = 0; i < (kind === 'tram' ? 7 : 4); i++) paint(new THREE.BoxGeometry(0.06, 0.96, Wd + 0.1), '#ffffff', T(-L / 2 + 1.0 + i * (L - 2) / ((kind === 'tram' ? 7 : 4) - 1), 2.0, 0)); // pillars (white * tint)
    paint(rbox(L + 0.02, 0.18, Wd + 0.1, 0.07), '#fffbe8', T(0, 2.62 + (kind === 'tram' ? 0.0 : 0.1), 0)); // roof lip
    paint(rbox(L * 0.5, 0.3, Wd * 0.6, 0.1), '#c0c4d0', T(-0.5, Hh + 0.62, 0)); // ac unit
    paint(new THREE.SphereGeometry(0.2, 8, 6), '#fff2a0', T(L / 2 - 0.02, 0.95, 0.8)); paint(new THREE.SphereGeometry(0.2, 8, 6), '#fff2a0', T(L / 2 - 0.02, 0.95, -0.8));
    for (const x of kind === 'tram' ? [-5.4, -3.8, 3.8, 5.4] : [-3.0, 3.2]) { wheel(x, 1.1); wheel(x, -1.1); }
    if (kind === 'tram') { paint(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 5), '#3a3a44', T(1, Hh + 1.2, 0, 1, 1, 1)); paint(new THREE.BoxGeometry(0.1, 0.06, 1.8), '#3a3a44', T(1.4, Hh + 1.95, 0)); }
  } else {
    const L = kind === 'van' ? 4.6 : 4.1, Wd = 1.9, Hb = 0.62;
    paint(rbox(L, Hb + 0.12, Wd, 0.22), '#ffffff', T(0, 0.34 + Hb / 2 + 0.06, 0)); // lower body (tinted)
    const cL = kind === 'van' ? L * 0.74 : L * 0.5, cx = kind === 'van' ? -0.25 : -0.2;
    paint(rbox(cL, 0.62, Wd * 0.88, 0.2), '#ffffff', T(cx, 1.28, 0)); // cabin (tinted)
    paint(rbox(cL * 0.86, 0.42, Wd * 0.9, 0.12), '#2b4660', T(cx, 1.3, 0)); // glass band
    paint(new THREE.BoxGeometry(0.06, 0.46, Wd * 0.92), '#ffffff', T(cx + (kind === 'van' ? 0.4 : 0.0), 1.3, 0)); // pillar
    paint(new THREE.SphereGeometry(0.13, 8, 6), '#fff6b0', T(L / 2 - 0.05, 0.72, 0.62)); paint(new THREE.SphereGeometry(0.13, 8, 6), '#fff6b0', T(L / 2 - 0.05, 0.72, -0.62));
    paint(new THREE.SphereGeometry(0.11, 8, 6), '#ff3030', T(-L / 2 + 0.05, 0.72, 0.65)); paint(new THREE.SphereGeometry(0.11, 8, 6), '#ff3030', T(-L / 2 + 0.05, 0.72, -0.65));
    wheel(L * 0.3, Wd / 2 - 0.1); wheel(L * 0.3, -Wd / 2 + 0.1); wheel(-L * 0.3, Wd / 2 - 0.1); wheel(-L * 0.3, -Wd / 2 + 0.1);
    paint(new THREE.BoxGeometry(0.1, 0.1, Wd * 0.7), '#cfd2da', T(L / 2, 0.45, 0)); paint(new THREE.BoxGeometry(0.1, 0.1, Wd * 0.7), '#cfd2da', T(-L / 2, 0.45, 0));
    paint(new THREE.BoxGeometry(0.05, 0.3, Wd * 0.5), '#2a2630', T(L / 2 + 0.01, 0.62, 0)); // grille
    for (const sz of [-1, 1]) { paint(new THREE.BoxGeometry(0.03, 0.5, 0.03), '#2a2630', T(cx + 0.35, 0.78, sz * (Wd / 2 + 0.01))); paint(new THREE.BoxGeometry(0.03, 0.5, 0.03), '#2a2630', T(cx - 0.45, 0.78, sz * (Wd / 2 + 0.01))); paint(new THREE.SphereGeometry(0.06, 6, 5), '#2a2630', T(cx + cL * 0.43, 1.18, sz * (Wd / 2 + 0.05))); }
    if (kind === 'taxi') { paint(rbox(0.7, 0.2, 0.34, 0.06), '#fff6b0', T(cx, 1.74, 0)); paint(new THREE.BoxGeometry(L * 0.7, 0.08, Wd + 0.02), '#14121a', T(0, 0.62, 0)); }
  }
  return mergeGeometries(parts, false)!;
}

// ------------------------------------------------------------------------------------------------ Liberty's giant golden kebab (doner on a spit)
export interface KebabProp extends Prop { height: number }
export function giantKebab(R = 1.9): KebabProp {
  const G = new THREE.Group(); const spin = new THREE.Group(); G.add(spin);
  // doner: a stack of rough meat slices (wide at the top, narrow at the bottom), alternating golden / amber / caramel bands, with crisp edges
  const profile = (u: number) => R * (0.5 + 0.5 * Math.pow(u, 0.85)) * (1 + 0.06 * Math.sin(u * 17));
  const slices = 14, H = R * 2.7;
  const cols = ['#ffc83c', '#f0a52a', '#ffd56a', '#e08a22', '#ffbf33', '#c8741a'];
  const gold = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.28, emissive: '#7a4208', emissiveIntensity: 0.55, envMapIntensity: 1.6 });
  const parts: THREE.BufferGeometry[] = [];
  const rr = rng(9);
  for (let s = 0; s < slices; s++) {
    const u0 = s / slices, u1 = (s + 1) / slices, y0 = u0 * H, y1 = u1 * H - 0.05;
    const r0 = profile(u0), r1 = profile(u1); const seg = 40; const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 3, false); g.translate(0, (y0 + y1) / 2, 0);
    const p = g.attributes.position; const base = new THREE.Color(cols[s % cols.length]); const wob = rr() * 9;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i); const a = Math.atan2(z, x); const k = 1 + 0.07 * Math.sin(a * 5 + wob) + 0.05 * Math.sin(a * 9 + wob * 2) + 0.04 * Math.sin(y * 2.5 + a * 3); const edge = Math.abs(((y - y0) / (y1 - y0)) - 0.5) * 2; p.setXYZ(i, x * k * (1 + 0.04 * edge * edge), y, z * k * (1 + 0.04 * edge * edge)); }
    g.computeVertexNormals(); const o = g.toNonIndexed(); o.deleteAttribute('uv');
    const pp = o.attributes.position; const col = new Float32Array(pp.count * 3); const tc = new THREE.Color();
    for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); const e = Math.abs(((y - y0) / (y1 - y0)) - 0.5) * 2; const a = Math.atan2(pp.getZ(i), pp.getX(i)); tc.copy(base).multiplyScalar(0.78 + 0.28 * (1 - e * e) + 0.1 * Math.sin(a * 7 + s)); col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b; }
    o.setAttribute('color', new THREE.BufferAttribute(col, 3)); parts.push(o);
  }
  const meat = new THREE.Mesh(mergeGeometries(parts, false)!, gold); spin.add(meat);
  const P = new Parts(); P.ao = null;
  P.rod([0, -R * 0.9, 0], [0, H + R * 1.5, 0], 0.07, '#e8ecf4', 'iron', 8); // the spit
  P.cyl(0.0, R * 0.62, 0.35, '#f0c040', 'paint', { p: [0, H + 0.12, 0] }, 20); P.cyl(R * 0.62, R * 0.62, 0.12, '#f4d070', 'paint', { p: [0, H - 0.0, 0] }, 20);
  P.sph(0.22, '#e8ecf4', 'iron', { p: [0, H + R * 1.5 + 0.1, 0] }, 10, 8); // finial ball
  P.cyl(R * 0.5, R * 0.62, 0.3, '#2a2630', 'iron', { p: [0, -R * 0.55, 0] }, 16); // drip tray
  // tomato + onion rings at the base for the funny salad
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; P.sph(0.26, i % 2 ? '#e6322a' : '#f4e0f0', 'paint', { p: [Math.cos(a) * R * 0.46, -R * 0.35, Math.sin(a) * R * 0.46], s: [1, 0.75, 1] }, 10, 8); }
  const pole = P.build(); spin.add(pole);
  G.add(spin);
  // steam wisps + sparkles (always-facing, clear-ink so they have no outline)
  const steamM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, opacity: 0.5 });
  const wisps = Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), steamM.clone()); m.userData.normalMaterial = clearInk(); m.renderOrder = 6; G.add(m); return { m, ph: i / 9, a: i * 2.4 }; });
  const star = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU - HP, rad = i % 2 ? 0.22 : 1; star.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } star.closePath();
  const sg = new THREE.ShapeGeometry(star);
  const sparks = Array.from({ length: 12 }, (_, i) => { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4b0').multiplyScalar(2.4), side: THREE.DoubleSide, transparent: true, depthWrite: false })); m.userData.normalMaterial = clearInk(); m.renderOrder = 7; const a = i * 2.39996, d = R * (1.0 + (i % 3) * 0.22); m.position.set(Math.cos(a) * d, H * (0.2 + 0.75 * ((i * 0.37) % 1)), Math.sin(a) * d + 0.4); G.add(m); return { m, ph: i * 0.83, sz: R * (0.28 + 0.2 * (i % 3)) }; });
  shadowed(G);
  return {
    group: G, height: H + R * 1.5,
    update(t, cam) {
      spin.rotation.y = t * 0.9;
      wisps.forEach((w) => { const u = (t * 0.25 + w.ph) % 1; w.m.position.set(Math.cos(w.a + t * 0.4) * R * 0.5 * (0.3 + u), H + 0.5 + u * R * 2.1, Math.sin(w.a + t * 0.4) * R * 0.5 * (0.3 + u)); const s = (0.7 + u * 1.8) * Math.sin(u * Math.PI) * R * 0.45; w.m.scale.setScalar(Math.max(0.001, s)); (w.m.material as THREE.MeshBasicMaterial).opacity = 0.55 * Math.sin(u * Math.PI); });
      sparks.forEach((s) => { const k = Math.max(0, Math.sin(t * 3.3 + s.ph)); const sc = s.sz * Math.pow(k, 1.6); s.m.scale.setScalar(Math.max(0.0001, sc)); s.m.visible = sc > 0.01; if (cam) s.m.quaternion.copy(cam.quaternion).premultiply(G.getWorldQuaternion(new THREE.Quaternion()).invert()); });
      (gold.emissiveIntensity) = 0.5 + 0.12 * Math.sin(t * 2.2);
    },
  };
}

// ------------------------------------------------------------------------------------------------ HOLLYWOOD letters (block 3D letters from polygons)
const LETTER_H = 1, LW = 0.66;
function polyShape(pts: [number, number][], holes: [number, number][][] = []) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); for (const h of holes) { const p = new THREE.Path(); h.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); s.holes.push(p); } return s; }
const arcPts2 = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 18): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as [number, number]; });
/** outline shapes of a block letter in a 1 (tall) x ~0.66 (wide) box, y up, centred on x = 0 */
export function letterShapes(ch: string): { shapes: THREE.Shape[]; w: number } {
  const w = LW, t = 0.2, x0 = -w / 2, x1 = w / 2; const S: THREE.Shape[] = [];
  const rect = (a: number, b: number, c: number, d: number) => polyShape([[a, b], [c, b], [c, d], [a, d]]);
  if (ch === 'H') { S.push(rect(x0, 0, x0 + t, 1), rect(x1 - t, 0, x1, 1), rect(x0 + t - 0.001, 0.42, x1 - t + 0.001, 0.58)); }
  else if (ch === 'L') { S.push(rect(x0, 0, x0 + t, 1), rect(x0, 0, x1, t * 0.95)); }
  else if (ch === 'O') { const out = [...arcPts2(0, 1 - w / 2, w / 2, w / 2, 0, Math.PI), ...arcPts2(0, w / 2, w / 2, w / 2, Math.PI, TAU)]; const inn = [...arcPts2(0, 1 - w / 2, w / 2 - t, w / 2 - t * 0.9, 0, Math.PI), ...arcPts2(0, w / 2, w / 2 - t, w / 2 - t * 0.9, Math.PI, TAU)].reverse(); S.push(polyShape(out, [inn])); }
  else if (ch === 'D') { const R = w / 2; const out: [number, number][] = [[x0, 0], [0.0, 0], ...arcPts2(0, R, R, R, -HP, 0, 8), ...arcPts2(0, 1 - R, R, R, 0, HP, 8), [x0, 1]]; const inn: [number, number][] = [[x0 + t, t], [0.0, t], ...arcPts2(0, R, R - t, R - t, -HP, 0, 8), ...arcPts2(0, 1 - R, R - t, R - t, 0, HP, 8), [x0 + t, 1 - t]]; S.push(polyShape(out, [inn.reverse()])); }
  else if (ch === 'Y') { const m = 0.42; S.push(polyShape([[x0, 1], [x0 + t * 1.15, 1], [0.0, m + 0.12], [-t * 0.5, m]]), polyShape([[x1, 1], [x1 - t * 1.15, 1], [0.0, m + 0.12], [t * 0.5, m]]), rect(-t * 0.5, 0, t * 0.5, m + 0.1)); }
  else if (ch === 'W') { const ww = 0.92, a = -ww / 2, b = ww / 2, q = ww / 4; const leg = (xa: number, ya: number, xb: number, yb: number, th: number) => polyShape([[xa - th, ya], [xa + th, ya], [xb + th, yb], [xb - th, yb]]); const th = t * 0.62; S.push(leg(a + th, 1, a + q, 0.0, th), leg(a + q, 0.0, 0, 0.74, th), leg(0, 0.74, b - q, 0.0, th), leg(b - q, 0.0, b - th, 1, th)); return { shapes: S, w: ww }; }
  return { shapes: S, w };
}
/** the whole word as one group of white 3D letters (extruded), each with a back brace; `letterH` metres tall, `gap` between letters */
export function hollywoodSign(word: string, letterH: number, gap: number, depth = 1.3): { group: THREE.Group; width: number; letterAt: { x: number; w: number }[]; glow: THREE.MeshStandardMaterial } {
  const G = new THREE.Group(); const letterAt: { x: number; w: number }[] = [];
  const glow = new THREE.MeshStandardMaterial({ color: '#fff4d8', emissive: '#ffd878', emissiveIntensity: 0.75, roughness: 0.4, metalness: 0.05 });
  const side = new THREE.MeshStandardMaterial({ color: '#e8e0d0', roughness: 0.55 });
  const haloTex = canvasTexture(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(255,236,160,0.85)'); g.addColorStop(0.5, 'rgba(255,220,120,0.35)'); g.addColorStop(1, 'rgba(255,210,100,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, opacity: 0.75, side: THREE.DoubleSide });
  let total = 0; const items = word.split('').map((ch) => { const L = letterShapes(ch); total += L.w * letterH; return { ch, L }; }); total += gap * (word.length - 1);
  let x = -total / 2;
  const P = new Parts(); P.ao = null;
  for (const { L } of items) {
    const wL = L.w * letterH; const cx = x + wL / 2; letterAt.push({ x: cx, w: wL });
    for (const s of L.shapes) {
      const g = new THREE.ExtrudeGeometry(s, { depth: depth / letterH, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 10 });
      g.translate(0, 0, -depth / letterH / 2); g.scale(letterH, letterH, letterH); g.translate(cx, 0, 0);
      const m = new THREE.Mesh(g, [glow, side]); m.castShadow = true; m.receiveShadow = true; G.add(m);
    }
    { const hs = new THREE.Mesh(new THREE.PlaneGeometry(wL * 1.9, letterH * 1.7), haloMat); hs.position.set(cx, letterH * 0.5, -depth * 0.7); hs.userData.normalMaterial = clearInk(); hs.renderOrder = 3; G.add(hs); }
    // back braces (steel struts) + feet posts
    P.rod([cx - wL * 0.3, letterH * 0.1, -depth * 0.5], [cx - wL * 0.3, -letterH * 0.35, -depth * 3.2], 0.16, '#6a6a74', 'iron', 6); P.rod([cx + wL * 0.3, letterH * 0.1, -depth * 0.5], [cx + wL * 0.3, -letterH * 0.35, -depth * 3.2], 0.16, '#6a6a74', 'iron', 6);
    P.rod([cx - wL * 0.3, letterH * 0.8, -depth * 0.5], [cx - wL * 0.3, letterH * 0.5, -depth * 3.2], 0.13, '#6a6a74', 'iron', 6); P.rod([cx + wL * 0.3, letterH * 0.8, -depth * 0.5], [cx + wL * 0.3, letterH * 0.5, -depth * 3.2], 0.13, '#6a6a74', 'iron', 6);
    P.box(wL * 0.9, 0.4, depth * 1.4, '#8a8a94', 'paint', { p: [cx, 0.0, 0] }, 0.06);
    x += wL + gap;
  }
  G.add(P.build());
  return { group: G, width: total, letterAt, glow };
}
/** a soft additive light cone (spotlight beam) from the apex (0,0,0) along +y with half-angle ang */
export function beamCone(len: number, ang: number, col: string, op = 0.3): THREE.Mesh {
  const g = new THREE.ConeGeometry(Math.tan(ang) * len, len, 20, 1, true); g.rotateX(Math.PI); g.translate(0, len / 2, 0); // apex at the origin, the base opens upwards at y = len
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uOp: { value: op }, uLen: { value: len } },
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = position.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uCol; uniform float uOp; uniform float uLen; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float k = clamp(vY / uLen, 0.0, 1.0); float f = abs(dot(normalize(vN), normalize(vV))); float a = uOp * pow(f, 1.1) * pow(1.0 - k, 0.8) * smoothstep(0.0, 0.05, k); gl_FragColor = vec4(uCol, a); }',
    transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, fog: false,
  });
  const m = new THREE.Mesh(g, mat); m.userData.normalMaterial = clearInk(); m.renderOrder = 5; m.frustumCulled = false; return m;
}

// ------------------------------------------------------------------------------------------------ street furniture
export function streetTree(seed: number, H = 5.5): Prop {
  const r = rng(seed * 11 + 2); const P = new Parts(); P.ao = null;
  P.cyl(0.11, 0.17, H * 0.55, '#7a5430', 'paint', { p: [0, H * 0.275, 0] }, 7);
  const cols = ['#3fb04a', '#58c85a', '#74d85a', '#2f9a44'];
  for (let i = 0; i < 5; i++) { const a = r() * TAU, d = 0.5 * r(); P.add(treeBlobGeo, cols[i % 4], 'paint', { p: [Math.cos(a) * d, H * 0.62 + i * 0.28, Math.sin(a) * d], s: [1.2 + r() * 0.5, 1.0 + r() * 0.4, 1.2 + r() * 0.5].map((v) => v * H * 0.19) as [number, number, number] }); }
  const G = P.build(); shadowed(G); return { group: G, update() { /* static */ } };
}
export function palmTree(seed: number, H = 9): Prop {
  const r = rng(seed * 7 + 1); const P = new Parts(); P.ao = null; const lean = (r() - 0.5) * 0.9;
  P.tube([[0, 0, 0], [lean * 0.4, H * 0.5, 0.1], [lean, H, 0]], 0.22, '#a8845a', 'paint', { segs: 12, radial: 7 });
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + r() * 0.3; const L = 3.6 + r() * 0.9; const pts: [number, number, number][] = [[lean, H, 0], [lean + Math.cos(a) * L * 0.45, H + 1.1, Math.sin(a) * L * 0.45], [lean + Math.cos(a) * L, H - 0.2 - r() * 0.6, Math.sin(a) * L]]; P.tube(pts, 0.09, '#2f9a44', 'paint', { segs: 8, radial: 4 }); for (let k = 0; k < 6; k++) { const u = 0.3 + k * 0.12; const px = lerp(pts[0][0], pts[2][0], u), pz = lerp(pts[0][2], pts[2][2], u), py = lerp(pts[0][1], pts[2][1], u) + 0.5 * Math.sin(u * 3) - u * u * 0.8; P.sph(0.55 - k * 0.04, ['#3fb04a', '#58c85a', '#2f9a44'][(i + k) % 3], 'paint', { p: [px, py, pz], s: [1.0, 0.16, 0.5], r: [0, -a, 0.2] }, 8, 4); } }
  P.sph(0.2, '#7a5430', 'paint', { p: [lean, H - 0.1, 0] }, 8, 6);
  const G = P.build(); shadowed(G); return { group: G, update(t) { G.rotation.z = 0.01 * Math.sin(t * 0.9 + seed); } };
}
export function streetLamp(): Prop {
  const P = new Parts(); P.ao = null;
  P.rod([0, 0, 0], [0, 7.4, 0], 0.1, '#3a3a46', 'iron', 6, 0.07); P.rod([0, 7.4, 0], [1.6, 7.9, 0], 0.07, '#3a3a46', 'iron', 6); P.box(0.8, 0.16, 0.34, '#4a4a56', 'paint', { p: [1.7, 7.85, 0] }, 0.03);
  const G = P.build(); shadowed(G); return { group: G, update() { /* static */ } };
}
/** a pepper-grinder fountain: the monument at the heart of the plaza (callback to the story) */
export function pepperMonument(): Prop {
  const G = new THREE.Group(); const P = new Parts(); P.ao = null;
  P.cyl(3.4, 3.6, 0.7, '#d8d2c0', 'paint', { p: [0, 0.35, 0] }, 28); P.cyl(3.0, 3.0, 0.12, '#46c0f0', 'paint', { p: [0, 0.74, 0] }, 28);
  P.cyl(1.0, 1.25, 0.8, '#c8c0aa', 'paint', { p: [0, 1.1, 0] }, 20);
  P.lathe([[0, 1.5], [0.82, 1.5], [0.95, 2.3], [0.78, 3.3], [0.62, 4.1], [0.5, 4.4], [0, 4.4]], '#8a4a24', 'paint', {}, 28); // wooden body
  P.tor(0.85, 0.07, '#e8b84a', 'paint', { p: [0, 2.2, 0], r: [HP, 0, 0] }, 24, 6); P.tor(0.66, 0.06, '#e8b84a', 'paint', { p: [0, 3.5, 0], r: [HP, 0, 0] }, 24, 6);
  P.sph(0.5, '#e8b84a', 'paint', { p: [0, 4.65, 0], s: [1, 0.7, 1] }, 18, 10); P.rod([0, 4.9, 0], [0, 5.5, 0], 0.07, '#e8b84a', 'paint', 6);
  P.rod([0, 5.5, 0], [0.9, 5.5, 0], 0.07, '#e8b84a', 'paint', 6); P.sph(0.17, '#e8b84a', 'paint', { p: [0.95, 5.5, 0] }, 10, 8);
  G.add(P.build());
  const spray = Array.from({ length: 14 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.8, depthWrite: false })); m.userData.normalMaterial = clearInk(); G.add(m); return { m, a: i * 0.449, ph: i / 14 }; });
  shadowed(G);
  return { group: G, update(t) { spray.forEach((s) => { const u = (t * 0.7 + s.ph) % 1; const rr = 0.35 + u * 2.2; s.m.position.set(Math.cos(s.a) * rr, 1.9 + 2.2 * u * (1 - u) * 2.3 - 0.0, Math.sin(s.a) * rr); s.m.scale.setScalar(0.8 + 0.6 * Math.sin(u * Math.PI)); }); } };
}
/** a tiny pedestrian prototype (capsule body + head), tinted per instance */
export function personGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, col: string, y: number, sx = 1, sy = 1, sz = 1) => { const o = g.toNonIndexed(); o.deleteAttribute('uv'); o.scale(sx, sy, sz); o.translate(0, y, 0); const p = o.attributes.position; const c = new THREE.Color(col); const a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } o.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(o); };
  add(new THREE.CylinderGeometry(0.2, 0.22, 0.75, 8), '#ffffff', 0.78); add(new THREE.SphereGeometry(0.17, 10, 8), '#f2c9a0', 1.3); add(new THREE.CylinderGeometry(0.07, 0.07, 0.42, 6), '#2a2a3a', 0.2); add(new THREE.SphereGeometry(0.18, 8, 6), '#2a2020', 1.34, 1, 0.7, 1);
  return mergeGeometries(parts, false)!;
}
/** sailboat (white hull, triangle sails) for the strait */
export function sailboat(seed: number): Prop {
  const G = new THREE.Group(); const P = new Parts(); P.ao = null; const col = ['#ff5a5a', '#3ac8ff', '#ffd23a', '#7ae05a'][seed % 4];
  P.lathe([[0, -0.6], [1.0, -0.2], [1.5, 0.35], [0.2, 0.4], [0, 0.4]], '#fffaf0', 'paint', { p: [0, 0, 0], r: [0, 0, HP], s: [1, 1, 1] }, 12);
  P.box(4.2, 0.5, 1.4, '#fffaf0', 'paint', { p: [0, 0.2, 0] }, 0.2); P.box(4.25, 0.12, 1.45, col, 'paint', { p: [0, 0.52, 0] }, 0.04);
  P.rod([0, 0.5, 0], [0, 6.4, 0], 0.07, '#d8d0c0', 'paint', 6);
  const sh = new THREE.Shape(); sh.moveTo(0.1, 0.8); sh.lineTo(0.1, 6.0); sh.lineTo(2.1, 1.0); sh.closePath(); const sg = new THREE.ShapeGeometry(sh); P.add(sg, '#ffffff', 'paint', { p: [0, 0, 0.04] }); P.add(sg, '#ffffff', 'paint', { p: [0, 0, -0.04], r: [0, Math.PI, 0] });
  const sh2 = new THREE.Shape(); sh2.moveTo(-0.1, 0.8); sh2.lineTo(-0.1, 5.2); sh2.lineTo(-1.9, 0.9); sh2.closePath(); P.add(new THREE.ShapeGeometry(sh2), col, 'paint', { p: [0, 0, 0.04] }); P.add(new THREE.ShapeGeometry(sh2), col, 'paint', { p: [0, 0, -0.04], r: [0, Math.PI, 0] });
  G.add(P.build()); G.scale.setScalar(1.5); shadowed(G);
  return { group: G, update() { /* placed by the world */ } };
}
export { sm as smoothstep };
