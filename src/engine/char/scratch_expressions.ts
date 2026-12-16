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

function headWojak(c: CanvasRenderingContext2D, st: HeadSt) {
  const yaw = st.yaw; // 0 front, 1 three-quarter (facing +x), 2 back
  const S = clamp(1 - st.squash * 0.12, 0.8, 1.2);
  c.save(); c.scale(1 + st.squash * 0.1, S);
  const skin = '#fff';
  const m: St2 = { ...st, mouth: exprMouth(st) };
  if (yaw === 2) { headBack(c, skin); c.restore(); return; }
  if (yaw === 0) { headWojakFront(c, st, m); c.restore(); return; }
  head34(c, st, skin, m); c.restore();
}

// ---- back of head (yaw 2): plain skull + nape, tiny neck crease. Neck stub overlaps the body neck so the join has no seam.
const HLW = 4.4;
function headBack(c: CanvasRenderingContext2D, skin: string) {
  const neck = new Path2D('M-49 -46 C-50 -12 -58 8 -100 22 C-112 30 -112 44 -100 46 L100 46 C112 44 112 30 100 22 C58 8 50 -12 49 -46 Z');
  c.fillStyle = skin; c.fill(neck); stroke(c, 'M-49 -46 C-50 -12 -58 8 -112 20', HLW); stroke(c, 'M49 -46 C50 -12 58 8 112 20', HLW);
  const sk = new Path2D('M-2 -258 C54 -260 98 -228 104 -170 C108 -134 102 -104 92 -80 C84 -62 70 -50 52 -41 C30 -34 -30 -34 -52 -42 C-70 -50 -86 -64 -94 -84 C-104 -108 -108 -140 -104 -170 C-98 -226 -56 -257 -2 -258Z');
  c.fillStyle = skin; c.fill(sk); c.lineJoin = 'round'; stroke(c, sk, HLW);
  stroke(c, 'M-15 -74 Q0 -79 15 -74', 2.2); stroke(c, 'M1 -36 L1 -14', 2);
}

// ---- three-quarter head (yaw 1, facing +x). Authored in sheet-grid units (K local units per grid unit) around the neck centre / chin line;
// skull + nape are one closed shape, the jaw is an open line over it (the neck/back-of-head region has no line between them, as on the sheet).
const K34 = 0.416, OX34 = 440, OY34 = 650;
const g34 = (x: number, y: number): V => [(x - OX34) * K34, (y - OY34) * K34];
function head34(c: CanvasRenderingContext2D, st: HeadSt, skin: string, m: HeadSt) {
  const dir = 'M250 690 C268 650 290 590 292 530 C294 470 262 430 242 372 C220 316 216 264 228 214 C240 150 276 100 328 66 C376 38 430 28 484 28 C560 28 632 52 684 118 C724 172 744 240 750 312 C754 366 760 402 752 436 C746 474 742 516 726 548 C712 578 696 598 680 616 C656 640 624 652 590 656 C558 660 528 652 500 640';
  c.save(); c.translate(-OX34 * K34, -OY34 * K34); c.scale(K34, K34);
  const fillP = new Path2D(dir + ' C520 670 560 700 640 706 C690 712 730 740 760 770 L140 770 C190 750 240 730 250 690 Z');
  c.fillStyle = skin; c.fill(fillP);
  const lw = HLW / K34;
  stroke(c, dir, lw); stroke(c, 'M250 690 C244 710 228 724 200 736', lw); // nape runs on into the trapezius
  stroke(c, 'M500 640 C468 620 428 590 398 558 C366 522 350 488 346 446 C344 424 346 410 349 398', lw * 0.8); // jaw / cheek line
  stroke(c, 'M598 652 C598 672 606 690 640 702 C686 714 724 738 758 772', lw * 0.9); // throat + trapezius
  stroke(c, 'M360 528 C354 550 356 572 358 590', 2.2 / K34); // neck tendon
  stroke(c, 'M526 668 C532 682 538 692 544 700', 2.2 / K34); // collar notch
  c.restore();
  // brow wrinkles following the form
  stroke(c, 'M-6 -192 C14 -198 28 -194 46 -197 C66 -198 82 -190 96 -183', 2.3); stroke(c, 'M-24 -170 C-6 -176 14 -182 40 -178 C62 -176 80 -176 92 -172', 2.6); stroke(c, 'M-4 -158 C12 -163 28 -161 40 -156', 2); stroke(c, 'M78 -160 C86 -163 94 -160 100 -153', 1.8);
  const br = exprBrows(st, 'wojak');
  eyeBags(c, 17, -129, 1, st); eyeBags(c, 97, -127, -1, st);
  eye(c, 17, -129, 19, 8.5, st, 'wojak', -1); eye(c, 97, -127, 14, 7.5, st, 'wojak', 1, true);
  brow(c, 13, -158 - br.l[0] - st.brow - st.browL[0], 26, br.l[1] + st.browL[1], br.lw, 'wojak'); brow(c, 92, -157 - br.r[0] - st.brow - st.browR[0], 19, br.r[1] + st.browR[1], br.lw, 'wojak');
  // nose (bridge + hook + nostril dot) and nasolabial fold, drawn inside the face like the sheet
  stroke(c, 'M46 -81 C36 -82 31 -77 33 -72 C35 -67 41 -66 44 -66', 3.2); c.fillStyle = INK; c.beginPath(); c.arc(58, -68, 1.9, 0, Math.PI * 2); c.fill();
  stroke(c, 'M76 -112 C82 -102 92 -94 88 -78 C87 -72 82 -66 76 -64', 3.2);
  mouth(c, 57, -42, m, 'wojak', 0);
  extrasW(c, st, 1);
}
// ------------------------------------------------------------------------------------------------ front head (yaw 0): hand-authored from the sheet's front panel
// Units: head-local, chin line = 0, y up = negative, centre x = 0. Control points are read off a measurement grid of the sheet's front head (1 sheet px = 1.96u):
// the head is 245u tall to the crown and 180u at its widest (temples y=-150..-126), pinches to a 126u cheek/neck at y=-30 and flares into the trapezius below the jaw.
const lineP = (a: V[], n = 40): Path2D => { const sp = samples(a, n), p = new Path2D(); sp.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); return p; };
const hfLine = (c: CanvasRenderingContext2D, a: V[], lw: number, col = INK, n = 40) => stroke(c, lineP(a, n), lw, col);

function headWojakFront(c: CanvasRenderingContext2D, st: HeadSt, m: HeadSt) {
  const skin = '#fff';
  // ---- ONE silhouette: dome skull, lumpy temples, cheeks sweeping into a short thick neck and the trapezius slope. The jaw is an inner line, as on the sheet.
  const sil = samples([
    [-134, 48], [-118, 32], [-103, 23], [-91, 15], [-79, 7], [-73, -1], [-69, -9], [-67, -17], [-63, -28], [-63, -40], [-67, -48], [-73, -56], [-77, -68], [-83, -79], [-85, -87], [-85, -95], [-83, -103], [-85, -111], [-89, -119], [-89, -130], [-89, -154], [-87, -166], [-85, -181], [-79, -193], [-77, -205], [-69, -217], [-59, -228], [-42, -236], [-22, -243], [0, -244],
    [22, -242], [40, -236], [54, -228], [62, -217], [72, -205], [76, -193], [80, -181], [82, -165], [86, -150], [86, -122], [82, -114], [80, -107], [82, -99], [82, -87], [80, -79], [76, -68], [68, -56], [60, -44], [60, -28], [62, -17], [64, -9], [68, -1], [74, 7], [84, 15], [102, 24], [115, 31], [123, 39], [134, 48],
  ], 190);
  const open = new Path2D(); sil.forEach((q, i) => (i ? open.lineTo(q[0], q[1]) : open.moveTo(q[0], q[1])));
  const fillP = new Path2D(open); fillP.lineTo(128, 58); fillP.lineTo(-128, 58); fillP.closePath();
  c.fillStyle = skin; c.fill(fillP);
  stroke(c, open, 3.8);
  // jaw sweep / chin crease (inner line under the mouth, free ends inside the cheeks)
  hfLine(c, [[-50, -27], [-40, -14], [-20, -6], [2, -3], [24, -6], [40, -14], [49, -27]], 3.4);
  // neck tendons
  hfLine(c, [[-40, 10], [-52, 22], [-62, 34]], 2); hfLine(c, [[38, 12], [50, 24], [60, 36]], 2);
  // forehead wrinkles (sketchy, lift with the brows)
  c.save(); c.translate(0, -(st.brow ?? 0) * 0.35);
  hfLine(c, [[-52, -181], [-36, -186], [-14, -184], [10, -187], [30, -183], [48, -180]], 1.8);
  hfLine(c, [[-58, -165], [-42, -170], [-22, -175], [-2, -173], [18, -176], [38, -171], [52, -166]], 2.7);
  c.restore();
  // brows + eyes + bags + mouth + extras: the expression system (eye/brow/mouth/eyeBags/extrasW) owns these
  const br = exprBrows(st, 'wojak');
  eyeBags(c, -43, -125.5, 1, st); eyeBags(c, 40.5, -125.5, -1, st);
  brow(c, -45, -153 - br.l[0] - st.brow - st.browL[0], 27, br.l[1] + st.browL[1], br.lw, 'wojak'); brow(c, 43, -153 - br.r[0] - st.brow - st.browR[0], 27, br.r[1] + st.browR[1], br.lw, 'wojak');
  stroke(c, `M-22 ${-148 - br.l[0] * 0.3} Q-19.5 -142 -19 -135`, 2); stroke(c, `M22 ${-148 - br.r[0] * 0.3} Q19.5 -142 19 -135`, 2);
  eye(c, -43, -125.5, 19, 7.8, st, 'wojak', -1); eye(c, 40.5, -125.5, 19, 7.8, st, 'wojak', 1);
  wNose(c);
  mouth(c, 0, -42, m, 'wojak');
  extrasW(c, st, 0);
}
function wNose(c: CanvasRenderingContext2D) {
  // big natural bulbous nose, near-parallel bridge flaring into the nostril wings; base left as broken dashes
  hfLine(c, [[-12, -105], [-19, -94], [-27, -82], [-27, -72], [-20, -66], [-11, -65]], 3, INK, 30);
  hfLine(c, [[13, -105], [21, -94], [28, -82], [27, -72], [21, -65]], 3, INK, 30);
  hfLine(c, [[-8, -65.5], [-3, -65.5]], 2.4); hfLine(c, [[6, -65], [12, -65]], 2.4);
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

function nose(c: CanvasRenderingContext2D, x: number, s: number) {
  stroke(c, `M${x - 8} -128 Q${x - 13} -100 ${x - 19} -80 Q${x - 22} -68 ${x - 8} -68 Q${x} -62 ${x + 9} -69`, 3.4);
  stroke(c, `M${x + 8} -128 Q${x + 12} -100 ${x + 19} -80 Q${x + 24} -70 ${x + 11} -68`, 3.4);
  c.fillStyle = INK; c.beginPath(); c.arc(x - 8, -70, 2.4, 0, Math.PI * 2); c.arc(x + 10, -70, 2.4, 0, Math.PI * 2); c.fill();
}
// ---- extras: sweat, tears, blush, stubble, anger veins, wrinkles ------------------------------------------------------------------------------
function cubicAt(p: number[], t: number): V { const u = 1 - t; return [u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6], u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7]]; }
const JAW: Record<number, number[][]> = {
  0: [[0, 0, -30, 0, -53, -14, -65, -37], [-65, -37, -87, -72, -98, -113, -98, -150], [0, 0, 30, 0, 50, -14, 63, -36], [63, -36, 85, -70, 97, -110, 98, -145]],
  1: [[4, 0, -46, 0, -82, -30, -98, -80], [-98, -80, -108, -108, -108, -140, -104, -166], [4, 0, 30, 0, 60, -7, 78, -23], [78, -23, 96, -42, 102, -60, 106, -78]],
};
function dropShape(c: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  const p = new Path2D(); p.moveTo(0, -15); p.bezierCurveTo(3, -7, 9, -1, 9, 4); p.bezierCurveTo(9, 10, 4.5, 13, 0, 13); p.bezierCurveTo(-4.5, 13, -9, 10, -9, 4); p.bezierCurveTo(-9, -1, -3, -7, 0, -15); p.closePath();
  c.fillStyle = '#b7dcf3'; c.fill(p); c.lineWidth = 2.2 / s; c.strokeStyle = '#3d7fb4'; c.lineJoin = 'round'; c.stroke(p);
  c.fillStyle = '#f4fbff'; c.beginPath(); c.ellipse(-3, 4, 1.6, 3.4, 0.25, 0, Math.PI * 2); c.fill();
  c.restore();
}

function polyFrom(segs: number[][], n: number, map: (x: number, y: number) => V = (x, y) => [x, y]): V[] { const out: V[] = []; for (const sg of segs) for (let i = 0; i < n; i++) { const [x, y] = cubicAt(sg, i / n); out.push(map(x, y)); } const l = segs[segs.length - 1]; out.push(map(l[6], l[7])); return out; }
const BEARDF: V[] = samples([[-85, -103], [-84, -92], [-80, -80], [-72, -66], [-64, -52], [-58, -40], [-51, -28], [-42, -16], [-24, -8], [2, -4], [26, -8], [42, -16], [51, -28], [58, -40], [64, -52], [72, -66], [80, -80], [84, -92], [85, -103]], 120);
const BEARD34: V[] = polyFrom([[726, 548, 712, 578, 696, 598, 680, 616], [680, 616, 656, 640, 624, 652, 590, 656], [590, 656, 558, 660, 528, 652, 500, 640], [500, 640, 468, 620, 428, 590, 398, 558], [398, 558, 366, 522, 350, 488, 346, 446]], 16, (x, y) => [(x - OX34) * K34, (y - OY34) * K34]);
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
  const yaw = st.yaw, top = kind === 'npc' ? -268 : -258, sh = yaw === 1 ? 20 : 0, hw = kind === 'npc' ? 104 : 96;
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
    limb(c, [A.sh, A.el, A.wr], [r[0] + 1, r[1], r[2] - 1], sleeve, { colorAt });
    const ang = Math.atan2(A.wr[0] - A.el[0], A.wr[1] - A.el[1]);
    hand(c, A.wr, ang, side, side < 0 ? body.gestL : body.gestR, skin, kind === 'npc' ? 0.9 : 1);
    // epaulette (captain)
    if (O.detail === 'captain') { c.save(); c.translate(A.sh[0] + side * 2, A.sh[1] - 18); c.rotate(side * 0.28); blob(c, new Path2D('M-22 -6 H22 V8 H-22Z'), '#d9b23c', 3.4); c.restore(); }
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
  if (O.hem === 'jacket' || O.hem === 'shirt') { /* hem line */ }
  if (body.view !== 1) drawArm(AL, -1); else drawArm(AL, -1);
  if (body.view !== 1) drawArm(AR, 1);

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
