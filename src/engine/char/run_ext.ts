// "Run" episode cast extension for the from-scratch drawer (scratch.ts): Dutch + British negotiators, the bored Manhattan NPC, the Time Traveler's extra hooks.
// Plain Canvas 2D vector art (same #111 ink / outline weights as scratch.ts + ww1_ext.ts); hooks only through EXT_RIGS / OUTFITS, nothing else changes.
//
// Pose extras (StumblePose.run, read by the hooks):
//   smug: 0..1       Dutch/British grin: 0 = closed smirk, 1 = huge toothy grin (own mouth, the head's mouth is hidden with p.mouth='none')
//   jaw: 0..1        open "shock" mouth (jaw drop)
//   mono: { x, y, rot, glint }   British monocle centre in the head frame (default on the right eye); glint 0..1 flash
//   squint: 0..1     bored NPC: eyes narrowed to flat lines + low brows
//   cheeks: 0..1     cheek creases at the mouth corners (grin)
// Every hand hook also reports the palm anchor (EXT_STATE.out.handL/handR = canvas px of the 1024 frame, y down) + hand angle (angL/angR) for the 3D props.
import { OUTFITS, EXT_RIGS, EXT_STATE, extCanvasPt, HA, INK, blob, stroke, smoothPath, shadeHex, type ExtRig } from './scratch';
import { registerWw1Ext } from './ww1_ext';

type V = [number, number];
const GOLD = '#d9b23c', GOLD_D = '#a98825', GOLD_L = '#f2dc8a', LACE = '#f6f3ea';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0) => { const p = new Path2D(); p.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); return p; };
const poly = (pts: V[], close = true) => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (close) p.closePath(); return p; };
function skull(v: number, y: number) { const h = HA.hw(v, y); return { l: h.l, r: h.r, cx: (h.l + h.r) / 2 + (v ? 5 : 0), hw: (h.r - h.l) / 2 }; }
function unionBlob(c: CanvasRenderingContext2D, parts: Path2D[], fill: string, vis = 3.8) {
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = vis * 2;
  for (const q of parts) c.stroke(q);
  c.fillStyle = fill; for (const q of parts) c.fill(q);
}
function button(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) {
  blob(c, ell(x, y, r, r), col, 2.6);
  c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, Math.PI * 2); c.fill();
}
const runOf = () => (EXT_STATE.pose?.run ?? {}) as { smug?: number; jaw?: number; mono?: { x: number; y: number; rot?: number; glint?: number }; squint?: number; cheeks?: number };

// ------------------------------------------------------------------------------------------------ shared face furniture: smug grin / shock jaw (own mouth)
/** the engine's Gray NPC nose foot sits ~7.5 head units too high and its mouth ~5.4 too high against gray_npc_sheet.png (measured in eye-spacing units: sheet nose foot 0.77 e / mouth 1.02 e below the eyes, engine 0.69 / 0.955): the Run NPCs repaint both (skin patch + redraw) from the face hook, the shared engine head is untouched */
const MOUTH_DY = 5.4, NOSE_DY = 7.5;
export function fixNoseMouth(c: CanvasRenderingContext2D, v: number) {
  const q = v ? 27 : 0, nose: V[] = v ? [[49 + q - 27 + 27, -123], [62 + q, -67], [17 + q, -69]] : [[14, -125], [28, -70], [-24, -69]];
  const nn: V[] = [nose[0], [nose[1][0] + (nose[1][0] - nose[0][0]) * (NOSE_DY / (nose[1][1] - nose[0][1])), nose[1][1] + NOSE_DY], [nose[2][0], nose[2][1] + NOSE_DY]];
  c.save(); c.lineJoin = 'miter'; c.lineCap = 'butt'; c.miterLimit = 6;
  c.strokeStyle = '#a8a8a8'; c.lineWidth = 14; c.beginPath(); nose.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
  c.fillStyle = '#a8a8a8'; const mx = HA.mouth(v)[0], my = HA.mouth(v)[1]; c.fillRect(mx - 52, my - 14, 104, 30);
  c.strokeStyle = INK; c.lineWidth = 7.5; c.beginPath(); nn.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
  c.restore();
}
function mouthShape(c: CanvasRenderingContext2D, v: number) {
  fixNoseMouth(c, v);
  const r = runOf(), s = clamp(r.smug ?? 0, 0, 1), jaw = clamp(r.jaw ?? 0, 0, 1);
  const [mx0, my0] = HA.mouth(v), mx = mx0, my = my0 + MOUTH_DY, k = v ? 0.82 : 1;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  if (jaw > 0.001) {
    // dropped jaw: a tall dark oval with the upper teeth strip and a tongue, jaw drop makes it taller, never wider than the face
    const rx = (20 + 12 * jaw) * k, ry = 8 + 18 * jaw, cy = my + 4 + 6 * jaw;
    const p = ell(mx, cy, rx, ry);
    c.fillStyle = INK; c.lineWidth = 10; c.strokeStyle = INK; c.stroke(p); c.fillStyle = '#2a0f14'; c.fill(p);
    c.save(); c.clip(p);
    c.fillStyle = '#7e2f3c'; c.beginPath(); c.ellipse(mx, cy + ry * 0.75, rx * 0.8, ry * 0.45, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f6f3ea'; c.fillRect(mx - rx, cy - ry, rx * 2, 10 + 4 * jaw); stroke(c, `M${mx - rx} ${cy - ry + 10 + 4 * jaw} H${mx + rx}`, 2.4);
    c.restore();
    c.restore(); return;
  }
  // smug: asymmetrical grin (right corner higher), widens with s; from s > 0.4 the mouth opens into a toothy grin
  const w = (36 + 20 * s) * k, rise = 22 * s, L: V = [mx - w, my - rise * 0.4], R: V = [mx + w, my - rise];
  const sag = 2 + 8 * s; // upper lip line sags in the middle
  const open = clamp((s - 0.35) / 0.65, 0, 1), depth = 8 + 18 * open;
  if (open > 0.02) {
    const up = new Path2D(); up.moveTo(L[0], L[1]); up.quadraticCurveTo(mx, my + sag, R[0], R[1]);
    const gr = new Path2D(); gr.moveTo(L[0], L[1]); gr.quadraticCurveTo(mx, my + sag, R[0], R[1]);
    gr.bezierCurveTo(R[0] - w * 0.12, R[1] + depth * 0.9, mx + w * 0.45, my + depth + 6, mx, my + depth + 6);
    gr.bezierCurveTo(mx - w * 0.5, my + depth + 6, L[0] + w * 0.14, L[1] + depth * 0.8, L[0], L[1]); gr.closePath();
    c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 9; c.stroke(gr); c.fillStyle = '#f6f3ea'; c.fill(gr);
    c.save(); c.clip(gr);
    // teeth: upper row full, tiny gap lines; lower dark so the grin reads as a smile
    c.fillStyle = '#2a0f14'; c.beginPath(); c.ellipse(mx + 6, my + depth + 4, w * 0.7, depth * 0.38, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(17,17,17,0.75)'; c.lineWidth = 2.2;
    for (let i = -4; i <= 4; i++) { const x = mx + i * (w * 0.2); c.beginPath(); c.moveTo(x, my - 6); c.lineTo(x + 1, my + depth * 0.62); c.stroke(); }
    c.restore();
    stroke(c, up, 6, INK);
  } else {
    const line = new Path2D(); line.moveTo(L[0], L[1]); line.quadraticCurveTo(mx + 6, my + 12 * s + 0 * sag, R[0], R[1]); stroke(c, line, 6.4, INK);
  }
  // cheek creases at the corners
  const ch = clamp(r.cheeks ?? s, 0, 1);
  if (ch > 0.05) for (const [q, sd] of [[R, 1], [L, -1]] as [V, number][]) stroke(c, `M${q[0] + sd * 6} ${q[1] - 12} q${sd * 14} ${10 + 8 * ch} ${sd * 2} ${26 + 10 * ch}`, 3, INK);
  c.restore();
}

/** hand hook base: report the palm anchor (1024 frame, y down) and the hand angle for 3D props */
export function reportHand(c: CanvasRenderingContext2D, side: -1 | 1, ang: number) {
  const q = extCanvasPt(c, 0, 30); // extCanvasPt adds the feet-centre offset (512, 1000): report plain canvas px (1024 frame, y down, figure centre x = 512, feet y = 1000)
  EXT_STATE.out[side < 0 ? 'handL' : 'handR'] = [q[0] - 512, q[1] - 1000];
  EXT_STATE.out[side < 0 ? 'angL' : 'angR'] = [ang, 0];
}

// ================================================================================================ DUTCH NEGOTIATOR
function dutchHat(c: CanvasRenderingContext2D, x: { O: any; st: any; kind: any; lift: number; rot: number }) {
  const v = x.st.yaw === 1 ? 1 : 0, back = x.st.yaw === 2, y0 = -204;
  const { cx, hw } = skull(v, y0);
  const col = '#26232b', colD = '#17151b', colL = '#47424f';
  c.save(); c.translate(0, y0 - x.lift); c.rotate(x.rot);
  const Wb = hw * 1.04, Wt = hw * 0.88, top = -150, by = -2;
  // brim: wide, slightly turned-up at both ends, drawn behind the crown base
  const BW = hw * 1.62;
  const brim = new Path2D(); brim.moveTo(cx - BW, by - 12); brim.bezierCurveTo(cx - BW * 0.7, by + 26, cx + BW * 0.7, by + 26, cx + BW, by - 12);
  brim.bezierCurveTo(cx + BW * 0.9, by - 22, cx + BW * 0.5, by - 12, cx + Wb, by - 4); brim.lineTo(cx - Wb, by - 4); brim.bezierCurveTo(cx - BW * 0.5, by - 12, cx - BW * 0.9, by - 22, cx - BW, by - 12); brim.closePath();
  blob(c, brim, colD, 3.8);
  c.save(); c.clip(brim); c.fillStyle = 'rgba(255,255,255,0.08)'; c.beginPath(); c.ellipse(cx, by + 6, BW * 0.8, 6, 0, 0, Math.PI * 2); c.fill(); c.restore();
  // crown: tall tapered cylinder with a flat top, rolled top edge
  const crown = new Path2D(); crown.moveTo(cx - Wb, by); crown.bezierCurveTo(cx - Wb - 3, -50, cx - Wt - 4, -112, cx - Wt, top);
  crown.bezierCurveTo(cx - Wt * 0.4, top - 14, cx + Wt * 0.4, top - 14, cx + Wt, top); crown.bezierCurveTo(cx + Wt + 4, -112, cx + Wb + 3, -50, cx + Wb, by);
  crown.bezierCurveTo(cx + Wb * 0.5, by + 14, cx - Wb * 0.5, by + 14, cx - Wb, by); crown.closePath();
  blob(c, crown, col, 3.8);
  c.save(); c.clip(crown);
  const g = c.createLinearGradient(cx - Wb, 0, cx + Wb, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, 'rgba(255,255,255,0.12)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = g; c.fillRect(cx - Wb - 8, top - 20, Wb * 2 + 16, 200);
  c.fillStyle = colL; c.beginPath(); c.ellipse(cx, top - 3, Wt * 0.92, 12, 0, 0, Math.PI * 2); c.fill(); // flat top face
  stroke(c, `M${cx - Wt} ${top} Q${cx} ${top + 24} ${cx + Wt} ${top}`, 3, 'rgba(0,0,0,0.5)');
  c.restore();
  if (!back) {
    // hatband + big gold buckle (shifts toward the facing side in 3/4)
    const bx = cx + (v ? hw * 0.34 : 0), bw = v ? 0.84 : 1;
    const band = new Path2D(); band.moveTo(cx - Wb - 1, by - 8); band.quadraticCurveTo(cx, by + 10, cx + Wb + 1, by - 8); band.lineTo(cx + Wb - 1, -48); band.quadraticCurveTo(cx, -30, cx - Wb + 1, -48); band.closePath();
    c.save(); c.clip(crown); blob(c, band, '#3a3640', 3); c.restore();
    c.save(); c.translate(bx, -22); c.scale(bw, 1);
    const buckle = new Path2D(); buckle.roundRect(-34, -34, 68, 62, 9);
    blob(c, buckle, GOLD, 4);
    const hole = new Path2D(); hole.roundRect(-19, -20, 38, 34, 4);
    c.fillStyle = '#2f2b36'; c.fill(hole); stroke(c, hole, 3.2, INK);
    blob(c, poly([[-4, -20], [10, -20], [10, 14], [-4, 14]]), GOLD_L, 2.4); // tongue bar
    stroke(c, 'M-28 -28 L28 -28', 2.4, GOLD_L); c.restore();
  }
  c.restore();
}

/** white falling lace collar: wide flat ring over the shoulders with a scalloped edge and lace holes */
function dutchCollar(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number; st: any; pose: any }) {
  const { P, shift, view } = x, y0 = P.neckY + 4, cx = shift * 0.5 + (view === 1 ? 6 : 0);
  const W = view === 2 ? 112 : 150, kR = view === 1 ? 0.84 : 1, drop = view === 2 ? 40 : 82;
  const wr = (s: number) => (s > 0 ? kR : 1);
  const p = new Path2D();
  p.moveTo(cx - 70, y0 - 6);
  p.bezierCurveTo(cx - W * 0.6, y0 - 2, cx - W * wr(-1), y0 + 14, cx - W * wr(-1), y0 + 40);
  const N = 9; // scallops along the bottom edge, left to right
  const bx = (t: number) => cx - W * wr(-1) + (W * (wr(-1) + wr(1))) * t;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, xm = bx((t0 + t1) / 2);
    const prof = (t: number) => y0 + 42 + drop * Math.sin(Math.PI * clamp(t, 0, 1)) ** 0.7 * 0.62 - 6 * Math.abs(2 * t - 1);
    p.quadraticCurveTo(xm, prof((t0 + t1) / 2) + 22, bx(t1), prof(t1));
  }
  p.bezierCurveTo(cx + W * wr(1), y0 + 14, cx + W * 0.6, y0 - 2, cx + 70, y0 - 6);
  p.quadraticCurveTo(cx, y0 + 26, cx - 70, y0 - 6); p.closePath();
  blob(c, p, LACE, 3.8);
  c.save(); c.clip(p);
  // soft shadow under the chin and fold lines radiating from the neck, lace holes along the rim
  c.fillStyle = 'rgba(40,30,60,0.10)'; c.beginPath(); c.ellipse(cx, y0 + 4, 92, 30, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(60,50,80,0.28)'; c.lineWidth = 2; c.lineCap = 'round';
  for (let i = -6; i <= 6; i++) { const a = i * 0.2; c.beginPath(); c.moveTo(cx + Math.sin(a) * 76, y0 + 22 + Math.cos(a) * 4); c.lineTo(cx + Math.sin(a) * (W * 0.98) * (a > 0 ? kR : 1), y0 + 40 + drop * 0.5 * Math.cos(a)); c.stroke(); }
  c.fillStyle = 'rgba(60,50,80,0.45)';
  for (let i = 0; i < N * 2; i++) { const t = (i + 0.5) / (N * 2), xx = bx(t), yy = y0 + 42 + drop * Math.sin(Math.PI * t) ** 0.7 * 0.62 - 6 * Math.abs(2 * t - 1); c.beginPath(); c.arc(xx, yy + 4, 3.2, 0, 7); c.fill(); }
  c.restore();
}
function dutchDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, nx = shift + (view === 1 ? 10 : 0), sy = P.shY - 30, line = 'rgba(255,255,255,0.10)', dark = 'rgba(0,0,0,0.35)';
  c.save();
  // diagonal soft sheen + shoulder wing roll
  c.fillStyle = line; c.beginPath(); c.moveTo(nx - 190, sy + 20); c.lineTo(nx - 120, sy + 20); c.lineTo(nx - 40, hemY); c.lineTo(nx - 120, hemY); c.closePath(); c.fill();
  c.restore();
  if (view === 2) { stroke(c, `M${nx} ${sy + 30} V${hemY - 40}`, 2.6, dark); stroke(c, `M${nx - 130 * tw} ${hemY - 52} H${nx + 130 * tw}`, 6, '#4a3a2c'); return; }
  const k = view === 1 ? 0.84 : 1;
  stroke(c, `M${nx} ${sy + 70} V${hemY - 56}`, 3, dark);
  for (let i = 0; i < 8; i++) { const by = sy + 100 + i * 46; if (by > hemY - 70) break; button(c, nx - 22 * k, by, 8, '#c8a64a'); }
  for (let i = 0; i < 8; i++) { const by = sy + 100 + i * 46; if (by > hemY - 70) break; button(c, nx + 22 * k, by, 8, '#c8a64a'); }
  // belt with a gold buckle
  const by = hemY - 62;
  blob(c, poly([[nx - 130 * tw, by - 14], [nx + 130 * tw, by - 14], [nx + 130 * tw, by + 16], [nx - 130 * tw, by + 16]]), '#4a3a2c', 3);
  blob(c, poly([[nx - 22, by - 20], [nx + 22, by - 20], [nx + 22, by + 22], [nx - 22, by + 22]]), GOLD, 3);
  c.fillStyle = '#2d2a38'; c.fillRect(nx - 11, by - 10, 22, 22);
  // pocket slashes
  for (const s of [-1, 1]) stroke(c, `M${nx + s * 70 * tw * k} ${by - 90} l${s * 38} 40`, 3, dark);
  // skirt pleats (peplum) under the belt
  for (let i = -6; i <= 6; i++) stroke(c, `M${nx + i * 20 * tw} ${by + 18} V${hemY + 4}`, 2, 'rgba(0,0,0,0.26)', 'butt');
}
/** white lace cuff turned back over the wrist (hand origin = wrist, hand points +y) + palm anchor */
function dutchHand(c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; gest: string; O: any; pose: any; kind: any; ang: number }) {
  reportHand(c, x.side, x.ang);
  const cuff = new Path2D(); cuff.moveTo(-30, -26); cuff.lineTo(30, -26); cuff.lineTo(36, 4);
  for (let i = 0; i < 4; i++) cuff.quadraticCurveTo(36 - (i + 0.5) * 18, 20, 36 - (i + 1) * 18, 4);
  cuff.closePath();
  blob(c, cuff, LACE, 3.2);
  c.save(); c.clip(cuff); stroke(c, 'M-34 -6 H34', 2, 'rgba(60,50,80,0.35)'); c.fillStyle = 'rgba(60,50,80,0.4)'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(27 - i * 18, 8, 2.4, 0, 7); c.fill(); } c.restore();
}

// ================================================================================================ BRITISH NEGOTIATOR
const WIG = '#f6f3ec', WIG_D = '#d8d3c6';
/** curly powdered wig: a tall rolled front, a cap, and three tiers of sausage curls over each ear (each with its own spiral) */
function britishWig(c: CanvasRenderingContext2D, x: { O: any; st: any; kind: any; lift: number; rot: number }) {
  const v = x.st.yaw === 1 ? 1 : 0, back = x.st.yaw === 2, y0 = -204;
  const { cx, hw } = skull(v, y0);
  const fw = v ? 12 : 0;
  c.save(); c.translate(0, y0 - x.lift); c.rotate(x.rot);
  const parts: Path2D[] = [], spirals: { x: number; y: number; rx: number; ry: number }[] = [];
  const curl = (px: number, py: number, rx: number, ry: number) => { parts.push(ell(px, py, rx, ry)); spirals.push({ x: px, y: py, rx, ry }); };
  // cap over the skull
  const cap = new Path2D();
  cap.moveTo(cx - hw - 6, 56); cap.bezierCurveTo(cx - hw - 30, -30, cx - hw * 0.6, -92, cx + fw * 0.4, -98);
  cap.bezierCurveTo(cx + hw * 0.7, -92, cx + hw + 30, -30, cx + hw + 6, 56);
  if (back) { cap.lineTo(cx + hw - 6, 150); cap.quadraticCurveTo(cx, 176, cx - hw + 6, 150); cap.closePath(); }
  else { cap.lineTo(cx + hw - 12, 50); cap.bezierCurveTo(cx + hw * 0.7, -2, cx + hw * 0.4, -18, cx + fw, -12); cap.bezierCurveTo(cx - hw * 0.4, -18, cx - hw * 0.7, -2, cx - hw + 12, 50); cap.closePath(); }
  parts.push(cap);
  // tall rolled front: two big roll curls rising above the forehead, plus a row along the crown line
  curl(cx - 44 + fw, -52, 34, 26); curl(cx + 44 + fw, -52, 34, 26); curl(cx + fw * 0.8, -78, 40, 26);
  curl(cx - 84 + fw * 0.5, -30, 26, 22); curl(cx + 84 + fw * 0.8, -30, 26, 22);
  // sausage-curl tiers beside the face (3 each side)
  for (const sd of [-1, 1]) {
    const hwSide = sd < 0 ? hw * (v ? 0.8 : 1) : hw * (v ? 1.04 : 1);
    const edge = cx + sd * (hwSide + 22);
    for (let i = 0; i < 3; i++) {
      const w = 30 - i * 1.5, h = 19, yy = 18 + i * 40;
      if (back || !(v && sd < 0 && i === 2)) curl(edge + sd * (i % 2 ? -2 : 6), yy, w, h);
    }
  }
  if (back) { for (let i = 0; i < 4; i++) { curl(cx - 70 + i * 47, 120 + (i % 2) * 6, 30, 22); } for (let i = 0; i < 3; i++) curl(cx - 46 + i * 46, 80, 32, 22); }
  unionBlob(c, parts, WIG, 3.8);
  // powder shading + curl spirals + hairline roll lines
  if (!back) { c.save(); c.clip(cap); c.fillStyle = 'rgba(120,110,90,0.16)'; c.beginPath(); c.ellipse(cx + hw * 0.5, 10, hw * 0.55, 50, 0, 0, 7); c.fill(); c.restore(); }
  c.lineCap = 'round';
  for (const s of spirals) {
    c.strokeStyle = 'rgba(70,60,50,0.55)'; c.lineWidth = 2.2; c.beginPath();
    for (let i = 0; i <= 22; i++) { const t = i / 22, a = t * 8.2, rr = 1 - 0.8 * t; const px = s.x + Math.cos(a) * s.rx * 0.78 * rr, py = s.y + Math.sin(a) * s.ry * 0.78 * rr; if (i) c.lineTo(px, py); else c.moveTo(px, py); }
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 3; c.beginPath(); c.arc(s.x - s.rx * 0.3, s.y - s.ry * 0.45, s.rx * 0.28, 3.5, 5.2); c.stroke();
  }
  c.restore();
  if (!back) drawMono(c, v, 'face'); // the monocle sits in front of the wig curls
}
/** monocle ring (gold) + chain in the head frame. stage 'face': drawn while the ring is up at the face (y < FRONT_Y); stage 'front': drawn after the cravat once it dangles over the chest */
const FRONT_Y = -22;
function drawMono(c: CanvasRenderingContext2D, v: number, stage: 'face' | 'front') {
  const r = runOf(), e = HA.eyes(v)[1];
  const m = r.mono ?? { x: e[0], y: e[1], rot: 0, glint: 0 };
  if ((stage === 'front') !== (m.y > FRONT_Y)) return;
  const anchor: V = [e[0] + 46, 6], R = 34;
  // the chain runs from the collar anchor to the ring's edge nearest the anchor, sagging a little
  const dx = m.x - anchor[0], dy = m.y - anchor[1], dl = Math.hypot(dx, dy) || 1, rx = m.x - (dx / dl) * R, ry = m.y - (dy / dl) * R;
  const sag = Math.max(0, 1 - dl / 110) * 26 + 6;
  const d = `M${anchor[0]} ${anchor[1]} Q${(anchor[0] + rx) / 2 + 6} ${(anchor[1] + ry) / 2 + sag} ${rx} ${ry}`;
  stroke(c, d, 5.4, INK); stroke(c, d, 2.4, GOLD);
  c.save(); c.translate(m.x, m.y); c.rotate(m.rot ?? 0);
  c.fillStyle = 'rgba(210,238,255,0.28)'; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
  c.strokeStyle = INK; c.lineWidth = 14; c.beginPath(); c.arc(0, 0, R, 0, 7); c.stroke();
  c.strokeStyle = GOLD; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, R, 0, 7); c.stroke();
  c.strokeStyle = GOLD_L; c.lineWidth = 2.2; c.beginPath(); c.arc(0, 0, R + 1.5, 3.6, 5.0); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-18, -8); c.lineTo(-6, -20); c.stroke(); c.lineWidth = 2.4; c.beginPath(); c.moveTo(-22, 2); c.lineTo(-14, -6); c.stroke();
  const g = clamp(m.glint ?? 0, 0, 1);
  if (g > 0.02) { c.save(); c.translate(-14, -14); c.fillStyle = '#fff'; const L = 10 + 26 * g, W = 2 + 3 * g; c.beginPath(); for (const [dx, dy] of [[0, -L], [W, -W], [L, 0], [W, W], [0, L], [-W, W], [-L, 0], [-W, -W]]) c.lineTo(dx, dy); c.closePath(); c.fill(); c.restore(); }
  c.restore();
}
function britishFace(c: CanvasRenderingContext2D, x: { st: any; kind: any; hv: number; O: any }) { mouthShape(c, x.hv); }
function britishDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, nx = shift + (view === 1 ? 10 : 0), sy = P.shY - 30, red = x.O.torso as string, redD = shadeHex(red, -0.22), redL = shadeHex(red, 0.12);
  const dark = 'rgba(0,0,0,0.35)';
  if (view === 2) {
    stroke(c, `M${nx} ${sy + 30} V${hemY}`, 3, dark);
    for (let i = 0; i < 2; i++) { button(c, nx - 16, hemY - 70 - i * 0, 7, GOLD); button(c, nx + 16, hemY - 70, 7, GOLD); break; }
    stroke(c, `M${nx - 20} ${hemY - 20} Q${nx} ${hemY + 20} ${nx + 20} ${hemY - 20}`, 3, dark);
    return;
  }
  const k = view === 1 ? 0.84 : 1;
  // cream waistcoat V between the lapels
  const vest = poly([[nx - 46 * k, sy + 10], [nx + 46 * k, sy + 10], [nx + 30 * k, hemY - 30], [nx - 30 * k, hemY - 30]]);
  c.fillStyle = '#efe8d4'; c.fill(vest);
  stroke(c, `M${nx - 46 * k} ${sy + 10} L${nx - 30 * k} ${hemY - 30}`, 3.4); stroke(c, `M${nx + 46 * k} ${sy + 10} L${nx + 30 * k} ${hemY - 30}`, 3.4);
  for (let i = 0; i < 5; i++) button(c, nx, sy + 120 + i * 50, 6, GOLD_D);
  // coat fronts with gold braid edge and two columns of gold buttons
  for (const s of [-1, 1]) {
    const kk = s > 0 ? k : 1, ex = nx + s * 46 * kk;
    const front = poly([[ex, sy + 4], [ex + s * 58 * kk, sy + 4], [ex + s * 70 * kk, hemY - 20], [nx + s * 30 * kk, hemY - 30]]);
    c.fillStyle = redL; c.fill(front);
    stroke(c, `M${ex} ${sy + 8} L${nx + s * 30 * kk} ${hemY - 30}`, 4, GOLD);
    for (let i = 0; i < 6; i++) { const by = sy + 60 + i * 50, bxx = nx + s * (62 - i * 3) * kk; button(c, bxx, by, 9, GOLD); }
    // pocket flap with gold edge
    const px = nx + s * 96 * tw * kk, py = hemY - 120;
    const fl = poly([[px - 36, py - 6], [px + 36, py + 6], [px + 34, py + 34], [px - 38, py + 22]]);
    c.fillStyle = redD; c.fill(fl); stroke(c, fl, 3); stroke(c, `M${px - 36} ${py - 6} L${px + 36} ${py + 6}`, 2.6, GOLD);
    button(c, px - 18 * s, py + 24, 6, GOLD);
  }
  // coat skirt vents + hem trim
  stroke(c, `M${nx} ${hemY - 30} V${hemY + 4}`, 2.4, dark);
  stroke(c, `M${nx - 120 * tw} ${hemY - 8} Q${nx} ${hemY + 6} ${nx + 120 * tw} ${hemY - 8}`, 4, GOLD);
}
/** white ruffled cravat + jabot over the chest */
function britishCravat(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number; st: any; pose: any }) {
  const { P, shift, view } = x, y0 = P.neckY + 8, cx = shift * 0.5 + (view === 1 ? 5 : 0);
  if (view === 2) { blob(c, new Path2D(`M${cx - 70} ${y0 - 6} Q${cx} ${y0 + 8} ${cx + 70} ${y0 - 6} L${cx + 76} ${y0 + 28} Q${cx} ${y0 + 44} ${cx - 76} ${y0 + 28}Z`), LACE, 3.6); return; }
  // neck wrap
  blob(c, new Path2D(`M${cx - 78} ${y0 - 8} Q${cx} ${y0 + 18} ${cx + 78} ${y0 - 8} L${cx + 88} ${y0 + 34} Q${cx} ${y0 + 56} ${cx - 88} ${y0 + 34}Z`), LACE, 3.8);
  // jabot: stacked ruffle scallops hanging down the chest
  const scal = (yy: number, w: number, n: number) => { const p = new Path2D(); const x0 = cx - w; p.moveTo(x0, yy); for (let i = 0; i < n; i++) p.quadraticCurveTo(x0 + (i + 0.5) * (2 * w / n), yy + 24, x0 + (i + 1) * (2 * w / n), yy); p.lineTo(cx + w - 6, yy - 30); p.lineTo(cx - w + 6, yy - 30); p.closePath(); return p; };
  for (const [dy, w, n] of [[y0 + 118, 38, 3], [y0 + 84, 50, 4], [y0 + 52, 64, 5]] as [number, number, number][]) { const p = scal(dy, w, n); blob(c, p, LACE, 3.4); c.save(); c.clip(p); c.strokeStyle = 'rgba(80,70,100,0.3)'; c.lineWidth = 1.8; for (let i = 0; i < n; i++) { const xx = cx - w + (i + 0.5) * (2 * w / n); c.beginPath(); c.moveTo(xx, dy - 20); c.lineTo(xx, dy + 12); c.stroke(); } c.restore(); }
  button(c, cx, y0 + 40, 7, '#c8321f'); // ruby stickpin
  // the head frame origin is the chin on the neck: a dangling monocle is drawn here (over the jabot)
  c.save(); c.translate(cx + (view === 1 ? 0 : 0), P.neckY); drawMono(c, view === 1 ? 1 : 0, 'front'); c.restore();
}
/** big gold-edged turned-back cuff (hand origin = wrist) */
function britishHand(c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; gest: string; O: any; pose: any; kind: any; ang: number }) {
  reportHand(c, x.side, x.ang);
  const red = x.O.torso as string, cuff = poly([[-34, -64], [34, -64], [44, 6], [-44, 6]]);
  blob(c, cuff, shadeHex(red, -0.05), 3.4);
  c.save(); c.clip(cuff); stroke(c, 'M-48 2 H48', 7, GOLD, 'butt'); stroke(c, 'M-40 -58 H40', 4, GOLD, 'butt'); c.restore();
  for (let i = -1; i <= 1; i++) button(c, i * 17, -30, 5.2, GOLD);
  // white shirt ruffle peeking out below
  const ruf = new Path2D(); ruf.moveTo(-40, 6); for (let i = 0; i < 4; i++) ruf.quadraticCurveTo(-40 + (i + 0.5) * 20, 24, -40 + (i + 1) * 20, 6); ruf.closePath();
  blob(c, ruf, LACE, 3);
}

// ================================================================================================ BORED NPC (plain Gray NPC, optional straw hat)
function strawHat(c: CanvasRenderingContext2D, x: { O: any; st: any; kind: any; lift: number; rot: number }) {
  const r = (EXT_STATE.pose?.run ?? {}) as { straw?: number }; if (r.straw === 0) return;
  const v = x.st.yaw === 1 ? 1 : 0, y0 = -204, { cx, hw } = skull(v, y0);
  c.save(); c.translate(0, y0 - x.lift); c.rotate(x.rot);
  const straw = '#e2c57c', strawD = '#c4a35a', BW = hw * 1.75;
  const brim = ell(cx, 2, BW, 28);
  blob(c, brim, strawD, 3.8);
  c.save(); c.clip(brim); c.strokeStyle = 'rgba(90,60,20,0.35)'; c.lineWidth = 2; for (let i = -9; i <= 9; i++) { c.beginPath(); c.ellipse(cx, 2, Math.abs(i) * BW / 9.4 + 8, Math.abs(i) * 28 / 9.4 + 3, 0, 0, 7); c.stroke(); } c.restore();
  const crown = new Path2D(); crown.moveTo(cx - hw * 0.92, -2); crown.bezierCurveTo(cx - hw * 0.95, -74, cx - hw * 0.5, -96, cx, -96); crown.bezierCurveTo(cx + hw * 0.5, -96, cx + hw * 0.95, -74, cx + hw * 0.92, -2); crown.bezierCurveTo(cx + hw * 0.4, 12, cx - hw * 0.4, 12, cx - hw * 0.92, -2); crown.closePath();
  blob(c, crown, straw, 3.8);
  c.save(); c.clip(crown); c.strokeStyle = 'rgba(120,85,30,0.3)'; c.lineWidth = 2; for (let i = 0; i < 9; i++) { const yy = -86 + i * 11; c.beginPath(); c.moveTo(cx - hw, yy); c.quadraticCurveTo(cx, yy + 10, cx + hw, yy); c.stroke(); }
  c.fillStyle = '#c0392b'; c.beginPath(); c.moveTo(cx - hw, -26); c.quadraticCurveTo(cx, -12, cx + hw, -26); c.lineTo(cx + hw, -6); c.quadraticCurveTo(cx, 8, cx - hw, -6); c.closePath(); c.fill();
  stroke(c, `M${cx - hw} -26 Q${cx} -12 ${cx + hw} -26`, 2.6); stroke(c, `M${cx - hw} -6 Q${cx} 8 ${cx + hw} -6`, 2.6); c.restore();
  c.restore();
}
function boredFace(c: CanvasRenderingContext2D, x: { st: any; kind: any; hv: number; O: any }) {
  const v = x.hv, r = runOf(), q = clamp(r.squint ?? 0, 0, 1);
  if (q > 0.02) {
    // narrowed eyes: the head's own eyes are covered by two flat thick lines with heavy upper lids (hard flat shapes, no in-between)
    const eyes = HA.eyes(v);
    for (const e of eyes) { c.save(); c.translate(e[0], e[1]); c.fillStyle = '#a8a8a8'; c.fillRect(-24, -20, 48, 40); stroke(c, `M-17 1 Q0 ${-3 * (1 - q)} 17 1`, 6.6, INK); stroke(c, `M-20 -9 L18 ${-9 + 3 * q}`, 3, INK); c.restore(); }
  }
  mouthShape(c, v);
}

// ================================================================================================ TIME TRAVELER (ww1 look + anchors)
function registerRig() {
  registerWw1Ext();
  const T = EXT_RIGS.ww1_traveler;
  EXT_RIGS.run_traveler = { ...T, hand: (c, x) => { if (x.side < 0) T.hand!(c, x); reportHand(c, x.side, x.ang); } };
  EXT_RIGS.run_dutch = { detail: dutchDetail, hat: dutchHat, neckwear: dutchCollar, face: (c, x) => mouthShape(c, x.hv), hand: dutchHand };
  EXT_RIGS.run_british = { detail: britishDetail, hat: britishWig, neckwear: britishCravat, face: britishFace, hand: britishHand };
  EXT_RIGS.run_bored = { hat: strawHat, face: boredFace, hand: (c, x) => reportHand(c, x.side, x.ang) };
}
export function registerRunExt() {
  registerRig();
  OUTFITS.run_traveler = { ...OUTFITS.ww1_traveler, ext: 'run_traveler' };
  OUTFITS.run_dutch = { torso: '#2d2a38', sleeve: '#2d2a38', trousers: '#241f2b', shoe: '#17151b', hem: 'jacket', ext: 'run_dutch', bands: [{ t: 0.45, w: 4, color: 'rgba(255,255,255,0.12)' }], build: 1.02 };
  OUTFITS.run_british = { torso: '#b3262b', sleeve: '#b3262b', trousers: '#ece5d0', shoe: '#17151b', hem: 'long', ext: 'run_british', build: 1.0 };
  OUTFITS.run_bored = { ext: 'run_bored', build: 0.92 };
}
