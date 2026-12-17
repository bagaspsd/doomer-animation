// Ww1Episode: "What If Franz Ferdinand's Driver Never Took That Wrong Turn?" (58.04 s narration, 9:16, 60 fps).
// One engine, four sets in one three.js scene (street at the origin, the two 2026 rooms and the map table far away), 19 shots.
//   - every shot is a pure function of t: a list of eased moves of the measured velocity classes (PROF: decay / ramp / bell / drift), no handheld
//   - edits: 0.28 s dissolves (both layers keep moving) on sentence / phrase starts, two whip pans ride inside a dissolve
//   - characters: ONLY cast.ts actors (Traveler = the one White Wojak; Franz, Driver, Princip = Gray NPCs), held still + breathing, hard 2-frame blinks, drawn at 30 fps
//   - every symbol is a physical object (signpost, dominoes, crowns, rockets, phone screen, framed portraits); subtitles are the only flat text
// Shot list with times, words and moves: /home/user/ws/ww1/handoff/shotlist.md
import * as THREE from 'three';
import { staticFile } from 'remotion';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { initCharacters } from '../../engine/char/init';
import { InteriorRig, V } from '../../engine/kit/interiors';
import { CamState } from '../../engine/kit/camera';
import { LUT_PRESETS, makeLUT, installSoftShadows, installToonLighting, POST_PRESETS } from '../../engine/kit/post';
import { materials, studioEnv } from '../../engine/kit/materials';
import { bindKit } from '../../engine/kit/props';
import { makeRealLib } from '../../engine/kit/interiors_tex';
import { clamp01, lerp, outCubic } from '../../engine/kit/motion';
import type { FilmDef, FilmEngine, Word } from '../../types';
import { PROF, Cls, whipInAmt, whipOutAmt, q30 } from '../titanic2/r11_motion';
import { createActor, pose, blendPose, registerWw1Cast, watchLight, SEAT_HIP, type CastId } from './cast';
import { ST, STREET_CAMS, Street } from './street';
import { buildMapTable, MAP_MOOD, MAP_SHADOW, MapTable } from './maptable';
import { applyRoomLight, buildRoom, portalOpen, buildPortal, ROOM_SPOTS, ROOM_ANCHORS, RoomSet, Portal } from './room';
import rawWords from '../../../story/ww1_words.json';

// ------------------------------------------------------------------------------------------------ words
export const WORDS: Word[] = (rawWords as { w: string; s: number; e: number }[]).map((x) => {
  const m = x.w.match(/^(.*?)([.,!?;:]*)$/)!;
  return { w: m[1], s: x.s, e: x.e, p: m[2] };
});
export const DURATION = 58.04;
/** the start of the n-th occurrence of a word (the film is cut on the words, never on raw seconds) */
const at = (w: string, n = 0) => { const h = WORDS.filter((x) => x.w === w)[n]; if (!h) throw new Error(`ww1: word ${w} #${n} missing`); return h.s; };

// ------------------------------------------------------------------------------------------------ the beats (seconds)
const T = {
  rewind: at('rewind'), lets: at("Let's"),
  inJune: at('In'), wrong: at('wrong', 1), stalled: at('stalled'), two: at('Two'), shots: at('shots'), europe: at('Europe'), exploded: at('exploded'),
  now: at('Now'), flip: at('flip'), wheel: at('wheel'), what: at('What'), motorcade: at('motorcade'), staring: at('staring'), noAss: at('No'),
  austria: at('Austria'), hitler: at('Hitler'), nuclear: at('nuclear'), back: at('Back'), gps: at('GPS'), kings: at('kings'), one: at('One'), missed: at('missed'),
};
const OFFS = { roomN: V(300, 0, 0), roomA: V(400, 0, 0) };
type SceneId = 'street' | 'map' | 'roomN' | 'roomA';
const REAL_T0 = T.stalled - 10.35; // the car stalls exactly on 'stalled'
const ALT_T0 = 26.26; // the motorcade's Archduke car crosses x = 12.5 at 31.12 s
const FLASH1 = T.two + 0.08, FLASH2 = T.shots + 0.3; // two shots: non-graphic muzzle flashes
const HIT_DT = 0.07; // the bullet's flight: the hit lands this long after Princip's flash
const SIGN_T = T.what - 0.15; // he pushes the board just before 'What if the driver'
const SIGN_SCALE = 0.66; // the signpost is scaled so its lower board hangs at hand height (1.8 m): he pushes the arm with his own hand
const SIGN_SP = V(9.63, 0.16, -4.85); // where the Traveler stands: his raised hand meets the lower board 0.6 m out from the post
const TAP = T.rewind + 0.12; // the watch tap
const MAP1_T0 = 18.9, MAP1_TEMPO = 0.36; // the dominoes fall through 'every border on your map'
const RETURN_T = T.back + 0.05; // the Traveler zaps back into the altered 2026 room

// ------------------------------------------------------------------------------------------------ camera helpers
const lerpCam = (A: CamState, B: CamState, e: number): CamState => ({ pos: A.pos.clone().lerp(B.pos, e), tgt: A.tgt.clone().lerp(B.tgt, e), fov: lerp(A.fov, B.fov, e), roll: lerp(A.roll, B.roll, e), focus: lerp(A.focus, B.focus, e), aperture: lerp(A.aperture, B.aperture, e) });
/** a move between two camera states over [a, b] with a measured velocity class (holds clamp at the ends) */
const move = (a: number, b: number, cls: Cls, A: () => CamState, B: () => CamState) => (t: number) => lerpCam(A(), B(), PROF[cls](clamp01((t - a) / (b - a))));
const cam = (p: [number, number, number], g: [number, number, number], fov: number, focus: number, aperture = 0.12, roll = 0): CamState => ({ pos: V(...p), tgt: V(...g), fov, roll, focus, aperture });
/** pan offset of a whip (right of the lens axis), as in r11_motion.makeRig */
function whipped(cs: CamState, w: number): CamState {
  if (!w) return cs;
  const fw = cs.tgt.clone().sub(cs.pos), dist = fw.length();
  const right = fw.clone().normalize().cross(new THREE.Vector3(0, 1, 0)).normalize();
  const width = 2 * Math.tan((cs.fov * Math.PI) / 360) * (9 / 16) * dist;
  return { ...cs, tgt: cs.tgt.clone().addScaledVector(right, w * 0.36 * width), roll: cs.roll + w * 0.047 };
}
const roomCam = (name: keyof typeof ROOM_SPOTS, off: THREE.Vector3, which: 'a' | 'b', ap = 0.1): CamState => {
  const s = ROOM_SPOTS[name], p = which === 'a' ? s.pos : s.posEnd ?? s.pos, g = which === 'a' ? s.tgt : s.tgtEnd ?? s.tgt, f = which === 'a' ? s.fov : s.fovEnd ?? s.fov;
  const pos = V(...p).add(off), tgt = V(...g).add(off);
  return { pos, tgt, fov: f, roll: 0, focus: pos.distanceTo(tgt), aperture: ap };
};

// ------------------------------------------------------------------------------------------------ the shots
interface Shot { a: number; b: number; scene: SceneId; cam: (t: number) => CamState; whipOut?: boolean; whipIn?: boolean; shadow?: number; id: string; note: string; size: string }

type Rec = { id: CastId; hold?: boolean };
void ({} as Rec);

export class Ww1Film implements FilmEngine {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  street: Street;
  table: MapTable;
  rooms: Record<'roomN' | 'roomA', RoomSet>;
  streetPortal: Portal;
  actors: Record<string, ReturnType<typeof createActor>> = {};
  watchGlow: THREE.PointLight;
  shots: Shot[] = [];
  private shadowDefault: { near: number; far: number; nb: number; b: number; r: number };
  private camDefault: { near: number; far: number };

  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting();
    installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    const s = this.scene;
    this.rig = new InteriorRig(s);
    this.rig.key.shadow.mapSize.set(4096, 4096);
    s.environment = studioEnv(this.core.renderer);
    s.environmentIntensity = 0.2;
    bindKit(materials);
    const sh = this.rig.key.shadow;
    this.shadowDefault = { near: sh.camera.near, far: sh.camera.far, nb: sh.normalBias, b: sh.bias, r: sh.radius };
    this.camDefault = { near: this.core.camera.near, far: this.core.camera.far };

    // ---- the sets
    this.street = new Street({ placeholders: false });
    this.street.plan('real', REAL_T0).plan('alt', ALT_T0).spinSign(SIGN_T, 1.7, 1);
    this.street.trackT0 = 10.9; this.street.whipT0 = 29.4;
    // Princip's pistol: only a tiny spark + smoke at the muzzle (no glow orb near his face); the real hit effect lands on Franz's tunic
    this.street.shotFlash(FLASH1).object.scale.setScalar(0.3); this.street.shotFlash(FLASH2).object.scale.setScalar(0.3);
    for (const tf of [FLASH1, FLASH2]) {
      const st = this.street.carAt('real', tf), th = tf + HIT_DT;
      const m = new THREE.Matrix4().compose(V(st.x, st.bob, st.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), st.yaw), V(1, 1, 1));
      const chest = V(0.02, 1.27, -1.05).applyMatrix4(m); // Franz's chest: passenger side of the rear bench, the tunic facing Princip (world +x)
      this.street.shotFlash(th, { from: chest.add(V(0.12, 0, 0.05)), dir: V(-1, 0.04, 0) }).object.scale.setScalar(1.6);
    }
    s.add(this.street.group);
    this.table = buildMapTable();
    s.add(this.table.group);
    const lib = makeRealLib(7);
    this.rooms = { roomN: buildRoom('normal', { lib }), roomA: buildRoom('altered', { lib }) };
    (['roomN', 'roomA'] as const).forEach((k) => { this.rooms[k].group.position.copy(OFFS[k]); s.add(this.rooms[k].group); });
    this.streetPortal = buildPortal({ radius: 0.85 });
    s.add(this.streetPortal.group);
    this.watchGlow = new THREE.PointLight(0x3ff1ff, 0, 1.6, 2);
    s.add(this.watchGlow);
    this.street.signpost.group.scale.setScalar(SIGN_SCALE);
    this.street.signCfg.from = -Math.PI / 2; // the Cumurija board starts pointing at the Traveler's side (+z); one push sets it right

    // ---- the cast (cast.ts only)
    registerWw1Cast();
    for (const [k, id] of [['traveler', 'traveler'], ['franz', 'franz'], ['driver', 'driver'], ['princip', 'princip'], ['driver2', 'driver'], ['driver3', 'driver']] as [string, CastId][]) {
      const a = createActor(id, { res: 3 });
      a.mesh.castShadow = false;
      this.actors[k] = a;
      s.add(a.mesh, a.blob);
      a.hide();
    }
    this.buildShots();
    this.core.collect(s);
  }

  // ---------------------------------------------------------------------------------------------- the shot list
  private buildShots() {
    const S = this.street, TB = this.table.shots, off = OFFS;
    const stc = (name: keyof typeof STREET_CAMS, u: number) => STREET_CAMS[name].rig(u, S);
    const L: Shot[] = [];
    const add = (s: Shot) => L.push(s);
    // ---------------- S1: the 2026 room
    add({ id: 'S1a', a: 0, b: 2.9, scene: 'roomN', size: 'wide', note: 'wide push-in, whole room, Traveler at the window light', cam: move(0, 2.9, 'decay', () => roomCam('wide', off.roomN, 'a'), () => roomCam('wide', off.roomN, 'b')) });
    add({ id: 'S1b', a: 2.9, b: 5.4, scene: 'roomN', size: 'medium', note: 'slow push-in on the Traveler (waist up), orbit 12 deg', cam: move(2.9, 5.4, 'drift', () => cam([off.roomN.x + 1.15, 1.45, 3.2], [off.roomN.x + 0.35, 1.2, 0.3], 44, 3.0, 0.12), () => cam([off.roomN.x + 0.8, 1.42, 2.5], [off.roomN.x + 0.38, 1.22, 0.3], 40, 2.3, 0.12)) });
    add({ id: 'S1c', a: 5.4, b: T.inJune, scene: 'roomN', size: 'close', note: "close on the wrist: at 'rewind' he taps the watch, the portal opens behind him", whipOut: true, cam: move(5.4, T.inJune, 'decay', () => cam([off.roomN.x - 0.9, 1.35, 4.3], [off.roomN.x + 0.6, 1.15, -0.2], 46, 4.6, 0.12), () => cam([off.roomN.x - 0.5, 1.3, 3.5], [off.roomN.x + 0.6, 1.2, -0.2], 42, 3.8, 0.12)) });
    // ---------------- S2: real 1914
    add({ id: 'S2a', a: T.inJune, b: 10.9, scene: 'street', size: 'wide', shadow: 30, note: "'In June 1914' low establishing move: pans with the car along the avenue and swings to the cafe corner where Princip waits", cam: (t) => {
      const u = clamp01((t - T.inJune) / (10.9 - T.inJune));
      const e = u * u * (3 - 2 * u);
      const c = S.carAt('real', t - 0.2);
      const sw = clamp01((t - 9.7) / 1.2), s2 = sw * sw * (3 - 2 * sw);
      const tgt = V(c.x + 1.5, 1.3, c.z).lerp(V(16.6, 1.5, -4.6), s2);
      return cam([lerp(3.5, 6.5, e), lerp(3.3, 3.5, e), lerp(13.8, 12.6, e)], [tgt.x, tgt.y, tgt.z], lerp(46, 36, e), 20, 0.15);
    } });
    add({ id: 'S2b', a: 10.9, b: 13.4, scene: 'street', size: 'medium wide', shadow: 26, note: "'riding through Sarajevo' tracking pan with the car over the river parapet", cam: (t) => stc('trackCar', t - 10.9) });
    add({ id: 'S2c', a: 13.4, b: 16.2, scene: 'street', size: 'medium', shadow: 20, note: "'wrong turn ... stalled': stall medium, slow push, steam rises at 15", cam: move(13.4, 16.2, 'decay', () => cam([10.8, 1.5, -15.8], [16.0, 1.2, -7.6], 48, 9.2, 0.3), () => cam([11.8, 1.5, -14.4], [16.2, 1.25, -7.6], 42, 7.6, 0.3)) });
    add({ id: 'S2d', a: 16.2, b: 18.5, scene: 'street', size: 'medium close', shadow: 18, note: "'assassin' Princip in three-quarter from the avenue, he raises the arm, flash x2 at 'Two shots'", whipOut: true, cam: move(16.2, 18.5, 'drift', () => cam([14.6, 1.5, -15.8], [16.8, 1.4, -7.2], 52, 9.2, 0.2), () => cam([15.0, 1.5, -14.8], [16.8, 1.4, -7.2], 46, 7.8, 0.2)) });
    add({ id: 'M1a', a: 18.5, b: 22.0, scene: 'map', size: 'wide', note: "'Europe exploded' map table crane, dominoes topple from Sarajevo", whipIn: true, cam: TB.track(18.5, 22.0, MAP1_T0, MAP1_TEMPO) });
    add({ id: 'M1b', a: 22.0, b: T.now, scene: 'map', size: 'close', note: "'World War II, the Cold War, every border' close on the chain as the wave front reaches Vienna-Berlin, slow decay push", whipOut: true, cam: TB.closeDomino(22.0, T.now, this.table.doms.frontIndex((23.3 - MAP1_T0) * MAP1_TEMPO)) });
    // ---------------- S3: alternate 1914
    add({ id: 'S3a', a: T.now, b: 29.4, scene: 'street', size: 'medium close', shadow: 18, note: "'Now flip the wheel' the Traveler pops out of a portal beside the signpost and spins it", whipIn: true, cam: move(T.now, 29.4, 'decay', () => cam([13.4, 1.5, -0.3], [9.7, 1.5, -5.3], 52, 6.6, 0.2), () => cam([12.4, 1.5, -1.3], [9.8, 1.6, -5.3], 46, 5.2, 0.2)) });
    add({ id: 'S3b', a: 29.4, b: 32.55, scene: 'street', size: 'wide', shadow: 30, note: "'The motorcade speeds past the cafe' whip-follow of the 3 cars", cam: (t) => stc('motorcadeWhip', t - 29.4) });
    add({ id: 'S3c', a: 32.55, b: 35.7, scene: 'street', size: 'medium close', shadow: 16, note: "'leaving the assassin staring at an empty street' Princip, slow push", cam: move(32.55, 35.7, 'decay', () => cam([29.5, 1.7, -3.6], [13.0, 1.7, -8.0], 44, 11, 0.12), () => cam([28.0, 1.65, -4.3], [13.5, 1.7, -8.0], 38, 9.5, 0.12)) });
    add({ id: 'M2a', a: 35.7, b: 38.9, scene: 'map', size: 'wide', note: "'No assassination means no World War I' dominoes standing, slow crane", cam: TB.wide(35.7, 38.9) });
    add({ id: 'M2b', a: 38.9, b: T.hitler - 0.02, scene: 'map', size: 'close', note: "'empires like Austria-Hungary never collapse' crowns hero, orbit over the four crowns", cam: TB.crowns(38.9, T.hitler - 0.02) });
    add({ id: 'M2c', a: T.hitler - 0.02, b: 45.0, scene: 'map', size: 'close', note: "'Hitler never rises' standing dominoes at Berlin", cam: TB.closeDomino(T.hitler - 0.02, 45.0) });
    add({ id: 'M2d', a: 45.0, b: T.back - 0.08, scene: 'map', size: 'close', note: "'the nuclear arms race never happens' the rockets stay on their pads", whipOut: false, cam: TB.rocket(45.0, T.back - 0.08, 4) });
    // ---------------- S4: altered 2026
    add({ id: 'S4a', a: T.back - 0.08, b: 51.0, scene: 'roomA', size: 'wide', note: "'Back in 2026' the Traveler steps out of the portal, wide push-in", cam: move(T.back - 0.08, 51.0, 'decay', () => roomCam('wide', off.roomA, 'a'), () => roomCam('wide', off.roomA, 'b')) });
    add({ id: 'S4b', a: 51.0, b: 52.9, scene: 'roomA', size: 'close', note: "'no GPS satellites' push-in on the desk phone: No GPS signal", cam: move(51.0, 52.9, 'decay', () => roomCam('phone', off.roomA, 'a', 0.14), () => roomCam('phone', off.roomA, 'b', 0.14)) });
    add({ id: 'S4c', a: 52.9, b: 56.7, scene: 'roomA', size: 'medium', note: "'kings still rule half of Europe' crane rise to the framed royal portraits", cam: move(52.9, 56.7, 'bell', () => roomCam('wall', off.roomA, 'a'), () => roomCam('wall', off.roomA, 'b')) });
    add({ id: 'S4d', a: 56.7, b: DURATION + 1, scene: 'roomA', size: 'medium', note: "'One missed turn changed everything' final slow push-in on the Traveler facing the wall", cam: move(56.7, DURATION + 1, 'drift', () => cam([off.roomA.x + 0.7, 1.5, 3.4], [off.roomA.x + 0.45, 1.3, -0.2], 50, 3.6, 0.12), () => cam([off.roomA.x + 0.6, 1.5, 2.8], [off.roomA.x + 0.35, 1.3, -0.2], 44, 3.0, 0.12)) });
    this.shots = L;
  }
  shotList() { return this.shots.map((s) => ({ id: s.id, a: s.a, b: s.b, scene: s.scene, size: s.size, note: s.note, whip: s.whipIn ? 'whip in' : s.whipOut ? 'whip out' : '' })); }

  // ---------------------------------------------------------------------------------------------- characters
  /** how a figure that faces world direction `heading` (unit, xz) at `pos` looks from the camera: view + facing */
  private look(heading: THREE.Vector3, pos: THREE.Vector3, camera: THREE.Camera) {
    const to = camera.position.clone().sub(pos); to.y = 0; to.normalize();
    const fw = new THREE.Vector3(); camera.getWorldDirection(fw); fw.y = 0; fw.normalize();
    const right = new THREE.Vector3(-fw.z, 0, fw.x);
    const c = heading.dot(to), s = heading.dot(right);
    const view = c > 0.86 ? 'front' : c < -0.86 ? 'back' : 'q34';
    return { view: view as 'front' | 'back' | 'q34', facing: (s >= 0 ? 1 : -1) as 1 | -1 };
  }
  /** draw + place one actor; feet at `feet` */
  private put(key: string, id: CastId, feet: THREE.Vector3, camera: THREE.Camera, p: ReturnType<typeof pose>, scale = 1, tintRGB?: [number, number, number]) {
    const a = this.actors[key];
    a.place(feet.x, feet.y, feet.z, camera, false, {});
    a.blob.visible = false;
    a.setLight({ strength: 1 });
    if (tintRGB) a.colorMat.uniforms.uTint.value.setRGB(...tintRGB);
    if (scale !== 1) { a.mesh.scale.x *= scale; a.mesh.scale.y = scale; }
    a.draw(p);
    void id;
  }

  /** the actors of a shot at time t (everything else is hidden) */
  private cast(shot: Shot, t: number, camera: THREE.PerspectiveCamera, tint: [number, number, number]) {
    for (const a of Object.values(this.actors)) a.hide();
    const tq = q30(t);
    const A = this.actors;
    for (const a of Object.values(A)) a.setLight({ strength: 1 });
    if (shot.scene === 'roomN') {
      const o = OFFS.roomN, an = this.rooms.roomN.anchors;
      const k = outCubic((t - (TAP - 0.5)) / (5 / 30)); // the arm lifts in 5 frames (outCubic), no overshoot
      const tap = clamp01(1 - Math.abs(t - TAP) / 0.18);
      const glow = 0.35 + 0.65 * tap + 0.25 * clamp01((t - TAP) / 0.4) * clamp01(1 - (t - TAP - 0.4) / 0.8);
      const p = pose('traveler', t > TAP - 0.5 ? 'watch' : 'stand', { t: tq, view: 'front', k: clamp01(k), glow, face: t > TAP - 0.5 ? 'smug' : 'neutral' }) as Record<string, unknown>;
      if (t > TAP - 0.5) p.armR = [lerp(0.18, 0.5, clamp01(k)), lerp(0.05, 2.2, clamp01(k))]; // the index finger lands on the watch (tuned in the cast preview)
      this.put('traveler', 'traveler', an.stand.clone().add(o), camera, p as ReturnType<typeof pose>, 1, tint);
      const wl = watchLight(A.traveler, glow);
      this.watchGlow.visible = true;
      if (wl.world) { this.watchGlow.position.copy(wl.world).add(V(0, 0, 0.12)); this.watchGlow.intensity = 0.35 * wl.intensity * (0.4 + 0.6 * glow); }
      return;
    }
    if (shot.scene === 'roomA') {
      const o = OFFS.roomA, an = this.rooms.roomA.anchors;
      const u = clamp01((t - (RETURN_T + 0.45)) / 1.05);
      const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
      const from = V(an.portal.x, 0.02, an.portal.z + 0.3), to = V(0.1, 0, 0.15); // he steps aside, out of the way of the portraits (S4c) and ends left of the wall of frames
      const feet = from.clone().lerp(to, e).add(o);
      const pop = outCubic((t - (RETURN_T + 0.35)) / 0.3);
      if (t < RETURN_T + 0.35) return;
      const stand = pose('traveler', 'stand', { t: tq, view: 'q34', facing: -1, face: 'smug', glow: 0.35 });
      let p;
      if (u < 1) p = pose('traveler', 'walk', { t: tq, view: 'q34', facing: -1, face: 'smug', walk: (t - RETURN_T) * 1.45 });
      else p = t < RETURN_T + 1.5 + 0.1 ? blendPose(pose('traveler', 'walk', { t: tq, view: 'q34', facing: -1, face: 'smug', walk: (RETURN_T + 1.5 - RETURN_T) * 1.45 }), stand, outCubic((t - (RETURN_T + 1.5)) / 0.1)) : stand;
      if (t > T.one - 0.2) p = pose('traveler', 'stand', { t: tq, view: 'q34', facing: 1, face: 'stare', glow: 0.35 });
      else if (t > T.kings - 0.4 && u >= 1) p = pose('traveler', 'stand', { t: tq, view: 'q34', facing: 1, face: 'neutral', glow: 0.35 });
      this.put('traveler', 'traveler', feet, camera, p, 0.4 + 0.6 * pop, tint);
      return;
    }
    if (shot.scene === 'street') {
      const Sx = this.street;
      const real = t < 26.0;
      const kind = real ? 'real' : 'alt';
      const slotLoop: [number, string, number][] = real ? [[1, 'driver', 0]] : [[0, 'driver2', 0], [1, 'driver', 0], [2, 'driver3', 0]];
      for (const [slot, key] of slotLoop) {
        const car = Sx.cars[slot];
        const st = Sx.carAt(kind, t, slot as 0 | 1 | 2);
        if (Math.abs(st.x) > 90 || !car.group.visible) continue;
        const heading = new THREE.Vector3(Math.sin(st.yaw), 0, Math.cos(st.yaw));
        const dp = car.world(car.anchors.driverSeat), v = this.look(heading, dp, camera);
        const stalled = real && t > T.stalled, wrong = real && t > T.wrong;
        const face = stalled ? 'shock' : wrong ? 'worried' : 'neutral';
        let dv = v;
        if (real && slot === 1 && t > FLASH1 + HIT_DT) { const fq = car.world(car.anchors.consortSeat); dv = this.look(fq.clone().sub(dp).setY(0).normalize(), dp, camera); if (dv.view === 'back') dv = v; }
        const dpose = pose('driver', 'sit', { t: tq, view: dv.view, facing: dv.facing, face: t > FLASH1 + HIT_DT && real ? 'shock' : face, noWheel: true, seed: slot * 5 + 1 });
        this.put(key, 'driver', dp.clone().setY(dp.y - SEAT_HIP.driver), camera, dpose, 1, tint);
        if (slot === 1) {
          const fp = car.world(car.anchors.consortSeat.clone().setZ(-1.05)), vf = this.look(heading, fp, camera);
          const fface = real ? (t > FLASH1 + HIT_DT ? 'shock' : stalled ? 'worried' : 'neutral') : 'smug';
          const fpose = pose('franz', 'sit', { t: tq, view: vf.view, facing: vf.facing, face: fface }) as Record<string, unknown>;
          if (real) {
            // two hits (non-graphic): a 4-frame eased kick back on each, a damped settle, then the hand goes to the chest (eased, 0.3 s)
            const kick = (T0: number) => { const a = t - (T0 + HIT_DT); return a < 0 ? 0 : (a < 4 / 60 ? outCubic(a / (4 / 60)) : Math.exp(-(a - 4 / 60) * 4.5) * (1 + 0.12 * Math.sin((a - 4 / 60) * 14))); };
            const j = Math.min(1.2, kick(FLASH1) + 0.8 * kick(FLASH2));
            fpose.rot = 0.13 * j; fpose.squash = 0.35 * j;
            const he = clamp01((t - (FLASH1 + HIT_DT)) / 0.3), hk = he * he * (3 - 2 * he);
            if (hk > 0) fpose.armL = [lerp(0.18, 0.62, hk), lerp(0.05, 2.05, hk)];
          }
          this.put('franz', 'franz', fp.clone().setY(fp.y - SEAT_HIP.franz), camera, fpose as ReturnType<typeof pose>, 1, tint);
        }
      }
      // Princip on the pavement corner (faces -x): in the real timeline he raises the pistol arm at 'Two shots', in the alternate one he stands and stares
      const pp = ST.princip.clone().setY(0.16);
      const hd = V(-1, 0, 0), v = this.look(hd, pp, camera);
      let pp0;
      if (real) {
        const k = outCubic((t - (FLASH1 - 0.45)) / (5 / 30));
        const fl = Math.max(clamp01(1 - Math.abs(t - FLASH1 - 0.03) / 0.07), clamp01(1 - Math.abs(t - FLASH2 - 0.03) / 0.07));
        pp0 = t > FLASH1 - 0.45 ? pose('princip', 'shot', { t: tq, view: v.view, facing: v.facing, face: 'neutral', k: clamp01(k), flash: fl * 0.3 }) : pose('princip', 'stand', { t: tq, view: v.view, facing: v.facing, face: 'neutral' });
      } else pp0 = pose('princip', 'low', { t: tq, view: v.view, facing: v.facing, face: t > T.staring - 0.5 ? 'stare' : 'neutral' });
      this.put('princip', 'princip', pp, camera, pp0!, 1, tint);
      // the Time Traveler beside the signpost (alternate timeline)
      if (!real && t < 36) {
        const portalT = T.now + 0.06, stepT = portalT + 0.45;
        const u = clamp01((t - stepT) / 0.5), e = 0.5 - 0.5 * Math.cos(Math.PI * u);
        const sp = SIGN_SP.clone();
        const behind = V(sp.x - 0.75, 0.16, sp.z - 0.1);
        const feet = behind.clone().lerp(sp, e).setY(0.16);
        const hd2 = ST.sign.clone().sub(sp).setY(0).normalize();
        const v2 = this.look(hd2, feet, camera);
        const reach = clamp01(outCubic((t - (SIGN_T - 0.2)) / (5 / 30))) * (1 - clamp01((t - (SIGN_T + 0.45)) / 0.3));
        let p = u < 1 ? pose('traveler', 'walk', { t: tq, view: v2.view, facing: v2.facing, face: 'smug', walk: (t - stepT) * 1.45 }) : pose('traveler', 'stand', { t: tq, view: v2.view, facing: v2.facing, face: 'smug', glow: 0.5 });
        if (u >= 1 && reach > 0) { const q = pose('traveler', 'stand', { t: tq, view: v2.view, facing: v2.facing, face: 'smug', glow: 0.8 }) as Record<string, unknown>; q.armR = [lerp(0.18, 3.0, reach), lerp(0.05, 0.1, reach)]; p = q as ReturnType<typeof pose>; }
        if (t >= stepT - 0.1) this.put('traveler', 'traveler', feet, camera, p, 0.4 + 0.6 * outCubic((t - portalT) / 0.5), tint);
      }
      return;
    }
    // the map table: the story is told by the toys only
  }

  // ---------------------------------------------------------------------------------------------- rendering
  private renderShot(shot: Shot, t: number, camTime: number) {
    const c = this.core, camera = c.camera;
    this.street.group.visible = shot.scene === 'street';
    this.streetPortal.group.visible = shot.scene === 'street';
    this.table.group.visible = shot.scene === 'map';
    this.rooms.roomN.group.visible = shot.scene === 'roomN';
    this.rooms.roomA.group.visible = shot.scene === 'roomA';
    this.watchGlow.visible = false;
    let cs = shot.cam(t);
    const i = this.shots.indexOf(shot), nxt = this.shots[i + 1];
    let w = 0;
    if (shot.whipOut && nxt) w += whipOutAmt(t, shot.b);
    if (shot.whipIn) w -= whipInAmt(t, shot.a);
    cs = whipped(cs, w);
    camera.fov = cs.fov; camera.aspect = c.W / c.H;
    const sh = this.rig.key.shadow;
    const isMap = shot.scene === 'map';
    camera.near = isMap ? 0.05 : this.camDefault.near; camera.far = isMap ? 90 : this.camDefault.far;
    camera.updateProjectionMatrix();
    camera.position.copy(cs.pos); camera.up.set(0, 1, 0); camera.lookAt(cs.tgt); if (cs.roll) camera.rotateZ(cs.roll); camera.updateMatrixWorld();
    if (!isMap) { sh.camera.near = this.shadowDefault.near; sh.camera.far = this.shadowDefault.far; sh.normalBias = this.shadowDefault.nb; sh.bias = this.shadowDefault.b; sh.radius = this.shadowDefault.r; sh.camera.updateProjectionMatrix(); }
    let clear: THREE.Color, ink = 0.7, inkFar = 90, bloom = 0.2, bloomThr = 1.0, grade: typeof DEFAULT_GRADE = DEFAULT_GRADE, post: Record<string, unknown> = {};
    let tint: [number, number, number] = [1, 1, 1];
    if (shot.scene === 'street') {
      const S = this.street;
      S.update(t, camera);
      // the stall timeline's car stays hidden in the alternate timeline; the motorcade shows only while it drives past
      const real = t < 26.0;
      S.cars.forEach((car, slot) => { if (real) car.group.visible = slot === 1 && car.group.visible; else car.group.visible = t < 34.2 && car.group.visible; });
      // the portal that delivers the Traveler beside the signpost (mode out: a flash, sparks burst out)
      const pp = V(8.7, 0.16, -4.85);
      this.streetPortal.group.position.set(pp.x - 0.15, pp.y, pp.z - 0.35);
      this.streetPortal.group.rotation.y = Math.atan2(camera.position.x - pp.x, camera.position.z - pp.z);
      this.streetPortal.apply(t, portalOpen(T.now + 0.06, t, { mode: 'out', hold: 1.0, closeDur: 0.7 }));
      const focus = V(cs.tgt.x, 0, cs.tgt.z);
      S.light(this.rig.hemi, this.rig.key, this.rig.fog, focus, shot.shadow ?? 26);
      clear = S.clear(); ink = 0.62; inkFar = 120; bloom = 0.22; bloomThr = 0.95; grade = { ...DEFAULT_GRADE, ...S.grade() } as typeof DEFAULT_GRADE;
      post = { haze: { color: [0.8, 0.72, 0.7], density: 0.0012 } };
    } else if (isMap) {
      const tb = this.table;
      if (t < 27) tb.preset('real1914', MAP1_T0, MAP1_TEMPO); else tb.preset('alt1914', 0);
      tb.update(t, camera);
      this.rig.apply(MAP_MOOD, tb.focus, MAP_SHADOW, 1);
      sh.normalBias = 0.004; sh.bias = -0.0002; sh.radius = 2.5;
      if (sh.camera.near !== 40) { sh.camera.near = 40; sh.camera.far = 80; sh.camera.updateProjectionMatrix(); }
      clear = new THREE.Color(MAP_MOOD.clear); ink = MAP_MOOD.ink; inkFar = 90; bloom = MAP_MOOD.bloom; bloomThr = MAP_MOOD.bloomThr;
      grade = { ...DEFAULT_GRADE, ...MAP_MOOD.grade } as typeof DEFAULT_GRADE; (grade as { sat: number }).sat = (grade.sat ?? 1) * 0.95;
      post = { haze: { color: [0.4, 0.34, 0.5], density: 0.0 }, ca: { strength: 0.0001 } };
    } else {
      const set = this.rooms[shot.scene as 'roomN' | 'roomA'], off = OFFS[shot.scene as 'roomN' | 'roomA'];
      const ps = shot.scene === 'roomN' ? portalOpen(TAP + 0.1, t, { mode: 'in', hold: 99 }) : portalOpen(RETURN_T - 0.3, t, { mode: 'out', hold: 1.4, closeDur: 0.8 });
      set.update(t, ps);
      applyRoomLight(this.rig, set);
      this.rig.key.position.add(off); this.rig.key.target.position.add(off);
      const m = set.mood;
      clear = set.clear(); ink = m.ink; inkFar = 60; bloom = shot.id === 'S4b' ? 0.12 : m.bloom; bloomThr = m.bloomThr;
      grade = { ...DEFAULT_GRADE, ...m.grade } as typeof DEFAULT_GRADE;
      post = { haze: { color: [0.5, 0.5, 0.6], density: 0.0 } };
      tint = [m.tint[0], m.tint[1], m.tint[2]];
    }
    this.cast(shot, t, camera, tint);
    this.scene.updateMatrixWorld();
    c.setTime(camTime);
    c.view(this.scene, 1, { clear, ink, inkFar, bloom, bloomThreshold: bloomThr, focus: cs.focus, aperture: cs.aperture, post: post as never });
    void c;
    return grade;
  }

  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [], L = this.shots, D = 0.28;
    for (let i = 0; i < L.length; i++) {
      const s = L[i], inD = i > 0 ? D / 2 : 0, outD = L[i + 1] ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = clamp01((t - (s.a - inD)) / (2 * inD));
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - clamp01((t - (s.b - outD)) / (2 * outD)));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) { let k = 0; for (let i = 0; i < L.length; i++) if (L[i].a <= t) k = i; out.push([L[k], 1]); }
    return out;
  }

  frame(t: number, _fps: number, _q: number) {
    const shots = this.shotsAt(t), two = shots.length === 2, c = this.core;
    c.begin();
    const grades: (typeof DEFAULT_GRADE)[] = [];
    shots.forEach(([shot], li) => { c.setLayer(two ? li : 0); grades.push(this.renderShot(shot, t, t)); });
    c.setLayer(0);
    c.setGlitch(0, t);
    if (two) c.finish(grades[0], grades[1], shots[1][1] / Math.max(1e-6, shots[0][1] + shots[1][1]));
    else c.finish(grades[0]);
  }
  dispose() { this.core.dispose(); }
}
void ROOM_ANCHORS;

export const ww1Episode: FilmDef = {
  id: 'Ww1Episode',
  duration: DURATION,
  words: WORDS,
  voice: 'ww1/voice.mp3',
  captions: { lead: 0, size: 72, stroke: 10 },
  create: async (canvas, o) => {
    await initCharacters(staticFile('char'));
    return new Ww1Film(canvas, o);
  },
};
