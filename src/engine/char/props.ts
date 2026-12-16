// Held props in the sheet's line style (thin even ink, flat fills, no gradients): binoculars, telescope, lantern, megaphone, mug, phone,
// rope, and the ship's wheel (the "grip-rim" prop). ROUND 9, role 12 (re-exported from hands.ts so `import { drawHand, drawProp } from './hands'` works).
//
// Frame: char units; prop-local origin = the prop's centre, +x right, +y down, drawn UPRIGHT; drawProp rotates/scales/flips it.
// Each prop publishes `grips`: where a hand closes on it, the world direction the FINGERS point (dir, radians, canvas angles: 0 = +x,
// pi/2 = down) and the hand pose to use. gripWrists() turns those into wrist targets + hand rotation for the arm IK / drawHand, so the pose
// adapter can do: wrists = gripWrists(...); IK arms to wrists; drawProp (back); drawHand at wrists; (drawProp front layer if any).
// Everything is a pure function of its arguments (t only drives flame flicker and steam).
import { drawHand, HandOpts, HandPose } from './hands';

export type PropKind = 'binoculars' | 'telescope' | 'lantern' | 'megaphone' | 'mug' | 'phone' | 'rope' | 'wheel';
export const PROP_KINDS: PropKind[] = ['binoculars', 'telescope', 'lantern', 'megaphone', 'mug', 'phone', 'rope', 'wheel'];

export interface PropOpts {
  rot?: number; // radians about the prop centre
  scale?: number;
  flip?: boolean; // mirror left-right
  ink?: string;
  lw?: number; // ink weight in units (default 5)
  t?: number; // seconds: flame flicker, steam
  steam?: boolean; // mug steam (default true)
  color?: string; // main colour override
  len?: number; // telescope / rope length override (units)
  open?: number; // telescope extension 0..1 (default 1)
  wheelSpin?: number; // radians (ship wheel)
}
export interface Grip { x: number; y: number; dir: number; pose: HandPose; side: 1 | -1 }
const INK = '#111111';

interface PropDef { w: number; h: number; grips: Grip[] }
const DEF: Record<PropKind, PropDef> = {
  // grips: where the wrist ends up is derived from the hand's own grip anchor (0,58 in hand frame) so the fingers land on the spot
  binoculars: { w: 170, h: 100, grips: [{ x: -78, y: 18, dir: 0.15, pose: 'hold', side: -1 }, { x: 78, y: 18, dir: Math.PI - 0.15, pose: 'hold', side: 1 }] },
  telescope: { w: 420, h: 60, grips: [{ x: -30, y: 8, dir: Math.PI / 2 + 0.2, pose: 'grip', side: 1 }, { x: 110, y: 8, dir: -Math.PI / 2 - 0.2, pose: 'hold', side: -1 }] },
  lantern: { w: 110, h: 190, grips: [{ x: 0, y: -80, dir: Math.PI / 2, pose: 'hold', side: 1 }] },
  megaphone: { w: 230, h: 130, grips: [{ x: -52, y: 36, dir: Math.PI / 2 - 0.2, pose: 'grip', side: 1 }] },
  mug: { w: 120, h: 110, grips: [{ x: 56, y: 4, dir: Math.PI, pose: 'hold', side: -1 }] },
  phone: { w: 70, h: 130, grips: [{ x: 36, y: 12, dir: Math.PI, pose: 'hold', side: -1 }] },
  rope: { w: 160, h: 120, grips: [{ x: 0, y: -52, dir: Math.PI / 2, pose: 'grip', side: 1 }] },
  wheel: { w: 400, h: 400, grips: [{ x: -175, y: 0, dir: Math.PI / 2 + 0.1, pose: 'grip', side: 1 }, { x: 175, y: 0, dir: Math.PI / 2 - 0.1, pose: 'grip', side: -1 }] },
};
export function propSize(k: PropKind): { w: number; h: number } { return { w: DEF[k].w, h: DEF[k].h }; }

function xf(g: Grip, o: PropOpts): { x: number; y: number; dir: number; side: 1 | -1 } {
  const s = o.scale ?? 1, f = o.flip ? -1 : 1, r = o.rot ?? 0;
  const gx = g.x * f * s, gy = g.y * s;
  const dir0 = f === -1 ? Math.PI - g.dir : g.dir;
  return { x: gx * Math.cos(r) - gy * Math.sin(r), y: gx * Math.sin(r) + gy * Math.cos(r), dir: dir0 + r, side: (f === -1 ? -g.side : g.side) as 1 | -1 };
}
/** the prop's grips in world space (relative to the prop centre at (px, py)) */
export function propGrips(kind: PropKind, px: number, py: number, o: PropOpts = {}): Grip[] {
  return DEF[kind].grips.map((g) => { const w = xf(g, o); return { x: px + w.x, y: py + w.y, dir: w.dir, pose: g.pose, side: w.side }; });
}
/** hand-frame grip point (where the closed fingers sit) used to back the wrist out of a grip */
const HAND_GRIP_Y = 35; // closed fingers sit ~56 units below the old crop top = 35 below the contract wrist
/** wrist position + hand rotation that put the hand's closed fingers on each grip (feed `wrist` to the arm IK, `rot`/`side`/`pose` to drawHand) */
export function gripWrists(kind: PropKind, px: number, py: number, o: PropOpts = {}, handScale = 1): { x: number; y: number; rot: number; pose: HandPose; side: 1 | -1 }[] {
  return propGrips(kind, px, py, o).map((g) => {
    const rot = g.dir - Math.PI / 2; // hand frame: fingers toward +y
    const d = HAND_GRIP_Y * handScale;
    return { x: g.x - Math.cos(g.dir) * d, y: g.y - Math.sin(g.dir) * d, rot, pose: g.pose, side: g.side };
  });
}

// ------------------------------------------------------------------ drawing helpers
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + k, y); c.arcTo(x + w, y, x + w, y + h, k); c.arcTo(x + w, y + h, x, y + h, k); c.arcTo(x, y + h, x, y, k); c.arcTo(x, y, x + w, y, k); c.closePath();
}
function paint(c: CanvasRenderingContext2D, fill: string | null, ink: string, lw: number): void {
  if (fill) { c.fillStyle = fill; c.fill(); }
  c.strokeStyle = ink; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
}
function line(c: CanvasRenderingContext2D, ink: string, lw: number, ...p: number[]): void {
  c.strokeStyle = ink; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke();
}

const BRASS = '#d9b04f', BODY = '#7a7f87', DARK = '#3b3e45', LIGHT = '#f2f0ea';

function binoculars(c: CanvasRenderingContext2D, ink: string, lw: number, col: string): void {
  for (const s of [-1, 1]) { // two barrels
    c.save(); c.scale(s, 1);
    rr(c, 10, -46, 64, 92, 16); paint(c, col, ink, lw); // barrel
    rr(c, 14, -58, 56, 18, 8); paint(c, DARK, ink, lw); // objective rim
    rr(c, 16, 40, 52, 16, 7); paint(c, DARK, ink, lw); // eyecup
    line(c, ink, lw * 0.6, 24, -30, 24, 28); // highlight line
    c.restore();
  }
  rr(c, -14, -20, 28, 40, 6); paint(c, col, ink, lw); // bridge
  c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); paint(c, BRASS, ink, lw * 0.8); // focus wheel
}
function telescope(c: CanvasRenderingContext2D, ink: string, lw: number, len: number, open: number): void {
  // three tubes, the thickest at the eye end (left), extended `open`
  const L = len;
  const seg = [{ w: 56, l: 0.4 }, { w: 44, l: 0.32 * (0.35 + 0.65 * open) }, { w: 34, l: 0.3 * (0.35 + 0.65 * open) }];
  let x = -L / 2;
  seg.forEach((s, i) => {
    const w = s.l * L;
    rr(c, x, -s.w / 2, w, s.w, 8); paint(c, i === 0 ? '#8a5a35' : BRASS, ink, lw);
    if (i === 0) { line(c, ink, lw * 0.6, x + w * 0.3, -s.w / 2 + 2, x + w * 0.3, s.w / 2 - 2); line(c, ink, lw * 0.6, x + w * 0.7, -s.w / 2 + 2, x + w * 0.7, s.w / 2 - 2); }
    x += w - 6;
  });
  rr(c, x - 2, -20, 14, 40, 5); paint(c, DARK, ink, lw); // end ring
  rr(c, -L / 2 - 6, -24, 16, 48, 6); paint(c, DARK, ink, lw); // eyepiece
}
function lantern(c: CanvasRenderingContext2D, ink: string, lw: number, t: number): void {
  c.beginPath(); c.ellipse(0, -76, 28, 20, 0, Math.PI, 0); paint(c, null, ink, lw); // carrying ring
  rr(c, -38, -62, 76, 14, 5); paint(c, DARK, ink, lw); // cap
  c.beginPath(); c.moveTo(-34, -48); c.lineTo(34, -48); c.lineTo(42, 52); c.lineTo(-42, 52); c.closePath(); paint(c, '#fdf1c4', ink, lw); // glass
  line(c, ink, lw * 0.7, -14, -48, -17, 52); line(c, ink, lw * 0.7, 14, -48, 17, 52); // cage bars
  const fl = 1 + 0.08 * Math.sin(t * 17) + 0.05 * Math.sin(t * 29 + 1);
  c.save(); c.translate(0, 38); c.scale(fl, fl + 0.06 * Math.sin(t * 13));
  c.beginPath(); c.moveTo(0, -62); c.bezierCurveTo(22, -28, 26, -6, 0, 12); c.bezierCurveTo(-26, -6, -22, -28, 0, -62); c.closePath(); paint(c, '#f6a623', ink, lw * 0.7);
  c.beginPath(); c.moveTo(0, -30); c.bezierCurveTo(10, -14, 10, -2, 0, 6); c.bezierCurveTo(-10, -2, -10, -14, 0, -30); c.closePath(); c.fillStyle = '#ffe27a'; c.fill();
  c.restore();
  rr(c, -46, 52, 92, 20, 6); paint(c, DARK, ink, lw); // base
}
function megaphone(c: CanvasRenderingContext2D, ink: string, lw: number, col: string): void {
  c.beginPath(); c.moveTo(-90, -22); c.lineTo(60, -62); c.lineTo(60, 62); c.lineTo(-90, 22); c.closePath(); paint(c, col, ink, lw); // cone
  c.beginPath(); c.ellipse(60, 0, 16, 62, 0, 0, Math.PI * 2); paint(c, LIGHT, ink, lw); // bell mouth
  rr(c, -118, -26, 34, 52, 10); paint(c, DARK, ink, lw); // mouthpiece
  rr(c, -62, 10, 24, 54, 8); paint(c, DARK, ink, lw); // handle
  line(c, ink, lw * 0.6, -10, -40, -10, 40); // band
}
function mug(c: CanvasRenderingContext2D, ink: string, lw: number, col: string, t: number, steam: boolean): void {
  c.beginPath(); c.ellipse(56 - 2, 4, 26, 24, 0, -Math.PI / 2, Math.PI / 2, false); paint(c, null, ink, lw * 1.5); // handle loop (right)
  c.beginPath(); c.moveTo(-46, -44); c.lineTo(46, -44); c.lineTo(40, 48); c.quadraticCurveTo(0, 60, -40, 48); c.closePath(); paint(c, col, ink, lw); // body
  c.beginPath(); c.ellipse(0, -44, 46, 9, 0, 0, Math.PI * 2); paint(c, '#7a4b2a', ink, lw * 0.8); // coffee
  if (steam) for (let i = 0; i < 3; i++) {
    const u = (t * 0.6 + i / 3) % 1, x0 = -18 + i * 18 + Math.sin(t * 2 + i * 2) * 4;
    c.save(); c.globalAlpha = Math.sin(u * Math.PI) * 0.85;
    c.strokeStyle = ink; c.lineWidth = lw * 0.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, -58 - u * 14); c.bezierCurveTo(x0 - 10, -72 - u * 14, x0 + 10, -82 - u * 14, x0, -96 - u * 14); c.stroke(); c.restore();
  }
}
function phone(c: CanvasRenderingContext2D, ink: string, lw: number, t: number): void {
  rr(c, -34, -64, 68, 128, 12); paint(c, '#2c2f36', ink, lw);
  rr(c, -27, -52, 54, 104, 4); paint(c, '#cfe6f5', ink, lw * 0.6);
  line(c, ink, lw * 0.6, -8, -58, 8, -58);
  const glow = 0.5 + 0.5 * Math.sin(t * 3);
  c.save(); c.globalAlpha = 0.25 + 0.2 * glow; c.fillStyle = '#ffffff'; rr(c, -27, -52, 54, 30, 4); c.fill(); c.restore();
  c.beginPath(); c.arc(0, 57, 3.5, 0, Math.PI * 2); paint(c, null, '#9aa0a8', lw * 0.5);
}
function rope(c: CanvasRenderingContext2D, ink: string, lw: number, col: string): void {
  // a coil of three loops hanging from a hand-held bight
  for (let i = 0; i < 3; i++) {
    c.beginPath(); c.ellipse(0, 6 + i * 13, 58 - i * 4, 28, 0, 0, Math.PI * 2);
    c.strokeStyle = ink; c.lineWidth = 15 + lw * 1.6; c.stroke();
    c.strokeStyle = col; c.lineWidth = 15; c.stroke();
  }
  c.beginPath(); c.moveTo(-6, -20); c.bezierCurveTo(-14, -48, 6, -60, 0, -70); c.strokeStyle = ink; c.lineWidth = 15 + lw * 1.6; c.stroke(); c.strokeStyle = col; c.lineWidth = 15; c.stroke();
  for (let i = 0; i < 3; i++) for (let k = 0; k < 7; k++) { // twist ticks
    const a = -0.3 + (k / 7) * 3.6 + i * 0.4;
    line(c, ink, lw * 0.5, Math.cos(a) * (58 - i * 4) - 4, 6 + i * 13 + Math.sin(a) * 28 + 4, Math.cos(a) * (58 - i * 4) + 4, 6 + i * 13 + Math.sin(a) * 28 - 4);
  }
}
function wheel(c: CanvasRenderingContext2D, ink: string, lw: number, col: string, spin: number): void {
  const R = 190, r = 150;
  c.save(); c.rotate(spin);
  for (let i = 0; i < 8; i++) { // spokes + handles
    const a = (i / 8) * Math.PI * 2;
    c.save(); c.rotate(a);
    rr(c, 18, -7, r - 18, 14, 6); paint(c, col, ink, lw * 0.8); // spoke
    rr(c, R - 26, -9, 76, 18, 8); paint(c, col, ink, lw * 0.8); // handle sticking out past the rim
    c.restore();
  }
  c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.arc(0, 0, r, 0, Math.PI * 2, true); c.fillStyle = col; c.fill('evenodd'); // rim
  c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.moveTo(r, 0); c.arc(0, 0, r, 0, Math.PI * 2, true); c.strokeStyle = ink; c.lineWidth = lw; c.stroke();
  c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); paint(c, BRASS, ink, lw); // hub
  c.beginPath(); c.arc(0, 0, 10, 0, Math.PI * 2); paint(c, '#8a5a35', ink, lw * 0.7);
  c.restore();
}

/** Draw a prop with its centre at (x, y). The caller draws the hand(s) on top (see gripWrists). */
export function drawProp(c: CanvasRenderingContext2D, kind: PropKind, x: number, y: number, o: PropOpts = {}): void {
  const ink = o.ink ?? INK, lw = o.lw ?? 5, t = o.t ?? 0;
  c.save();
  c.translate(x, y); c.rotate(o.rot ?? 0); c.scale((o.flip ? -1 : 1) * (o.scale ?? 1), o.scale ?? 1);
  switch (kind) {
    case 'binoculars': binoculars(c, ink, lw, o.color ?? BODY); break;
    case 'telescope': telescope(c, ink, lw, o.len ?? 400, o.open ?? 1); break;
    case 'lantern': lantern(c, ink, lw, t); break;
    case 'megaphone': megaphone(c, ink, lw, o.color ?? '#d9d9d9'); break;
    case 'mug': mug(c, ink, lw, o.color ?? LIGHT, t, o.steam ?? true); break;
    case 'phone': phone(c, ink, lw, t); break;
    case 'rope': rope(c, ink, lw, o.color ?? '#cdb98a'); break;
    case 'wheel': wheel(c, ink, lw, o.color ?? '#9a6a3c', o.wheelSpin ?? 0); break;
  }
  c.restore();
}

/** a rope run through the air between two points with a sag (pure geometry; ends = hand/cleat positions) */
export function drawRopeBetween(c: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, o: { sag?: number; ink?: string; lw?: number; color?: string; width?: number; t?: number } = {}): void {
  const ink = o.ink ?? INK, lw = o.lw ?? 5, col = o.color ?? '#cdb98a', w = o.width ?? 14, sag = (o.sag ?? 0.12) * Math.hypot(bx - ax, by - ay);
  const sway = Math.sin((o.t ?? 0) * 2.2) * sag * 0.08;
  const mx = (ax + bx) / 2 + sway, my = (ay + by) / 2 + sag;
  c.save();
  c.lineCap = 'round';
  c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo(mx, my + sag * 0.5, bx, by); c.strokeStyle = ink; c.lineWidth = w + lw * 1.6; c.stroke();
  c.strokeStyle = col; c.lineWidth = w; c.stroke();
  const n = Math.max(6, Math.floor(Math.hypot(bx - ax, by - ay) / 18));
  for (let i = 1; i < n; i++) { // twist ticks along the curve
    const u = i / n, px = (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * mx + u * u * bx, py = (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * (my + sag * 0.5) + u * u * by;
    const tx = 2 * (1 - u) * (mx - ax) + 2 * u * (bx - mx), ty = 2 * (1 - u) * (my + sag * 0.5 - ay) + 2 * u * (by - my - sag * 0.5), L = Math.hypot(tx, ty) || 1;
    const nx = -ty / L, ny = tx / L;
    line(c, ink, lw * 0.5, px - nx * w * 0.4 - (tx / L) * 3, py - ny * w * 0.4 - (ty / L) * 3, px + nx * w * 0.4 + (tx / L) * 3, py + ny * w * 0.4 + (ty / L) * 3);
  }
  c.restore();
}

/** convenience: prop, then every grip's hand, at the prop centre (x, y) (the hands' wrists end where the arm rig should deliver them) */
export function drawHeld(c: CanvasRenderingContext2D, kind: PropKind, x: number, y: number, o: PropOpts & { hand?: HandOpts } = {}): void {
  drawProp(c, kind, x, y, o);
  for (const w of gripWrists(kind, x, y, o, o.hand?.scale ?? 1)) drawHand(c, w.pose, w.x, w.y, { ...o.hand, side: w.side, rot: w.rot });
}
