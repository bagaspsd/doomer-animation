// THE WAR-ROOM MAP TABLE (Almost History, "What If Franz Ferdinand's Driver Never Took That Wrong Turn?").
// A grounded cel-shaded 3D set: a heavy walnut table with brass trim and a green baize edge, a relief map of Europe on 1 July 1914
// (real Natural Earth borders regrouped into the 1914 powers, raised country slabs, painted tops), a brass-and-green-glass lamp over it and a dim
// study round it. Physical objects only: wooden DOMINOES (chain toppling), cold-war miniature ROCKETS on pads (launch with smoke trails) and
// jewelled imperial CROWNS (roll off and topple, or sit and glint). The characters are drawn elsewhere: the set only exports anchors.
//
// USAGE (any film that has a Core and an InteriorRig, see ww1/mapdemo.ts):
//   const table = buildMapTable();  scene.add(table.group);  core.collect(scene);          // once, before the first render
//   table.dominoes(t0, 'topple' | 'standing', tempo?);  table.rockets(t0, 'launch' | 'standing');  table.crowns(t0, 'fall' | 'on');
//   each frame:  table.update(t);  rig.apply(MAP_MOOD, table.focus, MAP_SHADOW);  table.light(rig-independent lamp is inside the group)
//   camera:      const cs = table.shots.wide(t0, t1)(t)            // a CamState (pos, tgt, fov, roll, focus, aperture), world offset included
// The whole set lives at MAP_OFF (the 'tableCutaway' world offset): the film shows it by making table.group visible for the shots that
// need it and cutting/dissolving to it from the street (like titanic2's OFF.* scenes).
import * as THREE from 'three';
import { box, cyl, mat, sph, tor } from '../titanic/kit';
import { boxUVs, canvasTexture, paint } from '../../engine/paint';
import { rng } from '../../engine/util';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Mood } from '../../engine/kit/interiors';
import { CamState } from '../../engine/kit/camera';
import { makeRig, P, Seg } from '../titanic2/r11_motion';
import { EUROPE } from './europe1914';
import { paintSheet, POWER_COL, slabH, lonlat } from './mapart1914';
import { Crowns, Dominoes, DomMode, CrownMode, Rockets, RocketMode, toScene, W, H, groundAt } from './mapobjects';

type N3 = [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** where the whole set stands in the world: far from every other scene (the film toggles table.group.visible), the 'tableCutaway' offset */
export const MAP_OFF = V(7000, 0, 0);
export const tableCutaway = { off: MAP_OFF, floorY: -0.84, center: MAP_OFF.clone().add(V(0, 0.03, 0)) };
export const MAP_SHADOW = 2.5;
/** the map table's light (for InteriorRig.apply): a warm key from the lamp side, a cool blue-violet fill, plum shadows, dark room */
export const MAP_MOOD: Mood = {
  name: 'maptable', hemiSky: '#5c70bc', hemiGround: '#5a3a34', hemi: 0.62, keyColor: '#ffd9a2', key: 2.0, keyDir: V(-0.5, 0.78, 0.38).normalize(),
  fog: '#1a1322', fogD: 0.007, clear: '#140e1a', ink: 0.82, bloom: 0.28, bloomThr: 1.05,
  grade: { exposure: 1.05, sat: 1.12, contrast: 1.08, lift: 0.05, liftTint: [0.95, 0.8, 1.15] }, tint: [1.02, 0.97, 0.93],
};
const R = rng(77);
const FLOOR = -0.84;

function pbox(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, shadow = true) {
  const g = new THREE.BoxGeometry(w, h, d); boxUVs(g, w, h, d, R);
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o;
}
const lathe = (pts: [number, number][], m: THREE.Material, seg = 24) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m); o.castShadow = o.receiveShadow = true; return o; };

export interface MapTable {
  group: THREE.Group;
  /** a point in the middle of the map (world, offset included), for the key light's shadow box */
  focus: THREE.Vector3;
  doms: Dominoes; rk: Rockets; cr: Crowns;
  dominoes(t0: number, mode: DomMode, tempo?: number): void;
  rockets(t0: number, mode: RocketMode): void;
  crowns(t0: number, mode: CrownMode): void;
  /** pose everything at time t (a pure function of t and the t0 / modes set above) */
  update(t: number, camera?: THREE.Camera): void;
  /** show / hide the three toy sets (the 'real 1914' map has only dominoes) */
  show(o: { dominoes?: boolean; rockets?: boolean; crowns?: boolean }): void;
  /** 'real1914': only dominoes (topple at t0); 'alt1914': dominoes + crowns + rockets all standing / on */
  preset(name: 'real1914' | 'alt1914', t0?: number, tempo?: number): void;
  /** table-local -> world helpers and anchors for characters drawn elsewhere (all world positions, offset included) */
  anchors: Record<string, THREE.Vector3>;
  /** world position of a city / lon-lat on the map top */
  at(lon: number, lat: number, h?: number): THREE.Vector3;
  shots: Shots;
  lampLight: THREE.SpotLight;
}
export interface Shots {
  /** crane rise over the table: from a low south-east look across the relief to a high three-quarter view */
  wide(t0: number, t1: number): (t: number) => CamState;
  /** tracking pan along the domino chain, riding the wave front (dominoes tapped at tD0, tempo) */
  track(t0: number, t1: number, tD0: number, tempo?: number): (t: number) => CamState;
  /** close on the falling domino number idx (default: the one after the fork at Berlin) */
  closeDomino(t0: number, t1: number, idx?: number): (t: number) => CamState;
  /** close on the crowns: glides across the four cushions in turn */
  crowns(t0: number, t1: number): (t: number) => CamState;
  /** push in on rocket i (follows it up if it launches at tL0) */
  rocket(t0: number, t1: number, i?: number, tL0?: number): (t: number) => CamState;
  /** the set dressing wide with the whole study (a slow orbit) */
  room(t0: number, t1: number): (t: number) => CamState;
}
const pp = (aim: P['aim'], off: N3, fov: number, roll = 0): P => ({ aim, d: Math.hypot(off[0], off[2]), az: (Math.atan2(off[0], off[2]) * 180) / Math.PI, dy: off[1], fov, roll });

// ------------------------------------------------------------------------------------------------------------ materials
function baizeTex() {
  return canvasTexture(1024, 512, (c) => {
    c.fillStyle = '#2d5a3c'; c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 24000; i++) { const v = (Math.sin(i * 12.9898) * 43758.5453) % 1; c.fillStyle = `rgba(${v > 0 ? '10,40,24' : '120,170,120'},${0.05 + 0.05 * Math.abs(v)})`; c.fillRect(Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 1024, Math.abs((Math.sin(i * 39.346) * 43758.5453) % 1) * 512, 2, 2); }
    // faint rubbed patches where elbows rest
    for (let i = 0; i < 7; i++) { const g = c.createRadialGradient(80 + i * 140, 256 + 60 * Math.sin(i * 2), 5, 80 + i * 140, 256, 90); g.addColorStop(0, 'rgba(120,170,120,0.12)'); g.addColorStop(1, 'rgba(120,170,120,0)'); c.fillStyle = g; c.fillRect(0, 0, 1024, 512); }
  }, [1.4, 1]);
}
function rugTex() {
  return canvasTexture(1024, 768, (c) => {
    c.fillStyle = '#3a1520'; c.fillRect(0, 0, 1024, 768);
    c.strokeStyle = '#8a7340'; c.lineWidth = 10; c.strokeRect(26, 26, 972, 716);
    c.strokeStyle = '#151f38'; c.lineWidth = 34; c.strokeRect(70, 70, 884, 628);
    c.strokeStyle = '#9c8a5e'; c.lineWidth = 5; c.strokeRect(100, 100, 824, 568);
    c.fillStyle = '#151f38'; c.beginPath(); c.moveTo(512, 140); c.lineTo(840, 384); c.lineTo(512, 628); c.lineTo(184, 384); c.closePath(); c.fill();
    c.strokeStyle = '#9c8a5e'; c.lineWidth = 6; c.stroke();
    c.fillStyle = '#5c1d2a'; c.beginPath(); c.moveTo(512, 220); c.lineTo(740, 384); c.lineTo(512, 548); c.lineTo(284, 384); c.closePath(); c.fill();
    c.fillStyle = '#a58f5a'; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; c.beginPath(); c.ellipse(512 + Math.cos(a) * 96, 384 + Math.sin(a) * 96, 14, 7, a, 0, 7); c.fill(); }
    c.beginPath(); c.arc(512, 384, 38, 0, 7); c.fill();
    for (let i = 0; i < 40; i++) { c.fillStyle = '#c9a24a'; c.fillRect(54 + i * 23.5, 36, 9, 9); c.fillRect(54 + i * 23.5, 722, 9, 9); }
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(0,0,0,${0.03 + 0.04 * ((i * 7.31) % 1)})`; c.fillRect(((i * 91.7) % 1024), ((i * 53.3) % 768), 2, 2); }
  });
}
function wallpaperTex() {
  return canvasTexture(512, 512, (c) => {
    c.fillStyle = '#2f4a3c'; c.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 64) { c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x, 0, 32, 512); }
    c.strokeStyle = 'rgba(200,180,120,0.28)'; c.lineWidth = 3;
    for (let x = 32; x < 512; x += 64) for (let y = 40; y < 512; y += 128) { const yy = y + ((x / 64) % 2) * 64; c.beginPath(); c.ellipse(x, yy, 12, 22, 0, 0, 7); c.stroke(); c.beginPath(); c.moveTo(x, yy - 22); c.lineTo(x, yy + 22); c.stroke(); }
  }, [3, 1.6]);
}
function globeTex() {
  return canvasTexture(512, 256, (c) => {
    c.fillStyle = '#4e82a6'; c.fillRect(0, 0, 512, 256); c.fillStyle = '#d9c892';
    const blob = (x: number, y: number, rx: number, ry: number, rot = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7); c.fill(); };
    blob(260, 92, 40, 26); blob(300, 80, 48, 22, 0.2); blob(220, 120, 22, 36, 0.3); blob(150, 70, 36, 34); blob(130, 150, 26, 44, 0.4); blob(280, 150, 26, 38); blob(380, 100, 40, 26); blob(420, 170, 26, 14);
    c.strokeStyle = 'rgba(30,20,30,0.35)'; c.lineWidth = 1.5; for (let x = 0; x < 512; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 256); c.stroke(); } for (let y = 0; y < 256; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); }
  });
}
function paintingTex(kind: number) {
  return canvasTexture(256, 340, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 340); g.addColorStop(0, ['#4a3a2e', '#2d3a4a', '#4a2e34'][kind % 3]); g.addColorStop(1, '#1b1411'); c.fillStyle = g; c.fillRect(0, 0, 256, 340);
    c.fillStyle = ['#c9a97a', '#b9a58a', '#c0977a'][kind % 3]; c.beginPath(); c.ellipse(128, 120, 46, 58, 0, 0, 7); c.fill();
    c.fillStyle = ['#223a62', '#3a2230', '#2a4a34'][kind % 3]; c.beginPath(); c.moveTo(30, 340); c.quadraticCurveTo(128, 150, 226, 340); c.closePath(); c.fill();
    c.fillStyle = '#d9b64a'; for (let i = 0; i < 7; i++) c.fillRect(70 + i * 17, 215, 7, 7);
  });
}

// ------------------------------------------------------------------------------------------------------------ the set
export function buildMapTable(): MapTable {
  const group = new THREE.Group(); group.position.copy(MAP_OFF);
  const walnut = paint('wood', { base: '#4a2b1a', seed: 3, grime: 0, rough: 0.55, bump: 1.0 });
  const walnutD = paint('wood', { base: '#34200f', seed: 5, grime: 0, rough: 0.6, bump: 1.0 });
  const brass = new THREE.MeshStandardMaterial({ color: '#d2a743', metalness: 0.65, roughness: 0.32, emissive: '#3a2605', emissiveIntensity: 0.35 });
  const brassFlat = mat('#d2a743', { rough: 0.35, metal: 0.5 });
  const baize = new THREE.MeshStandardMaterial({ map: baizeTex(), roughness: 1 });
  const dark = mat('#2a2530', { rough: 0.6 });

  // ---------------- the relief map: sea board + one raised slab per power (extruded), all sharing the painted sheet
  const sheet = new THREE.CanvasTexture(paintSheet()); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 16; sheet.generateMipmaps = true; sheet.minFilter = THREE.LinearMipmapLinearFilter;
  const topMat = new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.82 });
  const seaG = new THREE.PlaneGeometry(W, H); seaG.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaG, topMat); sea.receiveShadow = true; group.add(sea);
  const slabs = new THREE.Group(); group.add(slabs);
  for (const key of Object.keys(EUROPE.powers)) {
    const h = slabH(key), col = new THREE.Color(POWER_COL[key] ?? '#d9ccaa').multiplyScalar(0.62);
    const side = new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 });
    for (const poly of EUROPE.powers[key]) {
      const shape = new THREE.Shape(poly[0].map(([x, y]) => new THREE.Vector2(x, y)));
      for (let k = 1; k < poly.length; k++) shape.holes.push(new THREE.Path(poly[k].map(([x, y]) => new THREE.Vector2(x, y))));
      let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
      g.rotateX(-Math.PI / 2); g.translate(-W / 2, 0, H / 2);
      g = toCreasedNormals(g, 0.9); // smooth the many tiny coast facets: one soft wall, no striped shading or facet ink lines (groups are kept)
      // top caps: planar UVs over the sheet (so the painting sits exactly on the slab); the sides keep their own
      const uv = g.attributes.uv as THREE.BufferAttribute, pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + W / 2) / W, (H / 2 - pos.getZ(i)) / H);
      uv.needsUpdate = true;
      const m = new THREE.Mesh(g, [topMat, side]); m.castShadow = true; m.receiveShadow = true; slabs.add(m);
    }
  }
  // brass inlay round the map, a baize ledge, a walnut rim
  const BR = 0.012, LEDGE = 0.2, RIM = 0.085, BZY = 0.03, RIMY = 0.058;
  const iw = W + 2 * BR, ih = H + 2 * BR;
  pbox(iw + 0.002, 0.034, BR, brassFlat, 0, 0.017 - 0.002, -ih / 2 + BR / 2, group); pbox(iw + 0.002, 0.034, BR, brassFlat, 0, 0.015, ih / 2 - BR / 2, group);
  pbox(BR, 0.034, ih, brassFlat, -iw / 2 + BR / 2, 0.015, 0, group); pbox(BR, 0.034, ih, brassFlat, iw / 2 - BR / 2, 0.015, 0, group);
  const bw = iw + 2 * LEDGE, bh = ih + 2 * LEDGE;
  pbox(bw, BZY, LEDGE, baize, 0, BZY / 2 - 0.001, -ih / 2 - LEDGE / 2, group); pbox(bw, BZY, LEDGE, baize, 0, BZY / 2 - 0.001, ih / 2 + LEDGE / 2, group);
  pbox(LEDGE, BZY, ih, baize, -iw / 2 - LEDGE / 2, BZY / 2 - 0.001, 0, group); pbox(LEDGE, BZY, ih, baize, iw / 2 + LEDGE / 2, BZY / 2 - 0.001, 0, group);
  const ow = bw + 2 * RIM, oh = bh + 2 * RIM;
  pbox(ow, RIMY, RIM, walnut, 0, RIMY / 2 - 0.001, -bh / 2 - RIM / 2, group); pbox(ow, RIMY, RIM, walnut, 0, RIMY / 2 - 0.001, bh / 2 + RIM / 2, group);
  pbox(RIM, RIMY, bh, walnut, -bw / 2 - RIM / 2, RIMY / 2 - 0.001, 0, group); pbox(RIM, RIMY, bh, walnut, bw / 2 + RIM / 2, RIMY / 2 - 0.001, 0, group);
  // brass inlay line on the rim and four corner plates with studs
  for (const sz of [-1, 1]) pbox(ow - 0.05, 0.0016, 0.006, brass, 0, RIMY + 0.0006, sz * (bh / 2 + RIM / 2), group, false);
  for (const sx of [-1, 1]) pbox(0.006, 0.0016, oh - 0.05, brass, sx * (bw / 2 + RIM / 2), RIMY + 0.0006, 0, group, false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * (ow / 2 - 0.05), cz = sz * (oh / 2 - 0.05);
    pbox(0.1, 0.003, 0.1, brass, cx, RIMY + 0.0012, cz, group, false);
    for (const [dx, dz] of [[-0.03, -0.03], [0.03, -0.03], [-0.03, 0.03], [0.03, 0.03]]) cyl(0.006, 0.006, 0.005, brassFlat, cx + dx, RIMY + 0.0035, cz + dz, 10, group);
  }
  // the table body: an apron with drawers (brass pulls) on the long sides, lathe-turned legs with brass feet
  const AP = 0.2, apY = -AP / 2 - 0.002;
  pbox(ow - 0.16, AP, 0.05, walnutD, 0, apY, -oh / 2 + 0.1, group); pbox(ow - 0.16, AP, 0.05, walnutD, 0, apY, oh / 2 - 0.1, group);
  pbox(0.05, AP, oh - 0.16, walnutD, -ow / 2 + 0.1, apY, 0, group); pbox(0.05, AP, oh - 0.16, walnutD, ow / 2 - 0.1, apY, 0, group);
  pbox(ow - 0.16, 0.03, oh - 0.16, walnutD, 0, -0.016, 0, group, false);
  for (const sz of [-1, 1]) for (let k = -1; k <= 1; k++) {
    const dx = k * (ow - 0.5) / 3.1, zf = sz * (oh / 2 - 0.1 + 0.03);
    pbox(0.62, AP - 0.05, 0.016, walnut, dx, apY, zf, group);
    pbox(0.56, AP - 0.09, 0.006, walnutD, dx, apY, zf + sz * 0.008, group);
    pbox(0.11, 0.014, 0.014, brass, dx, apY, zf + sz * 0.015, group); sph(0.008, brass, dx - 0.045, apY, zf + sz * 0.017, group, 10, 8); sph(0.008, brass, dx + 0.045, apY, zf + sz * 0.017, group, 10, 8);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * (ow / 2 - 0.1), lz = sz * (oh / 2 - 0.1);
    pbox(0.15, 0.3, 0.15, walnut, lx, -0.15, lz, group);
    const leg = lathe([[0.062, 0], [0.058, 0.05], [0.074, 0.09], [0.054, 0.15], [0.05, 0.3], [0.06, 0.36], [0.082, 0.42], [0.065, 0.5], [0.066, 0.54]].map(([r, y]) => [r, y] as [number, number]), walnut, 20);
    leg.position.set(lx, FLOOR + 0.04, lz); group.add(leg);
    const legTop = lathe([[0.05, 0.54], [0.052, 0.8 - 0.0]].map(([r, y]) => [r, y] as [number, number]), walnut, 20); legTop.position.set(lx, FLOOR + 0.04, lz); group.add(legTop);
    cyl(0.058, 0.066, 0.045, brass, lx, FLOOR + 0.022, lz, 20, group);
    cyl(0.072, 0.072, 0.012, brass, lx, FLOOR + 0.28, lz, 20, group);
  }
  // a lower rail between the end legs
  pbox(0.07, 0.07, oh - 0.5, walnutD, -ow / 2 + 0.25, FLOOR + 0.2, 0, group); pbox(0.07, 0.07, oh - 0.5, walnutD, ow / 2 - 0.25, FLOOR + 0.2, 0, group); pbox(ow - 0.5, 0.07, 0.07, walnutD, 0, FLOOR + 0.2, 0, group);

  // ---------------- objects on the baize (a working war table)
  const desk = new THREE.Group(); group.add(desk);
  const south = ih / 2 + LEDGE / 2 + 0.002, north = -south;
  { // inkwell with a quill, left of the south ledge
    const ink = lathe([[0, 0], [0.034, 0], [0.036, 0.012], [0.03, 0.03], [0.02, 0.036], [0.016, 0.04], [0.019, 0.044]], mat('#17202c', { rough: 0.2, metal: 0.2, flat: false }), 22); ink.position.set(-0.95, BZY, south); desk.add(ink);
    cyl(0.021, 0.021, 0.004, brass, -0.95, BZY + 0.046, south, 18, desk); tor(0.02, 0.003, brass, -0.95, BZY + 0.03, south, desk, 20).rotation.x = Math.PI / 2;
    const q = box(0.004, 0.004, 0.24, mat('#f1ede3', { rough: 0.7 }), -0.95, BZY + 0.11, south, desk); q.rotation.set(-0.5, 0.0, 0); q.position.set(-0.95, BZY + 0.1, south - 0.07);
    const qv = box(0.03, 0.002, 0.1, mat('#f1ede3', { rough: 0.7 }), -0.95, BZY + 0.12, south - 0.1, desk); qv.rotation.set(-0.5, 0.2, 0.2);
  }
  { // brass dividers and a boxwood ruler lying on the baize
    const rl = box(0.34, 0.004, 0.03, mat('#e1c27c', { rough: 0.6 }), -0.55, BZY + 0.002, south + 0.0, desk); rl.rotation.y = 0.12;
    for (let k = 0; k < 17; k++) { const tk = box(0.0015, 0.001, k % 5 === 0 ? 0.012 : 0.007, mat('#2a1f1a'), -0.55 + Math.cos(0.12) * (-0.16 + k * 0.02), BZY + 0.005, south - Math.sin(0.12) * (-0.16 + k * 0.02) + 0.006, desk); tk.rotation.y = 0.12; }
    const dv = new THREE.Group(); dv.position.set(-0.3, BZY, south - 0.005); desk.add(dv);
    for (const s of [-1, 1]) { const leg = box(0.008, 0.15, 0.006, brass, 0, 0.0, 0, dv); leg.position.set(s * 0.025, 0.003, 0); leg.rotation.set(Math.PI / 2, 0, s * 0.18); }
    sph(0.01, brass, 0, 0.004, 0.07, dv, 10, 8);
  }
  { // telegram sheets under a brass paperweight
    for (let k = 0; k < 4; k++) { const s = box(0.15, 0.0012, 0.21, mat(k % 2 ? '#efe6cc' : '#e7dcc0', { rough: 0.9 }), 0.35 + k * 0.004, BZY + 0.0007 + k * 0.0012, south, desk); s.rotation.y = 0.28 + k * 0.1; }
    const pw = lathe([[0, 0], [0.026, 0], [0.024, 0.012], [0.012, 0.024], [0, 0.03]], brass, 20); pw.position.set(0.35, BZY + 0.006, south); desk.add(pw);
  }
  { // a teacup on a saucer
    const sa = lathe([[0, 0], [0.05, 0.001], [0.055, 0.008], [0.05, 0.007], [0, 0.003]], mat('#f3eee2', { rough: 0.3, flat: false }), 28); sa.position.set(0.85, BZY, south + 0.0); desk.add(sa);
    const cp = lathe([[0, 0.005], [0.022, 0.006], [0.034, 0.045], [0.03, 0.047], [0.002, 0.01]], mat('#f3eee2', { rough: 0.3, flat: false }), 28); cp.position.set(0.85, BZY + 0.004, south); desk.add(cp);
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.0305, 24), mat('#5a2f1a', { rough: 0.2, flat: false })); tea.rotation.x = -Math.PI / 2; tea.position.set(0.85, BZY + 0.044, south); desk.add(tea);
    tor(0.034, 0.0016, brass, 0.85, BZY + 0.047, south, desk, 28).rotation.x = Math.PI / 2;
    const hd = tor(0.014, 0.004, mat('#f3eee2', { rough: 0.3 }), 0.885, BZY + 0.028, south, desk, 14); hd.scale.set(0.8, 1, 1);
  }
  { // a red leather war-office folder with a brass clasp, and a pair of binoculars
    const fd = box(0.24, 0.018, 0.32, mat('#8a2530', { rough: 0.6 }), 1.1, BZY + 0.009, south + 0.0, desk); fd.rotation.y = -0.2;
    const cl = box(0.03, 0.004, 0.02, brass, 1.1 + 0.07, BZY + 0.02, south - 0.0, desk); cl.rotation.y = -0.2;
    for (const sx of [-1, 1]) { const b = cyl(0.026, 0.022, 0.16, mat('#242028', { rough: 0.5, metal: 0.3, flat: false }), 0.6 + sx * 0.03, BZY + 0.03, south + 0.0, 16, desk); b.rotation.set(Math.PI / 2, 0, 0.0); b.position.set(-1.25 + sx * 0.032, BZY + 0.027, south); cyl(0.03, 0.03, 0.012, brass, -1.25 + sx * 0.032, BZY + 0.027, south + 0.082, 16, desk).rotation.x = Math.PI / 2; }
    box(0.06, 0.012, 0.05, mat('#242028', { rough: 0.5 }), -1.25, BZY + 0.027, south, desk);
  }
  { // north ledge: a brass magnifying glass, a stack of dispatch boxes, a pair of rolled maps
    const ml = tor(0.04, 0.004, brass, -0.2, BZY + 0.004, north + 0.0, desk, 24); ml.rotation.x = Math.PI / 2; const gl = new THREE.Mesh(new THREE.CircleGeometry(0.039, 24), new THREE.MeshStandardMaterial({ color: '#cfe8ee', transparent: true, opacity: 0.35, roughness: 0.05 })); gl.rotation.x = -Math.PI / 2; gl.position.set(-0.2, BZY + 0.005, north); desk.add(gl);
    const hn = cyl(0.007, 0.007, 0.1, mat('#3a2418', { rough: 0.5 }), -0.2 + 0.07, BZY + 0.006, north + 0.04, 10, desk); hn.rotation.set(Math.PI / 2, 0, 0); hn.rotation.z = 1.0; hn.position.set(-0.115, BZY + 0.006, north + 0.03);
    for (let k = 0; k < 3; k++) box(0.28 - k * 0.03, 0.05, 0.2 - k * 0.02, mat(['#3b2a20', '#2d3b52', '#4a2a2f'][k], { rough: 0.55 }), 0.5, BZY + 0.025 + k * 0.05, north, desk).rotation.y = 0.1 * k - 0.1;
    for (let k = 0; k < 2; k++) { const rm = cyl(0.025, 0.025, 0.4, mat('#e7dcc0', { rough: 0.9, flat: false }), 0.9, BZY + 0.025, north + k * 0.055 - 0.02, 14, desk); rm.rotation.z = Math.PI / 2; rm.rotation.y = 0.06 * k; cyl(0.026, 0.026, 0.008, mat('#a8332f', { rough: 0.6 }), 0.78, BZY + 0.025, north + k * 0.055 - 0.02, 14, desk).rotation.z = Math.PI / 2; }
  }

  // ---------------- the lamp: ceiling rose, chain, a brass-ringed green glass shade lit from inside, one warm bulb and a spot for the pool of light
  const LAMP = V(-0.55, 1.28, 0.18);
  const lamp = new THREE.Group(); lamp.position.copy(LAMP); group.add(lamp);
  const glass = new THREE.MeshStandardMaterial({ color: '#2f7a55', emissive: '#6fe0a0', emissiveIntensity: 0.45, roughness: 0.2, side: THREE.DoubleSide });
  const shade = lathe([[0.07, 0.0], [0.12, -0.03], [0.21, -0.1], [0.27, -0.17], [0.285, -0.185]], glass, 32); shade.castShadow = false; lamp.add(shade);
  tor(0.285, 0.008, brass, 0, -0.185, 0, lamp, 36).rotation.x = Math.PI / 2; tor(0.07, 0.01, brass, 0, 0.0, 0, lamp, 20).rotation.x = Math.PI / 2;
  cyl(0.05, 0.075, 0.06, brass, 0, 0.03, 0, 20, lamp); cyl(0.018, 0.018, 0.12, brass, 0, 0.12, 0, 12, lamp);
  const bulb = sph(0.04, mat('#fff1c8', { emissive: '#ffd890', ei: 2.4 }), 0, -0.07, 0, lamp, 16, 12); bulb.castShadow = false;
  for (let k = 0; k < 10; k++) tor(0.014, 0.004, brass, 0, 0.2 + k * 0.1, 0, lamp, 10).rotation.y = (k % 2) * Math.PI / 2; // chain links up to the ceiling (y 2.6 - 1.28)
  const lampLight = new THREE.SpotLight('#ffcf8a', 9, 0, 0.95, 0.75, 1.6); lampLight.position.copy(LAMP).add(V(0, -0.1, 0)); lampLight.target.position.set(0, 0, 0); lampLight.castShadow = false; group.add(lampLight, lampLight.target);
  { const rose = cyl(0.12, 0.14, 0.05, brass, LAMP.x, 2.58, LAMP.z, 20, group); rose.castShadow = false; }

  // ---------------- the study: floor, rug, walls with wainscot, a bookcase wall, a window (moonlit), framed pictures, a globe, two armchairs, a cabinet
  const room = new THREE.Group(); group.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), paint('wood', { base: '#3d2616', seed: 9, grime: 0, rough: 0.7 })); floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR; floor.receiveShadow = true;
  { const uv = floor.geometry.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 14, uv.getY(i) * 12); } room.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.45), new THREE.MeshStandardMaterial({ map: rugTex(), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.y = FLOOR + 0.004; rug.receiveShadow = true; room.add(rug);
  const wallM = new THREE.MeshStandardMaterial({ map: wallpaperTex(), roughness: 0.95 }), ceilM = mat('#241a22', { rough: 0.9 });
  const WH = 3.5, WY = FLOOR + WH / 2; // wall height from the floor
  const BW = 4.5, FW = 4.2, LW = 5.2, RW = 5.2; // back wall at z=-BW, front at +FW, side walls x=-LW / +RW
  pbox(2 * LW, WH, 0.12, wallM, 0, WY, -BW, room, false); pbox(2 * LW, WH, 0.12, wallM, 0, WY, FW, room, false); pbox(0.12, WH, BW + FW, wallM, -LW, WY, (FW - BW) / 2, room, false); pbox(0.12, WH, BW + FW, wallM, RW, WY, (FW - BW) / 2, room, false);
  pbox(2 * LW, 0.1, BW + FW, ceilM, 0, FLOOR + WH, (FW - BW) / 2, room, false);
  for (let k = -3; k <= 3; k++) pbox(0.22, 0.2, BW + FW, walnutD, k * 1.4, FLOOR + WH - 0.1, (FW - BW) / 2, room, false); // ceiling beams
  // wainscot panels all round (boxes with a raised moulding)
  const wain = (x: number, z: number, w: number, d: number, vertical: boolean) => { pbox(vertical ? 0.07 : w, 1.15, vertical ? d : 0.07, walnutD, x, FLOOR + 0.575, z, room, false); const n = Math.floor((vertical ? d : w) / 0.9); for (let k = 0; k < n; k++) { const o = (k + 0.5) * ((vertical ? d : w) / n) - (vertical ? d : w) / 2; pbox(vertical ? 0.02 : 0.6, 0.85, vertical ? 0.6 : 0.02, walnut, vertical ? x + (x < 0 ? 0.045 : -0.045) : x + o, FLOOR + 0.6, vertical ? z + o : z + (z < 0 ? 0.045 : -0.045), room, false); } pbox(vertical ? 0.1 : w, 0.06, vertical ? d : 0.1, walnut, x + (vertical ? (x < 0 ? 0.03 : -0.03) : 0), FLOOR + 1.17, z + (vertical ? 0 : (z < 0 ? 0.03 : -0.03)), room, false); };
  wain(0, -BW + 0.06, 2 * LW, 0.12, false); wain(-LW + 0.06, (FW - BW) / 2, 0.12, BW + FW, true); wain(RW - 0.06, (FW - BW) / 2, 0.12, BW + FW, true); wain(0, FW - 0.06, 2 * LW, 0.12, false);
  // the bookcase wall (back): a walnut frame, five shelves, hundreds of spines in leather colours, a brass ladder rail
  const bcW = 6.4, bcH = 2.9, bcZ = -BW + 0.35;
  pbox(bcW, bcH, 0.06, walnutD, 0, FLOOR + bcH / 2 + 1.0 * 0 + 0.0, -BW + 0.12, room, false);
  const SH = 5, shelfY = (k: number) => FLOOR + 1.25 + k * 0.42;
  for (let k = 0; k < SH + 1; k++) pbox(bcW, 0.04, 0.34, walnut, 0, shelfY(k), bcZ, room, false);
  for (let k = 0; k <= 8; k++) pbox(0.05, 2.9 - 1.15, 0.34, walnut, -bcW / 2 + k * (bcW / 8), FLOOR + 1.15 + (2.9 - 1.15) / 2, bcZ, room, false);
  { // one painted row of leather spines per shelf (a plane just in front of the back panel: clean at any distance), with a few real books leaning at the ends
    const spine = ['#6a2a2a', '#2b3a5a', '#33503a', '#5a4a2a', '#4a2f45', '#7a5a32', '#3a2a22', '#8a3a30', '#274a52'];
    for (let k = 0; k < SH; k++) {
      const tex = canvasTexture(2048, 256, (c) => {
        c.fillStyle = '#17100c'; c.fillRect(0, 0, 2048, 256);
        let x = 6;
        while (x < 2040) {
          const r1 = Math.abs(Math.sin(x * 12.9 + k * 78.2) * 43758.5) % 1, r2 = Math.abs(Math.sin(x * 4.1 + k * 17.3) * 9731.3) % 1, w = 22 + r1 * 40, h = 150 + r2 * 90;
          const col = spine[Math.floor(r1 * 97) % spine.length]; c.fillStyle = col; c.fillRect(x, 256 - h, w, h);
          c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x + w - 5, 256 - h, 5, h); c.fillStyle = 'rgba(255,230,180,0.12)'; c.fillRect(x, 256 - h, 4, h);
          c.fillStyle = '#d2a743'; c.fillRect(x + 2, 256 - h + 14, w - 4, 5); c.fillRect(x + 2, 256 - h + 28, w - 4, 3); if (r1 > 0.45) { c.fillRect(x + 4, 256 - h * 0.45, w - 8, 18); c.fillStyle = col; c.fillRect(x + 7, 256 - h * 0.45 + 4, w - 14, 10); }
          x += w + 1;
        }
      });
      const row = new THREE.Mesh(new THREE.PlaneGeometry(bcW - 0.1, 0.4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })); row.position.set(0, shelfY(k) + 0.22, bcZ + 0.1); room.add(row);
    }
    for (let k = 0; k < 3; k++) { const bk = pbox(0.04, 0.3, 0.22, mat(['#6a2a2a', '#2b3a5a', '#33503a'][k], { rough: 0.6 }), -bcW / 2 + 0.18 + k * 0.045, shelfY(1) + 0.17, bcZ + 0.12, room, false); bk.rotation.z = k * 0.09 - 0.05; }
  }
  // the window on the left wall: cold moonlight panes in a white-painted frame, heavy curtains
  { const wx = -LW + 0.08, wz = -0.4;
    box(0.04, 1.8, 1.2, mat('#aab9e0', { emissive: '#7e93d6', ei: 1.0, rough: 0.3 }), wx, FLOOR + 1.9, wz, room).castShadow = false;
    for (const [dy, dz, h2, d2] of [[0, 0, 1.9, 0.07], [0.9, 0, 0.07, 1.3], [-0.9, 0, 0.07, 1.3], [0, 0.6, 1.9, 0.07], [0, -0.6, 1.9, 0.07], [0, 0, 0.05, 1.2]] as number[][]) { const f = pbox(0.08, h2, d2, mat('#d8d4c8', { rough: 0.6 }), wx + 0.02, FLOOR + 1.9 + dy, wz + dz, room, false); void f; }
    pbox(0.07, 1.8, 0.05, mat('#d8d4c8', { rough: 0.6 }), wx + 0.02, FLOOR + 1.9, wz, room, false);
    for (const sz of [-1, 1]) for (let k = 0; k < 4; k++) { const c = pbox(0.12, 2.3, 0.14, mat('#6a1f2a', { rough: 1 }), wx + 0.12, FLOOR + 1.85, wz + sz * (0.62 + 0.12 * k + 0.08), room, false); c.rotation.x = (k % 2 ? 0.05 : -0.05); }
    cyl(0.025, 0.025, 2.2, brass, wx + 0.16, FLOOR + 3.05, wz, 12, room).rotation.x = Math.PI / 2;
  }
  // a moon-blue sill glow is the window pane itself; right wall: framed maps and portraits (paintings of anonymous gentlemen)
  { const fr = (x: number, y: number, z: number, w: number, h2: number, tex: THREE.Texture, ry: number) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g); pbox(w + 0.1, h2 + 0.1, 0.05, brassFlat, 0, 0, 0, g, false); const pn = new THREE.Mesh(new THREE.PlaneGeometry(w, h2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })); pn.position.z = 0.027; g.add(pn); return g; };
    for (let k = 0; k < 4; k++) fr(RW - 0.1, FLOOR + 1.95, -2.7 + k * 1.2, 0.5, 0.66, paintingTex(k), -Math.PI / 2);
    fr(0.0, FLOOR + 2.0, FW - 0.1, 1.6, 1.0, new THREE.CanvasTexture(paintSheet(1024)), Math.PI);
  }
  // a globe on a walnut stand, back right; an armchair pair; a drinks cabinet with a decanter, a bust on a pedestal
  { const gl = new THREE.Group(); gl.position.set(3.0, FLOOR, -2.6); room.add(gl);
    cyl(0.28, 0.32, 0.06, walnut, 0, 0.03, 0, 6, gl); cyl(0.04, 0.05, 0.7, walnut, 0, 0.4, 0, 10, gl); cyl(0.18, 0.22, 0.05, walnut, 0, 0.1, 0, 6, gl);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 20), new THREE.MeshStandardMaterial({ map: globeTex(), roughness: 0.6 })); ball.position.y = 1.18; ball.rotation.z = 0.4; ball.castShadow = true; gl.add(ball);
    const ring = tor(0.37, 0.012, brass, 0, 1.18, 0, gl, 48); ring.rotation.y = Math.PI / 2;
    cyl(0.03, 0.03, 0.05, brass, 0, 0.78, 0, 12, gl); box(0.5, 0.04, 0.5, walnut, 0, 0.8, 0, gl).scale.set(0.5, 1, 0.5);
  }
  const armchair = (x: number, z: number, ry: number) => { const g = new THREE.Group(); g.position.set(x, FLOOR, z); g.rotation.y = ry; room.add(g); const lea = mat('#5c2a26', { rough: 0.5 });
    pbox(0.95, 0.22, 0.9, lea, 0, 0.3, 0, g); pbox(0.95, 0.62, 0.2, lea, 0, 0.62, -0.38, g); for (const s of [-1, 1]) { pbox(0.17, 0.3, 0.86, lea, s * 0.52, 0.5, 0, g); sph(0.1, lea, s * 0.52, 0.66, 0.35, g, 12, 8); }
    pbox(0.78, 0.12, 0.7, mat('#6a3430', { rough: 0.5 }), 0, 0.46, 0.04, g); for (const [px, pz] of [[-0.42, -0.4], [0.42, -0.4], [-0.42, 0.4], [0.42, 0.4]]) cyl(0.035, 0.03, 0.2, walnutD, px, 0.1, pz, 8, g); for (let k = 0; k < 8; k++) sph(0.011, brass, -0.44 + k * 0.126, 0.77, -0.3, g, 6, 4); return g; };
  armchair(-2.9, 1.9, 0.9); armchair(3.3, 1.4, -1.0);
  { const cab = new THREE.Group(); cab.position.set(3.4, FLOOR, -1.3); cab.rotation.y = -Math.PI / 2; room.add(cab);
    pbox(1.3, 0.85, 0.5, walnut, 0, 0.425, 0, cab); pbox(1.34, 0.04, 0.54, walnutD, 0, 0.87, 0, cab); for (let k = -1; k <= 1; k += 2) { pbox(0.58, 0.7, 0.02, walnutD, k * 0.31, 0.43, 0.26, cab); sph(0.014, brass, k * 0.04 + 0 * 0, 0.45, 0.28, cab, 8, 6); }
    const dec = lathe([[0, 0], [0.06, 0], [0.065, 0.1], [0.03, 0.17], [0.018, 0.24], [0.022, 0.27]], new THREE.MeshStandardMaterial({ color: '#7a3a1a', roughness: 0.15, transparent: true, opacity: 0.85 }), 20); dec.position.set(-0.3, 0.89, 0); cab.add(dec);
    sph(0.025, brass, -0.3, 1.18, 0, cab, 10, 8);
    for (let k = 0; k < 3; k++) cyl(0.03, 0.022, 0.08, new THREE.MeshStandardMaterial({ color: '#cfe0e8', roughness: 0.1, transparent: true, opacity: 0.5 }), 0.05 + k * 0.1, 0.93, 0.05, 14, cab);
  }
  // a coat stand and a stack of map chests by the front wall; a hat on the stand
  { const cs = new THREE.Group(); cs.position.set(-4.4, FLOOR, 2.7); room.add(cs); cyl(0.02, 0.03, 1.8, walnutD, 0, 0.9, 0, 8, cs); cyl(0.18, 0.22, 0.05, walnutD, 0, 0.025, 0, 10, cs); for (let k = 0; k < 4; k++) { const hk = cyl(0.01, 0.01, 0.2, brass, Math.cos(k * 1.57) * 0.1, 1.75, Math.sin(k * 1.57) * 0.1, 6, cs); hk.rotation.z = Math.cos(k * 1.57) * 0.9; hk.rotation.x = Math.sin(k * 1.57) * 0.9; } cyl(0.17, 0.17, 0.03, mat('#2a2530', { rough: 0.6 }), 0, 1.88, 0, 18, cs); cyl(0.1, 0.11, 0.11, mat('#2a2530', { rough: 0.6 }), 0, 1.95, 0, 18, cs); }
  { const ch = new THREE.Group(); ch.position.set(-1.0, FLOOR, 3.5); room.add(ch); for (let k = 0; k < 3; k++) { pbox(1.2, 0.2, 0.7, walnut, 0, 0.1 + k * 0.21, 0, ch); for (let j = -1; j <= 1; j += 2) pbox(0.14, 0.012, 0.02, brass, j * 0.33, 0.12 + k * 0.21, 0.36, ch, false); } }

  // ---------------- the objects
  const doms = new Dominoes(); const rk = new Rockets(); const cr = new Crowns();
  group.add(doms.group, rk.group, cr.group);
  const st = { dom: [0, 'standing', 1] as [number, DomMode, number], rk: [0, 'standing'] as [number, RocketMode], cr: [0, 'on'] as [number, CrownMode] };
  const at = (lon: number, lat: number, h?: number) => { const [x, y] = lonlat(lon, lat); const [sx, sz] = toScene(x, y); return V(sx, h ?? groundAt(x, y), sz).add(MAP_OFF); };

  // ---------------- camera spots: all aims are in world coordinates (the offset is already in)
  const A = (x: number, y: number, z: number): N3 => [x + MAP_OFF.x, y + MAP_OFF.y, z + MAP_OFF.z];
  const rig = (segs: Seg[], t0: number, t1: number, o: { focus?: number } = {}) => makeRig(segs, t0, t1, { aperture: 0.12, ...o });
  const shots: Shots = {
    wide: (t0, t1) => {
      const m = t0 + (t1 - t0) * 0.7;
      return rig([
        { t0, t1: m, cls: 'ramp', a: pp(A(0.1, 0.05, 0.15), [1.5, 0.34, 2.3], 64, 1.5), b: pp(A(0.0, 0.02, 0.0), [0.8, 1.55, 1.7], 58, 0) },
        { t0: m, t1, cls: 'drift', a: pp(A(0.0, 0.02, 0.0), [0.8, 1.55, 1.7], 58, 0), b: pp(A(0.0, 0.02, -0.02), [0.62, 1.75, 1.55], 56, -0.8) },
      ], t0, t1, {});
    },
    track: (t0, t1, tD0, tempo = 1) => {
      const aim = (t: number): N3 => {
        const u = Math.max(0, (t - tD0) * tempo), f = doms.frontIndex(u);
        const n = doms.nodes[Math.max(0, f)], [sx, sz] = toScene(n.p[0], n.p[1]);
        return A(sx, 0.05, sz);
      };
      return rig([
        { t0, t1: t0 + (t1 - t0) * 0.55, cls: 'ramp', a: pp(aim, [0.55, 0.34, 0.78], 52, 1.5), b: pp(aim, [0.5, 0.3, 0.7], 48, 0) },
        { t0: t0 + (t1 - t0) * 0.55, t1, cls: 'drift', a: pp(aim, [0.5, 0.3, 0.7], 48, 0), b: pp(aim, [0.46, 0.34, 0.66], 50, -1) },
      ], t0, t1, {});
    },
    closeDomino: (t0, t1, idx) => {
      const k = idx ?? Math.min(doms.nodes.length - 1, doms.nearest(13.4, 52.52) + 3);
      const n = doms.nodes[k], [sx, sz] = toScene(n.p[0], n.p[1]);
      const fd = Math.atan2(n.f[0], -n.f[1]); // scene heading of the fall
      const side = (a: number, r: number, y: number): N3 => [Math.sin(fd + a) * r, y, Math.cos(fd + a) * r];
      const o1 = side(Math.PI / 2 + 0.6, 0.78, 0.26), o2 = side(Math.PI / 2 + 0.35, 0.56, 0.17);
      return rig([{ t0, t1, cls: 'decay', a: pp(A(sx, n.y0 + 0.06, sz), o1, 46, 1.5), b: pp(A(sx, n.y0 + 0.06, sz), o2, 42, 0) }], t0, t1, {});
    },
    crowns: (t0, t1) => {
      const L = cr.pos, n = L.length, d = (t1 - t0) / n;
      const inward = (c: THREE.Vector3, r: number, y: number): N3 => { const l = Math.hypot(c.x, c.z) || 1; return [(c.x / l) * r, y, (c.z / l) * r]; }; // camera OUTSIDE the crown looking in: nothing between lens and crown, the map behind // from the south, high enough to look over the dominoes onto the map
      const segs: Seg[] = [];
      for (let k = 0; k < n; k++) {
        const c = L[k], q = L[(k + n - 1) % n];
        const aim = A(c.x, c.y - 0.02, c.z);
        const a = k === 0 ? pp(aim, inward(c, 0.62, 0.34), 46, 1.2) : pp(A(q.x, q.y - 0.02, q.z), inward(q, 0.45, 0.26), 42, 0);
        segs.push({ t0: t0 + k * d, t1: t0 + (k + 1) * d, cls: k === 0 ? 'decay' : 'ramp', a, b: pp(aim, inward(c, 0.4, 0.2), 40, k % 2 ? 1.0 : -1.0) });
      }
      return rig(segs, t0, t1, {});
    },
    rocket: (t0, t1, i = 0, tL0) => {
      const base = rk.pos[i];
      const aim = (t: number): N3 => { const p = tL0 === undefined ? base : rk.rocketPose(i, t, tL0).p.clone().add(V(0, 0.09, 0)); return A(p.x, Math.min(p.y, 0.9), p.z); };
      const l = Math.hypot(base.x, base.z) || 1, ix = -base.x / l, iz = -base.z / l; // camera on the inside of the table, so the room is the backdrop
      const o = (r: number, y: number): N3 => [-ix * r, y, -iz * r]; // from outside the table: the map is the backdrop, nothing in front
      return rig([{ t0, t1, cls: 'decay', a: pp(aim, o(1.0, 0.45), 54, 1.5), b: pp(aim, o(0.5, 0.2), 44, -1) }], t0, t1, {});
    },
    room: (t0, t1) => rig([{ t0, t1, cls: 'drift', a: pp(A(0, 0.3, 0), [-3.4, 1.0, 4.0], 70, 0), b: pp(A(0, 0.3, 0), [0.6, 0.9, 4.3], 70, 0) }], t0, t1, {}),
  };
  const anchors: Record<string, THREE.Vector3> = {
    tableCenter: V(0, 0.03, 0).add(MAP_OFF),
    southSide: V(0, 0, ih / 2 + LEDGE + RIM + 0.55).add(MAP_OFF).setY(FLOOR),
    northSide: V(0, 0, -(ih / 2 + LEDGE + RIM + 0.55)).add(MAP_OFF).setY(FLOOR),
    westSide: V(-(iw / 2 + LEDGE + RIM + 0.55), 0, 0).add(MAP_OFF).setY(FLOOR),
    eastSide: V(iw / 2 + LEDGE + RIM + 0.55, 0, 0).add(MAP_OFF).setY(FLOOR),
    floorY: V(0, FLOOR, 0),
    lamp: LAMP.clone().add(MAP_OFF),
    sarajevo: at(18.41, 43.86), vienna: at(16.37, 48.21), berlin: at(13.4, 52.52), paris: at(2.35, 48.86), london: at(-0.12, 51.5), moscow: at(37.6, 55.75),
  };
  return {
    group, focus: V(0, 0.03, 0).add(MAP_OFF), doms, rk, cr, anchors, shots, lampLight, at,
    dominoes: (t0, mode, tempo = 1) => { st.dom = [t0, mode, tempo]; }, rockets: (t0, mode) => { st.rk = [t0, mode]; }, crowns: (t0, mode) => { st.cr = [t0, mode]; },
    show: (o) => { if (o.dominoes !== undefined) doms.group.visible = o.dominoes; if (o.rockets !== undefined) rk.group.visible = o.rockets; if (o.crowns !== undefined) cr.group.visible = o.crowns; },
    preset: (name, t0 = 0, tempo = 1) => {
      if (name === 'real1914') { doms.group.visible = true; rk.group.visible = false; cr.group.visible = false; st.dom = [t0, 'topple', tempo]; }
      else { doms.group.visible = rk.group.visible = cr.group.visible = true; st.dom = [t0, 'standing', 1]; st.rk = [t0, 'standing']; st.cr = [t0, 'on']; }
    },
    update: (t, camera) => {
      doms.update(t, st.dom[0], st.dom[1], st.dom[2]); rk.update(t, st.rk[0], st.rk[1], camera); cr.update(t, st.cr[0], st.cr[1]);
      lampLight.intensity = 9 * (1 + 0.012 * Math.sin(t * 7.3) * 0 + 0.02 * Math.sin(t * 1.1)); // a lamp that is alive, never flickering
    },
  };
}
export type { CamState };
