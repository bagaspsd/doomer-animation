// ship2.ts: the new Titanic-class liner (round 8, agent "props"). Replaces src/films/titanic/ship.ts, same API and same dimensions
// (+z is the bow, up is +y, waterline y = 0, 36 m long, 5.4 m beam, stern at z = -18, deck at y = 3.1 amidships) plus extras.
//
//   const ship = buildShip2({ lod: 0 });        // lod 0 hero, 1 mid, 2 far
//   scene.add(ship.group);  ship.setFold(f);     // the accordion bow crumple (0..1) exactly like ship.ts
//   ship.update(t);                              // smoke, flag cloth: pure function of t
//   ship.setLights(true);                        // lit windows / lamps for dusk and night
//
// What is in it (lod 0): a smooth lofted hull (sheer, flare, rake, rounded cruiser stern) with painted bands, riveted plate texture + bump, portholes,
// the name and port lettering, bulwarks and rail caps, planked decks, three superstructure tiers with rounded fronts and textured windows (promenade,
// cabin, wheelhouse), bridge with wings, dodgers, searchlight and compass platform, four banded funnels with steam pipes, whistles and stays, masts with
// crow's nest, yards, antenna and rigging, 16 covered lifeboats on swan-neck davits (instanced), railings, hatches, derricks, capstans, bollards, anchors
// in their hawsepipes, docking bridge and ensign (cloth animated by t), and smoke plumes (particles, pure function of t).
// The fold deformation moves every vertex of the hull, decks, bulwarks, bow fittings and the foremast with its stays; the superstructure stays rigid (as in ship.ts).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../engine/util';
import { anchor, bollard, capstan, cowlVent, flag, getKit, lifeboat, Parts, propCanvas, propMat, PropObj, binnacle } from '../../engine/kit/props';
import type { Ship } from './ship';

export const SHIP_L = 36;
const ZS = -18;
const H0 = 3.1; // deck level amidships (same as ship.ts)
const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const tOf = (z: number) => Math.max(0, Math.min(1, (z - ZS) / SHIP_L));

// ------------------------------------------------------------------------------------------ hull lines
function halfWidth(t: number) {
  if (t < 0.15) {
    const u = t / 0.15; // rounded cruiser stern: a narrow transom opening into the full beam
    return 1.35 + (2.7 - 1.35) * Math.sin(u * Math.PI * 0.5);
  }
  if (t < 0.62) return 2.7;
  const u = (t - 0.62) / 0.38;
  return 2.7 * Math.pow(Math.max(0, 1 - Math.pow(u, 2.1)), 0.62);
}
function freeboard(t: number) {
  return H0 + 1.5 * Math.pow(smooth(0.52, 1.0, t), 1.5) + 0.55 * (1 - smooth(0, 0.24, t));
}
const draft = (t: number) => 1.85 * (0.45 + 0.55 * Math.sqrt(Math.max(0, Math.min(1, Math.sin(Math.PI * Math.min(1, t * 1.08 + 0.0)) * 1.2))));
const flareOf = (t: number) => 0.34 * smooth(0.45, 1.0, t) + 0.04;
/** the stem rakes forward with height, the stern overhangs a little */
const rakeZ = (t: number, y: number) => (y > 0 ? 1.9 * smooth(0.9, 1.0, t) * Math.pow(Math.min(1, y / 4.6), 1.4) : 0) - (y > 0 ? 0.5 * (1 - smooth(0, 0.06, t)) * Math.min(1, y / 3) : 0);
/** x of the hull side at height y (>= 0) on station t */
const sideX = (t: number, y: number) => halfWidth(t) * (1 + flareOf(t) * Math.pow(Math.min(1.3, y / freeboard(t)), 1.3));
/** deck-level y at z (for fittings) */
export const deckY = (z: number) => freeboard(tOf(z)) - 0.02;

/** the accordion fold of ship.ts, as a function of a base point */
export function foldPoint(x: number, y: number, z: number, f: number, out: THREE.Vector3) {
  if (f <= 0) return out.set(x, y, z);
  const t = Math.max(0, Math.min(1, (z - ZS) / SHIP_L));
  const over = z - (ZS + SHIP_L * t); // rake overhang beyond the nominal stem
  const s = Math.max(0, (t - 0.6) / 0.4);
  const tt = t > 0.6 ? 0.6 + (t - 0.6) * (1 - 0.42 * f) : t;
  const zz = ZS + SHIP_L * tt + over;
  const zig = Math.sin(s * Math.PI * 5.0) * f * s;
  const dy = zig * 1.05 - f * 0.9 * s * s;
  const wz = 1 + f * 0.1 * Math.sin(s * Math.PI * 5.0 + 1.2) * s;
  return out.set(x * wz, y + dy * (y > 0 ? 1 : 0.7), zz + zig * f * 0.35 * (y > 1 ? 1 : 0));
}

// ------------------------------------------------------------------------------------------ textures
let tex: Record<string, THREE.Texture> | null = null;
function textures() {
  if (tex) return tex;
  const plates = (bump: boolean) => (c: CanvasRenderingContext2D, w: number, h: number) => {
    const r = rng(77);
    c.fillStyle = bump ? '#808080' : '#d2d2d2';
    c.fillRect(0, 0, w, h);
    const rows = 6, rh = h / rows, pw = w / 2;
    for (let j = 0; j < rows; j++) {
      const off = (j % 2) * pw * 0.5 + (j % 3) * 20;
      for (let i = -1; i < 3; i++) {
        const x0 = i * pw + off, y0 = j * rh;
        const tone = 0.93 + r() * 0.1;
        c.fillStyle = bump ? `rgb(${128 + (r() - 0.5) * 10},${128 + (r() - 0.5) * 10},${128})` : `rgb(${(212 * tone) | 0},${(212 * tone) | 0},${(214 * tone) | 0})`;
        c.fillRect(x0 + 2, y0 + 2, pw - 4, rh - 4);
        // soft shading on the plate: slightly raised centre, darker edge falloff
        const g = c.createLinearGradient(0, y0, 0, y0 + rh);
        g.addColorStop(0, bump ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.1)');
        g.addColorStop(0.15, 'rgba(0,0,0,0)');
        g.addColorStop(0.9, 'rgba(255,255,255,0.0)');
        g.addColorStop(1, bump ? 'rgba(255,255,255,0.0)' : 'rgba(0,0,0,0.08)');
        c.fillStyle = g;
        c.fillRect(x0, y0, pw, rh);
        // seams
        c.fillStyle = bump ? '#303030' : '#6a6a70';
        c.fillRect(x0, y0, pw, 3);
        c.fillRect(x0, y0, 3, rh);
        // rivet rows along the seams
        for (let k = 0; k < 26; k++) {
          const xx = x0 + 10 + (k * (pw - 20)) / 25;
          for (const yy of [y0 + 9, y0 + rh - 7]) {
            if (bump) { c.fillStyle = '#e8e8e8'; c.beginPath(); c.arc(xx, yy, 2.4, 0, 7); c.fill(); }
            else { c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(xx + 1, yy + 1.5, 2.6, 0, 7); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(xx, yy, 2.2, 0, 7); c.fill(); }
          }
        }
        for (let k = 0; k < 9; k++) {
          const yy = y0 + 14 + (k * (rh - 28)) / 8;
          if (bump) { c.fillStyle = '#e8e8e8'; c.beginPath(); c.arc(x0 + 8, yy, 2.4, 0, 7); c.fill(); }
          else { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x0 + 8, yy, 2.2, 0, 7); c.fill(); }
        }
      }
    }
    if (!bump) {
      // rust streaks under the rivets and a little weathering
      for (let k = 0; k < 40; k++) {
        const x = r() * w, y = r() * h;
        const g = c.createLinearGradient(0, y, 0, y + 60 + r() * 80);
        g.addColorStop(0, 'rgba(120,70,40,0.16)');
        g.addColorStop(1, 'rgba(120,70,40,0)');
        c.fillStyle = g;
        c.fillRect(x, y, 2 + r() * 3, 100);
      }
    }
  };
  tex = {
    plates: propCanvas(1024, 512, plates(false)),
    bump: propCanvas(1024, 512, plates(true), { srgb: false }),
  };
  for (const k of ['plates', 'bump']) tex[k].repeat.set(1 / 2.4, 1 / 1.2); // uv are in metres
  return tex;
}

type WallKind = 'promenade' | 'cabins' | 'bridge' | 'plain';
const wallMats = new Map<string, THREE.MeshStandardMaterial>();
/** textured wall: windows laid out over a 4.8 m tile; returns a material whose emissive map carries the lit windows */
function wallMat(kind: WallKind, seed = 5): THREE.MeshStandardMaterial {
  const key = `${kind}${seed}`;
  const hit = wallMats.get(key);
  if (hit) return hit;
  const W = 1024, Hh = 256;
  const lit = (r: () => number) => r() < 0.45;
  const draw = (emit: boolean) => (c: CanvasRenderingContext2D) => {
    const r = rng(seed * 13 + kind.length);
    if (!emit) {
      c.fillStyle = '#f5f0e4';
      c.fillRect(0, 0, W, Hh);
      // painted steel panels: faint panel seams and soft vertical weathering
      for (let i = 0; i < W; i += 64) { c.fillStyle = 'rgba(120,110,90,0.07)'; c.fillRect(i, 0, 2, Hh); }
      for (let k = 0; k < 50; k++) { const g = c.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, 'rgba(120,100,70,0.0)'); g.addColorStop(1, 'rgba(120,100,70,0.12)'); c.fillStyle = g; c.fillRect(r() * W, 0, 2 + r() * 8, Hh); }
      // base skirting and cornice
      c.fillStyle = '#7a4a26'; c.fillRect(0, Hh - 14, W, 14);
      c.fillStyle = '#d6a844'; c.fillRect(0, 0, W, 6);
      c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(0, 6, W, 4);
    } else { c.fillStyle = '#000'; c.fillRect(0, 0, W, Hh); }
    const glass = (x: number, y: number, w: number, h: number, on: boolean) => {
      if (emit) { if (on) { const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#ffe6a0'); g.addColorStop(1, '#ffb44a'); c.fillStyle = g; c.fillRect(x, y, w, h); } return; }
      const g = c.createLinearGradient(x, y, x + w, y + h);
      if (on) { g.addColorStop(0, '#ffe9a8'); g.addColorStop(1, '#f0a850'); }
      else { g.addColorStop(0, '#7fa4d4'); g.addColorStop(0.5, '#2c4672'); g.addColorStop(1, '#16223e'); }
      c.fillStyle = g; c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,255,255,0.28)'; // diagonal reflection
      c.beginPath(); c.moveTo(x + w * 0.1, y + h); c.lineTo(x + w * 0.5, y); c.lineTo(x + w * 0.72, y); c.lineTo(x + w * 0.32, y + h); c.fill();
    };
    const frame = (x: number, y: number, w: number, h: number, col: string, t: number) => {
      if (emit) return;
      c.fillStyle = col; c.fillRect(x - t, y - t, w + 2 * t, h + 2 * t);
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x - t, y + h, w + 2 * t, t);
    };
    if (kind === 'promenade') {
      const n = 8, pw = W / n;
      for (let i = 0; i < n; i++) {
        const x = i * pw + pw * 0.12, w = pw * 0.76, y = 70, h = 128;
        frame(x, y, w, h, '#7a4a26', 6);
        glass(x, y, w, h, lit(r));
        if (!emit) { c.fillStyle = '#7a4a26'; c.fillRect(x + w / 2 - 3, y, 6, h); c.fillRect(x, y + 36, w, 5); c.fillStyle = '#d6a844'; c.fillRect(x - 8, y + h + 6, w + 16, 5); }
      }
    } else if (kind === 'cabins') {
      const n = 16, pw = W / n;
      for (let i = 0; i < n; i++) {
        const x = i * pw + pw * 0.2, w = pw * 0.6, y = 84, h = 84;
        frame(x, y, w, h, '#b88a34', 5);
        glass(x, y, w, h, lit(r));
        if (!emit) { c.fillStyle = '#8a6420'; c.fillRect(x + w / 2 - 1.5, y, 3, h); }
      }
    } else if (kind === 'bridge') {
      const n = 4, pw = W / n;
      for (let i = 0; i < n; i++) {
        const x = i * pw + pw * 0.08, w = pw * 0.84, y = 50, h = 110;
        frame(x, y, w, h, '#2a2018', 7);
        glass(x, y, w, h, false);
        if (!emit) { c.fillStyle = '#2a2018'; for (let k = 1; k < 3; k++) c.fillRect(x + (w * k) / 3 - 3, y, 6, h); c.fillStyle = '#d6a844'; c.fillRect(x - 10, y + h + 8, w + 20, 5); }
      }
    }
  };
  const map = propCanvas(W, Hh, draw(false));
  const em = propCanvas(W, Hh, draw(true));
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.4, roughness: 0.7 });
  wallMats.set(key, m);
  return m;
}

// ------------------------------------------------------------------------------------------ small geometry helpers
const _v = new THREE.Vector3();
function addColor(g: THREE.BufferGeometry, col: THREE.ColorRepresentation) {
  const c = new THREE.Color(col);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
/** rounded D-shaped outline (x, z): square stern end, rounded bow end. Clockwise seen from above. */
function outline(zMin: number, zMax: number, hw: number, rBow: number, rStern = 0.3, n = 6): [number, number][] {
  const o: [number, number][] = [];
  const arc = (cx: number, cz: number, r: number, a0: number, a1: number) => { for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  // starting at the stern port corner going to the stern starboard, up to the bow, back
  arc(-hw + rStern, zMin + rStern, rStern, Math.PI, Math.PI * 1.5);
  arc(hw - rStern, zMin + rStern, rStern, Math.PI * 1.5, Math.PI * 2);
  arc(hw - rBow, zMax - rBow, rBow, 0, Math.PI * 0.5);
  arc(-hw + rBow, zMax - rBow, rBow, Math.PI * 0.5, Math.PI);
  return o;
}
function insetOutline(o: [number, number][], d: number): [number, number][] {
  let cx = 0, cz = 0;
  for (const [x, z] of o) { cx += x; cz += z; }
  cx /= o.length; cz /= o.length;
  const n = o.length;
  return o.map(([x, z], i) => {
    const a = o[(i + n - 1) % n], b = o[(i + 1) % n];
    // outward normal from the neighbours
    let nx = b[1] - a[1], nz = -(b[0] - a[0]);
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    if (nx * (x - cx) + nz * (z - cz) < 0) { nx = -nx; nz = -nz; }
    return [x - nx * d, z - nz * d];
  });
}
/** a textured wall strip around an outline; sharp corners kept crisp */
function wallStrip(o: [number, number][], y0: number, y1: number, tileLen: number, mat: THREE.Material, col: THREE.ColorRepresentation = '#ffffff'): THREE.Mesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let acc = 0;
  const n = o.length;
  for (let i = 0; i < n; i++) {
    const a = o[i], b = o[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) continue;
    // outward normal: the outline is clockwise seen from above (x right, z up the page), so the outward normal is (dz, -dx)
    let nx = dz / len, nz = -dx / len;
    // make sure it points away from the centroid
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    let cx = 0, cz = 0;
    for (const p of o) { cx += p[0]; cz += p[1]; }
    cx /= n; cz /= n;
    let flipped = false;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; flipped = true; }
    const base = pos.length / 3;
    const u0 = acc / tileLen, u1 = (acc + len) / tileLen;
    for (const [px, pz, u] of [[a[0], a[1], u0], [b[0], b[1], u1]] as [number, number, number][])
      for (const [y, v] of [[y0, 0], [y1, 1]] as [number, number][]) {
        pos.push(px, y, pz); nor.push(nx, 0, nz); uv.push(u, v);
      }
    // vertices: 0=a bottom, 1=a top, 2=b bottom, 3=b top
    if (flipped) idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    else idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    acc += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // wind the other way if the faces point inward
  const m = new THREE.Mesh(g, mat);
  if ((mat as THREE.MeshStandardMaterial).vertexColors) addColor(g, col);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** a flat roof (x, z outline) at height y with wooden planks running along z */
function roofMesh(o: [number, number][], y: number, mat: THREE.Material, col: THREE.ColorRepresentation = '#ffffff'): THREE.Mesh {
  const s = new THREE.Shape(o.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i), p.getX(i));
  g.translate(0, y, 0);
  addColor(g, col);
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = m.castShadow = true;
  return m;
}

/** InstancedMesh copies of a prop's meshes at the given matrices (one draw call per material) */
function instanceProp(src: THREE.Object3D, mats: THREE.Matrix4[]): THREE.Group {
  const out = new THREE.Group();
  src.updateMatrixWorld(true);
  src.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const im = new THREE.InstancedMesh(m.geometry, m.material, mats.length);
    const loc = m.matrixWorld.clone();
    mats.forEach((mm, i) => im.setMatrixAt(i, mm.clone().multiply(loc)));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;
    out.add(im);
  });
  return out;
}
const thinMat = () => propMat('iron');

/** pair of posts + rails along a polyline */
function railing(p: Parts, path: [number, number][], y: number, o: { h?: number; step?: number; closed?: boolean; col?: string } = {}) {
  const h = o.h ?? 0.5, step = o.step ?? 0.5, col = o.col ?? '#f6f2e8';
  const pts = o.closed ? [...path, path[0]] : path;
  const pointsOut: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) pointsOut.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  pointsOut.push(pts[pts.length - 1]);
  for (const [x, z] of pointsOut) p.cyl(0.014, 0.016, h, col, 'paint', { p: [x, y + h / 2, z] }, 5);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    p.rod([a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.018, '#6b4423', 'teak', 5);
    p.rod([a[0], y + h * 0.55, a[1]], [b[0], y + h * 0.55, b[1]], 0.009, col, 'paint', 4);
  }
}

// ------------------------------------------------------------------------------------------ the generic lofted grid
interface GV { x: number; y: number; z: number; u: number; v: number; c: THREE.Color }
function gridGeometry(stations: GV[][], flip: boolean): THREE.BufferGeometry {
  const per = stations[0].length;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  for (const row of stations) for (const p of row) { pos.push(p.x, p.y, p.z); uv.push(p.u, p.v); col.push(p.c.r, p.c.g, p.c.b); }
  for (let i = 0; i < stations.length - 1; i++)
    for (let j = 0; j < per - 1; j++) {
      const a = i * per + j, b = a + 1, c = a + per, d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface ShipOpts {
  /** 0 hero, 1 mid, 2 far (see the header) */
  lod?: 0 | 1 | 2;
  /** lettering on the bow and stern */
  name?: string;
  port?: string;
  seed?: number;
  /** smoke plume strength 0..1 (0 = none) */
  smoke?: number;
  /** windows glow (dusk/night) */
  lit?: boolean;
  funnelColor?: string;
  /** false: keep the local riveted-plate hull even when the materials kit is bound */
  kitHull?: boolean;
  hullColor?: string;
  /** flag at the stern */
  ensign?: boolean;
  /** the aft mast (default true) */
  mainmast?: boolean;
}
export interface Ship2 extends Ship {
  /** poses time-dependent bits (smoke, cloth): a pure function of t */
  update(t: number): void;
  /** 0..1 window / lamp glow */
  setLights(k: number | boolean): void;
  funnelTops: THREE.Vector3[];
  lod: number;
  /** wheelhouse centre (ship space) for cameras */
  wheelhouse: THREE.Vector3;
  /** deck level at a z (ship space) */
  deckY(z: number): number;
  dispose(): void;
}

interface Def { geo: THREE.BufferGeometry; base: Float32Array; normals: boolean }

export function buildShip2(o: ShipOpts = {}): Ship2 {
  const lod = o.lod ?? 0;
  const seed = o.seed ?? 7;
  const rnd = rng(seed);
  const group = new THREE.Group();
  group.name = 'ship2';
  const defs: Def[] = [];
  const updaters: ((t: number) => void)[] = [];
  const pointDefs: { obj: THREE.Object3D; base: THREE.Vector3; rot0: THREE.Euler }[] = [];
  const regDef = (m: THREE.Mesh, normals = false) => {
    m.frustumCulled = false;
    defs.push({ geo: m.geometry, base: (m.geometry.attributes.position.array as Float32Array).slice(), normals });
  };
  const regPoint = (obj: THREE.Object3D) => pointDefs.push({ obj, base: obj.position.clone(), rot0: obj.rotation.clone() });
  const hullCol = new THREE.Color(o.hullColor ?? '#232a40');
  const RED = new THREE.Color('#8e2a24');
  const WHITE = new THREE.Color('#efe8d6');
  const NSTA = [60, 40, 22][lod];
  const T = textures();

  // ------------------------------------------------------------------ hull
  const ts: number[] = [];
  for (let i = 0; i <= NSTA; i++) ts.push((1 - Math.cos((Math.PI * i) / NSTA)) / 2);
  const rowsAt = (t: number) => {
    const w = halfWidth(t), D = draft(t), H = freeboard(t);
    const rows: { x: number; y: number; c: THREE.Color }[] = [];
    for (let k = 0; k <= 8; k++) { const a = (k / 8) * Math.PI * 0.5; rows.push({ x: w * Math.sin(a), y: -D * Math.cos(a), c: -D * Math.cos(a) > -0.7 ? hullCol : RED }); }
    const add = (y: number, c: THREE.Color) => rows.push({ x: sideX(t, y), y, c });
    const yb = 0.42, ys = H - 0.62;
    add(0, WHITE); add(yb, WHITE); add(yb, hullCol); add((yb + ys) / 2, hullCol); add(ys, hullCol); add(ys, WHITE); add(H - 0.4, WHITE); add(H - 0.4, hullCol); add(H, hullCol);
    return rows;
  };
  const arc: number[] = [0];
  for (let i = 1; i <= NSTA; i++) {
    const dz = (ts[i] - ts[i - 1]) * SHIP_L, dw = halfWidth(ts[i]) - halfWidth(ts[i - 1]);
    arc.push(arc[i - 1] + Math.hypot(dz, dw));
  }
  const hullStations: GV[][] = ts.map((t, i) => {
    const rows = rowsAt(t);
    const z0 = ZS + SHIP_L * t;
    const left: GV[] = [], right: GV[] = [];
    rows.forEach((r, j) => {
      const z = z0 + rakeZ(t, r.y);
      const u = arc[i], v = r.y;
      left.unshift({ x: -r.x, y: r.y, z, u, v, c: r.c });
      if (j > 0) right.push({ x: r.x, y: r.y, z, u, v, c: r.c });
    });
    return [...left, ...right];
  });
  const hullGeo = gridGeometry(hullStations, false);
  // transom cap (flat, faces aft)
  {
    const ring = hullStations[0];
    const pos = hullGeo.attributes.position as THREE.BufferAttribute;
    const col = hullGeo.attributes.color as THREE.BufferAttribute;
    const uvA = hullGeo.attributes.uv as THREE.BufferAttribute;
    const n0 = pos.count;
    const P: number[] = Array.from(pos.array as Float32Array), C: number[] = Array.from(col.array as Float32Array), U: number[] = Array.from(uvA.array as Float32Array);
    const idx = Array.from((hullGeo.index as THREE.BufferAttribute).array as Uint32Array | Uint16Array);
    let cy = 0, cz = 0;
    for (const p of ring) { cy += p.y; cz += p.z; }
    cy /= ring.length; cz /= ring.length;
    ring.forEach((p) => { P.push(p.x, p.y, p.z); C.push(hullCol.r, hullCol.g, hullCol.b); U.push(p.x, p.y); });
    P.push(0, cy, cz); C.push(hullCol.r, hullCol.g, hullCol.b); U.push(0, cy);
    const cIdx = n0 + ring.length;
    {
      // the cap must face aft (-z): decide the winding from the first triangle
      const ax = P[(n0) * 3], ay = P[(n0) * 3 + 1], az = P[(n0) * 3 + 2];
      const bx = P[(n0 + 1) * 3], by = P[(n0 + 1) * 3 + 1], bz = P[(n0 + 1) * 3 + 2];
      const cx2 = P[cIdx * 3], cy2 = P[cIdx * 3 + 1], cz2 = P[cIdx * 3 + 2];
      const nz = (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax);
      void az; void bz; void cz2;
      for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; if (nz < 0) idx.push(n0 + i, n0 + j, cIdx); else idx.push(n0 + j, n0 + i, cIdx); }
    }
    hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    hullGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    hullGeo.setIndex(idx);
    hullGeo.computeVertexNormals();
  }
  const kit = getKit();
  const hullMat = kit && o.kitHull !== false ? Object.assign(kit.hull({ base: '#ffffff' }), { vertexColors: true }) : new THREE.MeshStandardMaterial({ map: T.plates, bumpMap: T.bump, bumpScale: 1.2, vertexColors: true, roughness: 0.52, metalness: 0.0, side: THREE.DoubleSide });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = hull.receiveShadow = true;
  group.add(hull);
  regDef(hull, true);

  // ------------------------------------------------------------------ deck planking
  const deckMat = propMat('deck');
  const deckStations: GV[][] = ts.map((t) => {
    const H = freeboard(t) - 0.02;
    const xd = sideX(t, freeboard(t)) - 0.1;
    const z = ZS + SHIP_L * t;
    const row: GV[] = [];
    for (let k = 0; k <= 8; k++) {
      const x = xd * (-1 + (2 * k) / 8);
      row.push({ x, y: H + 0.05 * (1 - (x / xd) ** 2), z, u: z, v: x, c: new THREE.Color('#f2e4c6') });
    }
    return row;
  });
  const deck = new THREE.Mesh(gridGeometry(deckStations, true), deckMat);
  deck.receiveShadow = true;
  group.add(deck);
  regDef(deck, true);

  // ------------------------------------------------------------------ bulwarks
  for (const sd of [-1, 1]) {
    const st: GV[][] = ts.map((t) => {
      const H = freeboard(t);
      const xo = sideX(t, H), xi = xo - 0.11, ht = 0.46;
      const z = ZS + SHIP_L * t;
      const pr = (x: number, y: number, c: string): GV => ({ x: sd * x, y, z, u: z, v: y, c: new THREE.Color(c) });
      const wh = '#f4efe4', cap = '#8a5a2e';
      return [pr(xo, H - 0.02, wh), pr(xo, H + ht, wh), pr(xo, H + ht, cap), pr(xi, H + ht, cap), pr(xi, H + ht, wh), pr(xi, H, wh)];
    });
    const m = new THREE.Mesh(gridGeometry(st, sd < 0), propMat('paint'));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    regDef(m, true);
  }

  // ------------------------------------------------------------------ portholes + lettering
  if (lod === 0) {
    const p = new Parts();
    p.ao = null;
    for (const sd of [-1, 1])
      for (const y of [2.15, 1.5]) {
        for (let z = -13.4; z <= 9.6; z += 0.62) {
          const t = tOf(z);
          const x = sd * (sideX(t, y) + 0.004);
          p.tor(0.1, 0.02, '#ffffff', 'brass', { p: [x, y, z], r: [0, Math.PI / 2, 0] }, 28, 6);
          p.cyl(0.092, 0.092, 0.02, '#ffffff', 'glass', { p: [x - sd * 0.006, y, z], r: [0, 0, Math.PI / 2] }, 28);
        }
      }
    const g = p.build();
    for (const c of g.children) { group.add(c); regDef(c as THREE.Mesh, false); }
  }
  const lettering = (text: string, w: number, h: number, col: string) => {
    const tx = propCanvas(1024, Math.round((1024 * h) / w), (c, W, Hh) => {
      c.clearRect(0, 0, W, Hh);
      c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,0.0)';
      c.font = `900 ${Hh * 0.62}px "CapSans", "Inter", sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const sp = 0.06 * Hh;
      // letter-spaced
      const chars = [...text];
      let tw = 0;
      for (const ch of chars) tw += c.measureText(ch).width + sp;
      let x = W / 2 - tw / 2;
      for (const ch of chars) { c.fillText(ch, x + c.measureText(ch).width / 2, Hh / 2 + Hh * 0.04); x += c.measureText(ch).width + sp; }
    }, { repeat: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: false, alphaTest: 0.5, side: THREE.FrontSide }));
    return m;
  };
  if (lod <= 1) {
    const name = o.name ?? 'TITANIC';
    for (const sd of [-1, 1]) {
      const z = ZS + SHIP_L * 0.855, t = tOf(z);
      const y = freeboard(t) - 1.25;
      const e = 0.05;
      const m = (halfWidth(t + e / SHIP_L) - halfWidth(t - e / SHIP_L)) / (2 * e);
      const m2 = lettering(name, 3.4, 0.48, '#f2e7c4');
      m2.position.set(sd * (sideX(t, y) + 0.07), y, z + rakeZ(t, y));
      m2.rotation.y = Math.atan2(sd, -m);
      m2.userData.sideName = true; // flat decal: hidden while the bow is folded (it would shear into specks)
      // lettering reads bow-first from outside, so flip for the second side is handled by the rotation
      group.add(m2);
      regPoint(m2);
    }
    const st = lettering(name, 2.4, 0.4, '#f2e7c4');
    st.position.set(0, 2.15, ZS - 0.5 * 0.72 - 0.03);
    st.rotation.y = Math.PI;
    group.add(st);
    if (lod === 0) {
      const port = lettering(o.port ?? 'LIVERPOOL', 1.8, 0.24, '#f2e7c4');
      port.position.set(0, 1.55, ZS - 0.5 * 0.5 - 0.03);
      port.rotation.y = Math.PI;
      group.add(port);
    }
  }

  // ------------------------------------------------------------------ superstructure
  const rigid = new THREE.Group();
  group.add(rigid);
  const roofMat = propMat('deck');
  const whiteCol = '#f6f2e8';
  const tiers: { y0: number; y1: number; z0: number; z1: number; hw: number; rB: number; kind: WallKind; tile: number; rail?: boolean }[] = [
    { y0: 2.9, y1: 4.6, z0: -14.0, z1: 9.8, hw: 2.45, rB: 1.7, kind: 'promenade', tile: 4.8, rail: true },
    { y0: 4.6, y1: 5.95, z0: -11.5, z1: 7.8, hw: 1.72, rB: 1.2, kind: 'cabins', tile: 4.8 },
    { y0: 5.95, y1: 7.0, z0: 2.4, z1: 5.2, hw: 1.5, rB: 0.2, kind: 'cabins', tile: 4.0 },
    { y0: 5.95, y1: 7.05, z0: 5.2, z1: 8.2, hw: 1.42, rB: 1.0, kind: 'bridge', tile: 3.6 },
  ];
  const outlines = tiers.map((tr) => outline(tr.z0, tr.z1, tr.hw, tr.rB, 0.25, lod === 0 ? 6 : 3));
  tiers.forEach((tr, i) => {
    const ol = outlines[i];
    rigid.add(wallStrip(ol, tr.y0, tr.y1, tr.tile, wallMat(tr.kind, 5 + i)));
    // cornice / roof lip + planked roof
    const lip = wallStrip(insetOutline(ol, -0.06), tr.y1 - 0.06, tr.y1 + 0.05, 2, propMat('paint'), whiteCol);
    rigid.add(lip);
    rigid.add(roofMesh(ol, tr.y1 + 0.02, roofMat, '#ecdcb8'));
    // dark base plinth where a tier meets the deck below
    rigid.add(wallStrip(insetOutline(ol, -0.03), tr.y0 + 0.2, tr.y0 + 0.34, 2, propMat('darkwood'), '#8a5a30'));
  });
  const bridgeTop = 7.05;

  // ------------------------------------------------------------------ railings, davits, boats
  const fit = new Parts();
  fit.ao = null;
  if (lod <= 1) {
    railing(fit, insetOutline(outlines[0], 0.1), 4.62, { closed: true, step: lod === 0 ? 0.45 : 0.9 });
    if (lod === 0) {
      railing(fit, insetOutline(outlines[1], 0.1), 5.97, { closed: true, step: 0.6, h: 0.45 });
      railing(fit, [[-1.0, 8.5], [1.0, 8.5]], 7.07, { h: 0.45 });
    }
  }
  // lifeboats
  const boatMats: THREE.Matrix4[] = [];
  const boatZ: number[] = [];
  for (let k = 0; k < 8; k++) boatZ.push(-10.4 + k * 2.05);
  if (lod <= 1) {
    for (const sd of [-1, 1])
      for (const z of boatZ) {
        const m = new THREE.Matrix4().makeTranslation(sd * 2.07, 4.6 + 0.14, z);
        boatMats.push(m);
        if (lod === 0) {
          // swan-neck davits fore and aft of each boat
          for (const dz of [-0.7, 0.7]) {
            const pts: [number, number, number][] = [];
            for (let i = 0; i <= 12; i++) {
              const a = (i / 12) * Math.PI * 0.62;
              // rises from the deck then curls inboard over the boat
              pts.push([sd * (2.34 - 0.42 * (1 - Math.cos(a))), 4.62 + 1.2 * Math.sin(a) + (i / 12) * 0.2, z + dz]);
            }
            fit.tube(pts, 0.034, '#ffffff', 'iron', { segs: 20, radial: 6 });
            fit.sph(0.06, '#ffffff', 'iron', { p: pts[12] }, 8, 6);
            fit.rod(pts[12], [sd * 2.07, 4.6 + 0.4, z + dz * 1.15], 0.008, '#222222', 'iron', 4);
            fit.cyl(0.07, 0.07, 0.04, '#ffffff', 'brass', { p: [sd * 2.34, 4.64, z + dz] }, 8);
          }
        }
      }
    const boat = lifeboat({ covered: true, length: 1.75, hull: '#f5f1e6' }) as PropObj;
    group.add(instanceProp(boat.group, boatMats));
  }
  // ------------------------------------------------------------------ funnels
  const FZ = [-9.4, -6.1, -2.8, 0.5];
  const FY = 5.97;
  const FH = 5.9;
  const funnelTops: THREE.Vector3[] = [];
  const funnels = new Parts();
  funnels.ao = null;
  const fcol = o.funnelColor ?? '#f0aa3c';
  FZ.forEach((z, i) => {
    const prof: [number, number][] = [[0.0, 0.0], [1.16, 0.0], [1.18, 0.12], [1.16, 0.3], [1.1, 0.8], [1.07, 1.4], [1.04, 3.9], [1.02, FH - 1.15]];
    const buffProf = prof.concat([[1.0, FH - 1.14]]);
    funnels.lathe(buffProf, fcol, 'paint', { p: [0, FY, z], s: [1, 1, 1.2] }, lod === 0 ? 36 : 20);
    funnels.lathe([[1.0, FH - 1.15], [1.0, FH - 0.05], [1.06, FH - 0.04], [1.06, FH + 0.02], [0.96, FH + 0.02], [0.9, FH - 0.2]], '#1a1a20', 'paint', { p: [0, FY, z], s: [1, 1, 1.2] }, lod === 0 ? 36 : 20);
    if (lod === 0) {
      funnels.cyl(0.9, 0.9, 0.02, '#050507', 'paint', { p: [0, FY + FH - 0.22, z], s: [1, 1, 1.2] }, 24);
      // iron bands, collar and rivet rows
      for (const y of [1.9, 3.5, FH - 1.2]) funnels.lathe([[1.0, y - 0.08], [1.12, y - 0.07], [1.12, y + 0.07], [1.0, y + 0.08]], '#3a3a42', 'iron', { p: [0, FY, z], s: [1, 1, 1.2] }, 36);
      // stays: four wires to the roof below
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const top: [number, number, number] = [sx * 0.7, FY + FH - 1.6, z + sz * 1.0];
        const bot: [number, number, number] = [sx * 1.68, FY + 0.02, z + sz * (i === 3 ? 1.8 : 2.2)];
        funnels.rod(top, bot, 0.011, '#202024', 'iron', 4);
      }
      // steam pipes up the aft face, whistles on the first two
      for (const dx of [-0.22, 0.22]) funnels.cyl(0.07, 0.07, FH - 0.7, fcol, 'paint', { p: [dx, FY + (FH - 0.7) / 2 + 0.1, z - 1.45] }, 8);
      if (i < 2) for (const dx of [-0.22, 0.22]) funnels.lathe([[0.06, 0.0], [0.09, 0.05], [0.09, 0.3], [0.06, 0.4], [0.0, 0.44]], '#ffffff', 'brass', { p: [dx, FY + FH - 0.6, z - 1.45] }, 10);
      // collar of the casing where it meets the roof
      funnels.box(2.5, 0.12, 3.0, '#e8e0cc', 'paint', { p: [0, FY + 0.06, z] }, 0.03);
    }
    funnelTops.push(new THREE.Vector3(0, FY + FH, z));
  });
  rigid.add(funnels.build());

  // ------------------------------------------------------------------ bridge wings, dodgers, searchlight, compass platform
  const br = new Parts();
  br.ao = null;
  for (const sd of [-1, 1]) {
    br.box(1.3, 0.07, 1.9, '#ffffff', 'teak', { p: [sd * 2.05, 5.95 - 0.035, 6.3] }, 0.012);
    for (const dz of [-0.8, 0.8]) br.rod([sd * 1.4, 5.5, 6.3 + dz], [sd * 2.55, 5.95 - 0.05, 6.3 + dz], 0.03, '#ffffff', 'iron', 6);
    if (lod === 0) {
      // canvas dodger: a canvas screen on the outside edge and front
      br.box(0.03, 0.62, 1.9, '#f4ecd4', 'canvas', { p: [sd * 2.68, 5.95 + 0.33, 6.3] }, 0.004);
      br.box(1.3, 0.62, 0.03, '#f4ecd4', 'canvas', { p: [sd * 2.05, 5.95 + 0.33, 7.25] }, 0.004);
      br.box(0.06, 0.04, 1.96, '#ffffff', 'teak', { p: [sd * 2.68, 5.95 + 0.66, 6.3] }, 0.008);
      br.sph(0.05, '#ffffff', 'brass', { p: [sd * 2.68, 5.95 + 0.75, 7.2] }, 8, 6);
      br.sph(0.045, sd < 0 ? '#e0201a' : '#20c040', 'glassWarm', { p: [sd * 2.7, 5.95 + 0.82, 6.9] }, 8, 6); // nav lights
    }
  }
  if (lod === 0) {
    // roof of the wheelhouse: searchlight, compass platform, antenna
    br.cyl(0.23, 0.23, 0.38, '#2a2a30', 'iron', { p: [0.0, bridgeTop + 0.3, 7.3], r: [Math.PI / 2, 0.0, 0] }, 16);
    br.cyl(0.2, 0.2, 0.02, '#fff6c0', 'glassWarm', { p: [0.0, bridgeTop + 0.3, 7.5], r: [Math.PI / 2, 0, 0] }, 16);
    br.cyl(0.05, 0.07, 0.24, '#2a2a30', 'iron', { p: [0.0, bridgeTop + 0.1, 7.3] }, 8);
    br.box(1.2, 0.04, 0.7, '#ffffff', 'teak', { p: [0, bridgeTop + 0.02 + 0.0, 5.8] }, 0.01);
    for (const x of [-0.45, 0.45]) br.cyl(0.035, 0.035, 0.5, '#ffffff', 'brass', { p: [x, bridgeTop + 0.26, 7.0] }, 8);
    br.rod([-0.45, bridgeTop + 0.5, 7.0], [0.45, bridgeTop + 0.5, 7.0], 0.025, '#ffffff', 'brass', 6);
    br.box(0.8, 0.28, 0.02, '#e8dcc0', 'canvas', { p: [0, bridgeTop + 0.28, 7.02] }, 0.004);
  }
  rigid.add(br.build());
  const compass = binnacle();
  compass.group.scale.setScalar(0.42);
  compass.group.position.set(0, bridgeTop + 0.02, 5.8);
  if (lod === 0) rigid.add(compass.group);

  // roof fittings: skylights, ventilators
  if (lod <= 1) {
    const sk = new Parts();
    sk.ao = null;
    for (const z of [-8.0, -4.5, -1.2])
      for (const sx of [-1, 1]) {
        sk.box(0.5, 0.22, 1.2, '#f4efe4', 'paint', { p: [sx * 1.25, 5.97 + 0.11, z] }, 0.02);
        sk.box(0.4, 0.04, 1.05, '#ffffff', 'glass', { p: [sx * 1.25, 5.97 + 0.235, z] }, 0.01);
      }
    for (const z of [-12.6, 9.0]) for (const sx of [-1, 1]) sk.box(0.5, 0.26, 0.6, '#f4efe4', 'paint', { p: [sx * 1.0, 4.62 + 0.13, z - (z > 0 ? 0.6 : 0)] }, 0.02);
    rigid.add(sk.build());
  }
  if (lod === 0) {
    const vents = new THREE.Group();
    for (const [x, z, a] of [[1.3, 8.6, 0.6], [-1.3, 8.6, -0.6], [1.25, -12.8, 2.6], [-1.25, -12.8, -2.6]] as [number, number, number][]) {
      const cv = new THREE.Group();
      const v = (cowlVent({ turn: a }) as PropObj).group;
      v.scale.setScalar(0.62);
      cv.add(v);
      cv.position.set(x, 4.62, z);
      vents.add(cv);
    }
    rigid.add(vents);
  }

  // ------------------------------------------------------------------ fore & aft decks: hatches, derricks, capstans, bollards, anchors
  const deckFit = new Parts();
  deckFit.ao = null;
  const hatches: [number, number][] = [[0, 12.5], [0, 14.1], [0, -16.0]];
  if (lod <= 1)
    for (const [x, z] of hatches) {
      const y = deckY(z);
      deckFit.box(1.15, 0.2, 1.1, '#d8c9a0', 'canvas', { p: [x, y + 0.1, z] }, 0.03);
      if (lod === 0) {
        deckFit.box(1.25, 0.06, 1.2, '#6a4423', 'teak', { p: [x, y + 0.03, z] }, 0.01);
        for (const dz of [-0.3, 0, 0.3]) deckFit.box(1.2, 0.025, 0.05, '#6a4423', 'teak', { p: [x, y + 0.215, z + dz] }, 0.006);
        for (const dx of [-0.5, 0.5]) deckFit.box(0.05, 0.025, 1.1, '#6a4423', 'teak', { p: [x + dx, y + 0.215, z] }, 0.006);
      }
    }
  group.add(deckFit.build());
  const deckGroup = new THREE.Group();
  group.add(deckGroup);
  const putDeck = (obj: THREE.Object3D, x: number, z: number, fold = true) => {
    obj.position.set(x, deckY(z), z);
    deckGroup.add(obj);
    if (fold) regPoint(obj);
  };
  if (lod === 0) {
    for (const x of [-0.55, 0.55]) putDeck(capstan().group, x, 15.4);
    putDeck(capstan().group, -0.6, -16.5, false);
    putDeck(capstan().group, 0.6, -16.5, false);
    for (const z of [14.9, 16.4, 12.0]) for (const sd of [-1, 1]) {
      const b = bollard().group;
      putDeck(b, sd * (sideX(tOf(z), 3) - 0.34), z);
    }
    for (const sd of [-1, 1]) {
      const b = bollard().group;
      putDeck(b, sd * 2.35, -15.5, false);
    }
    // anchors in their hawsepipes, on the hull flare
    for (const sd of [-1, 1]) {
      const a = anchor({ size: 0.5 }).group;
      const z = 14.2, t = tOf(z), y = freeboard(t) - 0.7;
      a.position.set(sd * (sideX(t, y) + 0.08), y, z);
      a.rotation.set(0, sd > 0 ? Math.PI / 2 + 0.08 : -Math.PI / 2 - 0.08, 0.0);
      a.rotation.z = 0;
      deckGroup.add(a);
      regPoint(a);
      // hawsepipe: a dark ring
      const hp = new Parts();
      hp.ao = null;
      hp.tor(0.1, 0.03, '#ffffff', 'iron', { p: [sd * (sideX(t, y + 0.5) + 0.02), y + 0.5, z], r: [0, Math.PI / 2, 0] }, 14, 6);
      const hg = hp.build();
      deckGroup.add(hg);
      for (const c of hg.children) regDef(c as THREE.Mesh, false);
    }
    // derricks: a post and a boom each side of the forward hatches
    const dr = new Parts();
    dr.ao = null;
    for (const sd of [-1, 1]) {
      const x = sd * 0.95, z = 13.3, y = deckY(z);
      dr.cyl(0.07, 0.085, 2.6, '#8a8f94', 'paint', { p: [x, y + 1.3, z] }, 8);
      dr.rod([x, y + 1.0, z], [x * 1.6, y + 2.6, z + 1.5], 0.04, '#8a8f94', 'paint', 6);
      dr.rod([x * 1.6, y + 2.6, z + 1.5], [x * 1.6, y + 0.3, z + 1.5], 0.008, '#202024', 'iron', 4);
      dr.sph(0.04, '#ffffff', 'brass', { p: [x, y + 2.62, z] }, 8, 6);
    }
    const drg = dr.build();
    deckGroup.add(drg);
    for (const c of drg.children) regDef(c as THREE.Mesh, false);
    // docking bridge aft
    const db = new Parts();
    db.ao = null;
    const zb = -16.9, yb = deckY(zb) + 0.95;
    db.box(1.9, 0.07, 0.9, '#ffffff', 'teak', { p: [0, yb, zb] }, 0.01);
    for (const sx of [-0.8, 0.8]) for (const sz of [-0.35, 0.35]) db.rod([sx, deckY(zb), zb + sz], [sx, yb, zb + sz], 0.035, '#ffffff', 'iron', 6);
    railing(db, [[-0.95, zb + 0.45], [0.95, zb + 0.45], [0.95, zb - 0.45], [-0.95, zb - 0.45]], yb, { closed: true, step: 0.3, h: 0.42 });
    rigid.add(db.build());
    const dbc = binnacle();
    dbc.group.scale.setScalar(0.4);
    dbc.group.position.set(0, yb + 0.04, zb);
    rigid.add(dbc.group);
  }

  // ------------------------------------------------------------------ masts, crow's nest, yards, rigging
  const foremast = new THREE.Group();
  const mastBase = (z: number) => new THREE.Vector3(0, deckY(z), z);
  const FM = mastBase(10.9);
  const mastParts = (h: number, rBase: number) => {
    const p = new Parts();
    p.ao = null;
    p.cyl(rBase * 0.45, rBase, h, '#efe6cf', 'paint', { p: [0, h / 2, 0] }, 10);
    p.cyl(rBase * 1.25, rBase * 1.25, 0.25, '#2a2a30', 'iron', { p: [0, 0.35, 0] }, 10);
    p.cyl(rBase * 0.3, rBase * 0.4, h * 0.18, '#7a5a34', 'oak', { p: [0, h + h * 0.07, 0] }, 8);
    p.sph(0.07, '#ffffff', 'gold', { p: [0, h + h * 0.17, 0] }, 10, 8);
    if (lod === 0) {
      // crow's nest barrel
      const yN = h * 0.64;
      p.lathe([[0.0, 0.0], [0.34, 0.0], [0.36, 0.05], [0.36, 0.55], [0.33, 0.6], [0.33, 0.55], [0.0, 0.5]], '#ffffff', 'oak', { p: [0, yN, 0] }, 14);
      p.tor(0.35, 0.025, '#ffffff', 'iron', { p: [0, yN + 0.57, 0], r: [Math.PI / 2, 0, 0] }, 14, 6);
      p.tor(0.37, 0.018, '#ffffff', 'iron', { p: [0, yN + 0.22, 0], r: [Math.PI / 2, 0, 0] }, 14, 6);
      // yards with lamps
      for (const [yy, ww] of [[h * 0.8, 1.9], [h * 0.52, 2.5]] as [number, number][]) {
        p.cyl(0.04, 0.04, ww, '#ffffff', 'oak', { p: [0, yy, 0], r: [0, 0, Math.PI / 2] }, 8);
        p.sph(0.05, '#ffffff', 'iron', { p: [ww / 2, yy, 0] }, 6, 5);
        p.sph(0.05, '#ffffff', 'iron', { p: [-ww / 2, yy, 0] }, 6, 5);
      }
      p.sph(0.06, '#ffe8a0', 'glassWarm', { p: [0, h * 0.8 + 0.12, 0] }, 8, 6);
    }
    return p.build();
  };
  const fmH = 10.2;
  foremast.add(mastParts(fmH, 0.17));
  foremast.position.copy(FM);
  group.add(foremast);
  const mm = mastBase(-14.9);
  const mainmast = mastParts(8.4, 0.15);
  mainmast.position.copy(mm);
  if (o.mainmast !== false) group.add(mainmast); // seen dead astern a mast on the centre line stands in front of the funnels: the film drops it
  if (lod === 0 && o.mainmast !== false) {
    // the main's gaff carries the house flag; the ensign flies from the stern staff
    const hf = flag({ kind: 'houseflag', width: 0.8, wind: 1.0 });
    hf.group.scale.setScalar(0.34);
    hf.group.position.set(0.0, mm.y + 5.2, mm.z - 0.2);
    hf.group.rotation.y = Math.PI / 2 + 0.0;
    group.add(hf.group);
    updaters.push((t) => hf.update(t));
  }
  if (o.ensign !== false && lod <= 1) {
    const ens = flag({ kind: 'ensign', width: 1.0, wind: 1.0 });
    ens.group.scale.setScalar(0.5);
    const sz = ZS - 0.1;
    ens.group.position.set(0, deckY(-17.3) - 0.5, sz);
    // the flag blows aft (-z): rotate the +x flutter direction onto -z
    ens.group.rotation.y = Math.PI / 2;
    group.add(ens.group);
    updaters.push((t) => ens.update(t));
  }
  // rigging (static): antenna between the mastheads, funnel-top spreaders, mainmast stays
  const rig = new Parts();
  rig.ao = null;
  if (lod === 0) {
    const mh = new THREE.Vector3(0, mm.y + 8.4 * 1.0, mm.z);
    const stay = (a: THREE.Vector3, b: THREE.Vector3, r = 0.01) => rig.rod([a.x, a.y, a.z], [b.x, b.y, b.z], r, '#1e1e22', 'iron', 4);
    for (const sd of [-1, 1]) stay(mh.clone().add(new THREE.Vector3(0, -0.6, 0)), new THREE.Vector3(sd * 2.5, deckY(-14), mm.z + 0.8));
    stay(mh, new THREE.Vector3(0, 5.2, -17.3));
    // aerial: foremast head to mainmast head, sagging
    const fh = new THREE.Vector3(FM.x, FM.y + fmH * 0.9, FM.z);
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 12; i++) { const k = i / 12; pts.push([0, fh.y + (mh.y - fh.y) * k - Math.sin(k * Math.PI) * 0.45, fh.z + (mh.z - fh.z) * k]); }
    rig.tube(pts, 0.008, '#ffffff', 'iron', { segs: 24, radial: 3 });
    for (const sd of [-1, 1]) for (const dz of [-0.3, 0.3]) stay(new THREE.Vector3(sd * 0.4 * (dz > 0 ? 1 : 0.6), fh.y - 0.2, fh.z), new THREE.Vector3(sd * 0.0, mh.y - 0.2, mh.z), 0.006);
  }
  rigid.add(rig.build());
  // foremast stays follow the fold: lines from the masthead to deck points
  const stayMat = new THREE.MeshStandardMaterial({ color: '#1c1c20', roughness: 0.8 });
  const stayGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4);
  stayGeo.translate(0, 0.5, 0);
  const stays: { mesh: THREE.Mesh; to: THREE.Vector3 }[] = [];
  const stayTargets = lod === 2 ? [] : [new THREE.Vector3(0, deckY(17.2), 17.2), new THREE.Vector3(2.2, deckY(8.5), 8.5), new THREE.Vector3(-2.2, deckY(8.5), 8.5), new THREE.Vector3(1.6, deckY(12.5), 12.5), new THREE.Vector3(-1.6, deckY(12.5), 12.5)];
  for (const to of stayTargets) {
    const mesh = new THREE.Mesh(stayGeo, stayMat);
    mesh.frustumCulled = false;
    group.add(mesh);
    stays.push({ mesh, to });
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _d = new THREE.Vector3();
  const upd = (f: number) => {
    // foremast: pivots forward and sinks with the fold like ship.ts
    foldPoint(FM.x, FM.y, FM.z, f, _a);
    foremast.position.copy(_a);
    foremast.rotation.x = f * 0.5;
    const head = new THREE.Vector3(0, fmH * 0.97, 0).applyEuler(foremast.rotation).add(foremast.position);
    for (const s of stays) {
      foldPoint(s.to.x, s.to.y, s.to.z, f, _b);
      _d.copy(_b).sub(head);
      const len = _d.length();
      s.mesh.position.copy(head);
      s.mesh.scale.set(1, len, 1);
      s.mesh.quaternion.copy(_q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _d.normalize()));
    }
  };

  // ------------------------------------------------------------------ smoke
  const smokeStrength = o.smoke ?? 1;
  const smoke = smokeStrength > 0 ? makeSmoke(funnelTops.slice(0, lod === 0 ? 4 : 3), smokeStrength, seed, lod === 0 ? 44 : 26, [1, 1, 1, 0.35]) : null;
  if (smoke) group.add(smoke.points);

  // ------------------------------------------------------------------ the fold
  let fold = 0;
  const _p = new THREE.Vector3();
  const setFold = (f: number) => {
    fold = f;
    group.traverse((o) => { if (o.userData.sideName) o.visible = f < 0.02; });
    for (const d of defs) {
      const pa = d.geo.attributes.position as THREE.BufferAttribute;
      const arr = pa.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        foldPoint(d.base[i], d.base[i + 1], d.base[i + 2], f, _p);
        arr[i] = _p.x; arr[i + 1] = _p.y; arr[i + 2] = _p.z;
      }
      pa.needsUpdate = true;
      if (d.normals) d.geo.computeVertexNormals();
    }
    for (const pd of pointDefs) {
      foldPoint(pd.base.x, pd.base.y, pd.base.z, f, _p);
      pd.obj.position.copy(_p);
    }
    upd(f);
  };

  // ------------------------------------------------------------------ lights + update
  const lampMats: THREE.MeshStandardMaterial[] = [];
  for (const [, m] of wallMats) lampMats.push(m);
  const setLights = (k: number | boolean) => {
    const v = typeof k === 'boolean' ? (k ? 1 : 0.4) : k;
    for (const m of lampMats) m.emissiveIntensity = 0.12 + 0.9 * v;
  };
  setLights(o.lit ? 1 : 0.4);
  const update = (t: number) => {
    for (const u of updaters) u(t);
    smoke?.update(t);
  };
  group.traverse((ob) => {
    const m = ob as THREE.Mesh;
    if (m.isMesh && !m.userData.noShadow) { m.castShadow = m.castShadow || !(m.material as THREE.Material).transparent; m.receiveShadow = true; }
  });
  setFold(0);
  update(0);
  void fold;
  void _v;
  return {
    group,
    setFold,
    hullTop: H0,
    bowZ: () => ZS + SHIP_L,
    foremast,
    update,
    setLights,
    funnelTops,
    lod,
    wheelhouse: new THREE.Vector3(0, 6.5, 6.6),
    deckY,
    dispose() {
      group.traverse((ob) => {
        const m = ob as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    },
  };
}

// ------------------------------------------------------------------------------------------ smoke (particles, pure function of t)
function makeSmoke(tops: THREE.Vector3[], strength: number, seed: number, perFunnel: number, power: number[]) {
  const N = tops.length * perFunnel;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const alpha = new Float32Array(N);
  const shade = new Float32Array(N);
  const rot = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));
  geo.setAttribute('aRot', new THREE.BufferAttribute(rot, 1));
  const r = rng(seed * 101 + 3);
  const ph = Array.from({ length: N }, () => ({ p: r(), a: r() * 6.28, k: 0.6 + r() * 0.8, s: r() }));
  const life = 4.2;
  const uniforms = { uScale: { value: 800 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float aSize; attribute float aAlpha; attribute float aShade; attribute float aRot; uniform float uScale;
      varying float vA; varying float vS; varying float vR;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; vA = aAlpha; vS = aShade; vR = aRot;
        gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 480.0); }`,
    fragmentShader: `varying float vA; varying float vS; varying float vR;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 q = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); q = mat2(c,-s,s,c) * q;
        float r = length(q) * 2.0;
        float nz = n(q*5.0 + vR*7.0)*0.55 + n(q*11.0 - vR*3.0)*0.3;
        float a = smoothstep(1.0, 0.35, r + (nz-0.4)*0.55);
        if (a <= 0.01) discard;
        // painted puff: light from the upper left, banded into three soft tones
        float lit = clamp(0.62 - q.x*0.5 + q.y*0.75 + (nz-0.4)*0.4, 0.0, 1.0);
        lit = floor(lit*3.0 + 0.5)/3.0*0.7 + lit*0.3;
        vec3 dark = vec3(0.12,0.115,0.12), light = vec3(0.62,0.6,0.58);
        vec3 col = mix(dark, light, clamp(lit*0.8 + vS*0.5, 0.0, 1.0));
        gl_FragColor = vec4(col, a * vA);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.layers.set(1);
  points.renderOrder = 5;
  points.onBeforeRender = (renderer, _s, camera) => {
    const rt = renderer.getRenderTarget();
    const h = rt ? rt.height : renderer.domElement.height;
    uniforms.uScale.value = h / (2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360));
  };
  const order = Array.from({ length: N }, (_, i) => i);
  const age = new Float32Array(N);
  const update = (t: number) => {
    for (let f = 0; f < tops.length; f++)
      for (let k = 0; k < perFunnel; k++) {
        const i = f * perFunnel + k;
        const q = ph[i];
        const a = (((t / life + k / perFunnel + q.p * 0.15) % 1) + 1) % 1; // 0..1 age
        age[i] = a;
        const s = a * life;
        const top = tops[f];
        const wob = Math.sin(s * 1.7 + q.a) * 0.25 * s * 0.5;
        // blown aft (-z) with the ship's way, rising and then levelling off
        pos[i * 3] = top.x + wob * 0.6 + Math.sin(q.a * 3) * 0.2 * a;
        pos[i * 3 + 1] = top.y + 1.5 * s * (1 - 0.1 * s) + 0.2;
        pos[i * 3 + 2] = top.z - 0.4 - 2.6 * s * (0.6 + 0.4 * q.k) + Math.cos(s * 1.3 + q.a) * 0.15 * s;
        size[i] = (0.55 + 3.3 * Math.pow(a, 0.7)) * (0.8 + 0.4 * q.s) * (0.6 + 0.4 * power[f]);
        alpha[i] = strength * power[f] * 0.85 * Math.min(1, a * 9) * (1 - Math.pow(a, 1.8));
        shade[i] = 0.12 + 0.6 * a;
        rot[i] = q.a + a * 1.2 * (q.s > 0.5 ? 1 : -1);
      }
    // oldest first so younger puffs draw over them
    order.sort((x, y) => age[y] - age[x]);
    const sp = geo.attributes.position as THREE.BufferAttribute;
    const tmp = { p: new Float32Array(pos), s: new Float32Array(size), a: new Float32Array(alpha), sh: new Float32Array(shade), r: new Float32Array(rot) };
    order.forEach((src, dst) => {
      sp.setXYZ(dst, tmp.p[src * 3], tmp.p[src * 3 + 1], tmp.p[src * 3 + 2]);
      size[dst] = tmp.s[src]; alpha[dst] = tmp.a[src]; shade[dst] = tmp.sh[src]; rot[dst] = tmp.r[src];
    });
    sp.needsUpdate = true;
    for (const k of ['aSize', 'aAlpha', 'aShade', 'aRot']) (geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  };
  return { points, update };
}
