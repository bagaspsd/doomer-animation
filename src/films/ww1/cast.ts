// WW1 cast: four from-scratch vector characters for "What If Franz Ferdinand's Driver Never Took That Wrong Turn?"
// Everything is drawn in Canvas 2D by the scratch drawer (src/engine/char/scratch.ts + the WW1 extension src/engine/char/ww1_ext.ts); no pasted art.
//
// ------------------------------------------------------------------------------------------------ API
//   registerWw1Cast()                     call once before creating actors (registers the outfits with the drawer and with stumbledraw's registerOutfit)
//   OUTFIT                                outfit keys: traveler 'ww1_traveler', franz 'ww1_franz', driver 'ww1_driver', princip 'ww1_princip'
//   castSpec(id)                          the rig spec of a character (new StumbleActor(castSpec(id), height, { res, drawer: drawChar }))
//   createActor(id, o?)                   a ready StumbleActor billboard (height 1.8 m by default, res 3 for the hero, 2 for crowd/background)
//   pose(id, move, o)                     a StumblePose for the move at time o.t (seconds), pure function of its inputs: breathing + hard 2-frame blinks included
//   blendPose(a, b, k)                    numeric blend of two poses (arrays too), use with an eased k (outCubic/spring) so poses never snap
//   Moves:  'stand' | 'walk' | 'sit' (Franz upright in the back seat, Driver at the wheel, Princip/Traveler seated) | 'watch' (Traveler taps the wristwatch; k 0..1 raises the arm)
//           | 'shot' (Princip raises the right arm with the pistol; k 0..1 raise, o.flash 0..1 muzzle flash) | 'low' (arms hanging: the "staring at an empty street" pose)
//   Faces (o.face): 'neutral' | 'worried' | 'shock' | 'smug' | 'stare' (plus every FaceName of the drawer)
//   View (o.view): 'front' | 'q34' (3/4, faces o.facing = +1 right / -1 left) | 'back'
//   o.glow     0..1  the Traveler's watch glow (0.35 idle, 1 flash), drawn into the sprite; also see watchLight() for the matching 3D light
//   o.flash    0..1  muzzle flash size of Princip's pistol (non-graphic: a flash only), pistol exists only while move === 'shot' and k > 0.02
//   o.wheel    the Driver's optional 2D steering wheel (omit when the scene has a 3D wheel)
//   watchLight(actor)   -> { color, intensity, world: Vector3 | null }: the emissive cyan + where the dial is in world space (after actor.draw) so the scene can pulse a 3D light/glow sprite
//   easing: easeOutCubic, easeInOutSine, spring (re-exported) ; blinkAt(t, seed) hard 2-frame blink (0/1)
import * as THREE from 'three';
import { StumbleActor } from '../../engine/stumble';
import { costume, registerOutfit, type StumblePose, type StumbleSpec } from '../../engine/stumbledraw';
import { wojakSpec } from '../../engine/wojakdraw';
import { drawChar, EXT_STATE } from '../../engine/char/scratch';
import { registerWw1Ext } from '../../engine/char/ww1_ext';
import { outCubic, spring, clamp01, lerp } from '../../engine/kit/motion';

export type CastId = 'traveler' | 'franz' | 'driver' | 'princip';
export const OUTFIT: Record<CastId, string> = { traveler: 'ww1_traveler', franz: 'ww1_franz', driver: 'ww1_driver', princip: 'ww1_princip' };
export const KIND: Record<CastId, 'wojak' | 'npc'> = { traveler: 'wojak', franz: 'npc', driver: 'npc', princip: 'npc' };
export const NAMES: Record<CastId, string> = { traveler: 'Time Traveler (White Wojak)', franz: 'Archduke Franz Ferdinand', driver: 'The Driver', princip: 'Gavrilo Princip' };
/** billboard heights (m): same as titanic2's 1.8 m heroes */
export const HEIGHT: Record<CastId, number> = { traveler: 1.8, franz: 1.8, driver: 1.8, princip: 1.8 };

export { outCubic, spring };
export const easeOutCubic = outCubic;
export const easeInOutSine = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x));
export const F30 = 1 / 30;

// legacy colour specs (stumbledraw registerOutfit, same mechanism as titanic2/costumes.ts); the from-scratch drawer reads its own OUTFITS (registered by registerWw1Ext)
const LEGACY: Record<CastId, Parameters<typeof costume>[0]> = {
  traveler: { skin: 'pale', hat: 'none', top: 'tee', topColor: '#1d8f98', pants: '#3b5f93', shoes: '#f1f1ee' },
  franz: { skin: 'tan', hat: 'none', top: 'uniform', topColor: '#3a62b4', pants: '#1f2a52', shoes: '#16161b', buttons: '#d9b23c', epaulets: '#d9b23c', moustache: '#2a1c14' },
  driver: { skin: 'tan', hat: 'cap', hatColor: '#323841', top: 'suit', topColor: '#4a3424', pants: '#34343a', shoes: '#1a1410', moustache: '#4a382a' },
  princip: { skin: 'pale', hat: 'cap', hatColor: '#5c5a58', top: 'suit', topColor: '#6d6355', pants: '#3a3a3e', shoes: '#2a1f16' },
};
let done = false;
export function registerWw1Cast() {
  if (done) return;
  done = true;
  registerWw1Ext();
  (Object.keys(OUTFIT) as CastId[]).forEach((id) => registerOutfit(OUTFIT[id], costume(LEGACY[id])));
}

/** the rig spec: White Wojak only for the Time Traveler, every historical figure is a customised Gray NPC */
export function castSpec(id: CastId): StumbleSpec {
  registerWw1Cast();
  return wojakSpec(costume(LEGACY[id]), KIND[id], { costume: OUTFIT[id], id });
}
export function createActor(id: CastId, o: { res?: number; height?: number } = {}): StumbleActor {
  return new StumbleActor(castSpec(id), o.height ?? HEIGHT[id], { res: o.res ?? 3, drawer: drawChar });
}

// ------------------------------------------------------------------------------------------------ time helpers
/** a hard 2-frame blink (no in-between lids), pseudo-random intervals 0.6-1.6 s, 30 % doubles (reference recipe) */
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

/** blend two poses: numbers lerp, number arrays lerp element-wise, everything else switches at k >= 0.5 (faces swap, never blend) */
export function blendPose(a: StumblePose, b: StumblePose, k: number): StumblePose {
  const out: Record<string, unknown> = {};
  const A = a as Record<string, unknown>, B = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[key], y = B[key];
    if (typeof x === 'number' && typeof y === 'number') out[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v) => typeof v === 'number')) out[key] = x.map((v, i) => lerp(v as number, (y as number[])[i], k));
    else if (typeof x === 'number' && y === undefined && key !== 'walk') out[key] = x * (1 - k);
    else if (typeof y === 'number' && x === undefined && key !== 'walk') out[key] = y * k;
    else out[key] = k >= 0.5 ? (y ?? x) : (x ?? y);
  }
  return out as StumblePose;
}

// ------------------------------------------------------------------------------------------------ poses
export type Move = 'stand' | 'walk' | 'sit' | 'watch' | 'shot' | 'low';
export type View = 'front' | 'q34' | 'back';
export interface PoseOpts {
  t?: number; view?: View; facing?: 1 | -1; face?: string; k?: number; glow?: number; flash?: number; seed?: number; breathe?: boolean; blink?: boolean;
  wheel?: { x: number; y: number; rx?: number; ry?: number; rot?: number }; noWheel?: boolean;
  /** walk phase in cycles (default derived from t at 2.9 steps/s = 1.45 cycles/s) */
  walk?: number;
}
const FACE: Record<string, string> = { neutral: 'pill', stare: 'stare' };

/** the pose at time o.t: pure function (no state), hard blinks and idle breathing already inside */
export function pose(id: CastId, move: Move, o: PoseOpts = {}): StumblePose {
  const t = o.t ?? 0, view = o.view ?? 'front', facing = o.facing ?? 1, k = clamp01(o.k ?? 1), seed = o.seed ?? (id.length * 7 + 3);
  const p: Record<string, unknown> = { face: FACE[o.face ?? 'neutral'] ?? o.face ?? 'pill' };
  if (view === 'front') { p.view = 'front'; p.turn = 0; } else if (view === 'back') { p.view = 'back'; p.turn = facing; } else { p.view = 'side34'; p.turn = facing; }
  if (o.blink !== false) p.lid = blinkAt(t, seed);
  if (o.breathe !== false) p.breath = Math.sin((2 * Math.PI * t) / 3.6 + seed) * 0.8;
  const ww1: Record<string, unknown> = {};
  if (id === 'traveler') ww1.watch = { glow: o.glow ?? 0.35 };
  switch (move) {
    case 'stand': case 'low':
      p.arms = 'down'; break;
    case 'walk': {
      p.walk = o.walk ?? t * 1.45; p.gait = 1; p.view = view === 'front' ? 'side34' : p.view; if (view === 'front') p.turn = facing; delete p.breath; break;
    }
    case 'sit': {
      p.sit = 1;
      if (id === 'driver') {
        // the wheel is part of the pose: both palms are placed ON the rim (10 and 2 o'clock of the drawn oval), so wheel and hands can never disagree
        const wh = o.wheel ?? (view === 'front' ? { x: 0, y: -380, rx: 104, ry: 104, rot: 0 } : { x: 150 * facing, y: -395, rx: 38, ry: 98, rot: 0.32 * facing });
        const rim = (th: number): [number, number] => { const lx = wh.rx! * Math.cos(th), ly = wh.ry! * Math.sin(th), r = wh.rot ?? 0; return [wh.x + lx * Math.cos(r) - ly * Math.sin(r), wh.y + lx * Math.sin(r) + ly * Math.cos(r)]; };
        p.handL = rim(view === 'front' ? -2.7 : -2.5); p.handR = rim(view === 'front' ? -0.45 : -0.7); p.stretch = 0.6; p.gestL = 'grip'; p.gestR = 'grip';
        if (o.noWheel) ww1.wheelHidden = true; else ww1.wheel = wh;
      } else p.arms = 'down';
      break;
    }
    case 'watch': {
      // the left forearm lifts across the chest (4-6 frame outCubic by the caller's k); the right index finger taps the watch
      const e = k;
      p.armL = [lerp(0.18, 0.62, e), lerp(0.05, 2.05, e)]; p.armR = [lerp(0.18, 0.6, e), lerp(0.05, 1.7, e)];
      p.gestR = e > 0.55 ? 'point' : undefined; if (!p.gestR) delete p.gestR;
      break;
    }
    case 'shot': {
      // forward-extended right arm by plain fk (shoulder rotation 0.18 -> 1.5 rad, forearm straight): no IK elbow flips, pure function of k
      const e = k;
      p.armR = [lerp(0.18, 1.5, e), lerp(0.05, 0.02, e)]; p.armL = [0.18, 0.05];
      if (e > 0.02) { ww1.pistol = { flash: o.flash ?? 0 }; p.gestR = 'grip'; }
      break;
    }
  }
  if (Object.keys(ww1).length) p.ww1 = ww1;
  return p as StumblePose;
}

// ------------------------------------------------------------------------------------------------ watch light
/** where the watch dial is in world space after actor.draw (null if the arm is not drawn), plus the emissive colour for a 3D light / glow sprite */
export function watchLight(actor: StumbleActor, glow = 0.35) {
  const pt = EXT_STATE.out.watchL;
  let world: THREE.Vector3 | null = null;
  if (pt) {
    const k = actor.height / 900, m = actor.mesh, flip = m.scale.x < 0 ? -1 : 1;
    const right = new THREE.Vector3(Math.cos(m.rotation.y), 0, -Math.sin(m.rotation.y)).multiplyScalar(flip);
    world = m.position.clone().addScaledVector(right, (pt[0] - 512) * k * Math.abs(m.scale.x)).add(new THREE.Vector3(0, (1000 - pt[1]) * k, 0));
  }
  return { color: new THREE.Color(0x3ff1ff), intensity: 0.5 + 2.2 * clamp01(glow), world };
}

/** hip height above the sprite's feet origin (m) of the seated poses: place the seated actor at (seat surface height - SEAT_HIP[id]) so the pelvis sits ON the seat; the car door hides the legs */
export const SEAT_HIP: Record<CastId, number> = { traveler: (330 / 900) * 1.8, franz: (255 / 900) * 1.8, driver: (255 / 900) * 1.8, princip: (255 / 900) * 1.8 };
