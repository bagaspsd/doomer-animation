// Acting for the blocky cast: reusable motion helpers, all PURE FUNCTIONS OF t (a render is frame-addressed, so nothing here
// keeps state: springs are closed-form step responses, blinks and glances come from seeded schedules).
//
//   springs      spring(t, keys) / springV: a track of target values smoothed by a damped spring: overshoot and settle
//   anticipation `windup` (a small move the other way before a big one), arm keys take `ant`
//   follow       arms lag the body a few frames and settle on their own (lower frequency), the head lags the torso
//   squash       `squashPulse` (subtle: the blocks stay blocks), `hit` (a landing/impact: dip, hop, settle)
//   idle         breathing, weight shift, glances (saccades), blinks on a seeded schedule
//   faces        `faceAt`: named faces eased into each other (with a pop), plus brows, smile, lip sync (`lipSync`)
//   gestures     ARM presets and `G` (point, slam, hands to head, shrug, cross arms, phone to ear...) as arm keys, solved
//                with the blocky arm IK so arms travel through continuous shoulder/elbow angles, never preset switches
//   turns        `viewAt`: front/side/back switches as a squash-flip (pose.viewFrom/viewK)
//   walk         `walkTo`: entry/exit with a walk cycle
//
// `perform(t, spec)` stacks all of it into a Pose for Film.put.
import * as THREE from 'three';
import { Face, Pose } from '../../engine/cast';
import { BODY, ikArm } from '../../engine/blocky';
import { clamp01, hash1, lerp, noise1, rng, smoothstep } from '../../engine/util';
import { FACE_SNAP_FRAMES, FPS } from '../../engine/rigspec';
import allWords from './words.json';
const WORDS_ALL = allWords as Word[];
import { Word } from '../../types';

// ------------------------------------------------------------------------------------------------ springs
/** Step response of a damped spring at x seconds after the step: f in Hz, z the damping ratio (1 critical, <1 overshoots). */
export function stepResponse(x: number, f: number, z: number): number {
  if (x <= 0) return 0;
  const w = 2 * Math.PI * f;
  if (z >= 0.999) return 1 - (1 + w * x) * Math.exp(-w * x);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + ((z * w) / wd) * Math.sin(wd * x));
}

export interface SKey {
  t: number;
  v: number;
  f?: number; // this move's spring frequency (Hz): higher is snappier
  z?: number; // this move's damping ratio: 0.4 bouncy ... 1 none
}
/** A value that jumps to each key's v at its t and is carried there by a damped spring (the sum of step responses). */
export function spring(t: number, keys: SKey[], f = 3.4, z = 0.62): number {
  if (!keys.length) return 0;
  let v = keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (t > k.t) v += (k.v - keys[i - 1].v) * stepResponse(t - k.t, k.f ?? f, k.z ?? z);
  }
  return v;
}
/** The same for vectors (arm angles). `ant` reverses that fraction of the move for `lead` seconds first: an anticipation. */
export interface VKey<T extends number[]> {
  t: number;
  v: T;
  f?: number;
  z?: number;
  ant?: number;
  lead?: number;
}
export function springV<T extends number[]>(t: number, keys: VKey<T>[], f = 3.4, z = 0.62): T {
  const exp: VKey<T>[] = [];
  keys.forEach((k, i) => {
    if (i > 0 && k.ant) {
      const p = keys[i - 1].v;
      exp.push({ t: k.t - (k.lead ?? 0.11), v: p.map((x, j) => x - k.ant! * (k.v[j] - x)) as T, f: 7, z: 0.8 });
    }
    exp.push(k);
  });
  const out = exp[0].v.slice() as T;
  for (let i = 1; i < exp.length; i++) {
    const k = exp[i];
    if (t > k.t) {
      const r = stepResponse(t - k.t, k.f ?? f, k.z ?? z);
      for (let j = 0; j < out.length; j++) out[j] += (k.v[j] - exp[i - 1].v[j]) * r;
    }
  }
  return out;
}
/** A scalar track from a start value and [t, v, f?, z?] moves, in time order. */
export const track = (v0: number, ...ks: [number, number, number?, number?][]): SKey[] => [{ t: -1e9, v: v0 }, ...ks.map(([t, v, f, z]) => ({ t, v, f, z }))];
/** Insert a wind-up before each move of a scalar track: the value dips the other way by `amt` of the move, `lead` s early. */
export function windup(keys: SKey[], amt = 0.18, lead = 0.1): SKey[] {
  const o: SKey[] = [];
  keys.forEach((k, i) => {
    if (i > 0) o.push({ t: k.t - lead, v: keys[i - 1].v - amt * (k.v - keys[i - 1].v), f: 7, z: 0.8 });
    o.push(k);
  });
  return o;
}

// ------------------------------------------------------------------------------------------------ one-shot impulses
/** A nod: chin up a touch first (anticipation), then down hard at t0 and back, the spring overshooting. -1..1 on pose.nod. */
export function nod(t: number, t0: number, amp = 1, hold = 0.14): number {
  return spring(t, [
    { t: -1e9, v: 0 },
    { t: t0 - 0.16, v: -0.28 * amp, f: 6, z: 0.8 },
    { t: t0, v: amp, f: 8.5, z: 0.5 },
    { t: t0 + hold, v: 0, f: 4.2, z: 0.55 },
  ]);
}
/** A head shake: a damped swing side to side (headX px / turn), starting at t0. */
export function shake(t: number, t0: number, amp = 1, hz = 2.6, decay = 5): number {
  const x = t - t0;
  if (x <= 0) return 0;
  return amp * Math.exp(-decay * x) * Math.sin(2 * Math.PI * hz * x) * smoothstep(0, 0.03, x);
}
/** A landing or impact: the figure dips (squash), hops back past rest and settles. Returns {squash, bob}. */
export function hit(t: number, t0: number, amt = 0.05): { squash: number; bob: number } {
  const v = spring(t, [{ t: -1e9, v: 0 }, { t: t0, v: -amt, f: 9, z: 0.45 }, { t: t0 + 0.07, v: 0, f: 5, z: 0.42 }]);
  return { squash: 1 + v, bob: -v * 60 };
}
/** A squash and stretch pulse on pose.squash: a stretch (> 1) into the move at t0 then a squash, subtle (blocks stay blocks). */
export function squashPulse(t: number, t0: number, amt = 0.04): number {
  return 1 + spring(t, [{ t: -1e9, v: 0 }, { t: t0 - 0.08, v: amt * 0.8, f: 8, z: 0.7 }, { t: t0, v: -amt, f: 9, z: 0.5 }, { t: t0 + 0.12, v: 0, f: 4, z: 0.5 }]);
}
/** A tremor: fast noisy shake that comes in over `ramp` and goes out at `t1`. */
export function tremor(t: number, t0: number, t1: number, amp = 1, hz = 24): number {
  const k = smoothstep(t0, t0 + 0.15, t) * (1 - smoothstep(t1 - 0.2, t1, t));
  return k * amp * (noise1(t * hz, 5) * 0.7 + Math.sin(t * hz * 5.7) * 0.3);
}

// ------------------------------------------------------------------------------------------------ the arms
export type A4 = [number, number, number, number];
const B = BODY;
/** A hand target for each arm (screen x from the figure's centre line, canvas y) -> [out L, bend L, out R, bend R]. */
export function hands(l: [number, number], r: [number, number], k = 1): A4 {
  const a = ikArm(-1, l[0], l[1], k);
  const b = ikArm(1, r[0], r[1], k);
  return [a[0], a[1], b[0], b[1]];
}
const HW = B.HEAD_HW;
/** the table pose reaches forward onto the tabletop, so both arms are drawn foreshortened (flat 2D: shorter, not bent) */
export const TABLE_REACH = 1;
export const ARM = {
  down: [0.08, 0.1, 0.08, 0.1] as A4,
  rest: [0.12, 0.2, 0.12, 0.2] as A4,
  hips: hands([-(B.T_HW + 4), B.T_BOT - 40], [B.T_HW + 4, B.T_BOT - 40]),
  // forearms resting on the table edge, mittens splayed just above it (the target's final wide)
  table: [0.75, 1.75, 0.75, 1.75] as A4,
  cross: hands([66, B.T_TOP + 118], [-66, B.T_TOP + 136]),
  shrug: [0.6, 1.1, 0.6, 1.1] as A4,
  // hands (IK): to the temples, to the cheeks, clutched at the chest, a fist on the chin, a handset at the ear
  head: hands([-(HW + 10), B.HEAD_T + 60], [HW + 10, B.HEAD_T + 60]),
  face: hands([-52, B.HEAD_T + 150], [52, B.HEAD_T + 150]),
  chest: hands([-36, B.T_TOP + 100], [36, B.T_TOP + 100]),
  chin: hands([-120, B.T_TOP + 80], [22, B.HEAD_B + 14]),
  phoneR: [0.78, 1.42, ...ikArm(1, HW + 6, B.HEAD_T + 96)] as A4,
  reachL: [1.25, 0.25, 0.78, 1.42] as A4, // the left arm reaching out to the side and a little up (the phone, from the colonel's seat)
  slamUp: hands([-170, B.HEAD_T - 30], [170, B.HEAD_T - 30]),
  slamDn: hands([-150, B.T_BOT + 20], [150, B.T_BOT + 20]),
  clench: [0.3, 2.0, 0.3, 2.0] as A4, // fists up in front of the belly
  throwUp: [2.5, 0.5, 2.5, 0.5] as A4,
};
export type ArmName = keyof typeof ARM;
export interface ArmKey {
  t: number;
  a: ArmName | A4;
  f?: number;
  z?: number;
  ant?: number; // anticipation: the fraction of the move to reverse first
  lead?: number;
  tight?: boolean; // override the default (named presets in TIGHT are tight)
}
const asA4 = (a: ArmName | A4): A4 => (typeof a === 'string' ? ARM[a] : a);
/** Gestures allowed an elbow tighter than 135 degrees (rig spec: phone to ear, hands to head, point-up, slam wind-up; and, as
 *  an explicit exception, the forearms-on-the-table and hands-on-hips rests and crossed arms, which cannot be drawn straight). */
export const TIGHT: ArmName[] = ['cross', 'chest', 'head', 'face', 'chin', 'phoneR', 'slamUp', 'slamDn', 'clench', 'throwUp', 'hips', 'table'];
const isTight = (a: ArmName | A4, force?: boolean) => (force !== undefined ? force : typeof a === 'string' && TIGHT.includes(a));

/** Gesture library: each returns arm keys to splice into a track. t0 is the moment of the stress (the word), `from` where
 *  the arms were and `back` where they settle. */
export const G = {
  /** a point: the arm winds up, snaps out at t0 (aimed `up` radians above the horizontal), overshoots, holds, comes home at t1 */
  point(t0: number, t1: number, back: ArmName | A4, side: 'L' | 'R' = 'R', aim = 0.9): ArmKey[] {
    const ext: A4 = side === 'R' ? [0.78, 1.42, 1.1 + aim * 0.3, 0.06] : [1.1 + aim * 0.3, 0.06, 0.78, 1.42];
    return [{ t: t0 - 0.02, a: ext, f: 6.5, z: 0.5, ant: 0.28, lead: 0.13 }, { t: t1, a: back, f: 3, z: 0.75 }];
  },
  /** hands up, then slam down at t0 onto the desk and rebound a little */
  slam(t0: number, back: ArmName | A4): ArmKey[] {
    return [
      { t: t0 - 0.26, a: 'slamUp', f: 4.5, z: 0.6 },
      { t: t0, a: 'slamDn', f: 11, z: 0.42 },
      { t: t0 + 0.55, a: back, f: 3, z: 0.8 },
    ];
  },
  /** both hands clap to the head at t0, held to t1 */
  handsToHead(t0: number, t1: number, back: ArmName | A4): ArmKey[] {
    return [{ t: t0, a: 'head', f: 6, z: 0.5, ant: 0.15 }, { t: t1, a: back, f: 3, z: 0.8 }];
  },
  shrug(t0: number, t1: number, back: ArmName | A4): ArmKey[] {
    return [{ t: t0, a: 'shrug', f: 6, z: 0.45, ant: 0.2 }, { t: t1, a: back, f: 3.5, z: 0.7 }];
  },
  crossArms(t0: number, back: ArmName | A4 = 'cross'): ArmKey[] {
    return [{ t: t0, a: 'cross', f: 4.5, z: 0.6 }, { t: t0 + 99, a: back }];
  },
  /** the right hand to the ear (a handset), up over about 0.35 s */
  phoneToEar(t0: number, t1: number, back: ArmName | A4): ArmKey[] {
    return [{ t: t0, a: 'phoneR', f: 4, z: 0.7, ant: 0.1 }, { t: t1, a: back, f: 3.2, z: 0.8 }];
  },
};
/** 0..1 how tight an elbow the current gesture may have: a spring through each key's 0/1, so it never pops. */
export function armTight(t: number, keys: ArmKey[]): number {
  const ks = keys.slice().sort((a, b) => a.t - b.t);
  return clamp01(spring(t - 0.0, [{ t: -1e9, v: isTight(ks[0].a, ks[0].tight) ? 1 : 0 }, ...ks.slice(1).map((k) => ({ t: k.t, v: isTight(k.a, k.tight) ? 1 : 0, f: k.f, z: Math.max(k.z ?? 0.66, 0.9) }))], 3.6, 0.9));
}
/** 0..1 weight of the keys that satisfy `pick`, sprung like armTight */
export function armWeight(t: number, keys: ArmKey[], pick: (k: ArmKey) => boolean): number {
  const ks = keys.slice().sort((a, b) => a.t - b.t);
  return clamp01(spring(t, [{ t: -1e9, v: pick(ks[0]) ? 1 : 0 }, ...ks.slice(1).map((k) => ({ t: k.t, v: pick(k) ? 1 : 0, f: k.f, z: Math.max(k.z ?? 0.66, 0.9) }))], 3.6, 0.9));
}
/** Arm angles at t from a track of keys. */
export function armTrack(t: number, keys: ArmKey[]): A4 {
  const ks = keys.slice().sort((a, b) => a.t - b.t);
  return springV(t, ks.map((k) => ({ t: k.t, v: asA4(k.a), f: k.f, z: k.z, ant: k.ant, lead: k.lead })), 3.6, 0.66);
}

// ------------------------------------------------------------------------------------------------ the face
export interface FaceKey {
  t: number;
  face: Face;
  dur?: number; // the transition's length (s): default 0.22
  z?: number; // < 0.6 pops (brows overshoot)
}
/** Faces eased into each other: which face, which face it is going to and how far along (may overshoot). */
export function faceAt(t: number, keys: FaceKey[]): { face: Face; faceTo?: Face; faceK?: number } {
  let i = 0;
  for (let j = 0; j < keys.length; j++) if (t >= keys[j].t) i = j;
  if (i === 0) return { face: keys[0].face };
  const k = keys[i];
  // the spec: an expression change snaps in 2-3 frames (2.5 at 30 fps), with at most a one-frame, few-percent overshoot
  const dur = FACE_SNAP_FRAMES / FPS;
  const u = (t - k.t) / dur;
  if (u >= 1.35) return { face: k.face };
  const r = u >= 1 ? 1 + 0.035 * Math.sin(Math.PI * Math.min(1, (u - 1) / 0.35)) : smoothstep(0, 1, u) + 0.035 * Math.sin(Math.PI * u) * u;
  return { face: keys[i - 1].face, faceTo: k.face, faceK: r };
}

// ------------------------------------------------------------------------------------------------ lip sync from the word table
const VOW: Record<string, [number, number]> = { a: [0.85, 0.75], e: [0.5, 1], i: [0.4, 1], y: [0.4, 0.9], o: [0.75, 0], u: [0.55, 0.05] };
/** Mouth shapes that follow the syllables of the words said between `from` and `to`: each vowel group opens the jaw (a wide,
 *  e/i flat, o/u round), consonants close it, lips shut on a leading m/b/p. {} when nobody is speaking: the face's own mouth. */
export function lipSync(t: number, words: Word[], from: number, to: number, gain = 1): Pick<Pose, 'mouth' | 'mouthW'> {
  const ws = words.filter((w) => w.s >= from - 1e-3 && w.s < to);
  if (!ws.length) return {};
  const t0 = ws[0].s - 0.06;
  const t1 = ws[ws.length - 1].e + 0.1;
  if (t < t0 || t > t1) return {};
  let open = 0;
  let wid = 0.6;
  let wsum = 0;
  for (const w of ws) {
    if (t < w.s - 0.03 || t > w.e + 0.05) continue;
    const txt = w.w.toLowerCase().replace(/[^a-z]/g, '');
    const groups = txt.match(/[aeiouy]+/g) ?? ['a'];
    const n = groups.length;
    const dur = w.e - w.s;
    const lead = /^[mbp]/.test(txt) ? Math.min(0.06, dur * 0.25) : 0;
    groups.forEach((g, i) => {
      const c = w.s + lead + ((i + 0.5) * (dur - lead)) / n;
      const half = Math.max(0.05, (0.5 * (dur - lead)) / n);
      const x = (t - c) / half;
      if (Math.abs(x) >= 1) return;
      const a = 0.5 + 0.5 * Math.cos(Math.PI * x);
      const [o, wd] = VOW[g[g.length - 1]] ?? [0.5, 0.6];
      open += a * o;
      wid += a * (wd - 0.6);
      wsum += a;
    });
  }
  return { mouth: Math.min(1, open) * gain, mouthW: clamp01(wid) };
}

// ------------------------------------------------------------------------------------------------ whose mouth moves
/** The runs of words each speaker says in a row (words.json `spk`). A character's lips follow only their own runs. */
const RUNS = new Map<string, Word[][]>();
function runsOf(spk: string): Word[][] {
  let r = RUNS.get(spk);
  if (!r) {
    r = [];
    let cur: Word[] = [];
    for (const w of WORDS_ALL) {
      if (w.spk === spk) cur.push(w);
      else if (cur.length) { r.push(cur); cur = []; }
    }
    if (cur.length) r.push(cur);
    RUNS.set(spk, r);
  }
  return r;
}
/** The mouth for speaker `spk` at t: lip sync inside their runs of words, {} (the face's own mouth) everywhere else. */
export function speak(t: number, spk: 'C' | 'G', gain = 1): Pick<Pose, 'mouth' | 'mouthW'> {
  for (const run of runsOf(spk)) {
    if (t < run[0].s - 0.1 || t > run[run.length - 1].e + 0.15) continue;
    return lipSync(t, run, run[0].s, run[run.length - 1].s + 1e-3, gain);
  }
  return {};
}

// ------------------------------------------------------------------------------------------------ turns between views
export interface ViewKey {
  t: number;
  view: 'front' | 'side' | 'back';
  dur?: number; // 0.2 s
}
/** A turn is a squash-flip: pose.view, pose.viewFrom and pose.viewK (0..1) run over `dur`. */
export function viewAt(t: number, keys: ViewKey[]): Pick<Pose, 'view' | 'viewFrom' | 'viewK'> {
  let i = 0;
  for (let j = 0; j < keys.length; j++) if (t >= keys[j].t) i = j;
  if (i === 0) return { view: keys[0].view };
  const k = keys[i];
  const dur = k.dur ?? 0.2;
  const x = (t - k.t) / dur;
  if (x >= 1) return { view: k.view };
  return { view: k.view, viewFrom: keys[i - 1].view, viewK: x * x * (3 - 2 * x) };
}

// ------------------------------------------------------------------------------------------------ idle: breathing, weight shift, glances, blinks
const cache = new Map<string, number[]>();
/** A seeded schedule of event times up to 95 s: gaps from lo to hi seconds. */
function schedule(seed: number, tag: number, lo: number, hi: number): number[] {
  const key = `${seed}|${tag}|${lo}|${hi}`;
  let s = cache.get(key);
  if (!s) {
    const r = rng(seed * 7919 + tag * 104729);
    s = [];
    let t = r() * hi;
    while (t < 95) {
      s.push(t);
      t += lo + r() * (hi - lo);
    }
    cache.set(key, s);
  }
  return s;
}
const blinkEnv = (x: number) => {
  if (x < 0 || x > 0.16) return 0;
  if (x < 0.04) return smoothstep(0, 0.04, x);
  if (x < 0.065) return 1;
  return 1 - smoothstep(0.065, 0.16, x);
};
/** Blink amount 0..1 at t: seeded gaps 1.8 to 4.8 s, one in five a double blink, plus any forced blinks (at gaze shifts, beats). */
export function blinkAt(t: number, seed: number, forced: number[] = []): number {
  let k = 0;
  for (const b of schedule(seed, 1, 1.8, 4.8)) {
    if (t < b || t > b + 0.5) continue;
    k = Math.max(k, blinkEnv(t - b));
    if (hash1(b * 13 + seed) < 0.2) k = Math.max(k, blinkEnv(t - b - 0.27));
  }
  for (const b of forced) k = Math.max(k, blinkEnv(t - b));
  return k;
}
/** Glance: a spring-smoothed saccade track, mostly resting near centre with an occasional dart. Returns [x, y]. */
export function glance(t: number, seed: number, amt = 1): [number, number] {
  const ts = schedule(seed, 2, 0.7, 2.4);
  const kx: SKey[] = [{ t: -1e9, v: 0 }];
  const ky: SKey[] = [{ t: -1e9, v: 0 }];
  for (const s of ts) {
    if (s > t + 0.01) break;
    const a = hash1(s * 31 + seed);
    const b = hash1(s * 17 + seed * 3);
    kx.push({ t: s, v: (a < 0.45 ? 0 : (a - 0.5) * 1.6) * amt, f: 9, z: 0.55 });
    ky.push({ t: s, v: (b < 0.5 ? 0 : (b - 0.5) * 0.9) * amt, f: 9, z: 0.55 });
  }
  return [spring(t, kx), spring(t, ky)];
}
export interface Idle {
  breathe: number;
  sway: number;
  twist: number;
  tilt: number;
  headX: number;
  headY: number;
  nod: number;
  bob: number;
  brow: number;
}
/** The never-still layer: breathing (chest and a small bob), a slow weight shift, a drifting head. g scales all of it. */
export function idle(t: number, seed: number, g = 1): Idle {
  const ph = seed * 1.7;
  const br = Math.sin((2 * Math.PI * t) / 3.7 + ph);
  return {
    breathe: br * g,
    bob: -br * 1.8 * g,
    sway: g * (7 * noise1(t * 0.2 + seed, seed) + 3 * noise1(t * 0.55, seed + 5)),
    twist: g * 0.014 * noise1(t * 0.33, seed + 9),
    tilt: g * (0.03 * noise1(t * 0.42, seed + 2) + 0.012 * noise1(t * 1.3, seed + 3)),
    headX: g * 3.5 * noise1(t * 0.5, seed + 4),
    headY: g * (1.2 * br + 1.5 * noise1(t * 0.35, seed + 6)),
    nod: g * 0.07 * noise1(t * 0.3, seed + 7),
    brow: g * 0.1 * noise1(t * 0.7, seed + 8),
  };
}

// ------------------------------------------------------------------------------------------------ walking in and out
/** A walk from a to b between t0 and t1 (eased): the position, the walk-cycle phase for pose.walk (undefined when standing) and a lean. */
export function walkTo(t: number, t0: number, t1: number, a: THREE.Vector3, b: THREE.Vector3, stride = 0.42): { pos: THREE.Vector3; walk?: number; lean: number; bob: number } {
  const k = smoothstep(t0, t1, t);
  const pos = a.clone().lerp(b, k);
  if (t <= t0 || t >= t1) return { pos, lean: 0, bob: 0 };
  const dist = a.distanceTo(b) * k;
  const ph = dist / stride;
  const sp = Math.sin(Math.PI * clamp01((t - t0) / (t1 - t0)));
  return { pos, walk: ph, lean: 0.035 * sp, bob: -Math.abs(Math.sin(ph * Math.PI)) * 7 };
}

// ------------------------------------------------------------------------------------------------ the whole performance
type NumField = 'lean' | 'twist' | 'sway' | 'headX' | 'headY' | 'nod' | 'tilt' | 'shrug' | 'bob' | 'squash' | 'turn' | 'brow' | 'browSlant' | 'smile' | 'look' | 'lookY' | 'breathe' | 'shake';
export interface Perform {
  seed: number;
  face: FaceKey[];
  arms?: ArmKey[];
  armsFront?: boolean | ((t: number) => boolean);
  view?: ViewKey[];
  /** explicit gaze keys (pupil x -1..1, y); otherwise the idle glances */
  gaze?: { t: number; x: number; y?: number }[];
  /** extra spring-smoothed tracks for any numeric pose field, added to the idle */
  c?: Partial<Record<NumField, SKey[]>>;
  say?: { words: Word[]; from: number; to: number; gain?: number };
  /** this character's own voice: the lips follow ONLY the words words.json marks with this speaker (C colonel, G general); otherwise
   *  the face keeps its own expression (a silent character never moves its mouth) */
  voice?: 'C' | 'G';
  /** 0..1 over time: a held cold stare. Blinks and glances stop, the idle fades (the eyes, brows and mouth stay put) */
  still?: (t: number) => number;
  idle?: number | ((t: number) => number); // 0..2, default 1
  blinks?: number[]; // forced blink times
  /** arm lag (s) behind the body: follow-through. Default 0.04 */
  lag?: number;
  /** last word: read the pose so far (p) and return fields to set (add to p.squash etc. yourself) */
  extra?: (t: number, p: Pose) => Partial<Pose>;
}
const FIELDS: NumField[] = ['lean', 'twist', 'sway', 'headX', 'headY', 'nod', 'tilt', 'shrug', 'bob', 'squash', 'turn', 'brow', 'browSlant', 'smile', 'look', 'lookY', 'breathe', 'shake'];

/** Everything above stacked into a Pose at t. */
export function perform(t: number, o: Perform): Pose {
  const stillK = o.still ? o.still(t) : 0;
  const ig = typeof o.idle === 'function' ? o.idle(t) : o.idle ?? 1;
  const id = idle(t, o.seed, ig * (1 - 0.85 * stillK));
  const p: Pose = { ...faceAt(t, o.face) };
  const P = p as unknown as Record<string, number>;
  const base: Record<string, number> = { ...id };
  for (const f of FIELDS) {
    const keys = o.c?.[f];
    const v = keys ? spring(t, keys) : f === 'squash' ? 1 : 0;
    P[f] = (f === 'squash' ? v : (base[f] ?? 0) + v);
  }
  if (o.arms) {
    const lag = o.lag ?? 0.04;
    p.ang = armTrack(t - lag, o.arms);
    p.tight = armTight(t - lag, o.arms);
    p.reach = 1 - (1 - TABLE_REACH) * armWeight(t - lag, o.arms, (k) => k.a === 'table');
    p.armsFront = typeof o.armsFront === 'function' ? o.armsFront(t) : o.armsFront;
    // drag: arms swing against a fast torso move
    const tw = (t0: number) => (spring(t0, o.c?.twist ?? [{ t: 0, v: 0 }]) + 0.02 * spring(t0, o.c?.sway ?? [{ t: 0, v: 0 }]));
    const vel = (tw(t) - tw(t - 0.05)) / 0.05;
    p.ang[0] += -0.05 * vel;
    p.ang[2] += 0.05 * vel;
  }
  if (o.view) Object.assign(p, viewAt(t, o.view));
  // gaze and blinks
  const forced = (o.blinks ?? []).slice();
  for (const k of o.face.slice(1)) if (hash1(k.t * 9.1 + o.seed) < 0.75) forced.push(k.t + 0.03);
  if (o.gaze?.length) {
    for (const g of o.gaze.slice(1)) if (hash1(g.t * 5.3 + o.seed) < 0.6) forced.push(g.t + 0.02);
    const gx = spring(t, o.gaze.map((g) => ({ t: g.t, v: g.x, f: 8, z: 0.55 })));
    const gy = spring(t, o.gaze.map((g) => ({ t: g.t, v: g.y ?? 0, f: 8, z: 0.55 })));
    p.look = (p.look ?? 0) + gx * 1 + (glance(t, o.seed, 0.25)[0]);
    p.lookY = (p.lookY ?? 0) + gy + glance(t, o.seed, 0.25)[1];
  } else {
    const [gx, gy] = glance(t, o.seed, 1);
    p.look = (p.look ?? 0) + gx;
    p.lookY = (p.lookY ?? 0) + gy;
  }
  p.blinkK = blinkAt(t, o.seed, forced) * (stillK > 0.5 ? 0 : 1 - stillK);
  if (stillK > 0) {
    // the stare is a dead-straight gaze: glances and the idle's brow drift fade out with it
    p.look = (p.look ?? 0) * (1 - stillK);
    p.lookY = (p.lookY ?? 0) * (1 - stillK);
    p.brow = (p.brow ?? 0) * (1 - stillK);
  }
  if (o.say) Object.assign(p, lipSync(t, o.say.words, o.say.from, o.say.to, o.say.gain ?? 1));
  if (o.voice) Object.assign(p, speak(t, o.voice));
  if (o.extra) Object.assign(p, o.extra(t, p));
  return p;
}
export { lerp };
