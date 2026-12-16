// The Stumble-style cast, drawn flat on a 2D canvas (no three.js in this file, so it can be bundled alone for a character sheet).
// Drawn to the four reference drawings: a big rounded-square head WIDER than the body, tall pill eyes and (mostly) no mouth,
// a small soft torso, short thick arms ending in a round mitt, stubby legs, heavy #111 outline, flat colours with one soft
// shade step down the right side. Units: a 1024 px square, feet at y = 1000, figure about 900 px tall.
//
// Round 8 additions (all optional, every old pose/spec still draws): union-outlined limbs (no bumps at the elbow), two-bone arm IK to a
// hand target, props in the hands and carried items, a talk mouth + mouth/brow/lid/eye-dart controls, head turn, sit, run gait, costume
// variants from a JSON spec (hats, tops, glasses, moustache...), emote marks (! ? hearts...) and a few more faces.
export type Outfit = 'fabio' | 'lookout' | 'crew' | 'boss';
export type FaceName = 'pill' | 'panic' | 'angry' | 'relieved' | 'shock' | 'happy' | 'dizzy' | 'cold' | 'smug' | 'sad' | 'worried' | 'love' | 'sleep' | 'wink' | 'cry' | 'laugh' | 'yell' | 'tired' | 'evil' | 'stare';
export type MouthName = 'none' | 'smile' | 'grin' | 'open' | 'o' | 'flat' | 'frown' | 'smirk' | 'teeth' | 'laugh' | 'wobble' | 'scream' | 'tongue' | 'whistle';
export type HatName = 'fedora' | 'cap' | 'cap2' | 'captain' | 'tophat' | 'beanie' | 'hardhat' | 'bowler' | 'crown' | 'helmet' | 'none';
export type TopName = 'suit' | 'tee' | 'uniform' | 'overalls';
export type PropName = 'phone' | 'mug' | 'briefcase' | 'clipboard' | 'flag' | 'binoculars' | 'megaphone' | 'telescope' | 'lantern' | 'sign' | 'wrench' | 'bottle';
export type ItemKind = 'wheel' | 'crate' | 'binocs';
export type MarkKind = '!' | '?' | 'note' | 'heart' | 'anger' | 'star' | 'zzz' | 'dots' | 'bulb';
export type Gesture = 'mitt' | 'point' | 'thumb' | 'open';

export interface StumbleSpec {
  skin: string;
  skinShade: string;
  hat: HatName;
  hatMain: string;
  hatAlt: string; // band (fedora), lip (cap), back panel + brim (cap2), badge/band (captain...)
  hatShade: string;
  top: TopName;
  topMain: string;
  topShade: string;
  lapel?: string; // suit lapels
  shirt?: string; // suit shirt
  tie?: string;
  pants: string;
  pantsShade: string;
  cuff: 'white' | 'rolled' | 'none';
  shoes: string;
  belt?: string;
  buckle?: string;
  collarTab?: string;
  // ---- round 8 optional extras
  stripe?: string; // tee: horizontal stripes in this colour
  buttons?: string; // uniform: button colour
  epaulets?: string; // uniform: shoulder boards
  glasses?: 'round' | 'square' | 'shades';
  moustache?: string;
  beard?: string;
  scarf?: string;
  hair?: 'short' | 'long' | 'bald';
  hairColor?: string;
  cuffColor?: string; // colour of rolled trouser cuffs (defaults to a lighter pants colour)
}

export const SPECS: Record<string, StumbleSpec> = {
  // Mr. Fabio: green fedora with a yellow band, green suit, white shirt, yellow tie, brown belt and shoes
  fabio: { skin: '#e8c392', skinShade: '#c9a272', hat: 'fedora', hatMain: '#20b24b', hatAlt: '#f0e000', hatShade: '#168a38', top: 'suit', topMain: '#17a23b', topShade: '#0f7e2d', lapel: '#129231', shirt: '#f2efe8', tie: '#f0e000', pants: '#17a23b', pantsShade: '#0f7e2d', cuff: 'white', shoes: '#4a2a0e', belt: '#8a5a1e', buckle: '#d8b24a' },
  // Green-cap guy: green cap with a lip band, cream face, orange tee, blue jeans with rolled cuffs, black shoes
  lookout: { skin: '#fdf5e2', skinShade: '#e8dcc2', hat: 'cap', hatMain: '#58b457', hatAlt: '#47a24a', hatShade: '#3f9141', top: 'tee', topMain: '#f6c473', topShade: '#e0a85a', pants: '#5b7fe8', pantsShade: '#4565c9', cuff: 'rolled', shoes: '#141414' },
  // Yellow-cap guy: yellow and black cap, yellow tee, black pants with cuffs, red-brown shoes
  crew: { skin: '#e8c392', skinShade: '#c9a272', hat: 'cap2', hatMain: '#f2e60e', hatAlt: '#2a2a2c', hatShade: '#d3c800', top: 'tee', topMain: '#efe30d', topShade: '#cfc300', pants: '#2c2c2e', pantsShade: '#1e1e20', cuff: 'rolled', shoes: '#b6402a' },
  // Black-suit boss: grey fedora with a light-blue band, peach skin, black suit, white shirt, red tie, belt with an E buckle
  boss: { skin: '#fdc384', skinShade: '#e6a569', hat: 'fedora', hatMain: '#727a88', hatAlt: '#8ea2c6', hatShade: '#5a6170', top: 'suit', topMain: '#0d0d0d', topShade: '#000000', lapel: '#2c3037', shirt: '#ffffff', tie: '#b8250f', pants: '#0d0d0d', pantsShade: '#000000', cuff: 'white', shoes: '#0d0d0d', belt: '#1a1a1c', buckle: '#aab3c4', collarTab: '#6e7a92' },
};

/** an outfit is a built-in key, a key registered with registerOutfit, or a full spec */
export type OutfitRef = Outfit | string | StumbleSpec;
export function registerOutfit(key: string, spec: StumbleSpec) {
  SPECS[key] = spec;
}
export function resolveSpec(o: OutfitRef): StumbleSpec {
  if (typeof o !== 'string') return o;
  const s = SPECS[o];
  if (!s) throw new Error(`unknown outfit "${o}"`);
  return s;
}

// ------------------------------------------------------------------------------------------------ costume from JSON
function hex2rgb(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return [128, 128, 128];
  let s = m[1];
  if (s.length === 3) s = s.split('').map((x) => x + x).join('');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
/** mix a colour toward black (k < 0) or white (k > 0), k in -1..1 */
export function shade(h: string, k: number): string {
  const [r, g, b] = hex2rgb(h);
  const t = k < 0 ? 0 : 255;
  const a = Math.abs(k);
  const f = (v: number) => Math.round(v + (t - v) * a);
  return '#' + [f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
const SKINS: Record<string, string> = { peach: '#fdc384', tan: '#e8c392', cream: '#fdf5e2', brown: '#b57b4e', dark: '#7a4e32', pale: '#f6dcc6', olive: '#d4a373' };

/** A costume as plain JSON. Only skin/hat/top are needed; every colour defaults from the ones given (shades are derived). */
export interface CostumeJSON {
  skin?: string; // a hex colour or one of peach tan cream brown dark pale olive
  hat?: HatName;
  hatColor?: string;
  hatAccent?: string;
  top?: TopName;
  topColor?: string;
  topAccent?: string; // lapel / stripe / button colour
  shirt?: string;
  tie?: string;
  pants?: string;
  shoes?: string;
  cuff?: 'white' | 'rolled' | 'none';
  belt?: string;
  buckle?: string;
  glasses?: 'round' | 'square' | 'shades';
  moustache?: string;
  beard?: string;
  scarf?: string;
  stripe?: string;
  epaulets?: string;
  buttons?: string;
  hair?: 'short' | 'long' | 'bald';
  hairColor?: string;
}
export function costume(j: CostumeJSON): StumbleSpec {
  const skin = SKINS[j.skin ?? 'tan'] ?? j.skin ?? '#e8c392';
  const hat = j.hat ?? 'none';
  const hatMain = j.hatColor ?? '#3366cc';
  const top = j.top ?? 'tee';
  const topMain = j.topColor ?? '#d34a3a';
  const pants = j.pants ?? '#334466';
  const dark = (c: string) => shade(c, -0.22);
  const s: StumbleSpec = {
    skin,
    skinShade: shade(skin, -0.12),
    hat,
    hatMain,
    hatAlt: j.hatAccent ?? shade(hatMain, 0.45),
    hatShade: dark(hatMain),
    top,
    topMain,
    topShade: dark(topMain),
    lapel: j.topAccent ?? shade(topMain, -0.12),
    shirt: j.shirt ?? '#f2efe8',
    tie: j.tie ?? '#b8250f',
    pants,
    pantsShade: dark(pants),
    cuff: j.cuff ?? (top === 'suit' || top === 'uniform' ? 'white' : 'none'),
    shoes: j.shoes ?? '#2a1a10',
    belt: j.belt ?? (top === 'suit' ? '#5a3a1a' : undefined),
    buckle: j.buckle ?? '#d8b24a',
    glasses: j.glasses,
    moustache: j.moustache,
    beard: j.beard,
    scarf: j.scarf,
    stripe: j.stripe,
    epaulets: j.epaulets,
    buttons: j.buttons ?? '#e6c54a',
    hair: j.hair,
    hairColor: j.hairColor ?? '#3a2a1e',
  };
  return s;
}

export interface StumblePose {
  face?: FaceName;
  arms?: string; // a key of ARMS
  armsFrom?: string;
  armsK?: number; // 0..1 blend from armsFrom to arms
  armL?: [number, number]; // explicit [out, bend] overrides (radians)
  armR?: [number, number];
  walk?: number; // walk-cycle phase in cycles (undefined = standing)
  squash?: number; // + squash (short and wide), - stretch (tall and thin)
  rot?: number; // whole body rotation (radians, + clockwise on screen) about the hips: tumbles
  dx?: number; // px offset (ragdoll)
  dy?: number;
  tilt?: number; // head tilt
  lean?: number; // torso lean (now turns the whole upper body: torso, arms and head)
  bob?: number;
  look?: number; // eyes -1..1
  sweat?: number; // 0 none, else the drop's phase 0..1 (+1 for steady drops)
  blink?: boolean;
  legSpread?: number; // 0 standing, 1 wide (tumbling)
  armsLimp?: number; // 0..1: arms swing loosely with `rot`
  brow?: number; // extra brow lift
  // ---------------------------------------------------------------- round 8 (all optional)
  mouth?: MouthName; // explicit mouth (overrides the face's own); 'none' hides it
  talk?: number; // 0..1 mouth openness while speaking (draws the small talk mouth; overrides `mouth`)
  mouthW?: number; // talk mouth width factor 0.6..1.5 (oh / ah / ee)
  browL?: [number, number]; // [lift px (+ up), tilt rad (+ inner end down)] added to the face's brows (and shows brows on a bare face)
  browR?: [number, number];
  lid?: number; // 0 open .. 1 closed (blink ramp, droopy half lids)
  lookY?: number; // eyes -1 (up) .. 1 (down)
  eyeScale?: number; // 1 normal, 1.35 goggle eyes
  turn?: number; // -1 (looking left) .. 1 (right): slides the face features and the hat across the head
  tear?: number; // 0..1 phase of tear streams (needs a face; blue streams from the eyes)
  blush?: number; // 0..1 pink cheeks
  headDx?: number; // head offset relative to the neck, px (follow-through)
  headDy?: number;
  headSquash?: number; // head squash/stretch about the neck
  sway?: number; // upper body shifted sideways, px
  breath?: number; // -1..1 chest breathing
  sit?: number; // 0 standing .. 1 seated (body low, short legs, feet out)
  gait?: number; // walk-cycle amplitude: 1 walk, 1.7 run
  legL?: [number, number]; // extra [dx, lift] on a foot, px
  legR?: [number, number];
  handL?: [number, number]; // hand target in the upper-body frame (px, origin = feet centre, y negative = up); overrides armL/arms
  handR?: [number, number];
  elbowL?: number; // +1 elbow out (default), -1 elbow in
  elbowR?: number;
  stretch?: number; // 0..1: how much an arm may stretch (cartoon) to reach a hand target that is too far; default 0.35
  gestL?: Gesture;
  gestR?: Gesture;
  holdL?: PropName;
  holdR?: PropName;
  propRotL?: number; // extra rotation of the held prop (rad)
  propRotR?: number;
  propText?: string; // text for 'sign'
  item?: { kind: ItemKind; x?: number; y?: number; rot?: number; s?: number; front?: boolean }; // a carried / steered item drawn in front of the body, under the hands
  mark?: { kind: MarkKind; k: number; side?: 1 | -1 }; // emote mark beside the head: k = 0..1 pop-in age
  hatLift?: number; // hat floats off the head, px
  hatRot?: number;
  hatOff?: boolean;
  handsFront?: boolean; // draw the arms over the head (default: automatic when a hand target is at face height)
  mirror?: boolean; // face left (the figure is flipped; marks and text stay readable)
  armsFlop?: [number, number, number, number]; // extra [outL, bendL, outR, bendR] added to the final arm angles (follow-through)
}

const INK = '#111111';
const CX = 512;
const FEET = 1000;
const LW = 15; // outline width

/** [out, bend] per arm: out swings the upper arm away from the body (radians from straight down); bend folds the forearm in. */
export const ARMS: Record<string, [number, number, number, number]> = {
  down: [0.18, 0.05, 0.18, 0.05],
  relax: [0.3, 0.25, 0.3, 0.25],
  grab: [0.55, 1.55, 0.55, 1.55], // hands forward on a wheel in front of the belly
  wheel: [0.9, 1.3, 0.9, 1.3],
  up: [2.6, 0.3, 2.6, 0.3], // panic: both hands high
  cheer: [2.4, 0.2, 2.4, 0.2],
  hips: [0.75, 1.5, 0.75, 1.5],
  point: [0.2, 0.05, 1.5, 0.15], // right arm points out sideways
  pointUp: [0.2, 0.05, 2.1, 0.1],
  headgrab: [2.4, 2.3, 2.4, 2.3], // hands on the head
  flail: [1.9, 0.3, 2.3, 0.2],
  fall: [2.2, 0.2, 1.6, 0.3],
  shrug: [0.9, 1.2, 0.9, 1.2],
  slam: [0.6, 0.4, 1.9, 0.3], // right arm up and out slamming a lever
  slamL: [1.9, 0.3, 0.6, 0.4],
  pull: [0.3, 0.2, 0.9, 0.5],
  chest: [0.4, 2.2, 0.4, 2.2],
};

const FACE_DEFAULT: FaceName = 'pill';

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

/** fill a path with a flat colour, a soft shade step down its right side, then the heavy outline */
function shape(c: CanvasRenderingContext2D, path: () => void, fill: string, shadeCol: string | null, bbox: [number, number, number, number], lw = LW) {
  path();
  c.fillStyle = fill;
  c.fill();
  if (shadeCol) {
    c.save();
    path();
    c.clip();
    c.fillStyle = shadeCol;
    c.globalAlpha = 0.55;
    const [x0, , x1, y1] = bbox;
    const w = x1 - x0;
    c.beginPath();
    c.moveTo(x0 + w * 0.8, bbox[1] - 5);
    c.lineTo(x1 + 5, bbox[1] - 5);
    c.lineTo(x1 + 5, y1 + 5);
    c.lineTo(x0 + w * 0.74, y1 + 5);
    c.closePath();
    c.fill();
    c.restore();
  }
  path();
  c.strokeStyle = INK;
  c.lineWidth = lw;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.stroke();
}

function capsule(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  const nx = Math.cos(a + Math.PI / 2) * (w / 2);
  const ny = Math.sin(a + Math.PI / 2) * (w / 2);
  c.beginPath();
  c.moveTo(x0 + nx, y0 + ny);
  c.lineTo(x1 + nx, y1 + ny);
  c.arc(x1, y1, w / 2, a + Math.PI / 2, a - Math.PI / 2, true);
  c.lineTo(x0 - nx, y0 - ny);
  c.arc(x0, y0, w / 2, a - Math.PI / 2, a + Math.PI / 2, true);
  c.closePath();
}

interface Cap {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number; // outline-centred width (the old convention: the visible ink band sits on the edge)
  fill: string;
  shade?: string | null;
}
/**
 * Limb segments drawn as ONE silhouette: an ink underlay of every capsule (as wide as the old centred stroke made it), then the colour
 * fills inset by the line width. The seam between upper arm and forearm disappears: no bumps at the elbow.
 */
function limb(c: CanvasRenderingContext2D, segs: Cap[], lw = LW) {
  c.fillStyle = INK;
  for (const s of segs) {
    capsule(c, s.x0, s.y0, s.x1, s.y1, s.w + lw);
    c.fill();
  }
  for (const s of segs) {
    const w = s.w - lw;
    capsule(c, s.x0, s.y0, s.x1, s.y1, w);
    c.fillStyle = s.fill;
    c.fill();
    if (s.shade) {
      c.save();
      capsule(c, s.x0, s.y0, s.x1, s.y1, w);
      c.clip();
      c.fillStyle = s.shade;
      c.globalAlpha = 0.55;
      const xa = Math.min(s.x0, s.x1) - w / 2;
      const xb = Math.max(s.x0, s.x1) + w / 2;
      const ya = Math.min(s.y0, s.y1) - w / 2 - 4;
      const yb = Math.max(s.y0, s.y1) + w / 2 + 4;
      const ww = xb - xa;
      c.beginPath();
      c.moveTo(xa + ww * 0.8, ya);
      c.lineTo(xb + 5, ya);
      c.lineTo(xb + 5, yb);
      c.lineTo(xa + ww * 0.74, yb);
      c.closePath();
      c.fill();
      c.restore();
    }
  }
}

function blendArms(p: StumblePose): [number, number, number, number] {
  const to = ARMS[p.arms ?? 'down'] ?? ARMS.down;
  const from = p.armsFrom ? ARMS[p.armsFrom] ?? ARMS.down : to;
  const k = p.armsFrom ? Math.max(0, Math.min(1, p.armsK ?? 1)) : 1;
  const e = k * k * (3 - 2 * k);
  const o: [number, number, number, number] = [0, 1, 2, 3].map((i) => from[i] + (to[i] - from[i]) * e) as [number, number, number, number];
  if (p.armL) {
    o[0] = p.armL[0];
    o[1] = p.armL[1];
  }
  if (p.armR) {
    o[2] = p.armR[0];
    o[3] = p.armR[1];
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ arm geometry + IK
export const SHOULDER_X = 158;
const TT = -482; // shoulder line
const TB = -190; // hem
export const SHOULDER_Y = TT + 48;
export const UPPER = 100;
export const FORE = 92;
const HAND_OFF = 24; // wrist -> hand centre
/** reach of the hand centre from the shoulder, px */
export const REACH = UPPER + FORE + HAND_OFF;

/**
 * Two-bone IK for one arm. `target` is the hand centre in the upper-body frame (origin = feet centre, y up negative).
 * Returns the [out, bend] angles the arm model uses (and the stretch factor needed if the target is out of reach).
 * `elbow` +1 puts the elbow outside (away from the body), -1 inside (hand to chin/chest).
 */
export function armIK(side: -1 | 1, target: [number, number], elbow = 1, maxStretch = 0.35): { out: number; bend: number; stretch: number } {
  const L1 = UPPER;
  const L2 = FORE + HAND_OFF;
  // work in a frame mirrored so that the arm is the right one
  const dx = (target[0] - side * SHOULDER_X) * side;
  const dy = target[1] - SHOULDER_Y;
  let d = Math.hypot(dx, dy);
  let stretch = 1;
  const maxD = (L1 + L2) * 0.999;
  if (d > maxD) {
    stretch = Math.min(1 + maxStretch, d / maxD);
    d = Math.min(d, maxD * stretch);
  }
  const l1 = L1 * stretch;
  const l2 = L2 * stretch;
  const dd = Math.max(Math.hypot(dx, dy), 1e-3);
  const reach = Math.min(dd, (l1 + l2) * 0.999);
  const minD = Math.abs(l1 - l2) + 1;
  const dc = Math.max(reach, minD);
  const th = Math.atan2(dx, dy); // angle from straight down toward +x
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc)));
  const al = Math.acos(cosA);
  const a1 = th + elbow * al;
  const ex = Math.sin(a1) * l1;
  const ey = Math.cos(a1) * l1;
  // forearm absolute angle: from the elbow to the target (clamped to reach)
  const tx = Math.sin(th) * dc;
  const ty = Math.cos(th) * dc;
  const a2 = Math.atan2(tx - ex, ty - ey);
  const out = a1;
  const bend = a1 - a2;
  return { out: out, bend, stretch };
}

// ------------------------------------------------------------------------------------------------ main draw
export function drawStumble(c: CanvasRenderingContext2D, s: StumbleSpec, p: StumblePose) {
  const face = p.face ?? FACE_DEFAULT;
  const walking = p.walk !== undefined;
  const gait = p.gait ?? 1;
  const ph = (p.walk ?? 0) * Math.PI * 2;
  const bob = (p.bob ?? 0) + (walking ? -Math.abs(Math.sin(ph)) * 14 * gait : 0);
  const sq = p.squash ?? 0;
  const sit = p.sit ?? 0;
  const sitDrop = sit * 112;
  c.save();
  c.clearRect(0, 0, 1024, 1024);
  // whole-body transforms: translate, rotate about the hips, squash/stretch about the feet
  c.translate(CX + (p.dx ?? 0), FEET + (p.dy ?? 0));
  if (p.mirror) c.scale(-1, 1);
  if (p.rot) {
    c.translate(0, -230);
    c.rotate(p.rot);
    c.translate(0, 230);
  }
  c.scale(1 + sq * 0.28, 1 - sq * 0.22);
  c.translate(0, bob);

  const spread = p.legSpread ?? 0;
  // ---------- legs
  const legW = 122;
  const hipY = -200 + sitDrop;
  const legs = [-1, 1].map((side) => {
    const lift = walking ? Math.max(0, Math.sin(ph + (side > 0 ? 0 : Math.PI))) * 62 * gait : 0;
    const sw = walking ? Math.sin(ph + (side > 0 ? 0 : Math.PI)) * 22 * gait : 0;
    const extra = side < 0 ? p.legL : p.legR;
    return { side, lift: lift + (extra?.[1] ?? 0), sw: sw + (extra?.[0] ?? 0) };
  });
  for (const L of legs) {
    const x = L.side * (68 + spread * 70 + sit * 34) + L.sw;
    const ang = L.side * spread * 0.5;
    c.save();
    c.translate(x, hipY + 10);
    c.rotate(ang);
    const bot = 196 - sitDrop - L.lift;
    const legH = Math.max(40, bot - 38);
    // trouser leg
    const legPath = () => rr(c, -legW / 2, 0, legW, legH, 34);
    shape(c, legPath, s.pants, s.pantsShade, [-legW / 2, 0, legW / 2, legH]);
    // cuff
    if (s.cuff === 'rolled' && legH > 70) {
      const cy = Math.min(bot - 92, legH - 54);
      const cp = () => rr(c, -legW / 2 - 4, cy, legW + 8, 40, 14);
      shape(c, cp, s.cuffColor ?? (s.pants === '#2c2c2e' ? '#3a3a3d' : '#8fa6f2'), null, [-legW / 2, cy, legW / 2, cy + 40], 12);
    }
    // shoe: a rounded mitt that points slightly outward
    const sp = () => {
      c.beginPath();
      c.ellipse(L.side * (10 + sit * 12), bot - 28, 80 + sit * 10, 40 + sit * 6, L.side * sit * 0.12, 0, Math.PI * 2);
    };
    shape(c, sp, s.shoes, null, [-70, bot - 70, 90, bot + 10]);
    c.restore();
  }

  // ---------- the upper body (torso, arms, head) hangs from the hips: lean/sway/breath move it as one piece
  c.save();
  c.translate((p.sway ?? 0) + (walking ? Math.sin(ph) * 7 * gait : 0), sitDrop);
  c.translate(0, TB);
  c.rotate(p.lean ?? 0);
  const br = p.breath ?? 0;
  c.scale(1 - br * 0.008, 1 + br * 0.016);
  c.translate(0, -TB);

  drawTorso(c, s, p);
  if (p.item && !p.item.front) drawItem(c, p.item);
  // hands that reach the face are drawn over the head (auto), everything else under it
  const front = p.handsFront ?? [p.handL, p.handR].some((h) => h && h[1] < -480 && Math.abs(h[0]) < 150);
  if (!front) drawArms(c, s, p);
  drawHead(c, s, p, face);
  if (front) drawArms(c, s, p);
  if (p.item?.front) drawItem(c, p.item);
  if (p.mark) drawMark(c, p.mark, p.mirror ? -1 : 1);
  c.restore();

  c.restore();
}

function drawTorso(c: CanvasRenderingContext2D, s: StumbleSpec, p: StumblePose) {
  void p;
  const torso = () => {
    c.beginPath();
    c.moveTo(-146, TT + 44);
    c.quadraticCurveTo(-152, TT, -104, TT - 2);
    c.lineTo(104, TT - 2);
    c.quadraticCurveTo(152, TT, 146, TT + 44);
    c.lineTo(138, TB - 26);
    c.quadraticCurveTo(136, TB, 108, TB);
    c.lineTo(-108, TB);
    c.quadraticCurveTo(-136, TB, -138, TB - 26);
    c.closePath();
  };

  if (s.top === 'suit' || s.top === 'uniform') {
    shape(c, torso, s.topMain, s.topShade, [-146, TT, 146, TB]);
    if (s.top === 'suit') {
      // shirt panel + tie, then the jacket with the front opening drawn over them
      const shirt = () => {
        c.beginPath();
        c.moveTo(-52, TT - 2);
        c.lineTo(52, TT - 2);
        c.lineTo(46, TB - 12);
        c.lineTo(-46, TB - 12);
        c.closePath();
      };
      shape(c, shirt, s.shirt!, null, [-52, TT, 52, TB], 11);
      for (const side of [-1, 1]) {
        const lap = () => {
          c.beginPath();
          c.moveTo(side * 52, TT - 2);
          c.lineTo(side * 106, TT + 6);
          c.lineTo(side * 70, TT + 150);
          c.lineTo(side * 40, TT + 120);
          c.closePath();
        };
        shape(c, lap, s.lapel ?? s.topShade, null, [Math.min(side * 40, side * 106), TT, Math.max(side * 40, side * 106), TT + 150], 11);
        if (s.collarTab) {
          const tab = () => {
            c.beginPath();
            c.moveTo(side * 98, TT - 6);
            c.lineTo(side * 138, TT - 22);
            c.lineTo(side * 118, TT + 24);
            c.closePath();
          };
          shape(c, tab, s.collarTab, null, [side * 98, TT - 22, side * 138, TT + 24], 9);
        }
      }
      const tie = () => {
        c.beginPath();
        c.moveTo(-18, TT + 6);
        c.lineTo(18, TT + 6);
        c.lineTo(34, TT + 150);
        c.lineTo(0, TT + 196);
        c.lineTo(-34, TT + 150);
        c.closePath();
      };
      shape(c, tie, s.tie!, null, [-34, TT, 34, TT + 196], 11);
      if (s.belt) {
        const belt = () => rr(c, -100, TB - 54, 200, 36, 8);
        shape(c, belt, s.belt, null, [-100, TB - 54, 100, TB - 18], 10);
        const bk = () => rr(c, -26, TB - 56, 52, 40, 8);
        shape(c, bk, s.buckle ?? '#ccc', null, [-26, TB - 56, 26, TB - 16], 8);
        if (s.collarTab) {
          c.fillStyle = INK;
          c.font = '900 30px sans-serif';
          c.textAlign = 'center';
          c.fillText('E', 0, TB - 26);
        }
      }
    } else {
      // double-breasted uniform jacket: two columns of buttons, a high collar with a white shirt wedge, belt line
      const wedge = () => {
        c.beginPath();
        c.moveTo(-40, TT - 2);
        c.lineTo(40, TT - 2);
        c.lineTo(0, TT + 74);
        c.closePath();
      };
      shape(c, wedge, s.shirt ?? '#f2efe8', null, [-40, TT, 40, TT + 74], 10);
      for (const side of [-1, 1]) {
        const lap = () => {
          c.beginPath();
          c.moveTo(side * 38, TT - 2);
          c.lineTo(side * 100, TT + 4);
          c.lineTo(side * 74, TT + 112);
          c.lineTo(side * 8, TT + 70);
          c.closePath();
        };
        shape(c, lap, s.lapel ?? s.topShade, null, [Math.min(side * 8, side * 100), TT, Math.max(side * 8, side * 100), TT + 112], 10);
      }
      c.strokeStyle = INK;
      c.lineWidth = 9;
      c.beginPath();
      c.moveTo(0, TT + 70);
      c.lineTo(0, TB - 10);
      c.stroke();
      const bc = s.buttons ?? '#e6c54a';
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const bx = side * 44;
          const by = TT + 110 + i * 62;
          c.beginPath();
          c.arc(bx, by, 17, 0, Math.PI * 2);
          c.fillStyle = bc;
          c.fill();
          c.lineWidth = 7;
          c.strokeStyle = INK;
          c.stroke();
        }
      }
      if (s.epaulets) {
        for (const side of [-1, 1]) {
          const ep = () => rr(c, side * 118 - 38, TT - 12, 76, 30, 8);
          shape(c, ep, s.epaulets, null, [side * 118 - 38, TT - 12, side * 118 + 38, TT + 18], 9);
        }
      }
    }
  } else if (s.top === 'overalls') {
    // tee underneath, a bib in the pants colour with straps and two buttons
    shape(c, torso, s.topMain, s.topShade, [-146, TT, 146, TB]);
    const bib = () => rr(c, -92, TT + 120, 184, TB - TT - 130, 16);
    shape(c, bib, s.pants, s.pantsShade, [-92, TT + 120, 92, TB - 10], 12);
    for (const side of [-1, 1]) {
      const strap = () => {
        c.beginPath();
        c.moveTo(side * 54, TT + 124);
        c.lineTo(side * 92, TT + 124);
        c.lineTo(side * 112, TT + 4);
        c.lineTo(side * 72, TT + 4);
        c.closePath();
      };
      shape(c, strap, s.pants, null, [Math.min(side * 54, side * 112), TT, Math.max(side * 54, side * 112), TT + 124], 11);
      c.beginPath();
      c.arc(side * 82, TT + 130, 12, 0, Math.PI * 2);
      c.fillStyle = s.buttons ?? '#d8b24a';
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = INK;
      c.stroke();
    }
    const pocket = () => rr(c, -44, TT + 160, 88, 60, 10);
    shape(c, pocket, s.pantsShade, null, [-44, TT + 160, 44, TT + 220], 8);
  } else {
    shape(c, torso, s.topMain, s.topShade, [-146, TT, 146, TB]);
    if (s.stripe) {
      c.save();
      torso();
      c.clip();
      c.fillStyle = s.stripe;
      for (let y = TT + 30; y < TB; y += 60) c.fillRect(-160, y, 320, 24);
      c.restore();
      torso();
      c.strokeStyle = INK;
      c.lineWidth = LW;
      c.stroke();
    }
    // round neckline
    c.beginPath();
    c.ellipse(0, TT + 2, 62, 40, 0, 0, Math.PI);
    c.closePath();
    c.fillStyle = s.skin;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 11;
    c.stroke();
  }
  if (s.scarf) {
    const sc = () => rr(c, -96, TT - 26, 192, 50, 22);
    shape(c, sc, s.scarf, shade(s.scarf, -0.2), [-96, TT - 26, 96, TT + 24], 11);
    const tail = () => {
      c.beginPath();
      c.moveTo(34, TT + 14);
      c.lineTo(86, TT + 10);
      c.lineTo(96, TT + 120);
      c.lineTo(48, TT + 124);
      c.closePath();
    };
    shape(c, tail, s.scarf, shade(s.scarf, -0.2), [34, TT, 96, TT + 124], 11);
  }
}

// ------------------------------------------------------------------------------------------------ arms
function drawArms(c: CanvasRenderingContext2D, s: StumbleSpec, p: StumblePose) {
  const base = blendArms(p);
  const fl = p.armsFlop ?? [0, 0, 0, 0];
  const maxStretch = p.stretch ?? 0.35;
  const sides: Array<[-1 | 1, [number, number] | undefined, number, number, number]> = [
    [-1, p.handL, base[0] + fl[0], base[1] + fl[1], p.elbowL ?? 1],
    [1, p.handR, base[2] + fl[2], base[3] + fl[3], p.elbowR ?? 1],
  ];
  for (const [side, hand, out0, bend0, elbow] of sides) {
    let out = out0;
    let bend = bend0;
    let st = 1;
    if (hand) {
      const k = armIK(side, hand, elbow, maxStretch);
      out = k.out; // armIK works in the mirrored (right-arm) frame, which is exactly the arm model's own (out is positive away from the body)
      bend = k.bend;
      st = k.stretch;
    }
    const gest = side < 0 ? p.gestL : p.gestR;
    const hold = side < 0 ? p.holdL : p.holdR;
    const propRot = (side < 0 ? p.propRotL : p.propRotR) ?? 0;
    arm(c, s, side, out, bend, st, gest ?? 'mitt', hold, propRot, p);
  }
}

function arm(c: CanvasRenderingContext2D, s: StumbleSpec, side: -1 | 1, out: number, bend: number, st: number, gest: Gesture, hold: PropName | undefined, propRot: number, p: StumblePose) {
  const sx = side * SHOULDER_X;
  const sy = SHOULDER_Y;
  const UP = UPPER * st;
  const FO = FORE * st;
  const AW = 100;
  const a1 = side * out;
  const a2 = side * (out - bend);
  const ex = sx + Math.sin(a1) * UP;
  const ey = sy + Math.cos(a1) * UP;
  const wx = ex + Math.sin(a2) * FO;
  const wy = ey + Math.cos(a2) * FO;
  const bare = s.top === 'tee' || s.top === 'overalls';
  if (bare) {
    // a skin arm all the way, then a short sleeve over the top of it
    limb(c, [
      { x0: ex, y0: ey, x1: wx, y1: wy, w: AW - 6, fill: s.skin, shade: s.skinShade },
      { x0: sx, y0: sy, x1: ex, y1: ey, w: AW, fill: s.skin, shade: s.skinShade },
    ]);
    const tx = sx + (ex - sx) * 0.5;
    const ty = sy + (ey - sy) * 0.5;
    const sl = () => capsule(c, sx, sy, tx, ty, AW + 10);
    shape(c, sl, s.topMain, s.topShade, [Math.min(sx, tx) - 50, Math.min(sy, ty) - 50, Math.max(sx, tx) + 50, Math.max(sy, ty) + 50]);
    if (s.stripe) {
      c.save();
      sl();
      c.clip();
      c.fillStyle = s.stripe;
      const ang = Math.atan2(ty - sy, tx - sx);
      c.translate(sx + (tx - sx) * 0.55, sy + (ty - sy) * 0.55);
      c.rotate(ang);
      c.fillRect(-14, -80, 20, 160);
      c.restore();
      sl();
      c.strokeStyle = INK;
      c.lineWidth = LW;
      c.stroke();
    }
  } else {
    limb(c, [
      { x0: ex, y0: ey, x1: wx, y1: wy, w: AW - 6, fill: s.topMain, shade: s.topShade },
      { x0: sx, y0: sy, x1: ex, y1: ey, w: AW, fill: s.topMain, shade: s.topShade },
    ]);
    if (s.cuff === 'white') {
      const dx = wx - ex;
      const dy = wy - ey;
      const cx0 = ex + dx * 0.55;
      const cy0 = ey + dy * 0.55;
      const cx1 = ex + dx * 0.9;
      const cy1 = ey + dy * 0.9;
      const cuff = () => capsule(c, cx0, cy0, cx1, cy1, AW - 2);
      shape(c, cuff, '#f4f2ec', null, [Math.min(cx0, cx1) - 50, Math.min(cy0, cy1) - 50, Math.max(cx0, cx1) + 50, Math.max(cy0, cy1) + 50], 12);
    }
    if (s.top === 'uniform' && s.epaulets) {
      // gold cuff stripe instead of the plain white one
      const dx = wx - ex;
      const dy = wy - ey;
      const cx = ex + dx * 0.62;
      const cy = ey + dy * 0.62;
      const nrm = Math.atan2(dy, dx) + Math.PI / 2;
      c.strokeStyle = s.epaulets;
      c.lineWidth = 14;
      c.lineCap = 'butt';
      c.beginPath();
      c.moveTo(cx + Math.cos(nrm) * 38, cy + Math.sin(nrm) * 38);
      c.lineTo(cx - Math.cos(nrm) * 38, cy - Math.sin(nrm) * 38);
      c.stroke();
      c.lineCap = 'round';
    }
  }
  // hand centre: continuing the forearm direction
  const hx = wx + Math.sin(a2) * HAND_OFF * st;
  const hy = wy + Math.cos(a2) * HAND_OFF * st;
  const fang = Math.atan2(Math.cos(a2), Math.sin(a2)); // direction of the forearm on screen
  if (hold) {
    c.save();
    c.translate(hx, hy);
    drawProp(c, hold, side, fang, propRot, p);
    c.restore();
  }
  // hand: a round mitt with one thumb notch
  const hand = () => {
    c.beginPath();
    c.arc(hx, hy, 56, 0, Math.PI * 2);
  };
  if (gest === 'point') {
    // index finger: a short capsule along the forearm
    const fx = hx + Math.cos(fang) * 62;
    const fy = hy + Math.sin(fang) * 62;
    limb(c, [{ x0: hx, y0: hy, x1: fx, y1: fy, w: 46, fill: s.skin, shade: s.skinShade }], 11);
  } else if (gest === 'thumb') {
    const nx = Math.cos(fang - Math.PI / 2 * side);
    const ny = Math.sin(fang - Math.PI / 2 * side);
    limb(c, [{ x0: hx, y0: hy, x1: hx + nx * 78 - Math.cos(fang) * 10, y1: hy + ny * 78 - Math.sin(fang) * 10, w: 44, fill: s.skin, shade: s.skinShade }], 11);
  } else if (gest === 'open') {
    // spread fingers: three small bumps fanned out
    for (let i = -1; i <= 1; i++) {
      const a = fang + i * 0.55;
      limb(c, [{ x0: hx, y0: hy, x1: hx + Math.cos(a) * 66, y1: hy + Math.sin(a) * 66, w: 36, fill: s.skin, shade: null }], 9);
    }
  }
  shape(c, hand, s.skin, s.skinShade, [hx - 56, hy - 56, hx + 56, hy + 56]);
  if (gest === 'mitt' && !hold) {
    c.beginPath();
    c.strokeStyle = INK;
    c.lineWidth = 8;
    c.arc(hx + Math.sin(a2) * 10 - side * 18, hy + Math.cos(a2) * 10 + 6, 16, 0.4, 1.9);
    c.stroke();
  }
  if (hold) {
    // fingers wrapped over the prop: a short grip line on the near side
    c.beginPath();
    c.strokeStyle = INK;
    c.lineWidth = 8;
    const gx = Math.cos(fang + Math.PI / 2);
    const gy = Math.sin(fang + Math.PI / 2);
    c.moveTo(hx - gx * 30 - Math.cos(fang) * 8, hy - gy * 30 - Math.sin(fang) * 8);
    c.lineTo(hx + gx * 30 - Math.cos(fang) * 8, hy + gy * 30 - Math.sin(fang) * 8);
    c.stroke();
  }
}

// ------------------------------------------------------------------------------------------------ props
function drawProp(c: CanvasRenderingContext2D, kind: PropName, side: number, fang: number, extra: number, p: StumblePose) {
  // local frame: origin at the hand centre; +x = the forearm's direction (the way the hand "points"), +y = 90 deg clockwise from it.
  // 'world' props hang from the hand (gravity-aligned) instead of turning with the arm.
  const world = kind === 'briefcase' || kind === 'lantern' || kind === 'sign' || kind === 'bottle';
  c.rotate(world ? extra : fang + extra);
  const sh = (path: () => void, fill: string, lw = 10, shadeCol: string | null = null, bb: [number, number, number, number] = [0, 0, 0, 0]) => shape(c, path, fill, shadeCol, bb, lw);
  const lighten = (h: string) => shade(h, 0.3);
  switch (kind) {
    case 'phone': {
      // held in front of the face of the screen: a dark slab with a glowing screen, long axis across the forearm
      sh(() => rr(c, -62, -24, 124, 48, 10), '#2a2d36', 9);
      sh(() => rr(c, -54, -17, 100, 34, 5), '#7fd3ff', 6);
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.fillRect(-48, -12, 70, 9);
      break;
    }
    case 'mug': {
      c.rotate(-fang); // always upright
      sh(() => rr(c, -34, -44, 68, 84, 12), '#f4f0e6', 10, '#ddd4bf', [-34, -44, 34, 40]);
      c.beginPath();
      c.arc(side * 40, -2, 22, -1.3, 1.3);
      c.lineWidth = 12;
      c.strokeStyle = INK;
      c.stroke();
      c.fillStyle = '#6b3b1f';
      c.fillRect(-26, -38, 52, 12);
      break;
    }
    case 'briefcase': {
      c.translate(0, 60);
      sh(() => rr(c, -74, 0, 148, 104, 12), '#6a4020', 11, '#4e2d14', [-74, 0, 74, 104]);
      sh(() => rr(c, -26, -22, 52, 26, 10), '#6a4020', 9);
      c.fillStyle = '#d8b24a';
      c.fillRect(-12, 34, 24, 14);
      c.lineWidth = 6;
      c.strokeStyle = INK;
      c.strokeRect(-12, 34, 24, 14);
      break;
    }
    case 'clipboard': {
      sh(() => rr(c, -10, -66, 92, 132, 8), '#8a5a2b', 10);
      sh(() => rr(c, -2, -56, 76, 112, 3), '#f6f3ea', 6);
      c.fillStyle = '#9aa';
      for (let i = 0; i < 5; i++) c.fillRect(8, -40 + i * 20, 54 - (i % 2) * 16, 6);
      sh(() => rr(c, 20, -76, 32, 22, 6), '#c9ced6', 8);
      break;
    }
    case 'flag': {
      c.rotate(-0.12);
      c.lineCap = 'round';
      c.strokeStyle = INK;
      c.lineWidth = 22;
      c.beginPath();
      c.moveTo(-90, 0);
      c.lineTo(230, 0);
      c.stroke();
      c.strokeStyle = '#caa56a';
      c.lineWidth = 11;
      c.stroke();
      sh(() => {
        c.beginPath();
        c.moveTo(150, -4);
        c.quadraticCurveTo(200, -64, 260, -34);
        c.quadraticCurveTo(300, -6, 340, -44);
        c.lineTo(340, 40);
        c.quadraticCurveTo(300, 70, 260, 40);
        c.quadraticCurveTo(200, 18, 150, 28);
        c.closePath();
      }, '#d8352a', 10, '#a8281f', [150, -60, 340, 60]);
      c.fillStyle = '#f2e60e';
      c.beginPath();
      c.arc(250, 4, 14, 0, Math.PI * 2);
      c.fill();
      break;
    }
    case 'binoculars': {
      for (const dy of [-34, 34]) sh(() => rr(c, -10, dy - 30, 96, 60, 16), '#2b2e36', 10);
      sh(() => rr(c, 0, -12, 40, 24, 6), '#3d414c', 8);
      for (const dy of [-34, 34]) {
        c.beginPath();
        c.arc(86, dy, 20, 0, Math.PI * 2);
        c.fillStyle = '#8fd0ff';
        c.fill();
        c.lineWidth = 8;
        c.strokeStyle = INK;
        c.stroke();
      }
      break;
    }
    case 'megaphone': {
      sh(() => {
        c.beginPath();
        c.moveTo(-10, -24);
        c.lineTo(110, -74);
        c.lineTo(110, 74);
        c.lineTo(-10, 24);
        c.closePath();
      }, '#e84a3a', 11, '#bb3326', [-10, -74, 110, 74]);
      sh(() => rr(c, -44, -26, 40, 52, 10), '#2b2e36', 9);
      c.beginPath();
      c.ellipse(110, 0, 18, 74, 0, 0, Math.PI * 2);
      c.fillStyle = '#f3efe4';
      c.fill();
      c.lineWidth = 11;
      c.strokeStyle = INK;
      c.stroke();
      break;
    }
    case 'telescope': {
      sh(() => rr(c, -50, -22, 150, 44, 10), '#8a5a2b', 10);
      sh(() => rr(c, 100, -28, 90, 56, 10), '#d8b24a', 10);
      sh(() => rr(c, 190, -34, 70, 68, 12), '#7a4a1e', 10);
      c.beginPath();
      c.ellipse(262, 0, 12, 30, 0, 0, Math.PI * 2);
      c.fillStyle = '#9fd8ff';
      c.fill();
      c.lineWidth = 7;
      c.stroke();
      break;
    }
    case 'lantern': {
      c.translate(0, 40);
      c.strokeStyle = INK;
      c.lineWidth = 8;
      c.beginPath();
      c.arc(0, 0, 30, Math.PI, 0);
      c.stroke();
      sh(() => rr(c, -36, 0, 72, 22, 5), '#3a3a40', 9);
      sh(() => rr(c, -32, 22, 64, 70, 8), '#ffd96a', 9);
      c.fillStyle = 'rgba(255,255,255,0.7)';
      c.fillRect(-18, 30, 12, 52);
      sh(() => rr(c, -38, 90, 76, 18, 5), '#3a3a40', 9);
      break;
    }
    case 'sign': {
      // a placard on a stick: the stick is vertical (world), the board above the hand
      c.strokeStyle = INK;
      c.lineWidth = 20;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, 90);
      c.lineTo(0, -120);
      c.stroke();
      c.strokeStyle = '#caa56a';
      c.lineWidth = 9;
      c.stroke();
      sh(() => rr(c, -130, -300, 260, 190, 12), '#fff7dc', 12, '#ecdcab', [-130, -300, 130, -110]);
      c.fillStyle = INK;
      c.font = '900 56px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const txt = (p.propText ?? 'HELP').toUpperCase();
      const parts = txt.split('\n');
      parts.forEach((t, i) => c.fillText(t, 0, -205 + (i - (parts.length - 1) / 2) * 62, 230));
      c.textBaseline = 'alphabetic';
      break;
    }
    case 'wrench': {
      sh(() => rr(c, -30, -16, 190, 32, 14), '#b7bcc6', 10);
      c.beginPath();
      c.arc(170, 0, 34, 0.6, Math.PI * 2 - 0.6);
      c.lineWidth = 26;
      c.strokeStyle = INK;
      c.stroke();
      c.lineWidth = 12;
      c.strokeStyle = '#b7bcc6';
      c.stroke();
      break;
    }
    case 'bottle': {
      c.translate(0, 56);
      sh(() => rr(c, -26, -4, 52, 110, 18), '#2c8a4a', 10, '#1d6a37', [-26, -4, 26, 106]);
      sh(() => rr(c, -12, -44, 24, 46, 8), '#2c8a4a', 9);
      sh(() => rr(c, -16, -54, 32, 14, 5), '#d8b24a', 8);
      c.fillStyle = '#f3efe4';
      c.fillRect(-24, 30, 48, 34);
      break;
    }
  }
  void lighten;
}

function drawItem(c: CanvasRenderingContext2D, it: NonNullable<StumblePose['item']>) {
  c.save();
  c.translate(it.x ?? 0, it.y ?? -330);
  c.rotate(it.rot ?? 0);
  const k = it.s ?? 1;
  c.scale(k, k);
  if (it.kind === 'wheel') {
    // a ship's wheel seen head-on: ring + 8 spokes with handles
    const R = 150;
    const spokes = 8;
    c.lineCap = 'round';
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      c.strokeStyle = INK;
      c.lineWidth = 34;
      c.beginPath();
      c.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
      c.lineTo(Math.cos(a) * (R + 46), Math.sin(a) * (R + 46));
      c.stroke();
      c.strokeStyle = '#9a6a35';
      c.lineWidth = 17;
      c.stroke();
    }
    c.beginPath();
    c.arc(0, 0, R, 0, Math.PI * 2);
    c.strokeStyle = INK;
    c.lineWidth = 50;
    c.stroke();
    c.strokeStyle = '#8a5a2b';
    c.lineWidth = 24;
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 40, 0, Math.PI * 2);
    c.fillStyle = '#d8b24a';
    c.fill();
    c.lineWidth = 11;
    c.strokeStyle = INK;
    c.stroke();
  } else if (it.kind === 'binocs') {
    // seen from the front, held at the eyes: two fat tubes with lenses and a bridge
    for (const sd of [-1, 1]) {
      shape(c, () => rr(c, sd * 62 - 52, -66, 104, 132, 34), '#2b2e36', '#1b1d23', [sd * 62 - 52, -66, sd * 62 + 52, 66], 13);
      c.beginPath();
      c.arc(sd * 62, 0, 34, 0, Math.PI * 2);
      c.fillStyle = '#8fd0ff';
      c.fill();
      c.lineWidth = 9;
      c.strokeStyle = INK;
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.7)';
      c.beginPath();
      c.arc(sd * 62 - 10, -10, 9, 0, Math.PI * 2);
      c.fill();
    }
    shape(c, () => rr(c, -26, -22, 52, 44, 8), '#3d414c', null, [-26, -22, 26, 22], 9);
  } else {
    const sh = (path: () => void, fill: string, lw: number, shadeCol: string | null, bb: [number, number, number, number]) => shape(c, path, fill, shadeCol, bb, lw);
    sh(() => rr(c, -130, -90, 260, 180, 10), '#b8844a', 13, '#946636', [-130, -90, 130, 90]);
    c.strokeStyle = INK;
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(-130, -30);
    c.lineTo(130, -30);
    c.moveTo(-130, 30);
    c.lineTo(130, 30);
    c.moveTo(-50, -90);
    c.lineTo(-50, 90);
    c.moveTo(50, -90);
    c.lineTo(50, 90);
    c.stroke();
  }
  c.restore();
}

// ------------------------------------------------------------------------------------------------ head
const HX = 176; // half width
const HT = -778;
const HB = -458;
const HEAD_HALF = 176;
/** A full beard with a curved, outlined silhouette: sweeps up to sideburns, dips round the mouth, ends in a soft rounded chin that hangs below the head.
 *  Drawn UNDER the face so the mouth (and the moustache) sit on top of it. */
function drawBeard(c: CanvasRenderingContext2D, s: StumbleSpec, p: StumblePose) {
  const col = s.beard!;
  const sh = shade(col, -0.16);
  const path = () => {
    c.beginPath();
    c.moveTo(-HX + 2, HB - 118); // sideburn top, left (ear height)
    c.quadraticCurveTo(-HX - 12, HB - 80, -HX + 14, HB - 40);
    c.quadraticCurveTo(-120, HB + 36, -34, HB + 42); // the beard hangs a little below the chin
    c.quadraticCurveTo(0, HB + 52, 34, HB + 42);
    c.quadraticCurveTo(120, HB + 36, HX - 14, HB - 40);
    c.quadraticCurveTo(HX + 12, HB - 80, HX - 2, HB - 118);
    // the top edge is a shallow U: from the sideburn it falls to the corners of the mouth and passes just above it, leaving the cheeks bare
    c.quadraticCurveTo(HX - 46, HB - 104, 96, HB - 96);
    c.quadraticCurveTo(46, HB - 90, 0, HB - 98);
    c.quadraticCurveTo(-46, HB - 90, -96, HB - 96);
    c.quadraticCurveTo(-HX + 46, HB - 104, -HX + 2, HB - 118);
    c.closePath();
  };
  shape(c, path, col, sh, [-HX - 14, HB - 118, HX + 14, HB + 60], 12);
  // a few hair strokes so it reads as a beard and not a bib
  c.save();
  path();
  c.clip();
  c.strokeStyle = shade(col, -0.35);
  c.lineWidth = 6;
  c.lineCap = 'round';
  for (const [x0, y0, x1, y1] of [[-96, HB - 60, -88, HB - 14], [-46, HB - 40, -42, HB + 20], [6, HB - 36, 8, HB + 30], [54, HB - 42, 50, HB + 18], [100, HB - 62, 92, HB - 14]]) {
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo((x0 + x1) / 2 + 6, (y0 + y1) / 2, x1, y1);
    c.stroke();
  }
  c.restore();
  void p;
}


function drawHead(c: CanvasRenderingContext2D, s: StumbleSpec, p: StumblePose, face: FaceName) {
  c.save();
  c.translate(p.headDx ?? 0, p.headDy ?? 0);
  c.translate(0, -458);
  c.rotate(p.tilt ?? 0);
  const hs = p.headSquash ?? 0;
  if (hs) c.scale(1 + hs * 0.14, 1 - hs * 0.12);
  c.translate(0, 458);
  const head = () => rr(c, -HX, HT, HX * 2, HB - HT, 110);
  shape(c, head, s.skin, s.skinShade, [-HX, HT, HX, HB]);
  if (s.hair && s.hair !== 'bald') hairBack(c, s);
  if (s.beard) drawBeard(c, s, p);
  drawFace(c, s, face, p, HT, HB);
  const turn = p.turn ?? 0;
  c.save();
  c.translate(turn * 14, 0);
  if (!p.hatOff) {
    c.save();
    if (p.hatLift) c.translate(0, -p.hatLift);
    if (p.hatRot) {
      c.translate(0, HT);
      c.rotate(p.hatRot);
      c.translate(0, -HT);
    }
    drawHat(c, s, HX, HT);
    c.restore();
  } else if (s.hair && s.hair !== 'bald') {
    // hair shows where a hat would be
  }
  c.restore();
  c.restore();
}

function hairBack(c: CanvasRenderingContext2D, s: StumbleSpec) {
  const col = s.hairColor ?? '#3a2a1e';
  const path = () => {
    c.beginPath();
    c.moveTo(-HX - 6, HT + 150);
    c.lineTo(-HX - 6, HT + 60);
    c.quadraticCurveTo(-HX - 4, HT - 20, 0, HT - 22);
    c.quadraticCurveTo(HX + 4, HT - 20, HX + 6, HT + 60);
    c.lineTo(HX + 6, HT + 150);
    if (s.hair === 'long') {
      c.lineTo(HX + 30, HT + 290);
      c.lineTo(HX - 24, HT + 290);
      c.lineTo(HX - 20, HT + 150);
      c.lineTo(-HX + 20, HT + 150);
      c.lineTo(-HX + 24, HT + 290);
      c.lineTo(-HX - 30, HT + 290);
    } else {
      c.lineTo(HX - 12, HT + 150);
      c.lineTo(HX - 24, HT + 70);
      c.quadraticCurveTo(0, HT + 36, -HX + 24, HT + 70);
      c.lineTo(-HX + 12, HT + 150);
    }
    c.closePath();
  };
  shape(c, path, col, shade(col, -0.2), [-HX - 30, HT - 22, HX + 30, HT + 290], 13);
}

type EyeKind = 'pill' | 'arch' | 'x' | 'heart' | 'flat' | 'sleep' | 'dot';
interface FaceDef {
  eye: EyeKind;
  rx?: number;
  ry?: number;
  dy?: number;
  glint?: boolean;
  brow?: { cy: number; tilt: number; w: number; len: number };
  mouth?: MouthName;
  lid?: number;
  blush?: number;
  tear?: boolean;
  wink?: boolean;
  sweat?: boolean;
}
const FACES: Record<FaceName, FaceDef> = {
  pill: { eye: 'pill', rx: 15, ry: 36 },
  cold: { eye: 'pill', rx: 15, ry: 28, dy: 4, brow: { cy: -36, tilt: 0, w: 14, len: 56 } },
  panic: { eye: 'pill', rx: 19, ry: 46, glint: true, brow: { cy: -87, tilt: -0.31, w: 12, len: 58 }, mouth: 'scream' },
  shock: { eye: 'pill', rx: 17, ry: 52, glint: true, brow: { cy: -92, tilt: 0, w: 11, len: 52 }, mouth: 'o' },
  angry: { eye: 'pill', rx: 15, ry: 28, dy: 6, brow: { cy: -37, tilt: 0.44, w: 20, len: 64 }, mouth: 'frown' },
  relieved: { eye: 'arch', mouth: 'smile' },
  happy: { eye: 'arch', mouth: 'grin' },
  dizzy: { eye: 'x' },
  smug: { eye: 'pill', rx: 15, ry: 36, lid: 0.45, brow: { cy: -58, tilt: 0.12, w: 13, len: 56 }, mouth: 'smirk' },
  sad: { eye: 'pill', rx: 15, ry: 36, dy: 4, brow: { cy: -70, tilt: -0.34, w: 12, len: 54 }, mouth: 'frown' },
  worried: { eye: 'pill', rx: 16, ry: 40, glint: true, brow: { cy: -78, tilt: -0.3, w: 12, len: 56 }, mouth: 'wobble', sweat: true },
  love: { eye: 'heart', mouth: 'smile', blush: 1 },
  sleep: { eye: 'sleep', mouth: 'none' },
  wink: { eye: 'pill', rx: 15, ry: 36, wink: true, mouth: 'smirk' },
  cry: { eye: 'sleep', brow: { cy: -66, tilt: -0.3, w: 12, len: 54 }, mouth: 'wobble', tear: true },
  laugh: { eye: 'arch', mouth: 'laugh', blush: 0.6 },
  yell: { eye: 'pill', rx: 15, ry: 28, dy: 6, brow: { cy: -42, tilt: 0.5, w: 20, len: 66 }, mouth: 'scream' },
  tired: { eye: 'pill', rx: 15, ry: 36, lid: 0.55, brow: { cy: -52, tilt: -0.1, w: 12, len: 54 }, mouth: 'flat' },
  evil: { eye: 'pill', rx: 15, ry: 26, dy: 6, brow: { cy: -40, tilt: 0.5, w: 20, len: 66 }, mouth: 'teeth' },
  stare: { eye: 'pill', rx: 12, ry: 50, glint: false, brow: { cy: -88, tilt: 0, w: 11, len: 52 }, mouth: 'flat' },
};

function drawFace(c: CanvasRenderingContext2D, s: StumbleSpec, face: FaceName, p: StumblePose, ht: number, hb: number) {
  const def = FACES[face] ?? FACES.pill;
  const turn = Math.max(-1, Math.min(1, p.turn ?? 0));
  const ey0 = ht + (hb - ht) * 0.52;
  const ey = ey0 + (p.lookY ?? 0) * 12 + 0;
  const exBase = 74 * (1 - Math.abs(turn) * 0.16);
  const tx = turn * 84; // the whole face slides toward the turn side
  const sh = (p.look ?? 0) * 26 + tx;
  const es = p.eyeScale ?? 1;
  const lidV = Math.max(def.lid ?? 0, p.lid ?? 0, p.blink && face !== 'relieved' && face !== 'happy' ? 1 : 0);
  c.fillStyle = INK;
  c.strokeStyle = INK;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const open = Math.max(0, 1 - lidV);
  const pill = (x: number, y: number, rx: number, ry: number) => {
    c.beginPath();
    c.ellipse(x, y, rx * es, Math.max(2, ry * es), 0, 0, Math.PI * 2);
    c.fill();
  };
  const browFn = (sd: number, cy: number, tilt: number, w: number, len: number, lift: number, dt: number) => {
    const half = len / 2;
    const ang = (tilt + dt) * -sd; // + tilt = inner end down: left brow rotates the other way
    const bx = sd * exBase + sh;
    const by = ey + cy - lift;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(bx - Math.cos(ang) * half, by - Math.sin(ang) * half);
    c.lineTo(bx + Math.cos(ang) * half, by + Math.sin(ang) * half);
    c.stroke();
  };
  const drawBrows = () => {
    const bl = p.browL;
    const br = p.browR;
    const bb = def.brow;
    const lift0 = (p.brow ?? 0) * 12;
    if (!bb && !bl && !br) return;
    const b = bb ?? { cy: -64, tilt: 0, w: 12, len: 56 };
    // left brow: tilt + means the inner (right) end is lower: angle about the centre
    const mk = (sd: number, d?: [number, number]) => {
      const lift = (d?.[0] ?? 0) + lift0;
      const dt = d?.[1] ?? 0;
      const half = b.len / 2;
      const bx = sd * exBase + sh;
      const by = ey + b.cy - lift;
      // inner end = toward x = 0; positive tilt lowers it
      const t = b.tilt + dt;
      const inner = [bx - sd * half * Math.cos(t), by + half * Math.sin(t)];
      const outer = [bx + sd * half * Math.cos(t), by - half * Math.sin(t)];
      c.lineWidth = b.w;
      c.beginPath();
      c.moveTo(outer[0], outer[1]);
      c.lineTo(inner[0], inner[1]);
      c.stroke();
    };
    // old panic/shock lift: inner ends up when tilt < 0
    mk(-1, bl);
    mk(1, br);
  };
  void browFn;
  const eyeLine = (x: number, y: number, hw: number) => {
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(x - hw, y);
    c.lineTo(x + hw, y);
    c.stroke();
  };
  const heart = (x: number, y: number, r: number) => {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.moveTo(0, r * 0.9);
    c.bezierCurveTo(-r * 1.6, -r * 0.1, -r * 0.9, -r * 1.2, 0, -r * 0.4);
    c.bezierCurveTo(r * 0.9, -r * 1.2, r * 1.6, -r * 0.1, 0, r * 0.9);
    c.closePath();
    c.fillStyle = '#e8445f';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = INK;
    c.stroke();
    c.restore();
  };
  // ---- eyes
  for (const sd of [-1, 1]) {
    const x = sd * exBase + sh;
    const winkThis = def.wink && sd > 0;
    switch (def.eye) {
      case 'pill': {
        const ry = (def.ry ?? 36) * (winkThis ? 0.1 : 1);
        const yy = ey + (def.dy ?? 0);
        if (open < 0.14 || winkThis) {
          c.lineWidth = 12;
          c.beginPath();
          c.arc(x, yy + 10, 22, Math.PI * 1.1, Math.PI * 1.9);
          c.stroke();
        } else {
          pill(x, yy, def.rx ?? 15, ry * (def.lid ? 1 : open));
          if (lidV > 0.05 && lidV < 0.86 && !def.lid) {
            // a partial lid: the top of the eye is cut flat in skin colour
          }
          if (def.lid || (p.lid ?? 0) > 0.05) {
            // droopy lid: skin-coloured cover over the upper part of the pill plus a flat lid line
            const cover = Math.max(def.lid ?? 0, p.lid ?? 0);
            const topY = yy - ry * es;
            const hh = ry * es * 2 * Math.min(1, cover);
            c.save();
            c.fillStyle = s.skin;
            c.fillRect(x - 40, topY - 8, 80, hh + 8);
            c.restore();
            c.fillStyle = INK;
            c.lineWidth = 12;
            c.beginPath();
            c.moveTo(x - 24 * es, topY + hh);
            c.lineTo(x + 24 * es, topY + hh);
            c.stroke();
          }
          if (def.glint) {
            c.fillStyle = '#fff';
            c.beginPath();
            c.arc(x - 5, yy - (def.ry ?? 36) * 0.4 * es, 6, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = INK;
          }
        }
        break;
      }
      case 'arch':
        c.lineWidth = 15;
        c.beginPath();
        c.arc(x, ey + 12, 24, Math.PI * 1.05, Math.PI * 1.95);
        c.stroke();
        break;
      case 'x':
        c.lineWidth = 12;
        c.beginPath();
        c.moveTo(x - 22, ey - 22);
        c.lineTo(x + 22, ey + 22);
        c.moveTo(x + 22, ey - 22);
        c.lineTo(x - 22, ey + 22);
        c.stroke();
        break;
      case 'heart':
        heart(x, ey, 26 * es);
        break;
      case 'sleep':
        c.lineWidth = 13;
        c.beginPath();
        c.arc(x, ey - 6, 24, Math.PI * 0.1, Math.PI * 0.9);
        c.stroke();
        break;
      default:
        eyeLine(x, ey, 20);
    }
  }
  drawBrows();
  // ---- mouth
  const mx = sh * 0.6;
  const my = ey0 + 96;
  const talk = p.talk ?? 0;
  const mname = p.mouth ?? def.mouth ?? 'none';
  c.save();
  c.translate(mx, my);
  c.scale(1.32, 1.32); // clearer, bigger mouths: they carry the emotion now that the characters act
  c.translate(-mx, -my);
  if (talk > 0.02) {
    const w = 26 * (p.mouthW ?? 1);
    const h = 8 + talk * 38;
    const cy = my + 6 + h * 0.25;
    c.beginPath();
    c.ellipse(mx, cy, w, h, 0, 0, Math.PI * 2);
    c.fillStyle = '#5c1426';
    c.fill();
    c.save();
    c.clip();
    if (talk > 0.3) {
      c.fillStyle = '#fbf8ef';
      c.fillRect(mx - w, cy - h, w * 2, Math.max(6, h * 0.3));
    }
    if (talk > 0.45) {
      c.beginPath();
      c.ellipse(mx, cy + h * 0.7, w * 0.62, h * 0.42, 0, 0, Math.PI * 2);
      c.fillStyle = '#e8607f';
      c.fill();
    }
    c.restore();
    c.lineWidth = 10;
    c.strokeStyle = INK;
    c.beginPath();
    c.ellipse(mx, cy, w, h, 0, 0, Math.PI * 2);
    c.stroke();
  } else {
    drawMouth(c, mname, mx, my, ey0, p);
  }
  c.restore();
  // ---- cheeks, tears, sweat
  const blush = Math.max(p.blush ?? 0, def.blush ?? 0);
  if (blush > 0.02) {
    c.save();
    c.globalAlpha = Math.min(1, blush) * 0.7;
    c.fillStyle = '#ff7f8e';
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.ellipse(sd * (exBase + 48) + sh, ey + 58, 30, 17, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
  const tear = p.tear ?? (def.tear ? 0.5 : undefined);
  if (tear !== undefined && tear >= 0) {
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const k = (tear + i * 0.5) % 1;
        const x = sd * (exBase + 6) + sh + sd * k * 20;
        const y0 = ey + 28;
        const y = y0 + k * 120;
        c.save();
        c.globalAlpha = Math.min(1, k * 8, (1 - k) * 3);
        c.beginPath();
        c.ellipse(x, y, 11, 24, 0, 0, Math.PI * 2);
        c.fillStyle = '#7fd6ff';
        c.fill();
        c.lineWidth = 6;
        c.strokeStyle = INK;
        c.stroke();
        c.restore();
      }
    }
  }
  if (p.sweat !== undefined && p.sweat >= 0) {
    for (let i = 0; i < 2; i++) {
      const k = (p.sweat + i * 0.5) % 1;
      const sd = i === 0 ? -1 : 1;
      const x = sd * (HEAD_HALF - 18);
      const y = ht + 60 + k * 190;
      const a = Math.min(1, k * 6, (1 - k) * 4);
      c.save();
      c.globalAlpha = a;
      c.beginPath();
      c.moveTo(x, y - 34);
      c.quadraticCurveTo(x + 30, y + 6, x, y + 24);
      c.quadraticCurveTo(x - 30, y + 6, x, y - 34);
      c.closePath();
      c.fillStyle = '#7fd6ff';
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 8;
      c.stroke();
      c.restore();
    }
  }
  // ---- moustache / glasses (over the face, under the hat)
  if (s.moustache) {
    c.save();
    c.translate(mx, ey0 + 70);
    const mo = () => {
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(-34, -22, -84, -4);
      c.quadraticCurveTo(-100, 24, -70, 20);
      c.quadraticCurveTo(-34, 12, 0, 16);
      c.quadraticCurveTo(34, 12, 70, 20);
      c.quadraticCurveTo(100, 24, 84, -4);
      c.quadraticCurveTo(34, -22, 0, 0);
      c.closePath();
    };
    shape(c, mo, s.moustache, null, [-100, -22, 100, 24], 9);
    c.restore();
  }
  if (s.glasses) {
    c.strokeStyle = INK;
    c.lineWidth = 10;
    const ge = (sd: number) => sd * exBase + sh;
    for (const sd of [-1, 1]) {
      c.beginPath();
      if (s.glasses === 'round') c.arc(ge(sd), ey, 56, 0, Math.PI * 2);
      else c.roundRect(ge(sd) - 56, ey - 46, 112, 92, s.glasses === 'shades' ? 14 : 10);
      if (s.glasses === 'shades') {
        c.fillStyle = '#15171c';
        c.fill();
      } else {
        c.fillStyle = 'rgba(190,230,255,0.28)';
        c.fill();
      }
      c.stroke();
    }
    c.beginPath();
    c.moveTo(ge(-1) + 54, ey - 6);
    c.lineTo(ge(1) - 54, ey - 6);
    c.stroke();
    if (s.glasses === 'shades') {
      c.fillStyle = 'rgba(255,255,255,0.35)';
      for (const sd of [-1, 1]) c.fillRect(ge(sd) - 34, ey - 34, 14, 36);
    }
  }
}

function drawMouth(c: CanvasRenderingContext2D, m: MouthName, x: number, y: number, ey: number, p: StumblePose) {
  void ey;
  void p;
  const MOUTH_IN = '#5c1426';
  const TONGUE = '#e8607f';
  c.strokeStyle = INK;
  c.fillStyle = INK;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // an open mouth: dark red inside, ink outline, optional tongue and top teeth
  const open = (w: number, h: number, o: { tongue?: boolean; teeth?: boolean; oy?: number } = {}) => {
    const oy = o.oy ?? 0;
    c.beginPath();
    c.ellipse(x, y + oy, w, h, 0, 0, Math.PI * 2);
    c.fillStyle = MOUTH_IN;
    c.fill();
    if (o.teeth) {
      c.save();
      c.beginPath();
      c.ellipse(x, y + oy, w, h, 0, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = '#fbf8ef';
      c.fillRect(x - w, y + oy - h, w * 2, Math.max(8, h * 0.34));
      c.restore();
    }
    if (o.tongue) {
      c.save();
      c.beginPath();
      c.ellipse(x, y + oy, w, h, 0, 0, Math.PI * 2);
      c.clip();
      c.beginPath();
      c.ellipse(x, y + oy + h * 0.72, w * 0.62, h * 0.5, 0, 0, Math.PI * 2);
      c.fillStyle = TONGUE;
      c.fill();
      c.restore();
    }
    c.lineWidth = 10;
    c.beginPath();
    c.ellipse(x, y + oy, w, h, 0, 0, Math.PI * 2);
    c.strokeStyle = INK;
    c.stroke();
  };
  switch (m) {
    case 'none':
      return;
    case 'flat':
      c.lineWidth = 13;
      c.beginPath();
      c.moveTo(x - 32, y + 14);
      c.quadraticCurveTo(x, y + 18, x + 32, y + 14);
      c.stroke();
      return;
    case 'smile':
      c.lineWidth = 13;
      c.beginPath();
      c.arc(x, y - 30, 36, Math.PI * 0.14, Math.PI * 0.86);
      c.stroke();
      return;
    case 'smirk': {
      // a lopsided smirk with a little cheek crease at the raised corner
      c.lineWidth = 13;
      c.beginPath();
      c.moveTo(x - 28, y + 16);
      c.quadraticCurveTo(x + 6, y + 26, x + 46, y - 8);
      c.stroke();
      c.lineWidth = 7;
      c.beginPath();
      c.arc(x + 58, y - 6, 14, Math.PI * 1.2, Math.PI * 1.9);
      c.stroke();
      return;
    }
    case 'grin':
      c.beginPath();
      c.moveTo(x - 44, y - 34);
      c.quadraticCurveTo(x, y + 52, x + 44, y - 34);
      c.closePath();
      c.fillStyle = MOUTH_IN;
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = '#fbf8ef';
      c.fillRect(x - 50, y - 40, 100, 20);
      c.beginPath();
      c.ellipse(x, y + 22, 24, 16, 0, 0, Math.PI * 2);
      c.fillStyle = TONGUE;
      c.fill();
      c.restore();
      c.lineWidth = 10;
      c.beginPath();
      c.moveTo(x - 44, y - 34);
      c.quadraticCurveTo(x, y + 52, x + 44, y - 34);
      c.closePath();
      c.stroke();
      return;
    case 'frown':
      c.lineWidth = 13;
      c.beginPath();
      c.arc(x, y + 26, 36, Math.PI * 1.14, Math.PI * 1.86);
      c.stroke();
      return;
    case 'o':
      open(17, 23, { oy: -4 });
      return;
    case 'open':
      open(25, 29, { tongue: true });
      return;
    case 'whistle':
      open(10, 12, { oy: 6 });
      return;
    case 'scream':
      // a shout: wide, tall open mouth, top teeth and a tongue
      open(32, 40, { tongue: true, teeth: true, oy: -2 });
      return;
    case 'tongue':
      c.beginPath();
      c.ellipse(x, y, 32, 24, 0, 0, Math.PI);
      c.fillStyle = MOUTH_IN;
      c.fill();
      c.lineWidth = 10;
      c.stroke();
      c.beginPath();
      c.ellipse(x + 6, y + 20, 15, 18, 0, 0, Math.PI * 2);
      c.fillStyle = TONGUE;
      c.fill();
      c.lineWidth = 8;
      c.stroke();
      return;
    case 'teeth': {
      // gritted teeth: a white band with vertical gaps, corners pulled down, ink outline
      const w = 46, h = 26;
      c.beginPath();
      c.roundRect(x - w, y - h / 2 + 4, w * 2, h, 12);
      c.fillStyle = '#fbf8ef';
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = INK;
      for (let i = -3; i <= 3; i++) {
        c.beginPath();
        c.moveTo(x + i * 13, y - h / 2 + 6);
        c.lineTo(x + i * 13, y + h / 2 + 2);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(x - w + 4, y + 4);
      c.lineTo(x + w - 4, y + 4);
      c.stroke();
      c.lineWidth = 10;
      c.beginPath();
      c.roundRect(x - w, y - h / 2 + 4, w * 2, h, 12);
      c.stroke();
      return;
    }
    case 'laugh':
      open(44, 40, { tongue: true, teeth: true, oy: 4 });
      return;
    case 'wobble': {
      c.lineWidth = 12;
      c.beginPath();
      c.moveTo(x - 36, y + 12);
      for (let i = 1; i <= 6; i++) c.lineTo(x - 36 + i * 12, y + 12 + (i % 2 ? -9 : 7));
      c.stroke();
      return;
    }
  }
}

function drawMark(c: CanvasRenderingContext2D, m: NonNullable<StumblePose['mark']>, mir: number) {
  const k = Math.max(0, Math.min(1, m.k));
  if (k <= 0) return;
  // pop-in with a small overshoot (easeOutBack over the first 25%), then a steady float
  const a = Math.min(1, k / 0.25);
  const sc = 1 + 2.7 * Math.pow(a - 1, 3) + 1.7 * Math.pow(a - 1, 2);
  const side = (m.side ?? 1) * mir;
  c.save();
  c.translate(side * 232, -840 + Math.sin(k * 9) * 6);
  c.scale(sc * 1, sc);
  c.globalAlpha = Math.min(1, (1 - k) * 6, a * 2);
  c.lineJoin = 'round';
  const txt = (t: string, col: string, size: number) => {
    c.font = `900 ${size}px sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 22;
    c.strokeStyle = INK;
    c.strokeText(t, 0, 0);
    c.fillStyle = col;
    c.fillText(t, 0, 0);
    c.textBaseline = 'alphabetic';
  };
  switch (m.kind) {
    case '!':
      txt('!', '#ff4a2e', 190);
      break;
    case '?':
      txt('?', '#ffe14a', 190);
      break;
    case 'note':
      txt('♪', '#ffffff', 170);
      break;
    case 'zzz':
      txt('Z', '#bfe6ff', 90);
      c.translate(46, -64);
      txt('Z', '#bfe6ff', 120);
      break;
    case 'dots':
      for (let i = -1; i <= 1; i++) {
        c.beginPath();
        c.arc(i * 52, 0, 20, 0, Math.PI * 2);
        c.fillStyle = '#fff';
        c.fill();
        c.lineWidth = 9;
        c.strokeStyle = INK;
        c.stroke();
      }
      break;
    case 'heart':
      c.beginPath();
      c.moveTo(0, 60);
      c.bezierCurveTo(-110, -10, -60, -90, 0, -34);
      c.bezierCurveTo(60, -90, 110, -10, 0, 60);
      c.closePath();
      c.fillStyle = '#e8445f';
      c.fill();
      c.lineWidth = 12;
      c.strokeStyle = INK;
      c.stroke();
      break;
    case 'anger': {
      // the red "vein" cross
      c.strokeStyle = INK;
      c.lineWidth = 12;
      c.fillStyle = '#e8352e';
      for (const r of [0, Math.PI / 2]) {
        c.save();
        c.rotate(r);
        c.beginPath();
        c.arc(-34, -34, 30, 0.2, Math.PI * 1.45);
        c.arc(34, -34, 30, Math.PI * 1.55, Math.PI * 0.8, false);
        c.restore();
      }
      c.beginPath();
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.arc(sx * 34, sy * 34, 26, 0, Math.PI * 2);
      c.stroke();
      c.fill();
      break;
    }
    case 'star': {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 36 : 84;
        const an = -Math.PI / 2 + (i * Math.PI) / 5;
        c.lineTo(Math.cos(an) * r, Math.sin(an) * r);
      }
      c.closePath();
      c.fillStyle = '#ffd23a';
      c.fill();
      c.lineWidth = 12;
      c.strokeStyle = INK;
      c.stroke();
      break;
    }
    case 'bulb': {
      c.beginPath();
      c.arc(0, -10, 56, 0, Math.PI * 2);
      c.fillStyle = '#fff2a0';
      c.fill();
      c.lineWidth = 11;
      c.strokeStyle = INK;
      c.stroke();
      c.fillStyle = '#9aa0ac';
      c.fillRect(-26, 42, 52, 34);
      c.strokeRect(-26, 42, 52, 34);
      break;
    }
  }
  c.restore();
}

export function drawHat(c: CanvasRenderingContext2D, s: StumbleSpec, HX: number, HT: number) {
  void HX;
  if (s.hat === 'none') {
    if (s.hair && s.hair !== 'bald') {
      // a hair cap with a short fringe
      const col = s.hairColor ?? '#3a2a1e';
      const fr = () => {
        c.beginPath();
        c.moveTo(-HEAD_HALF - 4, HT + 120);
        c.quadraticCurveTo(-HEAD_HALF - 14, HT - 10, 0, HT - 16);
        c.quadraticCurveTo(HEAD_HALF + 14, HT - 10, HEAD_HALF + 4, HT + 120);
        c.lineTo(HEAD_HALF - 20, HT + 70);
        c.quadraticCurveTo(60, HT + 100, 0, HT + 50);
        c.quadraticCurveTo(-90, HT + 96, -HEAD_HALF + 20, HT + 70);
        c.closePath();
      };
      shape(c, fr, col, shade(col, -0.2), [-HEAD_HALF - 10, HT - 16, HEAD_HALF + 10, HT + 120]);
    }
    return;
  }
  if (s.hat === 'fedora') {
    const baseY = HT + 12;
    // crown
    const crown = () => {
      c.beginPath();
      c.moveTo(-150, baseY);
      c.quadraticCurveTo(-162, baseY - 110, -120, baseY - 152);
      c.lineTo(120, baseY - 152);
      c.quadraticCurveTo(162, baseY - 110, 150, baseY);
      c.closePath();
    };
    shape(c, crown, s.hatMain, s.hatShade, [-162, baseY - 152, 162, baseY]);
    // band
    c.save();
    crown();
    c.clip();
    c.fillStyle = s.hatAlt;
    c.fillRect(-170, baseY - 54, 340, 46);
    c.restore();
    c.strokeStyle = INK;
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(-160, baseY - 54);
    c.lineTo(160, baseY - 54);
    c.moveTo(-154, baseY - 8);
    c.lineTo(154, baseY - 8);
    c.stroke();
    crown();
    c.lineWidth = LW;
    c.stroke();
    // pinch dent
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(-80, baseY - 146);
    c.quadraticCurveTo(0, baseY - 118, 80, baseY - 146);
    c.stroke();
    // brim: a wide, slightly drooping oval that sits in front of the crown
    const brim = () => {
      c.beginPath();
      c.moveTo(-246, baseY + 6);
      c.quadraticCurveTo(-250, baseY - 26, -186, baseY - 22);
      c.lineTo(186, baseY - 22);
      c.quadraticCurveTo(250, baseY - 26, 246, baseY + 6);
      c.quadraticCurveTo(240, baseY + 44, 170, baseY + 40);
      c.lineTo(-170, baseY + 40);
      c.quadraticCurveTo(-240, baseY + 44, -246, baseY + 6);
      c.closePath();
    };
    shape(c, brim, s.hatMain, s.hatShade, [-250, baseY - 26, 250, baseY + 44]);
  } else if (s.hat === 'cap') {
    const baseY = HT + 24;
    const dome = () => {
      c.beginPath();
      c.moveTo(-190, baseY);
      c.bezierCurveTo(-200, baseY - 150, -120, baseY - 200, 0, baseY - 200);
      c.bezierCurveTo(120, baseY - 200, 200, baseY - 150, 190, baseY);
      c.closePath();
    };
    shape(c, dome, s.hatMain, s.hatShade, [-200, baseY - 200, 200, baseY]);
    // the lip: a band curving across the brow with two ink lines, wider than the dome
    const lip = () => {
      c.beginPath();
      c.moveTo(-232, baseY + 12);
      c.quadraticCurveTo(-240, baseY - 38, -178, baseY - 42);
      c.quadraticCurveTo(0, baseY - 62, 178, baseY - 42);
      c.quadraticCurveTo(240, baseY - 38, 232, baseY + 12);
      c.quadraticCurveTo(0, baseY + 40, -232, baseY + 12);
      c.closePath();
    };
    shape(c, lip, s.hatAlt, s.hatShade, [-240, baseY - 62, 240, baseY + 40]);
    c.strokeStyle = INK;
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(-218, baseY - 14);
    c.quadraticCurveTo(0, baseY - 44, 218, baseY - 14);
    c.stroke();
  } else if (s.hat === 'cap2') {
    // cap2: a yellow front, a black back panel split by a seam, and a black brim that sweeps out to the left
    const baseY = HT + 22;
    const dome = () => {
      c.beginPath();
      c.moveTo(-186, baseY);
      c.bezierCurveTo(-196, baseY - 160, -110, baseY - 200, 10, baseY - 196);
      c.bezierCurveTo(130, baseY - 196, 196, baseY - 150, 186, baseY);
      c.closePath();
    };
    shape(c, dome, s.hatMain, s.hatShade, [-196, baseY - 200, 196, baseY]);
    c.save();
    dome();
    c.clip();
    c.fillStyle = s.hatAlt;
    c.beginPath();
    c.moveTo(70, baseY - 210);
    c.quadraticCurveTo(110, baseY - 100, 100, baseY + 10);
    c.lineTo(220, baseY + 10);
    c.lineTo(220, baseY - 210);
    c.closePath();
    c.fill();
    c.restore();
    c.strokeStyle = INK;
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(70, baseY - 205);
    c.quadraticCurveTo(110, baseY - 100, 100, baseY + 6);
    c.stroke();
    dome();
    c.lineWidth = LW;
    c.stroke();
    // button
    const bt = () => rr(c, -22, baseY - 232, 44, 36, 14);
    shape(c, bt, '#f4f4f4', null, [-22, baseY - 232, 22, baseY - 196], 9);
    // brim
    const brim = () => {
      c.beginPath();
      c.moveTo(-170, baseY - 8);
      c.quadraticCurveTo(-300, baseY - 40, -330, baseY + 20);
      c.quadraticCurveTo(-250, baseY + 10, -150, baseY + 26);
      c.closePath();
    };
    shape(c, brim, s.hatAlt, null, [-330, baseY - 40, -150, baseY + 26]);
  } else if (s.hat === 'captain') {
    // peaked cap: a wide flat crown with a hat band, a gold badge and a shiny black visor
    const baseY = HT + 20;
    const crown = () => {
      c.beginPath();
      c.moveTo(-168, baseY);
      c.lineTo(-206, baseY - 98);
      c.quadraticCurveTo(0, baseY - 190, 206, baseY - 98);
      c.lineTo(168, baseY);
      c.closePath();
    };
    shape(c, crown, s.hatMain, s.hatShade, [-206, baseY - 150, 206, baseY]);
    c.save();
    crown();
    c.clip();
    c.fillStyle = s.hatAlt;
    c.fillRect(-220, baseY - 48, 440, 40);
    c.restore();
    c.strokeStyle = INK;
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(-200, baseY - 48);
    c.lineTo(200, baseY - 48);
    c.stroke();
    crown();
    c.lineWidth = LW;
    c.stroke();
    // badge
    const badge = () => {
      c.beginPath();
      c.ellipse(0, baseY - 78, 34, 30, 0, 0, Math.PI * 2);
    };
    shape(c, badge, '#e6c54a', '#c9a52e', [-34, baseY - 108, 34, baseY - 48], 9);
    c.fillStyle = s.hatShade;
    c.beginPath();
    c.arc(0, baseY - 78, 10, 0, Math.PI * 2);
    c.fill();
    // visor
    const visor = () => {
      c.beginPath();
      c.moveTo(-176, baseY - 6);
      c.quadraticCurveTo(0, baseY + 80, 176, baseY - 6);
      c.quadraticCurveTo(0, baseY + 18, -176, baseY - 6);
      c.closePath();
    };
    shape(c, visor, '#1c1c20', '#000', [-176, baseY - 6, 176, baseY + 60]);
  } else if (s.hat === 'tophat') {
    const baseY = HT + 20;
    const body = () => {
      c.beginPath();
      c.moveTo(-124, baseY);
      c.lineTo(-118, baseY - 250);
      c.quadraticCurveTo(0, baseY - 270, 118, baseY - 250);
      c.lineTo(124, baseY);
      c.closePath();
    };
    shape(c, body, s.hatMain, s.hatShade, [-124, baseY - 270, 124, baseY]);
    c.save();
    body();
    c.clip();
    c.fillStyle = s.hatAlt;
    c.fillRect(-130, baseY - 80, 260, 56);
    c.restore();
    body();
    c.strokeStyle = INK;
    c.lineWidth = LW;
    c.stroke();
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(-124, baseY - 80);
    c.lineTo(124, baseY - 80);
    c.moveTo(-124, baseY - 24);
    c.lineTo(124, baseY - 24);
    c.stroke();
    const brim = () => {
      c.beginPath();
      c.ellipse(0, baseY + 6, 214, 36, 0, 0, Math.PI * 2);
    };
    // the brim is behind the crown's base line: draw it first by clipping out the crown area? keep it simple, in front
    shape(c, brim, s.hatMain, s.hatShade, [-214, baseY - 30, 214, baseY + 42]);
  } else if (s.hat === 'beanie') {
    const baseY = HT + 28;
    const dome = () => {
      c.beginPath();
      c.moveTo(-182, baseY);
      c.bezierCurveTo(-196, baseY - 170, -90, baseY - 196, 0, baseY - 196);
      c.bezierCurveTo(90, baseY - 196, 196, baseY - 170, 182, baseY);
      c.closePath();
    };
    shape(c, dome, s.hatMain, s.hatShade, [-196, baseY - 196, 196, baseY]);
    const pom = () => {
      c.beginPath();
      c.arc(0, baseY - 200, 38, 0, Math.PI * 2);
    };
    shape(c, pom, s.hatAlt, shade(s.hatAlt, -0.15), [-38, baseY - 238, 38, baseY - 162], 12);
    const cuff = () => rr(c, -192, baseY - 52, 384, 66, 24);
    shape(c, cuff, s.hatAlt, shade(s.hatAlt, -0.15), [-192, baseY - 52, 192, baseY + 14]);
    c.strokeStyle = INK;
    c.lineWidth = 7;
    for (let x = -150; x <= 150; x += 50) {
      c.beginPath();
      c.moveTo(x, baseY - 44);
      c.lineTo(x, baseY + 6);
      c.stroke();
    }
  } else if (s.hat === 'hardhat') {
    const baseY = HT + 20;
    const dome = () => {
      c.beginPath();
      c.moveTo(-186, baseY + 4);
      c.bezierCurveTo(-196, baseY - 190, 196, baseY - 190, 186, baseY + 4);
      c.closePath();
    };
    shape(c, dome, s.hatMain, s.hatShade, [-196, baseY - 170, 196, baseY + 4]);
    const ridge = () => rr(c, -30, baseY - 164, 60, 150, 20);
    shape(c, ridge, shade(s.hatMain, 0.18), s.hatShade, [-30, baseY - 164, 30, baseY - 14], 11);
    const lip = () => rr(c, -226, baseY - 12, 452, 40, 18);
    shape(c, lip, s.hatMain, s.hatShade, [-226, baseY - 12, 226, baseY + 28]);
  } else if (s.hat === 'bowler') {
    const baseY = HT + 20;
    const dome = () => {
      c.beginPath();
      c.moveTo(-162, baseY);
      c.bezierCurveTo(-176, baseY - 210, 176, baseY - 210, 162, baseY);
      c.closePath();
    };
    shape(c, dome, s.hatMain, s.hatShade, [-176, baseY - 170, 176, baseY]);
    c.save();
    dome();
    c.clip();
    c.fillStyle = s.hatAlt;
    c.fillRect(-180, baseY - 50, 360, 36);
    c.restore();
    dome();
    c.strokeStyle = INK;
    c.lineWidth = LW;
    c.stroke();
    const brim = () => {
      c.beginPath();
      c.moveTo(-232, baseY - 10);
      c.quadraticCurveTo(0, baseY + 50, 232, baseY - 10);
      c.quadraticCurveTo(250, baseY + 30, 190, baseY + 34);
      c.quadraticCurveTo(0, baseY + 60, -190, baseY + 34);
      c.quadraticCurveTo(-250, baseY + 30, -232, baseY - 10);
      c.closePath();
    };
    shape(c, brim, s.hatMain, s.hatShade, [-250, baseY - 10, 250, baseY + 60]);
  } else if (s.hat === 'crown') {
    const baseY = HT + 20;
    const body = () => {
      c.beginPath();
      c.moveTo(-150, baseY);
      c.lineTo(-160, baseY - 190);
      c.lineTo(-80, baseY - 112);
      c.lineTo(0, baseY - 226);
      c.lineTo(80, baseY - 112);
      c.lineTo(160, baseY - 190);
      c.lineTo(150, baseY);
      c.closePath();
    };
    shape(c, body, s.hatMain, s.hatShade, [-160, baseY - 226, 160, baseY]);
    const band = () => rr(c, -152, baseY - 62, 304, 62, 8);
    shape(c, band, s.hatAlt, shade(s.hatAlt, -0.2), [-152, baseY - 62, 152, baseY], 11);
    const gems = ['#e8445f', '#3a7bd5', '#e8445f'];
    gems.forEach((g, i) => {
      c.beginPath();
      c.arc((i - 1) * 84, baseY - 31, 15, 0, Math.PI * 2);
      c.fillStyle = g;
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = INK;
      c.stroke();
    });
    for (const [x, y] of [[-160, baseY - 190], [0, baseY - 226], [160, baseY - 190]]) {
      c.beginPath();
      c.arc(x, y, 15, 0, Math.PI * 2);
      c.fillStyle = s.hatAlt;
      c.fill();
      c.lineWidth = 7;
      c.strokeStyle = INK;
      c.stroke();
    }
  } else if (s.hat === 'helmet') {
    const baseY = HT + 24;
    const dome = () => {
      c.beginPath();
      c.moveTo(-196, baseY + 4);
      c.bezierCurveTo(-206, baseY - 210, 206, baseY - 210, 196, baseY + 4);
      c.closePath();
    };
    shape(c, dome, s.hatMain, s.hatShade, [-206, baseY - 180, 206, baseY + 4]);
    c.strokeStyle = INK;
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(0, baseY - 180);
    c.lineTo(0, baseY - 10);
    c.stroke();
    const rim = () => rr(c, -208, baseY - 16, 416, 36, 14);
    shape(c, rim, s.hatAlt, shade(s.hatAlt, -0.2), [-208, baseY - 16, 208, baseY + 20], 12);
    for (const x of [-130, -60, 60, 130]) {
      c.beginPath();
      c.arc(x, baseY + 2, 6, 0, Math.PI * 2);
      c.fillStyle = INK;
      c.fill();
    }
  }
}
