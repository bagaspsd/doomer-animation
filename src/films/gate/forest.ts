// THE UNTOUCHED GREEN FOREST of 2026 (the "nobody ever sailed west" payoff): rolling hills, layered cel-shaded trees, a meadow clearing with a stream,
// ferns, flowers, butterflies, birds, light shafts, mist and a herd of grazing deer. Grounded, procedural 3D, every motion a pure function of t.
//
//   import { Forest, FOREST_CAMS } from './forest';
//   bindKit(materials); installToonLighting();                    // before building
//   const forest = new Forest();                                  // build once (a few seconds)
//   scene.add(forest.group); core.collect(scene);                 // collect LAST
//   per frame: forest.update(t, camera);  forest.light(rig.hemi, rig.key, rig.fog, focus, shadowHalfSize);
//              core.view(scene, 1, { clear: forest.clear(), ... }); core.finish({ ...DEFAULT_GRADE, ...forest.grade() });
//   cameras:   const cs = forest.cam('whipArrival', u)   // u = seconds since the shot started -> CamState (see FOREST_CAMS)
//
// WORLD (metres, +y up, camera side = +z): a meadow clearing centred at (0, -10) (radius ~20) ringed by forest and hills; the stream runs from the far
// left-back across the right of the meadow towards the camera (x ~ 11); the herd grazes at x -7..7, z -17..-5.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ATMOS, AtmosphereSpec, BirdFlock, ExteriorKit, fogPuffs, injectSway, LightShafts, Motes, noise3, PuffField, scatter, Terrain } from '../../engine/kit/exteriors';
import { CamState } from '../../engine/kit/camera';
import { REF_CAMERA, profileFromSpeedTable } from '../../engine/kit/camera_ref';
import { Parts } from '../../engine/kit/props';
import { canvasTexture } from '../../engine/paint';
import { lerp, rng } from '../../engine/util';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2, TAU = Math.PI * 2;
const sm = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const cl = (x: number) => Math.max(0, Math.min(1, x));
export interface Prop { group: THREE.Group; update(t: number, cam?: THREE.Camera): void }
const shadowed = <T extends THREE.Object3D>(o: T, cast = true) => { o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = cast; me.receiveShadow = true; } }); return o; };
const clearInk = () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });

export const FOREST_SKY: AtmosphereSpec = {
  ...ATMOS.golden,
  zenith: '#3b88e8', mid: '#8cc8f6', horizon: '#fff0cc', below: '#8ac0d8', horizonWidth: 0.34,
  sun: { az: 118, el: 24, col: '#fff2c4', size: 0.04, glow: 0.9, rays: 0.4 },
  cloud: { cover: 0.3, scale: 2.0, lit: '#fffaf0', mid: '#ffeedd', shade: '#a8bfe6', high: 0.5, speed: 0.02 },
  haze: { col: '#e6f4e0', density: 0.0016 },
  light: { key: '#ffe2ae', keyI: 3.1, hemiSky: '#d2e8ff', hemiGround: '#b8d878', hemiI: 1.35 },
  grade: { exposure: 0.99, sat: 1.2, contrast: 1.05, lift: 0.05, warm: 0.01 },
};

// ---------------------------------------------------------------------------------------------------------- layout
const MEADOW = { x: 0, z: -10, rx: 21, rz: 17 };
/** stream centre line x at depth z (it flows towards the camera, +z) and its water surface height */
export const streamX = (z: number) => 11.5 + 3.4 * Math.sin(z * 0.075 + 0.6) + 0.06 * z;
const streamY = (z: number) => 0.0 - 0.012 * z;
const STREAM_W = 1.9;
const meadowMask = (x: number, z: number) => 1 - sm(0.82, 1.18, Math.hypot((x - MEADOW.x) / MEADOW.rx, (z - MEADOW.z) / MEADOW.rz));
const streamD = (x: number, z: number) => Math.abs(x - streamX(z)) * Math.cos(Math.atan(0.3));

export const FOREST = {
  herd: V(0, 0, -10),
  spot: V(7.4, 0, -3.2), // free anchor spot for a later prop / plaque (flat meadow edge near the stream)
};

// ---------------------------------------------------------------------------------------------------------- cameras
export interface ForestCam { name: string; dur: number; note: string; rig: (u: number, F: Forest) => CamState }
const cs = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, focus: number, aperture = 0.1, roll = 0): CamState => ({ pos, tgt, fov, roll, focus, aperture });
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
const lerpCS = (a: CamState, b: CamState, k: number): CamState => ({ pos: lerpV(a.pos, b.pos, k), tgt: lerpV(a.tgt, b.tgt, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll, b.roll, k), focus: lerp(a.focus, b.focus, k), aperture: lerp(a.aperture, b.aperture, k) });
const decay = profileFromSpeedTable(REF_CAMERA.speedCurve.decay);
const drift = profileFromSpeedTable(REF_CAMERA.speedCurve.drift);
const bell = profileFromSpeedTable(REF_CAMERA.speedCurve.bell);

export const FOREST_CAMS: Record<string, ForestCam> = {
  /** whip-pan arrival from the east: the aim starts 64 deg to the RIGHT (east) of the herd, already at 0.9 x peak whip speed, decays over 1.15 s, then a slow push-in */
  whipArrival: {
    name: 'whip-pan arrival (from the east)', dur: 4, note: 'camera on the meadow edge; aim starts 64 deg right (east, high over the treeline) already at ~0.9 x peak speed, decelerates over 1.15 s onto the herd (pan = west), 2.7 deg roll that eases out, then a slow push-in; fov 58 -> 44',
    rig: (u, F) => {
      const k = decay(cl(u / 1.15)); const h = F.anchors.herd;
      const base = V(h.x + 2.5, 1.5, h.z + 17); base.y = F.groundY(base.x, base.z) + 1.5;
      const yaw = 1.12 * (1 - k); // radians still to go (positive = aim to the right/east)
      const aim = V(h.x - 0.5, 1.0, h.z);
      const dir = aim.clone().sub(base); const r = Math.hypot(dir.x, dir.z); const a = Math.atan2(dir.x, -dir.z) + yaw;
      const tgt = V(base.x + Math.sin(a) * r, lerp(2.6, 1.0, k), base.z - Math.cos(a) * r);
      const push = drift(cl((u - 0.6) / 3.4));
      return cs(lerpV(base, V(h.x + 2.0, 1.4, h.z + 12.6), push), tgt, lerp(58, 44, cl(u / 4)), 14, 0.12, -0.047 * (1 - k));
    },
  },
  /** slow push through the trees: starts behind ferns and trunks inside the tree line, glides out across the meadow towards the deer */
  pushThroughTrees: {
    name: 'slow push through the trees', dur: 7, note: 'camera low (1.3 m) among trunks at the tree line, glides 22 m forward past ferns towards the herd with a small arc; fov 52 -> 38; drift profile',
    rig: (u, F) => {
      const k = drift(cl(u / 7)), h = F.anchors.herd;
      const p0 = V(-15.0, 1.25, 26.5), p1 = V(-3.8, 1.35, 7.0);
      const pos = lerpV(p0, p1, k); pos.x += Math.sin(k * Math.PI) * 1.4; pos.y = F.groundY(pos.x, pos.z) + 1.3;
      const tgt = lerpV(V(h.x - 2.5, 1.0, h.z + 1.5), V(h.x - 0.4, 0.95, h.z + 0.5), k);
      return cs(pos, tgt, lerp(52, 38, k), lerp(26, 12, k), 0.2, 0.012 * Math.sin(k * Math.PI));
    },
  },
  /** tracking pan alongside the grazing herd */
  deerTrack: {
    name: 'deer tracking pan', dur: 5.5, note: 'dolly left to right at 1.1 m, 10 m in front of the herd (stream and trees behind), aim leads the herd; fov 46; bell profile; 1 deg roll',
    rig: (u, F) => {
      const k = bell(cl(u / 5.5)), h = F.anchors.herd;
      const x = lerp(-13, 7.5, k);
      return cs(V(x, 1.15, h.z + 11.0), V(x + 5.2, 1.0, h.z - 1.0), 46, 11, 0.16, 0.014 * Math.sin(cl(u / 5.5) * Math.PI));
    },
  },
  /** very slow last hold on the herd (push + drift) */
  deerHold: {
    name: 'deer hold (gentle push-in)', dur: 8, note: 'very slow push 3 m over 8 s at 1.0 m height on a stag and two does; fov 40 -> 34',
    rig: (u, F) => { const k = drift(cl(u / 8)), d = F.anchors.deer[0], e = F.anchors.deer[2]; const mid = V((d.x + e.x) / 2, 0.95, (d.z + e.z) / 2); return lerpCS(cs(V(mid.x - 3.5, 1.05, mid.z + 11.0), mid, 44, 11.5, 0.1), cs(V(mid.x - 2.2, 1.0, mid.z + 7.6), mid, 36, 8, 0.1), k); },
  },
  /** a high wide look from the front: forest ring, hills, meadow, stream, herd */
  overview: { name: 'overview', dur: 4, note: 'raised wide look over the meadow from the camera side', rig: () => cs(V(-3, 10, 19), V(2, 2, -14), 58, 34, 0.04) },
};

// ---------------------------------------------------------------------------------------------------------- tree geometry (merged, vertex-coloured, instanced)
function paintBy(g: THREE.BufferGeometry, f: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => THREE.Color) {
  const p = g.attributes.position, n = g.attributes.normal; const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const nonIdx = (g: THREE.BufferGeometry) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') o.deleteAttribute(k); if (!o.attributes.normal) o.computeVertexNormals(); return o; };
const C = (h: string) => new THREE.Color(h);
const mix = (a: THREE.Color, b: THREE.Color, k: number) => a.clone().lerp(b, Math.max(0, Math.min(1, k)));
/** a lumpy leaf mass: displaced icosphere painted dark underneath, lit on top, light speckle by noise */
function leafBlob(rad: number, sy: number, seed: number, detail: number, cols: { lo: string; mid: string; hi: string }, at: [number, number, number], rotY = 0) {
  const g0 = new THREE.IcosahedronGeometry(rad, detail); g0.deleteAttribute('uv'); g0.deleteAttribute('normal'); const g = mergeVertices(g0, 1e-4);
  const p = g.attributes.position; const v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 0.84 + 0.32 * noise3(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6, seed); v.multiplyScalar(n); v.y *= sy; p.setXYZ(i, v.x, v.y, v.z); }
  g.rotateY(rotY); g.computeVertexNormals();
  const lo = C(cols.lo), mid = C(cols.mid), hi = C(cols.hi);
  const out = nonIdx(g);
  paintBy(out, (x, y, z, nx, ny, nz) => {
    const h = (y / (rad * sy) + 1) * 0.5; const sp = noise3(x * 3.1 + seed, y * 3.1, z * 3.1, seed + 7);
    const lit = Math.max(0, Math.min(1, h * 0.75 + ny * 0.35 + (sp - 0.5) * 0.5 + 0.0 * nx * nz));
    return lit < 0.5 ? mix(lo, mid, lit * 2) : mix(mid, hi, (lit - 0.5) * 2);
  });
  out.translate(...at);
  return out;
}
function barkTube(pts: [number, number, number][], r0: number, r1: number, cols: [string, string], radial = 8, seg = 14) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal');
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const p = g.attributes.position; const n = g.attributes.normal; const ring = radial + 1;
  // taper: scale each ring about its curve point
  for (let i = 0; i < p.count; i++) { const s = Math.floor(i / ring); const u = s / seg; const c = curve.getPointAt(u); const r = lerp(r0, r1, u); p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r); }
  void n; g.computeVertexNormals();
  const a = C(cols[0]), b = C(cols[1]); const out = nonIdx(g);
  const top = pts[pts.length - 1][1], bot = pts[0][1];
  paintBy(out, (x, y, z) => mix(a, b, (y - bot) / Math.max(0.01, top - bot) * 0.9 + 0.1 * noise3(x * 4, y * 2, z * 4, 3)));
  return out;
}
const rootFlare = (r: number, h: number, col: string) => { const g = new THREE.CylinderGeometry(r * 0.62, r * 1.5, h, 9, 1, true); g.translate(0, h / 2 - 0.1, 0); const c = C(col); return paintBy(nonIdx(g), (_x, y) => c.clone().multiplyScalar(0.7 + 0.3 * (y / h))); };

/** broadleaf tree: bent trunk, three spreading limbs, a stack of four flat canopy layers (dark skirts, bright tops) */
function oakGeo(seed: number, H: number, detail: number) {
  const r = rng(seed * 31 + 4); const parts: THREE.BufferGeometry[] = [];
  const lean = (r() - 0.5) * 0.7;
  parts.push(barkTube([[0, -0.2, 0], [lean * 0.2, H * 0.28, 0.1], [lean * 0.5, H * 0.52, -0.1], [lean * 0.7, H * 0.7, 0]], 0.5, 0.2, ['#4a3020', '#7a5a38'], 8, 12));
  parts.push(rootFlare(0.5, 0.9, '#4a3020'));
  const cx = lean * 0.7;
  const layers = [{ y: H * 0.56, R: 3.1, n: 6, s: 1.5 }, { y: H * 0.7, R: 2.6, n: 6, s: 1.5 }, { y: H * 0.84, R: 1.8, n: 5, s: 1.3 }, { y: H * 0.97, R: 0.9, n: 3, s: 1.2 }];
  layers.forEach((L, li) => {
    const a0 = r() * TAU;
    for (let i = 0; i < L.n; i++) {
      const a = a0 + (i / L.n) * TAU + (r() - 0.5) * 0.4, d = L.R * (0.55 + 0.4 * r()) * (li === 3 ? 0.4 : 1);
      const at: [number, number, number] = [cx + Math.cos(a) * d, L.y + (r() - 0.5) * 0.5, Math.sin(a) * d];
      if (li < 2) parts.push(barkTube([[cx * 0.9, H * 0.5 + li * 0.5, 0], [(cx + at[0]) * 0.5, at[1] - 1.2, at[2] * 0.5], [at[0] * 0.8 + cx * 0.2, at[1] - 0.4, at[2] * 0.8]], 0.15, 0.07, ['#4a3020', '#6a4a2c'], 5, 5));
      parts.push(leafBlob(L.s * (0.8 + 0.4 * r()), 0.72, seed * 7 + li * 13 + i, detail, { lo: '#1f6a3c', mid: '#46a844', hi: li % 2 ? '#a6e050' : '#8ed84a' }, at, r() * TAU));
    }
  });
  parts.push(leafBlob(1.7, 0.7, seed + 99, detail, { lo: '#2a7e44', mid: '#55b84a', hi: '#b6ea58' }, [cx, H * 0.98, 0]));
  return mergeGeometries(parts, false)!;
}
/** spruce: tiers of scalloped drooping skirts, dark below and bright at the tips */
function spruceGeo(seed: number, H: number) {
  const r = rng(seed * 17 + 2); const parts: THREE.BufferGeometry[] = [];
  parts.push(barkTube([[0, -0.2, 0], [0.03, H * 0.3, 0], [0, H * 0.8, 0]], 0.34, 0.08, ['#3e2a1c', '#5e4228'], 7, 8));
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1), y0 = 1.3 + f * (H - 3.6), R = lerp(2.4, 0.55, f), th = lerp(2.5, 1.5, f);
    const seg = 16, ring: number[] = []; const pos: number[] = [], idx: number[] = [];
    pos.push(0, y0 + th, 0);
    for (let k = 0; k < 2; k++) for (let a = 0; a < seg; a++) {
      const an = (a / seg) * TAU + i * 0.4; const sc = 1 + 0.18 * Math.sin(an * 5 + i) + 0.07 * (r() - 0.5);
      const rr = k === 0 ? R * 0.62 * sc : R * sc; const yy = k === 0 ? y0 + th * 0.36 : y0 + (a % 2 ? -0.28 : 0.0) - 0.0;
      pos.push(Math.cos(an) * rr, yy, Math.sin(an) * rr);
    }
    for (let a = 0; a < seg; a++) { const b = (a + 1) % seg; idx.push(0, 1 + a, 1 + b); idx.push(1 + a, 1 + seg + a, 1 + seg + b); idx.push(1 + a, 1 + seg + b, 1 + b); }
    ring.length = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const n = nonIdx(g); n.computeVertexNormals();
    const lo = C('#16573a'), mid = C('#2f8a4a'), hi = C('#86d062');
    paintBy(n, (x, y, z) => { const h = (y - y0) / th; const sp = noise3(x * 2.6, y * 1.4, z * 2.6, seed); const rad = Math.hypot(x, z) / R; return mix(mix(lo, mid, h * 1.4 + (sp - 0.5) * 0.4), hi, Math.max(0, h * 0.9 + rad * 0.15 - 0.45) * 1.3); });
    parts.push(n);
    // underside cap so the skirt is closed from below
    const cap = new THREE.CircleGeometry(R * 0.98, seg); cap.rotateX(HP); cap.translate(0, y0 - 0.04, 0);
    const lc = C('#0f4a30'); parts.push(paintBy(nonIdx(cap), () => lc));
  }
  return mergeGeometries(parts, false)!;
}
/** birch: white trunk with dark marks, a light airy canopy of small bright blobs */
function birchGeo(seed: number, H: number, detail: number) {
  const r = rng(seed * 23 + 8); const parts: THREE.BufferGeometry[] = [];
  const lean = (r() - 0.5) * 0.8;
  const trunk = barkTube([[0, -0.1, 0], [lean * 0.25, H * 0.3, 0.05], [lean * 0.6, H * 0.6, -0.05], [lean, H * 0.88, 0]], 0.2, 0.08, ['#f2eee0', '#e9e4d2'], 7, 12);
  const wc = C('#fdfaf0'), dk = C('#2b2622');
  paintBy(trunk, (x, y, z) => { const m = noise3(x * 9, y * 5, z * 9, seed); return m > 0.66 ? dk : wc.clone().multiplyScalar(0.92 + 0.08 * m); });
  parts.push(trunk);
  for (let i = 0; i < 6; i++) { const a = r() * TAU, d = 0.9 + r() * 1.2, y = H * (0.7 + 0.25 * r()); parts.push(leafBlob(1.05 + r() * 0.5, 0.8, seed * 5 + i, detail, { lo: '#4ea848', mid: '#8acd4c', hi: '#d3f06a' }, [lean * 0.8 + Math.cos(a) * d, y, Math.sin(a) * d], r() * TAU)); }
  parts.push(leafBlob(1.3, 0.8, seed + 77, detail, { lo: '#58b24c', mid: '#98d853', hi: '#e0f574' }, [lean, H * 1.0, 0]));
  return mergeGeometries(parts, false)!;
}
/** a fern: 9 drooping fronds (curved leaf ribbons with a jagged edge), dark at the root and bright at the tips */
function fernGeo(seed: number) {
  const r = rng(seed * 9 + 1); const parts: THREE.BufferGeometry[] = [];
  const lo = C('#1f6a34'), hi = C('#8fdc58');
  for (let f = 0; f < 9; f++) {
    const a = (f / 9) * TAU + r() * 0.3, L = 0.75 + 0.35 * r(), rise = 0.7 + 0.4 * r(); const N = 9; const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N; const d = L * u; const y = rise * Math.sin(u * 1.5) * L * 0.8 - 0.55 * L * u * u * u; const w = 0.17 * Math.sin(Math.PI * Math.pow(u, 0.7)) * (1 + (i % 2 ? 0.25 : -0.12));
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d, sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
      pos.push(cx - sx, y + 0.02, cz - sz, cx + sx, y + 0.02, cz + sz);
      if (i > 0) { const b = (i - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const n = nonIdx(g); paintBy(n, (x, y, z) => mix(lo, hi, (Math.hypot(x, z) / L) * 0.9 + 0.1 * noise3(x * 5, y, z * 5, seed)));
    parts.push(n);
  }
  return mergeGeometries(parts, false)!;
}
function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, spots: { x: number; y: number; z: number; s: number; yaw: number; tint: THREE.Color }[]) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  spots.forEach((s, i) => { e.set(0, s.yaw, 0); q.setFromEuler(e); m4.compose(V(s.x, s.y, s.z), q, V(s.s, s.s * (0.92 + 0.16 * ((i * 7) % 5) / 4), s.s)); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, s.tint); });
  mesh.count = spots.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------------------------------------------------- the deer
export interface DeerProp extends Prop { head: THREE.Group; neck: THREE.Group; tail: THREE.Group; earL: THREE.Group; earR: THREE.Group; phase: number; stag: boolean }
function orient(n: THREE.Vector3): [number, number, number] { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n.clone().normalize()); const e = new THREE.Euler().setFromQuaternion(q); return [e.x, e.y, e.z]; }

/** the deer's torso: one smooth swept ellipsoid with a painted coat map (dark back, warm flank, cream belly, crisp cream spots) */
function deerBody(seed: number, coat: string, back: string, belly: string, spot: string, B: number) {
  const NU = 56, NV = 40; const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const env = (u: number) => { const e = Math.sqrt(Math.max(0, 1 - Math.pow(2 * u - 1, 2))); return Math.pow(e, 0.8) * (1 + 0.14 * Math.exp(-Math.pow((u - 0.82) / 0.13, 2)) + 0.12 * Math.exp(-Math.pow((u - 0.14) / 0.14, 2)) - 0.1 * Math.exp(-Math.pow((u - 0.5) / 0.14, 2))); };
  for (let i = 0; i <= NU; i++) {
    const u = i / NU, x = -0.98 + u * 1.96, e = env(u);
    for (let j = 0; j <= NV; j++) {
      const a = (j / NV) * TAU; // 0 = +z flank mid, PI/2 = top
      const cy = B + 0.03 * Math.sin(u * Math.PI) - 0.02 * (1 - u), ry = 0.31 * e, rz = 0.25 * e;
      pos.push(x, cy + ry * Math.cos(a), rz * Math.sin(a)); // a = 0 -> top, PI -> belly, PI/2 -> +z flank
      uv.push(u, j / NV);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const W = 1024, Hh = 512; const r = rng(seed * 13 + 3);
  const tex = canvasTexture(W, Hh, (c) => {
    // v (vertical axis of the canvas) goes round the body: 0 top, 0.5 belly, 1 top again (the +z flank at 0.25, the -z flank at 0.75)
    const grad = c.createLinearGradient(0, 0, 0, Hh);
    const stops: [number, string][] = [[0, back], [0.1, back], [0.22, coat], [0.34, coat], [0.42, belly], [0.5, belly], [0.58, belly], [0.66, coat], [0.78, coat], [0.9, back], [1, back]];
    for (const [k, col] of stops) grad.addColorStop(k, col);
    c.fillStyle = grad; c.fillRect(0, 0, W, Hh);
    c.fillStyle = spot;
    for (const side of [0.25, 0.75]) for (let i = 0; i < 46; i++) {
      const u = 0.12 + r() * 0.78, v = side + (r() - 0.5) * 0.2 - 0.0; const rr = 5 + r() * 6;
      c.beginPath(); c.ellipse(u * W, v * Hh, rr * 1.0, rr * 0.8, 0, 0, TAU); c.fill();
    }
  }, [1, 1]);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })); m.castShadow = true; m.receiveShadow = true; return m;
}
/** a rounded cel-shaded fallow deer, +x forward, feet on y = 0, ~0.95 m at the shoulder. Poses are pure functions of t: graze (head bob + chew), look-up (ears forward, tail flick), ear flick, tail wag, breathing. */
export function deer(seed: number, o: { stag?: boolean; scale?: number; alert?: number; coat?: string } = {}): DeerProp {
  const r = rng(seed * 53 + 7); const G = new THREE.Group(); const body = new THREE.Group(); G.add(body);
  const stag = !!o.stag;
  const coat = o.coat ?? '#c98a4e', back = '#a96a34', belly = '#f0d8a4', spot = '#fff5e0', dark = '#7a4c28', hoof = '#2a2024';
  const B = 1.02; // barrel centre height
  const P = new Parts(); P.ao = null;
  // legs: thigh + shin, hooves; the near and far pairs
  const leg = (x: number, z: number, front: boolean) => {
    const hip: [number, number, number] = [x, B - 0.05, z * 0.62], knee: [number, number, number] = [x + (front ? 0.03 : -0.07), 0.52, z * 0.96], fet: [number, number, number] = [x + (front ? 0.02 : -0.02), 0.1, z * 0.94];
    P.rod(hip, knee, front ? 0.06 : 0.075, coat, 'paint', 10, front ? 0.046 : 0.05);
    P.sph(front ? 0.05 : 0.054, coat, 'paint', { p: knee }, 8, 6);
    P.rod(knee, fet, 0.04, dark, 'paint', 8, 0.03);
    P.cyl(0.036, 0.04, 0.1, hoof, 'paint', { p: [fet[0] + 0.01, 0.05, fet[2]] }, 8);
  };
  leg(0.55, 0.16, true); leg(0.55, -0.16, true); leg(-0.58, 0.17, false); leg(-0.58, -0.17, false);
  body.add(P.build());
  body.add(deerBody(seed, coat, back, belly, spot, B));
  // neck on a pivot at the shoulder; the head on a second pivot at the end of the neck
  const neck = new THREE.Group(); neck.position.set(0.8, B - 0.02, 0); body.add(neck);
  const N = new Parts(); N.ao = null;
  N.rod([0.0, 0, 0], [0.56, 0.0, 0], 0.17, coat, 'paint', 16, 0.072);
  N.sph(1, belly, 'paint', { p: [0.28, -0.07, 0], s: [0.3, 0.07, 0.1] }, 10, 6); // pale throat
  N.sph(1, coat, 'paint', { p: [-0.02, -0.04, 0], s: [0.3, 0.22, 0.2] }, 16, 12);
  neck.add(N.build());
  const head = new THREE.Group(); head.position.set(0.56, 0, 0); head.scale.setScalar(1.22); neck.add(head);
  const H = new Parts(); H.ao = null;
  H.sph(1, coat, 'paint', { p: [0.1, 0.0, 0], s: [0.2, 0.115, 0.105] }, 18, 12); // skull
  H.sph(1, '#efd8b0', 'paint', { p: [0.28, -0.035, 0], s: [0.14, 0.075, 0.075] }, 14, 10); // muzzle
  H.sph(1, '#2a2024', 'paint', { p: [0.405, -0.02, 0], s: [0.04, 0.034, 0.045] }, 8, 6); // nose
  H.sph(1, '#c8785c', 'paint', { p: [0.34, -0.085, 0], s: [0.08, 0.02, 0.05] }, 8, 6); // lip
  for (const sz of [-1, 1]) {
    H.sph(1, '#fffdf4', 'paint', { p: [0.15, 0.045, sz * 0.085], s: [0.055, 0.05, 0.03], r: [0, sz * 0.4, 0] }, 10, 8);
    H.sph(1, '#1a1218', 'paint', { p: [0.165, 0.045, sz * 0.105], s: [0.036, 0.04, 0.02], r: [0, sz * 0.4, 0] }, 8, 6);
    H.sph(0.012, '#ffffff', 'paint', { p: [0.178, 0.058, sz * 0.118] }, 5, 4);
    H.sph(1, '#a96a34', 'paint', { p: [0.12, 0.085, sz * 0.05], s: [0.1, 0.03, 0.045] }, 8, 6); // brow
  }
  head.add(H.build());
  const ear = (sz: number) => {
    const g = new THREE.Group(); g.position.set(0.0, 0.085, sz * 0.085); head.add(g);
    const E = new Parts(); E.ao = null;
    E.sph(1, coat, 'paint', { p: [0.0, 0.1, 0], s: [0.045, 0.12, 0.03] }, 10, 8);
    E.sph(1, '#f0a8a0', 'paint', { p: [0.008, 0.1, sz * 0.012], s: [0.03, 0.095, 0.02] }, 8, 6);
    g.add(E.build()); g.rotation.x = sz * 0.9; return g;
  };
  const earL = ear(1), earR = ear(-1);
  if (stag) { // palmate-ish antlers: a main beam with tines, swept back
    const Aq = new Parts(); Aq.ao = null; const ant = '#e8d6a8', antT = '#f6ecc6';
    for (const sz of [-1, 1]) {
      const beam: [number, number, number][] = [[0.0, 0.1, sz * 0.05], [-0.05, 0.22, sz * 0.1], [-0.02, 0.36, sz * 0.16], [0.08, 0.47, sz * 0.16]];
      Aq.tube(beam, 0.015, ant, 'paint', { segs: 10, radial: 6 });
      Aq.tube([[-0.05, 0.22, sz * 0.1], [0.06, 0.27, sz * 0.12], [0.13, 0.34, sz * 0.11]], 0.01, antT, 'paint', { segs: 6, radial: 5 });
      Aq.tube([[-0.02, 0.36, sz * 0.16], [0.08, 0.4, sz * 0.2], [0.13, 0.47, sz * 0.21]], 0.01, antT, 'paint', { segs: 6, radial: 5 });
      Aq.tube([[0.08, 0.47, sz * 0.16], [0.11, 0.57, sz * 0.19], [0.08, 0.64, sz * 0.2]], 0.009, antT, 'paint', { segs: 6, radial: 5 });
      Aq.tube([[0.08, 0.47, sz * 0.16], [0.16, 0.53, sz * 0.14]], 0.009, antT, 'paint', { segs: 4, radial: 5 });
      Aq.sph(0.03, '#c6ae78', 'paint', { p: [0.0, 0.1, sz * 0.05] }, 6, 5);
    }
    head.add(Aq.build());
  }
  // tail: short white tuft with a dark stripe on top
  const tail = new THREE.Group(); tail.position.set(-0.92, B + 0.14, 0); body.add(tail);
  { const T = new Parts(); T.ao = null; T.sph(1, '#fff2d8', 'paint', { p: [-0.05, -0.1, 0], s: [0.05, 0.14, 0.055], r: [0, 0, 0.25] }, 10, 8); T.sph(1, '#4a3022', 'paint', { p: [-0.02, -0.03, 0], s: [0.04, 0.07, 0.04] }, 8, 6); tail.add(T.build()); }
  shadowed(G);
  const sc = o.scale ?? 1; G.scale.setScalar(sc);
  const ph = r() * TAU, period = 8 + r() * 5, alert = o.alert ?? 0; const earPh = r() * 9, tailPh = r() * 9;
  const out: DeerProp = {
    group: G, head, neck, tail, earL, earR, phase: ph, stag,
    update(t) {
      const u = ((t + ph * 2.3) % period) / period;
      // look-up pulse: head rises in 0.7 s, holds ~2 s, lowers again; the alert deer mostly stays up
      const pulse = sm(0.66, 0.72, u) * (1 - sm(0.9, 0.96, u));
      const up = Math.max(pulse, alert);
      const chew = Math.sin(t * 5.0 + ph) * (1 - up);
      const bob = 0.5 + 0.5 * Math.sin(t * 0.55 + ph * 3); // slow forage rhythm
      neck.rotation.z = lerp(-1.0 - 0.07 * bob, 0.8 + 0.03 * Math.sin(t * 1.1 + ph), up);
      head.rotation.z = lerp(-0.62 + 0.05 * chew, -0.3, up);
      head.rotation.y = up * 0.35 * Math.sin((t + ph) * 0.9);
      body.position.y = 0.006 * Math.sin(t * 1.7 + ph);
      body.scale.set(1, 1 + 0.012 * Math.sin(t * 1.7 + ph), 1 + 0.008 * Math.sin(t * 1.7 + ph));
      // ear flick: a quick double twitch every few seconds, one ear at a time; ears swing forward when alert
      const fe = (x: number) => { const p = x - Math.floor(x); return sm(0.0, 0.03, p) * (1 - sm(0.03, 0.09, p)); };
      const e1 = fe((t + earPh) * 0.21), e2 = fe((t + earPh) * 0.21 + 0.5 + 0.0);
      earL.rotation.x = 0.9 - 0.5 * up - 0.9 * e1; earL.rotation.z = -0.25 * up - 0.4 * e1;
      earR.rotation.x = -(0.9 - 0.5 * up) + 0.9 * e2; earR.rotation.z = -0.25 * up - 0.4 * e2;
      // tail wag: a burst of quick wags a few times per cycle, a flick when the head comes up
      const wag = sm(0.0, 0.1, ((t + tailPh) * 0.16) % 1) * (1 - sm(0.2, 0.3, ((t + tailPh) * 0.16) % 1));
      tail.rotation.z = 0.12 + 0.2 * pulse + 0.25 * wag * Math.sin(t * 16);
      tail.rotation.x = 0.35 * wag * Math.sin(t * 16 + 1.2);
    },
  };
  return out;
}

// ---------------------------------------------------------------------------------------------------------- small props
function butterfly(col: string, col2: string, seed: number): Prop {
  const G = new THREE.Group(); const wl = new THREE.Group(), wr = new THREE.Group(); G.add(wl, wr);
  const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.bezierCurveTo(0.05, 0.12, 0.2, 0.14, 0.2, 0.06); shape.bezierCurveTo(0.22, -0.02, 0.1, -0.1, 0.02, -0.07); shape.closePath();
  const g = new THREE.ShapeGeometry(shape, 8);
  const m1 = new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.6, emissive: col, emissiveIntensity: 0.28 });
  const dot = new THREE.CircleGeometry(0.035, 8); const m2 = new THREE.MeshStandardMaterial({ color: col2, side: THREE.DoubleSide, emissive: col2, emissiveIntensity: 0.3 });
  for (const [w, s] of [[wl, 1], [wr, -1]] as [THREE.Group, number][]) {
    const a = new THREE.Mesh(g, m1); a.rotation.x = HP; a.scale.z = s; const d = new THREE.Mesh(dot, m2); d.position.set(0.12, 0.003, s * 0.05); d.rotation.x = HP; w.add(a, d);
  }
  const bd = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.1, 3, 6), new THREE.MeshStandardMaterial({ color: '#2a2024' })); bd.rotation.z = HP; bd.position.x = 0.04; G.add(bd);
  G.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) me.userData.normalMaterial = clearInk(); });
  G.scale.setScalar(1.35);
  const cx = -6 + seed * 3.7 % 18, cz = -8 - ((seed * 5.3) % 9), ph = seed * 1.9;
  return {
    group: G,
    update(t) {
      const a = t * 0.22 + ph;
      const x = cx + 4.6 * Math.sin(a) + 1.6 * Math.sin(a * 2.7 + ph), z = cz + 3.8 * Math.cos(a * 0.9) + 1.2 * Math.sin(a * 3.1), y = 1.1 + 0.55 * Math.sin(a * 1.7 + ph) + 0.25 * Math.sin(t * 3.0 + ph);
      const dx = 4.6 * 0.22 * Math.cos(a) + 1.6 * 0.22 * 2.7 * Math.cos(a * 2.7 + ph), dz = -3.8 * 0.22 * 0.9 * Math.sin(a * 0.9);
      G.position.set(x, y, z); G.rotation.y = Math.atan2(-dz, dx);
      const f = Math.sin(t * 17 + ph * 5) * 0.9; wl.rotation.x = -(0.5 + f) * 0.9 + 0.2; wr.rotation.x = (0.5 + f) * 0.9 - 0.2; wl.rotation.x *= 1; // wings beat about the body axis
      wl.rotation.x = 0.35 + 0.95 * Math.max(0, f) + 0.25 * Math.min(0, f); wr.rotation.x = -wl.rotation.x; G.rotation.z = 0.2 * Math.sin(t * 2.1 + ph);
    },
  };
}

function toadstools(seed: number): Prop {
  const r = rng(seed * 5 + 1); const P = new Parts(); P.ao = null;
  for (let i = 0; i < 5; i++) {
    const x = (r() - 0.5) * 0.7, z = (r() - 0.5) * 0.5, s = 0.5 + r() * 0.7, lean = (r() - 0.5) * 0.3;
    P.cyl(0.045 * s, 0.06 * s, 0.22 * s, '#f6efdc', 'paint', { p: [x, 0.11 * s, z], r: [lean, 0, lean] }, 8);
    P.sph(0.14 * s, '#d8342c', 'paint', { p: [x + lean * 0.2, 0.25 * s, z], s: [1, 0.62, 1], r: [lean, 0, lean] }, 14, 8);
    for (let k = 0; k < 5; k++) { const a = r() * TAU, e = 0.3 + r() * 0.6; P.sph(0.022 * s, '#fffaf0', 'paint', { p: [x + Math.cos(a) * 0.12 * s * e, 0.25 * s + 0.085 * s * (1 - e * 0.5), z + Math.sin(a) * 0.12 * s * e], s: [1, 0.5, 1] }, 6, 5); }
  }
  const G = P.build(); shadowed(G); return { group: G, update() { /* static */ } };
}
function logProp(): Prop {
  const P = new Parts(); P.ao = null;
  P.cyl(0.32, 0.36, 3.4, '#8a5e34', 'paint', { p: [0, 0.34, 0], r: [0, 0, HP] }, 14);
  P.cyl(0.2, 0.2, 0.02, '#d9b87a', 'paint', { p: [1.71, 0.34, 0], r: [0, 0, HP] }, 14);
  for (let i = 0; i < 3; i++) P.tor(0.05 + i * 0.07, 0.008, '#a88650', 'paint', { p: [1.72, 0.34, 0], r: [0, HP, 0] }, 12, 4);
  P.sph(1, '#4f9a3c', 'paint', { p: [0.2, 0.62, 0.06], s: [0.8, 0.09, 0.22] }, 12, 8); // moss
  P.sph(1, '#5aa840', 'paint', { p: [-0.9, 0.58, -0.1], s: [0.5, 0.08, 0.2] }, 12, 8);
  const G = P.build(); shadowed(G); return { group: G, update() { /* static */ } };
}

function waterTexture() {
  return canvasTexture(256, 512, (c) => {
    c.fillStyle = '#7fd4e6'; c.fillRect(0, 0, 256, 512); const r = rng(5);
    for (let i = 0; i < 70; i++) { const x = r() * 256, y = r() * 512, l = 20 + r() * 70; c.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.45})`; c.lineWidth = 1.5 + r() * 2.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + (r() - 0.5) * 16, y + l * 0.3, x + (r() - 0.5) * 16, y + l * 0.7, x + (r() - 0.5) * 10, y + l); c.stroke(); if (y + l > 512) { c.beginPath(); c.moveTo(x, y - 512); c.bezierCurveTo(x, y + l * 0.3 - 512, x, y + l * 0.7 - 512, x, y + l - 512); c.stroke(); } }
  }, [1, 1]);
}

// ---------------------------------------------------------------------------------------------------------- the forest
export class Forest {
  readonly group = new THREE.Group();
  readonly kit: ExteriorKit;
  readonly terrain: Terrain;
  readonly props: Prop[] = [];
  readonly deer: DeerProp[] = [];
  readonly butterflies: Prop[] = [];
  readonly anchors: { herd: THREE.Vector3; deer: THREE.Vector3[]; yaw: number[]; spot: THREE.Vector3; stream: THREE.Vector3; log: THREE.Vector3 };
  private waterTex: THREE.CanvasTexture;
  private shafts: LightShafts;
  private motes: Motes;
  private mist: PuffField;
  private deerBase: { x: number; z: number; y: number; yaw: number }[] = [];

  constructor() {
    const G = this.group; const r = rng(2026);
    this.kit = new ExteriorKit({ atmosphere: FOREST_SKY, ocean: false });
    G.add(this.kit.group);
    const env = this.kit.env;
    // ---- terrain: meadow floor, forest ring, hills; the stream bed is carved into it
    this.terrain = new Terrain(env, {
      size: 520, seg: 300, seed: 11, detail: 0.1, tile: 5, center: [0, -70],
      colors: { grassA: '#62b838', grassB: '#2a8232', dirt: '#6e5a3a', rock: '#3f8a34', dry: '#7ab83c' },
      shape: (x, z) => {
        const m = meadowMask(x, z);
        const dr = Math.hypot(x - MEADOW.x, (z - MEADOW.z) * 0.9);
        const ring = sm(20, 120, dr);
        const rolling = 0.45 * Math.sin(x * 0.07 + 0.7) * Math.cos(z * 0.06) + 0.25 * Math.sin(z * 0.045 + x * 0.03);
        const a = Math.atan2(x - MEADOW.x, -(z - MEADOW.z));
        const hills = ring * ring * (22 + 20 * (0.5 + 0.5 * Math.sin(a * 2.0 + 0.9)) + 9 * Math.sin(a * 5 + 0.3) + 6 * Math.sin(x * 0.04 + z * 0.03)) + sm(15, 40, dr) * 2.2;
        let h = rolling * (0.5 + 0.5 * (1 - m)) + hills;
        // the stream bed: a smooth trough whose floor follows the water level
        const d = Math.abs(x - streamX(z));
        const trough = 1 - sm(STREAM_W * 0.9, STREAM_W * 3.2, d);
        const bank = streamY(z) + 0.15 + 0.35 * sm(STREAM_W * 0.9, STREAM_W * 3.0, d);
        h = lerp(h, Math.min(h, bank) - (d < STREAM_W * 1.1 ? 0.35 : 0), trough * (1 - sm(110, 150, dr)));
        return h;
      },
      road: (x, z) => { const d = Math.abs(x - streamX(z)); return d < STREAM_W * 1.9 ? Math.pow(1 - d / (STREAM_W * 1.9), 0.7) * 0.9 : 0; },
    });
    (this.terrain.mesh.material as THREE.MeshStandardMaterial).color.set('#a4d48c');
    G.add(this.terrain.mesh);
    const gy = (x: number, z: number) => this.terrain.heightAt(x, z);

    // ---- the stream (translucent teal ribbon with drifting highlights)
    this.waterTex = waterTexture(); this.waterTex.wrapS = this.waterTex.wrapT = THREE.RepeatWrapping;
    {
      const pos: number[] = [], uv: number[] = [], idx: number[] = []; let k = 0;
      for (let z = 60; z >= -120; z -= 1.5) {
        const cx = streamX(z), wy = streamY(z) + 0.0; const w = STREAM_W * (1 + 0.18 * Math.sin(z * 0.21));
        for (const s of [-1, 1]) { pos.push(cx + s * w, wy, z); uv.push(s < 0 ? 0 : 1, -z / 6); }
        if (k > 0) { const b = (k - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
        k++;
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#2fa4dc', map: this.waterTex, transparent: true, opacity: 0.93, roughness: 0.15, metalness: 0, emissive: '#2a8ed0', emissiveIntensity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
      m.userData.normalMaterial = clearInk(); m.renderOrder = 3; m.frustumCulled = false; G.add(m);
      // soft white foam edges: two thin ribbons hugging the banks
      for (const s of [-1, 1]) {
        const p2: number[] = [], i2: number[] = []; let q = 0;
        for (let z = 60; z >= -120; z -= 1.5) { const cx = streamX(z), w = STREAM_W * (1 + 0.18 * Math.sin(z * 0.21)); for (const o of [0.9, 1.04]) p2.push(cx + s * w * o, streamY(z) + 0.02, z); if (q > 0) { const b = (q - 1) * 2; i2.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } q++; }
        const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); g2.setIndex(i2); g2.computeVertexNormals();
        const fm = new THREE.Mesh(g2, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })); fm.userData.normalMaterial = clearInk(); fm.renderOrder = 4; fm.frustumCulled = false; G.add(fm);
      }
    }

    // ---- trees (instanced, LOD by distance): oak (hi/lo), spruce, birch
    const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }); injectSway(treeMat, env, 0.006, 0.9);
    const white = C('#ffffff');
    const tints = ['#ffffff', '#f2ffe0', '#ffffe8', '#e6f6d2', '#fff4d0', '#d8f0e0'].map(C);
    type Spot = { x: number; y: number; z: number; s: number; yaw: number; tint: THREE.Color };
    const spots: Record<string, Spot[]> = { oakHi: [], oakLo: [], spruce: [], birch: [] };
    const placed: { x: number; z: number; r: number }[] = [];
    const camPath = (x: number, z: number) => { // keep the push-through-trees corridor and the whip camera spots clear
      const a = V(-15, 0, 26.5), b = V(-3.8, 0, 7); const ab = b.clone().sub(a); const t = cl(((x - a.x) * ab.x + (z - a.z) * ab.z) / ab.lengthSq()); return Math.hypot(x - (a.x + ab.x * t), z - (a.z + ab.z * t)) < 2.6;
    };
    const rt = rng(404);
    const tryTree = (x: number, z: number, kind: 'oak' | 'spruce' | 'birch', s: number, minGap: number) => {
      const dm = meadowMask(x, z); if (dm > 0.02) return false; if (z > 4 && z < 21 && Math.abs(x) < 17) return false;
      if (Math.abs(x - streamX(z)) < STREAM_W * 2.4) return false; if (camPath(x, z)) return false;
      if (Math.hypot(x - FOREST.spot.x, z - FOREST.spot.z) < 3) return false;
      for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < (p.r + s * 1.6) * minGap) return false;
      const y = gy(x, z); placed.push({ x, z, r: s * 1.6 });
      const d = Math.hypot(x - 0, z + 10); const t = tints[Math.floor(rt() * tints.length)];
      const sp = { x, y: y - 0.12, z, s, yaw: rt() * TAU, tint: t };
      if (kind === 'spruce') spots.spruce.push(sp); else if (kind === 'birch') spots.birch.push(sp); else (d < 75 ? spots.oakHi : spots.oakLo).push(sp);
      return true;
    };
    // near forest ring (denser, with layered mix), then the far hills (bigger trees, sparser spacing)
    for (let i = 0; i < 9000 && placed.length < 2300; i++) {
      const a = rt() * TAU, dd = 17 + Math.pow(rt(), 0.85) * 100; const x = MEADOW.x + Math.cos(a) * dd * 1.12, z = MEADOW.z + Math.sin(a) * dd * 0.95;
      const k = rt(); const kind = k < 0.4 ? 'oak' : k < 0.78 ? 'spruce' : 'birch'; const s = 0.82 + rt() * 0.55;
      tryTree(x, z, kind, kind === 'spruce' ? s * 1.05 : s, 0.45);
    }
    for (let i = 0; i < 30000 && placed.length < 1350; i++) {
      const a = rt() * TAU, dd = 100 + rt() * 210; const x = MEADOW.x + Math.cos(a) * dd, z = MEADOW.z + Math.sin(a) * dd * 0.85;
      if (z > 70 && Math.abs(x) < 50) continue;
      const k = rt(); const kind = k < 0.45 ? 'oak' : 'spruce'; tryTree(x, z, kind, 1.7 + rt() * 1.0, 0.5);
    }
    const addTrees = (g: THREE.BufferGeometry, list: Spot[]) => { if (!list.length) return; const m = instanced(g, treeMat, list); G.add(m); };
    addTrees(oakGeo(1, 8.4, 2), spots.oakHi); addTrees(oakGeo(2, 8.4, 1), spots.oakLo); addTrees(spruceGeo(3, 11), spots.spruce); addTrees(birchGeo(4, 8.2, 1), spots.birch);
    void white;
    // a few hero trees framing the meadow (individual, higher detail, different shapes)
    const hero: [number, number, 'oak' | 'spruce' | 'birch', number][] = [[-19, 3, 'oak', 1.25], [17, 5, 'spruce', 1.2], [-24, -12, 'oak', 1.35], [22, -22, 'oak', 1.3], [-14, -30, 'spruce', 1.3], [-23, 12, 'birch', 1.2], [20.5, 9.5, 'birch', 1.15], [6, -34, 'oak', 1.4]];
    hero.forEach(([x, z, kind, s], i) => { const g = kind === 'oak' ? oakGeo(20 + i, 8.6, 2) : kind === 'spruce' ? spruceGeo(21 + i, 11.5) : birchGeo(22 + i, 8.4, 2); const m = instanced(g, treeMat, [{ x, y: gy(x, z) - 0.12, z, s, yaw: i * 1.3, tint: tints[i % tints.length] }]); G.add(m); placed.push({ x, z, r: 2.6 }); });

    // ---- ground cover: grass, flowers, ferns, bushes, rocks
    const nearStream = (x: number, z: number) => Math.abs(x - streamX(z)) < STREAM_W * 1.3;
    const noInk = (m: THREE.Object3D) => { m.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); return m; };
    G.add(noInk(scatter(env, this.terrain, { kind: 'tuft', count: 16000, seed: 3, area: { cx: 0, cz: -6, rx: 28, rz: 30 }, where: (x, z) => !nearStream(x, z), scale: [0.4, 0.7], palette: ['#78c040', '#58a838', '#8cd048', '#4a9a34'], sway: 0.35 })));
    G.add(noInk(scatter(env, this.terrain, { kind: 'tuft', count: 2500, seed: 33, area: { cx: 0, cz: -2, rx: 56, rz: 46 }, where: (x, z) => !nearStream(x, z) && meadowMask(x, z) < 0.5, scale: [0.8, 1.4], palette: ['#5aa838', '#4a9a34', '#68b440'], sway: 0.25 })));
    G.add(scatter(env, this.terrain, { kind: 'flower', count: 300, seed: 4, area: { cx: 0, cz: -8, rx: 22, rz: 20 }, where: (x, z) => !nearStream(x, z) && meadowMask(x, z) > 0.3, scale: [0.25, 0.4], palette: ['#fff6a0', '#ff8ab4', '#ffffff', '#ffb04a', '#c09aff', '#ff6a6a'] }));
    G.add(scatter(env, this.terrain, { kind: 'rock', count: 26, seed: 7, area: { cx: 11, cz: -10, rx: 8, rz: 40 }, where: (x, z) => Math.abs(x - streamX(z)) < STREAM_W * 2.4 && Math.abs(x - streamX(z)) > STREAM_W * 0.95, scale: [0.4, 1.0], palette: ['#c8c0b0', '#a8a498', '#b8b4a4'] }));
    {
      const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }); injectSway(fm, env, 0.03, 1.3);
      const fs: Spot[] = []; const rf = rng(77);
      for (let i = 0; i < 5000 && fs.length < 420; i++) {
        const a = rf() * TAU, dd = 14 + rf() * 44; const x = MEADOW.x + Math.cos(a) * dd * 1.1, z = MEADOW.z + Math.sin(a) * dd * 0.9;
        if (meadowMask(x, z) > 0.5 || nearStream(x, z) || camPath(x, z)) continue;
        fs.push({ x, y: gy(x, z) - 0.02, z, s: 0.9 + rf() * 0.9, yaw: rf() * TAU, tint: tints[Math.floor(rf() * 5)] });
      }
      // ferns also fringe the stream and the meadow edge in front of the camera
      for (let i = 0; i < 60; i++) { const z = 30 - rf() * 80, x = streamX(z) + (rf() < 0.5 ? -1 : 1) * (STREAM_W * 1.6 + rf() * 1.8); fs.push({ x, y: gy(x, z) - 0.02, z, s: 0.9 + rf() * 0.8, yaw: rf() * TAU, tint: tints[Math.floor(rf() * 5)] }); }
      const fe = instanced(fernGeo(1), fm, fs); fe.castShadow = false; G.add(fe);
      // bushes with berries
      const bg = new Parts(); bg.ao = null; const rb = rng(12); const bushMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
      for (let i = 0; i < 70; i++) {
        const a = rb() * TAU, dd = 17 + rb() * 24; const x = MEADOW.x + Math.cos(a) * dd * 1.05, z = MEADOW.z + Math.sin(a) * dd * 0.9;
        if (meadowMask(x, z) > 0.12 || nearStream(x, z) || camPath(x, z)) continue; const y = gy(x, z), s = 0.7 + rb() * 0.8; bg.aoFn = (_x, yy) => lerp(0.55, 1.1, sm(y - 0.1, y + 1.0 * s, yy));
        for (let k = 0; k < 4; k++) { const b = rb() * TAU, d = rb() * 0.5 * s; bg.add(new THREE.IcosahedronGeometry((0.45 + rb() * 0.25) * s, 2), ['#3f9a44', '#55b04c', '#2f8a42', '#6cc258'][k % 4], bushMat, { p: [x + Math.cos(b) * d, y + 0.32 * s + k * 0.04, z + Math.sin(b) * d], s: [1.1, 0.8, 1.1] }); }
        if (rb() < 0.5) for (let k = 0; k < 6; k++) { const b = rb() * TAU; bg.sph(0.045 * s, ['#e02a44', '#ff6a8a', '#fff2a0'][k % 3], 'paint', { p: [x + Math.cos(b) * 0.55 * s, y + 0.3 * s + rb() * 0.4, z + Math.sin(b) * 0.55 * s] }, 6, 5); }
      }
      bg.aoFn = null; const bgg = bg.build(); shadowed(bgg); G.add(bgg);
    }
    {
      const pm = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: true, opacity: 0.32, depthWrite: false });
      const cg = new THREE.CircleGeometry(1, 20); cg.rotateX(-HP);
      const im = new THREE.InstancedMesh(cg, pm, 170); const rp = rng(91); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); const cols = ['#2c7a30', '#3f9a3a', '#215f2a', '#2f8a34', '#256a2c'];
      for (let i = 0; i < 170; i++) { const x = (rp() - 0.5) * 56, z = -8 + (rp() - 0.5) * 60; if (nearStream(x, z) || meadowMask(x, z) < 0.05) { m4.makeScale(0, 0, 0); } else { const sc = 0.8 + rp() * 2.6; e.set(0, rp() * 6, 0); q.setFromEuler(e); m4.compose(V(x, gy(x, z) + 0.04, z), q, V(sc * (1 + rp()), 1, sc)); } im.setMatrixAt(i, m4); im.setColorAt(i, new THREE.Color(cols[i % 5])); }
      im.instanceMatrix.needsUpdate = true; im.receiveShadow = true; im.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); im.renderOrder = 1; G.add(im);
    }
    // a mossy fallen log with toadstools next to the stream at the meadow edge, and a stump
    const log = logProp(); log.group.position.set(5.0, gy(5.0, -1.0) + 0.0, -1.0); log.group.rotation.y = 0.45; G.add(log.group); this.props.push(log);
    for (const [x, z, s] of [[3.6, -0.2, 1.1], [6.4, -1.8, 0.8], [-8.2, 1.4, 1.0]] as number[][]) { const ts = toadstools(Math.floor(x * 7)); ts.group.position.set(x, gy(x, z), z); ts.group.scale.setScalar(s); G.add(ts.group); this.props.push(ts); }

    // ---- the herd: two stags, three does, a fawn; each on its own graze cycle, scattered across the meadow facing different ways
    const D: [number, number, number, { stag?: boolean; scale?: number; alert?: number; coat?: string }][] = [
      [-6.5, -10.5, 0.5, { stag: true, scale: 1.12 }],
      [5.0, -9.5, 2.9, { stag: true, scale: 1.18 }],
      [-2.8, -8.8, 3.7, { scale: 0.98 }],
      [1.0, -12.0, 0.15, { scale: 1.0, coat: '#bd7c44' }],
      [-10.5, -13.0, 2.3, { scale: 0.95, alert: 0.85 }],
      [8.0, -12.5, -0.4, { scale: 0.62, coat: '#d49a5c' }],
    ];
    D.forEach(([x, z, yaw, o], i) => {
      const d = deer(i + 1, o); d.group.position.set(x, gy(x, z), z); d.group.rotation.y = yaw; G.add(d.group); this.props.push(d); this.deer.push(d); this.deerBase.push({ x, z, yaw, y: gy(x, z) });
    });

    // ---- butterflies
    const bc: [string, string][] = [['#ffd23a', '#c8501a'], ['#ffffff', '#4a6ad8'], ['#ff9a3a', '#4a2a14'], ['#7ab8ff', '#ffffff'], ['#fff07a', '#e87a2a'], ['#ffb0d8', '#ffffff'], ['#ffffff', '#2a2a30'], ['#ffd23a', '#2a2a30']];
    for (let i = 0; i < 12; i++) { const b = butterfly(bc[i % bc.length][0], bc[i % bc.length][1], i + 1); G.add(b.group); this.props.push(b); this.butterflies.push(b); }

    // ---- atmosphere: light shafts through the canopy, mist wisps over the stream and meadow, pollen motes, distant birds
    {
      const sun = env.keyDir.clone(); // towards the sun
      const dir = sun.clone().multiplyScalar(-1);
      this.shafts = new LightShafts(env, { origin: V(-4, 24, -22).addScaledVector(sun, 20), spread: [48, 34], dir, length: 38, width: [1.4, 3.6], count: 16, color: '#fff0c0', intensity: 0.42, seed: 5, streaks: 6 });
      G.add(this.shafts.mesh);
      this.mist = new PuffField(env, { puffs: [...fogPuffs(streamX(-12), 0.9, -12, 8, 60, 10, [3.5, 6], 3), ...fogPuffs(-4, 1.6, -32, 50, 20, 6, [6, 10], 4)], mode: 'fog', lit: '#ffffff', shade: '#e0f2f6', alpha: 0.075, wind: [0.12, 0.03], wrap: [70, 80], nearFade: 5, seed: 6, squash: 0.28 });
      G.add(this.mist.mesh);
      this.motes = new Motes(env, { count: 160, box: [34, 7, 34], vel: [0.05, 0.03, 0.02], size: 5, color: '#fff6b0', alpha: 0.9, seed: 4, wobble: 0.7 });
      this.motes.setViewport(1920); G.add(this.motes.points);
      const birds = new BirdFlock(env, { count: 7, center: V(10, 30, -48), radius: 26, speed: 0.1, size: 1.1, spread: 12, color: '#2a2a3a', seed: 3 }); G.add(birds.mesh);
      const birds2 = new BirdFlock(env, { count: 4, center: V(-22, 17, -6), radius: 12, speed: 0.17, size: 0.5, spread: 5, color: '#33333f', seed: 8 }); G.add(birds2.mesh);
    }
    this.anchors = {
      herd: FOREST.herd.clone().setY(gy(FOREST.herd.x, FOREST.herd.z)),
      deer: this.deerBase.map((d) => V(d.x, d.y, d.z)),
      yaw: this.deerBase.map((d) => d.yaw),
      spot: FOREST.spot.clone().setY(gy(FOREST.spot.x, FOREST.spot.z)),
      stream: V(streamX(-6), streamY(-6), -6),
      log: log.group.position.clone(),
    };
    G.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh && me.castShadow === undefined) me.castShadow = false; });
  }

  /** advance everything to film time t (deer graze / flick / wag, butterflies, stream, mist, shafts, grass sway, birds, clouds) */
  update(t: number, camera: THREE.PerspectiveCamera) {
    this.kit.update(t, camera);
    for (const p of this.props) p.update(t, camera);
    this.waterTex.offset.y = -(t * 0.18) % 1;
    this.group.updateMatrixWorld(true);
  }
  light(hemi: THREE.HemisphereLight, key: THREE.DirectionalLight, fog: THREE.FogExp2, focus: THREE.Vector3, shadow = 34) {
    this.kit.env.applyLights(hemi, key, focus, shadow);
    this.kit.env.applyFog(fog);
  }
  grade() { return this.kit.env.gradeFor(); }
  clear() { return this.kit.env.horizonColour(); }
  groundY(x: number, z: number) { return this.terrain.heightAt(x, z); }
  cam(name: keyof typeof FOREST_CAMS, u: number): CamState { return FOREST_CAMS[name].rig(u, this); }
}
void HP;
