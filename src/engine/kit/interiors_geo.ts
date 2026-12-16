// Low-level geometry helpers for the interiors kit: world-metre UV projection, textured boxes/cylinders/tubes, glow sprites, label planes,
// a static-geometry baker. No dependency on the rest of the kit (so interiors.ts and interiors_items.ts can both import it).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MatSpec } from './interiors_tex';

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export type Mat = MatSpec | THREE.Material;

export function rngf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T,>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length) % a.length];
export const range = (r: () => number, a: number, b: number) => a + (b - a) * r();

const isSpec = (m: Mat): m is MatSpec => (m as MatSpec).tile !== undefined && (m as MatSpec).material !== undefined;
export const matOf = (m: Mat): THREE.Material => (isSpec(m) ? m.material : m);
const hash3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** Box-projected UVs in world metres / tile (per triangle so cylinders/extrusions don't seam inside a face). Mutates and returns g (non-indexed). */
export function projectUV(g0: THREE.BufferGeometry, tile: number, ox = 0, oy = 0, rot = false) {
  const g = g0.index ? g0.toNonIndexed() : g0;
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const q = k === 0 ? a : k === 1 ? b : c;
      let u: number, v: number;
      if (ax >= ay && ax >= az) { u = q.z * Math.sign(n.x || 1); v = q.y; }
      else if (ay >= az) { u = q.x; v = q.z * Math.sign(n.y || 1); }
      else { u = q.x * Math.sign(n.z || 1); v = q.y; }
      if (rot) [u, v] = [v, u];
      uv[(i + k) * 2] = (u + ox) / tile;
      uv[(i + k) * 2 + 1] = (v + oy) / tile;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** cylinder UVs: u around (metres of arc / tile), v along y */
export function cylUV(g: THREE.BufferGeometry, r: number, tile: number) {
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < p.count; i++) {
    const ang = Math.atan2(p.getX(i), p.getZ(i));
    uv.setXY(i, (ang * r) / tile, p.getY(i) / tile);
  }
  uv.needsUpdate = true;
  return g;
}

export interface PartOpts {
  cast?: boolean;
  receive?: boolean;
  /** UV rotated 90 degrees (wood grain vertical) */
  rot?: boolean;
  /** layer 1: not part of the ink pass (glass, light shafts, glows) */
  overlay?: boolean;
  keep?: boolean;
}
export function finish(mesh: THREE.Mesh, parent?: THREE.Object3D, o: PartOpts = {}) {
  mesh.castShadow = o.cast ?? true;
  mesh.receiveShadow = o.receive ?? true;
  if (o.overlay) mesh.layers.set(1);
  if (o.keep) mesh.userData.keep = true;
  parent?.add(mesh);
  return mesh;
}
export function part(geo: THREE.BufferGeometry, mat: Mat, x = 0, y = 0, z = 0, parent?: THREE.Object3D, o: PartOpts = {}) {
  let g = geo;
  if (isSpec(mat)) g = projectUV(geo, mat.tile, hash3(x, y, z) * mat.tile * 4, hash3(z, x, y) * mat.tile * 4, o.rot);
  const m = new THREE.Mesh(g, matOf(mat));
  m.position.set(x, y, z);
  return finish(m, parent, o);
}
export function wbox(w: number, h: number, d: number, mat: Mat, x = 0, y = 0, z = 0, parent?: THREE.Object3D, o: PartOpts = {}) {
  // a slender upright (mullion, jamb, post): run the texture grain / brushing along its length. Across a 4-12 px wide bar the same
  // streaks read as a zipper of horizontal rows (and shimmer when the camera moves); along it they average out in the mip chain.
  if (o.rot === undefined && h >= 3 * Math.max(w, d)) o = { ...o, rot: true };
  return part(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent, o);
}
export function wcyl(rt: number, rb: number, h: number, mat: Mat, x = 0, y = 0, z = 0, seg = 20, parent?: THREE.Object3D, o: PartOpts = {}) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1);
  const m = new THREE.Mesh(isSpec(mat) ? cylUV(g, Math.max(rt, rb), mat.tile) : g, matOf(mat));
  m.position.set(x, y, z);
  return finish(m, parent, o);
}
export function wsph(r: number, mat: Mat, x = 0, y = 0, z = 0, parent?: THREE.Object3D, o: PartOpts = {}, ws = 18, hs = 12) {
  return part(new THREE.SphereGeometry(r, ws, hs), mat, x, y, z, parent, o);
}
export function wtor(R: number, r: number, mat: Mat, x = 0, y = 0, z = 0, parent?: THREE.Object3D, o: PartOpts = {}, seg = 28) {
  return part(new THREE.TorusGeometry(R, r, 10, seg), mat, x, y, z, parent, o);
}
/** lathe a profile [radius, y] pairs into a vase/lamp/bell/dome */
export function wlathe(profile: [number, number][], mat: Mat, x = 0, y = 0, z = 0, parent?: THREE.Object3D, o: PartOpts = {}, seg = 28) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, matOf(mat));
  m.position.set(x, y, z);
  return finish(m, parent, o);
}
/** a tube along a smooth path (pipes, cables, rope, rails) */
export function wtube(pts: THREE.Vector3[], radius: number, mat: Mat, parent?: THREE.Object3D, o: PartOpts & { radial?: number; closed?: boolean; seg?: number } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts, o.closed ?? false, 'catmullrom', 0.2);
  const len = curve.getLength();
  const g = new THREE.TubeGeometry(curve, o.seg ?? Math.max(8, Math.round(len * 10)), radius, o.radial ?? 8, o.closed ?? false);
  if (isSpec(mat)) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / mat.tile, (uv.getY(i) * radius * 6.283) / mat.tile);
  }
  const m = new THREE.Mesh(g, matOf(mat));
  return finish(m, parent, o);
}
/** a straight pipe between two points */
export function wpipe(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: Mat, parent?: THREE.Object3D, seg = 14, o: PartOpts = {}) {
  const d = b.clone().sub(a);
  const len = d.length();
  const m = wcyl(r, r, len, mat, 0, 0, 0, seg, parent, o);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}
/** extruded 2D shape (x,y in metres) with optional bevel */
export function wextrude(shape: THREE.Shape, depth: number, mat: Mat, x = 0, y = 0, z = 0, parent?: THREE.Object3D, bevel = 0, o: PartOpts = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 16 });
  g.translate(0, 0, -depth / 2);
  return part(g, mat, x, y, z, parent, o);
}

/** emissive paint: lamps, glass bulbs, furnace doors. Values above 1 read as light through the bloom pass. */
export function emissive(color: string, intensity = 2, base = '#222') {
  const m = new THREE.MeshStandardMaterial({ color: base, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness: 0.5 });
  return m;
}

// ------------------------------------------------------------------ overlays (layer 1: not in the ink pass)
const FLAT_N = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
export function noInk(o: THREE.Mesh) {
  o.userData.normalMaterial = FLAT_N;
  return o;
}
let glowTex: THREE.Texture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
/** an additive halo around a light source (layer 1). size in metres, intensity scales the colour (above 1 reads as bloom) */
export function glow(color: string, size: number, intensity = 1, x = 0, y = 0, z = 0, parent?: THREE.Object3D) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(color).multiplyScalar(intensity), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const s = new THREE.Sprite(m);
  s.scale.set(size, size, 1);
  s.position.set(x, y, z);
  s.layers.set(1);
  s.userData.glow = true;
  parent?.add(s);
  return s;
}

// ------------------------------------------------------------------ canvas helpers
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}
/** a flat sign/label/picture plane (a MeshStandard with the painted canvas: it takes the room's light) */
export function picturePlane(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, px = 512, o: { emissive?: number; rough?: number } = {}) {
  const tex = canvasTex(px, Math.round((px * h) / w), draw);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: o.rough ?? 0.7 });
  if (o.emissive) {
    mat.emissiveMap = tex;
    mat.emissive = new THREE.Color(1, 1, 1);
    mat.emissiveIntensity = o.emissive;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}
export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
export const FONT = `900 %spx CapSans, Inter, sans-serif`;
export const fontPx = (px: number) => FONT.replace('%s', String(Math.round(px)));

// ------------------------------------------------------------------ static baking
/** Merge every static opaque mesh under `root` that shares a material into one mesh (a room of 1500 boxes becomes ~60 draw calls).
 *  Meshes flagged userData.keep, layer-1 overlays, skinned, vertex-coloured or array-material meshes are left alone. Call once, after building. */
export function bake(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean; norm?: THREE.Material }>();
  const doomed: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.keep || !m.layers.isEnabled(0) || m.layers.isEnabled(1) || Array.isArray(m.material) || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
    // an ancestor flagged keep (an animated assembly) stays whole
    for (let p = m.parent; p && p !== root; p = p.parent) if (p.userData.keep) return;
    const mat = m.material as THREE.Material;
    if ((mat as THREE.MeshStandardMaterial).vertexColors || mat.transparent || m.userData.normalMaterial || !m.visible) return;
    const key = `${mat.uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}`;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    let e = groups.get(key);
    if (!e) groups.set(key, (e = { mat, geos: [], cast: m.castShadow, recv: m.receiveShadow }));
    e.geos.push(g);
    doomed.push(m);
  });
  for (const m of doomed) m.parent?.remove(m);
  let n = 0;
  for (const e of groups.values()) {
    const geo = e.geos.length === 1 ? e.geos[0] : mergeGeometries(e.geos, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, e.mat);
    mesh.castShadow = e.cast;
    mesh.receiveShadow = e.recv;
    mesh.userData.baked = true;
    root.add(mesh);
    n++;
  }
  return { meshes: doomed.length, merged: n };
}
