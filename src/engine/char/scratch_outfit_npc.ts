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
interface Prof { shY: number; shX: number; hipY: number; hipX: number; kneeY: number; ankleY: number; l1: number; l2: number; neckY: number; headS: number; headW: number; skin: string; skinSh: string; armR: [number, number, number]; legR: [number, number, number]; chest: number; belly: number }
const PROF: Record<Kind, Prof> = {
  wojak: { shY: -598, shX: 136, hipY: -440, hipX: 50, kneeY: -250, ankleY: -48, l1: 132, l2: 118, neckY: -642, headS: 1, headW: 96, skin: '#ffffff', skinSh: '#ececec', armR: [29, 26, 23], legR: [45, 37, 30], chest: 128, belly: 128 },
  npc: { shY: -586, shX: 128, hipY: -410, hipX: 52, kneeY: -232, ankleY: -46, l1: 122, l2: 108, neckY: -622, headS: 1.04, headW: 104, skin: '#a8a8a8', skinSh: '#8e8e8e', armR: [31, 28, 25], legR: [46, 38, 31], chest: 126, belly: 132 },
};

// ------------------------------------------------------------------------------------------------ outfits (data)
interface Outfit {
  torso?: string; stripe?: string; sleeve?: string; sleeveStripe?: string; bands?: { t: number; w: number; color: string }[]; trousers?: string; shoe?: string; hemY?: number; hem?: 'jacket' | 'shirt' | 'tails' | 'long' | 'robe';
  hat?: string; hatColors?: Record<string, string>;
  detail?: string; palette?: Record<string, string>; pin?: string; epaulette?: string; under?: string; grime?: boolean;
}
export const OUTFITS: Record<string, Outfit> = {
  bare: {},
  captain: { torso: '#1e2c63', sleeve: '#1e2c63', bands: [{ t: 0.62, w: 7, color: '#d9b23c' }, { t: 0.75, w: 7, color: '#d9b23c' }, { t: 0.88, w: 7, color: '#d9b23c' }], trousers: '#1b2756', shoe: '#16161b', hem: 'jacket', hemY: -372, hat: 'captain', detail: 'captain' },
  lookout: { torso: '#7a8a58', stripe: '#e8e2cc', sleeve: '#7a8a58', sleeveStripe: '#e8e2cc', trousers: '#232a45', shoe: '#2a1d14', hem: 'shirt', hat: 'watch', hatColors: { wool: '#3d5a3e' }, detail: 'jersey', palette: { scarf: '#d9b23c' } },
  sailor: { torso: '#1f2f64', stripe: '#f2efe6', sleeve: '#1f2f64', sleeveStripe: '#f2efe6', trousers: '#232a45', shoe: '#2a1d14', hem: 'shirt', hat: 'watch', hatColors: { wool: '#27355e' }, detail: 'jersey', palette: { scarf: '#c8321f' } },
  owner: { torso: '#1a1a20', sleeve: '#1a1a20', trousers: '#5d606b', shoe: '#14141a', hem: 'tails', hemY: -312, hat: 'top', detail: 'tailcoat', under: '#e6dcc2' },
  stoker: { torso: '#b4ad9c', sleeve: '#b4ad9c', trousers: '#3f5f8f', shoe: '#1a1410', hem: 'shirt', hat: 'flat', hatColors: { cap: '#5e5246' }, detail: 'overalls', grime: true },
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
/** a limb as ONE shape: ink circles then fill circles along the spine (radius tapers) => seamless joints, uniform outline */
function limb(c: CanvasRenderingContext2D, pts: V[], radii: number[], fill: string, o: { colorAt?: (t: number) => string; pad?: number; ink?: string; clipPath?: boolean } = {}): Path2D {
  const sp = samples(pts, 34), pad = o.pad ?? PAD;
  const rAt = (t: number) => { const u = t * (radii.length - 1), i = Math.min(Math.floor(u), radii.length - 2); return lerp(radii[i], radii[i + 1], u - i); };
  const shape = new Path2D();
  sp.forEach((p, i) => { const r = rAt(i / (sp.length - 1)); shape.moveTo(p[0] + r, p[1]); shape.arc(p[0], p[1], r, 0, Math.PI * 2); });
  c.fillStyle = o.ink ?? INK;
  sp.forEach((p, i) => { const r = rAt(i / (sp.length - 1)) + pad; c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fill(); });
  sp.forEach((p, i) => { const t = i / (sp.length - 1), r = rAt(t); c.fillStyle = o.colorAt ? o.colorAt(t) : fill; c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fill(); });
  return shape;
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

// ================================================================================================ GRAY NPC HEAD (hand-authored, role head_npc)
// Head-local frame (before the caller's P.headS scale): origin = chin centre, x right, y NEGATIVE up. Crown at y = -268, chin at y = 0.
// Views: yaw 0 front, 1 three-quarter (face turned toward +x, nose profile bulging right; origin = skull centre), 2 back.
// All shapes are smooth Catmull-Rom outlines authored below (no traced / pasted paths). Outline weight NPC_LW (matches the limb ink ring).
const NPC_LW = 4.6;
const NPC_SK = '#a8a8a8';
type NpcView = 'front' | 'q34' | 'back';
/** closed skull silhouette key points, clockwise from the left of the crown. q34 includes the neck stub (open at the bottom, joins the body neck). */
const NPC_OUT: Record<NpcView, V[]> = {
  front: [[0, -268], [44, -266], [84, -247], [104, -208], [108, -164], [104, -120], [92, -80], [72, -45], [46, -17], [22, -3], [0, 1], [-22, -3], [-47, -18], [-74, -46], [-94, -82], [-106, -122], [-109, -166], [-105, -210], [-84, -248], [-42, -267]],
  back: [[0, -268], [44, -265], [88, -240], [109, -198], [113, -150], [108, -104], [93, -62], [68, -28], [40, -8], [0, 0], [-40, -8], [-68, -28], [-94, -63], [-109, -105], [-114, -152], [-110, -199], [-90, -241], [-46, -266]],
  // open outline (stroked) + closing path for the fill; points run neck-back -> crown -> face -> chin
  q34: [[-62, 18], [-82, -16], [-95, -56], [-107, -104], [-117, -160], [-107, -212], [-86, -245], [-52, -263], [-22, -268], [16, -266], [64, -249], [95, -208], [109, -158], [114, -116], [111, -82], [99, -56], [75, -15], [50, 2], [50, 18]],
};
const NPC_JAW: V[] = [[-64, -108], [-57, -72], [-31, -40], [14, -11], [58, -3]];
const NPC_FACE = {
  front: { eyes: [[-46, -134], [44, -134]] as V[], nose: [[15, -127], [32, -69], [-23, -69]] as V[], mouth: [2, -41] as V, mw: 33 },
  q34: { eyes: [[-5, -132], [78, -132]] as V[], nose: [[49, -123], [66, -71], [18, -70]] as V[], mouth: [40, -41] as V, mw: 30 },
};
const npcOutPts = (v: NpcView) => samples(NPC_OUT[v].concat(v === 'q34' ? [] : [NPC_OUT[v][0], NPC_OUT[v][1]]), v === 'q34' ? 120 : 140);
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
    const w = far ? 14 : 17, h = far ? 5.5 : 6.5;
    c.save(); c.translate(x, y);
    const p = new Path2D(); p.moveTo(-w, 2); p.quadraticCurveTo(-w * 0.1, -h * 1.9, w, -1); p.quadraticCurveTo(w * 0.1, h * 0.9, -w, 2); p.closePath();
    c.fillStyle = '#f2f2f2'; c.fill(p); c.save(); c.clip(p); c.fillStyle = INK; c.beginPath(); c.arc(w * 0.42 + gx, -1 + gy, 8, 0, Math.PI * 2); c.fill(); c.restore();
    stroke(c, p, 2.6); stroke(c, `M${-w - 4} 2 Q${-w * 0.1} ${-h * 2.1} ${w + 3} -2`, 4.4); c.restore(); return;
  }
  const ry = r * (1 - lid * 0.85);
  c.fillStyle = INK; c.beginPath(); c.ellipse(x + gx, y + gy + (r - ry) * 0.6, r, ry, 0, 0, Math.PI * 2); c.fill();
  void side;
}
function npcBrows(c: CanvasRenderingContext2D, F: typeof NPC_FACE.front, st: HeadSt, view: NpcView) {
  const br = exprBrows(st), L = F.eyes[0], R = F.eyes[1], lift = st.brow;
  const e = st.expr, farS = view === 'q34' ? 0.86 : 1;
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
  if (t > 0.04 && mouth !== 'hide') {
    const hw = ww * (0.45 + 0.28 * t), bot = 6 + t * 30; const p = darkOval(hw, -4, bot, false);
    if (t > 0.55) { c.save(); c.clip(p); c.fillStyle = '#4a2f2f'; c.beginPath(); c.ellipse(0, bot + 2, hw * 0.65, bot * 0.42, 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    c.restore(); return;
  }
  switch (mouth) {
    case 'hide': break;
    case 'o': case 'scream': { darkOval(mouth === 'scream' ? 17 : 15, -9, mouth === 'scream' ? 24 : 13, true); stroke(c, `M-8 ${mouth === 'scream' ? 30 : 22} H8`, 2.6); break; }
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
  if (!['shock', 'terror', 'worried', 'sad', 'smug', 'smirk', 'happy'].includes(st.expr)) return;
  const o = view === 'q34' ? 14 : 0, k = view === 'q34' ? 1.05 : 0.95, col = '#3d3d3d';
  stroke(c, `M${-46 * k + o} -184 Q${-4 + o} -194 ${50 * k + o} -184 T${88 * k + o - (view === 'q34' ? 0 : 20)} -180`, 2.1, col);
  stroke(c, `M${-38 * k + o} -198 Q${8 + o} -207 ${52 * k + o} -198 T${82 * k + o - (view === 'q34' ? 0 : 22)} -196`, 2.1, col);
  stroke(c, `M${-26 * k + o} -213 Q${14 + o} -219 ${46 * k + o} -212`, 1.9, col);
}
function npcNeckLines(c: CanvasRenderingContext2D) { stroke(c, 'M-54 -58 Q-58 -30 -52 -4', 2.2, '#3d3d3d'); stroke(c, 'M-56 30 Q-48 22 -36 20', 2.2, '#3d3d3d'); }

export function headNpc(c: CanvasRenderingContext2D, st: HeadSt) {
  const yaw = st.yaw, mouthKind = exprMouth(st);
  c.save(); c.scale(1 + st.squash * 0.1, clamp(1 - st.squash * 0.12, 0.8, 1.2));
  const fillStroke = (pts: V[], closeStroke: boolean) => {
    const p = ptsPath(pts, true); c.fillStyle = NPC_SK; c.fill(p);
    const s = ptsPath(closeStroke ? pts : samples(NPC_OUT.q34.slice(0, -1), 110), closeStroke); stroke(c, s, NPC_LW);
  };
  if (yaw === 2) { fillStroke(npcOutPts('back'), true); stroke(c, 'M-20 -22 Q0 -14 20 -22', 3.2); c.restore(); return; }
  const v: NpcView = yaw === 1 ? 'q34' : 'front', F = NPC_FACE[v];
  fillStroke(npcOutPts(v), v !== 'q34');
  if (v === 'q34') { stroke(c, ptsPath(samples(NPC_JAW, 40), false), NPC_LW); npcNeckLines(c); }
  npcWrinkles(c, st, v);
  npcBrows(c, F, st, v);
  npcEye(c, F.eyes[0][0], F.eyes[0][1], st, false, -1); npcEye(c, F.eyes[1][0], F.eyes[1][1], st, v === 'q34', 1);
  c.lineWidth = 7.5; c.strokeStyle = INK; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.miterLimit = 6; c.stroke(ptsPath(F.nose, false)); c.lineJoin = 'round';
  npcMouth(c, F.mouth, F.mw, st, mouthKind, v);
  extras(c, st, yaw === 1 ? 1 : 0);
  c.restore();
}


// ------------------------------------------------------------------------------------------------ hats (head-local frame: origin = chin centre, top of head y = -258)
function drawHat(c: CanvasRenderingContext2D, o: Outfit, st: HeadSt, kind: Kind, lift: number, rot: number) {
  if (!o.hat) return;
  if ((HAT_IDS as readonly string[]).includes(o.hat)) { if (st.yaw === 2) { /* back: same silhouette, no face */ } histHat(c, o.hat, o.hatColors ?? {}, kind, st.yaw === 1 ? 1 : 0, HAT_SEAT[o.hat] ?? -206, lift, rot); return; }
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
function union(c: CanvasRenderingContext2D, parts: { circles?: [number, number, number][]; path?: Path2D }[], fill: string, pad = PAD) {
  c.fillStyle = INK; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineWidth = pad * 2;
  for (const q of parts) { q.circles?.forEach(([x, y, r]) => { c.beginPath(); c.arc(x, y, r + pad, 0, Math.PI * 2); c.fill(); }); if (q.path) { c.stroke(q.path); } }
  c.fillStyle = fill;
  for (const q of parts) { q.circles?.forEach(([x, y, r]) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }); if (q.path) c.fill(q.path); }
}
/** several tapered capsules sharing one outline */
function multiLimb(c: CanvasRenderingContext2D, ls: { pts: V[]; r: number[] }[], fill: string, pad = PAD * 0.8) {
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
    const line: V[] = [[R + 2, -160], [R - 8, -190], [R - 44 + fw, -212], [s.cx + 4 + fw, -224], [s.cx - 48, -216], [L + 16, -192], [L - 2, -160]];
    const p = cap(7, -160, line); blob(c, p, col);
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

// ---------------------------------------------------------------- beards
function jawOffset(kind: Kind, v: number, t: number, cut: number): V[] { // jaw outline pushed outward by t from the head centre
  const ctr: V = [v ? 20 : 0, -100];
  return HA.jaw(v).filter((p) => p[1] >= cut).map((p) => { const dx = p[0] - ctr[0], dy = p[1] - ctr[1], d = Math.hypot(dx, dy) || 1; return [p[0] + (dx / d) * t, p[1] + (dy / d) * t] as V; });
}
function histBeard(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>, kind: Kind, v: number, st: HeadSt) {
  const col = furCol(pal, 'beard', furCol(pal, 'hair', '#4a3a2e')), skin = '#a8a8a8', m = HA.mouth(v);
  const gloss = (p: Path2D) => { c.save(); c.clip(p); for (let i = 0; i < 9; i++) stroke(c, `M${-80 + i * 20 + (v ? 20 : 0)} ${-70 + (i % 3) * 8} q4 22 -2 44`, 2, 'rgba(0,0,0,0.32)'); c.restore(); };
  const mouthBack = () => { const F = NPC_FACE[v ? 'q34' : 'front']; c.fillStyle = skin; c.beginPath(); c.ellipse(m[0], m[1], F.mw + 9, 15, 0, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${m[0] - F.mw - 9} ${m[1]} A${F.mw + 9} 15 0 0 0 ${m[0] + F.mw + 9} ${m[1]}`), 2.4); npcMouth(c, F.mouth, F.mw, st, exprMouth(st), v ? 'q34' : 'front'); };
  if (id === 'full' || id === 'bushy') {
    const bushy = id === 'bushy', t = bushy ? 16 : 7, out = jawOffset(kind, v, t, v ? -92 : -134);
    const f = v ? 1 : 0;
    const inner: V[] = v ? [[108, -92], [86, -80], [58, -66], [26, -66], [-18, -82], [-70, -104], [-100, -128]] : [[104, -128], [72, -100], [40, -76], [2, -62], [-36, -76], [-72, -100], [-104, -128]];
    const p = new Path2D(); p.moveTo(out[0][0], out[0][1]); lineTo(p, out, 14); lineTo(p, inner, 14); p.closePath();
    void f;
    if (bushy) { const cs: [number, number, number][] = []; const sp = samples(out, 28); sp.forEach((q, i) => cs.push([q[0], q[1], 16 + (i % 3) * 2.2])); const tip = jawOffset(kind, v, 28, -20); samples(tip, 8).forEach((q, i) => cs.push([q[0], q[1] + 4, 12 + (i % 2) * 3])); union(c, [{ circles: cs }, { path: p }], col); }
    else blob(c, p, col);
    gloss(p); mouthBack();
  } else if (id === 'chinstrap') {
    const out = jawOffset(kind, v, 8, v ? -92 : -128), inn = jawOffset(kind, v, -16, v ? -92 : -128).map((q) => [q[0], q[1] + (q[1] > -30 ? -6 : 0)] as V);
    const p = new Path2D(); p.moveTo(out[0][0], out[0][1]); lineTo(p, out, 14); lineTo(p, inn.slice().reverse(), 14); p.closePath(); blob(c, p, col); gloss(p);
    const chin = v ? 24 : 0; multiLimb(c, [{ pts: [[chin - 24, -22], [chin, -14], [chin + 24, -22]], r: [10, 14, 10] }], col, PAD * 0.8);
  } else if (id === 'goatee') {
    const cx = v ? 20 : 2; multiLimb(c, [{ pts: [[cx, -34], [cx, -6], [cx + 4, 22]], r: [22, 17, 7] }], col, PAD * 0.9);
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
function histHat(c: CanvasRenderingContext2D, id: string, pal: Record<string, string>, kind: Kind, v: number, y0: number, lift: number, rot: number) {
  const [l, r] = edgeAt(kind, v, y0), cx = (l + r) / 2 + (v ? 5 : 0), hw = (r - l) / 2, fwd = v ? 14 : 0;
  c.save(); c.translate(0, y0 - lift); c.rotate(rot);
  if (id === 'top') {
    const cw = hw * 0.66, H = 132, col = hatCol(pal, 'hat', '#1b1b21');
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
    blob(c, pk, hatCol(pal, 'peak', '#4a4036'));
    const crown = new Path2D(); crown.moveTo(l - 4, 8); crown.bezierCurveTo(l - 12, -40, l + 6, -78, cx - 4, -78); crown.bezierCurveTo(cx + 24, -78, rr + 8, -46, rr, 8); crown.quadraticCurveTo(cx, 20, l - 4, 8); crown.closePath();
    blob(c, crown, col);
    c.save(); c.clip(crown); for (let i = 1; i < 5; i++) stroke(c, `M${cx} -78 Q${l + i * (rr - l) / 5} -30 ${l - 4 + i * (rr - l + 4) / 5} 14`, 1.8, 'rgba(0,0,0,0.3)'); c.restore();
    c.fillStyle = col; c.beginPath(); c.arc(cx, -78, 6, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${cx - 6} -78 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0`), 2.6);
  } else if (id === 'peaked') {
    const col = hatCol(pal, 'hat', '#1f2c5c'), top = hatCol(pal, 'top', col);
    const crown = new Path2D(); crown.moveTo(l - 4, 4); crown.lineTo(l - 6, -24); crown.bezierCurveTo(l - 26, -44, l - 8, -76, l + 30, -80); crown.quadraticCurveTo(cx, -90, r - 30, -80); crown.bezierCurveTo(r + 8, -76, r + 26, -44, r + 6, -24); crown.lineTo(r + 4, 4); crown.quadraticCurveTo(cx, 20, l - 4, 4); crown.closePath();
    blob(c, crown, top);
    c.save(); c.clip(crown); c.fillStyle = col; c.fillRect(l - 40, -30, r - l + 80, 60); stroke(c, `M${l - 40} -30 H${r + 40}`, 2.4, 'rgba(0,0,0,0.5)'); c.restore(); stroke(c, crown, PAD * 2);
    stroke(c, `M${l - 2} -20 Q${cx} -8 ${r + 2} -20`, 3.2, hatCol(pal, 'gold', '#d9b23c'));
    const vis = new Path2D(); if (v) { vis.moveTo(cx - 20, 6); vis.quadraticCurveTo(r + 10, 2, r + 48, 14); vis.quadraticCurveTo(r + 20, 28, cx - 6, 24); vis.closePath(); } else { vis.moveTo(l + 8, 6); vis.quadraticCurveTo(cx, 16, r - 8, 6); vis.quadraticCurveTo(r - 4, 28, cx, 34); vis.quadraticCurveTo(l + 4, 28, l + 8, 6); vis.closePath(); }
    blob(c, vis, '#15151a');
    const bx = cx + (v ? 20 : 0); c.fillStyle = hatCol(pal, 'gold', '#d9b23c'); c.beginPath(); c.ellipse(bx, -12, 14, 12, 0, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${bx - 14} -12 a14 12 0 1 0 28 0 a14 12 0 1 0 -28 0`), 2.6); c.fillStyle = '#c8321f'; c.beginPath(); c.arc(bx, -12, 4.4, 0, Math.PI * 2); c.fill();
  } else if (id === 'helmet') {
    const col = hatCol(pal, 'hat', '#8a929b'), gold = hatCol(pal, 'gold', '#d9b23c');
    const dome = new Path2D(); dome.moveTo(l - 6, 4); dome.bezierCurveTo(l - 10, -52, l + 14, -104, cx, -108); dome.bezierCurveTo(r - 14, -104, r + 10, -52, r + 6, 4); dome.quadraticCurveTo(cx, 16, l - 6, 4); dome.closePath();
    blob(c, dome, col);
    stroke(c, `M${cx - hw * 0.42} -86 Q${cx - hw * 0.2} -102 ${cx - 6} -104`, 3, 'rgba(255,255,255,0.35)');
    const rim = new Path2D(); rim.moveTo(l - 8, 2); rim.quadraticCurveTo(cx, 24, r + 8, 2); rim.lineTo(r + 8, -10); rim.quadraticCurveTo(cx, 10, l - 8, -10); rim.closePath(); blob(c, rim, gold, 4);
    const pl = new Path2D(); pl.moveTo(cx - 24, -40); pl.lineTo(cx + 24, -40); pl.lineTo(cx + 18, -8); pl.quadraticCurveTo(cx, 4, cx - 18, -8); pl.closePath(); blob(c, pl, gold, 3.6);
    c.fillStyle = '#111'; c.beginPath(); c.arc(cx, -24, 5, 0, Math.PI * 2); c.fill();
    const sp = new Path2D(); sp.moveTo(cx - 10, -106); sp.lineTo(cx, -146); sp.lineTo(cx + 10, -106); sp.closePath(); blob(c, sp, gold, 4); c.fillStyle = gold; c.beginPath(); c.arc(cx, -108, 11, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${cx - 11} -108 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0`), 3.4);
  } else if (id === 'crown') {
    const gold = hatCol(pal, 'hat', '#d9b23c'), n = 5, bw = r - l + 8;
    const velvet = new Path2D(); velvet.moveTo(l + 8, -20); velvet.bezierCurveTo(l, -70, cx - 30, -88, cx, -84); velvet.bezierCurveTo(cx + 30, -88, r, -70, r - 8, -20); velvet.closePath(); blob(c, velvet, hatCol(pal, 'velvet', '#9b1f2e'));
    const body = new Path2D(); body.moveTo(l - 2, 6); body.lineTo(l - 4, -30);
    for (let i = 0; i < n; i++) { const x0 = l - 4 + (bw * i) / n, x1 = l - 4 + (bw * (i + 1)) / n; body.lineTo(x0 + (x1 - x0) * 0.1, -32); body.lineTo((x0 + x1) / 2, -64 - (i % 2 === 0 ? 8 : 0)); body.lineTo(x1 - (x1 - x0) * 0.1, -32); }
    body.lineTo(r + 4, -30); body.lineTo(r + 2, 6); body.quadraticCurveTo(cx, 20, l - 2, 6); body.closePath();
    blob(c, body, gold);
    for (let i = 0; i < n; i++) { const x = l - 4 + (bw * (i + 0.5)) / n, y = -66 - (i % 2 === 0 ? 8 : 0); c.fillStyle = '#f4f0e0'; c.beginPath(); c.arc(x, y - 5, 6, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${x - 6} ${y - 5} a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0`), 2.4); }
    for (let i = 0; i < 3; i++) { const x = cx - 40 + i * 40 + (v ? 6 : 0); c.fillStyle = ['#c8321f', '#2a6bd1', '#c8321f'][i]; c.beginPath(); c.ellipse(x, -8, 8, 8, 0, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${x - 8} -8 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0`), 2.4); }
  } else if (id === 'bicorn') {
    const W = hw * 1.42, col = hatCol(pal, 'hat', '#1b1b21'), trim = hatCol(pal, 'gold', '#d9b23c');
    const p = new Path2D(); p.moveTo(cx - W, -8); p.bezierCurveTo(cx - W * 0.92, -50, cx - W * 0.5, -86, cx, -72); p.bezierCurveTo(cx + W * 0.5, -86, cx + W * 0.92, -50, cx + W, -8); p.bezierCurveTo(cx + W * 0.78, 12, cx + W * 0.4, 18, cx, 14); p.bezierCurveTo(cx - W * 0.4, 18, cx - W * 0.78, 12, cx - W, -8); p.closePath();
    blob(c, p, col);
    stroke(c, `M${cx - W + 10} -10 C${cx - W * 0.9 + 6} -44 ${cx - W * 0.5} -76 ${cx} -62 C${cx + W * 0.5} -76 ${cx + W * 0.9 - 6} -44 ${cx + W - 10} -10`, 3.2, trim);
    stroke(c, `M${cx - W * 0.7} 4 Q${cx} 22 ${cx + W * 0.7} 4`, 2, 'rgba(255,255,255,0.15)');
    const kx = cx + W * 0.62; c.fillStyle = '#c8321f'; c.beginPath(); c.arc(kx, -22, 15, 0, Math.PI * 2); c.fill(); c.fillStyle = '#f4f0e0'; c.beginPath(); c.arc(kx, -22, 10, 0, Math.PI * 2); c.fill(); c.fillStyle = '#2a4ea0'; c.beginPath(); c.arc(kx, -22, 5, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${kx - 15} -22 a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0`), 2.8);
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
function histBody(c: CanvasRenderingContext2D, h: HistSpec, P: Prof, tw: number, shift: number, hemY: number) {
  const pal = { ...(h.palette ?? {}), ...(h.colors ?? {}) }, nx = shift, sy = P.shY - 30;
  if (h.sash) {
    const sc = h.sash, p = new Path2D(); const x0 = nx - 72 * tw, y0 = sy - 4, x1 = nx + 118 * tw, y1 = hemY - 54;
    p.moveTo(x0 - 2, y0 - 30); p.lineTo(x0 + 34, y0 - 30); p.lineTo(x1 + 8, y1 - 18); p.lineTo(x1 - 34, y1 + 22); p.closePath();
    c.fillStyle = sc; c.fill(p); stroke(c, p, 3.4);
    stroke(c, `M${x0 + 12} ${y0 - 30} L${x1 - 14} ${y1 + 2}`, 1.8, 'rgba(0,0,0,0.25)');
    const bx = x1 - 14, by = y1 + 4; blob(c, new Path2D(`M${bx} ${by} l-26 -12 l4 24Z M${bx} ${by} l26 -12 l-4 24Z`), sc, 3.4); c.fillStyle = pal.gold ?? '#d9b23c'; c.beginPath(); c.arc(bx, by, 7, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${bx - 7} ${by} a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0`), 2.4);
  }
  const med = Array.isArray(h.medals) ? h.medals.length : h.medals ?? 0;
  for (let i = 0; i < med; i++) {
    const x = nx + (28 + i * 25) * tw, y = sy + 84 + (i % 2) * 6, rib = ['#c8321f', '#2a4ea0', '#2f7a3a', '#d9b23c'][i % 4];
    blob(c, new Path2D(`M${x - 8} ${y - 34} L${x + 8} ${y - 34} L${x + 9} ${y} L${x - 9} ${y}Z`), rib, 3);
    c.fillStyle = '#e1bf4c'; c.beginPath(); c.arc(x, y + 10, 11, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${x - 11} ${y + 10} a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0`), 3); stroke(c, new Path2D(`M${x - 5} ${y + 10} a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0`), 1.6, 'rgba(0,0,0,0.45)');
  }
}

// garment details (inside the torso clip: they are the garment surface, not stamped pieces)
function histDetails(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, hemY: number) {
  const nx = shift, sy = P.shY - 30, pal = O.palette ?? {}, gold = pal.gold ?? '#d9b23c', coat = O.torso ?? '#222';
  const lapel = (s: number, col: string, h = 130) => { const p = new Path2D(`M${nx + s * 26} ${sy - 6} L${nx + s * 64 * tw} ${sy + 6} L${nx + s * 58 * tw} ${sy + h} L${nx + s * 6} ${sy + h * 0.6}Z`); c.fillStyle = col; c.fill(p); stroke(c, p, 3.6); };
  const dots = (xs: number[], y0: number, n: number, dy: number, col = gold) => xs.forEach((x) => { for (let i = 0; i < n; i++) { c.fillStyle = col; c.beginPath(); c.arc(nx + x * tw, y0 + i * dy, 5.4, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx + x * tw - 5.4} ${y0 + i * dy} a5.4 5.4 0 1 0 10.8 0 a5.4 5.4 0 1 0 -10.8 0`), 1.8); } });
  const shirtV = (w: number, d: number, col = '#f6f4ee') => { c.fillStyle = col; c.beginPath(); c.moveTo(nx - w, sy - 6); c.lineTo(nx, sy + d); c.lineTo(nx + w, sy - 6); c.closePath(); c.fill(); stroke(c, `M${nx - w} ${sy - 6} L${nx} ${sy + d} L${nx + w} ${sy - 6}`, 3); };
  const bow = (col: string, dot?: string) => { const p = new Path2D(`M${nx} ${sy + 24} L${nx - 28} ${sy + 12} Q${nx - 32} ${sy + 28} ${nx - 28} ${sy + 42} Z M${nx} ${sy + 24} L${nx + 28} ${sy + 12} Q${nx + 32} ${sy + 28} ${nx + 28} ${sy + 42} Z`); c.fillStyle = col; c.fill(p); stroke(c, p, 3.4); if (dot) { c.fillStyle = dot; for (const [dx, dy] of [[-18, 20], [-18, 32], [18, 20], [18, 32], [-24, 26], [24, 26]]) { c.beginPath(); c.arc(nx + dx, sy + dy, 2.1, 0, Math.PI * 2); c.fill(); } } blob(c, new Path2D(`M${nx - 6} ${sy + 18} h12 v14 h-12Z`), col, 3); };
  const d = O.detail;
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

function torsoPath(P: Prof, o: Outfit, tw: number, shift: number, breath: number): { path: Path2D; hemY: number } {
  const hem = o.hem === 'jacket' ? (o.hemY ?? -372) : o.hem === 'tails' ? (o.hemY ?? -312) : o.hem === 'long' ? (o.hemY ?? -290) : o.hem === 'robe' ? (o.hemY ?? -70) : P.hipY + 18;
  const ch = P.chest * tw, bl = P.belly * tw, sx = (P.shX + 14) * tw, nk = 50 * (tw * 0.5 + 0.5);
  const sy = P.shY - 8, wy = P.hipY - 52, br = breath * 4;
  const hw = (o.hem === 'jacket' ? 118 : o.hem === 'tails' ? 116 : o.hem === 'long' ? 122 : o.hem === 'robe' ? 140 : 108) * tw;
  const p = new Path2D();
  p.moveTo(-nk + shift, sy - 28);
  p.bezierCurveTo(-sx * 0.6 + shift, sy - 24, -sx + shift, sy - 18, -sx + shift, sy + 22);       // shoulder slope + cap
  p.bezierCurveTo(-ch - 4 + shift, sy + 60, -ch + shift, wy - 40, -bl + shift, wy + 2 - br);        // chest to belly
  p.bezierCurveTo(-bl - 6 + shift, wy + 28, -hw + shift, hem - 40, -hw + shift, hem);
  if (o.hem === 'tails') { // tailcoat: two tail lobes with a cutaway front (the waistcoat / trousers show between)
    const ax = 0, ay = wy + 46;
    p.quadraticCurveTo(-hw * 0.78 + shift, hem + 12, -hw * 0.38 + shift, hem - 6);
    p.bezierCurveTo(-hw * 0.3 + shift, hem - 60, -26 * tw + shift, ay + 16, ax + shift, ay);
    p.bezierCurveTo(26 * tw + shift, ay + 16, hw * 0.3 + shift, hem - 60, hw * 0.38 + shift, hem - 6);
    p.quadraticCurveTo(hw * 0.78 + shift, hem + 12, hw + shift, hem);
  } else p.quadraticCurveTo(shift, hem + 16, hw + shift, hem);
  p.bezierCurveTo(hw + shift, hem - 40, bl + 6 + shift, wy + 28, bl + shift, wy + 2 - br);
  p.bezierCurveTo(ch + shift, wy - 40, ch + 4 + shift, sy + 60, sx + shift, sy + 22);
  p.bezierCurveTo(sx + shift, sy - 18, sx * 0.6 + shift, sy - 24, nk + shift, sy - 28);
  p.closePath();
  return { path: p, hemY: hem };
}

export function drawScratch(c: CanvasRenderingContext2D, kind: Kind, outfitId: string | undefined, head: HeadSt, body: BodySt, o2: { hatLift: number; hatRot: number; tilt: number; headOff: Vec; dx: number; dy: number; mirror: boolean; headOffY?: number; hist?: HistSpec; historicalRef?: unknown; outfitRaw?: string }) {
  const P = PROF[kind], H = kind === 'npc' ? histOf(outfitId, o2.historicalRef) : undefined, skin = P.skin;
  const HP = { ...(H?.palette ?? {}), ...(H?.colors ?? {}) };
  const O: Outfit = H ? { ...(H.garment || H.uniform || H.robe ? histOutfit(H) : outfitOf(outfitId === undefined || outfitId.startsWith('hist_') ? undefined : outfitId)), hat: H.hat, hatColors: HP } : outfitOf(outfitId);
  const tw = body.view === 1 ? 0.8 : 1, shift = body.view === 1 ? 6 : 0;
  c.save(); c.clearRect(0, 0, 1024, 1024);
  c.translate(512 + o2.dx, 1000 + o2.dy);
  if (body.rot) { c.translate(0, P.hipY); c.rotate(body.rot); c.translate(0, -P.hipY); }
  c.scale(1 + body.squash * 0.25, 1 - body.squash * 0.2);
  c.translate(0, body.bob);
  if (o2.mirror) c.scale(-1, 1);
  if (body.facing < 0 && body.view === 1) c.scale(-1, 1);

  const ph = (body.walk ?? 0) * Math.PI * 2, g = body.gait, walking = body.walk !== undefined;
  // ---- legs
  const legSide = (s: -1 | 1) => {
    const sw = walking ? Math.sin(ph + (s < 0 ? 0 : Math.PI)) * 0.5 * g : 0;
    const ext = s < 0 ? body.legL : body.legR;
    const hx = s * P.hipX * (body.view === 1 ? 0.7 : 1) + shift, spread = (body.legSpread ?? 0) * 60 * s;
    const hip: V = [hx, P.hipY + 6];
    const sit = body.sit;
    let knee: V = [hx + Math.sin(sw) * (P.hipY - P.kneeY) * 0.6 + spread * 0.4 + ext[0] * 0.1, P.kneeY + Math.abs(Math.sin(sw)) * -10];
    let ank: V = [knee[0] - Math.sin(sw * 0.4) * 18 + spread * 0.6, P.ankleY - Math.max(0, sw) * 70 * (walking ? 1 : 0) + ext[1] * 0.1];
    if (sit > 0.01) { knee = [lerp(knee[0], hx + body.facing * 130 * (body.view === 1 ? 1 : 0.2), sit), lerp(knee[1], P.hipY + 20, sit)]; ank = [lerp(ank[0], knee[0] + 8, sit), lerp(ank[1], P.ankleY + 10, sit)]; }
    return { hip, knee, ank, sw };
  };
  const LL = legSide(-1), LR = legSide(1);
  const trouser = O.trousers ?? '#e8e2d8';
  const bare = !O.trousers;
  const drawLeg = (L: ReturnType<typeof legSide>) => {
    if (bare) limb(c, [L.hip, L.knee, L.ank], P.legR, skin); else limb(c, [L.hip, L.knee, L.ank], P.legR, trouser);
    // shoe
    const fx = L.ank[0], fy = L.ank[1];
    const dir = body.view === 1 || walking ? 1 : 0;
    const shoeFill = O.shoe ?? skin;
    c.save(); c.translate(fx, fy + 6);
    const shoe = new Path2D(dir ? 'M-30 -10 Q-34 20 -20 30 Q10 38 50 32 Q70 28 62 12 Q40 4 24 -14 Z' : 'M-32 -8 Q-38 22 -18 34 Q0 40 18 34 Q38 22 32 -8 Z');
    blob(c, shoe, shoeFill); if (!O.shoe) stroke(c, dir ? 'M44 28 V34 M54 24 V30' : 'M-12 34 V38 M2 36 V40 M16 34 V38', 2);
    c.restore();
  };
  if (body.view === 1) { drawLeg(LR); drawLeg(LL); } else { drawLeg(LL); drawLeg(LR); }
  // pelvis block (trousers / shorts) joins the legs under the torso
  c.save(); const pelvis = new Path2D(); pelvis.moveTo(-P.hipX * tw - 46 + shift, P.hipY - 44); pelvis.lineTo(P.hipX * tw + 46 + shift, P.hipY - 44); pelvis.quadraticCurveTo(P.hipX * tw + 58 + shift, P.hipY + 30, P.hipX * tw + 28 + shift, P.hipY + 56); pelvis.lineTo(-P.hipX * tw - 28 + shift, P.hipY + 56); pelvis.quadraticCurveTo(-P.hipX * tw - 58 + shift, P.hipY + 30, -P.hipX * tw - 46 + shift, P.hipY - 44); pelvis.closePath();
  blob(c, pelvis, bare ? '#d8d8d8' : trouser); c.restore();

  if (O.under) { c.save(); const vy = P.hipY - 52; blob(c, new Path2D(`M${-54 * tw + shift} ${vy - 30} L${54 * tw + shift} ${vy - 30} L${50 * tw + shift} ${vy + 40} L${shift} ${vy + 76} L${-50 * tw + shift} ${vy + 40}Z`), O.under, 4); c.restore(); }
  // ---- upper body frame (lean about the hip)
  c.save(); c.translate(0, P.hipY); c.rotate(body.lean + body.sway * 0.02); c.translate(0, -P.hipY);
  const hang = (side: -1 | 1) => { // shoulder joints (3/4: near = left, far = right)
    const k = body.view === 1 ? (side < 0 ? 0.9 : 0.62) : 1;
    return [side * P.shX * k + (body.view === 1 ? 4 : 0), P.shY] as V;
  };
  // inverse of the upper-body transform for world-space hand targets
  const inv = (p: V): V => { const a = -(body.lean + body.sway * 0.02), dx = p[0], dy = p[1] - P.hipY; return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a) + P.hipY]; };
  const armPose = (side: -1 | 1) => {
    const cmd = side < 0 ? body.armL : body.armR, sh = hang(side);
    let el: V, wr: V;
    if (cmd.hand) {
      const r = ik(sh, inv([cmd.hand[0], cmd.hand[1]]), P.l1, P.l2, side * (cmd.elbow >= 0 ? 1 : -1) * -1, cmd.stretch);
      el = r.el; wr = r.end;
    } else {
      let [o, f] = cmd.fk ? [cmd.fk[0], cmd.fk[0] - cmd.fk[1]] : [0, 0];
      let a1 = side * (o + 0.07), a2 = side * (f + 0.035);
      if (walking && !cmd.fk) { const sw = Math.sin(ph + (side < 0 ? Math.PI : 0)) * 0.42 * g; a1 += sw * (body.view === 1 ? 1 : 0.2); a2 += sw * (body.view === 1 ? 1.4 : 0.2) + 0.1; }
      const d1 = fromDown(a1, P.l1); el = [sh[0] + d1[0], sh[1] + d1[1]]; const d2 = fromDown(a2, P.l2); wr = [el[0] + d2[0], el[1] + d2[1]];
    }
    return { sh, el, wr };
  };
  const AL = armPose(-1), AR = armPose(1);
  const sleeve = O.sleeve ?? skin;
  const drawArm = (A: ReturnType<typeof armPose>, side: -1 | 1) => {
    const cmd = side < 0 ? body.armL : body.armR;
    void cmd;
    const colorAt = (t: number) => {
      if (O.sleeveStripe) { const u = Math.floor(t * 34 / 3); return u % 2 === 0 ? sleeve : O.sleeveStripe; }
      for (const b of O.bands ?? []) if (Math.abs(t - b.t) < b.w / 2 / (P.l1 + P.l2) * 1.6) return b.color;
      return sleeve;
    };
    const r = P.armR;
    const armShape = limb(c, [A.sh, A.el, A.wr], [r[0] + 1, r[1], r[2] - 1], sleeve, { colorAt });
    if (O.grime) grime(c, armShape, 3 + side, -300, 300);
    const ang = Math.atan2(A.wr[0] - A.el[0], A.wr[1] - A.el[1]);
    hand(c, A.wr, ang, side, side < 0 ? body.gestL : body.gestR, skin, kind === 'npc' ? 0.9 : 1);
    // epaulette (captain)
    if (O.detail === 'captain' || O.epaulette) { c.save(); c.translate(A.sh[0] + side * 2, A.sh[1] - 18); c.rotate(side * 0.28); blob(c, new Path2D('M-22 -6 H22 V8 H-22Z'), O.epaulette ?? '#d9b23c', 3.4); c.restore(); }
  };
  // far arm first (3/4), torso, then the near arm / both in front view
  const farSide: -1 | 1 = 1;
  if (body.view === 1) drawArm(AR, farSide);
  // neck
  { const nk = limb(c, [[0, P.shY - 10], [0, P.neckY + 6]], [48, 44], skin); void nk; }
  // torso
  const T = torsoPath(P, O, tw, shift, body.breath);
  blob(c, T.path, O.torso ?? skin);
  c.save(); c.clip(T.path);
  if (!O.torso) { // bare torso: belly + chest lines (sheet): nipples, belly button, waist band
    stroke(c, `M${-48 + shift} -516 q10 4 22 0 M${26 + shift} -516 q10 4 22 0`, 2); stroke(c, `M${shift - 4} -470 q4 6 8 0`, 2);
  }
  if (O.stripe) { c.fillStyle = O.stripe; for (let y = P.shY - 20; y < T.hemY + 20; y += 22) c.fillRect(-200, y, 400, 9); }
  if (O.grime) grime(c, T.path, 7, -230, 230);
  details(c, O, P, tw, shift, T.hemY, body.view);
  if (H) histBody(c, H, P, tw, shift, T.hemY);
  c.restore();
  stroke(c, T.path, PAD * 2);
  if (O.detail === 'overalls') overallsLower(c, O, P, tw, shift, body.view);
  if (O.hem === 'jacket' || O.hem === 'shirt') { /* hem line */ }
  if (body.view !== 1) drawArm(AL, -1); else drawArm(AL, -1);
  if (body.view !== 1) drawArm(AR, 1);

  // ---- head
  const drawHead = () => {
    c.save(); c.translate(o2.headOff[0] + shift * 0.5, P.neckY + o2.headOff[1]); c.rotate(o2.tilt);
    c.scale(P.headS, P.headS);
    const hv = head.yaw === 1 ? 1 : 0;
    if (H && kind === 'npc' && head.yaw !== 2 && H.hair === 'wig') histHair(c, 'wig', HP, kind, hv, true);
    if (kind === 'npc') headNpc(c, head); else headWojak(c, head);
    if (H && kind === 'npc' && head.yaw !== 2) {
      if (H.beard) histBeard(c, H.beard, HP, kind, hv, head);
      if (H.moustache) histMoustache(c, H.moustache, HP, hv);
      if (H.hair) histHair(c, H.hair, HP, kind, hv, false);
      if (H.glasses) histGlasses(c, H.glasses, HP, kind, hv);
    } else if (H && head.yaw === 2 && H.hair) histHair(c, H.hair, HP, kind, 0, false);
    // costume collar details that overlap the chin are drawn by the torso; hat on top
    drawHat(c, O, head, kind, o2.hatLift, o2.hatRot);
    c.restore();
  };
  drawHead();
  if (body.handsFront) { /* arms already drawn; face-covering gestures handled by pose targets */ }
  c.restore(); // upper body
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
  const den = O.trousers ?? '#3f5f8f', dark = 'rgba(10,20,50,0.35)', bt = view === 2 ? P.hipY - 90 : P.shY + 46, wy = P.hipY - 36, by = P.hipY + 40, nx = shift;
  const side = (s: number) => [`${nx + s * 56 * tw} ${bt}`, `${nx + s * 60 * tw} ${wy - 40}`];
  const open = new Path2D();
  open.moveTo(nx - 46 * tw, bt); open.lineTo(nx - 60 * tw, wy - 46); open.bezierCurveTo(nx - 62 * tw, wy - 26, nx - 124 * tw, wy - 34, nx - 118 * tw, wy + 6); open.lineTo(nx - 112 * tw, by);
  const fill = new Path2D(); fill.addPath(open); fill.lineTo(nx + 112 * tw, by); fill.lineTo(nx + 118 * tw, wy + 6); fill.bezierCurveTo(nx + 124 * tw, wy - 34, nx + 62 * tw, wy - 26, nx + 60 * tw, wy - 46); fill.lineTo(nx + 46 * tw, bt); fill.closePath();
  void side;
  c.fillStyle = den; c.fill(fill);
  c.save(); c.clip(fill);
  c.setLineDash([7, 5]); stroke(c, `M${nx - 38 * tw} ${bt + 8} L${nx - 52 * tw} ${wy - 44} M${nx + 38 * tw} ${bt + 8} L${nx + 52 * tw} ${wy - 44}`, 1.8, 'rgba(235,200,120,0.7)', 'butt'); c.setLineDash([]);
  if (view !== 2) { const pk = new Path2D(); pk.roundRect(nx - 26 * tw, bt + 28, 52 * tw, 40, 6); c.setLineDash([6, 4]); stroke(c, pk, 2, 'rgba(235,200,120,0.75)', 'butt'); c.setLineDash([]); stroke(c, `M${nx - 26 * tw} ${bt + 28} h${52 * tw}`, 2.6, dark); }
  stroke(c, `M${nx} ${wy + 10} V${by}`, 2, dark);
  grime(c, fill, 3, -200, 200);
  c.restore();
  c.lineWidth = PAD * 2; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke(open); c.stroke(new Path2D(`M${nx - 46 * tw} ${bt} H${nx + 46 * tw}`));
  const right = new Path2D(); right.moveTo(nx + 46 * tw, bt); right.lineTo(nx + 60 * tw, wy - 46); right.bezierCurveTo(nx + 62 * tw, wy - 26, nx + 124 * tw, wy - 34, nx + 118 * tw, wy + 6); right.lineTo(nx + 112 * tw, by); c.stroke(right);
  if (view !== 2) for (const s of [-1, 1]) { c.fillStyle = '#d2ae52'; c.beginPath(); c.arc(nx + s * 38 * tw, bt + 10, 7, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D(`M${nx + s * 38 * tw - 7} ${bt + 10} a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0`), 2.4); }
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
  } else histDetails(c, O, P, tw, shift, hemY);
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
  drawScratch(c, kind, outfit, head, body, { hatLift: p.hatLift ?? 0, hatRot: p.hatRot ?? 0, tilt: R.head.tilt, headOff: R.headOff, dx: R.dx, dy: R.dy, mirror: R.mirror, historicalRef: (spec as { historical?: unknown }).historical });
}
export const drawWojak = drawChar;
