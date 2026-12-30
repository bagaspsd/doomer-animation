// "Gate" episode cast extension for the from-scratch drawer (scratch.ts): Time Traveler (gray scarf + blue watch), the Ruler and the Sailor (customised Gray NPCs).
// Plain Canvas 2D vector art, same #111 ink / outline weights as scratch.ts. Hooks only through EXT_RIGS / OUTFITS (+ the additive ExtRig.arm hook): nothing else changes.
//
// Pose extras (StumblePose.run, read by the hooks):
//   gw                       gesture weights per hand (see run cast)
//   smug 0..1, frown 0..1    mouth curve (own mouth: flat line at 0 / 0, toothy grin at smug 1, downturned at frown 1), jaw 0..1 open mouth, yell 0..1 wide yelling mouth, cheeks 0..1
//   brow { l:[lift,tilt], r:[lift,tilt] }   Ruler's thick eyebrows (px lift, + tilt = inner end down)
//   scarf { a, b }           Traveler scarf tail: angle of the upper half (rad, + swings to screen right), b = extra angle of the lower half (lag)
//   compass { show, ang, open }   Sailor's brass compass drawn in the sprite (right hand); ang = needle angle (rad), show 0 hides it (use a 3D prop at the palm anchor)
//   cap { flop }             Sailor's velvet cap: flop (rad) swing of the floppy crown
//   turban { sway }          Ruler's turban: top sways (px)
//   brooch 0..1              gold brooch glint
// Every hand hook reports the palm anchor (EXT_STATE.out.handL / handR = px of the 1024 frame, y down) + hand angle (angL / angR); the Traveler's watch face is reported as watchL.
import { OUTFITS, EXT_RIGS, EXT_STATE, extCanvasPt, HA, INK, blob, stroke, smoothPath, shadeHex, limb, samples } from './scratch';
import { registerWw1Ext } from './ww1_ext';
import { fixNoseMouth, reportHand } from './run_ext';

type V = [number, number];
const GOLD = '#e0b83c', GOLD_D = '#a98825', GOLD_L = '#f6e08e';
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
type RunX = {
  smug?: number; frown?: number; jaw?: number; yell?: number; cheeks?: number; brow?: { l: V; r: V };
  scarf?: { a: number; b: number }; compass?: { show?: number; ang?: number; open?: number }; cap?: { flop?: number }; turban?: { sway?: number }; brooch?: number; gw?: unknown;
};
const runOf = (): RunX => (EXT_STATE.pose?.run ?? {}) as RunX;

// ================================================================================================ own mouth (Gray NPCs): smirk .. grin, frown, jaw drop, yell
export function gateMouth(c: CanvasRenderingContext2D, v: number, at?: V) {
  const r = runOf(), s = clamp(r.smug ?? 0, 0, 1), fr = clamp(r.frown ?? 0, 0, 1), jaw = clamp(r.jaw ?? 0, 0, 1), yl = clamp(r.yell ?? 0, 0, 1);
  const [mx0, my0] = at ?? HA.mouth(v), mx = mx0, my = my0 + (at ? 5.4 : 8.4), k = v ? 0.82 : 1; // sheet: mouth 1.04 e below the eyes, width 0.77 e
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  if (yl > 0.001 || jaw > 0.001) {
    // open mouth: jaw (oval, teeth strip on top, tongue) and yell (taller + wider, lower teeth too)
    const o = Math.max(jaw, yl), rx = (20 + 12 * jaw + 20 * yl) * k, ry = 8 + 18 * jaw + 22 * yl, cy = my + 4 + 6 * jaw + 12 * yl;
    const p = ell(mx, cy, rx, ry);
    c.strokeStyle = INK; c.lineWidth = 10; c.stroke(p); c.fillStyle = '#2a0f14'; c.fill(p);
    c.save(); c.clip(p);
    c.fillStyle = '#7e2f3c'; c.beginPath(); c.ellipse(mx, cy + ry * 0.75, rx * 0.8, ry * 0.5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f6f3ea'; c.fillRect(mx - rx, cy - ry, rx * 2, 10 + 4 * o); stroke(c, `M${mx - rx} ${cy - ry + 10 + 4 * o} H${mx + rx}`, 2.4);
    if (yl > 0.3) { c.fillStyle = '#f6f3ea'; c.fillRect(mx - rx * 0.7, cy + ry - 9, rx * 1.4, 10); }
    c.restore(); c.restore(); return;
  }
  const w = (32 + 22 * s - 6 * fr) * k, rise = 22 * s - 14 * fr;
  const L: V = [mx - w, my - rise * 0.4], R: V = [mx + w, my - rise];
  const open = clamp((s - 0.35) / 0.65, 0, 1), depth = 8 + 18 * open, sag = 2 + 8 * s;
  if (open > 0.02) {
    const up = new Path2D(); up.moveTo(L[0], L[1]); up.quadraticCurveTo(mx, my + sag, R[0], R[1]);
    const gr = new Path2D(); gr.moveTo(L[0], L[1]); gr.quadraticCurveTo(mx, my + sag, R[0], R[1]);
    gr.bezierCurveTo(R[0] - w * 0.12, R[1] + depth * 0.9, mx + w * 0.45, my + depth + 6, mx, my + depth + 6);
    gr.bezierCurveTo(mx - w * 0.5, my + depth + 6, L[0] + w * 0.14, L[1] + depth * 0.8, L[0], L[1]); gr.closePath();
    c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 9; c.stroke(gr); c.fillStyle = '#f6f3ea'; c.fill(gr);
    c.save(); c.clip(gr);
    c.fillStyle = '#2a0f14'; c.beginPath(); c.ellipse(mx + 6, my + depth + 4, w * 0.7, depth * 0.38, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(17,17,17,0.75)'; c.lineWidth = 2.2;
    for (let i = -4; i <= 4; i++) { const x = mx + i * (w * 0.2); c.beginPath(); c.moveTo(x, my - 6); c.lineTo(x + 1, my + depth * 0.62); c.stroke(); }
    c.restore();
    stroke(c, up, 6, INK);
  } else {
    const line = new Path2D(); line.moveTo(L[0], L[1]); line.quadraticCurveTo(mx + 6, my + 12 * s - 16 * fr, R[0], R[1]); stroke(c, line, 6.4, INK);
  }
  const ch = clamp(r.cheeks ?? s, 0, 1);
  if (ch > 0.05) for (const [q, sd] of [[R, 1], [L, -1]] as [V, number][]) stroke(c, `M${q[0] + sd * 6} ${q[1] - 12} q${sd * 14} ${10 + 8 * ch} ${sd * 2} ${26 + 10 * ch}`, 3, INK);
  c.restore();
}

// ================================================================================================ TIME TRAVELER: gray scarf + blue watch
const BLUE = '#2f86ff', BLUE_D = '#1458c8', BLUE_L = '#8cc4ff';
function blueWatch(c: CanvasRenderingContext2D, glow: number, side: -1 | 1, ang: number) {
  const g = clamp(glow, 0, 1), k = 0.55 + 0.45 * g;
  const f0 = clamp((Math.abs(Math.sin(ang)) - 0.3) / 0.5, 0, 1), f = f0 * f0 * (3 - 2 * f0);
  const R = 19, rx = R * lerp(0.34, 1, f), off = side * (1 - f) * 20, cy = -2;
  c.save();
  const strap = poly([[-24, -14], [24, -14], [24, 10], [-24, 10]]);
  blob(c, strap, '#1d2230', 3.4); c.save(); c.clip(strap); stroke(c, 'M-26 -10 H26', 2, BLUE_D); stroke(c, 'M-26 6 H26', 2, BLUE_D); c.restore();
  blob(c, ell(off, cy, rx + 5, R + 5), '#cfd6dc', 3.8);
  c.fillStyle = '#06142e'; c.fill(ell(off, cy, rx, R));
  c.save(); c.globalCompositeOperation = 'source-atop';
  const gr = c.createRadialGradient(off, cy, 4, off, cy, 26 + 16 * g);
  gr.addColorStop(0, `rgba(90,160,255,${0.55 * k})`); gr.addColorStop(1, 'rgba(47,134,255,0)');
  c.fillStyle = gr; c.fillRect(-90, -90, 180, 180); c.restore();
  c.save(); c.translate(off, cy); c.scale(rx / R, 1);
  c.strokeStyle = BLUE; c.lineWidth = 5 + 2.5 * g; c.beginPath(); c.arc(0, 0, R - 2.6, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = g > 0.5 ? '#e4f1ff' : BLUE_L; c.lineWidth = 1.8; c.beginPath(); c.arc(0, 0, R - 2.6, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = BLUE; c.lineWidth = 2; c.lineCap = 'round';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * 9.5, Math.sin(a) * 9.5); c.lineTo(Math.cos(a) * 12, Math.sin(a) * 12); c.stroke(); }
  c.lineWidth = 2.6; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -9); c.moveTo(0, 0); c.lineTo(6.5, 3); c.stroke();
  c.fillStyle = '#e4f1ff'; c.beginPath(); c.arc(0, 0, 2.4 + 1.6 * g, 0, Math.PI * 2); c.fill();
  c.restore();
  blob(c, poly([[off + rx + 4, cy - 5], [off + rx + 10, cy - 5], [off + rx + 10, cy + 5], [off + rx + 4, cy + 5]]), '#cfd6dc', 2.6);
  EXT_STATE.out[side < 0 ? 'watchL' : 'watchR'] = extCanvasPt(c, off, cy);
  c.restore();
}

const SCARF = '#b4b9c3', SCARF_D = '#8e94a1', SCARF_S = '#727987';
/** soft knitted gray scarf, part 1 (drawn BEFORE the arms, over the torso): a short end hanging over the chest centre on a 2-segment spring (run.scarf {a, b}); the other end is tucked into the jacket (a small bulge under the loops) */
function scarfTail(c: CanvasRenderingContext2D, x: { P: any; O: any; view: number; pose: any }) {
  const { P, view } = x, sc = (x.pose?.run?.scarf as { a: number; b: number } | undefined) ?? { a: 0, b: 0 };
  const yb = P.shY - 38, cx = (view === 1 ? 6 : 0) * 0.5 + (view === 1 ? 5 : 0), ks = view === 2 ? 1 : 1;
  const p0: V = [cx + (view === 2 ? -8 : 10), yb + 34], L1 = 52, L2 = view === 2 ? 46 : 58, a1 = clamp(sc.a, -0.7, 0.7) * 0.6, a2 = clamp(sc.a + sc.b, -0.9, 0.9);
  const p1: V = [p0[0] + Math.sin(a1) * L1, p0[1] + Math.cos(a1) * L1], p2: V = [p1[0] + Math.sin(a2) * L2, p1[1] + Math.cos(a2) * L2];
  const sp = samples([p0, p1, p2], 22), N = sp.length - 1, Lf: V[] = [], Rf: V[] = [];
  sp.forEach((q, i) => { const a = sp[Math.min(N, i + 1)], b = sp[Math.max(0, i - 1)]; let tx = a[0] - b[0], ty = a[1] - b[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; const w = lerp(17, 15, i / N) * ks; Lf.push([q[0] - ty * w, q[1] + tx * w]); Rf.push([q[0] + ty * w, q[1] - tx * w]); });
  const e = sp[N], pe = sp[N - 3]; let ex = e[0] - pe[0], ey = e[1] - pe[1]; const el = Math.hypot(ex, ey) || 1; ex /= el; ey /= el;
  for (let i = -2; i <= 2; i++) { const bx = e[0] + ey * i * 6, by = e[1] - ex * i * 6; const d = `M${bx} ${by} l${ex * 13} ${ey * 13}`; stroke(c, d, 4.6, INK); stroke(c, d, 2, SCARF_D); }
  const tail = smoothPath([...Lf, ...Rf.reverse()], true, 0.5);
  blob(c, tail, SCARF, 3.6);
  c.save(); c.clip(tail);
  for (const t of [0.52, 0.64, 0.86]) { const q0 = sp[Math.round(t * N)], q1 = sp[Math.min(N, Math.round(t * N) + 1)]; stroke(c, `M${q0[0] - 30} ${q0[1]} L${q1[0] + 30} ${q1[1]}`, 3.4, SCARF_S, 'butt'); }
  stroke(c, `M${sp[1][0]} ${sp[1][1]} L${sp[N - 2][0]} ${sp[N - 2][1]}`, 1.6, 'rgba(0,0,0,0.15)');
  c.restore();
}
/** part 2 (neckwear, after the head): two loosely wrapped loops hugging the neck under the chin, following the shoulder curve (narrow, not a bowl) */
function scarfLoops(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number }) {
  const { P, shift, view } = x, yb = P.shY - 38, cx = shift * 0.5 + (view === 1 ? 5 : 0), kx = view === 1 ? 5 : 0;
  const loop = (y: number, w: number, h: number, col: string, tilt: number) => {
    // a rounded band: top edge hidden under the chin, bottom edge sagging, ends curving up over the trapezius
    const p = new Path2D(`M${cx - w} ${y - 14 + tilt} C${cx - w - 6} ${y + h * 0.7} ${cx - w * 0.5} ${y + h} ${cx + kx} ${y + h} C${cx + w * 0.5} ${y + h} ${cx + w + 6} ${y + h * 0.7} ${cx + w} ${y - 14 - tilt} C${cx + w * 0.55} ${y - 2} ${cx - w * 0.55} ${y - 2} ${cx - w} ${y - 14 + tilt}Z`);
    blob(c, p, col, 3.6);
    c.save(); c.clip(p);
    for (let i = -4; i <= 4; i++) stroke(c, `M${cx + kx + i * (w / 4.6)} ${y - 2} Q${cx + kx + i * (w / 4.2)} ${y + h * 0.6} ${cx + kx + i * (w / 5.4)} ${y + h + 4}`, 1.4, 'rgba(0,0,0,0.14)', 'butt');
    stroke(c, `M${cx - w} ${y + h * 0.35} Q${cx + kx} ${y + h * 1.1} ${cx + w} ${y + h * 0.35}`, 3, SCARF_S, 'butt');
    c.restore();
  };
  if (view === 2) { loop(yb + 2, 66, 40, SCARF_D, 0); loop(yb + 18, 60, 38, SCARF, 0); return; }
  loop(yb + 4, 68, 38, SCARF_D, -3); loop(yb + 20, 62, 36, SCARF, 3);
  // tucked end: a small bulge where the other end disappears into the jacket (viewer-left)
  blob(c, ell(cx - 30 + kx, yb + 52, 17, 13, -0.4), SCARF_D, 3.2);
}
const T0 = (): any => { registerWw1Ext(); return EXT_RIGS.ww1_traveler; };

// ================================================================================================ RULER (Gray NPC): turban, beard, emerald kaftan
const EM = '#0d7c58', EM_D = '#095a40', EM_L = '#17a073', CRIMSON = '#a3262f';
/** tall white turban: a red cap showing through a V at the front, rolled cloth wraps, gold brooch with ruby; sways on a spring */
function turban(c: CanvasRenderingContext2D, x: { O: any; st: any; kind: any; lift: number; rot: number }) {
  const v = x.st.yaw === 1 ? 1 : 0, back = x.st.yaw === 2, y0 = -204, { cx, hw } = skull(v, y0), r = runOf();
  const sway = r.turban?.sway ?? 0, glint = clamp(r.brooch ?? 0, 0, 1);
  c.save(); c.translate(0, y0 - x.lift); c.rotate(x.rot);
  const W = hw * 1.2, H = 132, WH = '#f7f4ec', SH = '#d7d9e2', SH2 = '#b9bdcc';
  const q = (u: number) => sway * u * u; // top shifts sideways
  // dome silhouette
  const dome = new Path2D();
  dome.moveTo(cx - W, 8); dome.bezierCurveTo(cx - W * 1.12, -46, cx - W * 0.98 + q(0.4), -112, cx - W * 0.56 + q(0.7), -H * 0.86);
  dome.bezierCurveTo(cx - W * 0.3 + q(0.9), -H * 1.02, cx + W * 0.3 + q(1), -H * 1.02, cx + W * 0.56 + q(0.7), -H * 0.86);
  dome.bezierCurveTo(cx + W * 0.98 + q(0.4), -112, cx + W * 1.12, -46, cx + W, 8);
  dome.bezierCurveTo(cx + W * 0.6, 26, cx - W * 0.6, 26, cx - W, 8); dome.closePath();
  blob(c, dome, WH, 3.8);
  c.save(); c.clip(dome);
  // shading: soft cool shadow at the right and bottom
  const g = c.createLinearGradient(cx - W, 0, cx + W, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(120,130,170,0.32)');
  c.fillStyle = g; c.fillRect(cx - W * 1.3, -H * 1.1, W * 2.6, H * 1.3);
  if (!back) {
    // red cap, visible through a V-shaped gap at the front centre
    const bx = cx + (v ? hw * 0.28 : 0), cw = v ? 38 : 46;
    const cap = new Path2D(); cap.moveTo(bx - cw, 24); cap.bezierCurveTo(bx - cw - 4, -20, bx - cw * 0.7, -62, bx - cw * 0.3, -86); cap.quadraticCurveTo(bx, -96, bx + cw * 0.3, -86); cap.bezierCurveTo(bx + cw * 0.7, -62, bx + cw + 4, -20, bx + cw, 24); cap.closePath();
    c.fillStyle = '#c0242f'; c.fill(cap); c.lineWidth = 3.8; c.strokeStyle = INK; c.stroke(cap);
    c.save(); c.clip(cap); c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(bx + cw * 0.25, -100, cw, 140); c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.ellipse(bx - cw * 0.35, -42, 7, 26, 0.12, 0, 7); c.fill(); c.restore();
  }
  // wrap folds: curved rolls sweeping from the lower left up and across (left layer set), and the mirrored set from the right, overlapping in the middle
  const roll = (x0: number, y0_: number, x1: number, y1: number, bow: number, wd: number, tint: string) => {
    const d = new Path2D(); d.moveTo(x0, y0_); d.quadraticCurveTo((x0 + x1) / 2, (y0_ + y1) / 2 + bow, x1, y1);
    c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = wd + 7.6; c.stroke(d);
    c.strokeStyle = tint; c.lineWidth = wd; c.stroke(d);
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = wd * 0.22; const d2 = new Path2D(); d2.moveTo(x0 + 6, y0_ - wd * 0.26); d2.quadraticCurveTo((x0 + x1) / 2, (y0_ + y1) / 2 + bow - wd * 0.26, x1 - 12, y1 - wd * 0.2); c.stroke(d2);
  };
  const sy = (i: number) => -16 - i * 36;
  if (back) {
    for (let i = 0; i < 4; i++) roll(cx - W * (1.0 - i * 0.12), sy(i) + 14, cx + W * (0.96 - i * 0.12) + q(0.5), sy(i) - 6, 22, 40, i % 2 ? WH : '#eef0f6');
  } else {
    // lower band (full width, slanted), then the two crossing wrap sets leaving the V
    roll(cx - W * 1.02, 4, cx + W * 1.02, -8, 20, 42, '#f2f3f8');
    for (let i = 0; i < 3; i++) { roll(cx - W * (1.02 - i * 0.1), sy(i + 1) + 26, cx + W * 0.12 + q(0.3) + (v ? 18 : 0), sy(i + 1) - 40, -6, 38, i % 2 ? WH : '#eef0f6'); }
    for (let i = 0; i < 3; i++) { roll(cx + W * (1.02 - i * 0.1), sy(i + 1) + 20, cx - W * 0.12 + q(0.3) + (v ? 18 : 0), sy(i + 1) - 36, -6, 36, i % 2 ? '#eef0f6' : WH); }
    // top bulb
    roll(cx - W * 0.5 + q(0.8), -H * 0.74, cx + W * 0.5 + q(0.8), -H * 0.78, -14, 34, WH);
  }
  c.restore();
  c.lineWidth = 3.8; c.strokeStyle = INK; c.stroke(dome);
  if (!back) {
    // gold brooch with a ruby on the red cap
    const bx = cx + (v ? hw * 0.28 : 0), by = -30;
    c.save(); c.translate(bx, by);
    const star = new Path2D(); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, rr = i % 2 ? 17 : 22; star.lineTo(Math.cos(a) * rr * (v ? 0.86 : 1), Math.sin(a) * rr); } star.closePath();
    blob(c, star, GOLD, 3.4);
    blob(c, ell(0, 0, 13, 13), GOLD_D, 2.4); blob(c, ell(0, 0, 9, 9), '#d92a3a', 2.2);
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.arc(-3, -3.4, 2.6, 0, 7); c.fill();
    if (glint > 0.02) { c.fillStyle = '#fff'; const L = 8 + 26 * glint, Wd = 2 + 3 * glint; c.beginPath(); for (const [dx, dy] of [[0, -L], [Wd, -Wd], [L, 0], [Wd, Wd], [0, L], [-Wd, Wd], [-L, 0], [-Wd, -Wd]]) c.lineTo(dx - 8, dy - 8); c.closePath(); c.fill(); }
    c.restore();
  }
  c.restore();
}
/** thick dark beard framing the mouth, a bushy moustache and thick brows (front + 3/4); the mouth sits in a skin "window" so a closed mouth still reads */
const BEARD = '#2a1c18', BEARD_L = '#53392f';
function rulerFace(c: CanvasRenderingContext2D, x: { st: any; kind: any; hv: number; O: any }) {
  const v = x.hv; fixNoseMouth(c, v);
  const r = runOf(), ys = [-124, -108, -90, -72, -54, -36, -18, -2];
  const L = ys.map((y) => HA.hw(v, y).l), Rr = ys.map((y) => HA.hw(v, y).r);
  const [mx, my0] = HA.mouth(v), my = my0 + 5.4, cxh = (L[7] + Rr[7]) / 2 + (v ? 12 : 0), ww = Rr[7] - L[7];
  // beard mass: sideburns up to the ear line, hugging the jaw, rounded bulb below the chin
  const outer: V[] = [];
  ys.forEach((y, i) => outer.push([L[i] - (i < 2 ? 2 : 6 + i * 0.6), y]));
  outer.push([L[7] + 8, 22], [cxh - ww * 0.26, 52], [cxh, 66], [cxh + ww * 0.26, 52], [Rr[7] - 8, 22]);
  for (let i = 7; i >= 0; i--) outer.push([Rr[i] + (i < 2 ? 2 : 6 + i * 0.6), ys[i]]);
  // inner upper edge across the cheeks (right sideburn top -> above the moustache -> left sideburn top)
  const inner: V[] = [[Rr[0] - 14, -118], [Rr[2] - 24, -92], [mx + 70, -66], [mx, -62], [mx - 70, -66], [L[2] + 24, -92], [L[0] + 14, -118]];
  const beard = smoothPath([...outer, ...inner], true, 0.9);
  blob(c, beard, BEARD, 3.8);
  c.save(); c.clip(beard);
  // flowing locks + highlight strokes
  for (let i = 0; i < 9; i++) { const u = (i + 0.5) / 9, bx = lerp(L[3] + 10, Rr[3] - 10, u), tx = lerp(cxh - 36, cxh + 36, u); stroke(c, `M${bx} -62 Q${(bx + tx) / 2 + (u - 0.5) * 14} 6 ${tx} ${54 + 8 * Math.sin(u * 6)}`, 2.2, BEARD_L, 'round'); }
  c.restore();
  // skin window for the mouth (own outline), then the moustache over its top edge
  const hw = (v ? 54 : 62), win = ell(mx + (v ? 2 : 0), my + 18, hw, 25);
  c.fillStyle = '#a8a8a8'; c.fill(win); stroke(c, win, 4, INK);
  gateMouth(c, v, [mx, my0 + 12]);
  // moustache: two heavy wings rising at the tips (v: the far wing is shorter)
  const kF = v ? 0.78 : 1, wing = (s: number, k: number) => {
    const X = (u: number) => mx + s * u * k, pts: V[] = [[X(0), -66], [X(26), -70], [X(54), -62], [X(78), -48], [X(90), -34], [X(84), -22], [X(62), -30], [X(36), -34], [X(12), -34], [X(0), -36]];
    return smoothPath(pts, true, 0.9);
  };
  unionBlob(c, [wing(-1, 1), wing(1, kF), ell(mx, -52, 28, 13)], BEARD, 3.6);
  c.strokeStyle = BEARD_L; c.lineWidth = 2.2; c.lineCap = 'round';
  for (const [s, k] of [[-1, 1], [1, kF]] as [number, number][]) { c.beginPath(); c.moveTo(mx + s * 10 * k, -62); c.quadraticCurveTo(mx + s * 48 * k, -68, mx + s * 80 * k, -48); c.stroke(); }
  // brows: thick caterpillars over the eyes, lift / tilt from run.brow
  const eyes = HA.eyes(v), br = r.brow ?? { l: [0, 0] as V, r: [0, 0] as V };
  eyes.forEach((e, i) => {
    const b = i === 0 ? br.l : br.r, sd = i === 0 ? -1 : 1, bw = v && i === 1 ? 24 : 34, cy = e[1] - 30 - b[0], tl = b[1] * sd;
    const p = new Path2D(); p.moveTo(e[0] - bw, cy + 8 - tl * bw * 0.6 * -1 * 0); p.quadraticCurveTo(e[0], cy - 12 + tl * 10, e[0] + bw, cy + 6 + tl * 0);
    // inner end (towards the nose) goes down with + tilt
    const inx = e[0] - sd * bw, outx = e[0] + sd * bw, iny = cy + 4 + b[1] * 26, outy = cy + 2 - b[1] * 10;
    const q = new Path2D(); q.moveTo(inx, iny); q.quadraticCurveTo(e[0], cy - 10, outx, outy); q.lineTo(outx, outy + 11); q.quadraticCurveTo(e[0], cy + 4, inx, iny + 12); q.closePath();
    blob(c, q, BEARD, 3.2); void p;
  });
}
const RULER_CUFF = '#f0c840';
function kaftanDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, nx = shift + (view === 1 ? 10 : 0), sy = P.shY - 30, line = 'rgba(0,0,0,0.30)';
  const em = x.O.torso as string;
  // soft cloth sheen (diagonal) + dark inner folds
  c.save(); c.fillStyle = 'rgba(255,255,255,0.09)'; c.beginPath(); c.moveTo(nx - 190, sy + 20); c.lineTo(nx - 110, sy + 20); c.lineTo(nx - 20, hemY); c.lineTo(nx - 120, hemY); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.12)'; c.beginPath(); c.moveTo(nx + 70, sy + 80); c.lineTo(nx + 190, sy + 80); c.lineTo(nx + 230, hemY); c.lineTo(nx + 120, hemY); c.closePath(); c.fill(); c.restore();
  const wy = P.waistY - 10; // sash line
  const gold = (d: string, w = 4) => stroke(c, d, w, GOLD);
  if (view === 2) {
    stroke(c, `M${nx} ${sy + 40} V${wy - 20}`, 2.6, line); stroke(c, `M${nx} ${wy + 26} V${hemY}`, 2.6, line);
    // sash band + hem border from behind
    const band = poly([[nx - 150 * tw, wy - 24], [nx + 150 * tw, wy - 24], [nx + 150 * tw, wy + 26], [nx - 150 * tw, wy + 26]]); c.fillStyle = CRIMSON; c.fill(band); stroke(c, band, 3.2);
    gold(`M${nx - 150 * tw} ${wy - 14} H${nx + 150 * tw}`, 3); gold(`M${nx - 150 * tw} ${wy + 16} H${nx + 150 * tw}`, 3);
    for (let i = -6; i <= 6; i++) { const px = nx + i * 22 * tw; stroke(c, `M${px} ${hemY - 76} l8 -10 l8 10 l-8 10 z`, 2, GOLD); }
    gold(`M${nx - 220 * tw} ${hemY - 56} H${nx + 220 * tw}`, 6); gold(`M${nx - 220 * tw} ${hemY - 100} H${nx + 220 * tw}`, 3);
    return;
  }
  const k = view === 1 ? 0.84 : 1;
  // opening: a darker inner placket with gold braid borders, embroidered chevrons between, frog loops + buttons
  const pw = 34;
  const plk = poly([[nx - pw * k, sy + 62], [nx + pw * k, sy + 62], [nx + pw * 1.3 * k, hemY], [nx - pw * 1.3 * k, hemY]]);
  c.fillStyle = EM_D; c.fill(plk);
  gold(`M${nx - pw * k} ${sy + 60} L${nx - pw * 1.3 * k} ${hemY}`, 5); gold(`M${nx + pw * k} ${sy + 60} L${nx + pw * 1.3 * k} ${hemY}`, 5);
  stroke(c, `M${nx - pw * k - 8} ${sy + 60} L${nx - pw * 1.3 * k - 9} ${hemY}`, 2, GOLD_D); stroke(c, `M${nx + pw * k + 8} ${sy + 60} L${nx + pw * 1.3 * k + 9} ${hemY}`, 2, GOLD_D);
  for (let i = 0; i < 9; i++) { const yy = sy + 96 + i * 52; if (yy > wy - 40 && yy < wy + 40) continue; if (yy > hemY - 70) break; stroke(c, `M${nx - 18 * k} ${yy} l${18 * k} 14 l${18 * k} -14`, 2.4, GOLD); }
  // frogs (gold cross-loops) across the chest
  for (let i = 0; i < 4; i++) { const yy = sy + 92 + i * 46; if (yy > wy - 54) break; for (const s of [-1, 1]) { const x0 = nx + s * (pw * k + 4); stroke(c, `M${x0} ${yy} q${s * 30} -14 ${s * 54} 4 q${-s * 14} 12 ${-s * 34} 4`, 3.6, GOLD); button(c, x0 + s * 54, yy + 4, 7, GOLD); } }
  // sash: crimson band with gold edges and diamond pattern, knotted at the viewer-left hip with two hanging ends + fringe
  const band = poly([[nx - 156 * tw, wy - 26], [nx + 156 * tw, wy - 26], [nx + 160 * tw, wy + 28], [nx - 160 * tw, wy + 28]]);
  c.fillStyle = CRIMSON; c.fill(band); stroke(c, band, 3.6);
  c.save(); c.clip(band);
  c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(nx - 200, wy - 26, 400, 10);
  for (let i = -8; i <= 8; i++) { const px = nx + i * 20 * tw; stroke(c, `M${px} ${wy} l7 -9 l7 9 l-7 9 z`, 2, GOLD); }
  c.restore();
  gold(`M${nx - 156 * tw} ${wy - 22} H${nx + 156 * tw}`, 3.4); gold(`M${nx - 158 * tw} ${wy + 24} H${nx + 158 * tw}`, 3.4);
  const kx = nx - 100 * tw * k, ends = [[-1, 0.1], [1, -0.08]] as [number, number][];
  for (const [s, rot] of ends) { // sash ends hanging from the knot
    c.save(); c.translate(kx, wy + 20); c.rotate(rot * s * -1);
    const e = poly([[s * 2, 0], [s * 40 + 6, 0], [s * 44 + 8, 110], [s * 4, 118]]); c.fillStyle = CRIMSON; c.fill(e); stroke(c, e, 3.4);
    gold(`M${s * 6} 14 L${s * 42 + 6} 14`, 3); gold(`M${s * 6} 96 L${s * 44 + 8} 94`, 3);
    for (let i = 0; i < 7; i++) stroke(c, `M${s * (6 + i * 6)} 116 v16`, 2.6, GOLD);
    c.restore();
  }
  blob(c, ell(kx, wy + 8, 22, 22), CRIMSON, 3.6); stroke(c, `M${kx - 14} ${wy + 2} q14 12 28 -2`, 2.4, GOLD);
  // hem embroidery: two gold bands with diamonds
  const hb = hemY - 52;
  gold(`M${nx - 240 * tw} ${hb} H${nx + 240 * tw}`, 7); gold(`M${nx - 238 * tw} ${hb - 44} H${nx + 238 * tw}`, 3.4);
  for (let i = -8; i <= 8; i++) { const px = nx + i * 26 * tw; stroke(c, `M${px} ${hb - 36} l9 14 l-9 14 l-9 -14 z`, 2.2, GOLD); }
  // pockets: slanted slits with a gold trim
  for (const s of [-1, 1]) { const px = nx + s * 120 * tw * k, py = wy + 70; stroke(c, `M${px - s * 14} ${py} l${s * 30} 52`, 3.2, line); stroke(c, `M${px - s * 14} ${py} l${s * 30} 52`, 1.6, GOLD); }
  void em;
}
/** round stand-up collar: emerald band with a gold edge + white undershirt peeking */
function kaftanCollar(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number; st: any; pose: any }) {
  const { P, shift, view } = x, y0 = P.neckY + (view === 2 ? 6 : 58), cx = shift * 0.5 + (view === 1 ? 6 : 0), W = view === 2 ? 74 : 88, kk = view === 1 ? 0.88 : 1;
  const band = new Path2D(`M${cx - W} ${y0 - 14} C${cx - W * 0.5} ${y0 + 6} ${cx + W * 0.5 * kk} ${y0 + 6} ${cx + W * kk} ${y0 - 14} L${cx + (W + 12) * kk} ${y0 + 36} C${cx + W * 0.4} ${y0 + 60} ${cx - W * 0.4} ${y0 + 60} ${cx - W - 12} ${y0 + 36}Z`);
  blob(c, band, EM, 3.8);
  c.save(); c.clip(band);
  if (view !== 2) { c.fillStyle = '#f2eee2'; c.beginPath(); c.moveTo(cx - 30, y0 - 10); c.lineTo(cx + 30 * kk, y0 - 10); c.lineTo(cx + 4, y0 + 52); c.closePath(); c.fill(); stroke(c, `M${cx - 30} ${y0 - 10} L${cx + 4} ${y0 + 52} L${cx + 30 * kk} ${y0 - 10}`, 3); }
  stroke(c, `M${cx - W - 6} ${y0 + 2} C${cx - W * 0.5} ${y0 + 18} ${cx + W * 0.5} ${y0 + 18} ${cx + (W + 6) * kk} ${y0 + 2}`, 4.6, GOLD);
  for (let i = -5; i <= 5; i++) stroke(c, `M${cx + i * 15} ${y0 + 28} l4 8 l4 -8`, 1.8, GOLD);
  c.restore();
  stroke(c, `M${cx - W - 10} ${y0 + 36} C${cx - W * 0.4} ${y0 + 60} ${cx + W * 0.4} ${y0 + 60} ${cx + (W + 10) * kk} ${y0 + 36}`, 4, GOLD);
}
/** wide kaftan sleeve: funnel from the shoulder to a gold embroidered cuff (hand hook draws the cuff over the wrist) */
function kaftanSleeve(c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; sh: V; el: V; wr: V; O: any; pose: any; kind: any }) {
  const { sh, el, wr } = x, em = x.O.sleeve as string;
  limb(c, [[sh[0] - x.side * 12, sh[1] - 12], sh, el, wr], [30, 33, 36, 42], em, { n: 40 });
  // gold braid running down the outer side of the sleeve
  const sp = samples([sh, el, wr], 20), dx = wr[0] - sh[0], dy = wr[1] - sh[1], dl = Math.hypot(dx, dy) || 1, nx = -dy / dl, ny = dx / dl, out = x.side;
  c.save(); c.lineCap = 'butt'; c.strokeStyle = GOLD; c.lineWidth = 4.4; c.beginPath();
  sp.forEach((p, i) => { if (i < 2 || i > 17) return; const t = i / 20, r = lerp(30, 42, t) - 9, qx = p[0] + nx * out * r, qy = p[1] + ny * out * r; if (i === 2) c.moveTo(qx, qy); else c.lineTo(qx, qy); }); c.stroke(); c.restore();
}
function rulerHand(c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; gest: string; O: any; pose: any; kind: any; ang: number }) {
  reportHand(c, x.side, x.ang);
  const cuff = poly([[-40, -62], [40, -62], [52, 4], [-52, 4]]);
  blob(c, cuff, shadeHex(EM, -0.05), 3.6);
  c.save(); c.clip(cuff);
  c.fillStyle = RULER_CUFF; c.fillRect(-60, -22, 120, 30);
  stroke(c, 'M-56 -24 H56', 2.6, INK, 'butt'); stroke(c, 'M-56 6 H56', 2.6, INK, 'butt');
  for (let i = -3; i <= 3; i++) stroke(c, `M${i * 14} -8 l7 -8 l7 8 l-7 8 z`, 2, GOLD_D);
  stroke(c, 'M-56 -52 H56', 3.4, GOLD); c.restore();
  // white shirt cuff peeking out below
  const ruf = new Path2D(); ruf.moveTo(-46, 4); for (let i = 0; i < 4; i++) ruf.quadraticCurveTo(-46 + (i + 0.5) * 23, 20, -46 + (i + 1) * 23, 4); ruf.closePath();
  blob(c, ruf, '#f6f3ea', 3);
}
function rulerSlippers(): void { /* feet are drawn by the engine (shoe colour); the robe hem hides the ankles */ }

// ================================================================================================ SAILOR (Gray NPC): floppy velvet cap, poofy sleeves, vest, brass compass
const VEL = '#2a2147', VEL_L = '#4a3d78', VEL_D = '#1a1430', BRASS = '#d4a63a', BRASS_D = '#9a7420', BRASS_L = '#f5df8f';
/** floppy dark velvet cap: a rolled band, a big soft crown that slumps over one ear and ends in a drooping tip that swings (run.cap.flop) */
function velvetCap(c: CanvasRenderingContext2D, x: { O: any; st: any; kind: any; lift: number; rot: number }) {
  const v = x.st.yaw === 1 ? 1 : 0, back = x.st.yaw === 2, y0 = -204, { cx, hw } = skull(v, y0), fl = runOf().cap?.flop ?? 0;
  c.save(); c.translate(0, y0 - x.lift); c.rotate(x.rot);
  const W = hw * 1.08, side = 1; // droops to the viewer-right
  // crown: a soft bag, bulging past the band on the droop side, resting flat-topped; the tip swings
  const tip: V = [cx + side * (W * 1.34) + Math.sin(fl) * 34, 22 + Math.cos(fl) * 30];
  const crown = new Path2D();
  crown.moveTo(cx - W * 0.98, -4); crown.bezierCurveTo(cx - W * 1.2, -50, cx - W * 0.8, -108, cx - W * 0.1, -112); crown.bezierCurveTo(cx + W * 0.7, -116, cx + W * 1.3, -92, cx + W * 1.34, -34);
  crown.bezierCurveTo(cx + W * 1.42, -8, tip[0] + 6, tip[1] - 30, tip[0], tip[1]); crown.bezierCurveTo(tip[0] - 26, tip[1] - 2, cx + W * 1.0, -2, cx + W * 0.9, 2);
  crown.bezierCurveTo(cx + W * 0.4, 14, cx - W * 0.4, 14, cx - W * 0.98, -4); crown.closePath();
  blob(c, crown, VEL, 3.8);
  c.save(); c.clip(crown);
  const g = c.createLinearGradient(cx - W, -112, cx + W * 1.3, 10); g.addColorStop(0, 'rgba(160,140,230,0.28)'); g.addColorStop(0.45, 'rgba(160,140,230,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
  c.fillStyle = g; c.fillRect(cx - W * 1.4, -130, W * 3.2, 170);
  // velvet folds radiating from the band to the slump
  c.lineCap = 'round';
  for (let i = 0; i < 6; i++) { const u = i / 5; stroke(c, `M${cx - W * 0.7 + u * W * 1.4} 0 Q${cx - W * 0.3 + u * W * 1.1} ${-50 - 10 * Math.sin(u * 3)} ${cx + W * (0.4 + u * 0.9)} ${-70 + u * 40}`, 2.4, 'rgba(0,0,0,0.38)'); }
  stroke(c, `M${cx - W * 0.6} -84 Q${cx - W * 0.1} -104 ${cx + W * 0.5} -96`, 4, 'rgba(210,195,255,0.45)');
  c.restore();
  // rolled band hugging the head (draws over the crown base)
  const band = new Path2D(); band.moveTo(cx - W * 1.0, -8); band.bezierCurveTo(cx - W * 0.5, 22, cx + W * 0.5, 22, cx + W * 1.0, -8); band.lineTo(cx + W * 0.96, -34); band.bezierCurveTo(cx + W * 0.5, -12, cx - W * 0.5, -12, cx - W * 0.96, -34); band.closePath();
  blob(c, band, VEL_D, 3.8);
  c.save(); c.clip(band); stroke(c, `M${cx - W} -20 Q${cx} 6 ${cx + W} -20`, 2.6, 'rgba(210,195,255,0.4)'); c.restore();
  if (!back) { // brass pin on the band at the front
    const bx = cx + (v ? hw * 0.34 : -W * 0.22); c.save(); c.translate(bx, -14); blob(c, ell(0, 0, 14, 11), BRASS, 3.2); blob(c, ell(0, 0, 6.4, 5.4), '#c63a3a', 2); c.restore();
  }
  c.restore();
}
function sailorDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, nx = shift + (view === 1 ? 10 : 0), sy = P.shY - 30, line = 'rgba(0,0,0,0.34)', vest = x.O.torso as string, vestD = shadeHex(vest, -0.22), vestL = shadeHex(vest, 0.14);
  const wy = P.waistY - 6, SHIRT = '#f4efe2';
  // white shirt tail at the bottom (the vest ends above it)
  const tail = poly([[nx - 260, wy + 34], [nx + 260, wy + 34], [nx + 260, hemY + 20], [nx - 260, hemY + 20]]);
  c.fillStyle = SHIRT; c.fill(tail);
  stroke(c, `M${nx - 260} ${wy + 34} Q${nx} ${wy + 46} ${nx + 260} ${wy + 34}`, 3.4);
  c.save(); c.beginPath(); c.rect(nx - 260, wy + 34, 520, hemY - wy); c.clip(); for (let i = -9; i <= 9; i++) stroke(c, `M${nx + i * 18 * tw} ${wy + 40} v${hemY - wy}`, 1.6, 'rgba(60,50,40,0.18)', 'butt'); c.restore();
  if (view === 2) {
    stroke(c, `M${nx} ${sy + 40} V${wy + 30}`, 2.6, line);
    stroke(c, `M${nx - 80 * tw} ${sy + 150} Q${nx} ${sy + 176} ${nx + 80 * tw} ${sy + 150}`, 3, line); // back lacing strap
    // belt + buckle from behind
    const b = poly([[nx - 150 * tw, wy - 14], [nx + 150 * tw, wy - 14], [nx + 150 * tw, wy + 16], [nx - 150 * tw, wy + 16]]); c.fillStyle = '#3a2616'; c.fill(b); stroke(c, b, 3.2);
    return;
  }
  const k = view === 1 ? 0.84 : 1;
  // open shirt V with lace-up ties
  const vee = poly([[nx - 50 * k, sy + 8], [nx + 50 * k, sy + 8], [nx + 22 * k, sy + 210], [nx - 22 * k, sy + 210]]); c.fillStyle = SHIRT; c.fill(vee);
  stroke(c, `M${nx - 50 * k} ${sy + 8} L${nx - 22 * k} ${sy + 210}`, 3.6); stroke(c, `M${nx + 50 * k} ${sy + 8} L${nx + 22 * k} ${sy + 210}`, 3.6);
  for (let i = 0; i < 4; i++) { const yy = sy + 54 + i * 34, hw = (36 - i * 6) * k; stroke(c, `M${nx - hw} ${yy} L${nx + hw} ${yy + 22} M${nx + hw} ${yy} L${nx - hw} ${yy + 22}`, 2.2, '#8b6f4a'); }
  stroke(c, `M${nx - 14} ${sy + 52} q-18 22 -8 46`, 3.4, '#8b6f4a'); stroke(c, `M${nx + 14} ${sy + 52} q18 22 8 46`, 3.4, '#8b6f4a');
  // vest panels: darker edge piping, brass buttons low, a diagonal chest pocket
  for (const s of [-1, 1]) { const kk = s > 0 ? k : 1; stroke(c, `M${nx + s * 50 * kk} ${sy + 8} L${nx + s * 22 * kk} ${sy + 210} L${nx + s * 26 * kk} ${wy + 24}`, 3, vestD); }
  for (let i = 0; i < 3; i++) button(c, nx + 14 * k, sy + 236 + i * 26, 6.4, BRASS);
  for (const s of [-1, 1]) { const px = nx + s * 100 * tw * (s > 0 ? k : 1), py = sy + 150; const fl = poly([[px - 30, py], [px + 30, py + 8], [px + 28, py + 52], [px - 28, py + 44]]); c.fillStyle = vestL; c.fill(fl); stroke(c, fl, 2.8); }
  // belt with a big brass buckle + a little pouch
  const belt = poly([[nx - 152 * tw, wy - 14], [nx + 152 * tw, wy - 14], [nx + 152 * tw, wy + 18], [nx - 152 * tw, wy + 18]]); c.fillStyle = '#3a2616'; c.fill(belt); stroke(c, belt, 3.4);
  const bk = poly([[nx - 22, wy - 20], [nx + 22, wy - 20], [nx + 22, wy + 24], [nx - 22, wy + 24]]); blob(c, bk, BRASS, 3.4); c.fillStyle = '#3a2616'; c.fillRect(nx - 11, wy - 8, 22, 20); stroke(c, `M${nx - 18} ${wy - 15} H${nx + 18}`, 2, BRASS_L);
  const px = nx + 108 * tw * k, pouch = new Path2D(`M${px - 28} ${wy + 14} h56 l6 44 q-34 14 -68 0 z`); blob(c, pouch, '#6a4a2a', 3.2); stroke(c, `M${px - 26} ${wy + 30} h52`, 2.4, 'rgba(0,0,0,0.35)'); button(c, px, wy + 36, 5, BRASS);
}
function sailorNeck(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number; st: any; pose: any }) {
  const { P, shift, view } = x, y0 = P.neckY + 8, cx = shift * 0.5 + (view === 1 ? 6 : 0), W = view === 2 ? 74 : 84, kk = view === 1 ? 0.88 : 1;
  // big floppy open shirt collar flaps
  for (const s of [-1, 1]) {
    const k = s > 0 ? kk : 1;
    const f = poly(view === 2 ? [[cx + s * 4, y0 - 8], [cx + s * W * k, y0 - 12], [cx + s * (W + 16) * k, y0 + 26], [cx + s * 20, y0 + 40]] : [[cx + s * 12, y0 + 52], [cx + s * 40 * k, y0 - 10], [cx + s * W * k, y0 - 6], [cx + s * (W + 22) * k, y0 + 30], [cx + s * 48 * k, y0 + 44]]);
    blob(c, f, '#f4efe2', 3.6); stroke(c, `M${cx + s * 40 * k} ${y0 + 4} L${cx + s * (W + 8) * k} ${y0 + 24}`, 2, 'rgba(0,0,0,0.2)');
  }
}
/** poofy shirt sleeve: a balloon from shoulder to wrist gathered at both ends, over the base sleeve */
function puffSleeve(c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; sh: V; el: V; wr: V; O: any; pose: any; kind: any }) {
  const { sh, el, wr } = x, WH = '#f6f2e6';
  limb(c, [[sh[0] - x.side * 14, sh[1] - 14], sh, el, wr], (t: number) => 20 + 30 * Math.pow(Math.sin(Math.PI * clamp(t * 1.06, 0, 1)), 0.7) - 6 * t * t * t, WH, { n: 44 });
  const sp = samples([[sh[0] - x.side * 14, sh[1] - 14], sh, el, wr], 40), N = sp.length - 1;
  const norm = (i: number): V => { const a = sp[Math.min(N, i + 1)], b = sp[Math.max(0, i - 1)]; let tx = a[0] - b[0], ty = a[1] - b[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; return [-ty, tx]; };
  const rad = (t: number) => 20 + 30 * Math.pow(Math.sin(Math.PI * clamp(t * 1.06, 0, 1)), 0.7) - 6 * t * t * t;
  c.save(); c.lineCap = 'round';
  // gathers at the shoulder and at the cuff
  for (const [tt, ln] of [[0.2, 0.9], [0.88, 0.84]] as [number, number][]) { const i = Math.round(tt * N), p = sp[i], n = norm(i), r = rad(tt) * ln; stroke(c, `M${p[0] - n[0] * r} ${p[1] - n[1] * r} Q${p[0] + n[1] * 6} ${p[1] - n[0] * 6} ${p[0] + n[0] * r} ${p[1] + n[1] * r}`, 2.4, 'rgba(70,55,40,0.5)'); }
  // soft billow folds along the sleeve + a highlight on the lit side
  for (let j = -1; j <= 1; j += 2) { c.beginPath(); for (let i = Math.round(0.28 * N); i <= Math.round(0.8 * N); i++) { const p = sp[i], n = norm(i), r = rad(i / N) * 0.52 * j; if (i === Math.round(0.28 * N)) c.moveTo(p[0] + n[0] * r, p[1] + n[1] * r); else c.lineTo(p[0] + n[0] * r, p[1] + n[1] * r); } c.strokeStyle = 'rgba(70,55,40,0.22)'; c.lineWidth = 2.2; c.stroke(); }
  c.beginPath(); for (let i = Math.round(0.24 * N); i <= Math.round(0.7 * N); i++) { const p = sp[i], n = norm(i), r = rad(i / N) * -0.62 * x.side; if (i === Math.round(0.24 * N)) c.moveTo(p[0] + n[0] * r, p[1] + n[1] * r); else c.lineTo(p[0] + n[0] * r, p[1] + n[1] * r); } c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 4; c.stroke();
  c.restore();
}
/** the brass compass, drawn upright (screen frame) on the right palm; ang = needle angle, open = lid angle */
function compass(c: CanvasRenderingContext2D, ang: number, ang0: number, R = 72) {
  // origin = palm anchor (wrist frame (0, 28)); cancel the wrist rotation so the compass is upright on screen
  c.save(); c.translate(0, 28); c.rotate(ang0); c.translate(0, -R * 0.96);
  // lid hinge ring on top
  stroke(c, `M${-14} ${-R - 2} q14 -30 28 0`, 9, INK); stroke(c, `M${-14} ${-R - 2} q14 -30 28 0`, 4.4, BRASS_D);
  // body: thick brass case, glass face
  blob(c, ell(0, 0, R + 8, R + 8), BRASS, 4.6);
  blob(c, ell(0, 0, R - 5, R - 5), BRASS_D, 3.4);
  const face = ell(0, 0, R - 14, R - 14); c.fillStyle = '#f3ecd2'; c.fill(face); stroke(c, face, 3);
  c.save(); c.clip(face);
  const gg = c.createRadialGradient(-R * 0.3, -R * 0.35, 4, 0, 0, R); gg.addColorStop(0, 'rgba(255,255,255,0.55)'); gg.addColorStop(0.5, 'rgba(255,255,255,0)'); gg.addColorStop(1, 'rgba(120,90,40,0.28)'); c.fillStyle = gg; c.fillRect(-R, -R, 2 * R, 2 * R);
  // compass rose: 16 ticks + a 4-point star
  c.strokeStyle = '#5a3a20'; c.lineCap = 'round';
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, r0 = R - 14 - (i % 4 === 0 ? 14 : i % 2 === 0 ? 9 : 5); c.lineWidth = i % 4 === 0 ? 3 : 1.8; c.beginPath(); c.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); c.lineTo(Math.sin(a) * (R - 16), -Math.cos(a) * (R - 16)); c.stroke(); }
  const star = new Path2D(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? R * 0.2 : R * 0.5; star.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } star.closePath(); c.fillStyle = 'rgba(160,120,60,0.55)'; c.fill(star); stroke(c, star, 1.8, '#5a3a20');
  // N mark (red triangle at the top)
  blob(c, poly([[0, -R + 17], [-7, -R + 32], [7, -R + 32]]), '#c63a3a', 2);
  // needle: red north half, pale south half, spun by ang
  c.save(); c.rotate(ang);
  const nN = poly([[0, -R * 0.62], [-8.5, 0], [8.5, 0]]), nS = poly([[0, R * 0.62], [-8.5, 0], [8.5, 0]]);
  c.fillStyle = '#cf3030'; c.fill(nN); stroke(c, nN, 2.6); c.fillStyle = '#efe9d8'; c.fill(nS); stroke(c, nS, 2.6);
  c.restore();
  blob(c, ell(0, 0, 6.4, 6.4), BRASS, 2.4);
  c.restore();
  // bezel highlight + thumb latch
  c.strokeStyle = BRASS_L; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, R + 1, Math.PI * 1.1, Math.PI * 1.55); c.stroke();
  blob(c, poly([[R + 4, -9], [R + 18, -9], [R + 18, 9], [R + 4, 9]]), BRASS, 3.2);
  c.restore();
}
function fingersOverCompass(c: CanvasRenderingContext2D, ang0: number, skinC: string, R = 72) {
  // four fingertip caps wrapped over the lower rim, drawn above the compass (the thumb is the hand's own)
  c.save(); c.translate(0, 28); c.rotate(ang0); c.translate(0, -R * 0.96 + R + 2);
  for (let i = 0; i < 4; i++) { const x = -24 + i * 16, p = new Path2D(); p.roundRect(x - 7.4, -20, 14.8, 36 - Math.abs(i - 1.5) * 4, 7.4); c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 6; c.stroke(p); c.fillStyle = skinC; c.fill(p); }
  c.restore();
}
function sailorHand(c: CanvasRenderingContext2D, x: { side: -1 | 1; view: number; gest: string; O: any; pose: any; kind: any; ang: number }) {
  reportHand(c, x.side, x.ang);
  // gathered white cuff with a brown leather strap
  const cuff = poly([[-34, -22], [34, -22], [30, 8], [-30, 8]]);
  blob(c, cuff, '#f6f2e6', 3.4); c.save(); c.clip(cuff);
  const strap = poly([[-40, -8], [40, -8], [40, 4], [-40, 4]]); c.fillStyle = '#5a3a20'; c.fill(strap); stroke(c, strap, 2.2);
  for (let i = -3; i <= 3; i++) stroke(c, `M${i * 9} -22 v12`, 1.6, 'rgba(70,55,40,0.4)', 'butt'); c.restore();
  const cp = (x.pose?.run as RunX | undefined)?.compass;
  if (x.side > 0 && x.view !== 2 && cp && (cp.show ?? 0) > 0.5) { compass(c, cp.ang ?? 0, x.ang); EXT_STATE.out.compassR = extCanvasPt(c, 0, 28 - 72 * 0.96); fingersOverCompass(c, x.ang, '#a8a8a8'); }
}

// ================================================================================================ rigs
function registerRig() {
  registerWw1Ext();
  const T = T0();
  EXT_RIGS.gate_traveler = {
    ...T,
    neckwear: (c, x) => scarfLoops(c, x),
    preArms: (c, x) => scarfTail(c, x),
    hand: (c, x) => { if (x.side < 0) blueWatch(c, x.pose?.ww1?.watch?.glow ?? 0.35, -1, x.ang); reportHand(c, x.side, x.ang); },
  };
  EXT_RIGS.gate_ruler = { detail: kaftanDetail, hat: turban, neckwear: kaftanCollar, face: rulerFace, hand: rulerHand, arm: kaftanSleeve };
  EXT_RIGS.gate_sailor = { detail: sailorDetail, hat: velvetCap, neckwear: sailorNeck, face: (c, x) => { fixNoseMouth(c, x.hv); gateMouth(c, x.hv); }, hand: sailorHand, arm: puffSleeve };
  void rulerSlippers;
}
export function registerGateExt() {
  registerRig();
  OUTFITS.gate_traveler = { ...OUTFITS.ww1_traveler, ext: 'gate_traveler' };
  OUTFITS.gate_ruler = { torso: EM, sleeve: EM, trousers: EM_D, shoe: '#7a4a1e', hem: 'robe', hemY: -66, ext: 'gate_ruler', build: 1.04 };
  OUTFITS.gate_sailor = { torso: '#7a4b2a', sleeve: '#f6f2e6', trousers: '#33405c', shoe: '#2c1b10', hem: 'shirt', ext: 'gate_sailor', build: 0.96 };
}
