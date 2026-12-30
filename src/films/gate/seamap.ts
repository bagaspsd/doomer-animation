// THE SEA MAP (Gate episode, scene 2 "the sailor sails west and is lost" and the last reveal). A grounded cel-shaded 3D set on the Core look, built like
// ww1/maptable.ts and run/hall.ts: a big oak CAPTAIN'S TABLE in a sunlit ship's chart room, carrying a physical sea map made of layers:
//   parchment sheet (curled corners, brass tacks)  ->  a wavy blue sea board (painted wave marks, roses, serpents; NO place names)
//   -> the OLD LAND in the east (fields, cottages, pier, a tiny generic stone gate tower)  ->  the giant hidden CONTINENT in the far west
//   (relief, ~550 trees, river + waterfall, beach cove, parrots) that stays under thick layered FOG until the ship reaches it.
// Props: a wooden CARAVEL (3 masts, patched sails with generic red stripes, lantern, wake foam) with a closed-form voyage (sail west into the fog, drift
// lost in circles, BUMP into the continent with a comic poof), a 3D BRASS COMPASS that spins wildly while lost, a sea serpent, sextant, quill + inkwell,
// candles, rolled charts, spyglass. A carved wooden PLAQUE can pop out of the sand beside the continent (built, but never rendered before its time).
//
// ============================== API (same pattern as ww1/maptable.ts) ==============================
//   const sea = buildSeaMap();  scene.add(sea.group);  core.collect(scene);        // once; the group sits at SEA_OFF (far from every other set)
//   const v = sea.ship(t0, t1, { lostAt?, bumpAt?, loops? })   // ship leaves the pier at t0, is lost from lostAt (default t0 + .36 D), BUMPS at bumpAt (default t0 + .78 D)
//        v.bumpAt / v.lostAt / v.pos(t) (world, offset included) / v.heading(t) ; before t0 the ship is moored, after bumpAt it sits on the sand
//   sea.compass(t) -> { angle, spinning }                         // the brass compass needle (also driven by update)
//   sea.plaque(t0)                                                 // carved wooden plaque pops out of the beach sand at t0 (only used in the final scene)
//   sea.reveal(t0)                                                 // optional: part the fog at t0 without a ship (default: at the bump; plaque() also clears it)
//   each frame:  sea.update(t, camera);  rig.apply(SEA_MOOD, sea.focus, SEA_SHADOW)
//   camera:      const cs = sea.shots.wideCrane(t0, t1)(t)         // CamState (world coords, offset included)
//   shots: wideCrane, pushFog, trackPan, lostSpin, boomClose, continentReveal, plaqueClose, harbor, room    (each (t0, t1) => (t) => CamState)
//   anchors (world, y = floor unless noted): northSide (sailor behind the table facing +z), southSide, eastSide, westSide, tableCenter, harbor, gate, beach,
//        plaque, compass, lantern, forestCentre
import * as THREE from 'three';
import { box, cyl, mat, sph, tor } from '../titanic/kit';
import { boxUVs, canvasTexture, paint } from '../../engine/paint';
import { clamp01, easeOutCubic, rng } from '../../engine/util';
import { Mood } from '../../engine/kit/interiors';
import { CamState } from '../../engine/kit/camera';
import { makeRig, P, Seg } from '../titanic2/r11_motion';
import { MH, MW, paintParchment, paintSea, sstep, SEA_Y, coastC, TOWER, hE } from './seamap_terrain';
import { Ship, Voyage, VoyageOpts, Wake, waveAt, noInk, makeGlowTex, SHIP_L } from './seamap_ship';
import { Boom, buildCandle, buildContinent, buildEastLand, buildQuill, buildSextant, Compass, Continent, EastLand, Flock, Fog, Plaque, Serpent, shakeChunks } from './seamap_props';

type N3 = [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const SEA_OFF = V(3000, 0, 9000);
export const SEA_SHADOW = 3.4;
const FLOOR = -0.9;
/** sunlit chart room: warm low sun through the big west window, bright sky fill */
export const SEA_MOOD: Mood = {
  name: 'seamap', hemiSky: '#a8cdf5', hemiGround: '#9a7a5c', hemi: 0.8, keyColor: '#fff0d0', key: 1.5, keyDir: V(-0.8, 0.62, 0.32).normalize(),
  fog: '#d6e6f2', fogD: 0.0035, clear: '#bcd8ee', ink: 0.8, bloom: 0.25, bloomThr: 1.3,
  grade: { exposure: 1.06, sat: 1.1, contrast: 1.07, lift: 0.04, liftTint: [0.97, 0.9, 1.1] }, tint: [1.02, 0.99, 0.95],
};
const R = rng(1453);

function pbox(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, shadow = true) {
  const g = new THREE.BoxGeometry(w, h, d); boxUVs(g, w, h, d, R);
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o;
}
const lathe = (pts: [number, number][], m: THREE.Material, seg = 24) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m); o.castShadow = o.receiveShadow = true; return o; };
const pp = (aim: P['aim'], off: N3, fov: number, roll = 0): P => ({ aim, d: Math.hypot(off[0], off[2]), az: (Math.atan2(off[0], off[2]) * 180) / Math.PI, dy: off[1], fov, roll });

export interface SeaShots {
  wideCrane(t0: number, t1: number): (t: number) => CamState;
  pushFog(t0: number, t1: number): (t: number) => CamState;
  trackPan(t0: number, t1: number): (t: number) => CamState;
  lostSpin(t0: number, t1: number): (t: number) => CamState;
  boomClose(t0: number, t1: number): (t: number) => CamState;
  continentReveal(t0: number, t1: number): (t: number) => CamState;
  plaqueClose(t0: number, t1: number): (t: number) => CamState;
  harbor(t0: number, t1: number): (t: number) => CamState;
  room(t0: number, t1: number): (t: number) => CamState;
  mapTop(t0: number, t1: number): (t: number) => CamState;
  towerClose(t0: number, t1: number): (t: number) => CamState;
  waterfall(t0: number, t1: number): (t: number) => CamState;
  compassClose(t0: number, t1: number): (t: number) => CamState;
  shipClose(t0: number, t1: number): (t: number) => CamState;
}
export interface ShipHandle { bumpAt: number; lostAt: number; t0: number; pos(t: number): THREE.Vector3; heading(t: number): number; voyage: Voyage }
export interface SeaMap {
  group: THREE.Group; focus: THREE.Vector3; anchors: Record<string, THREE.Vector3>; shots: SeaShots;
  ship(t0: number, t1: number, o?: VoyageOpts): ShipHandle;
  compass(t: number): { angle: number; spinning: boolean };
  plaque(t0: number | null): void;
  reveal(t0: number | null): void;
  update(t: number, camera?: THREE.Camera): void;
  /** 1 while the fog bank is intact, 0 once it has parted */
  fogCover(t: number): number;
  /** per-view post overrides: the screen-space AO and rim light would paint the hidden continent / ship through the fog, so they fade out while it is intact (pass as view({ post: { ...sea.post(t) } })) */
  post(t: number): { ao: { strength: number }; rim: { strength: number } };
  /** table-local -> world */
  at(x: number, z: number, y?: number): THREE.Vector3;
  /** register these in core.veils (core.veils.push(...sea.veils)) so the ink pass draws nothing through the fog / smoke */
  veils: THREE.Object3D[];
  parts: { ship: Ship; fog: Fog; continent: Continent; east: EastLand; compass: Compass; plaque: Plaque; flock: Flock; boom: Boom };
}

// ------------------------------------------------------------------------------------------------ the room
function skyTex() {
  return canvasTexture(512, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#3a8ae0'); g.addColorStop(0.55, '#9ad0f4'); g.addColorStop(0.6, '#d8f0fa'); g.addColorStop(0.605, '#2a7ac8'); g.addColorStop(1, '#1a5aa8'); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    c.fillStyle = '#fffbe0'; c.beginPath(); c.arc(400, 120, 34, 0, 7); c.fill(); const rg = c.createRadialGradient(400, 120, 20, 400, 120, 130); rg.addColorStop(0, 'rgba(255,250,200,0.7)'); rg.addColorStop(1, 'rgba(255,250,200,0)'); c.fillStyle = rg; c.fillRect(250, 0, 260, 260);
    c.fillStyle = 'rgba(255,255,255,0.95)'; for (const [x, y, s] of [[90, 120, 1], [250, 70, 1.3], [170, 190, 0.8]] as number[][]) { for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + (k - 2) * 26 * s, y + (k % 2) * 6, 34 * s, 20 * s, 0, 0, 7); c.fill(); } }
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 3; for (let k = 0; k < 40; k++) { const x = (k * 97) % 512, y = 320 + ((k * 53) % 180); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 10, y - 5, x + 22, y); c.stroke(); }
    c.fillStyle = '#f4e8d0'; c.beginPath(); c.moveTo(60, 312); c.lineTo(120, 312); c.lineTo(112, 300); c.lineTo(68, 300); c.fill(); c.fillStyle = '#c8392e'; c.beginPath(); c.moveTo(90, 300); c.lineTo(90, 258); c.lineTo(116, 296); c.fill(); c.fillStyle = '#f4e8d0'; c.beginPath(); c.moveTo(87, 300); c.lineTo(87, 262); c.lineTo(66, 298); c.fill();
  });
}
function chartRowTex(k: number) {
  return canvasTexture(1024, 256, (c) => {
    c.fillStyle = '#2a1a10'; c.fillRect(0, 0, 1024, 256);
    const cols = ['#7a2a2a', '#2b4a6a', '#3a5a3a', '#8a6a32', '#5a3a55', '#a0782e'];
    let x = 6; let i = k * 31;
    while (x < 1018) { const r1 = Math.abs(Math.sin(i * 12.9) * 43758.5) % 1, r2 = Math.abs(Math.sin(i * 4.1) * 9731.3) % 1; i++; const w = 18 + r1 * 30, h = 120 + r2 * 110;
      if (r1 > 0.82) { // a bottle (green glass) or a rolled chart
        c.fillStyle = r2 > 0.5 ? '#4aa86a' : '#e8dcb8'; c.beginPath(); c.roundRect(x, 256 - h * 0.7, w, h * 0.7, 8); c.fill(); c.fillStyle = r2 > 0.5 ? '#2a6a42' : '#c04a38'; c.fillRect(x + 2, 256 - h * 0.7, w - 4, 8);
      } else { c.fillStyle = cols[Math.floor(r1 * 97) % cols.length]; c.fillRect(x, 256 - h, w, h); c.fillStyle = '#e0b24a'; c.fillRect(x + 2, 256 - h + 12, w - 4, 5); c.fillRect(x + 2, 256 - h + 24, w - 4, 3); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x + w - 4, 256 - h, 4, h); }
      x += w + 2; }
  });
}
function rugTex() {
  return canvasTexture(1024, 1024, (c) => {
    c.fillStyle = '#e8d4a0'; c.fillRect(0, 0, 1024, 1024);
    for (let k = 0; k < 9; k++) { c.fillStyle = k % 2 ? '#b8644a' : '#2a7a78'; c.beginPath(); c.arc(512, 512, 500 - k * 52, 0, 7); c.fill(); c.fillStyle = k % 2 ? '#2a7a78' : '#e8d4a0'; c.beginPath(); c.arc(512, 512, 500 - k * 52 - 26, 0, 7); c.fill(); }
    for (let i = 0; i < 12000; i++) { c.fillStyle = `rgba(80,50,20,${0.03 + 0.04 * ((i * 7.31) % 1)})`; c.fillRect((i * 91.7) % 1024, (i * 53.3) % 1024, 3, 3); }
  });
}

export function buildSeaMap(): SeaMap {
  const group = new THREE.Group(); group.position.copy(SEA_OFF);
  const oak = paint('wood', { base: '#6a3e20', seed: 13, grime: 0, rough: 0.55, bump: 1.0 });
  const oakD = paint('wood', { base: '#4a2a14', seed: 15, grime: 0, rough: 0.6, bump: 1.0 });
  const plank = paint('wood', { base: '#8a5a32', seed: 21, grime: 0, rough: 0.7, bump: 0.8 });
  const brass = new THREE.MeshStandardMaterial({ color: '#e0b24a', metalness: 0.65, roughness: 0.3, emissive: '#3a2605', emissiveIntensity: 0.35 });
  const brassFlat = mat('#e0b24a', { rough: 0.35, metal: 0.5 });
  const leather = new THREE.MeshStandardMaterial({ color: '#8a2a2c', roughness: 0.7 });
  const rope = mat('#d8c090', { rough: 0.95, flat: false });

  // ---------------- the map: parchment (curled corners), the sea board (waves), the two lands, fog
  const PW = MW + 0.24, PH = MH + 0.24;
  const pg = new THREE.PlaneGeometry(PW, PH, 60, 34); pg.rotateX(-Math.PI / 2);
  { const p = pg.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), cx = Math.max(0, Math.abs(x) - PW / 2 + 0.18) / 0.18, cz = Math.max(0, Math.abs(z) - PH / 2 + 0.18) / 0.18; p.setY(i, -0.001 + 0.03 * Math.pow(Math.min(cx, cz) * Math.min(1, Math.max(cx, cz) + 0.0), 2.0) * (cx > 0 && cz > 0 ? 1 : 0.0) + 0.004 * Math.sin(x * 3 + z * 2) * 0.0); } p.needsUpdate = true; pg.computeVertexNormals(); }
  const parch = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: paintParchment(), roughness: 0.9, side: THREE.DoubleSide })); parch.receiveShadow = true; parch.castShadow = false; group.add(parch);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * (PW / 2 - 0.045), z = sz * (PH / 2 - 0.045); cyl(0.012, 0.013, 0.006, brass, x, 0.003, z, 12, group); sph(0.014, brass, x, 0.006, z, group, 12, 6).scale.y = 0.55; }
  // sea: animated vertex heights, painted top
  const SX = 160, SZ = 80, sg = new THREE.PlaneGeometry(MW, MH, SX, SZ); sg.rotateX(-Math.PI / 2);
  const seaMat = new THREE.MeshStandardMaterial({ map: paintSea(), roughness: 0.38, metalness: 0.0, emissive: '#2a6ab0', emissiveIntensity: 0.12 });
  const sea = new THREE.Mesh(sg, seaMat); sea.receiveShadow = true; sea.castShadow = false; group.add(sea);
  const seaBase = new Float32Array(sg.attributes.position.array);
  const east = buildEastLand(); group.add(east.group);
  const cont = buildContinent(); group.add(cont.group);
  const fog = new Fog(); group.add(fog.group);
  const serpent = new Serpent(0.74, 0.76, -0.5, 1.1); group.add(serpent.group);
  const serpent2 = new Serpent(-0.55, -0.75, 0.6, 0.9); group.add(serpent2.group);
  // the ship, its wake, the poof, the birds
  const ship = new Ship(); group.add(ship.root);
  let voy: Voyage | null = null;
  const wake = new Wake(() => voy); group.add(wake.mesh);
  const boom = new Boom(); group.add(boom.group);
  const flock = new Flock(); group.add(flock.group);
  const plaqueYaw = Math.PI / 4;
  const plaque = new Plaque(cont.plaquePos.clone(), plaqueYaw); group.add(plaque.group);
  // mooring pose before t0: the Voyage clamps to s = 0, so a dummy voyage keeps the ship at the pier until ship() is called
  const idle = new Voyage(0, 10, {}); voy = null;

  // ---------------- the table
  const LEDGE = 0.28, RIM = 0.09, LY = 0.014, RIMY = 0.05;
  const iw = PW, ih = PH, bw = iw + 2 * LEDGE, bh = ih + 2 * LEDGE, ow = bw + 2 * RIM, oh = bh + 2 * RIM;
  pbox(bw, LY, LEDGE, leather, 0, LY / 2 - 0.002, -ih / 2 - LEDGE / 2, group); pbox(bw, LY, LEDGE, leather, 0, LY / 2 - 0.002, ih / 2 + LEDGE / 2, group);
  pbox(LEDGE, LY, ih, leather, -iw / 2 - LEDGE / 2, LY / 2 - 0.002, 0, group); pbox(LEDGE, LY, ih, leather, iw / 2 + LEDGE / 2, LY / 2 - 0.002, 0, group);
  pbox(iw, 0.006, ih, oakD, 0, -0.004, 0, group, false); // under the parchment (so the sheet floats over wood, never a hole)
  pbox(ow, RIMY, RIM, oak, 0, RIMY / 2 - 0.002, -bh / 2 - RIM / 2, group); pbox(ow, RIMY, RIM, oak, 0, RIMY / 2 - 0.002, bh / 2 + RIM / 2, group);
  pbox(RIM, RIMY, bh, oak, -bw / 2 - RIM / 2, RIMY / 2 - 0.002, 0, group); pbox(RIM, RIMY, bh, oak, bw / 2 + RIM / 2, RIMY / 2 - 0.002, 0, group);
  // a twisted rope trim along the inside of the rim, brass corner plates with studs
  const ropeRun = (x0: number, z0: number, x1: number, z1: number) => { const l = Math.hypot(x1 - x0, z1 - z0), o = cyl(0.0065, 0.0065, l, rope, (x0 + x1) / 2, RIMY + 0.002, (z0 + z1) / 2, 8, group); o.rotation.z = Math.PI / 2; o.rotation.y = -Math.atan2(z1 - z0, x1 - x0); o.castShadow = false; };
  ropeRun(-bw / 2, -bh / 2, bw / 2, -bh / 2); ropeRun(-bw / 2, bh / 2, bw / 2, bh / 2); ropeRun(-bw / 2, -bh / 2, -bw / 2, bh / 2); ropeRun(bw / 2, -bh / 2, bw / 2, bh / 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const cx = sx * (ow / 2 - 0.07), cz = sz * (oh / 2 - 0.07); pbox(0.14, 0.004, 0.14, brass, cx, RIMY + 0.001, cz, group, false); for (const [dx, dz] of [[-0.04, -0.04], [0.04, -0.04], [-0.04, 0.04], [0.04, 0.04]]) cyl(0.008, 0.008, 0.006, brassFlat, cx + dx, RIMY + 0.004, cz + dz, 10, group); }
  const AP = 0.3, apY = -AP / 2 - 0.003;
  pbox(ow - 0.2, AP, 0.06, oakD, 0, apY, -oh / 2 + 0.12, group); pbox(ow - 0.2, AP, 0.06, oakD, 0, apY, oh / 2 - 0.12, group); pbox(0.06, AP, oh - 0.2, oakD, -ow / 2 + 0.12, apY, 0, group); pbox(0.06, AP, oh - 0.2, oakD, ow / 2 - 0.12, apY, 0, group);
  pbox(ow - 0.2, 0.04, oh - 0.2, oakD, 0, -0.026, 0, group, false);
  for (const sz of [-1, 1]) for (let k = -2; k <= 2; k++) { const dx = k * (ow - 0.7) / 4.4, zf = sz * (oh / 2 - 0.12 + 0.04); pbox(0.7, AP - 0.06, 0.02, oak, dx, apY, zf, group); pbox(0.62, AP - 0.11, 0.008, oakD, dx, apY, zf + sz * 0.011, group); pbox(0.14, 0.016, 0.016, brass, dx, apY, zf + sz * 0.02, group); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * (ow / 2 - 0.12), lz = sz * (oh / 2 - 0.12);
    pbox(0.18, 0.4, 0.18, oak, lx, -0.2, lz, group);
    const leg = lathe([[0.075, 0], [0.07, 0.06], [0.09, 0.11], [0.065, 0.19], [0.06, 0.34], [0.07, 0.42], [0.1, 0.5], [0.078, 0.62], [0.08, 0.68]], oak, 20); leg.position.set(lx, FLOOR + 0.04, lz); group.add(leg);
    cyl(0.07, 0.08, 0.05, brass, lx, FLOOR + 0.025, lz, 20, group); cyl(0.088, 0.088, 0.014, brass, lx, FLOOR + 0.35, lz, 20, group);
  }
  pbox(0.08, 0.08, oh - 0.6, oakD, -ow / 2 + 0.3, FLOOR + 0.24, 0, group); pbox(0.08, 0.08, oh - 0.6, oakD, ow / 2 - 0.3, FLOOR + 0.24, 0, group); pbox(ow - 0.6, 0.08, 0.08, oakD, 0, FLOOR + 0.24, 0, group);

  // ---------------- on the table: compass, sextant, quill + ink, candles, charts, spyglass, hourglass
  const desk = new THREE.Group(); group.add(desk);
  const south = ih / 2 + LEDGE / 2, north = -south;
  const compass = new Compass(0.1); compass.group.position.set(1.15, LY, south); compass.group.rotation.y = -0.15; desk.add(compass.group);
  buildSextant(desk, 0.1, LY, south + 0.0, 0.3);
  buildQuill(desk, -1.0, LY, south);
  { const sh = box(0.2, 0.002, 0.26, mat('#efe6cc', { rough: 0.9 }), -0.62, LY + 0.001, south, desk); sh.rotation.y = 0.3; const sh2 = box(0.2, 0.002, 0.26, mat('#e7dcc0', { rough: 0.9 }), -0.6, LY + 0.0032, south + 0.01, desk); sh2.rotation.y = 0.1; }
  const candles = [buildCandle(-0.45, LY, north, desk), buildCandle(1.05, LY, north, desk)];
  { for (let k = 0; k < 3; k++) { const rm = cyl(0.03, 0.03, 0.55, mat(k === 1 ? '#e0d2a8' : '#eee2c0', { rough: 0.9, flat: false }), -1.25 + k * 0.01, LY + 0.03 + (k === 2 ? 0.05 : 0), north - 0.0 + k * 0.065 - 0.06, 14, desk); rm.rotation.z = Math.PI / 2; rm.rotation.y = 0.05 * k; cyl(0.031, 0.031, 0.01, mat('#a8332f', { rough: 0.6 }), -1.05 + k * 0.01, LY + 0.03 + (k === 2 ? 0.05 : 0), north + k * 0.065 - 0.06, 14, desk).rotation.z = Math.PI / 2; } }
  { // spyglass: three brass tubes with a leather wrap
    const sp = new THREE.Group(); sp.position.set(0.3, LY + 0.032, north); sp.rotation.y = 0.25; desk.add(sp);
    const lea = mat('#6a3a20', { rough: 0.7 }); for (const [r, l, x] of [[0.03, 0.26, -0.15], [0.024, 0.2, 0.04], [0.018, 0.16, 0.19]] as number[][]) { const t = cyl(r, r, l, r > 0.025 ? lea : brass, x, 0, 0, 16, sp); t.rotation.z = Math.PI / 2; }
    const lens = cyl(0.036, 0.036, 0.012, brass, -0.285, 0, 0, 16, sp); lens.rotation.z = Math.PI / 2; const gl = cyl(0.03, 0.03, 0.002, new THREE.MeshStandardMaterial({ color: '#a8e0f0', roughness: 0.05, metalness: 0.4 }), -0.292, 0, 0, 16, sp); gl.rotation.z = Math.PI / 2; }
  { // an hourglass
    const hg = new THREE.Group(); hg.position.set(-1.55, LY, north); desk.add(hg);
    cyl(0.04, 0.04, 0.01, oakD, 0, 0.005, 0, 14, hg); cyl(0.04, 0.04, 0.01, oakD, 0, 0.145, 0, 14, hg);
    const gm = new THREE.MeshStandardMaterial({ color: '#d8f0f8', transparent: true, opacity: 0.35, roughness: 0.05 });
    const glass = lathe([[0.001, 0.01], [0.032, 0.03], [0.034, 0.05], [0.006, 0.075], [0.034, 0.1], [0.032, 0.12], [0.001, 0.14]], gm, 16); noInk(glass); hg.add(glass);
    const sand = lathe([[0.001, 0.012], [0.024, 0.026], [0.03, 0.045], [0.004, 0.072], [0.002, 0.075]], mat('#f0d070', { rough: 1, flat: false }), 14); hg.add(sand);
    for (let k = 0; k < 3; k++) cyl(0.003, 0.003, 0.13, brass, Math.cos(k * 2.09) * 0.036, 0.075, Math.sin(k * 2.09) * 0.036, 6, hg); }
  { // a tankard of grog and a tiny pepper sack (the whole story is about pepper)
    const tk = lathe([[0.001, 0], [0.03, 0], [0.034, 0.008], [0.032, 0.07], [0.03, 0.075], [0.001, 0.07]], mat('#9a9aa8', { rough: 0.35, metal: 0.6, flat: false }), 18); tk.position.set(-1.85, LY, south); desk.add(tk);
    tor(0.02, 0.004, mat('#9a9aa8', { rough: 0.35, metal: 0.6 }), -1.805, LY + 0.04, south, desk, 12);
    const sack = lathe([[0.001, 0], [0.04, 0.0], [0.05, 0.03], [0.04, 0.07], [0.012, 0.1], [0.02, 0.115], [0.01, 0.12]], mat('#d6c49a', { rough: 1, flat: false }), 14); sack.position.set(1.7, LY, north); desk.add(sack); tor(0.014, 0.004, mat('#c8392e'), 1.7, LY + 0.1, north, desk, 10).rotation.x = Math.PI / 2;
    for (let k = 0; k < 6; k++) sph(0.005, mat('#2a2018', { rough: 0.6, flat: false }), 1.77 + (k % 3) * 0.013, LY + 0.004, north + 0.04 + Math.floor(k / 3) * 0.012, desk, 6, 5); }

  // ---------------- the chart room
  const room = new THREE.Group(); group.add(room);
  const HX = 6.2, BZ = -5.0, FZ = 5.4, WH = 3.7;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * HX, FZ - BZ), paint('wood', { base: '#9a6a3a', seed: 31, grime: 0, rough: 0.65 })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, FLOOR, (FZ + BZ) / 2); floor.receiveShadow = true;
  { const uv = floor.geometry.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 12, uv.getY(i) * 10); } room.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(3.3, 64), new THREE.MeshStandardMaterial({ map: rugTex(), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, FLOOR + 0.005, 0.0); rug.scale.set(1.15, 1, 0.82); rug.receiveShadow = true; room.add(rug);
  const wallM = paint('wood', { base: '#a8743e', seed: 41, grime: 0, rough: 0.8, bump: 0.7 });
  const wallV = paint('wood', { base: '#9a6a38', seed: 43, grime: 0, rough: 0.8, bump: 0.7, rotate: true });
  const WY = FLOOR + WH / 2;
  pbox(2 * HX, WH, 0.14, wallM, 0, WY, BZ, room, false); pbox(2 * HX, WH, 0.14, wallM, 0, WY, FZ, room, false);
  pbox(0.14, WH, FZ - BZ, wallV, -HX, WY, (FZ + BZ) / 2, room, false); pbox(0.14, WH, FZ - BZ, wallV, HX, WY, (FZ + BZ) / 2, room, false);
  pbox(2 * HX, 0.12, FZ - BZ, oakD, 0, FLOOR + WH, (FZ + BZ) / 2, room, false);
  for (let k = -4; k <= 4; k++) pbox(0.22, 0.26, FZ - BZ, oak, k * 1.45, FLOOR + WH - 0.13, (FZ + BZ) / 2, room, false); // ceiling beams
  for (let k = 0; k <= 6; k++) { const z = BZ + 0.1 + k * ((FZ - BZ) / 6); pbox(2 * HX, 0.2, 0.18, oakD, 0, FLOOR + WH - 0.1, z, room, false); }
  // ribs (vertical timbers) and a dark skirting
  for (let k = -3; k <= 3; k++) pbox(0.2, WH, 0.1, oak, k * 1.7, WY, BZ + 0.09, room, false);
  for (let k = 0; k <= 5; k++) { pbox(0.1, WH, 0.2, oak, -HX + 0.09, WY, BZ + 0.7 + k * 1.8, room, false); pbox(0.1, WH, 0.2, oak, HX - 0.09, WY, BZ + 0.7 + k * 1.8, room, false); }
  pbox(2 * HX, 0.28, 0.06, oakD, 0, FLOOR + 0.14, BZ + 0.1, room, false);
  // WEST WINDOW: a big multi-pane window onto a sunny sea (emissive painted pane), shutters open, sun streaming in
  { const wx = -HX + 0.1, wz = 0.1, wy = FLOOR + 1.9;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.1), new THREE.MeshBasicMaterial({ map: skyTex(), fog: false })); pane.rotation.y = Math.PI / 2; pane.position.set(wx - 0.01, wy, wz); room.add(pane);
    const fr = mat('#f0e8d4', { rough: 0.6 });
    pbox(0.16, 0.12, 3.6, fr, wx + 0.02, wy + 1.1, wz, room, false); pbox(0.16, 0.12, 3.6, fr, wx + 0.02, wy - 1.1, wz, room, false); pbox(0.16, 2.3, 0.12, fr, wx + 0.02, wy, wz - 1.7, room, false); pbox(0.16, 2.3, 0.12, fr, wx + 0.02, wy, wz + 1.7, room, false);
    for (const k of [-0.55, 0.55]) pbox(0.1, 2.15, 0.06, fr, wx + 0.02, wy, wz + k * 1.6, room, false); pbox(0.1, 0.06, 3.3, fr, wx + 0.02, wy, wz, room, false);
    for (const s of [-1, 1]) { const sh = pbox(0.06, 2.3, 0.8, plank, wx + 0.35, wy, wz + s * 2.15, room, false); sh.rotation.y = s * 0.7; for (let k = 0; k < 6; k++) pbox(0.02, 2.2, 0.01, oakD, wx + 0.33, wy, wz + s * 2.15, room, false).rotation.y = s * 0.7; }
    pbox(0.55, 0.1, 3.8, oak, wx + 0.28, wy - 1.2, wz, room, false); // sill
  }
  // BACK WALL: bookshelves with bottles/charts, a ship's wheel, a hanging pair of cutlass-free decor (lantern sconces)
  { const bcW = 5.6, bcZ = BZ + 0.3; pbox(bcW, 2.4, 0.08, oakD, -1.6, FLOOR + 1.8, BZ + 0.14, room, false);
    for (let k = 0; k < 4; k++) { const y = FLOOR + 1.05 + k * 0.55; pbox(bcW, 0.05, 0.36, oak, -1.6, y, bcZ, room, false); const row = new THREE.Mesh(new THREE.PlaneGeometry(bcW - 0.1, 0.5), new THREE.MeshStandardMaterial({ map: chartRowTex(k), roughness: 0.7 })); row.position.set(-1.6, y + 0.27, bcZ + 0.12); room.add(row); }
    for (let k = 0; k <= 4; k++) pbox(0.05, 2.2, 0.36, oak, -1.6 - bcW / 2 + k * (bcW / 4), FLOOR + 1.8, bcZ, room, false);
    // the ship's wheel
    const wheel = new THREE.Group(); wheel.position.set(3.4, FLOOR + 1.9, BZ + 0.3); room.add(wheel);
    tor(0.55, 0.045, oak, 0, 0, 0, wheel, 28); tor(0.38, 0.02, brass, 0, 0, 0, wheel, 24); cyl(0.1, 0.1, 0.1, brass, 0, 0, 0, 18, wheel).rotation.x = Math.PI / 2;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, sp = cyl(0.02, 0.02, 1.35, oak, 0, 0, 0, 8, wheel); sp.rotation.z = a; sph(0.04, brass, Math.cos(a + Math.PI / 2) * 0.67, Math.sin(a + Math.PI / 2) * 0.67, 0, wheel, 8, 6); }
    // hanging lanterns on the back wall
    for (const x of [-5.0, 0.9]) { const g = new THREE.Group(); g.position.set(x, FLOOR + 2.6, BZ + 0.35); room.add(g); cyl(0.05, 0.07, 0.04, brass, 0, 0, 0, 8, g); cyl(0.045, 0.045, 0.2, mat('#fff0b8', { emissive: '#ffb84a', ei: 0.9 }), 0, -0.12, 0, 8, g); cyl(0.06, 0.05, 0.03, brass, 0, -0.24, 0, 8, g); } }
  // EAST WALL: a round porthole onto the sea, a hammock, barrels and crates in the corner
  { const px = HX - 0.1, pz = 0.0, py = FLOOR + 2.0;
    const pane = new THREE.Mesh(new THREE.CircleGeometry(0.62, 28), new THREE.MeshBasicMaterial({ map: skyTex(), fog: false })); pane.rotation.y = -Math.PI / 2; pane.position.set(px - 0.01, py, pz); room.add(pane);
    const t = tor(0.64, 0.07, brass, px - 0.05, py, pz, room, 28); t.rotation.y = Math.PI / 2; for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; sph(0.025, brass, px - 0.06, py + Math.sin(a) * 0.7, pz + Math.cos(a) * 0.7, room, 8, 6); }
    const ham = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.7, 16, 4), new THREE.MeshStandardMaterial({ color: '#d9c8a0', roughness: 1, side: THREE.DoubleSide })); { const p = ham.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 1.3; p.setZ(i, -0.35 * (1 - u * u) * 1.0 + p.getY(i) * 0.15); } p.needsUpdate = true; ham.geometry.computeVertexNormals(); } ham.rotation.y = -Math.PI / 2; ham.position.set(HX - 0.7, FLOOR + 1.5, 2.6); room.add(ham);
    for (const s of [-1, 1]) tor(0.05, 0.012, brass, HX - 0.2, FLOOR + 2.2, 2.6 + s * 1.3, room, 10);
    const barrel = (x: number, z: number, s = 1) => { const b = lathe([[0.001, 0], [0.26 * s, 0.0], [0.33 * s, 0.1 * s], [0.36 * s, 0.4 * s], [0.33 * s, 0.7 * s], [0.26 * s, 0.8 * s], [0.001, 0.8 * s]], mat('#8a5a30', { rough: 0.8, flat: false }), 18); b.position.set(x, FLOOR, z); room.add(b); for (const y of [0.15, 0.4, 0.65]) { const r = tor(0.34 * s + (y === 0.4 ? 0.02 : 0), 0.015, mat('#3a3a40', { rough: 0.5, metal: 0.5 }), x, FLOOR + y * s, z, room, 18); r.rotation.x = Math.PI / 2; } };
    barrel(HX - 0.6, -3.6); barrel(HX - 1.3, -3.9, 0.9); barrel(HX - 0.7, -2.7, 1.0);
    for (const [x, z, s, ry] of [[HX - 0.8, -4.3, 1, 0.1], [HX - 1.8, -4.4, 0.85, -0.2]] as number[][]) { const b = pbox(0.9 * s, 0.6 * s, 0.6 * s, plank, x, FLOOR + 0.3 * s, z, room); b.rotation.y = ry; pbox(0.92 * s, 0.07, 0.62 * s, brassFlat, x, FLOOR + 0.3 * s + 0.0, z, room).rotation.y = ry; } }
  // a globe, a cannon and a stack of cannonballs, coils of rope, a captain's chair
  { const gl = new THREE.Group(); gl.position.set(-4.7, FLOOR, -3.6); room.add(gl); cyl(0.3, 0.34, 0.06, oak, 0, 0.03, 0, 8, gl); cyl(0.05, 0.06, 0.8, oak, 0, 0.45, 0, 10, gl);
    const gtex = canvasTexture(512, 256, (c) => { c.fillStyle = '#3a82c8'; c.fillRect(0, 0, 512, 256); c.fillStyle = '#7ac060'; const bl = (x: number, y: number, rx: number, ry: number) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0.3, 0, 7); c.fill(); }; bl(120, 90, 50, 36); bl(150, 150, 28, 44); bl(280, 100, 60, 28); bl(320, 150, 30, 40); bl(400, 90, 40, 26); bl(250, 60, 28, 16); c.strokeStyle = 'rgba(30,20,30,0.3)'; for (let x = 0; x < 512; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 256); c.stroke(); } for (let y = 0; y < 256; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); } });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.4, 32, 20), new THREE.MeshStandardMaterial({ map: gtex, roughness: 0.6 })); ball.position.y = 1.3; ball.rotation.z = 0.4; ball.castShadow = true; gl.add(ball); tor(0.43, 0.014, brass, 0, 1.3, 0, gl, 40).rotation.y = Math.PI / 2; }
  { const cn = new THREE.Group(); cn.position.set(-5.0, FLOOR, 1.9); cn.rotation.y = Math.PI / 2 + 0.2; room.add(cn); const iron = mat('#33363f', { rough: 0.45, metal: 0.55, flat: false });
    const bar = cyl(0.14, 0.18, 1.3, iron, 0, 0.42, 0, 16, cn); bar.rotation.z = Math.PI / 2; sph(0.18, iron, -0.65, 0.42, 0, cn, 14, 10); tor(0.14, 0.03, iron, 0.64, 0.42, 0, cn, 14).rotation.y = Math.PI / 2;
    for (const s of [-1, 1]) { const w = cyl(0.26, 0.26, 0.1, plank, 0.0, 0.26, s * 0.2, 16, cn); w.rotation.x = Math.PI / 2; tor(0.26, 0.02, iron, 0, 0.26, s * 0.2, cn, 18); }
    pbox(1.0, 0.18, 0.46, plank, 0, 0.34, 0, cn);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3 - r; k++) sph(0.1, iron, -2.0 - 0.0 + 0, 0, 0, cn, 2, 2).visible = false;
  }
  { const pile = new THREE.Group(); pile.position.set(-4.3, FLOOR, 3.7); room.add(pile); const iron = mat('#33363f', { rough: 0.45, metal: 0.55, flat: false }); for (let r = 0; r < 3; r++) for (let k = 0; k < 3 - r; k++) for (let j = 0; j < 3 - r; j++) sph(0.1, iron, (k - (2 - r) / 2) * 0.21, 0.1 + r * 0.17, (j - (2 - r) / 2) * 0.21, pile, 12, 8);
    const coil = new THREE.Group(); coil.position.set(-3.5, FLOOR, 3.9); room.add(coil); for (let k = 0; k < 4; k++) tor(0.2 - k * 0.012, 0.035, rope, 0, 0.04 + k * 0.06, 0, coil, 18).rotation.x = Math.PI / 2; }
  { const ch = new THREE.Group(); ch.position.set(-1.0, FLOOR, -3.6); ch.rotation.y = 0.2; room.add(ch); const lea = mat('#7a2a2a', { rough: 0.55 });
    pbox(0.7, 0.14, 0.64, lea, 0, 0.5, 0, ch); pbox(0.7, 0.9, 0.1, lea, 0, 0.98, -0.3, ch); pbox(0.76, 1.0, 0.06, oak, 0, 0.96, -0.36, ch); for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.04, 0.035, 0.5, oak, sx * 0.3, 0.25, sz * 0.27, 8, ch); for (const s of [-1, 1]) { pbox(0.06, 0.06, 0.56, oak, s * 0.37, 0.8, 0.0, ch); cyl(0.03, 0.03, 0.3, oak, s * 0.37, 0.65, 0.2, 8, ch); } }
  // the hanging lantern over the map: brass frame, glowing glass, a warm light, swaying a little
  const lant = new THREE.Group(); lant.position.set(-0.7, 1.45, -1.5); group.add(lant);
  { cyl(0.012, 0.012, 1.25, brass, 0, 0.8, 0, 6, lant); tor(0.04, 0.008, brass, 0, 1.43, 0, lant, 10); cyl(0.0, 0.09, 0.12, brass, 0, 0.19, 0, 10, lant); cyl(0.1, 0.1, 0.03, brass, 0, 0.0, 0, 10, lant);
    cyl(0.085, 0.085, 0.28, mat('#fff2c0', { emissive: '#ffc060', ei: 1.0, rough: 0.2 }), 0, 0.09, 0, 10, lant).castShadow = false; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; cyl(0.007, 0.007, 0.3, brass, Math.cos(a) * 0.088, 0.09, Math.sin(a) * 0.088, 5, lant); }
    cyl(0.1, 0.1, 0.03, brass, 0, 0.235, 0, 10, lant); sph(0.03, brass, 0, 0.29, 0, lant, 8, 6);
    const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTex(), color: new THREE.Color('#ffc070').multiplyScalar(0.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); g.scale.setScalar(0.9); g.layers.set(1); g.position.y = 0.1; lant.add(g); }
  const lampLight = new THREE.PointLight('#ffd090', 0.9, 6, 1.8); lampLight.position.set(-0.7, 1.5, -1.5); group.add(lampLight);
  const candleLight = new THREE.PointLight('#ffa850', 0.05, 1.5, 2); candleLight.position.copy(candles[0].pos); group.add(candleLight);

  // ---------------- API, anchors, cameras
  const at = (x: number, z: number, y = 0) => V(x, y, z).add(SEA_OFF);
  const A = (x: number, y: number, z: number): N3 => [x + SEA_OFF.x, y + SEA_OFF.y, z + SEA_OFF.z];
  const rig = (segs: Seg[], t0: number, t1: number, o: { focus?: number; aperture?: number } = {}) => makeRig(segs, t0, t1, { aperture: 0.12, ...o });
  const shipAt = (t: number, lag = 0): N3 => { const v = voy ?? idle; const s = v.state(t - lag); return A(s.x, 0.07, s.z); };
  const mixA = (a: N3, b: N3, k: number): N3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const shots: SeaShots = {
    wideCrane: (t0, t1) => {
      const m = t0 + (t1 - t0) * 0.7;
      return rig([
        { t0, t1: m, cls: 'ramp', a: pp(A(0.55, 0.02, 0.1), [1.7, 0.38, 1.35], 66, 1.4), b: pp(A(-0.05, 0.02, 0.0), [1.45, 1.55, 1.2], 60, 0) },
        { t0: m, t1, cls: 'drift', a: pp(A(-0.05, 0.02, 0.0), [1.45, 1.55, 1.2], 60, 0), b: pp(A(-0.1, 0.02, 0.0), [1.3, 1.85, 1.15], 58, -0.7) },
      ], t0, t1);
    },
    pushFog: (t0, t1) => {
      const aim = (t: number): N3 => mixA(shipAt(t, 0.12), A(0.2, 0.1, 0.0), 0.4);
      return rig([{ t0, t1, cls: 'decay', a: pp(aim, [1.5, 0.6, 1.0], 60, 1.4), b: pp(aim, [0.95, 0.34, 0.6], 52, -0.6) }], t0, t1);
    },
    trackPan: (t0, t1) => {
      const aim = (t: number): N3 => { const a = shipAt(t, 0.2); return [a[0] - 0.1, a[1], a[2]]; };
      const m = t0 + (t1 - t0) * 0.6;
      return rig([
        { t0, t1: m, cls: 'ramp', a: pp(aim, [0.3, 0.5, 1.15], 58, 1.2), b: pp(aim, [0.1, 0.4, 1.0], 54, 0) },
        { t0: m, t1, cls: 'drift', a: pp(aim, [0.1, 0.4, 1.0], 54, 0), b: pp(aim, [-0.1, 0.44, 0.95], 52, -1) },
      ], t0, t1);
    },
    lostSpin: (t0, t1) => {
      const aim = (t: number): N3 => { const c = voy ? voy.circle : { cx: -0.15, cz: -0.25 }; const s = shipAt(t); return mixA(A(c.cx, 0.08, c.cz), s, 0.4); };
      return rig([{ t0, t1, cls: 'ramp', a: pp(aim, [0.3, 0.95, 1.25], 58, 1.5), b: pp(aim, [-0.8, 0.8, 0.75], 52, -2.0) }], t0, t1);
    },
    boomClose: (t0, t1) => {
      const aim = (t: number): N3 => { const a = shipAt(t, 0.05); return [a[0] - 0.05, 0.14, a[2]]; };
      return rig([{ t0, t1, cls: 'decay', a: pp(aim, [0.7, 0.5, 1.0], 56, 1.6), b: pp(aim, [-0.2, 0.3, 0.62], 48, -0.5) }], t0, t1);
    },
    continentReveal: (t0, t1) => rig([
      { t0, t1, cls: 'ramp', a: pp(A(-1.25, 0.08, 0.0), [1.1, 0.3, 0.75], 58, 1.5), b: pp(A(-1.5, 0.05, 0.0), [1.5, 1.5, 1.3], 66, 0) },
    ], t0, t1),
    plaqueClose: (t0, t1) => {
      const p = cont.plaquePos;
      return rig([{ t0, t1, cls: 'decay', a: pp(A(p.x, 0.22, p.z), [1.5, 0.5, 1.35], 52, 1.2), b: pp(A(p.x, 0.2, p.z), [1.0, 0.25, 0.9], 44, -0.4) }], t0, t1);
    },
    harbor: (t0, t1) => rig([{ t0, t1, cls: 'decay', a: pp(A(0.95, 0.1, 0.3), [1.4, 0.55, 1.3], 58, 1.2), b: pp(A(0.85, 0.09, 0.3), [0.9, 0.35, 0.8], 50, -0.5) }], t0, t1),
    towerClose: (t0, t1) => rig([{ t0, t1, cls: 'drift', a: pp(A(TOWER.x, 0.1, TOWER.z), [-0.6, 0.35, 0.9], 52, 1), b: pp(A(TOWER.x, 0.1, TOWER.z), [-0.45, 0.28, 0.72], 48, -0.5) }], t0, t1),
    waterfall: (t0, t1) => rig([{ t0, t1, cls: 'drift', a: pp(A(-1.55, 0.1, -0.3), [0.95, 0.4, -0.7], 54, 1), b: pp(A(-1.55, 0.1, -0.3), [0.75, 0.3, -0.55], 48, -0.5) }], t0, t1),
    compassClose: (t0, t1) => rig([{ t0, t1, cls: 'drift', a: pp(A(1.15, 0.03, ih / 2 + LEDGE / 2), [0.1, 0.55, 0.55], 50, 1), b: pp(A(1.15, 0.03, ih / 2 + LEDGE / 2), [0.0, 0.5, 0.42], 46, -0.5) }], t0, t1),
    shipClose: (t0, t1) => { const aim = (t: number): N3 => shipAt(t); return rig([{ t0, t1, cls: 'drift', a: pp(aim, [0.55, 0.32, -0.9], 52, 1), b: pp(aim, [0.4, 0.24, -0.7], 48, -0.5) }], t0, t1); },
    mapTop: (t0, t1) => rig([{ t0, t1, cls: 'drift', a: pp(A(0, 0, 0.02), [0.001, 2.65, 0.45], 108, 0), b: pp(A(0, 0, 0.02), [0.001, 2.6, 0.4], 108, 0) }], t0, t1),
    room: (t0, t1) => rig([{ t0, t1, cls: 'drift', a: pp(A(0, 0.3, 0), [-4.0, 1.4, 4.2], 72, 0), b: pp(A(0, 0.3, 0), [1.0, 1.2, 4.6], 72, 0) }], t0, t1),
  };
  const sideZ = ih / 2 + LEDGE + RIM + 0.6;
  const anchors: Record<string, THREE.Vector3> = {
    tableCenter: at(0, 0, 0.02), northSide: at(0, -sideZ).setY(FLOOR), southSide: at(0, sideZ).setY(FLOOR), westSide: at(-(iw / 2 + LEDGE + RIM + 0.6), 0).setY(FLOOR), eastSide: at(iw / 2 + LEDGE + RIM + 0.6, 0).setY(FLOOR),
    harbor: at(0.84, 0.3, SEA_Y), gate: at(TOWER.x, -0.2, hE(TOWER.x, TOWER.z) + 0.2), beach: cont.beach.clone().add(SEA_OFF), plaque: cont.plaquePos.clone().add(SEA_OFF), compass: at(1.15, south, LY), lantern: lant.position.clone().add(SEA_OFF),
    forestCentre: at(-1.5, 0.05, 0.1), floorY: at(0, 0).setY(FLOOR), sailorBehind: at(-0.2, -(ih / 2 + LEDGE + RIM + 0.45)).setY(FLOOR),
  };
  let plaqueT0: number | null = null, revealT0: number | null = null, revealAuto = true;
  const compassState = (t: number) => {
    const v = voy; if (!v) return { angle: 0.35 + 0.025 * Math.sin(t * 1.3), spinning: false };
    const on = v.lostAt - 0.08, tb = v.bumpAt, off = tb + 1.5;
    let a = 0.35 + 0.025 * Math.sin(t * 1.3);
    if (t > on) { const dt = 1 / 120, tEnd = Math.min(t, off); let th = 0; for (let u = on; u < tEnd; u += dt) { const w = 21 * sstep(on, on + 0.4, u) * (1 - sstep(tb, off, u)) * (1 + 0.35 * Math.sin(u * 9)); th += w * dt; } a += th; if (t > tb) a += 0.9 * Math.exp(-3 * (t - tb)) * Math.sin(16 * (t - tb)); }
    return { angle: a, spinning: t > on && t < tb + 0.9 };
  };
  const sg2 = sea.geometry.attributes.position as THREE.BufferAttribute;
  const api: SeaMap = {
    group, focus: at(0, 0, 0.03), anchors, shots, at,
    ship(t0, t1, o) {
      voy = new Voyage(t0, t1, o);
      if (revealAuto) { fog.setReveal(voy.bumpAt - 0.04, voy.bump.x - 0.05, voy.bump.z); flock.startle(voy.bumpAt); boom.trigger(voy.bumpAt, V(voy.bump.x - SHIP_L * 0.46, 0.012, voy.bump.z)); }
      const v = voy; return { bumpAt: v.bumpAt, lostAt: v.lostAt, t0: v.t0, voyage: v, pos: (t) => { const s = v.pose(t); return at(s.x, s.z, s.y); }, heading: (t) => v.state(t).yaw };
    },
    compass: (t) => compassState(t),
    plaque(t0) { plaqueT0 = t0; if (t0 !== null && voy === null && revealT0 === null) { fog.setReveal(t0 - 3, -1.1, 0.03); flock.startle(t0 - 2); } },
    reveal(t0) { revealT0 = t0; revealAuto = t0 === null; fog.setReveal(t0, -1.1, 0.03); if (t0 !== null) flock.startle(t0); },
    fogCover(t) { const r = fog.radius(t); return r < 0 ? 1 : 1 - sstep(0.1, 1.8, r); },
    post(t) { const k = 1 - 0.95 * api.fogCover(t); return { ao: { strength: 0.85 * k }, rim: { strength: 0.55 * k } }; },
    update(t, camera) {
      // sea swell
      const p = sg2;
      for (let i = 0; i < p.count; i++) { const x = seaBase[i * 3], z = seaBase[i * 3 + 2]; p.setY(i, SEA_Y + waveAt(x, z, t)); } p.needsUpdate = true; sea.geometry.computeVertexNormals();
      const v = voy ?? idle, pose = v.pose(t); ship.apply(voy ? pose : { ...idle.pose(-1), phase: 'dock' }, t);
      wake.update(t); fog.update(t, camera); boom.update(t, camera); flock.update(t); cont.update(t, camera);
      if (voy) shakeChunks(cont.chunks, t, voy.bumpAt, voy.bump.x - 0.12, voy.bump.z);
      serpent.update(t); serpent2.update(t);
      plaque.update(t, plaqueT0);
      const cs = compassState(t); compass.setAngle(cs.angle);
      candles.forEach((c, i) => { c.flame.scale.set(0.8 + 0.06 * Math.sin(t * 11 + i), 1.9 + 0.22 * Math.sin(t * 13 + i * 2), 0.8); c.glow.scale.setScalar(0.14 + 0.012 * Math.sin(t * 9 + i)); });
      lant.rotation.set(0.018 * Math.sin(t * 0.9), 0, 0.022 * Math.sin(t * 0.7 + 1)); lampLight.intensity = 0.9 * (1 + 0.02 * Math.sin(t * 1.1)); void clamp01; void easeOutCubic; void coastC;
    },
    veils: [...fog.veils, ...boom.veils],
    parts: { ship, fog, continent: cont, east, compass, plaque, flock, boom },
  };
  void serpent; return api;
}
export type { CamState };
