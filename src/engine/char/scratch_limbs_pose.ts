// White Wojak + Gray NPC drawn FROM SCRATCH in Canvas 2D: no traced/pasted parts. The reference sheets (./references/characters) are a visual guide only.
// One unified silhouette per limb (round-stamped capsule: ink ring + fill, so joints can never gap), solid #111 outlines, garments are the limb/torso fill itself
// (sleeves = the arm, trousers = the leg, stripes are clipped inside the shape), heads/hats/hands are hand-authored Bezier art.
// Canvas contract (same as the old drawers): 1024 px canvas, ctx origin = feet centre at (512, 1000), 900-unit figure, y negative = up.
import type { Kind, Vec } from './char_types';

const INK = '#111';
const PAD = 4.4; // outline thickness (units)
type V = [number, number];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// ------------------------------------------------------------------------------------------------ proportions (measured from the sheets, 900-unit figure)
interface Prof { shY: number; shX: number; hipY: number; hipX: number; kneeY: number; ankleY: number; l1: number; l2: number; neckY: number; headS: number; headW: number; skin: string; skinSh: string; armR: [number, number, number]; legR: number[]; chest: number; belly: number }
const PROF: Record<Kind, Prof> = {
  wojak: { shY: -598, shX: 136, hipY: -440, hipX: 50, kneeY: -250, ankleY: -48, l1: 146, l2: 130, neckY: -642, headS: 1, headW: 96, skin: '#ffffff', skinSh: '#ececec', armR: [26, 22, 18.5], legR: [44, 39, 33, 30.5, 32.5, 29, 24, 20.5], chest: 128, belly: 128 },
  npc: { shY: -586, shX: 128, hipY: -410, hipX: 52, kneeY: -232, ankleY: -46, l1: 136, l2: 118, neckY: -622, headS: 1.04, headW: 104, skin: '#a8a8a8', skinSh: '#8e8e8e', armR: [28, 24, 20], legR: [46, 41, 35, 32, 34, 30.5, 25, 21.5], chest: 126, belly: 132 },
};

// ------------------------------------------------------------------------------------------------ outfits (data)
interface Outfit {
  torso?: string; stripe?: string; sleeve?: string; sleeveStripe?: string; bands?: { t: number; w: number; color: string }[]; trousers?: string; shoe?: string; hemY?: number; hem?: 'jacket' | 'shirt' | 'tails';
  hat?: 'captain' | 'watch' | 'top' | 'flat'; hatColors?: Record<string, string>;
  detail?: 'captain' | 'jersey' | 'tailcoat' | 'overalls'; palette?: Record<string, string>;
}
export const OUTFITS: Record<string, Outfit> = {
  bare: {},
  captain: { torso: '#1e2c63', sleeve: '#1e2c63', bands: [{ t: 0.62, w: 7, color: '#d9b23c' }, { t: 0.75, w: 7, color: '#d9b23c' }, { t: 0.88, w: 7, color: '#d9b23c' }], trousers: '#1b2756', shoe: '#16161b', hem: 'jacket', hemY: -372, hat: 'captain', detail: 'captain' },
  lookout: { torso: '#7a8a58', stripe: '#e8e2cc', sleeve: '#7a8a58', sleeveStripe: '#e8e2cc', trousers: '#232a45', shoe: '#2a1d14', hem: 'shirt', hat: 'watch', hatColors: { wool: '#3d5a3e' }, detail: 'jersey', palette: { scarf: '#d9b23c' } },
  sailor: { torso: '#1f2f64', stripe: '#f2efe6', sleeve: '#1f2f64', sleeveStripe: '#f2efe6', trousers: '#232a45', shoe: '#2a1d14', hem: 'shirt', hat: 'watch', hatColors: { wool: '#27355e' }, detail: 'jersey', palette: { scarf: '#c8321f' } },
  owner: { torso: '#1a1a20', sleeve: '#1a1a20', trousers: '#6d6f78', shoe: '#14141a', hem: 'tails', hemY: -330, hat: 'top', detail: 'tailcoat' },
  stoker: { torso: '#b9b3a6', sleeve: '#b9b3a6', trousers: '#3f5f8f', shoe: '#1a1410', hem: 'shirt', hat: 'flat', hatColors: { cap: '#6b5d4e' }, detail: 'overalls' },
};
const outfitOf = (id?: string): Outfit => OUTFITS[id ?? 'bare'] ?? OUTFITS.bare;

// ------------------------------------------------------------------------------------------------ primitives
/** dense samples along a Catmull-Rom-ish polyline */
function samples(pts: V[], n = 26): V[] {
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
/** a limb as ONE shape: ink circles then fill circles along the spine (radius tapers) => seamless joints, uniform outline.
 *  Options let several limbs be WELDED (ink of all parts first, fills after) so no outline crosses a shared joint:
 *  from/to = sample range, ink/fill = draw only that layer. Returns the fill silhouette. */
function limb(c: CanvasRenderingContext2D, pts: V[], radii: RFn, fill: string, o: { colorAt?: (t: number) => string; pad?: number; ink?: string; clipPath?: boolean; from?: number; to?: number; layers?: 'both' | 'ink' | 'fill' | 'none'; n?: number; rScale?: number } = {}): Path2D {
  const sp = samples(pts, o.n ?? 34), pad = o.pad ?? PAD, rf = rOf(radii), k = o.rScale ?? 1, N = sp.length - 1;
  const rAt = (t: number) => rf(t) * k;
  const i0 = Math.max(0, Math.round((o.from ?? 0) * N)), i1 = Math.min(N, Math.round((o.to ?? 1) * N)), L = o.layers ?? 'both';
  const shape = new Path2D();
  for (let i = i0; i <= i1; i++) { const p = sp[i], r = rAt(i / N); shape.moveTo(p[0] + r, p[1]); shape.arc(p[0], p[1], r, 0, Math.PI * 2); }
  if (L === 'both' || L === 'ink') { c.fillStyle = o.ink ?? INK; for (let i = i0; i <= i1; i++) { const p = sp[i], r = rAt(i / N) + pad; c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fill(); } }
  if (L === 'both' || L === 'fill') for (let i = i0; i <= i1; i++) { const p = sp[i], t = i / N, r = rAt(t); c.fillStyle = o.colorAt ? o.colorAt(t) : fill; c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fill(); }
  return shape;
}
/** garment bands/stripes: true perpendicular bands (not circle stamps), clipped to the limb silhouette. a/b = arc-length from the limb start */
function bandsOn(c: CanvasRenderingContext2D, shape: Path2D, pts: V[], bands: { a: number; b: number; color: string }[]) {
  const sp = samples(pts, 80), cum = [0]; for (let i = 1; i < sp.length; i++) cum.push(cum[i - 1] + Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]));
  const at = (l: number): { p: V; n: V } => { let i = 1; while (i < cum.length - 1 && cum[i] < l) i++; const k = clamp((l - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), 0, 1), p: V = [lerp(sp[i - 1][0], sp[i][0], k), lerp(sp[i - 1][1], sp[i][1], k)], tx = sp[i][0] - sp[i - 1][0], ty = sp[i][1] - sp[i - 1][1], tl = Math.hypot(tx, ty) || 1; return { p, n: [-ty / tl, tx / tl] }; };
  c.save(); c.clip(shape);
  for (const bd of bands) { const A = at(bd.a), B = at(bd.b); c.beginPath(); c.moveTo(A.p[0] + A.n[0] * 34, A.p[1] + A.n[1] * 34); c.lineTo(B.p[0] + B.n[0] * 34, B.p[1] + B.n[1] * 34); c.lineTo(B.p[0] - B.n[0] * 34, B.p[1] - B.n[1] * 34); c.lineTo(A.p[0] - A.n[0] * 34, A.p[1] - A.n[1] * 34); c.closePath(); c.fillStyle = bd.color; c.fill(); }
  c.restore();
}
function blob(c: CanvasRenderingContext2D, path: Path2D, fill: string, lw = PAD * 2) {
  c.fillStyle = fill; c.fill(path); c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke(path);
}
const ptsPath = (pts: V[], close = true) => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (close) p.closePath(); return p; };
function stroke(c: CanvasRenderingContext2D, d: Path2D | string, lw = 3, col = INK, cap: CanvasLineCap = 'round') { c.lineWidth = lw; c.strokeStyle = col; c.lineCap = cap; c.lineJoin = 'round'; c.stroke(typeof d === 'string' ? new Path2D(d) : d); }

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
type Gest = 'relax' | 'rim' | 'grip' | 'point' | 'thumb' | 'open';
function hand(c: CanvasRenderingContext2D, at: V, ang: number, side: number, g: Gest, skin: string, big = 1) {
  c.save(); c.translate(at[0], at[1]); c.rotate(-ang); c.scale(side < 0 ? -1 : 1, 1); c.scale(big, big);
  // local: wrist at 0,0, fingers toward +y, thumb toward -x (inner side of the left hand after the flip)
  const fist = g === 'rim' || g === 'grip';
  if (fist) {
    limb(c, [[-6, 6], [4, 34]], [22, 22], skin); // palm/fist block
    for (let i = 0; i < 3; i++) limb(c, [[-12 + i * 12, 30], [-12 + i * 12, 44]], [8, 7.5], skin);
    limb(c, [[-24, 14], [-22, 34], [-6, 42]], [8.5, 8, 7.5], skin); // thumb wraps
    stroke(c, 'M-10 36 L-10 44 M2 36 L2 44', 2.2);
  } else {
    limb(c, [[0, 2], [0, 34]], [20, 19], skin); // palm
    const fingers: [number, number, number][] = g === 'point' ? [[-10, 62, 9], [0, 40, 8], [9, 38, 8], [17, 34, 7]] : [[-9, 58, 8], [1, 63, 8.2], [11, 59, 8], [19, 50, 7]];
    fingers.forEach(([x, len, r]) => limb(c, [[x, 26], [x * 1.05, len * 0.65], [x * 1.1, len]], [r, r, r * 0.9], skin));
    limb(c, [[-14, 14], [-27, 32], [-29, 48]], [9, 8, 7], skin); // thumb
    stroke(c, 'M-8 34 L-8 48 M2 36 L2 50 M12 34 L12 46', 2);
  }
  c.restore();
}

// ------------------------------------------------------------------------------------------------ head
export interface HeadSt { expr: string; yaw: 0 | 1 | 2; tilt: number; gazeX: number; gazeY: number; lid: number; eyeScale: number; mouth: string; talk: number; mouthW: number; brow: number; browL: V; browR: V; sweat: number; tear: number; blush: number; veins: boolean; stubble: boolean; squash: number }

function eye(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, st: HeadSt, kind: Kind, side: number, far = false) {
  const lid = clamp(st.lid, 0, 1), sc = st.eyeScale;
  if (kind === 'npc') { c.fillStyle = INK; c.beginPath(); c.ellipse(x, y, 10.5 * sc * (far ? 0.9 : 1), 10.5 * sc * (1 - lid * 0.9), 0, 0, Math.PI * 2); c.fill(); return; }
  const wide = ['shock', 'terror'].includes(st.expr), half = ['cold', 'deadpan', 'smug', 'smirk', 'tired', 'disgust'].includes(st.expr) ? 0.52 : ['angry'].includes(st.expr) ? 0.62 : 1;
  const hh = h * (wide ? 1.55 : half) * (1 - lid * 0.92) * sc, ww = w * (wide ? 0.82 : 1) * sc;
  c.save(); c.translate(x, y);
  if (st.expr === 'wink' && side > 0) { stroke(c, `M${-ww} 2 Q0 ${-9} ${ww} 2`, 4.6); c.restore(); return; }
  if (['closed', 'sleep', 'blink'].includes(st.expr) || lid > 0.96) { stroke(c, `M${-ww} -2 Q0 ${6} ${ww} -2`, 4.6); c.restore(); return; }
  const eyeP = new Path2D(); eyeP.moveTo(-ww, 2); eyeP.quadraticCurveTo(-ww * 0.2, -hh * 1.5, ww, -1 - hh * 0.1); eyeP.quadraticCurveTo(ww * 0.1, hh * 1.1, -ww, 2); eyeP.closePath();
  c.fillStyle = '#fff'; c.fill(eyeP);
  c.save(); c.clip(eyeP);
  const gx = clamp(st.gazeX, -1, 1) * ww * 0.55, gy = clamp(st.gazeY, -1, 1) * hh * 0.5, ir = wide ? 6.5 : 9.5 * Math.min(1, 0.7 + hh / 16);
  c.fillStyle = INK; c.beginPath(); c.arc(gx + (far ? ww * 0.15 : 0), gy - 1, ir, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(gx + 3 - 0, gy - 5, 2.2, 0, Math.PI * 2); c.fill();
  c.restore();
  stroke(c, eyeP, 3.2); // outline
  stroke(c, `M${-ww - 3} 1 Q${-ww * 0.1} ${-hh * 1.9} ${ww + 4} -2`, 5.4); // heavy upper lid
  c.restore();
}
function brow(c: CanvasRenderingContext2D, x: number, y: number, w: number, tilt: number, lw: number, kind: Kind) {
  c.save(); c.translate(x, y); c.rotate(tilt);
  stroke(c, kind === 'npc' ? `M${-w} 2 L${w} -2` : `M${-w} 3 Q0 ${-7} ${w} 0`, lw);
  c.restore();
}
function mouth(c: CanvasRenderingContext2D, x: number, y: number, st: HeadSt, kind: Kind, skew = 0) {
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
    case 'o': { const p = new Path2D(); p.ellipse(0, 3, 12 * st.mouthW, 16, 0, 0, Math.PI * 2); c.fillStyle = '#3b0d12'; c.fill(p); stroke(c, p, kind === 'npc' ? 6 : 3.6); if (kind === 'wojak') { c.fillStyle = '#c4545e'; c.beginPath(); c.ellipse(0, 11, 8, 5, 0, 0, Math.PI * 2); c.fill(); } break; }
    case 'scream': open(w * 1.15, 24, true, true); break;
    case 'laugh': open(w * 1.05, 16, true, true); break;
    case 'gritted': { const p = new Path2D(); p.roundRect(-w * 1.05, -9, w * 2.1, 22, 7); c.fillStyle = '#fff'; c.fill(p); stroke(c, p, 3.4); stroke(c, `M${-w * 1.05} 2 H${w * 1.05}`, 2); for (let i = -2; i <= 2; i++) stroke(c, `M${i * w * 0.42} -9 V13`, 2); break; }
    case 'wobble': stroke(c, `M${-w} 4 Q${-w * 0.5} -6 0 4 T${w} 4`, lw); break;
    case 'tongue': stroke(c, `M${-w} 0 Q0 10 ${w} 0`, lw); c.fillStyle = '#c4545e'; c.beginPath(); c.ellipse(4, 10, 10, 9, 0, 0, Math.PI); c.fill(); stroke(c, `M-6 10 Q4 22 14 10`, 2.4); break;
    case 'smile': stroke(c, `M${-w} -4 Q0 ${14} ${w} -4`, lw); break;
    case 'grin': open(w * 1.1, 11, true, false); break;
    case 'frown': stroke(c, `M${-w} 8 Q0 -8 ${w} 8`, lw); break;
    case 'smirk': stroke(c, `M${-w * 0.9} 5 Q${-w * 0.1} 9 ${w * 0.5} 3 Q${w * 0.9} 0 ${w} -8`, lw); if (kind === 'wojak') stroke(c, `M${w * 1.04} -6 Q${w * 1.14} -1 ${w * 1.02} 3`, 2.2); break;
    default: stroke(c, `M${-w} ${2 + skew} Q0 ${5 + skew} ${w} ${2 + skew}`, lw);
  }
  c.restore();
}
const exprBrows = (st: HeadSt): { l: [number, number]; r: [number, number] } => {
  switch (st.expr) {
    case 'angry': return { l: [-3, 0.42], r: [-3, -0.42] };
    case 'shock': case 'terror': return { l: [14, -0.1], r: [14, 0.1] };
    case 'worried': return { l: [6, -0.32], r: [6, 0.32] };
    case 'sad': return { l: [4, -0.4], r: [4, 0.4] };
    case 'smug': case 'smirk': return { l: [3, 0.05], r: [10, -0.12] };
    case 'cold': case 'deadpan': return { l: [0, 0.08], r: [0, -0.08] };
    default: return { l: [0, 0], r: [0, 0] };
  }
};
const exprMouth = (st: HeadSt) => (st.mouth !== 'none' ? st.mouth : ({ angry: 'gritted', shock: 'o', terror: 'scream', worried: 'wobble', sad: 'frown', smug: 'smirk', smirk: 'smirk', happy: 'smile', laugh: 'laugh', cold: 'flat', deadpan: 'flat' } as Record<string, string>)[st.expr] ?? 'flat');

function headWojak(c: CanvasRenderingContext2D, st: HeadSt) {
  const yaw = st.yaw; // 0 front, 1 three-quarter (facing +x), 2 back
  const S = clamp(1 - st.squash * 0.12, 0.8, 1.2);
  c.save(); c.scale(1 + st.squash * 0.1, S);
  const skin = '#fff';
  const m: St2 = { ...st, mouth: exprMouth(st) };
  if (yaw === 2) {
    const p = new Path2D('M0 -258 C62 -258 98 -214 98 -160 C98 -106 84 -68 62 -36 C50 -16 30 0 0 0 C-30 0 -52 -16 -64 -36 C-86 -70 -98 -108 -98 -160 C-98 -216 -60 -258 0 -258Z');
    blob(c, p, skin); stroke(c, 'M-14 -20 Q0 -14 14 -20', 2.2); c.restore(); return;
  }
  if (yaw === 0) {
    const p = new Path2D('M0 -258 C62 -259 99 -216 98 -160 C97 -110 85 -70 63 -36 C50 -14 30 0 0 0 C-30 0 -53 -14 -65 -37 C-87 -72 -98 -113 -98 -165 C-98 -220 -60 -258 0 -258Z');
    blob(c, p, skin);
    // brow wrinkles (sketchy, thin)
    stroke(c, 'M-50 -212 Q-8 -224 46 -213', 2.1); stroke(c, 'M-56 -196 Q-6 -208 52 -195', 2.4); stroke(c, 'M-46 -181 Q0 -190 42 -180', 1.8);
    const br = exprBrows(st);
    eyeBags(c, -45, -132, 1); eyeBags(c, 47, -132, -1);
    eye(c, -45, -136, 20, 8.5, st, 'wojak', -1); eye(c, 47, -136, 20, 8.5, st, 'wojak', 1);
    brow(c, -45, -163 - br.l[0] - st.brow - st.browL[0], 28, br.l[1] + st.browL[1], 4.4, 'wojak'); brow(c, 47, -163 - br.r[0] - st.brow - st.browR[0], 28, br.r[1] + st.browR[1], 4.4, 'wojak');
    nose(c, 0, 1);
    mouth(c, 0, -40, m, 'wojak');
    if (st.expr === 'angry') { stroke(c, 'M-70 -196 l-8 -10 M-76 -190 l-10 4 M72 -196 l8 -10', 2.2, '#9a4a4a'); }
    extras(c, st, 0);
    c.restore(); return;
  }
  // three-quarter, facing +x
  const p = new Path2D('M-8 -259 C56 -262 101 -226 104 -166 C106 -142 111 -122 116 -106 C126 -98 124 -84 106 -78 C102 -60 96 -42 78 -23 C60 -7 30 0 4 0 C-46 0 -82 -30 -98 -80 C-113 -130 -109 -216 -62 -250 C-46 -257 -28 -259 -8 -259Z');
  blob(c, p, skin);
  stroke(c, 'M-40 -214 Q10 -228 74 -212', 2.1); stroke(c, 'M-46 -198 Q10 -212 80 -196', 2.4); stroke(c, 'M-34 -183 Q14 -194 70 -180', 1.8);
  const br = exprBrows(st);
  eyeBags(c, -12, -130, 1); eyeBags(c, 66, -132, -1);
  eye(c, -12, -136, 20, 8.5, st, 'wojak', -1); eye(c, 66, -136, 16, 8, st, 'wojak', 1, true);
  brow(c, -12, -163 - br.l[0] - st.brow - st.browL[0], 28, br.l[1] + st.browL[1], 4.4, 'wojak'); brow(c, 66, -163 - br.r[0] - st.brow - st.browR[0], 24, br.r[1] + st.browR[1], 4.4, 'wojak');
  stroke(c, 'M92 -150 Q104 -122 114 -104 Q124 -92 106 -84 M96 -96 Q88 -86 96 -80', 3.4); // nose profile + nostril
  stroke(c, 'M52 -70 Q60 -48 56 -34', 1.8);
  mouth(c, 44, -36, m, 'wojak', 0);
  stroke(c, 'M-95 -78 Q-72 -38 -34 -16', 1.8); // jaw/neck crease
  extras(c, st, 1);
  c.restore();
}
type St2 = HeadSt;
function eyeBags(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  stroke(c, `M${x - 22 * s} ${y + 17} Q${x} ${y + 25} ${x + 24 * s} ${y + 16}`, 2.4); stroke(c, `M${x - 16 * s} ${y + 24} Q${x + 2 * s} ${y + 31} ${x + 18 * s} ${y + 24}`, 1.7);
  stroke(c, `M${x - 28 * s} ${y + 2} l-7 ${s * 0 + 3}`, 1.6);
}
function nose(c: CanvasRenderingContext2D, x: number, s: number) {
  stroke(c, `M${x - 8} -128 Q${x - 13} -100 ${x - 19} -80 Q${x - 22} -68 ${x - 8} -68 Q${x} -62 ${x + 9} -69`, 3.4);
  stroke(c, `M${x + 8} -128 Q${x + 12} -100 ${x + 19} -80 Q${x + 24} -70 ${x + 11} -68`, 3.4);
  c.fillStyle = INK; c.beginPath(); c.arc(x - 8, -70, 2.4, 0, Math.PI * 2); c.arc(x + 10, -70, 2.4, 0, Math.PI * 2); c.fill();
}
function extras(c: CanvasRenderingContext2D, st: HeadSt, yaw: number) {
  if (st.stubble) { c.fillStyle = INK; for (let i = 0; i < 34; i++) { const a = i * 2.399, r = 0.5 + ((i * 53) % 10) / 14; c.beginPath(); c.arc((yaw ? 30 : 0) + Math.cos(a) * 52 * r, -22 + Math.sin(a) * 12 * r - 4, 1.8, 0, Math.PI * 2); c.fill(); } }
  if (st.sweat > 0.01) { c.fillStyle = '#8fc6f0'; for (const [x, y] of [[-96, -190], [92, -200], [-70, -240], [60, -246]]) { c.beginPath(); c.moveTo(x, y - 14); c.quadraticCurveTo(x + 9, y + 2, x, y + 8); c.quadraticCurveTo(x - 9, y + 2, x, y - 14); c.fill(); stroke(c, `M${x} ${y - 14} Q${x + 9} ${y + 2} ${x} ${y + 8} Q${x - 9} ${y + 2} ${x} ${y - 14}`, 1.6, '#3f7fb0'); } }
  if (st.blush > 0.02) { c.fillStyle = `rgba(230,120,120,${st.blush * 0.35})`; c.beginPath(); c.ellipse(yaw ? 30 : -60, -88, 22, 12, 0, 0, Math.PI * 2); c.fill(); }
  if (st.tear > 0.02) { c.fillStyle = '#8fc6f0'; c.beginPath(); c.ellipse(yaw ? 6 : -50, -105 + st.tear * 30, 5, 9, 0, 0, Math.PI * 2); c.fill(); }
}

function headNpc(c: CanvasRenderingContext2D, st: HeadSt) {
  const yaw = st.yaw, sk = '#a8a8a8';
  const m: HeadSt = { ...st, mouth: exprMouth(st) };
  c.save(); c.scale(1 + st.squash * 0.1, clamp(1 - st.squash * 0.12, 0.8, 1.2));
  if (yaw === 2) { blob(c, new Path2D('M0 -268 C68 -268 106 -222 106 -164 C106 -110 90 -70 66 -38 C52 -16 30 0 0 0 C-30 0 -52 -16 -66 -38 C-90 -70 -106 -110 -106 -164 C-106 -222 -68 -268 0 -268Z'), sk); c.restore(); return; }
  const br = exprBrows(st);
  if (yaw === 0) {
    blob(c, new Path2D('M0 -268 C68 -269 108 -222 107 -164 C106 -112 92 -72 66 -38 C52 -15 30 0 0 0 C-30 0 -53 -15 -67 -39 C-93 -73 -107 -114 -107 -166 C-107 -222 -68 -268 0 -268Z'), sk);
    if (st.expr === 'shock' || st.expr === 'worried') { stroke(c, 'M-55 -222 Q-10 -234 42 -224', 2.2, '#555'); stroke(c, 'M-58 -208 Q-6 -220 48 -209', 2.2, '#555'); }
    eye(c, -42, -150, 10, 10, st, 'npc', -1); eye(c, 42, -150, 10, 10, st, 'npc', 1);
    if (['angry', 'worried', 'sad', 'shock', 'smug', 'smirk'].includes(st.expr)) { brow(c, -42, -176 - br.l[0] - st.brow, 30, br.l[1], 6, 'npc'); brow(c, 42, -176 - br.r[0] - st.brow, 30, br.r[1], 6, 'npc'); }
    stroke(c, 'M2 -140 L8 -92 L34 -96', 8.5, INK, 'butt'); // the L nose
    mouth(c, 2, -52, m, 'npc');
    extras(c, st, 0);
  } else {
    blob(c, new Path2D('M-8 -269 C58 -272 105 -232 108 -170 C110 -146 114 -128 118 -112 C128 -104 126 -90 108 -84 C104 -62 98 -44 80 -24 C60 -7 30 0 4 0 C-48 0 -86 -32 -102 -84 C-118 -134 -112 -222 -64 -258 C-46 -266 -28 -269 -8 -269Z'), sk);
    if (st.expr === 'shock' || st.expr === 'worried') { stroke(c, 'M-34 -222 Q14 -234 72 -222', 2.2, '#555'); stroke(c, 'M-40 -208 Q14 -220 78 -208', 2.2, '#555'); }
    eye(c, -6, -152, 10, 10, st, 'npc', -1); eye(c, 66, -152, 9, 9, st, 'npc', 1, true);
    if (['angry', 'worried', 'sad', 'shock', 'smug', 'smirk'].includes(st.expr)) { brow(c, -6, -178 - br.l[0] - st.brow, 28, br.l[1], 6, 'npc'); brow(c, 66, -178 - br.r[0] - st.brow, 24, br.r[1], 6, 'npc'); }
    stroke(c, 'M52 -146 L60 -98 L90 -102', 8.5, INK, 'butt');
    mouth(c, 48, -50, m, 'npc');
    extras(c, st, 1);
  }
  c.restore();
}

// ------------------------------------------------------------------------------------------------ hats (head-local frame: origin = chin centre, top of head y = -258)
function drawHat(c: CanvasRenderingContext2D, o: Outfit, st: HeadSt, kind: Kind, lift: number, rot: number) {
  if (!o.hat) return;
  const yaw = st.yaw, top = kind === 'npc' ? -268 : -258, sh = yaw === 1 ? 6 : 0, hw = kind === 'npc' ? 104 : 96;
  c.save(); c.translate(sh, top + 62 - lift); c.rotate(rot);
  const pal = o.hatColors ?? {};
  if (o.hat === 'captain') {
    const w = hw + 4, bandH = 30;
    // crown: a slightly flared dome in front of the band
    blob(c, new Path2D(`M${-w + 6} 4 C${-w - 14} -26 ${-w + 2} -62 ${-w + 34} -78 C${-w * 0.4} -92 ${w * 0.4} -92 ${w - 34} -78 C${w - 2} -62 ${w + 14} -26 ${w - 6} 4 Z`), '#f5f3ec');
    blob(c, new Path2D(`M${-w + 4} -20 H${w - 4} V${bandH - 20} H${-w + 4} Z`), '#17214d');
    stroke(c, `M${-w + 6} ${bandH - 24} H${w - 6}`, 3.6, '#d9b23c');
    // visor: dark, curved, wraps under the band (points toward the facing side in 3/4)
    const vis = yaw === 1 ? `M${-w * 0.7} ${bandH - 22} Q${w * 0.2} ${bandH - 8} ${w + 40} ${bandH + 4} Q${w + 22} ${bandH + 20} ${w * 0.3} ${bandH + 20} Q${-w * 0.3} ${bandH + 20} ${-w * 0.7} ${bandH - 8} Z` : `M${-w + 8} ${bandH - 22} Q0 ${bandH - 14} ${w - 8} ${bandH - 22} Q${w - 4} ${bandH + 16} 0 ${bandH + 20} Q${-w + 4} ${bandH + 16} ${-w + 8} ${bandH - 22} Z`;
    blob(c, new Path2D(vis), '#16161b');
    c.fillStyle = '#d9b23c'; c.beginPath(); c.ellipse(yaw === 1 ? 30 : 0, -4, 15, 13, 0, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${(yaw === 1 ? 30 : 0) - 15} -4 a15 13 0 1 0 30 0 a15 13 0 1 0 -30 0`), 2.6);
  } else if (o.hat === 'watch') {
    const w = hw - 2, col = pal.wool ?? '#3d5a3e';
    blob(c, new Path2D(`M${-w} 10 C${-w - 6} -34 ${-w * 0.6} -84 0 -90 C${w * 0.6} -84 ${w + 6} -34 ${w} 10 Z`), col);
    blob(c, new Path2D(`M${-w - 3} -14 H${w + 3} V${22} H${-w - 3} Z`), col);
    for (let x = -w + 12; x < w; x += 16) stroke(c, `M${x} -12 V20`, 2, 'rgba(0,0,0,0.35)');
    c.fillStyle = col; c.beginPath(); c.arc(0, -92, 12, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D('M-12 -92 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0'), 3);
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

// ------------------------------------------------------------------------------------------------ body + outfit details
export interface BodySt {
  view: 0 | 1 | 2; facing: 1 | -1; lean: number; sway: number; breath: number; squash: number; bob: number; rot: number; walk?: number; gait: number; legSpread: number; sit: number;
  armL: { hand?: Vec; fk?: Vec; stretch: number; elbow: number }; armR: { hand?: Vec; fk?: Vec; stretch: number; elbow: number }; handsFront: boolean;
  gestL: Gest; gestR: Gest; legL: Vec; legR: Vec;
}

function torsoPath(P: Prof, o: Outfit, tw: number, shift: number, breath: number): { path: Path2D; hemY: number } {
  const hem = o.hem === 'jacket' ? (o.hemY ?? -372) : o.hem === 'tails' ? (o.hemY ?? -330) : P.hipY + 18;
  const ch = P.chest * tw, bl = P.belly * tw, sx = (P.shX + 14) * tw, nk = 50 * (tw * 0.5 + 0.5);
  const sy = P.shY - 8, wy = P.hipY - 52, br = breath * 4;
  const hw = (o.hem === 'jacket' ? 118 : o.hem === 'tails' ? 112 : 108) * tw;
  const p = new Path2D();
  p.moveTo(-nk + shift, sy - 28);
  p.bezierCurveTo(-sx * 0.6 + shift, sy - 24, -sx + shift, sy - 18, -sx + shift, sy + 22);       // shoulder slope + cap
  p.bezierCurveTo(-ch - 4 + shift, sy + 60, -ch + shift, wy - 40, -bl + shift, wy + 2 - br);        // chest to belly
  p.bezierCurveTo(-bl - 6 + shift, wy + 28, -hw + shift, hem - 40, -hw + shift, hem);
  p.quadraticCurveTo(shift, hem + 16, hw + shift, hem);
  p.bezierCurveTo(hw + shift, hem - 40, bl + 6 + shift, wy + 28, bl + shift, wy + 2 - br);
  p.bezierCurveTo(ch + shift, wy - 40, ch + 4 + shift, sy + 60, sx + shift, sy + 22);
  p.bezierCurveTo(sx + shift, sy - 18, sx * 0.6 + shift, sy - 24, nk + shift, sy - 28);
  p.closePath();
  return { path: p, hemY: hem };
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
    const parts: { pts: V[]; rad: number[] }[] = [];
    if (mode === 'q') {
      parts.push({ pts: [[0, 0], [-2, 24]], rad: [r, 17.5] }, { pts: [[-4, 30], [24, 34], [54, 36], [78, 38]], rad: [18, 15, 13.5, 10.5] });
      parts.push({ pts: [[88, 41], [88, 41]], rad: [7.5, 7.5] }, { pts: [[98, 44], [98, 44]], rad: [6.2, 6.2] }, { pts: [[106, 45.5], [106, 45.5]], rad: [5, 5] });
    } else if (mode === 'f') {
      parts.push({ pts: [[0, 0], [0, 22]], rad: [r, 26] });
      const toes: [number, number, number][] = [[17, 37, 11], [4, 40, 8.8], [-7, 41, 7.6], [-16, 41, 6.8], [-24, 40, 6.2]];
      toes.forEach(([x, y, rr]) => parts.push({ pts: [[x * s * -1, y], [x * s * -1, y]], rad: [rr, rr] }));
    } else parts.push({ pts: [[0, 0], [0, 26]], rad: [r, 22] });
    if (layer !== 'over') for (const p of parts) limb(c, p.pts, p.rad, skin, { layers: layer === 'weld-ink' ? 'ink' : 'fill', n: 18 });
    if (layer === 'over') {
      if (mode === 'q') stroke(c, 'M85 38 q1 4 0 7 M95 40 q1 3 0 6', 2.4);
      if (mode === 'f') { const ts: [number, number][] = [[14, 3], [3, -6], [-6, -14], [-14, -21]]; void ts; for (const x of [11, -1.5, -12, -20]) stroke(c, `M${x * -s} 36 l0 8`, 2.4); }
      if (mode === 'b') stroke(c, 'M-12 40 Q0 46 12 40', 2.2);
    }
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
    for (let i = 0; i < 3; i++) stroke(c, `M${31 + i * 11} ${-3 + i * 5} l7 -8`, 2.4, lace);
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

interface LowerIn { P: Prof; O: Outfit; kind: Kind; view: number; shift: number; sit: number; legSpread: number; walk?: number; gait: number; legL: Vec; legR: Vec; facing: number }
/** legs + feet + pelvis/shorts as one welded lower body. Everything a pure function of the pose. */
function drawLower(c: CanvasRenderingContext2D, I: LowerIn) {
  const { P, O, view, shift, sit } = I, skin = P.skin, bare = !O.trousers, cloth = bare ? '#d9d9d9' : O.trousers!;
  const l1 = P.kneeY - (P.hipY + 6) + 4, l2 = P.ankleY - P.kneeY + 6;
  const walking = I.walk !== undefined, g = I.gait;
  const fy = 0.22 + 0.3 * sit;
  const proj = (p: V3): V => view === 1 ? [p[0] + p[2] * 0.92, p[1] + p[2] * 0.12] : view === 2 ? [p[0], p[1] - p[2] * fy] : [p[0], p[1] + p[2] * fy];
  const zs = (z: number) => 1 + (view === 1 ? 0 : (view === 2 ? -1 : 1)) * z * 0.0016;
  const legs = [-1, 1].map((s) => {
    const ext = s < 0 ? I.legL : I.legR;
    const hx = s * P.hipX * (view === 1 ? 0.7 : 1) + shift;
    const hip: V3 = [hx, P.hipY + 6, 0];
    let ax = hx * 1.1, ay = P.ankleY, az = 0, pitch = 0;
    if (walking) {
      const u = (((I.walk as number) + (s < 0 ? 0 : 0.5)) % 1 + 1) % 1, S = (view === 1 ? 82 : 70) * g;
      if (u < 0.55) { const k = u / 0.55; az = lerp(S, -S, k); ay = P.ankleY - 34 * g * smooth01((k - 0.62) / 0.38); pitch = k < 0.25 ? lerp(-0.3, 0, k / 0.25) : lerp(0, 0.55, smooth01((k - 0.6) / 0.4)); }
      else { const k = (u - 0.55) / 0.45, e = smooth01(k); az = lerp(-S, S, e); ay = P.ankleY - 34 * g - 62 * g * Math.sin(Math.PI * k); pitch = lerp(0.55, -0.3, smooth01(k * 1.15)); }
    }
    const sp = I.legSpread ?? 0; ax += s * sp * 190; ay -= sp * 70; az += s * sp * 26 * (view === 1 ? 1 : 1); pitch += sp * 0.2;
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
    // shin direction in (y,z): foot follows the shin
    const dy = r.ank[1] - r.knee[1], dz = r.ank[2] - r.knee[2], theta = Math.atan2(dz, dy);
    return { s, hip, knee: r.knee, ank: r.ank, theta, pitch, scr: [proj(hip), proj(r.knee), proj(r.ank)] as V[], zk: r.knee[2], za: r.ank[2] };
  });
  // radius profile (bone-relative knots) with a touch of perspective
  const prof = P.legR, cuff = bare ? 0 : 2.5;
  const rf = (zc: number) => (t: number) => (rOf(prof)(t) + cuff * (0.25 + t * 0.75)) * zs(zc);
  const ordered = view === 1 ? [legs[1], legs[0]] : legs; // far leg first in 3/4 (near = left)
  const hemT = bare ? 0.35 : 0;
  // pelvis (shorts / trousers) as one shape
  const hx = P.hipX * (view === 1 ? 0.62 : 1), pel = new Path2D();
  pel.moveTo(-hx - 44 + shift, P.hipY - 46); pel.lineTo(hx + 44 + shift, P.hipY - 46); pel.quadraticCurveTo(hx + 56 + shift, P.hipY + 20, hx + 22 + shift, P.hipY + 56); pel.lineTo(-hx - 22 + shift, P.hipY + 56); pel.quadraticCurveTo(-hx - 56 + shift, P.hipY + 20, -hx - 44 + shift, P.hipY - 46); pel.closePath();
  c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(pel);
  const spines = ordered.map((L) => [L.scr[0], L.scr[1], L.scr[2]]);
  const WT = 0.2;
  // weld pass: inks of every hip zone + pelvis, then fills
  ordered.forEach((L, i) => limb(c, spines[i], rf(L.zk), skin, { layers: 'ink', to: WT + 0.04, ink: INK }));
  c.fillStyle = cloth; c.fill(pel);
  ordered.forEach((L, i) => limb(c, spines[i], rf(L.zk), cloth, { layers: 'fill', to: WT + 0.04 }));
  // the rest of each leg overlays (ink+fill), with the foot welded to the shin end
  ordered.forEach((L, i) => {
    const rl = rf(L.zk), N = 34, ra = rl(1), a = L.scr[2], mode: 'q' | 'f' | 'b' = view === 1 ? 'q' : view === 2 ? 'b' : 'f';
    const withFoot = (fn: () => void) => {
      c.save(); c.translate(a[0], a[1]);
      if (mode === 'q') { const fy = -Math.sin(L.theta - L.pitch), fz = Math.cos(L.theta - L.pitch), fsx = fz * 0.92, fsy = fy + fz * 0.12; c.rotate(Math.atan2(fsy, fsx) * 0.9); c.scale(clamp(Math.hypot(fsx, fsy), 0.55, 1.05), 1); }
      else { const kx = L.scr[2][0] - L.scr[1][0], ky = L.scr[2][1] - L.scr[1][1]; c.rotate(-Math.atan2(kx, ky) - L.s * 0.16); }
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
      c.beginPath(); c.moveTo(A[0], A[1]); c.quadraticCurveTo(q[0], q[1], B[0], B[1]); c.lineWidth = 3; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke();
      c.restore();
      const kp = sp[Math.round(0.5 * N)]; stroke(c, `M${kp[0] - 10} ${kp[1] + 8} q10 6 20 0`, 2); stroke(c, `M${kp[0] - 6} ${kp[1] - 24} q6 -4 12 0`, 1.8);
    } else limb(c, spines[i], rl, cloth, { layers: 'fill', from: WT - 0.12 });
    withFoot(() => footLocal(c, mode, bare, skin, O.shoe ?? '#1a1a1a', ra, L.s, 'over'));
  });
}

export function drawScratch(c: CanvasRenderingContext2D, kind: Kind, outfitId: string | undefined, head: HeadSt, body: BodySt, o2: { hatLift: number; hatRot: number; tilt: number; headOff: Vec; dx: number; dy: number; mirror: boolean; headOffY?: number }) {
  const P = PROF[kind], O = outfitOf(outfitId), skin = P.skin;
  const tw = body.view === 1 ? 0.8 : 1, shift = body.view === 1 ? 6 : 0;
  c.save(); c.clearRect(0, 0, 1024, 1024);
  c.translate(512 + o2.dx, 1000 + o2.dy);
  if (body.rot) { c.translate(0, P.hipY); c.rotate(body.rot); c.translate(0, -P.hipY); }
  c.scale(1 + body.squash * 0.25, 1 - body.squash * 0.2);
  c.translate(0, body.bob);
  if (o2.mirror) c.scale(-1, 1);
  if (body.facing < 0 && body.view === 1) c.scale(-1, 1);

  const ph = (body.walk ?? 0) * Math.PI * 2, g = body.gait, walking = body.walk !== undefined;
  // ---- legs (limbs_pose): 3D two-bone IK, welded pelvis/shorts, feet and shoes
  drawLower(c, { P, O, kind, view: body.view, shift, sit: body.sit, legSpread: body.legSpread ?? 0, walk: body.walk, gait: body.gait, legL: body.legL, legR: body.legR, facing: body.facing });

  // ---- upper body frame (lean about the hip)
  c.save(); c.translate(0, P.hipY); c.rotate(body.lean + body.sway * 0.02); c.translate(0, -P.hipY);
  const hang = (side: -1 | 1) => { // shoulder joints (3/4: near = left, far = right)
    const k = body.view === 1 ? (side < 0 ? 0.9 : 0.62) : 1;
    return [side * (P.shX - 6) * k + (body.view === 1 ? 4 : 0), P.shY] as V;
  };
  // inverse of the upper-body transform for world-space hand targets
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
      // hang a little closer to the body than the raw preset (sheet rest pose); elbow always folds toward the body when low, toward the head when raised
      const oo = o - 0.05 * clamp(1 - o / 1, 0, 1), sg = lerp(-1, 1, smooth01((oo - 1.2) / 0.8));
      let a1 = side * oo, a2 = side * (oo + sg * b);
      if (walking && v1 && cmd.fk && o < 1) { const sw = -(o - 0.22) * 1.15; a1 = side * 0.05 + sw; a2 = a1 + 0.15 + 0.45 * Math.max(0, sw) + b * 0.4; }
      if (walking && !cmd.fk) { const s2 = Math.sin(ph + (side < 0 ? Math.PI : 0)) * 0.42 * g; if (v1) { a1 = side * 0.05 - s2; a2 = a1 + 0.15 + 0.45 * Math.max(0, -s2); } else { a1 += s2 * 0.15; a2 += s2 * 0.15; } }
      const d1 = fromDown(a1, P.l1); el = [sh[0] + d1[0], sh[1] + d1[1]]; const d2 = fromDown(a2, P.l2); wr = [el[0] + d2[0], el[1] + d2[1]];
    }
    return { sh, el, wr };
  };
  const AL = armPose(-1), AR = armPose(1);
  const sleeve = O.sleeve ?? skin, bareArm = !O.sleeve;
  const armRad = (t: number) => rOf([P.armR[0], P.armR[0] - 0.5, P.armR[1] + 1, P.armR[1], P.armR[2] + 1, P.armR[2]])(t) + (bareArm ? 0 : 1.8);
  const armBands = (A: ReturnType<typeof armPose>) => {
    const L = Math.hypot(A.el[0] - A.sh[0], A.el[1] - A.sh[1]) + Math.hypot(A.wr[0] - A.el[0], A.wr[1] - A.el[1]), out: { a: number; b: number; color: string }[] = [];
    if (O.sleeveStripe) for (let y = 14; y < L - 6; y += 22) out.push({ a: y, b: y + 9, color: O.sleeveStripe });
    for (const bd of O.bands ?? []) out.push({ a: bd.t * L - bd.w * 0.5, b: bd.t * L + bd.w * 0.5, color: bd.color });
    return out;
  };
  const armColor = (_t: number) => sleeve;
  const armSpine = (A: ReturnType<typeof armPose>): V[] => [[A.sh[0] * 0.96, A.sh[1] + 12], A.el, A.wr];
  const WELD = 0.2;
  const armHand = (A: ReturnType<typeof armPose>, side: -1 | 1, forearm: Path2D) => {
    const ang = Math.atan2(A.wr[0] - A.el[0], A.wr[1] - A.el[1]);
    hand(c, A.wr, ang, side, side < 0 ? body.gestL : body.gestR, skin, kind === 'npc' ? 0.9 : 1);
    if (bareArm) { // weld the wrist: remove the hand's ring where it crosses the forearm
      c.save(); c.clip(forearm); c.translate(A.wr[0], A.wr[1]); c.rotate(-ang); c.fillStyle = skin; c.fillRect(-40, -70, 80, 76); c.restore();
    }
    if (O.detail === 'captain') { c.save(); c.translate(A.sh[0] + side * 2, A.sh[1] - 18); c.rotate(side * 0.28); blob(c, new Path2D('M-22 -6 H22 V8 H-22Z'), '#d9b23c', 3.4); c.restore(); }
  };
  const armPlain = (A: ReturnType<typeof armPose>, side: -1 | 1) => { const f = limb(c, armSpine(A), armRad, sleeve, { colorAt: armColor }); bandsOn(c, f, armSpine(A), armBands(A)); armHand(A, side, f); };
  const farSide: -1 | 1 = 1, near: [ReturnType<typeof armPose>, -1 | 1][] = body.view === 1 ? [[AL, -1]] : [[AL, -1], [AR, 1]];
  if (body.view === 1) armPlain(AR, farSide);
  // neck
  { const nk = limb(c, [[0, P.shY - 10], [0, P.neckY + 6]], [48, 44], skin); void nk; }
  // torso: ink first (outer ring only, same weight as the limbs), the shoulders welded to the torso, then fill
  const T = torsoPath(P, O, tw, shift, body.breath);
  c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(T.path);
  near.forEach(([A]) => limb(c, armSpine(A), armRad, sleeve, { layers: 'ink', to: WELD }));
  c.fillStyle = O.torso ?? skin; c.fill(T.path);
  c.save(); c.clip(T.path);
  if (!O.torso) { // bare torso: belly + chest lines (sheet): nipples, belly button, waist band
    stroke(c, `M${-48 + shift} -516 q10 4 22 0 M${26 + shift} -516 q10 4 22 0`, 2); stroke(c, `M${shift - 4} -470 q4 6 8 0`, 2);
  }
  if (O.stripe) { c.fillStyle = O.stripe; for (let y = P.shY - 20; y < T.hemY + 20; y += 22) c.fillRect(-200, y, 400, 9); }
  details(c, O, P, tw, shift, T.hemY, body.view);
  c.restore();
  near.forEach(([A, side]) => {
    limb(c, armSpine(A), armRad, sleeve, { layers: 'fill', to: WELD, colorAt: armColor });
    limb(c, armSpine(A), armRad, sleeve, { layers: 'ink', from: WELD });
    limb(c, armSpine(A), armRad, sleeve, { layers: 'fill', from: WELD - 0.1 });
    const f = limb(c, armSpine(A), armRad, sleeve, { layers: 'none' });
    bandsOn(c, f, armSpine(A), armBands(A));
    armHand(A, side, f);
  });

  // ---- head
  const drawHead = () => {
    c.save(); c.translate(o2.headOff[0] + shift * 0.5, P.neckY + o2.headOff[1]); c.rotate(o2.tilt);
    c.scale(P.headS, P.headS);
    if (kind === 'npc') headNpc(c, head); else headWojak(c, head);
    // costume collar details that overlap the chin are drawn by the torso; hat on top
    drawHat(c, O, head, kind, o2.hatLift, o2.hatRot);
    c.restore();
  };
  drawHead();
  if (body.handsFront) { /* arms already drawn; face-covering gestures handled by pose targets */ }
  c.restore(); // upper body
  c.restore();
}

function details(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, hemY: number, view: number) {
  const nx = shift, sy = P.shY - 30;
  if (O.detail === 'captain') {
    // shirt V + tie, lapels, buttons, hem
    const v = new Path2D(`M${nx - 34} ${sy} L${nx} ${sy + 128} L${nx + 34} ${sy}Z`);
    c.fillStyle = '#f6f4ee'; c.fill(v);
    c.fillStyle = '#15151b'; c.beginPath(); c.moveTo(nx - 8, sy + 4); c.lineTo(nx + 8, sy + 4); c.lineTo(nx + 11, sy + 96); c.lineTo(nx, sy + 112); c.lineTo(nx - 11, sy + 96); c.closePath(); c.fill();
    const lap = (s: number) => { const p = new Path2D(`M${nx + s * 28} ${sy - 6} L${nx + s * 60} ${sy + 4} L${nx + s * 58} ${sy + 108} L${nx + s * 8} ${sy + 150} L${nx + s * 2} ${sy + 128}Z`); c.fillStyle = '#17214d'; c.fill(p); stroke(c, p, 4); };
    lap(-1); lap(1);
    stroke(c, `M${nx + 2} ${sy + 150} V${hemY - 24}`, 3);
    c.fillStyle = '#d9b23c'; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(nx + s * 30, sy + 176 + i * 48, 8, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx + s * 30 - 8} ${sy + 176 + i * 48} a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0`), 2.2); }
    stroke(c, `M${nx - 118 * tw} ${hemY - 2} Q${nx} ${hemY + 12} ${nx + 118 * tw} ${hemY - 2}`, 4);
  } else if (O.detail === 'jersey') {
    const sc = O.palette?.scarf ?? '#d9b23c';
    const p = new Path2D(`M${nx - 56} ${sy - 4} Q${nx} ${sy + 6} ${nx + 56} ${sy - 4} L${nx + 12} ${sy + 62} Q${nx} ${sy + 72} ${nx - 12} ${sy + 62}Z`);
    blob(c, p, sc, 6);
    stroke(c, `M${nx - 40} ${sy + 8} Q${nx} ${sy + 26} ${nx + 40} ${sy + 8}`, 2.4, 'rgba(0,0,0,0.35)');
  } else if (O.detail === 'tailcoat') {
    const v = new Path2D(`M${nx - 34} ${sy} L${nx} ${sy + 150} L${nx + 34} ${sy}Z`); c.fillStyle = '#f8f6f0'; c.fill(v);
    const vest = new Path2D(`M${nx - 40} ${sy + 80} L${nx + 40} ${sy + 80} L${nx + 52} ${sy + 190} L${nx} ${sy + 206} L${nx - 52} ${sy + 190}Z`); blob(c, vest, '#e9e2cf', 4);
    const lap = (s: number) => { const p = new Path2D(`M${nx + s * 26} ${sy - 6} L${nx + s * 62} ${sy + 6} L${nx + s * 56} ${sy + 130} L${nx + s * 6} ${sy + 80}Z`); c.fillStyle = '#26262f'; c.fill(p); stroke(c, p, 4); };
    lap(-1); lap(1);
    blob(c, new Path2D(`M${nx - 22} ${sy + 26} L${nx} ${sy + 34} L${nx + 22} ${sy + 26} L${nx + 22} ${sy + 50} L${nx} ${sy + 40} L${nx - 22} ${sy + 50}Z`), '#f8f6f0', 3.4);
    c.fillStyle = '#d9b23c'; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(nx, sy + 112 + i * 28, 6, 0, Math.PI * 2); c.fill(); }
    stroke(c, `M${nx - 110} ${hemY} Q${nx} ${hemY + 14} ${nx + 110} ${hemY}`, 4);
    stroke(c, `M${nx} ${hemY - 40} L${nx} ${hemY + 12}`, 3);
  } else if (O.detail === 'overalls') {
    const bib = new Path2D(`M${nx - 56} ${sy + 90} H${nx + 56} V${sy + 160} H${nx + 98} V${P.hipY + 62} H${nx - 98} V${sy + 160} H${nx - 56}Z`); blob(c, bib, '#3f5f8f', 4.4);
    for (const s of [-1, 1]) { const st = new Path2D(`M${nx + s * 60} ${sy + 92} L${nx + s * 40} ${sy - 6} H${nx + s * 66} L${nx + s * 84} ${sy + 92}Z`); blob(c, st, '#35527e', 4); c.fillStyle = '#c9a74a'; c.beginPath(); c.arc(nx + s * 70, sy + 100, 6, 0, Math.PI * 2); c.fill(); }
    stroke(c, `M${nx - 40} ${sy + 150} H${nx + 40} V${sy + 196} H${nx - 40}Z`, 3);
  }
  void view;
}

// ------------------------------------------------------------------------------------------------ pose adapter (StumblePose -> drawScratch)
import { resolvePose } from './pose_adapter';
import type { StumblePose, StumbleSpec } from '../stumbledraw';
export function drawChar(c: CanvasRenderingContext2D, sp: StumbleSpec, p: StumblePose) {
  const spec = sp as StumbleSpec & { kind?: Kind; costumeRef?: string | { id?: string } };
  const kind: Kind = spec.kind ?? 'wojak';
  const R = resolvePose(kind, p, {});
  const outfit = typeof spec.costumeRef === 'string' ? spec.costumeRef : spec.costumeRef?.id;
  const v = R.head.view === 'back' ? 2 : R.head.view === '34' ? 1 : 0;
  const bv = R.body.view === 'back' ? 2 : R.body.view === '34' ? 1 : 0;
  const head: HeadSt = { expr: R.head.expr, yaw: v as 0 | 1 | 2, tilt: 0, gazeX: R.head.gazeX, gazeY: R.head.gazeY, lid: R.head.lid, eyeScale: R.head.eyeScale, mouth: R.head.mouth, talk: R.head.talk, mouthW: R.head.mouthW, brow: R.head.browLift, browL: R.head.browL as V, browR: R.head.browR as V, sweat: R.head.sweat ?? 0, tear: R.head.tear ?? 0, blush: R.head.blush ?? 0, veins: !!R.head.veins, stubble: !!R.head.stubble, squash: R.head.squash };
  const gest = (g?: string): Gest => (g === 'rim' || g === 'grip' || g === 'point' || g === 'open' || g === 'thumb' ? (g as Gest) : 'relax');
  const body: BodySt = { view: bv as 0 | 1 | 2, facing: R.body.facing, lean: R.body.lean, sway: R.body.sway, breath: R.body.breath, squash: R.squash, bob: R.bob, rot: R.rot, walk: R.body.walk, gait: R.body.gait, legSpread: R.body.legSpread, sit: R.body.sit, armL: R.body.armL as BodySt['armL'], armR: R.body.armR as BodySt['armR'], handsFront: R.handsFront, gestL: gest(R.gestL), gestR: gest(R.gestR), legL: R.body.legL, legR: R.body.legR };
  drawScratch(c, kind, outfit, head, body, { hatLift: p.hatLift ?? 0, hatRot: p.hatRot ?? 0, tilt: R.head.tilt, headOff: R.headOff, dx: R.dx, dy: R.dy, mirror: R.mirror });
}
export const drawWojak = drawChar;
