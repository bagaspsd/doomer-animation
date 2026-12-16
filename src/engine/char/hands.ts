// Hands for the traced characters (White Wojak, Gray NPC). ROUND 9, role 12.
//
// Two sources, one line style:
//  - 'relax' and 'palm' are the SHEET'S OWN hands: potrace-fitted from white_wojak_sheet.png (data/hands_traced.ts), so the resting
//    hand is exactly the client's art (small finger lines, thumb bump, 2-3 px ink at sheet scale = ~5 units).
//  - every other pose (open, spread, fist, point, thumbsup, grip, hold, cover, wave, salute, flat) is AUTHORED in that style from a tiny
//    skeleton (palm + 5 digit polylines): ink pass (thick round strokes) under a skin pass = one clean union outline of uniform weight
//    like the sheet's, then thin finger-separation lines. NOT traced (the sheets contain no such poses): the honest limit.
// Frame: char units (sheet px x 2.05), wrist centre = (0,0), fingers toward +y, thumb at +x for side = 1 (the character's right hand
// when hanging, as on the front turnaround); side = -1 mirrors. rot (radians) turns the hand about the wrist: 0 = fingers down.
// Everything is a pure function of (pose, opts); animate by passing t-derived numbers (waveRot / blend below).
import { TRACED_HANDS, TRACED_HANDS_NPC } from './data/hands_traced';

export type HandPose = 'relax' | 'palm' | 'open' | 'spread' | 'wave' | 'flat' | 'salute' | 'fist' | 'point' | 'thumbsup' | 'grip' | 'hold' | 'cover';
export const HAND_POSES: HandPose[] = ['relax', 'palm', 'open', 'spread', 'wave', 'flat', 'salute', 'fist', 'point', 'thumbsup', 'grip', 'hold', 'cover'];

export interface HandOpts {
  kind?: 'wojak' | 'npc'; // which sheet's hand: sets the traced set, default skin and the hand size (NPC hands are ~0.88 of Wojak's)
  side?: 1 | -1; // 1 = thumb on +x (character's right hand hanging at the sides, front view)
  skin?: string; // default Wojak white #ffffff; NPC grey #8c8c8c
  ink?: string; // default #111111
  lw?: number; // ink line weight in units (default 5 = the sheet's 2.4 px x 2.05)
  scale?: number; // 1 = the sheet's hand (about 97 units long)
  rot?: number; // radians about the wrist
  to?: HandPose; // blend target (authored poses only; relax/palm snap at k >= 0.5)
  k?: number; // 0..1 blend from `pose` toward `to`
  alpha?: number;
}
export const WOJAK_SKIN = '#ffffff';
export const NPC_SKIN = '#a8a8a8'; // sampled from gray_npc_sheet.png (the brief guessed #8c8c8c)
export const INK = '#111111';

type P = [number, number];
interface Digit { p: P[]; w: number }
interface Skel { palm: P[]; fingers: Digit[]; thumb: Digit; thumbFirst: boolean; lines: P[][]; creases: P[][]; sep: boolean }

const PALM: P[] = [[-19.5, -10], [19.5, -10], [22, 30], [20.5, 46], [-20, 46], [-22, 30]];
const WRIST_SHIFT = 21; // authored hands are drawn 21 units up so the wrist sits where the shared hand_* elements' wrist anchor is
const FW = 12.5; // finger width
const BASEX = [13.5, 4.8, -4, -12.7]; // index, middle, ring, pinky knuckle x
const LEN = [47, 51, 47, 39]; // finger lengths

/** open hand: fingers fanned by `fan` (radians between neighbours) and curled slightly by `curl` (0..1) */
function openSkel(fan: number, curl: number, thumbOut: number, palmFace: boolean): Skel {
  const fingers: Digit[] = BASEX.map((bx, i) => {
    const a = (i - 1.5) * -fan; // index (i=0) fans toward +x
    const L = LEN[i];
    const pts: P[] = [[bx, 46]];
    let ang = a, x = bx, y = 46;
    const seg = [0.42, 0.33, 0.25];
    for (let j = 0; j < 3; j++) {
      ang += curl * 0.1 * (a > 0 ? -1 : 1) * (j + 1); // the tips hook in a little
      x += Math.sin(ang) * L * seg[j]; y += Math.cos(ang) * L * seg[j] * (1 - curl * 0.12 * (j + 1));
      pts.push([x, y]);
    }
    return { p: pts, w: FW };
  });
  const to = thumbOut; // 0 hugging the palm .. 1 out
  const thumb: Digit = { p: [[22, 20], [27 + 5 * to, 33], [30 + 9 * to, 45], [31 + 12 * to, 58 - 6 * to]], w: 13 };
  return { palm: PALM, fingers, thumb, thumbFirst: true, lines: [], creases: palmFace ? [[[9, 14], [4, 26], [3, 38]]] : [], sep: true };
}
/** curled digits: tips tucked to y `ty` */
function fistSkel(ty: number, thumbWrap: boolean): Skel {
  const fingers: Digit[] = BASEX.map((bx, i) => {
    const t = ty - (i === 3 ? 3 : 0) + (i === 1 ? 2 : 0);
    return { p: [[bx, 50], [bx, 56], [bx - 0.5, (56 + t) / 2], [bx - 1, t]], w: FW + 0.5 };
  });
  const thumb: Digit = thumbWrap ? { p: [[23, 22], [28, 38], [22, 54], [8, t2(ty) - 4]], w: 12.5 } : { p: [[23, 22], [29, 38], [27, 52], [22, 62]], w: 13.5 };
  const lines: P[][] = [[[BASEX[0] + 1, 52], [BASEX[0] + 2, 62]], [[10, ty - 2], [0, ty + 0]], [[0, ty - 2], [-10, ty - 1]]];
  return { palm: PALM, fingers, thumb, thumbFirst: false, lines: thumbWrap ? lines.slice(0, 0) : [], creases: [], sep: true };
}
function t2(ty: number): number { return ty + 4; }
function pointSkel(): Skel {
  const s = fistSkel(66, false);
  s.fingers[0] = { p: [[15, 50], [16, 64], [16, 80], [16, 98]], w: FW - 0.5 };
  s.thumb = { p: [[23, 22], [29, 38], [27, 50], [21, 58]], w: 13.5 };
  return s;
}
function thumbsSkel(): Skel {
  const s = fistSkel(60, false);
  s.thumb = { p: [[21, 28], [25, 48], [25, 70], [22, 92]], w: 13 };
  s.thumbFirst = false;
  return s;
}
function gripSkel(): Skel {
  const s = fistSkel(72, true);
  s.thumb = { p: [[23, 22], [29, 38], [26, 54], [14, 66]], w: 13.5 };
  return s;
}
function holdSkel(): Skel {
  const s = fistSkel(76, false);
  s.fingers.forEach((f, i) => { f.p[3] = [f.p[3][0] - 3 - i * 0.5, f.p[3][1]]; });
  s.thumb = { p: [[23, 22], [30, 36], [30, 52], [24, 66]], w: 13.5 };
  return s;
}
const SK: Record<string, Skel> = {};
function skel(p: HandPose): Skel {
  if (!SK[p]) {
    SK[p] =
      p === 'open' ? openSkel(0.07, 0.0, 0.5, true) :
      p === 'spread' ? openSkel(0.2, 0.06, 1, true) :
      p === 'wave' ? openSkel(0.17, 0.08, 1, true) :
      p === 'cover' ? openSkel(0.26, 0.2, 1, true) :
      p === 'flat' ? openSkel(0.0, 0.0, 0.0, false) :
      p === 'salute' ? openSkel(0.0, 0.0, 0.0, false) :
      p === 'fist' ? fistSkel(66, true) :
      p === 'point' ? pointSkel() :
      p === 'thumbsup' ? thumbsSkel() :
      p === 'grip' ? gripSkel() :
      p === 'hold' ? holdSkel() :
      openSkel(0.07, 0, 0.5, true);
  }
  return SK[p];
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
function lerpDigit(a: Digit, b: Digit, k: number): Digit {
  return { p: a.p.map((q, i) => [lerp(q[0], b.p[i][0], k), lerp(q[1], b.p[i][1], k)] as P), w: lerp(a.w, b.w, k) };
}
function blend(a: Skel, b: Skel, k: number): Skel {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const near = k < 0.5 ? a : b;
  return {
    palm: a.palm,
    fingers: a.fingers.map((f, i) => lerpDigit(f, b.fingers[i], k)),
    thumb: lerpDigit(a.thumb, b.thumb, k),
    thumbFirst: near.thumbFirst, lines: near.lines, creases: near.creases, sep: true,
  };
}

function poly(c: CanvasRenderingContext2D, pts: P[]): void {
  // smooth through points with quadratic mid-point curves (lumpy hand-drawn-ish but clean)
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const l = pts[pts.length - 1];
  c.lineTo(l[0], l[1]);
}
function stroke(c: CanvasRenderingContext2D, pts: P[], w: number, col: string): void {
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round';
  poly(c, pts); c.stroke();
}
function strokeDigit(c: CanvasRenderingContext2D, d: Digit, extra: number, col: string): void {
  stroke(c, d.p, d.w + extra, col);
}
function group(c: CanvasRenderingContext2D, ds: Digit[], palm: P[] | null, lw: number, skin: string, ink: string): void {
  for (const d of ds) strokeDigit(c, d, 2 * lw, ink);
  const pp = (): void => { c.beginPath(); palm!.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); };
  if (palm) { pp(); c.strokeStyle = ink; c.lineWidth = 2 * lw; c.lineJoin = 'round'; c.stroke(); }
  for (const d of ds) strokeDigit(c, d, 0, skin);
  if (palm) { pp(); c.fillStyle = skin; c.fill(); }
}

function drawSkel(c: CanvasRenderingContext2D, s: Skel, lw: number, skin: string, ink: string): void {
  const rest: Digit[] = s.fingers;
  if (s.thumbFirst) group(c, [s.thumb], null, lw, skin, ink);
  group(c, rest, s.palm, lw, skin, ink);
  if (!s.thumbFirst) group(c, [s.thumb], null, lw, skin, ink);
  // separation lines between neighbouring fingers (only where the fingers actually touch)
  const sepW = lw * 0.8;
  for (let i = 0; i < 3; i++) {
    const a = rest[i].p, b = rest[i + 1].p;
    const ptsL: P[] = [];
    for (let j = 1; j < 4; j++) {
      const d = Math.hypot(a[j][0] - b[j][0], a[j][1] - b[j][1]);
      if (d > FW * 1.18) break;
      ptsL.push([(a[j][0] + b[j][0]) / 2, (a[j][1] + b[j][1]) / 2]);
    }
    if (ptsL.length >= 2) {
      // stop a little short of the tips so the outline closes round them
      const e = ptsL[ptsL.length - 1], f = ptsL[ptsL.length - 2];
      const dd = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1;
      ptsL[ptsL.length - 1] = [e[0] - ((e[0] - f[0]) / dd) * 5, e[1] - ((e[1] - f[1]) / dd) * 5];
      stroke(c, [[ptsL[0][0], ptsL[0][1] - 5], ...ptsL], sepW, ink);
    }
  }
  for (const l of s.lines) stroke(c, l, sepW, ink);
  for (const l of s.creases) stroke(c, l, lw * 0.6, ink);
}

export interface HandAnchors { wrist: P; palm: P; index: P; thumb: P; grip: P }
/** anchor points in the hand frame (before side mirror / rot / scale): palm centre, index tip, thumb tip, and the grip centre */
export function handAnchors(pose: HandPose): HandAnchors {
  if (pose === 'relax' || pose === 'palm') {
    const t = TRACED_HANDS.front_R;
    return { wrist: [0, 0], palm: [0, 34], index: [12, t.tipY - 6], thumb: [28, 54], grip: [0, 40] };
  }
  const s = skel(pose);
  const idx = s.fingers[0].p[3], th = s.thumb.p[3];
  return { wrist: [0, 0], palm: [0, 28], index: [idx[0], idx[1]], thumb: [th[0], th[1]], grip: [4, 52] };
}

function drawTraced(c: CanvasRenderingContext2D, set: typeof TRACED_HANDS, key: string, tipLen: number, lw: number, skin: string, ink: string): void {
  const t = set[key];
  c.save();
  c.translate(-t.wrist[0], -(t.tipY - tipLen)); // wrist (y = 0) = the contract's wrist anchor: the sheet hand starts ~20 units above it
  c.beginPath(); c.rect(-300, t.tipY - tipLen, 600, 600); c.clip();
  c.fillStyle = skin; c.fill(new Path2D(t.skin));
  c.fillStyle = ink; c.fill(new Path2D(t.ink));
  if (Math.abs(lw - 5) > 0.3) { // line-weight compensation for far shots: thicken the traced ink by stroking it
    c.strokeStyle = ink; c.lineWidth = Math.max(0, lw - 5); c.lineJoin = 'round'; c.stroke(new Path2D(t.ink));
  }
  c.restore();
}

/** Draw a hand with its wrist centre at (x, y). */
export function drawHand(c: CanvasRenderingContext2D, pose: HandPose, x: number, y: number, o: HandOpts = {}): void {
  const npc = o.kind === 'npc';
  const side = o.side ?? 1, skin = o.skin ?? (npc ? NPC_SKIN : WOJAK_SKIN), ink = o.ink ?? (npc ? '#000000' : INK), lw = o.lw ?? 5, sc = (o.scale ?? 1) * (npc && !(pose === 'relax' || pose === 'palm') ? 0.88 : 1);
  let k = o.k ?? 0, p0 = pose, p1: HandPose = o.to ?? pose;
  const traced = (p: HandPose) => p === 'relax' || p === 'palm';
  if (traced(p0) || traced(p1)) { // traced hands do not morph: snap
    if (k >= 0.5) p0 = p1;
    p1 = p0; k = 0;
  }
  c.save();
  if (o.alpha !== undefined) c.globalAlpha *= o.alpha;
  c.translate(x, y);
  c.rotate(o.rot ?? 0);
  c.scale(sc * side, sc); // side = -1 mirrors about the forearm axis (thumb to -x)
  const lwu = lw / sc; // keep the ink weight independent of the hand scale
  if (p0 === 'relax' || p0 === 'palm') {
    // pick the sheet hand whose thumb is on the requested side (side = +1 -> thumb on +x). The mirror above flips again, so undo it.
    if (side === -1) c.scale(-1, 1);
    const want = side as 1 | -1;
    const key = p0 === 'relax' ? (want === 1 ? 'front_R' : 'front_L') : want === 1 ? 'back_L' : 'back_R';
    drawTraced(c, npc ? TRACED_HANDS_NPC : TRACED_HANDS, key, npc ? 68 : 76, lwu, skin, ink);
  } else {
    c.translate(0, -WRIST_SHIFT);
    c.beginPath(); c.rect(-300, WRIST_SHIFT, 600, 600); c.clip(); // the arm carries on above the wrist: no outline there
    const s = blend(skel(p0), skel(p1), k);
    drawSkel(c, s, lwu, skin, ink);
  }
  c.restore();
}

/** a waving forearm angle (radians about the wrist) as a pure function of t; amp ~0.35, hz ~ 2 */
export function waveRot(t: number, amp = 0.35, hz = 2): number { return Math.sin(t * hz * Math.PI * 2) * amp; }
/** hand pose name for a StumblePose.arms-style preset */
export function poseForArms(arms: string | undefined): HandPose {
  switch (arms) {
    case 'point': return 'point';
    case 'fist': case 'rage': case 'cheer': return 'fist';
    case 'wave': return 'wave';
    case 'wheel': return 'grip';
    case 'headgrab': case 'cover': return 'cover';
    case 'thumbsup': return 'thumbsup';
    case 'salute': return 'salute';
    case 'hips': return 'fist';
    case 'up': return 'open';
    default: return 'relax';
  }
}

export * from './props'; // held props live in props.ts (circular import is fine: used at call time only)
