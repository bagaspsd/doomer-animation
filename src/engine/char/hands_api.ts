// Adapter-facing HandsAPI (r9_pose_adapter ADAPTER_INTERFACES.md / char_types.ts HandsAPI): drawHand, drawProp, drawItem, drawMark, gestureFor.
// Built on hands.ts (poses), props.ts (props) and marks.ts (marks). Point pose_adapter's char_backend.ts `hands` at this module.
//
// Frames, as the adapter calls them:
//  - drawHand / drawProp: ctx origin = WRIST (= the wrist anchor of the shared hand_* elements), already rotated so the hand points along +y.
//    side -1 = the figure's image-LEFT hand (the sheet's front_R hand, thumb toward the body = +x), side +1 = image-right.
//    The adapter mirrors the whole figure with a ctx scale when it faces left, so `mirror` only keeps sign text readable.
//  - drawProp redraws the hand (grip / hold) ON TOP of the prop so the fingers wrap it; the adapter's earlier drawHand is overdrawn.
//    Prop long axis runs along +y from the grip (hanging when the arm hangs, pointing up when the arm is raised).
//  - drawItem: feet-centre frame. drawMark: feet-centre frame, k = 0..1 pop-in age (static once k >= 1); head.anchors are head-local
//    (origin = neck) with head.at = the neck in the feet-centre frame.
import { drawHand as drawHandPose, HandPose, INK } from './hands';
import { drawProp as drawProp8, PropKind } from './props';
import { drawMark as drawEmote, MarkKind as EmoteKind } from './marks';

type Kind = 'wojak' | 'npc';
type Vec = [number, number];
export type HandGesture = 'open' | 'fist' | 'point' | 'thumb' | 'grip' | 'rim' | 'cover' | 'wave' | 'relax';
export type PropName = 'phone' | 'mug' | 'briefcase' | 'clipboard' | 'flag' | 'binoculars' | 'megaphone' | 'telescope' | 'lantern' | 'sign' | 'wrench' | 'bottle' | 'rope';
export type ItemKind = 'wheel' | 'crate' | 'binocs';
export type ApiMark = '!' | '?' | 'note' | 'heart' | 'anger' | 'star' | 'zzz' | 'dots' | 'bulb' | 'sweat' | 'shock' | 'sparkle';
export interface ApiAnchors { headTop: Vec; chin: Vec; skullW: number }

const POSE: Record<HandGesture, HandPose> = { open: 'open', fist: 'fist', point: 'point', thumb: 'thumbsup', grip: 'grip', rim: 'grip', cover: 'cover', wave: 'wave', relax: 'relax' };
const mine = (side: -1 | 1): 1 | -1 => (side < 0 ? 1 : -1); // image-left hand = thumb on +x
const GRIP: Vec = [2, 35]; // where the closed fingers sit in the wrist frame

export function drawHand(c: CanvasRenderingContext2D, kind: Kind, g: HandGesture, o: { side: -1 | 1; view?: string }): void {
  let pose = POSE[g] ?? 'relax';
  if (pose === 'relax' && o.view === 'back') pose = 'palm'; // the back turnaround shows the palm side
  drawHandPose(c, pose, 0, 0, { kind, side: mine(o.side) });
}

export function gestureFor(prop?: PropName, item?: ItemKind): HandGesture | undefined {
  if (prop) return 'grip';
  if (item === 'wheel') return 'rim';
  if (item === 'crate') return 'grip';
  return undefined;
}

// ------------------------------------------------------------------ props
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + k, y); c.arcTo(x + w, y, x + w, y + h, k); c.arcTo(x + w, y + h, x, y + h, k); c.arcTo(x, y + h, x, y, k); c.arcTo(x, y, x + w, y, k); c.closePath();
}
function paint(c: CanvasRenderingContext2D, fill: string | null, lw = 5): void {
  if (fill) { c.fillStyle = fill; c.fill(); }
  c.strokeStyle = INK; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
}
function seg(c: CanvasRenderingContext2D, lw: number, ...p: number[]): void {
  c.strokeStyle = INK; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke();
}

/** props with the grip at the local origin, long axis along +y (hand frame) */
const EXTRA: Partial<Record<PropName, (c: CanvasRenderingContext2D, o: { text?: string; mirror: boolean; side: -1 | 1 }) => void>> = {
  briefcase(c) {
    c.beginPath(); c.ellipse(0, 24, 34, 24, 0, Math.PI, 0); paint(c, null, 6); // handle
    rr(c, -95, 22, 190, 120, 12); paint(c, '#7a4a2a');
    seg(c, 3.5, -95, 62, 95, 62); // seam
    rr(c, -16, 54, 32, 16, 4); paint(c, '#d9b04f', 4); // latch
  },
  clipboard(c) {
    rr(c, -52, -8, 104, 150, 8); paint(c, '#9a6a3c');
    rr(c, -40, 14, 80, 116, 3); paint(c, '#fbfbf6', 4);
    for (let i = 0; i < 5; i++) seg(c, 3, -30, 40 + i * 20, i === 4 ? 6 : 30, 40 + i * 20);
    rr(c, -22, -16, 44, 22, 5); paint(c, '#9aa0a8', 4); // clip
  },
  flag(c, o) {
    seg(c, 11, 0, -40, 0, 330); seg(c, 7, 0, -40, 0, 330); // pole (ink then brown on top)
    c.strokeStyle = '#8a5a35'; c.lineWidth = 6; c.beginPath(); c.moveTo(0, -40); c.lineTo(0, 330); c.stroke();
    c.beginPath(); c.moveTo(0, 190); c.bezierCurveTo(50, 176, 90, 206, 150, 190); c.lineTo(150, 276); c.bezierCurveTo(90, 292, 50, 262, 0, 276); c.closePath(); paint(c, '#c8312b');
    c.beginPath(); c.arc(0, -40, 9, 0, 7); paint(c, '#d9b04f', 4);
    void o;
  },
  sign(c, o) {
    seg(c, 12, 0, -30, 0, 300); c.strokeStyle = '#a8793f'; c.lineWidth = 6; c.beginPath(); c.moveTo(0, -30); c.lineTo(0, 300); c.stroke();
    rr(c, -110, 150, 220, 130, 8); paint(c, '#f6f0dc');
    const words = (o.text ?? 'ICEBERG').split(/\s+/); const lines: string[] = [];
    for (const w of words) { const l = lines[lines.length - 1]; if (l && (l + ' ' + w).length <= 9) lines[lines.length - 1] = l + ' ' + w; else lines.push(w); }
    const ls = lines.slice(0, 3), fs = Math.min(54, 150 / Math.max(3.4, Math.max(...ls.map((s) => s.length)) * 0.62), 100 / ls.length);
    c.save(); c.translate(0, 215); if (o.mirror) c.scale(-1, 1); // text stays readable when the figure is flipped
    c.fillStyle = INK; c.font = `bold ${fs}px "Comic Sans MS","Chalkboard SE",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    ls.forEach((s, i) => c.fillText(s, 0, (i - (ls.length - 1) / 2) * fs * 1.1));
    c.restore();
  },
  wrench(c) {
    rr(c, -13, -14, 26, 200, 12); paint(c, '#9aa0a8');
    c.beginPath(); c.moveTo(-13, 180); c.lineTo(-30, 196); c.lineTo(-30, 236); c.lineTo(-10, 252); c.lineTo(-10, 222); c.lineTo(10, 222); c.lineTo(10, 252); c.lineTo(30, 236); c.lineTo(30, 196); c.lineTo(13, 180); c.closePath(); paint(c, '#9aa0a8'); // open-end jaw
    c.beginPath(); c.arc(0, 0, 5, 0, 7); paint(c, null, 3.5);
  },
  bottle(c) {
    rr(c, -9, -22, 18, 14, 3); paint(c, '#8a5a35', 4); // cork
    c.beginPath(); c.moveTo(-12, -8); c.lineTo(-12, 58); c.bezierCurveTo(-40, 74, -34, 92, -34, 110); c.lineTo(-34, 168); c.quadraticCurveTo(-34, 182, -20, 182); c.lineTo(20, 182);
    c.quadraticCurveTo(34, 182, 34, 168); c.lineTo(34, 110); c.bezierCurveTo(34, 92, 40, 74, 12, 58); c.lineTo(12, -8); c.closePath(); paint(c, '#6b9e5a');
    rr(c, -34, 112, 68, 42, 3); paint(c, '#f6f0dc', 4);
  },
};
/** the 8 props of props.ts mapped: [PropKind, local grip point, rot, scale] so the grip lands on the closed fingers */
const BASE: Partial<Record<PropName, { k: PropKind; g: Vec; rot: number; s: number; flipBySide?: boolean }>> = {
  phone: { k: 'phone', g: [36, 12], rot: 0, s: 1, flipBySide: true },
  mug: { k: 'mug', g: [56, 4], rot: 0, s: 1, flipBySide: true },
  binoculars: { k: 'binoculars', g: [0, 0], rot: 0, s: 0.9 },
  megaphone: { k: 'megaphone', g: [-50, 37], rot: Math.PI / 2, s: 0.9 },
  telescope: { k: 'telescope', g: [-120, 0], rot: Math.PI / 2, s: 0.8 },
  lantern: { k: 'lantern', g: [0, -76], rot: 0, s: 1 },
  rope: { k: 'rope', g: [0, -52], rot: 0, s: 1 },
};
const HOLD_POSE: Partial<Record<PropName, HandPose>> = { phone: 'hold', mug: 'hold', binoculars: 'hold', lantern: 'hold', rope: 'hold', bottle: 'hold' };

export function drawProp(c: CanvasRenderingContext2D, kind: Kind, prop: PropName, o: { side: -1 | 1; text?: string; mirror?: boolean; t?: number }): void {
  const lm = mine(o.side);
  c.save();
  c.translate(GRIP[0], GRIP[1]);
  const b = BASE[prop];
  if (b) {
    c.rotate(b.rot); c.scale(b.flipBySide && lm > 0 ? -1 : 1, 1);
    // drawProp8 draws the prop centred at the origin: move the local grip point onto it
    drawProp8(c, b.k, -b.g[0] * b.s, -b.g[1] * b.s, { scale: b.s, t: o.t ?? 0 });
  } else EXTRA[prop]?.(c, { text: o.text, mirror: !!o.mirror, side: o.side });
  c.restore();
  drawHandPose(c, HOLD_POSE[prop] ?? 'grip', 0, 0, { kind, side: lm }); // fingers over the handle
}

// ------------------------------------------------------------------ items (feet-centre frame)
export function drawItem(c: CanvasRenderingContext2D, kind: Kind, it: { kind: ItemKind; x?: number; y?: number; rot?: number; s?: number; t?: number }): void {
  const x = it.x ?? 0, s = it.s ?? 1;
  if (it.kind === 'wheel') {
    drawProp8(c, 'wheel', x, it.y ?? -330, { scale: 0.72 * s, wheelSpin: it.rot ?? 0 });
  } else if (it.kind === 'binocs') {
    drawProp8(c, 'binoculars', x, it.y ?? -620, { scale: 1.3 * s, rot: it.rot ?? 0 });
  } else {
    c.save(); c.translate(x, it.y ?? -90); c.rotate(it.rot ?? 0); c.scale(s, s);
    rr(c, -95, -75, 190, 150, 6); paint(c, '#c9a266');
    for (const yy of [-25, 25]) seg(c, 4, -95, yy, 95, yy);
    seg(c, 5, -90, -70, 90, 70); seg(c, 5, 90, -70, -90, 70);
    for (const [px, py] of [[-82, -62], [82, -62], [-82, 62], [82, 62]]) { c.beginPath(); c.arc(px, py, 4, 0, 7); c.fillStyle = INK; c.fill(); }
    c.restore();
  }
  void kind;
}

// ------------------------------------------------------------------ marks
const MARK: Record<ApiMark, EmoteKind> = {
  '!': 'exclaim', '?': 'question', note: 'note', heart: 'hearts', anger: 'anger', star: 'sparkles', zzz: 'zzz', dots: 'dots', bulb: 'bulb',
  sweat: 'sweat', shock: 'shock', sparkle: 'sparkles',
};
export function drawMark(c: CanvasRenderingContext2D, kind: Kind, m: { kind: ApiMark; k: number; side?: 1 | -1 }, head: { at: Vec; anchors: ApiAnchors }, mirror: boolean): void {
  const a = head.anchors;
  const cx = head.at[0] + (a.headTop[0] + a.chin[0]) / 2, cy = head.at[1] + (a.headTop[1] + a.chin[1]) / 2;
  const r = Math.max(60, a.skullW || 105);
  const side = (m.side ?? 1) * (mirror ? -1 : 1);
  const k = Math.max(0, Math.min(1, m.k));
  const pop = k < 1 ? 1 - Math.pow(1 - Math.min(1, k * 2.5), 2) : 1; // quick ease-out pop-in, then steady
  drawEmote(c, MARK[m.kind] ?? 'exclaim', k * 3.2, cx, cy, { r, intensity: pop, flip: side < 0, seed: 1 + (kind === 'npc' ? 1 : 0), still: k >= 1, ink: kind === 'npc' ? '#000000' : INK });
}
