// Props for the 2026 Pulau Run payoff island (all procedural 3D, cel-shaded Core look, pure functions of t).
// Units: metres, +y up, the front of a prop faces +z. Every prop returns { group, update(t, cam) }.
import * as THREE from 'three';
import { Parts } from '../../engine/kit/props';
import { metricUVs } from '../../engine/kit/materials';
import { canvasTexture } from '../../engine/paint';
import { rng } from '../../engine/util';

const HP = Math.PI / 2;
const TAU = Math.PI * 2;
export interface Prop { group: THREE.Group; update(t: number, cam?: THREE.Camera): void }
const FONT = (px: number) => `900 ${px}px "CapSans","Inter",sans-serif`;
const sm = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** a mesh whose ink pass is empty (glows, puffs, sparkles: no outline) */
const clearInk = () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
export function glowMat(color: string, k = 1.4, base = '#111111') { return new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: k, roughness: 0.5 }); }
const std = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
const shadowed = <T extends THREE.Object3D>(o: T, cast = true) => { o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = cast; me.receiveShadow = true; } }); return o; };

// ------------------------------------------------------------------------------------------------ window facades
export interface WinOpts { cols: number; rows: number; seed: number; wall: string; pier: string; glass: [string, string]; lit: number; litCol?: string; bayPx?: number; sill?: string; spandrel?: string }
const texCache = new Map<string, { map: THREE.CanvasTexture; emi: THREE.CanvasTexture; w: number; h: number }>();
/** a tile of `cols` bays x `rows` floors (bay 1.1 m, floor 2.2 m): painted piers, spandrels, glass with sky gradient, a few lit windows in the emissive twin */
export function windowTex(o: WinOpts) {
  const key = JSON.stringify(o);
  const hit = texCache.get(key); if (hit) return hit;
  const bw = o.bayPx ?? 40, fh = bw * 2, W = o.cols * bw, H = o.rows * fh;
  const r = rng(o.seed * 97 + 5);
  const lit: boolean[] = []; for (let i = 0; i < o.cols * o.rows; i++) lit.push(r() < o.lit);
  const tint: number[] = []; for (let i = 0; i < o.cols * o.rows; i++) tint.push(r());
  const win = (c: CanvasRenderingContext2D, i: number, j: number, glass: boolean) => {
    const x = i * bw + bw * 0.2, y = j * fh + fh * 0.2, w = bw * 0.6, h = fh * 0.58;
    if (glass) {
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, o.glass[0]); g.addColorStop(1, o.glass[1]);
      c.fillStyle = g; c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.moveTo(x, y + h * 0.5); c.lineTo(x + w * 0.7, y); c.lineTo(x + w, y); c.lineTo(x, y + h * 0.9); c.closePath(); c.fill();
      c.fillStyle = o.sill ?? o.pier; c.fillRect(x + w / 2 - 1, y, 2, h);
      c.fillRect(x - 2, y + h, w + 4, 3);
    }
  };
  const map = canvasTexture(W, H, (c) => {
    c.fillStyle = o.wall; c.fillRect(0, 0, W, H);
    c.fillStyle = o.spandrel ?? o.wall;
    for (let j = 0; j < o.rows; j++) { c.fillRect(0, j * fh + fh * 0.82, W, fh * 0.18); }
    c.fillStyle = o.pier;
    for (let i = 0; i < o.cols; i++) c.fillRect(i * bw - 2, 0, 4, H);
    for (let j = 0; j < o.rows; j++) for (let i = 0; i < o.cols; i++) {
      win(c, i, j, true);
      if (lit[j * o.cols + i]) { c.fillStyle = o.litCol ?? '#ffe29a'; c.globalAlpha = 0.85; c.fillRect(i * bw + bw * 0.2, j * fh + fh * 0.2, bw * 0.6, fh * 0.58); c.globalAlpha = 1; c.fillStyle = o.sill ?? o.pier; c.fillRect(i * bw + bw * 0.5 - 1, j * fh + fh * 0.2, 2, fh * 0.58); }
    }
  }, [1, 1]);
  const emi = canvasTexture(W, H, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    for (let j = 0; j < o.rows; j++) for (let i = 0; i < o.cols; i++) if (lit[j * o.cols + i]) { c.fillStyle = o.litCol ?? '#ffd27a'; c.globalAlpha = 0.6 + tint[j * o.cols + i] * 0.4; c.fillRect(i * bw + bw * 0.2, j * fh + fh * 0.2, bw * 0.6, fh * 0.58); c.globalAlpha = 1; }
  }, [1, 1]);
  for (const t of [map, emi]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / (o.cols * 1.1), 1 / (o.rows * 2.2)); t.anisotropy = 8; }
  const res = { map, emi, w: o.cols * 1.1, h: o.rows * 2.2 };
  texCache.set(key, res);
  return res;
}
export function facadeMat(o: WinOpts, glow = 0.7) {
  const t = windowTex(o);
  const m = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emi, emissive: '#ffffff', emissiveIntensity: glow, roughness: 0.62, metalness: 0 });
  return m;
}
/** one block of the facade material with metre UVs */
function slab(w: number, d: number, y0: number, y1: number, wall: THREE.Material, roof: THREE.Material, x = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, y1 - y0, d); g.translate(x, (y0 + y1) / 2, z);
  metricUVs(g, { scale: 1 });
  return new THREE.Mesh(g, [wall, wall, roof, roof, wall, wall]);
}

// ------------------------------------------------------------------------------------------------ generic skyscraper block (the crammed filler)
export interface BlockOpts { w: number; d: number; h: number; wall: string; pier: string; glass?: [string, string]; roof: string; seed: number; top?: 'flat' | 'step' | 'water' | 'dome' | 'spire'; accent?: string; lit?: number; sign?: { text: string; col: string; bg: string } }
export function skyscraper(o: BlockOpts): Prop {
  const G = new THREE.Group();
  const floors = Math.max(3, Math.round(o.h / 2.2)), h = floors * 2.2;
  const wall = facadeMat({ cols: Math.max(4, Math.round(o.w / 1.1 / 2) * 2), rows: 6, seed: o.seed, wall: o.wall, pier: o.pier, glass: o.glass ?? ['#6fb1d6', '#356f98'], lit: o.lit ?? 0.22, spandrel: o.pier });
  const roofM = std(o.roof, { roughness: 0.9 });
  const trimM = std(o.accent ?? o.pier);
  const steps = o.top === 'step' || o.top === 'spire' ? [[1, 0.0, 0.62], [0.74, 0.62, 0.84], [0.5, 0.84, 1]] : [[1, 0, 1]];
  let prevTop = 0;
  for (const [k, a, b] of steps) {
    const y0 = Math.round(h * a / 2.2) * 2.2, y1 = Math.round(h * b / 2.2) * 2.2;
    if (y1 <= y0) continue;
    G.add(slab(o.w * k, o.d * k, y0, y1, wall, roofM));
    const cor = new THREE.Mesh(new THREE.BoxGeometry(o.w * k + 0.35, 0.3, o.d * k + 0.35), trimM); cor.position.y = y1 + 0.05; G.add(cor);
    prevTop = y1;
  }
  const P = new Parts(); P.ao = null;
  const topW = o.w * steps[steps.length - 1][0];
  if (o.top === 'water') { // a wooden water tank on stilts, New York style
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.rod([sx * topW * 0.3, prevTop, sz * topW * 0.3], [sx * topW * 0.3, prevTop + 1.5, sz * topW * 0.3], 0.07, '#2a2630', 'iron', 6);
    P.cyl(topW * 0.36, topW * 0.36, 1.7, '#a8703c', 'darkwood', { p: [0, prevTop + 2.3, 0] }, 14);
    P.cyl(0.02, topW * 0.4, 0.7, '#6a4426', 'darkwood', { p: [0, prevTop + 3.5, 0] }, 14);
    for (const y of [1.7, 2.7]) P.tor(topW * 0.37, 0.04, '#2a2630', 'iron', { p: [0, prevTop + y, 0], r: [HP, 0, 0] }, 18, 5);
  } else if (o.top === 'dome') {
    P.sph(topW * 0.4, o.accent ?? '#3f8f7a', 'paint', { p: [0, prevTop + 0.2, 0], s: [1, 0.9, 1] }, 20, 12);
    P.rod([0, prevTop + topW * 0.4, 0], [0, prevTop + topW * 0.4 + 2.0, 0], 0.06, '#d8d0c0', 'paint', 6);
  } else if (o.top === 'spire') {
    P.lathe([[0, prevTop], [topW * 0.4, prevTop], [topW * 0.3, prevTop + 1.5], [topW * 0.18, prevTop + 3.0], [0.05, prevTop + 5.6]], '#d6d8de', 'paint', {}, 12);
  } else { // flat roofs: ac box + tiny tank
    P.box(topW * 0.3, 0.5, topW * 0.3, '#9a9aa4', 'paint', { p: [topW * 0.2, prevTop + 0.35, -topW * 0.15] }, 0.04);
    P.cyl(0.35, 0.35, 0.9, '#c8c0b0', 'paint', { p: [-topW * 0.22, prevTop + 0.55, topW * 0.2] }, 10);
  }
  G.add(P.build());
  if (o.sign) {
    const tex = canvasTexture(512, 128, (c) => { c.fillStyle = o.sign!.bg; c.fillRect(0, 0, 512, 128); c.strokeStyle = o.sign!.col; c.lineWidth = 6; c.strokeRect(5, 5, 502, 118); c.fillStyle = o.sign!.col; c.font = FONT(78); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.sign!.text, 256, 68); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(o.w * 0.8, o.w * 0.2), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 1.1, roughness: 0.5 }));
    m.position.set(0, 3.1, o.d / 2 + 0.04); G.add(m);
  }
  shadowed(G);
  return { group: G, update() { /* static */ } };
}

// ------------------------------------------------------------------------------------------------ the Empire State Building
export function empireState(): Prop & { beacon: THREE.Mesh; crown: THREE.Mesh; top: THREE.Vector3; height: number } {
  const G = new THREE.Group();
  const wall = facadeMat({ cols: 12, rows: 6, seed: 4, wall: '#efe5cc', pier: '#d6c6a2', glass: ['#79b9de', '#3b7aa6'], lit: 0.2, spandrel: '#e2d4b4', litCol: '#ffe9a8' }, 0.65);
  const roofM = std('#cfc3a8', { roughness: 0.9 });
  const gold = std('#e8b84a', { metalness: 0.4, roughness: 0.35, emissive: '#6a4a10', emissiveIntensity: 0.25 });
  const stone2 = std('#f4ecd6');
  const tiers: [number, number, number][] = [[10.6, 0, 4.4], [8.8, 4.4, 8.8], [7.2, 8.8, 24.2], [6.0, 24.2, 30.8], [4.8, 30.8, 35.2], [3.6, 35.2, 37.4]];
  for (const [w, y0, y1] of tiers) {
    G.add(slab(w, w, y0, y1, wall, roofM));
    const cor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.3, w + 0.4), stone2); cor.position.y = y1 + 0.02; G.add(cor);
    // corner pilasters: light stone ribs that catch the sun (art deco verticals)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const rib = new THREE.Mesh(new THREE.BoxGeometry(0.34, y1 - y0, 0.34), stone2); rib.position.set(sx * w / 2, (y0 + y1) / 2, sz * w / 2); G.add(rib); }
  }
  // entrance: dark arched door with a gold canopy on the front
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 0.3), std('#2a2630')); door.position.set(0, 1.4, 5.35); G.add(door);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 1.6), gold); canopy.position.set(0, 3.2, 5.9); G.add(canopy);
  for (const sx of [-1, 1]) { const col = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.1, 8), gold); col.position.set(sx * 1.6, 1.55, 6.55); G.add(col); }
  // observation deck: glass band + gold rail
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.3, 2.9), glowMat('#8fe6ff', 0.55, '#2a5a7a')); glass.position.y = 38.05; G.add(glass);
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 3.0), gold); m.position.set(-1.2 + i * 0.8, 38.05, 0); G.add(m); const m2 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.4, 0.12), gold); m2.position.set(0, 38.05, -1.2 + i * 0.8); G.add(m2); }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 3.4), gold); rail.position.y = 37.5; G.add(rail);
  // crown: stepped setbacks lit in a slow colour cycle, then a lantern, spire and mast
  const crownMat = new THREE.MeshStandardMaterial({ color: '#efe4c8', emissive: '#ff9ad0', emissiveIntensity: 0.32, roughness: 0.6 });
  const crown = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.3, 2.3), crownMat); crown.position.y = 39.45; G.add(crown);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.6), crownMat); c2.position.y = 40.65; G.add(c2);
  const c3 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 1.0), crownMat); c3.position.y = 41.65; G.add(c3);
  const P = new Parts(); P.ao = null;
  for (const [w, y0, y1] of [[2.3, 38.8, 40.1], [1.6, 40.1, 41.2], [1.0, 41.2, 42.1]]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(0.2, y1 - y0 + 0.15, 0.2, '#fff6dc', 'paint', { p: [sx * w / 2, (y0 + y1) / 2, sz * w / 2] }, 0.02); // deco corner fins
  for (const [w, yy] of [[2.3, 39.4], [1.6, 40.65], [1.0, 41.65]]) for (let i = 0; i < 4; i++) { P.box(w * 0.5, 0.5, 0.06, '#34506a', 'paint', { p: [0, yy, (w / 2 + 0.03) * (i < 2 ? 1 : -1)], r: [0, i % 2 ? HP : 0, 0] }, 0.01); }
  P.lathe([[0, 42.1], [0.62, 42.1], [0.5, 43.2], [0.34, 44.3], [0.16, 45.3], [0.06, 46.0]], '#f0d890', 'paint', {}, 14);
  const mastCols = ['#e04b3d', '#f8f4ea'];
  for (let i = 0; i < 6; i++) P.cyl(0.1 - i * 0.004, 0.1 - (i - 0.0) * 0.004 + 0.004, 0.9, mastCols[i % 2], 'paint', { p: [0, 46.0 + 0.45 + i * 0.9, 0] }, 8);
  P.sph(0.11, '#f8f4ea', 'paint', { p: [0, 51.45, 0] }, 8, 6);
  // tropical lei: a garland of flowers round the second setback + a tiny paper umbrella flag on the antenna
  const lr = rng(77);
  const lei = [];
  for (let i = 0; i < 44; i++) { const a = (i / 44) * TAU; const R = 4.7; lei.push([Math.cos(a) * R * (0.5 + 0.5 * Math.abs(Math.cos(a))) , Math.sin(a) * R * (0.5 + 0.5 * Math.abs(Math.sin(a)))]); void lr; }
  const flowerCols = ['#ff5fa2', '#ffd23a', '#ff8a3a', '#ffffff', '#c04ad8'];
  const ring = (R: number, y: number, n: number, rad: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU; const sq = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const rr = R / sq;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr; const dip = Math.sin(a * 2) * 0.12;
      P.sph(rad, flowerCols[i % flowerCols.length], 'paint', { p: [x, y + dip, z] }, 8, 6);
    }
  };
  ring(4.45 + 0.28, 8.5, 70, 0.26);
  ring(4.45 + 0.28, 8.5, 70, 0.0001);
  void lei;
  G.add(P.build());
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), glowMat('#ff2a2a', 2.2, '#550000')); beacon.position.y = 51.75; G.add(beacon);
  shadowed(G);
  const prop = {
    group: G, beacon, crown, top: new THREE.Vector3(0, 51.8, 0), height: 51.8,
    update(t: number) {
      const h = (t * 0.07) % 1; // slow pastel cycle: pink -> gold -> cyan -> violet
      crownMat.emissive.setHSL(0.92 + h * 0.9 - Math.floor(0.92 + h * 0.9), 0.85, 0.62);
      crownMat.emissiveIntensity = 0.34 + 0.06 * Math.sin(t * 2.2);
      (beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + 2.2 * sm(0.3, 0.7, 0.5 + 0.5 * Math.sin(t * 3.4));
    },
  };
  return prop;
}

// ------------------------------------------------------------------------------------------------ the giant golden nutmeg (split, with red mace lace)
export function giantNutmeg(R = 1.5, yaw = 0.8): Prop & { star: (t: number, cam?: THREE.Camera) => void } {
  const G = new THREE.Group();
  const ex = 0.84, ey = 1.18, ez = 0.84; // egg proportions
  const goldM = new THREE.MeshStandardMaterial({ color: '#ffc43a', metalness: 0.4, roughness: 0.3, emissive: '#a86a0c', emissiveIntensity: 0.7 });
  // a golden egg with a 90 degree wedge cut out of the front (the notch faces +z): shows the marbled inside like a split nutmeg
  const PH0 = (3 * Math.PI) / 4, PHL = 1.5 * Math.PI;
  const half = new THREE.SphereGeometry(R, 56, 32, PH0, PHL, 0, Math.PI);
  half.scale(ex, ey, ez);
  { const p = half.attributes.position; const v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const b = 1 + 0.02 * Math.sin(v.x * 7 + v.y * 5) * Math.cos(v.y * 6 - v.z * 4); p.setXYZ(i, v.x * b, v.y * b, v.z * b); } half.computeVertexNormals(); }
  const shell = new THREE.Mesh(half, goldM); G.add(shell);
  const tex = canvasTexture(512, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 512, 0); g.addColorStop(0, '#f8e3ae'); g.addColorStop(0.7, '#f0cf84'); g.addColorStop(1, '#d9a24a'); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let k = 1; k <= 9; k++) { const rx = 54 * k * 0.95, ry = 28 * k + 20; c.strokeStyle = k % 2 ? 'rgba(150,84,22,0.65)' : 'rgba(190,120,40,0.5)'; c.lineWidth = k % 2 ? 7 : 4; c.beginPath(); for (let i = 0; i <= 60; i++) { const a = -HP + (i / 60) * Math.PI; const w = 1 + 0.07 * Math.sin(a * 6 + k * 1.7) + 0.04 * Math.sin(a * 11 + k); const x = Math.cos(a) * rx * w, y = 256 + Math.sin(a) * Math.min(250, ry) * w; if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke(); }
    c.fillStyle = '#7a4412'; c.beginPath(); c.ellipse(0, 256, 36, 92, 0, -HP, HP); c.fill();
    c.strokeStyle = '#4a2408'; c.lineWidth = 22; c.beginPath(); c.ellipse(0, 256, 500, 494, 0, -HP, HP); c.stroke();
  });
  const cutM = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffcf70', emissiveIntensity: 0.4, roughness: 0.55 });
  for (const phi of [Math.PI / 4, (3 * Math.PI) / 4]) {
    const sh = new THREE.Shape(); for (let k = 0; k <= 48; k++) { const a = -HP + (k / 48) * Math.PI; sh.lineTo(Math.cos(a) * R * ex, Math.sin(a) * R * ey); } sh.closePath();
    const fg = new THREE.ShapeGeometry(sh, 24); const up = fg.attributes.position, uvs = fg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < up.count; i++) uvs.setXY(i, up.getX(i) / (R * ex), 0.5 + 0.5 * up.getY(i) / (R * ey));
    const f = new THREE.Mesh(fg, cutM); f.rotation.order = 'YXZ'; f.rotation.y = Math.PI + phi; if (phi < Math.PI / 2) f.rotation.x = Math.PI; G.add(f);
  }
  // mace: a red lace net over the shell (meridians that wiggle + latitude rings), thin tubes
  const P = new Parts(); P.ao = null;
  const onShell = (th: number, ph: number, off = 1.035): [number, number, number] => [-Math.sin(th) * Math.cos(ph) * R * ex * off, Math.cos(th) * R * ey * off, Math.sin(th) * Math.sin(ph) * R * ez * off];
  const red = '#d92b36';
  for (let j = 0; j < 11; j++) {
    const ph0 = PH0 + 0.12 + (j / 10) * (PHL - 0.24);
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 16; k++) { const th = 0.12 + (k / 16) * (Math.PI - 0.24); pts.push(onShell(th, ph0 + 0.08 * Math.sin(th * 5 + j * 1.7))); }
    P.tube(pts, R * 0.04, red, 'paint', { segs: 32, radial: 6 });
  }
  for (const th of [0.55, 0.95, 1.4, 1.85, 2.3]) {
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 30; k++) pts.push(onShell(th + 0.05 * Math.sin(k * 1.1), PH0 + 0.05 + (k / 30) * (PHL - 0.1)));
    P.tube(pts, R * 0.034, red, 'paint', { segs: 48, radial: 6 });
  }
  G.add(P.build());
  // sparkles: 4-point star plates that always face the camera, twinkling on fixed phases
  const star = new THREE.Shape(); const sp = 8; for (let i = 0; i < sp; i++) { const a = (i / sp) * TAU - HP, r = i % 2 ? 0.22 : 1; star.lineTo(Math.cos(a) * r, Math.sin(a) * r); } star.closePath();
  const sg = new THREE.ShapeGeometry(star);
  const sparkles: { m: THREE.Mesh; ph: number; sz: number }[] = [];
  const r2 = rng(5);
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4b0').multiplyScalar(2.2), side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    const a = r2() * TAU, rr = R * (1.0 + r2() * 0.55);
    m.position.set(Math.cos(a) * rr * 0.9, Math.sin(a * 1.3) * rr * 1.1, R * (0.2 + r2() * 0.9));
    m.userData.normalMaterial = clearInk(); m.renderOrder = 6;
    G.add(m); sparkles.push({ m, ph: r2() * TAU, sz: R * (0.3 + r2() * 0.35) });
  }
  const star2 = (t: number, cam?: THREE.Camera) => {
    for (const s of sparkles) {
      const k = Math.max(0, Math.sin(t * 3.1 + s.ph)); const sc = s.sz * Math.pow(k, 1.6);
      s.m.scale.setScalar(Math.max(0.0001, sc)); s.m.visible = sc > 0.01;
      if (cam) s.m.quaternion.copy(cam.quaternion).premultiply(G.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
  };
  shadowed(G);
  return { group: G, update(t, cam) { star2(t, cam); G.rotation.y = yaw + 0.1 * Math.sin(t * 0.7); }, star: star2 };
}

// ------------------------------------------------------------------------------------------------ the Statue of Liberty (copper-green, shades on, holding the giant nutmeg)
export interface LibertyProp extends Prop { nutmeg: Prop; nutmegAt: THREE.Vector3; head: THREE.Vector3; height: number }
export function liberty(): LibertyProp {
  const G = new THREE.Group();
  const P = new Parts(); P.ao = null;
  const stone = '#c9c1ac', stone2 = '#b0a88f';
  // pedestal: a fort base, a tapering plinth and a cornice
  P.box(5.6, 0.7, 5.6, stone2, 'paint', { p: [0, 0.35, 0] }, 0.05);
  P.box(4.6, 0.9, 4.6, stone, 'paint', { p: [0, 1.15, 0] }, 0.05);
  P.add(new THREE.CylinderGeometry(1.95, 2.45, 2.4, 4, 1), stone, 'paint', { p: [0, 2.8, 0], r: [0, Math.PI / 4, 0] });
  P.box(4.1, 0.34, 4.1, stone2, 'paint', { p: [0, 4.17, 0] }, 0.03);
  P.box(3.5, 0.2, 3.5, stone, 'paint', { p: [0, 4.38, 0] }, 0.03);
  for (const s of [-1, 1]) for (const k of [-0.5, 0.5]) { P.box(0.3, 2.0, 0.08, stone2, 'paint', { p: [k * 2.6, 2.9, s * 1.75] }, 0.01); }
  const PB = 4.5; // plinth top
  const body = new THREE.Group(); body.position.y = PB; G.add(body);
  // body: a lathe with soft robe pleats and a slight lean; vertex-coloured light verdigris to dark
  const prof: [number, number][] = [[0, 0], [1.62, 0], [1.66, 0.35], [1.5, 1.4], [1.28, 2.6], [1.08, 3.7], [1.0, 4.5], [1.1, 5.4], [0.98, 6.0], [0.62, 6.45], [0.34, 6.7], [0, 6.75]];
  const lg = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 56);
  { const p = lg.attributes.position; const col = new Float32Array(p.count * 3); const cA = new THREE.Color('#2f8f7c'), cB = new THREE.Color('#86d8b8'); const v = new THREE.Vector3(); const tc = new THREE.Color();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x); const y = v.y; const pl = 1 + (0.09 * Math.sin(a * 9 + y * 0.9) + 0.05 * Math.sin(a * 5 - y * 1.7)) * sm(0.1, 1.2, y) * (1 - sm(5.3, 6.4, y)); p.setXYZ(i, v.x * pl, y, v.z * pl); tc.copy(cA).lerp(cB, sm(0, 6.5, y) * 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(a * 9 + y * 0.9))); col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b; }
    lg.setAttribute('color', new THREE.BufferAttribute(col, 3)); lg.computeVertexNormals(); }
  const bodyM = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 })); body.add(bodyM);
  const Q = new Parts(); Q.ao = null;
  const verd = '#4fb59c', verdD = '#2f8f7c', verdL = '#7fd3b4';
  // drapery: raised fold ridges running from the belt to the hem (they catch the ink + a lighter tone)
  for (let i = 0; i < 13; i++) { const a = (i / 13) * TAU + 0.3; const wob = 0.12 * Math.sin(i * 2.3); const r1 = 1.07, r2 = 1.7; Q.rod([Math.cos(a) * r1, 4.3, Math.sin(a) * r1], [Math.cos(a + wob) * r2, 0.25, Math.sin(a + wob) * r2], 0.06, i % 2 ? verdD : verdL, 'paint', 6, 0.1); }
  // belt + sash across the chest
  Q.tor(1.0, 0.1, verdD, 'paint', { p: [0, 4.5, 0], r: [HP, 0, 0] }, 28, 8);
  Q.tube([[-0.9, 5.7, 0.35], [-0.2, 5.1, 0.95], [0.5, 4.5, 0.95], [1.0, 4.1, 0.45]], 0.1, verdL, 'paint', { segs: 14, radial: 6 });
  // raised right arm (sleeve flares at the elbow), bent hand up under the torch
  Q.tube([[0.8, 5.8, 0.05], [1.35, 6.5, 0.1], [1.55, 7.6, 0.1], [1.45, 8.7, 0.05]], 0.3, verd, 'paint', { segs: 18, radial: 12 });
  Q.sph(0.4, verdL, 'paint', { p: [1.42, 8.95, 0.05], s: [1, 0.9, 1] }, 14, 10);
  Q.tube([[1.0, 5.7, 0.2], [1.4, 6.4, 0.38], [1.6, 7.1, 0.25]], 0.45, verdD, 'paint', { segs: 10, radial: 12 }); // billowing sleeve
  // left arm holding the tablet
  Q.tube([[-0.85, 5.6, 0.1], [-1.15, 4.8, 0.5], [-1.0, 4.2, 1.15]], 0.27, verd, 'paint', { segs: 12, radial: 10 });
  Q.sph(0.27, verdL, 'paint', { p: [-0.98, 4.1, 1.22] }, 10, 8);
  Q.box(1.0, 1.35, 0.22, '#7ccdb0', 'paint', { p: [-0.78, 4.55, 1.35], r: [-0.35, 0.45, 0.12] }, 0.04);
  Q.box(0.82, 1.15, 0.05, '#2f8f7c', 'paint', { p: [-0.7, 4.6, 1.5], r: [-0.35, 0.45, 0.12] }, 0.01);
  // head: smooth, a cool-guy smirk, shades; hair cap and the 7-ray crown
  Q.sph(0.56, '#69c8ac', 'paint', { p: [0, 7.15, 0.05], s: [0.95, 1.12, 1.0] }, 24, 18);
  Q.sph(0.6, verdD, 'paint', { p: [0, 7.3, -0.08], s: [1.0, 1.0, 1.0] }, 24, 14);
  Q.sph(0.09, '#58b99e', 'paint', { p: [0, 7.08, 0.58] }, 10, 8); // nose
  Q.tor(0.2, 0.025, '#2b2430', 'paint', { p: [0.07, 6.85, 0.5], r: [0.2, 0.15, 0.0], s: [1, 0.6, 1] }, 16, 5); // smirk
  Q.box(0.46, 0.17, 0.08, '#14101c', 'paint', { p: [-0.22, 7.3, 0.53], r: [0, -0.35, 0] }, 0.03);
  Q.box(0.46, 0.17, 0.08, '#14101c', 'paint', { p: [0.22, 7.3, 0.53], r: [0, 0.35, 0] }, 0.03);
  Q.box(0.14, 0.04, 0.05, '#14101c', 'paint', { p: [0, 7.33, 0.6] }, 0.01);
  Q.tor(0.5, 0.075, '#f4d070', 'paint', { p: [0, 7.62, 0.0], r: [HP - 0.1, 0, 0] }, 28, 8);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.2; const dx = Math.cos(a), dz = Math.sin(a);
    Q.rod([dx * 0.5, 7.66, dz * 0.5], [dx * 1.6, 8.35 + 0.1 * Math.abs(dz), dz * 1.6], 0.02, verdL, 'paint', 6, 0.15);
    Q.sph(0.11, '#fff2b0', 'paint', { p: [dx * 1.64, 8.38 + 0.1 * Math.abs(dz), dz * 1.64] }, 6, 5);
  }
  body.add(Q.build());
  // the torch hand: a gold handle and a flared cup under the nutmeg
  const T = new Parts(); T.ao = null;
  T.cyl(0.13, 0.15, 1.2, '#f2c24a', 'paint', { p: [1.42, 9.45, 0.05] }, 12);
  T.lathe([[0.0, 9.95], [0.62, 10.55], [0.9, 11.15], [0.78, 11.2], [0.5, 10.7], [0, 10.4]].map(([r, y]) => [r, y] as [number, number]), '#f4c64e', 'paint', { p: [1.42, 0, 0.05] }, 24);
  T.tor(0.88, 0.07, '#ffd966', 'paint', { p: [1.42, 11.17, 0.05], r: [HP, 0, 0] }, 28, 8);
  body.add(T.build());
  G.add(P.build());
  const nut = giantNutmeg(2.0, 0.45);
  nut.group.position.set(1.42, PB + 13.3, 0.05);
  G.add(nut.group);
  shadowed(body); shadowed(G);
  const head = new THREE.Vector3(0, PB + 7.3, 0.5);
  return {
    group: G, nutmeg: nut, nutmegAt: new THREE.Vector3(1.42, PB + 13.3, 0.05), head, height: PB + 15.4,
    update(t, cam) { nut.update(t, cam); nut.group.position.y = PB + 13.3 + 0.07 * Math.sin(t * 1.3); body.rotation.y = 0.02 * Math.sin(t * 0.5); },
  };
}

// ------------------------------------------------------------------------------------------------ billboards (physical glowing signs)
export type BillKind = 'wallst' | 'nutmeg' | 'dollars' | 'ticker' | 'bank';
function billCanvas(kind: BillKind, W: number, H: number) {
  return canvasTexture(W, H, (c) => {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const arrow = (x: number, y: number, s: number, col: string, up = true) => { c.fillStyle = col; c.beginPath(); const d = up ? -1 : 1; c.moveTo(x, y + d * s); c.lineTo(x + s * 0.75, y); c.lineTo(x + s * 0.28, y); c.lineTo(x + s * 0.28, y - d * s * 0.9); c.lineTo(x - s * 0.28, y - d * s * 0.9); c.lineTo(x - s * 0.28, y); c.lineTo(x - s * 0.75, y); c.closePath(); c.fill(); };
    const outline = (txt: string, x: number, y: number, px: number, fill: string, edge: string) => { c.font = FONT(px); c.lineJoin = 'round'; c.lineWidth = px * 0.12; c.strokeStyle = edge; c.strokeText(txt, x, y); c.fillStyle = fill; c.fillText(txt, x, y); };
    if (kind === 'wallst') {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b1d52'); g.addColorStop(1, '#122b7a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#2ee6c0'; c.lineWidth = 3; for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(0, H * 0.25 + i * H * 0.12); c.lineTo(W, H * 0.25 + i * H * 0.12); c.stroke(); }
      c.strokeStyle = '#32ff8a'; c.lineWidth = 14; c.lineJoin = 'round'; c.beginPath(); const pts = [[0.04, 0.9], [0.18, 0.78], [0.28, 0.84], [0.42, 0.66], [0.55, 0.72], [0.7, 0.52], [0.82, 0.58], [0.95, 0.3]]; pts.forEach(([x, y], i) => (i ? c.lineTo(x * W, y * H) : c.moveTo(x * W, y * H))); c.stroke();
      arrow(W * 0.93, H * 0.27, H * 0.13, '#32ff8a');
      outline('WALL ST', W * 0.5, H * 0.34, H * 0.4, '#ffd84a', '#7a4a00');
      c.fillStyle = '#fff'; c.font = FONT(H * 0.1); c.fillText('NUTMEG EXCHANGE', W * 0.5, H * 0.58);
    } else if (kind === 'nutmeg') {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0a5a2e'); g.addColorStop(1, '#0f8a44'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      outline('NUTMEG', W * 0.42, H * 0.3, H * 0.3, '#ffffff', '#04381a');
      outline('+300%', W * 0.42, H * 0.7, H * 0.42, '#b6ff3a', '#2a6a00');
      arrow(W * 0.86, H * 0.5, H * 0.3, '#b6ff3a');
      c.fillStyle = '#f0b53a'; c.beginPath(); c.ellipse(W * 0.08, H * 0.5, H * 0.1, H * 0.13, 0, 0, TAU); c.fill(); c.strokeStyle = '#6a3a08'; c.lineWidth = 5; c.stroke();
    } else if (kind === 'dollars') {
      const g = c.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.6); g.addColorStop(0, '#ffe36a'); g.addColorStop(1, '#e09a10'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#8a5a00'; c.lineWidth = 10; c.strokeRect(14, 14, W - 28, H - 28);
      outline('$$$', W * 0.5, H * 0.54, H * 0.78, '#ffffff', '#8a4a00');
    } else if (kind === 'bank') {
      c.fillStyle = '#7a1020'; c.fillRect(0, 0, W, H); c.strokeStyle = '#ffd84a'; c.lineWidth = 8; c.strokeRect(10, 10, W - 20, H - 20);
      outline('BANK OF', W * 0.5, H * 0.3, H * 0.26, '#ffd84a', '#3a0008'); outline('SPICE', W * 0.5, H * 0.68, H * 0.42, '#ffffff', '#3a0008');
    } else { // ticker: dot-matrix feel, tiled seamlessly in x
      c.fillStyle = '#05080f'; c.fillRect(0, 0, W, H);
      const items = ['NUTMEG +300%', 'CLOVE +88%', 'MACE +120%', 'GOLD -9%', 'CINNAMON +45%', 'NYC FARM -100%'];
      let x = 20; c.textAlign = 'left'; c.font = FONT(H * 0.62);
      items.forEach((s, i) => { const up = !s.includes('-'); c.fillStyle = up ? '#34ff7a' : '#ff4a4a'; c.fillText((up ? '\u25B2 ' : '\u25BC ') + s, x, H * 0.54); x += c.measureText((up ? '\u25B2 ' : '\u25BC ') + s).width + H * 0.8; void i; });
      c.fillStyle = 'rgba(0,0,0,0.42)'; for (let y = 0; y < H; y += 6) c.fillRect(0, y, W, 2); for (let xx = 0; xx < W; xx += 6) c.fillRect(xx, 0, 2, H);
    }
  });
}
export interface BillOpts { w: number; h: number; kind: BillKind; leg?: number; phase?: number; frame?: string; neon?: string; sided?: boolean }
export function billboard(o: BillOpts): Prop {
  const G = new THREE.Group();
  const leg = o.leg ?? 5;
  const W = Math.round(o.w * 160), H = Math.round(o.h * 160);
  const tex = billCanvas(o.kind, W, H);
  if (o.kind === 'ticker') { tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(0.5, 1); }
  const faceM = new THREE.MeshStandardMaterial({ color: '#202020', map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 1.5, roughness: 0.45 });
  const P = new Parts(); P.ao = null;
  const frame = o.frame ?? '#2a2733';
  // two steel legs with cross braces, a catwalk and a ladder
  for (const sx of [-1, 1]) P.rod([sx * o.w * 0.3, 0, -0.1], [sx * o.w * 0.3, leg + o.h * 0.5, -0.1], 0.14, '#4a4858', 'iron', 8);
  for (let i = 0; i < 3; i++) { P.rod([-o.w * 0.3, i * leg / 3, -0.1], [o.w * 0.3, (i + 1) * leg / 3, -0.1], 0.05, '#4a4858', 'iron', 6); P.rod([o.w * 0.3, i * leg / 3, -0.1], [-o.w * 0.3, (i + 1) * leg / 3, -0.1], 0.05, '#4a4858', 'iron', 6); }
  P.box(o.w * 0.9, 0.1, 0.9, '#6a6678', 'paint', { p: [0, leg - 0.1, 0.35] }, 0.01);
  P.box(o.w * 0.9, 0.45, 0.05, '#6a6678', 'paint', { p: [0, leg + 0.17, 0.78] }, 0.01);
  P.box(o.w + 0.5, o.h + 0.5, 0.5, frame, 'paint', { p: [0, leg + o.h / 2 + 0.55, -0.12] }, 0.06);
  // spot lamps along the top, tilted down at the face
  for (let i = 0; i < 4; i++) { const x = (i / 3 - 0.5) * o.w * 0.8; P.rod([x, leg + o.h + 0.8, -0.05], [x, leg + o.h + 0.85, 0.9], 0.04, '#4a4858', 'iron', 5); P.cyl(0.2, 0.12, 0.34, '#3a384a', 'paint', { p: [x, leg + o.h + 0.9, 0.95], r: [HP + 0.5, 0, 0] }, 10); }
  G.add(P.build());
  const face = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), faceM); face.position.set(0, leg + o.h / 2 + 0.55, 0.15); G.add(face);
  if (o.sided !== false) { const back = face.clone(); back.rotation.y = Math.PI; back.position.z = -0.4; G.add(back); }
  // neon tube border + the spot-lamp bulbs (emissive meshes, so they bloom)
  const neon = glowMat(o.neon ?? '#ff4fa0', 2.4);
  const nt = 0.07, ny = leg + o.h / 2 + 0.55;
  for (const [w, h, x, y] of [[o.w + 0.2, nt, 0, o.h / 2 + 0.05], [o.w + 0.2, nt, 0, -o.h / 2 - 0.05], [nt, o.h + 0.2, -o.w / 2 - 0.05, 0], [nt, o.h + 0.2, o.w / 2 + 0.05, 0]] as number[][]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, nt), neon); m.position.set(x, ny + y, 0.2); m.userData.normalMaterial = clearInk(); G.add(m); }
  for (let i = 0; i < 4; i++) { const x = (i / 3 - 0.5) * o.w * 0.8; const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), glowMat('#fff6c0', 2.4)); m.position.set(x, leg + o.h + 0.82, 1.1); m.userData.normalMaterial = clearInk(); G.add(m); }
  shadowed(G);
  const ph = o.phase ?? 0;
  return {
    group: G,
    update(t) {
      faceM.emissiveIntensity = 1.55 + 0.22 * Math.sin(t * 5.3 + ph) * (o.kind === 'dollars' ? 1.4 : 0.5);
      neon.emissiveIntensity = 2.2 + 0.7 * (Math.sin(t * 9 + ph) > 0.2 ? 1 : 0);
      if (o.kind === 'ticker') tex.offset.x = (t * 0.045 + ph) % 1;
    },
  };
}

// ------------------------------------------------------------------------------------------------ neon signs + a hot dog cart
export function neonSign(text: string, col: string, w = 2.6, h = 0.9): Prop {
  const tex = canvasTexture(512, Math.round(512 * h / w), (c) => {
    const W = 512, H = Math.round(512 * h / w); c.fillStyle = '#10121c'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
    let px = H * 0.72; c.font = FONT(px); while (c.measureText(text).width > W * 0.86) { px *= 0.94; c.font = FONT(px); }
    c.shadowColor = col; c.shadowBlur = 24; c.strokeStyle = col; c.lineWidth = 9; c.lineJoin = 'round'; c.strokeText(text, W / 2, H * 0.54); c.shadowBlur = 0; c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.strokeText(text, W / 2, H * 0.54);
    c.strokeStyle = col; c.lineWidth = 8; c.strokeRect(6, 6, W - 12, H - 12);
  });
  const G = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: '#10121c', map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 1.6, roughness: 0.5 });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), [std('#1a1a26'), std('#1a1a26'), std('#1a1a26'), std('#1a1a26'), m, std('#1a1a26')]); G.add(plate);
  shadowed(G);
  return { group: G, update(t) { m.emissiveIntensity = 1.55 + 0.35 * (Math.sin(t * 7 + text.length) > 0.75 ? 0 : 1) * 0.6; } };
}
export function hotDogCart(): Prop {
  const G = new THREE.Group(); const P = new Parts(); P.ao = null;
  P.box(1.9, 0.95, 0.95, '#d8d4c8', 'paint', { p: [0, 0.95, 0] }, 0.05);
  P.box(1.96, 0.1, 1.0, '#8a8a96', 'paint', { p: [0, 1.46, 0] }, 0.02);
  for (const sx of [-1, 1]) P.tor(0.38, 0.06, '#2a2630', 'rubber', { p: [sx * 0.8, 0.4, 0.55], r: [0, 0, 0] }, 16, 6);
  P.rod([-0.8, 0.4, 0.55], [0.8, 0.4, 0.55], 0.04, '#6a6a76', 'iron', 6);
  P.rod([0, 1.5, 0], [0, 3.0, 0], 0.045, '#eeeeee', 'paint', 6);
  // striped umbrella (red/white wedges)
  const n = 10; for (let i = 0; i < n; i++) { const g = new THREE.ConeGeometry(1.55, 0.7, 4, 1, true, (i / n) * TAU, TAU / n); P.add(g, i % 2 ? '#fffaf0' : '#e53a3a', 'paint', { p: [0, 3.35, 0] }); }
  P.sph(0.07, '#ffd84a', 'paint', { p: [0, 3.72, 0] }, 8, 6);
  for (let i = 0; i < 4; i++) P.cyl(0.07, 0.07, 0.62, '#d9803a', 'paint', { p: [-0.5 + i * 0.32, 1.56, 0.1], r: [0, 0, HP] }, 8);
  G.add(P.build());
  const sg = neonSign('HOT DOGS', '#ffcf3a', 1.6, 0.55); sg.group.position.set(0, 1.0, 0.52); G.add(sg.group);
  shadowed(G);
  return { group: G, update(t) { sg.update(t); } };
}

// ------------------------------------------------------------------------------------------------ palms
function frondGeo(len: number, wid: number, seg = 10) {
  // a leaf: arching spine, leaflets as a serrated strip, tapering; double sided
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const c0 = new THREE.Color('#1f7a3a'), c1 = new THREE.Color('#78c43c');
  for (let i = 0; i <= seg; i++) {
    const u = i / seg; const y = Math.sin(u * 1.5) * len * 0.35 - u * u * len * 0.38; const x = u * len * 0.92;
    const w = wid * Math.sin(Math.min(1, u * 1.0 + 0.12) * Math.PI * 0.95) * (1 - u * 0.25) * (i % 2 ? 0.74 : 1.0);
    for (const s of [-1, 0, 1]) { pos.push(x, y - Math.abs(s) * w * 0.28, s * w); nor.push(0, 1, 0); const k = new THREE.Color().copy(c0).lerp(c1, 0.25 + 0.5 * u + (s === 0 ? 0.18 : 0)); col.push(k.r, k.g, k.b); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 1, c = a + 3, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
let frondM: THREE.MeshStandardMaterial | null = null;
export function palm(seed: number, H = 7, lean = 0.5): Prop {
  const r = rng(seed * 41 + 3); const G = new THREE.Group();
  const a0 = r() * TAU; const lx = Math.cos(a0) * lean, lz = Math.sin(a0) * lean;
  const pts: [number, number, number][] = [[0, 0, 0], [lx * 0.2, H * 0.35, lz * 0.2], [lx * 0.6, H * 0.7, lz * 0.6], [lx, H, lz]];
  const P = new Parts(); P.ao = null;
  P.tube(pts, 0.26, '#a8794a', 'paint', { segs: 20, radial: 8 });
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i < 9; i++) { const p = curve.getPoint(0.12 + i * 0.1); P.tor(0.27 - 0.01 * i, 0.04, '#7a5230', 'paint', { p: [p.x, p.y, p.z], r: [HP, 0, 0] }, 10, 4); }
  const top = curve.getPoint(1);
  for (let i = 0; i < 4; i++) P.sph(0.2, '#7a4a22', 'paint', { p: [top.x + Math.cos(i * 1.6) * 0.3, top.y - 0.3, top.z + Math.sin(i * 1.6) * 0.3] }, 8, 6);
  G.add(P.build());
  frondM ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  const fronds: THREE.Mesh[] = [];
  const geo = frondGeo(H * 0.58, H * 0.12);
  const n = 9;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, frondM); m.position.set(top.x, top.y, top.z); m.rotation.y = (i / n) * TAU + r() * 0.3; m.rotation.z = (i % 3 === 0 ? 0.55 : i % 3 === 1 ? 0.15 : -0.12) + (r() - 0.5) * 0.15;
    m.scale.setScalar(0.85 + r() * 0.3); m.userData.base = m.rotation.z; m.userData.ph = r() * TAU; m.castShadow = true; G.add(m); fronds.push(m);
  }
  const cm = std('#8a5a2a');
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), cm); m.position.set(top.x + Math.cos(i * 2.1) * 0.28, top.y - 0.35, top.z + Math.sin(i * 2.1) * 0.28); G.add(m); }
  G.rotation.y = r() * TAU;
  shadowed(G);
  return { group: G, update(t) { for (const f of fronds) { f.rotation.z = f.userData.base + 0.05 * Math.sin(t * 1.3 + f.userData.ph); } } };
}

// ------------------------------------------------------------------------------------------------ coral reef clusters (seen through the water)
export function coralCluster(seed: number, R = 1.2): THREE.Group {
  const r = rng(seed * 59 + 7); const P = new Parts(); P.ao = null; P.castShadow = false;
  const n = 7 + Math.floor(r() * 5);
  const pal = ['#ff2f6a', '#ff7a12', '#ffb800', '#b02ee0', '#4a3cf0', '#00b894', '#ff5cb8', '#ff4a2a'];
  const pick = () => pal[Math.floor(r() * pal.length)];
  for (let k = 0; k < n; k++) {
    const a = r() * TAU, d = Math.sqrt(r()) * R * 0.85, x = Math.cos(a) * d, z = Math.sin(a) * d; const col = pick(); const kind = Math.floor(r() * 10);
    if (kind < 4) { // staghorn thicket: forking tubes with bulb tips
      const h = 0.5 + r() * 0.5;
      const br = (x0: number, y0: number, z0: number, ang: number, len: number, lvl: number) => {
        const x1 = x0 + Math.cos(ang) * len * 0.45, y1 = y0 + len, z1 = z0 + Math.sin(ang) * len * 0.45;
        P.rod([x0, y0, z0], [x1, y1, z1], 0.1 - lvl * 0.022, col, 'paint', 6, 0.075 - lvl * 0.017);
        if (lvl >= 2) { P.sph(0.1, col, 'paint', { p: [x1, y1, z1] }, 7, 5); return; }
        for (let b = 0; b < 2; b++) br(x1, y1, z1, ang + (b ? 1 : -1) * (0.6 + r() * 0.6), len * 0.72, lvl + 1);
      };
      for (let q = 0; q < 3; q++) br(x + (r() - 0.5) * 0.3, -0.05, z + (r() - 0.5) * 0.3, r() * TAU, h * 0.5, 0);
    } else if (kind < 6) { // cauliflower / knob coral: a clump of lobes
      const s = 0.22 + r() * 0.16; for (let q = 0; q < 7; q++) { const qa = r() * TAU, qd = r() * s * 1.1; P.sph(s * (0.6 + r() * 0.5), col, 'paint', { p: [x + Math.cos(qa) * qd, s * (0.3 + r() * 0.8), z + Math.sin(qa) * qd] }, 9, 6); }
    } else if (kind < 8) { // plate / table coral: tiered wavy discs on a stalk
      const s = 0.45 + r() * 0.3; P.cyl(0.09, 0.14, 0.3, col, 'paint', { p: [x, 0.12, z] }, 8);
      for (let q = 0; q < 3; q++) P.cyl(s * (1 - q * 0.3), s * (1 - q * 0.3) * 0.9, 0.05, q % 2 ? '#fff0f4' : col, 'paint', { p: [x, 0.3 + q * 0.12, z], r: [0.05 * (q - 1), 0, 0.06] }, 14);
    } else { // tube coral bundle
      for (let q = 0; q < 6; q++) { const h = 0.35 + r() * 0.55; const qx = x + (r() - 0.5) * 0.4, qz = z + (r() - 0.5) * 0.4; P.cyl(0.085, 0.12, h, col, 'paint', { p: [qx, h / 2 - 0.03, qz] }, 8); P.cyl(0.055, 0.055, 0.02, '#3a0a28', 'paint', { p: [qx, h - 0.02, qz] }, 8); }
    }
  }
  const g = P.build(); g.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = false; me.receiveShadow = true; } });
  return g;
}

// ------------------------------------------------------------------------------------------------ taxi-yellow fishing boat
function hullGeo(L: number, B: number, H: number, bev = 0.07) {
  const s = new THREE.Shape(); const hl = L / 2, hb = B / 2;
  s.moveTo(-hl, -hb * 0.82); s.quadraticCurveTo(-hl - 0.05, 0, -hl, hb * 0.82); s.lineTo(-hl * 0.45, hb); s.quadraticCurveTo(hl * 0.5, hb * 1.02, hl, 0); s.quadraticCurveTo(hl * 0.5, -hb * 1.02, -hl * 0.45, -hb); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 14 });
  g.rotateX(-HP); return g;
}
export interface BoatProp extends Prop { honk: (t: number) => number; L: number; lamp: THREE.Mesh }
export function yellowBoat(seed: number, o: { hornAt?: number[] } = {}): BoatProp {
  const r = rng(seed * 23 + 1); const G = new THREE.Group(); const inner = new THREE.Group(); G.add(inner);
  const yel = ['#ffcf1a', '#ffc400', '#ffd633'][seed % 3];
  const L = 4.2 + r() * 0.2, B = 1.8 + r() * 0.1;
  const yM = std(yel, { roughness: 0.4 }), dark = std('#1d1a24'), white = std('#fffaf0');
  const lower = new THREE.Mesh(hullGeo(L * 0.94, B * 0.74, 0.55), yM); lower.position.y = -0.5; inner.add(lower);
  const upper = new THREE.Mesh(hullGeo(L, B, 0.62), yM); upper.position.y = 0.0; inner.add(upper);
  // taxi checker band: alternating black / white blocks sitting on the hull side along its real outline
  {
    const sh = new THREE.Shape(); const hl = L / 2, hb = B / 2;
    sh.moveTo(-hl, -hb * 0.82); sh.quadraticCurveTo(-hl - 0.05, 0, -hl, hb * 0.82); sh.lineTo(-hl * 0.45, hb); sh.quadraticCurveTo(hl * 0.5, hb * 1.02, hl, 0); sh.quadraticCurveTo(hl * 0.5, -hb * 1.02, -hl * 0.45, -hb); sh.closePath();
    const pts = sh.getSpacedPoints(110); const Bp = new Parts(); Bp.ao = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1]; if (p.x < -hl * 0.55 || p.x > hl * 0.62) continue; if (Math.abs(p.y) < hb * 0.55) continue;
      const ang = Math.atan2(q.y - p.y, q.x - p.x); const nrm = new THREE.Vector2(-(q.y - p.y), q.x - p.x).normalize(); if (nrm.dot(new THREE.Vector2(p.x * 0.2, p.y)) < 0) nrm.negate();
      Bp.box(0.2, 0.16, 0.05, i % 2 ? '#14121a' : '#ffffff', 'paint', { p: [p.x + nrm.x * 0.07, 0.3, -(p.y + nrm.y * 0.07)], r: [0, ang, 0] }, 0.005);
    }
    inner.add(Bp.build());
  }
  const P = new Parts(); P.ao = null;
  // cabin, windows, taxi roof sign, mast with a lantern, crates of fish, bow horn
  P.box(1.3, 1.05, B * 0.72, yel, 'paint', { p: [-0.55, 0.95, 0] }, 0.1);
  P.box(1.42, 0.12, B * 0.8, '#fffaf0', 'paint', { p: [-0.55, 1.55, 0] }, 0.04);
  for (const s of [-1, 1]) P.box(0.7, 0.4, 0.06, '#2b4a6a', 'paint', { p: [-0.5, 1.0, s * (B * 0.36 + 0.02)] }, 0.02);
  P.box(0.06, 0.4, B * 0.5, '#2b4a6a', 'paint', { p: [0.1, 1.0, 0] }, 0.02);
  P.rod([-0.9, 1.6, 0], [-0.9, 2.55, 0], 0.04, '#4a4858', 'iron', 6);
  P.rod([-0.9, 2.4, 0], [0.5, 1.7, 0], 0.02, '#4a4858', 'iron', 4);
  for (let i = 0; i < 2; i++) P.box(0.5, 0.3, 0.38, '#b9824c', 'darkwood', { p: [-1.45 - i * 0.0, 0.5 + i * 0.3, (i ? 0.3 : -0.3)] }, 0.02);
  P.cyl(0.07, 0.2, 0.36, '#f0c860', 'paint', { p: [L / 2 - 0.35, 0.78, 0], r: [0, 0, -HP] }, 10); // bow horn (a trumpet)
  P.rod([L / 2 - 0.9, 0.6, 0], [L / 2 - 0.5, 0.72, 0], 0.05, '#4a4858', 'iron', 6);
  inner.add(P.build());
  const sign = neonSign('TAXI', '#fff4a0', 0.8, 0.28); sign.group.position.set(-0.55, 1.83, 0); sign.group.scale.setScalar(0.75); inner.add(sign.group);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), glowMat('#ffb43a', 1.8, '#552200')); lamp.position.set(-0.9, 2.62, 0); lamp.userData.normalMaterial = clearInk(); inner.add(lamp);
  const bow = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), glowMat('#ff4a3a', 1.8, '#440000')); bow.position.set(L / 2 - 0.15, 0.78, 0); bow.userData.normalMaterial = clearInk(); inner.add(bow);
  // horn puffs: a cartoon "HONK" cloud (opaque cel puffs: three spheres that pop out, swell, then shrink)
  const puffM = std('#ffffff', { roughness: 0.9, emissive: '#dfe8f0', emissiveIntensity: 0.4 });
  const puffs = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.16 + i * 0.03, 10, 8), puffM); m.visible = false; G.add(m); return m; });
  const period = 5.5 + (seed % 4) * 0.9, off = (seed * 1.37) % period;
  const honk = (t: number) => { if (o.hornAt) { let v = 0; for (const h of o.hornAt) { const u = (t - h) / 0.9; if (u > 0 && u < 1) v = Math.max(v, Math.sin(u * Math.PI)); } return v; } const u = ((((t - off) % period) + period) % period) / 0.9; return u < 1 ? Math.sin(u * Math.PI) : 0; };
  shadowed(inner);
  return {
    group: G, L, lamp, honk,
    update(t) {
      const k = honk(t);
      puffs.forEach((p, i) => { p.visible = k > 0.02; const s = k * (1.5 + i * 0.45); p.scale.setScalar(Math.max(0.001, s)); p.position.set(L / 2 + 0.35 + i * 0.5 * (0.4 + k), 1.0 + 0.24 * i + 0.3 * (1 - k), (i - 1) * 0.26); });
      (lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.6 + 0.5 * Math.sin(t * 2.1 + seed);
      sign.update(t);
      void white; void dark;
    },
  };
}

/** a traffic-light buoy: red/white float, a pole and a three-lamp signal that stays RED almost the whole time */
export function trafficBuoy(): Prop {
  const G = new THREE.Group(); const P = new Parts(); P.ao = null;
  P.lathe([[0, -0.5], [0.55, -0.35], [0.7, 0.0], [0.5, 0.45], [0.3, 0.6], [0, 0.6]], '#e8392a', 'paint', {}, 18);
  P.tor(0.62, 0.07, '#ffffff', 'paint', { p: [0, 0.05, 0], r: [HP, 0, 0] }, 18, 6);
  P.rod([0, 0.5, 0], [0, 2.2, 0], 0.07, '#4a4858', 'iron', 8);
  P.box(0.55, 1.45, 0.4, '#1d1a24', 'paint', { p: [0, 2.7, 0] }, 0.07);
  G.add(P.build());
  const lamps = ['#ff2a2a', '#ffb81a', '#2aff6a'].map((c, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), glowMat(c, 2.6, '#1a1a1a')); m.position.set(0, 3.1 - i * 0.4, 0.2); m.userData.normalMaterial = clearInk(); G.add(m); return m; });
  shadowed(G);
  return { group: G, update(t) { const ph = t % 30; const stage = ph < 24 ? 0 : ph < 26 ? 2 : 1; lamps.forEach((m, i) => { (m.material as THREE.MeshStandardMaterial).emissiveIntensity = i === stage ? 2.8 : 0.07; }); } };
}

// ------------------------------------------------------------------------------------------------ the ferry
export function ferry(): Prop {
  const G = new THREE.Group(); const P = new Parts(); P.ao = null;
  const hull = new THREE.Mesh(hullGeo(11, 3.6, 1.5, 0.14), std('#f5f0e4')); hull.position.y = -0.3; G.add(hull);
  const stripe = new THREE.Mesh(hullGeo(11.04, 3.64, 0.45, 0.1), std('#ff7a1a')); stripe.position.y = -0.1; G.add(stripe);
  P.box(6.4, 1.2, 2.8, '#fffaf0', 'paint', { p: [-0.6, 1.9, 0] }, 0.1);
  P.box(4.6, 1.1, 2.4, '#fffaf0', 'paint', { p: [-0.9, 3.05, 0] }, 0.1);
  P.box(6.7, 0.12, 3.0, '#ff7a1a', 'paint', { p: [-0.6, 2.55, 0] }, 0.03);
  P.box(1.6, 0.9, 2.0, '#fffaf0', 'paint', { p: [1.0, 3.95, 0] }, 0.08);
  P.cyl(0.55, 0.65, 1.7, '#e53a2a', 'paint', { p: [-1.9, 4.2, 0] }, 14);
  P.cyl(0.58, 0.58, 0.3, '#1d1a24', 'paint', { p: [-1.9, 5.15, 0] }, 14);
  P.rod([1.0, 4.4, 0], [1.0, 6.0, 0], 0.05, '#4a4858', 'iron', 6);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { P.box(0.55, 0.45, 0.05, '#2b4a6a', 'paint', { p: [-3.2 + i * 1.05, 1.95, s * 1.43] }, 0.02); P.box(0.5, 0.4, 0.05, '#2b4a6a', 'paint', { p: [-2.4 + i * 0.95, 3.1, s * 1.23] }, 0.02); }
  G.add(P.build());
  const sg = neonSign('NUTMEG FERRY', '#ffd84a', 3.2, 0.5); sg.group.position.set(-0.6, 1.0, 1.84); G.add(sg.group); sg.group.userData.s = 1;
  const sg2 = neonSign('NUTMEG FERRY', '#ffd84a', 3.2, 0.5); sg2.group.position.set(-0.6, 1.0, -1.84); sg2.group.rotation.y = Math.PI; G.add(sg2.group);
  const puffM = std('#ffffff', { roughness: 0.9 });
  const puffs: THREE.Mesh[] = []; for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), puffM); puffs.push(m); G.add(m); }
  shadowed(G);
  return {
    group: G,
    update(t) {
      puffs.forEach((p, i) => { const u = ((t * 0.28 + i / puffs.length) % 1); p.position.set(-1.9 - u * 2.4, 5.5 + u * 2.6, 0); p.scale.setScalar(0.35 + u * 0.8 * (1 - u * 0.6)); });
      sg.update(t); sg2.update(t);
    },
  };
}

// ------------------------------------------------------------------------------------------------ seagulls
export function seagull(seed: number): Prop & { flap: THREE.Group[] } {
  const G = new THREE.Group(); const body = new THREE.Group(); G.add(body);
  const P = new Parts(); P.ao = null;
  P.sph(0.2, '#ffffff', 'paint', { s: [1.7, 0.85, 0.85] }, 12, 8); P.sph(0.12, '#ffffff', 'paint', { p: [0.34, 0.07, 0] }, 10, 8);
  P.cyl(0.0, 0.035, 0.14, '#ff9a1a', 'paint', { p: [0.5, 0.05, 0], r: [0, 0, -HP] }, 6);
  P.cyl(0.0, 0.16, 0.24, '#8a8a96', 'paint', { p: [-0.42, 0.02, 0], r: [0, 0, HP] }, 6);
  P.sph(0.022, '#111', 'paint', { p: [0.4, 0.1, 0.07] }, 5, 4); P.sph(0.022, '#111', 'paint', { p: [0.4, 0.1, -0.07] }, 5, 4);
  body.add(P.build());
  const flap: THREE.Group[] = [];
  const mkWing = (pts: [number, number][], z0: number) => { const sh = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? sh.lineTo(x, z) : sh.moveTo(x, z))); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 }); g.rotateX(HP); g.translate(0, 0.015, z0); return g; };
  const inner = mkWing([[0.2, 0.0], [0.16, 0.35], [0.02, 0.62], [-0.2, 0.55], [-0.26, 0.2], [-0.2, 0.0]], 0);
  const tipG = mkWing([[0.02, 0.0], [0.0, 0.2], [-0.12, 0.42], [-0.2, 0.18], [-0.2, 0.0]], 0);
  const wm = std('#fbfbf6'), tm = std('#3a3a46');
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(0.02, 0.06, 0); w.scale.z = s;
    w.add(new THREE.Mesh(inner, wm));
    const tip = new THREE.Group(); tip.position.set(0.0, 0, 0.62); tip.add(new THREE.Mesh(tipG, tm)); w.add(tip);
    body.add(w); flap.push(w); w.userData.tip = tip;
  }
  G.scale.setScalar(1.7);
  shadowed(G, false);
  return { group: G, flap, update(t) { const ph = seed * 1.7; const a = Math.sin(t * 7.5 + ph) * 0.65; flap[0].rotation.x = a; flap[1].rotation.x = a; flap.forEach((w) => { (w.userData.tip as THREE.Group).rotation.x = Math.sin(t * 7.5 + ph - 0.8) * 0.3; }); } };
}
