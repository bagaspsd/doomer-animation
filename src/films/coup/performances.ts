// The three officers' whole performances, one pure function of t each (springs and seeded idles, see acting.ts). Shots only decide who
// is on screen and where; WHAT a character is doing at time t never depends on the shot, so every cut matches. The mouth follows
// only the character's own words (words.json `spk`); a silent character keeps their face, brows and idle.
import { Pose } from '../../engine/cast';
import { FaceKey, G, perform, shake, track, tremor, hit, nod, squashPulse, ArmKey } from './acting';
import { colonelStill, W } from './beats';
import { smoothstep } from '../../engine/util';

type View = 'front' | 'side' | 'back';
const sm = smoothstep;

// -------------------------------------------------------------------------------------------------- the colonel (centre officer)
const C_FACE: FaceKey[] = [
  { t: 0, face: 'neutral' },
  { t: W.man, face: 'worried', dur: 0.25 }, // "If this man says yes"
  { t: W.president, face: 'worried' },
  { t: W.general - 0.3, face: 'worried', z: 0.5 }, // the phone rings: he winces
  { t: W.no - 0.28, face: 'determined', dur: 0.2, z: 0.45 }, // "No."
  { t: W.down + 0.35, face: 'neutral', dur: 0.4 },
  { t: W.collapses, face: 'smile', dur: 0.3 },
  { t: W.flip, face: 'shock', dur: 0.14, z: 0.5 }, // the tape rewinds
  { t: W.flip + 1.4, face: 'worried', dur: 0.3 },
  { t: W.flip + 1.9, face: 'cold', dur: 0.12 }, // timeline B: from here his face is flat
  { t: W.or + 0.55, face: 'smirk', dur: 0.2, z: 0.5 }, // "Or did it?": the faintest twist at the corner
  { t: W.which - 0.2, face: 'cold', dur: 0.2 },
];
const C_ARMS: ArmKey[] = [{ t: 0, a: 'down' }, { t: W.sir, a: 'clench', ant: 0.1, f: 4, z: 0.6 }, { t: W.no - 0.1, a: 'hips', f: 4, z: 0.7 }, { t: W.flip + 1, a: 'down', f: 3, z: 0.8 }];
const C_GAZE = [
  { t: 0, x: 0.0, y: 0.0 },
  { t: W.man, x: 0.1, y: 0.1 },
  { t: W.august, x: -0.3, y: 0.3 },
  { t: W.general - 0.25, x: 0.9, y: 0.0 }, // looks at the general across the table
  { t: W.sir - 0.2, x: 0.5, y: 0.2 },
  { t: W.order, x: 0.9, y: -0.2 }, // "That's an order, not a debate": eyes down, taking it
  { t: W.looks + 0.3, x: 0.1, y: -0.9 }, // looks at his hand on the switch
  { t: W.breath, x: 0.0, y: 0.35 },
  { t: W.no - 0.3, x: 0.0, y: 0.0 }, // "No": straight at us
  { t: W.collapses, x: -0.3, y: 0.2 },
  { t: W.flip, x: 0.0, y: -0.5 },
  { t: W.flip + 1.9, x: 0.0, y: 0.0 },
];
export function colonelPose(t: number, view: View = 'front'): Pose {
  const nervous = sm(W.general - 0.4, W.general, t) * (1 - sm(W.no - 0.35, W.no - 0.15, t)); // up to 30.3: the nervous stretch
  const h1 = hit(t, W.no, 0.05);
  const sq = squashPulse(t, W.no, 0.03);
  const p = perform(t, {
    seed: 31,
    voice: 'C',
    still: colonelStill,
    face: C_FACE,
    arms: C_ARMS,
    view: [{ t: 0, view }],
    armsFront: (tt) => tt > W.sir && tt < W.no,
    gaze: C_GAZE,
    c: {
      // the nervous brow tilt (worried: inner ends up, outer ends down) builds from the ring to "No"; sweat-tight and held
      browSlant: track(0, [W.general - 0.2, -0.75, 4, 0.7], [W.sir, -1, 6, 0.6], [W.order, -0.8, 4, 0.7], [W.looks + 0.2, -1, 5, 0.6], [W.no - 0.3, -1, 5, 0.6], [W.no, 0.7, 11, 0.4], [W.no + 0.6, 0.25, 2.5, 0.8], [W.down + 0.4, 0, 3, 0.8], [W.flip, -0.9, 9, 0.45], [W.flip + 1.9, 0, 6, 0.9]),
      brow: track(0, [W.general - 0.2, 0.45, 4, 0.7], [W.sir, 0.75, 6, 0.6], [W.looks + 0.2, 0.9, 5, 0.6], [W.no - 0.3, 0.9, 5, 0.6], [W.no, -0.4, 11, 0.4], [W.down + 0.4, 0, 3, 0.8], [W.flip, 0.8, 9, 0.45], [W.flip + 1.9, 0, 6, 0.9]),
      nod: track(0, [W.general, 0.18, 4, 0.7], [W.sir - 0.1, -0.2, 6, 0.7], [W.order, 0.35, 5, 0.6], [W.looks + 0.25, 0.6, 5, 0.7], [W.breath - 0.35, 0.1, 3, 0.8], [W.breath, -0.55, 3.5, 0.7], [W.no - 0.1, -0.5, 6, 0.8], [W.no, 1, 11, 0.45], [W.no + 0.2, 0.35, 3.5, 0.6], [W.down + 0.3, 0, 3, 0.8]),
      headY: track(0, [W.no - 0.2, -8, 5, 0.8], [W.no, 14, 11, 0.45], [W.no + 0.3, 3, 3, 0.7], [W.down + 0.4, 0, 3, 0.8]),
      lean: track(0, [W.no - 0.2, -0.03, 5, 0.8], [W.no, 0.045, 11, 0.5], [W.no + 0.4, 0.008, 2.5, 0.8], [W.flip, -0.045, 8, 0.5], [W.flip + 0.5, 0, 2.5, 0.8]),
      breathe: track(0, [W.breath - 0.3, -0.8, 4, 0.9], [W.breath + 0.1, 1.7, 3, 0.9], [W.no - 0.1, 1.2, 3, 0.9], [W.no, -1, 9, 0.6], [W.no + 0.5, 0.4, 2, 0.9]),
      shrug: track(0, [W.no - 0.2, 10, 5, 0.8], [W.no, -4, 11, 0.45], [W.no + 0.4, 0, 3, 0.8], [W.flip, 10, 9, 0.5], [W.flip + 0.5, 0, 2.5, 0.8]),
      tilt: track(0, [W.looks + 0.2, 0.06, 3, 0.8], [W.no - 0.3, 0.07, 3, 0.8], [W.no, -0.05, 9, 0.5], [W.down + 0.4, 0, 3, 0.8]),
    },
    extra: (tt, q) => ({
      squash: (q.squash ?? 1) * h1.squash * sq,
      bob: (q.bob ?? 0) + h1.bob,
      sweat: nervous,
      sweatT: tt,
      // nerves: a fine tremor of the whole figure from the ring to the switch, harder at "fire" and on the breath
      shake: (q.shake ?? 0) + nervous * (tremor(tt, W.general, W.no - 0.3, 0.9, 19) + 0.5 * tremor(tt, W.fire - 0.2, W.fire + 0.8, 1.2, 27)),
      headX: (q.headX ?? 0) + shake(tt, W.no + 0.1, 8, 2.5, 4.5) + nervous * 0.8 * Math.sin(tt * 31),
    }),
  });
  return p;
}

// -------------------------------------------------------------------------------------------------- the general (red phone, red cap)
export function generalPose(t: number, view: View = 'front'): Pose {
  const hs = hit(t, W.storm, 0.045);
  const hd = hit(t, W.doit, 0.05);
  const p = perform(t, {
    seed: 33,
    voice: 'G',
    face: [
      { t: 0, face: 'neutral' },
      { t: W.august, face: 'determined', dur: 0.3 },
      { t: W.ring + 0.1, face: 'angry', dur: 0.1, z: 0.45 }, // the phone rings and his face sets: before he speaks
      { t: W.sir - 0.3, face: 'angry' },
      { t: W.order - 0.1, face: 'angry', dur: 0.1, z: 0.45 },
      { t: W.looks + 0.4, face: 'determined', dur: 0.3 },
      { t: W.dies, face: 'worried', dur: 0.3 }, // the order dies: the general's face drops
      { t: W.flip + 1.9, face: 'smirk', dur: 0.25 }, // timeline B: he is smug
    ],
    arms: [
      { t: 0, a: 'hips' },
      { t: W.ring + 0.35, a: 'phoneR', ant: 0.1, f: 4, z: 0.7 }, // he snatches the handset
      { t: W.storm - 0.4, a: 'hips', f: 5, z: 0.7 },
      ...G.point(W.storm, W.now1 - 0.15, 'hips', 'R', 0.9),
      ...G.slam(W.now1 + 0.05, 'hips'),
      { t: W.order + 0.6, a: 'hips', f: 3, z: 0.8 },
      ...G.slam(W.doit, 'hips'),
      { t: W.looks, a: 'cross', ant: 0.1, f: 3.5, z: 0.7 },
    ],
    armsFront: (tt) => (tt > W.looks && tt < W.dies) || (tt > W.ring + 0.3 && tt < W.storm - 0.35),
    view: [{ t: 0, view }],
    gaze: [{ t: 0, x: -0.8, y: 0 }, { t: W.ring, x: -0.3, y: -0.6 }, { t: W.general - 0.1, x: -0.9, y: 0 }, { t: W.looks, x: -0.5, y: 0.1 }],
    c: {
      browSlant: track(0, [W.ring + 0.1, 0.9, 9, 0.5], [W.storm, 1, 9, 0.5], [W.order, 1, 9, 0.5], [W.looks + 0.4, 0.2, 3, 0.8], [W.dies, -0.5, 6, 0.6]),
      brow: track(0, [W.storm, -0.3, 8, 0.5], [W.storm + 0.5, 0, 3, 0.8]),
      headX: track(0, [W.storm - 0.1, -7, 8, 0.8], [W.storm, 15, 9, 0.5], [W.storm + 0.5, 6, 2, 0.8], [W.looks, 0, 3, 0.8]),
      nod: track(0, [W.storm - 0.1, -0.3, 7, 0.8], [W.storm, 0.6, 9, 0.5], [W.storm + 0.25, 0.1, 3, 0.8], [W.doit - 0.1, -0.3, 7, 0.8], [W.doit, 0.7, 9, 0.5], [W.doit + 0.3, 0.1, 3, 0.8]),
      lean: track(0, [W.ring, -0.03, 8, 0.5], [W.ring + 0.4, 0.01, 3, 0.8], [W.storm, 0.04, 8, 0.5], [W.storm + 0.5, 0.01, 3, 0.8], [W.doit, 0.05, 9, 0.5], [W.doit + 0.5, 0.01, 3, 0.8]),
      shrug: track(0, [W.ring, 10, 9, 0.45], [W.ring + 0.4, 0, 3, 0.8], [W.storm, 8, 8, 0.5], [W.storm + 0.5, 0, 2.5, 0.8], [W.doit, 9, 9, 0.5], [W.doit + 0.5, 0, 2.5, 0.8]),
    },
    extra: (tt, q) => ({
      squash: (q.squash ?? 1) * hs.squash * hd.squash,
      bob: (q.bob ?? 0) + hs.bob + hd.bob,
      // a rage that never quite settles: a tremor from the ring to the end of his speech
      shake: (q.shake ?? 0) + tremor(tt, W.ring, W.looks, 1.3, 23),
    }),
  });
  return p;
}

// -------------------------------------------------------------------------------------------------- the major (left): worried, small
export function majorPose(t: number, view: View = 'front'): Pose {
  const h1 = hit(t, W.tanks, 0.04);
  const h2 = hit(t, W.locked, 0.06);
  return perform(t, {
    seed: 32,
    face: [
      { t: 0, face: 'worried' },
      { t: W.locked, face: 'shock', dur: 0.12, z: 0.45 },
      { t: W.locked + 0.7, face: 'worried', dur: 0.3 },
      { t: W.dies, face: 'smile', dur: 0.3 },
      { t: W.flip, face: 'shock', dur: 0.14, z: 0.5 },
      { t: W.flip + 1.9, face: 'sad', dur: 0.3 },
    ],
    arms: [{ t: 0, a: 'table' }],
    view: [{ t: 0, view }],
    gaze: [{ t: 0, x: 0.8, y: 0.1 }, { t: W.tanks, x: 0.3, y: 0.9 }, { t: W.general, x: 0.9, y: 0.0 }, { t: W.sir, x: 0.5, y: 0.2 }],
    c: {
      brow: track(0.1, [W.tanks, 0.7, 6, 0.6], [W.locked, 1, 10, 0.45], [W.dies, 0, 3, 0.8], [W.flip, 0.9, 9, 0.5]),
      browSlant: track(-0.4, [W.tanks, -0.7, 5, 0.6], [W.locked, -1, 8, 0.5], [W.dies, 0, 3, 0.8], [W.flip, -0.9, 8, 0.5]),
      shrug: track(0, [W.tanks, 10, 8, 0.5], [W.tanks + 0.5, 3, 2, 0.8], [W.locked, 12, 9, 0.45], [W.locked + 0.5, 3, 3, 0.8]),
      lean: track(0, [W.tanks, -0.04, 6, 0.5], [W.locked, -0.05, 8, 0.45], [W.locked + 0.5, -0.01, 3, 0.8]),
    },
    extra: (tt, p) => ({ squash: (p.squash ?? 1) * h1.squash * h2.squash, bob: (p.bob ?? 0) + h1.bob + h2.bob, shake: tremor(tt, W.locked + 0.1, W.general, 1.4) }),
  });
}
