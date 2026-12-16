// chars.ts: the animation layer for the Stumble cast. Everything is a pure function of time (no state between frames).
//
//   perform(who, 'laugh', t0, t, opts)      -> StumblePose   (a clip started at t0, sampled at t)
//   performSeq(who, [{clip,t0}, ...], t)    -> StumblePose   (cross-faded sequence of clips)
//   makeTalk(words) / talkAt(track, t)      -> lip-sync-like talk driver from words.json (mouth optional)
//   lookAt({head, target, cam})             -> {turn, look, lookY, tilt}  (eyes + head follow a world point)
//   costume(json)                           -> StumbleSpec   (re-exported from stumbledraw)
//
// The layers that perform() adds on top of a clip, all deterministic: breathing, seeded blinks, eye darts, overlap (arms drag behind
// the body, the head lags a jump), talk (head bob + brow + squash per syllable, optional mouth), look-at.
import { StumblePose, FaceName, PropName, armIK } from '../stumbledraw';
export { costume, registerOutfit } from '../stumbledraw';

// ------------------------------------------------------------------------------------------------ maths helpers
const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};
export const easeOutBack = (x: number, s = 1.70158) => {
  const k = clamp(x) - 1;
  return 1 + (s + 1) * k * k * k + s * k * k;
};
export const easeInOut = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x));
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const osc = (u: number, f: number, ph = 0) => Math.sin(TAU * f * u + ph);

/** deterministic hash -> [0,1) */
export function hash(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return ((x >>> 0) % 1000003) / 1000003;
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** smooth value noise in [-1,1] */
export function noise(t: number, seed = 0): number {
  const i = Math.floor(t);
  const f = t - i;
  const a = hash(i * 7919 + seed) * 2 - 1;
  const b = hash((i + 1) * 7919 + seed) * 2 - 1;
  return lerp(a, b, smooth(f));
}

/** step response of a 2nd-order spring (f Hz, damping ratio z): 0 -> 1 with overshoot when z < 1 */
export function springStep(x: number, f = 5, z = 0.5): number {
  if (x <= 0) return 0;
  const w = TAU * f;
  if (z >= 1) return 1 - Math.exp(-w * x) * (1 + w * x);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + ((z * w) / wd) * Math.sin(wd * x));
}
export type Keys = ReadonlyArray<readonly [number, number]>;
/** keyframes through a spring: the value jumps at each key time and the spring carries it there (overshoot / follow-through) */
export function kf(u: number, keys: Keys, f = 6, z = 0.5): number {
  let v = keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) break;
    v += (keys[i][1] - keys[i - 1][1]) * springStep(u - keys[i][0], f, z);
  }
  return v;
}
/** keyframes eased smoothly (no overshoot); `lin` = straight lines */
export function sm(u: number, keys: Keys, lin = false): number {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const k = (u - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0] || 1);
      return lerp(keys[i - 1][1], keys[i][1], lin ? k : smooth(k));
    }
  }
  return keys[keys.length - 1][1];
}
const env = (x: number) => Math.sin(Math.PI * clamp(x));

// ------------------------------------------------------------------------------------------------ personas
export interface Persona {
  amp: number; // gesture size
  speed: number; // idle tempo
  blinkEvery: number; // seconds between blinks (mean)
  jitter: number; // eye-dart amount
  face: FaceName; // resting face
}
const PERSONAS: Record<string, Persona> = {
  fabio: { amp: 1.15, speed: 1.0, blinkEvery: 3.4, jitter: 0.8, face: 'pill' },
  boss: { amp: 0.8, speed: 0.8, blinkEvery: 4.6, jitter: 0.4, face: 'cold' },
  lookout: { amp: 1.0, speed: 1.25, blinkEvery: 2.6, jitter: 1.3, face: 'pill' },
  crew: { amp: 0.9, speed: 0.85, blinkEvery: 3.8, jitter: 0.7, face: 'pill' },
};
export function registerPersona(who: string, p: Partial<Persona>) {
  PERSONAS[who] = { ...(PERSONAS[who] ?? { amp: 1, speed: 1, blinkEvery: 3.5, jitter: 1, face: 'pill' }), ...p };
}
const persona = (who: string): Persona => PERSONAS[who] ?? { amp: 1, speed: 1, blinkEvery: 3.5, jitter: 1, face: 'pill' };

/** global defaults: the client's characters have no mouth, so talk is head/brow/squash driven unless `mouth` is turned on */
export const defaults = { mouth: false };

// ------------------------------------------------------------------------------------------------ clips
export interface ClipArgs {
  S: number; // amplitude
  d: 1 | -1; // facing direction (clips are authored facing right; -1 mirrors left/right)
  h: (n: number) => number; // seeded hash 0..1
  prop?: PropName;
  aim: number; // point direction (radians from straight down)
  tempo: number;
}
export interface Clip {
  dur: number;
  loop?: boolean;
  desc: string;
  fn: (u: number, a: ClipArgs) => StumblePose;
}
type P = StumblePose;
const arms = (oL: number, bL: number, oR: number, bR: number) => ({ armL: [oL, bL] as [number, number], armR: [oR, bR] as [number, number] });
const sw = (u: number, key: Keys, f = 7, z = 0.5) => kf(u, key, f, z);

const CLIP_TABLE = {
  idle: {
    dur: 6, loop: true, desc: 'standing, weight shift, tiny arm sway',
    fn: (u, a) => ({ face: 'pill', sway: 7 * a.S * osc(u, 0.17), tilt: 0.02 * osc(u, 0.11), ...arms(0.2 + 0.02 * osc(u, 0.3), 0.06, 0.2 + 0.02 * osc(u, 0.27, 1), 0.06), legR: [0, Math.max(0, osc(u, 0.17 + 0.0, 0.8)) * 4] }),
  },
  idleBored: {
    dur: 8, loop: true, desc: 'slouching, looking around, an occasional sigh',
    fn: (u, a) => {
      const sigh = env((u % 4) / 1.2);
      return { face: osc(u, 0.12) > 0.55 ? 'tired' : 'pill', sway: 16 * a.S * osc(u, 0.13), tilt: 0.05 * osc(u, 0.09) + 0.03, look: 0.7 * osc(u, 0.11), lookY: 0.2, headDy: 10 + 8 * sigh, squash: 0.03 * sigh, breath: -sigh, ...arms(0.3, 0.2, 0.34 + 0.1 * osc(u, 0.2), 0.3) };
    },
  },
  talk: {
    dur: 5, loop: true, desc: 'talking: small hand beats on every phrase (pair with a TalkTrack)',
    fn: (u, a) => beats(u, a, 0.85, 0.7),
  },
  talkEmph: {
    dur: 5, loop: true, desc: 'explaining: big two-handed beats, leaning in',
    fn: (u, a) => ({ ...beats(u, a, 0.62, 1.15), lean: 0.04 * osc(u, 0.4) }),
  },
  walk: {
    dur: 1, loop: true, desc: 'walk cycle (phase from time; use `tempo`)',
    fn: (u, a) => {
      const ph = u * 1.7 * a.tempo;
      const s = Math.sin(TAU * ph);
      return { walk: ph, gait: 1, face: 'pill', tilt: 0.03 * s, ...arms(0.22 + 0.2 * s, 0.14, 0.22 - 0.2 * s, 0.14), squash: 0.03 * Math.abs(Math.cos(TAU * ph)) };
    },
  },
  run: {
    dur: 1, loop: true, desc: 'run cycle: lean, big strides, pumping arms',
    fn: (u, a) => {
      const ph = u * 2.7 * a.tempo;
      const s = Math.sin(TAU * ph);
      return { walk: ph, gait: 1.8, lean: 0.14, face: 'pill', tilt: 0.05 * s, headDy: 6 * s, ...arms(0.5 + 0.45 * s, 1.1, 0.5 - 0.45 * s, 1.1), squash: 0.05 * Math.abs(Math.cos(TAU * ph)) };
    },
  },
  sneak: {
    dur: 2.4, loop: true, desc: 'tiptoe: low, slow, hunched, darting eyes',
    fn: (u, a) => {
      const ph = u * 0.8 * a.tempo;
      const s = Math.sin(TAU * ph);
      return { walk: ph, gait: 0.7, squash: 0.18, lean: 0.07, face: 'cold', turn: 0.7 * osc(u, 0.3), look: 0.9 * osc(u, 0.3), headDy: 12, tilt: 0.06 * s, ...arms(0.5, 1.0, 0.5, 1.0) };
    },
  },
  skid: {
    dur: 0.8, desc: 'run stop: skid back, squash, arms windmill, settle',
    fn: (u, a) => ({ face: 'shock', lean: sw(u, [[0, 0.14], [0.05, -0.28], [0.4, 0.0]], 6, 0.45) * a.S, squash: sw(u, [[0, 0], [0.04, 0.22], [0.3, 0]], 8, 0.4), dx: 60 * (1 - easeOutCubic(u / 0.4)) * a.d, legSpread: 0.3 * env(u / 0.5), armL: [1.4 + osc(u, 3), 0.4], armR: [1.4 - osc(u, 3), 0.4], eyeScale: 1.2 }),
  },
  wave: {
    dur: 1.4, loop: true, desc: 'friendly wave with the right arm',
    fn: (u, a) => ({ face: 'relieved', mouth: 'grin', armL: [0.2, 0.06], armR: [sw(u, [[0, 0.2], [0.05, 2.35]], 7, 0.55), 0.7 + 0.55 * osc(u, 2.4) * a.S], tilt: 0.05 * osc(u, 1.2), gestR: 'open', sway: -6 * osc(u, 1.2) }),
  },
  point: {
    dur: 1.2, desc: 'snap-point (aim = angle from straight down, default sideways)',
    fn: (u, a) => ({ face: 'cold', turn: Math.sin(a.aim) * 0.5, look: Math.sin(a.aim) * 0.6, armL: [0.2, 0.05], armR: [sw(u, [[0, 0.2], [0.04, a.aim]], 9, 0.5), sw(u, [[0, 0.05], [0.04, 0.12]], 9, 0.5)], gestR: 'point', lean: sw(u, [[0, 0], [0.04, 0.05]], 8, 0.5) }),
  },
  pointUp: {
    dur: 1.2, desc: 'finger up: "one thing..."',
    fn: (u, a) => ({ face: 'cold', armL: [0.2, 0.05], armR: [sw(u, [[0, 0.2], [0.05, 2.5]], 9, 0.5), 0.15], gestR: 'point', headDy: -sw(u, [[0, 0], [0.06, 8]], 8, 0.5) * a.S, brow: 0.5 }),
  },
  shrug: {
    dur: 1.3, desc: 'shoulders up, palms out, head sinks',
    fn: (u, a) => ({ face: 'relieved', mouth: 'flat', armL: [sw(u, [[0, 0.2], [0.08, 0.95]], 8, 0.5), sw(u, [[0, 0.05], [0.08, 1.25]], 8, 0.5)], armR: [sw(u, [[0, 0.2], [0.08, 0.95]], 8, 0.5), sw(u, [[0, 0.05], [0.08, 1.25]], 8, 0.5)], headDy: sw(u, [[0, 0], [0.08, 22 * a.S], [0.8, 0]], 8, 0.55), squash: sw(u, [[0, 0], [0.08, 0.07], [0.8, 0]], 8, 0.5), tilt: sw(u, [[0, 0], [0.1, 0.12], [0.8, 0]], 7, 0.6), gestL: 'open', gestR: 'open', brow: 1 }),
  },
  facepalm: {
    dur: 2, desc: 'hand slaps the face, head droops, slow sigh',
    fn: (u, a) => ({ face: 'tired', handR: [sw(u, [[0, 120], [0.18, 6]], 9, 0.5), sw(u, [[0, -330], [0.18, -590]], 9, 0.5)], armL: [0.25, 0.2], elbowR: 1, tilt: sw(u, [[0, 0], [0.2, 0.1]], 6, 0.5) * a.S, headDy: sw(u, [[0, 0], [0.2, 18], [1.4, 24]], 6, 0.6), lean: 0.05 * smooth(u / 0.4), squash: 0.04 * env(u / 0.5) }),
  },
  headGrab: {
    dur: 2, loop: true, desc: 'hands clamped on head, shaking: "oh no"',
    fn: (u, a) => ({ face: 'panic', arms: 'headgrab', sway: 7 * a.S * osc(u, 9), sweat: (u * 0.9) % 1, tilt: 0.04 * osc(u, 8), eyeScale: 1.15 }),
  },
  cheer: {
    dur: 1.2, loop: true, desc: 'jumping cheer, both arms up',
    fn: (u, a) => {
      const b = Math.abs(osc(u, 0.8));
      return { face: 'happy', arms: 'cheer', dy: -90 * a.S * b, squash: 0.2 * Math.pow(1 - b, 6) - 0.1 * b, armL: [2.2 + 0.4 * b, 0.2], armR: [2.2 + 0.4 * b, 0.2], tilt: 0.04 * osc(u, 1.6), legSpread: 0.2 * b };
    },
  },
  fistPump: {
    dur: 1.2, loop: true, desc: 'yes! pumping the right fist',
    fn: (u, a) => {
      const p = Math.pow(Math.max(0, osc(u, 1.6)), 0.6);
      return { face: 'happy', armL: [0.25, 0.3], armR: [1.6 + 1.0 * p, 1.1 - 0.7 * p], dy: -10 * p, lean: -0.04 * p, squash: 0.05 * (1 - p), tilt: -0.05 * p, headDy: -6 * p * a.S };
    },
  },
  clap: {
    dur: 1, loop: true, desc: 'clapping',
    fn: (u, a) => {
      const k = 0.5 + 0.5 * Math.cos(TAU * 3.2 * u);
      const x = 16 + 62 * k;
      return { face: 'happy', handL: [-x, -400 - 20 * k], handR: [x, -400 - 20 * k], dy: -6 * Math.abs(osc(u, 1.6)), tilt: 0.04 * osc(u, 1.6), squash: 0.03 * (1 - k) * a.S };
    },
  },
  laugh: {
    dur: 1.6, loop: true, desc: 'rocking belly laugh: lean back, shake, tears',
    fn: (u, a) => {
      const r = osc(u, 2.4);
      return { face: 'laugh', lean: 0.24 * r * a.S, tilt: 0.22 * osc(u, 2.4, 1.0) * a.S, dy: -8 * Math.abs(osc(u, 4.8)), squash: 0.06 * Math.abs(osc(u, 4.8)), headDy: -10 * Math.abs(osc(u, 4.8)), tear: (u * 1.1) % 1, armL: [0.5 + 0.15 * osc(u, 4.8), 2.0], armR: [0.5 - 0.15 * osc(u, 4.8), 1.9], sway: 14 * osc(u, 2.4, 1.6), legSpread: 0.08 };
    },
  },
  cry: {
    dur: 2, loop: true, desc: 'sobbing: hands at the eyes, shoulders shaking, tear streams',
    fn: (u, a) => ({ face: 'cry', handL: [-72, -596 + 4 * osc(u, 7)], handR: [72, -596 - 4 * osc(u, 7)], dy: 4 * osc(u, 7) * a.S, headDy: 10 + 4 * osc(u, 7, 1), tilt: 0.05 * osc(u, 0.7), squash: 0.03 * (0.5 + 0.5 * osc(u, 7)), tear: (u * 1.3) % 1 }),
  },
  doubleTake: {
    dur: 1.6, desc: 'glance away, then snap back: eyes pop, hat jumps, "!"',
    fn: (u, a) => ({
      face: u < 0.42 ? 'pill' : 'shock',
      turn: sw(u, [[0, 0.75], [0.42, 0]], 14, 0.55) * a.d,
      look: sw(u, [[0, 0.8], [0.42, 0]], 14, 0.5) * a.d,
      eyeScale: sw(u, [[0, 1], [0.42, 1.5], [0.9, 1.2]], 10, 0.4),
      squash: sw(u, [[0, 0], [0.42, -0.2], [0.55, 0.0]], 9, 0.45),
      hatLift: sw(u, [[0, 0], [0.42, 70], [0.7, 0]], 8, 0.45) * a.S,
      lean: sw(u, [[0, 0], [0.42, -0.12], [0.9, 0]], 8, 0.5),
      headDy: sw(u, [[0, 6], [0.42, -16], [0.9, 0]], 9, 0.5),
      mark: u > 0.5 ? { kind: '!' as const, k: clamp((u - 0.5) / 1.0) } : undefined,
      arms: 'down', sweat: u > 0.7 ? (u * 0.8) % 1 : undefined,
    }),
  },
  shock: {
    dur: 1.6, desc: 'frozen shock: eyes pop, body stretches, hat lifts',
    fn: (u, a) => ({ face: 'shock', eyeScale: sw(u, [[0, 1], [0.05, 1.5], [0.5, 1.3]], 11, 0.35), squash: sw(u, [[0, 0], [0.05, -0.25], [0.5, -0.06]], 10, 0.4), hatLift: sw(u, [[0, 0], [0.05, 90 * a.S], [0.6, 8]], 7, 0.35), mouth: 'o', armL: [sw(u, [[0, 0.2], [0.05, 0.9]], 10, 0.5), 0.3], armR: [sw(u, [[0, 0.2], [0.05, 0.9]], 10, 0.5), 0.3], headDy: -14, sway: 3 * osc(u, 25) * smooth((u - 0.3) / 0.3), sweat: u > 0.5 ? (u * 0.7) % 1 : undefined }),
  },
  fearShake: {
    dur: 1.5, loop: true, desc: 'trembling in fear, hands up at the chest, sweating',
    fn: (u, a) => ({ face: 'worried', arms: 'chest', sway: 5 * a.S * osc(u, 17), dx: 2 * osc(u, 23), tilt: 0.04 * osc(u, 14), squash: 0.05, sweat: (u * 0.9) % 1, legSpread: 0.08, look: 0.4 * osc(u, 0.9), armL: [0.4 + 0.06 * osc(u, 19), 2.2], armR: [0.4 - 0.06 * osc(u, 19), 2.2] }),
  },
  nervous: {
    dur: 3, loop: true, desc: 'fidgeting hands, darting eyes, sweat',
    fn: (u, a) => ({ face: 'worried', handL: [-34 + 14 * osc(u, 2.5), -330 + 8 * osc(u, 3.1)], handR: [34 - 14 * osc(u, 2.5), -326 - 8 * osc(u, 3.1)], look: hash(Math.floor(u / 0.7) + 5) * 2 - 1, sweat: (u * 0.7) % 1, sway: 5 * osc(u, 0.5) * a.S, tilt: 0.05 * osc(u, 0.4), squash: 0.03 }),
  },
  panic: {
    dur: 1, loop: true, desc: 'running in place in panic, arms flailing',
    fn: (u, a) => {
      const ph = u * 3.4 * a.tempo;
      return { face: 'panic', walk: ph, gait: 1.5, lean: 0.05 * osc(u, 3.4), armL: [2.1 + 0.5 * osc(u, 3.4), 0.3], armR: [2.1 - 0.5 * osc(u, 3.4), 0.3], sweat: (u * 1.2) % 1, dx: 3 * osc(u, 13), tilt: 0.08 * osc(u, 3.4), eyeScale: 1.15 };
    },
  },
  think: {
    dur: 3, loop: true, desc: 'hand on chin, eyes up, one brow raised, "hmm"',
    fn: (u, a) => ({ face: 'pill', handR: [34, -486 + 4 * osc(u, 0.6)], gestR: 'point', armL: [0.55, 1.85], tilt: 0.1 + 0.03 * osc(u, 0.3), lookY: -0.9, look: 0.5, browL: [14, 0.12], browR: [-2, 0.0], headDx: 8, sway: -6 * a.S, mark: { kind: 'dots', k: ((u % 3) / 3) * 0.9 + 0.05 } }),
  },
  nod: {
    dur: 1, desc: 'yes: two nods',
    fn: (u, a) => ({ face: 'pill', headDy: sw(u, [[0, 0], [0.1, 18 * a.S], [0.26, -2], [0.38, 15 * a.S], [0.56, 0]], 8, 0.7), headSquash: 0.05, ...arms(0.2, 0.06, 0.2, 0.06) }),
  },
  shake: {
    dur: 1.1, desc: 'no: head shakes side to side (turn + tilt)',
    fn: (u, a) => ({ face: 'tired', turn: sw(u, [[0, 0], [0.12, -0.85], [0.34, 0.85], [0.56, -0.75], [0.78, 0.6], [1, 0]], 9, 0.8), look: 0, tilt: 0.04 * osc(u, 2.2), brow: -0.2 * a.S }),
  },
  salute: {
    dur: 1.6, desc: 'crisp salute, held',
    fn: (u, a) => ({ face: 'cold', handR: [sw(u, [[0, 200], [0.12, 96]], 12, 0.6), sw(u, [[0, -300], [0.12, -652]], 12, 0.6)], armL: [0.12, 0.02], squash: -0.03 * a.S, headDy: -6, gestR: 'open' }),
  },
  bow: {
    dur: 1.6, desc: 'bow: head dips, hat comes down, rises',
    fn: (u, a) => ({ face: 'relieved', headDy: sm(u, [[0, 0], [0.35, 84 * a.S], [0.95, 84 * a.S], [1.4, 0]]), squash: sm(u, [[0, 0], [0.35, 0.08], [0.95, 0.08], [1.4, 0]]), tilt: sm(u, [[0, 0], [0.35, 0.06], [0.95, 0.06], [1.4, 0]]), headSquash: sm(u, [[0, 0], [0.35, 0.3], [0.95, 0.3], [1.4, 0]]), arms: 'down', handL: [-60, -300], handR: [60, -300] }),
  },
  steer: {
    dur: 4, loop: true, desc: 'both hands on a ship wheel (the wheel is an item), rocking with the helm',
    fn: (u, a) => {
      const r = 0.45 * osc(u, 0.4) * a.S;
      const R = 138;
      return { face: 'cold', item: { kind: 'wheel', x: 0, y: -330, rot: r, s: 0.92 }, handL: [-R * Math.cos(r), -330 - R * Math.sin(r)], handR: [R * Math.cos(r), -330 + R * Math.sin(r)], lean: 0.03 * Math.sin(r * 2), sway: 10 * Math.sin(r), tilt: 0.04 * r };
    },
  },
  push: {
    dur: 1.6, loop: true, desc: 'pushing hard against something, straining',
    fn: (u, a) => {
      const s = 0.5 + 0.5 * osc(u, 1.1);
      return { face: 'angry', handL: [-64, -400], handR: [64, -400], lean: 0.1 + 0.03 * s, squash: 0.05 + 0.05 * s, walk: u * 0.9, gait: 0.35, sweat: (u * 0.9) % 1, headDy: 8, tilt: 0.04 * osc(u, 1.1) * a.S, legSpread: 0.15 };
    },
  },
  pull: {
    dur: 2, loop: true, desc: 'tugging a heavy rope: lean back, heave',
    fn: (u, a) => {
      const s = Math.max(0, osc(u, 0.9));
      return { face: 'yell', mouth: 'teeth', handL: [-90 + 16 * s, -380 + 20 * s], handR: [90 - 16 * s, -380 + 20 * s], lean: -0.1 - 0.06 * s, squash: 0.06 * s, dx: -14 * s * a.d, sweat: (u * 0.8) % 1, legSpread: 0.25 };
    },
  },
  throw: {
    dur: 1.2, desc: 'wind-up, throw with the right arm, follow-through (release at 0.38 s)',
    fn: (u, a) => ({ face: 'cold', handR: [sw(u, [[0, 150], [0.12, 250], [0.38, 120], [0.55, 80]], 11, 0.5), sw(u, [[0, -300], [0.12, -650], [0.38, -330], [0.55, -230]], 11, 0.45)], armL: [sw(u, [[0, 0.2], [0.12, 0.9], [0.4, 0.4]], 9, 0.5), 0.3], lean: sw(u, [[0, 0], [0.12, -0.14], [0.38, 0.16], [0.7, 0.03]], 9, 0.45), squash: sw(u, [[0, 0], [0.12, 0.08], [0.38, -0.1], [0.55, 0]], 9, 0.5), tilt: sw(u, [[0, 0], [0.12, -0.08], [0.38, 0.1], [0.7, 0]], 8, 0.5), legR: [0, sw(u, [[0, 0], [0.38, 22], [0.8, 0]], 8, 0.6)] }),
  },
  carry: {
    dur: 1, loop: true, desc: 'carrying a heavy crate (an item) while walking',
    fn: (u, a) => {
      const ph = u * 1.25 * a.tempo;
      const s = Math.sin(TAU * ph);
      return { face: 'cold', walk: ph, gait: 0.75, item: { kind: 'crate', x: 0, y: -300, s: 0.9 }, handL: [-150, -300], handR: [150, -300], lean: -0.05, squash: 0.05 + 0.03 * Math.abs(s), tilt: 0.03 * s, headDy: 6 };
    },
  },
  binoculars: {
    dur: 5, loop: true, desc: 'scanning with binoculars (item held at the eyes), then lowering to react',
    fn: (u, a) => {
      const x = 22 * osc(u, 0.25) * a.S;
      return { face: 'pill', item: { kind: 'binocs', x: x, y: -610, s: 1.0, front: true }, handL: [-122 + x, -586], handR: [122 + x, -586], sway: x * 0.3, tilt: 0.04 * osc(u, 0.25), look: 0.5 * osc(u, 0.25), headDx: x * 0.5, squash: 0.02 };
    },
  },
  lookAround: {
    dur: 3.2, desc: 'looks left, right, back to centre (a hand over the brow)',
    fn: (u, a) => ({ face: 'pill', turn: sw(u, [[0, 0], [0.2, -0.85], [1.2, 0.85], [2.3, 0]], 8, 0.8) * a.d, look: sw(u, [[0, 0], [0.15, -0.9], [1.15, 0.9], [2.25, 0]], 9, 0.7) * a.d, tilt: sw(u, [[0, 0], [0.2, -0.05], [1.2, 0.05], [2.3, 0]], 6, 0.8), sway: sw(u, [[0, 0], [0.2, -8], [1.2, 8], [2.3, 0]], 6, 0.8) * a.S }),
  },
  crossArms: {
    dur: 4, loop: true, desc: 'arms folded, foot tapping, unimpressed',
    fn: (u, a) => ({ face: 'smug', handL: [96, -372], handR: [-96, -346], elbowL: 1, elbowR: 1, sway: 5 * osc(u, 0.2), legR: [0, 14 * Math.max(0, osc(u, 2)) * a.S], tilt: 0.03 * osc(u, 0.15), headDy: -6, lookY: 0.2 }),
  },
  sitPhone: {
    dur: 4, loop: true, desc: 'seated, scrolling a phone, feet swinging',
    fn: (u, a) => ({ face: 'smug', sit: 1, holdR: 'phone', handR: [86, -398 + 6 * osc(u, 1.3)], handL: [-70, -330], lookY: 0.9, tilt: 0.05, headDy: 10, legL: [0, 20 + 18 * osc(u, 0.6)], legR: [0, 20 - 18 * osc(u, 0.6)], sway: 4 * osc(u, 0.2) * a.S, propRotR: -0.2 }),
  },
  sitIdle: {
    dur: 4, loop: true, desc: 'seated, hands on knees, legs swinging',
    fn: (u, a) => ({ face: 'pill', sit: 1, armL: [0.5, 1.2], armR: [0.5, 1.2], legL: [0, 18 + 16 * osc(u, 0.55)], legR: [0, 18 - 16 * osc(u, 0.55)], sway: 6 * osc(u, 0.17) * a.S, tilt: 0.03 * osc(u, 0.2) }),
  },
  standUp: {
    dur: 1.1, desc: 'rise from a seat: lean forward, push, stretch up',
    fn: (u, a) => ({ face: 'pill', sit: sw(u, [[0, 1], [0.3, 1], [0.75, 0]]), lean: sm(u, [[0, 0], [0.3, 0.16], [0.7, 0.02], [1.0, 0]]), squash: sw(u, [[0, 0], [0.28, 0.12], [0.7, -0.1], [1, 0]], 8, 0.5) * a.S, armL: [sm(u, [[0, 0.5], [0.3, 0.9], [0.8, 0.2]]), 0.6], armR: [sm(u, [[0, 0.5], [0.3, 0.9], [0.8, 0.2]]), 0.6], headDy: sm(u, [[0, 0], [0.3, 12], [0.9, 0]]) }),
  },
  jump: {
    dur: 1.2, desc: 'crouch, leap, land (dy carries the height; use airHeight() for the shadow)',
    fn: (u, a) => {
      const x = clamp((u - 0.25) / 0.55);
      const air = 4 * x * (1 - x);
      const land = u >= 0.8 ? sw(u, [[0, 0], [0.8, 0.4], [1.2, 0]], 9, 0.45) : 0;
      return { face: air > 0.05 ? 'happy' : 'pill', dy: -170 * a.S * air, squash: u < 0.25 ? 0.38 * smooth(u / 0.25) : u < 0.8 ? 0.38 * (1 - smooth((u - 0.25) / 0.08)) * 0 - 0.22 * air : land, armL: [u < 0.25 ? 0.2 : lerp(0.3, 2.4, air), 0.2], armR: [u < 0.25 ? 0.2 : lerp(0.3, 2.4, air), 0.2], legSpread: 0.3 * air };
    },
  },
  fall: {
    dur: 1.8, desc: 'trip, flail, topple over onto the back, dizzy',
    fn: (u, a) => ({ face: u < 0.7 ? 'shock' : u < 1.0 ? 'panic' : 'dizzy', rot: sw(u, [[0, 0], [0.25, 0.3], [0.7, 1.5]], 4.5, 0.6), dy: sw(u, [[0, 0], [0.7, 8]], 6, 0.5), dx: 40 * sm(u, [[0, 0], [0.7, 1]]) * a.d - 215 * Math.sin(sw(u, [[0, 0], [0.25, 0.3], [0.7, 1.5]], 4.5, 0.6)), legSpread: sm(u, [[0.1, 0], [0.7, 0.7]]), armL: [2.0 + 0.3 * osc(u, 3), 0.3], armR: [2.2 - 0.3 * osc(u, 3), 0.3], squash: sw(u, [[0, 0], [0.7, 0.18], [1.0, 0]], 9, 0.4), mark: u > 1.0 ? { kind: 'star' as const, k: clamp((u - 1.0) / 0.8) } : undefined }),
  },
  tumble: {
    dur: 1.2, loop: true, desc: 'ragdoll tumble through the air: spin, limp arms, spread legs',
    fn: (u, a) => ({ face: 'dizzy', rot: u * TAU * 0.9 * a.S * a.d, legSpread: 1, armL: [1.9 + 0.5 * osc(u, 1.3), 0.3], armR: [2.2 - 0.5 * osc(u, 1.3), 0.3], armsLimp: 1, dy: -20 * osc(u, 0.8), dx: -215 * Math.sin(u * TAU * 0.9 * a.S * a.d) }),
  },
  faint: {
    dur: 1.6, desc: 'swoon: knees go, topple back, arms limp',
    fn: (u, a) => ({ face: u < 0.4 ? 'tired' : 'dizzy', rot: sw(u, [[0, 0], [0.45, -0.18], [1.0, -1.52]], 5, 0.6), squash: sm(u, [[0, 0], [0.5, 0.2], [1.0, 0.1]]), dy: sm(u, [[0.3, 0], [1.0, 14]]), legSpread: sm(u, [[0.5, 0], [1.0, 0.5]]), armL: [0.5 + 0.2 * osc(u, 2), 0.2], armR: [0.7, 0.3], lid: sm(u, [[0, 0], [0.4, 0.6]]), dx: -30 * sm(u, [[0.4, 0], [1, 1]]) * a.d - 215 * Math.sin(sw(u, [[0, 0], [0.45, -0.18], [1.0, -1.52]], 5, 0.6)) }),
  },
  stagger: {
    dur: 1.4, desc: 'staggering back from a hit, wobbling to a stop',
    fn: (u, a) => {
      const e = Math.exp(-3.2 * u);
      return { face: u < 0.9 ? 'dizzy' : 'cold', sway: 60 * a.S * e * Math.cos(TAU * 2.2 * u), lean: -0.28 * e * Math.cos(TAU * 2.2 * u + 0.3), dx: -40 * e * a.d, legL: [0, 18 * Math.max(0, osc(u, 2.2)) * e], legR: [0, 18 * Math.max(0, -osc(u, 2.2)) * e], armL: [1.2 * e + 0.2, 0.4], armR: [1.2 * e + 0.2, 0.4], tilt: 0.2 * e * osc(u, 2.2, 1), squash: 0.1 * e };
    },
  },
  bonk: {
    dur: 1.5, desc: 'bonked on the head: head squashes, hat pops off and drops back, stars',
    fn: (u, a) => ({ face: u < 1.0 ? 'dizzy' : 'tired', headSquash: sw(u, [[0, 0], [0.04, 1.4 * a.S], [0.3, 0]], 8, 0.35), squash: sw(u, [[0, 0], [0.04, 0.32], [0.35, 0]], 8, 0.4), hatLift: sw(u, [[0, 0], [0.04, 170], [0.45, 0]], 4, 0.35), hatRot: sw(u, [[0, 0], [0.04, 0.9], [0.45, 0]], 4, 0.4), tilt: 0.14 * Math.exp(-2.4 * u) * osc(u, 2.6), sway: 14 * Math.exp(-2.6 * u) * osc(u, 2.6), mark: { kind: 'star', k: clamp(u / 1.4) }, arms: 'down', eyeScale: 1 }),
  },
  slam: {
    dur: 1, desc: 'both fists slam the table; head jolts, anger mark',
    fn: (u, a) => ({ face: 'angry', armL: [sw(u, [[0, 0.3], [0.1, 2.2], [0.26, 0.55]], 12, 0.5), sw(u, [[0, 0.3], [0.1, 0.4], [0.26, 0.3]], 12, 0.5)], armR: [sw(u, [[0, 0.3], [0.1, 2.2], [0.26, 0.55]], 12, 0.5), sw(u, [[0, 0.3], [0.1, 0.4], [0.26, 0.3]], 12, 0.5)], lean: sw(u, [[0, 0], [0.1, -0.08], [0.26, 0.1], [0.6, 0.0]], 9, 0.5), squash: sw(u, [[0, 0], [0.26, 0.1], [0.6, 0]], 11, 0.4) * a.S, headDy: sw(u, [[0, 0], [0.26, 16], [0.6, 0]], 10, 0.4), mark: u > 0.26 ? { kind: 'anger' as const, k: clamp((u - 0.26) / 0.7) } : undefined }),
  },
  thumbsUp: {
    dur: 1.2, desc: 'thumbs up with a wink',
    fn: (u, a) => ({ face: u > 0.25 ? 'wink' : 'happy', handR: [sw(u, [[0, 170], [0.1, 150]], 10, 0.5), sw(u, [[0, -300], [0.1, -470]], 10, 0.5)], gestR: 'thumb', armL: [0.2, 0.06], tilt: sw(u, [[0, 0], [0.2, -0.08]], 7, 0.5), squash: sw(u, [[0, 0], [0.1, 0.06], [0.4, 0]], 9, 0.5) * a.S }),
  },
  yell: {
    dur: 1.2, loop: true, desc: 'shouting: leaning in, fists tight, head shaking, anger mark',
    fn: (u, a) => ({ face: 'yell', lean: 0.1 + 0.04 * osc(u, 3), headDy: 3 * osc(u, 15), tilt: 0.05 * osc(u, 12), squash: 0.05 * Math.abs(osc(u, 3)) * a.S, armL: [0.4, 0.15], armR: [0.4, 0.15], mark: { kind: 'anger', k: 0.5 }, sway: 4 * osc(u, 14) }),
  },
  scheme: {
    dur: 1.6, loop: true, desc: 'rubbing hands together, evil grin, shifty look',
    fn: (u, a) => ({ face: 'evil', handL: [-30 + 18 * osc(u, 5), -340], handR: [30 - 18 * osc(u, 5), -340], lean: 0.07, tilt: 0.05 * osc(u, 0.5), look: 0.8 * osc(u, 0.45), headDy: 8, squash: 0.02 * a.S }),
  },
  sleep: {
    dur: 4, loop: true, desc: 'asleep on his feet: head droops, big slow breathing, zzz',
    fn: (u, a) => ({ face: 'sleep', tilt: 0.14 + 0.03 * osc(u, 0.25), headDy: 26 + 8 * osc(u, 0.25), breath: osc(u, 0.25), sway: 10 * osc(u, 0.12) * a.S, arms: 'relax', mark: { kind: 'zzz', k: ((u % 2) / 2) * 0.9 + 0.05 } }),
  },
  hero: {
    dur: 4, loop: true, desc: 'hands on hips, chin up, smug',
    fn: (u, a) => ({ face: 'smug', arms: 'hips', headDy: -8, sway: 4 * osc(u, 0.2) * a.S, tilt: -0.03, lookY: -0.3, legSpread: 0.05 }),
  },
  dance: {
    dur: 1.1, loop: true, desc: 'bouncing dance, arms alternating',
    fn: (u, a) => {
      const f = 1.8 * a.tempo;
      return { face: 'happy', dy: -16 * a.S * Math.abs(osc(u, f)), sway: 26 * a.S * osc(u, f / 2), tilt: 0.1 * osc(u, f / 2, 0.5), armL: [1.0 + 1.2 * Math.max(0, osc(u, f / 2)), 0.5], armR: [1.0 + 1.2 * Math.max(0, -osc(u, f / 2)), 0.5], legL: [0, 22 * Math.max(0, osc(u, f / 2))], legR: [0, 22 * Math.max(0, -osc(u, f / 2))], squash: 0.05 * (1 - Math.abs(osc(u, f))) };
    },
  },
  freeze: {
    dur: 2, loop: true, desc: 'frozen stiff, wide stare, a tremor',
    fn: (u, a) => ({ face: 'stare', arms: 'down', squash: -0.04, sway: 1.5 * osc(u, 20), sweat: (u * 0.6) % 1, eyeScale: 1.2 * a.S }),
  },
  announce: {
    dur: 3, loop: true, desc: 'shouting through a megaphone',
    fn: (u, a) => ({ face: 'yell', holdR: 'megaphone', handR: [120, -520 + 6 * osc(u, 2)], armL: [0.3, 0.2], lean: 0.05, headDy: 4 * osc(u, 4), tilt: 0.03 * osc(u, 1.3) * a.S }),
  },
  hold: {
    dur: 4, loop: true, desc: 'holds a prop (opts.prop) at his side',
    fn: (u, a) => ({ face: 'pill', holdR: a.prop ?? 'clipboard', handR: [262, -330], armL: [0.2, 0.06], sway: 5 * osc(u, 0.17) * a.S, tilt: 0.02 * osc(u, 0.1) }),
  },
  show: {
    dur: 1.6, desc: 'proudly raises a prop (opts.prop) like a game-show host',
    fn: (u, a) => ({ face: 'relieved', holdR: a.prop ?? 'sign', handR: [sw(u, [[0, 262], [0.1, 262]], 9, 0.5), sw(u, [[0, -330], [0.1, -540]], 9, 0.5)], armL: [sw(u, [[0, 0.2], [0.1, 0.9]], 8, 0.5), 0.5], lean: sw(u, [[0, 0], [0.1, -0.05]], 8, 0.5), headDy: -6, tilt: -0.05 }),
  },
  drink: {
    dur: 2.6, desc: 'raises a mug, sips, lowers it (ahhh)',
    fn: (u, a) => ({ face: u > 0.6 && u < 1.5 ? 'relieved' : 'pill', holdR: 'mug', handR: [sm(u, [[0, 176], [0.5, 40], [1.4, 40], [1.9, 176]]), sm(u, [[0, -330], [0.5, -500], [1.4, -500], [1.9, -330]])], armL: [0.2, 0.06], tilt: sm(u, [[0.4, 0], [0.7, -0.1], [1.3, -0.1], [1.7, 0]]) * a.S, lid: sm(u, [[0.5, 0], [0.8, 0.8], [1.3, 0.8], [1.6, 0]]) }),
  },
  peek: {
    dur: 2.4, desc: 'leans out sideways to peek around a corner, eyes darting, pulls back',
    fn: (u, a) => ({ face: 'worried', sway: sm(u, [[0, 0], [0.4, 120], [1.7, 120], [2.1, 0]]) * a.d * a.S, tilt: sm(u, [[0, 0], [0.4, 0.22], [1.7, 0.22], [2.1, 0]]) * a.d, lean: 0.12 * sm(u, [[0, 0], [0.4, 1], [1.7, 1], [2.1, 0]]) * a.d, look: (0.9 * osc(u, 0.9)) , arms: 'chest', squash: 0.05 }),
  },
  tantrum: {
    dur: 1, loop: true, desc: 'stomping foot to foot, fists clenched, steaming',
    fn: (u, a) => {
      const s = osc(u, 1.5);
      return { face: 'yell', legL: [0, 28 * Math.max(0, s)], legR: [0, 28 * Math.max(0, -s)], dy: 0, squash: 0.08 * Math.pow(Math.abs(Math.cos(Math.PI * 1.5 * u)), 6) * a.S, armL: [0.55 + 0.4 * Math.max(0, s), 0.2], armR: [0.55 + 0.4 * Math.max(0, -s), 0.2], sway: 12 * s, mark: { kind: 'anger', k: 0.5 }, tilt: 0.06 * s };
    },
  },
  cower: {
    dur: 1.6, loop: true, desc: 'crouched, hands over the head, trembling',
    fn: (u, a) => ({ face: 'panic', arms: 'headgrab', squash: 0.3, sway: 5 * a.S * osc(u, 16), lean: 0.1, headDy: 24, sweat: (u * 0.9) % 1, legSpread: 0.15, tilt: 0.05 * osc(u, 11) }),
  },
} satisfies Record<string, Clip>;

/** the rest of the talk gesture logic: a hand beat per phrase */
function beats(u: number, a: ClipArgs, period: number, size: number): P {
  const n = Math.floor(u / period);
  const x = (u - n * period) / period;
  const e = Math.pow(env(clamp(x / 0.7)), 1.3);
  const right = a.h(n) > 0.35;
  const both = size > 1 && a.h(n + 99) > 0.4;
  const hi = 0.25 + 0.5 * a.h(n + 7);
  const g = (side: boolean) => [0.2 + (side ? e * (0.55 + 0.6 * hi) * size : 0), 0.06 + (side ? e * (0.7 + 0.5 * a.h(n + 3)) * size : 0)] as [number, number];
  return { face: 'pill', armL: g(!right || both), armR: g(right || both), gestL: e > 0.5 ? 'open' : 'mitt', gestR: e > 0.5 ? 'open' : 'mitt', sway: 6 * a.S * osc(u, 0.31) * (right ? 1 : -1), tilt: 0.03 * osc(u, 0.4) };
}

export type ClipName = keyof typeof CLIP_TABLE;
export const CLIPS: Record<ClipName, Clip> = CLIP_TABLE as Record<ClipName, Clip>;
export const CLIP_NAMES = Object.keys(CLIP_TABLE) as ClipName[];

// ------------------------------------------------------------------------------------------------ pose utilities
const NUMERIC_SWAP: Array<[keyof P, keyof P]> = [['armL', 'armR'], ['handL', 'handR'], ['elbowL', 'elbowR'], ['gestL', 'gestR'], ['holdL', 'holdR'], ['legL', 'legR'], ['browL', 'browR'], ['propRotL', 'propRotR']];
/** face the other way: swap left/right limbs and negate lateral values (clips are authored facing right) */
export function mirrorPose(p: P): P {
  const o: Record<string, unknown> = { ...p };
  for (const [a, b] of NUMERIC_SWAP) {
    const va = o[a as string];
    const vb = o[b as string];
    if (va === undefined) delete o[b as string];
    else o[b as string] = va;
    if (vb === undefined) delete o[a as string];
    else o[a as string] = vb;
  }
  for (const k of ['handL', 'handR']) {
    const v = o[k] as [number, number] | undefined;
    if (v) o[k] = [-v[0], v[1]];
  }
  for (const k of ['legL', 'legR']) {
    const v = o[k] as [number, number] | undefined;
    if (v) o[k] = [-v[0], v[1]];
  }
  for (const k of ['browL', 'browR']) {
    const v = o[k] as [number, number] | undefined;
    if (v) o[k] = v; // brows already per side, tilt is mirrored by the swap
  }
  for (const k of ['lean', 'sway', 'tilt', 'turn', 'look', 'dx', 'rot', 'headDx', 'hatRot']) if (typeof o[k] === 'number') o[k] = -(o[k] as number);
  if (o.item) {
    const it = { ...(o.item as NonNullable<P['item']>) };
    if (it.x !== undefined) it.x = -it.x;
    if (it.rot !== undefined) it.rot = -it.rot;
    o.item = it;
  }
  const m = o.mark as P['mark'] | undefined;
  if (m) o.mark = { ...m, side: ((m.side ?? 1) * -1) as 1 | -1 };
  if (o.legSpread === undefined) delete o.legSpread;
  return o as P;
}

/** cross-fade two poses: numbers and [a,b] pairs interpolate, everything else switches at the midpoint */
export function blendPose(a: P, b: P, k: number): P {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const o: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  const zero: Record<string, number> = { squash: 0, tilt: 0, lean: 0, sway: 0, dx: 0, dy: 0, rot: 0, headDy: 0, headDx: 0, headSquash: 0, hatLift: 0, eyeScale: 1, sit: 0, turn: 0, look: 0, lookY: 0, lid: 0, talk: 0, breath: 0, legSpread: 0, bob: 0, brow: 0, hatRot: 0, gait: 1 };
  for (const key of keys) {
    const va = A[key];
    const vb = B[key];
    const da = va === undefined && typeof vb === 'number' ? zero[key] : undefined;
    const db = vb === undefined && typeof va === 'number' ? zero[key] : undefined;
    const x = va ?? da;
    const y = vb ?? db;
    if (typeof x === 'number' && typeof y === 'number') o[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y) && x.length === y.length && typeof x[0] === 'number') o[key] = x.map((v: number, i: number) => lerp(v, y[i] as number, k));
    else if ((key === 'armL' || key === 'armR') && Array.isArray(x) !== Array.isArray(y)) o[key] = k < 0.5 ? va ?? vb : vb ?? va;
    else if (key === 'walk') o[key] = k < 0.5 ? va ?? vb : vb ?? va;
    else o[key] = k < 0.5 ? va : vb;
    if (o[key] === undefined) delete o[key];
  }
  return o as P;
}

// ------------------------------------------------------------------------------------------------ layers
export interface LookResult {
  turn: number;
  look: number;
  lookY: number;
  tilt: number;
}
/**
 * Where should a billboard actor's head/eyes point so it looks at a world point? (the actor is turned to the camera by yaw, so the
 * head "turns" by sliding its face features: turn -1..1, eyes: look/lookY.) Positions are [x, y, z] world metres; `head` is the head's
 * world position (feet + ~0.85 * height). `mirror` if the pose is drawn mirrored.
 */
export function lookAt(o: { head: readonly number[]; target: readonly number[]; cam: readonly number[]; mirror?: boolean }): LookResult {
  const yaw = Math.atan2(o.cam[0] - o.head[0], o.cam[2] - o.head[2]);
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const toCam = [Math.sin(yaw), 0, Math.cos(yaw)];
  const d = [o.target[0] - o.head[0], o.target[1] - o.head[1], o.target[2] - o.head[2]];
  const dr = d[0] * right[0] + d[2] * right[2];
  const dz = d[0] * toCam[0] + d[2] * toCam[2];
  const phi = Math.atan2(dr, dz); // 0 = toward the camera, +/-pi/2 = sideways
  const elev = Math.atan2(d[1], Math.hypot(dr, dz));
  const kx = clamp(phi / 1.25, -1, 1);
  const s = o.mirror ? -1 : 1;
  return { turn: 0.9 * kx * s, look: 0.55 * kx * s, lookY: clamp(-elev / 0.7, -1, 1), tilt: -0.07 * clamp(elev / 0.7, -1, 1) * kx * s };
}
/** eyes lead, head follows: sample the target function at t (eyes) and t - lag (head) */
export function lookAtLagged(target: (t: number) => readonly number[], t: number, o: { head: readonly number[]; cam: readonly number[]; mirror?: boolean; lag?: number }): LookResult {
  const eyes = lookAt({ head: o.head, cam: o.cam, mirror: o.mirror, target: target(t) });
  const head = lookAt({ head: o.head, cam: o.cam, mirror: o.mirror, target: target(t - (o.lag ?? 0.14)) });
  return { turn: head.turn, tilt: head.tilt, look: eyes.look, lookY: eyes.lookY };
}

export interface TalkSyl {
  t0: number;
  t1: number;
  amp: number;
  open: number; // 0..1 mouth openness peak
  w: number; // mouth width factor (oh .7 / ah 1.3)
  stress: boolean;
  dir: number; // tilt direction -1 | 1
}
export interface TalkTrack {
  syl: TalkSyl[];
  words: Array<{ w: string; s: number; e: number; p?: string }>;
}
function syllablesOf(w: string): string[] {
  const s = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return [];
  const groups = s.replace(/e$/, '').match(/[aeiouy]+/g) ?? ['a'];
  return groups.length ? groups : ['a'];
}
/** build the talk track from words.json ({w, s, e, p}) */
export function makeTalk(words: ReadonlyArray<{ w: string; s: number; e: number; p?: string }>): TalkTrack {
  const syl: TalkSyl[] = [];
  words.forEach((wd, wi) => {
    const gs = syllablesOf(wd.w);
    if (!gs.length) return;
    const len = wd.e - wd.s;
    const stress = wd.w.replace(/[^A-Za-z]/g, '').length >= 6 || /[!?]/.test(wd.p ?? '') || /^[A-Z]{2,}$/.test(wd.w) || /[,.]$/.test(wd.w + (wd.p ?? ''));
    // a first syllable is a little longer
    const wts = gs.map((_, i) => (i === 0 ? 1.15 : 1));
    const tot = wts.reduce((a, b) => a + b, 0);
    let t = wd.s;
    gs.forEach((g, i) => {
      const d = (len * wts[i]) / tot;
      const v = g[0];
      const open = v === 'a' ? 1 : v === 'o' || v === 'u' ? 0.8 : v === 'e' ? 0.55 : v === 'i' || v === 'y' ? 0.5 : 0.7;
      const w = v === 'o' || v === 'u' ? 0.7 : v === 'a' ? 1.3 : v === 'e' || v === 'i' ? 1.15 : 1;
      syl.push({ t0: t, t1: t + d * 0.92, amp: (0.7 + 0.3 * hash(wi * 31 + i)) * (i === 0 ? 1 : 0.85) * (stress && i === 0 ? 1.25 : 1), open: open * (0.75 + 0.25 * hash(wi * 17 + i + 3)), w, stress: stress && i === 0, dir: hash(wi * 13) > 0.5 ? 1 : -1 });
      t += d;
    });
  });
  return { syl, words: words.map((w) => ({ w: w.w, s: w.s, e: w.e, p: w.p })) };
}
export interface TalkOut {
  talk: number; // mouth openness 0..1
  mouthW: number;
  headDy: number;
  tilt: number;
  squash: number;
  headSquash: number;
  brow: number;
  speaking: boolean;
  stress: number; // 0..1 how emphatic this syllable is (use to trigger a gesture)
}
const NOTALK: TalkOut = { talk: 0, mouthW: 1, headDy: 0, tilt: 0, squash: 0, headSquash: 0, brow: 0, speaking: false, stress: 0 };
/** the talk layer at time t (binary search the syllable list; pure) */
export function talkAt(tr: TalkTrack, t: number, offset = 0): TalkOut {
  const syl = tr.syl;
  if (!syl.length) return NOTALK;
  const tt = t - offset;
  let lo = 0;
  let hi = syl.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (syl[mid].t0 <= tt) lo = mid;
    else hi = mid - 1;
  }
  const o = { ...NOTALK };
  let any = false;
  for (let i = Math.max(0, lo - 1); i <= Math.min(syl.length - 1, lo + 1); i++) {
    const s = syl[i];
    if (tt < s.t0 || tt > s.t1 + 0.1) continue;
    const x = clamp((tt - s.t0) / Math.max(0.05, s.t1 - s.t0));
    const pulse = Math.pow(Math.sin(Math.PI * Math.min(1, x)), 1.1) * (tt > s.t1 ? Math.max(0, 1 - (tt - s.t1) / 0.1) : 1);
    any = true;
    o.talk = Math.max(o.talk, pulse * s.open * s.amp);
    o.mouthW = s.w;
    o.headDy += 7 * pulse * s.amp;
    o.headSquash += 0.1 * pulse * s.amp;
    o.squash += 0.012 * pulse * s.amp;
    if (s.stress) {
      o.brow = Math.max(o.brow, 0.7 * pulse);
      o.tilt += 0.05 * s.dir * pulse;
      o.stress = Math.max(o.stress, pulse);
      o.headDy += 5 * pulse;
    } else o.tilt += 0.012 * s.dir * pulse;
  }
  o.speaking = any;
  return o;
}

/** seeded blink: a lid value 0..1 (a quick close and open, sometimes a double blink) */
export function blinkLid(t: number, every = 3.4, seed = 0): number {
  const slot = Math.floor(t / every);
  let lid = 0;
  for (let n = slot - 1; n <= slot; n++) {
    const s = n * every + hash(n * 131 + seed) * every * 0.7;
    const dbl = hash(n * 17 + seed + 5) > 0.82;
    for (const off of dbl ? [0, 0.28] : [0]) {
      const x = (t - s - off) / 0.14;
      if (x > 0 && x < 1) lid = Math.max(lid, x < 0.4 ? x / 0.4 : 1 - (x - 0.4) / 0.6);
    }
  }
  return lid;
}

/** eye darts: pupils hop to a new spot every 0.7-2.2 s (an `amount` of 0 turns it off) */
export function eyeDart(t: number, seed = 0, amount = 1): { look: number; lookY: number } {
  const seg = 1.1;
  const i = Math.floor(t / seg);
  const jt = i * seg + hash(i * 7 + seed) * seg * 0.6;
  const cur = t >= jt ? i : i - 1;
  const a = (n: number) => ((hash(n * 5 + seed + 1) > 0.55 ? 1 : 0) * (hash(n * 3 + seed + 2) * 2 - 1)) * 0.5;
  const b = (n: number) => ((hash(n * 11 + seed + 4) > 0.7 ? 1 : 0) * (hash(n * 13 + seed + 6) * 2 - 1)) * 0.4;
  return { look: a(cur) * amount, lookY: b(cur) * amount };
}

export interface PerformOpts {
  amp?: number; // gesture size multiplier (times the persona's)
  dir?: 1 | -1; // facing: 1 = right (as authored), -1 = left
  seed?: number;
  prop?: PropName; // for hold / show
  aim?: number; // for point: radians from straight down (default 1.55 = sideways)
  tempo?: number; // walk/run/dance speed multiplier
  face?: FaceName; // force a face
  talk?: TalkTrack; // talk layer (head bob, brows, optional mouth)
  talkOffset?: number; // seconds: shift the talk track (e.g. the film's local time -> words time)
  mouth?: boolean; // draw the small talk mouth (default defaults.mouth = false)
  look?: LookResult | null; // from lookAt(): overrides the clip's turn/look
  overlap?: number; // follow-through amount, 1 = default, 0 = off
  autoBlink?: boolean;
  autoBreath?: boolean;
  autoEyes?: boolean;
  blendIn?: number; // seconds of cross-fade from the pose the clip would otherwise start from (used by performSeq)
}

function basePose(who: string, clip: ClipName, t0: number, t: number, o: PerformOpts): P {
  const c = CLIPS[clip];
  if (!c) throw new Error(`unknown clip "${clip}"`);
  const pe = persona(who);
  const seed = (o.seed ?? 0) + hashStr(who);
  const u0 = t - t0;
  const u = c.loop ? ((u0 % c.dur) + c.dur) % c.dur : u0;
  const args: ClipArgs = { S: (o.amp ?? 1) * pe.amp, d: o.dir ?? 1, h: (n) => hash(n * 977 + seed), prop: o.prop, aim: o.aim ?? 1.55, tempo: (o.tempo ?? 1) * (clip === 'idle' || clip === 'idleBored' ? pe.speed : 1) };
  // walk/run/dance/panic phases must stay continuous across loop wraps: feed the unwrapped time
  const phaseClips: ClipName[] = ['walk', 'run', 'sneak', 'panic', 'carry', 'push', 'dance', 'cheer', 'laugh', 'tumble', 'tantrum', 'fistPump', 'clap'];
  let p = c.fn(phaseClips.includes(clip) ? u0 : u, args);
  if (args.d < 0) p = mirrorPose(p);
  return p;
}

const OVERLAP_DT = 0.07;
/**
 * The pose of `who` performing `clip` (started at t0) at time t, with all layers applied. Pure: call it with any t in any order.
 */
export function perform(who: string, clip: ClipName, t0: number, t: number, o: PerformOpts = {}): P {
  const pe = persona(who);
  const seed = (o.seed ?? 0) + hashStr(who);
  const cur = basePose(who, clip, t0, t, o);
  let p: P = { ...cur };
  if (t < t0) p = { ...p };
  // ---- overlap / follow-through from the body motion
  const ov = o.overlap ?? 1;
  if (ov > 0) {
    const prev = basePose(who, clip, t0, t - OVERLAP_DT, o);
    const v = (a: number | undefined, b: number | undefined) => ((a ?? 0) - (b ?? 0)) / OVERLAP_DT; // velocity
    const swayV = v(cur.sway, prev.sway) + 300 * v(cur.lean, prev.lean);
    const dyV = v(cur.dy, prev.dy);
    const flopOut = clamp(-swayV * 0.0012 * ov, -0.4, 0.4);
    const flopBend = clamp(Math.abs(dyV) * 0.0007 * ov, 0, 0.35);
    const usesIK = (cur.handL ?? cur.handR) !== undefined;
    if (!usesIK) p.armsFlop = [flopOut * -1 + (cur.armL ? 0 : 0), -flopBend, flopOut, -flopBend];
    p.headDx = (p.headDx ?? 0) + clamp(-v(cur.sway, prev.sway) * 0.012 * ov, -22, 22);
    p.headDy = (p.headDy ?? 0) + clamp(-dyV * 0.012 * ov, -22, 22);
  }
  // ---- breathing and idle eyes
  if (o.autoBreath !== false && p.breath === undefined) p.breath = Math.sin(TAU * 0.27 * pe.speed * t + seed) * 0.8;
  // ---- blink and eye darts
  if (o.autoBlink !== false) {
    const lid = blinkLid(t, pe.blinkEvery, seed);
    if (lid > 0.02) p.lid = Math.max(p.lid ?? 0, lid);
  }
  if (o.autoEyes !== false && p.look === undefined && p.turn === undefined) {
    const e = eyeDart(t, seed, pe.jitter);
    p.look = e.look;
    p.lookY = p.lookY ?? e.lookY;
  }
  // ---- face
  if (o.face) p.face = o.face;
  else if (!p.face) p.face = pe.face;
  // ---- look-at (head turn + eyes)
  if (o.look) {
    p.turn = o.look.turn;
    p.look = o.look.look;
    p.lookY = o.look.lookY;
    p.tilt = (p.tilt ?? 0) + o.look.tilt;
  }
  // ---- talk
  if (o.talk) {
    const tk = talkAt(o.talk, t, o.talkOffset ?? 0);
    if (tk.speaking || tk.talk > 0) {
      p.headDy = (p.headDy ?? 0) + tk.headDy;
      p.tilt = (p.tilt ?? 0) + tk.tilt;
      p.squash = (p.squash ?? 0) + tk.squash;
      p.headSquash = (p.headSquash ?? 0) + tk.headSquash;
      if (tk.brow > 0) p.brow = (p.brow ?? 0) + tk.brow;
      if (o.mouth ?? defaults.mouth) {
        p.talk = tk.talk;
        p.mouthW = tk.mouthW;
      }
    }
  }
  return roundPose(p);
}

function roundPose(p: P): P {
  const o = p as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (typeof v === 'number') o[k] = Math.round(v * 1000) / 1000;
    else if (Array.isArray(v) && typeof v[0] === 'number') o[k] = v.map((x: number) => Math.round(x * 1000) / 1000);
    if (o[k] === undefined) delete o[k];
  }
  return p;
}

export interface Seg {
  clip: ClipName;
  t0: number;
  opts?: PerformOpts;
  blend?: number; // cross-fade seconds into this clip (default 0.18)
}
/** a sequence of clips (sorted by t0): the active one, cross-faded from the one before it */
export function performSeq(who: string, segs: readonly Seg[], t: number, o: PerformOpts = {}): P {
  let i = 0;
  for (let k = 0; k < segs.length; k++) if (segs[k].t0 <= t) i = k;
  const s = segs[i];
  const opt = { ...o, ...s.opts };
  const cur = perform(who, s.clip, s.t0, t, opt);
  const bl = s.blend ?? 0.18;
  if (i > 0 && t - s.t0 < bl) {
    const pv = segs[i - 1];
    const prev = perform(who, pv.clip, pv.t0, t, { ...o, ...pv.opts });
    return blendPose(prev, cur, smooth((t - s.t0) / bl));
  }
  return cur;
}

/** height of the actor's feet above the ground (metres) for the contact shadow, from a pose */
export function airHeight(p: P, figureHeightM: number): number {
  const air = Math.max(0, -(p.dy ?? 0));
  return (air / 900) * figureHeightM;
}

/** an arm reaching to a world-ish target relative to the body: convenience over armIK for film code */
export function reach(side: -1 | 1, target: [number, number], elbow = 1) {
  return armIK(side, target, elbow);
}

/** the available clips with a one-line description */
export function listClips(): Array<{ name: ClipName; dur: number; loop: boolean; desc: string }> {
  return CLIP_NAMES.map((n) => ({ name: n, dur: CLIPS[n].dur, loop: !!CLIPS[n].loop, desc: CLIPS[n].desc }));
}
