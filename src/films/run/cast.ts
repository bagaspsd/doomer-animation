// Run cast: four from-scratch vector characters for "The Tiny Indonesian Island Worth More Than New York".
// Canvas 2D by the scratch drawer (src/engine/char/scratch.ts + ww1_ext.ts + run_ext.ts); no pasted art. White Wojak is ONLY the Time Traveler; everybody else is a customised Gray NPC.
//
// ------------------------------------------------------------------------------------------------ API
//   registerRunCast()                     once before creating actors
//   OUTFIT / KIND / NAMES / HEIGHT        ids: traveler | dutch | british | bored
//   castSpec(id), createActor(id, {res,height})   rig spec / ready StumbleActor billboard (same as ww1/cast.ts)
//   pose(id, move, o)                     pure function of (id, move, o): idle breathing, hard 2-frame blinks, all springs inside. NEVER snaps: every arm is an IK hand target, so any two poses blend with blendPose(a, b, ease(k))
//   blendPose(a, b, k)                    numeric blend (arrays too); use with outCubic / spring eased k
//   drawCast(actor, pose)                 actor.draw + caches the actor's palm anchors (the drawer's anchor store is global: always draw through this)
//   handAnchor(actor, side)               -> { world: Vector3 | null, ang }  3D position of the palm (after drawCast) + the hand angle (rad) so a 3D prop (nutmeg, figurine, stamp, island model) can be parented to the palm
//   handAnchorPx(id, side, move, o)       -> [x, y] palm in the sprite frame (px, origin = feet centre, y negative up), computed headless (no actor needed)
//   TABLE_PX                              palm height (sprite px, y negative up) when the figure rests its hands on the map table: the table top is 0.68 m above the floor for every character at HEIGHT[id]
//   monocleAt(tau)                        (British) pop-out monocle trajectory used by the shock move
//   Moves (all):  o.t seconds, o.view 'front'|'q34'|'back', o.facing 1|-1, o.k 0..1 progress (caller eases), o.face, o.seed, o.breathe, o.blink
//   traveler: stand | hold (nutmeg seed in right palm, Liberty figurine in left palm, both held up; k raise) | tap (taps the glowing watch; k) | point (right arm; o.aim rad) | peek (pops up behind a table, hands reaching forward; k 0 hidden-low .. 1 up; o.swap -1..1 moves both hands sideways across the table to swap the two objects) | wave (smug wave) | run:'walk' is not needed
//   dutch / british: stand | slide (both hands push an object across the table; k push 0..1, o.dir +-1) | stamp (k 0 lifted .. 1 pressed; right hand grips the stamp) | triumph (right hand holds an object up high, grin; k) | shock (FROZEN: o.tau seconds since the freeze; eyes wide, jaw open, hat askew spring, tiny breath; British: monocle pops out) | indignant (British: chin up, hand on lapel, monocle glint) | smug (arms folded behind, grin; o.smug)
//   bored: stand | squint (reading the sign: eyes narrowed lines; k) | crossed (arms crossed) | shift (weight shift, o.k phase) | sigh (o.k 0..1 breath-out, head droops)
//   o.smug 0..1 (dutch/british) widens the grin; o.straw false hides the bored NPC's straw hat
import * as THREE from 'three';
import { StumbleActor } from '../../engine/stumble';
import { costume, registerOutfit, type StumblePose, type StumbleSpec } from '../../engine/stumbledraw';
import { wojakSpec } from '../../engine/wojakdraw';
import { drawChar, EXT_STATE } from '../../engine/char/scratch';
import { registerRunExt } from '../../engine/char/run_ext';
import { outCubic, spring, clamp01, lerp } from '../../engine/kit/motion';

export type CastId = 'traveler' | 'dutch' | 'british' | 'bored';
export const OUTFIT: Record<CastId, string> = { traveler: 'run_traveler', dutch: 'run_dutch', british: 'run_british', bored: 'run_bored' };
export const KIND: Record<CastId, 'wojak' | 'npc'> = { traveler: 'wojak', dutch: 'npc', british: 'npc', bored: 'npc' };
export const NAMES: Record<CastId, string> = { traveler: 'Time Traveler Host (White Wojak)', dutch: 'Dutch Negotiator (Gray NPC)', british: 'British Negotiator (Gray NPC)', bored: 'Bored Manhattan NPC (Gray NPC)' };
/** billboard heights (m). The Gray NPC body is shorter than the Wojak body inside its sprite (big head, 703 u figure), so the NPCs are drawn 2.0 m high: palms-on-table height is then 0.68 m for every character */
export const HEIGHT: Record<CastId, number> = { traveler: 1.8, dutch: 2.0, british: 2.0, bored: 2.0 };
/** palm height (sprite px, feet-centre frame, y negative up) when the figure rests its hands on the map table; world height = -TABLE_PX * HEIGHT / 900 = 0.68 m for all four */
export const TABLE_PX: Record<'wojak' | 'npc', number> = { wojak: -340, npc: -306 };
/** palm height when the arms are extended straight forward over the table (the arms are nearly straight, elbows tucked): the billboard is RAISED by TABLE_RAISE[id] m (standing on a hidden step behind the table) so those palms land exactly on a table top 0.68 m high */
export const TABLE_REACH_Y: Record<'wojak' | 'npc', number> = { wojak: -296, npc: -258 };
export const TABLE_RAISE: Record<CastId, number> = { traveler: 0.68 - (296 * 1.8) / 900, dutch: 0.68 - (258 * 2.0) / 900, british: 0.68 - (258 * 2.0) / 900, bored: 0.68 - (258 * 2.0) / 900 };

export { outCubic, spring };
export const easeOutCubic = outCubic;
export const easeInOutSine = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x));
export const F30 = 1 / 30;

const LEGACY: Record<CastId, Parameters<typeof costume>[0]> = {
  traveler: { skin: 'pale', hat: 'none', top: 'tee', topColor: '#1d8f98', pants: '#3b5f93', shoes: '#f1f1ee' },
  dutch: { skin: 'tan', hat: 'none', top: 'suit', topColor: '#2d2a38', pants: '#241f2b', shoes: '#17151b' },
  british: { skin: 'tan', hat: 'none', top: 'suit', topColor: '#b3262b', pants: '#ece5d0', shoes: '#17151b' },
  bored: { skin: 'tan', hat: 'none', top: 'tee', topColor: '#a8a8a8', pants: '#a8a8a8', shoes: '#a8a8a8' },
};
let done = false;
export function registerRunCast() {
  if (done) return;
  done = true;
  registerRunExt();
  (Object.keys(OUTFIT) as CastId[]).forEach((id) => registerOutfit(OUTFIT[id], costume(LEGACY[id])));
}
export function castSpec(id: CastId): StumbleSpec {
  registerRunCast();
  return wojakSpec(costume(LEGACY[id]), KIND[id], { costume: OUTFIT[id], id });
}
export function createActor(id: CastId, o: { res?: number; height?: number } = {}): StumbleActor {
  return new StumbleActor(castSpec(id), o.height ?? HEIGHT[id], { res: o.res ?? 3, drawer: drawChar });
}

// ------------------------------------------------------------------------------------------------ time helpers
export function blinkAt(t: number, seed: number): 0 | 1 {
  let u = 0.4 + 0.5 * ((seed * 0.37) % 1);
  const h = (n: number) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };
  for (let i = 0; i < 60 && u < t + 0.2; i++) {
    if (t >= u && t < u + 2 * F30) return 1;
    if (h(i * 3.1) < 0.3 && t >= u + 5 * F30 && t < u + 7 * F30) return 1;
    u += 0.6 + 1.0 * h(i * 7.7 + 1);
  }
  return 0;
}
export const q30 = (t: number) => Math.floor(t * 30 + 1e-4) / 30;
export function blendPose(a: StumblePose, b: StumblePose, k: number): StumblePose {
  const out: Record<string, unknown> = {};
  const A = a as Record<string, unknown>, B = b as Record<string, unknown>;
  const mix = (x: unknown, y: unknown): unknown => {
    if (typeof x === 'number' && typeof y === 'number') return lerp(x, y, k);
    if (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v) => typeof v === 'number')) return x.map((v, i) => lerp(v as number, (y as number[])[i], k));
    if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x)) { const o: Record<string, unknown> = {}; for (const kk of new Set([...Object.keys(x as object), ...Object.keys(y as object)])) o[kk] = mix((x as Record<string, unknown>)[kk], (y as Record<string, unknown>)[kk]); return o; }
    if (typeof x === 'number' && y === undefined) return x * (1 - k);
    if (typeof y === 'number' && x === undefined) return y * k;
    return k >= 0.5 ? (y ?? x) : (x ?? y);
  };
  for (const key of new Set([...Object.keys(A), ...Object.keys(B)])) out[key] = key === 'walk' ? (k >= 0.5 ? B[key] ?? A[key] : A[key] ?? B[key]) : mix(A[key], B[key]);
  return out as StumblePose;
}

// ------------------------------------------------------------------------------------------------ poses
export type Move = 'stand' | 'sign' | 'hold' | 'tap' | 'point' | 'peek' | 'wave' | 'slide' | 'stamp' | 'triumph' | 'shock' | 'indignant' | 'smug' | 'squint' | 'crossed' | 'shift' | 'sigh';
export type View = 'front' | 'q34' | 'back';
export interface PoseOpts {
  t?: number; view?: View; facing?: 1 | -1; face?: string; k?: number; glow?: number; seed?: number; breathe?: boolean; blink?: boolean;
  dir?: 1 | -1; aim?: number; swap?: number; tau?: number; smug?: number; straw?: boolean; gestL?: string; gestR?: string;
}
const FACE: Record<string, string> = { neutral: 'pill', stare: 'stare' };
type V2 = [number, number];
const sinT = (t: number, f: number, ph = 0) => Math.sin(2 * Math.PI * f * t + ph);

/** rest hand targets (sprite px, feet-centre frame, y negative up, facing +1) measured from the 'down' pose of each body */
export const REST: Record<'wojak' | 'npc', { L: V2; R: V2 }> = { wojak: { L: [-132, -296], R: [134, -304] }, npc: { L: [-171, -254], R: [170, -248] } };

/** damped spring step response: 0 -> 1 with overshoot (f Hz, zeta), tau in seconds */
export function spr(tau: number, f = 2.2, z = 0.45): number {
  if (tau <= 0) return 0;
  const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * tau) * (Math.cos(wd * tau) + (z * w / wd) * Math.sin(wd * tau));
}

export function pose(id: CastId, move: Move, o: PoseOpts = {}): StumblePose {
  registerRunCast();
  const t = o.t ?? 0, view = o.view ?? 'front', facing = o.facing ?? 1, k = clamp01(o.k ?? 1), seed = o.seed ?? (id.length * 7 + 3);
  const kind = KIND[id], R = REST[kind], sc = kind === 'npc' ? 0.84 : 1;
  const p: Record<string, unknown> = { face: FACE[o.face ?? 'neutral'] ?? o.face ?? 'pill' };
  if (view === 'front') { p.view = 'front'; p.turn = 0; } else if (view === 'back') { p.view = 'back'; p.turn = facing; } else { p.view = 'side34'; p.turn = facing; }
  if (o.blink !== false) p.lid = blinkAt(t, seed);
  const br = Math.sin((2 * Math.PI * t) / 3.6 + seed);
  if (o.breathe !== false) p.breath = br * 0.8;
  const run: Record<string, unknown> = {};
  if (o.straw === false) run.straw = 0;
  let hL: V2 = [R.L[0], R.L[1]], hR: V2 = [R.R[0], R.R[1]];
  const idle = (a = 1) => { p.headDy = br * 1.2 * a; };
  if (id === 'traveler') (p as Record<string, unknown>).ww1 = { watch: { glow: o.glow ?? 0.35 } };
  const sm = clamp01(o.smug ?? 0);
  if (id === 'dutch' || id === 'british') { run.smug = sm; p.mouth = 'none'; } // own mouth always (flat line at smug 0, so smug 0..1 and the shock jaw morph without a mouth swap)
  // gesture WEIGHTS per hand (relax is the rest shape): the drawer morphs the silhouette between gestures, so a hand never swaps shape in one frame
  const gw: { L: Record<string, number>; R: Record<string, number> } = { L: { relax: 1 }, R: { relax: 1 } };
  const ss = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
  const setG = (side: 'L' | 'R', g: string, w: number) => { w = clamp01(w); gw[side] = g === 'relax' ? { relax: 1 } : { relax: 1 - w, [g]: w }; p[side === 'L' ? 'gestL' : 'gestR'] = w > 0.5 ? (g === 'cup' || g === 'flat' ? 'open' : g) : undefined; if (!p[side === 'L' ? 'gestL' : 'gestR']) delete p[side === 'L' ? 'gestL' : 'gestR']; };
  const RY = TABLE_REACH_Y[kind], TX = 56;
  switch (move) {
    case 'stand': idle(); p.sway = br * 1.5; break;
    // ---------------------------------------------------------------- traveler
    case 'hold': {
      // both forearms in front of the chest, elbows tucked at the ribs, hands cupped palm-up flat under the nutmeg (R) and the figurine (L)
      hR = [lerp(R.R[0], 84 * sc, k), lerp(R.R[1], -452 * sc, k)]; hL = [lerp(R.L[0], -84 * sc, k), lerp(R.L[1], -452 * sc, k)];
      setG('R', 'cup', ss(k * 1.4)); setG('L', 'cup', ss(k * 1.4)); idle(); p.headDy = (p.headDy as number) + 6 * k;
      break;
    }
    case 'tap': {
      hL = [lerp(R.L[0], -72 * sc, k), lerp(R.L[1], -548 * sc, k)]; hR = [lerp(R.R[0], -22 * sc, k), lerp(R.R[1], -532 * sc + 7 * Math.max(0, sinT(t, 3.2)) * k, k)];
      setG('R', 'point', ss(k * 1.5)); setG('L', 'hip', ss(k * 1.5)); idle();
      break;
    }
    case 'point': {
      const a = o.aim ?? 0.0; hR = [lerp(R.R[0], 300 * sc, k), lerp(R.R[1], (-640 + a * 140) * sc, k)]; setG('R', 'point', ss(k * 1.5)); idle();
      break;
    }
    case 'peek': {
      // pop-in behind a table: the body is sunk (dy) and rises; both palms lie flat on the table top, arms straight forward (elbows tucked); o.swap slides both hands sideways to swap two objects
      const sw = o.swap ?? 0, up = outCubic(k);
      p.dy = lerp(150, 0, up); p.headDy = 0;
      hL = [-TX + 130 * sw, RY + lerp(70, 0, up)]; hR = [TX + 130 * sw, RY + lerp(70, 0, up)];
      setG('L', 'hip', ss(up * 1.3)); setG('R', 'hip', ss(up * 1.3)); p.stretch = 0.6; p.lean = 0.03 * Math.sign(sw) * Math.abs(sw); p.tilt = 0.05 * sinT(t, 0.9);
      break;
    }
    case 'wave': {
      hR = [lerp(R.R[0], 200 * sc, k), lerp(R.R[1], -720 * sc, k)]; hR[0] += 26 * k * sinT(t, 2.2); setG('R', 'open', ss(k * 1.5)); p.tilt = -0.05 * k; idle();
      break;
    }
    // ---------------------------------------------------------------- negotiators
    case 'slide': {
      // both palms flat on the object on the table top, arms straight forward (elbows tucked), shoulders leaning into the push: k = push distance
      const d = o.dir ?? 1, cx = d * 90 * k;
      hL = [cx - TX, RY]; hR = [cx + TX, RY]; setG('L', 'hip', 1); setG('R', 'hip', 1); p.stretch = 0.6; p.lean = 0.045 * d * k; p.headDy = 8 + br; p.headDx = 10 * d * k; p.sway = 6 * d * k;
      break;
    }
    case 'stamp': {
      // right fist grips the stamp: held up (k 0) then a wrist-down slam onto the paper (k 1, caller eases it in); tau = seconds since impact gives a tiny recoil. Left palm pins the paper.
      const tau = o.tau ?? -1, rec = tau >= 0 ? 11 * Math.exp(-17 * tau) * Math.abs(Math.sin(2 * Math.PI * 5.5 * tau)) : 0;
      hR = [TX * 1.15, lerp(RY - 190 * sc, RY, k) - rec]; hL = [-TX * 1.3, RY]; setG('R', 'grip', 1); setG('L', 'hip', 1); p.stretch = 0.6;
      p.lean = 0.03 * k; p.headDy = 6 * k + br + (tau >= 0 ? 3 * Math.exp(-14 * tau) : 0); p.sway = 4 * k;
      break;
    }
    case 'sign': {
      // writing the signature: right fist (quill) scribbles on the paper, left palm pins it
      hR = [TX * 1.15 + 13 * sinT(t, 2.3), RY - 3 + 3 * Math.cos(2 * Math.PI * 4.6 * t)]; hL = [-TX * 1.3, RY]; setG('R', 'grip', 1); setG('L', 'hip', 1); p.stretch = 0.6; p.lean = 0.02; p.headDy = 8 + br; p.headDx = 4 * sinT(t, 0.6);
      break;
    }
    case 'triumph': {
      hR = [lerp(R.R[0], 170 * sc, k), lerp(R.R[1], -700 * sc, k)]; hL = [lerp(R.L[0], -140 * sc, k), lerp(R.L[1], -420 * sc, k)]; setG('R', 'grip', ss(k * 1.5)); setG('L', 'hip', ss(k * 1.5)); p.tilt = -0.05 * k; p.lean = -0.03 * k; run.cheeks = 1; idle();
      if (id === 'dutch' || id === 'british') run.smug = Math.max(sm, k);
      break;
    }
    case 'shock': {
      // frozen: arms half-raised, hands splayed; held with a tiny breath
      const tau = o.tau ?? 1, a = clamp01(tau / 0.12);
      hL = [lerp(R.L[0], -160 * sc, a), lerp(R.L[1], -520 * sc, a)]; hR = [lerp(R.R[0], 160 * sc, a), lerp(R.R[1], -520 * sc, a)]; setG('L', 'open', ss(tau / 0.2)); setG('R', 'open', ss(tau / 0.2));
      p.eyeScale = 1 + 0.4 * a; p.brow = 14 * a; run.jaw = a; run.smug = 0; run.cheeks = 0; p.face = 'shock'; p.lid = 0; p.mouth = 'none';
      p.hatLift = 22 * Math.exp(-9 * tau) * Math.sin(Math.PI * clamp01(tau * 6)); p.hatRot = 0.16 * spr(tau, 2.2, 0.35) * (id === 'dutch' ? 1 : 0.6) + 0.004 * br;
      p.breath = br * 0.5; p.headDy = br * 1.4; p.sway = 0; p.lean = -0.04 * a;
      if (id === 'british') run.mono = monocleAt(tau, t);
      break;
    }
    case 'indignant': {
      hR = [lerp(R.R[0], 60 * sc, k), lerp(R.R[1], -560 * sc, k)]; hL = [lerp(R.L[0], -150 * sc, k), lerp(R.L[1], -420 * sc, k)]; setG('R', 'grip', ss(k * 1.5)); setG('L', 'hip', ss(k * 1.5)); p.tilt = -0.08 * k; p.lean = -0.04 * k; p.brow = 8 * k;
      run.smug = Math.max(sm, 0.25 * k); p.lookY = -0.3 * k; idle();
      const g = clamp01(1 - Math.abs(((t * 0.8) % 1) - 0.5) * 6);
      if (id === 'british') { const e = [48, -132]; run.mono = { x: e[0], y: e[1], rot: 0, glint: g }; }
      break;
    }
    case 'smug': {
      hL = [-90 * sc, -420 * sc]; hR = [90 * sc, -420 * sc]; setG('L', 'fist', 1); setG('R', 'fist', 1); p.tilt = -0.04; idle(); run.smug = Math.max(sm, 0.8); run.cheeks = 1;
      break;
    }
    // ---------------------------------------------------------------- bored NPC
    case 'squint': {
      p.face = 'cold'; run.squint = k; p.headDy = lerp(0, 10, k) + br; p.lean = 0.03 * k; p.lookY = 0.1 * k; p.mouth = 'none'; p.sway = br;
      break;
    }
    case 'crossed': {
      hL = [lerp(R.L[0], 84 * sc, k), lerp(R.L[1], -500 * sc, k)]; hR = [lerp(R.R[0], -84 * sc, k), lerp(R.R[1], -470 * sc, k)]; p.face = 'cold'; idle();
      break;
    }
    case 'shift': {
      const e = easeInOutSine(k); p.dx = 12 * e; p.sway = 5 * e; p.legR = [8 * e, 5 * e]; p.tilt = 0.03 * e; p.face = 'cold'; idle();
      break;
    }
    case 'sigh': {
      const e = Math.sin(Math.PI * clamp01(k)); p.face = 'tired'; p.breath = 1.0 * (k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6) * 1.0; p.headDy = 14 * e; p.tilt = 0.05 * e; p.lean = 0.05 * e;
      hL = [R.L[0], R.L[1] - 12 * e]; hR = [R.R[0], R.R[1] - 12 * e]; run.jaw = (k > 0.3 && k < 0.9 ? ss((k - 0.3) / 0.1) * (1 - ss((k - 0.8) / 0.1)) : 0) * 0.35;
      break;
    }
  }
  run.gw = gw;
  if (o.face && ['smug', 'shock'].includes(o.face) && (id === 'dutch' || id === 'british')) { /* keep requested face */ }
  p.handL = hL; p.handR = hR; if (p.stretch === undefined) p.stretch = 0.45;
  if (Object.keys(run).length) p.run = run;
  return p as StumblePose;
}

/** British monocle pop-out (head-frame coords): it flies up and out of the eye socket on a short ballistic arc, the chain snaps taut and it swings down as a damped pendulum, then dangles over the jabot. Pure function of tau (seconds since the freeze): the pendulum is integrated with a fixed 1/480 s step from the arc's end state, so position AND velocity are continuous. */
export function monocleAt(tau: number, t = 0): { x: number; y: number; rot: number; glint: number } {
  const e = [48, -132], A = [94, 6], Lc = 104, T0 = 0.05, T1 = 0.33, ux = 130, uy = -230, g = 1500;
  if (tau < T0) return { x: e[0], y: e[1], rot: 0, glint: 0 };
  const u = Math.min(tau - T0, T1 - 0);
  let x = e[0] + ux * u, y = e[1] + uy * u + 0.5 * g * u * u, vx = ux, vy = uy + g * u;
  if (tau - T0 > T1) {
    // chain taut: project on the circle of radius Lc around the anchor, keep the tangential velocity, integrate the pendulum
    let dx = x - A[0], dy = y - A[1]; const r = Math.hypot(dx, dy) || 1;
    let th = Math.atan2(dx, dy); // angle from straight down (y is down)
    const tx = Math.cos(th), ty = -Math.sin(th); // tangent (d/dtheta direction) of (sin th, cos th)
    let w = (vx * tx + vy * ty) / Lc;
    const dt = 1 / 480, n = Math.floor((tau - T0 - T1) / dt), w0 = 2 * Math.PI * 1.25, c = 2.4;
    for (let i = 0; i < n; i++) { w += (-(w0 * w0) * Math.sin(th) - c * w) * dt; th += w * dt; }
    void r; void dy; void dx;
    x = A[0] + Lc * Math.sin(th); y = A[1] + Lc * Math.cos(th); vx = 0; vy = 0;
  } else {
    // still in flight: never farther than the chain allows
    const dx = x - A[0], dy = y - A[1], r = Math.hypot(dx, dy);
    if (r > Lc) { x = A[0] + (dx * Lc) / r; y = A[1] + (dy * Lc) / r; }
  }
  void t;
  return { x, y, rot: 0, glint: Math.max(0, 1 - (tau - T0) * 5) };
}

// ------------------------------------------------------------------------------------------------ hand anchors (props)
const ANCH = new WeakMap<StumbleActor, Record<string, [number, number]>>();
/** actor.draw(p) + remember this actor's palm anchors (the drawer's anchor store is global, so the next actor drawn would overwrite it): ALWAYS draw cast actors through this */
export function drawCast(actor: StumbleActor, p: StumblePose) {
  actor.draw(p);
  ANCH.set(actor, { ...EXT_STATE.out });
}
/** 3D palm position after drawCast(actor, ...) (null if that hand was not drawn) + the hand angle (rad, 0 = fingers down) */
export function handAnchor(actor: StumbleActor, side: 'L' | 'R' | -1 | 1): { world: THREE.Vector3 | null; ang: number } {
  const sd = side === 'L' || side === -1 ? 'L' : 'R', store = ANCH.get(actor) ?? EXT_STATE.out;
  const pt = store['hand' + sd], an = store['ang' + sd];
  let world: THREE.Vector3 | null = null;
  if (pt) {
    const k = actor.height / 900, m = actor.mesh, flip = m.scale.x < 0 ? -1 : 1;
    const right = new THREE.Vector3(Math.cos(m.rotation.y), 0, -Math.sin(m.rotation.y)).multiplyScalar(flip);
    world = m.position.clone().addScaledVector(right, (pt[0] - 512) * k * Math.abs(m.scale.x)).add(new THREE.Vector3(0, (1000 - pt[1]) * k, 0));
  }
  return { world, ang: an ? an[0] : 0 };
}
/** headless palm anchor in the sprite frame (px, origin feet centre, y negative up) for a pose */
export function handAnchorPx(id: CastId, side: 'L' | 'R', move: Move, o: PoseOpts = {}): { pt: V2; ang: number } | null {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024;
  const c = cv.getContext('2d')!; drawChar(c, castSpec(id), pose(id, move, o));
  const pt = EXT_STATE.out['hand' + side], an = EXT_STATE.out['ang' + side];
  return pt ? { pt: [pt[0] - 512, pt[1] - 1000], ang: an ? an[0] : 0 } : null;
}

// ------------------------------------------------------------------------------------------------ tracks (sequencing without snaps)
export interface Key { t: number; ramp?: number; move: Move; o?: PoseOpts | ((u: number) => PoseOpts) }
/** A sequence of moves for one character: at time key.t the pose eases (easeInOutSine over key.ramp s, default 0.3) from the previous key's pose (which keeps animating) into this key's pose. u = seconds since key.t is passed to function-valued opts (k ramps, tau). Every field is blended by blendPose, hand gestures included (gesture weights), so nothing snaps. */
export function track(id: CastId, keys: Key[], t: number, base: PoseOpts = {}): StumblePose {
  const at = (i: number): StumblePose => { const kk = keys[i], o = typeof kk.o === 'function' ? kk.o(t - kk.t) : kk.o ?? {}; return pose(id, kk.move, { ...base, ...o, t }); };
  let i = 0; while (i + 1 < keys.length && t >= keys[i + 1].t) i++;
  let cur = at(i);
  if (i > 0) { const ramp = keys[i].ramp ?? 0.3, e = easeInOutSine((t - keys[i].t) / ramp); if (e < 1) cur = blendPose(at(i - 1), cur, e); }
  return cur;
}

const ss_ = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); }, inQ_ = (x: number) => clamp01(x) ** 2;
/** the reference "real sequence" (seconds): Dutch slide (0.5) -> British slide (2.3) -> both sign (4.0) -> Dutch stamp slam (impact 5.95) -> Dutch triumph (6.6) | second pass: sign (8.4), Traveler peek (8.6) + swap (9.5-10.2), Dutch stamp slam (impact 10.85) -> both FROZEN SHOCK, Traveler wave (11.4), pop out (12.6). Table top 0.68 m, billboards raised by TABLE_RAISE. */
export const RUN_SEQ: { D: Key[]; B: Key[]; T: Key[] } = {
  D: [
      { t: 0, move: 'stand', o: { face: 'smug', smug: 0.3 } },
      { t: 0.5, ramp: 0.5, move: 'slide', o: (u) => ({ dir: 1, k: ss_((u - 0.3) / 1.0), face: 'smug', smug: 0.4 }) },
      { t: 2.6, ramp: 0.2, move: 'slide', o: { dir: 1, k: 1, face: 'smug', smug: 0.4 } },
      { t: 4.0, ramp: 0.4, move: 'sign', o: { face: 'smug', smug: 0.6 } },
      { t: 5.2, ramp: 0.3, move: 'stamp', o: (u) => ({ k: inQ_((u - 0.45) / 0.3), tau: u - 0.75, face: 'smug', smug: 0.6 }) },
      { t: 6.6, ramp: 0.5, move: 'triumph', o: (u) => ({ k: ss_(u / 0.5), face: 'smug', smug: 1 }) },
      { t: 8.4, ramp: 0.5, move: 'sign', o: { face: 'smug', smug: 0.6 } },
      { t: 9.6, ramp: 0.3, move: 'stamp', o: (u) => ({ k: inQ_((u - 0.95) / 0.3), tau: u - 1.25, face: 'smug', smug: 0.6 }) },
      { t: 10.85, ramp: 0.1, move: 'shock', o: (u) => ({ tau: u, face: 'shock' }) },
  ],
  B: [
      { t: 0, move: 'stand', o: { face: 'smug', smug: 0.2 } },
      { t: 2.3, ramp: 0.5, move: 'slide', o: (u) => ({ dir: -1, k: ss_((u - 0.4) / 1.0), face: 'smug', smug: 0.3 }) },
      { t: 4.0, ramp: 0.4, move: 'sign', o: { face: 'smug', smug: 0.3 } },
      { t: 5.6, ramp: 0.5, move: 'indignant', o: (u) => ({ k: ss_(u / 0.6), face: 'smug' }) },
      { t: 8.4, ramp: 0.5, move: 'sign', o: { face: 'smug', smug: 0.3 } },
      { t: 10.85, ramp: 0.1, move: 'shock', o: (u) => ({ tau: u, face: 'shock' }) },
  ],
  T: [
      { t: 0, move: 'peek', o: { k: 0 } },
      { t: 8.6, ramp: 0.05, move: 'peek', o: (u) => ({ k: ss_(u / 0.6), swap: ss_((u - 0.9) / 0.7), face: 'smug' }) },
      { t: 11.4, ramp: 0.5, move: 'wave', o: (u) => ({ k: ss_(u / 0.5), face: 'smug' }) },
      { t: 12.6, ramp: 0.5, move: 'peek', o: { k: 0, face: 'smug' } },
  ],
};
