// Gate cast: three from-scratch vector characters for "The 1453 toll booth" episode (Canvas 2D by the scratch drawer: src/engine/char/scratch.ts + ww1_ext.ts + run_ext.ts + gate_ext.ts; no pasted art).
// White Wojak is ONLY the Time Traveler Host (teal puffer, GRAY SCARF with a spring-swaying tail, glowing BLUE wristwatch); the Ruler and the Sailor are customised Gray NPCs.
//
// ------------------------------------------------------------------------------------------------ API (same pattern as src/films/run/cast.ts)
//   registerGateCast()                    once before creating actors
//   OUTFIT / KIND / NAMES / HEIGHT        ids: traveler | ruler | sailor
//   castSpec(id), createActor(id, {res,height})   rig spec / ready StumbleActor billboard
//   pose(id, move, o)                     pure function of (id, move, o): idle breathing, hard 2-frame blinks, all springs inside. NEVER snaps: every arm is an IK palm target and every hand a gesture-weight morph, so any two poses blend with blendPose(a, b, ease(k))
//   blendPose / spr / track               re-exported from the run cast (numeric blend, damped spring step, key track)
//   drawCast(actor, pose)                 actor.draw + caches the palm anchors (the drawer's anchor store is global: always draw through this)
//   handAnchor(actor, side)               -> { world: Vector3 | null, ang }  3D palm position (after drawCast) + hand angle (rad) so a 3D prop (pepper grinder, compass, sack, purse, board) can be parented to the palm
//   handAnchorPx(id, side, move, o)       headless palm anchor in sprite px (feet-centre frame, y negative up)
//   seatAnchorPx(id)                      px above the feet-centre origin of the hips when p.sit = 1 (the cart seat plane for the seated Sailor)
//   spinView(phase)                       { view, facing, sx } for the Sailor's lost spin (see 'spin'); sx = billboard x-scale that hides the discrete view change (paper-flip squash)
//   Common options (o): t seconds, view 'front'|'q34'|'back', facing 1|-1, k 0..1 progress (the caller eases it), face, seed, breathe, blink, tau (seconds since an impact / event), smug 0..1, kick (seconds since a body jolt: scarf / cap / turban spring)
//   TRAVELER (white Wojak): stand | hold (pepper grinder gripped in the RIGHT palm; k raises it from the side to the chest) | show (raises the grinder up beside the face and tilts it: k) | tap (taps the glowing blue watch: k, o.glow) | popout (steps out of a portal: k 0 leaning in .. 1 landed; o.tau since landing) | lift (both hands grip a heavy bar low and heave it overhead: k 0..1, o.strain 0..1 grimace + shake, o.proud 0..1 smug) | swap (reach, pull, place a board: k 0..1) | thumbs (thumbs up + smug: k) | wave (smug wave: k)
//   RULER (Gray NPC): stand | slam (R arm: o.k raise 0..1, o.slam 0..1 fist down, o.tau since impact: recoil, turban spring, brows) | smug (o.smug 0..1, hands clasped at the sash) | rub (greedy hand-rub, brows) | shrug (k: shoulders up, palms out, brows up, frown) | give (both arms forward holding a sack: k; o.release opens the hands) | wave (goodbye) | point (o.aim)
//   SAILOR (Gray NPC): stand (compass in the right palm, o.compass false hides the sprite compass) | panic (flailing arms, wide eyes, yell, sweat, hopping feet) | receive (hands out palms up: k) | spin (lost: o.phase turns, compass needle spinning, dizzy) | cancel (wave-off: both hands, head shake) | climb (happy hop: k 0..1 along the arc, caller moves the billboard) | sit (seated on a cart: k 0..1 sit) | triumph (arms up, compass up)
import * as THREE from 'three';
import { StumbleActor } from '../../engine/stumble';
import { costume, registerOutfit, type StumblePose, type StumbleSpec } from '../../engine/stumbledraw';
import { wojakSpec } from '../../engine/wojakdraw';
import { drawChar, EXT_STATE } from '../../engine/char/scratch';
import { registerGateExt } from '../../engine/char/gate_ext';
import { clamp01, lerp } from '../../engine/kit/motion';
import { blendPose, spr, blinkAt, easeInOutSine, easeOutCubic, outCubic, F30, q30 } from '../run/cast';

export { blendPose, spr, easeInOutSine, easeOutCubic, outCubic, F30, q30, blinkAt };
export type CastId = 'traveler' | 'ruler' | 'sailor';
export const OUTFIT: Record<CastId, string> = { traveler: 'gate_traveler', ruler: 'gate_ruler', sailor: 'gate_sailor' };
export const KIND: Record<CastId, 'wojak' | 'npc'> = { traveler: 'wojak', ruler: 'npc', sailor: 'npc' };
export const NAMES: Record<CastId, string> = { traveler: 'Time Traveler Host (White Wojak)', ruler: 'Ruler (Gray NPC)', sailor: 'Sailor (Gray NPC)' };
/** billboard heights (m): the Gray NPC body is shorter than the Wojak body inside its sprite, so the NPCs are drawn 2.0 m high (ruler) / 1.92 m (sailor, a bit smaller) */
export const HEIGHT: Record<CastId, number> = { traveler: 1.8, ruler: 2.0, sailor: 1.92 };

const LEGACY: Record<CastId, Parameters<typeof costume>[0]> = {
  traveler: { skin: 'pale', hat: 'none', top: 'tee', topColor: '#1d8f98', pants: '#3b5f93', shoes: '#f1f1ee' },
  ruler: { skin: 'tan', hat: 'none', top: 'suit', topColor: '#0d7c58', pants: '#095a40', shoes: '#7a4a1e' },
  sailor: { skin: 'tan', hat: 'none', top: 'tee', topColor: '#7a4b2a', pants: '#33405c', shoes: '#2c1b10' },
};
let done = false;
export function registerGateCast() {
  if (done) return;
  done = true;
  registerGateExt();
  (Object.keys(OUTFIT) as CastId[]).forEach((id) => registerOutfit(OUTFIT[id], costume(LEGACY[id])));
}
export function castSpec(id: CastId): StumbleSpec {
  registerGateCast();
  return wojakSpec(costume(LEGACY[id]), KIND[id], { costume: OUTFIT[id], id });
}
export function createActor(id: CastId, o: { res?: number; height?: number } = {}): StumbleActor {
  return new StumbleActor(castSpec(id), o.height ?? HEIGHT[id], { res: o.res ?? 3, drawer: drawChar });
}

export type Move = 'stand' | 'hold' | 'show' | 'tap' | 'popout' | 'lift' | 'swap' | 'thumbs' | 'wave' | 'slam' | 'smug' | 'rub' | 'shrug' | 'give' | 'point' | 'panic' | 'receive' | 'spin' | 'cancel' | 'climb' | 'sit' | 'triumph';
export type View = 'front' | 'q34' | 'back';
export interface PoseOpts {
  t?: number; view?: View; facing?: 1 | -1; face?: string; k?: number; glow?: number; seed?: number; breathe?: boolean; blink?: boolean;
  tau?: number; smug?: number; kick?: number; strain?: number; proud?: number; slam?: number; release?: number; aim?: number; phase?: number; compass?: boolean; wave?: boolean; sack?: boolean;
}
type V2 = [number, number];
const sinT = (t: number, f: number, ph = 0) => Math.sin(2 * Math.PI * f * t + ph);
const ss = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const inQ = (x: number) => clamp01(x) ** 2;
/** anchor shoulder geometry per body (engine units, upper-body frame): hand targets are written relative to the shoulder in ARM LENGTHS so one table serves both bodies */
const BODY = { wojak: { shX: 117, shY: -566, L: 236, face: 'pill' }, npc: { shX: 141, shY: -497, L: 218, face: 'pill' } } as const;
const FACE: Record<string, string> = { neutral: 'pill', stare: 'stare' };
/** the rest hand targets (hang) of the run cast */
export const REST: Record<'wojak' | 'npc', { L: V2; R: V2 }> = { wojak: { L: [-132, -296], R: [134, -304] }, npc: { L: [-171, -254], R: [170, -248] } };

/** Traveler scarf tail angles: idle sway + a damped spring kick (tau seconds since the jolt), a second, lagging segment; lean pushes it the other way */
export function scarfAt(t: number, tau = -1, amp = 0.5, lean = 0): { a: number; b: number } {
  const idle = 0.1 * sinT(t, 0.45, 0.4) + 0.05 * sinT(t, 0.9, 1.1);
  let a = idle - lean * 2.6, b = -0.1 * idle + 0.04 * sinT(t, 0.7, 2);
  if (tau >= 0) { const e = Math.exp(-2.6 * tau); a += amp * e * sinT(tau, 1.5); b += -0.7 * amp * e * sinT(tau, 1.5, -1.1) + 0.2 * amp * e; }
  return { a, b };
}

export function pose(id: CastId, move: Move, o: PoseOpts = {}): StumblePose {
  registerGateCast();
  const t = o.t ?? 0, view = o.view ?? 'front', facing = o.facing ?? 1, k = clamp01(o.k ?? 1), seed = o.seed ?? (id.length * 7 + 3);
  const kind = KIND[id], R = REST[kind], B = BODY[kind], Lw = B.L;
  const p: Record<string, unknown> = { face: FACE[o.face ?? 'neutral'] ?? o.face ?? 'pill' };
  if (view === 'front') { p.view = 'front'; p.turn = 0; } else if (view === 'back') { p.view = 'back'; p.turn = facing; } else { p.view = 'side34'; p.turn = facing; }
  if (o.blink !== false) p.lid = blinkAt(t, seed);
  const br = Math.sin((2 * Math.PI * t) / 3.6 + seed);
  if (o.breathe !== false) p.breath = br * 0.8;
  const run: Record<string, unknown> = {};
  /** hand target: side (-1 left / +1 right), out = fraction of the arm length outward from the shoulder, fy = fraction of the arm length DOWN from the shoulder */
  const Hd = (side: -1 | 1, out: number, fy: number): V2 => [side * (B.shX + out * Lw), B.shY + fy * Lw];
  let hL: V2 = [R.L[0], R.L[1]], hR: V2 = [R.R[0], R.R[1]];
  const mix = (a: V2, b: V2, u: number): V2 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  const idle = (a = 1) => { p.headDy = br * 1.2 * a; };
  const sm = clamp01(o.smug ?? 0);
  if (id !== 'traveler') { run.smug = sm; p.mouth = 'none'; }
  const gw: { L: Record<string, number>; R: Record<string, number> } = { L: { relax: 1 }, R: { relax: 1 } };
  const setG = (side: 'L' | 'R', g: string, w: number) => { w = clamp01(w); gw[side] = g === 'relax' ? { relax: 1 } : { relax: 1 - w, [g]: w }; const key = side === 'L' ? 'gestL' : 'gestR'; p[key] = w > 0.5 ? (g === 'cup' || g === 'flat' ? 'open' : g) : undefined; if (!p[key]) delete p[key]; };
  const tau = o.tau ?? -1, kick = o.kick ?? -1;
  if (id === 'traveler') {
    p.ww1 = { watch: { glow: o.glow ?? 0.35 } };
  }
  const brow = (l: V2, r: V2) => { run.brow = { l, r }; };
  switch (move) {
    case 'stand': {
      idle(); p.sway = br * 1.5;
      if (id === 'ruler') { // relaxed: forearms down in front of the sash, hands lightly clasped, elbows tucked
        hL = Hd(-1, -0.38, 0.9); hR = Hd(1, -0.38, 0.9); setG('L', 'relax', 1); setG('R', 'relax', 1); p.stretch = 0.5;
      }
      if (id === 'sailor') {
        // holding the compass on the right palm at the belly
        if (o.compass !== false) run.compass = { show: 1, ang: 0.35 * sinT(t, 0.4) + 0.2 * sinT(t, 1.1) };
        hR = Hd(1, -0.28, 0.86); setG('R', 'cup', 1); hL = [R.L[0], R.L[1]];
      }
      break;
    }
    // ================================================================ traveler
    case 'hold': {
      // right fist grips the pepper grinder in front of the belt (palm anchor = grinder grip), left hand relaxed
      hR = mix(R.R, Hd(1, -0.2, 0.84), ss(k)); setG('R', 'grip', ss(k * 1.4)); idle();
      p.tilt = -0.02 * k;
      break;
    }
    case 'show': {
      // right arm up beside the face, the grinder shown to the camera with a proud tilt; left hand on the hip (hip gesture)
      hR = mix(Hd(1, -0.2, 0.84), Hd(1, 0.12, -0.28), ss(k)); setG('R', 'grip', 1);
      hL = mix(R.L, Hd(-1, 0.04, 0.8), ss(k)); setG('L', 'hip', ss(k * 1.3)); p.tilt = -0.05 * k; p.lean = -0.015 * k; p.headDy = br * 1.2 + 3 * k;
      break;
    }
    case 'tap': {
      // left forearm raised across the chest (blue watch to the lens), right index taps it
      hL = mix(R.L, [-72, -548], ss(k)); hR = mix(R.R, [-22, -532 + 7 * Math.max(0, sinT(t, 3.2)) * k], ss(k));
      setG('R', 'point', ss(k * 1.5)); setG('L', 'hip', ss(k * 1.5)); idle();
      break;
    }
    case 'popout': {
      // out of a portal: k 0 = leaning forward on the lead foot, arms out for balance .. 1 = landed upright; tau since landing drives a small recoil + scarf spring
      const e = ss(k), l = 1 - e, rec = tau >= 0 ? 7 * Math.exp(-9 * tau) * Math.abs(sinT(tau, 3.4)) : 0;
      hL = mix(R.L, Hd(-1, 0.55, 0.34), l); hR = mix(R.R, Hd(1, 0.5, 0.2), l);
      setG('L', 'open', l * 1.4); setG('R', 'open', l * 1.4);
      p.lean = 0.14 * l; p.dy = -4 * Math.sin(Math.PI * clamp01(k * 1.15)) + rec; p.legR = [26 * l, 26 * l * Math.sin(Math.PI * clamp01(k * 1.1))]; p.legL = [-14 * l, 0];
      p.tilt = 0.04 * l; p.headDy = br * 1.2 + 6 * l; p.brow = 4 * l; if (tau >= 0) p.sway = 6 * Math.exp(-6 * tau) * sinT(tau, 2.2);
      break;
    }
    case 'lift': {
      // both hands grip a heavy bar (low, at the belt) and heave it overhead: k 0..1; strain shakes the body + grimace, proud = chest out smug
      const e = ss(k), st = clamp01(o.strain ?? 0) * Math.sin(Math.PI * clamp01(k * 1.0)) ** 0.5, pr = clamp01(o.proud ?? 0);
      const sh = 2.4 * st * sinT(t, 13);
      hL = mix(Hd(-1, 0.1, 0.92), Hd(-1, -0.12, -1.3), e); hR = mix(Hd(1, 0.1, 0.92), Hd(1, -0.12, -1.3), e); p.stretch = 0.7;
      hL[0] += sh; hR[0] += sh; hL[1] += 1.6 * st * sinT(t, 11); hR[1] += 1.6 * st * sinT(t, 11, 1);
      setG('L', 'grip', 1); setG('R', 'grip', 1);
      p.lean = -0.035 * e * (1 - pr * 0.5); p.dy = 10 * st * (1 - e * 0.5) * 0.6 + sh * 0.3; p.legSpread = 0.08 * st; p.headDy = br * 1.2 + 10 * st * (1 - e); p.tilt = -0.03 * st;
      p.eyeScale = 1 + 0.15 * st; p.face = pr > 0.5 ? 'smug' : st > 0.25 ? 'disgust' : p.face; p.sway = sh;
      break;
    }
    case 'swap': {
      // k 0..1: reach up to the board (0..0.33), pull it down to the chest (0.33..0.66), place the new one up (0.66..1)
      const u1 = ss(k / 0.33), u2 = ss((k - 0.33) / 0.33), u3 = ss((k - 0.66) / 0.34);
      const up = Hd(1, 0.28, -0.42), dn = Hd(1, 0.2, 0.2);
      const rt = k < 0.33 ? mix(R.R, up, u1) : k < 0.66 ? mix(up, dn, u2) : mix(dn, up, u3), lt = k < 0.33 ? mix(R.L, Hd(-1, 0.28, -0.42), u1) : k < 0.66 ? mix(Hd(-1, 0.28, -0.42), Hd(-1, 0.2, 0.2), u2) : mix(Hd(-1, 0.2, 0.2), Hd(-1, 0.28, -0.42), u3);
      hR = rt; hL = lt; setG('R', k < 0.33 || k > 0.66 ? 'open' : 'grip', 1); setG('L', k < 0.33 || k > 0.66 ? 'open' : 'grip', 1);
      p.lean = -0.03 * u2 * (1 - u3) + 0.03 * u1 * (1 - u2); p.headDy = br * 1.2 + 5 * u2; idle(0);
      break;
    }
    case 'thumbs': {
      hR = mix(R.R, Hd(1, 0.1, -0.3), ss(k)); setG('R', 'thumb', ss(k * 1.5)); p.tilt = -0.05 * k; p.lean = -0.01 * k; idle();
      break;
    }
    case 'wave': {
      hR = mix(R.R, Hd(1, 0.2, -0.58), ss(k)); hR[0] += 26 * k * sinT(t, 2.2); setG('R', 'open', ss(k * 1.5)); p.tilt = -0.05 * k; idle();
      if (id !== 'traveler') { hL = mix(R.L, Hd(-1, 0.02, 0.78), ss(k)); setG('L', 'fist', ss(k * 1.3)); run.smug = Math.max(sm, 0.7 * k); run.cheeks = k; }
      break;
    }
    case 'point': {
      const a = o.aim ?? 0; hR = mix(R.R, Hd(1, 0.95, -0.3 + a * 0.6), ss(k)); setG('R', 'point', ss(k * 1.5)); idle();
      break;
    }
    // ================================================================ ruler
    case 'slam': {
      // right arm raised high (k), then the fist slams down on the barrier (slam 0..1, the caller uses inQuad); tau since the impact: body recoil, turban + brows spring
      const sl = clamp01(o.slam ?? 0), e = ss(k);
      const raise = mix(R.R, Hd(1, 0.05, -1.05), e), down = Hd(1, -0.55, 0.78); p.stretch = 0.6;
      const rec = tau >= 0 ? 9 * Math.exp(-14 * tau) * Math.abs(sinT(tau, 5)) : 0;
      hR = mix(raise, down, sl); hR[1] -= rec; setG('R', 'fist', ss(Math.max(k, sl) * 1.6));
      hL = mix(R.L, Hd(-1, -0.08, 0.82), e); setG('L', 'fist', ss(k * 1.3));
      p.lean = -0.04 * e * (1 - sl) + 0.07 * sl; p.headDy = br * 1.2 + 9 * sl + (tau >= 0 ? 4 * Math.exp(-12 * tau) : 0); p.tilt = -0.03 * e;
      run.smug = Math.max(sm, 0.35 * e + 0.4 * sl); run.turban = { sway: tau >= 0 ? 28 * Math.exp(-4.2 * tau) * sinT(tau, 3.1) : -10 * e * (1 - sl) };
      brow([4 * e, 0.08 * e + 0.2 * sl], [4 * e, 0.08 * e + 0.2 * sl]); run.brooch = tau >= 0 ? Math.exp(-6 * tau) : 0;
      if (tau >= 0) { p.dy = rec * 0.6; p.sway = 5 * Math.exp(-8 * tau) * sinT(tau, 4); }
      break;
    }
    case 'smug': {
      // hands clasped at the belly, chin up, grin (o.smug widens it)
      hL = mix(R.L, Hd(-1, -0.2, 0.74), ss(k)); hR = mix(R.R, Hd(1, -0.2, 0.74), ss(k)); setG('L', 'fist', ss(k * 1.3)); setG('R', 'relax', 1);
      p.tilt = -0.04 * k; p.lookY = -0.15 * k; idle(); run.smug = Math.max(sm, 0.8 * k); run.cheeks = k; brow([5 * k, -0.1 * k], [8 * k, -0.18 * k]);
      break;
    }
    case 'rub': {
      // greedy hand-rub: both hands together at the chest, rubbing in small circles; brows alternate, grin
      const c1 = sinT(t, 3.3), c2 = sinT(t, 3.3, Math.PI / 2);
      hL = mix(R.L, Hd(-1, -0.52, 0.42), ss(k)); hR = mix(R.R, Hd(1, -0.52, 0.42), ss(k));
      hL[0] += 8 * k * c1; hL[1] += 5 * k * c2; hR[0] -= 8 * k * c1; hR[1] -= 5 * k * c2;
      setG('L', 'fist', ss(k * 1.4)); setG('R', 'fist', ss(k * 1.4)); p.lean = 0.02 * k; idle(); p.headDy = br * 1.2 + 4 * k;
      run.smug = Math.max(sm, 0.95 * k); run.cheeks = k; brow([6 * k + 2 * sinT(t, 1.6), 0.18 * k], [6 * k + 2 * sinT(t, 1.6, 2), -0.18 * k]);
      break;
    }
    case 'shrug': {
      // shoulders up (head sinks, arms lift), palms up and out, brows up, mouth turned down
      const e = ss(k), tt = sinT(t, 0.8);
      hL = mix(R.L, Hd(-1, 0.55, 0.5), e); hR = mix(R.R, Hd(1, 0.55, 0.5), e);
      hL[1] -= 9 * e; hR[1] -= 9 * e; setG('L', 'open', ss(k * 1.5)); setG('R', 'open', ss(k * 1.5));
      p.headDy = br * 1.2 + 15 * e; p.tilt = 0.08 * e; p.lean = -0.01 * e; p.sway = 3 * e * tt; p.squash = -0.01 * e; p.elbowL = -1; p.elbowR = -1;
      run.frown = 0.8 * e; run.smug = 0; brow([14 * e, -0.35 * e], [14 * e, -0.35 * e]); p.lookY = 0.1 * e;
      break;
    }
    case 'give': {
      // both forearms forward at the belly, hands cupped under the sack; release opens the hands and drops the weight
      const rel = clamp01(o.release ?? 0), e = ss(k);
      hL = mix(R.L, Hd(-1, -0.42, 0.7), e); hR = mix(R.R, Hd(1, -0.42, 0.7), e); hL[1] += 10 * rel; hR[1] += 10 * rel;
      setG('L', 'cup', ss(k * 1.3)); setG('R', 'cup', ss(k * 1.3)); p.lean = 0.05 * e; p.headDy = br * 1.2 + 4 * e; idle(0);
      run.smug = Math.max(sm, 0.55 * e + 0.3 * rel); run.cheeks = e; brow([2 * e, 0], [2 * e, 0]);
      break;
    }
    // ================================================================ sailor
    case 'panic': {
      // flailing: arms thrown up and thrashing at different rates, compass swung wildly, eyes wide, yelling, sweat, running on the spot, body shaking
      const a = sinT(t, 2.6), b = sinT(t, 3.3, 1.1), c1 = sinT(t, 2.9, 2.2), d = sinT(t, 3.7, 0.4);
      hL = mix(R.L, Hd(-1, 0.5 + 0.2 * a, -0.5 + 0.22 * b), ss(k)); hR = mix(R.R, Hd(1, 0.45 + 0.2 * c1, -0.45 + 0.22 * d), ss(k));
      setG('L', 'open', ss(k * 1.5)); setG('R', 'open', ss(k * 1.5));
      p.sway = 5 * k * sinT(t, 7.2); p.dy = -5 * k * Math.abs(sinT(t, 3.6)); p.legL = [0, 22 * k * Math.max(0, sinT(t, 3.6))]; p.legR = [0, 22 * k * Math.max(0, sinT(t, 3.6, Math.PI))];
      p.tilt = 0.08 * k * sinT(t, 2.9); p.lean = 0.03 * k * sinT(t, 3.1, 1); p.eyeScale = 1 + 0.45 * k; p.face = 'terror'; p.sweat = (t * 1.1) % 1;
      run.yell = 0.9 * k * (0.75 + 0.25 * sinT(t, 6)); run.smug = 0; brow([0, 0], [0, 0]); p.browL = [16 * k, 0.1]; p.browR = [16 * k, -0.1];
      if (o.compass !== false) run.compass = { show: 1, ang: t * 11 };
      run.cap = { flop: 0.5 * k * sinT(t, 3.1, 0.6) };
      break;
    }
    case 'receive': {
      // both hands out in front, palms up, leaning in; happy anticipation
      const e = ss(k);
      hL = mix(R.L, Hd(-1, -0.34, 0.6), e); hR = mix(R.R, Hd(1, -0.34, 0.6), e); setG('L', 'cup', ss(k * 1.3)); setG('R', 'cup', ss(k * 1.3));
      p.lean = 0.05 * e; p.headDy = br * 1.2 + 4 * e; idle(0); run.smug = Math.max(sm, 0.5 * e); run.cheeks = 0.6 * e; p.browL = [8 * e, 0]; p.browR = [8 * e, 0];
      break;
    }
    case 'spin': {
      // lost: turning on the spot (o.phase = turns, caller uses spinView), compass held out at arm's length with the needle spinning, dizzy wobble
      const ph = o.phase ?? 0, wob = sinT(t, 1.7);
      hR = mix(R.R, Hd(1, 0.58, 0.08 + 0.06 * wob), ss(k)); setG('R', 'cup', ss(k * 1.4)); hL = mix(R.L, Hd(-1, 0.42, 0.52 + 0.1 * sinT(t, 2.3)), ss(k)); setG('L', 'open', ss(k * 1.4));
      p.tilt = 0.12 * wob * k; p.lean = 0.03 * sinT(t, 1.7, 1); p.sway = 5 * sinT(t, 1.7, 2); p.eyeScale = 1.2; p.face = 'worried'; p.sweat = (t * 0.6) % 1; void ph;
      run.compass = { show: o.compass === false ? 0 : 1, ang: t * 16 }; run.frown = 0.3; run.jaw = 0.25; run.cap = { flop: 0.55 * sinT(t, 1.7, 0.5) };
      break;
    }
    case 'cancel': {
      // wave-off: both hands up in front, flat, sweeping side to side; head shaking no; mouth set
      const sw = sinT(t, 2.6), e = ss(k);
      hL = mix(R.L, Hd(-1, 0.12 + 0.2 * sw, -0.12), e); hR = mix(R.R, Hd(1, 0.12 - 0.2 * sw, -0.12), e); setG('L', 'open', ss(k * 1.5)); setG('R', 'open', ss(k * 1.5));
      p.turn = (view === 'front' ? 0.5 : 0) * e * sinT(t, 2.6, 0.4) + (p.turn as number); p.tilt = 0.05 * e * sw; p.lean = -0.025 * e; idle();
      run.frown = 0.5 * e; brow([5 * e, 0.3 * e], [5 * e, -0.3 * e]); p.browL = [8 * e, 0.25]; p.browR = [8 * e, -0.25]; run.cap = { flop: 0.25 * e * sw };
      break;
    }
    case 'climb': {
      // happy hop onto a cart: k 0 crouch .. 0.35 take-off .. 0.7 apex .. 1 landed on the seat (the caller moves the billboard along the arc; the pose lifts the legs, swings the arms up)
      const crouch = 1 - ss(k / 0.22), air = Math.sin(Math.PI * clamp01((k - 0.15) / 0.8));
      hL = mix(R.L, Hd(-1, 0.55, -0.35), air); hR = mix(R.R, Hd(1, 0.55, -0.35), air); setG('L', 'open', air); setG('R', 'open', air);
      p.dy = 14 * crouch; p.legL = [10 * air, 30 * air]; p.legR = [-8 * air, 18 * air]; p.lean = 0.05 * crouch - 0.04 * air; p.headDy = br * 1.2 + 4 * crouch;
      run.smug = Math.max(sm, 0.9); run.cheeks = 1; p.browL = [8 * air, 0]; p.browR = [8 * air, 0]; run.cap = { flop: -0.4 * air };
      if (o.compass !== false) run.compass = { show: 1, ang: 0.4 };
      break;
    }
    case 'sit': {
      // seated on a cart: p.sit lowers the hips onto the seat anchor; the left hand rests on the knee, the right holds the compass / waves / holds the sack
      const e = ss(k);
      p.sit = e; hL = mix(R.L, Hd(-1, -0.12, 1.28), e);
      if (o.wave) { hR = mix(R.R, Hd(1, 0.22, -0.5), e); hR[0] += 22 * e * sinT(t, 2.4); setG('R', 'open', ss(k * 1.5)); } else { hR = mix(R.R, Hd(1, -0.28, 1.0), e); setG('R', 'cup', ss(k * 1.3)); }
      setG('L', 'relax', 1); idle(); run.smug = Math.max(sm, 0.9 * e); run.cheeks = e; p.sway = br * 1.5 + 2 * sinT(t, 0.9);
      if (!o.wave && o.compass !== false) run.compass = { show: 1, ang: 0.3 * sinT(t, 0.5) };
      run.cap = { flop: 0.2 * sinT(t, 1.2) };
      break;
    }
    case 'triumph': {
      const e = ss(k);
      hL = mix(R.L, Hd(-1, 0.42, -0.72), e); hR = mix(R.R, Hd(1, 0.42, -0.78), e); setG('L', 'open', ss(k * 1.4)); setG('R', 'cup', ss(k * 1.4));
      p.tilt = -0.05 * e; p.lean = -0.03 * e; idle(); run.smug = Math.max(sm, e); run.cheeks = e; p.dy = -3 * e * Math.abs(sinT(t, 1.4)); p.browL = [10 * e, 0]; p.browR = [10 * e, 0];
      if (o.compass !== false) run.compass = { show: 1, ang: 0.5 * sinT(t, 0.9) }; run.cap = { flop: 0.3 * sinT(t, 1.4, 0.8) };
      break;
    }
  }
  // spring-driven secondary motion
  if (id === 'traveler') { run.scarf = scarfAt(t, move === 'popout' ? tau : kick, move === 'popout' ? 0.55 : 0.4, (p.lean as number) ?? 0); }
  if (kick >= 0 && id === 'ruler') run.turban = { sway: (((run.turban as { sway?: number } | undefined)?.sway) ?? 0) + 18 * Math.exp(-4.2 * kick) * sinT(kick, 3.1) };
  if (kick >= 0 && id === 'sailor' && !run.cap) run.cap = { flop: 0.5 * Math.exp(-4 * kick) * sinT(kick, 2.2) };
  if (id === 'sailor' && !run.cap) run.cap = { flop: 0.12 * sinT(t, 0.6) };
  if (id === 'ruler' && !run.turban) run.turban = { sway: 3 * sinT(t, 0.5) };
  // idle blue-watch glint on the Traveler, brooch gleam for the Ruler
  if (id === 'ruler' && run.brooch === undefined) run.brooch = Math.max(0, sinT(t, 0.23) - 0.96) * 25;
  run.gw = gw;
  p.handL = hL; p.handR = hR; if (p.stretch === undefined) p.stretch = 0.45;
  p.run = run;
  return p as StumblePose;
}

/** Sailor 'spin' view: phase in turns (1 = one full turn). Discrete engine views front / q34 / back: sx = billboard x-scale that narrows at each switch (paper-flip squash) so no view change shows as a pop */
export function spinView(phase: number): { view: View; facing: 1 | -1; sx: number } {
  const a = ((phase % 1) + 1) % 1, s = a * 6; // 6 sectors: front, q34+, q34 back-quarter, back, q34-, q34
  const i = Math.floor(s), f = s - i, edge = Math.min(f, 1 - f), sx = 0.55 + 0.45 * ss(edge / 0.25);
  const seq: [View, 1 | -1][] = [['front', 1], ['q34', 1], ['back', 1], ['back', -1], ['q34', -1], ['front', -1]];
  const [view, facing] = seq[i % 6];
  return { view, facing, sx };
}

// ------------------------------------------------------------------------------------------------ hand anchors (props)
const ANCH = new WeakMap<StumbleActor, Record<string, [number, number]>>();
/** actor.draw(p) + remember this actor's palm anchors (the drawer's anchor store is global): ALWAYS draw cast actors through this */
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
/** the Traveler's watch face (3D glow sprite position), valid after drawCast */
export function watchAnchor(actor: StumbleActor): THREE.Vector3 | null {
  const pt = (ANCH.get(actor) ?? EXT_STATE.out).watchL; if (!pt) return null;
  const k = actor.height / 900, m = actor.mesh, flip = m.scale.x < 0 ? -1 : 1;
  const right = new THREE.Vector3(Math.cos(m.rotation.y), 0, -Math.sin(m.rotation.y)).multiplyScalar(flip);
  return m.position.clone().addScaledVector(right, (pt[0] - 512) * k * Math.abs(m.scale.x)).add(new THREE.Vector3(0, (1000 - pt[1]) * k, 0));
}
/** hip seat plane of the seated Sailor above the feet-centre origin (sprite px; world m = SEAT_PX x height / 900): put the cart bed top at that height */
export const SEAT_PX = 290;
export function handAnchorPx(id: CastId, side: 'L' | 'R', move: Move, o: PoseOpts = {}): { pt: V2; ang: number } | null {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024;
  const c = cv.getContext('2d')!; drawChar(c, castSpec(id), pose(id, move, o));
  const pt = EXT_STATE.out['hand' + side], an = EXT_STATE.out['ang' + side];
  return pt ? { pt: [pt[0] - 512, pt[1] - 1000], ang: an ? an[0] : 0 } : null;
}

// ------------------------------------------------------------------------------------------------ tracks (sequencing without snaps)
export interface Key { t: number; ramp?: number; move: Move; o?: PoseOpts | ((u: number) => PoseOpts) }
/** A sequence of moves for one character: at time key.t the pose eases (easeInOutSine over key.ramp s, default 0.3) from the previous key's pose (which keeps animating) into this key's pose. u = seconds since key.t is passed to function-valued opts. Every field is blended by blendPose, hand gestures included (gesture weights), so nothing snaps. */
export function track(id: CastId, keys: Key[], t: number, base: PoseOpts = {}): StumblePose {
  const at = (i: number): StumblePose => { const kk = keys[i], o = typeof kk.o === 'function' ? kk.o(t - kk.t) : kk.o ?? {}; return pose(id, kk.move, { ...base, ...o, t }); };
  let i = 0; while (i + 1 < keys.length && t >= keys[i + 1].t) i++;
  let cur = at(i);
  if (i > 0) { const ramp = keys[i].ramp ?? 0.3, e = easeInOutSine((t - keys[i].t) / ramp); if (e < 1) cur = blendPose(at(i - 1), cur, e); }
  return cur;
}

/** reference real sequences (seconds; every key's o gets u = seconds since the key) used by the stills / filmstrips.
 *  SLAM (impact 1.30): Ruler stands smug, raises the R arm (0.3-0.9), slams (1.1-1.30), recoil; Sailor panics from 1.4.
 *  LIFT: Traveler stands (grinder hold), lifts the barrier 0.4-2.2 with strain, proud 2.4; Ruler shrugs 2.2; swaps the board 3.0-4.6.
 *  SACK: Ruler gives (0.4-1.2), release 1.5; Sailor receives 0.2, happy; then CLIMB 2.6-3.5 and SIT 3.5. */
export const SEQ: Record<'SLAM' | 'LIFT' | 'SACK' | 'CART', { T?: Key[]; R?: Key[]; S?: Key[] }> = {
  SLAM: {
    R: [
      { t: 0, move: 'smug', o: { k: 1, smug: 0.5, face: 'smug' } },
      { t: 0.3, ramp: 0.45, move: 'slam', o: (u) => ({ k: ss(u / 0.55), slam: 0, face: 'smug' }) },
      { t: 1.0, ramp: 0.12, move: 'slam', o: (u) => ({ k: 1, slam: inQ(u / 0.3), tau: u - 0.3, face: 'smug' }) },
      { t: 2.2, ramp: 0.5, move: 'rub', o: (u) => ({ k: ss(u / 0.5), face: 'smug' }) },
    ],
    S: [
      { t: 0, move: 'stand', o: {} },
      { t: 1.35, ramp: 0.5, move: 'panic', o: (u) => ({ k: ss(u / 0.5) }) },
    ],
  },
  LIFT: {
    T: [
      { t: 0, move: 'hold', o: { k: 1, face: 'smug' } },
      { t: 0.3, ramp: 0.35, move: 'lift', o: { k: 0, strain: 0 } },
      { t: 0.5, ramp: 0.2, move: 'lift', o: (u) => ({ k: ss(u / 1.7), strain: 1 }) },
      { t: 2.4, ramp: 0.3, move: 'lift', o: (u) => ({ k: 1, strain: 0.6 * Math.max(0, 1 - u / 0.4), proud: ss(u / 0.3), kick: u }) },
      { t: 3.2, ramp: 0.5, move: 'swap', o: (u) => ({ k: ss(u / 1.6) * 0.99, face: 'smug' }) },
      { t: 5.0, ramp: 0.4, move: 'thumbs', o: (u) => ({ k: ss(u / 0.4), face: 'smug' }) },
    ],
    R: [
      { t: 0, move: 'smug', o: { k: 1, smug: 0.5, face: 'smug' } },
      { t: 2.4, ramp: 0.4, move: 'shrug', o: (u) => ({ k: ss(u / 0.4) }) },
    ],
  },
  SACK: {
    R: [
      { t: 0, move: 'shrug', o: { k: 1 } },
      { t: 0.5, ramp: 0.6, move: 'give', o: (u) => ({ k: ss(u / 0.7), face: 'smug' }) },
      { t: 1.7, ramp: 0.25, move: 'give', o: (u) => ({ k: 1, release: ss(u / 0.3), face: 'smug' }) },
      { t: 2.6, ramp: 0.5, move: 'wave', o: (u) => ({ k: ss(u / 0.5), face: 'smug' }) },
    ],
    S: [
      { t: 0, move: 'cancel', o: (u) => ({ k: 1 }) },
      { t: 0.4, ramp: 0.5, move: 'receive', o: (u) => ({ k: ss(u / 0.6), face: 'smug' }) },
      { t: 2.0, ramp: 0.3, move: 'climb', o: (u) => ({ k: ss(u / 1.3) }) },
      { t: 3.4, ramp: 0.5, move: 'sit', o: (u) => ({ k: ss(u / 0.6), wave: true }) },
    ],
  },
  CART: { S: [{ t: 0, move: 'sit', o: { k: 1, wave: true } }] },
};
