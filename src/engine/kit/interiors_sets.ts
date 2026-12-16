// The four set-pieces built on the interiors kit: bridge (wheelhouse), captain's cabin, engine room, office.
// Each builder returns { room, mood, cams, hero } ; room.update(t) must be called per frame, rig.apply(mood, room.center(), room.shadowSize()).
import * as THREE from 'three';
import { addLamp, addShaft, dress, MOODS, Room, V } from './interiors';
import type { DressTheme, MaterialLib, Mood } from './interiors';
import { ITEMS } from './interiors_items';
import { glow, rngf } from './interiors_geo';
import { paintMat } from './interiors_tex';

export interface CamHint {
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
  fov: number;
  name: string;
}
export interface SetPiece {
  room: Room;
  mood: Mood;
  /** the hero spot (floor, room coords) where characters stand, and some suggested cameras */
  stand: THREE.Vector3;
  cams: CamHint[];
}

/** the bridge's ship wheel after scaling for the Stumble characters (metres, room coordinates): centre height and rim radius */
export const WHEEL = { x: 0, z: -1.9, scale: 0.52, cy: 1.36 * 0.52, R: 0.5 * 0.52 };
function item(room: Room, name: string, x: number, z: number, yaw = 0, y = 0) {
  const o = ITEMS[name].build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
  return room.place(o, x, z, yaw, y);
}
function wallItem(room: Room, name: string, wall: 'back' | 'front' | 'left' | 'right', x: number, y: number) {
  const o = ITEMS[name].build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
  room.onWall(o, wall, x, y, 0);
  room.reserveWall(wall, x - ((o.userData.w as number) ?? 0.5) / 2, x + ((o.userData.w as number) ?? 0.5) / 2, y, y + ((o.userData.h as number) ?? 0.5));
  return o;
}
/** soft steam puffs rising from a point; a pure function of t */
export function steam(room: Room, pos: THREE.Vector3, dir: THREE.Vector3, n = 9, size = 0.6, speed = 0.9, color = '#f3f6fa') {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  const sp: THREE.Sprite[] = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, fog: false }));
    s.layers.set(1);
    room.group.add(s);
    sp.push(s);
  }
  const d = dir.clone().normalize();
  room.animate((t) => {
    sp.forEach((s, i) => {
      const age = (((t * 0.6 + i / n) % 1) + 1) % 1;
      const k = age * speed * 2.2;
      s.position.copy(pos).addScaledVector(d, k).add(V(Math.sin(i * 7.1 + age * 3) * 0.08 * age, age * age * 0.5, Math.cos(i * 3.3) * 0.08 * age));
      const sc = size * (0.3 + age * 1.4);
      s.scale.set(sc, sc, 1);
      (s.material as THREE.SpriteMaterial).opacity = 0.55 * Math.sin(Math.min(1, age * 1.1) * Math.PI) ;
    });
  });
}

const BRIDGE_THEME: DressTheme = { against: ['cabinet', 'trunk', 'barrels', 'crates'], mid: ['table', 'chair', 'barrel'], small: ['ropeCoil', 'bucket', 'sack', 'boxCard'], wall: ['picture', 'clock', 'shelfWall', 'chartFrame'], ceil: [], surface: ['bookStack', 'mug', 'papers', 'inkwell', 'binoculars', 'teapot'], fg: ['barrel', 'crates', 'ropeCoil', 'plant'] };
const CABIN_THEME: DressTheme = { against: ['bookshelf', 'wardrobe', 'cabinet', 'trunk'], mid: ['chair', 'armchair', 'tableRound'], small: ['bootsPair', 'sack', 'ropeCoil', 'bucket'], wall: ['picture', 'clock', 'shelfWall', 'barometer'], ceil: [], surface: ['bookStack', 'mug', 'papers', 'globe', 'bottle', 'candle', 'photo', 'sextant', 'teapot'], fg: ['plant', 'chair', 'barrel', 'trunk'] };
const ENGINE_THEME: DressTheme = { against: ['barrels', 'crates', 'filing', 'cabinet'], mid: ['barrel', 'crates'], small: ['bucket', 'boxCard', 'sack', 'ropeCoil', 'toolbox'], wall: ['valveWheel', 'gaugeBoard', 'fireAlarm', 'clock', 'ventGrille'], ceil: ['pipeRun'], surface: ['toolbox', 'mug', 'papers', 'bottle'], fg: ['barrels', 'bucket', 'crates', 'ropeCoil'] };
const OFFICE_THEME: DressTheme = { against: ['bookshelf', 'filing', 'filing', 'cabinet', 'copier', 'watercooler', 'plantBig'], mid: ['officeChair', 'bench'], small: ['boxCard', 'wasteBin', 'plant', 'boxCard'], wall: ['noticeBoard', 'clock', 'calendar', 'fireAlarm', 'whiteboard', 'picture'], ceil: [], surface: ['mug', 'papers', 'bookStack', 'plantSmall', 'photo', 'telephone'], fg: ['plantBig', 'officeChair', 'boxCard', 'wasteBin'] };
export { BRIDGE_THEME, CABIN_THEME, ENGINE_THEME, OFFICE_THEME };

// ============================================================ 1. bridge / wheelhouse
export function buildBridge(lib?: MaterialLib, density = 1, seed = 11): SetPiece {
  const room = new Room({
    w: 12, d: 7.5, h: 3.4, seed,
    wall: { mat: 'plaster', tint: '#ecd7a6', trim: { mat: 'darkWood', tint: '#5a2f18' }, wainscot: { mat: 'teak', h: 1.0, panels: true, vertical: true }, base: 0.16, crown: 0.2 },
    walls: { front: false },
    floor: { mat: 'teak', tint: '#a8672f' },
    ceiling: { mat: 'pine', tint: '#c98e52', beams: { axis: 'x', n: 7, w: 0.22, h: 0.26, mat: 'darkWood', tint: '#4a2616' } },
    openings: [
      { wall: 'back', kind: 'window', x: -3.9, y: 1.1, w: 2.8, h: 1.75, mullV: 2, mullH: 0, frame: { mat: 'brass' }, beyond: 'sunset', glass: '#ffd9a8' },
      { wall: 'back', kind: 'window', x: 0, y: 1.1, w: 3.2, h: 1.75, mullV: 2, mullH: 0, frame: { mat: 'brass' }, beyond: 'sunset', glass: '#ffd9a8' },
      { wall: 'back', kind: 'window', x: 3.9, y: 1.1, w: 2.8, h: 1.75, mullV: 2, mullH: 0, frame: { mat: 'brass' }, beyond: 'sunset', glass: '#ffd9a8' },
      { wall: 'left', kind: 'door', x: -0.4, w: 1.0, h: 2.15, frame: { mat: 'teak', tint: '#8a4a22' }, ajar: 1.1, beyond: 'sunset' },
      { wall: 'right', kind: 'door', x: 0.4, w: 1.0, h: 2.15, frame: { mat: 'teak', tint: '#8a4a22' }, ajar: 0.9, beyond: 'sunset' },
      { wall: 'left', kind: 'porthole', x: 1.9, y: 1.5, w: 0.55, frame: { mat: 'brass' }, beyond: 'sunset' },
      { wall: 'right', kind: 'porthole', x: -1.9, y: 1.5, w: 0.55, frame: { mat: 'brass' }, beyond: 'sunset' },
    ],
  }, lib);
  const mood = MOODS.sunset;
  const sunDir = mood.keyDir.clone().negate();
  [0, 1, 2].forEach((i) => addShaft(room, i, sunDir, { color: '#ffc880', intensity: 0.2, motes: 70, seed: i + 2 }));
  // the rug and the hero kit
  const rug = ITEMS.rug.build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
  rug.scale.set(2.2, 1, 2.0);
  room.place(rug, 0, 0.3, 0, 0, false);
  {
    // the wheel is scaled to the client's chibi characters (hands at shoulder height): see WHEEL
    const w = ITEMS.shipWheel.build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
    w.scale.setScalar(WHEEL.scale);
    room.place(w, WHEEL.x, WHEEL.z, 0, 0);
  }
  item(room, 'telegraph', -2.0, -2.5, 0.25);
  item(room, 'telegraph', 2.0, -2.5, -0.25);
  item(room, 'binnacle', -1.1, -0.6);
  item(room, 'chartTable', 4.2, 0.9, -Math.PI / 2);
  item(room, 'brassRail', 0, -3.25);
  item(room, 'brassRail', -4.4, -3.25);
  item(room, 'brassRail', 4.4, -3.25);
  wallItem(room, 'shipBell', 'right', -2.6, 1.7);
  wallItem(room, 'speakingTube', 'left', -2.4, 1.15);
  wallItem(room, 'barometer', 'left', 2.8, 1.3);
  wallItem(room, 'lifeRing', 'right', 2.8, 1.2);
  wallItem(room, 'flagsRow', 'back', -4.4, 2.75);
  wallItem(room, 'flagsRow', 'back', 4.0, 2.75);
  wallItem(room, 'clock', 'back', 1.9, 2.55);
  wallItem(room, 'chartFrame', 'left', -2.7, 1.1);
  // lamps
  addLamp(room, 'pendant', V(-2.6, 2.7, 0.2), { color: '#ffb35a', intensity: 12, dist: 9, flicker: 0.04 });
  addLamp(room, 'pendant', V(2.6, 2.7, 0.2), { color: '#ffb35a', intensity: 12, dist: 9, flicker: 0.04 });
  addLamp(room, 'lantern', V(-5.0, 1.6, 2.2), { color: '#ffc477', intensity: 5, dist: 5 });
  addLamp(room, 'banker', V(4.2, 0.92, 0.5), { color: '#ffcf8a', intensity: 4, dist: 4 });
  dress(room, { seed: seed + 3, density, theme: BRIDGE_THEME, keepOut: [{ x: 0, z: 0.8, w: 4, d: 4.4 }, { x: 0, z: -1.9, w: 3, d: 1.5 }] , walls: ['left', 'right'] });
  room.finalize();
  return { room, mood, stand: V(0.9, 0, -0.9), cams: [
    { name: 'hero push', pos: V(0.4, 1.25, 3.2), tgt: V(0, 1.35, -1.9), fov: 50 },
    { name: 'low telegraph', pos: V(-0.4, 0.45, 0.6), tgt: V(1.9, 1.2, -2.5), fov: 44 },
    { name: 'wide windows', pos: V(-3.2, 1.7, 3.0), tgt: V(1.5, 1.6, -3.4), fov: 62 },
  ] };
}

// ============================================================ 2. captain's cabin
export function buildCabin(lib?: MaterialLib, density = 1, seed = 21): SetPiece {
  const room = new Room({
    w: 5.6, d: 4.8, h: 2.7, seed,
    wall: { mat: 'wallpaper', tint: '#245040', trim: { mat: 'mahogany', tint: '#6a2c18' }, wainscot: { mat: 'mahogany', h: 1.05, panels: true, vertical: true }, base: 0.18, crown: 0.16 },
    walls: { front: false },
    floor: { mat: 'darkWood', tint: '#5a3220' },
    ceiling: { mat: 'pine', tint: '#b07a44', beams: { axis: 'z', n: 5, w: 0.16, h: 0.18, mat: 'mahogany', tint: '#5a2a16' } },
    openings: [
      { wall: 'back', kind: 'porthole', x: -1.15, y: 1.3, w: 0.62, frame: { mat: 'brass' }, beyond: 'night' },
      { wall: 'back', kind: 'porthole', x: 1.15, y: 1.3, w: 0.62, frame: { mat: 'brass' }, beyond: 'night' },
      { wall: 'right', kind: 'door', x: 0.9, w: 0.9, h: 2.0, frame: { mat: 'mahogany', tint: '#6a2c18' }, ajar: 0.0, beyond: 'dark' },
    ],
  }, lib);
  const mood = MOODS.night;
  const rug = ITEMS.rug.build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
  rug.scale.set(1.7, 1, 1.8);
  room.place(rug, 0, 0.2, 0, 0, false);
  item(room, 'bunk', -1.55, -1.85, 0);
  item(room, 'desk', 1.65, -1.85, 0);
  item(room, 'chair', 1.65, -0.9, Math.PI);
  item(room, 'bookshelf', -2.4, 0.4, Math.PI / 2);
  item(room, 'trunk', 2.2, 1.6, -0.2);
  item(room, 'globe', 0, 0, 0, 0);
  room.occupied.pop();
  const gl = ITEMS.globe.build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
  room.place(gl, 1.1, -1.85, 0, 0.82, false);
  const sx = ITEMS.sextant.build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
  room.place(sx, 2.15, -1.85, 0.4, 0.82, false);
  const ph = ITEMS.photo.build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
  room.place(ph, 1.4, -1.6, 0.2, 0.82, false);
  wallItem(room, 'picture', 'back', 0, 1.7);
  wallItem(room, 'barometer', 'left', 0.3, 1.3);
  wallItem(room, 'clock', 'right', -1.2, 1.7);
  wallItem(room, 'chartFrame', 'right', 0.3 + 0.0 > 0 ? -0.2 : 0.2, 0.9);
  addLamp(room, 'banker', V(2.0, 0.82, -1.95), { color: '#ffc477', intensity: 7, dist: 6, flicker: 0.03 });
  addLamp(room, 'lantern', V(-0.3, 2.0, 0.2), { color: '#ffb35a', intensity: 10, dist: 7, flicker: 0.05 });
  addLamp(room, 'candle', V(-1.2, 0.85, -1.9), { color: '#ffb347', intensity: 3, dist: 3, flicker: 0.25 });
  // moonlight cool pool through the portholes
  room.light(V(0, 1.6, -1.9), '#7f9cff', 6, 7);
  dress(room, { seed: seed + 5, density, theme: CABIN_THEME, keepOut: [{ x: 0, z: 0.5, w: 2.2, d: 2.4 }], walls: ['left', 'right'] });
  room.finalize();
  return { room, mood, stand: V(0.2, 0, 0.3), cams: [
    { name: 'desk close', pos: V(0.2, 1.3, 1.7), tgt: V(1.5, 1.0, -1.9), fov: 48 },
    { name: 'bunk low', pos: V(0.8, 0.5, 1.8), tgt: V(-1.5, 0.7, -1.8), fov: 52 },
    { name: 'wide door', pos: V(-2.4, 1.5, 2.2), tgt: V(1.0, 1.2, -1.4), fov: 60 },
  ] };
}

// ============================================================ 3. engine room
export function buildEngine(lib?: MaterialLib, density = 1, seed = 31): SetPiece {
  const room = new Room({
    w: 11, d: 9, h: 5.6, seed,
    wall: { mat: 'hull', tint: '#58788a', trim: { mat: 'steel', tint: '#222b30' }, base: 0.3, crown: 0, stripe: { y: 1.2, h: 0.28, color: '#d8a22e' } },
    walls: { front: false },
    floor: { mat: 'grating', tint: '#5c666e' },
    ceiling: { mat: 'steel', tint: '#2a3238', beams: { axis: 'x', n: 4, w: 0.3, h: 0.4, mat: 'steel', tint: '#202830' } },
    openings: [
      { wall: 'back', kind: 'door', x: 3.8, w: 1.0, h: 2.0, frame: { mat: 'steel', tint: '#6a4a2a' }, ajar: 0.8, beyond: 'dark' },
      { wall: 'left', kind: 'porthole', x: 0, y: 2.6, w: 0.5, frame: { mat: 'brass' }, beyond: 'night' },
    ],
  }, lib);
  const mood = MOODS.furnace;
  item(room, 'boiler', -2.8, -1.2, 0);
  item(room, 'boiler', 2.8, -1.2, 0);
  item(room, 'flywheel', 0, -3.3, 0);
  item(room, 'coalPile', 4.2, 3.0, 0.4);
  wallItem(room, 'gaugeBoard', 'back', -1.5, 1.7);
  wallItem(room, 'gaugeBoard', 'right', -2.8, 1.8);
  wallItem(room, 'valveWheel', 'left', -2.4, 1.3);
  wallItem(room, 'valveWheel', 'left', 2.6, 1.6);
  wallItem(room, 'clock', 'back', 0.5, 2.8);
  // pipe network along walls and ceiling
  const steel = room.lib.get('metal', { tint: '#6c7f86' });
  const lag = paintMat('#c8b890', { rough: 0.9 });
  const pipe = (pts: THREE.Vector3[], r: number, m: THREE.Material | ReturnType<typeof room.lib.get>) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const d = b.clone().sub(a);
      const len = d.length();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 14), 'material' in m ? m.material : m);
      c.position.copy(a).addScaledVector(d, 0.5);
      c.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
      c.castShadow = c.receiveShadow = true;
      room.group.add(c);
      const j = new THREE.Mesh(new THREE.SphereGeometry(r * 1.04, 12, 8), 'material' in m ? m.material : m);
      j.position.copy(b);
      room.group.add(j);
      for (const t of [0.12, 0.88]) {
        const fl = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, 0.05, 14), paintMat('#3b434b', { metal: 0.5 }));
        fl.position.copy(a).addScaledVector(b.clone().sub(a), t);
        fl.quaternion.copy(c.quaternion);
        fl.castShadow = true;
        room.group.add(fl);
      }
      for (let k = 1; k < 4; k++) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.12, 14), lag);
        band.position.copy(a).addScaledVector(b.clone().sub(a), k / 4);
        band.quaternion.copy(c.quaternion);
        room.group.add(band);
      }
    }
  };
  pipe([V(-5.3, 1.0, -4.3), V(-5.3, 4.6, -4.3), V(5.3, 4.6, -4.3)], 0.2, steel);
  pipe([V(-2.8, 3.3, -3.0), V(-2.8, 4.9, -3.0), V(2.8, 4.9, -3.0), V(2.8, 3.3, -3.0)], 0.13, steel);
  pipe([V(5.3, 0.5, -1.5), V(5.3, 3.7, -1.5), V(5.3, 3.7, 3.5)], 0.11, steel);
  pipe([V(-5.3, 3.4, 4), V(-5.3, 3.4, -2), V(-5.3, 2.0, -2)], 0.09, steel);
  // catwalk with rails along the right side
  const grate = room.lib.get('grating');
  const cw = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 7), grate.material);
  cw.position.set(-4.8, 2.1, 0.5);
  cw.castShadow = cw.receiveShadow = true;
  room.group.add(cw);
  const brass = room.lib.get('metal', { tint: '#c9a24b' });
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8), brass.material);
    p.position.set(-4.25, 2.62, -2.8 + i * 1.4);
    room.group.add(p);
  }
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 7, 8), brass.material);
  rail.rotation.x = Math.PI / 2;
  rail.position.set(-4.25, 3.1, 0.5);
  room.group.add(rail);
  for (let i = 0; i < 2; i++) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.1, 0.12), paintMat('#2a323a').clone());
    leg.position.set(-4.3, 1.05, -2.8 + i * 6.6);
    room.group.add(leg);
  }
  // furnace glow, caged bulbs, steam
  addLamp(room, 'bulb', V(-4.6, 3.6, 3.0), { color: '#ffd27a', intensity: 14, dist: 9, glowSize: 1.4, flicker: 0.02 });
  addLamp(room, 'bulb', V(0, 3.9, 1.5), { color: '#ffd27a', intensity: 22, dist: 9, glowSize: 1.4 });
  addLamp(room, 'bulb', V(4.8, 2.9, -3.4), { color: '#ffb85a', intensity: 8, dist: 7, glowSize: 1.1, flicker: 0.1 });
  room.light(V(-2.8, 1.2, 2.8), '#ff7a2a', 16, 8);
  room.animate((t) => { const f = 1 + 0.18 * Math.sin(t * 13) + 0.1 * Math.sin(t * 31 + 1); room.lights[3].intensity = 16 * f; });
  steam(room, V(5.2, 3.7, 1.0), V(-0.3, 0.2, 0), 10, 0.9, 1.0);
  steam(room, V(-2.2, 2.9, -2.9), V(0, 0.3, 0), 8, 0.7, 0.7);
  dress(room, { seed: seed + 1, density, theme: ENGINE_THEME, keepOut: [{ x: 0, z: 1.6, w: 4, d: 4.4 }], walls: ['right'] });
  room.finalize();
  return { room, mood, stand: V(0, 0, 1.2), cams: [
    { name: 'furnace hero', pos: V(0.2, 1.2, 4.2), tgt: V(-2.4, 1.3, 0.5), fov: 52 },
    { name: 'low flywheel', pos: V(1.8, 0.4, 3.4), tgt: V(0, 1.6, -3.3), fov: 48 },
    { name: 'high wide', pos: V(3.6, 3.6, 4.2), tgt: V(-1.2, 1.2, -1.4), fov: 62 },
  ] };
}

// ============================================================ 4. office (the `japan` reference)
export function buildOffice(lib?: MaterialLib, density = 1, seed = 41): SetPiece {
  const room = new Room({
    w: 8, d: 6.4, h: 2.9, seed,
    wall: { mat: 'cinder', tint: '#a9dc86', trim: { mat: 'paint', tint: '#eef2f8' }, base: 0.12, crown: 0, uvRot: false },
    walls: { front: false },
    floor: { mat: 'carpet', tint: '#1d4fe0' },
    ceiling: { mat: 'ceilingTile' },
    openings: [
      { wall: 'back', kind: 'door', x: -1.9, w: 1.0, h: 2.15, frame: { mat: 'paint', tint: '#9cc0ea' }, ajar: 0.0, sign: 'CAREER|DEVELOPMENT|ROOM', beyond: 'dark' },
      { wall: 'right', kind: 'window', x: -0.3, y: 0.7, w: 3.6, h: 1.8, mullV: 3, mullH: 1, frame: { mat: 'metal', tint: '#cfd6e0' }, beyond: 'city', glass: '#9fc2ff' },
    ],
  }, lib);
  const mood = MOODS.office;
  const sunDir = V(-0.8, -0.45, -0.2).normalize();
  addShaft(room, 1, sunDir, { color: '#ffe08a', intensity: 0.07, motes: 50, seed: 4 });
  item(room, 'cubicle', -1.6, -1.9, 0);
  item(room, 'cubicle', 1.5, -1.9, 0);
  item(room, 'bookshelf', -3.5, -2.1, Math.PI / 2);
  item(room, 'copier', -3.3, 1.2, Math.PI / 2);
  item(room, 'watercooler', 3.5, -2.7, 0);
  item(room, 'plantBig', -3.5, 2.4, 0);
  wallItem(room, 'clock', 'left', 0.2, 2.1);
  wallItem(room, 'noticeBoard', 'back', 0.15, 1.2);
  wallItem(room, 'fireAlarm', 'back', -0.7, 1.3);
  wallItem(room, 'calendar', 'back', 3.2, 1.4);
  addLamp(room, 'troffer', V(-1.5, 2.9, -0.5), { color: '#eaf2ff', intensity: 4, dist: 8, glowSize: 1.6 });
  addLamp(room, 'troffer', V(1.5, 2.9, 1.4), { color: '#eaf2ff', intensity: 4, dist: 8, glowSize: 1.6 });
  addLamp(room, 'banker', V(-1.0, 0.76, -2.2), { color: '#ffd9a0', intensity: 2, dist: 3, light: false });
  dress(room, { seed: seed + 9, density, theme: OFFICE_THEME, keepOut: [{ x: 0, z: 0.9, w: 3.4, d: 3.0 }], walls: ['left', 'right'] });
  room.finalize();
  void glow; void rngf;
  return { room, mood, stand: V(0.3, 0, 0.8), cams: [
    { name: 'door hero', pos: V(0.2, 1.3, 2.9), tgt: V(-1.8, 1.3, -3.0), fov: 54 },
    { name: 'high down desks', pos: V(2.8, 2.6, 2.6), tgt: V(-0.8, 0.5, -1.6), fov: 58 },
    { name: 'low desk row', pos: V(-0.4, 0.55, 1.6), tgt: V(0.8, 1.0, -2.2), fov: 50 },
  ] };
}
export const SETS = { bridge: buildBridge, cabin: buildCabin, engine: buildEngine, office: buildOffice };
