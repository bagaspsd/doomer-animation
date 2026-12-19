// RunEpisode: "The Tiny Indonesian Island Worth More Than New York" (62.12 s narration, 9:16, 60 fps).
// One engine, four sets in one three.js scene: the 2026 room (ww1 room, normal variant, at x = +300), the 1667 treaty hall (at x = -7000), Pulau Run (origin) and rural Manhattan (origin);
// only the set of the current shot is visible. 20 shots cut on the words:
//   - every shot is a pure function of t: a list of eased moves of the measured velocity classes (PROF: decay / ramp / bell / drift), no handheld
//   - edits: 0.28 s dissolves (both layers keep moving) on sentence / phrase starts; whip pans ride inside two of the dissolves (island -> farm, 2026 room -> hall)
//   - characters: ONLY cast.ts actors (Traveler = the one White Wojak; Dutch, British, bored Manhattan = Gray NPCs), held still + breathing, hard 2-frame blinks, drawn at 30 fps;
//     hands that push / sign / stamp / swap are aimed at the 3D object they touch (the camera ray through the object, intersected with the sprite plane)
//   - every symbol is a physical object (islands, contract, stamp, signs, billboards, Liberty, cows); subtitles are the only flat text
// Shot table with times, words and moves: /home/user/ws/run/handoff/shotlist.md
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
import { PROF, Cls, whipInAmt, whipOutAmt, q30, makeRig, P as RigP } from '../titanic2/r11_motion';
import { createActor, drawCast, handAnchor, pose, blendPose, track, registerRunCast, type CastId, type Key, type Move, type PoseOpts } from './cast';
import { watchLight } from '../ww1/cast';
import { applyRoomLight, buildRoom, portalOpen, buildPortal, ROOM_SPOTS, RoomSet, Portal } from '../ww1/room';
import { buildHall, Hall, HALL_MOOD, HALL_OFF, HALL_SHADOW } from './hall';
import { TABLE_TOP, MAP_Y } from './hall_props';
import { Island, ISLAND_CAMS } from './island';
import { Manhattan, FARM_CAMS } from './manhattan';
import { libertyFigurine, nutmegSeed, quillProp } from './run_props';
import rawWords from '../../../story/run_words.json';

// ------------------------------------------------------------------------------------------------ words
export const WORDS: Word[] = (rawWords as { w: string; s: number; e: number }[]).map((x) => {
  const m = x.w.match(/^(.*?)([.,!?;:]*)$/)!;
  return { w: m[1], s: x.s, e: x.e, p: m[2] };
});
export const DURATION = 62.12;
/** the start of the n-th occurrence of a word (the film is cut on the words, never on raw seconds) */
const at = (w: string, n = 0) => { const h = WORDS.filter((x) => x.w === w)[n]; if (!h) throw new Error(`run: word ${w} #${n} missing`); return h.s; };

// ------------------------------------------------------------------------------------------------ the beats (seconds)
const T = {
  tiny: at('tiny', 0), york: at('New', 0), rewind: at('rewind'), dutch: at('Dutch', 0), british: at('British', 0), nutmegGold: at('nutmeg', 1), signed: at('signed'), traded: at('traded'),
  grin: at('grinning'), now: at('Now', 0), swapped: at('swapped'), gave: at('gave'), fast: at('Fast'), wentAll: at('The', 2), empire: at('Empire'), glowing: at('glowing'), yellow: at('yellow'),
  statue: at('Statue'), meanwhile: at('Meanwhile', 1), grazing: at('grazing'), zero: at('zero'), wifi: at('-Fi'),
};
const OFF_ROOM = V(300, 0, 0);
const NPC_H = 1.75; // the negotiators' billboard height (m): palms-on-table height 258/900*h; the figure stands on a hidden step behind the table
type SceneId = 'room' | 'hall' | 'island' | 'farm';

// the beats of the hall (hall-local seconds = film seconds)
const TAP = T.rewind + 0.12; // the watch tap
const H = {
  slideD: 8.7, slideDur: 1.5, // Dutch slides Manhattan to the middle ('Dutch owned ... New Amsterdam' 8.5-12.4)
  slideB: 14.5, slideBDur: 1.3, // British slides Run ('British owned Run' 14.34-15.2)
  sign0: 24.15, sign1: 25.0, // both sign ('signed the Treaty of Breda')
  stamp1: 25.78, // the stamp lands on 'traded'
  swap1: 25.95, swap1Dur: 0.8, // the islands trade sides
  holdRun: 26.5, putRun: 30.3, // the Dutch holds Run up while he grins
  flip: 30.85, flipDur: 1.1, // 'Now flip the contract'
  popPuff: 32.2, trav0: 32.38, // the Traveler pops in on 'swapped'
  swap2: 33.2, swap2Dur: 0.8, trav1: 34.1, // the secret swap, then he ducks out
  stamp2: 35.05, // 'gave the British Run instead': the second stamp lands on the swapped deal and both freeze
};
const HZ = -0.68; // the sprite plane of the cast behind the table (hall-local z)
const ss = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const inQ = (x: number) => clamp01(x) ** 2;
const win = (t: number, a: number, b: number, c: number, d: number) => ss((t - a) / (b - a)) * (1 - ss((t - c) / (d - c)));
const dutchX = (t: number) => lerp(-0.85, -0.52, ss((t - H.slideD) / 1.4));
const britX = (t: number) => lerp(0.85, 0.52, ss((t - H.slideB) / 1.4));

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
const roomCam = (name: keyof typeof ROOM_SPOTS, which: 'a' | 'b', ap = 0.1): CamState => {
  const s = ROOM_SPOTS[name], p = which === 'a' ? s.pos : s.posEnd ?? s.pos, g = which === 'a' ? s.tgt : s.tgtEnd ?? s.tgt, f = which === 'a' ? s.fov : s.fovEnd ?? s.fov;
  const pos = V(...p).add(OFF_ROOM), tgt = V(...g).add(OFF_ROOM);
  return { pos, tgt, fov: f, roll: 0, focus: pos.distanceTo(tgt), aperture: ap };
};

// ------------------------------------------------------------------------------------------------ the shots
interface Shot { a: number; b: number; scene: SceneId; cam: (t: number) => CamState; whipOut?: boolean; whipIn?: boolean; shadow?: number; id: string; note: string; size: string }
type V2 = [number, number];
const mix2 = (a: V2, b: V2, w: number): V2 => [lerp(a[0], b[0], w), lerp(a[1], b[1], w)];

export class RunFilm implements FilmEngine {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  room: RoomSet;
  portalSet: Portal | null = null;
  hall: Hall;
  island: Island;
  farm: Manhattan;
  actors: Record<string, ReturnType<typeof createActor>> = {};
  watchGlow: THREE.PointLight;
  nutmeg: THREE.Group;
  figurine: THREE.Group;
  quill: THREE.Group;
  quill2: THREE.Group;
  shots: Shot[] = [];
  private shadowDefault: { near: number; far: number; nb: number; b: number; r: number };
  private camDefault: { near: number; far: number };
  private lutSplit: THREE.Data3DTexture;
  private lutNeutral: THREE.Data3DTexture;

  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting();
    installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.lutSplit = makeLUT(LUT_PRESETS.split); this.lutNeutral = makeLUT(LUT_PRESETS.neutral);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: this.lutSplit });
    const s = this.scene;
    this.rig = new InteriorRig(s);
    this.rig.key.shadow.mapSize.set(4096, 4096);
    s.environment = studioEnv(this.core.renderer);
    s.environmentIntensity = 0.25;
    bindKit(materials);
    const sh = this.rig.key.shadow;
    this.shadowDefault = { near: sh.camera.near, far: sh.camera.far, nb: sh.normalBias, b: sh.bias, r: sh.radius };
    this.camDefault = { near: this.core.camera.near, far: this.core.camera.far };

    // ---- the sets
    const lib = makeRealLib(7);
    this.room = buildRoom('normal', { lib });
    this.room.group.position.copy(OFF_ROOM); s.add(this.room.group);
    this.portalSet = null;
    this.hall = buildHall(); s.add(this.hall.group);
    this.island = new Island(); s.add(this.island.group);
    this.farm = new Manhattan(); s.add(this.farm.group);
    this.watchGlow = new THREE.PointLight(0x3ff1ff, 0, 1.6, 2);
    s.add(this.watchGlow);
    this.buildHall();

    // ---- hand-held props
    this.nutmeg = nutmegSeed(0.07); this.figurine = libertyFigurine(0.3); this.quill = quillProp(0.32); this.quill2 = quillProp(0.32);
    s.add(this.nutmeg, this.figurine, this.quill, this.quill2);
    this.nutmeg.visible = this.figurine.visible = this.quill.visible = this.quill2.visible = false;

    // ---- the cast (cast.ts only)
    registerRunCast();
    for (const [k, id, h] of [['travR', 'traveler', 1.8], ['travH', 'traveler', 1.8], ['dutch', 'dutch', NPC_H], ['british', 'british', NPC_H], ['bored', 'bored', 1.85]] as [string, CastId, number][]) {
      const a = createActor(id, { res: 3, height: h });
      a.mesh.castShadow = false;
      this.actors[k] = a;
      s.add(a.mesh, a.blob);
      a.hide();
    }
    this.buildShots();
    this.core.collect(s);
  }

  // ---------------------------------------------------------------------------------------------- the hall's script
  private buildHall() {
    const h = this.hall;
    h.setIslands({ dutchSide: 'manhattan' });
    h.slide('manhattan', H.slideD, H.slideDur, 'offerD');
    h.slide('run', H.slideB, H.slideBDur, 'offerB');
    h.stamp(H.stamp1, { face: 'front', dx: -0.09, dz: 0.12 });
    h.swap(H.swap1, H.swap1Dur);
    h.flip(H.flip, H.flipDur);
    const trav = h.anchors.traveler.clone().setY(1.0);
    h.puff(H.popPuff, trav.clone().setZ(HALL_OFF.z + HZ + 0.3), 2.4);
    h.swap(H.swap2, H.swap2Dur, { lift: 0.24 });
    h.puff(H.trav1 + 0.55, trav.clone().setZ(HALL_OFF.z + HZ + 0.3), 2.0);
    h.stamp(H.stamp2, { face: 'back', dx: -0.09, dz: 0.1 });
    h.shake('both', H.stamp2, 1.7, 0.014);
  }

  // ---------------------------------------------------------------------------------------------- the shot list
  private buildShots() {
    const C = this.hall.camPresets, hall = this.hall, I = this.island, F = this.farm;
    const A = (x: number, y: number, z: number): [number, number, number] => [x + HALL_OFF.x, y + HALL_OFF.y, z + HALL_OFF.z];
    const pp = (aim: RigP['aim'], off: [number, number, number], fov: number, roll = 0): RigP => ({ aim, d: Math.hypot(off[0], off[2]), az: (Math.atan2(off[0], off[2]) * 180) / Math.PI, dy: off[1], fov, roll });
    const hr = (segs: { t0: number; t1: number; cls: Cls; a: RigP; b: RigP }[], t0: number, t1: number) => makeRig(segs, t0, t1, { aperture: 0.1, clampY: 0.25 });
    const isA = (w: 'manhattan' | 'run', dy: number, dz = -0.2) => (t: number): [number, number, number] => { const q = hall.islandPos(w, t); return [q.x, q.y + dy, q.z + dz]; };
    const seg = (t0: number, t1: number, cls: Cls, a: RigP, b: RigP) => [{ t0, t1, cls, a, b }];
    const L: Shot[] = [];
    const add = (s: Shot) => L.push(s);
    // ---------------- S1: the 2026 room, the hook (0 - 7.05)
    add({ id: 'R1', a: 0, b: 2.9, scene: 'room', size: 'wide', note: "'Did you know one tiny island' wide push-in, whole room, Traveler holds the nutmeg seed and the Liberty figurine, lifts the nutmeg on 'tiny'", cam: move(0, 2.9, 'decay', () => roomCam('wide', 'a'), () => roomCam('wide', 'b')) });
    add({ id: 'R2', a: 2.9, b: 5.45, scene: 'room', size: 'medium', note: "'worth more than New York City' slow push-in, he lifts the figurine on 'New York City'", cam: move(2.9, 5.45, 'drift', () => cam([OFF_ROOM.x + 1.15, 1.45, 3.2], [OFF_ROOM.x + 0.35, 1.2, 0.3], 44, 3.0, 0.12), () => cam([OFF_ROOM.x + 0.8, 1.42, 2.5], [OFF_ROOM.x + 0.38, 1.22, 0.3], 40, 2.3, 0.12)) });
    add({ id: 'R3', a: 5.45, b: 7.05, scene: 'room', size: 'close', whipOut: true, note: "'Let's rewind': pockets the props, taps the glowing watch on 'rewind' (6.24), the portal opens, the camera glides to the portal and he is zapped in", cam: move(5.45, 7.05, 'decay', () => cam([OFF_ROOM.x - 0.9, 1.35, 4.3], [OFF_ROOM.x + 0.6, 1.15, -0.2], 46, 4.6, 0.12), () => cam([OFF_ROOM.x - 0.1, 1.3, 3.3], [OFF_ROOM.x + 0.85, 1.2, -0.7], 42, 3.6, 0.12)) });
    // ---------------- S2: the real 1667 deal (7.05 - 30.5)
    add({ id: 'H1', a: 7.05, b: 8.5, scene: 'hall', size: 'wide', whipIn: true, note: "'1667': the candle-lit treaty hall, wide push-in, both negotiators standing behind the table", cam: C.widePush(7.05, 9.0) });
    add({ id: 'H2', a: 8.5, b: 11.0, scene: 'hall', size: 'medium', note: "'The Dutch owned a muddy little trading village': tracking move with Manhattan as the Dutch slides it to the middle", cam: hr(seg(8.5, 11.6, 'decay', pp(isA('manhattan', 0.55, -0.5), [-1.5, 0.35, 3.1], 50, 1.0), pp(isA('manhattan', 0.55, -0.5), [-0.8, 0.3, 2.7], 44, -0.4)), 8.5, 11.6) });
    add({ id: 'H3', a: 11.0, b: at('Meanwhile', 0), scene: 'hall', size: 'close', note: "'called New Amsterdam, today's Manhattan': close on the muddy model (huts, cows, puddles)", cam: hr(seg(11.0, 14.0, 'decay', pp(isA('manhattan', 0.2, -0.1), [0.5, 0.55, 1.9], 46, 0.8), pp(isA('manhattan', 0.2, -0.1), [0.2, 0.4, 1.55], 42, -0.4)), 11.0, 14.0) });
    add({ id: 'H4', a: at('Meanwhile', 0), b: at('a', 1), scene: 'hall', size: 'medium', note: "'Meanwhile, the British owned Run': tracking move from the right with Run as the British slides it", cam: hr(seg(at('Meanwhile', 0), 16.6, 'decay', pp(isA('run', 0.55, -0.5), [1.5, 0.35, 3.1], 50, -1.0), pp(isA('run', 0.55, -0.5), [0.8, 0.3, 2.7], 44, 0.4)), at('Meanwhile', 0), 16.6) });
    add({ id: 'H5', a: at('a', 1), b: at('Back'), scene: 'hall', size: 'close', note: "'a three kilometer nutmeg island in eastern Indonesia': close on the golden sparkling Run model", cam: hr(seg(at('a', 1), 19.6, 'decay', pp(isA('run', 0.2, -0.1), [-0.5, 0.55, 1.9], 46, -0.8), pp(isA('run', 0.2, -0.1), [-0.2, 0.4, 1.55], 42, 0.4)), at('a', 1), 19.6) });
    add({ id: 'H6', a: at('Back'), b: at('so'), scene: 'hall', size: 'close', note: "'nutmeg was worth more than gold': glide over the glowing nutmeg bowl and the gold coins", cam: hr([{ t0: at('Back'), t1: 20.9, cls: 'drift', a: pp(A(1.0, 0.95, 0.4), [-0.3, 0.8, 1.6], 46, -0.6), b: pp(A(0.9, 0.95, 0.4), [-0.2, 0.75, 1.5], 46, 0) }, { t0: 20.9, t1: 22.6, cls: 'decay', a: pp(A(0.9, 0.95, 0.4), [-0.2, 0.75, 1.5], 46, 0), b: pp(A(-0.72, 0.95, 0.45), [0.2, 0.8, 1.6], 46, 0.6) }], at('Back'), 22.6) });
    add({ id: 'H7', a: at('so'), b: T.signed, scene: 'hall', size: 'wide', note: "'so both empires sat down': wide orbit from the right, both negotiators lean over the contract", cam: hr([{ t0: at('so'), t1: 24.6, cls: 'drift', a: pp(A(0, 1.2, -0.5), [-2.2, 0.7, 5.2], 56, 0.8), b: pp(A(0, 1.15, -0.5), [-1.0, 0.5, 4.2], 50, -0.5) }], at('so'), 24.6) });
    add({ id: 'H8', a: T.signed, b: at('The', 1), scene: 'hall', size: 'close', note: "'signed the Treaty of Breda, and traded': both sign, the stamp lands on 'traded' (25.78), the islands trade sides", cam: hr(seg(T.signed, 26.9, 'decay', pp(A(-0.05, 1.12, -0.2), [0.45, 0.1, 3.3], 54, 0.6), pp(A(-0.05, 1.1, -0.2), [0.2, 0.05, 2.8], 50, -0.3)), T.signed, 26.9) });
    add({ id: 'H9', a: at('The', 1), b: 30.5, scene: 'hall', size: 'medium', note: "'The Dutch walked out grinning like geniuses': medium on the Dutch Negotiator holding the golden Run island up, smug grin; slow push then drift", cam: hr([{ t0: at('The', 1), t1: 28.4, cls: 'decay', a: pp(A(-0.3, 1.4, HZ), [1.1, 0.9, 3.6], 54, 0.8), b: pp(A(-0.4, 1.45, HZ), [0.7, 0.85, 3.1], 50, 0) }, { t0: 28.4, t1: 31.5, cls: 'drift', a: pp(A(-0.4, 1.45, HZ), [0.7, 0.85, 3.1], 50, 0), b: pp(A(-0.42, 1.5, HZ), [0.45, 0.9, 2.8], 47, -0.5) }], at('The', 1), 31.5) });
    // ---------------- S3: the flip (30.5 - 36.4)
    add({ id: 'F1', a: 30.5, b: at('What'), scene: 'hall', size: 'close', note: "'Now flip the contract': the page turns over (30.85)", cam: hr(seg(30.5, 32.6, 'decay', pp(A(0, 0.95, 0.15), [-0.5, 1.2, 1.9], 50, -1.0), pp(A(0, 0.95, 0.15), [-0.2, 1.0, 1.5], 44, 0.4)), 30.5, 32.6) });
    add({ id: 'F2', a: at('What'), b: T.gave, scene: 'hall', size: 'medium', note: "'What if they swapped the paperwork by mistake': the Traveler pops in behind the table (32.38) and swaps the islands (33.2)", cam: hr(seg(at('What'), 34.9, 'decay', pp(A(0, 1.25, -0.9), [0.5, 0.4, 3.6], 52, 0.6), pp(A(0, 1.25, -0.9), [0.15, 0.3, 3.0], 46, -0.3)), at('What'), 34.9) });
    add({ id: 'F3', a: T.gave, b: T.fast, scene: 'hall', size: 'wide', note: "'and gave the British Run instead': the stamp lands on the swapped deal (35.05), both negotiators freeze in shock", cam: hr([{ t0: T.gave, t1: 37.0, cls: 'drift', a: pp(A(0, 1.5, -0.8), [0.45, 0.0, 3.6], 56, -0.6), b: pp(A(0, 1.5, -0.8), [0.2, 0.0, 3.0], 52, 0) }], T.gave, 37.0) });
    // ---------------- S4: 2026 payoff (36.4 - 62.12)
    add({ id: 'R4', a: T.fast, b: T.wentAll, scene: 'room', size: 'medium', whipOut: true, note: "'Fast forward to 2026': back in the 2026 room, the portal flashes, the Traveler pops out and waves", cam: move(T.fast, T.wentAll + 0.3, 'decay', () => roomCam('portal', 'a'), () => roomCam('portal', 'b')) });
    add({ id: 'I1', a: T.wentAll, b: T.glowing, scene: 'island', size: 'wide', shadow: 52, whipIn: true, note: "'The British went all in': crane reveal over tiny Pulau Run (water-level start looking up at the Empire State Building, rises to frame the whole crammed island)", cam: (t) => I.cam('craneReveal', t - T.wentAll) });
    add({ id: 'I2', a: T.glowing, b: T.yellow, scene: 'island', size: 'close', shadow: 30, note: "'glowing Wall Street billboards': low slow push + orbit on the WALL ST sign", cam: (t) => I.cam('billboardGlow', t - T.glowing) });
    add({ id: 'I3', a: T.yellow, b: at('and', 2), scene: 'island', size: 'medium', shadow: 40, note: "'yellow fishing boats stuck in traffic': tracking pan alongside the boat jam", cam: (t) => I.cam('boatsTrack', t - T.yellow) });
    add({ id: 'I4', a: at('and', 2), b: T.meanwhile, scene: 'island', size: 'medium', shadow: 36, whipOut: true, note: "'a Statue of Liberty holding a giant golden nutmeg': slow push on Liberty + the nutmeg", cam: (t) => I.cam('libertyPush', t - at('and', 2)) });
    add({ id: 'M1', a: T.meanwhile, b: 58.3, scene: 'farm', size: 'wide', shadow: 40, note: "'Meanwhile, Manhattan,': the whip lands in rural Manhattan, settles into a push on the sign and the bored NPC", cam: (t) => F.cam('whipArrival', t - T.meanwhile) });
    add({ id: 'M2', a: 58.3, b: 60.5, scene: 'farm', size: 'medium', shadow: 30, note: "'dirt roads, grazing cows': tracking pan along the pasture fence with the grazing herd", cam: (t) => F.cam('cowsTrack', (t - 58.3) * 1.35) });
    add({ id: 'M3', a: 60.5, b: DURATION + 1, scene: 'farm', size: 'medium', shadow: 30, note: "'and zero Wi-Fi': the bored Gray NPC squints at the NO SIGNAL sign, arms crossed, sighs; slow push-in to the end", cam: (t) => F.cam('pushNpc', (t - 60.5) * 1.0) });
    this.shots = L;
  }
  shotList() { return this.shots.map((s) => ({ id: s.id, a: s.a, b: s.b, scene: s.scene, size: s.size, note: s.note, whip: s.whipIn ? 'whip in' : s.whipOut ? 'whip out' : '' })); }

  // ---------------------------------------------------------------------------------------------- characters
  /** draw + place one actor; feet at `feet`; tint = the set's light tint */
  private put(key: string, feet: THREE.Vector3, camera: THREE.Camera, p: ReturnType<typeof pose>, tint: [number, number, number], scale = 1) {
    this.placeOnly(key, feet, camera, tint, scale);
    drawCast(this.actors[key], p);
  }
  private placeOnly(key: string, feet: THREE.Vector3, camera: THREE.Camera, tint: [number, number, number], scale = 1) {
    const a = this.actors[key];
    a.place(feet.x, feet.y, feet.z, camera, false, {});
    a.blob.visible = false;
    a.setLight({ strength: 1 });
    a.colorMat.uniforms.uTint.value.setRGB(...tint);
    if (scale !== 1) { a.mesh.scale.x *= scale; a.mesh.scale.y = scale; }
  }
  /** feet position of a placed actor -> the sprite-frame px (feet-centre frame, y negative up) where the camera ray through world point P meets the sprite plane */
  private planePx(key: string, camera: THREE.Camera, Pw: THREE.Vector3): V2 {
    const a = this.actors[key], m = a.mesh, ry = m.rotation.y;
    const n = V(Math.sin(ry), 0, Math.cos(ry)), C = camera.position, d = Pw.clone().sub(C), den = d.dot(n);
    const sc = Math.abs(den) > 1e-6 ? m.position.clone().sub(C).dot(n) / den : 1;
    const Q = C.clone().addScaledVector(d, sc), flip = m.scale.x < 0 ? -1 : 1;
    const right = V(Math.cos(ry), 0, -Math.sin(ry)).multiplyScalar(flip), k = a.height / 900;
    return [Q.clone().sub(m.position).dot(right) / (k * Math.abs(m.scale.x)), -(Q.y - m.position.y) / k];
  }
  /** pull a hand of the pose towards a 3D point (weight w), clamped to a reach radius around the shoulder (sprite px) */
  private reach(key: string, camera: THREE.Camera, p: Record<string, unknown>, side: 'L' | 'R', Pw: THREE.Vector3, w: number, reachPx = 620) {
    if (w <= 0.001) return;
    const tg = this.planePx(key, camera, Pw), sh: V2 = [side === 'L' ? -90 : 90, -520];
    const dx = tg[0] - sh[0], dy = tg[1] - sh[1], r = Math.hypot(dx, dy), f = r > reachPx ? reachPx / r : 1;
    const t2: V2 = [sh[0] + dx * f, sh[1] + dy * f], hk = side === 'L' ? 'handL' : 'handR';
    p[hk] = mix2(p[hk] as V2, t2, ss(w));
  }
  private swapHands(p: Record<string, unknown>): Record<string, unknown> {
    const q: Record<string, unknown> = { ...p };
    q.handL = p.handR; q.handR = p.handL;
    const gl = p.gestL, gr = p.gestR; delete q.gestL; delete q.gestR; if (gr !== undefined) q.gestL = gr; if (gl !== undefined) q.gestR = gl;
    if (p.run) { const r = { ...(p.run as Record<string, unknown>) }; const gw = r.gw as { L: unknown; R: unknown } | undefined; if (gw) r.gw = { L: gw.R, R: gw.L }; q.run = r; }
    return q;
  }

  /** the actors of a shot at time t (everything else is hidden) */
  private cast(shot: Shot, t: number, camera: THREE.PerspectiveCamera, tint: [number, number, number]) {
    for (const a of Object.values(this.actors)) a.hide();
    this.nutmeg.visible = this.figurine.visible = this.quill.visible = this.quill2.visible = false;
    const tq = q30(t);
    if (shot.scene === 'room') return this.castRoom(t, tq, camera, tint);
    if (shot.scene === 'hall') return this.castHall(t, tq, camera, tint);
    if (shot.scene === 'farm') return this.castFarm(t, tq, camera, tint);
  }

  private castRoom(t: number, tq: number, camera: THREE.PerspectiveCamera, tint: [number, number, number]) {
    const an = this.room.anchors, o = OFF_ROOM, key = 'travR';
    const stand = an.stand.clone().add(o);
    if (t < 20) {
      // ---- the hook: the Traveler holds a nutmeg seed (R palm) and a tiny Liberty figurine (L palm); lifts the nutmeg on 'tiny island', the figurine on 'New York City'; pockets them and taps the watch on 'rewind'
      const lift = (a: number, b: number, c: number, d: number) => ss((t - a) / (b - a)) * (1 - ss((t - c) / (d - c)));
      const kR = lift(T.tiny - 0.1, T.tiny + 0.3, T.tiny + 1.3, T.tiny + 1.7), kL = lift(T.york - 0.12, T.york + 0.28, T.york + 0.9, T.york + 1.3);
      const kTap = ss((t - 5.55) / 0.45), pocket = ss((t - 5.5) / 0.3);
      const glow = 0.35 + 0.65 * clamp01(1 - Math.abs(t - TAP) / 0.2) + 0.25 * clamp01((t - TAP) / 0.4) * clamp01(1 - (t - TAP - 0.4) / 0.8);
      const hold = pose('traveler', 'hold', { t: tq, k: 1, face: kR > 0.3 || kL > 0.3 ? 'smug' : 'neutral', glow: 0.35 }) as Record<string, unknown>;
      hold.handR = mix2(hold.handR as V2, [100, -625], kR); hold.handL = mix2(hold.handL as V2, [-100, -630], kL);
      let p = hold as ReturnType<typeof pose>;
      if (kTap > 0) p = blendPose(p, pose('traveler', 'tap', { t: tq, k: 1, face: 'smug', glow }), kTap);
      // zapped into the portal after the tap: sucked towards it, shrinking
      const z = clamp01((t - 6.62) / 0.4), ze = z * z * (3 - 2 * z);
      const portal = an.portal.clone().add(o);
      const feet = stand.clone().lerp(V(portal.x - 0.05, 0.55, portal.z + 0.1), ze * ze);
      const sc = lerp(1, 0.12, ze);
      if (t < 7.05) {
        this.put(key, feet, camera, p, tint, sc);
        const A = this.actors[key];
        const hl = handAnchor(A, 'L'), hr = handAnchor(A, 'R');
        const chest = feet.clone().add(V(0, 1.1 * sc, 0.1));
        if (pocket < 1) {
          this.nutmeg.visible = true; this.figurine.visible = true;
          if (hr.world) this.nutmeg.position.copy(hr.world).add(V(0, 0.06, 0.07)).lerp(chest, pocket * pocket);
          if (hl.world) this.figurine.position.copy(hl.world).add(V(0, 0.015, 0.08)).lerp(chest, pocket * pocket);
          this.nutmeg.scale.setScalar(1 - pocket); this.figurine.scale.setScalar(1 - pocket);
          this.nutmeg.rotation.set(0, t * 0.9, 0.2); this.figurine.rotation.set(0, Math.sin(t * 0.7) * 0.25, 0);
          // the figurine and the seed spin a little when lifted (a pure function of t)
        }
        const wl = watchLight(A, glow);
        this.watchGlow.visible = true;
        if (wl.world) { this.watchGlow.position.copy(wl.world).add(V(0, 0, 0.12)); this.watchGlow.intensity = 0.35 * wl.intensity * (0.4 + 0.6 * glow); }
      }
      return;
    }
    // ---- 'Fast forward to 2026': back in the room, the portal flashes open, the Traveler pops out and waves
    const t0 = T.fast + 0.1, pop = outCubic((t - (t0 + 0.2)) / 0.35);
    if (t < t0 + 0.2) return;
    const portal = an.portal.clone().add(o), to = an.standOut.clone().add(o);
    const u = ss((t - (t0 + 0.2)) / 0.7);
    const feet = V(portal.x, 0.02, portal.z + 0.35).lerp(to, u);
    const k = ss((t - (t0 + 0.6)) / 0.4);
    const p = pose('traveler', 'wave', { t: tq, k, face: 'smug' });
    this.put(key, feet, camera, p, tint, 0.4 + 0.6 * pop);
  }

  private castFarm(t: number, tq: number, camera: THREE.PerspectiveCamera, tint: [number, number, number]) {
    const npc = this.farm.anchors.npc.clone();
    const keys: Key[] = [
      { t: 0, move: 'squint', o: { k: 1 } },
      { t: 57.2, ramp: 0.5, move: 'crossed', o: { k: 1 } },
      { t: 59.2, ramp: 0.5, move: 'shift', o: (u) => ({ k: clamp01(u / 1.3) }) },
      { t: 60.9, ramp: 0.3, move: 'sigh', o: (u) => ({ k: clamp01(u / 1.3) }) },
    ];
    const p = track('bored', keys, tq, { t: tq });
    this.put('bored', npc, camera, p, tint);
  }

  private castHall(t: number, tq: number, camera: THREE.PerspectiveCamera, tint: [number, number, number]) {
    const hall = this.hall, off = HALL_OFF;
    const raiseN = TABLE_TOP - (258 * NPC_H) / 900, raiseT = TABLE_TOP - (296 * 1.8) / 900;
    // ---- keys of the two negotiators and the Traveler (absolute seconds; track() eases between them, nothing snaps)
    const sm = (u: number) => ({ face: 'smug', smug: u });
    const D: Key[] = [
      { t: 0, move: 'stand', o: sm(0.3) },
      { t: H.slideD - 0.1, ramp: 0.45, move: 'slide', o: (u) => ({ dir: 1, k: ss((u - 0.25) / 1.1), ...sm(0.4) }) },
      { t: 10.45, ramp: 0.5, move: 'stand', o: sm(0.55) },
      { t: H.sign0, ramp: 0.4, move: 'sign', o: sm(0.6) },
      { t: H.stamp1 - 0.55, ramp: 0.3, move: 'stamp', o: (u) => ({ k: inQ((u - 0.3) / 0.25), tau: u - 0.55, ...sm(0.6) }) },
      { t: H.holdRun - 0.1, ramp: 0.5, move: 'triumph', o: (u) => ({ k: ss(u / 0.6), ...sm(1) }) },
      { t: H.putRun, ramp: 0.5, move: 'stand', o: sm(0.7) },
      { t: H.stamp2 - 0.9, ramp: 0.4, move: 'stamp', o: (u) => ({ k: inQ((u - 0.6) / 0.3), tau: u - 0.9, ...sm(0.6) }) },
      { t: H.stamp2, ramp: 0.1, move: 'shock', o: (u) => ({ tau: u, face: 'shock' }) },
    ];
    const B: Key[] = [
      { t: 0, move: 'stand', o: sm(0.2) },
      { t: H.slideB - 0.1, ramp: 0.45, move: 'slide', o: (u) => ({ dir: -1, k: ss((u - 0.25) / 1.1), ...sm(0.3) }) },
      { t: 16.2, ramp: 0.5, move: 'stand', o: sm(0.3) },
      { t: H.sign0, ramp: 0.4, move: 'sign', o: sm(0.3) },
      { t: H.sign1 + 0.3, ramp: 0.5, move: 'indignant', o: (u) => ({ k: ss(u / 0.6), face: 'smug' }) },
      { t: H.putRun + 1.5, ramp: 0.5, move: 'stand', o: sm(0.3) },
      { t: H.stamp2, ramp: 0.1, move: 'shock', o: (u) => ({ tau: u, face: 'shock' }) },
    ];
    const TV: Key[] = [
      { t: 0, move: 'peek', o: { k: 0 } },
      { t: H.trav0, ramp: 0.05, move: 'peek', o: (u) => ({ k: 1, face: 'smug' }) },
      { t: H.trav1 - 0.1, ramp: 0.35, move: 'wave', o: (u) => ({ k: ss(u / 0.35), face: 'smug' }) },
      { t: H.trav1 + 0.4, ramp: 0.3, move: 'peek', o: { k: 1, face: 'smug' } },
    ];
    // ---- positions
    const dx = dutchX(t), bx = britX(t);
    const fD = V(dx + off.x, raiseN, HZ + off.z), fB = V(bx + off.x, raiseN, HZ + off.z), fT = V(off.x, raiseT, HZ + 0.12 + off.z);
    const contract = hall.anchors.contract.clone(), stp = hall.stampPose(t);
    const isl = (w: 'manhattan' | 'run') => hall.islandPos(w, t);
    // ---- Dutch
    const pD = track('dutch', D, tq, { t: tq }) as unknown as Record<string, unknown>;
    // a placed actor is needed for the plane intersection: place first with a plain pose, then re-draw with the reaching hands
    this.placeOnly('dutch', fD, camera, tint);
    {
      const wSlide = win(t, H.slideD - 0.1, H.slideD + 0.3, H.slideD + H.slideDur + 0.15, H.slideD + H.slideDur + 0.55);
      const im = isl('manhattan');
      this.reach('dutch', camera, pD, 'L', im.clone().add(V(-0.1, 0.07, -0.2)), wSlide);
      this.reach('dutch', camera, pD, 'R', im.clone().add(V(0.1, 0.07, -0.2)), wSlide);
      const sg = win(t, H.sign0, H.sign0 + 0.4, H.sign1, H.sign1 + 0.3);
      const scr = V(Math.sin(t * 14) * 0.012, 0.03 + 0.004 * Math.abs(Math.sin(t * 9)), Math.cos(t * 11) * 0.01);
      this.reach('dutch', camera, pD, 'R', contract.clone().add(V(-0.08, 0.02, 0.05)).add(scr), sg);
      this.reach('dutch', camera, pD, 'L', contract.clone().add(V(-0.19, 0.01, 0.1)), sg * 0.9);
      const stw1 = win(t, H.stamp1 - 0.7, H.stamp1 - 0.35, H.stamp1 + 0.15, H.stamp1 + 0.5), stw2 = win(t, H.stamp2 - 0.7, H.stamp2 - 0.35, H.stamp2 + 0.05, H.stamp2 + 0.3);
      this.reach('dutch', camera, pD, 'R', stp.handle.clone().add(V(0, 0.02, 0.02)), Math.max(stw1, stw2));
      const hrun = ss((t - (H.holdRun - 0.1)) / 0.7) * (1 - ss((t - (H.putRun - 0.15)) / 0.5));
      this.reach('dutch', camera, pD, 'R', V(fD.x + 0.2, fD.y + 1.0, fD.z), hrun);
    }
    drawCast(this.actors.dutch, pD as ReturnType<typeof pose>);
    // ---- British
    let pB = track('british', B, tq, { t: tq }) as unknown as Record<string, unknown>;
    const swB = win(t, H.sign0 - 0.3, H.sign0 + 0.3, H.sign1 + 0.1, H.sign1 + 0.5); // he signs with the hand that is nearer to the page (the swapped-hands copy of the sign pose)
    if (swB > 0.001) pB = blendPose(pB as ReturnType<typeof pose>, this.swapHands(pB) as ReturnType<typeof pose>, ss(swB)) as unknown as Record<string, unknown>;
    this.placeOnly('british', fB, camera, tint);
    {
      const wSlide = win(t, H.slideB - 0.1, H.slideB + 0.3, H.slideB + H.slideBDur + 0.15, H.slideB + H.slideBDur + 0.55);
      const ir = isl('run');
      this.reach('british', camera, pB, 'L', ir.clone().add(V(-0.1, 0.07, -0.2)), wSlide);
      this.reach('british', camera, pB, 'R', ir.clone().add(V(0.1, 0.07, -0.2)), wSlide);
      const sg = win(t, H.sign0, H.sign0 + 0.4, H.sign1, H.sign1 + 0.3);
      const scr = V(Math.sin(t * 13 + 1) * 0.012, 0.03 + 0.004 * Math.abs(Math.sin(t * 8)), Math.cos(t * 12) * 0.01);
      this.reach('british', camera, pB, 'L', contract.clone().add(V(0.08, 0.02, 0.1)).add(scr), sg);
      this.reach('british', camera, pB, 'R', contract.clone().add(V(0.19, 0.01, 0.12)), sg * 0.9);
    }
    drawCast(this.actors.british, pB as ReturnType<typeof pose>);
    // ---- Traveler (behind the table, pops up on 'swapped')
    if (t > H.popPuff && t < H.trav1 + 1.1) {
      const up = ss((t - H.trav0) / 0.55) * (1 - ss((t - (H.trav1 + 0.4)) / 0.5));
      const pT = track('traveler', TV, tq, { t: tq }) as unknown as Record<string, unknown>;
      pT.dy = ((pT.dy as number) ?? 0) + (1 - up) * 650;
      this.placeOnly('travH', fT, camera, tint);
      const sw = win(t, H.swap2 - 0.25, H.swap2 + 0.1, H.swap2 + H.swap2Dur - 0.05, H.swap2 + H.swap2Dur + 0.3);
      this.reach('travH', camera, pT, 'L', isl('manhattan').clone().add(V(0, 0.08, -0.04)), sw);
      this.reach('travH', camera, pT, 'R', isl('run').clone().add(V(0, 0.08, -0.04)), sw);
      drawCast(this.actors.travH, pT as ReturnType<typeof pose>);
    }
    // ---- 3D things at the palms: the quill while they sign, the Run island held up by the Dutch
    const sgn = win(t, H.sign0, H.sign0 + 0.4, H.sign1, H.sign1 + 0.3);
    if (sgn > 0.02) {
      const hq = handAnchor(this.actors.dutch, 'R');
      this.quill.visible = true;
      if (hq.world) { this.quill.position.copy(hq.world).add(V(0.0, 0.0, 0.05)); this.quill.rotation.set(0, 0.2, 2.2 + 0.08 * Math.sin(t * 13)); }
      const hb = handAnchor(this.actors.british, 'L');
      this.quill2.visible = true;
      if (hb.world) { this.quill2.position.copy(hb.world).add(V(0.0, 0.0, 0.05)); this.quill2.rotation.set(0, -0.2, 0.95 + 0.08 * Math.sin(t * 12 + 1)); }
    }
    const held = ss((t - H.holdRun) / 0.7) * (1 - ss((t - (H.putRun - 0.2)) / 0.6));
    const run = hall.islands.run;
    run.group.scale.setScalar(1); run.group.rotation.x = 0;
    if (held > 0.001) {
      const hh = handAnchor(this.actors.dutch, 'R').world;
      if (hh) {
        const target = hh.clone().add(V(0.0, 0.1, 0.22)).sub(off);
        const base = run.group.position.clone();
        const arc = V(0, 0.25 * Math.sin(Math.PI * held), 0);
        run.group.position.copy(base.lerp(target, held)).add(arc);
        run.group.scale.setScalar(lerp(1, 0.85, held)); run.group.rotation.x = 0.35 * held;
      }
    }
    void MAP_Y;
  }

  // ---------------------------------------------------------------------------------------------- rendering
  private renderShot(shot: Shot, t: number, camTime: number) {
    const c = this.core, camera = c.camera;
    this.room.group.visible = shot.scene === 'room';
    this.hall.group.visible = shot.scene === 'hall';
    this.island.group.visible = shot.scene === 'island';
    this.farm.group.visible = shot.scene === 'farm';
    this.watchGlow.visible = false;
    let cs = shot.cam(t);
    const i = this.shots.indexOf(shot), nxt = this.shots[i + 1];
    let w = 0;
    if (shot.whipOut && nxt) w += whipOutAmt(t, shot.b);
    if (shot.whipIn) w -= whipInAmt(t, shot.a);
    cs = whipped(cs, w);
    camera.fov = cs.fov; camera.aspect = c.W / c.H;
    const sh = this.rig.key.shadow;
    const isHall = shot.scene === 'hall', isOut = shot.scene === 'island' || shot.scene === 'farm';
    camera.near = isHall ? 0.05 : isOut ? 0.2 : this.camDefault.near; camera.far = isHall ? 90 : isOut ? 700 : this.camDefault.far;
    camera.updateProjectionMatrix();
    camera.position.copy(cs.pos); camera.up.set(0, 1, 0); camera.lookAt(cs.tgt); if (cs.roll) camera.rotateZ(cs.roll); camera.updateMatrixWorld();
    if (!isHall) { sh.camera.near = this.shadowDefault.near; sh.camera.far = this.shadowDefault.far; sh.normalBias = this.shadowDefault.nb; sh.bias = this.shadowDefault.b; sh.radius = this.shadowDefault.r; sh.camera.updateProjectionMatrix(); }
    let clear: THREE.Color, ink = 0.7, inkFar = 90, bloom = 0.2, bloomThr = 1.0, grade: typeof DEFAULT_GRADE = DEFAULT_GRADE, post: Record<string, unknown> = {};
    let tint: [number, number, number] = [1, 1, 1];
    if (shot.scene === 'room') {
      const set = this.room;
      const ps = t < 20 ? portalOpen(TAP + 0.1, t, { mode: 'in', hold: 99 }) : portalOpen(T.fast + 0.1, t, { mode: 'out', hold: 1.4, closeDur: 0.8 });
      set.update(t, ps);
      applyRoomLight(this.rig, set);
      this.rig.key.position.add(OFF_ROOM); this.rig.key.target.position.add(OFF_ROOM);
      const m = set.mood;
      clear = set.clear(); ink = m.ink; inkFar = 60; bloom = m.bloom; bloomThr = m.bloomThr;
      grade = { ...DEFAULT_GRADE, ...m.grade } as typeof DEFAULT_GRADE;
      post = { haze: { color: [0.5, 0.5, 0.6], density: 0.0 }, lut: this.lutSplit };
      tint = [m.tint[0], m.tint[1], m.tint[2]];
    } else if (isHall) {
      const hl = this.hall;
      hl.update(t, camera);
      this.rig.apply(HALL_MOOD, hl.focus, HALL_SHADOW, 1);
      sh.normalBias = 0.004; sh.bias = -0.0002; sh.radius = 2.5;
      if (sh.camera.near !== 40) { sh.camera.near = 40; sh.camera.far = 80; sh.camera.updateProjectionMatrix(); }
      clear = new THREE.Color(HALL_MOOD.clear); ink = HALL_MOOD.ink; inkFar = 90; bloom = HALL_MOOD.bloom; bloomThr = HALL_MOOD.bloomThr;
      grade = { ...DEFAULT_GRADE, ...HALL_MOOD.grade } as typeof DEFAULT_GRADE;
      post = { haze: { color: [0.4, 0.34, 0.5], density: 0.0 }, ca: { strength: 0.0001 }, lut: this.lutSplit };
      tint = [HALL_MOOD.tint[0], HALL_MOOD.tint[1], HALL_MOOD.tint[2]];
    } else {
      const wld = shot.scene === 'island' ? this.island : this.farm;
      wld.update(t, camera);
      wld.light(this.rig.hemi, this.rig.key, this.rig.fog, new THREE.Vector3(cs.tgt.x, 0, cs.tgt.z), shot.shadow ?? 40);
      clear = wld.clear(); ink = 0.85; inkFar = 420; bloom = 0.3; bloomThr = 0.92;
      grade = { ...DEFAULT_GRADE, ...wld.grade() } as typeof DEFAULT_GRADE;
      post = { haze: { color: [0.74, 0.88, 1.0], density: 0.0005 }, ink: { silhouette: 3.0, interior: 1.5, depthRef: 40, depthPow: 0.35, minW: 0.9, maxW: 2.4 }, lut: this.lutNeutral };
      if (shot.scene === 'farm') tint = [1.04, 0.98, 0.9];
    }
    this.cast(shot, t, camera, tint);
    this.scene.updateMatrixWorld();
    c.setTime(camTime);
    c.view(this.scene, 1, { clear, ink, inkFar, bloom, bloomThreshold: bloomThr, focus: cs.focus, aperture: cs.aperture, post: post as never });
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
void ISLAND_CAMS; void FARM_CAMS; void buildPortal; void ({} as Move); void ({} as PoseOpts);

export const runEpisode: FilmDef = {
  id: 'RunEpisode',
  duration: DURATION,
  words: WORDS,
  voice: 'run/voice_t.mp3',
  captions: { lead: 0, size: 72, stroke: 10 },
  create: async (canvas, o) => {
    await initCharacters(staticFile('char'));
    return new RunFilm(canvas, o);
  },
};
