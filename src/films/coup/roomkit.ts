// roomkit: the building blocks of the bunker set (ROOM agent). Rounded geometry with metre-scale UVs, painted texture
// sets (colour + bump drawn in code from a seed), decals and light-volume helpers. world.ts calls roomset.ts, which
// builds the architecture out of these. Everything is deterministic (seeded rng, no Math.random).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { rng } from '../../engine/util';

export type Ctx = CanvasRenderingContext2D;
type R = () => number;

// ---------------------------------------------------------------- colour helpers (sRGB strings, no colour management)
export function rgb(hex: string, a = 1) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
/** multiply a hex colour (sRGB space) */
export function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}
export function mixHex(a: string, b: string, t: number) {
  const A = parseInt(a.slice(1), 16);
  const B = parseInt(b.slice(1), 16);
  const f = (s: number) => Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t);
  return '#' + [16, 8, 0].map((s) => f(s).toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- geometry
/** metre-scale box-projected UVs: u,v from the two axes across the face (origin at the box's min corner) */
export function projUV(g: THREE.BufferGeometry, ox = 0, oy = 0, scale = 1) {
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  let uv = g.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
    g.setAttribute('uv', uv);
  }
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const x = p.getX(i) - bb.min.x;
    const y = p.getY(i) - bb.min.y;
    const z = p.getZ(i) - bb.min.z;
    let u: number;
    let v: number;
    if (az >= ax && az >= ay) [u, v] = [x, y];
    else if (ax >= ay) [u, v] = [z, y];
    else [u, v] = [x, z];
    uv.setXY(i, (u + ox) * scale, (v + oy) * scale);
  }
  uv.needsUpdate = true;
  return g;
}

export interface MeshOpts {
  seg?: number; // rounding segments (1 is plenty for small parts)
  shadow?: boolean;
  recv?: boolean;
  layer?: number; // 1 = not inked (rivets, glows)
  ry?: number;
  rx?: number;
  rz?: number;
  uvo?: [number, number];
}
export function place<T extends THREE.Mesh>(o: T, parent: THREE.Object3D, x: number, y: number, z: number, op: MeshOpts = {}) {
  o.position.set(x, y, z);
  o.rotation.set(op.rx ?? 0, op.ry ?? 0, op.rz ?? 0);
  o.castShadow = op.shadow ?? false;
  o.receiveShadow = op.recv ?? true;
  if (op.layer !== undefined) o.layers.set(op.layer);
  parent.add(o);
  return o;
}
/** a rounded box, centred at x,y,z */
export function rbox(w: number, h: number, d: number, r: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, op: MeshOpts = {}) {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const g = new RoundedBoxGeometry(w, h, d, op.seg ?? 1, Math.max(rr, 0.0005));
  projUV(g, op.uvo?.[0] ?? 0, op.uvo?.[1] ?? 0);
  return place(new THREE.Mesh(g, m), parent, x, y, z, op);
}
export function sbox(w: number, h: number, d: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, op: MeshOpts = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  projUV(g, op.uvo?.[0] ?? 0, op.uvo?.[1] ?? 0);
  return place(new THREE.Mesh(g, m), parent, x, y, z, op);
}
/** a cylinder lying along an axis ('x' | 'y' | 'z'), centred */
export function cyl(r0: number, r1: number, len: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 14, op: MeshOpts = {}) {
  const g = new THREE.CylinderGeometry(r0, r1, len, seg);
  const o = place(new THREE.Mesh(g, m), parent, x, y, z, op);
  if (axis === 'x') o.rotation.z = Math.PI / 2;
  if (axis === 'z') o.rotation.x = Math.PI / 2;
  return o;
}
export function torus(R0: number, r: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'z', op: MeshOpts = {}) {
  const o = place(new THREE.Mesh(new THREE.TorusGeometry(R0, r, 8, 28), m), parent, x, y, z, op);
  if (axis === 'x') o.rotation.y = Math.PI / 2;
  if (axis === 'y') o.rotation.x = Math.PI / 2;
  return o;
}
/** a plane with metre UVs; faces +z unless rotated */
export function quad(w: number, h: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, metreUV = false, op: MeshOpts = {}) {
  const g = new THREE.PlaneGeometry(w, h);
  if (metreUV) {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w, uv.getY(k) * h);
  }
  const o = place(new THREE.Mesh(g, m), parent, x, y, z, { ...op });
  o.rotation.set(rx, ry, rz);
  return o;
}

// ---------------------------------------------------------------- materials
export interface MatOpts {
  rough?: number;
  metal?: number;
  emissive?: string;
  ei?: number;
  map?: THREE.Texture | null;
  bump?: THREE.Texture | null;
  bumpScale?: number;
  emissiveMap?: THREE.Texture | null;
  side?: THREE.Side;
  env?: number;
}
export function std(color: string, o: MatOpts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: o.rough ?? 0.6,
    metalness: o.metal ?? 0,
    emissive: o.emissive ?? '#000000',
    emissiveIntensity: o.ei ?? 1,
    map: o.map ?? null,
    ...(o.bump ? { bumpMap: o.bump } : {}),
    bumpScale: o.bumpScale ?? 1.5,
    emissiveMap: o.emissiveMap ?? null,
    side: o.side ?? THREE.FrontSide,
    envMapIntensity: o.env ?? 1,
  });
}
export interface TexSet {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}
/** rmap: the bump canvas doubles as a roughness map (grain and scratches read as glossier/duller), so roughness is scaled
 *  up to keep the mean (the bump canvas sits at 0.5). */
export function texMat(t: TexSet, o: { color?: string; rough?: number; metal?: number; bumpScale?: number; env?: number; rmap?: boolean } = {}) {
  const m = std(o.color ?? '#ffffff', { map: t.map, bump: t.bump, rough: o.rmap ? Math.min(1, (o.rough ?? 0.6) * 1.9) : o.rough, metal: o.metal, bumpScale: o.bumpScale, env: o.env });
  if (o.rmap) m.roughnessMap = t.bump;
  return m;
}
/** brushed brass / steel: fine horizontal streaks in the bump (and so the roughness), a few scuffs; colour map stays plain */
export function brushedTex(seed: number, streak = 0.5) {
  return texSet(512, 512, 0.5, 0.5, (c, b, r) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1400; i++) {
      const v = r() > 0.5 ? 150 + r() * 90 : 40 + r() * 80;
      b.fillStyle = `rgba(${v},${v},${v},${streak * (0.15 + r() * 0.5)})`;
      b.fillRect(r() * 512, r() * 512, 40 + r() * 300, 1);
    }
    for (let i = 0; i < 18; i++) {
      b.strokeStyle = `rgba(${r() > 0.5 ? 235 : 20},${r() > 0.5 ? 235 : 20},${r() > 0.5 ? 235 : 20},0.5)`;
      b.lineWidth = 0.7;
      b.beginPath();
      const x = r() * 512, y = r() * 512;
      b.moveTo(x, y);
      b.lineTo(x + (r() - 0.5) * 90, y + (r() - 0.5) * 90);
      b.stroke();
    }
  }, seed);
}
/** woven cloth / upholstery: warp and weft threads, slightly fuzzy; the bump reads as a weave */
export function fabricTex(base: string, seed: number, pitch = 5) {
  return texSet(512, 512, 0.5, 0.5, (c, b, r) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += pitch) {
      for (let x = 0; x < 512; x += pitch) {
        const over = ((x / pitch) + (y / pitch)) % 2 === 0;
        const k = 0.9 + r() * 0.22;
        c.fillStyle = shade(base, over ? k * 1.07 : k * 0.93);
        c.fillRect(x, y, pitch - 1, pitch - 1);
        b.fillStyle = over ? 'rgba(200,200,200,0.9)' : 'rgba(70,70,70,0.9)';
        b.fillRect(x, y, pitch - 1, pitch - 1);
      }
    }
    speckle(c, 512, 512, r, 700, 1.5, ['#ffffff', '#000020'], 0.12);
  }, seed);
}

function cv(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
/** A colour + bump pair drawn together. Tile size in metres sets the repeat (UVs are in metres). */
export function texSet(W: number, H: number, tileW: number, tileH: number, draw: (c: Ctx, b: Ctx, r: R) => void, seed: number): TexSet {
  const cc = cv(W, H);
  const bc = cv(W, H);
  const c = cc.getContext('2d')!;
  const b = bc.getContext('2d')!;
  b.fillStyle = '#808080';
  b.fillRect(0, 0, W, H);
  draw(c, b, rng(seed));
  const mk = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / tileW, 1 / tileH);
    t.anisotropy = 8;
    return t;
  };
  return { map: mk(cc, true), bump: mk(bc, false) };
}
/** a plain canvas texture (no tiling) with an optional bump */
export function drawTex(W: number, H: number, draw: (c: Ctx, b: Ctx, r: R) => void, seed = 1, srgb = true) {
  const cc = cv(W, H);
  const bc = cv(W, H);
  const c = cc.getContext('2d')!;
  const b = bc.getContext('2d')!;
  b.fillStyle = '#808080';
  b.fillRect(0, 0, W, H);
  draw(c, b, rng(seed));
  const t = new THREE.CanvasTexture(cc);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const bt = new THREE.CanvasTexture(bc);
  return { map: t, bump: bt } as TexSet;
}

// ---------------------------------------------------------------- 2D drawing bits
export function speckle(c: Ctx, W: number, H: number, r: R, n: number, size: number, tones: string[], alpha: number) {
  for (let i = 0; i < n; i++) {
    c.fillStyle = rgb(tones[Math.floor(r() * tones.length)], alpha * (0.3 + r() * 0.7));
    const s = size * (0.4 + r());
    c.fillRect(r() * W, r() * H, s, s);
  }
}
export function wrapDraw(W: number, H: number, x: number, y: number, rad: number, f: (px: number, py: number) => void) {
  for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
    const px = x + dx;
    const py = y + dy;
    if (px + rad > 0 && px - rad < W && py + rad > 0 && py - rad < H) f(px, py);
  }
}
export function blotches(c: Ctx, W: number, H: number, r: R, n: number, rmin: number, rmax: number, tones: string[], alpha: number) {
  for (let i = 0; i < n; i++) {
    const rad = rmin + r() * (rmax - rmin);
    const tone = tones[Math.floor(r() * tones.length)];
    const a = alpha * (0.35 + r() * 0.65);
    const sx = 0.6 + r() * 0.9;
    wrapDraw(W, H, r() * W, r() * H, rad * 1.5, (px, py) => {
      c.save();
      c.translate(px, py);
      c.scale(sx, 1 / sx);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, rad);
      g.addColorStop(0, rgb(tone, a));
      g.addColorStop(1, rgb(tone, 0));
      c.fillStyle = g;
      c.fillRect(-rad, -rad, rad * 2, rad * 2);
      c.restore();
    });
  }
}
export function scratches(c: Ctx, W: number, H: number, r: R, n: number, tone: string, alpha: number, len = 60) {
  c.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const y = r() * H;
    const a = r() * Math.PI;
    const l = len * (0.3 + r());
    c.strokeStyle = rgb(tone, alpha * (0.4 + r() * 0.6));
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    c.stroke();
  }
}
export function rivet(c: Ctx, b: Ctx | null, x: number, y: number, rad: number, tone: string) {
  c.fillStyle = 'rgba(0,10,40,0.35)';
  c.beginPath();
  c.arc(x + rad * 0.25, y + rad * 0.35, rad * 1.15, 0, 7);
  c.fill();
  const g = c.createRadialGradient(x - rad * 0.35, y - rad * 0.35, rad * 0.1, x, y, rad);
  g.addColorStop(0, shade(tone, 1.5));
  g.addColorStop(1, shade(tone, 0.78));
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, rad, 0, 7);
  c.fill();
  if (b) {
    const bg = b.createRadialGradient(x, y, 0, x, y, rad);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(1, '#a0a0a0');
    b.fillStyle = bg;
    b.beginPath();
    b.arc(x, y, rad, 0, 7);
    b.fill();
  }
}
/** a bevelled rectangle: light top-left, dark bottom-right (colour) and a raised edge (bump) */
export function bevelRect(c: Ctx, b: Ctx | null, x: number, y: number, w: number, h: number, lw: number, lightA = 0.3, darkA = 0.3) {
  c.lineWidth = lw;
  c.strokeStyle = `rgba(255,255,255,${lightA})`;
  c.beginPath();
  c.moveTo(x, y + h);
  c.lineTo(x, y);
  c.lineTo(x + w, y);
  c.stroke();
  c.strokeStyle = `rgba(0,8,50,${darkA})`;
  c.beginPath();
  c.moveTo(x + w, y);
  c.lineTo(x + w, y + h);
  c.lineTo(x, y + h);
  c.stroke();
  if (b) {
    b.lineWidth = lw;
    b.strokeStyle = '#d0d0d0';
    b.strokeRect(x, y, w, h);
  }
}
export function lines(c: Ctx, x: number, y: number, w: number, n: number, lh: number, tone: string, r: R, alpha = 0.6) {
  c.fillStyle = rgb(tone, alpha);
  for (let i = 0; i < n; i++) c.fillRect(x, y + i * lh, w * (i === n - 1 ? 0.5 : 0.7 + r() * 0.3), lh * 0.45);
}

// ---------------------------------------------------------------- surfaces
/** painted steel wall panel, tile 1.2 x 1.2 m: stamped inset, seams, rivets, scuffs */
export function wallPanelTex(base: string, seed: number) {
  return texSet(512, 512, 1.2, 1.2, (c, b, r) => {
    const W = 512;
    c.fillStyle = base;
    c.fillRect(0, 0, W, W);
    const g = c.createLinearGradient(0, 0, W, W);
    g.addColorStop(0, 'rgba(255,255,255,0.10)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,20,60,0.10)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, W);
    blotches(c, W, W, r, 12, 50, 140, [shade(base, 0.82), shade(base, 1.18), mixHex(base, '#6a4acb', 0.35)], 0.09);
    speckle(c, W, W, r, 1800, 2.2, ['#ffffff', '#000a28'], 0.06);
    // stamped inset
    bevelRect(c, b, 30, 30, W - 60, W - 60, 3, 0.28, 0.3);
    c.fillStyle = 'rgba(0,10,50,0.07)';
    c.fillRect(33, 33, W - 66, W - 66);
    // stiffener ribs
    for (const y of [W * 0.5]) {
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.fillRect(46, y - 2, W - 92, 2);
      c.fillStyle = 'rgba(0,10,50,0.22)';
      c.fillRect(46, y, W - 92, 3);
      b.fillStyle = '#b8b8b8';
      b.fillRect(46, y - 2, W - 92, 5);
    }
    // seams on the tile edge (wrap-safe: half on each side)
    for (const [x, y, w, h] of [[0, 0, W, 4], [0, W - 4, W, 4], [0, 0, 4, W], [W - 4, 0, 4, W]]) {
      c.fillStyle = 'rgba(0,8,40,0.55)';
      c.fillRect(x, y, w, h);
      b.fillStyle = '#202020';
      b.fillRect(x, y, w, h);
    }
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.fillRect(4, 4, W - 8, 2);
    c.fillRect(4, 4, 2, W - 8);
    // rivets round the inset
    for (let i = 0; i < 8; i++) {
      const t = 54 + i * ((W - 108) / 7);
      for (const [x, y] of [[t, 16], [t, W - 16], [16, t], [W - 16, t]]) rivet(c, b, x, y, 5, mixHex(base, '#ffffff', 0.35));
    }
    // streaks under the top rivets, scuffs
    for (let i = 0; i < 8; i++) {
      const x = 54 + i * ((W - 108) / 7);
      const gr = c.createLinearGradient(0, 22, 0, 110);
      gr.addColorStop(0, 'rgba(0,15,50,0.16)');
      gr.addColorStop(1, 'rgba(0,15,50,0)');
      c.fillStyle = gr;
      c.fillRect(x - 3, 22, 6, 90);
    }
    scratches(c, W, W, r, 14, '#ffffff', 0.18, 50);
  }, seed);
}
/** the olive dado: horizontal ribbed steel, tile 1.2 wide x 1.15 high */
export function dadoTex(base: string, seed: number) {
  return texSet(512, 490, 1.2, 1.15, (c, b, r) => {
    const W = 512;
    const H = 490;
    c.fillStyle = base;
    c.fillRect(0, 0, W, H);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const y = (i * H) / n;
      const h = H / n;
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0.22)');
      g.addColorStop(0.18, 'rgba(255,255,255,0.06)');
      g.addColorStop(0.7, 'rgba(0,0,40,0.0)');
      g.addColorStop(1, 'rgba(0,0,40,0.35)');
      c.fillStyle = g;
      c.fillRect(0, y, W, h);
      const bg = b.createLinearGradient(0, y, 0, y + h);
      bg.addColorStop(0, '#303030');
      bg.addColorStop(0.35, '#d8d8d8');
      bg.addColorStop(1, '#808080');
      b.fillStyle = bg;
      b.fillRect(0, y, W, h);
    }
    blotches(c, W, H, r, 8, 40, 120, [shade(base, 0.8), shade(base, 1.25)], 0.1);
    speckle(c, W, H, r, 1200, 2, ['#ffffff', '#000a28'], 0.06);
    // vertical joint and bolts
    c.fillStyle = 'rgba(0,5,40,0.6)';
    c.fillRect(0, 0, 4, H);
    c.fillRect(W - 4, 0, 4, H);
    b.fillStyle = '#202020';
    b.fillRect(0, 0, 4, H);
    b.fillRect(W - 4, 0, 4, H);
    for (let i = 0; i < n; i += 2) {
      const y = i * (H / n) + H / n / 2;
      rivet(c, b, 16, y + H / n, 4.5, mixHex(base, '#ffffff', 0.4));
      rivet(c, b, W - 16, y + H / n, 4.5, mixHex(base, '#ffffff', 0.4));
    }
    scratches(c, W, H, r, 12, '#ffffff', 0.14, 70);
  }, seed);
}
/** glossy purple floor tile, 2 x 2 tiles of 0.6 m in a 1.2 m tile */
export function floorTex(a: string, b2: string, seed: number) {
  return texSet(512, 512, 1.2, 1.2, (c, b, r) => {
    const W = 512;
    const T = W / 2;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const x = i * T;
        const y = j * T;
        const base = (i + j) % 2 ? b2 : a;
        c.fillStyle = base;
        c.fillRect(x, y, T, T);
        const g = c.createLinearGradient(x, y, x + T, y + T);
        g.addColorStop(0, 'rgba(255,255,255,0.13)');
        g.addColorStop(0.55, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(0,0,40,0.14)');
        c.fillStyle = g;
        c.fillRect(x, y, T, T);
        bevelRect(c, b, x + 7, y + 7, T - 14, T - 14, 2, 0.16, 0.18);
      }
    blotches(c, W, W, r, 14, 40, 110, ['#ffffff', '#1a1060', '#a07aff'], 0.07);
    speckle(c, W, W, r, 1400, 2.2, ['#ffffff', '#10083a'], 0.07);
    scratches(c, W, W, r, 26, '#ffffff', 0.2, 46);
    scratches(c, W, W, r, 14, '#0a0640', 0.18, 36);
    // grout
    for (let k = 0; k <= 2; k++) {
      const p = k * T;
      c.fillStyle = 'rgba(10,6,60,0.85)';
      c.fillRect(p - 3, 0, 6, W);
      c.fillRect(0, p - 3, W, 6);
      b.fillStyle = '#202020';
      b.fillRect(p - 3, 0, 6, W);
      b.fillRect(0, p - 3, W, 6);
    }
    c.fillStyle = 'rgba(255,255,255,0.12)';
    for (let k = 0; k <= 2; k++) {
      c.fillRect(k * T + 3, 0, 1.5, W);
      c.fillRect(0, k * T + 3, W, 1.5);
    }
  }, seed);
}
/** wood planks running along u, plank width 0.2 m, tile 1 x 1 m */
export function woodTex(base: string, seed: number, plank = 0.2) {
  const W = 1024;
  const np = Math.round(1 / plank);
  return texSet(W, W, 1, 1, (c, b, r) => {
    const ph = W / np;
    for (let p = 0; p < np; p++) {
      const y = p * ph;
      const k = 0.88 + r() * 0.26;
      c.fillStyle = shade(base, k);
      c.fillRect(0, y, W, ph);
      // grain: long wavy lines
      for (let i = 0; i < 22; i++) {
        const gy = y + 4 + r() * (ph - 8);
        const amp = 1 + r() * 3;
        const fr = 0.004 + r() * 0.01;
        const ph0 = r() * 6.28;
        c.strokeStyle = r() > 0.4 ? 'rgba(90,35,0,0.20)' : 'rgba(255,230,170,0.16)';
        c.lineWidth = 0.8 + r() * 1.6;
        c.beginPath();
        for (let x = 0; x <= W; x += 16) {
          const yy = gy + Math.sin(x * fr + ph0) * amp;
          if (x === 0) c.moveTo(x, yy);
          else c.lineTo(x, yy);
        }
        c.stroke();
        b.strokeStyle = 'rgba(70,70,70,0.5)';
        b.lineWidth = 1;
        b.stroke();
      }
      // a knot
      if (r() < 0.5) {
        const kx = r() * W;
        const ky = y + ph * (0.3 + r() * 0.4);
        wrapDraw(W, W, kx, ky, 40, (px, py) => {
          for (let q = 4; q > 0; q--) {
            c.strokeStyle = `rgba(80,30,0,${0.12 + 0.05 * q})`;
            c.lineWidth = 1.4;
            c.beginPath();
            c.ellipse(px, py, q * 8, q * 3.2, 0, 0, 7);
            c.stroke();
          }
        });
      }
      // butt joint
      const jx = r() * W;
      c.fillStyle = 'rgba(60,20,0,0.5)';
      c.fillRect(jx, y + 2, 3, ph - 4);
      b.fillStyle = '#303030';
      b.fillRect(jx, y + 2, 3, ph - 4);
      // plank gap
      c.fillStyle = 'rgba(40,12,0,0.75)';
      c.fillRect(0, y, W, 4);
      c.fillStyle = 'rgba(255,235,190,0.35)';
      c.fillRect(0, y + 5, W, 2);
      b.fillStyle = '#181818';
      b.fillRect(0, y, W, 5);
    }
    speckle(c, W, W, r, 700, 2, ['#ffffff', '#3a1200'], 0.07);
  }, seed);
}
/** formwork concrete painted in a colour, tile 1.2 m: ties, panel joints, stains */
export function concreteTex(base: string, seed: number) {
  return texSet(512, 512, 1.2, 1.2, (c, b, r) => {
    const W = 512;
    c.fillStyle = base;
    c.fillRect(0, 0, W, W);
    blotches(c, W, W, r, 22, 40, 150, [shade(base, 0.8), shade(base, 1.22), mixHex(base, '#ffffff', 0.4)], 0.11);
    speckle(c, W, W, r, 3000, 2, ['#ffffff', '#00103a'], 0.08);
    for (const y of [0, W / 2]) {
      c.fillStyle = 'rgba(0,10,45,0.35)';
      c.fillRect(0, y, W, 3);
      c.fillStyle = 'rgba(255,255,255,0.2)';
      c.fillRect(0, y + 3, W, 1.5);
      b.fillStyle = '#383838';
      b.fillRect(0, y, W, 4);
    }
    for (const [x, y] of [[W * 0.25, W * 0.25], [W * 0.75, W * 0.25], [W * 0.25, W * 0.75], [W * 0.75, W * 0.75]]) {
      c.fillStyle = 'rgba(0,10,45,0.55)';
      c.beginPath();
      c.arc(x, y, 9, 0, 7);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.3)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(x, y, 10, 0.2, 2.9);
      c.stroke();
      b.fillStyle = '#282828';
      b.beginPath();
      b.arc(x, y, 9, 0, 7);
      b.fill();
    }
    // drips
    for (let i = 0; i < 6; i++) {
      const x = r() * W;
      const gr = c.createLinearGradient(0, 0, 0, 200);
      gr.addColorStop(0, 'rgba(0,15,50,0.16)');
      gr.addColorStop(1, 'rgba(0,15,50,0)');
      c.fillStyle = gr;
      c.fillRect(x, r() * 300, 5 + r() * 9, 200);
    }
  }, seed);
}
/** brushed painted steel, tile 1 m */
export function steelTex(base: string, seed: number) {
  return texSet(512, 512, 1, 1, (c, b, r) => {
    const W = 512;
    c.fillStyle = base;
    c.fillRect(0, 0, W, W);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,10,40,0.06)';
      c.fillRect(r() * W, r() * W, 30 + r() * 220, 1);
    }
    blotches(c, W, W, r, 10, 40, 130, [shade(base, 0.85), shade(base, 1.2)], 0.1);
    scratches(c, W, W, r, 30, '#ffffff', 0.22, 60);
    speckle(c, W, W, r, 800, 2, ['#ffffff', '#000a28'], 0.06);
    for (let i = 0; i < 120; i++) {
      b.fillStyle = `rgba(${r() > 0.5 ? 170 : 90},${r() > 0.5 ? 170 : 90},${r() > 0.5 ? 170 : 90},0.4)`;
      b.fillRect(r() * W, r() * W, 20 + r() * 200, 1);
    }
  }, seed);
}
/** ceiling plaster / acoustic tile, 1.2 m tile with a joint grid */
export function ceilTex(base: string, seed: number) {
  return texSet(512, 512, 1.2, 1.2, (c, b, r) => {
    const W = 512;
    c.fillStyle = base;
    c.fillRect(0, 0, W, W);
    blotches(c, W, W, r, 16, 50, 150, [shade(base, 0.85), shade(base, 1.2), mixHex(base, '#a06aff', 0.3)], 0.1);
    speckle(c, W, W, r, 3200, 2, ['#ffffff', '#00103a'], 0.08);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = 'rgba(0,0,40,0.12)';
      c.fillRect(r() * W, r() * W, 1.6, 1.6);
      b.fillStyle = '#404040';
      b.fillRect(r() * W, r() * W, 1.8, 1.8);
    }
    for (const p of [0, W / 2]) {
      c.fillStyle = 'rgba(0,5,40,0.4)';
      c.fillRect(p - 2, 0, 4, W);
      c.fillRect(0, p - 2, W, 4);
      b.fillStyle = '#282828';
      b.fillRect(p - 2, 0, 4, W);
      b.fillRect(0, p - 2, W, 4);
    }
  }, seed);
}

// ---------------------------------------------------------------- decals and light volumes (layer 1: not inked)
export function radialTex(stops: [number, string][], size = 128) {
  const c = cv(size, size);
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [t, col] of stops) g.addColorStop(t, col);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** a soft dark shape on a surface (ambient occlusion / contact shadow) */
export function shadowDecal(w: number, h: number, parent: THREE.Object3D, x: number, y: number, z: number, rx: number, ry: number, alpha: number, shape: 'round' | 'edge' = 'round') {
  const t = shape === 'round'
    ? radialTex([[0, `rgba(8,4,40,${alpha})`], [0.55, `rgba(8,4,40,${alpha * 0.55})`], [1, 'rgba(8,4,40,0)']])
    : edgeTex(alpha);
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false });
  const o = quad(w, h, m, parent, x, y, z, rx, ry, 0, false, { recv: false, layer: 1 });
  o.renderOrder = 2;
  return o;
}
/** gradient dark at v=0 fading to clear at v=1 (a strip along a wall foot or ceiling edge) */
function edgeTex(alpha: number) {
  const c = cv(4, 64);
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 64, 0, 0);
  g.addColorStop(0, `rgba(8,4,40,${alpha})`);
  g.addColorStop(0.4, `rgba(8,4,40,${alpha * 0.4})`);
  g.addColorStop(1, 'rgba(8,4,40,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** an additive coloured glow pool on a surface */
export function glowDecal(w: number, h: number, color: string, alpha: number, parent: THREE.Object3D, x: number, y: number, z: number, rx: number, ry: number) {
  const t = radialTex([[0, rgb(color, alpha)], [0.45, rgb(color, alpha * 0.4)], [1, rgb(color, 0)]]);
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false });
  const o = quad(w, h, m, parent, x, y, z, rx, ry, 0, false, { recv: false, layer: 1 });
  o.renderOrder = 3;
  return o;
}
/** a soft light cone: bright toward the apex, fades to the base and at the silhouette */
export function lightCone(color: string, opacity: number, rTop: number, rBot: number, height: number, parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.CylinderGeometry(rTop, rBot, height, 40, 1, true);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uCol: { value: new THREE.Color(color) }, uOp: { value: opacity } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vY = uv.y; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform vec3 uCol; uniform float uOp; varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ float f = abs(dot(normalize(vN), normalize(vV))); f = pow(f, 1.4);
        float a = uOp * f * pow(vY, 1.6); gl_FragColor = vec4(uCol * a, a); }`,
  });
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.layers.set(1);
  o.renderOrder = 4;
  parent.add(o);
  return o;
}
/** a hazy cloud of dust motes (static: the film is deterministic) */
export function dustMotes(parent: THREE.Object3D, n: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, seed: number, color = '#fff0d0', size = 0.03, opacity = 0.7) {
  const r = rng(seed);
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    // denser toward the middle
    const a = r() * 6.283;
    const rad = Math.sqrt(r());
    pos[i * 3] = cx + Math.cos(a) * rad * rx;
    pos[i * 3 + 1] = cy + (r() - 0.5) * 2 * ry;
    pos[i * 3 + 2] = cz + Math.sin(a) * rad * rz;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color, size, sizeAttenuation: true, map: radialTex([[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']], 32), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const p = new THREE.Points(g, m);
  p.layers.set(1);
  p.renderOrder = 5;
  parent.add(p);
  return p;
}
