// SEA MAP props: the east land (fields, cottages, pier, the tiny generic stone gate tower), the giant hidden continent (relief, forest chunks, river and
// waterfall, beach), the layered volumetric FOG, the BOOM poof (smoke, leaves, splash), parrots + pigeons, the brass compass, a 3D sea serpent and
// the carved wooden PLAQUE (not built into the scene until its reveal time). All poses are pure functions of t.
import * as THREE from 'three';
import { box, cyl, mat, sph, tor } from '../titanic/kit';
import { canvasTexture } from '../../engine/paint';
import { clamp01, easeOutCubic, lerp } from '../../engine/util';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { coastC, coastE, cliffX, colC, colE, FALL, fbm, hC, hE, MH, MW, PIER, pnoise, puffTexture, RIVER, riverDist, roadDist, sstep, terrainMesh, TOWER, vnoise, drawRose } from './seamap_terrain';
import { makeGlowTex, noInk } from './seamap_ship';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function rr(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lathe = (pts: [number, number][], m: THREE.Material, seg = 24) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m); o.castShadow = o.receiveShadow = true; return o; };
const smoothstep = sstep;

// ------------------------------------------------------------------------------------------------ trees
interface TreeSpec { x: number; z: number; y: number; h: number; kind: 0 | 1 | 2; col: THREE.Color; rot: number }
function treeGeometry(tr: TreeSpec, ox: number, oz: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, c: THREE.Color) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const place = (g: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { g.applyMatrix4(new THREE.Matrix4().compose(V(tr.x - ox + x, tr.y + y, tr.z - oz + z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), tr.rot), V(sx, sy, sz))); return g; };
  const h = tr.h, trunk = new THREE.Color('#6a4426');
  if (tr.kind === 0) { // broadleaf: trunk + a big round crown + a lobe
    parts.push(place(paint(new THREE.CylinderGeometry(h * 0.05, h * 0.075, h * 0.45, 5), trunk), 0, h * 0.2, 0));
    parts.push(place(paint(new THREE.SphereGeometry(h * 0.34, 8, 6), tr.col), 0, h * 0.62, 0, 1, 0.9, 1));
    parts.push(place(paint(new THREE.SphereGeometry(h * 0.2, 7, 5), tr.col.clone().offsetHSL(0, 0, 0.05)), h * 0.17, h * 0.78, h * 0.06));
  } else if (tr.kind === 1) { // pine: three cones
    parts.push(place(paint(new THREE.CylinderGeometry(h * 0.04, h * 0.06, h * 0.3, 5), trunk), 0, h * 0.12, 0));
    for (let k = 0; k < 3; k++) parts.push(place(paint(new THREE.ConeGeometry(h * (0.3 - k * 0.07), h * 0.38, 7), tr.col.clone().offsetHSL(0, 0, k * 0.02)), 0, h * (0.36 + k * 0.22), 0));
  } else { // palm: curved trunk + a few fronds
    parts.push(place(paint(new THREE.CylinderGeometry(h * 0.035, h * 0.05, h * 0.7, 5), new THREE.Color('#9a7a4a')), h * 0.04, h * 0.33, 0));
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; const f = new THREE.ConeGeometry(h * 0.07, h * 0.4, 4); f.rotateZ(Math.PI / 2 + 0.5); f.rotateY(-a); parts.push(place(paint(f, tr.col), Math.cos(a) * h * 0.14 + h * 0.06, h * 0.7, Math.sin(a) * h * 0.14)); }
  }
  const m = mergeGeometries(parts, false)!; parts.forEach((p) => p.dispose()); return m;
}
const CHUNK_X = 0.3, CHUNK_Z = 0.5;
/** trees merged into chunk meshes (one pivot per chunk, so a chunk can shake) */
function plantTrees(parent: THREE.Group, specs: TreeSpec[], cx0: number, cz0: number) {
  const buckets = new Map<string, TreeSpec[]>();
  for (const s of specs) { const k = `${Math.floor((s.x - cx0) / CHUNK_X)}|${Math.floor((s.z - cz0) / CHUNK_Z)}`; (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(s); }
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), out: { pivot: THREE.Group; x: number; z: number }[] = [];
  for (const [k, list] of buckets) {
    const [a, b] = k.split('|').map(Number), ox = cx0 + (a + 0.5) * CHUNK_X, oz = cz0 + (b + 0.5) * CHUNK_Z;
    const g = mergeGeometries(list.map((s) => treeGeometry(s, ox, oz)), false)!;
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true;
    const pivot = new THREE.Group(); pivot.position.set(ox, 0, oz); pivot.add(mesh); parent.add(pivot); out.push({ pivot, x: ox, z: oz });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ east land
export interface EastLand { group: THREE.Group; tower: THREE.Group; towerTop: THREE.Vector3; pier: THREE.Vector3 }
export function buildEastLand(): EastLand {
  const group = new THREE.Group(), R = rr(33);
  group.add(terrainMesh(0.9, MW / 2, -MH / 2, MH / 2, 0.01, hE, colE));
  // trees: a few pines on the hills, palms on the beach nowhere (old land: poplars and round crowns), orchards
  const specs: TreeSpec[] = [];
  for (let i = 0; i < 900 && specs.length < 70; i++) {
    const x = 1.2 + R() * 0.8, z = (R() - 0.5) * 1.95, d = x - coastE(z); if (d < 0.14) continue;
    if (Math.hypot(x - TOWER.x, z - TOWER.z) < 0.24 || roadDist(x, z) < 0.05) continue; if (fbm(x * 5, z * 5, 51) < 0.52) continue;
    specs.push({ x, z, y: hE(x, z) - 0.002, h: 0.05 + R() * 0.035, kind: R() < 0.45 ? 1 : 0, col: new THREE.Color().setHSL(0.24 + R() * 0.07, 0.5, 0.36 + R() * 0.1), rot: R() * 6 });
  }
  plantTrees(group, specs, 0.9, -1);
  // cottages along the road (cream walls, red roofs) and haystacks
  const wall = mat('#f0e0c0', { rough: 0.9, flat: false }), roofM = mat('#c8523a', { rough: 0.8, flat: false }), dark = mat('#4a3020', { rough: 0.9 });
  const cot = (x: number, z: number, ry: number, s = 1) => {
    const g = new THREE.Group(); g.position.set(x, hE(x, z) - 0.003, z); g.rotation.y = ry; g.scale.setScalar(s); group.add(g);
    box(0.034, 0.02, 0.026, wall, 0, 0.01, 0, g); const rf = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.025, 0.018, 4, 1), roofM); rf.rotation.y = Math.PI / 4; rf.scale.set(1.02, 1, 0.8); rf.position.y = 0.028; rf.castShadow = true; g.add(rf);
    box(0.006, 0.011, 0.002, dark, 0.006, 0.0055, 0.0135, g); box(0.005, 0.005, 0.002, mat('#ffd878', { emissive: '#ffb84a', ei: 0.5 }), -0.009, 0.012, 0.0135, g);
  };
  for (const [x, z, ry, s] of [[1.42, 0.36, 0.4, 1], [1.5, 0.2, -0.3, 0.9], [1.38, -0.02, 0.8, 1.1], [1.47, 0.5, 0.1, 0.9], [1.68, 0.42, -0.5, 1], [1.82, 0.12, 0.6, 0.9], [1.9, 0.6, 0.2, 1]] as number[][]) cot(x, z, ry, s);
  for (const [x, z] of [[1.55, 0.3], [1.7, 0.2], [1.62, 0.55], [1.78, 0.68]]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.022, 7), mat('#e0b84a', { rough: 1, flat: false })); h.position.set(x, hE(x, z) + 0.009, z); h.castShadow = true; group.add(h); }
  // the pier (planks on posts) where the ship is moored
  { const pz = PIER.z, p = new THREE.Group(); group.add(p);
    const pl = mat('#a8763e', { rough: 0.9 }), pl2 = mat('#8a5c2e', { rough: 0.9 });
    for (let k = 0; k < 14; k++) { const x = PIER.x1 + k * ((PIER.x0 + 0.05 - PIER.x1) / 13); box(0.012, 0.005, 0.05, k % 2 ? pl : pl2, x, 0.018, pz, p); }
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) cyl(0.004, 0.0045, 0.03, mat('#5a3a1c', { rough: 0.9 }), PIER.x1 + 0.02 + k * 0.045, 0.006, pz + s * 0.025, 6, p);
    cyl(0.0055, 0.0055, 0.016, mat('#4a2c14', { rough: 0.8 }), PIER.x1 + 0.012, 0.028, pz + 0.021, 8, p); tor(0.0055, 0.0009, mat('#d8c090'), PIER.x1 + 0.012, 0.034, pz + 0.021, p, 8).rotation.x = Math.PI / 2; }
  // THE GATE TOWER: a generic stone tower (square keep, crenellations, an arched gate, a wooden door, a wooden toll arm), no flags, no signs
  const tower = new THREE.Group(); tower.position.set(TOWER.x, hE(TOWER.x, TOWER.z) - 0.004, TOWER.z); tower.rotation.y = 0.5; group.add(tower);
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex(), roughness: 0.95 }), stoneD = mat('#8a8478', { rough: 0.95 });
  const arch = (w: number, h: number, d: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }); const o = new THREE.Mesh(g, m); o.position.set(x, y, z - d / 2); parent.add(o); return o;
  };
  { // central keep with a passage
    box(0.05, 0.1, 0.07, stone, -0.045, 0.05, 0, tower); box(0.05, 0.1, 0.07, stone, 0.045, 0.05, 0, tower); box(0.04, 0.04, 0.07, stone, 0, 0.082, 0, tower);
    const door = arch(0.04, 0.062, 0.058, mat('#6a4220', { rough: 0.85 }), tower, 0, 0.0, 0); door.scale.set(0.9, 0.9, 1); // the open dark arch behind
    const hole = arch(0.04, 0.062, 0.072, mat('#241a14', { rough: 1 }), tower, 0, 0.0, 0); hole.scale.set(0.88, 0.88, 1); hole.position.z -= 0.0;
    tor(0.0185, 0.0035, stoneD, 0, 0.049, 0.036, tower, 14).scale.set(1, 1, 0.5);
    // battlements all round the top
    for (let k = 0; k < 7; k++) { const x = -0.045 + k * 0.015; for (const z of [-0.036, 0.036]) box(0.009, 0.012, 0.008, stoneD, x * 1.8, 0.108, z, tower); }
    for (const x of [-0.085, 0.085]) for (let k = 0; k < 4; k++) box(0.008, 0.011, 0.01, stoneD, x, 0.1055, -0.025 + k * 0.0167, tower);
    // two round side turrets with conical roofs (slate blue, generic)
    for (const s of [-1, 1]) { cyl(0.021, 0.023, 0.13, stone, s * 0.095, 0.065, 0, 12, tower); cyl(0.026, 0.021, 0.012, stoneD, s * 0.095, 0.137, 0, 12, tower); const c = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 12), mat('#4a6a9a', { rough: 0.7, flat: false })); c.position.set(s * 0.095, 0.17, 0); c.castShadow = true; tower.add(c); sph(0.004, mat('#d6a94a', { rough: 0.3, metal: 0.6 }), s * 0.095, 0.2, 0, tower, 8, 6);
      box(0.004, 0.016, 0.003, mat('#241a14'), s * 0.095, 0.1, 0.0235, tower); }
    // curtain wall stubs either side
    for (const s of [-1, 1]) { box(0.09, 0.05, 0.02, stone, s * 0.18, 0.025, 0.0, tower); for (let k = 0; k < 4; k++) box(0.012, 0.01, 0.022, stoneD, s * (0.145 + k * 0.025), 0.055, 0, tower); }
    // a plain wooden toll arm on a post (the barrier is the film's own prop; this one is the map-scale marker)
    box(0.004, 0.026, 0.004, mat('#5a3a1c'), -0.07, 0.013, 0.07, tower); const arm = box(0.09, 0.0045, 0.0045, mat('#d8d0c0'), -0.025, 0.027, 0.07, tower); for (let k = 0; k < 4; k++) box(0.01, 0.0047, 0.0047, mat('#c8392e'), -0.058 + k * 0.02, 0.027, 0.07, tower); void arm;
  }
  return { group, tower, towerTop: tower.position.clone().add(V(0, 0.2, 0)), pier: V(PIER.x1, 0.02, PIER.z) };
}
function stoneTex() {
  return canvasTexture(256, 256, (c) => {
    c.fillStyle = '#b6ae9c'; c.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 10; row++) { const y = row * 25.6, off = (row % 2) * 16; for (let k = -1; k < 8; k++) { const w = 32, x = k * w + off; const sh = 0.86 + 0.14 * ((row * 7 + k * 13) % 5) / 4; c.fillStyle = `rgb(${Math.round(182 * sh)},${Math.round(174 * sh)},${Math.round(156 * sh)})`; c.fillRect(x + 1, y + 1, w - 2, 23); } }
    c.strokeStyle = 'rgba(60,50,40,0.6)'; c.lineWidth = 2; for (let row = 0; row <= 10; row++) { c.beginPath(); c.moveTo(0, row * 25.6); c.lineTo(256, row * 25.6); c.stroke(); }
  }, [1, 1]);
}

// ------------------------------------------------------------------------------------------------ the continent
export interface Continent {
  group: THREE.Group; chunks: { pivot: THREE.Group; x: number; z: number }[]; beach: THREE.Vector3; plaquePos: THREE.Vector3; fallBase: THREE.Vector3;
  update(t: number, camera?: THREE.Camera): void; setShake(tb: number | null, x: number, z: number): void;
}
export function buildContinent(): Continent {
  const group = new THREE.Group(), R = rr(77);
  group.add(terrainMesh(-MW / 2, -0.8, -MH / 2, MH / 2, 0.01, hC, colC));
  // forest: broadleaf low, pines high, palms on the sand
  const specs: TreeSpec[] = [];
  for (let i = 0; i < 6000 && specs.length < 560; i++) {
    const x = -2.0 + R() * 1.18, z = (R() - 0.5) * 1.9, d = coastC(z) - x; if (d < 0.07) continue;
    const h = hC(x, z); if (h < 0.018 || h > 0.2) continue;
    if (riverDist(x, z) < 0.045) continue; const f = fbm(x * 6 + 9, z * 6, 60, 3); if (f < 0.4 && R() < 0.85) continue;
    const kind: 0 | 1 | 2 = h > 0.075 ? 1 : d < 0.15 ? (R() < 0.6 ? 2 : 0) : (R() < 0.18 ? 1 : 0);
    const base = kind === 1 ? new THREE.Color('#2a7a46') : kind === 2 ? new THREE.Color('#3aa05a') : new THREE.Color().setHSL(0.27 + R() * 0.07, 0.55, 0.3 + R() * 0.12);
    specs.push({ x, z, y: h - 0.002, h: (0.05 + R() * 0.05) * (kind === 2 ? 1.1 : 1), kind, col: base, rot: R() * 6 });
  }
  const chunks = plantTrees(group, specs, -2.0, -1);
  // river ribbon following the terrain (the flowing texture scrolls with t), and the waterfall veil over the mesa edge
  const streak = canvasTexture(64, 128, (c) => { c.fillStyle = '#44b0ec'; c.fillRect(0, 0, 64, 128); c.fillStyle = 'rgba(255,255,255,0.75)'; for (let k = 0; k < 7; k++) { c.fillRect(6 + k * 9 + (k % 2) * 2, (k * 37) % 128, 3, 40 + (k * 13) % 30); c.fillRect(6 + k * 9, (k * 37 + 64) % 128, 2, 24); } }, [1, 1]);
  streak.wrapS = streak.wrapT = THREE.RepeatWrapping;
  const rp: THREE.Vector3[] = []; { for (let i = 0; i + 1 < RIVER.length; i++) for (let k = 0; k < 10; k++) { const u = k / 10; rp.push(V(lerp(RIVER[i][0], RIVER[i + 1][0], u), 0, lerp(RIVER[i][1], RIVER[i + 1][1], u))); } rp.push(V(RIVER[RIVER.length - 1][0], 0, RIVER[RIVER.length - 1][1])); }
  { const pos: number[] = [], uv: number[] = [], idx: number[] = []; let acc = 0;
    rp.forEach((p, i) => { const a = rp[Math.max(0, i - 1)], b = rp[Math.min(rp.length - 1, i + 1)]; let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const w = 0.018 + 0.012 * (i / rp.length);
      if (i) acc += Math.hypot(p.x - rp[i - 1].x, p.z - rp[i - 1].z);
      for (const s of [-1, 1]) { const x = p.x - dz * w * s, z = p.z + dx * w * s; pos.push(x, Math.max(hC(x, z), hC(p.x, p.z) - 0.004) + 0.002, z); uv.push(s < 0 ? 0 : 1, acc * 8); }
      if (i) { const a2 = (i - 1) * 2, b2 = i * 2; idx.push(a2, b2, a2 + 1, a2 + 1, b2, b2 + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const rm = noInk(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: streak, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, emissive: '#2a80c0', emissiveIntensity: 0.25 }))); rm.receiveShadow = true; group.add(rm); }
  const fx = cliffX(FALL.z) + 0.006, fz = FALL.z, topY = hC(fx - 0.03, fz) + 0.004, botY = hC(fx + 0.03, fz) + 0.002;
  const fallM = new THREE.MeshBasicMaterial({ map: streak.clone(), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false, color: '#d8f0ff' });
  fallM.map!.wrapS = fallM.map!.wrapT = THREE.RepeatWrapping; fallM.map!.repeat.set(1, 1.4); fallM.map!.needsUpdate = true;
  const fall = noInk(new THREE.Mesh(new THREE.PlaneGeometry(0.044, topY - botY + 0.012), fallM)); fall.rotation.y = Math.PI / 2; fall.position.set(fx + 0.001, (topY + botY) / 2, fz); group.add(fall);
  // mist at the foot, little soft puffs bobbing
  const mist: { m: THREE.Mesh; ph: number }[] = [], pt = puffTexture(9);
  for (let i = 0; i < 7; i++) { const m = noInk(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: pt, color: '#f4faff', transparent: true, opacity: 0.55, depthWrite: false, fog: false }))); m.renderOrder = 30; group.add(m); mist.push({ m, ph: i * 1.3 }); }
  // some boulders, flower dabs and a lone tall tree
  const rock = mat('#98948c', { rough: 0.95 });
  for (let i = 0; i < 26; i++) { const x = -2.0 + R() * 1.1, z = (R() - 0.5) * 1.8; if (coastC(z) - x < 0.06 || hC(x, z) < 0.015 || riverDist(x, z) < 0.04) continue; const r = 0.008 + R() * 0.012, o = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rock); o.position.set(x, hC(x, z) + r * 0.3, z); o.rotation.set(R() * 3, R() * 3, 0); o.scale.y = 0.7; o.castShadow = true; group.add(o); }
  const fl = ['#ff6a8a', '#ffd23a', '#ffffff', '#ff9a3a'];
  for (let i = 0; i < 90; i++) { const x = -2.0 + R() * 1.0, z = (R() - 0.5) * 1.8; if (coastC(z) - x < 0.1 || hC(x, z) < 0.02 || hC(x, z) > 0.07 || riverDist(x, z) < 0.04) continue; const o = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 5, 4), mat(fl[i % 4], { rough: 0.7, flat: false })); o.position.set(x, hC(x, z) + 0.004, z); group.add(o); }
  const beach = V(coastC(0.03) + 0.02, hC(coastC(0.03) + 0.02, 0.03), 0.03);
  const pz = 0.4, px = coastC(pz) - 0.075;
  return {
    group, chunks, beach, plaquePos: V(px, hC(px, pz), pz), fallBase: V(fx + 0.02, botY, fz),
    update(t, camera) {
      streak.offset.y = -(t * 0.9) % 1; (fallM.map as THREE.Texture).offset.y = -(t * 2.4) % 1; fallM.map!.needsUpdate = false;
      mist.forEach((s, i) => { const u = (t * 0.55 + s.ph) % 3, k = u / 3; s.m.position.set(fx + 0.025 + 0.012 * Math.sin(s.ph + t) + k * 0.03, botY + 0.012 + k * 0.05, fz + 0.02 * Math.sin(s.ph * 2.1 + t * 0.7)); const sc = 0.04 + 0.05 * k; s.m.scale.set(sc, sc, 1); (s.m.material as THREE.MeshBasicMaterial).opacity = 0.6 * Math.sin(Math.PI * k) ** 1.2; if (camera) s.m.quaternion.copy(camera.quaternion); void i; });
      if (camera) fall.rotation.y = Math.PI / 2;
    },
    setShake(tb, x, z) {
      this.chunks.forEach((c) => { c.pivot.rotation.set(0, 0, 0); });
      void tb; void x; void z;
    },
  };
}
/** forest chunks shake after the bump (called by the set each frame) */
export function shakeChunks(chunks: { pivot: THREE.Group; x: number; z: number }[], t: number, tb: number, bx: number, bz: number) {
  for (const c of chunks) {
    const d = Math.hypot(c.x - bx, c.z - bz), tau = t - tb - d * 0.35;
    if (tau < 0 || tau > 2.4) { c.pivot.rotation.set(0, 0, 0); c.pivot.position.y = 0; continue; }
    const a = 0.055 * Math.exp(-2.6 * tau) * Math.exp(-d * 0.7);
    c.pivot.rotation.set(a * Math.sin(22 * tau), 0, a * Math.cos(19 * tau + 1));
    c.pivot.position.y = 0.002 * Math.abs(Math.sin(17 * tau)) * Math.exp(-3 * tau) * Math.exp(-d * 0.7);
  }
}

// ------------------------------------------------------------------------------------------------ the fog
export interface FogOpts { x0: number; x1: number }
export class Fog {
  readonly group = new THREE.Group();
  /** objects to register in core.veils: they suppress the ink behind them in proportion to their alpha (depth-tested), so nothing is outlined through the fog */
  readonly veils: THREE.Object3D[] = [];
  private sheets: { mesh: THREE.Mesh; env: Float32Array; nx: number; nz: number; speed: [number, number]; y: number; k: number }[] = [];
  private puffs: { m: THREE.Mesh; x: number; z: number; y: number; s: number; ph: number; a: number }[] = [];
  private reveal: { t0: number; x: number; z: number } | null = null;
  readonly X0 = -2.32; readonly X1 = 0.7; readonly Z0 = -1.16; readonly Z1 = 1.16;
  constructor() {
    const NX = 70, NZ = 40, nS = 13, R = rr(5);
    for (let k = 0; k < nS; k++) {
      const y = 0.016 + 0.012 * k + 0.0009 * k * k, g = new THREE.PlaneGeometry(this.X1 - this.X0, this.Z1 - this.Z0, NX, NZ); g.rotateX(-Math.PI / 2);
      const pa = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute; const env = new Float32Array(pa.count), col = new Float32Array(pa.count * 4);
      const eastEdge = k <= 8 ? 0.62 - 0.07 * k : -0.95 - 0.04 * (k - 9); // lower sheets reach farther east: the fog wall rises toward the west
      for (let i = 0; i < pa.count; i++) {
        const x = (this.X0 + this.X1) / 2 + pa.getX(i), z = pa.getZ(i);
        pa.setXYZ(i, x, 0, z); uv.setXY(i, (x - this.X0) * 0.55, (z - this.Z0) * 0.55);
        const e = sstep(eastEdge, eastEdge - 0.45, x) * sstep(1.15, 1.11, Math.abs(z)) * (0.82 + 0.18 * Math.sin(z * 3 + k)) * sstep(this.X0 - 0.02, this.X0 + 0.2, x);
        env[i] = e; const top = k / (nS - 1); col[i * 4] = lerp(0.66, 0.97, top); col[i * 4 + 1] = lerp(0.76, 0.98, top); col[i * 4 + 2] = lerp(0.92, 1.0, top); col[i * 4 + 3] = e;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      const tx = this.noiseTex(k * 11 + 3, k / (nS - 1)); tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      const m = noInk(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tx, vertexColors: true, transparent: true, opacity: Math.min(0.85, 0.55 + 0.04 * k), depthWrite: false, fog: false })));
      m.position.y = y; m.renderOrder = 10 + k; m.frustumCulled = false; m.layers.enable(3); this.veils.push(m); this.group.add(m);
      this.sheets.push({ mesh: m, env, nx: NX, nz: NZ, speed: [0.012 + 0.004 * R(), 0.006 * (R() - 0.5)], y, k });
    }
    const pt = puffTexture(4);
    for (let i = 0; i < 230; i++) {
      const x = lerp(-2.25, 0.62, Math.pow(R(), 0.85)), z = (R() - 0.5) * 2.2, east = clamp01((x + 0.2) / 0.8);
      const m = noInk(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: pt, color: new THREE.Color().setHSL(0.6, 0.3, 0.82 + 0.1 * R()), transparent: true, opacity: 0, depthWrite: false, fog: false })));
      m.renderOrder = 40; m.frustumCulled = false; m.layers.enable(3); this.veils.push(m); this.group.add(m);
      this.puffs.push({ m, x, z, y: 0.02 + R() * (0.1 + 0.28 * (1 - east)), s: 0.22 + R() * (0.3 + 0.45 * (1 - east)), ph: R() * 6.28, a: 0.4 + 0.25 * R() });
    }
  }
  private noiseTex(seed: number, top: number) {
    const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!, im = c.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0, a = 0.5, n = 0; for (let o = 0; o < 4; o++) { const p = 4 << o; v += a * pnoise(x / W * p, y / H * p, p, seed + o * 5); n += a; a *= 0.55; } v /= n;
      const lo = 0.55 - 0.3 * top, al = lo + (1 - lo) * sstep(0.28, 0.7, v), sh = 0.8 + 0.2 * sstep(0.25, 0.75, v); const o = (y * W + x) * 4; im.data[o] = Math.round(255 * sh); im.data[o + 1] = Math.round(255 * sh); im.data[o + 2] = Math.round(255 * Math.min(1, sh + 0.04)); im.data[o + 3] = Math.round(al * 255);
    }
    c.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  /** the fog parts like a circular hole growing from (x, z) from t0 */
  setReveal(t0: number | null, x = -1.1, z = 0.03) { this.reveal = t0 === null ? null : { t0, x, z }; }
  radius(t: number) { if (!this.reveal) return -1; const u = t - this.reveal.t0; return u < 0 ? -1 : 0.55 * (1 - Math.exp(-u / 0.05)) + 1.6 * u * (1 - 0.1 * Math.min(1, u / 2)); }
  update(t: number, camera?: THREE.Camera) {
    const Rd = this.radius(t), rv = this.reveal;
    for (const s of this.sheets) {
      const col = (s.mesh.geometry.attributes.color as THREE.BufferAttribute), pa = s.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const tx = (s.mesh.material as THREE.MeshBasicMaterial).map!; tx.offset.set(t * s.speed[0], t * s.speed[1]);
      if (rv && Rd > 0 || s.mesh.userData.dirty) {
        for (let i = 0; i < col.count; i++) { const d = Math.hypot(pa.getX(i) - rv!.x, pa.getZ(i) - rv!.z); col.setW(i, s.env[i] * sstep(Rd - 0.16 - 0.02 * s.k, Rd + 0.02 * s.k, d)); }
        col.needsUpdate = true; s.mesh.userData.dirty = Rd < 4;
      } else if (!rv && s.mesh.userData.dirty !== false) { for (let i = 0; i < col.count; i++) col.setW(i, s.env[i]); col.needsUpdate = true; s.mesh.userData.dirty = false; }
      s.mesh.position.y = s.y + 0.0022 * Math.sin(t * 0.6 + s.k * 1.3);
    }
    for (const p of this.puffs) {
      const bob = 0.012 * Math.sin(t * 0.7 + p.ph), d = rv ? Math.hypot(p.x - rv.x, p.z - rv.z) : 99, gone = rv && Rd > 0 ? sstep(Rd - 0.2, Rd + 0.05, d) : 1;
      const m = p.m; m.position.set(p.x + 0.03 * Math.sin(t * 0.3 + p.ph), p.y + bob + (1 - gone) * 0.12, p.z + 0.02 * Math.cos(t * 0.25 + p.ph));
      (m.material as THREE.MeshBasicMaterial).opacity = p.a * gone; const sc = p.s * (0.9 + 0.1 * Math.sin(t * 0.5 + p.ph)) * (0.7 + 0.3 * gone); m.scale.set(sc, sc * 0.7, 1);
      if (camera) m.quaternion.copy(camera.quaternion); m.rotateZ(p.ph);
    }
  }
}

// ------------------------------------------------------------------------------------------------ BOOM: smoke wisps, flying leaves, splash ring, kicked-up sand
export class Boom {
  readonly group = new THREE.Group();
  readonly veils: THREE.Object3D[] = [];
  private puffs: { m: THREE.Mesh; vx: number; vz: number; vy: number; s: number; ph: number; warm: number; delay: number }[] = [];
  private leaves: { m: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; ph: number; delay: number }[] = [];
  private ring: THREE.Mesh; private ring2: THREE.Mesh; private flash: THREE.Sprite;
  private ev: { t0: number; p: THREE.Vector3 } | null = null;
  constructor() {
    const R = rr(9), pt = puffTexture(2);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.283 + R() * 0.4, sp = 0.18 + R() * 0.3, warm = R() < 0.5 ? 1 : 0;
      const m = noInk(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: pt, color: warm ? '#e2cfa4' : '#fbf6ec', transparent: true, opacity: 0, depthWrite: false, fog: false })));
      m.renderOrder = 50; m.visible = false; m.frustumCulled = false; m.layers.enable(3); this.veils.push(m); this.group.add(m);
      this.puffs.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 0.16 + R() * 0.2, s: 0.12 + R() * 0.16, ph: R() * 6.28, warm, delay: R() * 0.1 });
    }
    const lg = new THREE.ShapeGeometry((() => { const s = new THREE.Shape(); s.moveTo(0, -0.01); s.quadraticCurveTo(0.008, -0.002, 0, 0.012); s.quadraticCurveTo(-0.008, -0.002, 0, -0.01); return s; })());
    const cols = ['#5cc04a', '#3a9a3a', '#8ad84a', '#2f7a3a', '#c8d84a'];
    for (let i = 0; i < 34; i++) {
      const a = R() * 6.283, sp = 0.05 + R() * 0.28;
      const m = noInk(new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide, fog: false }))); m.visible = false; m.frustumCulled = false; m.scale.setScalar(1.1 + R() * 0.9); this.group.add(m);
      this.leaves.push({ m, v: V(Math.cos(a) * sp, 0.34 + R() * 0.36, Math.sin(a) * sp), spin: V((R() - 0.5) * 14, (R() - 0.5) * 14, (R() - 0.5) * 14), ph: R() * 6.28, delay: R() * 0.15 });
    }
    const rg = new THREE.RingGeometry(0.8, 1, 36); rg.rotateX(-Math.PI / 2);
    this.ring = noInk(new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false }))); this.ring.visible = false; this.ring.renderOrder = 5;
    this.ring2 = noInk(new THREE.Mesh(rg, (this.ring.material as THREE.MeshBasicMaterial).clone())); this.ring2.visible = false; this.ring2.renderOrder = 5;
    this.group.add(this.ring, this.ring2);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTex(), color: new THREE.Color('#fff2c8').multiplyScalar(1.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.flash.layers.set(1); this.flash.visible = false; this.group.add(this.flash);
  }
  trigger(t0: number, p: THREE.Vector3) { this.ev = { t0, p: p.clone() }; }
  update(t: number, camera?: THREE.Camera) {
    const e = this.ev; this.ring.visible = this.ring2.visible = false; this.flash.visible = false;
    for (const p of this.puffs) p.m.visible = false; for (const l of this.leaves) l.m.visible = false;
    if (!e) return; const tau = t - e.t0; if (tau < 0 || tau > 3) return;
    if (tau < 0.22) { this.flash.visible = true; this.flash.position.set(e.p.x, e.p.y + 0.05, e.p.z); this.flash.scale.setScalar(0.25 + 0.9 * easeOutCubic(tau / 0.22)); (this.flash.material as THREE.SpriteMaterial).opacity = 1 - tau / 0.22; }
    for (const p of this.puffs) {
      const a = tau - p.delay; if (a < 0 || a > 1.9) continue; const u = a / 1.9, m = p.m; m.visible = true;
      const k = 1 - Math.exp(-3.2 * a);
      m.position.set(e.p.x + p.vx * k * 0.6, e.p.y + 0.03 + p.vy * k * 0.5 + 0.03 * u, e.p.z + p.vz * k * 0.6);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.95 * Math.min(1, a / 0.04) * Math.pow(1 - u, 1.3);
      const sc = p.s * 1.25 * (0.5 + 1.7 * k + 0.3 * u); m.scale.set(sc, sc * 0.85, 1); if (camera) m.quaternion.copy(camera.quaternion); m.rotateZ(p.ph + a * 0.6 * (p.warm ? 1 : -1));
    }
    for (const l of this.leaves) {
      const a = tau - l.delay; if (a < 0 || a > 2.6) continue; const m = l.m; m.visible = true;
      const g = 0.38, drag = 1 - Math.exp(-2.2 * a), vyEff = l.v.y * (1 - Math.exp(-2.4 * a)) / 2.4 - 0.5 * g * a * a * (1 - 0.5 * Math.min(1, a / 1.2));
      m.position.set(e.p.x + l.v.x * drag / 2.2 * 1.6 + 0.01 * Math.sin(a * 8 + l.ph), e.p.y + 0.04 + vyEff * 1.0 + 0.02, e.p.z + l.v.z * drag / 2.2 * 1.6 + 0.01 * Math.cos(a * 7 + l.ph));
      if (m.position.y < e.p.y) { m.visible = false; continue; }
      m.rotation.set(l.spin.x * a, l.spin.y * a, l.spin.z * a); m.scale.setScalar((1.1 + (l.ph % 1)) * (1 - 0.6 * smoothstep(1.9, 2.6, a)));
    }
    for (const [rg, d, s] of [[this.ring, 0, 0.5], [this.ring2, 0.14, 0.34]] as [THREE.Mesh, number, number][]) {
      const a = tau - d; if (a < 0 || a > 1.0) continue; rg.visible = true; const u = a / 1.0;
      rg.position.set(e.p.x, 0.007, e.p.z); rg.scale.setScalar(0.03 + s * easeOutCubic(u)); (rg.material as THREE.MeshBasicMaterial).opacity = 0.8 * Math.pow(1 - u, 1.5);
    }
  }
}

// ------------------------------------------------------------------------------------------------ birds
function makeBird(body: string, wing: string, belly: string, parrot: boolean) {
  const g = new THREE.Group(), s = parrot ? 0.04 : 0.033;
  const bm = mat(body, { rough: 0.6, flat: false }), wm = new THREE.MeshStandardMaterial({ color: wing, roughness: 0.7, side: THREE.DoubleSide });
  const b = sph(0.5 * s, bm, 0, 0, 0, g, 10, 8); b.scale.set(1.5, 0.9, 0.8);
  sph(0.34 * s, mat(belly, { rough: 0.6, flat: false }), 0.1 * s, -0.12 * s, 0, g, 8, 6);
  const head = sph(0.3 * s, mat(parrot ? body : '#6a7a8a', { rough: 0.6, flat: false }), 0.72 * s, 0.2 * s, 0, g, 9, 7);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.1 * s, 0.26 * s, 6), mat(parrot ? '#f0e0c0' : '#e0a050')); beak.rotation.z = -Math.PI / 2 - 0.3; beak.position.set(1.0 * s, 0.17 * s, 0); g.add(beak);
  sph(0.05 * s, mat('#111'), 0.9 * s, 0.28 * s, 0.14 * s, g, 5, 4); sph(0.05 * s, mat('#111'), 0.9 * s, 0.28 * s, -0.14 * s, g, 5, 4);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.17 * s, parrot ? 1.1 * s : 0.6 * s, 5), mat(parrot ? wing : '#8a96a2', { rough: 0.6 })); tail.rotation.z = Math.PI / 2 + 0.1; tail.position.set(-(parrot ? 1.0 : 0.7) * s, -0.05 * s, 0); g.add(tail);
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute([0.35 * s, 0, 0, -0.5 * s, 0, 0, -0.35 * s, 0, 0.95 * s, 0.25 * s, 0, 0.55 * s], 3)); wg.setIndex([0, 1, 2, 0, 2, 3]); wg.computeVertexNormals();
  const wl = new THREE.Mesh(wg, wm), wr = new THREE.Mesh(wg, wm); wl.position.y = 0.12 * s; wr.position.y = 0.12 * s; wr.scale.z = -1;
  const pl = new THREE.Group(), pr = new THREE.Group(); pl.add(wl); pr.add(wr); pl.position.y = pr.position.y = 0.1 * s; g.add(pl, pr);
  g.userData = { pl, pr }; g.traverse((o) => { (o as THREE.Mesh).castShadow = true; }); return g;
}
export class Flock {
  readonly group = new THREE.Group();
  private birds: { g: THREE.Group; kind: 'parrot' | 'pigeon'; p0: THREE.Vector3; r: number; w: number; h: number; ph: number; ex: number; fl: number }[] = [];
  private t0 = Infinity; private center = V(-1.5, 0, 0.05);
  constructor() {
    const R = rr(19), P = [['#e63a2e', '#2a6ad8', '#f5c030'], ['#2a6ad8', '#f5c030', '#e63a2e'], ['#f5c030', '#e63a2e', '#2aa84a'], ['#2aa84a', '#e63a2e', '#f5c030'], ['#e63a2e', '#f5c030', '#2a6ad8']];
    for (let i = 0; i < 12; i++) { const c = P[i % P.length]; const g = makeBird(c[0], c[1], c[2], true); g.visible = false; this.group.add(g); this.birds.push({ g, kind: 'parrot', p0: V(-1.15 - R() * 0.25, 0.08, (R() - 0.5) * 0.5), r: 0.28 + R() * 0.22, w: 0.9 + R() * 0.5, h: 0.32 + R() * 0.16, ph: R() * 6.28, ex: 0.8 + R() * 0.4, fl: 24 + R() * 6 }); }
    for (let i = 0; i < 9; i++) { const g = makeBird('#aab4c0', '#8a96a2', '#e8ecf0', false); g.visible = false; this.group.add(g); this.birds.push({ g, kind: 'pigeon', p0: V(-1.1 - R() * 0.3, 0.07, (R() - 0.5) * 0.7), r: 0.5 + R() * 0.3, w: 0.5 + R() * 0.25, h: 0.5 + R() * 0.2, ph: R() * 6.28, ex: 0.7 + R() * 0.5, fl: 20 + R() * 5 }); }
  }
  /** the flock rises from the forest at t0 (the bump / the reveal) and then circles */
  startle(t0: number) { this.t0 = t0; }
  private pos(b: Flock['birds'][0], t: number, out: THREE.Vector3) {
    const u = t - this.t0, c = this.center, orb = b.w * t + b.ph, s = smoothstep(0, 2.2, u);
    const ox = c.x + Math.cos(orb) * b.r * b.ex, oz = c.z + Math.sin(orb) * b.r, oy = b.h + 0.03 * Math.sin(orb * 2.3);
    const arc = Math.sin(Math.PI * Math.min(1, u / 2.2)) * 0.14;
    out.set(lerp(b.p0.x, ox, s), lerp(b.p0.y, oy, easeOutCubic(Math.min(1, u / 1.8))) + arc, lerp(b.p0.z, oz, s)); return out;
  }
  update(t: number) {
    const a = V(0, 0, 0), b2 = V(0, 0, 0);
    for (const b of this.birds) {
      const u = t - this.t0; if (u < 0) { b.g.visible = false; continue; } b.g.visible = true;
      this.pos(b, t, a); this.pos(b, t + 0.03, b2); b.g.position.copy(a);
      const d = b2.clone().sub(a); b.g.rotation.set(0, Math.atan2(-d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0.8, 'YXZ');
      b.g.rotateX(0.25 * Math.sin(t * 1.3 + b.ph));
      const fl = Math.sin(t * b.fl + b.ph) * 0.9; (b.g.userData.pl as THREE.Group).rotation.x = fl; (b.g.userData.pr as THREE.Group).rotation.x = -fl;
    }
  }
}

// ------------------------------------------------------------------------------------------------ a 3D sea serpent (lazy humps bobbing, head turning)
export class Serpent {
  readonly group = new THREE.Group(); private humps: THREE.Group[] = []; private head = new THREE.Group(); private neck: THREE.Mesh[] = [];
  constructor(readonly x: number, readonly z: number, readonly ry: number, readonly s = 1) {
    this.group.position.set(x, 0.008, z); this.group.rotation.y = ry; this.group.scale.setScalar(s);
    const skin = mat('#58b86a', { rough: 0.55, flat: false }), belly = mat('#e8e0a0', { rough: 0.6, flat: false }), spike = mat('#e8643a', { rough: 0.6 });
    // three arched coils (half tori standing in the water) with a fin on each
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group(); g.position.set(-0.13 - i * 0.115, 0.0, 0); this.group.add(g);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.04 - i * 0.004, 0.017 - i * 0.002, 8, 16, Math.PI), skin); arc.castShadow = true; g.add(arc);
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.022, 4), spike); fin.position.set(0, 0.052 - i * 0.004, 0); g.add(fin);
      this.humps.push(g);
    }
    for (let i = 0; i < 7; i++) { const n = sph(0.02 - i * 0.0012, i % 2 ? belly : skin, 0, 0, 0, this.group, 10, 8); this.neck.push(n); }
    sph(0.028, skin, 0, 0, 0, this.head, 12, 10).scale.set(1.35, 1, 1);
    for (const s2 of [-1, 1]) { sph(0.0085, mat('#fff'), 0.022, 0.014, s2 * 0.016, this.head, 8, 6); sph(0.0042, mat('#111'), 0.029, 0.014, s2 * 0.017, this.head, 6, 5); const f = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.028, 4), spike); f.position.set(-0.012, 0.03, s2 * 0.018); f.rotation.z = 0.5; this.head.add(f); }
    box(0.026, 0.005, 0.022, belly, 0.012, -0.015, 0, this.head);
    this.group.add(this.head);
  }
  update(t: number) {
    this.humps.forEach((h, i) => { h.position.y = -0.006 + 0.026 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.5)); h.rotation.z = 0.05 * Math.sin(t * 1.1 + i); });
    const hy = 0.1 + 0.012 * Math.sin(t * 1.6), tilt = 0.5 * Math.sin(t * 0.8); // peering round
    this.neck.forEach((n, i) => { const u = i / (this.neck.length - 1); n.position.set(-0.02 + 0.03 * u + 0.008 * Math.sin(t * 1.2 + u * 3) * u, -0.01 + hy * Math.pow(u, 0.9), 0.012 * Math.sin(t * 0.9 + u * 2) * u); });
    this.head.position.set(0.03, hy + 0.01, 0.012 * Math.sin(t * 0.9)); this.head.rotation.set(0, tilt, -0.15 + 0.1 * Math.sin(t * 1.9));
  }
}

// ------------------------------------------------------------------------------------------------ brass compass (spins wildly while lost)
export class Compass {
  readonly group = new THREE.Group(); private needle: THREE.Group; private lid: THREE.Group; private dial: THREE.Mesh;
  constructor(readonly radius = 0.1) {
    const r = radius, brass = new THREE.MeshStandardMaterial({ color: '#e0b24a', metalness: 0.7, roughness: 0.28, emissive: '#3a2605', emissiveIntensity: 0.35 });
    const brassD = new THREE.MeshStandardMaterial({ color: '#b88a30', metalness: 0.6, roughness: 0.4 });
    const g = this.group;
    g.add(lathe([[0.001, 0], [r * 1.04, 0], [r * 1.1, 0.01], [r * 1.1, 0.04 * r / 0.1 + 0.012], [r * 1.04, 0.05 * r / 0.1 + 0.012], [r * 1.0, 0.05 * r / 0.1 + 0.008], [r * 0.96, 0.015], [0.001, 0.015]], brass, 40));
    // dial: painted ring + rose (decorative, no letters)
    const dt = canvasTexture(512, 512, (c) => { c.fillStyle = '#f6ecd0'; c.fillRect(0, 0, 512, 512); drawRose(c, 256, 256, 168, '#3a2a28', '#f2dfa4', '#c25a3c'); c.strokeStyle = '#3a2a28'; c.lineWidth = 5; c.beginPath(); c.arc(256, 256, 236, 0, 7); c.stroke(); for (let k = 0; k < 120; k++) { const a = (k / 120) * Math.PI * 2, l = k % 10 === 0 ? 26 : 12; c.lineWidth = k % 10 === 0 ? 4 : 2; c.beginPath(); c.moveTo(256 + Math.cos(a) * 236, 256 + Math.sin(a) * 236); c.lineTo(256 + Math.cos(a) * (236 - l), 256 + Math.sin(a) * (236 - l)); c.stroke(); } });
    this.dial = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 40), new THREE.MeshStandardMaterial({ map: dt, roughness: 0.5 })); this.dial.rotation.x = -Math.PI / 2; this.dial.position.y = 0.017; this.dial.receiveShadow = true; g.add(this.dial);
    const hy = 0.05 * r / 0.1 + 0.012; tor(r * 1.0, r * 0.045, brass, 0, hy - 0.004, 0, g, 36).rotation.x = Math.PI / 2;
    this.needle = new THREE.Group(); this.needle.position.y = 0.03; g.add(this.needle);
    const nr = new THREE.Mesh(new THREE.ConeGeometry(r * 0.09, r * 0.8, 4), mat('#d8392e', { rough: 0.4 })); nr.rotation.x = Math.PI / 2; nr.position.z = -r * 0.4; nr.scale.y = 1; this.needle.add(nr);
    const nw = new THREE.Mesh(new THREE.ConeGeometry(r * 0.09, r * 0.8, 4), mat('#f2f2f2', { rough: 0.4 })); nw.rotation.x = -Math.PI / 2; nw.position.z = r * 0.4; this.needle.add(nw);
    sph(r * 0.075, brass, 0, 0.02, 0, this.needle, 12, 8);
    // glass top (clear, thin) + a hinged lid standing open behind
    const glass = new THREE.Mesh(new THREE.CircleGeometry(r * 0.98, 40), new THREE.MeshStandardMaterial({ color: '#d8f0ff', transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false })); glass.rotation.x = -Math.PI / 2; glass.position.y = hy - 0.012; noInk(glass); g.add(glass);
    this.lid = new THREE.Group(); this.lid.position.set(0, 0, -r * 1.08); g.add(this.lid);
    const lid = lathe([[0.001, 0], [r * 1.05, 0.0], [r * 1.12, 0.012], [r * 1.12, 0.026], [r * 1.0, 0.03], [0.001, 0.03]], brass, 40); lid.rotation.x = Math.PI / 2; lid.position.set(0, r * 1.1, -0.0); this.lid.add(lid); this.lid.rotation.x = -0.18;
    // a brass ring to hang it, and a tiny chain
    tor(r * 0.22, r * 0.04, brassD, 0, hy, r * 1.26, g, 16); const chain = tor(r * 0.5, r * 0.02, brassD, 0, hy - 0.004, r * 1.9, g, 12); chain.rotation.x = Math.PI / 2; chain.scale.set(0.5, 1, 1);
  }
  setAngle(a: number) { this.needle.rotation.y = a; }
}

// ------------------------------------------------------------------------------------------------ the carved wooden plaque (revealed only from t0)
export class Plaque {
  readonly group = new THREE.Group(); private board: THREE.Mesh; private built = false; private post: THREE.Group; private sand: THREE.Mesh[] = [];
  readonly size = { w: 0.6, h: 0.36 };
  constructor(readonly pos: THREE.Vector3, readonly yaw: number) {
    // everything is built, but invisible and WITHOUT the lettered texture: the text is painted only when the first visible frame is rendered
    this.group.position.copy(pos); this.group.rotation.y = yaw; this.group.visible = false;
    this.post = new THREE.Group(); this.group.add(this.post);
    const w = this.size.w, h = this.size.h, wood = mat('#8a5a30', { rough: 0.85, flat: false }), woodD = mat('#5a3418', { rough: 0.9, flat: false });
    for (const s of [-1, 1]) { cyl(0.012, 0.014, 0.34, woodD, s * (w / 2 - 0.05), 0.15, 0, 8, this.post); sph(0.015, woodD, s * (w / 2 - 0.05), 0.322, 0, this.post, 8, 6); }
    const bg = new THREE.BoxGeometry(w, h, 0.034, 1, 1, 1);
    this.board = new THREE.Mesh(bg, [woodD, woodD, woodD, woodD, new THREE.MeshStandardMaterial({ color: '#c89458', roughness: 0.85 }), woodD]); this.board.position.set(0, 0.2, 0.02); this.board.castShadow = this.board.receiveShadow = true; this.post.add(this.board);
    // a carved frame bead round the board and two iron-ish nail heads
    for (const [bw, bh, bx, by] of [[w + 0.02, 0.014, 0, h / 2], [w + 0.02, 0.014, 0, -h / 2], [0.014, h, -w / 2, 0], [0.014, h, w / 2, 0]] as number[][]) { const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.044), wood); b.position.set(bx, 0.2 + by, 0.02); b.castShadow = true; this.post.add(b); }
    for (const s of [-1, 1]) for (const v of [-1, 1]) sph(0.007, mat('#3a3a40', { rough: 0.4, metal: 0.6 }), s * (w / 2 - 0.03), 0.2 + v * (h / 2 - 0.03), 0.045, this.post, 8, 6);
    // a mound of sand round the posts
    const sm = mat('#f0d890', { rough: 1, flat: false });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), sm); m.position.set(s * (w / 2 - 0.05), 0, 0); m.scale.set(1.2, 0.5, 1.2); this.group.add(m); this.sand.push(m); }
  }
  private ensureText() {
    if (this.built) return; this.built = true;
    const W = 1024, H = 640, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
    const R = rr(4); c.fillStyle = '#c8935a'; c.fillRect(0, 0, W, H);
    for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#c08a52' : '#d09c64'; c.fillRect(0, k * (H / 6), W, H / 6 - 4); c.fillStyle = '#6a4220'; c.fillRect(0, (k + 1) * (H / 6) - 4, W, 4); }
    for (let i = 0; i < 260; i++) { c.strokeStyle = `rgba(90,52,24,${0.1 + 0.18 * R()})`; c.lineWidth = 1.5; const x = R() * W, y = R() * H; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + 60, y + 3, x + 120, y - 3, x + 200 + R() * 120, y + 1); c.stroke(); }
    c.strokeStyle = '#6a4220'; c.lineWidth = 8; c.strokeRect(28, 28, W - 56, H - 56); c.lineWidth = 3; c.strokeRect(44, 44, W - 88, H - 88);
    const word = (txt: string, y: number, size: number) => {
      c.font = `900 ${size}px Georgia, "Times New Roman", serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      let s = size; while (c.measureText(txt).width > W - 170 && s > 20) { s -= 4; c.font = `900 ${s}px Georgia, "Times New Roman", serif`; }
      c.fillStyle = 'rgba(255,230,180,0.65)'; c.fillText(txt, W / 2 + 3, y + 4); // lit lower edge of the groove
      c.fillStyle = '#6a3c16'; c.fillText(txt, W / 2, y); c.fillStyle = 'rgba(50,22,4,0.5)'; c.fillText(txt, W / 2 - 2, y - 3);
    };
    const A = ['COL', 'UMBUS'].join(''), B = ['AME', 'RICA'].join('');
    word(A, H * 0.31, 168); word(B, H * 0.7, 188);
    c.fillStyle = '#6a4220'; c.fillRect(W * 0.18, H * 0.5 - 4, W * 0.64, 8);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
    const m = (this.board.material as THREE.Material[])[4] as THREE.MeshStandardMaterial; m.map = t; m.bumpMap = t; m.bumpScale = 1.6; m.color.set('#ffffff'); m.needsUpdate = true;
  }
  /** t0 = the moment it pops up (a spring out of the sand). Nothing at all is rendered before t0. */
  update(t: number, t0: number | null) {
    if (t0 === null || t < t0) { this.group.visible = false; return; }
    this.ensureText(); this.group.visible = true;
    const a = t - t0, k = 1 - Math.exp(-7.5 * a) * Math.cos(15 * a); // spring with overshoot (zeta ~0.45)
    this.post.scale.set(1, Math.max(0.001, k), 1); this.post.position.y = -0.0; this.post.rotation.z = 0.12 * Math.exp(-5 * a) * Math.sin(20 * a);
    this.sand.forEach((m) => { m.scale.set(1.2 + 0.5 * Math.exp(-3 * a), 0.5 + 0.2 * Math.exp(-4 * a), 1.2 + 0.5 * Math.exp(-3 * a)); });
  }
}

// ------------------------------------------------------------------------------------------------ candles + sextant + quill (decor)
export function buildCandle(x: number, y: number, z: number, parent: THREE.Object3D): { flame: THREE.Mesh; glow: THREE.Sprite; pos: THREE.Vector3 } {
  const brass = new THREE.MeshStandardMaterial({ color: '#e0b24a', metalness: 0.7, roughness: 0.3, emissive: '#3a2605', emissiveIntensity: 0.3 });
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  g.add(lathe([[0.001, 0], [0.04, 0], [0.042, 0.006], [0.02, 0.014], [0.009, 0.03], [0.012, 0.05], [0.006, 0.07], [0.02, 0.08], [0.024, 0.09], [0.019, 0.096], [0.001, 0.09]], brass, 20));
  const wax = cyl(0.012, 0.012, 0.1, mat('#fff4da', { rough: 0.7, flat: false }), 0, 0.14, 0, 12, g);
  cyl(0.0014, 0.0014, 0.012, mat('#2a2018'), 0, 0.196, 0, 4, g);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd070').multiplyScalar(1.8) })); flame.scale.set(0.8, 1.9, 0.8); flame.position.y = 0.212; noInk(flame); g.add(flame);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTex(), color: new THREE.Color('#ffa850').multiplyScalar(0.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); glow.scale.setScalar(0.14); glow.layers.set(1); glow.position.y = 0.215; g.add(glow);
  void wax; return { flame, glow, pos: V(x, y + 0.215, z) };
}
export function buildSextant(parent: THREE.Object3D, x: number, y: number, z: number, ry: number) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g);
  const brass = new THREE.MeshStandardMaterial({ color: '#e0b24a', metalness: 0.7, roughness: 0.28, emissive: '#3a2605', emissiveIntensity: 0.3 }), dark = mat('#2a2018', { rough: 0.5 });
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 30, Math.PI / 3), brass); arc.rotation.set(Math.PI / 2, 0, Math.PI * 2 / 3 - 0.0); arc.position.set(0, 0.04, 0); arc.castShadow = true; g.add(arc);
  const a1 = cyl(0.0035, 0.0035, 0.11, brass, 0, 0, 0, 6, g); a1.rotation.z = Math.PI / 2 - 0.0; a1.position.set(-0.0, 0.044, 0.0);
  g.remove(a1);
  const P0 = V(0, 0.04, 0), P1 = V(0.1 * Math.cos(Math.PI / 6), 0.04, 0.1 * Math.sin(Math.PI / 6)), P2 = V(0.1 * Math.cos(5 * Math.PI / 6), 0.04, 0.1 * Math.sin(5 * Math.PI / 6));
  const tube = (a: THREE.Vector3, b: THREE.Vector3, m: THREE.Material, r = 0.004) => { const d = b.clone().sub(a), l = d.length(), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 6), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); o.castShadow = true; g.add(o); };
  tube(P0, P1, brass); tube(P0, P2, brass); tube(P0, V(0.1 * Math.cos(Math.PI / 2 + 0.2), 0.045, 0.1 * Math.sin(Math.PI / 2 + 0.2)), brass, 0.0028);
  box(0.02, 0.016, 0.016, dark, P1.x * 0.8, 0.05, P1.z * 0.8, g); box(0.018, 0.016, 0.008, mat('#9ad8f0', { rough: 0.1, metal: 0.8 }), P0.x + 0.005, 0.055, P0.z + 0.012, g);
  const t = cyl(0.008, 0.008, 0.07, brass, P2.x * 0.9, 0.05, P2.z * 0.9, 10, g); t.rotation.set(0, 0, Math.PI / 2); t.rotation.y = -0.3; t.position.set(P2.x * 0.85, 0.05, P2.z * 0.85 + 0.015);
  const hl = cyl(0.002, 0.002, 0.06, dark, 0.0, 0.015, 0, 5, g); hl.rotation.z = Math.PI / 2; for (const s of [-1, 1]) cyl(0.004, 0.004, 0.04, brass, s * 0.03, 0.01, 0.0, 6, g).rotation.x = 0.5 * s;
  return g;
}
export function buildQuill(parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  g.add(lathe([[0.001, 0], [0.034, 0], [0.036, 0.012], [0.03, 0.03], [0.02, 0.036], [0.016, 0.04], [0.019, 0.044]], mat('#17202c', { rough: 0.2, metal: 0.2, flat: false }), 22));
  const q = cyl(0.002, 0.002, 0.26, mat('#f4efe4', { rough: 0.7 }), 0, 0.12, -0.05, 6, g); q.rotation.x = -0.9;
  const v = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.12), new THREE.MeshStandardMaterial({ color: '#f4efe4', roughness: 0.8, side: THREE.DoubleSide })); v.position.set(0.008, 0.19, -0.13); v.rotation.set(-0.9, 0.2, 0.2); v.castShadow = true; g.add(v);
  return g;
}
export { coastE, hC, vnoise, fbm, pnoise, riverDist, drawRose };
