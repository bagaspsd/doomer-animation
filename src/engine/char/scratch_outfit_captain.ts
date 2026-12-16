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

// ---- captain's peaked cap. Origin = bottom-centre of the band on the forehead (head-local), y up is negative. Drawn level in the head frame (so it tilts with the head).
const GOLD = '#d9b23c', GOLD_D = '#a98825', NAVY_D = '#17214d';
function captainCap(c: CanvasRenderingContext2D, yaw: number, hw: number) {
  const w = hw + 8;                 // band half-width: a little wider than the skull so it reads as a cylinder around the head
  const bh = 28;                     // band height
  const f = yaw === 1;               // three-quarter: cylinder turned toward +x, visor projects to +x
  const cx = f ? -2 : 0, wl = f ? w + 4 : w, wr = f ? w + 2 : w;
  const dip = f ? 17 : 7;            // how far the near rim bows downward (perspective of the band ellipse)
  const fx = f ? 40 : 0;             // x of the lowest point of the near rim
  const L = cx - wl, R = cx + wr;
  // rim curve (bottom edge of band) and its parallel (top edge of band)
  const rim = (dy: number) => `M${L} ${dy - 2} C${L + (fx - L) * 0.5} ${dy + dip} ${fx + (R - fx) * 0.5} ${dy + dip} ${R} ${dy - 2}`;
  const rimRev = (dy: number) => `C${fx + (R - fx) * 0.5} ${dy + dip} ${L + (fx - L) * 0.5} ${dy + dip} ${L} ${dy - 2}`;
  // 1. crown (white): flares out past the band then domes up; the back half of its top rim is just the dome outline
  const ch = 60, flare = 8;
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
  if (!o.hat) return;
  const yaw = st.yaw, top = kind === 'npc' ? -268 : -258, sh = yaw === 1 ? 6 : 0, hw = kind === 'npc' ? 104 : 96;
  c.save(); c.translate(sh, top + 62 - lift); c.rotate(rot);
  const pal = o.hatColors ?? {};
  if (o.hat === 'captain') {
    c.translate(0, -6); captainCap(c, yaw, hw);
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
    const sh = limb(c, [A.sh, A.el, A.wr], [r[0] + 1, r[1], r[2] - 1], sleeve, { colorAt: O.detail === 'captain' ? undefined : colorAt });
    if (O.detail === 'captain') sleeveStripes(c, [A.sh, A.el, A.wr], [r[0] + 1, r[1], r[2] - 1], sh, (O.bands ?? []).length || 3);
    const ang = Math.atan2(A.wr[0] - A.el[0], A.wr[1] - A.el[1]);
    hand(c, A.wr, ang, side, side < 0 ? body.gestL : body.gestR, skin, kind === 'npc' ? 0.9 : 1);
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
  details(c, O, P, tw, shift, T.hemY, body.view);
  c.restore();
  stroke(c, T.path, PAD * 2);
  if (O.detail === 'captain') captainCollar(c, P, tw, shift, body.view);
  if (O.hem === 'jacket' || O.hem === 'shirt') { /* hem line */ }
  if (body.view !== 1) drawArm(AL, -1); else drawArm(AL, -1);
  if (body.view !== 1) drawArm(AR, 1);
  if (O.detail === 'captain') { epaulette(c, AL.sh, -1, tw); epaulette(c, AR.sh, 1, tw); }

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


// ---- captain: shirt collar band + wings + black tie (drawn over the torso's top edge so the neck/collar join is clean). Positions from the torso anchors (P.shY, neck centre).
function captainCollar(c: CanvasRenderingContext2D, P: Prof, tw: number, shift: number, view: number) {
  const sy = P.shY - 30, nx = shift * 0.5, back = view === 2, f3 = view === 1, cx = nx + (f3 ? 8 : 0), sw = f3 ? 0.8 : 1;
  const top = sy - 18; // top of the stand collar (hidden behind the jaw)
  if (back) {
    blob(c, new Path2D(`M${nx - 46} ${sy + 4} Q${nx} ${sy + 14} ${nx + 46} ${sy + 4} L${nx + 44} ${top - 4} Q${nx} ${top + 8} ${nx - 44} ${top - 4}Z`), '#1e2c63', 4);
    stroke(c, `M${nx - 42} ${top} Q${nx} ${top + 11} ${nx + 42} ${top}`, 3, '#f6f4ee');
    return;
  }
  // stand collar band wraps the neck
  blob(c, new Path2D(`M${nx - 46} ${sy + 2} Q${nx} ${sy + 14} ${nx + 46} ${sy + 2} L${nx + 44} ${top} Q${nx} ${top + 12} ${nx - 44} ${top}Z`), '#f6f4ee', 4);
  // collar wings (shirt points) lying on the chest inside the lapel V
  for (const s of [-1, 1]) {
    const k = s > 0 ? sw : 1, X = (v: number) => cx + s * v * k;
    blob(c, new Path2D(`M${X(46)} ${sy + 2} L${X(8)} ${sy - 12} L${X(14)} ${sy + 44} Q${X(30)} ${sy + 30} ${X(50)} ${sy + 12}Z`), '#f6f4ee', 3.6);
  }
  // tie: knot + blade down the shirt V
  blob(c, new Path2D(`M${cx - 11} ${sy - 10} Q${cx} ${sy - 14} ${cx + 11} ${sy - 10} L${cx + 8} ${sy + 12} Q${cx} ${sy + 16} ${cx - 8} ${sy + 12}Z`), '#14141a', 3.2);
  blob(c, new Path2D(`M${cx - 7} ${sy + 12} L${cx + 7} ${sy + 12} L${cx + 13} ${sy + 88} L${cx} ${sy + 106} L${cx - 13} ${sy + 88}Z`), '#14141a', 3.2);
}

// ---- captain sleeve: three gold cuff stripes that wrap the forearm (curved bands clipped to the sleeve shape, ending at the wrist)
function sleeveStripes(c: CanvasRenderingContext2D, pts: V[], radii: number[], shape: Path2D, n = 3) {
  const sp = samples(pts, 34), N = sp.length;
  const rAt = (t: number) => { const u = t * (radii.length - 1), i = Math.min(Math.floor(u), radii.length - 2); return lerp(radii[i], radii[i + 1], u - i); };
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
function epaulette(c: CanvasRenderingContext2D, sh: V, side: number, tw: number) {
  c.save(); c.translate(sh[0] - side * 2 * tw, sh[1] - 24); c.rotate(side * 0.24); c.scale(tw > 0.9 ? 1 : 0.8, 1);
  blob(c, new Path2D('M-26 -8 Q-30 0 -26 8 L20 10 Q32 0 20 -10Z'), GOLD, 3.4);
  stroke(c, 'M-14 -7 L-14 8 M-3 -8 L-3 9 M8 -9 L8 10', 2, GOLD_D, 'butt');
  c.fillStyle = '#f2dc8a'; c.beginPath(); c.arc(-21, 0, 3.4, 0, Math.PI * 2); c.fill(); stroke(c, new Path2D('M-24.4 0 a3.4 3.4 0 1 0 6.8 0 a3.4 3.4 0 1 0 -6.8 0'), 1.6);
  c.restore();
}

function details(c: CanvasRenderingContext2D, O: Outfit, P: Prof, tw: number, shift: number, hemY: number, view: number) {
  const nx = shift, sy = P.shY - 30;
  if (O.detail === 'captain') {
    const back = view === 2, f3 = view === 1;
    const cx = nx + (f3 ? 10 : 0), sw = f3 ? 0.8 : 1, hw = 118 * tw;
    const navy = O.torso ?? '#1e2c63';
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
    const v = new Path2D(`M${cx - 38 * sw} ${sy - 12} L${cx} ${sy + 134} L${cx + 38 * sw} ${sy - 12}Z`);
    c.fillStyle = '#f6f4ee'; c.fill(v);
    // double-breasted peak lapels: one closed shape per side
    const lap = (s: number) => {
      const k = s > 0 ? sw : 1;   // far lapel foreshortened in 3/4
      const p = new Path2D(); const X = (v2: number) => cx + s * v2 * k;
      p.moveTo(X(48), sy + 16); p.lineTo(X(78), sy - 6); p.quadraticCurveTo(X(76), sy + 52, X(60), sy + 116);
      p.lineTo(X(5), sy + 136); p.lineTo(X(28), sy - 8); p.closePath();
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
