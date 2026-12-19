// RUN EPISODE: THE 1667 TREATY HALL (scene 2 and 3). A grounded, cel-shaded, candle-lit oak hall on the Core look (like ww1/maptable.ts):
// panelled walls with teal damask above, a plank floor and a Turkish rug, a tall ARCHED WINDOW onto a moonlit Dutch canal town, a brass chandelier,
// wall sconces and a candelabra whose flames and lights flicker as a pure function of t, dust motes, Dutch + English banners, and the big oak MAP
// TABLE with a hand-drawn parchment world map (North America ... the Moluccas). On the table: two island MODELS (muddy tiny Manhattan, golden
// sparkling Run), the Treaty of Breda CONTRACT, a brass wax-seal STAMP, quill + inkwell, a pile of gold coins and a glowing bowl of nutmegs.
// Characters are NOT built here (src/films/run/cast, ww1/cast.ts): place them at `hall.anchors`, aim the camera with `hall.camPresets`.
//
// ============================== API ==============================
//   const hall = buildHall();  scene.add(hall.group);  core.collect(scene);       // once; the group sits at HALL_OFF (7000 m from everything else)
//   per frame:  hall.update(t, camera);   rig.apply(HALL_MOOD, hall.focus, HALL_SHADOW)    // t = film seconds, a pure function of t
//   camera:     const cs = hall.camPresets.widePush(t0, t1)(t)                              // CamState (world coords), see camPresets below
//   --- islands (the two models; slots are named places along the table) ---
//   hall.setIslands({ dutchSide: 'manhattan' | 'run', slideT0?, slideDur?, stagger? })
//        dutchSide: which model starts on the Dutch (left) side; the other starts on the British (right) side.
//        slideT0: if given, both models slide toward the middle at slideT0 (Dutch one first, `stagger` s later the British one) and rest at offerD / offerB.
//   hall.slide(which, t0, dur, toSlot | [x, z], { arc?, side?, bounce? })   // eased slide along the table with a small hop arc, a slight lean, a bounce-settle + a dust puff on landing
//   hall.swap(t0, dur, { lift? })      // the two models trade places (they cross on arcs, one passing in front, one behind): the 'swap by mistake' (Time Traveler's hands) or the treaty's trade
//   hall.shake(which | 'both', t0, dur, amp?)   // a shock rattle (decaying), with little hops
//   hall.islandPos(which, t) -> world Vector3 of the base centre on the table (for hands), hall.islandSlot(which, t)
//   --- contract / stamp ---
//   hall.flip(t0, dur = 1.1)           // the page is turned over (hinge on the far edge; paper curls); the back shows the corrected treaty
//   hall.stamp(t0, { face?: 'front' | 'back', dx?, dz?, lead?, tail? })   // t0 = the moment of IMPACT: the stamp travels from its dish, rises, slams (squash), dust puff,
//                                                                         // red wax seal + ink splat pop onto the page, table items jump, the stamp lifts away and returns
//   hall.stampPose(t) -> { handle: world Vector3 (top of the knob, where a hand holds it), base, squash }
//   hall.contractPose(t) -> { backUp, flipping }
//   --- cast + camera ---
//   hall.anchors  (WORLD coords, y = floor): dutch, british (standing behind the table, facing +z), traveler (pop-in spot behind the table centre), travelerPop (same, popping),
//        tableTop (centre, y = table top), slot.<name> (island resting spots on the table), stampDish, contract, inkwell, coins, nutmegs, candelabraL/R, window, wallBackZ
//   hall.camPresets: widePush, tableSlide, stampClose, reverse, flipClose, islandsClose, popIn  (each (t0, t1, opts?) => (t) => CamState; world coords)
import * as THREE from 'three';
import { box, cyl, mat, sph, tor } from '../titanic/kit';
import { boxUVs, canvasTexture, paint } from '../../engine/paint';
import { clamp01, easeInOutCubic, easeInOutSine, easeOutCubic, lerp, rng } from '../../engine/util';
import { glow } from '../../engine/kit/interiors_geo';
import { Mood } from '../../engine/kit/interiors';
import { CamState } from '../../engine/kit/camera';
import { makeRig, P, Seg } from '../titanic2/r11_motion';
import { paintBanner, paintBeam, paintDamask, paintFloor, paintLattice, paintMap, paintNight, paintRug, paintWrinkle, toTex } from './hall_art';
import { buildCoins, buildInkwell, buildNutmegBowl, Contract, Island, MAP_Y, noInk, PAGE_L, PAGE_W, Puffs, SLOT_XZ, Slot, Stamp, StampEv, STAMP_REST, TABLE_TOP, Which } from './hall_props';

type N3 = [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const HALL_OFF = V(-7000, 0, 0);
export const HALL_SHADOW = 2.4;
/** the hall's light for InteriorRig.apply: a warm candle key from above, a cool night-blue fill, plum shadows */
export const HALL_MOOD: Mood = {
  name: 'hall1667', hemiSky: '#5a70c0', hemiGround: '#5a4a48', hemi: 0.75, keyColor: '#ffddb4', key: 0.8, keyDir: V(-0.22, 0.92, 0.42).normalize(),
  fog: '#1d1424', fogD: 0.01, clear: '#0d0a18', ink: 0.84, bloom: 0.42, bloomThr: 0.95,
  grade: { exposure: 1.08, sat: 1.14, contrast: 1.1, lift: 0.05, liftTint: [0.92, 0.8, 1.15] }, tint: [1.03, 0.97, 0.9],
};
const R = rng(1667);
const HX = 4.2, BACKZ = -4.2, FRONTZ = 5.6, CH = 4.6;
const WIN = { w: 1.7, y0: 1.62, yRect: 3.0, cx: 0 };
const TOP_T = 0.075;

const mUV = (g: THREE.BufferGeometry, su: number, sv: number) => { const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); uv.needsUpdate = true; return g; };
function pbox(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, shadow = true) {
  const g = new THREE.BoxGeometry(w, h, d); boxUVs(g, w, h, d, R);
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o;
}
const lathe = (pts: [number, number][], m: THREE.Material, seg = 24, parent?: THREE.Object3D) => {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); const rmax = Math.max(...pts.map((p) => p[0])), len = pts[pts.length - 1][1] - pts[0][1];
  mUV(g, Math.PI * 2 * rmax, Math.max(0.1, len) * 1.3); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; parent?.add(o); return o;
};
const brassM = () => new THREE.MeshStandardMaterial({ color: '#d2a743', metalness: 0.7, roughness: 0.3, emissive: '#3a2605', emissiveIntensity: 0.35 });
const flick = (t: number, ph: number, amt = 1) => 1 + amt * (0.09 * Math.sin(t * 17.3 + ph) + 0.055 * Math.sin(t * 41.1 + ph * 2.3) + 0.04 * Math.sin(t * 7.9 + ph * 3.1) + 0.03 * Math.sin(t * 63 + ph * 1.7));

export interface HallCams {
  widePush(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number }): (t: number) => CamState;
  tableSlide(t0: number, t1: number, o?: { follow?: Which | 'mid'; from?: 'left' | 'right' | 'front'; whipIn?: number; whipOut?: number }): (t: number) => CamState;
  stampClose(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number; index?: number }): (t: number) => CamState;
  reverse(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number }): (t: number) => CamState;
  flipClose(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number }): (t: number) => CamState;
  islandsClose(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number }): (t: number) => CamState;
  popIn(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number }): (t: number) => CamState;
  /** a close look at one island model, following it while it moves */
  islandClose(t0: number, t1: number, o: { which: Which; whipIn?: number; whipOut?: number }): (t: number) => CamState;
  /** the props at the front of the table (coins, nutmegs, ink + quill), a slow sideways glide */
  propsClose(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number }): (t: number) => CamState;
  /** looking down at the parchment map from above and in front */
  mapTop(t0: number, t1: number, o?: { whipIn?: number; whipOut?: number }): (t: number) => CamState;
}
export interface Hall {
  group: THREE.Group; focus: THREE.Vector3;
  islands: Record<Which, Island>; contract: Contract; stampProp: Stamp; puffs: Puffs;
  setIslands(c: { dutchSide: Which; slideT0?: number; slideDur?: number; stagger?: number }): void;
  slide(which: Which, t0: number, dur: number, to: Slot | [number, number], o?: { arc?: number; side?: number; bounce?: number }): void;
  swap(t0: number, dur: number, o?: { lift?: number }): void;
  shake(which: Which | 'both', t0: number, dur: number, amp?: number): void;
  /** a soft ring of dust at a WORLD point (e.g. the Time Traveler's pop-in spot, y = chest height) starting at t0; s = size (1 = a stamp's puff) */
  puff(t0: number, world: THREE.Vector3, s?: number): void;
  flip(t0: number, dur?: number): void;
  stamp(t0: number, o?: { face?: 'front' | 'back'; dx?: number; dz?: number; lead?: number; tail?: number }): void;
  update(t: number, camera?: THREE.Camera): void;
  islandPos(which: Which, t: number): THREE.Vector3;
  islandSlot(which: Which, t: number): Slot | null;
  stampPose(t: number): { handle: THREE.Vector3; base: THREE.Vector3; squash: number };
  contractPose(t: number): { backUp: boolean; flipping: boolean };
  anchors: Record<string, THREE.Vector3>;
  camPresets: HallCams;
  /** the number of seconds a slide needs at `speed` m/s (helper for audio-driven timing) */
  at(x: number, y: number, z: number): THREE.Vector3;
}

// ================================================================================================================================ build
export function buildHall(): Hall {
  const group = new THREE.Group(); group.position.copy(HALL_OFF);
  const oakD = paint('wood', { base: '#3a2212', seed: 3, grime: 0, rough: 0.5, bump: 0.5, scale: 2 });
  const oakM = paint('wood', { base: '#52331b', seed: 5, grime: 0, rough: 0.5, bump: 0.5, scale: 2 });
  const oakL = paint('wood', { base: '#6a4426', seed: 9, grime: 0, rough: 0.55, bump: 0.5, scale: 2 });
  const top = paint('wood', { base: '#4a2b17', seed: 12, grime: 0, rough: 0.42, bump: 0.6, scale: 2 });
  const brass = brassM();
  const upd: ((t: number, cam?: THREE.Camera) => void)[] = [];
  const room = new THREE.Group(); group.add(room);

  // ------------------------------------------------------------------ floor, rug, ceiling
  const floorTex = toTex(paintFloor(), true, true); const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62 }));
  floorTex.repeat.set(22 / 2.4, 22 / 2.4); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; room.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 3.5), new THREE.MeshStandardMaterial({ map: toTex(paintRug()), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.006, -0.1); rug.receiveShadow = true; room.add(rug);
  { const fr = box(5.0, 0.01, 0.06, mat('#d1a64a', { rough: 0.8 }), 0, 0.004, -0.1 + 1.76, room); void fr; for (let i = 0; i < 2; i++) { const fg = box(5.0, 0.012, 0.1, mat('#e8d8a8', { rough: 1 }), 0, 0.004, -0.1 + (i ? 1 : -1) * 1.8, room); fg.visible = false; } }
  const ceil = new THREE.Mesh(mUV(new THREE.PlaneGeometry(2 * HX, FRONTZ - BACKZ), (2 * HX) / 1.4, (FRONTZ - BACKZ) / 1.4), oakD); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CH, (FRONTZ + BACKZ) / 2); room.add(ceil);
  for (let k = -3; k <= 3; k++) { pbox(0.3, 0.3, FRONTZ - BACKZ, oakM, k * 1.4, CH - 0.15, (FRONTZ + BACKZ) / 2, room, false); pbox(0.34, 0.03, FRONTZ - BACKZ, oakM, k * 1.4, CH - 0.31, (FRONTZ + BACKZ) / 2, room, false); }
  for (const z of [BACKZ + 0.15, -1.3, 1.6, FRONTZ - 0.15]) pbox(2 * HX, 0.26, 0.3, oakM, 0, CH - 0.13, z, room, false);

  // ------------------------------------------------------------------ walls: oak panelling below, teal damask above, gilt rail, cornice
  const damaskT = toTex(paintDamask(), true, true); damaskT.repeat.set(1 / 0.8, 1 / 0.8);
  const damask = new THREE.MeshStandardMaterial({ map: damaskT, roughness: 0.85 });
  const stone = mat('#a8956c', { rough: 0.9, flat: false });
  const DADO = 1.5;
  /** one panelled wall along local +x facing +z (centred at x = 0, z = 0): a backboard, stiles, rails and raised panels up to the dado rail, damask above to the cornice */
  function wall(w: number, parent: THREE.Object3D, o: { skipPanelsFrom?: number; skipPanelsTo?: number } = {}) {
    const g = new THREE.Group(); parent.add(g);
    pbox(w, DADO, 0.1, oakD, 0, DADO / 2, -0.05, g, false);
    const n = Math.max(2, Math.round(w / 0.95)), pw = w / n;
    for (let k = 0; k <= n; k++) { const x = -w / 2 + k * pw; if (o.skipPanelsFrom !== undefined && x > o.skipPanelsFrom - 0.0001 && x < o.skipPanelsTo! + 0.0001 && k > 0 && k < n) continue; pbox(0.09, DADO - 0.22, 0.05, oakM, x, DADO / 2 + 0.05, 0.02, g, false); }
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + (k + 0.5) * pw; if (o.skipPanelsFrom !== undefined && x > o.skipPanelsFrom && x < o.skipPanelsTo!) continue;
      pbox(pw - 0.12, 0.09, 0.05, oakM, x, 0.28, 0.02, g, false); pbox(pw - 0.12, 0.09, 0.05, oakM, x, DADO - 0.2, 0.02, g, false);
      const ph = DADO - 0.62; pbox(pw - 0.26, ph, 0.03, oakL, x, 0.26 + ph / 2 + 0.07, 0.015, g, false);
      for (const sy of [-1, 1]) pbox(pw - 0.2, 0.028, 0.045, oakM, x, 0.33 + ph / 2 + sy * (ph / 2 - 0.03) + (sy > 0 ? 0.03 : 0), 0.05, g, false);
      for (const sx of [-1, 1]) pbox(0.028, ph - 0.04, 0.045, oakM, x + sx * (pw / 2 - 0.115), 0.33 + ph / 2 - 0.03, 0.05, g, false);
      pbox(pw - 0.5, ph - 0.28, 0.02, oakD, x, 0.33 + ph / 2 - 0.02, 0.04, g, false);
    }
    pbox(w, 0.17, 0.08, oakM, 0, 0.085, 0.03, g, false); // skirting
    pbox(w, 0.075, 0.1, oakL, 0, DADO + 0.01, 0.045, g, false); pbox(w, 0.03, 0.12, brass, 0, DADO + 0.065, 0.05, g, false); // dado rail + gilt line
    const upH = CH - DADO - 0.42; const up = new THREE.Mesh(mUV(new THREE.PlaneGeometry(w, upH), w, upH), damask); up.position.set(0, DADO + 0.05 + upH / 2, 0.0); up.receiveShadow = true; g.add(up);
    pbox(w, 0.22, 0.16, oakM, 0, CH - 0.34, 0.08, g, false); pbox(w, 0.07, 0.22, oakL, 0, CH - 0.2, 0.11, g, false); pbox(w, 0.05, 0.26, oakD, 0, CH - 0.1, 0.13, g, false); pbox(w, 0.025, 0.2, brass, 0, CH - 0.27, 0.12, g, false); // cornice
    return g;
  }
  // front wall (behind the camera: for the reverse shot), left and right walls
  { const w = wall(2 * HX, room); w.position.set(0, 0, FRONTZ); w.rotation.y = Math.PI; }
  { const w = wall(FRONTZ - BACKZ, room); w.position.set(-HX, 0, (FRONTZ + BACKZ) / 2); w.rotation.y = Math.PI / 2; }
  { const w = wall(FRONTZ - BACKZ, room); w.position.set(HX, 0, (FRONTZ + BACKZ) / 2); w.rotation.y = -Math.PI / 2; }
  // back wall: panelling + a damask wall with the arched window cut out
  { const wb = wall(2 * HX, room, { skipPanelsFrom: -WIN.w / 2 - 0.1, skipPanelsTo: WIN.w / 2 + 0.1 }); wb.position.set(0, 0, BACKZ); wb.children.forEach((c) => { const m = c as THREE.Mesh; if (m.isMesh && (m.material === damask)) m.visible = false; });
    const sh = new THREE.Shape(); const X0 = -HX, X1 = HX; sh.moveTo(X0, DADO + 0.05); sh.lineTo(X1, DADO + 0.05); sh.lineTo(X1, CH - 0.42); sh.lineTo(X0, CH - 0.42); sh.closePath();
    const hole = new THREE.Path(); const hw = WIN.w / 2, ya = WIN.yRect; hole.moveTo(-hw, WIN.y0); hole.lineTo(hw, WIN.y0); hole.lineTo(hw, ya); hole.absarc(0, ya, hw, 0, Math.PI, false); hole.lineTo(-hw, WIN.y0); sh.holes.push(hole);
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 0.34, bevelEnabled: false, curveSegments: 24 }); const pa = eg.attributes.position as THREE.BufferAttribute, nn = eg.attributes.normal as THREE.BufferAttribute, uv = eg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) if (Math.abs(nn.getZ(i)) > 0.5) uv.setXY(i, pa.getX(i) / 0.8, pa.getY(i) / 0.8);
    const wm = new THREE.Mesh(eg, [damask, stone]); wm.position.set(0, 0, BACKZ - 0.34 + 0.0); wm.receiveShadow = true; room.add(wm);
    // window dressing: stone arched surround, oak mullion + transom, lead lattice, moonlit night view behind
    const ring = new THREE.Shape(); const ro = hw + 0.2; ring.moveTo(-ro, WIN.y0 - 0.12); ring.lineTo(ro, WIN.y0 - 0.12); ring.lineTo(ro, ya); ring.absarc(0, ya, ro, 0, Math.PI, false); ring.lineTo(-ro, WIN.y0 - 0.12);
    const ih = new THREE.Path(); ih.moveTo(-hw, WIN.y0); ih.lineTo(hw, WIN.y0); ih.lineTo(hw, ya); ih.absarc(0, ya, hw, 0, Math.PI, false); ih.lineTo(-hw, WIN.y0); ring.holes.push(ih);
    const sg = new THREE.ExtrudeGeometry(ring, { depth: 0.1, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 24 }); const sm = new THREE.Mesh(sg, stone); sm.position.set(0, 0, BACKZ + 0.0); sm.castShadow = sm.receiveShadow = true; room.add(sm);
    { const kb = box(0.2, 0.26, 0.12, mat('#b9a47a', { rough: 0.9 }), 0, ya + ro + 0.02, BACKZ + 0.08, room); kb.rotation.z = 0; }
    const zWin = BACKZ - 0.14;
    pbox(0.07, ya - WIN.y0 + hw, 0.08, oakM, 0, (WIN.y0 + ya + hw) / 2, zWin, room, false); pbox(WIN.w, 0.06, 0.08, oakM, 0, 2.55, zWin, room, false); pbox(WIN.w + 0.1, 0.09, 0.2, stone, 0, WIN.y0 - 0.05, BACKZ + 0.06, room);
    const lat = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, hw + ya - WIN.y0), new THREE.MeshStandardMaterial({ map: toTex(paintLattice(), true, false), alphaTest: 0.5, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide })); lat.position.set(0, (WIN.y0 + ya + hw) / 2, zWin - 0.03); room.add(lat);
    // the lattice plane is a rectangle: crop its upper corners by the arch with two dark spandrels; the night plane is behind and larger
    const night = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 4.05), new THREE.MeshBasicMaterial({ map: toTex(paintNight()), color: new THREE.Color(0.82, 0.82, 0.9), fog: false })); night.position.set(0, 2.75, BACKZ - 1.7); room.add(night);
    night.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
    for (const sx of [-1, 1]) { const sh2 = pbox(0.07, 2.6, 0.07, oakM, sx * (hw + 0.12), 2.2, BACKZ + 0.22, room, false); void sh2; const shutter = pbox(0.07, 2.8, 0.55, oakD, sx * (hw + 0.34), 2.25, BACKZ + 0.5, room, false); shutter.rotation.y = sx * -0.55; for (let k = 0; k < 4; k++) { const pnl = pbox(0.02, 0.58, 0.44, oakL, sx * (hw + 0.34) + sx * 0.03, 1.4 + k * 0.62, BACKZ + 0.5, room, false); pnl.rotation.y = shutter.rotation.y; pnl.position.x += Math.cos(shutter.rotation.y) * 0 + 0; } }
  }

  // ------------------------------------------------------------------ banners (Dutch left, English right) with fringe and a brass rod
  const banners: { geo: THREE.PlaneGeometry; ph: number; w: number; h: number }[] = [];
  function banner(kind: 'dutch' | 'english', x: number, y: number, z: number, ry: number, w = 0.82, h = 1.65) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g);
    cyl(0.018, 0.018, w + 0.22, brass, 0, 0, 0.02, 10, g).rotation.z = Math.PI / 2; for (const s of [-1, 1]) sph(0.034, brass, s * (w / 2 + 0.12), 0, 0.02, g, 10, 8);
    const geo = new THREE.PlaneGeometry(w, h, 12, 28); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: toTex(paintBanner(kind)), roughness: 0.85, side: THREE.DoubleSide })); m.position.set(0, -h / 2 - 0.02, 0.04); m.castShadow = m.receiveShadow = true; g.add(m);
    banners.push({ geo, ph: x * 3 + z, w, h });
    const fr = mat('#d6aa3c', { rough: 0.6, metal: 0.4 }); for (let k = 0; k <= 14; k++) cyl(0.006, 0.01, 0.07, fr, -w / 2 + (k / 14) * w, -h - 0.05, 0.05, 6, g);
    for (const s of [-1, 1]) { cyl(0.004, 0.004, 0.18, mat('#c8a040', { rough: 0.6 }), s * (w / 2 + 0.05), -0.12, 0.04, 6, g); sph(0.026, mat('#c8a040', { rough: 0.5 }), s * (w / 2 + 0.05), -0.24, 0.04, g, 8, 6); }
    return g;
  }
  banner('dutch', -2.65, 3.7, BACKZ + 0.15, 0); banner('english', 2.65, 3.7, BACKZ + 0.15, 0);
  banner('dutch', -HX + 0.12, 3.5, -1.2, Math.PI / 2, 0.9, 1.6); banner('english', HX - 0.12, 3.5, -1.2, -Math.PI / 2, 0.9, 1.6);
  upd.push((t) => { for (const b of banners) { const pa = b.geo.attributes.position as THREE.BufferAttribute, W = b.geo.parameters.widthSegments, H = b.geo.parameters.heightSegments; for (let i = 0; i < pa.count; i++) { const ix = i % (W + 1), iy = Math.floor(i / (W + 1)), u = ix / W, v = iy / H; const x = (u - 0.5) * b.w, y = (0.5 - v) * b.h; const k = v; pa.setXYZ(i, x * (1 - 0.03 * k * Math.sin(u * 6 + b.ph)), y, 0.035 * Math.sin(u * 15.5 + b.ph + t * 0.6 * k) * k + 0.018 * Math.sin(u * 7.0 - t * 0.5 + v * 2) * k); } pa.needsUpdate = true; b.geo.computeVertexNormals(); } });

  // paintings (seascapes, for the reverse shot) and a door
  function seascape(seed: number, ship: string) {
    return canvasTexture(512, 360, (c) => {
      const r = rng(seed); const g = c.createLinearGradient(0, 0, 0, 360); g.addColorStop(0, '#3a4a6a'); g.addColorStop(0.5, '#d19a5a'); g.addColorStop(0.58, '#6a5a50'); g.addColorStop(0.58, '#2c4a5a'); g.addColorStop(1, '#14242e'); c.fillStyle = g; c.fillRect(0, 0, 512, 360);
      for (let i = 0; i < 9; i++) { c.fillStyle = `rgba(255,${200 + r() * 40},${150 + r() * 40},${0.18 + r() * 0.18})`; c.beginPath(); c.ellipse(r() * 512, 40 + r() * 90, 60 + r() * 100, 12 + r() * 12, 0, 0, 7); c.fill(); }
      c.strokeStyle = 'rgba(170,200,210,0.35)'; c.lineWidth = 2; for (let y = 215; y < 360; y += 12) { c.beginPath(); for (let x = 0; x < 512; x += 16) c.lineTo(x, y + Math.sin(x * 0.07 + y) * 3); c.stroke(); }
      c.save(); c.translate(256, 235); c.fillStyle = '#20140e'; c.beginPath(); c.moveTo(-100, 0); c.quadraticCurveTo(-60, 44, 0, 46); c.quadraticCurveTo(70, 44, 105, -16); c.lineTo(80, -20); c.lineTo(-96, -12); c.closePath(); c.fill();
      for (const mx of [-52, 0, 52]) { c.strokeStyle = '#20140e'; c.lineWidth = 4; c.beginPath(); c.moveTo(mx, -12); c.lineTo(mx, -150 + Math.abs(mx) * 0.5); c.stroke(); c.fillStyle = ship; c.beginPath(); c.moveTo(mx - 38, -118 + Math.abs(mx) * 0.4); c.quadraticCurveTo(mx, -96 + Math.abs(mx) * 0.4, mx + 38, -118 + Math.abs(mx) * 0.4); c.lineTo(mx + 34, -34); c.quadraticCurveTo(mx, -20, mx - 34, -34); c.closePath(); c.fill(); }
      c.restore();
    });
  }
  function frame(w: number, h: number, tex: THREE.Texture, x: number, y: number, z: number, ry: number) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g);
    pbox(w + 0.2, h + 0.2, 0.07, new THREE.MeshStandardMaterial({ color: '#8a6a22', metalness: 0.5, roughness: 0.4 }), 0, 0, 0, g, false); pbox(w + 0.07, h + 0.07, 0.08, oakD, 0, 0, 0.0, g, false);
    const pn = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })); pn.position.z = 0.045; g.add(pn); return g;
  }
  frame(1.5, 1.05, seascape(3, '#e9ddc0'), -1.9, 3.05, FRONTZ - 0.1, Math.PI); frame(1.5, 1.05, seascape(9, '#d8b0a0'), 1.9, 3.05, FRONTZ - 0.1, Math.PI);
  frame(1.1, 1.4, seascape(5, '#cfc9b0'), -HX + 0.1, 2.9, 2.6, Math.PI / 2); frame(1.1, 1.4, seascape(7, '#c9d0d8'), HX - 0.1, 2.9, 2.6, -Math.PI / 2);
  { const d = new THREE.Group(); d.position.set(0, 0, FRONTZ - 0.08); d.rotation.y = Math.PI; room.add(d);
    pbox(1.5, 2.6, 0.1, oakD, 0, 1.3, 0, d, false); pbox(1.2, 2.3, 0.06, oakM, 0, 1.2, 0.05, d, false); for (const sx of [-1, 1]) for (let q = 0; q < 2; q++) pbox(0.5, 0.9, 0.03, oakL, sx * 0.29, 0.62 + q * 1.1, 0.09, d, false); sph(0.045, brass, 0.5, 1.15, 0.12, d, 12, 8); }

  // ------------------------------------------------------------------ the TABLE (oak map table, turned legs, carved apron, brass fittings)
  const tbl = new THREE.Group(); group.add(tbl);
  const TW = 3.1, TD = 1.5;
  pbox(TW, TOP_T, TD, top, 0, TABLE_TOP - TOP_T / 2, 0, tbl);
  pbox(TW + 0.05, 0.022, TD + 0.05, oakM, 0, TABLE_TOP - TOP_T - 0.011 + 0.0, 0, tbl); // under-lip
  // chamfered cap strips round the top edge and a boxwood/brass inlay frame round the map
  for (const sz of [-1, 1]) { pbox(TW + 0.03, 0.02, 0.06, oakL, 0, TABLE_TOP - 0.008, sz * (TD / 2 - 0.02), tbl, false); }
  for (const sx of [-1, 1]) pbox(0.06, 0.02, TD - 0.03, oakL, sx * (TW / 2 - 0.02), TABLE_TOP - 0.008, 0, tbl, false);
  const MAPW = 2.6, MAPH = 1.05;
  for (const sz of [-1, 1]) { pbox(MAPW + 0.16, 0.0035, 0.07, oakL, 0, TABLE_TOP + 0.0016, sz * (MAPH / 2 + 0.035), tbl, false); pbox(MAPW + 0.04, 0.004, 0.008, brass, 0, TABLE_TOP + 0.002, sz * (MAPH / 2 + 0.012), tbl, false); }
  for (const sx of [-1, 1]) { pbox(0.07, 0.0035, MAPH, oakL, sx * (MAPW / 2 + 0.035), TABLE_TOP + 0.0016, 0, tbl, false); pbox(0.008, 0.004, MAPH, brass, sx * (MAPW / 2 + 0.012), TABLE_TOP + 0.002, 0, tbl, false); }
  // brass corner plates with studs
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const cx = sx * (TW / 2 - 0.09), cz = sz * (TD / 2 - 0.09); pbox(0.16, 0.004, 0.16, brass, cx, TABLE_TOP + 0.0005, cz, tbl, false); for (const [dx, dz] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) cyl(0.008, 0.008, 0.006, brass, cx + dx, TABLE_TOP + 0.004, cz + dz, 10, tbl); }
  // apron with carved panels
  const AP = 0.17, apY = TABLE_TOP - TOP_T - AP / 2 - 0.02;
  for (const sz of [-1, 1]) { pbox(TW - 0.3, AP, 0.05, oakD, 0, apY, sz * (TD / 2 - 0.14), tbl); for (let k = -2; k <= 2; k++) { pbox(0.46, AP - 0.05, 0.02, oakM, k * 0.58, apY, sz * (TD / 2 - 0.12), tbl, false); pbox(0.3, AP - 0.09, 0.012, oakL, k * 0.58, apY, sz * (TD / 2 - 0.108), tbl, false); const rs = sph(0.026, brass, k * 0.58, apY, sz * (TD / 2 - 0.1), tbl, 10, 8); rs.scale.z = 0.4; } }
  for (const sx of [-1, 1]) { pbox(0.05, AP, TD - 0.3, oakD, sx * (TW / 2 - 0.14), apY, 0, tbl); for (let k = -1; k <= 1; k++) { pbox(0.02, AP - 0.05, 0.4, oakM, sx * (TW / 2 - 0.12), apY, k * 0.46, tbl, false); const rs = sph(0.026, brass, sx * (TW / 2 - 0.1), apY, k * 0.46, tbl, 10, 8); rs.scale.x = 0.4; } }
  // legs: turned baluster with a cup, a block and a brass foot; cross stretchers with turned centre
  const legP: [number, number][] = [[0.06, 0], [0.058, 0.04], [0.075, 0.07], [0.058, 0.13], [0.05, 0.19], [0.062, 0.24], [0.092, 0.3], [0.1, 0.34], [0.085, 0.4], [0.06, 0.46], [0.052, 0.52], [0.048, 0.6], [0.056, 0.66], [0.078, 0.7], [0.09, 0.73], [0.082, 0.76]];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * (TW / 2 - 0.12), lz = sz * (TD / 2 - 0.12); lathe(legP, oakM, 24, tbl).position.set(lx, 0.045, lz);
    cyl(0.062, 0.07, 0.05, brass, lx, 0.027, lz, 20, tbl); cyl(0.108, 0.108, 0.012, brass, lx, 0.045 + 0.34, lz, 20, tbl);
    pbox(0.18, 0.09, 0.18, oakM, lx, TABLE_TOP - TOP_T - 0.04 - 0.1, lz, tbl);
  }
  const stretcher = (len: number, alongX: boolean, x: number, z: number) => {
    const st = pbox(alongX ? len : 0.055, 0.06, alongX ? 0.055 : len, oakM, x, 0.2, z, tbl);
    for (const q of [-0.5, 0.5]) { const bl = lathe([[0.05, -0.04], [0.058, -0.02], [0.05, 0], [0.058, 0.02], [0.05, 0.04]], oakL, 14, tbl); bl.rotation.set(alongX ? 0 : 0, 0, alongX ? Math.PI / 2 : Math.PI / 2); bl.position.set(alongX ? x + q * (len - 0.3) : x, 0.2, alongX ? z : z + q * (len - 0.3)); bl.visible = false; }
    void st;
  };
  for (const sz of [-1, 1]) stretcher(TW - 0.4, true, 0, sz * (TD / 2 - 0.12));
  for (const sx of [-1, 1]) stretcher(TD - 0.4, false, sx * (TW / 2 - 0.12), 0);
  stretcher(TW - 0.4, true, 0, 0);
  // the parchment map (a thin physical sheet with a wrinkled bump, burnt edges, thickness)
  const mapT = toTex(paintMap(), true, false), wrinkle = toTex(paintWrinkle(), false, false);
  const mapM = new THREE.MeshStandardMaterial({ map: mapT, bumpMap: wrinkle, bumpScale: 1.2, roughness: 0.92, color: '#80786a' });
  const map = new THREE.Mesh(new THREE.PlaneGeometry(MAPW, MAPH, 64, 24), mapM); map.rotation.x = -Math.PI / 2; map.position.set(0, MAP_Y + 0.0004, 0); map.receiveShadow = true; tbl.add(map);
  { const pa = map.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i); pa.setZ(i, 0.0016 * Math.sin(x * 3.1 + 0.4) * Math.cos(y * 4.2) + 0.0009 * Math.sin(x * 9 + y * 5) + 0.0035 * Math.pow(Math.max(Math.abs(x) / (MAPW / 2), Math.abs(y) / (MAPH / 2)), 14) * Math.sin(x * 7)); } pa.needsUpdate = true; map.geometry.computeVertexNormals(); }
  pbox(MAPW + 0.006, 0.0032, MAPH + 0.006, mat('#c4a468', { rough: 0.95 }), 0, MAP_Y - 0.0014, 0, tbl, false); // the sheet's thickness
  // four small brass weights holding the corners down
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wg = lathe([[0, 0], [0.026, 0], [0.024, 0.014], [0.012, 0.026], [0, 0.03]], brass, 16, tbl); wg.position.set(sx * (MAPW / 2 - 0.05), MAP_Y, sz * (MAPH / 2 - 0.05)); }

  // ------------------------------------------------------------------ flames (a flicker that is a pure function of t) and candles
  const flameO = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a22').multiplyScalar(1.6), fog: false }), flameI = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2a8').multiplyScalar(2.4), fog: false });
  const flameGeo = new THREE.LatheGeometry([[0, 0], [0.01, 0.008], [0.0125, 0.024], [0.0098, 0.043], [0.0045, 0.062], [0, 0.078]].map(([r, y]) => new THREE.Vector2(r, y)), 10);
  const waxM = new THREE.MeshStandardMaterial({ color: '#f3e6c4', roughness: 0.8 });
  const lights: { l: THREE.PointLight; base: number; ph: number }[] = [];
  function candle(parent: THREE.Object3D, x: number, y: number, z: number, h: number, ph: number, o: { sprite?: number; light?: { base: number; dist: number } } = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    const wx = cyl(0.0125, 0.0135, h, waxM, 0, h / 2, 0, 12, g); wx.castShadow = false;
    const drip = sph(0.014, waxM, 0, h, 0, g, 12, 6); drip.scale.y = 0.3; drip.castShadow = false; for (let k = 0; k < 3; k++) { const dr = cyl(0.0035, 0.0045, 0.018 + k * 0.01, waxM, Math.cos(k * 2.3 + ph) * 0.0108, h - 0.01, Math.sin(k * 2.3 + ph) * 0.0108, 6, g); dr.castShadow = false; }
    cyl(0.0008, 0.0008, 0.012, mat('#1a1410'), 0, h + 0.008, 0, 5, g);
    const fo = noInk(new THREE.Mesh(flameGeo, flameO)), fi = noInk(new THREE.Mesh(flameGeo, flameI)); fo.position.y = h + 0.008; fi.position.y = h + 0.008; fi.scale.set(0.55, 0.62, 0.55); fo.castShadow = fi.castShadow = false; g.add(fo, fi);
    const sp = glow('#ffb45a', o.sprite ?? 0.3, 0.7, 0, h + 0.03, 0, g);
    let L: THREE.PointLight | undefined; if (o.light) { L = new THREE.PointLight('#ffb366', o.light.base, o.light.dist, 2); L.position.set(0, h + 0.14, 0); g.add(L); lights.push({ l: L, base: o.light.base, ph }); }
    upd.push((t) => { const f = flick(t, ph), s = 0.92 + 0.22 * (f - 1) * 4.5; fo.scale.set(1 + 0.12 * (f - 1) * 4, s, 1 + 0.12 * (f - 1) * 4); fi.scale.set(0.55, 0.62 * s, 0.55); fo.rotation.z = 0.12 * Math.sin(t * 5.3 + ph) * (0.5 + 0.5 * Math.sin(t * 1.3 + ph)); fi.rotation.z = fo.rotation.z * 0.8; sp.material.opacity = 0.75 + 0.25 * (f - 1) * 6 + 0.1; });
    return g;
  }
  // the chandelier: brass ring, eight S-arms, a turned baluster stem hung on a chain from the beams; it hangs over the table and sways ever so slightly
  const pivot = new THREE.Group(); pivot.position.set(0, CH, -0.1); group.add(pivot);
  const chand = new THREE.Group(); chand.position.set(0, 3.05 - CH, 0); pivot.add(chand);
  {
    const stem = lathe([[0.02, 0.3], [0.045, 0.28], [0.075, 0.22], [0.045, 0.17], [0.025, 0.12], [0.06, 0.07], [0.1, 0.02], [0.06, -0.04], [0.03, -0.12], [0.0, -0.2]], brass, 20, chand); void stem;
    for (let k = 0; k < 15; k++) { const lk = tor(0.014, 0.0035, brass, 0, 0.3 + k * 0.1, 0, chand, 10); lk.rotation.y = (k % 2) * Math.PI / 2; lk.scale.y = 1.4; }
    sph(0.05, brass, 0, -0.2, 0, chand, 14, 10);
    const ring = tor(0.52, 0.016, brass, 0, 0.0, 0, chand, 48); ring.rotation.x = Math.PI / 2; tor(0.52, 0.007, brass, 0, 0.032, 0, chand, 48).rotation.x = Math.PI / 2;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const curve = new THREE.CatmullRomCurve3([V(0, 0.08, 0), V(c * 0.12, 0.26, s * 0.12), V(c * 0.3, 0.1, s * 0.3), V(c * 0.4, 0.05, s * 0.4), V(c * 0.52, 0.0, s * 0.52)]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.011, 8), brass); arm.castShadow = true; chand.add(arm);
      cyl(0.03, 0.02, 0.016, brass, c * 0.52, 0.018, s * 0.52, 12, chand); cyl(0.016, 0.02, 0.03, brass, c * 0.52, 0.04, s * 0.52, 12, chand);
      candle(chand, c * 0.52, 0.05, s * 0.52, 0.12 - (k % 3) * 0.012, k * 1.37, { sprite: 0.36 });
    }
    const cl = new THREE.PointLight('#ffb870', 5.5, 15, 2); cl.position.set(0, -0.4, 0); chand.add(cl); lights.push({ l: cl, base: 5.5, ph: 0.7 });
    glow('#ffc070', 0.9, 0.22, 0, 0.1, 0, chand);
    upd.push((t) => { pivot.rotation.z = 0.009 * Math.sin(t * 0.62) + 0.003 * Math.sin(t * 1.7); pivot.rotation.x = 0.007 * Math.sin(t * 0.51 + 1); });
  }
  // wall sconces (3 per side wall); two real lights each side
  function sconce(x: number, y: number, z: number, ry: number, light: boolean, ph: number) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; room.add(g);
    const plate = lathe([[0, 0], [0.09, 0], [0.1, 0.008], [0.09, 0.016], [0.06, 0.03], [0, 0.034]], brass, 20); plate.rotation.x = Math.PI / 2; plate.position.z = 0.0; g.add(plate);
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0.03), V(0, -0.02, 0.11), V(0, 0.06, 0.2), V(0, 0.1, 0.25)]); const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.011, 8), brass); arm.castShadow = true; g.add(arm);
    const cup = lathe([[0, 0], [0.036, 0.002], [0.04, 0.01], [0.022, 0.022], [0.0, 0.022]], brass, 18); cup.position.set(0, 0.1, 0.25); g.add(cup);
    candle(g, 0, 0.112, 0.25, 0.16, ph, { sprite: 0.5, light: light ? { base: 1.6, dist: 7 } : undefined });
    const back = lathe([[0.01, 0], [0.012, 0.2]], brass, 8); back.position.set(0, -0.0, 0.0); back.visible = false; g.add(back);
  }
  for (const [z, l] of [[-3.1, false], [-1.0, true], [1.1, false], [3.2, false]] as [number, boolean][]) { sconce(-HX + 0.03, 2.35, z, Math.PI / 2, l, z * 2.1); sconce(HX - 0.03, 2.35, z, -Math.PI / 2, l, z * 1.7 + 1); }
  for (const x of [-1.4, 1.4]) sconce(x, 2.6, BACKZ + 0.03 + 0.0, 0, false, x + 3);
  // the candelabra: two on the table (a turned brass foot, an S-curved pair of arms, three candles)
  function candelabra(x: number, z: number, ph: number, light: boolean) {
    const g = new THREE.Group(); g.position.set(x, TABLE_TOP + 0.004, z); tbl.add(g);
    lathe([[0, 0], [0.075, 0], [0.085, 0.008], [0.07, 0.022], [0.04, 0.04], [0.024, 0.07], [0.034, 0.1], [0.022, 0.13], [0.02, 0.2], [0.032, 0.23], [0.02, 0.26], [0.016, 0.34], [0.03, 0.352], [0.03, 0.36]], brass, 28, g);
    for (const s of [-1, 1]) { const curve = new THREE.CatmullRomCurve3([V(0, 0.2, 0), V(s * 0.07, 0.19, 0), V(s * 0.14, 0.25, 0), V(s * 0.16, 0.33, 0)]); const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0085, 8), brass); arm.castShadow = true; g.add(arm); cyl(0.03, 0.02, 0.014, brass, s * 0.16, 0.335, 0, 12, g); candle(g, s * 0.16, 0.34, 0, 0.17 - (s > 0 ? 0.03 : 0), ph + s, { sprite: 0.34 }); }
    candle(g, 0, 0.36, 0, 0.2, ph, { sprite: 0.4, light: light ? { base: 0.3, dist: 5 } : undefined });
    return g;
  }
  candelabra(-1.3, -0.58, 2.1, true); candelabra(1.3, -0.58, 4.4, true);
  // table dressing: quill + inkwell, gold coins, the glowing nutmeg bowl, a pewter goblet, dividers, a spyglass and a rolled map
  const ink = buildInkwell(tbl, 0.66, 0.52); upd.push(ink.update);
  const coins = buildCoins(tbl, -0.72, 0.5);
  const bowl = buildNutmegBowl(tbl, 1.0, 0.5); upd.push(bowl.update);
  { const gob = new THREE.Group(); gob.position.set(-0.28, MAP_Y, 0.6); tbl.add(gob); const pew = new THREE.MeshStandardMaterial({ color: '#a8acb6', metalness: 0.65, roughness: 0.3 });
    lathe([[0.0, 0], [0.034, 0], [0.034, 0.006], [0.012, 0.016], [0.01, 0.05], [0.03, 0.066], [0.04, 0.11], [0.038, 0.12], [0.0, 0.12]], pew, 22, gob); const wine = new THREE.Mesh(new THREE.CircleGeometry(0.037, 20), new THREE.MeshStandardMaterial({ color: '#5a1018', roughness: 0.15 })); wine.rotation.x = -Math.PI / 2; wine.position.y = 0.108; gob.add(wine); noInk(wine); }
  { const sg = new THREE.Group(); sg.position.set(1.14, MAP_Y + 0.02, -0.08); sg.rotation.y = 0.5; tbl.add(sg); const lea = mat('#6a3a1c', { rough: 0.6, flat: false }); cyl(0.022, 0.026, 0.36, lea, 0, 0, 0, 14, sg).rotation.z = Math.PI / 2; cyl(0.016, 0.02, 0.2, brass, 0.26, 0, 0, 14, sg).rotation.z = Math.PI / 2; cyl(0.03, 0.03, 0.02, brass, -0.19, 0, 0, 14, sg).rotation.z = Math.PI / 2; cyl(0.026, 0.026, 0.01, new THREE.MeshStandardMaterial({ color: '#bfe4ee', roughness: 0.08, metalness: 0.2 }), 0.368, 0, 0, 14, sg).rotation.z = Math.PI / 2; }
  { const rm = cyl(0.03, 0.03, 0.4, mat('#eadcb2', { rough: 0.9, flat: false }), -1.12, MAP_Y + 0.03, 0.4, 16, tbl); rm.rotation.z = Math.PI / 2; rm.rotation.y = 0.3; cyl(0.031, 0.031, 0.02, mat('#a8302a', { rough: 0.6 }), -1.12 - 0.12, MAP_Y + 0.03, 0.4 + 0.037, 14, tbl).rotation.set(0, 0.3, Math.PI / 2); }
  const dv = new THREE.Group(); dv.position.set(-0.05, MAP_Y, 0.62); dv.rotation.y = 0.4; tbl.add(dv); for (const s of [-1, 1]) { const lg = box(0.008, 0.15, 0.006, brass, s * 0.02, 0.004, 0, dv); lg.rotation.set(Math.PI / 2, 0, s * 0.2); lg.position.y = 0.004; } sph(0.01, brass, 0, 0.005, 0.075, dv, 10, 8);

  // ------------------------------------------------------------------ props: islands, contract, stamp, puffs
  const baseWood = paint('wood', { base: '#5a3a1e', seed: 21, grime: 0, rough: 0.5, bump: 1.0 });
  const manhattan = new Island('manhattan', baseWood, brass), run = new Island('run', baseWood, brass);
  const islands: Record<Which, Island> = { manhattan, run };
  tbl.add(manhattan.group, run.group);
  const contract = new Contract(); tbl.add(contract.group);
  const stampP = new Stamp(); tbl.add(stampP.group, stampP.trayGroup);
  const puffs = new Puffs(); tbl.add(puffs.group);

  // ------------------------------------------------------------------ set dressing: chairs, a globe, nutmeg sacks and VOC crates, dust, moonbeams, rim lights
  function chair(x: number, z: number, ry: number) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; room.add(g);
    const lea = new THREE.MeshStandardMaterial({ color: '#6a2a24', roughness: 0.55 });
    pbox(0.56, 0.07, 0.52, oakM, 0, 0.46, 0, g); pbox(0.5, 0.06, 0.46, lea, 0, 0.5, 0.0, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lathe([[0.03, 0], [0.026, 0.1], [0.04, 0.16], [0.028, 0.24], [0.026, 0.43]], oakM, 12, g).position.set(sx * 0.24, 0, sz * 0.22);
    for (const sx of [-1, 1]) { pbox(0.05, 1.05, 0.05, oakM, sx * 0.25, 0.97, -0.24, g); sph(0.04, oakL, sx * 0.25, 1.52, -0.24, g, 10, 8); }
    pbox(0.5, 0.5, 0.04, lea, 0, 1.05, -0.24, g); pbox(0.55, 0.07, 0.05, oakM, 0, 1.36, -0.24, g); pbox(0.55, 0.07, 0.05, oakM, 0, 0.76, -0.24, g);
    for (let k = 0; k < 7; k++) sph(0.011, brass, -0.2 + k * 0.067, 0.8, -0.215, g, 6, 5);
  }
  chair(-2.5, -2.3, 0.5); chair(2.7, -1.9, -0.9);
  { const g = new THREE.Group(); g.position.set(-3.4, 0, -3.3); room.add(g); cyl(0.2, 0.26, 0.05, oakM, 0, 0.025, 0, 8, g); lathe([[0.05, 0.05], [0.04, 0.3], [0.03, 0.5], [0.04, 0.6], [0.06, 0.7]], oakM, 14, g);
    const tx = canvasTexture(512, 256, (c) => { c.fillStyle = '#4a7aa0'; c.fillRect(0, 0, 512, 256); c.fillStyle = '#d9c88c'; for (const [x, y, rx, ry, rot] of [[250, 90, 44, 28, 0], [300, 80, 46, 22, 0.2], [210, 125, 22, 36, 0.3], [140, 70, 38, 34, 0], [130, 150, 26, 46, 0.4], [280, 150, 26, 38, 0], [390, 100, 42, 26, 0], [430, 170, 26, 14, 0]]) { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7); c.fill(); } c.strokeStyle = 'rgba(30,20,30,0.35)'; for (let x = 0; x < 512; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 256); c.stroke(); } for (let y = 0; y < 256; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); } });
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 20), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.55 })); gl.position.y = 1.12; gl.rotation.z = 0.4; gl.castShadow = true; g.add(gl); tor(0.38, 0.012, brass, 0, 1.12, 0, g, 48).rotation.y = Math.PI / 2; cyl(0.02, 0.02, 0.5, oakM, 0, 0.78, 0, 8, g).visible = false; }
  { // sacks of nutmeg and crates stencilled VOC in the back-right corner
    const g = new THREE.Group(); g.position.set(3.3, 0, -3.3); room.add(g); const bur = paint('burlap', { base: '#c9b27a', seed: 4, grime: 0, rough: 0.95, bump: 1.4 });
    const sackGeo = new THREE.LatheGeometry([[0, 0], [0.22, 0], [0.28, 0.04], [0.3, 0.16], [0.285, 0.3], [0.23, 0.4], [0.15, 0.46], [0.085, 0.5], [0.07, 0.54], [0.12, 0.59], [0.14, 0.64], [0.08, 0.68], [0.0, 0.66]].map(([r, y]) => new THREE.Vector2(r, y)), 20); mUV(sackGeo, 1.8, 0.7);
    const sack = (x: number, y: number, z: number, ry: number, s = 1) => { const sk = new THREE.Mesh(sackGeo, bur); sk.scale.set(1.12 * s, 0.9 * s, 0.78 * s); sk.position.set(x, y, z); sk.rotation.set(0, ry, 0.05 * Math.sin(x * 9)); sk.castShadow = sk.receiveShadow = true; g.add(sk); tor(0.078, 0.012, mat('#7a5a30', { rough: 1 }), x, y + 0.52 * s, z, g, 12).rotation.x = Math.PI / 2; };
    for (let k = 0; k < 3; k++) sack(-0.5 + k * 0.58, 0, 0.1 * (k - 1), k * 0.4); for (let k = 0; k < 2; k++) sack(-0.2 + k * 0.58, 0.42, 0.0, 0.3 - k * 0.5); sack(0.1, 0.84, 0.05, 0.2, 0.95);
    const stencil = canvasTexture(256, 256, (c) => { c.fillStyle = '#7a5530'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#4a3018'; c.lineWidth = 6; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, 20 + i * 64); c.lineTo(256, 20 + i * 64); c.stroke(); } c.fillStyle = '#1e140a'; c.font = '900 84px "Caladea","DejaVu Serif",serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('VOC', 128, 112); c.font = 'bold 30px "Caladea","DejaVu Serif",serif'; c.fillText('NUTMEG', 128, 176); });
    const cm = new THREE.MeshStandardMaterial({ map: stencil, roughness: 0.8 }); const cr = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.5), cm); cr.position.set(-1.4, 0.25, 0.1); cr.rotation.y = 0.2; cr.castShadow = cr.receiveShadow = true; g.add(cr); const cr2 = cr.clone(); cr2.scale.set(0.8, 0.8, 0.8); cr2.position.set(-1.35, 0.7, 0.1); cr2.rotation.y = 0.45; g.add(cr2);
    const bar = cyl(0.26, 0.26, 0.62, paint('wood', { base: '#5a3a1e', seed: 31, grime: 0, rough: 0.6, bump: 1 }), -2.1, 0.31, 0.5, 16, g); for (const y of [0.1, 0.52]) tor(0.262, 0.012, mat('#2a2a2e', { rough: 0.5, metal: 0.5 }), -2.1, y, 0.5, g, 16).rotation.x = Math.PI / 2; void bar; }
  // dust motes: a drifting cloud through the candle light (positions are a pure function of t)
  { const n = 260, base = new Float32Array(n * 3), ph = new Float32Array(n * 3), pos = new Float32Array(n * 3), r = rng(77);
    for (let i = 0; i < n; i++) { base.set([(r() - 0.5) * 6.4, 0.5 + r() * 3.3, -3.2 + r() * 6.8], i * 3); ph.set([r() * 6.28, r() * 6.28, r() * 6.28], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.PointsMaterial({ color: '#ffe2ac', size: 0.034, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, map: Island.sparkTex(), fog: false });
    const pts = new THREE.Points(g, pm); pts.layers.set(1); pts.frustumCulled = false; group.add(pts);
    const f = (t: number) => { for (let i = 0; i < n; i++) { pos[i * 3] = base[i * 3] + 0.22 * Math.sin(t * 0.21 + ph[i * 3]) + 0.06 * Math.sin(t * 0.7 + ph[i * 3 + 1]); pos[i * 3 + 1] = base[i * 3 + 1] + 0.12 * Math.sin(t * 0.17 + ph[i * 3 + 1]) + 0.03 * t * 0 + 0.05 * Math.sin(t * 0.9 + ph[i * 3]); pos[i * 3 + 2] = base[i * 3 + 2] + 0.2 * Math.sin(t * 0.19 + ph[i * 3 + 2]); } g.attributes.position.needsUpdate = true; }; f(0); upd.push(f); }
  // moonbeams from the arched window (soft additive shafts) and a cool fill light by the window
  { const bt = toTex(paintBeam(), true, false); const mm = new THREE.MeshBasicMaterial({ map: bt, color: new THREE.Color('#8fa6ff').multiplyScalar(0.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, opacity: 0.12 });
    for (let k = 0; k < 4; k++) { const x0 = -0.5 + k * 0.33, geo = new THREE.BufferGeometry(); const w0 = 0.55, w1 = 0.8; const p = [x0 - w0 / 2, 3.0 - Math.abs(k - 2) * 0.35, BACKZ + 0.1, x0 + w0 / 2, 3.0 - Math.abs(k - 2) * 0.35, BACKZ + 0.1, x0 + 0.6 + w1 / 2, 0.01, -2.3, x0 + 0.6 - w1 / 2, 0.01, -2.3];
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]); const m = new THREE.Mesh(geo, mm); m.layers.set(1); m.frustumCulled = false; group.add(m); }
    const ml = new THREE.PointLight('#9aa8d8', 0.35, 10, 2); ml.position.set(-0.3, 3.2, BACKZ + 2.4); group.add(ml); lights.push({ l: ml, base: 0.35, ph: 99 }); }
  { const fill = new THREE.DirectionalLight('#8aa0e8', 0.55); fill.position.set(-3, 4, 6); fill.target.position.set(0, 0.9, 0); group.add(fill, fill.target); }
  // glints on brass: none needed (the engine's env reflection + the lights do it)
  upd.push((t) => { for (const L of lights) { if (L.ph === 99) continue; L.l.intensity = L.base * flick(t, L.ph, 1.5); } });

  // ------------------------------------------------------------------ islands: timeline resolution
  const homeOf: Record<Which, Slot> = { manhattan: 'dutchHome', run: 'britishHome' };
  type Ev = { k: 'slide'; which: Which; t0: number; dur: number; to: Slot | [number, number]; arc: number; side: number; bounce: number } | { k: 'swap'; t0: number; dur: number; lift: number } | { k: 'shake'; which: Which | 'both'; t0: number; dur: number; amp: number };
  const evs: Ev[] = [];
  const stampEvs: StampEv[] = [];
  const xz = (s: Slot | [number, number]): [number, number] => (typeof s === 'string' ? SLOT_XZ[s] : s);
  const slotNear = (p: [number, number]): Slot | null => { let best: Slot | null = null, bd = 0.04; for (const k of Object.keys(SLOT_XZ) as Slot[]) { const d = Math.hypot(SLOT_XZ[k][0] - p[0], SLOT_XZ[k][1] - p[1]); if (d < bd) { bd = d; best = k; } } return best; };
  /** island state at t: x, z, hop (height above the table), lean (tilt about z), yaw, plus the slot name when resting */
  function resolve(t: number) {
    const cur: Record<Which, [number, number]> = { manhattan: [...SLOT_XZ[homeOf.manhattan]], run: [...SLOT_XZ[homeOf.run]] };
    const out: Record<Which, { x: number; z: number; y: number; lean: number; yaw: number; moving: boolean; land: number }> = { manhattan: { x: 0, z: 0, y: 0, lean: 0, yaw: 0, moving: false, land: -1 }, run: { x: 0, z: 0, y: 0, lean: 0, yaw: 0, moving: false, land: -1 } };
    const extra: Record<Which, { dx: number; dy: number; rot: number }> = { manhattan: { dx: 0, dy: 0, rot: 0 }, run: { dx: 0, dy: 0, rot: 0 } };
    const sorted = [...evs].sort((a, b) => a.t0 - b.t0);
    const settle = (w: Which, tEnd: number, bounce: number) => { const tau = t - tEnd; if (tau >= 0 && tau < 0.6) { out[w].y += bounce * Math.exp(-7 * tau) * Math.abs(Math.sin(2 * Math.PI * 1.7 * tau)); out[w].lean += 0.05 * Math.exp(-8 * tau) * Math.sin(2 * Math.PI * 3 * tau); out[w].land = tau; } };
    for (const e of sorted) {
      if (e.k === 'slide') {
        const from = cur[e.which], to = xz(e.to), tEnd = e.t0 + e.dur;
        if (t >= tEnd) { cur[e.which] = [to[0], to[1]]; settle(e.which, tEnd, e.bounce); }
        else if (t >= e.t0) {
          const u = (t - e.t0) / e.dur, s = easeInOutSine(u) * 0.55 + easeInOutCubic(u) * 0.45;
          const o = out[e.which]; o.moving = true; o.x = lerp(from[0], to[0], s); o.z = lerp(from[1], to[1], s) + e.side * Math.sin(Math.PI * s); o.y = e.arc * Math.sin(Math.PI * Math.min(1, s)) ** 1.5; const dir = Math.sign(to[0] - from[0]) || 1; o.lean = -dir * 0.09 * Math.sin(Math.PI * s) * (1 - 0.3 * s); o.yaw = 0.16 * Math.sin(2 * Math.PI * s) * dir; cur[e.which] = [o.x, o.z];
        }
      } else if (e.k === 'swap') {
        const a = cur.manhattan, b = cur.run, tEnd = e.t0 + e.dur;
        if (t >= tEnd) { cur.manhattan = [b[0], b[1]]; cur.run = [a[0], a[1]]; settle('manhattan', tEnd, 0.016); settle('run', tEnd + 0.07, 0.016); }
        else if (t >= e.t0) {
          const u = (t - e.t0) / e.dur, s = easeInOutCubic(u), dirA = Math.sign(b[0] - a[0]) || 1;
          const m = out.manhattan, r = out.run; m.moving = r.moving = true;
          m.x = lerp(a[0], b[0], s); r.x = lerp(b[0], a[0], s); m.z = lerp(a[1], b[1], s) + 0.34 * Math.sin(Math.PI * s); r.z = lerp(b[1], a[1], s) - 0.1 * Math.sin(Math.PI * s);
          m.y = e.lift * 0.6 * Math.sin(Math.PI * s) ** 1.4; r.y = e.lift * 1.35 * Math.sin(Math.PI * s) ** 1.4;
          m.lean = -dirA * 0.1 * Math.sin(Math.PI * s); r.lean = dirA * 0.1 * Math.sin(Math.PI * s); m.yaw = 0.5 * Math.sin(Math.PI * s); r.yaw = -0.5 * Math.sin(Math.PI * s);
          cur.manhattan = [m.x, m.z]; cur.run = [r.x, r.z];
        }
      } else if (e.k === 'shake' && t >= e.t0 && t < e.t0 + e.dur) {
        const u = (t - e.t0) / e.dur, env = Math.exp(-3.2 * u) * smoothIn(u), who: Which[] = e.which === 'both' ? ['manhattan', 'run'] : [e.which];
        for (const w of who) { const ph = w === 'run' ? 1.3 : 0; extra[w].dx = e.amp * env * Math.sin(2 * Math.PI * 14 * (t - e.t0) + ph); extra[w].dy = e.amp * 0.6 * env * Math.abs(Math.sin(2 * Math.PI * 9 * (t - e.t0) + ph)); extra[w].rot = 0.08 * env * Math.sin(2 * Math.PI * 11 * (t - e.t0) + ph + 1); }
      }
    }
    for (const w of ['manhattan', 'run'] as Which[]) {
      const o = out[w]; if (!o.moving) { o.x = cur[w][0]; o.z = cur[w][1]; }
      // stamp impact: the whole table jumps a hair
      for (const s of stampEvs) { const tau = t - s.tImpact; if (tau > 0 && tau < 0.6) o.y += 0.006 * Math.exp(-9 * tau) * Math.abs(Math.sin(2 * Math.PI * 3.4 * tau)); }
      o.x += extra[w].dx; o.y += extra[w].dy; o.yaw += extra[w].rot;
      // while the contract page turns, models near the middle tidy themselves back (so a vertical page can never meet a base)
      for (const f of contract.flips) { const k = smoothW(t, f.t0 - 0.35, f.t0 - 0.05) * (1 - smoothW(t, f.t0 + f.dur + 0.05, f.t0 + f.dur + 0.4)); if (k > 0 && Math.abs(o.x) < 0.5) o.z -= 0.12 * k; }
    }
    return out;
  }
  const smoothIn = (u: number) => clamp01(u / 0.06);
  const smoothW = (t: number, a: number, b: number) => { const q = clamp01((t - a) / (b - a)); return q * q * (3 - 2 * q); };
  const tmpPos = (w: Which, t: number) => { const s = resolve(t)[w]; return V(s.x, TABLE_TOP + 0.004 + s.y, s.z); };

  // ------------------------------------------------------------------ the film-facing API
  const stampTarget = (e: StampEv) => { const p = contract.pageToLocal(e.dx, e.dz, 0); const back = e.face === 'back'; void back; p.y = MAP_Y + 0.0125 + 0.0035; return p; };
  const api: Hall = {
    group, focus: V(0, 0.95, 0).add(HALL_OFF), islands, contract, stampProp: stampP, puffs,
    setIslands: (c) => {
      homeOf.manhattan = c.dutchSide === 'manhattan' ? 'dutchHome' : 'britishHome'; homeOf.run = c.dutchSide === 'run' ? 'dutchHome' : 'britishHome';
      const dutchOne: Which = c.dutchSide; const britOne: Which = c.dutchSide === 'run' ? 'manhattan' : 'run';
      if (c.slideT0 !== undefined) { const d = c.slideDur ?? 1.4, st = c.stagger ?? 0; api.slide(dutchOne, c.slideT0, d, 'offerD'); api.slide(britOne, c.slideT0 + st, d, 'offerB'); }
    },
    slide: (which, t0, dur, to, o = {}) => { evs.push({ k: 'slide', which, t0, dur, to, arc: o.arc ?? 0.03, side: o.side ?? 0, bounce: o.bounce ?? 0.012 }); puffs.add(t0 + dur, xz(to)[0], MAP_Y + 0.01, xz(to)[1] + 0.06, 0.55); },
    swap: (t0, dur, o = {}) => { evs.push({ k: 'swap', t0, dur, lift: o.lift ?? 0.2 }); },
    shake: (which, t0, dur, amp = 0.012) => { evs.push({ k: 'shake', which, t0, dur, amp }); },
    puff: (t0, w, s = 1) => { puffs.add(t0, w.x - HALL_OFF.x, w.y - HALL_OFF.y, w.z - HALL_OFF.z, s); },
    flip: (t0, dur = 1.1) => { contract.flip(t0, dur); puffs.add(t0 + dur, 0, MAP_Y + 0.012, 0.3, 0.35); },
    stamp: (t0, o = {}) => { const ev: StampEv = { tImpact: t0, face: o.face ?? 'front', dx: o.dx ?? 0.055, dz: o.dz ?? 0.12, lead: o.lead ?? 1.05, tail: o.tail ?? 1.15 }; stampEvs.push(ev); contract.stamp(ev); stampP.add(ev); const p = stampTarget(ev); puffs.add(t0, p.x, p.y, p.z, 1.0); },
    update: (t, camera) => {
      for (const f of upd) f(t, camera);
      const st = resolve(t);
      for (const w of ['manhattan', 'run'] as Which[]) { const o = st[w], isl = islands[w]; isl.group.position.set(o.x, MAP_Y + o.y, o.z); isl.body.rotation.set(0, o.yaw, o.lean); isl.update(t); }
      contract.update(t);
      const sp = stampP.pose(t, stampTarget);
      stampP.group.position.copy(sp.p); stampP.group.scale.set(1 / Math.sqrt(sp.sy), sp.sy, 1 / Math.sqrt(sp.sy)); stampP.group.rotation.set(sp.tilt, sp.spin, sp.tilt * 0.4);
      // the table jumps a hair at every impact: coins, nutmegs, ink
      let bump = 0; for (const s of stampEvs) { const tau = t - s.tImpact; if (tau > 0 && tau < 0.6) bump += 0.005 * Math.exp(-9 * tau) * Math.abs(Math.sin(2 * Math.PI * 3.4 * tau)); }
      coins.group.position.y = MAP_Y + bump * 0.8; bowl.group.position.y = MAP_Y + bump; ink.group.position.y = MAP_Y + bump * 0.7;
      puffs.update(t, camera);
    },
    islandPos: (w, t) => tmpPos(w, t).add(HALL_OFF),
    islandSlot: (w, t) => { const s = resolve(t)[w]; return s.moving ? null : slotNear([s.x, s.z]); },
    stampPose: (t) => { const sp = stampP.pose(t, stampTarget); return { handle: sp.p.clone().add(V(0, 0.185 * sp.sy, 0)).add(HALL_OFF), base: sp.p.clone().add(HALL_OFF), squash: sp.sy }; },
    contractPose: (t) => { const f = contract.flips; let done = 0, active = false; for (const x of f) { if (t >= x.t0 + x.dur) done++; else if (t >= x.t0) active = true; } return { backUp: done % 2 === 1, flipping: active }; },
    at: (x, y, z) => V(x, y, z).add(HALL_OFF),
    anchors: {}, camPresets: undefined as unknown as HallCams,
  };
  const W3 = (x: number, y: number, z: number) => V(x, y, z).add(HALL_OFF);
  api.anchors = {
    dutch: W3(-0.85, 0, -1.3), british: W3(0.85, 0, -1.3), traveler: W3(0, 0, -1.3), travelerPop: W3(0, 0, -1.3), tableTop: W3(0, TABLE_TOP, 0), window: W3(0, 2.4, BACKZ), floor: W3(0, 0, 0),
    stampDish: STAMP_REST.clone().add(HALL_OFF), contract: contract.origin.clone().add(HALL_OFF), inkwell: W3(0.66, MAP_Y, 0.52), coins: W3(-0.72, MAP_Y, 0.5), nutmegs: W3(1.0, MAP_Y, 0.5), candelabraL: W3(-1.3, TABLE_TOP, -0.58), candelabraR: W3(1.3, TABLE_TOP, -0.58),
    ...Object.fromEntries((Object.keys(SLOT_XZ) as Slot[]).map((k) => [`slot.${k}`, W3(SLOT_XZ[k][0], MAP_Y, SLOT_XZ[k][1])])),
  };

  // ------------------------------------------------------------------ camera presets (world coords). All are `makeRig` takes: speed-profile classes, optional whips
  const A = (x: number, y: number, z: number): N3 => [x + HALL_OFF.x, y + HALL_OFF.y, z + HALL_OFF.z];
  const pp = (aim: P['aim'], off: N3, fov: number, roll = 0): P => ({ aim, d: Math.hypot(off[0], off[2]), az: (Math.atan2(off[0], off[2]) * 180) / Math.PI, dy: off[1], fov, roll });
  const rig = (segs: Seg[], t0: number, t1: number, o: { whipIn?: number; whipOut?: number; aperture?: number } = {}) => makeRig(segs, t0, t1, { aperture: 0.1, whipIn: o.whipIn, whipOut: o.whipOut, clampY: 0.25 });
  type CO = { whipIn?: number; whipOut?: number };
  const mid = (t0: number, t1: number, f = 0.65) => t0 + (t1 - t0) * f;
  api.camPresets = {
    widePush: (t0, t1, o: CO = {}) => rig([{ t0, t1, cls: 'decay', a: pp(A(0, 1.15, -0.9), [1.4, 1.1, 7.0], 62, 1.2), b: pp(A(0, 1.1, -0.8), [0.45, 0.75, 5.2], 58, 0) }], t0, t1, o),
    tableSlide: (t0, t1, o: CO & { follow?: Which | 'mid'; from?: 'left' | 'right' | 'front' } = {}) => {
      const f = o.follow ?? 'mid';
      const aim = (t: number): N3 => { const a = tmpPos('manhattan', t), b = tmpPos('run', t), p = f === 'mid' ? a.clone().lerp(b, 0.5) : f === 'manhattan' ? a : b; return A(p.x, p.y + 0.14, p.z); };
      const side = o.from === 'right' ? 1 : o.from === 'left' ? -1 : 0, e1: N3 = [0.95 * side - 0.4 * (side === 0 ? 1 : 0), 0.5, 1.45], e2: N3 = [0.55 * side + 0.12 * (side === 0 ? 1 : 0), 0.36, 1.12];
      return rig([{ t0, t1: mid(t0, t1, 0.55), cls: 'ramp', a: pp(aim, e1, 52, 1.4), b: pp(aim, [(e1[0] + e2[0]) / 2, 0.42, 1.28], 50, 0) }, { t0: mid(t0, t1, 0.55), t1, cls: 'drift', a: pp(aim, [(e1[0] + e2[0]) / 2, 0.42, 1.28], 50, 0), b: pp(aim, e2, 47, -0.8) }], t0, t1, o);
    },
    stampClose: (t0, t1, o: CO & { index?: number } = {}) => { const e = stampEvs[o.index ?? stampEvs.length - 1]; const p = e ? stampTarget(e) : contract.origin.clone(); const aim: N3 = A(p.x, p.y + 0.07, p.z); return rig([{ t0, t1, cls: 'decay', a: pp(aim, [0.62, 0.5, 0.95], 46, 1.5), b: pp(aim, [0.36, 0.3, 0.6], 40, -0.6) }], t0, t1, o); },
    reverse: (t0, t1, o: CO = {}) => rig([{ t0, t1, cls: 'drift', a: pp(A(0.1, 1.0, 0.1), [-1.7, 0.8, -3.1], 64, 0), b: pp(A(0.0, 0.98, 0.1), [-0.6, 0.62, -2.3], 58, -1) }], t0, t1, o),
    flipClose: (t0, t1, o: CO = {}) => { const aim: N3 = A(contract.origin.x, contract.origin.y + 0.05, contract.origin.z); return rig([{ t0, t1, cls: 'decay', a: pp(aim, [-0.6, 0.7, 1.15], 50, -1.2), b: pp(aim, [-0.3, 0.5, 0.8], 44, 0.5) }], t0, t1, o); },
    islandsClose: (t0, t1, o: CO = {}) => rig([{ t0, t1, cls: 'ramp', a: pp(A(0, 1.0, -0.26), [0.0, 0.5, 1.9], 54, 0), b: pp(A(0, 0.98, -0.26), [0.1, 0.36, 1.2], 46, 0.6) }], t0, t1, o),
    islandClose: (t0, t1, o: CO & { which: Which }) => { const aim = (t: number): N3 => { const p = tmpPos(o.which, t); return A(p.x, p.y + 0.12, p.z); }; return rig([{ t0, t1, cls: 'decay', a: pp(aim, [0.5, 0.5, 0.62], 46, 1.2), b: pp(aim, [0.22, 0.34, 0.5], 40, -0.5) }], t0, t1, o); },
    propsClose: (t0, t1, o: CO = {}) => rig([{ t0, t1, cls: 'drift', a: pp(A(-0.5, MAP_Y + 0.05, 0.5), [-0.4, 0.5, 1.0], 48, 0.6), b: pp(A(0.9, MAP_Y + 0.06, 0.5), [0.4, 0.45, 0.9], 48, -0.6) }], t0, t1, o),
    mapTop: (t0, t1, o: CO = {}) => rig([{ t0, t1, cls: 'drift', a: pp(A(-0.4, MAP_Y, 0.1), [0.2, 1.5, 1.1], 60, 0), b: pp(A(0.4, MAP_Y, 0.1), [-0.2, 1.45, 1.0], 58, 0) }], t0, t1, o),
    popIn: (t0, t1, o: CO = {}) => rig([{ t0, t1, cls: 'decay', a: pp(A(0, 1.3, -1.3), [0.5, 0.45, 3.4], 58, 1.2), b: pp(A(0, 1.2, -1.3), [0.15, 0.25, 2.4], 50, 0) }], t0, t1, o),
  };
  void easeOutCubic; void sph; void PAGE_L; void PAGE_W;
  return api;
}
export type { CamState };
