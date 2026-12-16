// Item library for the interiors kit: furniture, clutter, wall dressing, ceiling run, machinery and the hero pieces of the four set-pieces.
// Every builder is a pure function of (seeded rng, MaterialLib). Conventions:
//   floor / surface items: origin at the bottom centre of the footprint, the "front" faces +z.
//   wall items: origin at the bottom centre, the back at z = 0, standing out toward +z.
//   userData: fp {w,d} footprint (floor/surface), w/h size (wall), h height, surfaces [{x,y,z,w,d}] tops that small items can stand on,
//             yMin/yMax allowed bottom heights for wall items.
// Animated parts are flagged userData.keep (so Room.finalize() leaves them unmerged) and driven through ctx.animate(t => ...).
import * as THREE from 'three';
import { paintMat } from './interiors_tex';
import type { MaterialLib } from './interiors_tex';
import { canvasTex, emissive, fontPx, glow, part, pick, picturePlane, range, V, wbox, wcyl, wextrude, wlathe, wpipe, wsph, wtor, wtube } from './interiors_geo';

export interface ItemCtx {
  r: () => number;
  lib: MaterialLib;
  animate: (fn: (t: number) => void) => void;
}
export interface ItemDef {
  build: (c: ItemCtx) => THREE.Group;
  kind: 'floor' | 'wall' | 'ceiling' | 'surface';
}

const BOOKS = ['#c0392b', '#2e6fb7', '#2f9e5b', '#e0a526', '#7a4aa8', '#e76f51', '#1f4e5f', '#d8c9a3', '#8e2a3a', '#3b7a78'];
const mk = (fp: [number, number], h: number, surfaces?: { x: number; y: number; z: number; w: number; d: number }[]) => {
  const g = new THREE.Group();
  g.userData.fp = { w: fp[0], d: fp[1] };
  g.userData.h = h;
  if (surfaces) g.userData.surfaces = surfaces;
  return g;
};
const mkWall = (w: number, h: number, yMin = 1.1, yMax = 2.0) => {
  const g = new THREE.Group();
  g.userData.w = w;
  g.userData.h = h;
  g.userData.yMin = yMin;
  g.userData.yMax = yMax;
  return g;
};

// ---------------------------------------------------------------------- painted canvases
function paintScene(g: CanvasRenderingContext2D, W: number, H: number, kind: number, r: () => number) {
  const grad = (a: string, b: string, y0 = 0, y1 = H) => {
    const q = g.createLinearGradient(0, y0, 0, y1);
    q.addColorStop(0, a);
    q.addColorStop(1, b);
    return q;
  };
  if (kind === 0) {
    // seascape with a sailing ship
    g.fillStyle = grad('#27408b', '#f6a05a', 0, H * 0.6);
    g.fillRect(0, 0, W, H * 0.6);
    g.fillStyle = '#ffe3a0';
    g.beginPath();
    g.arc(W * 0.7, H * 0.52, H * 0.07, 0, 6.28);
    g.fill();
    g.fillStyle = grad('#d97a58', '#1c2f6e', H * 0.6, H);
    g.fillRect(0, H * 0.6, W, H * 0.4);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(255,${190 + r() * 40},120,${0.3 + r() * 0.4})`;
      g.fillRect(W * 0.7 + (r() - 0.5) * W * 0.25, H * 0.62 + r() * H * 0.36, 6 + r() * 30, 2);
    }
    g.fillStyle = '#1a1c3a';
    g.beginPath();
    g.moveTo(W * 0.25, H * 0.66);
    g.lineTo(W * 0.5, H * 0.66);
    g.lineTo(W * 0.46, H * 0.72);
    g.lineTo(W * 0.28, H * 0.72);
    g.fill();
    g.fillRect(W * 0.37, H * 0.3, 4, H * 0.36);
    g.fillStyle = '#f2e7c8';
    g.beginPath();
    g.moveTo(W * 0.38, H * 0.32);
    g.lineTo(W * 0.46, H * 0.62);
    g.lineTo(W * 0.38, H * 0.62);
    g.fill();
    g.beginPath();
    g.moveTo(W * 0.36, H * 0.36);
    g.lineTo(W * 0.29, H * 0.62);
    g.lineTo(W * 0.36, H * 0.62);
    g.fill();
  } else if (kind === 1) {
    // portrait: a stern captain in a cap
    g.fillStyle = grad('#3a2a1c', '#6b4a2e');
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d2a4a';
    g.beginPath();
    g.ellipse(W / 2, H * 1.0, W * 0.38, H * 0.38, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#e9c39a';
    g.beginPath();
    g.ellipse(W / 2, H * 0.42, W * 0.17, H * 0.22, 0, 0, 6.28);
    g.fill();
    g.fillStyle = '#f1f1f1';
    g.beginPath();
    g.ellipse(W / 2, H * 0.6, W * 0.16, H * 0.1, 0, 0, Math.PI);
    g.fill();
    g.fillStyle = '#16203a';
    g.fillRect(W * 0.3, H * 0.15, W * 0.4, H * 0.1);
    g.fillStyle = '#d8b24a';
    g.fillRect(W * 0.45, H * 0.17, W * 0.1, H * 0.06);
    g.fillStyle = '#111';
    g.fillRect(W * 0.41, H * 0.4, W * 0.05, 4);
    g.fillRect(W * 0.55, H * 0.4, W * 0.05, 4);
  } else if (kind === 2) {
    // mountains and a lake
    g.fillStyle = grad('#6fb3e8', '#f4e7c0', 0, H * 0.55);
    g.fillRect(0, 0, W, H * 0.55);
    for (const [c, k, h] of [['#8b96b8', 0.0, 0.4], ['#5a6a96', 0.2, 0.5], ['#3a4a7a', 0.5, 0.35]] as [string, number, number][]) {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(W * k - 40, H * 0.6);
      g.lineTo(W * (k + 0.25), H * (0.6 - h));
      g.lineTo(W * (k + 0.55), H * 0.6);
      g.fill();
    }
    g.fillStyle = grad('#4f9ccf', '#1b4f88', H * 0.58, H);
    g.fillRect(0, H * 0.58, W, H * 0.42);
  } else {
    // abstract modernist blocks
    g.fillStyle = '#f0e6d2';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 7; i++) {
      g.fillStyle = BOOKS[Math.floor(r() * BOOKS.length)];
      g.fillRect(r() * W * 0.7, r() * H * 0.7, W * (0.12 + r() * 0.3), H * (0.1 + r() * 0.3));
    }
  }
}

function gaugeFace(label: string, max: number, redFrom: number, size = 256) {
  return canvasTex(size, size, (g, W) => {
    const c = W / 2;
    g.fillStyle = '#f4ecd6';
    g.fillRect(0, 0, W, W);
    g.fillStyle = '#c9392b';
    g.beginPath();
    g.arc(c, c, c * 0.78, (0.75 + redFrom * 1.5) * Math.PI, 2.25 * Math.PI);
    g.arc(c, c, c * 0.66, 2.25 * Math.PI, (0.75 + redFrom * 1.5) * Math.PI, true);
    g.fill();
    g.strokeStyle = '#1b1b1b';
    g.fillStyle = '#1b1b1b';
    g.textAlign = 'center';
    g.font = `800 ${W * 0.075}px Inter, sans-serif`;
    for (let i = 0; i <= 10; i++) {
      const a = (0.75 + (i / 10) * 1.5) * Math.PI;
      g.lineWidth = i % 5 === 0 ? 5 : 2.5;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * c * 0.8, c + Math.sin(a) * c * 0.8);
      g.lineTo(c + Math.cos(a) * c * 0.92, c + Math.sin(a) * c * 0.92);
      g.stroke();
      if (i % 2 === 0) g.fillText(String(Math.round((i / 10) * max)), c + Math.cos(a) * c * 0.58, c + Math.sin(a) * c * 0.58 + W * 0.025);
    }
    g.font = `900 ${W * 0.07}px CapSans, Inter, sans-serif`;
    g.fillText(label, c, c * 1.5);
  });
}

// ---------------------------------------------------------------------- reusable builders
function book(g: THREE.Group, r: () => number, x: number, y: number, z: number, h: number, w: number, d: number, tilt = 0) {
  const col = BOOKS[Math.floor(r() * BOOKS.length)];
  const m = paintMat(col, { rough: 0.7 });
  const b = wbox(w, h, d, m, x, y + h / 2, z, g);
  b.rotation.z = tilt;
  if (tilt) b.position.x += Math.sin(tilt) * h * 0.5;
  wbox(w * 0.96, h * 0.04, d * 1.02, paintMat('#e8dcc0'), x, y + h * 0.5 - h * 0.02 + 0.0, z, g).visible = false;
  // gold bands on the spine
  const gold = paintMat('#e1b33f', { metal: 0.3, rough: 0.4 });
  for (const t of [0.22, 0.78]) {
    const q = wbox(w * 1.02, h * 0.035, d * 1.01, gold, x, y + h * t, z, g);
    q.rotation.z = tilt;
    if (tilt) q.position.x += Math.sin(tilt) * h * (t - 0.0) * 0.5;
  }
}
function shelfBooks(g: THREE.Group, r: () => number, cx: number, y: number, z: number, width: number, maxH: number, d: number) {
  let x = cx - width / 2 + 0.03;
  while (x < cx + width / 2 - 0.1) {
    if (r() < 0.07) {
      x += 0.12 + r() * 0.15;
      continue;
    }
    const w = range(r, 0.035, 0.075);
    const h = maxH * range(r, 0.62, 0.98);
    const leaning = r() < 0.06;
    book(g, r, x + w / 2, y, z, h, w, d, leaning ? 0.28 : 0);
    x += w + 0.004 + (leaning ? h * 0.3 : 0);
  }
}

function chairWood(c: ItemCtx, tint = '#6a3a1e') {
  const wood = c.lib.get('darkWood', { tint });
  const g = mk([0.5, 0.5], 0.95);
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) wbox(0.045, 0.45, 0.045, wood, x, 0.225, z, g);
  wbox(0.46, 0.05, 0.46, wood, 0, 0.47, 0, g);
  const cushion = wbox(0.4, 0.06, 0.4, c.lib.get('leather', { tint: '#7b2d1c' }), 0, 0.53, 0.01, g);
  cushion.scale.set(1, 1, 1);
  for (const x of [-0.2, 0.2]) wbox(0.045, 0.5, 0.045, wood, x, 0.75, -0.2, g);
  wbox(0.4, 0.07, 0.04, wood, 0, 0.93, -0.2, g);
  wbox(0.4, 0.07, 0.04, wood, 0, 0.78, -0.2, g);
  wbox(0.4, 0.07, 0.04, wood, 0, 0.64, -0.2, g);
  return g;
}

function officeChair(c: ItemCtx, tint = '#2e63d6') {
  const g = mk([0.62, 0.62], 1.0);
  const frame = paintMat('#1c1d24', { rough: 0.5, metal: 0.3 });
  const fabric = paintMat(tint, { rough: 0.9 });
  wcyl(0.035, 0.035, 0.28, frame, 0, 0.3, 0, 10, g);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283;
    const arm = wbox(0.3, 0.035, 0.05, frame, Math.cos(a) * 0.15, 0.16, Math.sin(a) * 0.15, g);
    arm.rotation.y = -a;
    wsph(0.03, frame, Math.cos(a) * 0.29, 0.07, Math.sin(a) * 0.29, g, {}, 8, 6);
  }
  wbox(0.5, 0.1, 0.48, fabric, 0, 0.47, 0, g);
  wbox(0.48, 0.5, 0.08, fabric, 0, 0.84, -0.22, g).rotation.x = -0.08;
  wbox(0.05, 0.03, 0.3, frame, -0.27, 0.62, 0, g);
  wbox(0.05, 0.03, 0.3, frame, 0.27, 0.62, 0, g);
  wbox(0.03, 0.18, 0.03, frame, -0.27, 0.55, 0.05, g);
  wbox(0.03, 0.18, 0.03, frame, 0.27, 0.55, 0.05, g);
  void c;
  return g;
}

function plant(c: ItemCtx, size = 1, potCol = '#b5532f', leafCol = '#2f9e4a', n = 11) {
  const { r } = c;
  const g = mk([0.55 * size, 0.55 * size], 1.3 * size);
  const pot = paintMat(potCol, { rough: 0.85 });
  wlathe([[0.0, 0], [0.18, 0], [0.24, 0.3], [0.27, 0.32], [0.27, 0.36], [0.22, 0.36], [0.2, 0.33]].map(([a, b]) => [a * size, b * size] as [number, number]), pot, 0, 0, 0, g, {}, 18);
  wcyl(0.2 * size, 0.2 * size, 0.04, paintMat('#3a2412'), 0, 0.33 * size, 0, 14, g);
  for (let i = 0; i < n; i++) {
    const L = range(r, 0.55, 1.1) * size;
    const W = L * range(r, 0.2, 0.3);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.quadraticCurveTo(W, L * 0.45, 0, L);
    sh.quadraticCurveTo(-W, L * 0.45, 0, 0);
    const geo = new THREE.ShapeGeometry(sh, 6);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) p.setZ(k, 0.35 * p.getY(k) * p.getY(k) / L);
    geo.computeVertexNormals();
    const col = new THREE.Color(leafCol).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.12);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.55 }));
    m.castShadow = true;
    m.receiveShadow = true;
    const a = (i / n) * 6.283 + r() * 0.5;
    m.position.set(Math.cos(a) * 0.04 * size, 0.34 * size, Math.sin(a) * 0.04 * size);
    m.rotation.set(0, -a + Math.PI / 2, 0);
    m.rotateX(-range(r, 0.2, 1.0));
    g.add(m);
  }
  return g;
}

function barrel(c: ItemCtx, h = 0.9, rad = 0.36, tint = '#8a5a2a') {
  const wood = c.lib.get('pine', { tint });
  const g = mk([rad * 2, rad * 2], h);
  const prof: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    prof.push([rad * (0.84 + 0.16 * Math.sin(t * Math.PI)), t * h]);
  }
  prof.unshift([0, 0]);
  prof.push([rad * 0.84, h], [0, h]);
  wlathe(prof, wood, 0, 0, 0, g, {}, 20);
  const iron = paintMat('#2d2f36', { metal: 0.5, rough: 0.5 });
  for (const t of [0.1, 0.3, 0.7, 0.9]) {
    const rr = rad * (0.84 + 0.16 * Math.sin(t * Math.PI)) + 0.006;
    const q = wtor(rr, 0.014, iron, 0, t * h, 0, g, {}, 24);
    q.rotation.x = Math.PI / 2;
  }
  return g;
}

function crate(c: ItemCtx, s: number, tint?: string) {
  const wood = c.lib.get('pine', { tint });
  const g = mk([s, s], s);
  wbox(s, s, s, wood, 0, s / 2, 0, g);
  const frame = c.lib.get('darkWood', { tint: tint ? undefined : '#6a4528' });
  const t = 0.05;
  for (const y of [t / 2, s - t / 2])
    for (const [dx, dz, w, d] of [[0, s / 2, s + 0.01, t], [0, -s / 2, s + 0.01, t], [s / 2, 0, t, s + 0.01], [-s / 2, 0, t, s + 0.01]] as number[][]) wbox(w, t, d, frame, dx, y, dz, g);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) wbox(t, s, t, frame, (x * (s - t)) / 2, s / 2, (z * (s - t)) / 2, g);
  const brace = wbox(0.04, s * 1.35, 0.03, frame, 0, s / 2, s / 2 + 0.01, g);
  brace.rotation.z = Math.PI / 4;
  return g;
}

function paperStack(c: ItemCtx, n = 5) {
  const { r } = c;
  const g = mk([0.3, 0.4], 0.02 * n);
  for (let i = 0; i < n; i++) {
    const b = wbox(0.21, 0.004, 0.297, paintMat(r() < 0.8 ? '#f4efe2' : '#efe3b0', { rough: 0.9 }), (r() - 0.5) * 0.03, 0.002 + i * 0.006, (r() - 0.5) * 0.03, g, { cast: false });
    b.rotation.y = (r() - 0.5) * 0.3;
  }
  return g;
}
function mug(c: ItemCtx, col?: string) {
  const g = mk([0.1, 0.1], 0.1);
  const m = paintMat(col ?? pick(c.r, ['#e9eef4', '#d84a3a', '#2d6fd6', '#f0c030']), { rough: 0.3 });
  wcyl(0.04, 0.036, 0.09, m, 0, 0.045, 0, 14, g);
  wcyl(0.034, 0.034, 0.005, paintMat('#3a2012'), 0, 0.088, 0, 12, g);
  wtor(0.026, 0.009, m, 0.052, 0.05, 0, g, {}, 10);
  return g;
}

// ---------------------------------------------------------------------- the registry
export const ITEMS: Record<string, ItemDef> = {};
const def = (name: string, kind: ItemDef['kind'], build: (c: ItemCtx) => THREE.Group) => {
  ITEMS[name] = { kind, build };
};

// ---- furniture against walls
def('bookshelf', 'floor', (c) => {
  const w = range(c.r, 1.0, 1.5), h = range(c.r, 1.8, 2.15), d = 0.34;
  const g = mk([w, d], h, [{ x: 0, y: h + 0.02, z: 0, w: w * 0.8, d: d * 0.8 }]);
  const wood = c.lib.get('darkWood');
  wbox(0.04, h, d, wood, -w / 2 + 0.02, h / 2, 0, g);
  wbox(0.04, h, d, wood, w / 2 - 0.02, h / 2, 0, g);
  wbox(w, h, 0.02, wood, 0, h / 2, -d / 2 + 0.01, g);
  wbox(w + 0.06, 0.05, d + 0.04, wood, 0, h + 0.01, 0, g);
  wbox(w, 0.09, d, wood, 0, 0.045, 0, g);
  const n = Math.max(3, Math.round(h / 0.38));
  for (let i = 0; i < n; i++) {
    const y = 0.09 + (i * (h - 0.09)) / n;
    if (i > 0) wbox(w - 0.08, 0.025, d - 0.02, wood, 0, y, 0.0, g);
    shelfBooks(g, c.r, 0, y + (i > 0 ? 0.0125 : 0), 0.0, w - 0.1, (h - 0.09) / n - 0.06, d * 0.75);
  }
  return g;
});
def('cabinet', 'floor', (c) => {
  const w = range(c.r, 0.8, 1.2), h = range(c.r, 0.9, 1.15), d = 0.45;
  const g = mk([w, d], h, [{ x: 0, y: h + 0.04, z: 0, w: w * 0.9, d: d * 0.85 }]);
  const wood = c.lib.get('mahogany');
  const brass = c.lib.get('brass');
  wbox(w, h, d, wood, 0, h / 2, 0, g);
  wbox(w + 0.06, 0.05, d + 0.04, c.lib.get('darkWood'), 0, h + 0.015, 0.01, g);
  const n = w > 0.95 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + (w * (i + 0.5)) / n;
    const dw = w / n - 0.07;
    wbox(dw, h - 0.14, 0.025, c.lib.get('darkWood', { tint: '#4a2616' }), cx, h / 2, d / 2 + 0.01, g);
    wbox(dw - 0.1, h - 0.24, 0.02, wood, cx, h / 2, d / 2 + 0.028, g);
    wsph(0.025, brass, cx + (i ? -1 : 1) * (dw / 2 - 0.05), h / 2, d / 2 + 0.05, g, {}, 8, 6);
  }
  return g;
});
def('wardrobe', 'floor', (c) => {
  const w = 1.1, h = 2.05, d = 0.55;
  const g = mk([w, d], h);
  const wood = c.lib.get('mahogany');
  const dark = c.lib.get('darkWood');
  const brass = c.lib.get('brass');
  wbox(w, h, d, wood, 0, h / 2, 0, g);
  wbox(w + 0.1, 0.12, d + 0.08, dark, 0, h + 0.03, 0.01, g);
  wbox(w + 0.06, 0.1, d + 0.04, dark, 0, 0.05, 0.01, g);
  for (const s of [-1, 1]) {
    wbox(w / 2 - 0.06, h - 0.3, 0.03, dark, s * (w / 4), h / 2, d / 2 + 0.01, g);
    wbox(w / 2 - 0.2, h * 0.55, 0.02, wood, s * (w / 4), h * 0.68, d / 2 + 0.035, g);
    wbox(w / 2 - 0.2, h * 0.25, 0.02, wood, s * (w / 4), h * 0.25, d / 2 + 0.035, g);
    wsph(0.03, brass, s * 0.05, h / 2, d / 2 + 0.06, g, {}, 8, 6);
  }
  return g;
});
def('filing', 'floor', (c) => {
  const col = pick(c.r, ['#8a98a8', '#6d8a6a', '#a0a6ae', '#7a8aa6']);
  const w = 0.46, h = c.r() < 0.5 ? 1.32 : 0.7, d = 0.6;
  const g = mk([w, d], h, [{ x: 0, y: h + 0.01, z: 0, w: w * 0.9, d: d * 0.8 }]);
  const m = paintMat(col, { metal: 0.35, rough: 0.45 });
  wbox(w, h, d, m, 0, h / 2, 0, g);
  const n = Math.round(h / 0.33);
  for (let i = 0; i < n; i++) {
    const y = 0.05 + (i + 0.5) * ((h - 0.08) / n);
    wbox(w - 0.04, (h - 0.1) / n - 0.025, 0.02, paintMat(col, { metal: 0.35, rough: 0.4 }), 0, y, d / 2 + 0.01, g);
    wbox(0.16, 0.03, 0.03, paintMat('#d0d4da', { metal: 0.7, rough: 0.3 }), 0, y + 0.03, d / 2 + 0.035, g);
    wbox(0.14, 0.06, 0.005, paintMat('#f4efe2'), 0, y - 0.04, d / 2 + 0.022, g);
  }
  return g;
});
def('crates', 'floor', (c) => {
  const g = mk([1.3, 1.0], 1.0);
  const a = crate(c, 0.55, '#c99a58');
  a.position.set(-0.3, 0, 0.1);
  const b = crate(c, 0.5, '#d1a566');
  b.position.set(0.3, 0, 0.0);
  b.rotation.y = 0.15;
  const t = crate(c, 0.45, '#b98a4a');
  t.position.set(-0.1, 0.55, 0.05);
  t.rotation.y = -0.3;
  g.add(a, b, t);
  g.userData.surfaces = [{ x: -0.1, y: 1.0, z: 0.05, w: 0.4, d: 0.4 }];
  return g;
});
def('barrel', 'floor', (c) => barrel(c));
def('barrels', 'floor', (c) => {
  const g = mk([1.0, 0.8], 0.95);
  const a = barrel(c, 0.95, 0.34);
  a.position.set(-0.3, 0, 0);
  const b = barrel(c, 0.9, 0.33, '#7c4e24');
  b.position.set(0.32, 0, 0.08);
  g.add(a, b);
  return g;
});
def('trunk', 'floor', (c) => {
  const w = 0.95, h = 0.5, d = 0.52;
  const g = mk([w, d], h, [{ x: 0, y: h + 0.1, z: 0, w: w * 0.7, d: d * 0.6 }]);
  const wood = c.lib.get('darkWood', { tint: '#6b4128' });
  const leather = paintMat('#4a2c1a', { rough: 0.8 });
  const brass = c.lib.get('brass');
  wbox(w, h, d, wood, 0, h / 2, 0, g);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, w, 14, 1, false, 0, Math.PI), leather);
  lid.rotation.z = Math.PI / 2;
  lid.rotation.y = Math.PI / 2;
  lid.position.set(0, h, 0);
  lid.rotation.set(0, 0, Math.PI / 2);
  lid.scale.set(0.35, 1, 1);
  lid.rotation.order = 'ZYX';
  lid.castShadow = true;
  g.add(lid);
  for (const x of [-w * 0.38, w * 0.38]) wbox(0.05, h + 0.14, d + 0.02, brass, x, h / 2 + 0.05, 0, g);
  wbox(0.08, 0.1, 0.02, brass, 0, h * 0.82, d / 2 + 0.015, g);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) wsph(0.035, brass, x * w * 0.49, 0.03, z * d * 0.47, g, {}, 6, 5);
  return g;
});
def('plantBig', 'floor', (c) => plant(c, 1.35, '#a9522b', '#2c9a4a', 14));
def('plant', 'floor', (c) => plant(c, 0.8, pick(c.r, ['#b5532f', '#d9b04a', '#3d6fb5']), '#33a04e', 9));
def('coatrack', 'floor', (c) => {
  const g = mk([0.5, 0.5], 1.8);
  const wood = c.lib.get('darkWood');
  wcyl(0.03, 0.03, 1.75, wood, 0, 0.88, 0, 10, g);
  wcyl(0.2, 0.24, 0.05, wood, 0, 0.03, 0, 14, g);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.283 + 0.4;
    const arm = wbox(0.22, 0.025, 0.025, wood, Math.cos(a) * 0.1, 1.68 - (i % 2) * 0.12, Math.sin(a) * 0.1, g);
    arm.rotation.y = -a;
    arm.rotation.z = 0.5;
  }
  // a hat and a coat on it
  wcyl(0.14, 0.15, 0.015, paintMat('#222'), 0.12, 1.72, 0.05, 14, g);
  wcyl(0.08, 0.09, 0.1, paintMat('#222'), 0.12, 1.77, 0.05, 14, g);
  wcyl(0.23, 0.17, 0.82, paintMat('#33405a', { rough: 0.9 }), -0.1, 1.2, -0.05, 12, g);
  return g;
});
def('armchair', 'floor', (c) => {
  const g = mk([0.9, 0.85], 0.95);
  const leather = c.lib.get('leather');
  const wood = c.lib.get('darkWood');
  wbox(0.8, 0.22, 0.75, leather, 0, 0.3, 0.02, g);
  wbox(0.8, 0.5, 0.2, leather, 0, 0.62, -0.32, g).rotation.x = -0.12;
  for (const s of [-1, 1]) wbox(0.17, 0.35, 0.74, leather, s * 0.43, 0.43, 0, g);
  for (const [x, z] of [[-0.35, -0.3], [0.35, -0.3], [-0.35, 0.3], [0.35, 0.3]]) wcyl(0.035, 0.025, 0.17, wood, x, 0.085, z, 8, g);
  wbox(0.74, 0.1, 0.62, leather, 0, 0.46, 0.08, g);
  return g;
});
def('sofa', 'floor', (c) => {
  const g = mk([1.9, 0.9], 0.9);
  const f = c.lib.get('leather', { tint: '#2d5a7a' });
  wbox(1.9, 0.3, 0.8, f, 0, 0.3, 0, g);
  wbox(1.9, 0.5, 0.22, f, 0, 0.65, -0.32, g);
  for (const s of [-1, 1]) wbox(0.2, 0.42, 0.8, f, s * 0.85, 0.45, 0, g);
  for (const s of [-0.45, 0.45]) wbox(0.8, 0.14, 0.62, f, s, 0.5, 0.06, g);
  return g;
});

// ---- tables and desks (mid floor)
def('table', 'floor', (c) => {
  const w = range(c.r, 1.2, 1.6), d = range(c.r, 0.7, 0.9), h = 0.78;
  const g = mk([w, d], h, [{ x: 0, y: h + 0.045, z: 0, w: w * 0.85, d: d * 0.8 }]);
  const wood = c.lib.get('mahogany');
  wbox(w, 0.05, d, wood, 0, h - 0.025, 0, g);
  wbox(w - 0.1, 0.08, d - 0.1, c.lib.get('darkWood'), 0, h - 0.09, 0, g);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) wbox(0.07, h - 0.05, 0.07, wood, (x * (w - 0.12)) / 2, (h - 0.05) / 2, (z * (d - 0.12)) / 2, g);
  return g;
});
def('tableRound', 'floor', (c) => {
  const r = range(c.r, 0.45, 0.62), h = 0.74;
  const g = mk([r * 2, r * 2], h, [{ x: 0, y: h + 0.03, z: 0, w: r * 1.3, d: r * 1.3 }]);
  const wood = c.lib.get('darkWood');
  wcyl(r, r, 0.04, wood, 0, h - 0.02, 0, 28, g);
  wcyl(0.05, 0.07, h - 0.04, wood, 0, (h - 0.04) / 2 + 0.02, 0, 12, g);
  wcyl(0.28, 0.3, 0.04, wood, 0, 0.02, 0, 20, g);
  return g;
});
def('chair', 'floor', (c) => chairWood(c));
def('stool', 'floor', (c) => {
  const g = mk([0.36, 0.36], 0.5);
  const wood = c.lib.get('pine');
  wcyl(0.17, 0.17, 0.045, wood, 0, 0.48, 0, 14, g);
  for (const a of [0.4, 2.5, 4.6]) wcyl(0.02, 0.02, 0.46, wood, Math.cos(a) * 0.12, 0.23, Math.sin(a) * 0.12, 6, g).rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12);
  return g;
});
def('rug', 'floor', (c) => {
  const s = range(c.r, 1.8, 2.6);
  const g = mk([s, s * 0.7], 0.02);
  const m = c.lib.get('rug');
  const rg = part(new THREE.PlaneGeometry(s, s * 0.7), m, 0, 0.012, 0, g, { cast: false });
  rg.rotation.x = -Math.PI / 2;
  // part() projected UVs in world units; for the rug we want 0..1 over the plane
  const uv = (rg.geometry as THREE.BufferGeometry).attributes.uv;
  const p = (rg.geometry as THREE.BufferGeometry).attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / s + 0.5, p.getY(i) / (s * 0.7) + 0.5);
  g.userData.fp = { w: 0.01, d: 0.01 };
  return g;
});
def('officeDesk', 'floor', (c) => {
  const w = 1.5, d = 0.75, h = 0.74;
  const g = mk([w, d], h);
  const top = c.lib.get('pine', { tint: '#e0b78a' });
  const gray = paintMat('#aab4c2', { metal: 0.3, rough: 0.5 });
  wbox(w, 0.04, d, top, 0, h - 0.02, 0, g);
  for (const s of [-1, 1]) wbox(0.04, h - 0.04, d - 0.06, gray, s * (w / 2 - 0.03), (h - 0.04) / 2, 0, g);
  wbox(w - 0.1, h * 0.5, 0.025, gray, 0, h * 0.7, -d / 2 + 0.03, g);
  // drawer pedestal
  wbox(0.42, h - 0.04, d - 0.08, gray, w / 2 - 0.25, (h - 0.04) / 2, 0, g);
  for (let i = 0; i < 3; i++) wbox(0.34, 0.15, 0.012, paintMat('#c2cad6', { metal: 0.3 }), w / 2 - 0.25, 0.14 + i * 0.2, d / 2 - 0.035, g);
  // monitor, keyboard, mouse, phone, papers
  const scr = canvasTex(256, 160, (q, W, H) => {
    const gr = q.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#5da8ff');
    gr.addColorStop(1, '#1f4fd8');
    q.fillStyle = gr;
    q.fillRect(0, 0, W, H);
    q.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 6; i++) q.fillRect(16, 16 + i * 22, 60 + ((i * 53) % 120), 9);
    q.fillStyle = '#f2f6ff';
    q.fillRect(150, 20, 90, 70);
  });
  const mon = new THREE.Group();
  wbox(0.55, 0.34, 0.035, paintMat('#222831', { rough: 0.4 }), 0, 0.3, 0, mon);
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), new THREE.MeshStandardMaterial({ map: scr, emissive: new THREE.Color('#ffffff'), emissiveMap: scr, emissiveIntensity: 0.8 }));
  sc.position.set(0, 0.3, 0.019);
  mon.add(sc);
  wcyl(0.025, 0.025, 0.12, paintMat('#222831'), 0, 0.1, -0.02, 8, mon);
  wbox(0.2, 0.015, 0.16, paintMat('#222831'), 0, 0.01, -0.02, mon);
  mon.position.set(-0.1, h, -0.18);
  mon.rotation.y = 0.12;
  g.add(mon);
  wbox(0.4, 0.02, 0.14, paintMat('#e4e8ee', { rough: 0.5 }), -0.1, h + 0.012, 0.12, g);
  wbox(0.055, 0.02, 0.09, paintMat('#e4e8ee'), 0.22, h + 0.012, 0.12, g);
  const ph = wbox(0.14, 0.05, 0.2, paintMat('#33363f'), -0.55, h + 0.03, -0.12, g);
  ph.rotation.y = 0.3;
  const ps = paperStack(c, 4);
  ps.position.set(0.5, h, -0.1);
  g.add(ps);
  const mg = mug(c);
  mg.position.set(0.25, h, 0.2);
  g.add(mg);
  g.userData.surfaces = [];
  return g;
});
def('desk', 'floor', (c) => {
  const w = 1.5, d = 0.8, h = 0.78;
  const g = mk([w, d], h, [{ x: 0, y: h + 0.1, z: 0, w: w * 0.8, d: d * 0.5 }]);
  const wood = c.lib.get('mahogany');
  const dark = c.lib.get('darkWood');
  const brass = c.lib.get('brass');
  wbox(w, 0.06, d, wood, 0, h - 0.03, 0, g);
  wbox(w - 0.35, 0.012, d - 0.25, paintMat('#2b4a3a', { rough: 0.7 }), 0, h + 0.003, 0, g);
  for (const s of [-1, 1]) {
    wbox(0.46, h - 0.06, d - 0.06, dark, s * (w / 2 - 0.26), (h - 0.06) / 2, 0, g);
    for (let i = 0; i < 3; i++) {
      wbox(0.38, 0.16, 0.02, wood, s * (w / 2 - 0.26), 0.14 + i * 0.22, d / 2 - 0.03, g);
      wsph(0.02, brass, s * (w / 2 - 0.26), 0.14 + i * 0.22, d / 2 - 0.01, g, {}, 6, 5);
    }
  }
  wbox(w - 0.98, 0.16, d - 0.1, dark, 0, h - 0.14, 0, g);
  return g;
});
def('bench', 'floor', (c) => {
  const g = mk([1.4, 0.4], 0.46, [{ x: 0, y: 0.5, z: 0, w: 1.2, d: 0.3 }]);
  const wood = c.lib.get('pine');
  wbox(1.4, 0.05, 0.4, wood, 0, 0.44, 0, g);
  for (const s of [-1, 1]) wbox(0.06, 0.42, 0.36, wood, s * 0.6, 0.21, 0, g);
  return g;
});
def('watercooler', 'floor', (c) => {
  const g = mk([0.4, 0.4], 1.5);
  wbox(0.34, 0.95, 0.34, paintMat('#e8edf3', { rough: 0.4 }), 0, 0.48, 0, g);
  wbox(0.2, 0.06, 0.04, paintMat('#2f74d6'), -0.06, 0.78, 0.18, g);
  wbox(0.2, 0.06, 0.04, paintMat('#d63a3a'), 0.08, 0.78, 0.18, g);
  wcyl(0.14, 0.14, 0.4, new THREE.MeshStandardMaterial({ color: '#6fc3ff', transparent: true, opacity: 0.6, roughness: 0.1 }), 0, 1.18, 0, 16, g, { cast: false });
  wcyl(0.05, 0.14, 0.08, paintMat('#6fc3ff'), 0, 1.42, 0, 12, g);
  return g;
});
def('copier', 'floor', (c) => {
  const g = mk([0.9, 0.7], 1.0, [{ x: 0, y: 1.03, z: 0, w: 0.6, d: 0.5 }]);
  wbox(0.9, 0.82, 0.7, paintMat('#d7dce3', { rough: 0.5 }), 0, 0.41, 0, g);
  wbox(0.9, 0.12, 0.7, paintMat('#39404c'), 0, 0.88, 0, g);
  wbox(0.82, 0.03, 0.62, paintMat('#9fd4ff', { rough: 0.1 }), 0, 0.955, 0, g);
  wbox(0.25, 0.08, 0.02, paintMat('#2a2f3a'), 0.25, 0.75, 0.36, g);
  wbox(0.1, 0.05, 0.015, emissive('#7dffb2', 2, '#164'), 0.3, 0.76, 0.37, g, { cast: false });
  return g;
});
def('cubicle', 'floor', (c) => {
  const w = 1.7, d = 1.6;
  const g = mk([w, d], 1.5);
  const fab = paintMat(pick(c.r, ['#6f8bc9', '#8aa8d8', '#7d94b8']), { rough: 1 });
  const trim = paintMat('#2d3340', { metal: 0.3 });
  wbox(w, 1.5, 0.06, fab, 0, 0.75, -d / 2, g);
  wbox(0.06, 1.5, d, fab, -w / 2, 0.75, 0, g);
  wbox(w + 0.04, 0.04, 0.09, trim, 0, 1.5, -d / 2, g);
  wbox(0.09, 0.04, d + 0.04, trim, -w / 2, 1.5, 0, g);
  const dk = ITEMS.officeDesk.build(c);
  dk.position.set(0, 0, -0.35);
  g.add(dk);
  const ch = officeChair(c);
  ch.position.set(0.1, 0, 0.35);
  ch.rotation.y = Math.PI + (c.r() - 0.5) * 0.8;
  g.add(ch);
  const pin = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshStandardMaterial({ map: canvasTex(128, 96, (q) => { q.fillStyle = '#d9b27a'; q.fillRect(0, 0, 128, 96); for (let i = 0; i < 5; i++) { q.fillStyle = ['#fff', '#ffe58a', '#ffb6b6', '#bde0ff', '#d6ffbb'][i]; q.fillRect(8 + (i % 3) * 40, 8 + Math.floor(i / 3) * 44, 32, 34); } }) }));
  pin.position.set(-0.4, 1.1, -d / 2 + 0.035);
  g.add(pin);
  return g;
});
def('officeChair', 'floor', (c) => officeChair(c, pick(c.r, ['#2e63d6', '#d6422e', '#2e9e63', '#e0a526'])));

// ---- small floor clutter
def('boxCard', 'floor', (c) => {
  const s = range(c.r, 0.28, 0.5);
  const g = mk([s, s * 0.8], s * 0.8, [{ x: 0, y: s * 0.8, z: 0, w: s * 0.8, d: s * 0.6 }]);
  const m = paintMat(pick(c.r, ['#c9a06a', '#b98a52', '#d4b078']), { rough: 0.95 });
  wbox(s, s * 0.8, s * 0.8, m, 0, s * 0.4, 0, g);
  wbox(s * 1.01, 0.012, 0.07, paintMat('#e8d9b0'), 0, s * 0.8 + 0.003, 0, g).rotation.y = 0;
  wbox(0.14, 0.09, 0.005, paintMat('#f4efe2'), 0.05, s * 0.45, s * 0.4 + 0.004, g, { cast: false });
  return g;
});
def('bucket', 'floor', (c) => {
  const g = mk([0.32, 0.32], 0.34);
  wcyl(0.16, 0.12, 0.3, paintMat(pick(c.r, ['#8a9099', '#c7383a', '#d8a22e']), { metal: 0.4, rough: 0.5 }), 0, 0.15, 0, 16, g);
  wtor(0.16, 0.01, paintMat('#444'), 0, 0.3, 0, g, {}, 18).rotation.x = Math.PI / 2;
  return g;
});
def('ropeCoil', 'floor', (c) => {
  const g = mk([0.6, 0.6], 0.16);
  const m = paintMat('#c9a25e', { rough: 1 });
  for (let i = 0; i < 4; i++) wtor(0.16 + i * 0.045, 0.026, m, 0, 0.03 + (i % 2) * 0.0, 0, g, {}, 24).rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++) wtor(0.2 + i * 0.04, 0.026, m, 0, 0.075, 0, g, {}, 24).rotation.x = Math.PI / 2;
  void c;
  return g;
});
def('sack', 'floor', (c) => {
  const g = mk([0.42, 0.34], 0.5);
  const m = paintMat('#c7ab78', { rough: 1 });
  wlathe([[0, 0], [0.2, 0.01], [0.23, 0.15], [0.17, 0.32], [0.08, 0.44], [0.1, 0.5], [0.03, 0.52], [0, 0.5]], m, 0, 0, 0, g, {}, 12);
  void c;
  return g;
});
def('wasteBin', 'floor', (c) => {
  const g = mk([0.3, 0.3], 0.38);
  wcyl(0.15, 0.12, 0.36, paintMat('#6c7480', { metal: 0.4, rough: 0.5 }), 0, 0.18, 0, 14, g);
  wbox(0.1, 0.1, 0.002, paintMat('#fff'), 0, 0.2, 0.14, g, { cast: false });
  void c;
  return g;
});
def('toolbox', 'surface', (c) => {
  const g = mk([0.38, 0.18], 0.17);
  wbox(0.38, 0.12, 0.18, paintMat('#c13a2f', { rough: 0.5, metal: 0.2 }), 0, 0.06, 0, g);
  wbox(0.34, 0.03, 0.04, paintMat('#222'), 0, 0.15, 0, g);
  void c;
  return g;
});
def('bootsPair', 'floor', (c) => {
  const g = mk([0.3, 0.3], 0.25);
  for (const s of [-1, 1]) {
    wbox(0.1, 0.2, 0.1, paintMat('#3a2a1c', { rough: 0.7 }), s * 0.07, 0.1, 0, g);
    wbox(0.1, 0.07, 0.17, paintMat('#3a2a1c', { rough: 0.7 }), s * 0.07, 0.035, 0.07, g);
  }
  void c;
  return g;
});

// ---- surface clutter
def('bookStack', 'surface', (c) => {
  const g = mk([0.3, 0.24], 0.2);
  let y = 0;
  for (let i = 0; i < 4; i++) {
    const h = range(c.r, 0.035, 0.06);
    const b = wbox(range(c.r, 0.2, 0.26), h, range(c.r, 0.15, 0.2), paintMat(pick(c.r, BOOKS), { rough: 0.7 }), (c.r() - 0.5) * 0.02, y + h / 2, 0, g);
    b.rotation.y = (c.r() - 0.5) * 0.4;
    y += h;
  }
  return g;
});
def('mug', 'surface', (c) => mug(c));
def('papers', 'surface', (c) => paperStack(c, 3 + Math.floor(c.r() * 5)));
def('inkwell', 'surface', (c) => {
  const g = mk([0.14, 0.1], 0.2);
  wcyl(0.04, 0.045, 0.05, new THREE.MeshStandardMaterial({ color: '#233', roughness: 0.1, metalness: 0.2 }), 0, 0.025, 0, 14, g);
  const q = wcyl(0.004, 0.0015, 0.24, paintMat('#f1ead8'), 0.04, 0.16, 0, 6, g);
  q.rotation.z = -0.35;
  void c;
  return g;
});
def('globe', 'surface', (c) => {
  const g = mk([0.3, 0.3], 0.4);
  const brass = c.lib.get('brass');
  wcyl(0.1, 0.12, 0.03, brass, 0, 0.015, 0, 18, g);
  wcyl(0.012, 0.012, 0.1, brass, 0, 0.08, 0, 8, g);
  const tx = canvasTex(256, 128, (q, W, H) => {
    q.fillStyle = '#3f86c9';
    q.fillRect(0, 0, W, H);
    q.fillStyle = '#6bb36a';
    for (let i = 0; i < 9; i++) {
      q.beginPath();
      q.ellipse(c.r() * W, 20 + c.r() * (H - 40), 14 + c.r() * 28, 9 + c.r() * 16, c.r() * 3, 0, 6.28);
      q.fill();
    }
  });
  const gl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.4 }));
  gl.position.y = 0.27;
  gl.rotation.z = 0.4;
  gl.castShadow = true;
  g.add(gl);
  const ring = wtor(0.18, 0.008, brass, 0, 0.27, 0, g, {}, 28);
  ring.rotation.z = 0.4;
  return g;
});
def('bottle', 'surface', (c) => {
  const g = mk([0.1, 0.1], 0.3);
  const col = pick(c.r, ['#2f8a4a', '#8a4a1c', '#2f6fa0']);
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.9 });
  wlathe([[0, 0], [0.04, 0], [0.045, 0.02], [0.045, 0.14], [0.02, 0.2], [0.018, 0.26], [0.022, 0.27], [0, 0.27]], m, 0, 0, 0, g, {}, 12);
  return g;
});
def('plantSmall', 'surface', (c) => plant(c, 0.3, pick(c.r, ['#e0a526', '#d6422e', '#e9eef4']), '#3aa855', 7));
def('candle', 'surface', (c) => {
  const g = mk([0.06, 0.06], 0.18);
  wcyl(0.022, 0.025, 0.12, paintMat('#f4ead2', { rough: 0.9 }), 0, 0.06, 0, 8, g);
  wsph(0.013, emissive('#ffb347', 3, '#ffe0a0'), 0, 0.14, 0, g, { cast: false }, 6, 5);
  glow('#ffb347', 0.3, 0.7, 0, 0.14, 0, g);
  void c;
  return g;
});
def('photo', 'surface', (c) => {
  const g = mk([0.14, 0.05], 0.18);
  const f = wbox(0.14, 0.18, 0.015, c.lib.get('brass'), 0, 0.09, 0, g);
  f.rotation.x = -0.18;
  const p = picturePlane(0.1, 0.14, (q, W, H) => paintScene(q, W, H, 1, c.r), 128);
  p.position.set(0, 0.09, 0.012);
  p.rotation.x = -0.18;
  g.add(p);
  return g;
});
def('binoculars', 'surface', (c) => {
  const g = mk([0.18, 0.18], 0.1);
  const m = paintMat('#1d1f26', { rough: 0.5, metal: 0.3 });
  for (const s of [-1, 1]) {
    const t = wcyl(0.035, 0.03, 0.17, m, s * 0.04, 0.05, 0, 12, g);
    t.rotation.x = Math.PI / 2;
    wcyl(0.04, 0.04, 0.02, c.lib.get('brass'), s * 0.04, 0.05, 0.09, 12, g).rotation.x = Math.PI / 2;
  }
  wbox(0.05, 0.03, 0.06, m, 0, 0.05, 0, g);
  return g;
});
def('telephone', 'surface', (c) => {
  const g = mk([0.16, 0.2], 0.2);
  const b = paintMat('#1b1b1f', { rough: 0.3 });
  wbox(0.15, 0.06, 0.18, b, 0, 0.03, 0, g);
  wcyl(0.012, 0.012, 0.18, b, 0, 0.1, 0, 8, g);
  wcyl(0.03, 0.03, 0.14, c.lib.get('brass'), 0, 0.2, 0, 10, g).rotation.z = Math.PI / 2;
  return g;
});
def('teapot', 'surface', (c) => {
  const g = mk([0.22, 0.14], 0.16);
  const m = paintMat(pick(c.r, ['#e9eef4', '#d6422e', '#2e6fb7']), { rough: 0.25 });
  wsph(0.07, m, 0, 0.075, 0, g, {}, 14, 10);
  wsph(0.02, m, 0, 0.15, 0, g, {}, 8, 6);
  wcyl(0.008, 0.016, 0.09, m, 0.095, 0.1, 0, 8, g).rotation.z = -0.9;
  wtor(0.04, 0.008, m, -0.085, 0.08, 0, g, {}, 10);
  return g;
});

// ---- wall dressing
def('picture', 'wall', (c) => {
  const w = range(c.r, 0.5, 0.95), h = w * range(c.r, 0.7, 1.15);
  const g = mkWall(w + 0.12, h + 0.12);
  const gold = c.lib.get('gold');
  const kind = Math.floor(c.r() * 4);
  const rr = c.r;
  const p = picturePlane(w, h, (q, W, H) => paintScene(q, W, H, kind, rr), 384);
  p.position.set(0, (h + 0.12) / 2, 0.045);
  g.add(p);
  const f = 0.06;
  wbox(w + 2 * f, f, 0.06, gold, 0, f / 2, 0.03, g);
  wbox(w + 2 * f, f, 0.06, gold, 0, h + f * 1.5, 0.03, g);
  wbox(f, h + 2 * f, 0.06, gold, -w / 2 - f / 2, (h + 2 * f) / 2, 0.03, g);
  wbox(f, h + 2 * f, 0.06, gold, w / 2 + f / 2, (h + 2 * f) / 2, 0.03, g);
  wbox(w + 0.02, h + 0.02, 0.025, paintMat('#201810'), 0, (h + 2 * f) / 2, 0.015, g);
  return g;
});
def('clock', 'wall', (c) => {
  const R = 0.26;
  const g = mkWall(R * 2 + 0.1, R * 2 + 0.1, 1.9, 2.4);
  const bezel = paintMat('#d6392b', { rough: 0.3 });
  const face = canvasTex(256, 256, (q, W) => {
    q.fillStyle = '#fbfaf2';
    q.fillRect(0, 0, W, W);
    q.fillStyle = '#1b1b1b';
    q.textAlign = 'center';
    q.font = '800 30px Inter, sans-serif';
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * 6.283 - 1.5708;
      q.fillText(String(i), W / 2 + Math.cos(a) * 92, W / 2 + Math.sin(a) * 92 + 10);
    }
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * 6.283;
      q.lineWidth = i % 5 ? 2 : 5;
      q.beginPath();
      q.moveTo(W / 2 + Math.cos(a) * 116, W / 2 + Math.sin(a) * 116);
      q.lineTo(W / 2 + Math.cos(a) * 124, W / 2 + Math.sin(a) * 124);
      q.stroke();
    }
  });
  const fm = new THREE.Mesh(new THREE.CircleGeometry(R, 32), new THREE.MeshStandardMaterial({ map: face, roughness: 0.5 }));
  fm.position.set(0, R + 0.05, 0.05);
  g.add(fm);
  const rim = wtor(R, 0.03, bezel, 0, R + 0.05, 0.045, g, {}, 36);
  void rim;
  const hands = new THREE.Group();
  hands.position.set(0, R + 0.05, 0.06);
  hands.userData.keep = true;
  g.add(hands);
  const dark = paintMat('#151515');
  const hh = wbox(0.022, R * 0.5, 0.008, dark, 0, R * 0.25, 0, new THREE.Group());
  const mh = wbox(0.016, R * 0.78, 0.008, dark, 0, R * 0.39, 0.006, new THREE.Group());
  const sh = wbox(0.006, R * 0.88, 0.006, paintMat('#d6392b'), 0, R * 0.38, 0.012, new THREE.Group());
  const hp = new THREE.Group(), mp = new THREE.Group(), sp = new THREE.Group();
  hp.add(hh);
  mp.add(mh);
  sp.add(sh);
  hands.add(hp, mp, sp);
  for (const m of [hh, mh, sh]) m.userData.keep = true;
  const t0 = c.r() * 12 * 3600;
  c.animate((t) => {
    const s = t0 + t;
    sp.rotation.z = -Math.floor(s) * (Math.PI / 30);
    mp.rotation.z = -(s / 60) * (Math.PI / 30);
    hp.rotation.z = -(s / 3600) * (Math.PI / 6);
  });
  return g;
});
def('noticeBoard', 'wall', (c) => {
  const w = 1.0, h = 0.7;
  const g = mkWall(w + 0.1, h + 0.1, 1.2, 1.7);
  const cork = paintMat('#c99a5e', { rough: 1 });
  wbox(w, h, 0.03, cork, 0, h / 2 + 0.05, 0.015, g);
  const fr = c.lib.get('darkWood');
  wbox(w + 0.1, 0.05, 0.05, fr, 0, 0.025, 0.025, g);
  wbox(w + 0.1, 0.05, 0.05, fr, 0, h + 0.075, 0.025, g);
  wbox(0.05, h + 0.1, 0.05, fr, -w / 2 - 0.025, h / 2 + 0.05, 0.025, g);
  wbox(0.05, h + 0.1, 0.05, fr, w / 2 + 0.025, h / 2 + 0.05, 0.025, g);
  const cols = ['#ffffff', '#fff1a8', '#ffc9c9', '#cfe6ff', '#d6f5c4'];
  for (let i = 0; i < 6; i++) {
    const pw = range(c.r, 0.14, 0.24), ph = pw * range(c.r, 1.0, 1.3);
    const x = range(c.r, -w / 2 + pw, w / 2 - pw), y = range(c.r, 0.05 + ph / 2 + 0.05, h - ph / 2);
    const p = picturePlane(pw, ph, (q, W, H) => {
      q.fillStyle = pick(c.r, cols);
      q.fillRect(0, 0, W, H);
      q.fillStyle = '#1d2230';
      q.font = '700 16px Inter, sans-serif';
      for (let l = 0; l < 7; l++) q.fillRect(10, 20 + l * 17, W * (0.4 + c.r() * 0.5) - 20, 6);
      q.fillStyle = '#d6422e';
      q.fillRect(10, 8, W * 0.4, 8);
    }, 96);
    p.position.set(x, y + 0.05, 0.034);
    p.rotation.z = (c.r() - 0.5) * 0.2;
    g.add(p);
    wsph(0.012, paintMat(pick(c.r, ['#d6422e', '#2e63d6', '#f0c030'])), x, y + 0.05 + ph / 2 - 0.02, 0.04, g, {}, 6, 5);
  }
  return g;
});
def('chartFrame', 'wall', (c) => {
  const w = 1.2, h = 0.85;
  const g = mkWall(w + 0.12, h + 0.12, 1.0, 1.7);
  const ch = c.lib.get('chart');
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), ch.material);
  p.position.set(0, (h + 0.12) / 2, 0.03);
  g.add(p);
  const wd = c.lib.get('darkWood');
  const f = 0.06;
  wbox(w + 2 * f, f, 0.05, wd, 0, f / 2, 0.025, g);
  wbox(w + 2 * f, f, 0.05, wd, 0, h + f * 1.5, 0.025, g);
  wbox(f, h + 2 * f, 0.05, wd, -w / 2 - f / 2, (h + 2 * f) / 2, 0.025, g);
  wbox(f, h + 2 * f, 0.05, wd, w / 2 + f / 2, (h + 2 * f) / 2, 0.025, g);
  return g;
});
def('shelfWall', 'wall', (c) => {
  const w = range(c.r, 0.8, 1.2);
  const g = mkWall(w, 0.35, 1.2, 1.9);
  const wood = c.lib.get('darkWood');
  wbox(w, 0.035, 0.22, wood, 0, 0.02, 0.11, g);
  for (const s of [-1, 1]) wbox(0.03, 0.12, 0.18, wood, s * (w / 2 - 0.1), -0.04, 0.09, g);
  const n = 3 + Math.floor(c.r() * 3);
  for (let i = 0; i < n; i++) {
    const kind = Math.floor(c.r() * 3);
    const x = range(c.r, -w / 2 + 0.1, w / 2 - 0.1);
    if (kind === 0) {
      const b = ITEMS.bookStack.build(c);
      b.position.set(x, 0.04, 0.11);
      g.add(b);
    } else if (kind === 1) {
      const m = ITEMS.mug.build(c);
      m.position.set(x, 0.04, 0.11);
      g.add(m);
    } else {
      const b = ITEMS.bottle.build(c);
      b.position.set(x, 0.04, 0.11);
      g.add(b);
    }
  }
  return g;
});
def('lifeRing', 'wall', (c) => {
  const R = 0.3;
  const g = mkWall(R * 2, R * 2, 1.0, 1.7);
  const tor = wtor(R - 0.06, 0.06, paintMat('#fafafa', { rough: 0.6 }), 0, R, 0.08, g, {}, 28);
  void tor;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.283 + 0.785;
    const seg = wbox(0.12, 0.125, 0.13, paintMat('#d9392b', { rough: 0.6 }), Math.cos(a) * (R - 0.06), R + Math.sin(a) * (R - 0.06), 0.08, g);
    seg.rotation.z = a + Math.PI / 2;
  }
  wtor(R - 0.06, 0.014, paintMat('#cfa95a', { rough: 1 }), 0, R, 0.08, g, {}, 28).scale.set(1.12, 1.12, 1);
  void c;
  return g;
});
def('barometer', 'wall', (c) => {
  const R = 0.2;
  const g = mkWall(0.4, 0.8, 1.2, 1.7);
  const brass = c.lib.get('brass');
  const wood = c.lib.get('darkWood');
  wbox(0.2, 0.7, 0.04, wood, 0, 0.4, 0.02, g);
  const fm = new THREE.Mesh(new THREE.CircleGeometry(R * 0.85, 28), new THREE.MeshStandardMaterial({ map: gaugeFace('STORMY', 30, 0.8), roughness: 0.4 }));
  fm.position.set(0, 0.55, 0.052);
  g.add(fm);
  wtor(R * 0.85, 0.022, brass, 0, 0.55, 0.05, g, {}, 28);
  const nd = wbox(0.012, R * 0.7, 0.006, paintMat('#c0261a'), 0, 0.55, 0.06, g);
  nd.geometry.translate(0, R * 0.25, 0);
  nd.rotation.z = -0.4;
  wcyl(0.02, 0.02, 0.2, new THREE.MeshStandardMaterial({ color: '#b9d8e8', transparent: true, opacity: 0.6 }), 0, 0.2, 0.05, 8, g, { cast: false });
  return g;
});
def('flagsRow', 'wall', (c) => {
  const n = 7;
  const g = mkWall(n * 0.3 + 0.2, 0.5, 2.0, 2.4);
  const cols = [['#d6392b', '#f4f4f4'], ['#1f4fb5', '#f4d03a'], ['#f4f4f4', '#1f4fb5'], ['#111', '#f4f4f4'], ['#2f9e5b', '#f4f4f4'], ['#f4d03a', '#d6392b']];
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(V((t - 0.5) * n * 0.3, 0.5 - Math.sin(t * Math.PI) * 0.08 - 0.0, 0.04));
  }
  wtube(pts, 0.012, paintMat('#c9a25e'), g, { radial: 6 }); // 12 mm wire is sub-pixel at room distance: the un-antialiased normal buffer broke it into dotted ink dashes
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = (t - 0.5) * n * 0.3;
    const y = 0.5 - Math.sin(t * Math.PI) * 0.08;
    const [a, b] = cols[i % cols.length];
    const p = picturePlane(0.24, 0.3, (q, W, H) => {
      q.fillStyle = a;
      q.fillRect(0, 0, W, H);
      q.fillStyle = b;
      const k = (i * 5 + 1) % 4;
      if (k === 0) { q.fillRect(0, 0, W / 2, H / 2); q.fillRect(W / 2, H / 2, W / 2, H / 2); }
      else if (k === 1) { q.beginPath(); q.arc(W / 2, H / 2, W * 0.28, 0, 6.28); q.fill(); }
      else if (k === 2) { q.fillRect(0, H * 0.35, W, H * 0.3); }
      else { q.beginPath(); q.moveTo(0, 0); q.lineTo(W, H); q.lineTo(0, H); q.fill(); }
    }, 96);
    p.position.set(x, y - 0.16, 0.045);
    p.rotation.z = (c.r() - 0.5) * 0.15;
    g.add(p);
  }
  return g;
});
def('fireAlarm', 'wall', (c) => {
  const g = mkWall(0.14, 0.18, 1.2, 1.4);
  wbox(0.12, 0.17, 0.045, paintMat('#d9231a', { rough: 0.4 }), 0, 0.09, 0.022, g);
  wbox(0.08, 0.04, 0.012, paintMat('#fafafa'), 0, 0.12, 0.05, g);
  wbox(0.03, 0.045, 0.012, paintMat('#f5f5f5'), 0, 0.06, 0.052, g);
  void c;
  return g;
});
def('calendar', 'wall', (c) => {
  const g = mkWall(0.3, 0.4, 1.3, 1.8);
  const p = picturePlane(0.28, 0.38, (q, W, H) => {
    q.fillStyle = '#fbfaf5';
    q.fillRect(0, 0, W, H);
    q.fillStyle = '#d6422e';
    q.fillRect(0, 0, W, H * 0.22);
    q.fillStyle = '#fff';
    q.font = fontPx(H * 0.12);
    q.textAlign = 'center';
    q.fillText('NOV', W / 2, H * 0.17);
    q.fillStyle = '#222';
    for (let i = 0; i < 35; i++) q.fillRect(10 + (i % 7) * ((W - 20) / 7), H * 0.3 + Math.floor(i / 7) * H * 0.13, 16, 10);
    q.fillStyle = '#d6422e';
    q.fillRect(10 + 4 * ((W - 20) / 7) - 4, H * 0.3 + 2 * H * 0.13 - 4, 26, 20);
  }, 128);
  p.position.set(0, 0.2, 0.02);
  g.add(p);
  void c;
  return g;
});
def('ventGrille', 'wall', (c) => {
  const g = mkWall(0.6, 0.35, 2.0, 2.3);
  const m = paintMat('#c9d0da', { metal: 0.3, rough: 0.5 });
  wbox(0.6, 0.35, 0.03, m, 0, 0.18, 0.015, g);
  for (let i = 0; i < 7; i++) wbox(0.52, 0.02, 0.03, paintMat('#7c8594'), 0, 0.05 + i * 0.045, 0.035, g).rotation.x = 0.5;
  void c;
  return g;
});
def('whiteboard', 'wall', (c) => {
  const g = mkWall(1.4, 0.95, 1.0, 1.4);
  const p = picturePlane(1.3, 0.85, (q, W, H) => {
    q.fillStyle = '#f7f9fb';
    q.fillRect(0, 0, W, H);
    q.strokeStyle = '#2e63d6';
    q.lineWidth = 6;
    q.beginPath();
    q.moveTo(40, H * 0.7);
    for (let i = 1; i < 6; i++) q.lineTo(40 + i * (W - 80) / 5, H * (0.7 - i * 0.1 + (i % 2) * 0.08));
    q.stroke();
    q.strokeStyle = '#d6422e';
    q.lineWidth = 5;
    q.strokeRect(40, 40, 150, 90);
    q.fillStyle = '#222';
    for (let l = 0; l < 4; l++) q.fillRect(220, 52 + l * 22, 120 + c.r() * 100, 7);
  }, 256);
  p.position.set(0, 0.475, 0.03);
  g.add(p);
  const fr = paintMat('#b8c0cc', { metal: 0.4 });
  wbox(1.36, 0.04, 0.04, fr, 0, 0.02, 0.02, g);
  wbox(1.36, 0.04, 0.04, fr, 0, 0.93, 0.02, g);
  wbox(0.04, 0.9, 0.04, fr, -0.66, 0.475, 0.02, g);
  wbox(0.04, 0.9, 0.04, fr, 0.66, 0.475, 0.02, g);
  return g;
});

// ---- ceiling runs
def('pipeRun', 'ceiling', (c) => {
  const g = new THREE.Group();
  const len = range(c.r, 2.5, 5);
  const r = range(c.r, 0.045, 0.09);
  const m = c.lib.get('metal', { tint: pick(c.r, ['#8a9099', '#7a8f7a', '#a07a5a']) });
  const p = wcyl(r, r, len, m, 0, -0.3, 0, 12, g);
  p.rotation.z = Math.PI / 2;
  for (let i = 0; i < 4; i++) wcyl(r * 1.3, r * 1.3, 0.04, paintMat('#444a54', { metal: 0.5 }), -len / 2 + (i + 0.5) * (len / 4), -0.3, 0, 12, g).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) wcyl(0.012, 0.012, 0.3, paintMat('#333'), s * (len * 0.35), -0.15, 0, 6, g);
  return g;
});

// ====================================================================== hero pieces
// ---- the bridge
def('shipWheel', 'floor', (c) => {
  const g = mk([1.0, 0.7], 1.7);
  const wood = c.lib.get('mahogany', { tint: '#7a3d1c' });
  const brass = c.lib.get('brass');
  // pedestal
  wbox(0.5, 0.9, 0.42, c.lib.get('darkWood'), 0, 0.45, 0, g);
  wbox(0.58, 0.07, 0.5, brass, 0, 0.93, 0, g);
  wbox(0.62, 0.08, 0.5, c.lib.get('darkWood'), 0, 0.04, 0, g);
  const wheel = new THREE.Group();
  wheel.userData.keep = true;
  wheel.position.set(0, 1.36, 0.0);
  g.add(wheel);
  const R = 0.5;
  const rim = wtor(R, 0.04, wood, 0, 0, 0, wheel, { keep: true }, 36);
  rim.userData.keep = true;
  wtor(R * 0.76, 0.02, brass, 0, 0, 0, wheel, { keep: true }, 28);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    const sp = wbox(0.04, R * 2.55, 0.04, wood, 0, 0, 0, wheel, { keep: true });
    sp.rotation.z = a;
    const h = wcyl(0.026, 0.034, 0.22, wood, Math.sin(a) * (R + 0.14), Math.cos(a) * (R + 0.14), 0, 10, wheel, { keep: true });
    h.rotation.z = -a;
    wsph(0.035, brass, Math.sin(a) * (R + 0.26), Math.cos(a) * (R + 0.26), 0, wheel, { keep: true }, 8, 6);
  }
  wcyl(0.1, 0.1, 0.1, brass, 0, 0, 0, 18, wheel, { keep: true }).rotation.x = Math.PI / 2;
  wsph(0.06, brass, 0, 0, 0.07, wheel, { keep: true });
  wcyl(0.05, 0.05, 0.3, brass, 0, 1.2, -0.0, 10, g).rotation.x = Math.PI / 2;
  g.userData.wheel = wheel;
  c.animate((t) => {
    wheel.rotation.z = 0.2 * Math.sin(t * 0.7);
  });
  return g;
});
def('telegraph', 'floor', (c) => {
  const g = mk([0.7, 0.5], 1.65);
  const brass = c.lib.get('brass');
  const gold = c.lib.get('gold');
  wcyl(0.18, 0.26, 0.2, brass, 0, 0.1, 0, 20, g);
  wcyl(0.09, 0.12, 0.95, brass, 0, 0.62, 0, 16, g);
  wtor(0.11, 0.025, gold, 0, 0.9, 0, g, {}, 16).rotation.x = Math.PI / 2;
  // the dial: a drum with a painted face
  const face = canvasTex(512, 512, (q, W) => {
    q.fillStyle = '#f3e7c4';
    q.beginPath();
    q.arc(W / 2, W / 2, W / 2, 0, 6.283);
    q.fill();
    const labels: [string, number, string][] = [['FULL', -128, '#c4311f'], ['HALF', -86, '#222'], ['SLOW', -44, '#222'], ['STOP', 0, '#222'], ['SLOW', 44, '#222'], ['HALF', 86, '#222'], ['FULL', 128, '#c4311f']];
    q.textAlign = 'center';
    for (const [t, a, col] of labels) {
      q.save();
      q.translate(W / 2, W / 2);
      q.rotate((a * Math.PI) / 180);
      q.fillStyle = col;
      q.font = '900 34px CapSans, Inter, sans-serif'; // 34 px: at 46 px the neighbouring words (HALF / SLOW) ran into one another
      q.fillText(t, 0, -W * 0.33);
      q.strokeStyle = '#222';
      q.lineWidth = 6;
      q.beginPath();
      q.moveTo(0, -W * 0.42);
      q.lineTo(0, -W * 0.47);
      q.stroke();
      q.restore();
    }
    q.fillStyle = '#7a1f16';
    q.font = '900 34px CapSans, Inter, sans-serif';
    q.fillText('AHEAD', W / 2, W * 0.3);
    q.fillText('ASTERN', W / 2, W * 0.78);
    q.strokeStyle = '#222';
    q.lineWidth = 8;
    q.beginPath();
    q.arc(W / 2, W / 2, W / 2 - 8, 0, 6.283);
    q.stroke();
  });
  const dial = new THREE.Group();
  dial.position.set(0, 1.28, 0);
  g.add(dial);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.14, 32), [brass.material, new THREE.MeshStandardMaterial({ map: face, roughness: 0.4 }), brass.material]);
  drum.rotation.x = Math.PI / 2;
  drum.castShadow = true;
  dial.add(drum);
  wtor(0.34, 0.03, gold, 0, 0, 0.0, dial, {}, 32);
  wtor(0.34, 0.03, gold, 0, 0, 0.0, dial, {}, 32).position.z = 0.075;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.33, 28), new THREE.MeshBasicMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.08, depthWrite: false }));
  glass.position.z = 0.1;
  glass.layers.set(1);
  // (no glass disc: the 8 % pane washed out whatever stood behind the dial, a ghost hand, and showed as an offset pale disc)
  void glass;
  const lever = new THREE.Group();
  lever.userData.keep = true;
  lever.position.set(0, 0, 0.09);
  dial.add(lever);
  const lb = wbox(0.035, 0.36, 0.03, gold, 0, 0.18, 0, lever, { keep: true });
  lb.userData.keep = true;
  wsph(0.045, gold, 0, 0.38, 0, lever, { keep: true }, 10, 8);
  wcyl(0.03, 0.03, 0.05, gold, 0, 0, 0, 12, lever, { keep: true }).rotation.x = Math.PI / 2;
  g.userData.lever = lever;
  c.animate((t) => {
    lever.rotation.z = -0.9 * Math.sin(t * 0.5 + 0.3) * (Math.sin(t * 0.17) > 0 ? 1 : 0.2);
  });
  return g;
});
def('binnacle', 'floor', (c) => {
  const g = mk([0.55, 0.55], 1.45);
  const wood = c.lib.get('mahogany', { tint: '#7a3d1c' });
  const brass = c.lib.get('brass');
  wcyl(0.2, 0.26, 0.95, wood, 0, 0.48, 0, 14, g);
  wcyl(0.28, 0.28, 0.06, brass, 0, 0.98, 0, 18, g);
  wcyl(0.22, 0.22, 0.1, brass, 0, 1.06, 0, 18, g);
  // the glass dome over a compass card
  const card = canvasTex(256, 256, (q, W) => {
    q.fillStyle = '#f6efd8';
    q.beginPath();
    q.arc(W / 2, W / 2, W / 2 - 2, 0, 6.283);
    q.fill();
    q.strokeStyle = '#222';
    q.lineWidth = 3;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * 6.283;
      q.beginPath();
      q.moveTo(W / 2 + Math.cos(a) * W * 0.4, W / 2 + Math.sin(a) * W * 0.4);
      q.lineTo(W / 2 + Math.cos(a) * W * (i % 4 ? 0.46 : 0.5), W / 2 + Math.sin(a) * W * (i % 4 ? 0.46 : 0.5));
      q.stroke();
    }
    q.fillStyle = '#c4311f';
    q.beginPath();
    q.moveTo(W / 2, W * 0.12);
    q.lineTo(W / 2 + 14, W / 2);
    q.lineTo(W / 2 - 14, W / 2);
    q.fill();
    q.fillStyle = '#223';
    q.beginPath();
    q.moveTo(W / 2, W * 0.88);
    q.lineTo(W / 2 + 14, W / 2);
    q.lineTo(W / 2 - 14, W / 2);
    q.fill();
  });
  const cd = new THREE.Mesh(new THREE.CircleGeometry(0.19, 28), new THREE.MeshStandardMaterial({ map: card, roughness: 0.5 }));
  cd.rotation.x = -Math.PI / 2;
  cd.position.y = 1.12;
  g.add(cd);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 10, 0, 6.283, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.16, depthWrite: false }));
  dome.position.y = 1.12;
  dome.layers.set(1);
  g.add(dome);
  for (const s of [-1, 1]) wsph(0.06, brass, s * 0.2, 1.0, 0, g, {}, 10, 8);
  // (the emissive lamp tube that stood half-buried in the barrel showed as a flat cream slab on its side: removed)
  return g;
});
def('chartTable', 'floor', (c) => {
  const w = 1.8, d = 1.1, h = 0.92;
  const g = mk([w, d], h, [{ x: 0.6, y: h + 0.1, z: 0.35, w: 0.5, d: 0.3 }]);
  const wood = c.lib.get('mahogany');
  const brass = c.lib.get('brass');
  wbox(w, 0.06, d, wood, 0, h - 0.03, 0, g);
  const ch = c.lib.get('chart');
  const cp = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, d - 0.2), ch.material);
  cp.rotation.x = -Math.PI / 2;
  cp.position.y = h + 0.002;
  cp.receiveShadow = true;
  g.add(cp);
  // brass rails
  for (const [x, z, ww, dd] of [[0, d / 2 - 0.04, w, 0.04], [0, -d / 2 + 0.04, w, 0.04], [w / 2 - 0.04, 0, 0.04, d], [-w / 2 + 0.04, 0, 0.04, d]] as number[][]) wbox(ww, 0.04, dd, brass, x, h + 0.02, z, g);
  wbox(w - 0.14, 0.2, d - 0.14, c.lib.get('darkWood'), 0, h - 0.16, 0, g);
  for (let i = 0; i < 3; i++) {
    wbox(0.46, 0.14, 0.02, wood, -0.5 + i * 0.5, h - 0.17, d / 2 - 0.06, g);
    wsph(0.015, brass, -0.5 + i * 0.5, h - 0.17, d / 2 - 0.045, g, {}, 6, 5);
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) wbox(0.1, h - 0.06, 0.1, wood, (x * (w - 0.2)) / 2, (h - 0.06) / 2, (z * (d - 0.2)) / 2, g);
  // dividers, pencil, a ruler and a lamp
  const dv = wcyl(0.006, 0.006, 0.26, brass, -0.2, h + 0.04, 0.1, 6, g);
  dv.rotation.set(Math.PI / 2.4, 0, 0.5);
  const dv2 = wcyl(0.006, 0.006, 0.26, brass, -0.15, h + 0.04, 0.1, 6, g);
  dv2.rotation.set(Math.PI / 2.4, 0, -0.1);
  wbox(0.46, 0.008, 0.045, paintMat('#e8d9b0'), 0.1, h + 0.012, -0.25, g, { cast: false }).rotation.y = 0.2;
  wcyl(0.005, 0.005, 0.17, paintMat('#d9a13a'), 0.4, h + 0.014, -0.1, 6, g).rotation.set(0, 0.6, Math.PI / 2);
  return g;
});
def('shipBell', 'wall', (c) => {
  const g = mkWall(0.4, 0.6, 1.6, 2.1);
  const brass = c.lib.get('gold');
  wbox(0.1, 0.4, 0.04, c.lib.get('darkWood'), 0, 0.45, 0.02, g);
  wbox(0.3, 0.03, 0.12, c.lib.get('darkWood'), 0, 0.64, 0.08, g);
  const bell = new THREE.Group();
  bell.position.set(0, 0.62, 0.14);
  bell.userData.keep = true;
  g.add(bell);
  wlathe([[0.0, -0.3], [0.08, -0.3], [0.14, -0.28], [0.12, -0.22], [0.09, -0.1], [0.06, -0.02], [0.0, 0.0]].map(([a, b]) => [a * 1.0, b * 1.0] as [number, number]), brass, 0, 0, 0, bell, { keep: true }, 20);
  wsph(0.025, brass, 0, -0.3, 0, bell, { keep: true }, 8, 6);
  wcyl(0.006, 0.006, 0.3, paintMat('#d4bf86', { rough: 1 }), 0, -0.4, 0, 6, bell, { keep: true });
  c.animate((t) => {
    bell.rotation.z = 0.08 * Math.sin(t * 2.0);
  });
  return g;
});
def('speakingTube', 'wall', (c) => {
  const g = mkWall(0.3, 0.4, 1.0, 1.5);
  const brass = c.lib.get('brass');
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.04, 0.2, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#c9962c', metalness: 0.5, roughness: 0.35, side: THREE.DoubleSide }));
  horn.position.set(0, 0.2, 0.13);
  horn.rotation.x = Math.PI / 2;
  horn.castShadow = true;
  g.add(horn);
  wtube([V(0, 0.18, 0.04), V(0, 0.05, 0.05), V(0, -0.2, 0.05)], 0.035, brass, g, { radial: 10 });
  wtor(0.14, 0.02, brass, 0, 0.2, 0.23, g, {}, 20);
  return g;
});
def('brassRail', 'floor', (c) => {
  const len = range(c.r, 2.0, 3.0);
  const g = mk([len, 0.15], 1.0);
  const brass = c.lib.get('brass');
  wcyl(0.025, 0.025, len, brass, 0, 1.0, 0, 10, g).rotation.z = Math.PI / 2;
  for (const s of [-1, 0, 1]) wcyl(0.02, 0.02, 1.0, brass, s * (len / 2 - 0.1), 0.5, 0, 8, g);
  return g;
});

// ---- the captain's cabin
def('bunk', 'floor', (c) => {
  const w = 2.0, d = 0.95, h = 0.55;
  const g = mk([w, d], 1.0, [{ x: 0, y: h + 0.3, z: 0, w: w * 0.8, d: d * 0.8 }]);
  const wood = c.lib.get('mahogany');
  const dark = c.lib.get('darkWood');
  wbox(w, 0.32, d, dark, 0, 0.16, 0, g);
  for (let i = 0; i < 3; i++) {
    wbox(w / 3 - 0.06, 0.2, 0.02, wood, -w / 3 + i * (w / 3), 0.17, d / 2 + 0.005, g);
    wsph(0.02, c.lib.get('brass'), -w / 3 + i * (w / 3), 0.17, d / 2 + 0.025, g, {}, 6, 5);
  }
  wbox(w + 0.06, 0.28, 0.07, dark, 0, 0.46, -d / 2 + 0.035, g);
  wbox(0.07, 0.34, d, dark, -w / 2 + 0.035, 0.49, 0, g);
  wbox(0.07, 0.34, d, dark, w / 2 - 0.035, 0.49, 0, g);
  const mat = wbox(w - 0.14, 0.16, d - 0.14, paintMat('#e9e1cf', { rough: 1 }), 0, 0.4, 0, g);
  mat.scale.set(1, 1, 1);
  const quilt = canvasTex(256, 256, (q, W) => {
    q.fillStyle = '#b4382c';
    q.fillRect(0, 0, W, W);
    q.strokeStyle = '#f0d9a0';
    q.lineWidth = 6;
    for (let i = 0; i <= 8; i++) {
      q.beginPath();
      q.moveTo(i * W / 8, 0);
      q.lineTo(i * W / 8, W);
      q.moveTo(0, i * W / 8);
      q.lineTo(W, i * W / 8);
      q.stroke();
    }
    q.fillStyle = '#7e2018';
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2 === 0) q.fillRect(i * W / 8 + 3, j * W / 8 + 3, W / 8 - 6, W / 8 - 6);
  });
  const qm = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.12, d - 0.1), new THREE.MeshStandardMaterial({ map: quilt, roughness: 1 }));
  qm.position.set(w * 0.17, 0.52, 0);
  qm.castShadow = true;
  g.add(qm);
  const pil = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.5), new THREE.MeshStandardMaterial({ color: '#f4efe2', roughness: 1 }));
  pil.position.set(-w * 0.36, 0.55, 0.0);
  pil.castShadow = true;
  g.add(pil);
  return g;
});
def('sextant', 'surface', (c) => {
  const g = mk([0.22, 0.2], 0.14);
  const brass = c.lib.get('brass');
  const arc = wtor(0.1, 0.012, brass, 0, 0.1, 0, g, {}, 18);
  arc.rotation.x = Math.PI / 2;
  arc.scale.set(1, 1, 1);
  wbox(0.2, 0.01, 0.01, brass, 0, 0.1, 0, g);
  wcyl(0.02, 0.02, 0.05, brass, 0.08, 0.1, 0, 8, g);
  wbox(0.06, 0.05, 0.1, paintMat('#3a2412'), 0, 0.03, 0, g);
  return g;
});

// ---- the engine room
def('boiler', 'floor', (c) => {
  const R = 1.15, L = 3.8;
  const g = mk([R * 2 + 0.3, L + 0.3], R * 2 + 0.5);
  const steel = c.lib.get('boiler');
  const dark = c.lib.get('steel');
  const brass = c.lib.get('brass');
  // brick/iron cradle
  wbox(R * 1.3, 0.35, L + 0.1, dark, 0, 0.18, 0, g);
  const body = wcyl(R, R, L, steel, 0, R + 0.35, 0, 36, g);
  body.rotation.x = Math.PI / 2;
  // riveted straps
  const strap = paintMat('#2a3a44', { metal: 0.5, rough: 0.5 });
  for (let i = 0; i < 6; i++) {
    const z = -L / 2 + 0.3 + i * ((L - 0.6) / 5);
    const t = wtor(R + 0.01, 0.045, strap, 0, R + 0.35, z, g, {}, 40);
    t.scale.z = 1.4;
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * 6.283;
      wsph(0.026, paintMat('#55646f', { metal: 0.5 }), Math.cos(a) * (R + 0.04), R + 0.35 + Math.sin(a) * (R + 0.04), z, g, {}, 6, 5);
    }
  }
  // the front head with three furnace doors
  const head = wcyl(R * 1.01, R * 1.01, 0.12, dark, 0, R + 0.35, L / 2 + 0.05, 36, g);
  head.rotation.x = Math.PI / 2;
  for (const i of [-1, 1]) {
    const x = i * 0.55;
    const y = 1.0;
    wbox(0.5, 0.52, 0.1, dark, x, y, L / 2 + 0.14, g);
    wbox(0.4, 0.4, 0.06, emissive('#ff6a1a', 1.5, '#ff9040'), x, y - 0.02, L / 2 + 0.2, g, { cast: false });
    wbox(0.42, 0.06, 0.07, brass, x, y + 0.26, L / 2 + 0.2, g);
    wbox(0.42, 0.04, 0.07, c.lib.get('steel'), x, y, L / 2 + 0.215, g);
    wbox(0.04, 0.42, 0.07, c.lib.get('steel'), x - 0.1, y, L / 2 + 0.215, g);
    wbox(0.04, 0.42, 0.07, c.lib.get('steel'), x + 0.1, y, L / 2 + 0.215, g);
    glow('#ff7a2a', 1.1, 0.45, x, y - 0.03, L / 2 + 0.3, g);
  }
  // dome on top with a safety valve and a pipe
  wlathe([[0, 0], [0.3, 0], [0.28, 0.12], [0.2, 0.3], [0.1, 0.42], [0.0, 0.46]], steel, 0, R * 2 + 0.33, -0.3, g, {}, 20);
  wcyl(0.05, 0.05, 0.3, brass, 0, R * 2 + 0.75, -0.3, 10, g);
  wsph(0.07, brass, 0, R * 2 + 0.92, -0.3, g, {}, 10, 8);
  wcyl(0.2, 0.2, 1.0, c.lib.get('steel'), 0.6, R * 2 + 0.7, 0.9, 14, g);
  // gauge tower
  for (const s of [-1, 1]) {
    const gg = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), new THREE.MeshStandardMaterial({ map: gaugeFace(s < 0 ? 'PSI' : 'TEMP', s < 0 ? 200 : 600, 0.78), roughness: 0.4 }));
    gg.position.set(1.0, 1.55 + s * 0.28, L / 2 + 0.17);
    g.add(gg);
    wtor(0.13, 0.02, brass, 1.0, 1.55 + s * 0.28, L / 2 + 0.165, g, {}, 24);
    const nd = wbox(0.01, 0.1, 0.005, paintMat('#c0261a'), 1.0, 1.55 + s * 0.28, L / 2 + 0.185, g, { keep: true });
    nd.geometry.translate(0, 0.04, 0);
    c.animate((t) => {
      nd.rotation.z = -0.6 + 0.35 * Math.sin(t * 1.3 + s) + 0.06 * Math.sin(t * 9);
    });
  }
  return g;
});
def('flywheel', 'floor', (c) => {
  const R = 1.3;
  const g = mk([0.6, 2.8], R * 2 + 0.2);
  const iron = c.lib.get('steel', { tint: '#27323a' });
  const brass = c.lib.get('brass');
  const wh = new THREE.Group();
  wh.position.set(0, R + 0.25, 0);
  wh.userData.keep = true;
  g.add(wh);
  const rim = wtor(R, 0.09, iron, 0, 0, 0, wh, { keep: true }, 40);
  rim.rotation.y = Math.PI / 2;
  for (let i = 0; i < 8; i++) {
    const sp = wbox(0.07, R * 2, 0.05, iron, 0, 0, 0, wh, { keep: true });
    sp.rotation.x = (i / 8) * Math.PI;
  }
  wcyl(0.16, 0.16, 0.3, brass, 0, 0, 0, 18, wh, { keep: true }).rotation.z = Math.PI / 2;
  wbox(0.2, 0.5, 0.5, iron, 0, -0.55, 0, g);
  wbox(0.5, 0.25, 2.4, iron, 0, 0.12, 0, g);
  c.animate((t) => {
    wh.rotation.x = t * 1.2;
  });
  return g;
});
def('coalPile', 'floor', (c) => {
  const g = mk([1.6, 1.3], 0.9);
  const geo = new THREE.IcosahedronGeometry(0.7, 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.78 + 0.35 * Math.sin(x * 9.1 + z * 7.3) * Math.sin(y * 8.7 + x * 3.1);
    p.setXYZ(i, x * k * 1.2, Math.max(y * k * 0.9, -0.05), z * k * 0.95);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#1b1b20', roughness: 0.55, metalness: 0.25, flatShading: true }));
  m.position.y = 0.2;
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  for (let i = 0; i < 14; i++) {
    const s = range(c.r, 0.05, 0.1);
    const a = c.r() * 6.283, rr = c.r() * 0.5;
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), new THREE.MeshStandardMaterial({ color: '#25262c', roughness: 0.4, metalness: 0.3, flatShading: true }));
    b.position.set(Math.cos(a) * rr * 1.2, 0.22 + Math.sin(rr * 3) * 0.3 + 0.18, Math.sin(a) * rr);
    b.castShadow = true;
    g.add(b);
  }
  const shovel = new THREE.Group();
  wbox(0.28, 0.02, 0.32, paintMat('#6b7480', { metal: 0.5 }), 0, 0, 0, shovel);
  wcyl(0.015, 0.015, 1.0, c.lib.get('pine'), 0, 0.12, -0.5, 6, shovel).rotation.x = Math.PI / 2 - 0.3;
  shovel.position.set(0.5, 0.55, 0.45);
  shovel.rotation.set(0.5, 0.4, 0.1);
  g.add(shovel);
  return g;
});
def('valveWheel', 'wall', (c) => {
  const g = mkWall(0.4, 0.4, 1.0, 1.8);
  const red = paintMat('#c9302a', { metal: 0.3, rough: 0.5 });
  const wh = new THREE.Group();
  wh.position.set(0, 0.2, 0.12);
  g.add(wh);
  wtor(0.17, 0.02, red, 0, 0, 0, wh, {}, 20);
  for (let i = 0; i < 3; i++) {
    const s = wbox(0.02, 0.34, 0.02, red, 0, 0, 0, wh);
    s.rotation.z = (i / 3) * Math.PI;
  }
  wcyl(0.04, 0.04, 0.1, paintMat('#444a54', { metal: 0.6 }), 0, 0.2, 0.06, 10, g).rotation.x = Math.PI / 2;
  void c;
  return g;
});
def('gaugeBoard', 'wall', (c) => {
  const g = mkWall(1.2, 0.7, 1.2, 1.7);
  wbox(1.2, 0.7, 0.05, c.lib.get('steel'), 0, 0.35, 0.025, g);
  const brass = c.lib.get('brass');
  const labels = ['PSI', 'TEMP', 'FLOW', 'RPM'];
  for (let i = 0; i < 4; i++) {
    const x = -0.45 + i * 0.3;
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.115, 24), new THREE.MeshStandardMaterial({ map: gaugeFace(labels[i], 100 + i * 50, 0.7), roughness: 0.4 }));
    f.position.set(x, 0.44, 0.056);
    g.add(f);
    wtor(0.115, 0.018, brass, x, 0.44, 0.055, g, {}, 22);
    const nd = wbox(0.008, 0.09, 0.004, paintMat('#c0261a'), x, 0.44, 0.065, g, { keep: true });
    nd.geometry.translate(0, 0.035, 0);
    c.animate((t) => {
      nd.rotation.z = -0.8 + 0.4 * Math.sin(t * (0.9 + i * 0.3) + i * 2) + 0.05 * Math.sin(t * 11);
    });
  }
  for (let i = 0; i < 4; i++) wsph(0.025, paintMat(['#c9302a', '#38b25a', '#e0a526', '#c9302a'][i], { rough: 0.3 }), -0.45 + i * 0.3, 0.14, 0.06, g, { cast: false }, 8, 6);
  return g;
});
