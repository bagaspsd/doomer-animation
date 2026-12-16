// Emote marks for the traced characters: sweat drops, sweat spray, anger veins, shock lines, hearts, ZZZ, sparkles (+ ! and ?).
// ROUND 9, role 12.
//
// What is traced and what is authored (honest split):
//  - sweat drops and the anger-vein burst are the SHEET'S OWN marks (potrace-fitted from the worried / angry heads of
//    white_wojak_sheet.png, data/marks_traced.ts): the blue "b"-shaped drops at their sheet positions around the head, the pink-brown
//    three-arc burst on the forehead.
//  - shock lines, hearts, ZZZ, sparkles, ! and ? are authored in the same thin even ink line (5 units = 2.4 px x 2.05).
// Every mark is a pure function of (kind, t, opts): no state, no Math.random (a seeded hash), so a render is repeatable at any frame.
// Frame: char units, (x, y) = the HEAD CENTRE, `r` = head radius (default 105 units ~ the sheet head half width x 1.1). The marks lay
// themselves out around that circle. `intensity` 0..1 fades/shrinks them in and out (drive it from the film's timeline).
import { SHEET_BURST, SHEET_DROPS } from './data/marks_traced';

export type MarkKind = 'sweat' | 'sweatSpray' | 'anger' | 'veins' | 'shock' | 'hearts' | 'zzz' | 'sparkles' | 'exclaim' | 'question' | 'note' | 'dots' | 'bulb';
export const MARK_KINDS: MarkKind[] = ['sweat', 'sweatSpray', 'anger', 'veins', 'shock', 'hearts', 'zzz', 'sparkles', 'exclaim', 'question', 'note', 'dots', 'bulb'];

export interface MarkOpts {
  r?: number; // head radius, units (default 105)
  scale?: number; // overall mark scale
  ink?: string; // default #111111
  lw?: number; // ink line weight (default 5; raise for far shots)
  seed?: number;
  intensity?: number; // 0..1 master fade/size
  still?: boolean; // true = the sheet arrangement frozen (sweat: exactly the worried head's drops); false = animated
  flip?: boolean; // mirror horizontally about the head (a head turned to the left)
  rate?: number; // animation speed multiplier
  drop?: string; // sweat drop colour (default the sheet's blue)
  veinColor?: string; // default a redder tone of the sheet's pink-brown (#9a5a64, faint)
}
export const DROP_BLUE = '#6ea3cc';
export const VEIN_RED = '#b4424e';
const INK = '#111111';
const TAU = Math.PI * 2;
/** the expression heads on the sheet are 1.54x the turnaround head; the traced marks are in sheet-expression units, the library heads are normalised */
const NORM = 1 / 1.5417;

type O = Required<MarkOpts>;

/** deterministic hash -> [0,1) */
function rnd(seed: number, i: number): number {
  let h = (Math.imul(seed + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const frac = (v: number) => v - Math.floor(v);
/** loop envelope: 0 -> 1 -> 0 across one cycle (fast in, slow out) */
const env = (u: number, a = 0.12, b = 0.7) => smooth(u / a) * (1 - smooth((u - b) / (1 - b)));

function inkStroke(c: CanvasRenderingContext2D, pts: [number, number][], col: string, w: number): void {
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.stroke();
}

const dropPaths: Path2D[] = [];
let burstPath: Path2D | undefined;

/** One sheet drop with its box centre at (cx, cy), rotated by `rot` (the drop's tail is its "up"), scaled by s. */
function drawDrop(c: CanvasRenderingContext2D, i: number, cx: number, cy: number, rot: number, s: number, col: string, alpha: number): void {
  const d = SHEET_DROPS[i];
  dropPaths[i] ??= new Path2D(d.d);
  c.save();
  c.globalAlpha *= alpha;
  c.translate(cx, cy); c.rotate(rot); c.scale(s, s);
  c.translate(-d.w / 2, -d.h / 2);
  c.fillStyle = col; c.fill(dropPaths[i], 'evenodd');
  c.restore();
}

// ---------------------------------------------------------------- sweat: the sheet's drops, trickling
function sweat(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const f = o.flip ? -1 : 1;
  const k = (o.r / 105) * o.scale * NORM;
  SHEET_DROPS.forEach((d, i) => {
    const cx = (d.ox + d.w / 2) * k * f, cy = (d.oy + d.h / 2) * k;
    let a = o.intensity, dy = 0, sc = k, rot = 0;
    if (!o.still) {
      const u = frac(t * o.rate * 0.45 + rnd(o.seed, i)); // each drop on its own phase
      a *= env(u, 0.15, 0.8);
      dy = (u - 0.25) * 70 * k; // slides down the head as it lives
      sc *= 0.7 + 0.45 * smooth(u / 0.3);
      rot = Math.sin(t * 2.2 * o.rate + i * 1.9) * 0.05;
    }
    if (a <= 0.01) return;
    drawDrop(c, i, x + cx, y + cy + dy, rot, sc, o.drop, clamp(a));
  });
}

// ---------------------------------------------------------------- sweat spray: drops flung out of the head (panic / effort)
function spray(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const n = 10;
  const hooks = SHEET_DROPS.map((d, i) => [d, i] as const).filter(([d]) => !d.kind.startsWith('lemon'));
  const k = (o.r / 105) * o.scale;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1; // alternate right / left
    const u = frac(t * o.rate * 0.9 + rnd(o.seed, i) * 0.25 + i / n);
    // launch angle: up and outward, 25..75 deg above the horizontal
    const up = 0.45 + rnd(o.seed + 7, i) * 1.0;
    const dirx = side * (o.flip ? -1 : 1);
    const ang = -up; // measured from +x, negative = up
    const sp = (230 + rnd(o.seed + 3, i) * 190) * k, g = 520 * k;
    const x0 = dirx * Math.cos(ang) * o.r * 0.9, y0 = Math.sin(ang) * o.r * 0.9;
    const tt = u * 1.3;
    const vx = dirx * Math.cos(ang) * sp, vy = Math.sin(ang) * sp;
    const px = x + x0 + vx * tt, py = y + y0 + vy * tt + 0.5 * g * tt * tt;
    const rot = Math.atan2(-vx, vy + g * tt); // the tail trails behind the motion
    const a = o.intensity * smooth(u / 0.08) * (1 - smooth((u - 0.65) / 0.35));
    if (a < 0.02) continue;
    const [, di] = hooks[i % hooks.length];
    drawDrop(c, di, px, py, rot, (0.8 + 0.35 * rnd(o.seed + 1, i)) * k * NORM * 1.5, o.drop, clamp(a));
  }
}

// ---------------------------------------------------------------- anger vein: the sheet's burst, throbbing
function anger(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O, many: boolean): void {
  burstPath ??= new Path2D(SHEET_BURST.d);
  const place = (px: number, py: number, s: number, rot: number, ph: number) => {
    const beat = o.still ? 1 : 1 + 0.14 * Math.max(0, Math.sin(t * 7.5 * o.rate + ph)) ** 2 + 0.04 * Math.sin(t * 3 * o.rate + ph);
    const k = s * beat * o.scale * (o.r / 105) * NORM * 1.15;
    c.save();
    c.globalAlpha *= clamp(o.intensity);
    c.translate(x + px * (o.flip ? -1 : 1), y + py);
    if (o.flip) c.scale(-1, 1);
    c.rotate(rot); c.scale(k, k);
    c.translate(-SHEET_BURST.w / 2, -SHEET_BURST.h / 2);
    c.fillStyle = o.veinColor; c.fill(burstPath!);
    c.restore();
  };
  // sheet position: upper left of the forehead
  place(-0.62 * o.r, -0.8 * o.r, 1, 0, 0);
  if (many) { place(0.55 * o.r, -0.92 * o.r, 0.75, 0.45, 1.9); }
}

// ---------------------------------------------------------------- shock lines: short ink dashes bursting off the top of the head
function shock(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const n = 7;
  const pop = o.still ? 1 : 0.85 + 0.15 * Math.sin(t * 22 * o.rate); // quick shiver
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + ((i - (n - 1) / 2) / ((n - 1) / 2)) * 1.15; // fan over the top, -66..+66 deg
    const mid = 1 - Math.abs(i - (n - 1) / 2) / 4.2; // the middle strokes are longer
    const r0 = o.r * (1.12 + 0.1 * (1 - mid)) * o.scale;
    const len = o.r * (0.34 + 0.3 * mid) * o.scale * pop * clamp(o.intensity * 1.4);
    if (len < 2) continue;
    inkStroke(c, [[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * (r0 + len), y + Math.sin(a) * (r0 + len)]], o.ink, o.lw);
  }
}

// ---------------------------------------------------------------- hearts
function heartPath(c: CanvasRenderingContext2D, s: number): void {
  c.beginPath();
  c.moveTo(0, s * 0.9);
  c.bezierCurveTo(-s * 1.25, s * 0.15, -s * 0.8, -s * 0.85, 0, -s * 0.35);
  c.bezierCurveTo(s * 0.8, -s * 0.85, s * 1.25, s * 0.15, 0, s * 0.9);
  c.closePath();
}
function hearts(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const n = 5;
  for (let i = 0; i < n; i++) {
    const u = o.still ? 0.2 + i * 0.12 : frac(t * o.rate * 0.4 + i / n + rnd(o.seed, i) * 0.08);
    const px = x + (rnd(o.seed + 2, i) - 0.5) * 1.5 * o.r + (o.still ? 0 : Math.sin(t * 2.4 * o.rate + i * 2.1) * o.r * 0.12);
    const py = y - o.r * 0.9 - u * o.r * 1.5;
    const a = o.intensity * (o.still ? 1 : env(u, 0.1, 0.55));
    if (a < 0.02) continue;
    const s = (14 + 16 * rnd(o.seed + 5, i)) * (o.r / 105) * o.scale * (0.5 + 0.5 * smooth(u / 0.2));
    c.save(); c.globalAlpha *= clamp(a); c.translate(px, py); c.rotate((rnd(o.seed + 9, i) - 0.5) * 0.7);
    heartPath(c, s); c.fillStyle = '#f2a3b6'; c.fill();
    c.strokeStyle = o.ink; c.lineWidth = o.lw * 0.9; c.lineJoin = 'round'; c.stroke();
    c.restore();
  }
}

// ---------------------------------------------------------------- ZZZ
function zzz(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const f = o.flip ? -1 : 1;
  for (let i = 0; i < 3; i++) {
    const u = o.still ? 0.2 + i * 0.25 : frac(t * o.rate * 0.35 + i / 3);
    const s = (11 + u * 20) * (o.r / 105) * o.scale;
    const px = x + f * (o.r * 0.75 + u * o.r * 0.7) + (o.still ? 0 : Math.sin(t * 2 * o.rate + i) * 6 * f);
    const py = y - o.r * 0.55 - u * o.r * 1.15;
    const a = o.intensity * (o.still ? 1 : env(u, 0.12, 0.6));
    if (a < 0.02) continue;
    c.save(); c.globalAlpha *= clamp(a); c.translate(px, py); c.rotate(f * 0.12);
    inkStroke(c, [[-s, -s], [s, -s], [-s, s], [s, s]], o.ink, o.lw * (0.9 + u * 0.3));
    c.restore();
  }
}

// ---------------------------------------------------------------- sparkles: 4-point stars
function star(c: CanvasRenderingContext2D, s: number, col: string, lw: number, fill: string): void {
  const k = 0.22 * s;
  c.beginPath();
  c.moveTo(0, -s); c.quadraticCurveTo(k, -k, s, 0); c.quadraticCurveTo(k, k, 0, s); c.quadraticCurveTo(-k, k, -s, 0); c.quadraticCurveTo(-k, -k, 0, -s); c.closePath();
  c.fillStyle = fill; c.fill();
  c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke();
}
function sparkles(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = rnd(o.seed, i) * TAU, rr = o.r * (1.15 + 0.45 * rnd(o.seed + 1, i));
    const u = o.still ? 0.5 : frac(t * o.rate * 0.7 + rnd(o.seed + 2, i));
    const tw = Math.sin(u * Math.PI) ** 1.5; // twinkle: pop in, spin a little, pop out
    const s = (11 + 13 * rnd(o.seed + 4, i)) * (o.r / 105) * o.scale * tw * (0.4 + 0.6 * o.intensity);
    if (s < 1.5) continue;
    c.save(); c.translate(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.85); c.rotate(u * 0.8);
    star(c, s, o.ink, o.lw * 0.8, '#fff7c2');
    c.restore();
  }
}

// ---------------------------------------------------------------- ! and ?
const GLYPH: Record<string, [number, number][][]> = {
  // strokes on a 0..1 box (x 0..0.6, y 0..1); a one-point stroke is a dot
  '!': [[[0.3, 0], [0.3, 0.62]], [[0.3, 0.9]]],
  '?': [[[0.02, 0.2], [0.1, 0.04], [0.32, 0], [0.54, 0.08], [0.58, 0.28], [0.44, 0.44], [0.3, 0.55], [0.3, 0.66]], [[0.3, 0.92]]],
};
function glyph(c: CanvasRenderingContext2D, t: number, x: number, y: number, ch: '!' | '?', o: O): void {
  const f = o.flip ? -1 : 1;
  const pop = o.still ? 1 : 0.9 + 0.1 * Math.sin(t * 9 * o.rate);
  const H = o.r * 0.95 * o.scale * pop * clamp(o.intensity * 1.3);
  if (H < 3) return;
  c.save(); c.translate(x + f * o.r * 0.95, y - o.r * 1.15); c.rotate(f * 0.18 + (o.still ? 0 : Math.sin(t * 5 * o.rate) * 0.05));
  for (const st of GLYPH[ch]) {
    const pts = st.map(([u, v]) => [(u - 0.3) * H, (v - 0.5) * H] as [number, number]);
    if (pts.length === 1) { c.fillStyle = o.ink; c.beginPath(); c.arc(pts[0][0], pts[0][1], o.lw * 1.15, 0, TAU); c.fill(); }
    else inkStroke(c, pts, o.ink, o.lw * 1.15);
  }
  c.restore();
}


// ---------------------------------------------------------------- music notes, "..." dots, light bulb
function note(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const f = o.flip ? -1 : 1;
  for (let i = 0; i < 2; i++) {
    const u = o.still ? 0.3 + i * 0.3 : frac(t * o.rate * 0.4 + i * 0.5);
    const s = (22 + 6 * i) * (o.r / 105) * o.scale;
    const a = o.intensity * (o.still ? 1 : env(u, 0.12, 0.6));
    if (a < 0.02) continue;
    c.save(); c.globalAlpha *= clamp(a); c.translate(x + f * (o.r * (0.95 + i * 0.35) + Math.sin(t * 2.5 * o.rate + i * 2) * 8), y - o.r * (0.4 + i * 0.5) - u * o.r * 0.7); c.rotate(f * 0.15);
    c.beginPath(); c.ellipse(0, 0, s * 0.62, s * 0.45, -0.4, 0, TAU); c.fillStyle = o.ink; c.fill(); // head
    inkStroke(c, [[s * 0.55, -s * 0.1], [s * 0.55, -s * 1.9]], o.ink, o.lw); // stem
    c.beginPath(); c.moveTo(s * 0.55, -s * 1.9); c.bezierCurveTo(s * 1.3, -s * 1.6, s * 1.3, -s * 1.0, s * 0.95, -s * 0.7);
    c.strokeStyle = o.ink; c.lineWidth = o.lw; c.lineCap = 'round'; c.stroke(); // flag
    c.restore();
  }
}
function dots(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const f = o.flip ? -1 : 1;
  const ph = o.still ? 3 : (t * o.rate * 1.6) % 4; // 0..4: dots appear one by one, then all vanish
  c.save(); c.translate(x + f * o.r * 1.05, y - o.r * 0.9);
  for (let i = 0; i < 3; i++) {
    const a = o.intensity * smooth((ph - i) / 0.35);
    if (a < 0.02) continue;
    c.globalAlpha *= 1; c.beginPath(); c.arc(f * i * o.r * 0.3, 0, o.lw * 1.9 * o.scale * (0.6 + 0.4 * a), 0, TAU); c.fillStyle = o.ink; c.globalAlpha = clamp(a); c.fill();
  }
  c.restore();
}
function bulb(c: CanvasRenderingContext2D, t: number, x: number, y: number, o: O): void {
  const s = o.r * 0.32 * o.scale * clamp(o.intensity * 1.3);
  if (s < 3) return;
  const flick = o.still ? 1 : 0.9 + 0.1 * Math.sin(t * 18 * o.rate);
  c.save(); c.translate(x, y - o.r * 1.55 - s * 0.8); c.scale(flick, flick);
  for (let i = 0; i < 7; i++) { // rays
    const a = -Math.PI / 2 + (i - 3) * 0.52;
    inkStroke(c, [[Math.cos(a) * s * 1.45, Math.sin(a) * s * 1.45], [Math.cos(a) * s * 1.95, Math.sin(a) * s * 1.95]], o.ink, o.lw);
  }
  c.beginPath(); c.arc(0, 0, s, 0, TAU); c.fillStyle = '#ffe36e'; c.fill(); c.strokeStyle = o.ink; c.lineWidth = o.lw; c.stroke();
  c.beginPath(); c.moveTo(-s * 0.35, s * 0.7); c.lineTo(-s * 0.35, s * 1.25); c.lineTo(s * 0.35, s * 1.25); c.lineTo(s * 0.35, s * 0.7); c.fillStyle = '#9aa0a8'; c.fill(); c.stroke();
  inkStroke(c, [[-s * 0.3, s * 0.3], [-s * 0.15, -s * 0.05], [0, s * 0.3], [s * 0.15, -s * 0.05], [s * 0.3, s * 0.3]], o.ink, o.lw * 0.6); // filament
  c.restore();
}

/** Draw an emote mark around a head centred at (x, y). Pure function of (kind, t). t in seconds. */
export function drawMark(c: CanvasRenderingContext2D, kind: MarkKind, t: number, x: number, y: number, opts: MarkOpts = {}): void {
  const o: O = {
    r: opts.r ?? 105, scale: opts.scale ?? 1, ink: opts.ink ?? INK, lw: opts.lw ?? 5, seed: opts.seed ?? 1, intensity: opts.intensity ?? 1,
    still: opts.still ?? false, flip: opts.flip ?? false, rate: opts.rate ?? 1, drop: opts.drop ?? DROP_BLUE, veinColor: opts.veinColor ?? VEIN_RED,
  };
  if (o.intensity <= 0) return;
  c.save();
  switch (kind) {
    case 'sweat': sweat(c, t, x, y, o); break;
    case 'sweatSpray': spray(c, t, x, y, o); break;
    case 'anger': anger(c, t, x, y, o, false); break;
    case 'veins': anger(c, t, x, y, o, true); break;
    case 'shock': shock(c, t, x, y, o); break;
    case 'hearts': hearts(c, t, x, y, o); break;
    case 'zzz': zzz(c, t, x, y, o); break;
    case 'sparkles': sparkles(c, t, x, y, o); break;
    case 'exclaim': glyph(c, t, x, y, '!', o); break;
    case 'question': glyph(c, t, x, y, '?', o); break;
    case 'note': note(c, t, x, y, o); break;
    case 'dots': dots(c, t, x, y, o); break;
    case 'bulb': bulb(c, t, x, y, o); break;
  }
  c.restore();
}

/** which marks a StumblePose-style face name implies (for the pose adapter): the sheet's expression heads carry sweat / veins */
export function marksForFace(face: string | undefined): MarkKind[] {
  switch (face) {
    case 'worried': case 'panic': case 'scared': return ['sweat'];
    case 'angry': case 'yell': case 'rage': return ['anger'];
    case 'shock': case 'shocked': case 'gasp': return ['shock'];
    case 'love': case 'smitten': return ['hearts'];
    case 'sleep': case 'asleep': return ['zzz'];
    default: return [];
  }
}
