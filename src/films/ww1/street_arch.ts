// Period architecture for the 1914 street: Austro-Hungarian / Ottoman townhouses with real 3D detail (reveals, sills, hoods, shutters,
// balconies, awnings, cornices, tiled roofs, chimneys, dormers). Each building is a handful of merged meshes (kit Parts bag).
// Local frame of a Building: the FRONT facade is the plane z = 0 facing +z, x runs 0..w along it, the body goes back to z = -d, y up.
import * as THREE from 'three';
import { Parts, propMat, PartMat } from '../../engine/kit/props';
import { materials } from '../../engine/kit/materials';
import { canvasTexture } from '../../engine/paint';
import { rng } from '../../engine/util';

export interface ArchMats {
  plaster: THREE.Material; brick: THREE.Material; stone: THREE.Material; planks: THREE.Material; roof: THREE.Material; glass: THREE.Material;
  awning: THREE.Material; marble: THREE.Material; tile: THREE.Material; dark: THREE.Material; curtain: THREE.Material;
}
let M: ArchMats | null = null;
const prep = (m: THREE.MeshStandardMaterial) => { m.vertexColors = true; m.userData.metric = true; m.needsUpdate = true; return m; };
export function archMats(): ArchMats {
  if (M) return M;
  const glass = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.12, metalness: 0.0, emissive: '#1a2838', emissiveIntensity: 0.9, envMapIntensity: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.9 });
  const curtain = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  M = {
    plaster: prep(materials.plaster({ base: '#f4ead6', wear: 0.08, scale: 1.4 })),
    brick: prep(materials.brick({ base: '#c4694a', scale: 0.8 })),
    stone: prep(materials.stone({ base: '#cfc8ba', scale: 0.7 })),
    planks: prep(materials.wood({ base: '#b88a54', scale: 0.7 })),
    roof: prep(materials.brick({ base: '#cf9168', accent: '#7a5038', scale: 0.5, rotate: 0.0 })),
    tile: prep(materials.tile({ base: '#e8dcc2', scale: 0.6 })),
    marble: prep(materials.marble({ base: '#f1ece4', scale: 0.8 })),
    awning: prep(materials.fabric({ base: '#ffffff', accent: '#bd3a30', variant: 'stripe', scale: 2.2 })),
    glass, dark, curtain,
  };
  const rm = M.roof as THREE.MeshStandardMaterial; rm.emissive = new THREE.Color('#5a2e1c'); rm.emissiveIntensity = 0.55;
  return M;
}

export interface BuildingOpts {
  w: number; d: number; floors: number;
  floorH?: number; groundH?: number;
  wall: string; trim: string; roofCol: string; shutter: string;
  seed: number;
  ground: 'shop' | 'cafe' | 'plain' | 'arch';
  balconies?: number[]; // floors with balconies on the centre bays
  roof?: 'gable' | 'flat' | 'dormer';
  sign?: string; // fascia text of the first shop
  front?: boolean; left?: boolean; right?: boolean; // which faces get facade detail
  ottoman?: boolean; // projecting timber bay on the upper floors
  awningCol?: string;
  flowerBoxes?: boolean;
  lod?: boolean; // far building: no shutters / flower boxes / dentils
}

const rbox = (P: Parts, w: number, h: number, d: number, c: string, m: PartMat, x: number, y: number, z: number, ry = 0) => P.box(w, h, d, c, m, { p: [x, y, z], r: [0, ry, 0] }, 0);

/** a shop / cafe fascia painted board as its own textured plane */
export function signBoard(w: number, h: number, text: string, o: { bg?: string; fg?: string; border?: string; font?: number; sub?: string } = {}) {
  const tex = canvasTexture(1024, Math.round(1024 * h / w), (c) => {
    const W = 1024, H = Math.round(1024 * h / w);
    c.fillStyle = o.bg ?? '#1f3b2e'; c.fillRect(0, 0, W, H);
    c.strokeStyle = o.border ?? '#d9b24a'; c.lineWidth = Math.max(6, H * 0.06); c.strokeRect(c.lineWidth, c.lineWidth, W - 2 * c.lineWidth, H - 2 * c.lineWidth);
    c.strokeStyle = o.border ?? '#d9b24a'; c.lineWidth = 3; c.strokeRect(H * 0.14, H * 0.14, W - H * 0.28, H * 0.72);
    c.fillStyle = o.fg ?? '#f1d98a'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const sz = (o.font ?? 0.46) * H;
    c.font = `900 ${sz}px "CapSans","Inter",serif`;
    c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = 0; c.shadowOffsetY = sz * 0.04;
    let s = sz; while (c.measureText(text).width > W * 0.82 && s > 12) { s *= 0.93; c.font = `900 ${s}px "CapSans","Inter",serif`; }
    c.fillText(text, W / 2, o.sub ? H * 0.42 : H * 0.52);
    if (o.sub) { c.shadowColor = 'transparent'; c.font = `700 ${H * 0.17}px "Inter",sans-serif`; c.fillText(o.sub, W / 2, H * 0.76); }
  });
  tex.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}


const interiorCache = new Map<string, THREE.CanvasTexture>();
/** a warm lit room seen through a shop window (painted once, unlit): counter, shelves, bottles, cakes, glowing pendant lamps */
function shopInterior(kind: 'cafe' | 'shop', seed: number) {
  const key = kind + (seed % 3);
  const hit = interiorCache.get(key);
  if (hit) return hit;
  const tex = canvasTexture(256, 256, (c) => {
    const rr = rng(seed * 11 + 3);
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#5a3a24'); g.addColorStop(0.6, '#8a5a34'); g.addColorStop(1, '#3c2618');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    // back wall panelling and arches
    c.fillStyle = 'rgba(255,214,150,0.16)';
    for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(32 + i * 64, 100, 26, Math.PI, 0); c.lineTo(58 + i * 64, 170); c.lineTo(6 + i * 64, 170); c.fill(); }
    // shelves with bottles / cups
    for (const y of [70, 108, 146]) {
      c.fillStyle = '#2a1a10'; c.fillRect(0, y, 256, 5);
      for (let x = 6; x < 250; x += 11 + rr() * 8) { const h = 14 + rr() * 16; c.fillStyle = ['#d9a441', '#7a2d2d', '#5b7f4a', '#e8dcc0', '#9a5a2a'][Math.floor(rr() * 5)]; c.fillRect(x, y - h, 6 + rr() * 4, h); }
    }
    // counter with a marble top and some cakes
    c.fillStyle = '#2b1a10'; c.fillRect(0, 186, 256, 70);
    c.fillStyle = '#e9e1d2'; c.fillRect(0, 182, 256, 9);
    for (let x = 12; x < 250; x += 30) { c.fillStyle = ['#e8b66a', '#c9694a', '#f3e2b8'][Math.floor(rr() * 3)]; c.beginPath(); c.ellipse(x, 176, 11, 7, 0, Math.PI, 0); c.fill(); }
    // pendant lamps: warm pools of light
    for (const x of [48, 128, 208]) {
      const rg = c.createRadialGradient(x, 52, 2, x, 52, 70);
      rg.addColorStop(0, 'rgba(255,238,170,0.95)'); rg.addColorStop(0.25, 'rgba(255,206,120,0.5)'); rg.addColorStop(1, 'rgba(255,190,100,0)');
      c.fillStyle = rg; c.fillRect(0, 0, 256, 190);
      c.fillStyle = '#1d1b21'; c.fillRect(x - 1, 0, 2, 40); c.fillStyle = '#f6e2a0'; c.beginPath(); c.arc(x, 48, 9, 0, 7); c.fill();
    }
    if (kind === 'cafe') { c.fillStyle = 'rgba(20,12,8,0.7)'; for (const x of [30, 100, 170, 225]) { c.beginPath(); c.arc(x, 200, 8, 0, 7); c.fill(); c.fillRect(x - 6, 205, 12, 40); } }
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  interiorCache.set(key, tex);
  return tex;
}

/** one window (opening 1.0 x 1.85 by default) at (cx, cy = sill height) of the facade plane z = 0 */
function windowAt(P: Parts, A: ArchMats, r: () => number, cx: number, y0: number, o: { w?: number; h?: number; trim: string; shutter: string; hood?: boolean; shutters?: boolean; box?: boolean; curtain?: boolean; arch?: boolean; door?: boolean }) {
  const w = o.w ?? 1.05, h = o.h ?? 1.85, t = o.trim;
  const gz = 0.06;
  // glass (dark, slightly warm), curtains, frame, mullions, sill, lintel
  P.box(w, h, 0.03, '#2e3f52', A.glass, { p: [cx, y0 + h / 2, gz] }, 0);
  if (o.curtain) { const k = 0.35 + r() * 0.3; P.box(w * k, h * 0.8, 0.02, '#f1e8d3', A.curtain, { p: [cx - w / 2 + (w * k) / 2, y0 + h * 0.62, gz + 0.02] }, 0); P.box(w * (0.28 + r() * 0.2), h * 0.8, 0.02, '#f1e8d3', A.curtain, { p: [cx + w / 2 - (w * 0.2), y0 + h * 0.62, gz + 0.02] }, 0); }
  const ft = 0.07;
  P.box(w + 2 * ft, ft, 0.14, t, A.plaster, { p: [cx, y0 + h + ft / 2, 0.07] }, 0);
  P.box(w + 2 * ft, ft, 0.14, t, A.plaster, { p: [cx, y0 - ft / 2 + (o.door ? 0.0 : 0), 0.07] }, 0);
  for (const sx of [-1, 1]) P.box(ft, h + 2 * ft, 0.14, t, A.plaster, { p: [cx + sx * (w / 2 + ft / 2), y0 + h / 2, 0.07] }, 0);
  P.box(0.035, h, 0.1, t, A.plaster, { p: [cx, y0 + h / 2, 0.09] }, 0); // mullion
  P.box(w, 0.035, 0.1, t, A.plaster, { p: [cx, y0 + h * 0.66, 0.09] }, 0); // transom
  if (!o.door) {
    P.box(w + 0.3, 0.07, 0.3, t, A.stone, { p: [cx, y0 - 0.1, 0.15] }, 0); // projecting sill
    for (const sx of [-1, 1]) P.box(0.05, 0.16, 0.22, t, A.stone, { p: [cx + sx * (w / 2 + 0.06), y0 - 0.2, 0.11] }, 0); // sill brackets
  }
  if (o.hood) {
    const sh = new THREE.Shape(); sh.moveTo(-w / 2 - 0.22, 0); sh.lineTo(w / 2 + 0.22, 0); sh.lineTo(0, 0.38); sh.closePath();
    P.add(new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: false }), t, A.stone, { p: [cx, y0 + h + ft + 0.1, 0.0] });
    P.box(w + 0.5, 0.1, 0.2, t, A.stone, { p: [cx, y0 + h + ft + 0.05, 0.1] }, 0);
  } else {
    P.box(w + 0.4, 0.14, 0.2, t, A.stone, { p: [cx, y0 + h + ft + 0.07, 0.1] }, 0); // flat lintel hood
    P.box(w + 0.1, 0.08, 0.1, t, A.stone, { p: [cx, y0 + h + ft + 0.18, 0.08] }, 0);
  }
  if (o.shutters) {
    const sw = w / 2 + 0.02, sc = o.shutter;
    for (const sx of [-1, 1]) {
      // hinged on the frame edge; some leaves lie flat against the wall, others stand half open (a different angle per leaf)
      const a = r() < 0.5 ? 0.1 + r() * 0.12 : 0.6 + r() * 0.8;
      const hx = cx + sx * (w / 2 + ft), hz = 0.13;
      P.group({ p: [hx, y0 + h / 2, hz], r: [0, -sx * a, 0] }, () => {
        P.box(sw * 0.98, h * 1.02, 0.045, sc, A.planks, { p: [sx * sw * 0.49, 0, 0.0] }, 0);
        for (let i = 0; i < 6; i++) P.box(sw * 0.9, 0.02, 0.05, '#2b1c12', A.dark, { p: [sx * sw * 0.49, -h * 0.45 + i * h * 0.18, 0.005] }, 0);
      });
    }
  }
  if (o.box) {
    P.box(w + 0.15, 0.2, 0.28, '#6a3b24', A.planks, { p: [cx, y0 - 0.04, 0.3] }, 0);
    const cols = ['#d94a52', '#f2f2ea', '#e68ab0', '#f0b13a'];
    for (let i = 0; i < 5; i++) {
      P.sph(0.11 + r() * 0.03, '#4f8f3e', 'paint', { p: [cx - w * 0.4 + (i * w * 0.8) / 4, y0 + 0.1, 0.31] }, 6, 4);
      P.sph(0.05, cols[(i + Math.floor(r() * 4)) % 4], 'paint', { p: [cx - w * 0.4 + (i * w * 0.8) / 4 + 0.02, y0 + 0.2, 0.37] }, 5, 4);
    }
  }
}

function balcony(P: Parts, A: ArchMats, cx: number, y: number, bw: number, trim: string, iron = '#1a1a1f') {
  P.box(bw, 0.1, 0.8, trim, A.stone, { p: [cx, y, 0.4] }, 0);
  for (let i = 0; i < 4; i++) P.box(0.1, 0.14, 0.5, trim, A.stone, { p: [cx - bw / 2 + 0.2 + (i * (bw - 0.4)) / 3, y - 0.12, 0.25] }, 0);
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 0.13));
    for (let i = 0; i <= n; i++) P.cyl(0.011, 0.011, 0.95, iron, 'iron', { p: [x0 + ((x1 - x0) * i) / n, y + 0.52, z0 + ((z1 - z0) * i) / n] }, 5);
    P.rod([x0, y + 1.0, z0], [x1, y + 1.0, z1], 0.018, iron, 'iron', 5);
    P.rod([x0, y + 0.1, z0], [x1, y + 0.1, z1], 0.014, iron, 'iron', 5);
    for (let i = 0; i < n; i += 2) P.tor(0.05, 0.007, iron, 'iron', { p: [x0 + ((x1 - x0) * (i + 0.5)) / n, y + 0.55, z0 + ((z1 - z0) * (i + 0.5)) / n], r: [0, Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2, 0] }, 10, 4);
  };
  rail(cx - bw / 2 + 0.03, 0.78, cx + bw / 2 - 0.03, 0.78);
  rail(cx - bw / 2 + 0.03, 0.05, cx - bw / 2 + 0.03, 0.78);
  rail(cx + bw / 2 - 0.03, 0.05, cx + bw / 2 - 0.03, 0.78);
}

export function awningMesh(P: Parts, A: ArchMats, cx: number, w: number, yTop: number, drop: number, out: number, col: string) {
  // slanted striped canvas, a scalloped valance, a rod and iron brackets
  const slope = Math.atan2(drop, out), len = Math.hypot(out, drop);
  const pl = new THREE.PlaneGeometry(w, len);
  pl.rotateX(-Math.PI / 2 + slope);
  const uv = pl.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2.2, uv.getY(i) * len / 2.2);
  P.add(pl, col, A.awning, { p: [cx, yTop - drop / 2, out / 2] }, { uv: 'native' });
  const pl2 = pl.clone();
  pl2.rotateX(Math.PI);
  P.add(pl2, '#d8cdb0', A.awning, { p: [cx, yTop - drop / 2 - 0.006, out / 2] }, { uv: 'native' });
  const n = Math.round(w / 0.34), sw = w / n;
  for (let i = 0; i < n; i++) {
    const sc = new THREE.CircleGeometry(sw / 2, 10, Math.PI, Math.PI);
    const uvs = sc.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uvs.count; k++) uvs.setXY(k, uvs.getX(k) * sw / 2.2 + i * sw / 2.2, uvs.getY(k) * 0.2);
    const c1 = i % 2 ? '#f3ead2' : col;
    P.add(sc, c1, A.awning, { p: [cx - w / 2 + sw / 2 + i * sw, yTop - drop - 0.01, out + 0.005] }, { uv: 'native' });
    const sc2 = sc.clone(); sc2.rotateY(Math.PI);
    P.add(sc2, c1, A.awning, { p: [cx - w / 2 + sw / 2 + i * sw, yTop - drop - 0.01, out - 0.005] }, { uv: 'native' });
    P.box(sw, 0.16, 0.012, c1, A.awning, { p: [cx - w / 2 + sw / 2 + i * sw, yTop - drop + 0.08, out] }, 0);
  }
  P.rod([cx - w / 2, yTop - drop, out], [cx + w / 2, yTop - drop, out], 0.018, '#1c1a1f', 'iron', 6);
  for (const sx of [-1, 1]) {
    P.rod([cx + sx * (w / 2 - 0.05), yTop - drop, out], [cx + sx * (w / 2 - 0.05), yTop, 0.05], 0.014, '#1c1a1f', 'iron', 5);
    P.rod([cx + sx * (w / 2 - 0.05), yTop - drop - 0.3, out], [cx + sx * (w / 2 - 0.05), yTop - 0.05, 0.05], 0.012, '#1c1a1f', 'iron', 5);
  }
}

/** one townhouse; faces: which of front/left/right get facade detail. Returns a group (merged meshes + sign planes). */
export function building(o: BuildingOpts): THREE.Group {
  const A = archMats();
  const r = rng(o.seed * 977 + 13);
  const P = new Parts();
  P.ao = null;
  const G = new THREE.Group();
  const fh = o.floorH ?? 3.5, gh = o.groundH ?? 4.2;
  const H = gh + (o.floors - 1) * fh;
  const W = o.w, D = o.d;
  const front = o.front ?? true;
  // wall volume + plinth + corner quoins + string courses + cornice
  P.box(W, H, D, o.wall, A.plaster, { p: [W / 2, H / 2, -D / 2] }, 0);
  const face = (len: number, f: () => void) => f();
  void face;
  const drawFace = (len: number, isFront: boolean) => {
    P.box(len + 0.12, 0.55, 0.1, '#8d877c', A.stone, { p: [len / 2, 0.275, 0.05] }, 0); // plinth
    // quoins at both ends, alternating widths (stone blocks)
    for (const sx of [0, 1]) for (let q = 0; q < Math.floor(H / 0.62); q++) P.box(q % 2 ? 0.5 : 0.78, 0.3, 0.12, o.trim, A.stone, { p: [sx ? len - (q % 2 ? 0.25 : 0.39) : (q % 2 ? 0.25 : 0.39), 0.55 + q * 0.62 + 0.15, 0.06] }, 0);
    // string courses
    for (let f = 1; f < o.floors; f++) { const y = gh + (f - 1) * fh - 0.35; if (f === 1) { P.box(len + 0.3, 0.34, 0.28, o.trim, A.stone, { p: [len / 2, y + 0.1, 0.12] }, 0); } else P.box(len + 0.06, 0.2, 0.14, o.trim, A.stone, { p: [len / 2, y + 0.2, 0.07] }, 0); }
    // cornice: stacked, with dentils
    P.box(len + 0.9, 0.22, 0.9, o.trim, A.stone, { p: [len / 2, H + 0.0, 0.38] }, 0);
    P.box(len + 0.5, 0.3, 0.55, o.trim, A.stone, { p: [len / 2, H - 0.26, 0.2] }, 0);
    for (let i = 0; i < (o.lod ? 0 : Math.floor(len / 0.34)); i++) P.box(0.16, 0.14, 0.12, o.trim, A.stone, { p: [0.3 + i * 0.34, H - 0.5, 0.5] }, 0);
    P.box(len + 1.0, 0.14, 1.0, o.trim, A.stone, { p: [len / 2, H + 0.16, 0.42] }, 0);
    // upper windows
    const cols = Math.max(2, Math.round((len - 1.2) / 2.7));
    const step = (len - 1.2) / cols;
    for (let f = 1; f < o.floors; f++) {
      const y0 = gh + (f - 1) * fh + 0.55;
      for (let c = 0; c < cols; c++) {
        const cx = 0.6 + step * (c + 0.5);
        const bal = o.balconies?.includes(f) && c >= Math.floor(cols / 2) - 1 && c <= Math.floor(cols / 2);
        const door = !!bal;
        windowAt(P, A, r, cx, door ? y0 - 0.45 : y0, { w: 1.05, h: door ? 2.45 : 1.85, trim: o.trim, shutter: o.shutter, hood: f === 1 ? (c % 2 === 0) : (f === 2 && c % 2 === 1), shutters: !o.lod && !door && r() > 0.12, box: !o.lod && !!o.flowerBoxes && !bal && r() > 0.45, curtain: r() > 0.45, door });
      }
      // balcony slabs joined across adjacent bays
      if (o.balconies?.includes(f)) {
        const c0 = Math.floor(cols / 2) - 1;
        const cxa = 0.6 + step * (c0 + 1.0);
        balcony(P, A, cxa, y0 - 0.5, Math.min(len - 0.6, step * 2 - 0.1), o.trim);
      }
    }
    // ground floor
    if (isFront) ground(P, A, r, G, o, len, gh);
    else ground(P, A, r, G, { ...o, ground: 'plain' }, len, gh);
  };
  if (front) drawFace(W, true);
  if (o.left) P.group({ p: [0, 0, -D], r: [0, -Math.PI / 2, 0] }, () => drawFace(D, false));
  if (o.right) P.group({ p: [W, 0, 0], r: [0, Math.PI / 2, 0] }, () => drawFace(D, false));
  // Ottoman timber bay (cumba): a projecting oriel on the upper floors with a lattice and its own little roof
  if (o.ottoman && front) {
    const bw = Math.min(4.2, W * 0.4), bx = W * 0.5, by = gh + 0.3, bh = fh * 1.4;
    P.box(bw, bh, 1.15, '#d7c19a', A.planks, { p: [bx, by + bh / 2, 0.6] }, 0);
    for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) P.rod([bx + sx * bw / 2 + 0.0, by + 0.2, 1.2], [bx + sx * bw / 2 * 0.1, by + 0.2 + k * 0.3, 1.2], 0.01, '#5a3a24', A.dark, 4);
    for (let i = 0; i < 4; i++) P.box(bw / 4 - 0.12, bh * 0.5, 0.04, '#2e3f52', A.glass, { p: [bx - bw / 2 + bw / 8 + (i * bw) / 4, by + bh * 0.58, 1.2] }, 0);
    for (let i = 0; i <= 4; i++) P.box(0.06, bh * 0.58, 0.07, '#5a3a24', A.dark, { p: [bx - bw / 2 + (i * bw) / 4, by + bh * 0.58, 1.21] }, 0);
    P.box(bw + 0.5, 0.12, 1.5, '#6a4a30', A.planks, { p: [bx, by + bh + 0.06, 0.65] }, 0);
    for (let i = 0; i < 4; i++) P.box(0.1, 0.5, 0.1, '#5a3a24', A.dark, { p: [bx - bw / 2 + 0.2 + (i * (bw - 0.4)) / 3, by - 0.25, 0.4], r: [0, 0, 0] }, 0);
  }
  // roof
  const rise = o.roof === 'flat' ? 0 : 3.0;
  if (o.roof !== 'flat') {
    const sh = new THREE.Shape();
    sh.moveTo(-D - 0.6, 0); sh.lineTo(0.6, 0); sh.lineTo(0.28, 0.0 + 0.0); sh.lineTo(-D / 2 + 0.0, rise); sh.lineTo(-D - 0.28, 0.0); sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: W + 0.9, bevelEnabled: false });
    eg.rotateY(Math.PI / 2); // extrusion along x
    // shape x (depth direction) -> world z; extrusion (z) -> world x
    P.add(eg, o.roofCol, A.roof, { p: [-0.45 + 0, H + 0.28, 0] });
    P.box(W + 1.0, 0.12, 0.3, '#5a3a26', A.dark, { p: [W / 2, H + 0.28 + rise + 0.04, -D / 2] }, 0); // ridge cap
    const nc = Math.max(1, Math.round(W / 9));
    for (let i = 0; i < nc; i++) {
      const cx = W * ((i + 0.5) / nc) + (r() - 0.5) * 1.2;
      P.box(0.9, 1.9, 0.9, '#b86a4e', A.brick, { p: [cx, H + 0.28 + rise * 0.7 + 0.9, -D / 2 - 0.9] }, 0);
      P.box(1.1, 0.14, 1.1, '#8d877c', A.stone, { p: [cx, H + 0.28 + rise * 0.7 + 1.9, -D / 2 - 0.9] }, 0);
    }
    if (o.roof === 'dormer') {
      const nd = Math.max(2, Math.round(W / 4.5));
      for (let i = 0; i < nd; i++) {
        const cx = (W * (i + 0.5)) / nd;
        const zf = -0.55 - 0.22, yf = H + 0.28 + 0.62 + 0.0;
        P.box(1.1, 1.3, 0.8, o.wall, A.plaster, { p: [cx, yf + 0.7, zf - 0.3] }, 0);
        P.box(0.7, 0.8, 0.03, '#2e3f52', A.glass, { p: [cx, yf + 0.72, zf + 0.12] }, 0);
        const ds = new THREE.Shape(); ds.moveTo(-0.7, 0); ds.lineTo(0.7, 0); ds.lineTo(0, 0.6); ds.closePath();
        P.add(new THREE.ExtrudeGeometry(ds, { depth: 0.95, bevelEnabled: false }), o.roofCol, A.roof, { p: [cx, yf + 1.35, zf - 0.75] });
      }
    }
  } else {
    P.box(W + 0.1, 0.9, 0.2, o.trim, A.stone, { p: [W / 2, H + 0.65, 0.0] }, 0); // balustrade parapet
    for (let i = 0; i < Math.floor(W / 0.5); i++) P.cyl(0.08, 0.06, 0.8, o.trim, A.stone, { p: [0.3 + i * 0.5, H + 0.6, 0.08] }, 8);
  }
  G.add(P.build());
  return G;
}

function ground(P: Parts, A: ArchMats, r: () => number, G: THREE.Group, o: BuildingOpts, len: number, gh: number) {
  const t = o.trim;
  if (o.ground === 'plain') {
    const n = Math.max(2, Math.round(len / 3.2));
    for (let i = 0; i < n; i++) {
      const cx = ((i + 0.5) * len) / n;
      if (i === 1 % n) { // a plank door with stone frame and a step
        P.box(1.6, 3.0, 0.16, t, A.stone, { p: [cx, 1.55, 0.08] }, 0);
        P.box(1.2, 2.6, 0.12, '#6b4328', A.planks, { p: [cx, 1.35, 0.14] }, 0);
        P.cyl(0.04, 0.04, 0.06, '#d1a54a', 'brass', { p: [cx + 0.4, 1.3, 0.22], r: [Math.PI / 2, 0, 0] }, 8);
        P.box(1.8, 0.16, 0.5, t, A.stone, { p: [cx, 0.08, 0.3] }, 0);
      } else {
        windowAt(P, A, r, cx, 1.2, { w: 0.95, h: 1.4, trim: t, shutter: o.shutter, shutters: false, curtain: true });
        for (let k = 0; k < 5; k++) P.cyl(0.011, 0.011, 1.4, '#1a1a1f', 'iron', { p: [cx - 0.4 + k * 0.2, 1.9, 0.18] }, 5);
      }
    }
    return;
  }
  if (o.ground === 'arch') {
    const cx = len / 2;
    P.box(3.6, 3.4, 0.3, t, A.stone, { p: [cx, 1.7, 0.12] }, 0);
    P.box(2.7, 2.7, 0.2, '#1c1a20', A.dark, { p: [cx, 1.35, 0.2] }, 0);
    const a = new THREE.CylinderGeometry(1.35, 1.35, 0.2, 20, 1, false, -Math.PI / 2, Math.PI); a.rotateX(Math.PI / 2);
    P.add(a, '#1c1a20', A.dark, { p: [cx, 2.7, 0.2] });
    return;
  }
  // 'shop' and 'cafe': shopfronts with big glass, pilasters, fascia and a sign
  const nShops = o.ground === 'cafe' ? 3 : Math.max(1, Math.round(len / 5));
  const bay = len / nShops;
  for (let s = 0; s < nShops; s++) {
    const cx = bay * (s + 0.5);
    const gw = bay - 0.9, gy = 0.75, gH = 2.35;
    // piers
    P.box(0.55, gh - 0.3, 0.3, t, A.stone, { p: [bay * s + 0.28, (gh - 0.3) / 2 + 0.55, 0.15] }, 0);
    // glass with warm interior light + dark interior behind + mullions
    {
      // the lit room seen through the glass: a painted plane just behind the mullions (unlit), plus a faint sky reflection band
      const im = new THREE.Mesh(new THREE.PlaneGeometry(gw, gH), new THREE.MeshBasicMaterial({ map: shopInterior(o.ground === 'cafe' ? 'cafe' : 'shop', o.seed + s), color: '#e0d0bc' }));
      im.position.set(cx, gy + gH / 2, 0.06);
      G.add(im);
    }
    const doorX = o.ground === 'cafe' ? (s === 1 ? cx : null) : (s === 0 ? cx + gw * 0.28 : null);
    P.box(gw + 0.2, 0.16, 0.2, t, A.stone, { p: [cx, gy + gH + 0.08, 0.1] }, 0); // flat lintel over the glass
    P.box(gw, 0.5, 0.05, '#2c3a4a', A.glass, { p: [cx, gy + gH + 0.35, 0.05] }, 0); // transom light
    for (let k = 1; k < 6; k++) P.box(0.04, 0.5, 0.07, '#2a1c12', A.dark, { p: [cx - gw / 2 + (k * gw) / 6, gy + gH + 0.35, 0.08] }, 0);
    for (const sx of [-1, 1]) P.box(0.1, gH + 0.1, 0.16, t, A.stone, { p: [cx + sx * (gw / 2 + 0.05), gy + gH / 2, 0.09] }, 0);
    P.box(gw + 0.3, 0.2, 0.3, t, A.stone, { p: [cx, gy - 0.1, 0.15] }, 0);
    for (let k = 1; k < 4; k++) P.box(0.04, gH, 0.06, '#2a1c12', A.dark, { p: [cx - gw / 2 + (k * gw) / 4, gy + gH / 2, 0.1] }, 0);
    P.box(gw, 0.04, 0.06, '#2a1c12', A.dark, { p: [cx, gy + gH * 0.7, 0.1] }, 0);
    // a door of wood and glass in the middle bay of a cafe / the first bay of a shop
    if (doorX !== null) {
      P.box(1.35, 2.7, 0.14, t, A.stone, { p: [doorX, 1.45, 0.1] }, 0);
      P.box(1.0, 2.3, 0.1, '#4a2c1a', A.planks, { p: [doorX, 1.3, 0.16] }, 0);
      P.box(0.62, 1.3, 0.03, '#e9c68d', A.glass, { p: [doorX, 1.7, 0.22] }, 0);
      P.cyl(0.035, 0.035, 0.06, '#d1a54a', 'brass', { p: [doorX + 0.32, 1.2, 0.25], r: [Math.PI / 2, 0, 0] }, 8);
      P.box(1.6, 0.14, 0.7, t, A.stone, { p: [doorX, 0.07, 0.4] }, 0);
    }
  }
  // fascia board above the shopfronts + a painted sign plane
  const fy = 0.75 + 2.35 + 0.78;
  P.box(len - 0.4, 0.9, 0.16, o.ground === 'cafe' ? '#233f31' : '#3a2a22', A.planks, { p: [len / 2, fy, 0.1] }, 0);
  if (o.sign) {
    const sg = signBoard(Math.min(len - 1.0, 7.6), 0.82, o.sign, o.ground === 'cafe' ? { bg: '#1f3b2e', fg: '#f4de98', border: '#d9b24a', sub: undefined } : { bg: '#3a2a22', fg: '#f0e0b0', border: '#c9a24a' });
    sg.position.set(len / 2, fy, 0.2);
    G.add(sg);
  }
}
void propMat;
