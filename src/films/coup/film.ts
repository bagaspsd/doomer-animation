// The starter film: one place, one actor, four shots (the first two joined into one camera move), 8.5 s, in a day
// look and a night look (StarterDay and StarterNight run this same file). A TEMPLATE to start a new film from: the machinery is the worked example's
// (films/mill/film.ts) cut to the minimum; the place, the actor and the shots are placeholders.
// Change for your story (marked YOURS): W (your words), the cast in the constructor, the shot list, and the light
// in looks.ts and the sets in world.ts.
// Keep: the Shot fields, the camera helpers, join(), frame()'s motion blur and dissolves, the ink pass and the grade.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Pose } from '../../engine/cast';
import { BlockActor } from '../../engine/blocky';
import { Sky } from '../../engine/sky';
import { easeInOutCubic, easeInOutSine, easeOutCubic, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { buildWorld, mapPos, MapKind, MOON_SKY, SPOT, TABLE, World } from './world';
import { BUNKER, EnvKind, Look, LOOKS, Mode, SIREN, skyLight, TRIM } from './looks';
import words from './words.json';
import { DURATION, FLIP, SIREN_ON, W, glitchAmount, worldTime, yearAt } from './beats';
import { colonelPose, generalPose, majorPose } from './performances';
import { buildDividingWall, buildFlagShutters, buildParliament, buildRingingPhone, buildRocket, buildSiren, P2_ANCHORS, Prop as P2Obj, SirenProp as SirenObj } from './props2';
import { buildPadlock } from './props';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D = 9 / 30; // a dissolve's length: 9 frames (mill round 94: the reference's are 5 to 9)
/** fov is vertical, in degrees. A 9x16 frame is 0.56 as wide as it is tall: line things up in depth, not side by side. */
export interface Cam { pos: THREE.Vector3; tgt: THREE.Vector3; fov?: number; roll?: number }

// ---------------------------------------------------------------- shots
export interface Shot {
  id: string; // a name you'll recognise in the logs
  a: number; // start and end, seconds: always from W
  b: number;
  dissolve?: boolean; // comes in on a dissolve of D (else a cut): keep them for changes of place
  look: Look;
  lookFn?: (t: number) => Look; // a look that changes inside the shot (the flip's light, the end card's alternating lights)
  cam: (t: number) => Cam;
  act?: (t: number, f: Film) => void; // place the cast (f.put) and move anything that moves
  blur?: number; // motion-blur subframes at quality 1 (default 2, raised on fast moves)
  shutter?: number; // in frames; unset = adaptive (blur only on fast moves)
  shutterMax?: number; // a ceiling on the adaptive shutter: a face stays readable through a fast move
  grade?: (t: number) => Partial<Grade>; // on top of the look's grade
  aperture?: number; // depth of field (0, the default, is off); the focus is where the camera aims
  hand?: number; // the handheld wobble's strength (1 = default, 0 = locked off)
  focus?: (t: number) => number; // a focus distance override, metres
  part?: (t: number) => Shot; // set by join(): the part on screen at t, for its look, action, lens and handheld
  mix?: (t: number) => { A: Shot; B: Shot; k: number } | null; // set by join(): inside the move, both parts and how far along
}

// ---------------------------------------------------------------- joins: two shots as one camera move
// The reference's cut rate is usually far under one cut per line (the worked example's reference 5.5 to 21 a minute;
// a starter film that cuts on every line measured 36). A join turns a cut into a camera move: shot A until `at`, then
// a move of `blend` seconds into shot B, the cast switching to B's places at `at`, inside the move's motion blur.
// What reverse-video's cut detector still counts as a cut (all found by measuring, none visible on stills):
// - a move under about 0.7 s (a 0.3 s whip measured as a hard cut): keep `blend` at 0.7 to 1.4 s;
// - the light switching in one frame inside a smooth move: here the whole look blends inside the move (every light,
//   the cast's tint, the fog, bloom, depth of field and the grade), so give each shot its own look freely;
// - someone vanishing in front of the lens when the cast switch: put the same people in both shots, or keep the
//   path clear of them (`lift` cranes the camera over heads on the way);
// - a camera that turns 100 degrees or more: a slid aim point passes under the lens and the move looks at the floor;
//   `turn` turns the camera on the short arc instead. Only where the aims are far apart: turning every join made
//   more hard cuts, not fewer.
// Check a join on the measured render (scripts/cutspots.py on its work folder, or the detector's cut list), never on
// stills: three rounds of a test film "passed" on stills a few frames apart and the detector still counted the cut.
/** Two shots as one camera move into B, centred on `at` (seconds, from W). */
function join(A: Shot, B: Shot, at: number, blend = 0.9, lift = 0, turn = false): Shot {
  const cam = (t: number): Cam => {
    if (t <= at - blend / 2) return A.cam(t);
    if (t >= at + blend / 2) return B.cam(t);
    const k = easeInOutCubic(remap(t, at - blend / 2, at + blend / 2));
    const ca = A.cam(t);
    const cb = B.cam(t);
    const pos = ca.pos.clone().lerp(cb.pos, k);
    pos.y += lift * Math.sin(Math.PI * k); // a crane over heads on the way
    const da = ca.tgt.clone().sub(ca.pos);
    const db = cb.tgt.clone().sub(cb.pos);
    let tgt = ca.tgt.clone().lerp(cb.tgt, k);
    if (turn && da.angleTo(db) > 1.75) {
      // yaw on the short arc, pitch and aim distance, from the moving camera
      const la = da.length();
      const lb = db.length();
      const ya = Math.atan2(da.x, da.z);
      let dy = Math.atan2(db.x, db.z) - ya;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const yaw = ya + dy * k;
      const pitch = lerp(Math.asin(da.y / la), Math.asin(db.y / lb), k);
      tgt = pos.clone().add(V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(lerp(la, lb, k)));
    }
    return { pos, tgt, fov: lerp(ca.fov ?? 50, cb.fov ?? 50, k), roll: lerp(ca.roll ?? 0, cb.roll ?? 0, k) };
  };
  const mix = (t: number): { A: Shot; B: Shot; k: number } | null => {
    if (Math.abs(t - at) < blend / 2) return { A, B, k: easeInOutCubic(remap(t, at - blend / 2, at + blend / 2)) };
    const x = t < at ? A : B;
    return x.mix ? x.mix(t) : null;
  };
  // a joined shot can join again: part and mix look inside
  const part = (t: number): Shot => {
    const x = t < at ? A : B;
    return x.part ? x.part(t) : x;
  };
  return { ...A, id: `${A.id} + ${B.id}`, b: B.b, dissolve: A.dissolve, cam, part, mix, blur: Math.max(A.blur ?? 2, B.blur ?? 2, 3) };
}
/** Join the shot whose id starts with `id` to the one after it, in place. */
function joinAt(L: Shot[], id: string, at: number, blend = 0.9, lift = 0, turn = false) {
  const i = L.findIndex((x) => x.id.startsWith(id));
  if (i < 0 || i + 1 >= L.length) throw new Error(`starter: no shot "${id}" with a shot after it to join`);
  L.splice(i, 2, join(L[i], L[i + 1], at, blend, lift, turn));
}

// ---------------------------------------------------------------- camera helpers. mill also has bez (a curved move),
// keyPath (one camera through many keyframes) and shake (impacts): copy them from films/mill/film.ts as you need them
/** A straight move from p0 to p1 between times a and b. */
function move(t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, ease = easeInOutCubic) {
  return p0.clone().lerp(p1, ease(remap(t, a, b)));
}
/** A slow gimbal drift: a little life in a camera that would otherwise sit still. */
function drift(p: THREE.Vector3, t: number, k = 1) {
  return p.clone().add(V(noise1(t * 0.6, 11) * 0.03 * k, noise1(t * 0.5, 12) * 0.02 * k, noise1(t * 0.55, 13) * 0.03 * k));
}
/** Handheld: a small aim and roll wobble at 2 to 6 Hz, the same angle near or far. renderShot applies it to every
 *  shot at the shot's `hand` (mill: the reference's frame-to-frame jitter is 0.5 to 2.5% of the frame's width). */
function handheld(c: Cam, t: number, k = 1) {
  const d = c.pos.distanceTo(c.tgt);
  const a = 0.006 * k;
  const yaw = (noise1(t * 2.4, 21) + 0.6 * noise1(t * 5.5, 22)) * a;
  const pitch = (noise1(t * 2.2, 23) + 0.6 * noise1(t * 4.7, 24)) * a * 0.8;
  const fw = c.tgt.clone().sub(c.pos).normalize();
  const r = fw.clone().cross(V(0, 1, 0)).normalize();
  const u = r.clone().cross(fw).normalize();
  c.tgt = c.tgt.clone().addScaledVector(r, yaw * d).addScaledVector(u, pitch * d);
  c.roll = (c.roll ?? 0) + noise1(t * 1.2, 25) * 0.005 * k;
  return c;
}

// ---------------------------------------------------------------- the word times we cut on: beats.ts (every time is a word of words.json)
const WORDS = words as Word[];
void WORDS;
export { DURATION };

const handTexCache = new Map<string, THREE.CanvasTexture>();
/** A sloped sleeve (shoulder up-and-outward, cuff down-and-inward) ending in a big mitten hand, as one flat sprite. Outward = texture right.
 *  Ink weight matches the rig; the shoulder end is left open so it tucks under the jacket. */
function handTexture(tunic: string) {
  const hit = handTexCache.get(tunic);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = 384;
  cv.height = 512;
  const c = cv.getContext('2d')!;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.lineWidth = 9;
  c.strokeStyle = '#17110e';
  // the sleeve: a thick parallelogram sloping from the shoulder (top right) to the cuff (bottom left)
  const cuffY = 330;
  c.fillStyle = tunic;
  c.beginPath();
  c.moveTo(190, 150);
  c.lineTo(384, 150);
  c.lineTo(330, cuffY);
  c.lineTo(66, cuffY);
  c.closePath();
  c.fill();
  // soft shade on the underside of the sleeve
  const g = c.createLinearGradient(66, 0, 330, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.22)');
  g.addColorStop(0.5, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(255,255,255,0.08)');
  c.fillStyle = g;
  c.fill();
  c.beginPath();
  c.moveTo(190, 150);
  c.lineTo(66, cuffY);
  c.lineTo(330, cuffY);
  c.lineTo(384, 150);
  c.stroke();
  // the mitten: one rounded shape, as wide as the cuff, four soft lobes
  const x0 = 66;
  const lw = 66;
  c.beginPath();
  c.moveTo(x0 + 4, cuffY - 6);
  c.lineTo(x0, 420);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(x0 + i * lw + 4, 500, x0 + i * lw + lw / 2, 500);
    c.quadraticCurveTo(x0 + (i + 1) * lw - 4, 500, x0 + (i + 1) * lw, 430);
  }
  c.lineTo(x0 + 4 * lw - 4, cuffY - 6);
  c.closePath();
  const hg = c.createLinearGradient(0, cuffY, 0, 500);
  hg.addColorStop(0, '#e9c081');
  hg.addColorStop(0.5, '#f4d296');
  hg.addColorStop(1, '#f7dca4');
  c.fillStyle = hg;
  c.fill();
  c.stroke();
  // faint finger creases
  c.lineWidth = 5;
  c.strokeStyle = 'rgba(120,80,40,0.55)';
  for (let i = 1; i < 4; i++) {
    c.beginPath();
    c.moveTo(x0 + i * lw, 440);
    c.lineTo(x0 + i * lw, 484);
    c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  handTexCache.set(tunic, t);
  return t;
}
const COL = SPOT.colonel.clone().add(V(0, 1.53, 0)); // the colonel's head centre
const MOSCOW = mapPos(37.6, 55.7);
const DACHA = mapPos(34.0, 44.4);

/** A camera through keyframes: eased moves between them, so a shot can fly from one thing to the next. */
function kf(t: number, keys: { t: number; pos: THREE.Vector3; tgt: THREE.Vector3; fov: number; roll?: number }[]): Cam {
  if (t <= keys[0].t) return { pos: keys[0].pos.clone(), tgt: keys[0].tgt.clone(), fov: keys[0].fov, roll: keys[0].roll ?? 0 };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b.t) {
      const k = easeInOutSine(remap(t, a.t, b.t));
      return { pos: a.pos.clone().lerp(b.pos, k), tgt: a.tgt.clone().lerp(b.tgt, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll ?? 0, b.roll ?? 0, k) };
    }
  }
  const z = keys[keys.length - 1];
  return { pos: z.pos.clone(), tgt: z.tgt.clone(), fov: z.fov, roll: z.roll ?? 0 };
}
/** An impact shake: a decaying wobble of the aim. */
function jolt(c: Cam, t: number, t0: number, amp = 0.05, decay = 5) {
  if (t < t0) return c;
  const k = amp * Math.exp(-(t - t0) * decay);
  c.tgt = c.tgt.clone().add(V(Math.sin((t - t0) * 61) * k, Math.cos((t - t0) * 53) * k * 0.8, 0));
  return c;
}


// ---------------------------------------------------------------- the looks of the beats (looks.ts has BUNKER = timeline A's room, SIREN = timeline B's)
const A_DESK: Look = { ...BUNKER, siren: 0 }; // warm desk lamp + the cool blue war-room fill
/** the colonel's nervous stretch: the same room a notch colder, a touch more contrast */
const A_NERVOUS: Look = { ...BUNKER, tint: [1.02, 1.1, 1.26], hemiSky: '#b4ccff', grade: { ...BUNKER.grade, contrast: 1.2, sat: 1.12 } };
/** the general's phone call: harsh red, flat and hard */
const A_HARSH: Look = { ...BUNKER, alert: 0.85, tint: [1.32, 0.84, 0.8], hemiSky: '#a04a4e', key: 1.25, keyColor: '#ffb08a', grade: { ...BUNKER.grade, contrast: 1.26, sat: 1.22, exposure: 1.02 } };
/** the flip: timeline A's room fades into timeline B's under the glitch */
const flipLook = (t: number): Look => blendObj(A_DESK, SIREN, smoothstep(SIREN_ON - 0.05, FLIP.b - 0.35, t)) as Look;
/** the last card: "Which world wins?": the two timelines' lights alternate, A's warm lamp and B's red siren, on every beat */
const cardLook = (t: number): Look => blendObj(A_DESK, SIREN, t < W.which + 0.25 || Math.floor((t - W.which - 0.25) * 3.4) % 2 === 1 ? 1 : 0) as Look;

// ---------------------------------------------------------------- the camera: orbits, close-ups, the props' flights
interface OKey { t: number; az: number; r: number; y: number; c: THREE.Vector3; fov: number; roll?: number }
/** An orbit through keys: azimuth (degrees round the target, 0 = from +z, the front), radius, height, target and lens all eased between keys. */
function orb(t: number, keys: OKey[]): Cam {
  const at_ = (k: OKey, o: Partial<OKey> = {}) => ({ ...k, ...o });
  let a = keys[0];
  let b = keys[0];
  let u = 0;
  if (t >= keys[keys.length - 1].t) {
    a = b = keys[keys.length - 1];
  } else if (t > keys[0].t) {
    for (let i = 0; i < keys.length - 1; i++) if (t <= keys[i + 1].t) { a = keys[i]; b = keys[i + 1]; u = easeInOutSine(remap(t, a.t, b.t)); break; }
  }
  const k = at_(a);
  const az = (lerp(a.az, b.az, u) * Math.PI) / 180;
  const r = lerp(a.r, b.r, u);
  const c = a.c.clone().lerp(b.c, u);
  k.y = lerp(a.y, b.y, u);
  return { pos: V(c.x + Math.sin(az) * r, k.y, c.z + Math.cos(az) * r), tgt: c, fov: lerp(a.fov, b.fov, u), roll: lerp(a.roll ?? 0, b.roll ?? 0, u) };
}
const TT = TABLE.top;
const TBL = V(0, TT + 0.08, -1.5); // the middle of the map table
/** The colonel's face, tight (he stands at the table's back edge, 2.5 m from the lens) */
const COLP = SPOT.colonel.clone().setZ(-2.05).setY(0.1);
const GENP = SPOT.right.clone(); // the general, behind the table at the right
const RINGP = V(1.2, TT, -1.95);
let ROCKET_H: (t: number) => number = () => 0; // set by the rocket prop: the camera follows it // the red phone, on the table in front of the general

// the props' places on the table (timeline B): the parliament sits on Moscow, the wall across the table's middle, the rocket on a pad at the right
const PARL = MOSCOW.clone().add(V(0, 0.0, 0));
const WALLP = V(0.0, TT, TABLE.z + 0.02);
const ROCKP = V(1.35, TT + 0.012, -1.25);
const SIRENP = V(-0.15, 3.3, -1.45);

// ---------------------------------------------------------------- who is where: every shot calls these (the performances are in performances.ts)
const TH = { major: '#5a5e46', colonel: '#4f5b45', general: '#454f4a' };
/** all three at the table, hands flat on the map (the target's wide): the diorama shots */
function cluster(f: Film, t: number, xs: [number, number, number] = [-0.85, 0, 0.85], k = 0.92) {
  k = k === 1 ? 0.92 : k; // k != 1 draws them with the legs cut and the arms left to the flat hand sprites on the map
  f.tableHands(xs[0], TH.major);
  f.tableHands(xs[1], TH.colonel);
  f.tableHands(xs[2], TH.general);
  f.put('major', V(xs[0], 0.1, -2.05), majorPose(t), false, k);
  f.put('colonel', V(xs[1], 0.1, -2.05), colonelPose(t), false, k);
  f.put('general', V(xs[2], 0.1, -2.05), generalPose(t), true, k);
}
/** the three standing in a row behind the table at full height (the officers' wide) */
function row3(f: Film, t: number) {
  f.put('major', SPOT.left, majorPose(t));
  f.put('colonel', SPOT.colonel, colonelPose(t));
  f.put('general', SPOT.right, generalPose(t), true);
}
const colonelCU = (f: Film, t: number) => f.put('colonel', COLP, colonelPose(t));
const generalCU = (f: Film, t: number) => f.put('general', GENP, generalPose(t, 'side'), true);

/** The shot list, locked to the words (W): every a, b and action time comes from W, never raw seconds. Cut on every speaker change. */
function shots(L: Look): Shot[] {
  void L;
  const S: Shot[] = [
    {
      // 0 to 8: the hook, the NARRATOR: a wide orbit over the red USSR map table, tightening on "this man" and pulling back for "disappears"
      id: 'N hook: orbit over the red map table',
      a: W.open, b: W.august, look: A_DESK,
      aperture: 0, hand: 0.5,
      cam: (t) => orb(t, [
        { t: 0, az: -44, r: 4.6, y: 2.6, c: V(0, 1.0, -1.9), fov: 58 },
        { t: W.man - 0.4, az: -14, r: 4.2, y: 2.2, c: V(0, 1.15, -2.0), fov: 52 },
        { t: W.yes0 + 0.3, az: 6, r: 3.3, y: 1.85, c: V(0, 1.4, -2.2), fov: 40 },
        { t: W.disappears, az: 12, r: 4.4, y: 2.5, c: V(0, 1.1, -1.9), fov: 58 },
        { t: W.august, az: 30, r: 4.6, y: 2.6, c: V(0, 1.0, -1.8), fov: 62 },
      ]),
      act: (t, f) => cluster(f, t, [-1.2, 0, 1.2], 1),
    },
    {
      // "August 1991": over the table, close above Moscow, the tanks about to arrive, the colonel watching from behind the map
      id: 'N august: low over Moscow, the colonel behind',
      a: W.august, b: W.tanks, look: A_DESK,
      aperture: 3.5, hand: 0.9, shutterMax: 0.3,
      cam: (t) => kf(t, [
        { t: W.august, pos: V(0.9, 1.25, 0.2), tgt: V(0.0, 1.45, -2.05), fov: 50 },
        { t: W.tanks, pos: V(0.5, 1.2, -0.1), tgt: V(0.0, 1.45, -2.05), fov: 44 },
      ]),
      act: (t, f) => colonelCU(f, t),
    },
    {
      // "Tanks roll into Moscow": the toy tanks drive in along the map, low and close
      id: 'N tanks roll in',
      a: W.tanks, b: W.president, look: A_DESK,
      aperture: 3, hand: 0.9, shutterMax: 0.3,
      cam: (t) => kf(t, [
        { t: W.tanks, pos: MOSCOW.clone().add(V(-0.45, 0.13, 0.28)), tgt: MOSCOW.clone().add(V(0.0, 0.03, -0.02)), fov: 42 },
        { t: W.president, pos: MOSCOW.clone().add(V(0.12, 0.1, 0.3)), tgt: MOSCOW.clone().add(V(-0.02, 0.025, -0.04)), fov: 44 },
      ]),
      act: () => {},
    },
    {
      // "the president is locked inside his holiday home": a flight down the map to the dacha and its padlock
      id: 'N locked: the dacha',
      a: W.president, b: W.ring, look: A_DESK,
      aperture: 3, hand: 0.9, shutterMax: 0.3,
      cam: (t) => kf(t, [
        { t: W.president, pos: MOSCOW.clone().add(V(0.12, 0.1, 0.3)), tgt: MOSCOW.clone().add(V(-0.02, 0.025, -0.04)), fov: 44 },
        { t: W.locked + 0.55, pos: DACHA.clone().add(V(0.07, 0.07, 0.16)), tgt: DACHA.clone().add(V(0, 0.025, 0.02)), fov: 34 },
        { t: W.ring, pos: DACHA.clone().add(V(0.03, 0.055, 0.1)), tgt: DACHA.clone().add(V(0, 0.022, 0.02)), fov: 30 },
      ]),
      act: () => {},
    },
    {
      // 14.2 the red phone rings; 15.2 the GENERAL (harsh side close-up) answers "Colonel, are your tanks in position?"
      id: 'G ring: the general and the red phone',
      a: W.ring, b: W.storm - 0.2, look: A_HARSH,
      aperture: 3, hand: 1.0, shutterMax: 0.25,
      cam: (t) => kf(t, [
        { t: W.ring, pos: V(0.5, 1.7, 0.1), tgt: V(1.25, 1.2, -2.6), fov: 44 },
        { t: W.general, pos: V(0.7, 1.7, -0.1), tgt: V(1.3, 1.42, -2.7), fov: 40 },
        { t: W.storm - 0.2, pos: V(0.8, 1.66, -0.4), tgt: V(1.32, 1.46, -2.75), fov: 36 },
      ]),
      act: (t, f) => generalCU(f, t),
    },
    {
      // "Storm the parliament. Now!": snap in, a jolt on "now"
      id: 'G storm: snap in',
      a: W.storm - 0.2, b: W.sir - 0.22, look: A_HARSH,
      aperture: 3, hand: 1.3, shutterMax: 0.25,
      cam: (t) => {
        const z = easeSnap(remap(t, W.storm - 0.15, W.storm + 0.05));
        const c = kf(t, [
          { t: W.storm - 0.2, pos: V(0.8, 1.66, -0.4), tgt: V(1.32, 1.46, -2.75), fov: 36 },
          { t: W.sir - 0.22, pos: V(0.9, 1.64, -0.6), tgt: V(1.32, 1.46, -2.75), fov: 30 },
        ]);
        c.fov = lerp(c.fov ?? 22, 19, z * 0.8);
        return jolt(jolt(c, t, W.storm, 0.03, 7), t, W.now1, 0.05, 8);
      },
      act: (t, f) => generalCU(f, t),
    },
    {
      // 19.0 the COLONEL, tight: "Sir, there are thousands of civilians outside that building. If we fire..." nervous, sweating
      id: 'C sir: the colonel, nervous close-up',
      a: W.sir - 0.22, b: W.thats, look: A_NERVOUS,
      aperture: 3, shutterMax: 0.25, hand: 1.3,
      cam: (t) => kf(t, [
        { t: W.sir - 0.22, pos: V(0.4, 1.62, -0.35), tgt: V(0.0, 1.45, -2.75), fov: 40 },
        { t: W.fire, pos: V(0.28, 1.6, -0.55), tgt: V(0.0, 1.45, -2.75), fov: 36 },
        { t: W.thats, pos: V(0.22, 1.6, -0.75), tgt: V(0.0, 1.45, -2.75), fov: 32 },
      ]),
      act: (t, f) => colonelCU(f, t),
    },
    {
      // 23.6 the GENERAL again: "That's an order, not a debate. Do it!" from the other side, lower, slamming
      id: 'G order: the general again',
      a: W.thats, b: W.looks, look: A_HARSH,
      aperture: 3, hand: 1.3, shutterMax: 0.25,
      cam: (t) => jolt(kf(t, [
        { t: W.thats, pos: V(2.35, 1.35, -0.3), tgt: V(1.32, 1.5, -2.75), fov: 30 },
        { t: W.doit, pos: V(2.1, 1.38, -0.6), tgt: V(1.32, 1.5, -2.75), fov: 26 },
        { t: W.looks, pos: V(2.0, 1.4, -0.75), tgt: V(1.32, 1.5, -2.75), fov: 30 },
      ]), t, W.doit, 0.06, 8),
      act: (t, f) => generalCU(f, t),
    },
    {
      // 26.2 the narrator: "The Colonel looks at his hand on the switch": the colonel, tight, his eyes drop; the sweat, the breath
      id: 'C switch: the colonel looks at his hand',
      a: W.looks, b: W.no - 0.2, look: A_NERVOUS,
      aperture: 3, shutterMax: 0.25, hand: 1.0,
      cam: (t) => kf(t, [
        { t: W.looks, pos: V(-0.35, 1.55, -0.2), tgt: V(0.0, 1.45, -2.75), fov: 36 },
        { t: W.switch, pos: V(-0.2, 1.52, -0.25), tgt: V(0.0, 1.45, -2.75), fov: 34 },
        { t: W.breath, pos: V(-0.06, 1.55, -0.3), tgt: V(0.0, 1.45, -2.75), fov: 32 },
        { t: W.no - 0.2, pos: V(0.0, 1.55, -0.3), tgt: V(0.0, 1.45, -2.75), fov: 31 },
      ]),
      act: (t, f) => colonelCU(f, t),
    },
    {
      // 30.3 "No. Stand down.": the snap, a jolt
      id: 'C no: the colonel says no',
      a: W.no - 0.2, b: W.dies, look: A_NERVOUS,
      aperture: 3, shutterMax: 0.25, hand: 1.2,
      cam: (t) => {
        const z = easeSnap(remap(t, W.no - 0.12, W.no + 0.1));
        const c = kf(t, [
          { t: W.no - 0.2, pos: V(0.0, 1.55, -0.3), tgt: V(0.0, 1.45, -2.75), fov: 31 },
          { t: W.dies, pos: V(0.3, 1.58, -0.2), tgt: V(0.0, 1.45, -2.75), fov: 38 },
        ]);
        c.fov = lerp(c.fov ?? 31, 25, z * (1 - smoothstep(W.no + 0.3, W.down + 0.2, t)));
        return jolt(c, t, W.no, 0.04, 7);
      },
      act: (t, f) => colonelCU(f, t),
    },
    {
      // 32.4 "The order dies": the green tanks HALT, the holiday house DROPS with a golden padlock (CLANG)
      id: 'N dies: the tanks halt, the house drops',
      a: W.dies, b: W.three + 0.5, look: A_DESK,
      aperture: 2.5, hand: 0.8, shutterMax: 0.3,
      cam: (t) => jolt(jolt(kf(t, [
        { t: W.dies, pos: DACHA.clone().add(V(0.32, 0.55, 0.55)), tgt: DACHA.clone().add(V(0, 0.4, 0)), fov: 50 },
        { t: W.dies + 0.45, pos: DACHA.clone().add(V(0.2, 0.2, 0.36)), tgt: DACHA.clone().add(V(0, 0.05, 0)), fov: 42 },
        { t: W.three + 0.5, pos: DACHA.clone().add(V(0.12, 0.12, 0.26)), tgt: DACHA.clone().add(V(0, 0.04, 0)), fov: 38 },
      ]), t, W.dies + 0.4, 0.03, 9), t, W.dies + 0.78, 0.04, 10),
      act: () => {},
    },
    {
      // "Three days later the coup collapses": the tanks reverse out of Moscow, a crane up
      id: 'N three: the tanks pull back',
      a: W.three + 0.5, b: W.christmas, look: A_DESK,
      aperture: 3, hand: 1.0, shutterMax: 0.3,
      cam: (t) => kf(t, [
        { t: W.three + 0.5, pos: MOSCOW.clone().add(V(-0.2, 0.22, 0.38)), tgt: MOSCOW.clone().add(V(0.02, 0.0, 0.0)), fov: 42 },
        { t: W.christmas, pos: MOSCOW.clone().add(V(0.25, 0.55, 0.8)), tgt: MOSCOW.clone().add(V(0.0, 0.0, -0.05)), fov: 48 },
      ]),
      act: () => {},
    },
    {
      // "By Christmas ... shatters into 15 brand-new countries": a flight to the board of flags on the wall; they light up one by one
      id: 'N christmas: the 15 flags light up',
      a: W.christmas, b: W.flip, look: A_DESK,
      aperture: 0, hand: 0.7, shutterMax: 0.3,
      cam: (t) => kf(t, [
        { t: W.christmas, pos: V(0.4, 2.1, 0.3), tgt: V(-1.6, 1.4, -2.2), fov: 52 },
        { t: W.shatters - 0.3, pos: V(-0.55, 2.02, -1.7), tgt: V(-4.12, 2.0, -2.0), fov: 40 },
        { t: W.countries, pos: V(-0.95, 2.0, -1.9), tgt: V(-4.12, 2.0, -2.0), fov: 38 },
        { t: W.flip, pos: V(-1.15, 2.0, -1.95), tgt: V(-4.12, 2.0, -2.0), fov: 36 },
      ]),
      act: () => {},
    },
    {
      // 41.1 THE FLIP: "now rewind the clock": VHS rewind + chromatic glitch; the world runs backwards; the room's light turns to the siren
      id: 'FLIP: rewind the clock',
      a: W.flip, b: W.he - 0.05, look: A_DESK, lookFn: flipLook,
      aperture: 0, hand: 1.2, shutterMax: 0.3,
      cam: (t) => orb(t, [
        { t: W.flip, az: -30, r: 3.4, y: 2.3, c: V(0, 1.0, -1.6), fov: 56 },
        { t: FLIP.b, az: 5, r: 3.0, y: 2.0, c: V(0, 1.05, -1.7), fov: 50 },
        { t: W.he - 0.05, az: 22, r: 2.8, y: 1.9, c: V(0.0, 1.2, -2.0), fov: 44 },
      ]),
      act: (t, f) => cluster(f, t, [-1.1, 0, 1.1], 1),
    },
    {
      // 44.1 the COLONEL, cold: "What if he answered differently?" "Yes, sir. Moving in now." the stare does not move; the siren sweeps his face
      id: 'C cold: the stare',
      a: W.he - 0.05, b: W.coup - 0.42, look: SIREN,
      aperture: 3, shutterMax: 0.25, hand: 0.35,
      cam: (t) => kf(t, [
        { t: W.he - 0.05, pos: V(0.0, 1.55, -0.1), tgt: V(0.0, 1.45, -2.75), fov: 40 },
        { t: W.coup - 0.42, pos: V(0.0, 1.55, -0.3), tgt: V(0.0, 1.45, -2.75), fov: 36 },
      ]),
      act: (t, f) => colonelCU(f, t),
    },
    {
      // 47.1 "The coup holds": the parliament on Moscow, ringed by firing tanks
      id: 'N holds: the parliament and the firing tanks',
      a: W.coup - 0.42, b: W.fifteen2 - 0.2, look: SIREN,
      aperture: 2.5, hand: 0.8, shutterMax: 0.3,
      cam: (t) => orb(t, [
        { t: W.coup - 0.42, az: -35, r: 1.3, y: 1.45, c: PARL.clone().add(V(0, 0.06, 0)), fov: 46 },
        { t: W.holds + 0.5, az: 0, r: 1.15, y: 1.3, c: PARL.clone().add(V(0, 0.06, 0)), fov: 44 },
        { t: W.fifteen2 - 0.2, az: 30, r: 1.25, y: 1.4, c: PARL.clone().add(V(0, 0.06, 0)), fov: 46 },
      ]),
      act: () => {},
    },
    {
      // 49.1 "Those 15 new flags? Never raised": red shutters slide down over the flag board
      id: 'N flags: the shutters come down',
      a: W.fifteen2 - 0.2, b: W.look, look: SIREN,
      aperture: 0, hand: 0.6, shutterMax: 0.3,
      cam: (t) => kf(t, [
        { t: W.fifteen2 - 0.2, pos: V(-0.9, 2.05, -1.0), tgt: V(-4.12, 2.0, -2.0), fov: 40 },
        { t: W.never, pos: V(-1.2, 2.02, -1.5), tgt: V(-4.12, 2.0, -2.0), fov: 38 },
        { t: W.look, pos: V(-1.4, 2.0, -1.8), tgt: V(-4.12, 2.0, -2.0), fov: 37 },
      ]),
      act: () => {},
    },
    {
      // 51.4 "Look at the map. It stays locked in red.": a slow drift down over the red table
      id: 'N map: locked in red',
      a: W.look, b: W.y1995, look: SIREN,
      aperture: 0, hand: 0.6,
      cam: (t) => orb(t, [
        { t: W.look, az: 28, r: 2.2, y: 2.8, c: V(0, TT - 0.1, -1.3), fov: 58 },
        { t: W.stays, az: 8, r: 2.0, y: 2.5, c: V(0.1, TT - 0.1, -1.3), fov: 56 },
        { t: W.y1995, az: -6, r: 1.9, y: 2.2, c: V(0.0, TT, -1.4), fov: 54 },
      ]),
      act: (t, f) => cluster(f, t, [-1.2, 0, 1.2], 1),
    },
    {
      // 54.4 "1995": the dividing wall pops up across the map table with the wifi icon on it
      id: 'N 1995: the wall',
      a: W.y1995, b: W.cold, look: SIREN,
      aperture: 0, hand: 0.7,
      cam: (t) => orb(t, [
        { t: W.y1995, az: -4, r: 1.7, y: 1.4, c: V(0, TT + 0.2, -1.5), fov: 50 },
        { t: W.cold, az: 14, r: 1.6, y: 1.3, c: V(0, TT + 0.2, -1.5), fov: 46 },
      ]),
      act: () => {},
    },
    {
      // "the Cold War never ends": orbit round the wall
      id: 'N cold war: round the wall',
      a: W.cold, b: W.y2005, look: SIREN,
      aperture: 0, hand: 0.7,
      cam: (t) => orb(t, [
        { t: W.cold, az: 14, r: 2.0, y: 1.5, c: V(0, TT + 0.3, -1.5), fov: 46 },
        { t: W.y2005, az: 58, r: 2.2, y: 1.7, c: V(0, TT + 0.3, -1.5), fov: 48 },
      ]),
      act: () => {},
    },
    {
      // "2005 ... the Internet splits in half": close on the icon as it breaks
      id: 'N 2005: the wifi splits',
      a: W.y2005, b: W.half + 0.5, look: SIREN,
      aperture: 2, hand: 0.8,
      cam: (t) => kf(t, [
        { t: W.y2005, pos: V(0.6, TT + 0.55, -0.2), tgt: V(0.0, TT + 0.2, -1.5), fov: 46 },
        { t: W.internet, pos: V(0.3, TT + 0.34, -0.3), tgt: V(0.0, TT + 0.2, -1.5), fov: 46 },
        { t: W.half + 0.5, pos: V(0.2, TT + 0.32, -0.35), tgt: V(0.0, TT + 0.2, -1.5), fov: 44 },
      ]),
      act: () => {},
    },
    {
      // "No global YouTube, no worldwide servers": the wall and the cracked icon, a slow orbit
      id: 'N no youtube: the cracked wall',
      a: W.half + 0.5, b: W.y2026 - 0.2, look: SIREN,
      aperture: 0, hand: 0.7,
      cam: (t) => orb(t, [
        { t: W.half + 0.5, az: -35, r: 2.1, y: 1.6, c: V(0, TT + 0.32, -1.5), fov: 46 },
        { t: W.y2026 - 0.2, az: 12, r: 2.4, y: 1.8, c: V(0.2, TT + 0.3, -1.6), fov: 50 },
      ]),
      act: () => {},
    },
    {
      // 65.9 "2026": a low shot at the rocket on its pad; it ignites
      id: 'N 2026: the rocket pad',
      a: W.y2026 - 0.2, b: W.superpowers - 0.3, look: SIREN,
      aperture: 2, hand: 0.8,
      cam: (t) => kf(t, [
        { t: W.y2026 - 0.2, pos: ROCKP.clone().add(V(-0.7, 0.3, 0.9)), tgt: ROCKP.clone().add(V(0, 0.2, 0)), fov: 46 },
        { t: W.superpowers - 0.9, pos: ROCKP.clone().add(V(-0.5, 0.2, 0.75)), tgt: ROCKP.clone().add(V(0, 0.25, 0)), fov: 46 },
        { t: W.superpowers - 0.3, pos: ROCKP.clone().add(V(-0.55, 0.22, 1.0)), tgt: ROCKP.clone().add(V(0, 0.2, 0)), fov: 46 },
      ]),
      act: () => {},
    },
    {
      // 67.4 the rocket launches: the camera tilts up with it into the dark
      id: 'N launching: the rocket climbs',
      a: W.superpowers - 0.3, b: W.one, look: SIREN,
      aperture: 0, hand: 0.9, shutterMax: 0.4,
      cam: (t) => {
        // follows the rocket up (props2's heightAt), then settles on the wide
        const h = ROCKET_H(t);
        const k = remap(t, W.exist, W.one);
        const c: Cam = { pos: ROCKP.clone().add(V(-0.55 - h * 0.05, 0.22 + h * 0.3, 1.0 + h * 0.35)), tgt: ROCKP.clone().add(V(0, 0.2 + h * 0.95, 0)), fov: 44 + h * 4 };
        const e = easeInOutCubic(k);
        c.pos.lerp(V(0.2, 1.5, 0.6), e);
        c.tgt.lerp(V(0.4, 2.0, -1.6), e);
        return c;
      },
      act: () => {},
    },
    {
      // 73.6 "One word changed everything.": the wide again, the room in red
      id: 'N one word: the wide',
      a: W.one, b: W.no2 - 0.15, look: SIREN,
      aperture: 0, hand: 0.6,
      cam: (t) => orb(t, [
        { t: W.one, az: 30, r: 4.6, y: 2.6, c: V(0, 1.05, -1.9), fov: 58 },
        { t: W.no2 - 0.15, az: 4, r: 3.6, y: 1.9, c: V(0, 1.3, -2.1), fov: 46 },
      ]),
      act: (t, f) => cluster(f, t, [-1.2, 0, 1.2], 1),
    },
    {
      // 76.8 "One quiet no, in a dark room, saved our timeline": the colonel, cold stare, again
      id: 'C cold again: the stare',
      a: W.no2 - 0.15, b: W.or, look: SIREN,
      aperture: 3, shutterMax: 0.25, hand: 0.35,
      cam: (t) => kf(t, [
        { t: W.no2 - 0.15, pos: V(0.0, 1.55, -0.1), tgt: V(0.0, 1.45, -2.75), fov: 40 },
        { t: W.or, pos: V(0.0, 1.55, -0.3), tgt: V(0.0, 1.45, -2.75), fov: 36 },
      ]),
      act: (t, f) => colonelCU(f, t),
    },
    {
      // 80.4 "Or did it?": the stare cracks at the corner of his mouth; the camera slides away
      id: 'C or did it',
      a: W.or, b: W.which, look: SIREN,
      aperture: 3, shutterMax: 0.25, hand: 0.5,
      cam: (t) => kf(t, [
        { t: W.or, pos: V(0.0, 1.55, -0.3), tgt: V(0.0, 1.45, -2.75), fov: 36 },
        { t: W.which, pos: V(0.2, 1.55, 0.4), tgt: V(0.0, 1.45, -2.75), fov: 34 },
      ]),
      act: (t, f) => colonelCU(f, t),
    },
    {
      // 81.6 "Which world wins?": the card: a pull-back, the two timelines' lights alternating
      id: 'N which: the end card',
      a: W.which, b: W.end, look: SIREN, lookFn: cardLook,
      aperture: 0, hand: 0.5,
      cam: (t) => orb(t, [
        { t: W.which, az: 0, r: 4.2, y: 1.9, c: V(0, 1.25, -2.0), fov: 48 },
        { t: W.end + 0.3, az: 0, r: 6.6, y: 2.2, c: V(0, 1.3, -2.0), fov: 54 },
      ]),
      act: (t, f) => cluster(f, t, [-1.2, 0, 1.2], 1),
    },
  ];
  return S;
}

/** Blend two looks (or grades) k of the way from a to b: numbers, number arrays, '#rrggbb' colours and Vector3s blend,
 *  plain objects (the sky) blend field by field, everything else (envKind, the shadow box) switches at halfway. */
function blendObj(a: object, b: object, k: number): object {
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  const o: Record<string, unknown> = { ...(k < 0.5 ? A : B) };
  for (const key of Object.keys(B)) {
    const x = A[key];
    const y = B[key];
    if (typeof x === 'number' && typeof y === 'number') o[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y) && key !== 'shadow') o[key] = y.map((v: number, i: number) => lerp(x[i] as number, v, k));
    else if (typeof x === 'string' && typeof y === 'string' && /^#[0-9a-f]{6}$/i.test(x) && /^#[0-9a-f]{6}$/i.test(y)) o[key] = '#' + new THREE.Color(x).lerp(new THREE.Color(y), k).getHexString();
    else if (x instanceof THREE.Vector3 && y instanceof THREE.Vector3) o[key] = x.clone().lerp(y, k).normalize();
    else if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !(x instanceof THREE.Vector3)) o[key] = blendObj(x, y, k);
  }
  return o;
}

// ---------------------------------------------------------------- the film
type Who = 'colonel' | 'major' | 'general';

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<Who, BlockActor>;
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  env: Record<EnvKind, THREE.Texture>;
  readonly shots: Shot[];
  private trim: Partial<Grade>;
  private placed = new Set<Who>();
  private tableHandMeshes: THREE.Mesh[] = [];
  private handsUsed = 0;
  /** Two mitten hands resting on the table in front of a character at table x: call from act (hidden again every frame). */
  tableHands(x: number, tunic: string, side = 0.26, z = -1.9) {
    for (const sg of [-1, 1]) {
      const m = this.tableHandMeshes[this.handsUsed++ % this.tableHandMeshes.length];
      m.visible = true;
      m.position.set(x + sg * side, TABLE.top + 0.262, z);
      m.rotation.z = 0;
      m.scale.x = sg;
      (m.material as THREE.MeshBasicMaterial).map = handTexture(tunic);
      (m.userData.normalMaterial as THREE.MeshBasicMaterial).map = handTexture(tunic);
    }
  }
  private redraw = true;
  private curT = 0;
  private probeCams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, mode: Mode) {
    return new Film(canvas, o, mode);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, mode: Mode) {
    this.core = new Core(canvas, o);
    this.shots = shots(LOOKS[mode]);
    this.trim = TRIM[mode];
    this.env = skyLight(this.core.renderer);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(4096, 4096);
    this.key.shadow.bias = -0.0003;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 140;
    this.sky.mat.uniforms.uMoonDir.value.copy(MOON_SKY);
    this.world = buildWorld(s);
    // YOURS: the cast. Design your own (engine.md, "The cast"): colours, hat, hair, height, extras and a seed
    this.cast = {
      // the sheet's officer is the colonel exactly: olive jacket and trousers, red band, gold board, brown belt
      colonel: new BlockActor({ tunic: '#4f5b45', trousers: '#4f5b45', shirt: '#d9d1b6', tie: '#1c1a16', hat: 'cap', hatColor: '#4a5642', band: '#b3282b', tabs: '#b3282b', epaulette: '#d9a93c', aiguillette: true, belt: '#5e3b22', height: 1.7, seed: 31 }),
      // the other two wear the same uniform in their own rank: a bespectacled major in a side cap, a general in a grey fur hat
      major: new BlockActor({ tunic: '#5a5e46', trousers: '#454a39', shirt: '#d9d1b6', tie: '#2a2418', hat: 'flatcap', hatColor: '#4f5a44', hair: '#3a2a20', tabs: '#b3282b', epaulette: '#c9a23c', belt: '#4a3626', height: 1.78, seed: 32 }),
      general: new BlockActor({ tunic: '#454f4a', trousers: '#2f3a46', shirt: '#d9d1b6', tie: '#1c1a16', hat: 'beanie', hatColor: '#8d8a84', band: '#b3282b', tabs: '#b3282b', epaulette: '#e0b84a', aiguillette: true, medals: true, brow: '#6a6560', belt: '#3a2c20', height: 1.64, seed: 33 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    // the officers' hands resting on the tabletop: flat sprites standing on the map in front of each of them (the body sprite
    // stands behind the table, so its own hands could never show over the table edge)
    for (const [i, tunic] of ['#5a5e46', '#4f5b45', '#454f4a', '#5a5e46', '#4f5b45', '#454f4a'].entries()) {
      void i;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.41, 0.547), new THREE.MeshBasicMaterial({ map: handTexture(tunic), transparent: false, alphaTest: 0.5, side: THREE.DoubleSide }));
      m.visible = false;
      m.castShadow = false;
      m.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1), map: handTexture(tunic), alphaTest: 0.5, side: THREE.DoubleSide });
      s.add(m);
      this.tableHandMeshes.push(m);
    }
    // ---- the golden padlock that drops onto the holiday house (timeline A, "the order dies")
    this.padlock = buildPadlock(4.4);
    this.padlock.visible = false;
    s.add(this.padlock);
    this.padlock.traverse((o) => { o.castShadow = true; });
    // ---- props2.ts (r7_props): every builder returns { group, update(t), dispose() }, a pure function of film time. ALL calls are here.
    const A = P2_ANCHORS;
    this.parlWrap = new THREE.Group();
    this.parlWrap.position.copy(PARL);
    const parl = buildParliament({ pos: [0, 0, 0], scale: 1, tFire0: 47.2, tFire1: W.fifteen2 - 0.1 });
    this.parlWrap.add(parl.group);
    this.wallWrap = new THREE.Group();
    const wall = buildDividingWall({ ...A.wall, pos: [A.wall.pos[0], 0, A.wall.pos[2]], tUp0: W.y1995, tUp1: W.y1995 + 0.6, tSplit: W.internet });
    this.wallWrap.position.set(0, A.wall.pos[1], 0);
    this.wallWrap.add(wall.group);
    const shutters = buildFlagShutters({ ...A.shutters, tDrop0: 49.13, tDrop1: 50.68 });
    const shWrap = shutters.group;
    const rocket = buildRocket({ ...A.rocket, tLaunch: 67.4, tEnd: 72.4, apex: 2.3 });
    ROCKET_H = (t: number) => rocket.heightAt(t);
    const phone = buildRingingPhone({ pos: [RINGP.x, RINGP.y, RINGP.z], rotY: -0.5, tRing0: W.ring, tRing1: W.ring + 0.55 });
    const siren = buildSiren({ ...A.siren, tOn: SIREN_ON, tOff: W.end + 1 });
    this.p2 = { parliament: parl, shutters, wall, rocket, phone, siren };
    s.add(this.parlWrap, this.wallWrap, shWrap, rocket.group, phone.group, siren.group);
    // smoke and dust are translucent: register them as veils so the ink lines of whatever is behind fade out under them
    for (const o of [this.parlWrap, rocket.group, shWrap, this.wallWrap, phone.group]) {
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        const mat = m.material as THREE.Material | undefined;
        if (m.isMesh && mat && mat.transparent && mat.blending !== THREE.AdditiveBlending && !(m.layers.isEnabled(0)) && mat.depthWrite === false) {
          m.layers.enable(3);
          this.core.veils.push(m as unknown as THREE.Points);
        }
      });
    }
    this.core.collect(s); // last: every mesh built so far gets its normal material for the ink pass
  }
  private padlock: THREE.Group;
  private parlWrap: THREE.Group;
  private wallWrap: THREE.Group;
  private p2: { parliament: P2Obj; shutters: P2Obj; wall: P2Obj; rocket: P2Obj; phone: P2Obj; siren: SirenObj };

  /** Place a character with its feet at p, facing the camera, in a Pose (engine/cast.ts: face, arms, turn, walk, talk). */
  put(who: Who, p: THREE.Vector3, pose: Pose, flip = false, k = 1, over = false) {
    const a = this.cast[who];
    a.place(p.x, p.y, p.z, this.core.camera, flip);
    // k: the character stands nearer the camera than its mark (over the table, hands on the map): scale it back so it keeps its size on screen
    if (k !== 1) a.mesh.scale.set((flip ? -1 : 1) * k, k, 1);
    // over: drawn on top of the table (no depth test), so the hands rest on the map in front of the table edge
    if (this.redraw) a.draw(k !== 1 ? { ...this.alive(who, pose), cut: 770, noArms: this.handsUsed > 0 } : this.alive(who, pose)); // drawn once a frame, not per motion-blur subframe
    this.placed.add(who);
  }

  /** Nobody is ever still, and that is acting.ts's job now (perform() layers breathing, weight shift, glances and seeded blinks
   *  into every pose), so the pose goes through untouched. */
  private alive(_who: Who, pose: Pose): Pose {
    return pose;
  }

  /** The shots on screen at t and their weights (two during a dissolve). */
  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    const S = this.shots;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      const inD = s.dissolve ? D / 2 : 0;
      const outD = S[i + 1]?.dissolve ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) out.push([S[S.length - 1], 1]);
    return out;
  }

  private setLook(look: Look, cam: Cam) {
    const s = this.scene;
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    s.environment = this.env[look.envKind];
    s.environmentIntensity = look.env;
    this.key.color.set(look.keyColor);
    this.key.intensity = look.key;
    const [cx, cz, half] = look.shadow;
    this.key.target.position.set(cx, 0, cz);
    this.key.position.set(cx, 0, cz).addScaledVector(look.keyDir, 60);
    const sc = this.key.shadow.camera;
    if (sc.right !== half) {
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(look.fog);
    this.fog.density = look.fogDensity;
    const u = this.sky.mat.uniforms;
    const k = look.sky;
    u.uTop.value.set(k.top);
    u.uHorizon.value.set(k.horizon);
    u.uBottom.value.set(k.bottom);
    u.uCloudCol.value.set(k.cloudCol);
    [u.uClouds.value, u.uStars.value, u.uMoon.value, u.uBands.value, u.uRanges.value] = [k.clouds, k.stars, k.moon, k.bands, 0];
    this.sky.mesh.position.copy(cam.pos); // the dome follows the camera: it's at infinity
    // the set's practicals (YOURS: whatever your set lights up)
    const w = this.world;
    w.pendant.intensity = 2.6 * look.lamp;
    w.pendantShade.emissiveIntensity = 0.45 * look.lamp;
    w.desk.intensity = 2.6 * look.lamp;
    w.deskShade.emissiveIntensity = 1.5 * look.lamp;
    w.radarGlow.intensity = 1.2 * (0.12 + 0.88 * look.lamp); // the scope's green spill follows the room lamps (it swamped the siren room)
    const flick = 0.55 + 0.45 * Math.sin(this.curT * 7.5);
    w.alert.intensity = 40 * (look.alert ?? 0) * flick;
    w.alertBulb.emissiveIntensity = 4 * (look.alert ?? 0) * flick;
    for (const m of w.screens) m.emissiveIntensity = 1.7 * (look.panels ?? 1);
    // the siren's strength follows the look (A's rooms keep it at 0); its beam sweeps the sprite figures as a red pulse
    const sk = look.siren ?? 1;
    this.p2.siren.light.intensity *= sk;
    this.p2.siren.fill.intensity *= sk;
    const pulse = sk * (this.curT >= SIREN_ON ? 0.5 + 0.5 * Math.cos((this.curT - SIREN_ON) * 2.6 * Math.PI * 2) : 0);
    for (const a of Object.values(this.cast)) {
      (a.colorMat.uniforms.uTint.value as THREE.Color).setRGB(look.tint[0] * (1 + 0.3 * pulse), look.tint[1] * (1 - 0.1 * pulse), look.tint[2] * (1 - 0.1 * pulse));
      (a.colorMat.uniforms.uRim.value as THREE.Color).setRGB(0, 0, 0); // a warm rim from a fire (mill's blast): off
    }
  }

  /** Point a camera along a Cam (the film's camera, or a probe for the shutter). */
  private aim(q: THREE.PerspectiveCamera, c: Cam) {
    q.fov = c.fov ?? 50;
    q.updateProjectionMatrix();
    q.position.copy(c.pos);
    q.up.set(0, 1, 0);
    q.lookAt(c.tgt);
    if (c.roll) q.rotateZ(c.roll);
    q.updateMatrixWorld();
  }

  /** How far the picture moves over the shutter, in output pixels: the most-moving of 27 probe points 2.5, 5 and 15 m
   *  out along the frame's rays (mill round 64). Drives the adaptive shutter and the number of subframes. */
  private shutterPx(shot: Shot, t0: number, t1: number) {
    const { W: w, H } = this.core;
    const [a, b] = this.probeCams;
    for (const [q, tt] of [[a, t0], [b, t1]] as [THREE.PerspectiveCamera, number][]) {
      q.aspect = w / H;
      this.aim(q, handheld(shot.cam(tt), tt, shot.hand ?? 1));
    }
    let px = 0;
    for (const nx of [-0.8, 0, 0.8])
      for (const ny of [-0.8, 0, 0.8])
        for (const d of [2.5, 5, 15]) {
          const v = V(nx, ny, 0.5).unproject(a).sub(a.position).normalize().multiplyScalar(d).add(a.position);
          const p0 = v.clone().project(a);
          const p1 = v.clone().project(b);
          if (Math.abs(p1.z) <= 1) px = Math.max(px, Math.hypot(((p1.x - p0.x) * w) / 2, ((p1.y - p0.y) * H) / 2));
        }
    return px;
  }

  private mapKey = '';
  private signKey = '';
  private litKey = '';
  /** The room's own motion, from the word times. Timeline A (before the flip) runs on `st`, the WORLD clock: normal time, except inside the flip where
   *  it runs backwards (tanks reverse, the house lifts, the map heals). Timeline B's props (props2) run on the film clock. Cheap; the map, the sign
   *  and the flags redraw only when they change. */
  private stage(t: number) {
    const w = this.world;
    const st = worldTime(t);
    const inB = t >= FLIP.b;
    // ---- the table map: the real history breaks into fifteen at "shatters"; timeline B stays whole and red
    let kind: MapKind = 'union';
    let ghost = 0;
    if (!inB && st >= W.shatters) kind = 'broken';
    // the hook: on "disappears" the red table flickers towards the broken map and back, as if the world might go
    if (t >= W.disappears && t < W.august - 0.4) ghost = Math.round(0.5 * (Math.sin((t - W.disappears) * 19) > 0.2 ? 1 : 0) * 20) / 20;
    const mk = `${kind}|${ghost}`;
    if (mk !== this.mapKey) {
      this.mapKey = mk;
      w.setMap(kind, ghost);
    }
    // ---- the date sign on the back wall (the HUD badge repeats it)
    let sign = 'AUG 1991';
    let hot = false;
    if (!inB && st >= W.christmas + 0.1) sign = 'DEC 1991';
    if (inB) {
      sign = 'WHAT IF?';
      hot = true;
      const y = yearAt(t);
      if (y !== null) sign = String(Math.floor(y + 1e-6));
    }
    if (t < W.august) { sign = 'USSR'; hot = false; }
    const sk = sign + hot;
    if (sk !== this.signKey) {
      this.signKey = sk;
      w.setSign(sign, hot);
    }
    const blips = t < W.august ? 2 : st < W.dies ? 7 : st < W.christmas ? 2 : 6;
    w.radar(t * 3.4, inB ? 8 : blips);
    // ---- the original phone is hidden: the ringing one (props2) sits in front of the general
    w.phone.visible = false;
    // ---- toy tanks (timeline A): roll in on "Tanks", creep towards Moscow, HALT on "the order dies", reverse out on "Three days later"
    const home = [[26, 52], [31, 51], [44, 53], [48, 58], [30, 59], [42, 48]];
    const spot = [[-0.08, 0.06], [0.07, 0.08], [0.11, -0.04], [-0.1, -0.07], [0, 0], [0.02, -0.1]];
    const kA = (x: number) => {
      if (x < W.tanks - 0.3) return 0;
      if (x < W.ring) return 0.8 * easeInOutCubic(remap(x, W.tanks - 0.3, W.locked + 0.3)) + 0.05 * remap(x, W.locked + 0.3, W.ring);
      if (x < W.dies) return 0.85 + 0.15 * remap(x, W.ring, W.dies);
      if (x < W.three + 0.7) return 1;
      if (x < W.christmas - 0.4) return 1 - easeInOutCubic(remap(x, W.three + 0.7, W.christmas - 0.4));
      return 0;
    };
    const k = kA(st);
    w.tanks.forEach((tk, i) => {
      const h = mapPos(home[i][0], home[i][1]);
      const m = MOSCOW.clone().add(V(spot[i][0], 0, spot[i][1]));
      const vis = !inB && k > 0.001;
      tk.visible = vis;
      tk.position.copy(h).lerp(m, k);
      const dir = m.clone().sub(h);
      const back = st >= W.three + 0.6 ? smoothstep(W.three + 0.6, W.three + 1.1, st) : 0;
      tk.rotation.set(0, -Math.atan2(dir.z, dir.x) + Math.PI * back, 0);
      const moving = k > 0 && k < 1 && !(st >= W.dies && st < W.three + 0.7);
      tk.position.y = TABLE.top + 0.012 + Math.abs(Math.sin(st * 17 + i)) * 0.0015 * (moving ? 1 : 0);
      // the brake: the nose dips and rocks back as they stop on "dies"
      const dt = st - W.dies;
      if (dt > 0 && dt < 1.2) tk.rotation.z = -0.16 * Math.exp(-dt * 7) * Math.cos(dt * 22);
      else tk.rotation.z = 0;
    });
    // ---- the holiday house: on the map for "locked", lifted away, DROPS back on "the order dies" and the golden padlock clangs onto its door
    const dBase = mapPos(34.0, 44.4);
    let dy = 0;
    let dvis = true;
    if (st >= W.ring + 0.1 && st < W.dies) dvis = false;
    if (inB) dvis = false;
    const tLand = W.dies + 0.4;
    if (st >= W.dies && st < tLand) dy = 1.6 * (1 - Math.pow((st - W.dies) / 0.4, 2));
    else if (st >= tLand) dy = 0.012 * Math.exp(-(st - tLand) * 8) * Math.abs(Math.sin((st - tLand) * 26));
    w.dacha.visible = dvis;
    w.dacha.position.set(dBase.x, dBase.y + dy, dBase.z);
    const dsq = st >= tLand ? 1 - 0.1 * Math.exp(-(st - tLand) * 14) * Math.cos((st - tLand) * 30) : 1;
    w.dacha.scale.set(1 + (1 - dsq) * 0.5, dsq, 1 + (1 - dsq) * 0.5);
    const tPad = W.dies + 0.78;
    const pd = this.padlock;
    pd.visible = dvis && st >= W.dies + 0.3;
    if (pd.visible) {
      const u = remap(st, W.dies + 0.3, tPad);
      const py = st < tPad ? 0.9 * (1 - u * u) : 0.01 * Math.exp(-(st - tPad) * 9) * Math.abs(Math.sin((st - tPad) * 30));
      pd.position.set(dBase.x, dBase.y + 0.036 + py, dBase.z + 0.056);
      pd.rotation.set(0, 0, st > tPad ? 0.22 * Math.exp(-(st - tPad) * 7) * Math.sin((st - tPad) * 38) : u * 5);
    }
    // ---- the board of fifteen flags: dark until "shatters", then lit one by one (A); a dim ghost of it in timeline B until the shutters close
    let lit: number[];
    if (!inB) lit = Array.from({ length: 15 }, (_, i) => smoothstep(W.shatters + i * 0.12, W.shatters + i * 0.12 + 0.3, st));
    else lit = Array.from({ length: 15 }, (_, i) => 0.5 + 0.18 * Math.sin(t * 9 + i * 1.7) * (t < W.fifteen2 + 0.8 ? 1 : 0.4));
    const quant = lit.map((v) => Math.round(v * 12)).join(',') + (inB ? 'B' : 'A');
    if (quant !== this.litKey) {
      this.litKey = quant;
      w.flags.lit(lit, inB ? 0.16 : 0.16 + 0.18 * lit.reduce((a, c) => a + c, 0) / 15);
    }
    // ---- timeline B's props (props2): each is a pure function of t
    const P = this.p2;
    P.parliament.group.visible = inB && t >= W.coup - 0.5;
    const pop = Math.max(0.001, Math.min(1.08, remap(t, W.coup - 0.45, W.coup - 0.15) * 1.08) - 0.08 * Math.max(0, remap(t, W.coup - 0.15, W.coup + 0.1)));
    this.parlWrap.scale.setScalar(pop);
    P.parliament.update(t);
    P.shutters.group.visible = inB && t >= W.fifteen2 - 0.05;
    P.shutters.update(t);
    P.wall.group.visible = inB && t >= W.y1995 - 0.01 && t < W.y2026 - 0.1;
    const sink = 1 - smoothstep(W.y2026 - 0.7, W.y2026 - 0.1, t);
    this.wallWrap.scale.set(1, Math.max(0.001, sink), 1);
    P.wall.update(t);
    P.rocket.group.visible = inB && t >= W.y2026 - 0.3;
    P.rocket.update(t);
    (P.rocket as unknown as { light: THREE.PointLight }).light.intensity *= 0.45; // the lift-off's red wash swamped the room
    P.phone.update(t);
    P.siren.update(t);
  }
  private flagFade = -1;

  private renderShot(shot: Shot, t: number, weight: number) {
    // a thumbnail can set its own fixed camera (Film.tsx's `thumbCam` prop); unset for the film
    const tc = (globalThis as { __thumbCam?: { pos: number[]; tgt: number[]; fov: number } | null }).__thumbCam;
    // a joined shot: the part on screen for the action, lens and handheld; inside the move, the two looks blended
    const bl = this.blendAt(shot, t);
    const p: Shot = { ...(shot.part ? shot.part(t) : shot), look: bl.look, aperture: bl.aperture };
    const cam = tc ? { pos: V(tc.pos[0], tc.pos[1], tc.pos[2]), tgt: V(tc.tgt[0], tc.tgt[1], tc.tgt[2]), fov: tc.fov } : handheld(shot.cam(t), t, p.hand ?? 1);
    this.aim(this.core.camera, cam); // before act: put() turns the cast to face this camera
    this.placed.clear();
    this.handsUsed = 0;
    for (const m of this.tableHandMeshes) m.visible = false;
    this.curT = t;
    p.act?.(t, this);
    this.stage(t);
    for (const k of Object.keys(this.cast) as Who[]) if (!this.placed.has(k)) this.cast[k].hide();
    this.sky.mat.uniforms.uTime.value = t; // the clouds drift
    this.setLook(p.look, cam);
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, weight, {
      clear: new THREE.Color(p.look.clear),
      ink: p.look.ink,
      inkFar: 60,
      bloom: p.look.bloom,
      bloomThreshold: p.look.bloomThreshold,
      focus: p.focus ? p.focus(t) : cam.pos.distanceTo(cam.tgt),
      aperture: p.aperture ?? 0,
    });
  }

  /** The look at t: a plain shot's own; inside a join's move, the two parts' looks blended (numbers, colours,
   *  directions and the sky), so the light never switches in one frame (the detector counts that as a cut). */
  private blendAt(s0: Shot, t: number): { look: Look; aperture: number } {
    if (s0.lookFn) return { look: s0.lookFn(t), aperture: s0.aperture ?? 0 };
    const m = s0.mix ? s0.mix(t) : null;
    if (!m) {
      const x = s0.part ? s0.part(t) : s0;
      return { look: x.look, aperture: x.aperture ?? 0 };
    }
    const a = this.blendAt(m.A, t);
    const b = this.blendAt(m.B, t);
    return { look: blendObj(a.look, b.look, m.k) as Look, aperture: lerp(a.aperture, b.aperture, m.k) };
  }

  /** Draw the frame at t seconds. quality 0: one subframe (stills, previews); 1: each shot's motion blur. */
  frame(t: number, fps: number, quality: number) {
    const shots = this.shotsAt(t);
    // a dissolve's two shots go into two accumulators, are graded on their own and mixed on screen (mill round 79)
    const two = shots.length === 2;
    this.core.begin();
    shots.forEach(([shot, w], li) => {
      this.core.setLayer(two ? li : 0);
      let n = quality > 0 ? shot.blur ?? 2 : 1;
      // the adaptive shutter (mill rounds 91 and 109): 0.15 of a frame on slow moves rising to 0.3 on fast ones (25 to
      // 70 px a frame), so drifts stay crisp and whips streak; enough subframes to sit at most 5 px apart (up to 24)
      const fast = shot.shutter === undefined && quality > 0 ? smoothstep(25, 70, this.shutterPx(shot, t - 0.5 / fps, t + 0.5 / fps)) : 0;
      const shutter = Math.min(shot.shutterMax ?? 1, shot.shutter ?? lerp(0.15, 0.3, fast)) / fps;
      if (n > 1) n = Math.max(n, Math.min(24, Math.ceil(this.shutterPx(shot, t - shutter / 2, t + shutter / 2) / 5)));
      for (let s = 0; s < n; s++) {
        this.redraw = s === 0;
        this.renderShot(shot, n > 1 ? t + ((s + 0.5) / n - 0.5) * shutter : t, (two ? 1 : w) / n);
      }
    });
    this.core.setLayer(0);
    this.core.setGlitch(glitchAmount(t), t); // the VHS rewind, a function of t alone
    const gradeOf = (s0: Shot): Grade => {
      const m = s0.mix ? s0.mix(t) : null;
      if (m) return blendObj(gradeOf(m.A), gradeOf(m.B), m.k) as Grade; // inside a join's move the grade travels too
      const s = s0.part ? s0.part(t) : s0;
      const g: Grade = { ...DEFAULT_GRADE, ...(s.lookFn ? s.lookFn(t) : s.look).grade, ...(s.grade ? s.grade(t) : {}) };
      for (const k of ['exposure', 'gamma', 'lift', 'contrast', 'sat'] as const) g[k] = (g[k] ?? 1) * (this.trim[k] ?? 1);
      return g;
    };
    if (two) {
      const [[s0, w0], [s1, w1]] = shots;
      this.core.finish(gradeOf(s0), gradeOf(s1), w1 / Math.max(1e-6, w0 + w1));
    } else this.core.finish(gradeOf(shots[0][0]));
  }

  dispose() {
    this.core.dispose();
  }
}
