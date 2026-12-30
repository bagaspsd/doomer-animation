// White Wojak + Gray NPC drawn FROM SCRATCH in Canvas 2D: no traced/pasted parts. The reference sheets (./references/characters) are a visual guide only.
// One unified silhouette per limb (round-stamped capsule: ink ring + fill, so joints can never gap), solid #111 outlines, garments are the limb/torso fill itself
// (sleeves = the arm, trousers = the leg, stripes are clipped inside the shape), heads/hats/hands are hand-authored Bezier art.
// Canvas contract (same as the old drawers): 1024 px canvas, ctx origin = feet centre at (512, 1000), 900-unit figure, y negative = up.
import type { Kind, Vec } from './char_types';
import { FIGURE_UNITS } from './body';

export const INK = '#111';
export const PAD = 4.4; // outline thickness (units)
type V = [number, number];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// ------------------------------------------------------------------------------------------------ proportions (measured from the sheets, 900-unit figure, y negative up, feet soles at y=0)
// Wojak sheet (900u): head -900..-650 (chin), neck hidden behind chin, shoulders slope from the jaw (trapezius), shoulder joint y~-590, arms hang to hands at -261,
// belly button -398, shorts band -383..-352, shorts hem -230, legs 230u (thin, straight), bare feet splayed outward.
// NPC sheet (scaled to the same 900u): stubbier - head 325u (36%), chin -575, shoulders ~.44H wide, shorts -312..-185, legs only ~185u.
export interface Prof {
  shY: number; shX: number; hipY: number; hipX: number; kneeY: number; ankleY: number; l1: number; l2: number; neckY: number; headS: number; headW: number; skin: string; skinSh: string;
  armR: [number, number, number]; legR: number[]; chest: number; belly: number;
  neckW: number;                 // neck half width (at the base, where it meets the trapezius)
  torso: [number, number][];     // right-side profile [y, halfWidth] from inside-the-head (neck top) down to inside-the-shorts; mirrored for the left side
  waistY: number; hemY: number;  // shorts waistband top / shorts hem (standing)
  bandH: number; shortsW: number; sleeveR: number; sleeveOut: number; trR: [number, number, number];
  armA: [number, number]; shirtHem: number; footS: number; collarY: number; nipple: [number, number]; navelY: number; shorts: string;
  neckG: number;                 // half width of the bare neck inside a garment collar (0 = keep the torso's own neck)
}
export const PROF: Record<Kind, Prof> = {
  wojak: {
    shY: -566, shX: 117, hipY: -330, hipX: 60, kneeY: -165, ankleY: -50, l1: 138, l2: 98, neckY: -632, headS: 1.06, headW: 96, skin: '#ffffff', skinSh: '#ececec',
    armR: [26, 23, 20], legR: [37, 34.5, 31, 29, 31.5, 29.5, 26, 22.5], chest: 100, belly: 108, neckW: 58,
    torso: [[-716, 50], [-690, 54], [-664, 58], [-646, 66], [-634, 78], [-626, 90], [-619, 102], [-612, 114.5], [-604, 129], [-596, 134], [-588, 139], [-580, 142], [-570, 143], [-558, 141], [-545, 135], [-530, 122], [-505, 104], [-460, 101], [-420, 107], [-385, 108], [-345, 107]],
    waistY: -383, hemY: -230, bandH: 32, shortsW: 107, sleeveR: 39, sleeveOut: 8, trR: [43, 37, 32], armA: [0.075, -0.03], shirtHem: -318, footS: 1.08, collarY: -614, nipple: [66, -517], navelY: -398, shorts: '#dcdcdc', neckG: 56,
  },
  npc: {
    shY: -497, shX: 141, hipY: -255, hipX: 75, kneeY: -120, ankleY: -46, l1: 124, l2: 94, neckY: -575, headS: 1.2, headW: 104, skin: '#a8a8a8', skinSh: '#8e8e8e',
    armR: [27, 24, 21.5], legR: [40, 37, 33.5, 31.5, 34, 32, 29, 25.5], chest: 130, belly: 138, neckW: 84,
    torso: [[-646, 62], [-620, 72], [-600, 82], [-584, 94], [-572, 106], [-558, 112], [-545, 121], [-532, 131], [-518, 143], [-500, 154], [-478, 148], [-455, 140], [-420, 134], [-383, 134], [-349, 132], [-322, 128], [-306, 122]],
    waistY: -312, hemY: -176, bandH: 35, shortsW: 137, sleeveR: 50, sleeveOut: 6, trR: [47, 42, 36], armA: [0.14, -0.04], shirtHem: -250, footS: 0.98, collarY: -533, nipple: [80, -441], navelY: -329, shorts: '#e2e2e2', neckG: 0,
  },
};

// ------------------------------------------------------------------------------------------------ outfits (data)
interface Outfit {
  torso?: string; stripe?: string; sleeve?: string; sleeveStripe?: string; bands?: { t: number; w: number; color: string }[]; trousers?: string; shoe?: string; hemY?: number; hem?: 'jacket' | 'shirt' | 'tails' | 'long' | 'robe';
  hat?: string; hatColors?: Record<string, string>;
  detail?: string; palette?: Record<string, string>; pin?: string; epaulette?: string; under?: string; grime?: boolean;
  ext?: string;   // key into EXT_RIGS (extension hooks, e.g. src/engine/char/ww1_ext.ts)
  glove?: string; // hand colour override (white gloves, leather gauntlets)
  build?: number; // torso width factor (thin build < 1)
}
export const OUTFITS: Record<string, Outfit> = {
  bare: {},
  captain: { torso: '#1e2c63', sleeve: '#1e2c63', bands: [{ t: 0.62, w: 7, color: '#d9b23c' }, { t: 0.75, w: 7, color: '#d9b23c' }, { t: 0.88, w: 7, color: '#d9b23c' }], trousers: '#1b2756', shoe: '#16161b', hem: 'jacket', hemY: -372, hat: 'captain', detail: 'captain' },
  // jersey/peacoat colours live in palette (stripes are drawn by details()/jerseyArm() as curved bands, NOT by the generic straight-bar path)
  lookout: { torso: '#6f8156', sleeve: '#6f8156', trousers: '#232a45', shoe: '#2a1d14', hem: 'shirt', hat: 'watch', hatColors: { wool: '#3d5a3e' }, detail: 'jersey', palette: { stripe: '#ebe5cf', scarf: '#d9b23c' } },
  sailor: { torso: '#1f2f64', sleeve: '#1f2f64', trousers: '#232a45', shoe: '#2a1d14', hem: 'shirt', hat: 'watch', hatColors: { wool: '#27355e' }, detail: 'jersey', palette: { stripe: '#f2efe6', scarf: '#c8321f' } },
  // cold-weather variant: double-breasted peacoat, popped collar, neckerchief tucked at the throat, same watch cap
  lookout_coat: { torso: '#26324f', sleeve: '#26324f', trousers: '#232a45', shoe: '#2a1d14', hem: 'jacket', hemY: -384, hat: 'watch', hatColors: { wool: '#3d5a3e' }, detail: 'peacoat', palette: { scarf: '#d9b23c', button: '#14161d', collar: '#1d2740' } },
  owner: { torso: '#1a1a20', sleeve: '#1a1a20', trousers: '#5d606b', shoe: '#14141a', hem: 'tails', hat: 'top', detail: 'tailcoat', under: '#e6dcc2' },
  stoker: { torso: '#b4ad9c', sleeve: '#b4ad9c', trousers: '#3f5f8f', shoe: '#1a1410', hem: 'shirt', hat: 'flat', hatColors: { cap: '#5e5246' }, detail: 'overalls', grime: true },
};
export const NPC34 = { armK: [14, 31, 27, 22, 19] as number[], weld: 44, hipK: 0.9, shTop: 0.58, shSpan: 90, armKn: 0.92, armKf: 0.85, headDx: -6, footX: 1, footY: 1, footQ: 0.78, shift: 6, capX: 14, capY: 4, tw: 0.91 };
const outfitOf = (id?: string): Outfit => OUTFITS[id ?? 'bare'] ?? OUTFITS.bare;

// ------------------------------------------------------------------------------------------------ extension hooks (additive; used by src/engine/char/ww1_ext.ts, nothing else changes when EXT_RIGS is empty)
export interface ExtRig {
  /** garment detail inside the torso clip (replaces the built-in `details` for this outfit) */
  detail?: (c: CanvasRenderingContext2D, x: { P: Prof; O: Outfit; tw: number; shift: number; hemY: number; view: number }) => void;
  /** hat in the head frame (same frame as drawHat) */
  hat?: (c: CanvasRenderingContext2D, x: { O: Outfit; st: HeadSt; kind: Kind; lift: number; rot: number }) => void;
  /** face furniture after the head (moustache, goggles ...), head frame, before the hat */
  face?: (c: CanvasRenderingContext2D, x: { st: HeadSt; kind: Kind; hv: number; O: Outfit }) => void;
  /** drawn after the torso and before the arms (steering wheel) in the upper-body frame */
  preArms?: (c: CanvasRenderingContext2D, x: { P: Prof; O: Outfit; view: number; pose: any }) => void;
  /** drawn right after each hand+forearm (watch, gauntlet cuff, pistol); origin = wrist, rotated so the hand points along +y */
  hand?: (c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; gest: string; O: Outfit; pose: any; kind: Kind; ang: number }) => void;
  /** neckwear drawn after the head in the upper-body frame (collars, hood rings), like captainCollar */
  neckwear?: (c: CanvasRenderingContext2D, x: { P: Prof; O: Outfit; tw: number; shift: number; view: number; st: HeadSt; pose: any }) => void;
  /** drawn over a clothed arm (upper-body frame) right before its hand: puffy / wide sleeves. sh/el/wr = shoulder, elbow, wrist joints */
  arm?: (c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; sh: V; el: V; wr: V; O: Outfit; pose: any; kind: Kind }) => void;
}
export const EXT_RIGS: Record<string, ExtRig> = {};
/** the pose being drawn (hooks read pose.ww1 ...) and values the hooks report back (canvas px of anchors, 1024 frame, y down) */
export const EXT_STATE: { pose: any; base: DOMMatrix | null; out: Record<string, [number, number]> } = { pose: null, base: null, out: {} };
const extOf = (O: Outfit): ExtRig | undefined => (O.ext ? EXT_RIGS[O.ext] : undefined);
/** canvas px (1024 frame, y down) of the current transform's origin + (x, y) */
export function extCanvasPt(c: CanvasRenderingContext2D, x = 0, y = 0): [number, number] {
  const m = c.getTransform(), b = EXT_STATE.base ?? new DOMMatrix();
  const p = b.inverse().transformPoint(m.transformPoint(new DOMPoint(x, y)));
  return [p.x + 512, p.y + 1000];
}

// ------------------------------------------------------------------------------------------------ primitives
/** dense samples along a Catmull-Rom-ish polyline */
export function samples(pts: V[], n = 26): V[] {
  const out: V[] = [];
  const P = (i: number) => pts[clamp(i, 0, pts.length - 1)];
  const segs = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * segs, s = Math.min(Math.floor(u), segs - 1), t = u - s;
    const p0 = P(s - 1), p1 = P(s), p2 = P(s + 1), p3 = P(s + 2);
    const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
    out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
  }
  return out;
}
/** radius along a limb: either a knot list (piecewise-linear over t 0..1) or a function of t */
type RFn = number[] | ((t: number) => number);
const rOf = (radii: RFn) => (t: number) => { if (typeof radii === 'function') return radii(t); const u = clamp(t, 0, 1) * (radii.length - 1), i = Math.min(Math.floor(u), radii.length - 2); return lerp(radii[i], radii[i + 1], u - i); };
const arcLen = (pts: V[]) => pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
interface LimbOpts { colorAt?: (t: number) => string; pad?: number; ink?: string; from?: number; to?: number; layers?: 'both' | 'ink' | 'fill' | 'none'; n?: number; rScale?: number; inkClip?: { out: Path2D; n: number } }
/** a limb as ONE shape: ink circles then fill circles along the spine (radius tapers, arc-length sampled) => seamless joints, uniform outline.
 *  from/to = sample range (0..1), layers = which pass to draw (so several limbs can be WELDED: all inks first, fills after),
 *  inkClip = the first n ink stamps are clipped to OUTSIDE a path (no ring across a welded shoulder). Returns the fill silhouette. */
export function limb(c: CanvasRenderingContext2D, pts: V[], radii: RFn, fill: string, o: LimbOpts = {}): Path2D {
  const sp = samples(pts, Math.max(o.n ?? 34, Math.ceil(arcLen(pts) / 2.2))), pad = o.pad ?? PAD, rf = rOf(radii), k = o.rScale ?? 1, N = sp.length - 1;
  const rAt = (i: number) => rf(i / N) * k;
  const i0 = Math.max(0, Math.round((o.from ?? 0) * N)), i1 = Math.min(N, Math.round((o.to ?? 1) * N)), L = o.layers ?? 'both';
  const circ = (a: number, b: number, extra = 0) => { const q = new Path2D(); for (let i = a; i <= b; i++) { const r = rAt(i) + extra; q.moveTo(sp[i][0] + r, sp[i][1]); q.arc(sp[i][0], sp[i][1], r, 0, Math.PI * 2); } return q; };
  if (L === 'both' || L === 'ink') {
    c.fillStyle = o.ink ?? INK;
    const n0 = o.inkClip ? Math.min(o.inkClip.n, i1 + 1) : 0;
    if (n0 > i0) { c.save(); const cp = new Path2D(); cp.rect(-2000, -2000, 4000, 4000); cp.addPath(o.inkClip!.out); c.clip(cp, 'evenodd'); c.fill(circ(i0, n0 - 1, pad)); c.restore(); }
    c.fill(circ(Math.max(n0, i0), i1, pad));
  }
  if (L === 'both' || L === 'fill') {
    c.fillStyle = fill; c.fill(circ(i0, i1)); // one fill path = no antialias rope along the edge
    if (o.colorAt) { const cols: string[] = []; for (let i = i0; i <= i1; i++) cols.push(o.colorAt(i / N)); let a = 0; for (let j = 1; j <= cols.length; j++) if (j === cols.length || cols[j] !== cols[a]) { if (cols[a] !== fill) { c.fillStyle = cols[a]; c.fill(circ(Math.max(i0, i0 + a - 1), Math.min(i1, i0 + j))); } a = j; } }
  }
  return circ(i0, i1);
}
/** garment bands/stripes: true perpendicular bands (not circle stamps), clipped to the limb silhouette. a/b = arc-length from the limb start */
function bandsOn(c: CanvasRenderingContext2D, shape: Path2D, pts: V[], bands: { a: number; b: number; color: string }[]) {
  const sp = samples(pts, 80), cum = [0]; for (let i = 1; i < sp.length; i++) cum.push(cum[i - 1] + Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]));
  const at = (l: number): { p: V; n: V } => { let i = 1; while (i < cum.length - 1 && cum[i] < l) i++; const k = clamp((l - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), 0, 1), p: V = [lerp(sp[i - 1][0], sp[i][0], k), lerp(sp[i - 1][1], sp[i][1], k)], tx = sp[i][0] - sp[i - 1][0], ty = sp[i][1] - sp[i - 1][1], tl = Math.hypot(tx, ty) || 1; return { p, n: [-ty / tl, tx / tl] }; };
  c.save(); c.clip(shape);
  for (const bd of bands) { const A = at(bd.a), B = at(bd.b); c.beginPath(); c.moveTo(A.p[0] + A.n[0] * 60, A.p[1] + A.n[1] * 60); c.lineTo(B.p[0] + B.n[0] * 60, B.p[1] + B.n[1] * 60); c.lineTo(B.p[0] - B.n[0] * 60, B.p[1] - B.n[1] * 60); c.lineTo(A.p[0] - A.n[0] * 60, A.p[1] - A.n[1] * 60); c.closePath(); c.fillStyle = bd.color; c.fill(); }
  c.restore();
}
/** filled shape with a crisp outline: ink drawn first, fill on top => visible weight = vis (default PAD, i.e. the same as limb()); explicit lw is kept as the visible weight */
export function blob(c: CanvasRenderingContext2D, path: Path2D, fill: string, lw = PAD * 2) {
  const vis = lw === PAD * 2 ? PAD : lw;
  c.lineWidth = vis * 2; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke(path); c.fillStyle = fill; c.fill(path);
}
export const ptsPath = (pts: V[], close = true) => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (close) p.closePath(); return p; };
export function stroke(c: CanvasRenderingContext2D, d: Path2D | string, lw = 3, col = INK, cap: CanvasLineCap = 'round') { c.lineWidth = lw; c.strokeStyle = col; c.lineCap = cap; c.lineJoin = 'round'; c.stroke(typeof d === 'string' ? new Path2D(d) : d); }

// ---- union drawing: several parts share ONE outline (all ink first, then all fills) so overlapping parts never leave a seam line between them
type Stamp = [number, number, number];
interface UPart { stamps?: Stamp[]; path?: Path2D; fill: string; fillAt?: (i: number, n: number) => string }
function drawParts(c: CanvasRenderingContext2D, parts: UPart[], pad = PAD) {
  c.fillStyle = INK; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineCap = 'round';
  for (const p of parts) {
    if (p.stamps) { const q = new Path2D(); for (const [x, y, r] of p.stamps) { q.moveTo(x + r + pad, y); q.arc(x, y, r + pad, 0, Math.PI * 2); } c.fill(q); }
    if (p.path) { c.lineWidth = pad * 2; c.stroke(p.path); }
  }
  for (const p of parts) {
    c.fillStyle = p.fill;
    if (p.stamps) { const q = new Path2D(); for (const [x, y, r] of p.stamps) { q.moveTo(x + r, y); q.arc(x, y, r, 0, Math.PI * 2); } c.fill(q); }
    if (p.path) { c.fillStyle = p.fill; c.fill(p.path); }
  }
}
/** closed (or open) Catmull-Rom spline through pts as a Path2D */
export function smoothPath(pts: V[], closed = true, tension = 1): Path2D {
  const p = new Path2D(), n = pts.length, P = (i: number) => (closed ? pts[((i % n) + n) % n] : pts[clamp(i, 0, n - 1)]);
  p.moveTo(pts[0][0], pts[0][1]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), k = tension / 6;
    p.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k, p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k, p2[0], p2[1]);
  }
  if (closed) p.closePath();
  return p;
}
/** a filled shape with the SAME visible outline weight as limb() (ink only outside the edge) */
function shape(c: CanvasRenderingContext2D, path: Path2D, fill: string, pad = PAD) { drawParts(c, [{ path, fill }], pad); }

// ------------------------------------------------------------------------------------------------ IK
function ik(root: V, target: V, l1: number, l2: number, side: number, stretch: number): { el: V; end: V } {
  let dx = target[0] - root[0], dy = target[1] - root[1], d = Math.hypot(dx, dy) || 1e-3;
  const maxD = (l1 + l2) * (1 + stretch * 0.4);
  if (d > maxD) { dx *= maxD / d; dy *= maxD / d; d = maxD; }
  const s = d > l1 + l2 ? d / (l1 + l2) : 1;
  const L1 = l1 * s, L2 = l2 * s;
  const dd = clamp(d, Math.abs(L1 - L2) + 1, (L1 + L2) * 0.9995);
  const a = Math.atan2(dy, dx), cosA = clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1), A = Math.acos(cosA) * side;
  const el: V = [root[0] + Math.cos(a + A) * L1, root[1] + Math.sin(a + A) * L1];
  const end: V = [root[0] + dx, root[1] + dy];
  return { el, end };
}
/** two-bone IK with the NATURAL elbow: of the two mirror solutions pick the one whose elbow points down and away from the body
 *  (never bent backwards / up over the head). dir = +1 normal, -1 deliberately flipped (pointing elbows inward/up). */
function ikArm(root: V, target: V, l1: number, l2: number, outSide: number, stretch: number, dir = 1): { el: V; end: V } {
  const A = ik(root, target, l1, l2, 1, stretch), B = ik(root, target, l1, l2, -1, stretch);
  const mid: V = [(root[0] + A.end[0]) / 2, (root[1] + A.end[1]) / 2];
  const sc = (e: V) => (e[0] - mid[0]) * outSide * 0.8 + (e[1] - mid[1]) * 0.6;
  return (sc(A.el) >= sc(B.el)) === (dir >= 0) ? A : B;
}
const fromDown = (a: number, len: number): V => [Math.sin(a) * len, Math.cos(a) * len];

// ------------------------------------------------------------------------------------------------ hands
// Hand-drawn hands, ONE unified silhouette per hand: every finger/thumb/palm is a round-stamped capsule; all the ink rings are stamped first, then all the fills,
// so the outline is a single outer contour (no overlapping seams). Interior finger divisions / knuckle arcs are thin strokes on top.
// Local frame: wrist at (0,0), fingers along +y (the forearm direction), thumb toward -x (mirrored for side<0 so the thumb is always on the body-inner side in front view).
export type Gest = 'relax' | 'rim' | 'grip' | 'point' | 'thumb' | 'open' | 'fist' | 'hip' | 'face' | 'cup';
/** gestures whose hands belong IN FRONT of the head (the director may also read this to set handsFront) */
export const GEST_FRONT: readonly Gest[] = ['face'];
/** gw = gesture weights (sum ~1): the hand silhouette / finger capsules are a weighted morph of those gestures (used by the Run cast so hand shapes never swap in one frame; absent = the plain gesture g) */
export interface HandOpt { view?: 0 | 1 | 2; wr?: number; cuff?: boolean; npc?: boolean; pass?: 'ink' | 'fill'; gw?: Partial<Record<Gest, number>> }
type Part = [V[], number[], ('free' | number)?]; // 3rd: 'free' = ink not clipped at the wrist line; a number t = overlay part (thumb in front of fingers) whose inner contour starts at t along its length
interface HandShape { parts: Part[]; lines: string[]; sil?: V[][]; fade?: { lines: string[]; a: number }[] }
const fin = (x: number, y0: number, len: number, r: number, bend = 0, bx = 0): Part => [[[x, y0], [x + bx, (y0 + len) / 2], [x + bend, len]], [r, r, r * 0.92]];
const ray = (x: number, y0: number, a: number, len: number, r: number, bend = 0): Part => {
  const d = (k: number, b = 0): V => [x + Math.sin(a + b) * len * k, y0 + Math.cos(a + b) * len * k];
  return [[[x, y0], d(0.55, bend * 0.4), d(1, bend)], [r, r, r * 0.92]];
};
const arcAt = (x: number, y: number, w = 4.5, d = 3) => `M${x - w} ${y} Q${x} ${y - d} ${x + w} ${y}`;
const HOFF = 10;
export const HOFF_NPC = 9;
/** where the hand attaches to the wrist joint (units, +y = along the forearm toward the fingers): the sheet's wrist sits this far HIGHER than the rig's wrist joint, so body/arm roles can lengthen the forearm by it instead (do not edit PROF from the hand role) */
export const HAND_ATTACH = { wojak: 10, npc: 9 } as const;
const shl = (ds: string[]) => ds.map((d) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_m, x, y) => `${x} ${+y - HOFF}`)); // the sheet's wrist sits ~12u higher than our rig's wrist joint
function handShape(g: Gest, view: number, W: number, npc = false): HandShape {
  const palm = (len: number, w = 21.5): Part => [[[0, -8], [0, len * 0.45], [0, len]], [W, (W + w) / 2, w]];
  const P: Part[] = [], L: string[] = [];
  const back = view === 2, three = view === 1;
  const div = (xs: number[], ln: number[], y0 = 28, tip = 3.5) => { for (let i = 0; i < xs.length - 1; i++) L.push(`M${(xs[i] + xs[i + 1]) / 2} ${Math.min(ln[i], ln[i + 1]) + tip} L${(xs[i] + xs[i + 1]) / 2} ${y0}`); };
  const knuck = (xs: number[], y = 29) => xs.forEach((x) => L.push(arcAt(x, y, 4, 3)));
  if (g === 'relax') {
    // ONE authored contour (measured from the sheet's relaxed hand): slim wrist, palm swelling out, a thumb lobe on the inner side hooking back into a groove, four tapering fingers fanned a little outward
    // wrist half-width follows the arm (W); the hand flares below it (outer side barely, thumb side into the thumb lobe)
    const w = W - 2.5;
    const sil: V[] = [[-w, -10], [-w, 2], [-w - 2.5, 10], [-28, 17], [-33, 28], [-34, 39], [-31, 52], [-24, 55], [-18, 48], [-14, 38], [-11, 33], [-12, 45], [-14, 57], [-16, 68], [-18, 79], [-17, 85], [-14.5, 88.5], [-11.5, 88.8], [-9, 86.5], [-7, 84.5], [-5, 85.5], [-2, 86.5], [0.5, 84.8], [2.5, 81.5], [4.5, 81.5], [6.5, 80.5], [8.5, 77], [10, 74.5], [12.5, 75.5], [15, 72.5], [17.5, 68], [19.5, 62], [21.5, 52], [22.5, 40], [22.5, 26], [w + 2, 14], [w + 0.3, 4], [w, -8], [w, -10]];
    const fl = (x: number, y: number): V => { const t = clamp((y - 8) / 30, 0, 1), sm = t * t * (3 - 2 * t), kx = lerp(1, 0.9, sm), ox = npc && x > 0 ? lerp(1, 1.1, sm) : 1; return [x * kx * ox, y > 20 ? 20 + (y - 20) * (npc ? 0.84 : 0.95) : y]; };
    const k = three ? 0.97 : 1;
    P.length = 0; L.length = 0;
    if (npc) { // the gray sheet's own hand: wider outer edge, stubbier fingers, deeper thumb groove (measured from the NPC sheet, not the Wojak hand)
      const HN = HOFF_NPC, sh1 = (pts: V[]) => pts.map(([x, y]) => [x, y - HN] as V), shl2 = (l: V[][]) => l.map((a) => `M${a[0][0]} ${a[0][1] - HN} Q${a[1][0]} ${a[1][1] - HN} ${a[2][0]} ${a[2][1] - HN}`);
      if (back) {
        const bs: V[] = [[-w - 1, -10], [-w, 0], [-25, 2], [-31.6, 7.9], [-34.2, 21], [-31.6, 34.2], [-27.6, 44.7], [-27.4, 57.9], [-23.7, 71], [-19, 76.5], [-15.8, 77.6], [-9, 79], [-2.6, 78.9], [4, 76.5], [10.5, 72.3], [17.9, 59.2], [21.6, 39.4], [21.6, 13.1], [w, 0], [w, -10]];
        const bl: V[][] = [[[14.5, 42.1], [-5.3, 38.1], [-26.3, 43.4]], [[7.1, 42.9], [5.8, 57.9], [2.6, 75]], [[-5.3, 41.6], [-6.3, 57.9], [-9.2, 76.3]], [[-15.8, 42.1], [-16.6, 56.5], [-17.9, 71]], [[-2.6, 6.6], [-6.6, 18.4], [5.3, 28.9]]];
        return { parts: [], lines: shl2(bl), sil: [sh1(bs)] };
      }
      const ns: V[] = [[-w - 1, -10], [-w, 0], [-26.5, 7.9], [-29, 21], [-30.5, 36.8], [-27.5, 46], [-21.5, 44.7], [-18.4, 36.8], [-14.7, 31.6], [-13.7, 42.1], [-16.8, 55.2], [-20, 64.4], [-17, 72.5], [-12.5, 77.5], [-9, 76], [-6.5, 79.5], [-2, 80], [0.5, 76.8], [3, 78.5], [7, 79.5], [10.5, 75], [12.5, 73.8], [15.8, 75], [17.5, 69], [21, 59], [23.5, 50], [24.5, 31.6], [22.5, 10.5], [w, 0], [w, -10]];
      const nl: V[][] = [[[18.9, 44.7], [15.8, 60.5], [11.8, 73.6]], [[6.6, 42.1], [3.9, 60.5], [1.3, 77.2]], [[-5.3, 44.7], [-6.6, 60.5], [-7.9, 76.6]]];
      return { parts: [], lines: shl2(nl), sil: [sh1(ns)] };
    }
    const mq = (a: V[]) => { const q = a.map(([x, y]) => { const f = fl(x, y); return `${f[0] * k} ${f[1] - HOFF}`; }); return `M${q[0]} Q${q[1]} ${q[2]}`; };
    const mp = (pts: V[]) => pts.map(([x, y]) => { const q = fl(x, y); return [q[0] * k, q[1] - HOFF] as V; });
    const bk = (pts: V[]) => pts.map(([x, y]) => { const sh2 = Math.max(0, y - 45) * 0.1, f = lerp(1, 0.93, clamp(y / 30, 0, 1)); return [x * f - sh2, y * (y > 45 ? 1.05 : 1)] as V; });
    if (back) { // seen from behind the sheet's hand is a broader palm with the four fingers bunched toward the body side, a knuckle line and two creases
      const bs: V[] = [[-w, -10], [-w, 0], [-30.3, 11.7], [-34.2, 27.4], [-33.2, 43], [-29.7, 51.8], [-29.9, 64.5], [-28.3, 74.3], [-26, 80.5], [-22, 85], [-18.6, 81.5], [-18, 87], [-15, 88.5], [-11.7, 84], [-10, 87.5], [-6.5, 86.5], [-2.9, 81.5], [1, 84], [5, 82], [9, 78], [13.7, 70.3], [19, 54.7], [21.9, 35.2], [22.9, 15.6], [w, 0], [w, -10]];
      const bl: V[][] = [[[6.8, 49.4], [-8.8, 47.9], [-26.4, 50.8]], [[1.4, 49.8], [0, 64.5], [-2.9, 81.1]], [[-5.9, 48.9], [-8.4, 64.5], [-11.7, 83]], [[-13.7, 48.9], [-15.6, 62.5], [-18.6, 80.1]], [[-4.5, 7.8], [-4.9, 23.4], [2.9, 37.1]], [[-14.7, 25.4], [-18.6, 33.2], [-23.4, 44.9]]];
      return { parts: [], lines: bl.map((l) => mq(bk(l))), sil: [mp(bk(bs))] };
    }
    const ln: V[][] = [[[17.5, 44], [14.5, 58], [9.5, 76]], [[10, 45], [7, 61], [4, 81]], [[2, 43], [-1, 60], [-7, 85.5]]];
    return { parts: [], lines: ln.map(mq), sil: [mp(sil)] };
  } else if (g === 'hip') {
    // flat hand laid on the hip: fingers together (slits only), thumb lobe tucked along the palm
    const w = W - 2.5;
    const sil: V[] = [[-w, -10], [-w, 0], [-w - 3, 12], [-27, 24], [-29, 40], [-26, 54], [-22, 66], [-19, 80], [-13, 86], [-6, 88], [2, 87], [9, 83], [15, 76], [19, 64], [21.5, 50], [22.5, 36], [22, 22], [w + 2, 10], [w, -8], [w, -10]];
    return { parts: [], lines: ['M-20 56 Q-12 52 -10 40', 'M-9 60 L-8 86', 'M0 56 L1 87', 'M10 56 L12 82', ...(back ? ['M-18 36 Q0 32 18 38'] : [])], sil: [sil] };
  } else if (g === 'open' || g === 'face') {
    // spread hand as ONE authored contour: each digit is a tapered lobe (left edge, round tip, right edge), webs between them, palm below
    const w = W - 2.5, sp = g === 'open' ? 1 : 0.35, ln = g === 'open' ? 1 : 0.88;
    type Dg = { b: V; a: number; L: number; r0: number; r1: number };
    const dg: Dg[] = [
      { b: [-19, 14], a: -1.0 * (g === 'open' ? 1 : 0.55), L: g === 'open' ? 44 : 34, r0: 8.6, r1: 6.4 },
      { b: [-13, 34], a: -0.30 * sp, L: 50 * ln, r0: 6.2, r1: 4.9 },
      { b: [-4.5, 37], a: -0.08 * sp, L: 58 * ln, r0: 6.4, r1: 5 },
      { b: [4.8, 36], a: 0.12 * sp, L: 54 * ln, r0: 6, r1: 4.8 },
      { b: [13.4, 31], a: 0.38 * sp, L: 42 * ln, r0: 5.4, r1: 4.4 },
    ];
    const out: V[] = [[-w - 1, -10], [-w, 0], [-23, 4]];
    dg.forEach((d, i) => {
      const dx = Math.sin(d.a), dy = Math.cos(d.a), nx = Math.cos(d.a), ny = -Math.sin(d.a), tip: V = [d.b[0] + dx * d.L, d.b[1] + dy * d.L];
      const P2 = (o: V, u: number, v: number): V => [o[0] + nx * u + dx * v, o[1] + ny * u + dy * v];
      if (i > 0) { const q = dg[i - 1], qn: V = [Math.cos(q.a), -Math.sin(q.a)], pr: V = [q.b[0] + qn[0] * q.r0, q.b[1] + qn[1] * q.r0], pl: V = [d.b[0] - nx * d.r0, d.b[1] - ny * d.r0]; out.push([(pr[0] + pl[0]) / 2 + (dx + Math.sin(q.a)) * 3, (pr[1] + pl[1]) / 2 + (dy + Math.cos(q.a)) * 3 + 1]); }
      out.push(P2(d.b, -d.r0, 3), P2(tip, -d.r1, -d.L * 0.25), P2(tip, -d.r1 * 0.9, 0), P2(tip, -d.r1 * 0.5, d.r1 * 0.85), P2(tip, 0, d.r1), P2(tip, d.r1 * 0.5, d.r1 * 0.85), P2(tip, d.r1 * 0.9, 0), P2(tip, d.r1, -d.L * 0.25), P2(d.b, d.r0, 3));
    });
    out.push([21, 20], [w + 2, 6], [w, 0], [w, -10]);
    const lines = ['M-10 30 Q0 26 12 32', ...(back ? ['M-14 40 L-14 34', 'M-4 42 L-4 36', 'M5 41 L5 35', 'M14 36 L14 31'] : [])];
    return { parts: [], lines, sil: [out] };
  } else if (g === 'cup') {
    // cupped flat hand (palm up, fingers together, tips curled toward -x = the "up" side when the hand points sideways) with the thumb lobe lifted: holds a small object on the palm
    const w = W - 2.5;
    const cu = (p: V): V => [p[0] - Math.pow(Math.max(0, p[1] - 38) / 10, 2) * 0.55, p[1] > 38 ? 38 + (p[1] - 38) * 0.9 : p[1]];
    const base: V[] = [[-w, -10], [-w, 0], [-w - 3, 12], [-27, 24], [-29, 40], [-26, 54], [-22, 66], [-19, 80], [-13, 86], [-6, 88], [2, 87], [9, 83], [15, 76], [19, 64], [21.5, 50], [22.5, 36], [22, 22], [w + 2, 10], [w, -8], [w, -10]];
    const sil = base.map((p, i) => (i < 3 || i > 16 ? p : cu(p)));
    P.push([[[-18, 16], [-34, 18], [-44, 8], [-46, -6]], [8.5, 7.6, 6.8, 6], 'free']);
    return { parts: P, lines: ['M-8 56 L-12 82', 'M2 56 L-1 86', 'M12 52 L11 80'], sil: [sil] };
  } else if (g === 'point') {
    // index finger out, other three curled into the palm, thumb across them
    const w = W - 2.5;
    const sil: V[] = [[-w, -10], [-w, 0], [-w - 2, 10], [-25, 22], [-25, 34], [-20, 42], [-9, 44], [-3, 48], [4, 51], [10, 49], [15, 52], [21, 49], [24, 40], [24, 26], [22, 14], [w + 1, 4], [w, -8], [w, -10]];
    P.push(fin(-15, 20, 96, 6.4, -1.2, 0.3));
    P.push([[[-20, 8], [-23, 24], [-11, 38], [4, 40]], [8, 7.4, 6.8, 6.4], 0.14]);
    return { parts: P, lines: ['M5 51 L5 44', 'M15 52 L15 45'], sil: [sil] };
  } else if (g === 'thumb') {
    const w = W - 2.5;
    const sil: V[] = [[-w, -10], [-w, 0], [-w - 2, 10], [-26, 22], [-27, 38], [-24, 52], [-17, 60], [-8, 56], [-2, 63], [6, 62], [10, 56], [15, 62], [21, 58], [25, 48], [25, 32], [23, 18], [w + 1, 6], [w, -8], [w, -10]];
    P.push([[[-14, 18], [-30, 12], [-40, 2], [-44, -12]], [9, 8, 7, 6.2], 'free']);
    return { parts: P, lines: ['M-8 56 L-8 40', 'M6 62 L6 42', 'M16 62 L16 42', 'M-24 42 Q0 36 24 42'], sil: [sil] };
  } else {
    // fist / rim / grip: one rounded block, four curled finger bumps along the bottom, thumb folded across them (rim/grip: a little longer, fingers wrapped round the bar)
    const rim = g === 'rim' || g === 'grip', w = W - 0.5, e = rim ? 6 : 0;
    const sil: V[] = [[-w, -10], [-w, 0], [-w - 2, 10], [-26, 22], [-28, 40 + e], [-25, 54 + e], [-19, 62 + e], [-14, 66 + e], [-9, 63 + e], [-4, 67 + e], [2, 67 + e], [7, 64 + e], [11, 66 + e], [17, 64 + e], [22, 58 + e], [26, 46 + e], [26, 30], [23, 16], [w + 1.5, 6], [w, -8], [w, -10]];
    P.push([[[-20, 8], [-25, 26], [-14, 40 + e], [6, 41 + e]], [9, 8.2, 7.6, 7], 0.12]);
    return { parts: P, lines: [`M-9 ${63 + e} L-9 ${48 + e}`, `M2 ${66 + e} L2 ${48 + e}`, `M12 ${65 + e} L12 ${48 + e}`, ...(back ? [`M-22 ${44 + e} Q0 ${38 + e} 23 ${44 + e}`] : [])], sil: [sil] };
  }
  const kx = clamp((W + 2) / 24, 1, 1.3);
  if (kx > 1.001) { P.forEach((q) => { q[0] = q[0].map((v) => [v[0] * kx, v[1]] as V); q[1] = q[1].map((r) => r * kx); }); }
  return { parts: P, lines: L };
}


/** closed Catmull-Rom curve (same spline as smoothPath) sampled to n points at equal arc length, starting at pts[0] */
function resampleClosed(pts: V[], n: number): V[] {
  const m = pts.length, P = (i: number) => pts[((i % m) + m) % m], dense: V[] = [];
  for (let i = 0; i < m; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), k = 1 / 6;
    const b1: V = [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k], b2: V = [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
    for (let j = 0; j < 24; j++) { const t = j / 24, u = 1 - t; dense.push([u * u * u * p1[0] + 3 * u * u * t * b1[0] + 3 * u * t * t * b2[0] + t * t * t * p2[0], u * u * u * p1[1] + 3 * u * u * t * b1[1] + 3 * u * t * t * b2[1] + t * t * t * p2[1]]); }
  }
  const cum = [0]; for (let i = 1; i <= dense.length; i++) { const a = dense[i - 1], b = dense[i % dense.length]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const tot = cum[cum.length - 1], out: V[] = []; let j = 0;
  for (let i = 0; i < n; i++) { const d = (i / n) * tot; while (cum[j + 1] < d) j++; const a = dense[j], b = dense[(j + 1) % dense.length], t = (d - cum[j]) / (cum[j + 1] - cum[j] || 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  return out;
}
/** weighted morph of several gesture shapes: silhouettes are resampled to the same arc-length parametrisation (all start at the outer wrist) and blended; finger capsules scale with their weight, interior lines fade */
function morphHand(gw: Partial<Record<Gest, number>> | undefined, g: Gest, view: number, W: number, npc: boolean): HandShape {
  if (!gw) return handShape(g, view, W, npc);
  const ent = (Object.keys(gw) as Gest[]).map((k) => [k, gw[k] ?? 0] as [Gest, number]).filter(([, w]) => w > 0.0004);
  const tot = ent.reduce((a, [, w]) => a + w, 0) || 1;
  const top = ent.reduce((a, b) => (b[1] > a[1] ? b : a), ent[0] ?? [g, 1]);
  if (ent.length <= 1 || top[1] / tot > 0.9995) return handShape(top[0], view, W, npc);
  const shapes = ent.map(([k, w]) => ({ sh: handShape(k, view, W, npc), w: w / tot }));
  const N = 220, outs = shapes.map((x) => ({ r: resampleClosed(x.sh.sil![0], N), w: x.w }));
  const sil: V[] = [];
  for (let i = 0; i < N; i++) { let X = 0, Y = 0; for (const o of outs) { X += o.r[i][0] * o.w; Y += o.r[i][1] * o.w; } sil.push([X, Y]); }
  const parts: Part[] = [], fade: { lines: string[]; a: number }[] = [];
  for (const x of shapes) {
    for (const q of x.sh.parts) { if (x.w > 0.03) parts.push([q[0], q[1].map((r) => r * Math.min(1, x.w * 1.15)), q[2]] as Part); }
    fade.push({ lines: x.sh.lines, a: x.w * x.w });
  }
  return { parts, lines: [], sil: [sil], fade };
}

export function hand(c: CanvasRenderingContext2D, at: V, ang: number, side: number, g: Gest, skin: string, big = 1, opt: HandOpt = {}) {
  c.save(); c.translate(at[0], at[1]); c.rotate(-ang); c.scale(side < 0 ? -1 : 1, 1); c.scale(big, big);
  const W = clamp((opt.wr ?? 21 * big) / big, 15, 28), pad = PAD / big, view = opt.view ?? 0;
  const sh = morphHand(opt.gw, g, view, W, !!opt.npc);
  const stamp = (part: Part, extra: number, col: string, from = 0) => {
    const [pts, rad] = part; let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const sp = samples(pts, Math.max(12, Math.ceil(len / 1.6))), n = sp.length - 1; c.fillStyle = col;
    sp.forEach((p, i) => { const t = i / n; if (t < from) return; const u = t * (rad.length - 1), k = Math.min(Math.floor(u), rad.length - 2), r = lerp(rad[k], rad[k + 1], u - k) + (from > 0 ? extra * clamp((t - from) / 0.22, 0, 1) : extra); c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fill(); });
  };
  const sp = (sh.sil ?? []).map((q) => smoothPath(q, true));
  const body = sh.parts, over = sh.parts.filter((q) => typeof q[2] === 'number');
  // welded (bare arm): pass 'ink' runs BEFORE the arm's fill and pass 'fill' after it, so arm + hand share one outline and nothing is clipped (no seam / hairline at the wrist).
  // clothed arm (cuff): single pass, ink and fill clipped at the cuff line.
  const weld = !!opt.pass, y0 = opt.cuff ? 0 : -3;
  if (!weld || opt.pass === 'ink') {
    c.save(); if (!weld) { c.beginPath(); c.rect(-120, y0, 240, 400); c.clip(); }
    body.filter((q) => q[2] !== 'free').forEach((q) => stamp(q, pad, INK)); sp.forEach((q) => { c.lineWidth = pad * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(q); }); c.restore();
    body.filter((q) => q[2] === 'free').forEach((q) => stamp(q, pad, INK));
  }
  if (!weld || opt.pass === 'fill') {
    c.save(); if (!weld) { c.beginPath(); c.rect(-120, y0, 240, 400); c.clip(); }
    body.forEach((q) => stamp(q, 0, skin)); c.fillStyle = skin; sp.forEach((q) => c.fill(q)); c.restore();
    // thumb overlay: a thin inner contour (1.5u) so a thumb lying across the fingers/palm reads as one clean shape
    over.forEach((q) => { stamp(q, 3, INK, q[2] as number); stamp(q, 0, skin); });
    c.strokeStyle = INK; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 3 / big;
    for (const l of sh.lines) c.stroke(new Path2D(l));
    for (const f of sh.fade ?? []) { c.globalAlpha = f.a; for (const l of f.lines) c.stroke(new Path2D(l)); c.globalAlpha = 1; }
    if (opt.cuff) { c.lineWidth = pad * 1.0; c.lineCap = 'butt'; c.beginPath(); c.moveTo(-W - pad, 0); c.lineTo(W + pad, 0); c.stroke(); }
  }
  c.restore();
}

// ------------------------------------------------------------------------------------------------ head
export interface HeadSt { expr: string; yaw: 0 | 1 | 2; tilt: number; gazeX: number; gazeY: number; lid: number; eyeScale: number; mouth: string; talk: number; mouthW: number; brow: number; browL: V; browR: V; sweat: number; tear: number; blush: number; veins: boolean; stubble: boolean; squash: number }

// ================================================================================================ EXPRESSIONS (white Wojak face art)
// Everything below is a pure function of HeadSt. White-Wojak path = clean outlined MS-Paint style shapes; the Gray NPC path (dot eyes, thick-line mouth) is kept verbatim.
const canon = (e: string): string => ({ panic: 'terror', fear: 'terror', scared: 'terror', furious: 'angry', yell: 'angry', shouting: 'angry', shocked: 'shock', smile: 'happy', giggle: 'laugh', crying: 'cry', tears: 'cry', pill: 'neutral', talk: 'neutral' } as Record<string, string>)[e] ?? e;

interface EyeDef { op: number; tilt: number; sag: number; pr: number; ring: number; wide?: number; arc?: boolean; closed?: boolean; bag: number; sx?: number }
// op = lid opening (1 = fully open); tilt = inner end of the upper lid (+ lower / angry, - raised / sad); sag = outer end (+ drooping); pr = pupil radius; ring = red rim; bag = under-eye shadow
const EYE_DEF: Record<string, EyeDef> = {
  neutral: { op: 0.5, tilt: 0, sag: 0, pr: 9.4, ring: 0, bag: 0.5 },
  cold: { op: 0.38, tilt: 1.5, sag: 0, pr: 9.2, ring: 0, bag: 0.55 },
  deadpan: { op: 0.32, tilt: 0.5, sag: 0, pr: 9, ring: 0, bag: 0.6 },
  stare: { op: 0.85, tilt: 0, sag: 0, pr: 6.6, ring: 0, bag: 0.3 },
  angry: { op: 1.7, tilt: 10, sag: -2, pr: 6.8, ring: 1, bag: 1, wide: 1.1 },
  shock: { op: 1.5, tilt: 0, sag: 0, pr: 5.2, ring: 0, bag: 0.1, wide: 0.86 },
  terror: { op: 1.6, tilt: -1.5, sag: 0, pr: 3.8, ring: 0.22, bag: 0.5, wide: 0.9 },
  worried: { op: 0.6, tilt: -4.5, sag: 4, pr: 9, ring: 0, bag: 1 },
  sad: { op: 0.46, tilt: -5, sag: 5, pr: 9, ring: 0, bag: 0.9 },
  cry: { op: 0.46, tilt: -6, sag: 5.5, pr: 9, ring: 0.25, bag: 1 },
  smug: { op: 0.34, tilt: 2.5, sag: 0, pr: 9.4, ring: 0, bag: 0.4 },
  smirk: { op: 0.34, tilt: 2.5, sag: 0, pr: 9.4, ring: 0, bag: 0.4 },
  tired: { op: 0.24, tilt: 1, sag: 2, pr: 9, ring: 0, bag: 1 },
  disgust: { op: 0.36, tilt: 4, sag: 0, pr: 8, ring: 0, bag: 0.4 },
  wink: { op: 0.5, tilt: 0, sag: 0, pr: 9.4, ring: 0, bag: 0.3 },
  tongue: { op: 0.62, tilt: 0, sag: 0, pr: 9, ring: 0, bag: 0.2 },
  happy: { op: 0, tilt: 0, sag: 0, pr: 0, ring: 0, arc: true, bag: 0 },
  laugh: { op: 0, tilt: 0, sag: 0, pr: 0, ring: 0, arc: true, bag: 0 },
  relieved: { op: 0, tilt: 0, sag: 0, pr: 0, ring: 0, arc: true, bag: 0.3 },
  love: { op: 0, tilt: 0, sag: 0, pr: 0, ring: 0, arc: true, bag: 0 },
  closed: { op: 0, tilt: 0, sag: 0, pr: 0, ring: 0, closed: true, bag: 0.4 },
  sleep: { op: 0, tilt: 0, sag: 0, pr: 0, ring: 0, closed: true, bag: 0.5 },
  blink: { op: 0, tilt: 0, sag: 0, pr: 0, ring: 0, closed: true, bag: 0.4 },
  dizzy: { op: 0.9, tilt: 0, sag: 0, pr: 5, ring: 0, bag: 0.4 },
};
const eyeDef = (st: HeadSt): EyeDef => EYE_DEF[canon(st.expr)] ?? EYE_DEF.neutral;

function eye(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, st: HeadSt, kind: Kind, side: number, far = false) {
  const lid = clamp(st.lid, 0, 1), sc = st.eyeScale;
  if (kind === 'npc') { c.fillStyle = INK; c.beginPath(); c.ellipse(x, y, 10.5 * sc * (far ? 0.9 : 1), 10.5 * sc * (1 - lid * 0.9), 0, 0, Math.PI * 2); c.fill(); return; }
  const ex = canon(st.expr), d = eyeDef(st);
  const ww = w * 1.04 * (d.wide ?? 1) * sc * (far ? 0.86 : 1), inn = -side; // inn = x-direction of the nose side
  c.save(); c.translate(x, y);
  // closed / happy arc / wink -> single clean stroke
  const closedLine = d.closed || lid > 0.96;
  if (ex === 'wink' && side > 0) { stroke(c, `M${-ww} 3 Q0 -9 ${ww} 3`, 4.4); stroke(c, `M${inn * ww} 3 l${inn * 5} -3`, 2.6); c.restore(); return; }
  if (d.arc) { stroke(c, `M${-ww} 4 Q0 ${ex === 'laugh' ? -16 : -11} ${ww} 4`, 4.6); stroke(c, `M${-inn * ww} 4 l${-inn * 4} 2`, 2.6); c.restore(); return; }
  if (closedLine) { stroke(c, `M${-ww} -2 Q0 ${6} ${ww} -2`, 4.4); stroke(c, `M${-inn * ww} -2 l${-inn * 4} -1`, 2.4); c.restore(); return; }
  const op = clamp(d.op * (1 - lid * 0.95), 0.06, 1.7);
  const hu = h * 1.5 * op, hl = h * 0.78 * Math.min(1, 0.4 + op);
  const oX = -inn * ww, iX = inn * ww;
  // upper lid control heights (local y, negative up). tilt lowers the inner side, sag lowers the outer side
  const cyO = -hu * 1.32 + d.sag, cyI = -hu * 1.32 + d.tilt * 1.5;
  const yO = 1 + d.sag * 0.35, yI = 1 + d.tilt * 0.4;
  const eyeP = new Path2D();
  eyeP.moveTo(oX, yO); eyeP.bezierCurveTo(oX * 0.5, cyO, iX * 0.5, cyI, iX, yI);
  eyeP.bezierCurveTo(iX * 0.6, 1 + hl * 1.25, oX * 0.6, 1 + hl * 1.25, oX, yO); eyeP.closePath();
  // red rim (angry / terror): soft ring under the white
  if (d.ring > 0.01) { c.lineJoin = 'round'; c.lineWidth = 6 + d.ring * 4; c.strokeStyle = d.ring > 0.8 ? 'rgba(128,36,56,.92)' : `rgba(176,86,104,${0.55 * d.ring})`; c.stroke(eyeP); }
  c.fillStyle = d.ring > 0.4 ? '#fdf1f1' : '#fff'; c.fill(eyeP);
  c.save(); c.clip(eyeP);
  const fac = st.yaw === 1 ? ww * 0.32 : 0;
  const gx = clamp(st.gazeX, -1, 1) * ww * 0.55 + fac * (far ? 1.2 : 1), gy = (1 - Math.min(op, 1)) * -hu * 0.35 + clamp(st.gazeY, -1, 1) * Math.max(hu, 5) * 0.45;
  const ir = d.pr * sc;
  c.fillStyle = INK; c.beginPath(); c.arc(gx, gy, ir, 0, Math.PI * 2); c.fill();
  if (op > 0.75 && ir > 4.5) { c.fillStyle = '#fff'; c.beginPath(); c.arc(gx + ir * 0.34, gy - ir * 0.38, Math.max(1.3, ir * 0.22), 0, Math.PI * 2); c.fill(); }
  c.restore();
  // outline: thin lower lid, heavy upper lid with tapered outer flick
  const low = new Path2D(); low.moveTo(iX, yI); low.bezierCurveTo(iX * 0.6, 1 + hl * 1.25, oX * 0.6, 1 + hl * 1.25, oX, yO);
  stroke(c, low, 2.5);
  const up = new Path2D(); up.moveTo(oX - inn * 3.5, yO + 0.8); up.lineTo(oX, yO); up.bezierCurveTo(oX * 0.5, cyO, iX * 0.5, cyI, iX, yI);
  stroke(c, up, op < 0.8 ? 4.8 : 4.2);
  // lid crease above the eye (only when open enough to read)
  if (op > 0.5 && ex !== 'angry') stroke(c, `M${oX * 0.7} ${-hu * 1.5 - 5 + d.sag * 0.8} Q${0} ${-hu * 1.9 - 7} ${iX * 0.8} ${-hu * 1.5 - 5 + d.tilt}`, 1.7);
  c.restore();
}

function brow(c: CanvasRenderingContext2D, x: number, y: number, w: number, tilt: number, lw: number, kind: Kind) {
  c.save(); c.translate(x, y); c.rotate(tilt);
  if (kind === 'npc') { stroke(c, `M${-w} 2 L${w} -2`, lw); c.restore(); return; }
  // tapered brush stroke: round-stamped centre line, thick in the middle, pointed ends (clean + readable at small size)
  const arch = lw > 5.5 ? -2.5 : -6.5, N = 44; c.fillStyle = INK; c.beginPath();
  for (let i = 0; i <= N; i++) {
    const t = i / N, px = lerp(-w, w, t), py = (1 - t) * (1 - t) * 3 + 2 * t * (1 - t) * arch + t * t * 0;
    const r = (lw / 2) * (0.3 + 0.7 * Math.pow(Math.sin(Math.PI * (0.04 + t * 0.92)), 0.6));
    c.moveTo(px + r, py); c.arc(px, py, r, 0, Math.PI * 2);
  }
  c.fill(); c.restore();
}

// ---- mouth ---------------------------------------------------------------------------------------------------------------------------------------------
const MOUTH_DARK = '#2b0a10', TONGUE = '#e9808c', TONGUE_D = '#c25f6c';
function mouthNpc(c: CanvasRenderingContext2D, x: number, y: number, st: HeadSt, kind: Kind, skew = 0) {
  const w = (kind === 'npc' ? 38 : 30) * st.mouthW, m = st.mouth, talk = st.talk;
  c.save(); c.translate(x, y);
  const lw = kind === 'npc' ? 8.5 : 3.6;
  const open = (ww: number, hh: number, teeth: boolean, tongue: boolean) => {
    const p = new Path2D(); p.moveTo(-ww, -hh * 0.15); p.quadraticCurveTo(-ww * 0.9, hh * 1.25, 0, hh * 1.3); p.quadraticCurveTo(ww * 0.9, hh * 1.25, ww, -hh * 0.15); p.quadraticCurveTo(0, -hh * 0.55, -ww, -hh * 0.15); p.closePath();
    c.fillStyle = '#3b0d12'; c.fill(p); c.save(); c.clip(p);
    if (tongue) { c.fillStyle = '#c4545e'; c.beginPath(); c.ellipse(0, hh * 1.05, ww * 0.55, hh * 0.5, 0, 0, Math.PI * 2); c.fill(); }
    if (teeth) { c.fillStyle = '#fff'; c.fillRect(-ww, -hh * 0.4, ww * 2, hh * 0.52); stroke(c, `M${-ww * 0.5} ${-hh * 0.4} V${hh * 0.12} M0 ${-hh * 0.4} V${hh * 0.12} M${ww * 0.5} ${-hh * 0.4} V${hh * 0.12}`, 1.8); }
    c.restore(); stroke(c, p, kind === 'npc' ? 6 : 3.6);
  };
  const t = clamp(talk, 0, 1);
  if (t > 0.04 && m !== 'hide') open(w * (0.7 + t * 0.35), 8 + t * 26, t > 0.5, t > 0.75);
  else switch (m) {
    case 'hide': break;
    case 'o': { const p = new Path2D(); p.ellipse(0, 3, 12 * st.mouthW, 16, 0, 0, Math.PI * 2); c.fillStyle = '#3b0d12'; c.fill(p); stroke(c, p, kind === 'npc' ? 6 : 3.6); break; }
    case 'scream': open(w * 1.15, 24, true, true); break;
    case 'laugh': open(w * 1.05, 16, true, true); break;
    case 'gritted': { const p = new Path2D(); p.roundRect(-w * 1.05, -9, w * 2.1, 22, 7); c.fillStyle = '#fff'; c.fill(p); stroke(c, p, 3.4); stroke(c, `M${-w * 1.05} 2 H${w * 1.05}`, 2); for (let i = -2; i <= 2; i++) stroke(c, `M${i * w * 0.42} -9 V13`, 2); break; }
    case 'wobble': stroke(c, `M${-w} 4 Q${-w * 0.5} -6 0 4 T${w} 4`, lw); break;
    case 'tongue': stroke(c, `M${-w} 0 Q0 10 ${w} 0`, lw); c.fillStyle = '#c4545e'; c.beginPath(); c.ellipse(4, 10, 10, 9, 0, 0, Math.PI); c.fill(); stroke(c, `M-6 10 Q4 22 14 10`, 2.4); break;
    case 'smile': stroke(c, `M${-w} -4 Q0 ${14} ${w} -4`, lw); break;
    case 'grin': open(w * 1.1, 11, true, false); break;
    case 'frown': stroke(c, `M${-w} 8 Q0 -8 ${w} 8`, lw); break;
    case 'smirk': stroke(c, `M${-w * 0.9} 5 Q${-w * 0.1} 9 ${w * 0.5} 3 Q${w * 0.9} 0 ${w} -8`, lw); break;
    default: stroke(c, `M${-w} ${2 + skew} Q0 ${5 + skew} ${w} ${2 + skew}`, lw);
  }
  c.restore();
}

/** clean open-mouth cavity: dark interior, white teeth rows with clean divisions, pink tongue, uniform outline.
 *  ww half width, up/dn = lip distance above/below the corner line, cr = corner lift (negative = corners up), uT/lT = upper/lower teeth heights, tg = tongue size 0..1 */
function cavity(c: CanvasRenderingContext2D, ww: number, up: number, dn: number, cr: number, uT: number, lT: number, tg: number, lw = 3.4) {
  const p = new Path2D();
  p.moveTo(-ww, cr); p.bezierCurveTo(-ww * 0.55, cr - up * 1.35, ww * 0.55, cr - up * 1.35, ww, cr);
  p.bezierCurveTo(ww * 0.95, cr + dn * 1.15, ww * 0.45, cr + dn * 1.33, 0, cr + dn * 1.33); p.bezierCurveTo(-ww * 0.45, cr + dn * 1.33, -ww * 0.95, cr + dn * 1.15, -ww, cr); p.closePath();
  c.fillStyle = MOUTH_DARK; c.fill(p);
  c.save(); c.clip(p);
  const top = cr - up * 1.05 - 2, bot = cr + dn * 1.33 + 2;
  if (tg > 0.02) { // tongue sits low, centre crease
    const ty = bot - 4 - tg * dn * 0.62, tw = ww * (0.42 + 0.22 * tg);
    c.fillStyle = TONGUE; c.beginPath(); c.ellipse(0, bot - 2, tw, Math.max(2, bot - ty), 0, 0, Math.PI * 2); c.fill();
    stroke(c, `M0 ${ty + 3} V${ty + 3 + Math.min(10, tg * dn * 0.4)}`, 1.9, TONGUE_D);
  }
  const drawRow = (yEdge: number, yTop: number, n: number, sgn: number) => {
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-ww - 4, yTop); c.lineTo(ww + 4, yTop); c.lineTo(ww + 4, yEdge);
    c.bezierCurveTo(ww * 0.5, yEdge + sgn * 3.2, -ww * 0.5, yEdge + sgn * 3.2, -ww - 4, yEdge); c.closePath(); c.fill();
    const pp = new Path2D(); pp.moveTo(-ww - 4, yEdge); pp.bezierCurveTo(-ww * 0.5, yEdge + sgn * 3.2, ww * 0.5, yEdge + sgn * 3.2, ww + 4, yEdge); stroke(c, pp, 1.9);
    for (let i = 1; i < n; i++) { const xx = -ww + (2 * ww * i) / n, ye = yEdge + sgn * 3.2 * 0.75 * (1 - Math.pow(xx / (ww + 4), 2)); stroke(c, `M${xx} ${yTop} V${ye}`, 1.7); }
  };
  const nT = Math.max(3, Math.round(ww / 5.5));
  if (uT > 1.2) drawRow(top + uT, top - 3, nT, 1);
  if (lT > 1.2) drawRow(bot - lT, bot + 3, Math.max(3, nT - 1), -1);
  c.restore();
  stroke(c, p, lw);
}

function mouth(c: CanvasRenderingContext2D, x: number, y: number, st: HeadSt, kind: Kind, skew = 0) {
  if (kind === 'npc') { mouthNpc(c, x, y, st, kind, skew); return; }
  const w = 30 * st.mouthW, m = st.mouth, t = clamp(st.talk, 0, 1), lw = 3.6;
  c.save(); c.translate(x, y); if (st.yaw === 1) c.scale(0.86, 1);
  if (t > 0.04 && m !== 'hide') {
    // lip-sync visemes, continuous in t: slit -> small o -> medium -> wide with teeth (+tongue)
    const ease = (k: number) => k * k * (3 - 2 * k), e = ease(t);
    const cr = m === 'smile' || m === 'laugh' || m === 'grin' || m === 'smirk' ? -2.5 : m === 'frown' || m === 'wobble' ? 2.5 : 0;
    const big = m === 'scream' ? 1.25 : m === 'laugh' ? 1.1 : 1;
    const ww = w * (0.56 + 0.52 * Math.pow(t, 0.8)) * (big > 1 ? 1.08 : 1), dn = (2.5 + 22 * e) * big;
    c.translate(0, -7 * e); cavity(c, ww, 1.5 + 4.5 * e, dn, cr, clamp((t - 0.35) * 24, 0, 8.5), clamp((t - 0.82) * 40, 0, 6.5), clamp((t - 0.55) * 2.2, 0, 1), 3.4);
    c.restore(); return;
  }
  switch (m) {
    case 'hide': break;
    case 'o': {
      c.save(); c.rotate(0.14); const rx = 11.5 * st.mouthW, ry = 16.5; const p = new Path2D(); p.ellipse(0, 3, rx, ry, 0, 0, Math.PI * 2);
      c.fillStyle = MOUTH_DARK; c.fill(p); c.save(); c.clip(p); c.fillStyle = TONGUE; c.beginPath(); c.ellipse(-1, 3 + ry * 0.92, rx * 0.85, ry * 0.48, 0, 0, Math.PI * 2); c.fill(); c.restore(); stroke(c, p, 3.4); c.restore();
      stroke(c, `M${-6} ${24} Q0 ${27} 7 ${23}`, 2.1); break;
    }
    case 'scream': c.translate(0, st.expr === 'angry' ? -17 : -9); cavity(c, w * (st.expr === 'angry' ? 1.34 : 1.12), st.expr === 'angry' ? 6 : 9, st.expr === 'angry' ? 34 : 22, st.expr === 'angry' ? 4 : 2, 12, 9, 0.9, 3.6); break;
    case 'laugh': cavity(c, w * 1.1, 4, 19, -5, 8, 0, 0.7, 3.5); break;
    case 'grin': cavity(c, w * 1.1, 2, 9, -4, 8.5, 0, 0, 3.5); break;
    case 'gritted': {
      const hw = w * 1.02, p = new Path2D(); p.moveTo(-hw, -8); p.quadraticCurveTo(0, -12, hw, -8); p.lineTo(hw - 2, 11); p.quadraticCurveTo(0, 16, -hw + 2, 11); p.closePath();
      c.fillStyle = '#fff'; c.fill(p); c.save(); c.clip(p);
      stroke(c, `M${-hw} 2 Q0 5 ${hw} 2`, 1.8); for (let i = -2; i <= 2; i++) stroke(c, `M${i * hw * 0.36} -14 V18`, 1.8); c.restore(); stroke(c, p, 3.5);
      stroke(c, `M${-hw - 3} -9 q-4 3 -2 9 M${hw + 3} -9 q4 3 2 9`, 2); break;
    }
    case 'wobble': stroke(c, `M${-w * 0.9} 6 Q${-w * 0.62} -2 ${-w * 0.3} 3 Q${w * 0.05} 8 ${w * 0.35} 1 Q${w * 0.62} -4 ${w * 0.9} 6`, lw); stroke(c, `M-5 17 H5`, 2.2); break;
    case 'tongue': {
      const tg = new Path2D(); tg.moveTo(-6, 4); tg.lineTo(-8, 15); tg.bezierCurveTo(-8, 27, 12, 27, 12, 15); tg.lineTo(10, 4); tg.closePath();
      c.fillStyle = TONGUE; c.fill(tg); stroke(c, tg, 3); stroke(c, `M2 9 V19`, 1.9, TONGUE_D);
      stroke(c, `M${-w * 0.95} -3 Q0 11 ${w * 0.95} -3`, lw); stroke(c, `M${-w - 3} -8 q-3 4 -1 9 M${w + 3} -8 q3 4 1 9`, 2.2); break;
    }
    case 'smile': stroke(c, `M${-w} -3 Q0 13 ${w} -3`, lw); stroke(c, `M${-w - 3} -8 q-3 4 -1 9 M${w + 3} -8 q3 4 1 9`, 2.2); break;
    case 'frown': stroke(c, `M${-w * 0.85} 7 Q0 -6 ${w * 0.85} 7`, lw); stroke(c, `M-5 19 H5`, 2.2); break;
    case 'smirk': c.scale(1.18, 1); // one corner up (screen-left, like the sheet) with a cheek crease + lower-lip dash
      stroke(c, `M${-w} -6 C${-w * 0.7} 7 ${-w * 0.05} 9 ${w * 0.5} 4 Q${w * 0.85} 1.5 ${w} 3`, lw);
      stroke(c, `M${-w - 4} -12 Q${-w - 11} -3 ${-w - 3} 4`, 2.2); stroke(c, `M-5 19 Q0 20.5 6 19`, 2.2); break;
    default: stroke(c, `M${-w * 0.9} 0 Q${-w * 0.1} 3 ${w * 0.6} 2.5 Q${w * 0.85} 2.5 ${w * 0.95} 4.5`, lw);
  }
  c.restore();
}

// ---- brows (lift = px up, tilt = rotation (+ = right end down, so + on the left brow = inner end down = angry), lw = brush weight)
const exprBrows = (st: HeadSt, kind: Kind = 'npc'): { l: [number, number]; r: [number, number]; lw: number } => {
  if (kind === 'npc') {
    switch (st.expr) {
      case 'angry': return { l: [-3, 0.42], r: [-3, -0.42], lw: 6 };
      case 'shock': case 'terror': return { l: [14, -0.1], r: [14, 0.1], lw: 6 };
      case 'worried': return { l: [6, -0.32], r: [6, 0.32], lw: 6 };
      case 'sad': return { l: [4, -0.4], r: [4, 0.4], lw: 6 };
      case 'smug': case 'smirk': return { l: [3, 0.05], r: [10, -0.12], lw: 6 };
      case 'cold': case 'deadpan': return { l: [0, 0.08], r: [0, -0.08], lw: 6 };
      default: return { l: [0, 0], r: [0, 0], lw: 6 };
    }
  }
  const j = (l: [number, number], r: [number, number], lw: number) => ({ l, r, lw });
  switch (canon(st.expr)) {
    case 'angry': return j([-12, 0.55], [-12, -0.55], 11);
    case 'shock': return j([17, -0.08], [17, 0.08], 3.8);
    case 'terror': return j([17, -0.3], [17, 0.3], 4.8);
    case 'worried': return j([6, -0.36], [6, 0.36], 5);
    case 'sad': case 'cry': return j([4, -0.42], [4, 0.42], 4.8);
    case 'smug': case 'smirk': return j([12, -0.16], [-3, 0.14], 4.2);
    case 'cold': return j([-3, 0.1], [-3, -0.1], 4.2);
    case 'deadpan': return j([-2, 0.04], [-2, -0.04], 4);
    case 'stare': return j([5, 0], [5, 0], 3.8);
    case 'tired': case 'disgust': return j([-2, 0.12], [-2, -0.12], 4.2);
    case 'wink': return j([4, 0], [-4, 0.1], 4);
    case 'happy': case 'laugh': case 'relieved': case 'love': return j([8, -0.1], [8, 0.1], 3.6);
    case 'tongue': return j([6, -0.08], [6, 0.08], 4);
    default: return j([0, 0.0], [0, 0], 3.6);
  }
};
const exprMouth = (st: HeadSt) => (st.mouth !== 'none' ? st.mouth : ({ angry: 'scream', shock: 'o', terror: 'scream', panic: 'scream', worried: 'gritted', sad: 'frown', cry: 'wobble', smug: 'smirk', smirk: 'smirk', happy: 'smile', relieved: 'smile', laugh: 'laugh', wink: 'smirk', tongue: 'tongue', disgust: 'frown', tired: 'flat', cold: 'flat', deadpan: 'flat', stare: 'flat' } as Record<string, string>)[canon(st.expr)] ?? 'flat');

function headWojak(c: CanvasRenderingContext2D, st: HeadSt, headOnly = false) {
  const yaw = st.yaw; // 0 front, 1 three-quarter (facing +x), 2 back
  const S = clamp(1 - st.squash * 0.12, 0.8, 1.2);
  c.save(); c.scale(1 + st.squash * 0.1, S);
  const skin = '#fff';
  const m: St2 = { ...st, mouth: exprMouth(st) };
  if (yaw === 2) { headBack(c, skin, headOnly); c.restore(); return; }
  if (yaw === 0) { headWojakFront(c, st, m, headOnly); c.restore(); return; }
  head34(c, st, skin, m, headOnly); c.restore();
}

// ---- back of head (yaw 2): plain skull + nape, tiny neck crease. Neck stub overlaps the body neck so the join has no seam.
const HLW = 4.4;
const AXB = 950, AYB = 156.8, KB = 1 / 0.508; // back head: sheet px -> local (headS * 0.93)
const mB = (x: number, y: number): V => [(x - AXB) * KB, (y - AYB) * KB];
const plB = (pts: number[][], closed = false): Path2D => smoothPath(pts.map((q) => mB(q[0], q[1])), closed);
// back-of-skull outline measured from the sheet's back panel (sheet px): starts at the right neck/skull junction, runs up and over the crown, ends at the left junction
const OB = [[980,140],[984,136.5],[986.2,132.5],[987.5,128.5],[989.2,124.5],[991.2,120.5],[993,116.5],[995,112.5],[997.2,108.5],[998.8,104.5],[999.5,100.5],[1000,96.5],[999.5,92.5],[999.8,88.5],[1000.2,84.5],[1000.2,80.5],[999.8,76.5],[999.2,72.5],[998.8,68.5],[997.8,64.5],[996.8,60.5],[996,56.5],[994,52.5],[993,48.5],[991.5,44.5],[988,40.5],[984.8,36.5],[980.8,34.5],[976.8,33],[972.8,30],[968.8,28],[964.8,26.8],[960.8,26.5],[956.8,26],[952.8,25.8],[948.8,25.8],[944.8,26],[940.8,26.8],[936.8,27.2],[932.8,28.8],[928.8,30.8],[924.8,33.2],[920.8,36.2],[916.8,39.2],[912.8,42.8],[909.5,46.8],[907.5,50.8],[905.8,54.8],[904.5,58.8],[903.8,62.8],[903.5,66.8],[901.8,70.8],[901,74.8],[900.5,78.8],[899.8,82.8],[900,86.8],[900.5,90.8],[899.8,94.8],[899.8,98.8],[900.2,102.8],[901.5,106.8],[903.2,110.8],[905.8,114.8],[907.5,118.8],[909.2,122.8],[911.8,126.8],[913.2,131.8],[916,136.8],[920,140],[924.5,142.5]];
function headBack(c: CanvasRenderingContext2D, skin: string, headOnly = false) {
  // skull only: the neck/trapezius belongs to the torso (bare) or to neckColumn() (dressed); the two short neck verticals sit at x=+-57.5 (sheet 924 / 976) and the torso's neck lines continue them
  const full = [...OB];
  c.fillStyle = skin; c.fill(plB([...full, [924.5, 146], [975.5, 146]].slice(0), true)); c.lineJoin = 'round';
  stroke(c, plB(full), 4.7);
  const nl = mB(924.5, 142.5), nr = mB(980, 140);
  if (!headOnly) stroke(c, plB([[926.5, 129.5], [926.2, 133.5], [926, 137.5], [925.2, 141.5], [924.2, 145.2]]), 4.7); if (!headOnly) stroke(c, plB([[974, 129.5], [974, 133.5], [974.2, 137.5], [974.8, 141.5], [975.8, 145.2]]), 4.7);
  stroke(c, plB([[941.5, 114.8], [945.5, 113.2], [950, 112.8], [954.5, 113.2], [958.2, 114.8]]), 2.4); if (!headOnly) stroke(c, plB([[950.5, 135], [950.3, 141], [950.2, 146.8]]), 2.2);
  void nl; void nr;
}

// ================================================================================================ 3/4 FACE in SHEET FRAME (white Wojak, facing +x)
// Every curve below is hand-authored from the five bottom-row head panels of the sheet and stored in that panel's own 4x crop-pixel grid (X,Y); the five panels are the SAME head
// drawing, shifted by PDX crop px, so one frame serves all of them: local = SK*(X - dx - 380) - 6 , SK*(Y - 60) - 260  (crown top y=-260, chin y~+2, skull x -108..119).
// Head silhouettes (head role) must live in that frame. Pure function of HeadSt; talk / panic / other expressions compose parts of the five panels + parametric mouths.
type PK = 'smirk' | 'angry' | 'shock' | 'worried' | 'sad';
const PDX: Record<PK, number> = { smirk: 4, angry: 104, shock: 100, worried: 76, sad: 0 };
const SK = 0.3375;
const sv = (k: PK, p: number[]): V[] => { const o: V[] = []; for (let i = 0; i < p.length; i += 2) o.push([SK * (p[i] - PDX[k] - 380) - 6, SK * (p[i + 1] - 60) - 260]); return o; };
const svp = (k: PK, x: number, y: number): V => sv(k, [x, y])[0];
const INKS = '#111';
/** variable-weight pen stroke along a smooth line: widths w0 -> wm (middle) -> w1 (local units), a hair of deterministic wobble like the sheet's hand line */
function pen(c: CanvasRenderingContext2D, pts: V[], w0: number, wm = w0, w1 = w0, col = INKS, wob = 0.05) {
  if (pts.length < 2) return;
  const n = Math.max(14, Math.ceil(arcLen(pts) / 0.9)), sp = pts.length > 2 ? samples(pts, n) : (() => { const o: V[] = []; for (let i = 0; i <= n; i++) o.push([lerp(pts[0][0], pts[1][0], i / n), lerp(pts[0][1], pts[1][1], i / n)]); return o; })();
  c.fillStyle = col; const p = new Path2D();
  sp.forEach(([x, y], i) => { const t = i / n, w = (t < 0.5 ? lerp(w0, wm, t * 2) : lerp(wm, w1, (t - 0.5) * 2)) * (1 + wob * Math.sin(i * 1.9 + pts[0][0])); const r = Math.max(0.35, w * 0.46); p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); });
  c.fill(p);
}
const penK = (c: CanvasRenderingContext2D, k: PK, raw: number[], w0: number, wm = w0, w1 = w0, col = INKS) => pen(c, sv(k, raw), w0, wm, w1, col);
const fillK = (c: CanvasRenderingContext2D, k: PK, raw: number[], fill: string) => { c.fillStyle = fill; c.fill(smoothPath(sv(k, raw), true)); };

// ---- per-panel line art (crop px) -----------------------------------------------------------------------------------------------------------------------
interface EyeA { out: number[]; up: number[]; pu: number[]; pc?: [number, number, number]; lw?: number }
interface PanelA { wr: [number[], number, number, number][]; br: [number[], number, number, number][]; tk: [number[], number, number, number][]; ns: [number[], number, number, number][]; cr: [number[], number, number, number][]; eyes: [EyeA, EyeA]; bag: { fill: number[]; col: string }[]; mouth: V }
const PANEL: Record<PK, PanelA> = {
  sad: {
    wr: [[[342, 267, 395, 258, 440, 252, 480, 250, 520, 258, 560, 266, 610, 270, 640, 277, 662, 290], 2.2, 2.9, 1.6], [[300, 320, 340, 316, 390, 304, 440, 295, 470, 292, 510, 296, 560, 305, 600, 312, 640, 318], 2.0, 2.8, 1.5]],
    br: [[[340, 373, 362, 361, 400, 352, 440, 349, 472, 348], 2.2, 2.7, 1.5], [[600, 368, 622, 354, 650, 350, 672, 356, 696, 379], 2.2, 2.7, 1.8]],
    tk: [[[478, 383, 492, 392, 497, 406], 1.6, 2.0, 1.3], [[607, 388, 605, 404, 605, 421], 1.5, 2.2, 1.5]],
    ns: [[[589, 508, 592, 535, 605, 555, 625, 575, 636, 590, 628, 615, 613, 635, 603, 641, 616, 648], 2.4, 3.2, 3.0], [[506, 592, 488, 596, 477, 608, 480, 625, 492, 637, 508, 641], 2.8, 3.2, 2.6], [[535, 633, 556, 632], 2.2, 2.4, 2.2]],
    cr: [[[382, 525, 418, 519, 454, 506, 470, 489], 1.2, 2.0, 1.0], [[412, 500, 447, 500, 470, 484], 1.0, 1.6, 1.0], [[615, 486, 650, 503, 693, 524], 1.2, 1.9, 1.0], [[620, 498, 659, 513, 694, 527], 1.0, 1.6, 1.0], [[618, 480, 653, 484, 682, 492], 0.9, 1.3, 0.9], [[264, 681, 274, 716, 268, 750, 262, 766], 1.8, 2.4, 1.6]],
    eyes: [
      { lw: 2.9, out: [359, 439, 366, 429, 406, 426, 432, 429, 476, 453, 459, 471, 412, 477, 379, 474, 359, 456], up: [358, 441, 366, 429, 406, 425, 432, 428, 458, 441, 477, 453], pu: [403, 448, 412, 432, 432, 427, 452, 436, 458, 455, 448, 470, 424, 476, 406, 468] },
      { lw: 2.9, out: [612, 465, 621, 451, 659, 442, 706, 438, 707, 456, 695, 489, 659, 483, 624, 476], up: [611, 466, 621, 451, 659, 441, 706, 437, 709, 440], pu: [650, 448, 672, 442, 698, 446, 698, 478, 684, 486, 660, 486, 648, 468] },
    ],
    bag: [{ fill: [362, 484, 394, 482, 435, 484, 470, 490, 440, 504, 406, 508, 371, 500], col: 'rgba(125,105,150,0.45)' }],
    mouth: [540, 714],
  },
  smirk: {
    wr: [[[315, 250, 345, 230, 385, 212, 430, 205, 470, 207, 510, 210, 550, 218, 600, 210, 665, 208], 2.0, 2.9, 1.6], [[415, 247, 450, 243, 500, 242, 550, 243, 590, 246, 640, 238, 676, 250], 1.8, 2.6, 1.4], [[508, 182, 540, 186, 587, 184], 1.4, 1.8, 1.2], [[524, 266, 545, 268, 560, 278], 1.2, 1.5, 1.1], [[568, 296, 574, 306], 1.2, 1.4, 1.1]],
    br: [[[358, 376, 390, 360, 430, 351, 480, 344, 515, 328, 535, 310, 540, 298], 2.0, 3.0, 2.0], [[606, 376, 640, 368, 690, 366, 735, 372], 2.2, 2.7, 1.8]],
    tk: [[[490, 380, 500, 392, 510, 405], 1.5, 1.9, 1.3], [[609, 376, 614, 388], 1.8, 2.0, 1.6], [[617, 396, 617, 421], 1.5, 2.1, 1.5]],
    ns: [[[600, 510, 603, 540, 620, 562, 640, 580, 649, 590, 638, 620, 622, 642, 610, 640], 2.4, 3.2, 3.0], [[518, 594, 490, 598, 487, 612, 500, 632, 520, 640], 2.8, 3.2, 2.6], [[545, 633, 567, 630], 2.2, 2.4, 2.2]],
    cr: [[[318, 453, 334, 452], 1.0, 1.2, 0.9], [[318, 463, 334, 462], 1.0, 1.2, 0.9], [[348, 487, 365, 481, 380, 479], 1.5, 1.8, 1.2], [[415, 487, 445, 490, 472, 484], 1.5, 1.8, 1.2], [[372, 606, 390, 596, 406, 591], 1.3, 1.6, 1.0], [[405, 669, 408, 650, 425, 626, 447, 612, 470, 603, 490, 598], 1.6, 2.2, 1.7], [[530, 748, 555, 744, 580, 746], 1.7, 2.2, 1.6], [[272, 680, 279, 720, 271, 766], 1.8, 2.4, 1.6]],
    eyes: [
      { out: [366, 433, 408, 427, 450, 431, 475, 445, 492, 458, 472, 470, 420, 472, 376, 466, 366, 450], up: [366, 433, 408, 427, 450, 431, 478, 448, 494, 460], pu: [375, 437, 420, 431, 455, 437, 470, 453, 455, 470, 410, 471, 378, 460] },
      { out: [623, 462, 632, 448, 659, 439, 706, 436, 719, 441, 716, 462, 708, 486, 682, 484, 653, 480, 630, 474], up: [623, 463, 632, 448, 659, 439, 706, 436, 721, 440], pu: [626, 465, 635, 451, 665, 445, 682, 451, 682, 474, 653, 480, 632, 476] },
    ],
    bag: [], mouth: [540, 700],
  },
  shock: {
    wr: [[[447, 267, 500, 260, 550, 252, 580, 252, 620, 262, 670, 268, 720, 270, 763, 288], 2.1, 2.9, 1.6], [[405, 322, 450, 318, 500, 300, 550, 292, 590, 298, 640, 310, 690, 312, 742, 318], 2.0, 2.8, 1.5]],
    br: [[[443, 372, 480, 358, 520, 350, 572, 348], 2.1, 2.6, 1.5], [[700, 362, 730, 352, 765, 352, 800, 378], 2.2, 2.7, 1.8]],
    tk: [[[583, 380, 594, 392, 600, 405], 1.6, 2.0, 1.3], [[707, 388, 706, 415], 1.6, 2.2, 1.6]],
    ns: [[[690, 508, 695, 540, 715, 562, 735, 580, 742, 592, 728, 620, 715, 645, 706, 640], 2.4, 3.2, 3.0], [[607, 590, 590, 594, 580, 605, 583, 625, 595, 637, 612, 641], 2.8, 3.2, 2.6], [[635, 631, 660, 630], 2.2, 2.4, 2.2]],
    cr: [[[365, 680, 372, 715, 368, 760], 1.8, 2.4, 1.6], [[605, 803, 640, 809, 666, 803], 1.7, 2.2, 1.6], [[348, 530, 347, 565, 356, 600], 0.01, 0.01, 0.01]],
    eyes: [
      { lw: 2.9, out: [462, 445, 478, 432, 510, 425, 545, 430, 572, 447, 577, 468, 555, 475, 520, 477, 483, 471], up: [462, 445, 478, 432, 510, 425, 545, 430, 572, 447], pu: [500, 428, 540, 431, 566, 448, 560, 471, 512, 475, 500, 452] },
      { lw: 2.9, out: [715, 460, 735, 444, 765, 435, 795, 440, 800, 462, 796, 488, 765, 491, 735, 481, 717, 470], up: [715, 460, 735, 444, 765, 435, 795, 440, 802, 462], pu: [745, 446, 780, 438, 797, 452, 792, 488, 760, 490, 746, 470] },
    ],
    bag: [], mouth: [645, 725],
  },
  worried: {
    wr: [[[422, 265, 470, 258, 520, 255, 570, 262, 620, 270, 680, 266, 735, 290], 2.1, 2.8, 1.6], [[378, 320, 430, 312, 480, 300, 520, 292, 560, 298, 620, 308, 665, 312, 718, 318], 2.0, 2.8, 1.5]],
    br: [[[411, 391, 446, 377, 493, 372, 528, 368, 558, 352], 2.6, 3.4, 1.6], [[684, 356, 702, 360, 734, 372, 760, 384, 797, 402], 3.4, 3.0, 1.8]],
    tk: [[[558, 386, 575, 371, 587, 354], 1.0, 1.5, 1.0], [[596, 389, 611, 371, 622, 354], 1.0, 1.5, 1.0], [[658, 365, 669, 383, 678, 398], 1.0, 1.6, 1.0], [[683, 402, 690, 412], 1.1, 1.4, 1.0], [[634, 386, 637, 389], 1.8, 1.8, 1.8], [[569, 404, 572, 407], 1.8, 1.8, 1.8]],
    ns: [[[663, 510, 673, 543, 697, 567, 713, 590, 700, 623, 680, 642, 668, 638], 2.4, 3.2, 3.0], [[580, 597, 560, 600, 550, 617, 560, 633, 583, 638], 2.8, 3.2, 2.6], [[610, 632, 630, 632], 2.2, 2.4, 2.2]],
    cr: [[[376, 449, 394, 452], 1.0, 1.2, 0.9], [[381, 461, 399, 463], 1.0, 1.2, 0.9], [[466, 489, 499, 493, 546, 498], 1.4, 2.0, 1.4], [[472, 524, 511, 515, 547, 500], 1.4, 2.0, 1.4], [[693, 489, 728, 490, 778, 496], 1.4, 2.0, 1.4], [[693, 504, 730, 512, 778, 508], 1.2, 1.6, 1.2], [[335, 680, 342, 715, 338, 760], 1.8, 2.4, 1.6], [[490, 655, 470, 690, 472, 730, 490, 750], 1.5, 1.8, 1.4], [[722, 680, 735, 700, 730, 732], 1.5, 1.8, 1.4]],
    eyes: [
      { lw: 2.6, out: [428, 448, 440, 427, 487, 426, 528, 433, 555, 451, 549, 471, 516, 468, 481, 462, 452, 464, 431, 456], up: [428, 450, 440, 428, 487, 425, 528, 432, 556, 451], pu: [472, 439, 487, 429, 516, 431, 527, 445, 525, 462, 499, 468, 478, 462] },
      { lw: 2.6, out: [688, 474, 699, 454, 740, 441, 778, 439, 782, 448, 778, 468, 752, 477, 722, 476, 699, 477], up: [687, 476, 699, 454, 740, 441, 778, 439, 784, 448], pu: [746, 456, 761, 443, 778, 442, 781, 465, 763, 478, 749, 474] },
    ],
    bag: [{ fill: [419, 484, 446, 477, 493, 480, 534, 484, 540, 498, 511, 506, 458, 506, 428, 498], col: 'rgba(160,118,148,0.5)' }, { fill: [684, 484, 716, 482, 758, 484, 787, 495, 769, 506, 722, 506, 690, 498], col: 'rgba(120,108,160,0.42)' }],
    mouth: [610, 708],
  },
  angry: {
    wr: [[[513, 198, 560, 198, 610, 208, 650, 226, 715, 212], 1.7, 1.8, 1.4], [[478, 240, 540, 235, 600, 255, 650, 272, 700, 262, 755, 252], 1.8, 2.0, 1.4], [[458, 282, 520, 270, 570, 285, 612, 318], 1.7, 1.9, 1.3], [[725, 330, 745, 305, 780, 292], 1.7, 1.8, 1.2]],
    br: [], tk: [], ns: [], cr: [],
    eyes: [
      { out: [464, 427, 480, 404, 515, 391, 556, 390, 590, 402, 611, 427, 600, 450, 574, 466, 542, 470, 505, 460, 478, 445], up: [463, 430, 480, 404, 515, 390, 556, 389, 592, 401, 613, 427], pu: [], pc: [542, 430, 19] },
      { out: [705, 446, 718, 420, 740, 404, 780, 394, 817, 400, 840, 420, 832, 445, 817, 459, 774, 470, 740, 463, 716, 458], up: [704, 447, 718, 420, 740, 403, 780, 393, 817, 399, 842, 421], pu: [], pc: [780, 434, 18] },
    ],
    bag: [], mouth: [640, 710],
  },
};
// panel -> which panel supplies each part of a face (wr, br, tk, ns, cr/bags, eyes, mouth)
interface FaceMix { wr: PK; br: PK; ns: PK; cr: PK; eyes: PK; mouth: PK; mouthKind: string }
const FMIX = (e: string): FaceMix => {
  const all = (k: PK, mk: string): FaceMix => ({ wr: k, br: k, ns: k === 'angry' ? 'sad' : k, cr: k, eyes: k, mouth: k, mouthKind: mk });
  switch (e) {
    case 'smug': case 'smirk': case 'wink': return all('smirk', 'smirk');
    case 'angry': return { ...all('angry', 'scream'), wr: 'angry', ns: 'shock' };
    case 'shock': return all('shock', 'o');
    case 'worried': return all('worried', 'gritted');
    case 'terror': return { wr: 'shock', br: 'worried', ns: 'worried', cr: 'worried', eyes: 'shock', mouth: 'worried', mouthKind: 'scream' };
    case 'sad': case 'cry': return { wr: 'sad', br: 'worried', ns: 'sad', cr: 'worried', eyes: 'sad', mouth: 'sad', mouthKind: 'frown' };
    case 'cold': case 'deadpan': case 'tired': case 'disgust': case 'stare': return { wr: 'sad', br: 'sad', ns: 'sad', cr: 'sad', eyes: 'sad', mouth: 'sad', mouthKind: 'flat' };
    case 'happy': case 'laugh': case 'relieved': case 'love': case 'tongue': return { wr: 'shock', br: 'shock', ns: 'sad', cr: 'sad', eyes: 'sad', mouth: 'sad', mouthKind: 'smile' };
    default: return all('sad', 'flat');
  }
};
const strokes = (c: CanvasRenderingContext2D, k: PK, L: [number[], number, number, number][], col = INKS, ky: PK = k) => { for (const [p, a, b, d] of L) pen(c, sv(ky, p), a, b, d, col); };

// ---- eyes ------------------------------------------------------------------------------------------------------------------------------------------------------
function eyeS(c: CanvasRenderingContext2D, k: PK, e: EyeA, st: HeadSt, far: boolean, ex: string) {
  const out = sv(k, e.out), up = sv(k, e.up), lid = clamp(st.lid, 0, 1), bloodshot = k === 'angry';
  const top = up.reduce((a, p) => Math.min(a, p[1]), 1e9), cx = out.reduce((a, p) => a + p[0], 0) / out.length;
  if (ex === 'wink' && far) { pen(c, up, 2.6, 4, 2.4); return; }
  if (['happy', 'laugh', 'relieved', 'love'].includes(ex)) { const u2 = up.map(([x, y]) => [x, y + 8] as V); pen(c, [u2[0], [lerp(u2[0][0], u2[u2.length - 1][0], 0.5), top - 2], u2[u2.length - 1]], 2.4, 4.2, 2.4); return; }
  if (['closed', 'sleep', 'blink'].includes(ex) || lid > 0.96) { const a0 = up[0], b0 = up[up.length - 1], cy = out.reduce((s, p) => s + p[1], 0) / out.length, a: V = [a0[0], lerp(a0[1], cy, 0.55)], b: V = [b0[0], lerp(b0[1], cy, 0.55)]; pen(c, [a, [lerp(a[0], b[0], 0.5), (a[1] + b[1]) / 2 + 3.2], b], 3, 4.4, 3); return; }
  c.save();
  const terror = ex === 'terror'; if (terror) { const ey = out.reduce((a, p) => a + p[1], 0) / out.length; c.translate(cx, ey); c.scale(1.2, 1.28); c.translate(-cx, -ey); }
  const sq = 1 - lid * 0.92; if (sq < 0.999) { c.translate(0, top); c.scale(1, sq); c.translate(0, -top); }
  const P = smoothPath(out, true);
  c.fillStyle = bloodshot ? '#fff4f1' : '#fff'; c.fill(P);
  c.save(); c.clip(P);
  const gx = clamp(st.gazeX, -1, 1) * 5, gy = clamp(st.gazeY, -1, 1) * 3;
  if (bloodshot) { // red veins from the corners + red rim fade
    c.strokeStyle = 'rgba(190,60,70,.75)'; c.lineWidth = 0.7; c.lineCap = 'round';
    for (const [dx, dy, l] of [[-1, -0.1, 12], [-1, 0.3, 9], [1, -0.2, 11], [1, 0.25, 8], [-0.4, -1, 7], [0.5, 1, 7], [0.1, -1, 6]] as number[][]) { const p0 = out[0], q = pen0(out, dx); c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] - dx * l * 0.9, q[1] + dy * l * 0.5 + (dx === 0 ? 0 : 0)); c.stroke(); void p0; }
  }
  c.fillStyle = INKS;
  if (e.pc) { const [px, py, r] = e.pc, [x, y] = svp(k, px, py); c.beginPath(); c.arc(x + gx, y + gy, r * SK, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x + gx - 2.2, y + gy - 2.4, 1.8, 0, Math.PI * 2); c.fill(); }
  else { c.translate(gx, gy); const pp = sv(k, e.pu), pcx = pp.reduce((a, q) => a + q[0], 0) / pp.length, pcy = pp.reduce((a, q) => a + q[1], 0) / pp.length, ps = terror ? 0.68 : 1; c.fill(smoothPath(pp.map(([x, y]) => [pcx + (x - pcx) * ps, pcy + (y - pcy) * ps] as V), true)); }
  c.restore();
  // lower lid thin, upper lid heavy
  const elw = e.lw ?? 1.5; c.lineJoin = 'round'; c.lineWidth = bloodshot ? 2.6 : elw; c.strokeStyle = INKS; c.stroke(P);
  pen(c, up, bloodshot ? 3.2 : Math.max(2.6, elw * 1.1), bloodshot ? 4.6 : Math.max(4.0, elw * 1.35), bloodshot ? 3.4 : Math.max(3.0, elw * 1.1));
  void cx;
  c.restore();
}
const pen0 = (out: V[], dx: number): V => { let b = out[0]; for (const p of out) if (dx < 0 ? p[0] < b[0] : p[0] > b[0]) b = p; return [b[0], b[1]]; };

// ---- mouths ----------------------------------------------------------------------------------------------------------------------------------------------------
const MDARK = '#150608', MTONGUE = '#dc8f93', MTONGUE_D = '#b45f6a';
/** parametric open mouth at anchor (top lip centre): w half-width, h drop, teeth/tongue amounts; sheet style (heavy outline, black cavity, white teeth rows, pink tongue, glint) */
function openMouth34(c: CanvasRenderingContext2D, ax: number, ay: number, w: number, h: number, upT: number, loT: number, tg: number, rot = 0.12, glint = true) {
  c.save(); c.translate(ax, ay); c.rotate(rot);
  const hu = h * 0.28, hl = h * 0.72, N = 36, pts: V[] = [];
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, sn = Math.sin(a), cs = Math.cos(a); pts.push([w * Math.sign(cs) * Math.pow(Math.abs(cs), 0.8), (sn < 0 ? hu : hl) * Math.sign(sn) * Math.pow(Math.abs(sn), 0.9) + hu]); }
  const P = new Path2D(); pts.forEach((q, i) => (i ? P.lineTo(q[0], q[1]) : P.moveTo(q[0], q[1]))); P.closePath();
  c.fillStyle = MDARK; c.fill(P); c.save(); c.clip(P);
  const top = hu - hu, bot = hu + hl;
  if (tg > 0.02) { c.fillStyle = MTONGUE; c.beginPath(); c.ellipse(w * 0.08, bot - hl * 0.34 * tg + 2, w * (0.5 + 0.25 * tg), hl * (0.28 + 0.4 * tg), 0, 0, Math.PI * 2); c.fill(); pen(c, [[w * 0.08, bot - hl * 0.7 * tg], [w * 0.08, bot - 2]], 1.3, 1.5, 1.0, MTONGUE_D); }
  const row = (y0: number, y1: number, n: number, sg: number) => { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-w - 2, y0); c.lineTo(w + 2, y0); c.lineTo(w + 2, y1); c.quadraticCurveTo(0, y1 + sg * 3, -w - 2, y1); c.closePath(); c.fill(); c.lineWidth = 1.2; c.strokeStyle = INKS; c.beginPath(); c.moveTo(-w - 2, y1); c.quadraticCurveTo(0, y1 + sg * 3, w + 2, y1); c.stroke(); for (let i = 1; i < n; i++) { const x = -w + (2 * w * i) / n; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1 + sg * 1.4); c.stroke(); } };
  if (upT > 0.8) row(top - 2, top + upT, Math.max(4, Math.round(w / 4.2)), 1);
  if (loT > 0.8) row(bot + 2, bot - loT, Math.max(4, Math.round(w / 4.6)), -1);
  c.restore();
  c.lineJoin = 'round'; c.lineWidth = 3.4; c.strokeStyle = INKS; c.stroke(P);
  if (glint && h > 14) { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(w * 0.3, hu + 1.6, w * 0.3, 1.6, 0.0, 0, Math.PI * 2); c.fill(); }
  c.restore();
}
const mpt = (k: PK) => svp(k, PANEL[k].mouth[0], PANEL[k].mouth[1]);
function mouthLine(c: CanvasRenderingContext2D, k: PK, kind: string, st: HeadSt) {
  const [ax, ay] = mpt('sad');
  switch (kind) {
    case 'smirk': penK(c, 'smirk', [440, 680, 455, 692, 490, 700, 540, 708, 590, 712, 640, 716], 2.6, 3.4, 2.0); penK(c, 'smirk', [436, 656, 429, 663, 434, 673], 1.2, 1.6, 1.0); return;
    case 'frown': pen(c, [[ax - 26, ay + 4], [ax - 8, ay - 3], [ax + 14, ay - 2], [ax + 30, ay + 7]], 2.4, 3.4, 2.2); pen(c, [[ax - 6, ay + 12], [ax + 4, ay + 13]], 1.5, 1.8, 1.4); return;
    case 'smile': pen(c, [[ax - 28, ay - 6], [ax - 10, ay + 5], [ax + 14, ay + 5], [ax + 32, ay - 8]], 2.4, 3.4, 2.2); pen(c, [[ax - 33, ay - 12], [ax - 36, ay - 6]], 1.4, 1.6, 1.2); return;
    case 'wobble': pen(c, [[ax - 26, ay + 3], [ax - 14, ay - 2], [ax - 3, ay + 3], [ax + 9, ay - 2], [ax + 20, ay + 3], [ax + 30, ay + 1]], 2.4, 3.0, 2.2); return;
    case 'tongue': pen(c, [[ax - 26, ay - 2], [ax, ay + 4], [ax + 28, ay - 2]], 2.4, 3.4, 2.2); { const tp = new Path2D(); tp.moveTo(ax - 7, ay + 2); tp.lineTo(ax - 8, ay + 14); tp.bezierCurveTo(ax - 8, ay + 24, ax + 10, ay + 24, ax + 10, ay + 14); tp.lineTo(ax + 8, ay + 2); tp.closePath(); c.fillStyle = MTONGUE; c.fill(tp); c.lineWidth = 2.4; c.strokeStyle = INKS; c.stroke(tp); pen(c, [[ax + 1, ay + 6], [ax + 1, ay + 16]], 1.4, 1.6, 1.2, MTONGUE_D); } return;
    case 'o': { const [x, y] = svp('shock', 645, 726); void x; void y; mouthShock(c); return; }
    case 'gritted': mouthWorried(c); return;
    case 'scream': if (canon(st.expr) === 'angry') mouthAngry(c, st); else { const [mx, my] = mpt('sad'); openMouth34(c, mx + 4, my - 8, 25, 40, 8, 6.5, 0.85, 0.1); } return;
    default: penK(c, 'sad', [456, 711, 480, 705, 510, 711, 550, 718, 590, 718, 618, 716, 630, 725], 2.4, 3.4, 2.2); void k; return;
  }
}
function mouthShock(c: CanvasRenderingContext2D) {
  const P = smoothPath(sv('shock', [600, 688, 625, 672, 660, 665, 688, 678, 698, 705, 690, 740, 668, 770, 640, 780, 615, 772, 598, 745, 590, 710]), true);
  c.fillStyle = MDARK; c.fill(P); c.save(); c.clip(P); c.fillStyle = '#dc8f93'; c.fill(smoothPath(sv('shock', [598, 738, 625, 742, 646, 760, 650, 778, 625, 782, 603, 764]), true)); c.restore();
  c.lineWidth = 3.4; c.lineJoin = 'round'; c.strokeStyle = INKS; c.stroke(P);
  c.fillStyle = '#fff'; const [gx, gy] = svp('shock', 658, 677); c.save(); c.translate(gx, gy); c.rotate(-0.2); c.beginPath(); c.ellipse(0, 0, 4.4, 1.6, 0, 0, Math.PI * 2); c.fill(); c.restore();
}
function mouthWorried(c: CanvasRenderingContext2D) {
  const P = smoothPath(sv('worried', [497, 707, 507, 687, 533, 675, 580, 670, 627, 675, 673, 677, 708, 680, 715, 693, 717, 717, 710, 733, 673, 743, 613, 745, 553, 743, 513, 738, 499, 723]), true);
  c.fillStyle = '#fff'; c.fill(P); c.save(); c.clip(P);
  for (const x of [547, 597, 640, 677, 703]) pen(c, sv('worried', [x, 668, x, 756]), 1.3, 1.5, 1.3);
  pen(c, sv('worried', [494, 713, 560, 717, 640, 711, 720, 712]), 1.3, 1.5, 1.3);
  c.restore(); c.lineWidth = 3.2; c.lineJoin = 'round'; c.strokeStyle = INKS; c.stroke(P);
  penK(c, 'worried', [600, 767, 625, 773, 652, 768], 1.5, 1.9, 1.5);
}
function teethRow(c: CanvasRenderingContext2D, pts: V[], n: number, h: number, up: boolean) { // chunky rounded teeth along a polyline, black gaps between (sheet style)
  const sp = samples(pts, 60);
  for (let i = 0; i < n; i++) {
    const t0 = (i + 0.06) / n, t1 = (i + 0.94) / n, a = sp[Math.round(t0 * 60)], b = sp[Math.round(t1 * 60)], w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const hh = h * (0.88 + 0.12 * Math.sin(i * 2.3 + 1)), sg = up ? 1 : -1, r = Math.min(w * 0.42, hh * 0.45);
    const p = new Path2D(); p.moveTo(a[0], a[1] - sg * 3); p.lineTo(b[0], b[1] - sg * 3); p.lineTo(b[0], b[1] + sg * (hh - r)); p.quadraticCurveTo(b[0], b[1] + sg * hh, b[0] - r, b[1] + sg * hh); p.lineTo(a[0] + r, a[1] + sg * hh); p.quadraticCurveTo(a[0], a[1] + sg * hh, a[0], a[1] + sg * (hh - r)); p.closePath();
    c.fillStyle = '#fbfbf8'; c.fill(p); c.lineWidth = 1.3; c.lineJoin = 'round'; c.strokeStyle = INKS; c.stroke(p);
  }
}
function mouthAngry(c: CanvasRenderingContext2D, st: HeadSt) {
  const k: PK = 'angry', P = smoothPath(sv(k, [532, 640, 534, 690, 552, 748, 582, 798, 620, 819, 680, 814, 730, 789, 748, 742, 751, 672, 736, 626, 690, 606, 640, 601, 578, 606]), true);
  c.fillStyle = '#0a0304'; c.fill(P); c.save(); c.clip(P);
  c.fillStyle = '#c47f80'; c.fill(smoothPath(sv(k, [538, 722, 575, 705, 630, 702, 680, 716, 692, 742, 660, 768, 600, 774, 556, 755]), true));
  pen(c, sv(k, [600, 718, 612, 738, 618, 760]), 1.3, 1.6, 1.1, '#8a3f48'); pen(c, sv(k, [545, 745, 570, 760]), 1.2, 1.4, 1.0, '#a85d62');
  teethRow(c, sv(k, [574, 612, 620, 618, 670, 620, 720, 614, 744, 604]), 6, 12.5, true);
  teethRow(c, sv(k, [556, 790, 600, 782, 650, 786, 700, 782, 730, 774]), 6, 12, false);
  c.restore();
  c.lineWidth = 3.8; c.lineJoin = 'round'; c.strokeStyle = INKS; c.stroke(P);
  void st;
}

// ---- sweat, beard, anger marks ---------------------------------------------------------------------------------------------------------------------------
const DROPC = '#4f86b5';
function drop34(c: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, leaf: boolean) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); const p = new Path2D();
  if (leaf) { p.moveTo(-10, 5); p.bezierCurveTo(-6, -4, 6, -5, 12, -3); p.bezierCurveTo(8, 3, 0, 7, -10, 5); p.closePath(); }
  else { p.moveTo(-2, -15); p.bezierCurveTo(-1, -9, 5, -5, 5, 1); p.bezierCurveTo(5, 7, 2, 10, -1, 10); p.bezierCurveTo(-4, 10, -6, 7, -6, 3); p.bezierCurveTo(-6, -1, -4, -3, -3, -6); p.bezierCurveTo(-5, -9, -5, -12, -2, -15); p.closePath(); }
  c.fillStyle = 'rgba(176,206,232,.55)'; c.fill(p); c.lineWidth = 1.7 / s; c.lineJoin = 'round'; c.strokeStyle = DROPC; c.stroke(p); c.restore();
}
const SWEAT: [number, number, number, number, boolean][] = [[430, 195, 1, 0, false], [552, 130, 1, 0, false], [652, 200, 1, 0, false], [275, 300, 1.25, 0.08, false], [340, 385, 1.2, 0.06, false], [242, 432, 1, 0, false], [398, 572, 1.05, 0, false], [778, 582, 0.9, 0, false], [148, 162, 1.0, 0.3, true], [100, 258, 1.1, -0.1, true], [100, 415, 0.9, -1.0, true], [805, 128, 1.0, -0.5, true], [897, 387, 0.9, 1.0, true]];
function sweat34(c: CanvasRenderingContext2D, amt: number) {
  const n = Math.min(SWEAT.length, Math.ceil(amt * SWEAT.length));
  const ord = [0, 3, 8, 4, 1, 11, 2, 6, 9, 5, 12, 7, 10];
  for (let i = 0; i < n; i++) { const d = SWEAT[ord[i]], [x, y] = svp('worried', d[0], d[1]); drop34(c, x, y, d[2] * 0.62, d[3], d[4]); }
}
const JAW = [250, 530, 247, 560, 255, 600, 266, 640, 290, 685, 340, 737, 400, 790, 450, 825, 500, 838, 555, 838, 600, 825, 650, 798, 690, 765, 720, 705, 745, 650, 763, 570];
// angry: the open mouth drops the jaw; the stitched beard IS the jaw line (sheet panel 2 coords)
const JAW_ANGRY = [354, 532, 354, 580, 360, 630, 380, 678, 410, 722, 448, 768, 492, 815, 540, 858, 590, 885, 640, 890, 690, 884, 735, 855, 775, 805, 806, 745, 832, 688, 852, 650];
/** dense spiky beard along the jaw (sheet: short crossing ink hairs that stitch the jawline into a saw edge, a little longer under the chin) */
function beard34(c: CanvasRenderingContext2D, k: PK, dens: number, jaw: number[] = JAW) {
  const J = samples(sv(k, jaw), Math.round(70 * dens + 14)), ctr: V = svp(k, 560, 560), n = J.length;
  c.lineCap = 'round'; c.strokeStyle = INKS; c.fillStyle = INKS;
  const zig: V[] = [];
  for (let i = 0; i < n; i++) {
    const [px, py] = J[i], a = J[Math.max(0, i - 1)], b = J[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L; let nx = ty, ny = -tx; if (nx * (px - ctr[0]) + ny * (py - ctr[1]) < 0) { nx = -nx; ny = -ny; }
    const u = i / (n - 1), env = Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.45), chin = Math.exp(-Math.pow((u - 0.55) / 0.22, 2)), k1 = (i * 7 + 3) % 5;
    zig.push([px + nx * (i % 2 ? 3.2 : -2.6), py + ny * (i % 2 ? 3.2 : -2.6)]);
    const rnd = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1, len = (6.0 + 3.5 * chin + 4.5 * rnd) * env * (0.7 + 0.3 * dens), lean = (rnd > 0.72 ? -1 : 1) * (0.5 + 0.3 * ((k1 % 3) / 2));
    const ox = nx * Math.cos(lean) - ny * Math.sin(lean), oy = nx * Math.sin(lean) + ny * Math.cos(lean);
    c.lineWidth = 2.0 + 0.4 * env; c.beginPath(); c.moveTo(px - ox * 5 * env, py - oy * 5 * env); c.lineTo(px + ox * len, py + oy * len); c.stroke();
    if (dens > 0.6 && i % 4 === 1 && u > 0.1 && u < 0.9) { const d1 = 8 + ((i * 5) % 4) * 3, ln = (i % 2 ? 0.5 : -0.5), qx = nx * Math.cos(ln) - ny * Math.sin(ln), qy = nx * Math.sin(ln) + ny * Math.cos(ln); c.lineWidth = 0.9; c.beginPath(); c.moveTo(px - nx * d1, py - ny * d1); c.lineTo(px - nx * d1 + qx * 3.5, py - ny * d1 + qy * 3.5); c.stroke(); }
  }
  c.lineWidth = 2.0; c.beginPath(); zig.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.stroke();
}
function angryJawErase(c: CanvasRenderingContext2D) { // the open mouth drops the jaw: hide the head outline's neutral jaw line, the stitched beard is the new jaw
  const up = sv('sad', JAW).map(([x, y]) => [x, y - 7] as V), dn = sv('angry', JAW_ANGRY);
  const pl = [...samples(up, 40), ...samples(dn, 40).reverse()]; c.fillStyle = '#fff'; c.beginPath(); pl.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); c.fill();
}
function angryBase(c: CanvasRenderingContext2D) { // sockets, cheek flush, brown tension lines, anger cross (under the line art)
  const k: PK = 'angry';
  c.fillStyle = 'rgba(176,112,124,0.42)'; c.fill(smoothPath(sv(k, [438, 410, 452, 378, 500, 370, 560, 385, 612, 410, 618, 452, 598, 490, 560, 515, 505, 520, 462, 508, 436, 465]), true)); c.fill(smoothPath(sv(k, [696, 430, 708, 392, 755, 376, 812, 372, 852, 392, 864, 436, 848, 486, 812, 506, 760, 502, 714, 480]), true));
  c.fillStyle = 'rgba(120,72,92,0.38)'; c.fill(smoothPath(sv(k, [462, 462, 520, 474, 580, 468, 606, 455, 598, 490, 560, 514, 505, 518, 470, 500]), true)); c.fill(smoothPath(sv(k, [708, 462, 770, 478, 830, 470, 852, 450, 846, 486, 812, 506, 760, 502, 724, 484]), true));
  c.fillStyle = 'rgba(205,130,140,0.42)'; c.fill(smoothPath(sv(k, [425, 545, 447, 548, 462, 620, 458, 706, 447, 709, 432, 625]), true)); c.fill(smoothPath(sv(k, [806, 540, 832, 548, 830, 625, 817, 656, 806, 640]), true));
  c.fillStyle = 'rgba(214,150,156,0.3)'; c.fill(smoothPath(sv(k, [616, 520, 656, 514, 676, 545, 656, 575, 621, 560]), true));
  const col = 'rgb(140,84,98)';
  for (const [p, a, b, d] of PANEL.angry.wr) pen(c, sv(k, p), a, b, d, col);
  for (const p of [[378, 222, 362, 248, 369, 272, 396, 292], [384, 222, 394, 243, 385, 263], [318, 312, 345, 298, 378, 300, 402, 290], [352, 332, 360, 316, 376, 306]]) pen(c, sv(k, p), 1.4, 1.7, 1.2, col);
  pen(c, sv(k, [412, 330, 420, 345, 418, 360]), 1.2, 1.5, 1.0, col); pen(c, sv(k, [398, 432, 412, 436, 400, 448]), 1.3, 1.5, 1.2, col);
}
function angryLines(c: CanvasRenderingContext2D) { // heavy under-eye bags, brows, nose, snarl lines (over the eyes)
  const k: PK = 'angry';
  for (const p of [[472, 438, 490, 456, 525, 464, 565, 463, 598, 452], [715, 448, 735, 462, 775, 470, 815, 466, 836, 450], [472, 470, 505, 482, 555, 490, 596, 478], [696, 462, 730, 482, 775, 490, 820, 485, 850, 466]]) pen(c, sv(k, p), 2.6, 3.6, 2.4);
  for (const p of [[482, 496, 520, 508, 568, 506, 592, 494], [716, 492, 760, 504, 806, 500, 836, 488], [500, 514, 540, 522, 575, 516], [735, 512, 775, 518, 815, 512]]) pen(c, sv(k, p), 1.5, 2.0, 1.4);
  c.fillStyle = INKS;
  c.fill(smoothPath(sv(k, [449, 344, 486, 331, 524, 337, 567, 356, 605, 381, 630, 394, 636, 412, 612, 404, 592, 403, 555, 381, 524, 362, 480, 356, 449, 361, 441, 352]), true));
  c.fill(smoothPath(sv(k, [705, 392, 740, 378, 790, 352, 835, 335, 858, 338, 862, 352, 830, 358, 790, 375, 752, 398, 724, 425, 707, 436, 700, 410]), true));
  for (const p of [[625, 393, 642, 386, 650, 410, 636, 424], [655, 325, 666, 350], [670, 328, 678, 352], [600, 340, 612, 362], [706, 330, 700, 352]]) pen(c, sv(k, p), 1.4, 1.8, 1.2);
  // nose bulb + underside + snarl lines
  pen(c, sv(k, [632, 510, 614, 506, 602, 520, 606, 540, 624, 551, 646, 550]), 2.8, 3.6, 3.0); pen(c, sv(k, [572, 562, 610, 574, 650, 582, 690, 574, 722, 548, 738, 520]), 3.0, 3.6, 2.6); pen(c, sv(k, [690, 498, 700, 545, 716, 580, 742, 602]), 2.2, 3.0, 2.4); pen(c, sv(k, [660, 600, 690, 606, 720, 598]), 1.6, 2.0, 1.4);
  pen(c, sv(k, [600, 496, 610, 512]), 1.4, 1.6, 1.2); pen(c, sv(k, [696, 600, 712, 612]), 1.4, 1.6, 1.2);
  pen(c, sv(k, [585, 553, 556, 584, 540, 620]), 2.0, 2.8, 2.2); pen(c, sv(k, [700, 553, 736, 580, 756, 620, 765, 690]), 2.2, 2.8, 2.0);
  pen(c, sv(k, [500, 520, 498, 560, 478, 600]), 1.3, 1.5, 1.2); pen(c, sv(k, [354, 530, 352, 560, 362, 610]), 2.4, 3.2, 2.4); pen(c, sv(k, [372, 682, 380, 720, 372, 765]), 1.8, 2.4, 1.6);
  pen(c, sv(k, [640, 842, 662, 838, 686, 842]), 1.4, 1.8, 1.3);
}

// ---- silhouette in the sheet frame (reference silhouette for this module; the head role's silhouette must share the frame) -----------------------------
const SIL_L = [0, 928, 30, 913, 70, 896, 100, 881, 130, 832, 155, 777, 170, 722, 173, 672, 168, 630, 155, 586, 130, 541, 108, 491, 96, 431, 96, 371, 102, 311, 115, 252, 135, 202, 165, 156, 200, 123, 250, 98, 300, 71, 340, 63, 382, 61, 430, 63, 480, 71, 525, 83, 565, 103, 620, 141, 670, 186, 708, 236, 735, 291, 752, 351, 760, 411, 752, 456, 756, 501, 760, 546, 754, 601, 741, 641, 721, 676, 698, 716, 688, 761, 666, 786, 630, 816, 590, 832, 555, 838];
const SIL_R = [555, 838, 558, 862, 574, 884, 610, 891, 670, 897, 730, 905, 775, 911];
function sil34_unused(c: CanvasRenderingContext2D, skin: string, angry = false) {
  const k: PK = 'sad', L = samples(sv(k, SIL_L), 170), R = samples(sv(k, SIL_R), 24);
  const open = new Path2D(); L.forEach((q, i) => (i ? open.lineTo(q[0], q[1]) : open.moveTo(q[0], q[1]))); R.forEach((q) => open.lineTo(q[0], q[1]));
  const f = new Path2D(open); const e = svp(k, 800, 1000), s = svp(k, -40, 1000); f.lineTo(e[0], e[1]); f.lineTo(s[0], s[1]); f.closePath();
  c.fillStyle = skin; c.fill(f);
  c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = 3.8; c.strokeStyle = INKS; c.stroke(open);
  // jaw / cheek line, neck + trapezius details
  if (!angry) pen(c, sv(k, [250, 530, 247, 560, 255, 600, 266, 640, 290, 685, 340, 737, 400, 790, 450, 825, 500, 838, 555, 838]), 3.2, 3.8, 3.4);
  pen(c, sv(k, [186, 891, 206, 886, 226, 861, 250, 836, 272, 829]), 2.6, 3.2, 2.2); pen(c, sv(k, [468, 856, 480, 876, 498, 889]), 1.8, 2.2, 1.6);
  pen(c, sv(k, [340, 937, 372, 933, 402, 951]), 1.6, 2.0, 1.4); pen(c, sv(k, [440, 946, 470, 941, 490, 944]), 1.4, 1.8, 1.4);
}

// ---- the 3/4 face --------------------------------------------------------------------------------------------------------------------------------------------
const F34 = { sx: 0.8747, sy: 0.9782, tx: 14.8, ty: -2.8 };
function face34(c: CanvasRenderingContext2D, st: HeadSt) {
  const ex0 = canon(st.expr), mk0 = st.mouth !== 'none' ? st.mouth : '', ex = ex0 === 'worried' && (mk0 === 'scream' || (st.talk > 0.5 && st.sweat > 0.5)) ? 'terror' : ex0, mix = FMIX(ex), mk = st.mouth !== 'none' ? st.mouth : mix.mouthKind;
  const A = PANEL, shift = -((st.brow ?? 0) + ((st.browL?.[0] ?? 0) + (st.browR?.[0] ?? 0)) * 0.5) * 0.5;
  // 1. soft colour under the line art
  if (ex === 'angry') angryJawErase(c);
  if (mix.cr === 'angry' || mix.eyes === 'angry') angryBase(c);
  for (const g of A[mix.cr === 'angry' ? 'sad' : mix.cr].bag) { c.fillStyle = g.col; c.fill(smoothPath(sv(mix.cr === 'angry' ? 'sad' : mix.cr, g.fill), true)); }
  // 2. forehead wrinkles, brows
  c.save(); c.translate(0, shift * 0.35); if (mix.wr !== 'angry') strokes(c, mix.wr, A[mix.wr].wr); c.restore();
  c.save(); c.translate(0, shift);
  if (mix.br !== 'angry') { strokes(c, mix.br, A[mix.br].br); strokes(c, mix.br, A[mix.br].tk); }
  c.restore();
  // 3. eyes + bag lines
  const wob = ['happy', 'laugh', 'relieved', 'love'].includes(ex);
  if (mix.cr !== 'angry') { strokes(c, mix.cr, A[mix.cr].cr.filter((s) => s[1] > 0.05 && !(s[0][0] > 255 && s[0][0] < 300 && s[0][1] > 650))); }
  eyeS(c, mix.eyes, A[mix.eyes].eyes[0], st, false, ex); eyeS(c, mix.eyes, A[mix.eyes].eyes[1], st, true, ex);
  if (mix.eyes === 'angry' || mix.cr === 'angry') angryLines(c);
  void wob;
  // 4. nose
  if (mix.ns !== 'angry' && mix.br !== 'angry') strokes(c, mix.ns, A[mix.ns].ns);
  else if (mix.br === 'angry' && ex !== 'angry') strokes(c, 'sad', A.sad.ns);
  // 5. mouth (native art, or parametric viseme)
  const t = clamp(st.talk, 0, 1);
  if (t > 0.04 && mk !== 'hide') {
    const e = t * t * (3 - 2 * t), anchor = mpt(ex === 'smug' || ex === 'smirk' || ex === 'wink' ? 'smirk' : 'sad'), big = mk === 'scream' ? 1.25 : 1;
    const w = (9 + 17 * Math.pow(t, 0.8)) * big * st.mouthW, h = (3 + 34 * e) * big;
    openMouth34(c, anchor[0] + 2, anchor[1] - 6, w, h, clamp((t - 0.32) * 26, 0, 8.5), clamp((t - 0.8) * 40, 0, 7), clamp((t - 0.5) * 2.2, 0, 1), 0.1);
  } else if (mk !== 'hide') mouthLine(c, mix.mouth, mk, st);
  // 6. beard, sweat, tears, blush
  if (ex === 'angry') beard34(c, 'angry', 1.0, JAW_ANGRY); else if (st.stubble) beard34(c, 'sad', 0.65);
  const sw = Math.max(st.sweat, ex === 'worried' ? 0.8 : ex === 'terror' ? 1 : 0); if (sw > 0.01) sweat34(c, sw);
  const tr = Math.max(st.tear, ex === 'cry' ? 1 : 0);
  if (tr > 0.02) for (const k2 of [0, 1] as const) { const e0 = A.sad.eyes[k2], [x0, y0] = svp('sad', k2 ? 640 : 440, 482), ln = 8 + tr * 26, sd = k2 ? 1 : -1; void e0;
    const p = new Path2D(); p.moveTo(x0 - 2, y0); p.quadraticCurveTo(x0 + sd * 4, y0 + ln * 0.55, x0 + sd * 5, y0 + ln); p.arc(x0 + sd * 5, y0 + ln + 2, 3, Math.PI, 0, true); p.quadraticCurveTo(x0 + sd * 4 + 2, y0 + ln * 0.55, x0 + 2, y0); p.closePath(); c.fillStyle = 'rgba(176,206,232,.7)'; c.fill(p); c.lineWidth = 1.7; c.strokeStyle = DROPC; c.stroke(p); }
  if (st.blush > 0.02) { c.fillStyle = `rgba(236,120,128,${clamp(st.blush, 0, 1) * 0.4})`; for (const [bx, by] of [[470, 590], [680, 560]]) { const [x, y] = svp('sad', bx, by); c.beginPath(); c.ellipse(x, y, 16, 9, 0, 0, Math.PI * 2); c.fill(); } }
}


// ---- three-quarter head (yaw 1, facing +x). Hand-authored from the sheet's 3/4 head panel: every point below is a sheet-pixel coordinate read off a measurement grid of that panel
// (x 623..731, y 26..150), mapped to head-local units by m34 (chin line y=0, skull centre x~5). Lines keep the sheet's wobble and its varying weight (outline 2.5px, wrinkles 1.3px, nose/mouth 2px).
export const LAST_HEAD: { st: HeadSt | null } = { st: null };
export const drawHeadTest = (c: CanvasRenderingContext2D, st: HeadSt, headOnly = false) => headWojak(c, st, headOnly);
const AX34 = 665, AY34 = 150, KX34 = 1 / 0.53, KY34 = 1 / 0.485; // sheet px -> local units (the 3/4 head is drawn at 0.97 x 0.9 of headS)
const m34 = (x: number, y: number): V => [(x - AX34) * KX34, (y - AY34) * KY34];
const pl34 = (pts: number[][], closed = false): Path2D => smoothPath(pts.map((q) => m34(q[0], q[1])), closed);
const O34 = [[627.8,155.8],[630.5,151.8],[632.2,147.8],[634.2,143.8],[635,139.8],[636.2,135.8],[637.2,131.8],[637.5,127.8],[637.5,123.8],[637.5,119.8],[637.2,115.8],[636.2,111.8],[634.2,107.8],[631.8,103.8],[629.8,99.8],[628.5,95.8],[627.2,91.8],[625.8,87.8],[625,83.8],[624.8,79.8],[625,75.8],[625.5,71.8],[626,67.8],[627.2,63.8],[627.8,59.8],[628.5,55.8],[630.8,51.8],[631.5,47.8],[633.8,43.8],[637,39.8],[640,36],[644,34],[648,32.8],[652,30.8],[656,28.2],[660,26.8],[664,26.5],[668,26.2],[672,26],[676,26],[680,26],[684,26.5],[688,27.2],[692,28.5],[696,30],[700,31.8],[704,34.8],[708,38],[712,41],[716,44.8],[719.2,48.8],[721.5,52.8],[723.2,56.8],[724.2,60.8],[724.5,64.8],[725.8,68.8],[727.2,72.8],[728,76.8],[728.8,80.8],[729,84.8],[728,88.8],[728.5,92.8],[729.8,96.8],[730.8,100.8],[731,104.8],[730.5,108.8],[729,112.8],[727.2,116.8],[725.2,120.8],[723,124.8],[721,128.8],[720,132.8],[719,136.8],[715.2,140.2],[712.8,144.2],[708.8,146.8],[704.8,149],[700.8,150],[696.8,149.8],[692.8,150],[688.8,149.5],[684.8,148.2],[680.8,146.5],[676.8,143.5],[672.8,139.8],[668.8,136.5],[664.8,133],[660.8,129.2],[657,125.2],[653.8,121.2],[651.8,117.2],[650.8,113.2],[649.2,109.2],[649.2,105.2],[649.5,101.2]];
const NAPE_I = 7; // O34[NAPE_I] = (637.5,127.8): where the skull's back line turns into the neck (dressed figures stop the outline here, the body's neck column continues it)
const NEAR_EYE = [[668, 85.4], [670, 84.4], [676, 84.2], [679.5, 85.2], [684.4, 87.9], [685.3, 89.2], [685.2, 90.8], [684, 91.9], [672, 92], [669.4, 90.6], [667.7, 88.9], [667.5, 87]];
const FAR_EYE = [[708, 88.6], [709.6, 86.8], [714.5, 85.8], [719.6, 86], [720.4, 88.5], [720.2, 93], [718, 93], [714.5, 92.9], [709.8, 92.1], [708, 90.6]];
const SHEET_EXPR = new Set(['neutral', 'cold', 'deadpan', 'tired', 'stare']);
function eye34(c: CanvasRenderingContext2D, pts: number[][], cx: number, cy: number, px: number, py: number, pr: number, st: HeadSt, glint: boolean) {
  const lid = clamp(st.lid, 0, 1), sc = st.eyeScale, tk = canon(st.expr) === 'tired' ? 0.8 : 1;
  const mp = pts.map((q): V => { const [x, y] = m34(q[0], q[1]), [ox, oy] = m34(cx, cy); return [ox + (x - ox) * sc, oy + (y - oy) * sc * tk * (1 - lid * 0.85)]; });
  const path = smoothPath(mp, true, 0.9);
  c.fillStyle = '#fff'; c.fill(path); c.save(); c.clip(path);
  const [gx, gy] = m34(px + clamp(st.gazeX, -1, 1) * 2, py + clamp(st.gazeY, -1, 1) * 1.5), [ox, oy] = m34(cx, cy);
  c.fillStyle = INK; c.beginPath(); c.ellipse(gx, oy + (gy - oy) * sc, pr * KX34 * sc, pr * 0.78 * KY34 * sc * (1 - lid * 0.85), 0, 0, Math.PI * 2); c.fill(); c.restore();
  stroke(c, path, 3.4);
  if (glint) { const [hx, hy] = m34(px + pr * 0.66, py + 1.6); c.fillStyle = '#fff'; c.beginPath(); c.arc(hx, oy + (hy - oy) * sc, 1.9, 0, Math.PI * 2); c.fill(); }
}
function head34(c: CanvasRenderingContext2D, st: HeadSt, skin: string, m: HeadSt, headOnly = false) {
  const lw = 4.7;
  const body = headOnly ? O34.slice(NAPE_I) : O34;
  c.fillStyle = skin; c.lineJoin = 'round';
  if (headOnly) { // dressed: the neck is part of the head here (nape line + throat down to the collar); the garment's collar is drawn over its lower edge
    c.fill(pl34([[637.5, 127.8], [633, 142], [628.5, 155], [628, 158], [632, 156], [650, 156], [680, 156], [698, 156], [700.5, 150], [690, 147], [660, 122], [650, 99], [641, 108]], false)); stroke(c, pl34([[637.5, 127.8], [635, 139.8], [632.2, 147.8], [629, 156], [627, 156]]), lw);
    stroke(c, pl34([[698.7, 150.2], [699.6, 156], [700, 156]]), lw * 0.9);
  }
  c.fill(pl34(body, true));
  stroke(c, pl34(body), lw);
  if (!headOnly) { // nape runs on into the trapezius (left shoulder line) + throat line and right trapezius, as on the sheet
    stroke(c, pl34([[627.8, 155.8], [624.5, 159.2], [620.5, 160.8]]), lw);
    stroke(c, pl34([[698.7, 150.2], [699.6, 154], [702, 157.6], [708, 160], [714, 162.5]]), lw * 0.9);
    stroke(c, pl34([[640, 160.2], [642.8, 158.5], [645, 155.5], [647, 152.5], [649.8, 150.2], [652.5, 149.2]]), 3.2); // neck tendon
    stroke(c, pl34([[685.2, 154.5], [685.5, 156], [686.5, 157.5], [688.5, 159.5]]), 3);
  }
  // face: authored in the sheet frame (see face34), mapped into this head's local frame (fit to its outline, chamfer 0.35px)
  c.save(); c.translate(F34.tx, F34.ty); c.scale(F34.sx, F34.sy); face34(c, st); c.restore();
}
// ------------------------------------------------------------------------------------------------ front head (yaw 0): hand-authored from the sheet's front panel
// Units: head-local, chin line = 0, y up = negative, centre x = 0. Control points are read off a measurement grid of the sheet's front head (1 sheet px = 1.96u):
// the head is 245u tall to the crown and 180u at its widest (temples y=-150..-126), pinches to a 126u cheek/neck at y=-30 and flares into the trapezius below the jaw.
const lineP = (a: V[], n = 40): Path2D => { const sp = samples(a, n), p = new Path2D(); sp.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); return p; };
const hfLine = (c: CanvasRenderingContext2D, a: V[], lw: number, col = INK, n = 40) => stroke(c, lineP(a, n), lw, col);

// sheet pixel -> head-local units (0.54 px per unit, crown at -244, centre x = 393.5); every front-head feature below is authored in SHEET PIXELS read off the front panel
const SPX = 0.54, HY = (py: number) => (py - 24) / SPX - 244, HX = (px: number) => (px - 393.5) / SPX;
const sp = (px: number, py: number): V => [HX(px), HY(py)];
const spl = (a: number[][]): V[] => a.map(([x, y]) => sp(x, y));
/** variable-width line: round stamps along a smooth path, width w(t) (units); gives the sheet's pressure/taper character */
function vline(c: CanvasRenderingContext2D, pts: V[], w: (t: number) => number, n = 60, col = INK) {
  const s = samples(pts, n); c.fillStyle = col; c.beginPath();
  const m = s.length; for (let i = 0; i < m; i++) { const r = Math.max(0.3, w(i / (m - 1)) / 2); for (let k = 0; k < 3; k++) { const q = i < m - 1 ? k / 3 : 0, x = lerp(s[i][0], s[Math.min(i + 1, m - 1)][0], q), y = lerp(s[i][1], s[Math.min(i + 1, m - 1)][1], q); c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); } }
  c.fill();
}
const taper = (w: number, a = 0.35, b = 0.35, wob = 0.12) => (t: number) => w * (1 - wob + wob * Math.sin(t * 17.3 + w)) * Math.min(1, 0.3 + t / a * 0.7, 0.3 + (1 - t) / b * 0.7);

function headWojakFront(c: CanvasRenderingContext2D, st: HeadSt, m: HeadSt, headOnly = false) {
  const skin = '#fff';
  // ---- ONE silhouette (stroke centre line read off the sheet): domed skull, lumpy temples, cheek taper into a short thick neck, trapezius sweep. Jaw is an inner line, as on the sheet.
  const Lh: V[] = [[-83, -151], [-83, -137], [-83, -129], [-81, -122], [-80, -114], [-79, -105], [-79, -96], [-78, -88], [-74, -77], [-70, -70], [-66, -63], [-62, -55], [-59, -48], [-59, -40], [-60, -33], [-61, -25], [-64, -18], [-68, -11], [-73, -3], [-83, 4], [-96, 12], [-108, 19], [-117, 26], [-123, 34], [-127, 41], [-130, 49], [-133, 56], [-135, 63]];
  const Rh: V[] = [[83, -151], [83, -137], [83, -129], [81, -122], [79, -114], [78, -106], [79, -98], [78, -90], [76, -82], [73, -75], [70, -68], [66, -61], [62, -54], [59, -47], [58, -40], [59, -33], [61, -25], [63, -18], [67, -11], [72, -3], [81, 4], [94, 12], [107, 19], [115, 26], [121, 34], [125, 41], [128, 49], [131, 56], [133, 63]];
  const crownL: V[] = [[-33, -237], [-45, -230], [-55, -223], [-63, -216], [-69, -208], [-73, -200], [-76, -192], [-78, -184], [-79, -177], [-79.5, -172], [-80.5, -166], [-83, -159]];
  const crownR: V[] = [[33, -237], [45, -230], [55, -223], [63, -216], [69, -208], [72, -200], [75, -192], [77, -184], [79, -177], [79.5, -172], [80.5, -166], [81, -159], [82, -151]];
  const YC = headOnly ? 15 : 1; // bare: the head's outline hands over to the torso's trapezius at local y = YC (same curve, so no seam)
  // dressed: the cheeks taper into a real neck (about two thirds of the head's width, straight sides) that runs down inside the shirt collar; the garment's shoulders do the flaring
  const NL: V[] = headOnly ? [[-60, -33], [-56, -24], [-53, -12], [-52, 6], [-52, 15]] : [], NR: V[] = headOnly ? [[59, -33], [55, -24], [52, -12], [51, 6], [51, 15]] : [];
  const cutY = headOnly ? -34 : YC;
  const pts: V[] = [...[...Lh.filter((q) => q[1] <= cutY), ...NL].reverse(), ...crownL.slice().reverse(), [-15, -243], [0, -244], [15, -243], ...crownR, ...Rh.filter((q) => q[1] <= cutY), ...NR];
  const sil = samples(pts, 260);
  const open = new Path2D(); sil.forEach((q, i) => (i ? open.lineTo(q[0], q[1]) : open.moveTo(q[0], q[1])));
  const OW = 4.7;
  if (false) { // (old closed-chin 'mask' variant, removed: the dressed head now uses the same open silhouette as the bare head, down to the collar)
    const keep = sil.filter((q) => q[1] <= -27), chin = samples([[60, -28], [50, -17], [26, -7], [2, -4], [-22, -7], [-46, -17], [-63, -28]], 30);
    const hp = new Path2D(); [...keep, ...chin.slice(1)].forEach((q, i) => (i ? hp.lineTo(q[0], q[1]) : hp.moveTo(q[0], q[1]))); hp.closePath();
    c.fillStyle = skin; c.fill(hp); c.lineJoin = 'round'; stroke(c, hp, OW);
  } else {
    const fillP = new Path2D(open); fillP.lineTo(sil[sil.length - 1][0], YC + 2); fillP.lineTo(sil[0][0], YC + 2); fillP.closePath();
    c.fillStyle = skin; c.fill(fillP);
    vline(c, sil, (t) => { const e = Math.min(t, 1 - t), k = Math.min(1, e / 0.06); return (OW * (1 + 0.1 * Math.sin(t * 41) - 0.12 * Math.sin(t * 7.3))) * lerp(0.94, 1, k) - (1 - k) * 0.2; }, 260);
  }
  // jaw sweep (inner line under the mouth, free ends inside the cheeks; thicker at the ends of the swing like the sheet)
  vline(c, spl([[368.5, 135.5], [374, 141.5], [382, 146.5], [394, 148.8], [405, 147.5], [413, 142.5], [418.5, 135.5]]), (t) => 3.6 * (0.7 + 0.5 * Math.sin(Math.PI * t) ** 0.5) * (1 + 0.08 * Math.sin(t * 23)));
  if (!headOnly) { // neck tendons (thin)
    vline(c, spl([[374.5, 151.3], [368.8, 155.2], [364.5, 161.7]]), taper(2.6, 0.5, 0.5, 0.08), 20); vline(c, spl([[412.5, 152.8], [418, 156.2], [422.5, 161.7]]), taper(2.6, 0.5, 0.5, 0.08), 20);
  }
  // forehead wrinkles (sketchy, thin, lift with the brows)
  c.save(); c.translate(0, -(st.brow ?? 0) * 0.35);
  vline(c, spl([[369.2, 57.1], [379, 55.4], [388.1, 55], [393, 56], [401.4, 57.1], [410.5, 57.8], [418.2, 59.2]]), taper(3, 0.3, 0.45, 0.25), 30);
  vline(c, spl([[366, 66.6], [374.1, 64.5], [382.5, 62], [390.2, 61], [396.5, 62.4], [404.2, 64.5], [414, 64.8], [420.3, 65.5]]), taper(3.2, 0.3, 0.2, 0.15), 30);
  c.restore();
  // brows + eyes + bags + nose + mouth + extras: the expression system (eye/brow/mouth/eyeBags/extrasW) owns the expression; the neutral drawing follows the sheet
  const br = exprBrows(st, 'wojak');
  const EX = 39.5, EY = -132;
  frontBags(c, -EX, EY, 1, st); frontBags(c, EX, EY, -1, st);
  const bl = -(br.l[0] + st.brow + st.browL[0]), brr = -(br.r[0] + st.brow + st.browR[0]);
  const sheetFace = ['neutral', 'cold', 'deadpan', 'smug', 'smirk', 'tired', 'disgust', 'stare', 'tongue'].includes(canon(st.expr)) && !st.lid && Math.abs(st.gazeX) < 0.35 && Math.abs(st.gazeY) < 0.35 && st.eyeScale === 1;
  if (sheetFace) {
    const bw = Math.max(0.8, br.lw / 3.6);
    c.save(); c.translate(0, bl); c.rotate(br.l[1] + st.browL[1]); vline(c, spl([[360.2, 75.6], [366.3, 72.4], [373.4, 71.1], [382.7, 71.7]]), taper(3.1 * bw, 0.35, 0.3, 0.12), 24); c.restore();
    c.save(); c.translate(0, brr); c.rotate(br.r[1] + st.browR[1]); vline(c, spl([[407.4, 72.8], [412.7, 70.9], [419.9, 71.1], [427.4, 76.4]]), taper(3.1 * bw, 0.3, 0.35, 0.12), 24); c.restore();
    vline(c, spl([[383.1, 76.6], [385, 78.4], [386, 80.8]]), taper(2.8, 0.4, 0.4, 0.1), 12); vline(c, spl([[405.8, 75.8], [404.2, 77.8], [403.2, 80.2]]), taper(2.8, 0.4, 0.4, 0.1), 12);
    sheetEye(c, st, 1); sheetEye(c, st, -1);
  } else {
  brow(c, -43, -158 + bl, 21, br.l[1] + st.browL[1], br.lw, 'wojak'); brow(c, 44, -159 + brr, 20, br.r[1] + st.browR[1], br.lw, 'wojak');
  stroke(c, `M${HX(381.5)} ${HY(76.5) + bl * 0.3} Q${HX(385)} ${HY(79) } ${HX(385.5)} ${HY(81.5)}`, 2.3); stroke(c, `M${HX(406.5)} ${HY(76) + brr * 0.3} Q${HX(403.5)} ${HY(78.5)} ${HX(402.5)} ${HY(81.5)}`, 2.3);
  eye(c, -EX, EY, 18.5, 9.6, st, 'wojak', -1); eye(c, EX, EY, 18.5, 9.6, st, 'wojak', 1);
    eye(c, -EX, EY, 18.5, 9.6, st, 'wojak', -1); eye(c, EX, EY, 18.5, 9.6, st, 'wojak', 1);
  }
  wNose(c);
  mouth(c, 1, -53, m, 'wojak');
  extrasW(c, st, 0);
}
/** sheet-specific neutral front eyes: heavy black almond (thick lid ring + big pupil merged) with the sheet's white crescent / glint patches; lid opening follows the expression's op */
function sheetEye(c: CanvasRenderingContext2D, st: HeadSt, side: number) {
  const d = eyeDef(st), op = clamp(d.op * (1 - clamp(st.lid, 0, 1) * 0.95), 0.12, 1), k = clamp(0.55 + op, 0.85, 1.25), L = side > 0;
  const cy = 86.5;
  const M = (a: number[][]): V[] => a.map(([x, y]) => sp(x - (L ? 0 : 1), cy + (y - cy) * k - 0.8));
  const out = L ? [[363.6, 86.2], [365.5, 83.2], [370, 82.2], [376, 82.6], [381, 85], [383.2, 87.6], [380, 89.8], [374, 91], [368, 90.9], [364.8, 89.4]] : [[406.2, 87.8], [409, 85.6], [415, 83.6], [421, 82.2], [425.8, 81.3], [425.2, 85], [423.4, 89], [418, 91.6], [411, 91.4], [407.2, 90.2]];
  const p = smoothPath(M(out), true, 1);
  c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 1.6; c.lineJoin = 'round'; c.fill(p); c.stroke(p);
  const wh = L ? [[[366.2, 84.4], [368.6, 84.8], [368.9, 88.4], [366.8, 88.4], [365.6, 86.4]], [[377.4, 88.6], [381.6, 87.9], [379.6, 89.8]]]
    : [[[407.6, 88], [410.9, 86.2], [410.8, 89.7]], [[420.3, 84.4], [422.6, 84.2], [422.7, 88.8], [420.6, 89]]];
  c.fillStyle = '#fff'; for (const w of wh) c.fill(smoothPath(M(w), true, 0.6));
}
function frontBags(c: CanvasRenderingContext2D, x: number, y: number, s: number, st: HeadSt) {
  const d = eyeDef(st);
  if (d.bag > 0.6 || canon(st.expr) === 'angry' || canon(st.expr) === 'terror') { eyeBags(c, x, y, s, st); return; }
  if (d.bag <= 0.02) return;
  // neutral: 3-4 dark slanting strokes under each eye, as on the sheet (absolute sheet positions)
  const k = Math.min(1.1, d.bag + 0.55), L = s > 0;
  const S = L ? [[[381.3, 93], [376, 93.8], [370.4, 94.9]], [[381.5, 95.1], [375.5, 97.2], [370, 99.5]]] : [[[408.3, 92.8], [414, 93.4], [420, 93.2]], [[407.8, 94.8], [412.5, 96.4], [419, 99]], [[409.5, 97.3], [413.5, 98.6], [418, 100.4]]];
  S.forEach((a, i) => vline(c, spl(a), taper((L ? (i === 1 ? 3 : 2.6) : 2.2) * k, 0.4, 0.5, 0.1), 20));
}
function wNose(c: CanvasRenderingContext2D) {
  const nspl = (q: number[][]) => spl(q.map(([x, y]) => [x - 0.8, y - 0.5]));
  // sheet nose: two knobby wings (bridge line curving in, bulging out, turning under) that STOP, leaving two short broken dashes with a gap between them
  vline(c, nspl([[388.5, 97.4], [389.2, 101.2], [386, 106.1], [382.9, 108.9], [381.5, 111.2], [382.4, 114.6], [385.2, 117.6], [387.6, 118.1]]), taper(4.6, 0.2, 0.15, 0.1), 40);
  vline(c, nspl([[401.4, 97.7], [402.1, 101.9], [405.6, 106.8], [408.3, 110], [407.7, 113.2], [405.6, 116.8], [404.3, 118.1]]), taper(4.6, 0.2, 0.2, 0.1), 40);
  vline(c, nspl([[389.6, 117.6], [392.2, 117.6]]), () => 3.4, 8); vline(c, nspl([[399.2, 117.7], [401.8, 117.7]]), () => 3.4, 8);
}
type St2 = HeadSt;
// ---- under-eye bags / shadow (thin lines + tint). side s: +1 = screen-left eye, -1 = screen-right (mirrored)
function eyeBags(c: CanvasRenderingContext2D, x: number, y: number, s: number, st?: HeadSt) {
  const ex = st ? canon(st.expr) : 'neutral', d = st ? eyeDef(st) : EYE_DEF.neutral;
  const k = d.bag; if (k <= 0.02) return;
  const crescent = (r: number, g: number, b: number, a: number, grow: number) => {
    const p = new Path2D(); p.moveTo(x - 23 * s, y + 13); p.quadraticCurveTo(x + 1 * s, y + 24, x + 25 * s, y + 13); p.quadraticCurveTo(x + 2 * s, y + 30 + grow, x - 23 * s, y + 13); p.closePath();
    c.fillStyle = `rgba(${r},${g},${b},${a})`; c.fill(p);
  };
  if (ex === 'angry') {
    c.fillStyle = 'rgba(158,74,96,0.38)'; c.beginPath(); c.ellipse(x, y + 3, 29, 23, 0, 0, Math.PI * 2); c.fill();
    crescent(100, 40, 64, 0.6, 7);
  } else if (ex === 'terror') { crescent(150, 90, 120, 0.3, 2); }
  else if (k > 0.3) crescent(100, 80, 150, 0.26 + 0.38 * k, 2);
  stroke(c, `M${x - 22 * s} ${y + 17} Q${x} ${y + 25} ${x + 24 * s} ${y + 16}`, 2.3);
  if (k > 0.3) stroke(c, `M${x - 16 * s} ${y + 24} Q${x + 2 * s} ${y + 31} ${x + 18 * s} ${y + 24}`, 1.7);
  if (k > 0.55) stroke(c, `M${x - 28 * s} ${y + 2} l-7 3 M${x - 28 * s} ${y + 8} l-6 3`, 1.5);
}

// ---- extras: sweat, tears, blush, stubble, anger veins, wrinkles ------------------------------------------------------------------------------
function cubicAt(p: number[], t: number): V { const u = 1 - t; return [u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6], u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7]]; }
function dropShape(c: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  const p = new Path2D(); p.moveTo(0, -15); p.bezierCurveTo(3, -7, 9, -1, 9, 4); p.bezierCurveTo(9, 10, 4.5, 13, 0, 13); p.bezierCurveTo(-4.5, 13, -9, 10, -9, 4); p.bezierCurveTo(-9, -1, -3, -7, 0, -15); p.closePath();
  c.fillStyle = '#b7dcf3'; c.fill(p); c.lineWidth = 2.2 / s; c.strokeStyle = '#3d7fb4'; c.lineJoin = 'round'; c.stroke(p);
  c.fillStyle = '#f4fbff'; c.beginPath(); c.ellipse(-3, 4, 1.6, 3.4, 0.25, 0, Math.PI * 2); c.fill();
  c.restore();
}

function polyFrom(segs: number[][], n: number, map: (x: number, y: number) => V = (x, y) => [x, y]): V[] { const out: V[] = []; for (const sg of segs) for (let i = 0; i < n; i++) { const [x, y] = cubicAt(sg, i / n); out.push(map(x, y)); } const l = segs[segs.length - 1]; out.push(map(l[6], l[7])); return out; }
const BEARDF: V[] = samples([[-85, -103], [-84, -92], [-80, -80], [-72, -66], [-64, -52], [-58, -40], [-51, -28], [-42, -16], [-24, -8], [2, -4], [26, -8], [42, -16], [51, -28], [58, -40], [64, -52], [72, -66], [80, -80], [84, -92], [85, -103]], 120);
const BEARD34: V[] = O34.slice(O34.findIndex((q) => q[0] === 725.2)).map((q) => m34(q[0], q[1]));
function beard(c: CanvasRenderingContext2D, pts: V[], ctr: V) {
  c.save(); c.lineCap = 'round'; c.strokeStyle = INK; c.fillStyle = INK;
  for (let i = 0; i < pts.length; i++) {
    const [px, py] = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L; let nx = ty, ny = -tx; if (nx * (px - ctr[0]) + ny * (py - ctr[1]) < 0) { nx = -nx; ny = -ny; }
    const k = (i * 7 + 3) % 5, len = 6 + k * 1.9, lean = ((k % 3) - 1) * 0.4 + 0.12, ox = nx * Math.cos(lean) - ny * Math.sin(lean), oy = nx * Math.sin(lean) + ny * Math.cos(lean);
    if (i % 2 === 0) { c.lineWidth = 2; c.beginPath(); c.moveTo(px - ox * 1.5, py - oy * 1.5); c.lineTo(px + ox * len, py + oy * len); c.stroke(); }
    for (let j = 1; j <= 3; j++) { const dd = 3.5 + j * 4.6 + ((i * 3 + j) % 3) * 1.4, jx = px - nx * dd + ty * (((i + j * 2) % 4) - 1.5) * 3.2, jy = py - ny * dd - tx * (((i + j * 2) % 4) - 1.5) * 3.2; if ((i + j) % 3 && py > ctr[1] + 12) { c.beginPath(); c.arc(jx, jy, 1.25, 0, Math.PI * 2); c.fill(); } }
  }
  c.restore();
}
function extrasW(c: CanvasRenderingContext2D, st: HeadSt, yaw: number) {
  const ex = canon(st.expr), v = yaw ? 1 : 0, cx = v ? 30 : 0;
  const eyes = v ? [-12, 66] : [-45, 47];
  // anger: temple cross mark, glabella + nose wrinkles, deep nasolabial snarl lines, forehead tension lines
  if (st.veins || ex === 'angry') {
    const ax = v ? -4 : -66, ay = v ? -206 : -198, col = '#b4505e';
    stroke(c, `M${ax - 3} ${ay - 12} Q${ax + 4} ${ay - 2} ${ax - 2} ${ay + 11}`, 2.4, col); stroke(c, `M${ax - 15} ${ay - 2} Q${ax - 5} ${ay + 2} ${ax + 10} ${ay - 1}`, 2.4, col);
    stroke(c, `M${ax + 5} ${ay - 12} Q${ax + 12} ${ay - 4} ${ax + 9} ${ay + 8}`, 2, col);
    if (ex === 'angry') {
      const nx0 = v ? 40 : 0;
      stroke(c, `M${nx0 - 9} -150 Q${nx0 - 6} -142 ${nx0 - 8} -134 M${nx0 + 1} -152 Q${nx0 + 4} -143 ${nx0 + 1} -133 M${nx0 + 10} -150 Q${nx0 + 12} -143 ${nx0 + 10} -135`, 2, '#6b2a38');
      stroke(c, `M${nx0 - 15} -112 Q${nx0 - 3} -106 ${nx0 + 9} -113 M${nx0 - 17} -103 Q${nx0 - 3} -97 ${nx0 + 11} -104`, 1.9, '#6b2a38');
      c.lineCap = 'round';
      if (!v) {
        for (const sd of [-1, 1]) {
          stroke(c, `M${sd * 28} -76 Q${sd * 43} -62 ${sd * 42} -34`, 3.2, '#8f3a4c'); 
          stroke(c, `M${sd * 60} -112 Q${sd * 72} -92 ${sd * 66} -62`, 2.4, '#b4707c'); stroke(c, `M${sd * 49} -100 Q${sd * 59} -84 ${sd * 55} -64`, 1.6, '#c99aa2');
        }
        stroke(c, 'M-56 -208 Q-6 -218 50 -207', 1.9, '#c0808a'); stroke(c, 'M-60 -194 Q-10 -202 48 -193', 1.6, '#c0808a');
      } else {
        stroke(c, 'M36 -76 Q26 -62 30 -38', 3.2, '#8f3a4c'); stroke(c, 'M22 -96 Q10 -78 18 -56', 2, '#b4707c'); stroke(c, 'M0 -108 Q-8 -84 2 -60', 1.6, '#c99aa2');
        stroke(c, 'M-10 -196 Q40 -208 92 -194', 1.9, '#c0808a');
      }
    }
  }
  // worried / terror: little wrinkle ticks between the brows
  if (ex === 'worried' || ex === 'terror' || ex === 'sad' || ex === 'cry') { for (let i = -2; i <= 2; i++) stroke(c, `M${cx + i * 6} ${-182 + Math.abs(i)} l${i * 0.8} ${-8 + Math.abs(i)}`, 1.5); }
  // blush
  if (st.blush > 0.02) { c.fillStyle = `rgba(236,120,128,${clamp(st.blush, 0, 1) * 0.4})`; for (const bx of v ? [-6, 72] : [-62, 62]) { c.beginPath(); c.ellipse(bx, -88, 20, 11, 0, 0, Math.PI * 2); c.fill(); } }
  // stubble: dense spiky beard along the jaw + dot field (angry always grows it, like the sheet)
  if (st.stubble || ex === 'angry') beard(c, v ? BEARD34 : BEARDF, v ? [40, -100] : [0, -90]);
  // sweat drops (outside + on the face; count/size follow st.sweat, worried/terror always get some)
  const sw = Math.max(st.sweat, ex === 'worried' ? 0.55 : ex === 'terror' ? 1 : 0);
  if (sw > 0.01) {
    const D: [number, number, number, number][] = v
      ? [[-100, -196, 1, 0.5], [88, -236, 0.95, -0.6], [-62, -244, 0.9, -0.2], [-82, -128, 0.9, 0.1], [20, -228, 0.8, 0], [-34, -84, 0.75, 0], [104, -196, 0.8, 0.8], [-6, -208, 0.7, 0]]
      : [[-112, -192, 1, 0.5], [108, -204, 0.95, -0.6], [-74, -244, 0.9, -0.2], [-92, -128, 0.9, 0.1], [26, -232, 0.8, 0], [-58, -84, 0.75, 0], [78, -250, 0.8, 0.5], [60, -96, 0.7, 0], [-20, -222, 0.7, 0]];
    const n = Math.min(D.length, Math.ceil(sw * D.length * 0.9)); for (let i = 0; i < n; i++) dropShape(c, D[i][0], D[i][1], D[i][2] * (0.8 + 0.3 * Math.min(1, sw)), D[i][3]);
  }
  // tears: stream down the cheek from each eye + pooled lower lid
  const tr = Math.max(st.tear, ex === 'cry' ? 1 : 0);
  if (tr > 0.02) {
    const ln = 10 + tr * 24;
    for (let k = 0; k < 2; k++) {
      if (v && k === 1 && false) continue;
      const tx = eyes[k] + (k ? -4 : 4) * (v ? 0.6 : 1), ty = -136 + 24, sd = k ? 1 : -1;
      c.fillStyle = 'rgba(160,210,240,.85)'; c.beginPath(); c.ellipse(tx, ty - 3, 16, 4, 0, 0, Math.PI * 2); c.fill(); stroke(c, `M${tx - 15} ${ty - 3} Q${tx} ${ty + 3} ${tx + 15} ${ty - 3}`, 1.8, '#3d7fb4');
      const p = new Path2D(); p.moveTo(tx - 3, ty); p.quadraticCurveTo(tx - 3 + sd * 5, ty + ln * 0.55, tx + sd * 6 - 3, ty + ln); p.arc(tx + sd * 6, ty + ln, 3, Math.PI, 0, true); p.quadraticCurveTo(tx + 3 + sd * 5, ty + ln * 0.55, tx + 3, ty); p.closePath();
      c.fillStyle = '#b7dcf3'; c.fill(p); c.lineWidth = 2; c.strokeStyle = '#3d7fb4'; c.stroke(p);
      if (tr > 0.5) dropShape(c, tx + sd * 8, ty + ln + 14 + tr * 6, 0.6, 0);
    }
  }
}

// Gray NPC extras (unchanged)
function extras(c: CanvasRenderingContext2D, st: HeadSt, yaw: number) {
  c.save(); if (yaw) c.translate(24, 0); // the 3/4 skull sits right of the old centre
  extras0(c, st, yaw); c.restore();
}
function extras0(c: CanvasRenderingContext2D, st: HeadSt, yaw: number) {
  if (st.stubble) { c.fillStyle = INK; for (let i = 0; i < 34; i++) { const a = i * 2.399, r = 0.5 + ((i * 53) % 10) / 14; c.beginPath(); c.arc((yaw ? 30 : 0) + Math.cos(a) * 52 * r, -22 + Math.sin(a) * 12 * r - 4, 1.8, 0, Math.PI * 2); c.fill(); } }
  if (st.sweat > 0.01) { c.fillStyle = '#8fc6f0'; for (const [x, y] of [[-96, -190], [92, -200], [-70, -240], [60, -246]]) { c.beginPath(); c.moveTo(x, y - 14); c.quadraticCurveTo(x + 9, y + 2, x, y + 8); c.quadraticCurveTo(x - 9, y + 2, x, y - 14); c.fill(); stroke(c, `M${x} ${y - 14} Q${x + 9} ${y + 2} ${x} ${y + 8} Q${x - 9} ${y + 2} ${x} ${y - 14}`, 1.6, '#3f7fb0'); } }
  if (st.blush > 0.02) { c.fillStyle = `rgba(230,120,120,${st.blush * 0.35})`; c.beginPath(); c.ellipse(yaw ? 30 : -60, -88, 22, 12, 0, 0, Math.PI * 2); c.fill(); }
  if (st.tear > 0.02) { c.fillStyle = '#8fc6f0'; c.beginPath(); c.ellipse(yaw ? 6 : -50, -105 + st.tear * 30, 5, 9, 0, 0, Math.PI * 2); c.fill(); }
}

// ================================================================================================ GRAY NPC HEAD (hand-authored, role head_npc)
// Head-local frame (before the caller's P.headS scale): origin = chin centre, x right, y NEGATIVE up. Crown at y = -268, chin at y = 0.
// Views: yaw 0 front, 1 three-quarter (face turned toward +x, nose profile bulging right; origin = skull centre), 2 back.
// All shapes are smooth Catmull-Rom outlines authored below (no traced / pasted paths). Outline weight NPC_LW (matches the limb ink ring).
const NPC_LW = 4.2;
const NPC_SK = '#a8a8a8';
type NpcView = 'front' | 'q34' | 'back';
/** closed skull silhouette key points, clockwise from the left of the crown. q34 includes the neck stub (open at the bottom, joins the body neck). */
const Q34X = 27; // the sheet's 3/4 head sits this far to the right of the neck/torso axis
const q34s = (a: V[]): V[] => a.map(([x, y]) => [x + Q34X, y] as V);
const NPC_OUT: Record<NpcView, V[]> = {
  // open chains (left neck foot -> crown -> right neck foot); hand-placed lumps (temples, cheek bulges) so the line reads as a wobbly pen drawing
  front: [[-80, 6], [-72, -14], [-70, -36], [-77, -53], [-90, -74], [-95, -95], [-97, -113], [-102, -139], [-100, -164], [-94, -197], [-85, -224], [-70, -246], [-42, -261], [-1, -268], [35, -264], [64, -252], [82, -230], [93, -201], [99, -171], [100, -146], [96, -121], [93, -102], [90, -80], [80, -58], [70, -40], [68, -22], [72, -4], [84, 8]],
  back: [[-62, -11], [-76, -20], [-88, -44], [-101, -73], [-111, -102], [-115, -131], [-113, -168], [-105, -200], [-86, -230], [-60, -250], [-27, -263], [2, -267], [35, -264], [64, -250], [92, -230], [106, -208], [113, -172], [116, -131], [111, -102], [101, -73], [88, -44], [72, -20], [62, -11]],
  // q34 chain: neck-left foot -> crown -> face -> chin corner; the jaw line, the neck-right foot and the fill closure are separate (NPC_JAW / NPC_NECKR)
  q34: q34s([[-136, 26], [-112, 9], [-93, -6], [-84, -32], [-85, -65], [-96, -96], [-108, -126], [-113, -150], [-109, -165], [-113, -186], [-103, -204], [-107, -222], [-92, -238], [-78, -250], [-40, -263], [-7, -268], [26, -265], [60, -255], [86, -237], [105, -208], [113, -178], [116, -150], [120, -128], [117, -112], [124, -98], [118, -73], [110, -55], [104, -42], [92, -26], [73, -10], [55, -2], [50, 0]]),
};
const NPC_JAW: V[] = q34s([[50, 0], [26, 1], [6, -5], [-14, -18], [-37, -38], [-54, -62], [-59, -85], [-56, -105]]);
const NPC_NECKR: V[] = q34s([[50, 0], [47, 7], [46, 14]]);
/** front jaw line (inner, starts on the neck outline), as on the sheet the chin is an inner line, not part of the silhouette */
const NPC_JAWF: V[] = [[-59, -31], [-47, -15], [-30, -5], [-9, 1], [9, 1], [32, -5], [52, -19], [58, -31]];
const NPC_FACE = {
  front: { eyes: [[-47, -132], [48, -132]] as V[], nose: [[14, -125], [28, -70], [-24, -69]] as V[], mouth: [2, -41] as V, mw: 36 },
  q34: { eyes: q34s([[-4, -131], [78, -131]]), nose: q34s([[49, -123], [62, -67], [17, -69]]), mouth: q34s([[39, -42]])[0], mw: 30 }, // face sits 6u left of the fig-34 trace: compromise with the closer-up expression heads
};
const npcOutPts = (v: NpcView) => samples(NPC_OUT[v], v === 'q34' ? 130 : 150);
function halfWidthAtY(pts: V[], y: number): { l: number; r: number } {
  let l = Infinity, r = -Infinity;
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]); l = Math.min(l, x); r = Math.max(r, x); } }
  return { l, r };
}
const wAt = (v: NpcView, y: number) => { const o = halfWidthAtY(npcOutPts(v), y); return { l: Math.round(o.l), r: Math.round(o.r), width: Math.round(o.r - o.l), cx: Math.round((o.l + o.r) / 2) }; };
/** Documented anchor numbers for hats / hair / beards. head-local units BEFORE the caller's headS scale (npc P.headS = 1.04): origin = chin centre, y negative up.
 *  halfWidth(view, y) gives the exact silhouette extent at any height. hatSeat = where the brim / hair line should sit: centre x, y, width of the skull there, rotation (rad, +clockwise). */
export const NPC_HEAD_ANCHORS = (() => {
  const mk = (v: NpcView, f: typeof NPC_FACE.front | null, hatRot: number) => {
    const seatY = -206, w = wAt(v, seatY);
    return {
      topY: -268, hairlineY: -236, browY: f ? -158 : null, eyeY: f ? f.eyes[0][1] : null, eyeX: f ? [f.eyes[0][0], f.eyes[1][0]] : null, noseTop: f ? f.nose[0] : null, noseBottomY: f ? f.nose[1][1] : null, mouthY: f ? f.mouth[1] : null, mouthX: f ? f.mouth[0] : null, chinY: 0, chinX: v === 'q34' ? 50 : 0,
      widest: (() => { let best = { y: 0, width: 0 }; for (let y = -250; y <= -20; y += 2) { const o = wAt(v, y); if (o.width > best.width) best = { y, width: o.width }; } return best; })(),
      hatSeat: { x: w.cx, y: seatY, width: w.width, rot: hatRot },
      beardSeat: { y: -52, width: wAt(v, -52).width, cx: wAt(v, -52).cx, jawY: -8 },
      earY: -120, neck: { y: 14, halfWidth: 50 },
    };
  };
  return { unit: 'head-local, origin chin centre, y up negative, pre-headS', lineWidth: NPC_LW, front: mk('front', NPC_FACE.front, 0), q34: mk('q34', NPC_FACE.q34, 0.04), back: mk('back', null, 0), halfWidth: (view: 'front' | 'q34' | 'back', y: number) => wAt(view, y) };
})();

function npcTaper(c: CanvasRenderingContext2D, a: V, b: V, m: V, w0: number, wm: number, w1: number) {
  c.fillStyle = INK;
  for (let i = 0; i <= 28; i++) { const t = i / 28, u = 1 - t, x = u * u * a[0] + 2 * u * t * m[0] + t * t * b[0], y = u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]; const w = t < 0.5 ? lerp(w0, wm, t * 2) : lerp(wm, w1, (t - 0.5) * 2); c.beginPath(); c.arc(x, y, w / 2, 0, Math.PI * 2); c.fill(); }
}
function npcEye(c: CanvasRenderingContext2D, x: number, y: number, st: HeadSt, far: boolean, side: number) {
  const lid = clamp(st.lid, 0, 1), sc = st.eyeScale || 1, big = ['terror'].includes(st.expr) ? 1.3 : ['shock'].includes(st.expr) ? 1.12 : 1;
  const gx = clamp(st.gazeX, -1, 1) * 3, gy = clamp(st.gazeY, -1, 1) * 2.5, r = 9 * sc * big * (far ? 0.94 : 1);
  if (['closed', 'sleep', 'blink'].includes(st.expr) || lid > 0.93) { stroke(c, `M${x - r} ${y} Q${x} ${y + 5} ${x + r} ${y}`, 4.2); return; }
  if (['smug', 'smirk', 'happy'].includes(st.expr)) { // lidded almond eye with a sideways pupil, as in the smirk head of the sheet
    const w = far ? 15 : 20, h = far ? 6.5 : 7.5;
    c.save(); c.translate(x, y);
    const p = new Path2D(); p.moveTo(-w, 2); p.quadraticCurveTo(-w * 0.1, -h * 1.9, w, -1); p.quadraticCurveTo(w * 0.1, h * 0.9, -w, 2); p.closePath();
    c.fillStyle = '#f2f2f2'; c.fill(p); c.save(); c.clip(p); c.fillStyle = INK; c.beginPath(); c.arc(w * 0.3 + gx, -1 + gy, far ? 7.5 : 9, 0, Math.PI * 2); c.fill(); c.restore();
    stroke(c, p, 2.6); stroke(c, `M${-w - 4} 2 Q${-w * 0.1} ${-h * 2.1} ${w + 3} -2`, 4.4); c.restore(); return;
  }
  const ry = r * (1 - lid * 0.85);
  c.fillStyle = INK; c.beginPath(); c.ellipse(x + gx, y + gy + (r - ry) * 0.6, r, ry, 0, 0, Math.PI * 2); c.fill();
  void side;
}
function npcBrows(c: CanvasRenderingContext2D, F: typeof NPC_FACE.front, st: HeadSt, view: NpcView) {
  const br = exprBrows(st), L = F.eyes[0], R = F.eyes[1], lift = st.brow;
  const e = st.expr, farS = view === 'q34' ? 0.86 : 1;
  if (view === 'q34' && ['smug', 'smirk', 'happy', 'shock', 'terror'].includes(e)) return; // the sheet's smirk brows are the thin lines drawn by npcWrinkles
  const ly = L[1] - 27 - br.l[0] * 0.5 - lift - st.browL[0], ry = R[1] - 27 - br.r[0] * 0.5 - lift - st.browR[0];
  if (e === 'angry') { // heavy V brows, thick in the middle and pointed at the ends
    npcTaper(c, [L[0] - 28, L[1] - 30 - lift], [L[0] + 26, L[1] - 15 - lift], [L[0] - 2, L[1] - 31 - lift], 2.5, 7, 5);
    npcTaper(c, [R[0] - 26 * farS, R[1] - 15 - lift], [R[0] + 28 * farS, R[1] - 31 - lift], [R[0] + 2, R[1] - 31 - lift], 5, 7, 2.5);
    stroke(c, `M${(L[0] + R[0]) / 2 - 4} ${L[1] - 22} q1 6 -1 12`, 1.8); return; // glabella crease
  }
  const thin = 2.8;
  if (['shock', 'terror'].includes(e)) { stroke(c, `M${L[0] - 20} ${ly + 4} Q${L[0]} ${ly - 8} ${L[0] + 26} ${ly + 2}`, thin); stroke(c, `M${R[0] - 22 * farS} ${ry + 2} Q${R[0] + 4} ${ry - 8} ${R[0] + 24 * farS} ${ry + 4}`, thin); return; }
  if (['worried', 'sad'].includes(e)) { stroke(c, `M${L[0] - 24} ${ly + 8} Q${L[0]} ${ly} ${L[0] + 24} ${ly - 8}`, thin + 0.6); stroke(c, `M${R[0] - 24 * farS} ${ry - 8} Q${R[0]} ${ry} ${R[0] + 24 * farS} ${ry + 8}`, thin + 0.6); return; }
  if (['smug', 'smirk', 'happy'].includes(e)) { stroke(c, `M${L[0] - 26} ${ly + 6} Q${L[0] + 2} ${ly - 6} ${L[0] + 28} ${ly}`, thin); stroke(c, `M${R[0] - 18 * farS} ${ry - 2} Q${R[0] + 6} ${ry - 8} ${R[0] + 24 * farS} ${ry + 3}`, thin); return; }
  if (Math.abs(br.l[1]) + Math.abs(br.r[1]) > 0.02 || lift !== 0) { stroke(c, `M${L[0] - 22} ${ly + 2} L${L[0] + 22} ${ly - 2}`, 3.4); stroke(c, `M${R[0] - 22 * farS} ${ry - 2} L${R[0] + 22 * farS} ${ry + 2}`, 3.4); }
}
function npcMouth(c: CanvasRenderingContext2D, at: V, w: number, st: HeadSt, mouth: string, view: NpcView) {
  const t = clamp(st.talk, 0, 1), lw = 7, k = st.mouthW || 1, ww = w * k;
  c.save(); c.translate(at[0], at[1]);
  const darkOval = (hw: number, top: number, bot: number, flatTop: boolean) => { // open mouth: dark interior, outlined
    const p = new Path2D(); p.moveTo(-hw, top + (flatTop ? 1 : 4)); p.bezierCurveTo(-hw * 1.02, bot * 0.9, -hw * 0.5, bot, 0, bot); p.bezierCurveTo(hw * 0.5, bot, hw * 1.02, bot * 0.9, hw, top + (flatTop ? 1 : 4)); p.bezierCurveTo(hw * 0.55, top - 2, -hw * 0.55, top - 2, -hw, top + (flatTop ? 1 : 4)); p.closePath();
    c.fillStyle = '#121212'; c.fill(p); stroke(c, p, 4.4, INK);
    return p;
  };
  if (st.expr === 'shock' && t < 0.5 && (mouth === 'o' || mouth === 'scream' || t > 0.04)) { // sheet: small black rounded oval + a short chin tick
    const p = new Path2D(); p.ellipse(0, 1, 20, 10.5, 0, 0, Math.PI * 2); c.fillStyle = INK; c.fill(p); stroke(c, p, 2, INK); stroke(c, 'M-7 25 H7', 2.2); c.restore(); return;
  }
  if (t > 0.04 && mouth !== 'hide') {
    const hw = ww * (0.45 + 0.28 * t), bot = 6 + t * 30; const p = darkOval(hw, -4, bot, false);
    if (t > 0.55) { c.save(); c.clip(p); c.fillStyle = '#4a2f2f'; c.beginPath(); c.ellipse(0, bot + 2, hw * 0.65, bot * 0.42, 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    c.restore(); return;
  }
  switch (mouth) {
    case 'hide': break;
    case 'o': case 'scream': { const big = mouth === 'scream'; darkOval(big ? 19 : 19, -9, big ? 24 : 13, true); stroke(c, `M-8 ${big ? 30 : 22} H8`, 2.6); break; }
    case 'gritted': { c.fillStyle = INK; c.fillRect(-ww, -5, ww * 2, 10); c.fillStyle = '#5a5a5a'; for (const x of [-ww * 0.5, 0, ww * 0.5]) c.fillRect(x - 0.6, -3, 1.2, 6); break; }
    case 'wobble': stroke(c, `M${-ww} 3 Q${-ww * 0.5} -5 0 3 T${ww} 3`, 5.4); break;
    case 'frown': stroke(c, `M${-ww * 0.9} 7 Q0 -7 ${ww * 0.9} 7`, 6); break;
    case 'smile': case 'grin': case 'laugh': stroke(c, `M${-ww * 0.9} -6 Q0 14 ${ww * 0.9} -6`, 5.6); stroke(c, `M${-ww * 0.9 - 4} -12 q-1 6 4 7`, 2.4); break;
    case 'smirk': stroke(c, `M${-ww * 0.95} -5 Q${-ww * 0.2} 10 ${ww * 0.9} -9`, 4.6); stroke(c, `M${-ww * 0.95 - 8} -10 q-1 6 5 8`, 2.2); break;
    default: c.fillStyle = INK; c.save(); c.rotate(-0.012); c.fillRect(-ww, -3.6, ww * 2, 7.2); c.restore();
  }
  c.restore();
}
function npcWrinkles(c: CanvasRenderingContext2D, st: HeadSt, view: NpcView) {
  const e = st.expr, col = '#1a1a1a';
  if (!['shock', 'terror', 'worried', 'sad', 'smug', 'smirk', 'happy'].includes(e)) return;
  const o = view === 'q34' ? Q34X - 6 : 0;
  const L = (pts: V[], w: number) => stroke(c, ptsPath(samples(pts.map(([x, y]) => [x + o, y] as V), 24), false), w, col);
  if (view === 'q34') {
    L([[-24, -200], [13, -204], [50, -202], [84, -193]], 2.1); L([[-38, -180], [0, -190], [40, -188], [76, -182]], 2.1); // two long forehead creases
    if (e === 'smug' || e === 'smirk' || e === 'happy') { L([[-25, -162], [0, -168], [20, -168]], 2.4); L([[65, -164], [85, -166], [104, -164]], 2.4); L([[26, -162], [31, -153]], 1.5); L([[66, -160], [66, -151]], 1.5); L([[-4, -122], [13, -128]], 1.6); L([[72, -121], [86, -118]], 1.6); }
    else if (e === 'shock' || e === 'terror') { L([[-27, -161], [-3, -168], [20, -167]], 2.4); L([[64, -167], [79, -169], [98, -161]], 2.4); L([[22, -156], [27, -148]], 1.6); L([[64, -156], [64, -147]], 1.6); }
    else { L([[22, -156], [27, -148]], 1.6); L([[64, -156], [64, -147]], 1.6); }
  } else {
    L([[-46, -184], [-4, -194], [50, -184], [68, -180]], 2.1); L([[-38, -198], [8, -207], [52, -198]], 2.1); L([[-26, -213], [14, -219], [46, -212]], 1.9);
  }
}
function npcNeckLines(c: CanvasRenderingContext2D) { stroke(c, 'M-24 -58 Q-18 -45 -26 -28', 2, '#1a1a1a'); stroke(c, 'M-50 17 Q-40 4 -24 -3', 2.2, '#1a1a1a'); if (!npcDressed) stroke(c, 'M62 6 Q66 12 64 20', 1.8, '#1a1a1a'); }

/** pen line with a slow pressure change and a slight hand wobble (sheet line character); deterministic per seed */
function inkLine(c: CanvasRenderingContext2D, raw: V[], lw: number, seed: number, wob = 0.7) {
  const pts = raw.map((q, i) => { const n = Math.sin(i * 0.55 + seed * 1.7) * 0.6 + Math.sin(i * 1.37 + seed * 3.1) * 0.4; return [q[0] + n * wob, q[1] + Math.cos(i * 0.61 + seed) * wob * 0.7] as V; });
  c.strokeStyle = INK; c.lineCap = 'round'; c.lineJoin = 'round';
  for (let i = 0; i + 1 < pts.length; i++) {
    const k = 0.84 + 0.3 * (0.5 + 0.5 * Math.sin(i * 0.19 + seed * 2.3)) + 0.1 * Math.sin(i * 0.77 + seed);
    c.lineWidth = lw * k; c.beginPath(); c.moveTo(pts[i][0], pts[i][1]); c.lineTo(pts[i + 1][0], pts[i + 1][1]); c.stroke();
  }
}
let npcDressed = false; // set by drawScratch while a dressed NPC's head is drawn: the bare-body trapezius ticks would poke over the garment
export function headNpc(c: CanvasRenderingContext2D, st: HeadSt) {
  const yaw = st.yaw, mouthKind = st.expr === 'angry' && (st.mouth === 'none' || !st.talk) ? 'flat' : exprMouth(st);
  c.save(); c.scale(1 + st.squash * 0.1, clamp(1 - st.squash * 0.12, 0.8, 1.2));
  const fill = (pts: V[]) => { c.fillStyle = NPC_SK; c.fill(ptsPath(pts, true)); };
  if (yaw === 2) {
    const pts = npcOutPts('back'); fill(pts); inkLine(c, pts, NPC_LW, 3);
    stroke(c, 'M-20 -73 Q0 -80 20 -73', 2.2, '#222'); if (!npcDressed) stroke(c, 'M0 -27 L0 -8', 1.8, '#222'); inkLine(c, [[-58, -46], [-58, -28], [-60, -11]], NPC_LW * 0.9, 2, 0.2); inkLine(c, [[58, -46], [58, -28], [60, -11]], NPC_LW * 0.9, 6, 0.2); // nape crease + spine tick
    c.restore(); return;
  }
  const v: NpcView = yaw === 1 ? 'q34' : 'front', F = NPC_FACE[v];
  const pts = npcOutPts(v);
  fill(v === 'q34' ? pts.concat([NPC_NECKR[2]]) : pts);
  inkLine(c, pts, NPC_LW, v === 'q34' ? 5 : 1);
  if (v === 'q34') { inkLine(c, samples(NPC_JAW, 44), NPC_LW, 9, 0.5); inkLine(c, samples(NPC_NECKR, 6), NPC_LW, 4, 0.2); npcNeckLines(c); }
  else { inkLine(c, samples(NPC_JAWF, 40), NPC_LW * 0.9, 7, 0.5); if (!npcDressed) { stroke(c, 'M-47 22 Q-58 28 -64 38', 2, '#222'); stroke(c, 'M47 22 Q57 28 63 38', 2, '#222'); } }
  npcWrinkles(c, st, v);
  npcBrows(c, F, st, v);
  npcEye(c, F.eyes[0][0], F.eyes[0][1], st, false, -1); npcEye(c, F.eyes[1][0], F.eyes[1][1], st, v === 'q34', 1);
  c.lineWidth = 7.5; c.strokeStyle = INK; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.miterLimit = 6; c.stroke(ptsPath(F.nose, false)); c.lineJoin = 'round';
  npcMouth(c, F.mouth, F.mw, st, mouthKind, v);
  extras(c, st, yaw === 1 ? 1 : 0);
  c.restore();
}


// ------------------------------------------------------------------------------------------------ hats (head-local frame: origin = chin centre, top of head y = -258)

// ---- captain's peaked cap. Origin = bottom-centre of the band on the forehead (head-local), y up is negative. Drawn level in the head frame (so it tilts with the head).
const GOLD = '#d9b23c', GOLD_D = '#a98825';
function captainCap(c: CanvasRenderingContext2D, yaw: number, hw: number, wj = false) {
  const w = hw + (wj ? (yaw === 2 ? 6 : 2) : 5);                 // band half-width: a little wider than the skull so it reads as a cylinder around the head
  const bh = 23;                     // band height
  const f = yaw === 1;               // three-quarter: cylinder turned toward +x, visor projects to +x
  const cx = f ? -2 : 0, wl = f ? w + 4 : w, wr = f ? w + 2 : w;
  const dip = f ? 17 : 7;            // how far the near rim bows downward (perspective of the band ellipse)
  const fx = f ? 40 : 0;             // x of the lowest point of the near rim
  const L = cx - wl, R = cx + wr;
  // rim curve (bottom edge of band) and its parallel (top edge of band)
  const rim = (dy: number) => `M${L} ${dy - 2} C${L + (fx - L) * 0.5} ${dy + dip} ${fx + (R - fx) * 0.5} ${dy + dip} ${R} ${dy - 2}`;
  const rimRev = (dy: number) => `C${fx + (R - fx) * 0.5} ${dy + dip} ${L + (fx - L) * 0.5} ${dy + dip} ${L} ${dy - 2}`;
  // 1. crown (white): flares out past the band then domes up; the back half of its top rim is just the dome outline
  const ch = wj ? (yaw === 2 ? 32 : 24) : 34, flare = wj ? 2 : 4;
  const crown = new Path2D(`M${L} ${-bh} C${L - flare} ${-bh - 8} ${L - flare - 2} ${-bh - 22} ${L - 4} ${-bh - 34} C${L + 10} ${-bh - ch - 10} ${cx - 40} ${-bh - ch - 16} ${cx} ${-bh - ch - 16} C${cx + 40} ${-bh - ch - 16} ${R - 10} ${-bh - ch - 10} ${R + 4} ${-bh - 34} C${R + flare + 2} ${-bh - 22} ${R + flare} ${-bh - 8} ${R} ${-bh} ` + `C${fx + (R - fx) * 0.5} ${-bh + dip} ${L + (fx - L) * 0.5} ${-bh + dip} ${L} ${-bh}Z`);
  blob(c, crown, '#f7f5ee');
  // stitched piping on the crown
  stroke(c, `M${L - 6} ${-bh - 22} C${cx - 30} ${-bh - 8 + dip * 0.4} ${cx + 30} ${-bh - 8 + dip * 0.4} ${R + 6} ${-bh - 22}`, 2.2, 'rgba(17,17,17,0.55)');
  // 2. band (navy) = closed shape between two parallel rim curves
  const band = new Path2D(`${rim(-bh)} L${R} ${-2} ${rimRev(0).replace(/^C/, 'C')} Z`);
  const bandP = new Path2D(`M${L} ${-bh - 2} C${L + (fx - L) * 0.5} ${-bh + dip} ${fx + (R - fx) * 0.5} ${-bh + dip} ${R} ${-bh - 2} L${R} -2 C${fx + (R - fx) * 0.5} ${dip} ${L + (fx - L) * 0.5} ${dip} ${L} -2 Z`);
  void band; blob(c, bandP, '#1b2a62');
  c.save(); c.clip(bandP);
  // gold braid lines hugging both rims (follow the curve)
  stroke(c, `M${L} ${-bh + 5} C${L + (fx - L) * 0.5} ${-bh + dip + 5} ${fx + (R - fx) * 0.5} ${-bh + dip + 5} ${R} ${-bh + 5}`, 3.4, GOLD);
  stroke(c, `M${L} -8 C${L + (fx - L) * 0.5} ${dip - 8} ${fx + (R - fx) * 0.5} ${dip - 8} ${R} -8`, 3.4, GOLD);
  c.restore();
  if (yaw === 2) return; // back: no visor, no badge
  // 3. visor: black, foreshortened. Front: a crescent under the band; 3/4: a wedge projecting toward +x
  const vis = f
    ? `M${fx - 52} ${dip - 4} C${fx - 20} ${dip + 6} ${fx + 40} ${dip + 4} ${R + 2} -2 C${R + 30} ${dip - 2} ${R + 50} ${dip + 10} ${R + 46} ${dip + 18} C${R + 26} ${dip + 28} ${fx + 40} ${dip + 30} ${fx - 8} ${dip + 18} C${fx - 36} ${dip + 12} ${fx - 52} ${dip + 6} ${fx - 52} ${dip - 4}Z`
    : `M${-w + 10} -3 C${-w * 0.4} ${dip + 3} ${w * 0.4} ${dip + 3} ${w - 10} -3 C${w - 2} ${dip + 11} ${w * 0.5} ${dip + 19} 0 ${dip + 19} C${-w * 0.5} ${dip + 19} ${-w + 2} ${dip + 11} ${-w + 10} -3Z`;
  const vp = new Path2D(vis); blob(c, vp, '#17171c');
  c.save(); c.clip(vp);
  stroke(c, f ? `M${fx - 30} ${dip + 14} C${fx + 10} ${dip + 26} ${R + 10} ${dip + 20} ${R + 38} ${dip + 14}` : `M${-w + 24} ${dip + 6} C${-w * 0.4} ${dip + 22} ${w * 0.4} ${dip + 22} ${w - 24} ${dip + 6}`, 2.4, GOLD_D);
  stroke(c, f ? `M${fx - 20} ${dip + 6} C${fx + 20} ${dip + 10} ${R - 10} ${dip + 6} ${R + 10} ${dip + 2}` : `M${-w * 0.55} ${dip - 1} C${-w * 0.2} ${dip + 4} ${w * 0.2} ${dip + 4} ${w * 0.55} ${dip - 1}`, 2, 'rgba(255,255,255,0.22)');
  c.restore();
  // 4. badge: gold wreath oval with navy centre, straddling the band/crown seam on the front centre
  const bx = f ? fx + 14 : 0, bw = f ? 15 : 19, by = -bh * 0.5 + dip * 0.35 - 3;
  c.save(); c.translate(bx, by);
  const e = (rx: number, ry: number) => { const p = new Path2D(); p.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); return p; };
  blob(c, e(bw, 17), GOLD, 3.6); c.fillStyle = '#1b2a62'; c.fill(e(bw * 0.55, 10)); stroke(c, e(bw * 0.55, 10), 1.8);
  c.fillStyle = '#f2ead0'; c.beginPath(); c.arc(0, 0, 3.6, 0, Math.PI * 2); c.fill();
  stroke(c, `M${-bw + 3} 2 Q${-bw + 2} 12 0 16 M${bw - 3} 2 Q${bw - 2} 12 0 16`, 1.6, GOLD_D);
  c.restore();
}

function drawHat(c: CanvasRenderingContext2D, o: Outfit, st: HeadSt, kind: Kind, lift: number, rot: number) {
  { const rg = extOf(o); if (rg?.hat) { rg.hat(c, { O: o, st, kind, lift, rot }); return; } }
  if (!o.hat) return;
  if ((HAT_IDS as readonly string[]).includes(o.hat)) { histHat(c, o.hat, o.hatColors ?? {}, kind, st.yaw === 1 ? 1 : 0, HAT_SEAT[o.hat] ?? -206, lift, rot, st.yaw === 2); return; }
  const yaw = st.yaw, top = kind === 'npc' ? -268 : -258, sh = yaw === 1 ? 20 : 0, hw = kind === 'npc' ? 95 : 83;
  c.save(); c.translate(sh, top + 62 - lift); c.rotate(rot);
  const pal = o.hatColors ?? {};
  if (o.hat === 'captain') {
    c.translate(0, kind === 'wojak' ? (yaw === 2 ? 6 : 0) : -3); captainCap(c, yaw, hw, kind === 'wojak');
  } else if (o.hat === 'watch') {
    watchCap(c, yaw, hw, pal.wool ?? '#3d5a3e', pal.pom);
  } else if (o.hat === 'top') {
    const w = hw + 22;
    blob(c, new Path2D(`M${-hw * 0.62} 6 L${-hw * 0.6} -122 Q0 -132 ${hw * 0.6} -122 L${hw * 0.62} 6 Z`), '#18181e');
    blob(c, new Path2D(`M${-hw * 0.62} -8 H${hw * 0.62} V-30 H${-hw * 0.62} Z`), '#3a3a46');
    blob(c, new Path2D(`M${-w} 8 Q0 30 ${w} 8 Q${w} -2 0 -4 Q${-w} -2 ${-w} 8 Z`), '#18181e');
    stroke(c, `M${-hw * 0.42} -100 V-40`, 2, 'rgba(255,255,255,0.18)');
  } else if (o.hat === 'flat') {
    const col = pal.cap ?? '#6b5d4e';
    blob(c, new Path2D(`M${-hw} 12 C${-hw - 6} -32 ${-hw * 0.4} -58 ${hw * 0.1} -56 C${hw * 0.7} -54 ${hw + 8} -30 ${hw} 12 Z`), col);
    const vis = yaw === 1 ? `M${hw * 0.1} 10 Q${hw + 4} 2 ${hw + 40} 14 Q${hw + 10} 24 ${hw * 0.1} 20 Z` : `M${-hw * 0.7} 12 Q0 22 ${hw * 0.7} 12 Q0 30 ${-hw * 0.7} 12 Z`;
    blob(c, new Path2D(vis), '#52463a');
  }
  c.restore();
}

// ================================================================================================ HISTORICAL ACCESSORY SYSTEM (Gray NPC only)
// Every real historical figure is a Gray NPC. A figure is DATA: { hair, beard, moustache, hat, glasses, garment, medals, sash, palette }.
// Each layer is vector art drawn from scratch with the same #111 outline, fitted to the NPC head anchors (HA below = headNpc() geometry; replace by NPC_HEAD_ANCHORS when merged).
// Layer order inside the head frame:  behind (wig back)  ->  headNpc  ->  beard  ->  moustache  ->  hair  ->  glasses  ->  hat.   Body: garment (Outfit) + sash + medals.
export interface HistSpec { hair?: string; beard?: string; moustache?: string; hat?: string; glasses?: string; garment?: string; uniform?: string; robe?: string; medals?: number | string[]; sash?: string; palette?: Record<string, string>; colors?: Record<string, string> }

/** head anchors: all numbers come from NPC_HEAD_ANCHORS (head_npc agent); v = 0 front, 1 three-quarter facing +x */
const VN = (v: number) => (v ? 'q34' : 'front') as 'front' | 'q34';
export const HA = {
  top: -268,
  hw: (v: number, y: number) => NPC_HEAD_ANCHORS.halfWidth(VN(v), y),
  skull: (v: number) => { const w = NPC_HEAD_ANCHORS[VN(v)].widest, h = NPC_HEAD_ANCHORS.halfWidth(VN(v), w.y); return { cx: h.cx, rx: w.width / 2, yc: w.y, ry: w.y + 268 }; },
  eyes: (v: number): V[] => { const a = NPC_HEAD_ANCHORS[VN(v)]; return [[a.eyeX![0], a.eyeY!], [a.eyeX![1], a.eyeY!]]; },
  mouth: (v: number): V => { const a = NPC_HEAD_ANCHORS[VN(v)]; return [a.mouthX!, a.mouthY!]; },
  lip: (v: number): V => { const a = NPC_HEAD_ANCHORS[VN(v)]; return [a.mouthX!, (a.noseBottomY! + a.mouthY!) / 2 - 1]; }, // moustache centre between nose foot and mouth
  jaw: (v: number): V[] => { const ys = [-130, -104, -78, -52, -30, -14, -4], L = ys.map((y) => [HA.hw(v, y).l, y] as V), R = ys.filter((y) => !v || y >= -80).map((y) => [HA.hw(v, y).r, y] as V).reverse(); return [...L, ...R]; },
};
const skullOf = (kind: Kind, v: number) => (kind === 'npc' ? HA.skull(v) : v ? { cx: -2, rx: 102, yc: -165, ry: 96 } : { cx: 0, rx: 98, yc: -165, ry: 96 });
const edgeAt = (kind: Kind, v: number, y: number): V => { if (kind === 'npc') { const h = HA.hw(v, Math.max(y, -266)); return [h.l, h.r]; } const s = skullOf(kind, v), k = Math.sqrt(Math.max(0, 1 - ((Math.min(y, s.yc) - s.yc) / s.ry) ** 2)); return [s.cx - s.rx * k, s.cx + s.rx * k]; };

export const HAIR_IDS = ['combed', 'bald_sides', 'curls', 'wig', 'topknot'] as const;
export const BEARD_IDS = ['full', 'goatee', 'chinstrap', 'bushy'] as const;
export const MOUSTACHE_IDS = ['handlebar', 'walrus', 'pencil', 'imperial'] as const;
export const HAT_IDS = ['bicorn', 'top', 'bowler', 'fedora', 'flat', 'peaked', 'helmet', 'crown', 'laurel'] as const;
export const GLASSES_IDS = ['round', 'square', 'monocle', 'pince'] as const;

/** ink-first union: every ring first, then every fill => one seamless outlined silhouette */
export function union(c: CanvasRenderingContext2D, parts: { circles?: [number, number, number][]; path?: Path2D }[], fill: string, pad = PAD) {
  c.fillStyle = INK; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineWidth = pad * 2;
  for (const q of parts) { q.circles?.forEach(([x, y, r]) => { c.beginPath(); c.arc(x, y, r + pad, 0, Math.PI * 2); c.fill(); }); if (q.path) { c.stroke(q.path); } }
  c.fillStyle = fill;
  for (const q of parts) { q.circles?.forEach(([x, y, r]) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }); if (q.path) c.fill(q.path); }
}
/** several tapered capsules sharing one outline */
export function multiLimb(c: CanvasRenderingContext2D, ls: { pts: V[]; r: number[] }[], fill: string, pad = PAD * 0.8) {
  const cs: [number, number, number][] = [];
  for (const l of ls) { const sp = samples(l.pts, 22); sp.forEach((p, i) => { const t = i / (sp.length - 1), u = t * (l.r.length - 1), k = Math.min(Math.floor(u), l.r.length - 2); cs.push([p[0], p[1], lerp(l.r[k], l.r[k + 1], u - k)]); }); }
  union(c, [{ circles: cs }], fill, pad);
}
const mir = (pts: V[]): V[] => pts.map(([x, y]) => [-x, y] as V);
const arcTo = (p: Path2D, kind: Kind, v: number, pad: number, sideY: number) => { // along the real silhouette: left edge up, over the crown (bezier dome), right edge down
  const ys: number[] = []; for (let y = sideY; y > -252; y -= 5) ys.push(y);
  ys.forEach((y, i) => { const x = edgeAt(kind, v, y)[0] - pad; i ? p.lineTo(x, y) : p.moveTo(x, y); });
  const yl = ys[ys.length - 1], xl = edgeAt(kind, v, yl)[0] - pad, xr = edgeAt(kind, v, yl)[1] + pad, tp = -268 - pad;
  p.bezierCurveTo(xl + (xr - xl) * 0.04, tp - (tp - yl) * -0.1 + (yl - tp) * 0.0 - 6, xl + (xr - xl) * 0.2, tp, (xl + xr) / 2, tp); p.bezierCurveTo(xr - (xr - xl) * 0.2, tp, xr - (xr - xl) * 0.04, tp - 6, xr, yl);
  ys.slice().reverse().forEach((y) => p.lineTo(edgeAt(kind, v, y)[1] + pad, y));
};
const lineTo = (p: Path2D, pts: V[], n = 18) => samples(pts, n).forEach((q) => p.lineTo(q[0], q[1]));
const furCol = (pal: Record<string, string>, k: string, d: string) => pal[k] ?? d;

// ---------------------------------------------------------------- hair
function histHair(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>, kind: Kind, v: number, back: boolean) {
  const col = furCol(pal, 'hair', '#4a3a2e'), s = skullOf(kind, v), L = s.cx - s.rx, R = s.cx + s.rx, fw = v ? 14 : 0; // fw = forward shift of the hairline in 3/4
  if (back) { // behind the head: long wig locks falling to the shoulders
    if (id === 'wig') {
      const p = new Path2D(); p.moveTo(L - 22, -200); p.bezierCurveTo(L - 56, -150, L - 50, -40, L - 34, 30); p.quadraticCurveTo(0, 54, R + 34, 30); p.bezierCurveTo(R + 50, -40, R + 56, -150, R + 22, -200); p.bezierCurveTo(R, -290, L, -290, L - 22, -200); p.closePath();
      const cs: [number, number, number][] = []; for (let i = 0; i < 5; i++) { cs.push([L - 26 + (i % 2) * 6, -30 + i * 0, 0]); }
      blob(c, p, col);
      c.save(); c.clip(p); for (let k = 0; k < 6; k++) { const y = -150 + k * 34; stroke(c, `M${L - 60} ${y} Q${L - 20} ${y + 14} ${L + 20} ${y}`, 2.4, 'rgba(0,0,0,0.45)'); stroke(c, `M${R + 60} ${y} Q${R + 20} ${y + 14} ${R - 20} ${y}`, 2.4, 'rgba(0,0,0,0.45)'); } c.restore();
    }
    return;
  }
  const cap = (pad: number, sideY: number, line: V[]) => { const p = new Path2D(); arcTo(p, kind, v, pad, sideY); lineTo(p, line); p.closePath(); return p; };
  if (id === 'combed') {
    const line: V[] = [[R - 16, -150], [R - 12, -190], [R - 44 + fw, -212], [s.cx + 4 + fw, -224], [s.cx - 48, -216], [L + 16, -192], [L + 14, -150]];
    const p = cap(6, -132, line); blob(c, p, col);
    c.save(); c.clip(p); for (let i = 0; i < 7; i++) stroke(c, `M${L + 6 + i * 26} -190 Q${s.cx + 10 + i * 9 - 40} ${-250 - i * 2} ${s.cx + 40 + fw + i * 5 - 20} -278`, 2.2, 'rgba(0,0,0,0.4)'); c.restore();
    stroke(c, `M${s.cx + 4 + fw} -222 Q${s.cx - 8 + fw} -246 ${s.cx - 14 + fw} -276`, 2.8);
  } else if (id === 'bald_sides') {
    for (const sd of [-1, 1]) {
      const e = (y: number) => (sd < 0 ? edgeAt(kind, v, y)[0] : edgeAt(kind, v, y)[1]), o = sd * 7, ip = sd * -1;
      const pts: V[] = [[e(-212) + o, -212], [e(-176) + o + sd * 4, -176], [e(-140) + o, -140]], inn: V[] = [[e(-136) + ip * 22 - sd * 0, -140], [e(-170) + ip * 30, -176], [e(-206) + ip * 16, -210]];
      const p = new Path2D(); p.moveTo(pts[0][0], pts[0][1]); lineTo(p, pts, 12); lineTo(p, inn, 12); p.closePath(); blob(c, p, col);
      c.save(); c.clip(p); for (let i = 0; i < 4; i++) stroke(c, `M${e(-200) - sd * 4} ${-200 + i * 18} q${ip * 18} 6 ${ip * 30} 14`, 2, 'rgba(0,0,0,0.4)'); c.restore();
    }
    for (let i = -1; i <= 1; i++) stroke(c, `M${s.cx + i * 22 + fw / 2} -262 q${5 + i * 3} -12 ${i * 4 + 3} -22`, 2.4, col);
  } else if (id === 'curls') {
    const cs: [number, number, number][] = [], n = 12;
    for (let i = 0; i <= n; i++) { const t = Math.PI + 0.18 + (i / n) * (Math.PI - 0.36); const r = 20 + ((i * 7) % 3) * 2.2; cs.push([s.cx + (s.rx + 7) * Math.cos(t), s.yc + (s.ry + 7) * Math.sin(t), r]); }
    for (let i = 0; i < 7; i++) { const x = L + 24 + i * ((R - L - 48) / 6) + fw * (i / 6), y = -208 - Math.sin((i / 6) * Math.PI) * 10 + (i % 2) * 7; cs.push([x, y, 17]); }
    const inner = new Path2D(); inner.moveTo(L + 10, -166); inner.bezierCurveTo(L, -250, R, -250, R - 10, -166); inner.bezierCurveTo(R - 40, -196, L + 40, -196, L + 10, -166);
    union(c, [{ circles: cs }, { path: inner }], col);
    cs.slice(0, 14).forEach(([x, y, r], i) => stroke(c, `M${x - r * 0.45} ${y + r * 0.2} q${r * 0.5} ${-r * 0.7} ${r * 0.9} ${r * 0.1}`, 2, 'rgba(0,0,0,0.4)'));
  } else if (id === 'wig') {
    const line: V[] = [[R + 8, -112], [R - 6, -168], [R - 40 + fw, -214], [s.cx + 22 + fw, -232], [s.cx + 2 + fw, -218], [s.cx - 22, -232], [L + 40, -214], [L + 6, -168], [L - 8, -112]];
    const p = cap(15, -112, line);
    const cs: [number, number, number][] = [];
    for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) cs.push([(sd < 0 ? L - 12 : R + 12) + sd * (i % 2) * 4, -176 + i * 36, 21 - i * 1.2]);
    union(c, [{ circles: cs }, { path: p }], col);
    c.save(); c.clip(p); for (let k = 0; k < 6; k++) stroke(c, `M${L - 20 + k * 30} -214 Q${L + k * 30} -250 ${L + 30 + k * 28} -230`, 2.2, 'rgba(0,0,0,0.38)'); c.restore();
    cs.forEach(([x, y, r]) => stroke(c, `M${x - r * 0.5} ${y - r * 0.3} q${r * 0.6} ${-r * 0.5} ${r} ${r * 0.3} q${-r * 0.2} ${r * 0.6} ${-r * 0.8} ${r * 0.5}`, 1.8, 'rgba(0,0,0,0.45)'));
  } else if (id === 'topknot') {
    for (const sd of [-1, 1]) { // slicked side hair (front of the scalp is shaved)
      const e = (y: number) => (sd < 0 ? edgeAt(kind, v, y)[0] : edgeAt(kind, v, y)[1]);
      const pts: V[] = [[e(-200) + sd * 5, -200], [e(-176) + sd * 6, -176], [e(-150) + sd * 4, -150]], inn: V[] = [[e(-148) - sd * 9, -152], [e(-176) - sd * 12, -178], [e(-204) - sd * 8, -206]];
      const p = new Path2D(); p.moveTo(pts[0][0], pts[0][1]); lineTo(p, pts, 10); lineTo(p, inn, 10); p.closePath(); blob(c, p, col);
    }
    const kx = s.cx - (v ? 24 : 0);
    const bun = new Path2D(); bun.ellipse(kx + 6, -296, 16, 26, 0.3, 0, Math.PI * 2); blob(c, bun, col); blob(c, new Path2D(`M${kx - 8} -272 q14 6 28 -2 l2 9 q-16 8 -32 2Z`), '#d9d3c2', 3); stroke(c, `M${kx + 2} -318 q10 14 0 28`, 2, 'rgba(255,255,255,0.25)');
  }
}

/** hair seen from behind: a cap hugging the back of the skull down to the nape (the front-view hair functions only know the forehead hairline) */
function histHairBack(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>) {
  const col = furCol(pal, 'hair', '#4a3a2e'), hw = (y: number) => NPC_HEAD_ANCHORS.halfWidth('back', y);
  if (id === 'topknot') { histHair(c, id, pal, 'npc', 0, false); return; }
  if (id === 'wig') { histHair(c, 'wig', pal, 'npc', 0, true); return; }
  const low = id === 'bald_sides' ? -108 : id === 'curls' ? -112 : -118, pad = id === 'curls' ? 9 : 5;
  const ys: number[] = []; for (let y = low; y > -250; y -= 6) ys.push(y);
  const yl = ys[ys.length - 1], xl = hw(yl).l - pad, xr = hw(yl).r + pad, tp = -268 - pad;
  const p = new Path2D(); ys.forEach((y, i) => { const x = hw(y).l - pad + (y > low - 14 ? 3 : 0); i ? p.lineTo(x, y) : p.moveTo(x, y); });
  p.bezierCurveTo(xl + (xr - xl) * 0.04, yl - 30, xl + (xr - xl) * 0.2, tp, (xl + xr) / 2, tp); p.bezierCurveTo(xr - (xr - xl) * 0.2, tp, xr - (xr - xl) * 0.04, yl - 30, xr, yl);
  ys.slice().reverse().forEach((y) => p.lineTo(hw(y).r + pad - (y > low - 14 ? 3 : 0), y));
  const nl = hw(low + 2), nape = [[nl.r - 2, low], [(nl.l + nl.r) / 2 + 20, low + 16], [(nl.l + nl.r) / 2 - 20, low + 14], [nl.l + 2, low]] as V[];
  p.lineTo(nape[0][0], nape[0][1]); lineTo(p, nape, 8); p.closePath();
  if (id === 'bald_sides') { // horseshoe of hair round the sides + nape, bald dome on top
    const hole = new Path2D(); hole.ellipse(0, -196, Math.max(20, hw(-196).r - 24), 70, 0, 0, Math.PI * 2); p.addPath(hole);
    c.save(); c.fillStyle = col; c.fill(p, 'evenodd'); c.restore(); stroke(c, p, PAD * 2);
    for (let i = 0; i < 3; i++) stroke(c, `M${-18 + i * 18} -262 q3 -10 2 -20`, 2.2, col);
    return;
  }
  if (id === 'curls') {
    const cs: [number, number, number][] = []; ys.forEach((y, i) => { if (i % 2 === 0) { cs.push([hw(y).l - pad + 4, y, 16]); cs.push([hw(y).r + pad - 4, y, 16]); } });
    for (let i = 0; i <= 9; i++) { const t = Math.PI + 0.15 + (i / 9) * (Math.PI - 0.3); cs.push([Math.cos(t) * (hw(-190).r + 4), -190 + Math.sin(t) * 82, 20]); }
    for (let i = 0; i < 5; i++) cs.push([-70 + i * 35, low + 6 + (i % 2) * 5, 17]);
    union(c, [{ circles: cs }, { path: p }], col);
    cs.forEach(([x, y, r]) => stroke(c, `M${x - r * 0.45} ${y + r * 0.2} q${r * 0.5} ${-r * 0.7} ${r * 0.9} ${r * 0.1}`, 2, 'rgba(0,0,0,0.4)'));
    return;
  }
  blob(c, p, col);
  c.save(); c.clip(p); for (let i = 0; i < 9; i++) stroke(c, `M${-110 + i * 26} ${low + 6} Q${-70 + i * 18} -200 ${-20 + i * 5} -270`, 2, 'rgba(0,0,0,0.35)'); c.restore();
  stroke(c, `M0 -268 Q-4 -230 -2 -190`, 2.4, 'rgba(0,0,0,0.5)'); // parting at the crown
}

// ---------------------------------------------------------------- beards
const jawCtr = (v: number): V => (v ? [wAt('q34', -100).cx, -100] : [0, -100]);
function jawOffset(kind: Kind, v: number, t: number, cut: number): V[] { // jaw outline pushed outward by t from the head centre
  const ctr = jawCtr(v);
  const far: V[] = []; for (let y = -6; y >= -124; y -= 6) far.push([wAt('q34', y).r - 1, y]);
  const base: V[] = v ? [...samples(NPC_JAW, 24).reverse(), ...far] : HA.jaw(v); // 3/4: near jaw line round the chin (NPC_JAW reversed: near cheek -> chin) then up the far cheek along the silhouette
  return base.filter((p) => p[1] >= cut).map((p) => { const dx = p[0] - ctr[0], dy = p[1] - ctr[1], d = Math.hypot(dx, dy) || 1; return [p[0] + (dx / d) * t, p[1] + (dy / d) * t] as V; });
}
function histBeard(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>, kind: Kind, v: number, st: HeadSt) {
  const col = furCol(pal, 'beard', furCol(pal, 'hair', '#4a3a2e')), skin = '#a8a8a8', m = HA.mouth(v);
  const gloss = (p: Path2D) => { c.save(); c.clip(p); for (let i = 0; i < 9; i++) stroke(c, `M${-80 + i * 20 + (v ? 20 : 0)} ${-70 + (i % 3) * 8} q4 22 -2 44`, 2, 'rgba(0,0,0,0.32)'); c.restore(); };
  const mouthBack = () => { const F = NPC_FACE[v ? 'q34' : 'front']; c.fillStyle = skin; c.beginPath(); c.ellipse(m[0], m[1], F.mw + 9, 15, 0, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${m[0] - F.mw - 9} ${m[1]} A${F.mw + 9} 15 0 0 0 ${m[0] + F.mw + 9} ${m[1]}`), 2.4); npcMouth(c, F.mouth, F.mw, st, exprMouth(st), v ? 'q34' : 'front'); };
  if (id === 'full' || id === 'bushy') {
    const bushy = id === 'bushy', t = bushy ? 16 : 7, out = jawOffset(kind, v, t, v ? -92 : -134);
    const f = v ? 1 : 0;
    const inner: V[] = v ? ([[112, -108], [96, -84], [76, -64], [34, -58], [-10, -74], [-46, -94], [-66, -112]] as V[]).map(([x, y]) => [x + Q34X, y] as V) : [[104, -128], [72, -100], [40, -76], [2, -62], [-36, -76], [-72, -100], [-104, -128]];
    const p = new Path2D(); p.moveTo(out[0][0], out[0][1]); lineTo(p, out, 14); lineTo(p, inner, 14); p.closePath();
    void f;
    if (bushy) { const cs: [number, number, number][] = []; const sp = samples(out, 28); sp.forEach((q, i) => cs.push([q[0], q[1], 16 + (i % 3) * 2.2])); const tip = jawOffset(kind, v, 28, -20); samples(tip, 8).forEach((q, i) => cs.push([q[0], q[1] + 4, 12 + (i % 2) * 3])); union(c, [{ circles: cs }, { path: p }], col); }
    else blob(c, p, col);
    gloss(p); mouthBack();
  } else if (id === 'chinstrap') { // a fur band hugging the jaw line: tapers to a point at each sideburn, fullest under the chin
    const cut = v ? -98 : -128, n = 40, bp = jawOffset(kind, v, 0, cut), sp = samples(bp, n), ctr = jawCtr(v);
    const prof = (u: number) => Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.75);
    const ring = (f: (u: number) => number) => sp.map((q, i) => { const dx = q[0] - ctr[0], dy = q[1] - ctr[1], d = Math.hypot(dx, dy) || 1, t = f(i / (sp.length - 1)); return [q[0] + (dx / d) * t, q[1] + (dy / d) * t] as V; });
    const out = ring((u) => 3 + 13 * prof(u)), inn = ring((u) => -2 - 21 * prof(u) * (v && u > 0.5 ? 0.45 : 0.9));
    const p = new Path2D(); p.moveTo(out[0][0], out[0][1]); out.forEach((q) => p.lineTo(q[0], q[1])); inn.slice().reverse().forEach((q) => p.lineTo(q[0], q[1])); p.closePath(); blob(c, p, col); gloss(p);
  } else if (id === 'goatee') {
    const cx = v ? HA.mouth(v)[0] : 2; multiLimb(c, [{ pts: [[cx, -34], [cx, -6], [cx + 4, 22]], r: [22, 17, 7] }], col, PAD * 0.9);
  }
}

// ---------------------------------------------------------------- moustaches
function histMoustache(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>, v: number) {
  const col = furCol(pal, 'moustache', furCol(pal, 'beard', furCol(pal, 'hair', '#4a3a2e'))), [mx, my] = HA.lip(v), sx = v ? 0.84 : 1;
  c.save(); c.translate(mx, my); c.scale(sx * 0.82, 0.8);
  const two = (a: V[], r: number[]) => [{ pts: a, r }, { pts: mir(a), r }];
  if (id === 'pencil') multiLimb(c, [{ pts: [[-34, 2], [0, -3], [34, 2]], r: [5, 6, 5] }], col, 3.6);
  else if (id === 'walrus') multiLimb(c, [{ pts: [[-40, 3], [0, -4], [40, 3]], r: [14, 17, 14] }, ...two([[30, 6], [48, 18], [52, 34]], [14, 10, 5])], col);
  else if (id === 'handlebar') multiLimb(c, [{ pts: [[-30, 2], [0, -4], [30, 2]], r: [9, 11, 9] }, ...two([[26, 2], [54, 8], [74, 0], [82, -16], [72, -26]], [9, 7, 5.5, 4, 2.4])], col);
  else if (id === 'imperial') multiLimb(c, [{ pts: [[-22, 3], [0, -3], [22, 3]], r: [6, 7.5, 6] }, ...two([[20, 3], [48, 0], [78, -12], [92, -36]], [6, 5, 3.4, 1.6]), { pts: [[0, 24], [0, 36]], r: [8, 3] }], col, PAD * 0.7);
  c.restore();
}

// ---------------------------------------------------------------- glasses
function histGlasses(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>, kind: Kind, v: number) {
  const e = HA.eyes(v), lens = pal.lens ?? 'rgba(210,235,255,0.25)', fr = pal.frame ?? INK, near = 22, far = v ? 18 : 22;
  const lensP = (x: number, y: number, r: number, sq: boolean) => { const p = new Path2D(); if (sq) p.roundRect(x - r, y - r * 0.8, r * 2, r * 1.6, 8); else p.ellipse(x, y, r, r, 0, 0, Math.PI * 2); return p; };
  const draw = (x: number, y: number, r: number, sq: boolean, lw = 4.2) => { const p = lensP(x, y, r, sq); c.fillStyle = lens; c.fill(p); stroke(c, p, lw, fr); };
  if (id === 'monocle') { draw(e[1][0], e[1][1], 25, false, 4.6); stroke(c, `M${e[1][0] + 8} ${e[1][1] + 24} q10 30 -8 64 q-16 28 -40 30`, 2, INK); return; }
  const sq = id === 'square', r = id === 'pince' ? 19 : near;
  draw(e[0][0], e[0][1], v ? near : r, sq); draw(e[1][0], e[1][1], v ? far : r, sq);
  stroke(c, `M${e[0][0] + r - 2} ${e[0][1] - 6} Q${(e[0][0] + e[1][0]) / 2} ${e[0][1] - 16} ${e[1][0] - (v ? far : r) + 2} ${e[1][1] - 6}`, 4, fr);
  if (id !== 'pince') { stroke(c, `M${e[0][0] - near} ${e[0][1] - 4} L${(v ? -100 : -104)} ${e[0][1] - 2}`, 3.6, fr); if (!v) stroke(c, `M${e[1][0] + r} ${e[1][1] - 4} L104 ${e[1][1] - 2}`, 3.6, fr); }
  else stroke(c, `M${e[0][0] - r} ${e[0][1] - 6} q-14 -14 -22 -30`, 2, INK);
}

// ---------------------------------------------------------------- hats (head-local; origin = seat line on the head, y up negative; l/r = skull edges at the seat)
const HAT_SEAT: Record<string, number> = { top: -208, bowler: -204, fedora: -206, flat: -200, peaked: -204, helmet: -206, bicorn: -200, crown: -196, laurel: -214, captain: -206, watch: -206 };
const hatCol = (pal: Record<string, string>, k: string, d: string) => pal[k] ?? d;
function brimmed(c: CanvasRenderingContext2D, o: { cx: number; hw: number; fwd: number; brimR: number; brimRy: number; crown: Path2D; fill: string; brimFill: string; band: [number, number]; bandCol: string; dent?: boolean; trim?: string; top?: V }) {
  const brim = new Path2D(); brim.moveTo(o.cx - o.brimR, 0); brim.bezierCurveTo(o.cx - o.brimR, -o.brimRy * 1.1, o.cx - o.brimR * 0.5, -o.brimRy * 1.6, o.cx, -o.brimRy * 1.6); brim.bezierCurveTo(o.cx + o.brimR * 0.5, -o.brimRy * 1.6, o.cx + o.brimR + o.fwd, -o.brimRy * 1.1, o.cx + o.brimR + o.fwd, 0); brim.bezierCurveTo(o.cx + o.brimR + o.fwd, o.brimRy * 1.5, o.cx + o.brimR * 0.5, o.brimRy * 2.1, o.cx, o.brimRy * 2.1); brim.bezierCurveTo(o.cx - o.brimR * 0.5, o.brimRy * 2.1, o.cx - o.brimR, o.brimRy * 1.5, o.cx - o.brimR, 0); brim.closePath();
  blob(c, brim, o.brimFill);
  blob(c, o.crown, o.fill);
  c.save(); c.clip(o.crown); c.fillStyle = o.bandCol; c.fillRect(o.cx - 400, o.band[0], 800, o.band[1] - o.band[0]); stroke(c, `M${o.cx - 300} ${o.band[0]} H${o.cx + 300}`, 2.4, 'rgba(0,0,0,0.5)'); c.restore();
  stroke(c, o.crown, PAD * 2);
}
export function histHat(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>, kind: Kind, v: number, y0: number, lift: number, rot: number, back = false) {
  const [l, r] = edgeAt(kind, v, y0), cx = (l + r) / 2 + (v ? 5 : 0), hw = (r - l) / 2, fwd = v ? 14 : 0;
  c.save(); c.translate(0, y0 - lift); c.rotate(rot);
  if (id === 'top') {
    const cw = hw * (v || back ? 1.06 : 0.97), H = 118, col = hatCol(pal, 'hat', '#1b1b21');
    const crown = new Path2D(); crown.moveTo(cx - cw, 3); crown.lineTo(cx - cw - 4, -H + 12); crown.quadraticCurveTo(cx - cw - 4, -H, cx - cw + 12, -H); crown.lineTo(cx + cw - 12, -H); crown.quadraticCurveTo(cx + cw + 4, -H, cx + cw + 4, -H + 12); crown.lineTo(cx + cw, 3); crown.quadraticCurveTo(cx, 18, cx - cw, 3); crown.closePath();
    brimmed(c, { cx, hw, fwd, brimR: hw + 26, brimRy: 9, crown, fill: col, brimFill: col, band: [-42, -10], bandCol: hatCol(pal, 'band', '#3d3d4a') });
    const topE = new Path2D(); topE.ellipse(cx, -H + 1, cw + 2, 8, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.10)'; c.fill(topE); stroke(c, topE, 2, 'rgba(255,255,255,0.22)');
    stroke(c, `M${cx - cw * 0.5} ${-H + 18} V-50`, 2.6, 'rgba(255,255,255,0.16)');
  } else if (id === 'bowler') {
    const cw = hw * 0.92, col = hatCol(pal, 'hat', '#2a2a30');
    const crown = new Path2D(); crown.moveTo(cx - cw, 3); crown.bezierCurveTo(cx - cw - 4, -46, cx - cw * 0.6, -92, cx, -94); crown.bezierCurveTo(cx + cw * 0.6, -92, cx + cw + 4, -46, cx + cw, 3); crown.quadraticCurveTo(cx, 18, cx - cw, 3); crown.closePath();
    brimmed(c, { cx, hw, fwd, brimR: cw + 20, brimRy: 8, crown, fill: col, brimFill: col, band: [-24, -4], bandCol: hatCol(pal, 'band', '#111116') });
    stroke(c, `M${cx - cw * 0.5} -78 Q${cx - cw * 0.28} -88 ${cx - 4} -88`, 3, 'rgba(255,255,255,0.22)');
  } else if (id === 'fedora') {
    const cw = hw * 0.8, col = hatCol(pal, 'hat', '#7b6a52');
    const crown = new Path2D(); crown.moveTo(cx - cw, 3); crown.bezierCurveTo(cx - cw - 2, -44, cx - cw + 2, -82, cx - cw + 24, -90); crown.quadraticCurveTo(cx - 8, -100, cx, -78); crown.quadraticCurveTo(cx + 8, -100, cx + cw - 24, -90); crown.bezierCurveTo(cx + cw - 2, -82, cx + cw + 2, -44, cx + cw, 3); crown.quadraticCurveTo(cx, 18, cx - cw, 3); crown.closePath();
    brimmed(c, { cx, hw, fwd, brimR: hw + 28, brimRy: 10, crown, fill: col, brimFill: col, band: [-30, -6], bandCol: hatCol(pal, 'band', '#3a2f26') });
    stroke(c, `M${cx - cw + 20} -88 Q${cx - 18} -64 ${cx - 6} -78 M${cx + cw - 20} -88 Q${cx + 18} -64 ${cx + 6} -78`, 2.4, 'rgba(0,0,0,0.5)');
  } else if (id === 'flat') {
    const col = hatCol(pal, 'cap', hatCol(pal, 'hat', '#6b5d4e')), fr = v ? 1 : 0, rr = r + 6 + fwd * 0.5;
    const pk = new Path2D(); if (fr) { pk.moveTo(cx + 6, 0); pk.quadraticCurveTo(rr + 24, -6, rr + 58, 16); pk.quadraticCurveTo(rr + 28, 30, cx + 12, 26); pk.closePath(); } else { pk.moveTo(l + 8, 2); pk.quadraticCurveTo(cx, 12, r - 8, 2); pk.quadraticCurveTo(r - 2, 32, cx, 36); pk.quadraticCurveTo(l + 2, 32, l + 8, 2); pk.closePath(); }
    if (!back) blob(c, pk, hatCol(pal, 'peak', '#4a4036'));
    const crown = new Path2D(); crown.moveTo(l - 4, 8); crown.bezierCurveTo(l - 12, -40, l + 6, -78, cx - 4, -78); crown.bezierCurveTo(cx + 24, -78, rr + 8, -46, rr, 8); crown.quadraticCurveTo(cx, 20, l - 4, 8); crown.closePath();
    blob(c, crown, col);
    c.save(); c.clip(crown); for (let i = 1; i < 5; i++) stroke(c, `M${cx} -78 Q${l + i * (rr - l) / 5} -30 ${l - 4 + i * (rr - l + 4) / 5} 14`, 1.8, 'rgba(0,0,0,0.3)'); c.restore();
    c.fillStyle = col; c.beginPath(); c.arc(cx, -78, 6, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${cx - 6} -78 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0`), 2.6);
  } else if (id === 'peaked') { // level service cap: band, a crown that flares past the band, a patent visor
    const col = hatCol(pal, 'hat', '#1f2c5c'), top = hatCol(pal, 'top', col), gold = hatCol(pal, 'gold', '#d9b23c');
    const crown = new Path2D(); crown.moveTo(l - 4, 6); crown.lineTo(l - 5, -26); crown.bezierCurveTo(l - 24, -40, l - 14, -66, l + 24, -70); crown.quadraticCurveTo(cx, -78, r - 24, -70); crown.bezierCurveTo(r + 14, -66, r + 24, -40, r + 5, -26); crown.lineTo(r + 4, 6); crown.quadraticCurveTo(cx, 20, l - 4, 6); crown.closePath();
    const vis = new Path2D();
    if (v) { vis.moveTo(cx - 30, 8); vis.quadraticCurveTo(cx + 20, 0, r + 6, 4); vis.quadraticCurveTo(r + 42, 12, r + 36, 20); vis.quadraticCurveTo(r + 10, 34, cx + 10, 26); vis.quadraticCurveTo(cx - 20, 22, cx - 30, 8); vis.closePath(); }
    else { vis.moveTo(l + 4, 8); vis.quadraticCurveTo(cx, 22, r - 4, 8); vis.quadraticCurveTo(r + 2, 34, cx, 38); vis.quadraticCurveTo(l - 2, 34, l + 4, 8); vis.closePath(); }
    if (!back) blob(c, vis, '#17171c'); if (!back) { c.save(); c.clip(vis); stroke(c, v ? `M${cx - 10} 16 Q${r - 4} 14 ${r + 26} 18` : `M${l + 24} 20 Q${cx} 30 ${r - 24} 20`, 2.4, 'rgba(255,255,255,0.18)'); c.restore(); }
    blob(c, crown, top);
    c.save(); c.clip(crown); c.fillStyle = col; c.fillRect(l - 40, -26, r - l + 80, 60); stroke(c, `M${l - 40} -26 Q${cx} -20 ${r + 40} -26`, 2.4, 'rgba(0,0,0,0.5)'); c.restore();
    stroke(c, crown, PAD * 2);
    stroke(c, `M${l - 3} -14 Q${cx} 0 ${r + 3} -14`, 3.2, gold);
    const bx = cx + (v ? 16 : 0); if (!back) { c.fillStyle = gold; c.beginPath(); c.ellipse(bx, -8, 14, 12, 0, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${bx - 14} -8 a14 12 0 1 0 28 0 a14 12 0 1 0 -28 0`), 2.6); c.fillStyle = '#c8321f'; c.beginPath(); c.arc(bx, -8, 4.4, 0, Math.PI * 2); c.fill(); }
  } else if (id === 'helmet') {
    const col = hatCol(pal, 'hat', '#8a929b'), gold = hatCol(pal, 'gold', '#d9b23c');
    const dome = new Path2D(); dome.moveTo(l - 6, 4); dome.bezierCurveTo(l - 10, -52, l + 14, -104, cx, -108); dome.bezierCurveTo(r - 14, -104, r + 10, -52, r + 6, 4); dome.quadraticCurveTo(cx, 16, l - 6, 4); dome.closePath();
    blob(c, dome, col);
    stroke(c, `M${cx - hw * 0.42} -86 Q${cx - hw * 0.2} -102 ${cx - 6} -104`, 3, 'rgba(255,255,255,0.35)');
    const rim = new Path2D(); rim.moveTo(l - 8, 2); rim.quadraticCurveTo(cx, 24, r + 8, 2); rim.lineTo(r + 8, -10); rim.quadraticCurveTo(cx, 10, l - 8, -10); rim.closePath(); blob(c, rim, gold, 4);
    const pl = new Path2D(); if (!back) { pl.moveTo(cx - 24, -40); pl.lineTo(cx + 24, -40); pl.lineTo(cx + 18, -8); pl.quadraticCurveTo(cx, 4, cx - 18, -8); pl.closePath(); blob(c, pl, gold, 3.6);
    c.fillStyle = '#111'; c.beginPath(); c.arc(cx, -24, 5, 0, Math.PI * 2); c.fill(); }
    const sp = new Path2D(); sp.moveTo(cx - 10, -106); sp.lineTo(cx, -146); sp.lineTo(cx + 10, -106); sp.closePath(); blob(c, sp, gold, 4); c.fillStyle = gold; c.beginPath(); c.arc(cx, -108, 11, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${cx - 11} -108 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0`), 3.4);
  } else if (id === 'crown') {
    const gold = hatCol(pal, 'hat', '#d9b23c'), n = 5, bw = r - l + 8;
    const velvet = new Path2D(); velvet.moveTo(l + 8, -20); velvet.bezierCurveTo(l, -70, cx - 30, -88, cx, -84); velvet.bezierCurveTo(cx + 30, -88, r, -70, r - 8, -20); velvet.closePath(); blob(c, velvet, hatCol(pal, 'velvet', '#9b1f2e'));
    const body = new Path2D(); body.moveTo(l - 2, 6); body.lineTo(l - 4, -30);
    for (let i = 0; i < n; i++) { const x0 = l - 4 + (bw * i) / n, x1 = l - 4 + (bw * (i + 1)) / n; body.lineTo(x0 + (x1 - x0) * 0.1, -32); body.lineTo((x0 + x1) / 2, -64 - (i % 2 === 0 ? 8 : 0)); body.lineTo(x1 - (x1 - x0) * 0.1, -32); }
    body.lineTo(r + 4, -30); body.lineTo(r + 2, 6); body.quadraticCurveTo(cx, 20, l - 2, 6); body.closePath();
    blob(c, body, gold);
    for (let i = 0; i < n; i++) { const x = l - 4 + (bw * (i + 0.5)) / n, y = -66 - (i % 2 === 0 ? 8 : 0); c.fillStyle = '#f4f0e0'; c.beginPath(); c.arc(x, y - 5, 6, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${x - 6} ${y - 5} a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0`), 2.4); }
    if (!back) for (let i = 0; i < 3; i++) { const x = cx - 40 + i * 40 + (v ? 6 : 0); c.fillStyle = ['#c8321f', '#2a6bd1', '#c8321f'][i]; c.beginPath(); c.ellipse(x, -8, 8, 8, 0, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${x - 8} -8 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0`), 2.4); }
  } else if (id === 'bicorn') {
    const W = hw * 1.42, col = hatCol(pal, 'hat', '#1b1b21'), trim = hatCol(pal, 'gold', '#d9b23c');
    const p = new Path2D(); p.moveTo(cx - W, -8); p.bezierCurveTo(cx - W * 0.92, -50, cx - W * 0.5, -86, cx, -72); p.bezierCurveTo(cx + W * 0.5, -86, cx + W * 0.92, -50, cx + W, -8); p.bezierCurveTo(cx + W * 0.78, 12, cx + W * 0.4, 18, cx, 14); p.bezierCurveTo(cx - W * 0.4, 18, cx - W * 0.78, 12, cx - W, -8); p.closePath();
    blob(c, p, col);
    stroke(c, `M${cx - W + 10} -10 C${cx - W * 0.9 + 6} -44 ${cx - W * 0.5} -76 ${cx} -62 C${cx + W * 0.5} -76 ${cx + W * 0.9 - 6} -44 ${cx + W - 10} -10`, 3.2, trim);
    stroke(c, `M${cx - W * 0.7} 4 Q${cx} 22 ${cx + W * 0.7} 4`, 2, 'rgba(255,255,255,0.15)');
    const kx = cx + W * 0.62; if (!back) { c.fillStyle = '#c8321f'; c.beginPath(); c.arc(kx, -22, 15, 0, Math.PI * 2); c.fill(); c.fillStyle = '#f4f0e0'; c.beginPath(); c.arc(kx, -22, 10, 0, Math.PI * 2); c.fill(); c.fillStyle = '#2a4ea0'; c.beginPath(); c.arc(kx, -22, 5, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${kx - 15} -22 a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0`), 2.8); }
  } else if (id === 'laurel') {
    const leaf = hatCol(pal, 'hat', '#5c7a3a');
    const pts: V[] = []; for (let i = 0; i <= 12; i++) { const t = i / 12, x = l - 2 + (r - l + 4) * t, y = -14 - Math.sin(t * Math.PI) * 6 + Math.pow(Math.abs(t - 0.5) * 2, 2.4) * 16; pts.push([x, y]); }
    const cs: [number, number, number][] = []; const sp = samples(pts, 12); sp.forEach((q, i) => cs.push([q[0], q[1], 8]));
    union(c, [{ circles: cs }], leaf, 3.6);
    pts.forEach((q, i) => { const a = i < 6 ? -0.9 : -2.2; for (const sd of [-1, 1]) { c.save(); c.translate(q[0], q[1] + sd * 7); c.rotate(a * (i < 6 ? 1 : 1) + sd * 0.7); const lp = new Path2D(); lp.ellipse(0, -8, 5.4, 12, 0, 0, Math.PI * 2); blob(c, lp, '#6f9145', 3); c.restore(); } });
  }
  c.restore();
}

// ---------------------------------------------------------------- garments for historical figures (data -> Outfit)
const GARMENTS: Record<string, (p: Record<string, string>) => Outfit> = {
  coat_military: (p) => ({ torso: p.coat ?? '#2a4a3a', sleeve: p.coat ?? '#2a4a3a', trousers: p.trousers ?? '#efece2', shoe: '#16161b', hem: 'long', hemY: -300, detail: 'military', epaulette: p.gold ?? '#d9b23c', palette: p, bands: [{ t: 0.86, w: 12, color: p.cuff ?? '#c8321f' }] }),
  coat_admiral: (p) => ({ torso: p.coat ?? '#1b2756', sleeve: p.coat ?? '#1b2756', trousers: p.trousers ?? '#1b2756', shoe: '#16161b', hem: 'long', hemY: -318, detail: 'admiral', epaulette: p.gold ?? '#d9b23c', palette: p, bands: [{ t: 0.76, w: 6, color: '#d9b23c' }, { t: 0.84, w: 6, color: '#d9b23c' }, { t: 0.92, w: 6, color: '#d9b23c' }] }),
  frock: (p) => ({ torso: p.coat ?? '#19191f', sleeve: p.coat ?? '#19191f', trousers: p.trousers ?? '#222229', shoe: '#101014', hem: 'long', hemY: -262, detail: 'frock', palette: p }),
  suit3: (p) => ({ torso: p.coat ?? '#3a3d4a', sleeve: p.coat ?? '#3a3d4a', trousers: p.trousers ?? '#3a3d4a', shoe: '#14141a', hem: 'jacket', hemY: -350, detail: 'suit', pin: p.pin ?? 'rgba(255,255,255,0.28)', palette: p }),
  toga: (p) => ({ torso: p.coat ?? '#f2eee2', trousers: undefined, shoe: '#6b4a2a', hem: 'robe', hemY: -78, detail: 'toga', palette: p }),
  kimono: (p) => ({ torso: p.coat ?? '#2b3a5c', sleeve: p.coat ?? '#2b3a5c', trousers: p.trousers ?? '#3a3a44', shoe: '#e8e2d0', hem: 'robe', hemY: -76, detail: 'kimono', palette: p }),
  robe_royal: (p) => ({ torso: p.coat ?? '#9b1f2e', sleeve: p.coat ?? '#9b1f2e', trousers: '#efe8d6', shoe: '#2a1d14', hem: 'robe', hemY: -66, detail: 'royal', palette: p }),
};
function histOutfit(h: HistSpec): Outfit {
  const pal = { ...(h.palette ?? {}), ...(h.colors ?? {}) }, g = h.garment ?? h.uniform ?? h.robe;
  const base: Outfit = g && GARMENTS[g] ? GARMENTS[g](pal) : { ...OUTFITS.bare };
  return { ...base, hat: undefined, hatColors: undefined };
}

/** the historical presets of the 12-figure sheet (data only) */
export const HISTORICAL: Record<string, HistSpec> = {
  admiral: { hair: 'combed', beard: 'bushy', hat: 'peaked', garment: 'coat_admiral', medals: 3, palette: { hair: '#d8d4cc', hat: '#1b2756', coat: '#1b2756' } },
  magnate: { hair: 'combed', moustache: 'handlebar', hat: 'bowler', glasses: 'round', garment: 'suit3', palette: { hair: '#5a4a3a', hat: '#2a2a30', coat: '#4a4640', trousers: '#4a4640', pin: 'rgba(255,255,255,0.30)' } },
  napoleon: { hair: 'combed', hat: 'bicorn', garment: 'coat_military', medals: 2, sash: '#c8321f', palette: { hair: '#5a4030', hat: '#1b1b21', coat: '#27407a', facing: '#f2efe6', collar: '#c8321f' } },
  lincoln: { hair: 'combed', beard: 'chinstrap', hat: 'top', garment: 'frock', palette: { hair: '#2a2420', hat: '#1b1b21', coat: '#19191f' } },
  churchill: { hair: 'bald_sides', hat: 'bowler', garment: 'suit3', palette: { hair: '#c9c4ba', hat: '#26262c', coat: '#2f3544', trousers: '#2f3544', pin: 'rgba(255,255,255,0.35)', tie: '#2b4aa0' } },
  caesar: { hair: 'combed', hat: 'laurel', garment: 'toga', palette: { hair: '#3a3028', hat: '#5c7a3a', coat: '#f2eee2', stripe: '#7a2a7a' } },
  samurai: { hair: 'topknot', beard: 'goatee', moustache: 'pencil', garment: 'kimono', palette: { hair: '#17171c', coat: '#2b3a5c', trousers: '#3a3a44', collar: '#e8e2d0' } },
  sunking: { hair: 'wig', moustache: 'pencil', hat: 'crown', garment: 'robe_royal', medals: 1, palette: { hair: '#6b4a2a', hat: '#d9b23c', coat: '#9b1f2e' } },
  physicist: { hair: 'curls', moustache: 'walrus', garment: 'suit3', palette: { hair: '#cfcbc2', coat: '#6a6358', trousers: '#6a6358', tie: '#8a3a2a' } },
  kaiser: { hair: 'combed', moustache: 'imperial', hat: 'helmet', garment: 'coat_military', medals: 4, sash: '#f2efe6', palette: { hair: '#8a7a68', hat: '#8a929b', coat: '#6b7480', facing: '#c8321f', collar: '#c8321f' } },
  rough_rider: { hair: 'combed', moustache: 'walrus', glasses: 'pince', hat: 'fedora', garment: 'suit3', palette: { hair: '#6b5440', hat: '#7b6a52', coat: '#6a5a3a', trousers: '#6a5a3a', tie: '#8a2a1a' } },
  general: { hair: 'combed', beard: 'full', hat: 'peaked', garment: 'coat_military', medals: 2, sash: '#d9b23c', palette: { hair: '#5a4a3a', hat: '#2a3a66', top: '#2a3a66', coat: '#2a3a66', trousers: '#3a4a7a', facing: '#2a3a66', collar: '#2a3a66' } },
};
const histOf = (id: string | undefined, ref?: unknown): HistSpec | undefined => {
  if (ref && typeof ref === 'object') { const r = ref as HistSpec; return r; }
  const k = typeof ref === 'string' ? ref : id?.startsWith('hist_') ? id.slice(5) : undefined;
  return k ? HISTORICAL[k] : undefined;
};

// ---------------------------------------------------------------- sash + medals (inside the torso clip: part of the garment fill)
function histBody(c: CanvasRenderingContext2D, h: HistSpec, P: Prof, tw: number, shift: number, hemY: number, view = 0) {
  const pal = { ...(h.palette ?? {}), ...(h.colors ?? {}) }, nx = shift + (view === 1 ? 12 : 0), back = view === 2, sy = P.shY - 30;
  if (h.sash) {
    if (back) { c.save(); c.translate(nx, 0); c.scale(-1, 1); c.translate(-nx, 0); }
    const sc = h.sash, p = new Path2D(); const x0 = nx - 72 * tw, y0 = sy - 4, x1 = nx + 118 * tw, y1 = hemY - 54;
    p.moveTo(x0 - 2, y0 - 30); p.lineTo(x0 + 34, y0 - 30); p.lineTo(x1 + 8, y1 - 18); p.lineTo(x1 - 34, y1 + 22); p.closePath();
    c.fillStyle = sc; c.fill(p); stroke(c, p, 3.4);
    stroke(c, `M${x0 + 12} ${y0 - 30} L${x1 - 14} ${y1 + 2}`, 1.8, 'rgba(0,0,0,0.25)');
    const bx = x1 - 14, by = y1 + 4; if (!back) blob(c, new Path2D(`M${bx} ${by} l-26 -12 l4 24Z M${bx} ${by} l26 -12 l-4 24Z`), sc, 3.4); if (!back) { c.fillStyle = pal.gold ?? '#d9b23c'; c.beginPath(); c.arc(bx, by, 7, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${bx - 7} ${by} a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0`), 2.4); }
    if (back) c.restore();
  }
  if (back) return;
  const med = Array.isArray(h.medals) ? h.medals.length : h.medals ?? 0;
  for (let i = 0; i < med; i++) {
    const x = nx + (28 + i * 25) * tw, y = sy + 84 + (i % 2) * 6, rib = ['#c8321f', '#2a4ea0', '#2f7a3a', '#d9b23c'][i % 4];
    blob(c, new Path2D(`M${x - 8} ${y - 34} L${x + 8} ${y - 34} L${x + 9} ${y} L${x - 9} ${y}Z`), rib, 3);
    c.fillStyle = '#e1bf4c'; c.beginPath(); c.arc(x, y + 10, 11, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${x - 11} ${y + 10} a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0`), 3); stroke(c, new Path2D(`M${x - 5} ${y + 10} a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0`), 1.6, 'rgba(0,0,0,0.45)');
  }
}

// garment details (inside the torso clip: they are the garment surface, not stamped pieces)
const pal0 = (O: Outfit) => O.palette ?? {};
function histDetails(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, hemY: number, view = 0) {
  const f3 = view === 1, nx = shift + (f3 ? 12 : 0), sy = P.shY - 30, pal = O.palette ?? {}, gold = pal.gold ?? '#d9b23c', coat = O.torso ?? '#222';
  const lapel = (s: number, col: string, h = 130) => { const fk = f3 && s > 0 ? 0.74 : 1, p = new Path2D(`M${nx + s * 26 * fk} ${sy - 6} L${nx + s * 64 * tw * fk} ${sy + 6} L${nx + s * 58 * tw * fk} ${sy + h} L${nx + s * 6} ${sy + h * 0.6}Z`); c.fillStyle = col; c.fill(p); stroke(c, p, 3.6); };
  const dots = (xs: number[], y0: number, n: number, dy: number, col = gold) => xs.forEach((x) => { for (let i = 0; i < n; i++) { c.fillStyle = col; c.beginPath(); c.arc(nx + x * tw, y0 + i * dy, 5.4, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx + x * tw - 5.4} ${y0 + i * dy} a5.4 5.4 0 1 0 10.8 0 a5.4 5.4 0 1 0 -10.8 0`), 1.8); } });
  const shirtV = (w: number, d: number, col = '#f6f4ee') => { c.fillStyle = col; c.beginPath(); c.moveTo(nx - w, sy - 6); c.lineTo(nx, sy + d); c.lineTo(nx + w, sy - 6); c.closePath(); c.fill(); stroke(c, `M${nx - w} ${sy - 6} L${nx} ${sy + d} L${nx + w} ${sy - 6}`, 3); };
  const bow = (col: string, dot?: string) => { const p = new Path2D(`M${nx} ${sy + 24} L${nx - 28} ${sy + 12} Q${nx - 32} ${sy + 28} ${nx - 28} ${sy + 42} Z M${nx} ${sy + 24} L${nx + 28} ${sy + 12} Q${nx + 32} ${sy + 28} ${nx + 28} ${sy + 42} Z`); c.fillStyle = col; c.fill(p); stroke(c, p, 3.4); if (dot) { c.fillStyle = dot; for (const [dx, dy] of [[-18, 20], [-18, 32], [18, 20], [18, 32], [-24, 26], [24, 26]]) { c.beginPath(); c.arc(nx + dx, sy + dy, 2.1, 0, Math.PI * 2); c.fill(); } } blob(c, new Path2D(`M${nx - 6} ${sy + 18} h12 v14 h-12Z`), col, 3); };
  const d = O.detail;
  if (view === 2) { // back of the garment: no lapels / buttons / ties -> centre seam, side seams, belts / obi / vent, collar band
    const dk = 'rgba(0,0,0,0.38)', lt = 'rgba(255,255,255,0.16)', ln = d === 'toga' || d === 'royal' ? dk : lt;
    if (O.pin) { for (let x = -200; x <= 200; x += 13) { c.fillStyle = O.pin; c.fillRect(nx + x, sy - 40, 2.2, 420); } }
    if (d === 'military') {
      const belt = (sg: number) => { const p = new Path2D(`M${nx - sg * 100 * tw} ${sy - 4} L${nx - sg * 66 * tw} ${sy - 4} L${nx + sg * 100 * tw} ${hemY - 70} L${nx + sg * 66 * tw} ${hemY - 70}Z`); c.fillStyle = '#f2efe6'; c.fill(p); stroke(c, p, 3); };
      belt(1); belt(-1); stroke(c, `M${nx} ${hemY - 76} V${hemY + 6}`, 2.4, ln);
      const col = pal0(O).collar ?? '#c8321f'; blob(c, new Path2D(`M${nx - 46} ${sy - 28} Q${nx} ${sy - 4} ${nx + 46} ${sy - 28} L${nx + 40} ${sy - 6} Q${nx} ${sy + 12} ${nx - 40} ${sy - 6}Z`), col, 3.4);
    } else if (d === 'kimono') {
      stroke(c, `M${nx} ${sy - 10} V${sy + 220}`, 2.4, ln);
      const ob = new Path2D(`M${nx - 130 * tw} ${sy + 226} L${nx + 130 * tw} ${sy + 226} L${nx + 130 * tw} ${sy + 262} L${nx - 130 * tw} ${sy + 262}Z`); c.fillStyle = pal0(O).obi ?? '#7a2a2a'; c.fill(ob); stroke(c, ob, 3.2);
      const kn = new Path2D(`M${nx - 22} ${sy + 226} h44 v36 h-44Z`); blob(c, kn, shadeHex(pal0(O).obi ?? '#7a2a2a', -0.25), 3);
      c.fillStyle = '#d8d2c0'; c.beginPath(); c.arc(nx, sy + 70, 15, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx - 15} ${sy + 70} a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0`), 2.6); // mon crest
      for (let i = 0; i < 9; i++) stroke(c, `M${nx - 110 * tw + i * 26 * tw} ${sy + 266} V${hemY - 16}`, 2.2, 'rgba(255,255,255,0.22)');
    } else if (d === 'toga') {
      for (let i = 0; i < 6; i++) stroke(c, `M${nx - 100 * tw + i * 40 * tw} ${sy + 60 + i * 6} Q${nx - 70 * tw + i * 40 * tw} ${sy + 200} ${nx - 94 * tw + i * 40 * tw} ${hemY - 10}`, 2.4, dk);
      stroke(c, `M${nx - 118 * tw} ${sy + 80} Q${nx} ${sy + 120} ${nx + 118 * tw} ${sy + 90}`, 2.6, dk);
    } else if (d === 'royal') {
      const er = '#f4f1e8'; const col = new Path2D(`M${nx - 90 * tw} ${sy - 30} Q${nx} ${sy + 4} ${nx + 90 * tw} ${sy - 30} L${nx + 104 * tw} ${sy + 40} Q${nx} ${sy + 86} ${nx - 104 * tw} ${sy + 40}Z`); c.fillStyle = er; c.fill(col); stroke(c, col, 3.4);
      for (let i = 0; i < 8; i++) { const x = nx - 78 * tw + i * 22 * tw, y = sy + 10 + Math.sin(i / 7 * Math.PI) * 18; stroke(c, `M${x} ${y} l3 12 M${x + 4} ${y} l-3 12`, 3.4); }
      stroke(c, `M${nx} ${sy + 70} V${hemY - 40}`, 2.4, dk);
      const hm = new Path2D(`M${nx - 140 * tw} ${hemY - 46} Q${nx} ${hemY - 30} ${nx + 140 * tw} ${hemY - 46} L${nx + 140 * tw} ${hemY} L${nx - 140 * tw} ${hemY}Z`); c.fillStyle = er; c.fill(hm); stroke(c, hm, 3.4);
    } else { // coats and suits: centre seam, back-vent, side-back seams, two waist buttons
      stroke(c, `M${nx} ${sy + 6} V${hemY - 76}`, 2.4, ln); stroke(c, `M${nx} ${hemY - 76} L${nx - 4} ${hemY + 8} M${nx} ${hemY - 76} L${nx + 4} ${hemY + 8}`, 2.4, ln);
      for (const sg of [-1, 1]) stroke(c, `M${nx + sg * 40} ${sy + 30} Q${nx + sg * 54} ${sy + 120} ${nx + sg * 42} ${hemY - 84}`, 2, ln);
      c.fillStyle = gold; for (const sg of [-1, 1]) { c.beginPath(); c.arc(nx + sg * 34, hemY - 92, 5, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx + sg * 34 - 5} ${hemY - 92} a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0`), 1.8); }
    }
    return;
  }
  if (O.pin) { for (let x = -200; x <= 200; x += 13) { c.fillStyle = O.pin; c.fillRect(nx + x, sy - 40, 2.2, 420); } }
  if (d === 'military') {
    shirtV(26, 70, pal.facing ?? '#f2efe6'); lapel(-1, pal.facing ?? '#f2efe6', 150); lapel(1, pal.facing ?? '#f2efe6', 150);
    const belt = (s: number) => { const p = new Path2D(`M${nx - s * 100 * tw} ${sy - 4} L${nx - s * 66 * tw} ${sy - 4} L${nx + s * 100 * tw} ${hemY - 70} L${nx + s * 66 * tw} ${hemY - 70}Z`); c.fillStyle = '#f2efe6'; c.fill(p); stroke(c, p, 3); };
    belt(1); belt(-1);
    c.fillStyle = gold; c.beginPath(); c.arc(nx, sy + 130, 12, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx - 12} ${sy + 130} a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0`), 2.6);
    dots([-14, 14], sy + 158, 3, 34);
    const col = pal.collar ?? '#c8321f'; blob(c, new Path2D(`M${nx - 46} ${sy - 28} Q${nx} ${sy - 8} ${nx + 46} ${sy - 28} L${nx + 40} ${sy + 4} Q${nx} ${sy + 22} ${nx - 40} ${sy + 4}Z`), col, 3.4);
  } else if (d === 'admiral') {
    shirtV(32, 96); const tie = new Path2D(`M${nx - 6} ${sy + 4} h12 l5 70 l-11 12 l-11 -12Z`); c.fillStyle = '#111116'; c.fill(tie);
    lapel(-1, coat, 170); lapel(1, coat, 170);
    dots([-34, 34], sy + 120, 3, 38); stroke(c, `M${nx} ${sy + 170} V${hemY - 20}`, 2.2, 'rgba(0,0,0,0.5)');
  } else if (d === 'frock') {
    shirtV(30, 110); bow('#101014'); lapel(-1, '#26262d', 150); lapel(1, '#26262d', 150);
    stroke(c, `M${nx - 22} ${sy + 116} L${nx + 22} ${sy + 116}`, 2, 'rgba(255,255,255,0.15)'); dots([0], sy + 150, 3, 34, '#3a3a44');
    stroke(c, `M${nx} ${sy + 220} V${hemY - 10}`, 2.6, 'rgba(255,255,255,0.12)');
  } else if (d === 'suit') {
    const vest = O.pin ? '#34384a' : '#34384a'; shirtV(36, 122);
    const v = new Path2D(`M${nx - 40} ${sy + 22} L${nx} ${sy + 150} L${nx + 40} ${sy + 22} L${nx + 52} ${sy + 192} L${nx} ${sy + 214} L${nx - 52} ${sy + 192}Z`); void v;
    const vp = new Path2D(`M${nx - 30} ${sy + 60} L${nx} ${sy + 140} L${nx + 30} ${sy + 60} L${nx + 52} ${sy + 192} L${nx} ${sy + 216} L${nx - 52} ${sy + 192}Z`); c.fillStyle = pal.vest ?? vest; c.fill(vp); stroke(c, vp, 3.4);
    shirtV(34, 62); bow(pal.tie ?? '#2b4aa0', '#f2efe6');
    lapel(-1, coat, 140); lapel(1, coat, 140);
    dots([0], sy + 150, 3, 20, '#bfa24a'); stroke(c, `M${nx - 44} ${sy + 176} Q${nx} ${sy + 200} ${nx + 44} ${sy + 176}`, 2.4, gold);
    blob(c, new Path2D(`M${nx + 36} ${sy + 70} l22 -4 l2 14 l-22 4Z`), '#f6f4ee', 2.8);
  } else if (d === 'toga') {
    const stripe = pal.stripe ?? '#7a2a7a';
    const band = new Path2D(`M${nx - 70 * tw} ${sy - 30} L${nx - 28 * tw} ${sy - 30} L${nx + 120 * tw} ${hemY - 20} L${nx + 74 * tw} ${hemY - 20}Z`); c.fillStyle = stripe; c.fill(band); stroke(c, band, 3.4);
    for (let i = 0; i < 6; i++) stroke(c, `M${nx - 100 * tw + i * 40 * tw} ${sy + 150 + i * 6} Q${nx - 70 * tw + i * 40 * tw} ${sy + 220} ${nx - 94 * tw + i * 40 * tw} ${hemY - 10}`, 2.4, 'rgba(0,0,0,0.28)');
    stroke(c, `M${nx - 118 * tw} ${sy + 80} Q${nx - 40 * tw} ${sy + 150} ${nx + 118 * tw} ${sy + 100}`, 2.6, 'rgba(0,0,0,0.3)');
    stroke(c, `M${nx - 130 * tw} ${hemY - 40} Q${nx} ${hemY - 10} ${nx + 130 * tw} ${hemY - 40}`, 3, stripe);
  } else if (d === 'kimono') {
    const col = pal.collar ?? '#e8e2d0';
    for (const s of [-1, 1]) { const p = new Path2D(`M${nx + s * 22} ${sy - 18} L${nx + s * 40} ${sy - 18} L${nx - s * 44 * tw + (s < 0 ? 0 : 0)} ${sy + 220} L${nx - s * 62 * tw} ${sy + 220}Z`); if (s > 0) { c.fillStyle = col; c.fill(p); stroke(c, p, 3.2); } }
    { const p = new Path2D(`M${nx - 22} ${sy - 18} L${nx - 40} ${sy - 18} L${nx + 44 * tw} ${sy + 220} L${nx + 62 * tw} ${sy + 220}Z`); c.fillStyle = col; c.fill(p); stroke(c, p, 3.2); }
    c.fillStyle = '#d8d2c0'; c.beginPath(); c.arc(nx + 62 * tw, sy + 90, 14, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx + 62 * tw - 14} ${sy + 90} a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0`), 2.6);
    const ob = new Path2D(`M${nx - 130 * tw} ${sy + 226} L${nx + 130 * tw} ${sy + 226} L${nx + 130 * tw} ${sy + 262} L${nx - 130 * tw} ${sy + 262}Z`); c.fillStyle = pal.obi ?? '#7a2a2a'; c.fill(ob); stroke(c, ob, 3.2);
    for (let i = 0; i < 9; i++) stroke(c, `M${nx - 110 * tw + i * 26 * tw} ${sy + 266} V${hemY - 16}`, 2.2, 'rgba(255,255,255,0.22)');
  } else if (d === 'royal') {
    const er = '#f4f1e8';
    const col = new Path2D(`M${nx - 90 * tw} ${sy - 30} Q${nx} ${sy + 20} ${nx + 90 * tw} ${sy - 30} L${nx + 104 * tw} ${sy + 60} Q${nx} ${sy + 120} ${nx - 104 * tw} ${sy + 60}Z`); c.fillStyle = er; c.fill(col); stroke(c, col, 3.4);
    for (let i = 0; i < 8; i++) { const x = nx - 78 * tw + i * 22 * tw, y = sy + 14 + Math.sin(i / 7 * Math.PI) * 24; stroke(c, `M${x} ${y} l3 12 M${x + 4} ${y} l-3 12`, 3.4); }
    const op = new Path2D(`M${nx - 26} ${sy + 110} L${nx + 26} ${sy + 110} L${nx + 40} ${hemY} L${nx - 40} ${hemY}Z`); c.fillStyle = pal.under ?? '#efe8d6'; c.fill(op); stroke(c, op, 3.4);
    stroke(c, `M${nx - 26} ${sy + 110} L${nx - 40} ${hemY} M${nx + 26} ${sy + 110} L${nx + 40} ${hemY}`, 7, gold);
    const hm = new Path2D(`M${nx - 140 * tw} ${hemY - 46} Q${nx} ${hemY - 30} ${nx + 140 * tw} ${hemY - 46} L${nx + 140 * tw} ${hemY} L${nx - 140 * tw} ${hemY}Z`); c.fillStyle = er; c.fill(hm); stroke(c, hm, 3.4);
    for (let i = 0; i < 8; i++) { const x = nx - 112 * tw + i * 32 * tw; stroke(c, `M${x} ${hemY - 30} l3 12 M${x + 4} ${hemY - 30} l-3 12`, 3.4); }
  }
}

// ------------------------------------------------------------------------------------------------ body + outfit details
export interface BodySt {
  view: 0 | 1 | 2; facing: 1 | -1; lean: number; sway: number; breath: number; squash: number; bob: number; rot: number; walk?: number; gait: number; legSpread: number; sit: number;
  armL: { hand?: Vec; fk?: Vec; stretch: number; elbow: number }; armR: { hand?: Vec; fk?: Vec; stretch: number; elbow: number }; handsFront: boolean;
  gestL: Gest; gestR: Gest; legL: Vec; legR: Vec;
}

export interface TorsoAnchors { neckTop: V; neckBase: V; collar: V; shoulderL: V; shoulderR: V; chest: V; waist: V; hem: V; hipL: V; hipR: V }
/** The torso silhouette (neck + sloped trapezius + chest + belly) as ONE Path2D in the upper-body frame (lean about the hip applies), plus anchors for garments.
 *  tw = width scale (1 front/back, 0.8 three-quarter), shift = x offset (3/4 = +6). o.hem/hemY choose the bottom edge (bare: hidden under the shorts). */
export function torsoPath(P: Prof, o: Outfit, tw: number, shift: number, breath: number): { path: Path2D; hemY: number; anchors: TorsoAnchors } {
  const last = P.torso[P.torso.length - 1];
  const hem = o.hem === 'jacket' ? P.shirtHem + 18 : o.hem === 'tails' ? P.hemY + 8 : o.hem === 'long' ? P.hemY + 34 : o.hem === 'robe' ? P.ankleY + 10 : o.hem === 'shirt' ? P.shirtHem : last[0];
  const br = breath * 4, bias = (1 - tw) * 35;
  let prof = P.torso.map((p) => [p[0], p[1]] as V);
  if (o.torso && P.neckG) { const y0 = P.neckY - 32; prof = [[y0, P.neckG - 10] as V, ...prof.filter((p) => p[0] > y0 + 6)]; } // garment: the collar yoke starts at the collar line, the bare neck above it is drawn by neckColumn()
  if (hem > last[0]) { const fl = o.hem === 'robe' ? 0.3 : o.hem === 'long' ? 0.2 : (o.hem === 'jacket' || o.hem === 'tails' ? (o.detail === 'captain' ? 0.03 : 0.16) : (o.detail === 'overalls' ? -0.22 : 0.06)); prof.push([hem - 14, last[1] + (hem - 14 - last[0]) * fl], [hem, last[1] + (hem - last[0]) * fl]); }
  else { prof = prof.filter((p) => p[0] < hem - 14); prof.push([hem, last[1]]); }
  const bell = (y: number) => clamp(1 - Math.abs(y - (P.waistY - 40)) / 110, 0, 1);
  const fr = (y: number) => (tw < 0.9 ? (P.armA[0] > 0.1 ? lerp(NPC34.shTop, 1, smooth01((y - (P.shY - 20)) / NPC34.shSpan)) : lerp(0.86, 1, smooth01((y - (P.shY - 20)) / 50))) : 1); // 3/4: the far trapezius is the head's own neck line, keep the torso's behind it
  const R: V[] = prof.map(([y, w]) => [shift + bias * bell(y) + fr(y) * (w + (y > P.shY && y < P.waistY ? br * bell(y) : 0)) * tw, y - (y < P.shY + 40 && y > P.neckY ? breath * 1.5 : 0)]);
  const L: V[] = prof.map(([y, w]) => [shift + bias * bell(y) - (w + (y > P.shY && y < P.waistY ? br * bell(y) : 0)) * tw, y - (y < P.shY + 40 && y > P.neckY ? breath * 1.5 : 0)]);
  let pts: V[];
  if (o.hem === 'tails') { // tailcoat: two tail lobes with a cutaway front (the waistcoat / trousers show between)
    const ay = P.waistY + 46, wR = R[R.length - 1][0] - shift, Rm = R.slice(0, -1), Lm = L.slice(0, -1);
    const lobe = (s: number): V[] => [[shift + s * wR * 0.97, hem + 4], [shift + s * wR * 0.66, hem + 8], [shift + s * wR * 0.38, hem - 2], [shift + s * wR * 0.26, hem - 50], [shift + s * wR * 0.12, ay + 18]];
    pts = [...Rm, ...lobe(1), [shift, ay], ...lobe(-1).reverse(), ...Lm.reverse()];
  } else if (o.detail === 'captain') { // jacket hem: straight sides, squared-off rounded corners, gently dropped front edge (no Catmull overshoot lip)
    const rl = R[R.length - 1], ll = L[L.length - 1], mx = shift + bias * 0.3;
    R[R.length - 1] = [rl[0], hem - 6]; L[L.length - 1] = [ll[0], hem - 6];
    pts = [...R, [rl[0] - 3, hem + 2], [lerp(rl[0], mx, 0.45), hem + 6], [mx, hem + 8], [lerp(ll[0], mx, 0.45), hem + 6], [ll[0] + 3, hem + 2], ...L.reverse()];
  } else pts = [...R, [shift + bias * 0.3, hem + 10], ...L.reverse()];
  const path = smoothPath(pts, true, 1);
  const wy = P.waistY;
  const anchors: TorsoAnchors = {
    neckTop: [shift, P.neckY - 20], neckBase: [shift, P.collarY - 20], collar: [shift, P.collarY],
    shoulderL: [-P.shX * tw + shift, P.shY], shoulderR: [P.shX * tw + shift, P.shY],
    chest: [shift, (P.shY + wy) / 2 - 20], waist: [shift, wy], hem: [shift, hem], hipL: [-P.hipX * tw + shift, P.hipY], hipR: [P.hipX * tw + shift, P.hipY],
  };
  return { path, hemY: hem, anchors };
}
/** Public torso API for garment agents: geometry for (kind, outfit id or Outfit, view 0 front /1 three-quarter /2 back). */
export function torsoGeometry(kind: Kind, outfit: string | Outfit | undefined, view: 0 | 1 | 2, breath = 0) {
  const P = PROF[kind], O = typeof outfit === 'object' && outfit ? outfit : outfitOf(outfit as string | undefined);
  return { ...torsoPath(P, O, view === 1 ? 0.82 : 1, view === 1 ? 6 : 0, breath), prof: P };
}
/** Pelvis block (waistband top .. crotch). `trousers` closes the crotch; bare/shorts leaves the inverted-U notch between the legs. */
export function pelvisPath(P: Prof, tw: number, shift: number, trousers: boolean): Path2D {
  const w = (trousers ? P.hipX * tw + P.legR[0] - 3 : P.shortsW * tw), top = P.waistY, inner = (P.hipX * tw + P.sleeveOut - P.sleeveR) , by = trousers ? P.hipY + 20 : P.hemY - 12;
  const p = new Path2D();
  p.moveTo(-w + shift, top + 3); p.quadraticCurveTo(shift, top + 9, w + shift, top + 3);
  const npc = P.skin === '#a8a8a8' && !trousers, cr = npc ? 16 : 0, inn = npc ? 7 : inner, rise = npc ? 30 : 14;
  if (npc) p.lineTo(w + shift, by - cr), p.quadraticCurveTo(w + shift, by, w + shift - cr, by); else p.lineTo(w + shift, by);
  if (trousers) { p.quadraticCurveTo(shift, by + 22, -w + shift, by); }
  else { p.lineTo(inn + shift, by); p.bezierCurveTo(inn + shift, by - rise, -inn + shift, by - rise, -inn + shift, by); if (npc) p.lineTo(-w + shift + cr, by), p.quadraticCurveTo(-w + shift, by, -w + shift, by - cr); else p.lineTo(-w + shift, by); }
  p.closePath();
  return p;
}

// ------------------------------------------------------------------------------------------------ legs, feet, shoes (limbs_pose)
type V3 = [number, number, number];
const smooth01 = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const lum = (hex: string) => { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16); return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); };
const mix = (hex: string, to: number, k: number) => { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16); const f = (v: number) => Math.round(lerp(v, to, k)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
function ik3(hip: V3, tgt: V3, l1: number, l2: number, pole: V3): { knee: V3; ank: V3 } {
  let d: V3 = [tgt[0] - hip[0], tgt[1] - hip[1], tgt[2] - hip[2]]; let dist = Math.hypot(...d) || 1e-3;
  const mx = (l1 + l2) * 0.998; if (dist > mx) { d = [d[0] * mx / dist, d[1] * mx / dist, d[2] * mx / dist]; dist = mx; }
  dist = Math.max(dist, Math.abs(l1 - l2) + 2);
  const n: V3 = [d[0] / dist, d[1] / dist, d[2] / dist], a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const dp = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2]; let pp: V3 = [pole[0] - n[0] * dp, pole[1] - n[1] * dp, pole[2] - n[2] * dp]; const pl = Math.hypot(...pp) || 1; pp = [pp[0] / pl, pp[1] / pl, pp[2] / pl];
  return { knee: [hip[0] + n[0] * a + pp[0] * h, hip[1] + n[1] * a + pp[1] * h, hip[2] + n[2] * a + pp[2] * h], ank: [hip[0] + d[0], hip[1] + d[1], hip[2] + d[2]] };
}
/** one foot (bare or shoe) in a local frame: origin = ankle, sole at y=+48 (front/3-4) */
function footLocal(c: CanvasRenderingContext2D, mode: 'q' | 'f' | 'b', bare: boolean, skin: string, shoe: string, r: number, s: number, layer: 'weld-ink' | 'weld-fill' | 'over') {
  // r = ankle radius (matches the leg end so the foot welds to the shin)
  if (bare) {
    c.save(); if (mode === 'f') c.scale(-s, 1); // canonical foot: inner (big toe) side = +x
    const rr = Math.min(r, 24);
    const fp = new Path2D();
    if (mode === 'q') { // 3/4: foot points +x, heel round behind, instep slopes to a short toe row
      fp.moveTo(-rr + 3, -16); fp.bezierCurveTo(-rr - 2, 4, -27, 20, -26, 37); fp.bezierCurveTo(-26, 46, -20, 49, -11, 49); fp.lineTo(45, 49);
      fp.bezierCurveTo(60, 49, 71, 47, 73, 40); fp.bezierCurveTo(73, 34, 62, 30, 50, 26); fp.bezierCurveTo(37, 20, 27, 6, rr * 0.85, -16); fp.closePath();
    } else if (mode === 'f') { // front: ankle narrow, foot flares out, pinky side splays, big toe bulges lowest
      fp.moveTo(-rr + 3, -16); fp.bezierCurveTo(-rr - 3, 4, -35, 20, -38, 36); fp.bezierCurveTo(-40, 45, -31, 47, -24, 46); fp.bezierCurveTo(-14, 49, -6, 47, 0, 48);
      fp.bezierCurveTo(4, 54, 15, 55, 21, 51); fp.bezierCurveTo(29, 47, 31, 38, 27, 28); fp.bezierCurveTo(25, 14, rr - 3, 4, rr - 3, -16); fp.closePath();
    } else { // back: heel pad
      fp.moveTo(-rr + 3, -16); fp.bezierCurveTo(-rr - 3, 8, -27, 22, -27, 38); fp.bezierCurveTo(-27, 51, -14, 53, 0, 53); fp.bezierCurveTo(14, 53, 27, 51, 27, 38); fp.bezierCurveTo(27, 22, rr + 3, 8, rr - 3, -16); fp.closePath();
    }
    if (layer === 'weld-ink') { c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(fp); }
    if (layer === 'weld-fill') { c.fillStyle = skin; c.fill(fp); }
    if (layer === 'over') {
      if (mode === 'q') { stroke(c, 'M67 33 q3 6 0 12 M59 30 q4 7 1 15 M51 27 q4 8 1 16', 2.2); stroke(c, 'M-4 6 q4 5 1 12', 1.8); }
      if (mode === 'f') { for (const x of [3, -8, -18, -27]) stroke(c, `M${x} 48 q-3 -5 -1 -11`, 2.2); stroke(c, `M${rr - 6} 2 q3 5 1 11`, 1.8); }
      if (mode === 'b') { stroke(c, 'M-14 44 Q0 50 14 44', 2); stroke(c, 'M-4 -4 q2 8 0 16 M4 -4 q-2 8 0 16', 1.5, 'rgba(17,17,17,.5)'); }
    }
    c.restore();
    return;
  }
  if (layer !== 'over') return;
  c.translate(0, mode === 'q' ? -5 : -12);
  const sole = lum(shoe) < 70 ? mix(shoe, 255, 0.22) : mix(shoe, 0, 0.55), lace = lum(shoe) < 110 ? 'rgba(235,235,240,.85)' : INK;
  if (mode === 'q') {
    const path = new Path2D('M-27 -17 L22 -21 C30 -4 38 4 52 10 C70 16 98 22 104 36 C108 45 104 53 94 53 L-22 53 C-32 53 -35 45 -34 36 C-33 18 -31 0 -27 -17Z');
    c.fillStyle = INK; c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(path);
    c.fillStyle = shoe; c.fill(path); c.save(); c.clip(path); c.fillStyle = sole; c.fillRect(-60, 43, 200, 20); c.restore();
    stroke(c, 'M-34 43 H108', 2.2, INK); stroke(c, 'M84 26 Q92 38 86 44', 2.4, lace);
    for (let i = 0; i < 3; i++) stroke(c, `M${19 + i * 10} ${9 + i * 6} l6 -6`, 2.4, lace);
    stroke(c, 'M-26 -6 C-18 -8 -6 -9 18 -9', 2.4, lace);
  } else if (mode === 'f') {
    const path = new Path2D('M-24 -16 L24 -16 C30 2 36 22 38 38 C40 50 34 61 22 61 L-22 61 C-34 61 -40 50 -38 38 C-36 22 -30 2 -24 -16Z');
    c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(path);
    c.fillStyle = shoe; c.fill(path); c.save(); c.clip(path); c.fillStyle = sole; c.fillRect(-60, 52, 120, 20); c.restore();
    stroke(c, 'M-39 52 H39', 2.2, INK); stroke(c, 'M-27 36 Q0 28 27 36', 2.4, lace);
    for (let i = 0; i < 3; i++) stroke(c, `M-9 ${-4 + i * 11} H9`, 2.4, lace);
  } else {
    const path = new Path2D('M-24 -16 L24 -16 C30 2 36 22 37 38 C38 50 34 61 22 61 L-22 61 C-34 61 -38 50 -37 38 C-36 22 -30 2 -24 -16Z');
    c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(path);
    c.fillStyle = shoe; c.fill(path); c.save(); c.clip(path); c.fillStyle = sole; c.fillRect(-60, 52, 120, 20); c.restore();
    stroke(c, 'M-38 52 H38', 2.2, INK); stroke(c, 'M-18 8 Q0 20 18 8', 2.2, lace);
  }
}

const SHCAP = [18, 10];
const WJ34 = {tw: 0.77, tsh: 2.0, lowtw: 0.07, lowsh: 10.0, hxn: 17.0, hxf: 14.0, hip: 0.95, legk: 1.02, footn: 0.7, footf: 0.88, armn: 0.82, armf: 0.96, armdx: 2.0, headdx: 6.0}; // WJ34-LINE
// the bare-Wojak 3/4 stance was fitted to the sheet (WJ34); garments / NPC keep the baseline 3/4 geometry their layers were built on
const BASE34 = { tw: 0.82, tsh: 6, lowtw: 0, lowsh: 0, hxn: 18, hxf: 18, hip: 0.7, legk: 1, footn: 1, footf: 1, armn: 0.97, armf: 0.88, armdx: 4, headdx: 0, ax: 1.1 };
/** hand-drawn pen weight along one long edge of a limb (radius profile rf over the spine); inner edge tapers (armpit seam), outer edge swells and thins */
function penEdge(c: CanvasRenderingContext2D, sp0: V[], rf: (t: number) => number, towardX: number, inner: boolean, t0: number, t1: number, lw0: number, lw1: number, seed: number) {
  const sp = samples(sp0, Math.max(40, Math.ceil(arcLen(sp0) / 3))), N = sp.length - 1, pts: V[] = [];
  for (let i = Math.round(t0 * N); i <= Math.round(t1 * N); i++) {
    const a = sp[Math.max(0, i - 1)], b = sp[Math.min(N, i + 1)], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / tl, ny = (b[0] - a[0]) / tl, r = rf(i / N);
    const p1: V = [sp[i][0] + nx * r, sp[i][1] + ny * r], p2: V = [sp[i][0] - nx * r, sp[i][1] - ny * r];
    const d1 = Math.abs(p1[0] - towardX), d2 = Math.abs(p2[0] - towardX);
    pts.push(inner ? (d1 < d2 ? p1 : p2) : (d1 < d2 ? p2 : p1));
  }
  c.strokeStyle = INK; c.lineCap = 'round'; c.lineJoin = 'round';
  const n = pts.length;
  for (let i = 1; i < n; i++) { const u = i / n, w = inner ? lerp(lw0, lw1, u) : lerp(lw0, lw1, 0.5 + 0.5 * Math.sin(i * 0.31 + seed * 3.1) * Math.sin(i * 0.09 + seed)); c.lineWidth = w; c.beginPath(); c.moveTo(pts[i - 1][0], pts[i - 1][1]); c.lineTo(pts[i][0], pts[i][1]); c.stroke(); }
}
const NPC34Q = () => ({ tw: NPC34.tw, tsh: NPC34.shift, lowtw: 0, lowsh: 0, hxn: 18, hxf: 18, hip: NPC34.hipK, legk: 1, footn: 1, footf: 1, armn: NPC34.armKn, armf: NPC34.armKf, armdx: 4, headdx: NPC34.headDx, ax: 1.02 });
const q34 = (kind: Kind, O: Outfit) => (kind === 'npc' ? NPC34Q() : kind === 'wojak' && !O.torso && !O.trousers ? { ...WJ34, ax: 1 } : BASE34);
interface LowerIn { tw: number; P: Prof; O: Outfit; kind: Kind; view: number; shift: number; sit: number; legSpread: number; walk?: number; gait: number; legL: Vec; legR: Vec; facing: number }
/** legs + feet + pelvis/shorts as one welded lower body. Everything a pure function of the pose. */
function drawLower(c: CanvasRenderingContext2D, I: LowerIn) {
  const { P, O, view, shift, sit, tw } = I, Q = q34(I.kind, O), skin = P.skin, bare = !O.trousers, cloth = bare ? P.shorts : O.trousers!;
  let l1 = P.kneeY - (P.hipY + 6) + 4, l2 = P.ankleY - P.kneeY + 6;
  const walking = I.walk !== undefined, g = I.gait;
  if (!walking && !sit && !I.legSpread && !I.legL[0] && !I.legL[1] && !I.legR[0] && !I.legR[1]) { const k = (P.ankleY - (P.hipY + 6)) * 1.012 / (l1 + l2); l1 *= k; l2 *= k; } // standing: legs almost straight (the sheet's legs are)
  const fy = 0.22 + 0.3 * sit;
  const proj = (p: V3): V => view === 1 ? [p[0] + p[2] * 0.92, p[1] + p[2] * 0.12] : view === 2 ? [p[0], p[1] - p[2] * fy] : [p[0], p[1] + p[2] * fy];
  const zs = (z: number) => 1 + (view === 1 ? 0 : (view === 2 ? -1 : 1)) * z * 0.0016;
  const legs = [-1, 1].map((s) => {
    const ext = s < 0 ? I.legL : I.legR;
    const hx = s * P.hipX * (view === 1 ? Q.hip : 1) + (view === 1 ? shift - 18 + (s < 0 ? Q.hxn : Q.hxf) : shift);
    const hip: V3 = [hx, P.hipY + 6, 0];
    let ax = hx * (view === 1 ? Q.ax : 1.1), ay = P.ankleY, az = 0, pitch = 0;
    if (walking) {
      const u = (((I.walk as number) + (s < 0 ? 0 : 0.5)) % 1 + 1) % 1, S = (view === 1 ? 82 : 70) * g;
      if (u < 0.55) { const k = u / 0.55; az = lerp(S, -S, k); ay = P.ankleY - 34 * g * smooth01((k - 0.62) / 0.38); pitch = k < 0.25 ? lerp(-0.3, 0, k / 0.25) : lerp(0, 0.55, smooth01((k - 0.6) / 0.4)); }
      else { const k = (u - 0.55) / 0.45, e = smooth01(k); az = lerp(-S, S, e); ay = P.ankleY - 34 * g - 62 * g * Math.sin(Math.PI * k); pitch = lerp(0.55, -0.3, smooth01(k * 1.15)); }
    }
    const sp = I.legSpread ?? 0; ax += s * sp * 190; ay -= sp * 70; az += s * sp * 26 * (view === 1 ? 1 : 1); pitch += sp * 0.2;
    if (!sit && view === 1 && !walking && !sp) { az += s > 0 ? 8 : 0; }
    if (!sit) { ax += ext[0] * 0.5; az += ext[1] * 0.9; ay -= Math.abs(ext[1]) * 0.3; }
    let pole: V3 = [s * 0.15 * sp, 0, 1];
    if (sit > 0.001) {
      const thigh = 0.1, ph = 0.1 + (ext[1] - 18) * 0.012;
      const kz = l1 * Math.cos(thigh), ky = P.hipY + 6 + l1 * Math.sin(thigh);
      const sx = s * (view === 1 ? 14 : 18) * 0 + 0;
      const sa: V3 = [hx + s * 10 + ext[0] * 0.3 + sx, ky + l2 * Math.cos(ph), kz + l2 * Math.sin(ph)];
      ax = lerp(ax, sa[0], sit); ay = lerp(ay, sa[1], sit); az = lerp(az, sa[2], sit); pitch = lerp(pitch, 0.35 - ph * 0.5, sit);
      pole = [0, 0, 1];
    }
    const r = ik3(hip, [ax, ay, az], l1, l2, pole);
    if (I.kind === 'npc' && !walking && !sit && !I.legSpread) r.knee = [lerp(hip[0], r.ank[0], l1 / (l1 + l2)), r.knee[1], lerp(hip[2], r.ank[2], l1 / (l1 + l2)) + 3]; // standing NPC legs are straight columns (the sheet's), no forward knee bow
    // shin direction in (y,z): foot follows the shin
    const dy = r.ank[1] - r.knee[1], dz = r.ank[2] - r.knee[2], theta = Math.atan2(dz, dy);
    return { s, hip, knee: r.knee, ank: r.ank, theta, pitch, scr: [proj(hip), proj(r.knee), proj(r.ank)] as V[], zk: r.knee[2], za: r.ank[2] };
  });
  // radius profile (bone-relative knots) with a touch of perspective
  const prof = bare || I.kind !== 'wojak' ? P.legR : [37, 35.6, 34.2, 32.8, 31.6, 30.6, 29.8, 29.2], cuff = bare ? 0 : 2.5, hemT = bare ? clamp(0.5 * (P.hemY - P.hipY - 6) / l1, 0.15, 0.45) : 0;
  const flare = bare ? P.sleeveR - prof[0] : 0; // shorts sleeve is wider than the thigh, fades out at the hem
  const rf = (zc: number) => (t: number) => (rOf(prof)(t) + cuff * (0.25 + t * 0.75) + flare * (1 - smooth01((t - hemT + 0.07) / 0.07))) * zs(zc) * (view === 1 ? Q.legk : 1);
  const ordered = view === 1 ? [legs[1], legs[0]] : legs; // far leg first in 3/4 (near = left)
  // pelvis (shorts / trousers) as one shape
  const pel = pelvisPath(P, tw, shift, !bare);
  c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(pel);
  const spines = ordered.map((L) => [L.scr[0], L.scr[1], L.scr[2]]);
  const WT = 0.2;
  // weld pass: inks of every hip zone + pelvis, then fills
  ordered.forEach((L, i) => limb(c, spines[i], rf(L.zk), skin, { layers: 'ink', to: WT + 0.04, ink: INK }));
  c.fillStyle = cloth; c.fill(pel);
  if (!bare && I.kind === 'npc' && O.detail !== 'overalls' && O.detail !== 'tailcoat') { c.lineWidth = PAD * 0.9; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(pel); } // trousers: re-ink the pelvis edge after its fill so the crotch arch keeps the full outline weight (the fill had eaten the inner half)
  ordered.forEach((L, i) => limb(c, spines[i], rf(L.zk), cloth, { layers: 'fill', to: WT + 0.04 }));
  // the rest of each leg overlays (ink+fill), with the foot welded to the shin end
  ordered.forEach((L, i) => {
    const rl = rf(L.zk), N = 34, ra = rl(1), a = L.scr[2], mode: 'q' | 'f' | 'b' = view === 1 ? 'q' : view === 2 ? 'b' : 'f';
    const withFoot = (fn: () => void) => {
      c.save(); c.translate(a[0], a[1]);
      if (mode === 'q') { const fy = -Math.sin(L.theta - L.pitch), fz = Math.cos(L.theta - L.pitch), fsx = fz * 0.92, fsy = fy + fz * 0.12; c.rotate(Math.atan2(fsy, fsx) * 0.9 - 0.105); c.scale(clamp(Math.hypot(fsx, fsy), 0.55, 1.05) * (L.s < 0 ? Q.footn : Q.footf) * (I.kind === 'npc' && bare ? NPC34.footQ : 1), 1); }
      else { const kx = L.scr[2][0] - L.scr[1][0], ky = L.scr[2][1] - L.scr[1][1]; c.rotate(-Math.atan2(kx, ky) - L.s * 0.16); if (I.kind === 'npc' && bare && mode === 'f') c.scale(NPC34.footX, NPC34.footY); }
      fn(); c.restore();
    };
    limb(c, spines[i], rl, skin, { layers: 'ink', from: WT });
    if (bare) withFoot(() => footLocal(c, mode, true, skin, '', ra, L.s, 'weld-ink'));
    limb(c, spines[i], rl, skin, { layers: 'fill', from: WT - 0.12, colorAt: (t) => (bare && t >= hemT ? skin : cloth) });
    if (bare) withFoot(() => footLocal(c, mode, true, skin, '', ra, L.s, 'weld-fill'));
    if (bare) {
      // shorts hem: curved edge across the leg at t=hemT, clipped to the leg silhouette
      const sp = samples(spines[i], N), k = Math.round(hemT * N), p0 = sp[k], p1 = sp[k + 2], tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, dx = (p1[0] - p0[0]) / tl, dy = (p1[1] - p0[1]) / tl, nx = -dy, ny = dx, rr = rl(hemT) * 1.5;
      c.save(); c.beginPath();
      for (let j = 0; j <= N; j++) { const rj = rl(j / N); c.moveTo(sp[j][0] + rj, sp[j][1]); c.arc(sp[j][0], sp[j][1], rj, 0, Math.PI * 2); }
      c.clip();
      const q: V = [p0[0] + dx * 12, p0[1] + dy * 12], A: V = [p0[0] + nx * rr, p0[1] + ny * rr], B: V = [p0[0] - nx * rr, p0[1] - ny * rr];
      c.beginPath(); c.moveTo(A[0] - dx * 150, A[1] - dy * 150); c.lineTo(A[0], A[1]); c.quadraticCurveTo(q[0] + dx * 0, q[1], B[0], B[1]); c.lineTo(B[0] - dx * 150, B[1] - dy * 150); c.closePath(); c.fillStyle = cloth; c.fill();
      c.beginPath(); c.moveTo(A[0], A[1]); c.quadraticCurveTo(q[0], q[1], B[0], B[1]); c.lineTo(B[0] + dx * 240, B[1] + dy * 240); c.lineTo(A[0] + dx * 240, A[1] + dy * 240); c.closePath(); c.fillStyle = skin; c.fill(); // the sleeve round-over below the hem is bare skin again
      c.beginPath(); c.moveTo(A[0], A[1]); c.quadraticCurveTo(q[0], q[1], B[0], B[1]); c.lineWidth = 3; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke();
      c.restore();
      const kp = sp[Math.round(0.5 * N)]; stroke(c, `M${kp[0] - 10} ${kp[1] + 8} q10 6 20 0`, 2); stroke(c, `M${kp[0] - 6} ${kp[1] - 24} q6 -4 12 0`, 1.8);
    } else limb(c, spines[i], rl, cloth, { layers: 'fill', from: WT - 0.12 });
    if (I.kind === 'npc' && !(walking && L.ank[1] < P.ankleY - 12)) penEdge(c, spines[i], rl, shift, false, 0.4, 0.98, 0.4, 3.4, L.s * 2 + 5); // (not on a lifted/bent walking leg: the pen edge would cut a box through the knee)
    withFoot(() => footLocal(c, mode, bare, skin, O.shoe ?? '#1a1a1a', ra, L.s, 'over'));
  });
  if (bare) { // ribbed waistband + ticks + crease, clipped to the pelvis
    c.save(); c.clip(pel);
    const w = (P.shortsW + 4) * tw, y0 = P.waistY - 12, y1 = P.waistY + P.bandH;
    const band = new Path2D(); band.moveTo(-w + shift, y0); band.lineTo(w + shift, y0); band.lineTo(w + shift, y1); band.quadraticCurveTo(shift, y1 + 7, -w + shift, y1); band.closePath();
    c.fillStyle = '#cfcfcf'; c.fill(band); stroke(c, new Path2D(`M${-w + shift} ${y1} Q${shift} ${y1 + 7} ${w + shift} ${y1}`), 2.4);
    c.lineWidth = 1.6; c.strokeStyle = INK; for (let x = -w + 16; x < w - 8; x += 15) { const yy = y1 + 7 * (1 - Math.pow(x / w, 2)); c.beginPath(); c.moveTo(x + shift, yy - 12); c.lineTo(x + shift, yy - 1); c.stroke(); }
    stroke(c, `M${-w + shift} ${P.waistY + 14} Q${shift} ${P.waistY + 20} ${w + shift} ${P.waistY + 14}`, 1.3, 'rgba(17,17,17,0.5)');
    if (I.kind === 'npc') stroke(c, view === 0 ? `M${shift - 29} -219 Q${shift} -210 ${shift + 33} -227` : view === 1 ? `M${shift + 17} -217 Q${shift + 38} -222 ${shift + 60} -235` : `M${shift - 51} -226 Q${shift + 4} -219 ${shift + 60} -227`, 2.6); else if (view === 2) stroke(c, `M${shift - 46} ${P.hemY - 46} Q${shift} ${P.hemY - 34} ${shift + 46} ${P.hemY - 46}`, 3.4);
    c.restore();
  }
}

export function drawScratch(c: CanvasRenderingContext2D, kind: Kind, outfitId: string | undefined, head: HeadSt, body: BodySt, o2: { hatLift: number; hatRot: number; tilt: number; headOff: Vec; dx: number; dy: number; mirror: boolean; headOffY?: number; figScale?: number; hist?: HistSpec; historicalRef?: unknown; outfitRaw?: string; onlyArms?: boolean }) {
  const P = PROF[kind], H = kind === 'npc' ? histOf(outfitId, o2.historicalRef) : undefined, skin = P.skin;
  const HP = { ...(H?.palette ?? {}), ...(H?.colors ?? {}) };
    const O: Outfit = H ? { ...(H.garment || H.uniform || H.robe ? histOutfit(H) : outfitOf(outfitId === undefined || outfitId.startsWith('hist_') ? undefined : outfitId)), hat: H.hat, hatColors: HP } : outfitOf(outfitId);
  const Q = q34(kind, O);
  const tw = (body.view === 1 ? Q.tw : 1) * (O.build ?? 1), shift = body.view === 1 ? Q.tsh : 0;
  c.save(); c.clearRect(0, 0, 1024, 1024);
  EXT_STATE.base = c.getTransform(); EXT_STATE.out = {};
  c.translate(512 + o2.dx, 1000 + o2.dy);
  { const k = (o2.figScale ?? 1) * FIGURE_UNITS[kind] / 900; if (k !== 1) c.scale(k, k); } // the engine's figure units (wojak 943, npc 703) x spec.figScale => the 900u figure drawn here
  if (body.rot) { c.translate(0, P.hipY); c.rotate(body.rot); c.translate(0, -P.hipY); }
  c.scale(1 + body.squash * 0.25, 1 - body.squash * 0.2);
  c.translate(0, body.bob);
  if (o2.mirror) c.scale(-1, 1);
  if (body.facing < 0 && body.view === 1) c.scale(-1, 1);

  const ph = (body.walk ?? 0) * Math.PI * 2, g = body.gait, walking = body.walk !== undefined;
  const bare = !O.trousers, garment = !!O.torso || !bare, garmentWojak = kind === 'wojak' && !!O.torso;
  const npcStub = kind === 'npc' && head.yaw === 1 && garment; // the NPC 3/4 head ends in an open neck stub: dressed figures keep skull + jaw only, the garment neck takes over
  // NPC dressed: the garment is a recolour of the sheet-matched bare silhouette; neck + upper trapezius stay bare skin above a U/scoop neckline in the HEAD's frame
  const npcScoop = (() => {
    if (!(kind === 'npc' && O.torso)) return null;
    const yaw = head.yaw, nS = yaw === 0 ? 0.94 : yaw === 1 ? 0.97 : 1;
    const M = new DOMMatrix().translate(o2.headOff[0] + shift * 0.5 + (body.view === 1 ? Q.headdx : 0), P.neckY + o2.headOff[1]).rotate((o2.tilt * 180) / Math.PI).scale(P.headS * nS, P.headS * (yaw !== 2 ? nS : 1));
    const g = yaw === 1 ? { cx: -8, hw: 78, ye: 8, yb: 30 } : yaw === 2 ? { cx: 0, hw: 64, ye: 0, yb: 20 } : { cx: 2, hw: 82, ye: 6, yb: 30 };
    const u = new Path2D(); u.moveTo(g.cx - g.hw, g.ye); u.bezierCurveTo(g.cx - g.hw, g.ye + (g.yb - g.ye) * 0.9, g.cx - g.hw * 0.5, g.yb, g.cx, g.yb); u.bezierCurveTo(g.cx + g.hw * 0.5, g.yb, g.cx + g.hw, g.ye + (g.yb - g.ye) * 0.9, g.cx + g.hw, g.ye);
    const above = new Path2D(); above.moveTo(g.cx - g.hw, -500); above.lineTo(g.cx - g.hw, g.ye); above.bezierCurveTo(g.cx - g.hw, g.ye + (g.yb - g.ye) * 0.9, g.cx - g.hw * 0.5, g.yb, g.cx, g.yb); above.bezierCurveTo(g.cx + g.hw * 0.5, g.yb, g.cx + g.hw, g.ye + (g.yb - g.ye) * 0.9, g.cx + g.hw, g.ye); above.lineTo(g.cx + g.hw, -500); above.closePath();
    const uw = new Path2D(); uw.addPath(u, M); const aw = new Path2D(); aw.addPath(above, M);
    const bot = M.transformPoint(new DOMPoint(g.cx, g.yb));
    const nl = new Path2D(); nl.moveTo(g.cx - 60, -12); nl.lineTo(g.cx - 60, g.yb); nl.moveTo(g.cx + 60, -12); nl.lineTo(g.cx + 60, g.yb); const nlw = new Path2D(); nlw.addPath(nl, M);
    const nk = new Path2D(); nk.rect(g.cx - 60, -500, 120, 500 + g.yb); const nkw = new Path2D(); nkw.addPath(nk, M);
    return { nl: nlw, nk: nkw, u: uw, above: aw, bx: bot.x, by: bot.y, ye: g.ye, xl: g.cx - g.hw + 9 };
  })();
  const lower = () => drawLower(c, { P, O, kind, tw: tw + (body.view === 1 ? Q.lowtw : 0), view: body.view, shift: shift + (body.view === 1 ? Q.lowsh : 0), sit: body.sit, legSpread: body.legSpread ?? 0, walk: body.walk, gait: body.gait, legL: body.legL, legR: body.legR, facing: body.facing });

  // ---- arms (pure functions of the pose; evaluated in the upper-body frame)
  const hang = (side: -1 | 1) => { // shoulder joints (3/4: near = left, far = right)
    const k = body.view === 1 ? (side < 0 ? Q.armn : Q.armf) : 1;
    return [side * P.shX * k + (body.view === 1 ? Q.armdx : 0), P.shY] as V;
  };
  const inv = (p: V): V => { const a = -(body.lean + body.sway * 0.02), dx = p[0], dy = p[1] - P.hipY; return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a) + P.hipY]; };
  const armPose = (side: -1 | 1) => {
    const cmd = side < 0 ? body.armL : body.armR, sh = hang(side), v1 = body.view === 1;
    let el: V, wr: V;
    const hLen = (kind === 'npc' ? 0.9 : 1) * 30; // wrist -> palm centre
    if (cmd.hand) {
      const tgt = inv([cmd.hand[0], cmd.hand[1]]);
      let w: V = tgt, r = ikArm(sh, w, P.l1, P.l2, side, cmd.stretch, cmd.elbow >= 0 ? 1 : -1);
      for (let it = 0; it < 4; it++) { // put the palm (not the wrist) on the target
        const dx = r.end[0] - r.el[0], dy = r.end[1] - r.el[1], dl = Math.hypot(dx, dy) || 1;
        w = [tgt[0] - (dx / dl) * hLen, tgt[1] - (dy / dl) * hLen]; r = ikArm(sh, w, P.l1, P.l2, side, cmd.stretch, cmd.elbow >= 0 ? 1 : -1);
      }
      el = r.el; wr = r.end;
    } else {
      const o = cmd.fk ? cmd.fk[0] : 0, b = cmd.fk ? cmd.fk[1] : 0;
      // hang a little closer to the body than the raw preset; the elbow folds toward the body when low, toward the head when raised
      const oo = o + P.armA[0] * clamp(1 - o, 0, 1), sg = lerp(-1, 1, smooth01((oo - 1.2) / 0.8));
      let a1 = side * oo, a2 = side * (oo + sg * b + P.armA[1] * clamp(1 - o, 0, 1));
      if (walking && v1 && cmd.fk && o < 1) { const sw = -(o - 0.22) * 1.15; a1 = side * 0.05 + sw; a2 = a1 + 0.15 + 0.45 * Math.max(0, sw) + b * 0.4; }
      if (walking && !cmd.fk) { const s2 = Math.sin(ph + (side < 0 ? Math.PI : 0)) * 0.42 * g; if (v1) { a1 = side * 0.05 - s2; a2 = a1 + 0.15 + 0.45 * Math.max(0, -s2); } else { a1 += s2 * 0.15; a2 += s2 * 0.15; } }
      const d1 = fromDown(a1, P.l1); el = [sh[0] + d1[0], sh[1] + d1[1]]; const d2 = fromDown(a2, P.l2); wr = [el[0] + d2[0], el[1] + d2[1]];
    }
    return { sh, el, wr };
  };
  const AL = armPose(-1), AR = armPose(1);
  const sleeve = O.sleeve ?? skin, bareArm = !O.sleeve;
  const T = torsoPath(P, O, tw, shift, body.breath);
  const armRad0 = (t: number) => rOf(kind === 'npc' ? NPC34.armK : [10, P.armR[0] + 1, P.armR[1], P.armR[2] - 1])(t) + (bareArm || t < 0.12 ? 0 : 1.8 + (kind === 'npc' && O.detail !== 'jersey' && O.detail !== 'peacoat' && t > 0.8 ? 3.2 * smooth01((t - 0.8) / 0.2) : 0)); // NPC cuff: the sleeve end is as wide as the hand's wrist so the hand never shows a ledge beside it
  type Arm = ReturnType<typeof armPose>;
  const armSpine = (A: Arm, side: -1 | 1): V[] => (kind === 'wojak' && !O.torso ? [[A.sh[0] - side * SHCAP[0], A.sh[1] - SHCAP[1]], A.sh, A.el, A.wr] : [[A.sh[0] - side * (kind === 'npc' ? NPC34.capX : 10), A.sh[1] - (kind === 'npc' ? NPC34.capY : 34)], A.sh, A.el, A.wr]);
  const armBands = (A: Arm, side: -1 | 1) => {
    const d0 = kind === "npc" ? Math.hypot(NPC34.capX, NPC34.capY) : Math.hypot(10, 34), L = Math.hypot(A.el[0] - A.sh[0], A.el[1] - A.sh[1]) + Math.hypot(A.wr[0] - A.el[0], A.wr[1] - A.el[1]), out: { a: number; b: number; color: string }[] = [];
    if (O.sleeveStripe) for (let y = 14; y < L - 6; y += 22) out.push({ a: d0 + y, b: d0 + y + 9, color: O.sleeveStripe });
    for (const bd of O.bands ?? []) out.push({ a: d0 + bd.t * L - bd.w * 0.5, b: d0 + bd.t * L + bd.w * 0.5, color: bd.color });
    void side; return out;
  };
  const drawArm = (A: Arm, side: -1 | 1, welded: boolean) => {
    const sp = armSpine(A, side);
    const extHand = (wr: V, ang: number, sd: -1 | 1, gst: string) => { const hk = extOf(O)?.hand; if (!hk) return; c.save(); c.translate(wr[0], wr[1]); c.rotate(-ang); hk(c, { side: sd, view: body.view, gest: gst, O, pose: EXT_STATE.pose, kind, ang }); c.restore(); };
    const raised = O.detail === 'captain' && A.wr[1] < A.sh[1] + 40, armRad = raised ? ((t: number) => rOf([10, 20.5, P.armR[1] + 0.5, P.armR[2] - 1])(t) + 1.8) : armRad0;
    const jersey = O.detail === 'jersey' || O.detail === 'peacoat';
    const ang = Math.atan2(A.wr[0] - A.el[0], A.wr[1] - A.el[1]), gs = side < 0 ? body.gestL : body.gestR, ho = { view: body.view, wr: P.armR[2] - 1, cuff: sleeve !== skin, npc: kind === 'npc', gw: (EXT_STATE.pose as any)?.run?.gw?.[side < 0 ? 'L' : 'R'] };
    if (bareArm && !jersey) { // bare arm + hand = one welded outline: all ink first, then all fills
      const lo = { inkClip: welded ? { out: T.path, n: kind === 'npc' ? NPC34.weld : O.torso ? 9 : 54 } : undefined };
      limb(c, sp, armRad, sleeve, { ...lo, layers: 'ink' }); hand(c, A.wr, ang, side, gs, O.glove ?? skin, 1, { ...ho, pass: 'ink' });
      limb(c, sp, armRad, sleeve, { layers: 'fill' }); hand(c, A.wr, ang, side, gs, O.glove ?? skin, 1, { ...ho, pass: 'fill' }); extHand(A.wr, ang, side, gs);
      if (kind === 'npc' && A.wr[1] > A.sh[1] + 60) { penEdge(c, sp, armRad, shift, true, 0.34, 0.96, 1.5, 6.5, side); penEdge(c, sp, armRad, shift, false, 0.22, 0.97, 0.4, 3.6, side + 2); }
      return;
    }
    const split = O.detail === 'jersey' && kind === 'npc' && !(A.el[1] > A.sh[1] + 30 && Math.abs(A.el[0] - A.sh[0]) < 40); // sleeve leaves the torso plane: the sleeve is NOT painted over the chest behind the armhole (the chest courses show there), a set-in seam separates them
    let f: Path2D;
    if (split) {
      const ex = A.el[0] - A.sh[0], ey = A.el[1] - A.sh[1], el = Math.hypot(ex, ey) || 1, ux = ex / el, uy = ey / el, tx = -uy, ty = ux, px = A.sh[0] + ux * 4, py = A.sh[1] + uy * 4, fr = new Path2D();
      fr.moveTo(px + tx * 400, py + ty * 400); fr.lineTo(px - tx * 400, py - ty * 400); fr.lineTo(px - tx * 400 + ux * 600, py - ty * 400 + uy * 600); fr.lineTo(px + tx * 400 + ux * 600, py + ty * 400 + uy * 600); fr.closePath();
      c.save(); c.clip(fr); f = jerseyArm(c, sp, armRad, O, side, { out: T.path, n: NPC34.weld }); c.restore();
      const outside = new Path2D(); outside.rect(-2000, -2000, 4000, 4000); outside.addPath(T.path);
      c.save(); c.clip(outside, 'evenodd'); jerseyArm(c, sp, armRad, O, side, { out: T.path, n: NPC34.weld }); c.restore();
      c.save(); c.clip(T.path); c.clip(f); c.strokeStyle = 'rgba(17,17,17,0.6)'; c.lineWidth = 2.2; c.lineCap = 'butt'; c.beginPath(); c.moveTo(px + tx * 60, py + ty * 60); c.lineTo(px - tx * 60, py - ty * 60); c.stroke(); c.restore();
    } else f = jersey ? jerseyArm(c, sp, armRad, O, side, welded ? { out: T.path, n: kind === 'npc' ? NPC34.weld : O.torso ? 9 : 54 } : undefined) : limb(c, sp, armRad, sleeve, { inkClip: welded ? { out: T.path, n: kind === 'npc' ? NPC34.weld : O.torso ? (O.detail === 'captain' && A.wr[1] < A.sh[1] + 40 ? 64 : 9) : 54 } : undefined });
    if (kind === 'npc' && A.wr[1] > A.sh[1] + 60) { penEdge(c, sp, armRad, shift, true, 0.34, 0.96, 1.5, 6.5, side); penEdge(c, sp, armRad, shift, false, 0.22, 0.97, 0.4, 3.6, side + 2); }
    if (O.grime) grime(c, f, 3 + side, -300, 300);
    if (O.detail === 'captain') sleeveStripes(c, sp, armRad, f, (O.bands ?? []).length || 3); else if (!jersey) bandsOn(c, f, sp, armBands(A, side));
    { const ak = extOf(O)?.arm; if (ak) ak(c, { side, view: body.view, sh: A.sh, el: A.el, wr: A.wr, O, pose: EXT_STATE.pose, kind }); }
    hand(c, A.wr, ang, side, gs, O.glove ?? skin, 1, ho); extHand(A.wr, ang, side, gs);
  };
  const upper = (stage: 'far' | 'torso' | 'arms' | 'head') => {
    c.save(); c.translate(0, P.hipY); c.rotate(body.lean + body.sway * 0.02); c.translate(0, -P.hipY);
    if (stage === 'far' && body.view === 1 && kind !== 'npc') drawArm(AR, 1, false);
    if (stage === 'torso') {
      if (O.under) { const vy = P.waistY - 20; c.save(); blob(c, new Path2D(`M${-54 * tw + shift} ${vy - 30} L${54 * tw + shift} ${vy - 30} L${50 * tw + shift} ${vy + 70} L${shift} ${vy + 106} L${-50 * tw + shift} ${vy + 70}Z`), O.under, 4); c.restore(); }
      shape(c, T.path, O.torso ?? skin);
      c.save(); c.clip(T.path);
      if (!O.torso) bareLines(c, P, kind, body.view, tw, shift);
      if (O.stripe) { c.fillStyle = O.stripe; for (let y = P.shY - 20; y < T.hemY + 20; y += 22) c.fillRect(-200, y, 400, 9); }
      if (O.grime) grime(c, T.path, 7, -230, 230);
      details(c, O, P, tw, shift, T.hemY, body.view);
      if (H) histBody(c, H, P, tw, shift, T.hemY, body.view);
      c.restore();
      if (npcScoop) { // bare neck + trapezius above the scoop, ribbed edge following the curve (two outlines)
        { c.save(); c.clip(T.path); if (head.yaw === 2) { c.clip(npcScoop.above); c.clip(npcScoop.nk); } else { const bowl = new Path2D(); bowl.addPath(npcScoop.u); bowl.closePath(); c.clip(bowl); } c.fillStyle = skin; c.fillRect(-600, -900, 1200, 1100); c.restore(); } // skin only inside the scoop bowl: the head's own neck stub (outlined) rises from it, no skin leaks outside the neck lines
        if (head.yaw === 2) { c.save(); c.clip(T.path); c.lineCap = 'butt'; c.strokeStyle = INK; c.lineWidth = 5.5; c.stroke(npcScoop.nl); c.restore(); }
        c.save(); c.clip(T.path); c.lineCap = 'butt'; c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 11; c.stroke(npcScoop.u);
        c.strokeStyle = O.detail === 'jersey' || O.detail === 'peacoat' ? shadeHex(O.torso ?? '#556', -0.1) : (O.detail === 'tailcoat' || O.detail === 'suit' || O.detail === 'frock' || O.detail === 'admiral' ? '#f3f0e6' : O.torso ?? '#777'); c.lineWidth = 5.4; c.stroke(npcScoop.u); c.restore();
      }
      if (O.detail === 'overalls') overallsLower(c, O, P, tw, shift, body.view);
      if (garmentWojak) { neckColumn(c, P, shift, body.view); if (O.detail === 'captain') { /* collar is drawn with the neckwear, after the head */ } else if (O.detail === 'jersey' || (O.detail === 'overalls' && body.view === 2)) captainCollarBand(c, P, shift, body.view, shadeHex(O.torso ?? '#6f8156', -0.12)); }
    }
    if (stage === 'arms') { { const pa = extOf(O)?.preArms; if (pa) pa(c, { P, O, view: body.view, pose: EXT_STATE.pose }); } if (kind === 'npc' && body.view === 1) drawArm(AR, 1, true); drawArm(AL, -1, true); if (body.view !== 1) drawArm(AR, 1, true); if (O.detail === 'captain' || O.epaulette) { epaulette(c, AL.sh, -1, tw, O.epaulette); epaulette(c, AR.sh, 1, tw, O.epaulette); } }
    if (stage === 'head') {
      c.save(); c.translate(o2.headOff[0] + shift * 0.5 + (body.view === 1 ? Q.headdx : 0), P.neckY + o2.headOff[1]); c.rotate(o2.tilt);
      { const w3 = kind === 'wojak' ? (head.yaw === 1 ? 0.85 : head.yaw === 2 ? 0.93 : 1) : 1, h3 = kind === 'wojak' ? (head.yaw === 1 ? 0.96 : head.yaw === 2 ? 0.93 : 1) : 1; const nS = kind === 'npc' ? (head.yaw === 0 ? 0.94 : head.yaw === 1 ? 0.97 : 1) : 1; c.scale(P.headS * w3 * nS, P.headS * h3 * (kind === 'npc' && head.yaw !== 2 ? nS : 1)); } // 3/4 + back skulls are authored larger than the front one
      const hv = head.yaw === 1 ? 1 : 0;
      if (H && kind === 'npc' && head.yaw !== 2 && H.hair === 'wig') histHair(c, 'wig', HP, kind, hv, true);
      if (kind === 'npc') { npcDressed = !!O.torso; c.save(); if (npcScoop && head.yaw !== 2) { c.beginPath(); if (head.yaw === 1) { c.moveTo(-1000, -1000); c.lineTo(1000, -1000); c.lineTo(1000, 3 + npcScoop.ye); c.lineTo(npcScoop.xl, 3 + npcScoop.ye); c.lineTo(npcScoop.xl, npcScoop.ye - 120); c.lineTo(-1000, npcScoop.ye - 120); c.closePath(); } else c.rect(-1000, -1000, 2000, 1003 + npcScoop.ye); c.clip(); } headNpc(c, head); c.restore(); npcDressed = false; } // dressed: the head ends at the neckline's top line, the garment owns everything below
      else if (garmentWojak && head.yaw !== 2) { LAST_HEAD.st = head; headWojak(c, head, true); } // dressed: closed head-only shape over the body's neck column
      else { LAST_HEAD.st = head; headWojak(c, head, !!garmentWojak && head.yaw === 2); }
      if (H && kind === 'npc' && head.yaw !== 2) {
        if (H.beard) histBeard(c, H.beard, HP, kind, hv, head);
        if (H.moustache) histMoustache(c, H.moustache, HP, hv);
        if (H.hair) histHair(c, H.hair, HP, kind, hv, false);
        if (H.glasses) histGlasses(c, H.glasses, HP, kind, hv);
      } else if (H && kind === 'npc' && head.yaw === 2 && H.hair) histHairBack(c, H.hair, HP);
      { const rg = extOf(O); if (rg?.face && head.yaw !== 2) rg.face(c, { st: head, kind, hv, O }); }
      drawHat(c, O, head, kind, o2.hatLift, o2.hatRot);
      c.restore();
      // neckwear goes over the head's lower edge so no head fill is ever left on the garment
      if (O.detail === 'captain') captainCollar(c, P, tw, shift, body.view);
      { const nw = extOf(O)?.neckwear; if (nw) nw(c, { P, O, tw, shift, view: body.view, st: head, pose: EXT_STATE.pose }); }
      if (O.detail === 'jersey' || O.detail === 'peacoat') jerseyNeck(c, O, P, tw, shift, body.view, npcScoop);
      if (garmentWojak && O.detail === 'overalls') { c.save(); c.translate(0, P.shY - 32); c.scale(0.92, 0.55); c.translate(0, -(P.shY - 32)); jerseyNeck(c, { ...O, palette: { scarf: '#9c3a2b' } }, P, tw, shift, body.view, null); c.restore(); } // the stoker's red work kerchief: ties the shirt/neck join together (the head's neck bottom is flat, a kerchief wraps it)
    }
    c.restore();
  };
  if (o2.onlyArms) { upper('arms'); c.restore(); return; } // front-hands layer (drawn over a 3D prop such as the wheel)
  if (garment || kind === 'npc') lower(); // garments + the NPC: legs/shorts first, the torso (belly overhang) overlaps the waistband, the torso/jacket overlaps the pelvis
  upper('far'); upper('torso');
  if (!garment && kind !== 'npc') lower(); // bare wojak: shorts overlay the torso
  upper('arms'); upper('head');
  if (body.handsFront || GEST_FRONT.includes(body.gestL) || GEST_FRONT.includes(body.gestR)) upper('arms'); // 'face' hands (cover / cup the face) are drawn again IN FRONT of the head
  c.restore();
}

/** 3/4 NPC neckline: the head's neck stub (open at y=18) is closed by the garment's collar, drawn as ONE outlined piece clipped to the stub so nothing pokes outside the silhouette */
function npcNeckline3q(c: CanvasRenderingContext2D, O: Outfit, H?: HistSpec) {
  const pal = { ...(O.palette ?? {}), ...(H?.palette ?? {}) }, cloth = O.torso ?? '#777', d = O.detail ?? '';
  const white = '#f3f0e6';
  const collar = d === 'tailcoat' || d === 'suit' || d === 'frock' || d === 'admiral' ? white : d === 'military' || d === 'kimono' ? (pal.collar ?? white) : d === 'royal' ? '#f4f1e8' : undefined;
  // neck: the stub's edges continue straight down as a short thick neck (skin), the collar then wraps it as one outlined band
  // neck: skin continues the stub down, clipped above the neckline so the garment underneath is never repainted
  const U = (dy: number, k = 1) => `M-64 ${10 + dy} Q-54 ${36 * k + dy} -6 ${38 * k + dy} Q38 ${40 * k + dy} 52 ${8 + dy}`; // U-shaped neckline: ends sit on the neck edges
  c.save(); c.clip(new Path2D(`${U(8, 1.05)} L52 -10 L-64 -10Z`));
  c.fillStyle = NPC_SK; c.fill(new Path2D('M-64 0 L-58 60 L56 60 L52 0Z')); stroke(c, 'M-64 6 L-58 60', NPC_LW);
  c.restore();
  if (collar) { // shirt collar: a thin band standing inside the neckline, cloth edge on top
    const band = new Path2D(`${U(-3)} L50 20 Q36 60 -6 60 Q-50 56 -60 20Z`); void band;
    const bp = new Path2D(`${U(-2, 1.0)} L52 18 Q40 52 -6 50 Q-54 50 -64 18Z`);
    c.save(); c.clip(new Path2D(`${U(8, 1.05)} L120 -40 L-120 -40Z`)); c.restore();
    c.save(); c.clip(bp); c.fillStyle = collar; c.fillRect(-100, -20, 200, 120); c.restore();
    stroke(c, U(-2, 1.0), 3);
  }
  stroke(c, U(8, 1.05), 3.8, d === 'tailcoat' ? '#0b0b0e' : INK);
  if (d === 'overalls') stroke(c, U(16, 1.05), 1.6, 'rgba(0,0,0,0.3)');
}

/** bare neck inside a garment's collar (the torso path includes the neck, so a dressed torso would otherwise paint it cloth-coloured) */
function neckColumn(c: CanvasRenderingContext2D, P: Prof, shift: number, view: number) {
  return; // the head draws its own neck (front: open silhouette to the collar line; 3/4: nape + throat), so a separate neck column would only double the outline
  // short neck: same width as the sheet body's neck, from under the jaw to the shoulder yoke (the torso path begins at neckY-32 with the same half width)
  const o = view === 1 ? -10 : 0, y0 = P.neckY - 50, y1 = P.neckY - 18, w = P.neckG * 0.96;
  const wl = view === 1 ? w - 2 : w, wr = view === 1 ? w - 14 : w, fl = view === 1 ? 10 : 0; // 3/4: the nape leans out to the left, as on the sheet
  const L: V[] = [[shift + o - wl + fl, y0], [shift + o - wl + fl * 0.4, (y0 + y1) / 2], [shift + o - wl - 2, y1]];
  const p = new Path2D(); p.moveTo(L[0][0], L[0][1]); p.quadraticCurveTo(L[1][0], L[1][1], L[2][0], L[2][1]); p.lineTo(shift + o + wr, y1); p.lineTo(shift + o + wr, y0); p.closePath();
  c.fillStyle = P.skin; c.fill(p);
  const ln = new Path2D(); ln.moveTo(L[0][0], L[0][1]); ln.quadraticCurveTo(L[1][0], L[1][1], L[2][0], L[2][1]); stroke(c, ln, PAD, INK, 'butt');
  stroke(c, `M${shift + o + wr} ${y0} V${y1}`, PAD, INK, 'butt');
}

/** chest / belly / back detail lines for the BARE torso (thin, clipped to the torso) */
function bareLines(c: CanvasRenderingContext2D, P: Prof, kind: Kind, view: number, tw: number, shift: number) {
  const X = (x: number) => shift + x * tw, lw = 1.9, cy = P.collarY, wj = kind === 'wojak';
  if (view === 2) {
    if (wj) { // sheet back: short nape line, scapula arcs bulging outward, short spine, elbow creases
      stroke(c, `M${X(0)} ${P.shY + 52} V${P.waistY - 44}`, lw);
      for (const s of [-1, 1]) { stroke(c, `M${X(s * 30)} ${P.shY + 11} Q${X(s * 33)} ${P.shY + 45} ${X(s * 51)} ${P.shY + 67}`, 1.7); stroke(c, `M${X(s * 112)} ${P.waistY - 58} q${s * -3} 6 ${s * 2} 12`, 1.5); }
      return;
    }
    stroke(c, `M${X(0)} ${P.shY - 12} V${P.waistY + 40}`, lw);
    for (const s of [-1, 1]) { stroke(c, `M${X(s * 62)} ${P.shY - 6} Q${X(s * 40)} ${P.shY + 30} ${X(s * 34)} ${P.shY + 72}`, lw); stroke(c, `M${X(s * 98)} ${P.waistY - 20} q${s * 3 * tw} 14 0 28`, 1.5); }
    stroke(c, `M${X(-14)} ${P.neckY + 28} Q${X(0)} ${P.neckY + 36} ${X(14)} ${P.neckY + 28}`, 1.6);
    return;
  }
  // collar notch + clavicle + trapezius lines
  if (wj) stroke(c, `M${X(-23)} ${cy + 7} Q${X(-12)} ${cy + 7.5} ${X(-6)} ${cy + 11} Q${X(0)} ${cy + 17} ${X(7)} ${cy + 11} Q${X(13)} ${cy + 7.5} ${X(23)} ${cy + 6}`, 1.8); else {
  stroke(c, `M${X(-24)} ${cy - 6} Q${X(-12)} ${cy + 6} ${X(0)} ${cy - 2} Q${X(12)} ${cy + 6} ${X(24)} ${cy - 6}`, lw);
  stroke(c, `M${X(-58)} ${cy - 30} Q${X(-80)} ${cy - 18} ${X(-100)} ${cy - 6}`, 1.5); stroke(c, `M${X(58)} ${cy - 30} Q${X(80)} ${cy - 18} ${X(100)} ${cy - 6}`, 1.5); }
  const [nx, ny] = P.nipple;
  if (wj) for (const s of [-1, 1]) { stroke(c, `M${X(s * (nx + 20))} ${ny + 14} Q${X(s * (nx + 2))} ${ny + 24} ${X(s * (nx - 28))} ${ny + 12}`, lw); c.lineWidth = 1.7; c.strokeStyle = INK; c.beginPath(); c.arc(X(s * nx), ny, 3.4, 0, Math.PI * 2); c.stroke(); }
  else for (const s of [-1, 1]) { c.fillStyle = INK; c.beginPath(); c.ellipse(X(s * nx), ny, 3.4, 2.6, 0, 0, Math.PI * 2); c.fill(); }
  if (wj) stroke(c, `M${X(2) + (view === 1 ? 6 : 0)} ${P.navelY - 6} q-7 0 -6 6 q1 5 8 2`, 2); else stroke(c, `M${X(-5) + (view === 1 ? 6 : 0)} ${P.navelY - 4} q6 8 12 0`, lw);
}

// ---- captain: shirt collar band + wings + black tie (drawn over the torso's top edge so the neck/collar join is clean). Positions from the torso anchors (P.shY, neck centre).
function captainCollarBand(c: CanvasRenderingContext2D, P: Prof, shift: number, view: number, rib?: string) {
  // stand collar: a short band that hugs the neck (same width as the neck column) and flares slightly onto the shoulder yoke
  const o = view === 1 ? -10 : 0, back = view === 2, top = P.neckY - 40, bot = P.neckY + 2, wt = P.neckG + 3, wb = P.neckG + 12, wbl = view === 1 ? P.neckG - 4 : P.neckG + 12, x = shift + o;
  const wl = view === 1 ? wt - 12 : wt, wr = view === 1 ? wt - 14 : wt;
  const p = new Path2D(`M${x - wl} ${top} L${x + wr} ${top} C${x + wr + 1} ${top + 18} ${x + wb} ${bot - 12} ${x + wb + 2} ${bot} Q${x} ${bot + (back ? 6 : 14)} ${x - wbl - 2} ${bot} C${x - wbl} ${bot - 12} ${x - wl - 1} ${top + 18} ${x - wl} ${top}Z`);
  if (rib) { blob(c, p, rib, 4); c.save(); c.clip(p); for (let i = -9; i <= 9; i++) stroke(c, `M${x + i * 7.4} ${top} V${bot + 14}`, 1.6, 'rgba(0,0,0,0.25)'); c.restore(); return; }
  if (back) { // jacket collar at the nape: filled, outlined only up the sides, a soft seam at the bottom (no floating tab)
    c.fillStyle = '#1e2c63'; c.fill(p);
    stroke(c, `M${x - wl} ${top} C${x - wl - 1} ${top + 18} ${x - wbl} ${bot - 12} ${x - wbl - 2} ${bot}`, PAD, INK, 'butt'); stroke(c, `M${x + wr} ${top} C${x + wr + 1} ${top + 18} ${x + wb} ${bot - 12} ${x + wb + 2} ${bot}`, PAD, INK, 'butt');
    stroke(c, `M${x - wbl - 2} ${bot} Q${x} ${bot + 6} ${x + wb + 2} ${bot}`, 1.8, 'rgba(0,0,0,0.4)'); stroke(c, `M${x - wt + 4} ${top + 5} L${x + wt - 4} ${top + 5}`, 3, '#f6f4ee');
  } else blob(c, p, '#f6f4ee', 4);
}
function captainCollar(c: CanvasRenderingContext2D, P: Prof, tw: number, shift: number, view: number) {
  if (view === 2) { // back: shirt stand collar ring around the nape with the jacket collar folded under it (both attached to the shoulders)
    const ct0 = P.neckY + 4, x = shift, WH0 = '#dde5ec';
    const jc = new Path2D(`M${x - 64} ${ct0 - 22} Q${x} ${ct0 - 12} ${x + 64} ${ct0 - 22} C${x + 66} ${ct0 - 10} ${x + 69} ${ct0 - 2} ${x + 68} ${ct0 + 4} Q${x} ${ct0 + 20} ${x - 68} ${ct0 + 4} C${x - 69} ${ct0 - 2} ${x - 66} ${ct0 - 10} ${x - 64} ${ct0 - 22}Z`);
    blob(c, jc, '#22316d', 3.4);
    const band = new Path2D(`M${x - 56} ${ct0 - 42} Q${x} ${ct0 - 36} ${x + 56} ${ct0 - 42} L${x + 60} ${ct0 - 20} Q${x} ${ct0 - 10} ${x - 60} ${ct0 - 20}Z`);
    blob(c, band, WH0, 3.4);
    c.save(); c.clip(band); stroke(c, `M${x - 60} ${ct0 - 30} Q${x} ${ct0 - 22} ${x + 60} ${ct0 - 30}`, 1.3, 'rgba(60,60,80,0.22)'); c.restore();
    return;
  }
  const ct = P.neckY + 4, f3 = view === 1, hy = LAST_HEAD.st?.yaw === 1, cx = shift + (f3 ? 10 : 0), WH = '#dde5ec', TIE = '#14141a';
  // shirt collar: ONE leaf per side. Its top edge is the neckline fold (skin above it), its stand part rises along the neck side, its outer edge lies over the jacket lapel and ends in a point;
  // the necktie knot sits between the two leaf ends at the neckline and the blade hangs from it over the shirt
  for (const s of [-1, 1]) {
    const far = true, chin = (f3 || hy) && s > 0, nw = f3 ? (s < 0 ? 66 : 52) : chin ? 55 : 57, k = f3 && s > 0 ? 0.8 : 1, X = (v: number) => cx + s * v;
    const px = Math.max(24, nw - 16 * k), py = ct + 56 * (f3 && s > 0 ? 0.9 : 1);
    const th = far ? 1 : 27, lead = `${th < 5 ? `M${X(nw + 1)} ${chin ? ct + 1 : ct - 4} L${X(nw + 8)} ${ct + 3} L${X(nw + 9)} ${ct + 9}` : `M${X(nw)} ${ct - th} C${X(nw + 3)} ${ct - th - 2} ${X(nw + 8)} ${ct - th} ${X(nw + 9)} ${ct - th + 8} C${X(nw + 12)} ${ct - 9} ${X(nw + 11)} ${ct + 1} ${X(nw + 9)} ${ct + 9}`} Q${X(nw + 3)} ${ct + 34} ${X(px)} ${py} Q${X(px - 14)} ${ct + 30} ${X(8)} ${ct + 14} Q${X(nw * 0.5)} ${ct + 18} ${X(nw)} ${ct - 5}`;
    const leaf = new Path2D(lead + 'Z');
    c.fillStyle = WH; c.fill(leaf);
    c.save(); c.clip(leaf); stroke(c, `M${X(nw + 12)} ${ct - 2} Q${X(nw * 0.7)} ${ct + 8} ${X(14)} ${ct + 16}`, 1.4, 'rgba(60,60,80,0.22)'); c.restore();
    stroke(c, new Path2D(lead), 3.4, INK, 'butt');
  }
  // necktie: knot at the neckline (tucked between the leaf ends) + blade lying on the shirt
  const blade = new Path2D(`M${cx - 6} ${ct + 22} Q${cx} ${ct + 25} ${cx + 6} ${ct + 22} C${cx + 8} ${ct + 44} ${cx + 12} ${ct + 70} ${cx + 12.5} ${ct + 94} L${cx} ${ct + 124} L${cx - 12.5} ${ct + 94} C${cx - 12} ${ct + 70} ${cx - 8} ${ct + 44} ${cx - 6} ${ct + 22}Z`);
  blade && blob(c, blade, TIE, 3.2);
  c.save(); blob(c, new Path2D(`M${cx - 10} ${ct + 7} Q${cx} ${ct + 3} ${cx + 10} ${ct + 7} L${cx + 12} ${ct + 14} Q${cx + 9} ${ct + 22} ${cx + 7} ${ct + 28} Q${cx} ${ct + 31} ${cx - 7} ${ct + 28} Q${cx - 9} ${ct + 22} ${cx - 12} ${ct + 14}Z`), '#262630', 3.2); c.restore();
  stroke(c, `M${cx - 7} ${ct + 27} Q${cx} ${ct + 31} ${cx + 7} ${ct + 27}`, 2.2, INK);
  stroke(c, `M${cx - 3} ${ct + 10} Q${cx - 4} ${ct + 17} ${cx - 2.6} ${ct + 25}`, 1.5, 'rgba(255,255,255,0.14)');
}

// ---- captain sleeve: three gold cuff stripes that wrap the forearm (curved bands clipped to the sleeve shape, ending at the wrist)
function sleeveStripes(c: CanvasRenderingContext2D, pts: V[], radii: RFn, shape: Path2D, n = 3) {
  const sp = samples(pts, 34), N = sp.length;
  const rAt = rOf(radii);
  const at = (d: number) => { // point at arc-length d back from the wrist
    let acc = 0; for (let i = N - 1; i > 0; i--) { const dx = sp[i - 1][0] - sp[i][0], dy = sp[i - 1][1] - sp[i][1], L = Math.hypot(dx, dy); if (acc + L >= d) { const u = (d - acc) / L; return { p: [sp[i][0] + dx * u, sp[i][1] + dy * u] as V, i, t: (i - u) / (N - 1) }; } acc += L; }
    return { p: sp[0], i: 1, t: 0 };
  };
  c.save(); c.clip(shape);
  for (let k = 0; k < n; k++) {
    const { p, i, t } = at(30 + k * 17), j = Math.min(N - 1, i + 1), q = sp[j], o = sp[Math.max(0, j - 2)];
    let tx = q[0] - o[0], ty = q[1] - o[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; // toward the hand
    const nx = -ty, ny = tx, r = rAt(t) + 8, bow = r * 0.55;
    const d = `M${p[0] - nx * r} ${p[1] - ny * r} Q${p[0] + tx * bow * 2} ${p[1] + ty * bow * 2} ${p[0] + nx * r} ${p[1] + ny * r}`;
    stroke(c, d, 9.4, GOLD_D, 'butt'); stroke(c, d, 6.6, GOLD, 'butt');
  }
  c.restore();
}
// ---- captain epaulette: a gold board lying along the shoulder crest, centred on the shoulder anchor (follows the torso, not the arm)
function epaulette(c: CanvasRenderingContext2D, sh: V, side: number, tw: number, col = GOLD) {
  c.save(); c.translate(sh[0] - side * 6 * tw, sh[1] - 26); c.rotate(side * 0.24); c.scale(tw > 0.9 ? 0.92 : 0.76, 0.92);
  blob(c, new Path2D('M-22 -8 Q-26 0 -22 8 L16 10 Q28 0 16 -10Z'), col, 3.4);
  stroke(c, 'M-10 -7 L-10 8 M0 -8 L0 9 M9 -9 L9 10', 2, GOLD_D, 'butt');
  c.fillStyle = '#f2dc8a'; c.beginPath(); c.arc(-16, 0, 3.4, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D('M-19.4 0 a3.4 3.4 0 1 0 6.8 0 a3.4 3.4 0 1 0 -6.8 0'), 1.6);
  c.restore();
}

/** grime = deterministic soft smudges clipped INSIDE the garment shape (never outside, never a stamped rectangle) */
function grime(c: CanvasRenderingContext2D, shape: Path2D, seed: number, x0: number, x1: number) {
  c.save(); c.clip(shape);
  for (let i = 0; i < 16; i++) {
    const a = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453, r1 = a - Math.floor(a), b = Math.sin((i + 1) * 4.1414 + seed * 9.31) * 24634.6345, r2 = b - Math.floor(b);
    const x = lerp(x0, x1, r1), y = -640 + r2 * 330 + (seed > 5 ? 0 : 0);
    c.fillStyle = `rgba(52,40,28,${0.1 + r1 * 0.12})`; c.beginPath(); c.ellipse(x, y, 10 + r2 * 22, 5 + r1 * 12, r1 * 3, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/** overalls: the denim bib + waistband is ONE outlined shape drawn over the shirt hem, flowing into the pelvis/legs (open at the bottom => no hip seam) */
function overallsLower(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, view: number) {
  const den = O.trousers ?? '#3f5f8f', dark = 'rgba(10,20,50,0.35)', bt = view === 2 ? P.hipY - 90 : P.shY + 46, wy = P.hipY - 36, by = P.hipY + 22, nx = shift;
  const side = (s: number) => [`${nx + s * 56 * tw} ${bt}`, `${nx + s * 60 * tw} ${wy - 40}`];
  const open = new Path2D();
  open.moveTo(nx - 46 * tw, bt); open.lineTo(nx - 60 * tw, wy - 46); open.bezierCurveTo(nx - 62 * tw, wy - 26, nx - 131 * tw, wy - 34, nx - 125 * tw, wy + 6); open.lineTo(nx - 117 * tw, by);
  const gi = Math.max(14, (P.hipX - 38) * tw);
  const fill = new Path2D(); fill.addPath(open); fill.lineTo(nx - gi, by); fill.quadraticCurveTo(nx, by - 8, nx + gi, by); fill.lineTo(nx + 117 * tw, by); fill.lineTo(nx + 125 * tw, wy + 6); fill.bezierCurveTo(nx + 131 * tw, wy - 34, nx + 62 * tw, wy - 26, nx + 60 * tw, wy - 46); fill.lineTo(nx + 46 * tw, bt); fill.closePath();
  void side;
  c.fillStyle = den; c.fill(fill);
  c.save(); c.clip(fill);
  c.setLineDash([7, 5]); stroke(c, `M${nx - 38 * tw} ${bt + 8} L${nx - 52 * tw} ${wy - 44} M${nx + 38 * tw} ${bt + 8} L${nx + 52 * tw} ${wy - 44}`, 1.8, 'rgba(235,200,120,0.7)', 'butt'); c.setLineDash([]);
  if (view !== 2) { const pk = new Path2D(); pk.roundRect(nx - 26 * tw, bt + 28, 52 * tw, 40, 6); c.setLineDash([6, 4]); stroke(c, pk, 2, 'rgba(235,200,120,0.75)', 'butt'); c.setLineDash([]); stroke(c, `M${nx - 26 * tw} ${bt + 28} h${52 * tw}`, 2.6, dark); }
  stroke(c, `M${nx} ${wy + 10} V${by + 2}`, 2, dark);
  grime(c, fill, 3, -200, 200);
  c.restore();
  c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke(open); c.stroke(new Path2D(`M${nx - 46 * tw} ${bt} H${nx + 46 * tw}`)); c.save(); c.globalCompositeOperation = 'destination-over'; c.stroke(new Path2D(`M${nx - 117 * tw} ${by} H${nx - gi} M${nx + gi} ${by} H${nx + 117 * tw}`)); c.restore();
  const right = new Path2D(); right.moveTo(nx + 46 * tw, bt); right.lineTo(nx + 60 * tw, wy - 46); right.bezierCurveTo(nx + 62 * tw, wy - 26, nx + 131 * tw, wy - 34, nx + 125 * tw, wy + 6); right.lineTo(nx + 117 * tw, by); c.stroke(right);
  if (view !== 2) for (const s of [-1, 1]) { c.fillStyle = '#d2ae52'; c.beginPath(); c.arc(nx + s * 38 * tw, bt + 10, 7, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx + s * 38 * tw - 7} ${bt + 10} a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0`), 2.4); }
}

function details(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, hemY: number, view: number) {
  const nx = shift, sy = P.shY - 30, ct = P.neckY + 4;
  { const rg = extOf(O); if (rg?.detail) { rg.detail(c, { P, O, tw, shift, hemY, view }); return; } }
  if (O.detail === 'captain') {
    const back = view === 2, f3 = view === 1;
    const cx = nx + (f3 ? 10 : 0), sw = f3 ? 0.8 : 1, hw = 118 * tw;
    const hemLine = (inset: number, lw: number, col = INK) => stroke(c, `M${nx - hw + 6} ${hemY - inset} Q${nx} ${hemY + 14 - inset} ${nx + hw - 6} ${hemY - inset}`, lw, col);
    if (back) {
      // plain jacket back: centre seam with a vent, curved side-back seams, hem trim
      stroke(c, `M${nx} ${sy + 8} V${hemY - 70}`, 2.4);
      stroke(c, `M${nx} ${hemY - 70} L${nx - 3} ${hemY + 10} M${nx} ${hemY - 70} L${nx + 3} ${hemY + 10}`, 2.4);
      for (const s of [-1, 1]) stroke(c, `M${nx + s * 40 * sw} ${sy + 30} Q${nx + s * 52 * sw} ${sy + 120} ${nx + s * 40 * sw} ${hemY - 80}`, 2);
      hemLine(12, 2.2);
      return;
    }
    // shirt V (tie is drawn with the collar, outside this clip)
    const v = new Path2D(`M${cx - 44 * sw} ${ct - 4} L${cx} ${sy + 134} L${cx + 44 * sw} ${ct - 4}Z`);
    c.fillStyle = '#dde5ec'; c.fill(v);
    // double-breasted peak lapels: one closed shape per side
    const lap = (s: number) => {
      const k = s > 0 ? sw : 1;   // far lapel foreshortened in 3/4
      const p = new Path2D(); const X = (v2: number) => cx + s * v2 * k;
      p.moveTo(X(48), ct + 26); p.lineTo(X(60), ct + 22); p.quadraticCurveTo(X(80), ct + 16, X(88), ct + 26); p.quadraticCurveTo(X(84), ct + 90, X(62), sy + 116);
      p.lineTo(X(5), sy + 136); p.lineTo(X(44), ct + 14); p.closePath();
      c.fillStyle = '#1a2760'; c.fill(p); c.lineWidth = 3.6; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(p);
    };
    lap(-1); lap(1);
    // overlapping front panel edge + hem
    stroke(c, `M${cx + 5} ${sy + 136} V${hemY - 2}`, 3.2);
    hemLine(12, 2.2);
    // pocket flaps
    for (const s of [-1, 1]) { const px = cx + s * 80 * (s > 0 ? sw : 1), py = hemY - 56; stroke(c, `M${px - 24} ${py} L${px + 24} ${py + 5} L${px + 24} ${py + 20} L${px - 24} ${py + 15}Z`, 2.4); }
    // gold buttons: two rows of three
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const bx = cx + s * 36 * (s > 0 ? sw : 1), by = sy + 150 + i * 42;
      c.fillStyle = GOLD; c.beginPath(); c.arc(bx, by, 8.5, 0, Math.PI * 2); c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke();
      c.fillStyle = '#f2dc8a'; c.beginPath(); c.arc(bx - 2.5, by - 2.5, 2.4, 0, Math.PI * 2); c.fill();
    }
  } else if (O.detail === 'jersey') {
    jerseyBody(c, O, P, tw, shift, hemY, view);
  } else if (O.detail === 'peacoat') {
    peacoatBody(c, O, P, tw, shift, hemY, view);
  } else if (O.detail === 'tailcoat') {
    const wy = P.hipY - 52, ay = wy + 46, hw = 116 * tw, coat = O.torso ?? '#1a1a20', satin = '#2c2c36', vest = O.under ?? '#e6dcc2';
    if (view === 2) { // back: centre seam, tail split, button pair at the waist
      stroke(c, `M${nx} ${sy + 20} V${wy}`, 2.4, 'rgba(255,255,255,0.14)'); stroke(c, `M${nx} ${wy} Q${nx - 6} ${wy + 60} ${nx} ${ay + 40}`, 2.6, 'rgba(255,255,255,0.14)');
      c.fillStyle = '#2c2c36'; for (const s of [-1, 1]) { c.beginPath(); c.arc(nx + s * 40, wy + 6, 5, 0, Math.PI * 2); c.fill(); }
      stroke(c, `M${nx - hw * 0.5} ${hemY - 60} Q${nx - hw * 0.46} ${hemY - 20} ${nx - hw * 0.5} ${hemY}`, 2.2, 'rgba(255,255,255,0.1)'); return;
    }
    // shirt front, then the waistcoat (one V-shaped panel), then the coat fronts' edges and satin lapels over it
    const shirt = new Path2D(`M${nx - 34} ${sy - 8} L${nx + 34} ${sy - 8} L${nx + 30} ${sy + 80} L${nx - 30} ${sy + 80}Z`); c.fillStyle = '#f8f6f0'; c.fill(shirt);
    const vp = new Path2D(`M${nx - 32} ${sy + 58} L${nx} ${sy + 84} L${nx + 32} ${sy + 58} L${nx + 54 * tw} ${sy + 150} L${nx + 46 * tw} ${ay + 16} L${nx - 46 * tw} ${ay + 16} L${nx - 54 * tw} ${sy + 150}Z`); c.fillStyle = vest; c.fill(vp); stroke(c, `M${nx - 32} ${sy + 58} L${nx} ${sy + 84} L${nx + 32} ${sy + 58}`, 3);
    for (const s of [-1, 1]) { // coat front edge, sweeping out to the cutaway
      stroke(c, `M${nx + s * 54 * tw} ${sy + 150} Q${nx + s * 58 * tw} ${sy + 250} ${nx + s * 42 * tw} ${ay + 8}`, 4);
      const lp = new Path2D(`M${nx + s * 22} ${sy - 8} L${nx + s * 66 * tw} ${sy + 2} Q${nx + s * 72 * tw} ${sy + 80} ${nx + s * 54 * tw} ${sy + 150} L${nx + s * 14} ${sy + 62}Z`); c.fillStyle = satin; c.fill(lp); stroke(c, lp, 3.8);
    }
    c.fillStyle = '#d9b23c'; for (let i = 0; i < 3; i++) { const y = sy + 112 + i * 28; c.beginPath(); c.arc(nx, y, 5.4, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx - 5.4} ${y} a5.4 5.4 0 1 0 10.8 0 a5.4 5.4 0 1 0 -10.8 0`), 1.8); }
    stroke(c, `M${nx} ${sy + 84} V${ay + 10}`, 1.8, 'rgba(0,0,0,0.3)');
    stroke(c, `M${nx - 34} ${sy + 122} Q${nx - 14} ${sy + 146} ${nx + 6} ${sy + 112}`, 2.2, '#d9b23c'); // watch chain
    // bow tie (two wings + knot, one shape)
    const bow = new Path2D(`M${nx} ${sy + 14} L${nx - 30} ${sy + 2} Q${nx - 36} ${sy + 16} ${nx - 30} ${sy + 30} Z M${nx} ${sy + 14} L${nx + 30} ${sy + 2} Q${nx + 36} ${sy + 16} ${nx + 30} ${sy + 30} Z`);
    c.fillStyle = '#121218'; c.fill(bow); stroke(c, bow, 3.2); blob(c, new Path2D(`M${nx - 7} ${sy + 6} h14 v16 h-14Z`), '#121218', 3);
    // tails: fold crease on each lobe
    for (const s of [-1, 1]) stroke(c, `M${nx + s * hw * 0.62} ${hemY - 52} Q${nx + s * hw * 0.58} ${hemY - 20} ${nx + s * hw * 0.62} ${hemY + 2}`, 2.2, 'rgba(255,255,255,0.1)');
    stroke(c, `M${nx - hw * 0.9} ${hemY - 2} Q${nx - hw * 0.7} ${hemY + 8} ${nx - hw * 0.4} ${hemY - 4}`, 0.1, 'rgba(0,0,0,0)');
    void coat;
  } else if (O.detail === 'overalls') {
    const sh = O.torso ?? '#b4ad9c', den = O.trousers ?? '#3f5f8f';
    // undershirt: scooped neck + ribbed hem line, one fill with the torso
    const scoop = new Path2D(`M${nx - 52} ${sy - 12} Q${nx} ${sy + 52} ${nx + 52} ${sy - 12}`); stroke(c, scoop, 3.2, 'rgba(40,30,20,0.55)'); c.fillStyle = 'rgba(0,0,0,0.12)'; c.fill(new Path2D(`M${nx - 52} ${sy - 12} Q${nx} ${sy + 52} ${nx + 52} ${sy - 12} Q${nx} ${sy + 38} ${nx - 52} ${sy - 12}Z`));
    void sh;
    const strap = (s: number) => {
      const bx = view === 2 ? -s : s, topX = nx + s * 78 * tw, botX = nx + bx * 40 * tw, botY = view === 2 ? P.hipY - 92 : P.shY + 52;
      const p = new Path2D(`M${topX - 15} ${sy - 18} L${topX + 15} ${sy - 18} L${botX + 14} ${botY} L${botX - 14} ${botY}Z`); c.fillStyle = den; c.fill(p); stroke(c, p, 3.6);
      c.setLineDash([6, 4]); stroke(c, `M${topX} ${sy - 14} L${botX} ${botY}`, 1.8, 'rgba(235,200,120,0.7)', 'butt'); c.setLineDash([]);
    };
    strap(-1); strap(1);
  } else histDetails(c, O, P, tw, shift, hemY, view);
}

// ================================================================================================ outfit_lookout: jersey / neckerchief / watch cap / peacoat
const hex2 = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** k<0 darker, k>0 lighter */
export function shadeHex(h: string, k: number): string { const [r, g, b] = hex2(h); const f = (v: number) => Math.round(clamp(k < 0 ? v * (1 + k) : v + (255 - v) * k, 0, 255)); return `rgb(${f(r)},${f(g)},${f(b)})`; }
const quadAt = (a: number, b: number, c2: number, t: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c2;

interface Frames { p: V[]; T: V[]; s: number[]; L: number }
function frames(pts: V[], n = 90): Frames {
  const p = samples(pts, n), T: V[] = [], s: number[] = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  for (let i = 0; i < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; T.push([(b[0] - a[0]) / d, (b[1] - a[1]) / d]); }
  return { p, T, s, L: s[s.length - 1] };
}
function frameAt(F: Frames, s: number): { p: V; T: V } {
  s = clamp(s, 0, F.L); let i = 1; while (i < F.s.length - 1 && F.s[i] < s) i++;
  const k = (s - F.s[i - 1]) / ((F.s[i] - F.s[i - 1]) || 1), a = F.p[i - 1], b = F.p[i], ta = F.T[i - 1], tb = F.T[i];
  const tx = lerp(ta[0], tb[0], k), ty = lerp(ta[1], tb[1], k), d = Math.hypot(tx, ty) || 1;
  return { p: [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], T: [tx / d, ty / d] };
}
/** a stripe band across a limb: both edges are arcs (the stripe wraps around the cylinder: centre sags toward screen-down), sides follow the spine */
function bandPath(F: Frames, rAt: (s: number) => number, a: number, b: number, bow: number): Path2D {
  const path = new Path2D(), U = 1.3, K = 8;
  const edge = (s: number, u: number): V => { const { p, T } = frameAt(F, s), R = rAt(clamp(s, 0, F.L)), f = Math.tanh(T[1] * 3) * bow * R * (1 - Math.min(1, u * u)); return [p[0] - T[1] * u * R + T[0] * f, p[1] + T[0] * u * R + T[1] * f]; };
  let first = true;
  const add = (q: V) => { if (first) { path.moveTo(q[0], q[1]); first = false; } else path.lineTo(q[0], q[1]); };
  for (let i = 0; i <= K; i++) add(edge(a, -U + (2 * U * i) / K));
  const mid = Math.max(1, Math.round((b - a) / 6));
  for (let i = 1; i < mid; i++) add(edge(a + ((b - a) * i) / mid, U));
  for (let i = 0; i <= K; i++) add(edge(b, U - (2 * U * i) / K));
  for (let i = mid - 1; i >= 1; i--) add(edge(a + ((b - a) * i) / mid, -U));
  path.closePath(); return path;
}

/** Sleeve = the arm: ONE shape (ink ring + fill), curved breton stripes clipped inside, ribbed cuff, elbow creases. pts = shoulder, elbow, wrist. */
function jerseyArm(c: CanvasRenderingContext2D, pts0: V[], radii: RFn, O: Outfit, side: number, inkClip?: LimbOpts['inkClip']): Path2D {
  const pal = O.palette ?? {}, base = O.sleeve ?? '#556', jersey = O.detail === 'jersey';
  const pts = pts0.map((q) => [...q] as V);
  { const e = pts[3], m = pts[2], d = Math.hypot(e[0] - m[0], e[1] - m[1]) || 1; pts[3] = [e[0] - ((e[0] - m[0]) / d) * 8, e[1] - ((e[1] - m[1]) / d) * 8]; } // sleeve ends just above the hand
  const shape = limb(c, pts, radii, base, { inkClip });
  const OFF = 0, d0 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]) + Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  const F = frames(pts); // the spine already starts above the shoulder, so stripes wrap the cap
  const rf = rOf(radii), rAt = (s: number) => rf(clamp(s / F.L, 0, 1));
  c.save(); c.clip(shape);
  if (jersey) { // sleeve rings: the spine is extended back past the shoulder along the upper arm so the courses cover the whole cap and flow on into the sleeve (no fold, no hatch)
    const dx0 = pts[2][0] - pts[1][0], dy0 = pts[2][1] - pts[1][1], dl0 = Math.hypot(dx0, dy0) || 1, EXT = 80;
    const F2 = frames([[pts[1][0] - (dx0 / dl0) * EXT, pts[1][1] - (dy0 / dl0) * EXT] as V, pts[1], pts[2], pts[3]]);
    const rAt2 = (s: number) => Math.max(rf(clamp((s - EXT) / F.L, 0, 1)), s < EXT + 70 ? 34 : 0);
    c.fillStyle = pal.stripe ?? '#eee'; const a0 = (((pts[1][1] - 90 - (pts[1][1] - EXT * (dy0 / dl0))) % 22) + 22) % 22;
    for (let a = a0 - 22; a < F2.L - 30; a += 22) { if (a < 0) continue; c.fill(bandPath(F2, rAt2, a, a + 10, 0.3)); }
  }
  // soft roundness: darker rim on both long edges
  { c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,0.10)'; for (const sg of [-1, 1]) { c.lineWidth = 9; c.beginPath(); F.p.forEach((q, i) => { if (F.s[i] < 30) { return; } const R = rAt(F.s[i]) + 1; const x = q[0] - F.T[i][1] * sg * R, y = q[1] + F.T[i][0] * sg * R; if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke(); } }
  // elbow creases on the inside of the bend
  { const s1 = d0 + OFF; const d1: V = [pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]], d2: V = [pts[3][0] - pts[2][0], pts[3][1] - pts[2][1]];
    const cr = d1[0] * d2[1] - d1[1] * d2[0], ang = Math.abs(Math.atan2(cr, d1[0] * d2[0] + d1[1] * d2[1]));
    if (ang > 0.3) { const inner = cr > 0 ? 1 : -1, { p, T } = frameAt(F, s1 * 0.98), R = rAt(s1);
      c.strokeStyle = 'rgba(17,17,17,0.5)'; c.lineWidth = 2; c.lineCap = 'round';
      for (let k = -1; k <= 1; k++) { const q0: V = [p[0] + T[0] * k * 7 - T[1] * inner * R * 0.98, p[1] + T[1] * k * 7 + T[0] * inner * R * 0.98]; const q1: V = [q0[0] + T[1] * inner * (R * 0.55) + T[0] * k * 3, q0[1] - T[0] * inner * (R * 0.55) + T[1] * k * 3]; c.beginPath(); c.moveTo(q0[0], q0[1]); c.lineTo(q1[0], q1[1]); c.stroke(); } } }
  // ribbed cuff
  { const rib = pal.rib ?? shadeHex(base, -0.22), a = F.L - 30; c.fillStyle = rib; c.fill(bandPath(F, rAt, a, F.L + 30, 0.18));
    c.strokeStyle = 'rgba(17,17,17,0.45)'; c.lineWidth = 1.7; c.lineCap = 'round';
    for (let u = -0.84; u <= 0.85; u += 0.28) { c.beginPath(); for (let s = a + 3; s <= F.L - 2; s += 4) { const { p, T } = frameAt(F, s), R = rAt(s), f = Math.tanh(T[1] * 3) * 0.18 * R * (1 - u * u); const x = p[0] - T[1] * u * R + T[0] * f, y = p[1] + T[0] * u * R + T[1] * f; if (s === a + 3) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke(); }
    // cuff seam
    c.strokeStyle = INK; c.lineWidth = 2.8; c.beginPath(); for (let i = 0; i <= 10; i++) { const u = -1.3 + 0.26 * i, { p, T } = frameAt(F, a), R = rAt(a), f = Math.tanh(T[1] * 3) * 0.18 * R * (1 - Math.min(1, u * u)); const x = p[0] - T[1] * u * R + T[0] * f, y = p[1] + T[0] * u * R + T[1] * f; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
    if (O.detail === 'peacoat') { const { p, T } = frameAt(F, a - 14); c.fillStyle = pal.button ?? '#111'; for (const dd of [0, -12]) { const q = frameAt(F, a - 14 + dd); c.beginPath(); c.arc(q.p[0] - q.T[1] * 4 * side, q.p[1] + q.T[0] * 4 * side, 4, 0, Math.PI * 2); c.fill(); } void p; void T; } }
  c.restore();
  return shape;
}

/** torso arc: y offset of a horizontal band at lateral position dx (cylinder seen slightly from above) */
const arcY = (dx: number, R: number, e: number) => e * Math.sqrt(Math.max(0, 1 - Math.pow(clamp(dx / R, -1.1, 1.1), 2) / 1.21 * 1.0));
function sideShade(c: CanvasRenderingContext2D, cx: number, R: number, y0: number, y1: number, view: number) {
  const g = c.createLinearGradient(cx - R * 1.15, 0, cx + R * 1.15, 0), far = view === 1 ? 0.3 : 0.2;
  g.addColorStop(0, `rgba(0,0,0,${far})`); g.addColorStop(0.28, 'rgba(0,0,0,0)'); g.addColorStop(0.72, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${view === 1 ? 0.14 : 0.2})`);
  c.fillStyle = g; c.fillRect(cx - R * 1.3, y0, R * 2.6, y1 - y0);
}
/** details() 'jersey' branch (called inside the torso clip): curved breton stripes, ribbed hem, soft creases */
const JARC = { cx: 0, R: 100, e: 10 }; // the torso's stripe curvature, shared with the sleeve caps so the courses run unbroken over the shoulder
function jerseyBody(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, hemY: number, view: number) {
  const pal = O.palette ?? {}, base = O.torso ?? '#556', sy = P.shY - 30, R = P.chest * tw, cx = shift + (view === 1 ? 8 : 0), e = view === 1 ? 8 : 10;
  JARC.cx = cx; JARC.R = R; JARC.e = e;
  const band = (y: number, th: number) => { const p = new Path2D(); const xs: number[] = []; for (let x = cx - R * 1.4; x <= cx + R * 1.4 + 0.1; x += 10) xs.push(x); xs.forEach((x, i) => (i ? p.lineTo(x, y + arcY(x - cx, R, e)) : p.moveTo(x, y + arcY(x - cx, R, e)))); for (let i = xs.length - 1; i >= 0; i--) p.lineTo(xs[i], y + th + arcY(xs[i] - cx, R, e)); p.closePath(); return p; };
  c.fillStyle = pal.stripe ?? '#eee';
  for (let y = sy + 6 - 22 * 3; y < hemY - 18; y += 22) c.fill(band(y, 10)); // stripes run up over the shoulders to the neckline
  // ribbed hem (rests over the trouser waist)
  const rib = pal.rib ?? shadeHex(base, -0.22), hw = 118 * tw + 8, top = hemY - 25;
  const bandP = new Path2D(); bandP.moveTo(-hw + shift, top); bandP.quadraticCurveTo(shift, top + 12, hw + shift, top); bandP.lineTo(hw + shift, hemY + 40); bandP.lineTo(-hw + shift, hemY + 40); bandP.closePath();
  c.fillStyle = rib; c.fill(bandP);
  c.strokeStyle = 'rgba(17,17,17,0.42)'; c.lineWidth = 1.7; c.lineCap = 'round';
  for (let x = -hw + shift + 5; x < hw + shift; x += 9) { const t = (x - (-hw + shift)) / (2 * hw), y0 = quadAt(top, top + 12, top, t); c.beginPath(); c.moveTo(x, y0 + 2); c.lineTo(x, hemY + 40); c.stroke(); }
  c.strokeStyle = INK; c.lineWidth = 2.8; c.beginPath(); c.moveTo(-hw + shift, top); c.quadraticCurveTo(shift, top + 12, hw + shift, top); c.stroke();
  // fabric creases: under the arm and across the belly
  c.strokeStyle = 'rgba(17,17,17,0.35)'; c.lineWidth = 2;
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * (R * 0.95), sy + 70); c.quadraticCurveTo(cx + s * (R * 0.7), sy + 94, cx + s * (R * 0.78), sy + 128); c.stroke(); }
  c.beginPath(); c.moveTo(cx - 40, top - 52); c.quadraticCurveTo(cx - 14, top - 44, cx + 6, top - 50); c.stroke();
  void tw;
}
/** details() 'peacoat' branch */
function peacoatBody(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, hemY: number, view: number) {
  const pal = O.palette ?? {}, base = O.torso ?? '#26324f', sy = P.shY - 30, nx = shift + (view === 1 ? 6 : 0), R = P.chest * tw, btn = pal.button ?? '#14161d';
  const lighter = shadeHex(base, 0.1), darker = shadeHex(base, -0.25);
  if (view === 2) { stroke(c, `M${nx} ${sy + 24} V${hemY - 6}`, 2.4, 'rgba(17,17,17,0.5)'); stroke(c, `M${nx - 26} ${hemY - 70} Q${nx} ${hemY - 60} ${nx + 26} ${hemY - 70} M${nx - 28} ${hemY - 70} v16 M${nx + 28} ${hemY - 70} v16`, 2.2, 'rgba(17,17,17,0.45)'); stroke(c, `M${nx - 118 * tw} ${hemY - 6} Q${nx} ${hemY + 8} ${nx + 118 * tw} ${hemY - 6}`, 3); return; }
  // opening: darker shirt/jersey front, wide notch lapels, double-breasted overlap
  const v = new Path2D(`M${nx - 30} ${sy - 4} L${nx} ${sy + 110} L${nx + 30} ${sy - 4}Z`); c.fillStyle = darker; c.fill(v);
  stroke(c, `M${nx + 4} ${sy + 100} V${hemY - 8}`, 3);
  const flap = new Path2D(`M${nx - 8} ${sy + 90} L${nx + 74 * tw} ${sy + 90 * 0 + 74} L${nx + 74 * tw} ${hemY - 6} L${nx - 8} ${hemY - 6}Z`); c.fillStyle = lighter; c.globalAlpha = 0.0; c.fill(flap); c.globalAlpha = 1; // (kept off: overlap shown by the centre seam only)
  const lap = (s: number) => { const q = new Path2D(`M${nx + s * 26} ${sy - 8} L${nx + s * 66} ${sy - 2} L${nx + s * 70} ${sy + 20} L${nx + s * 50} ${sy + 34} L${nx + s * 62} ${sy + 84} L${nx + s * 14} ${sy + 128} L${nx + s * 4} ${sy + 104}Z`); c.fillStyle = lighter; c.fill(q); stroke(c, q, 3.6); };
  lap(-1); lap(1);
  c.fillStyle = btn;
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const bx = nx + s * 34 * (view === 1 ? 0.85 : 1), by = sy + 148 + i * 52; c.beginPath(); c.arc(bx, by, 8, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${bx - 4} ${by} a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0`), 1.6, 'rgba(255,255,255,0.35)'); }
  for (const s of [-1, 1]) { const fx = nx + s * 70 * tw, fy = hemY - 82; const p = new Path2D(`M${fx - 28 * tw} ${fy - 4} L${fx + 28 * tw} ${fy - 4} L${fx + 28 * tw} ${fy + 20} Q${fx} ${fy + 26} ${fx - 28 * tw} ${fy + 20}Z`); c.fillStyle = base; c.fill(p); stroke(c, p, 3); }
  stroke(c, `M${nx - 118 * tw} ${hemY - 8} Q${nx} ${hemY + 6} ${nx + 118 * tw} ${hemY - 8}`, 3, 'rgba(17,17,17,0.6)');
}

/** NPC neck-to-garment join (head-local frame, drawn right after headNpc): the neck skin continues below the head's flat closure inside outlined sides, then an outlined collar ring (garment colour, rib lines for knit) overlaps the neck bottom, so no flat cut / gap / stray neckline curve ever shows */
function npcCollar(c: CanvasRenderingContext2D, O: Outfit, H: HistSpec | undefined, yaw: number) {
  const d = O.detail ?? '', pal = { ...(O.palette ?? {}), ...(H?.palette ?? {}) };
  const white = '#f3f0e6';
  const col = d === 'tailcoat' || d === 'suit' || d === 'frock' || d === 'admiral' ? white : d === 'military' || d === 'kimono' ? (pal.collar ?? white) : d === 'royal' ? '#f4f1e8' : d === 'jersey' || d === 'peacoat' ? shadeHex(O.torso ?? '#556', d === 'jersey' ? -0.12 : -0.05) : (O.torso ?? '#777');
  const g = yaw === 1 ? { cx: -16, hw: 94, dip: 9, y0: 4 } : yaw === 2 ? { cx: 0, hw: 66, dip: 5, y0: -2 } : { cx: 2, hw: 84, dip: 15, y0: 4 };
  const { cx, hw, dip, y0 } = g, L = cx - hw, R = cx + hw;
  // neck skin below the head's closure, sides outlined
  if (yaw !== 1) { const skin = new Path2D(`M${L + 2} ${y0 - 16} L${L - 2} ${y0 + 30} L${R + 2} ${y0 + 30} L${R - 2} ${y0 - 16}Z`); c.fillStyle = NPC_SK; c.fill(skin);
  stroke(c, `M${L + 2} ${y0 - 4} L${L - 2} ${y0 + 24}`, NPC_LW); stroke(c, `M${R - 2} ${y0 - 4} L${R + 2} ${y0 + 24}`, NPC_LW); }
  // collar ring: curved top edge (dips at the front), wider bottom edge flaring onto the yoke
  const t0 = y0 + 4, b0 = y0 + 30;
  const ring = new Path2D(`M${L - 2} ${t0} Q${cx} ${t0 + dip * 2} ${R + 2} ${t0} L${R + 6} ${b0} Q${cx} ${b0 + dip * 2 + 6} ${L - 6} ${b0} Z`);
  c.fillStyle = col; c.fill(ring);
  if (d === 'jersey' || d === 'peacoat' || d === 'overalls' || d === '') { c.save(); c.clip(ring); c.strokeStyle = 'rgba(17,17,17,0.35)'; c.lineWidth = 2; for (let x = L; x <= R + 10; x += 9) { c.beginPath(); c.moveTo(x, t0 - 4); c.lineTo(x + (x - cx) * 0.06, b0 + dip * 2 + 8); c.stroke(); } c.restore(); }
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = 4; c.stroke(ring);
}
/** neckerchief (+ popped collar for the peacoat): drawn after the torso outline, before the head. cx follows the head's neck offset. */
function jerseyNeck(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, view: number, sc2?: { u: Path2D; bx: number; by: number } | null) {
  const pal = O.palette ?? {}, col = pal.scarf ?? '#d9b23c', dk = shadeHex(col, -0.3), coat = O.detail === 'peacoat';
  const yb = sc2 ? sc2.by - 12 : P.shY - 38, wN = 58 * (0.5 + 0.5 * tw), cx = sc2 ? sc2.bx - (view === 1 ? 8 : 0) : shift * 0.5 + (view === 1 ? 5 : 0);
  const out = (p: Path2D, fill: string, lw = PAD * 2) => blob(c, p, fill, lw);
  if (coat && view === 2) { // back: the popped collar is ONE stand-up band around the nape (no flaps, no skin tongue)
    const w2 = wN + 6, t = yb - 34;
    out(new Path2D(`M${cx - w2} ${yb + 10} C${cx - w2 - 3} ${yb - 6} ${cx - w2 - 3} ${t + 10} ${cx - w2} ${t} Q${cx} ${t - 8} ${cx + w2} ${t} C${cx + w2 + 3} ${t + 10} ${cx + w2 + 3} ${yb - 6} ${cx + w2} ${yb + 10}Z`), pal.collar ?? shadeHex(O.torso ?? '#26324f', -0.1), 3.6);
  } else if (coat) { // popped collar flaps behind the head
    const collar = pal.collar ?? shadeHex(O.torso ?? '#26324f', -0.1);
    for (const s of [-1, 1]) { const k = view === 1 ? (s < 0 ? 1 : 0.7) : 1; const w2 = wN * k; out(new Path2D(`M${cx + s * (w2 + 8)} ${yb + 14} C${cx + s * (w2 + (sc2 ? 18 : 22))} ${yb - (sc2 ? 4 : 6)} ${cx + s * (w2 + (sc2 ? 18 : 22))} ${yb - (sc2 ? 26 : 40)} ${cx + s * (w2 + 6)} ${yb - (sc2 ? 42 : 64)} L${cx + s * w2 * (sc2 ? 0.55 : 0.5)} ${yb - (sc2 ? 38 : 58)} C${cx + s * w2 * (sc2 ? 0.58 : 0.56)} ${yb - (sc2 ? 20 : 30)} ${cx + s * w2 * 0.7} ${yb - 8} ${cx + s * w2 * 0.1} ${yb + 10}Z`), collar, 3.6); }
  }
  c.save();
  if (sc2) { c.save(); c.lineCap = 'butt'; c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 20; c.stroke(sc2.u); c.strokeStyle = col; c.lineWidth = 12.6; c.stroke(sc2.u); c.strokeStyle = dk; c.lineWidth = 1.6; c.stroke(sc2.u); c.restore(); if (view === 2) { c.restore(); return; } }
  if (view === 2) {
    out(new Path2D(`M${cx - wN} ${yb + 6} C${cx - wN} ${yb - 14} ${cx - wN * 0.5} ${yb - 24} ${cx} ${yb - 24} C${cx + wN * 0.5} ${yb - 24} ${cx + wN} ${yb - 14} ${cx + wN} ${yb + 6} C${cx + wN - 2} ${yb + 16} ${cx + 20} ${yb + 20} ${cx} ${yb + 20} C${cx - 20} ${yb + 20} ${cx - wN + 2} ${yb + 16} ${cx - wN} ${yb + 6}Z`), col);
    stroke(c, `M${cx - wN + 8} ${yb + 8} Q${cx} ${yb + 24} ${cx + wN - 8} ${yb + 8}`, 2, 'rgba(17,17,17,0.35)');
    c.restore(); return;
  }
  const kx = cx + (view === 1 ? 8 : 0), sc = view === 1 ? 0.85 : 1;
  if (!sc2) {
  // wrap around the neck
  out(new Path2D(`M${cx - wN} ${yb + 6} C${cx - wN} ${yb - 14} ${cx - wN * 0.5} ${yb - 24} ${cx} ${yb - 24} C${cx + wN * 0.5} ${yb - 24} ${cx + wN} ${yb - 14} ${cx + wN} ${yb + 6} C${cx + wN} ${yb + 22} ${cx + 22} ${yb + 34} ${cx} ${yb + 36} C${cx - 22} ${yb + 34} ${cx - wN} ${yb + 22} ${cx - wN} ${yb + 6}Z`), col);
  stroke(c, `M${cx - wN + 6} ${yb + 2} Q${cx - 24} ${yb + 24} ${cx - 6} ${yb + 32} M${cx + wN - 6} ${yb + 2} Q${cx + 24} ${yb + 24} ${cx + 6} ${yb + 32}`, 2, dk);
  }
  const KS = sc2 ? 0.8 : 1; c.translate(kx, 0); if (sc2) c.translate(0, yb + 14); c.scale(sc * KS, KS); if (sc2) c.translate(0, -(yb + 40)); // kerchief: the knot sits ON the neck wrap, not hanging below it
  const L = coat ? 0.5 : 1; // coat: tails tucked in, only short ends peek
  // two tails, soft S-fold, angled hems
  const tailL = new Path2D(`M-14 ${yb + 48} C${-26 * L} ${yb + 48 + 26 * L} ${-38 * L} ${yb + 48 + 56 * L} ${-44 * L} ${yb + 48 + 84 * L} L${-14 - 2} ${yb + 48 + 92 * L} C${-10} ${yb + 48 + 62 * L} ${-2} ${yb + 48 + 36 * L} 6 ${yb + 52}Z`);
  const tailR = new Path2D(`M2 ${yb + 50} C${16 * L} ${yb + 50 + 20 * L} ${30 * L} ${yb + 50 + 40 * L} ${36 * L} ${yb + 50 + 62 * L} L${12} ${yb + 50 + 72 * L} C${4} ${yb + 50 + 48 * L} ${-2} ${yb + 50 + 28 * L} ${-8} ${yb + 52}Z`);
  out(tailL, col, 7); out(tailR, shadeHex(col, -0.08), 7);
  c.save(); c.clip(tailL); stroke(c, `M-18 ${yb + 56} C${-22 * L} ${yb + 76} ${-18 * L} ${yb + 90 * L} ${-24 * L} ${yb + 118 * L}`, 2, dk); stroke(c, `M${-34 * L} ${yb + 44 + 62 * L} Q${-24 * L} ${yb + 44 + 70 * L} ${-12} ${yb + 44 + 68 * L}`, 1.8, dk); c.restore();
  c.save(); c.clip(tailR); stroke(c, `M2 ${yb + 56} C${8 * L} ${yb + 74} ${6 * L} ${yb + 88 * L} ${14 * L} ${yb + 104 * L}`, 2, dk); c.restore();
  // knot
  out(new Path2D(`M-20 ${yb + 40} C-24 ${yb + 24} -9 ${yb + 18} 2 ${yb + 20} C17 ${yb + 20} 26 ${yb + 33} 19 ${yb + 48} C11 ${yb + 61} -13 ${yb + 60} -20 ${yb + 40}Z`), col, 7);
  stroke(c, `M-14 ${yb + 30} Q-2 ${yb + 40} 14 ${yb + 32} M-10 ${yb + 50} Q2 ${yb + 44} 14 ${yb + 48}`, 1.8, dk);
  c.restore();
}

/** watch cap (head-local frame, origin = brow line of the hat anchor): slightly slouched knit crown, ribbed fold-up cuff curved to wrap the head */
function watchCap(c: CanvasRenderingContext2D, yaw: number, hw: number, col: string, pom?: string) {
  const W = hw - 1 + (yaw === 1 ? 6 : 0), cx = yaw === 1 ? -4 : 0, dk = shadeHex(col, -0.28), cuffCol = shadeHex(col, 0.04);
  c.save(); c.translate(cx, 0);
  // crown (slouch: bulges a little to the +x side and rolls over)
  const crown = new Path2D(`M${-W + 3} -10 C${-W - 3} -52 ${-W * 0.62} -104 -8 -108 C${W * 0.34} -110 ${W * 0.96} -98 ${W + 15} -62 C${W + 21} -44 ${W + 11} -26 ${W + 3} -10 Z`);
  blob(c, crown, col);
  c.save(); c.clip(crown);
  for (let i = -7; i <= 7; i++) { const x = (W + 2) * Math.sin(i * 0.2); stroke(c, `M${x} -8 Q${x * 0.92} -56 ${x * 0.4 - 6} -106`, 1.8, 'rgba(0,0,0,0.2)'); }
  stroke(c, `M${W - 24} -92 Q${W - 4} -64 ${W - 6} -18`, 2.6, 'rgba(0,0,0,0.3)'); // slouch fold
  c.restore();
  // cuff: curved band (top edge dips, bottom edge dips more) with ribs spaced by sin(angle) so they bunch toward the sides
  const w = W + 5, top0 = -17, topC = 1, bot0 = 11, botC = 30;
  const cuff = new Path2D(`M${-w} ${top0} Q0 ${topC} ${w} ${top0} L${w + 1} ${bot0} Q0 ${botC} ${-w - 1} ${bot0} Z`);
  blob(c, cuff, cuffCol);
  c.save(); c.clip(cuff);
  const phi = yaw === 1 ? 0.5 : 0;
  for (let th = -1.5; th <= 1.5; th += 0.17) { const a = th + phi; if (Math.abs(a) > 1.45) continue; const x = w * Math.sin(a), t = (x + w) / (2 * w); stroke(c, `M${x} ${quadAt(top0, topC, top0, t) + 1} L${x} ${quadAt(bot0, botC, bot0, t) + 2}`, 1.8, 'rgba(0,0,0,0.3)'); }
  stroke(c, `M${-w} ${top0 + 6} Q0 ${topC + 6} ${w} ${top0 + 6}`, 1.6, dk);
  c.restore();
  if (pom) { c.fillStyle = pom; c.beginPath(); c.arc(-6, -90, 13, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D('M-19 -90 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0'), 3); }
  c.restore();
}

// ------------------------------------------------------------------------------------------------ pose adapter (StumblePose -> drawScratch)
import { resolvePose } from './pose_adapter';
import type { StumblePose, StumbleSpec } from '../stumbledraw';
export function drawChar(c: CanvasRenderingContext2D, sp: StumbleSpec, p: StumblePose) {
  const spec = sp as StumbleSpec & { kind?: Kind; costumeRef?: string | { id?: string } };
  const kind: Kind = spec.kind ?? 'wojak';
  EXT_STATE.pose = p;
  const R = resolvePose(kind, p, {});
  const outfit = typeof spec.costumeRef === 'string' ? spec.costumeRef : spec.costumeRef?.id;
  const v = R.head.view === 'back' ? 2 : R.head.view === '34' ? 1 : 0;
  const bv = R.body.view === 'back' ? 2 : R.body.view === '34' ? 1 : 0;
  const head: HeadSt = { expr: R.head.expr, yaw: v as 0 | 1 | 2, tilt: 0, gazeX: R.head.gazeX, gazeY: R.head.gazeY, lid: R.head.lid, eyeScale: R.head.eyeScale, mouth: R.head.mouth, talk: R.head.talk, mouthW: R.head.mouthW, brow: R.head.browLift, browL: R.head.browL as V, browR: R.head.browR as V, sweat: R.head.sweat ?? 0, tear: R.head.tear ?? 0, blush: R.head.blush ?? 0, veins: !!R.head.veins, stubble: !!R.head.stubble, squash: R.head.squash };
  const gest = (g?: string): Gest => (g === 'rim' || g === 'grip' || g === 'point' || g === 'open' || g === 'thumb' || g === 'fist' || g === 'hip' || g === 'face' ? (g as Gest) : g === 'cover' ? 'face' : g === 'wave' ? 'open' : 'relax');
  const body: BodySt = { view: bv as 0 | 1 | 2, facing: R.body.facing, lean: R.body.lean, sway: R.body.sway, breath: R.body.breath, squash: R.squash, bob: R.bob, rot: R.rot, walk: R.body.walk, gait: R.body.gait, legSpread: R.body.legSpread, sit: R.body.sit, armL: R.body.armL as BodySt['armL'], armR: R.body.armR as BodySt['armR'], handsFront: R.handsFront, gestL: gest(R.gestL), gestR: gest(R.gestR), legL: R.body.legL, legR: R.body.legR };
  drawScratch(c, kind, outfit, head, body, { hatLift: p.hatLift ?? 0, hatRot: p.hatRot ?? 0, tilt: R.head.tilt, headOff: R.headOff, dx: R.dx, dy: R.dy, mirror: R.mirror, figScale: (spec as { figScale?: number }).figScale, historicalRef: (spec as { historical?: unknown }).historical, onlyArms: !!(p as { onlyArms?: boolean }).onlyArms });
}
export const drawWojak = drawChar;
