// WW1 cast extension for the from-scratch drawer (scratch.ts): garment details, hats, face furniture, gloves/gauntlets, watch, pistol, steering wheel.
// Everything here is plain Canvas 2D vector art (same #111 ink, same outline weights as scratch.ts). It hooks into scratch.ts only through EXT_RIGS / OUTFITS, so
// nothing changes for the other films (titanic2 ...) unless an outfit asks for `ext: 'ww1_*'`.
//
// Pose extras (StumblePose.ww1, read by the hooks):
//   watch:  { glow: 0..1 }                       time traveller's wristwatch glow (0 = dim idle ring, 1 = flash)
//   pistol: { flash: 0..1 }                      Princip's pistol in the RIGHT hand; flash = muzzle flash size (0 = none)
//   wheel:  { x, y, rx, ry, rot }                optional 2D steering wheel for the driver (feet-centre frame), drawn between torso and hands
import { OUTFITS, EXT_RIGS, EXT_STATE, extCanvasPt, HA, INK, PAD, blob, stroke, smoothPath, histHat, shadeHex, type ExtRig } from './scratch';

type V = [number, number];
const GOLD = '#d9b23c', GOLD_D = '#a98825', GOLD_L = '#f2dc8a';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0) => { const p = new Path2D(); p.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); return p; };
const poly = (pts: V[], close = true) => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (close) p.closePath(); return p; };
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** a round button with a highlight (gold / dark horn) */
function button(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, hi = true) {
  blob(c, ell(x, y, r, r), col, 2.6);
  if (hi) { c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, Math.PI * 2); c.fill(); }
}
/** a soft ostrich-style plume feather: spine from the base along `ang` (rad, 0 = up, + clockwise), droop bends it outward and over, rounded fluffy tip, wavy edge */
function feather(c: CanvasRenderingContext2D, bx: number, by: number, ang: number, len: number, wid: number, droop: number, fill: string, hi: string, seed: number) {
  const dx = Math.sin(ang), dy = -Math.cos(ang), px = Math.cos(ang), py = Math.sin(ang);
  const S = (t: number): V => [bx + dx * len * t + px * droop * len * t * t, by + dy * len * t + py * droop * len * t * t];
  const N = 26, L: V[] = [], R: V[] = [];
  const sm = (x: number) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
  for (let i = 0; i <= N; i++) {
    const t = i / N, s0 = S(t), a1 = S(Math.min(1.04, t + 0.02)), a0 = S(Math.max(0, t - 0.02));
    let tx = a1[0] - a0[0], ty = a1[1] - a0[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const prof = Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.5) / 0.56, 2))) * sm(t / 0.28);
    const wob = 1 + 0.09 * Math.sin(t * 19 + seed) + 0.05 * (hash(seed + i) - 0.5);
    L.push([s0[0] - ty * wid * prof * wob, s0[1] + tx * wid * prof * wob]); R.push([s0[0] + ty * wid * prof * (2 - wob), s0[1] - tx * wid * prof * (2 - wob)]);
  }
  const tip = S(1.03);
  const p = smoothPath([...L, tip, ...R.reverse()], true, 1);
  blob(c, p, fill, 3.4);
  c.save(); c.clip(p);
  // soft barbs: curved strokes flowing from the quill out and back toward the tip, lighter than the fill
  c.strokeStyle = hi; c.lineWidth = 2; c.lineCap = 'round';
  for (let i = 3; i < N - 1; i += 2) for (const sd of [-1, 1]) { const s0 = S(i / N), w = wid * 0.95; c.beginPath(); c.moveTo(s0[0], s0[1]); c.quadraticCurveTo(s0[0] + sd * px * w * 0.5 + dx * 6, s0[1] + sd * py * w * 0.5 + dy * 6, s0[0] + sd * px * w + dx * 16, s0[1] + sd * py * w + dy * 16); c.stroke(); }
  c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 2.4;
  c.beginPath(); for (let i = 0; i <= N; i++) { const s0 = S(i / N); if (i) c.lineTo(s0[0], s0[1]); else c.moveTo(s0[0], s0[1]); } c.stroke();
  c.restore();
}

// ------------------------------------------------------------------------------------------------ head geometry helper (npc)
function skull(v: number, y: number) { const h = HA.hw(v, y); return { l: h.l, r: h.r, cx: (h.l + h.r) / 2 + (v ? 5 : 0), hw: (h.r - h.l) / 2 }; }

// ================================================================================================ ARCHDUKE FRANZ FERDINAND
/** one plume strand: a narrow curved quill-and-barb shape along a quadratic spine, soft pointed tip + wisps */
function strand(c: CanvasRenderingContext2D, P0: V, P1: V, P2: V, w: number, fill: string, hi: string, seed: number) {
  const S = (t: number): V => { const u = 1 - t; return [u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0], u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]]; };
  const N = 22, L: V[] = [], R: V[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, q = S(t), a = S(Math.min(1, t + 0.03)), b = S(Math.max(0, t - 0.03));
    let tx = a[0] - b[0], ty = a[1] - b[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const prof = Math.sin(Math.PI * Math.pow(t, 0.62)) * (1 - 0.35 * t) + 0.04;
    const wob = 1 + 0.12 * Math.sin(t * 23 + seed) + 0.06 * (hash(seed * 3 + i) - 0.5);
    L.push([q[0] - ty * w * prof * wob, q[1] + tx * w * prof * wob]); R.push([q[0] + ty * w * prof * (2 - wob), q[1] - tx * w * prof * (2 - wob)]);
  }
  const p = smoothPath([...L, ...R.reverse()], true, 1);
  blob(c, p, fill, 2.6);
  c.save(); c.clip(p);
  c.strokeStyle = hi; c.lineWidth = 2; c.lineCap = 'round';
  c.beginPath(); for (let i = 2; i <= N - 2; i++) { const q = S(i / N); if (i > 2) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); } c.stroke();
  c.restore();
  // wispy barbs at the tip end: tiny curved filaments
  for (let k = 0; k < 1; k++) { const t = 0.78 + k * 0.1, q = S(t), r = S(Math.min(1, t + 0.1)); const dx = r[0] - q[0], dy = r[1] - q[1]; const sd = k % 2 ? 1 : -1; stroke(c, `M${q[0]} ${q[1]} q${dx * 0.5 + sd * -dy * 0.8} ${dy * 0.5 + sd * dx * 0.8} ${dx * 0.9 + sd * -dy * 1.2} ${dy * 0.9 + sd * dx * 1.2}`, 2.4, INK); }
}
/** the k.u.k. capercaillie plume: a dense bunch of long, dark-green cock feathers rising from the left cock of the hat and sweeping back and down (4 tone bands) */
function plume(c: CanvasRenderingContext2D, bx: number, by: number, sweep: number) {
  const tones = ['#10301d', '#18432a', '#235a36', '#2f7442'], hi = ['rgba(140,220,160,0.18)', 'rgba(150,230,170,0.22)', 'rgba(160,235,180,0.26)', 'rgba(180,245,195,0.3)'];
  const n = 24;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), tone = Math.min(3, Math.floor(f * 4)), j = hash(i * 5 + 2);
    const up = 22 + 18 * hash(i + 9) + 13 * Math.sin(Math.PI * f);
    const P0: V = [bx + (j - 0.5) * 30, by + 10 * f], P1: V = [bx + sweep * (30 + 40 * f) + 8 * j, by - up * (1.6 - 0.4 * f)], P2: V = [bx + sweep * (110 + 70 * f + 30 * j), by + 20 + 90 * f * f + 20 * j];
    strand(c, P0, P1, P2, 16 + 6 * hash(i + 4), tones[tone], hi[tone], i * 4 + 1);
  }
}
function franzHat(c: CanvasRenderingContext2D, x: { O: any; st: any; kind: any; lift: number; rot: number }) {
  const v = x.st.yaw === 1 ? 1 : 0, back = x.st.yaw === 2, y0 = -204;
  const { cx, hw } = skull(v, y0);
  const felt = '#1d3a2a', feltD = '#142a1e', lace = GOLD;
  c.save(); c.translate(0, y0 - x.lift); c.rotate(x.rot);
  // cocked hat (bicorne worn athwart): two raised cocks with a dipped front line, gold braid along every edge, cockade + loop at the front
  const Wl = hw * (v ? 1.5 : 1.34), Wr = hw * (v ? 1.15 : 1.34), pl = v ? -1 : -1; // pl: plume sweeps toward -x (back / screen left)
  const top = (v ? -100 : -104);
  const body = new Path2D();
  body.moveTo(cx - Wl, -2); body.bezierCurveTo(cx - Wl - 8, -34, cx - Wl * 0.8, top, cx - Wl * 0.42, top + 8);
  body.quadraticCurveTo(cx, top + 22, cx + Wr * 0.42, top + 8); body.bezierCurveTo(cx + Wr * 0.8, top, cx + Wr + 8, -34, cx + Wr, -2);
  body.bezierCurveTo(cx + Wr * 0.6, 22, cx - Wl * 0.6, 22, cx - Wl, -2); body.closePath();
  if (!back) plume(c, cx - Wl * 0.55, top + 4, pl); else plume(c, cx - Wl * 0.55, top + 4, pl);
  blob(c, body, felt);
  c.save(); c.clip(body);
  c.fillStyle = feltD; c.beginPath(); c.moveTo(cx - Wl - 10, -8); c.bezierCurveTo(cx - Wl * 0.4, -22, cx + Wr * 0.4, -22, cx + Wr + 10, -8); c.lineTo(cx + Wr + 10, 40); c.lineTo(cx - Wl - 10, 40); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.07)'; c.beginPath(); c.ellipse(cx - Wl * 0.55, top + 22, 26, 8, -0.5, 0, Math.PI * 2); c.fill();
  c.restore();
  // gold braid: along the cock edges and the brim line
  stroke(c, `M${cx - Wl + 4} -6 C${cx - Wl - 2} -34 ${cx - Wl * 0.78} ${top + 4} ${cx - Wl * 0.42} ${top + 12} Q${cx} ${top + 26} ${cx + Wr * 0.42} ${top + 12} C${cx + Wr * 0.78} ${top + 4} ${cx + Wr + 2} -34 ${cx + Wr - 4} -6`, 4.4, lace);
  stroke(c, `M${cx - Wl + 6} 2 C${cx - Wl * 0.5} -20 ${cx + Wr * 0.5} -20 ${cx + Wr - 6} 2`, 3.4, lace);
  if (!back) {
    const kx = cx + Wr * 0.2, ky = top + 44;
    stroke(c, `M${kx} ${ky} q-18 -22 -4 -30 q12 -4 10 12`, 3, lace); // braid loop
    button(c, kx, ky, 13, '#141416', false); blob(c, ell(kx, ky, 8, 8), GOLD, 2.4); c.fillStyle = '#c8321f'; c.beginPath(); c.arc(kx, ky, 3, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/** union of filled shapes sharing one outline (all ink first, then fills): no seams where parts overlap */
function unionBlob(c: CanvasRenderingContext2D, parts: Path2D[], fill: string, vis = 3.8) {
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = vis * 2;
  for (const q of parts) c.stroke(q);
  c.fillStyle = fill; for (const q of parts) c.fill(q);
}
/** waxed handlebar moustache: a thick bar over the lip, both ends twisted out and curled UP into sharp points; glossy wax highlight */
function handlebar(c: CanvasRenderingContext2D, v: number, col: string, hi: string) {
  const [mx, my] = HA.lip(v), sx = v ? 0.9 : 1;
  c.save(); c.translate(mx, my + 4); c.scale(sx, 1);
  const wing = (s: number, k: number) => {
    const X = (u: number) => s * u * k;
    const pts: V[] = [[X(0), -11], [X(24), -14], [X(50), -9], [X(76), -4], [X(94), -12], [X(104), -28], [X(102), -46], [X(98), -42], [X(92), -26], [X(82), -14], [X(60), 6], [X(34), 12], [X(10), 11], [X(0), 8]];
    return smoothPath(pts, true, 0.85);
  };
  const kF = v ? 0.78 : 1;
  const parts = [wing(-1, 1), wing(1, kF), ell(0, 2, 26, 13)];
  unionBlob(c, parts, col, 3.6);
  c.strokeStyle = hi; c.lineWidth = 2.4; c.lineCap = 'round';
  for (const [s, k] of [[-1, 1], [1, kF]] as [number, number][]) { c.beginPath(); c.moveTo(s * 8 * k, -7); c.bezierCurveTo(s * 36 * k, -10, s * 70 * k, -3, s * 90 * k, -14); c.bezierCurveTo(s * 98 * k, -24, s * 100 * k, -34, s * 99 * k, -40); c.stroke(); }
  c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 1.6;
  for (const [s, k] of [[-1, 1], [1, kF]] as [number, number][]) { c.beginPath(); c.moveTo(s * 16 * k, 8); c.bezierCurveTo(s * 44 * k, 7, s * 76 * k, 2, s * 94 * k, -10); c.stroke(); }
  c.restore();
}

function franzDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, f3 = view === 1, nx = shift + (f3 ? 12 : 0), sy = P.shY - 30, ct = P.neckY + 4;
  const tun = x.O.torso as string, tunD = shadeHex(tun, -0.2), line = 'rgba(0,0,0,0.30)';
  if (view === 2) { // back: centre seam, vent, side seams, two gold buttons at the waist, a gold waist sash band
    stroke(c, `M${nx} ${sy + 8} V${hemY - 50}`, 2.4, line);
    for (const s of [-1, 1]) stroke(c, `M${nx + s * 44} ${sy + 30} Q${nx + s * 56} ${sy + 120} ${nx + s * 44} ${hemY - 60}`, 2, line);
    for (const s of [-1, 1]) button(c, nx + s * 30, hemY - 70, 6, GOLD);
    stroke(c, `M${nx - 118 * tw} ${hemY + 4} H${nx + 118 * tw}`, 6, GOLD);
    return;
  }
  const k = (s: number) => (f3 && s > 0 ? 0.78 : 1);
  // high stand collar: two plates meeting at the throat, gold lace zig-zag along the top edge
  for (const s of [-1, 1]) {
    const p = poly([[nx + s * 14, ct + 4], [nx + s * 66 * k(s), ct + 10], [nx + s * 64 * k(s), ct + 54], [nx + s * 12, ct + 52]]);
    c.fillStyle = shadeHex(tun, -0.12); c.fill(p); stroke(c, p, 3.6);
    stroke(c, `M${nx + s * 14} ${ct + 10} L${nx + s * 66 * k(s)} ${ct + 16}`, 3.4, GOLD);
    for (let i = 0; i < 5; i++) { const px = nx + s * (22 + i * 8.5) * k(s), py = ct + 24 + i * 1.6; stroke(c, `M${px} ${py} l${s * 5} 8 l${s * 3} -8`, 2.2, GOLD); }
    stroke(c, `M${nx + s * 12} ${ct + 52} L${nx + s * 64 * k(s)} ${ct + 54}`, 3, GOLD);
  }
  // front: closing edge, two rows of gold buttons, the buttoned-over panel
  const by0 = sy + 76, dy = 44;
  stroke(c, `M${nx} ${ct + 52} V${hemY - 8}`, 3.2);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) button(c, nx + s * 36 * tw * k(s), by0 + i * dy, 7.4, GOLD);
  for (const s of [-1, 1]) stroke(c, `M${nx + s * 66 * tw * k(s)} ${sy + 46} Q${nx + s * 74 * tw * k(s)} ${sy + 150} ${nx + s * 70 * tw * k(s)} ${sy + 260}`, 1.8, line);
  // gold waist sash with two hanging tassels at the left hip
  const wy = hemY - 118;
  const band = poly([[nx - 120 * tw, wy - 12], [nx + 120 * tw, wy - 12], [nx + 120 * tw, wy + 12], [nx - 120 * tw, wy + 12]]);
  c.fillStyle = GOLD; c.fill(band); stroke(c, band, 3.2);
  c.strokeStyle = GOLD_D; c.lineWidth = 2; for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(nx + i * 10 * tw, wy - 11); c.lineTo(nx + i * 10 * tw + 7, wy + 11); c.stroke(); }
  // pocket flaps and gold-laced hem
  for (const s of [-1, 1]) { const px = nx + s * 84 * tw * k(s), py = hemY - 62; const fl = poly([[px - 26, py], [px + 26, py + 5], [px + 26, py + 28], [px, py + 36], [px - 26, py + 24]]); c.fillStyle = tunD; c.fill(fl); stroke(c, fl, 2.6); stroke(c, `M${px - 24} ${py + 4} L${px + 24} ${py + 9}`, 2.2, GOLD); }
  stroke(c, `M${nx - 126 * tw} ${hemY - 10} Q${nx} ${hemY + 6} ${nx + 126 * tw} ${hemY - 10}`, 5, GOLD);
}

// ================================================================================================ THE DRIVER
function driverHat(c: CanvasRenderingContext2D, x: { O: any; st: any; kind: any; lift: number; rot: number }) {
  const v = x.st.yaw === 1 ? 1 : 0, back = x.st.yaw === 2, y0 = -204;
  const pal = { hat: '#323841', top: '#323841', gold: '#a8935a' };
  histHat(c, 'peaked', pal, x.kind, v, y0, x.lift, x.rot, back);
  // goggles pushed up on the cap: two big round lenses sitting on the crown front above the band, an elastic strap around the cap
  const { cx, hw } = skull(v, y0), gy = -48; // centre line of the goggles on the crown
  c.save(); c.translate(0, y0 - x.lift); c.rotate(x.rot);
  const near = v ? 28 : 27, far = v ? 22 : 27, gap = v ? 62 : 66;
  const gx0 = cx + (v ? 12 : 0) - gap / 2, gx1 = cx + (v ? 12 : 0) + gap / 2;
  if (!back) {
    // strap over the crown (dark leather) to the sides
    stroke(c, `M${cx - hw - 4} -34 Q${cx} -22 ${cx + hw + 4} -34`, 9, INK); stroke(c, `M${cx - hw - 4} -34 Q${cx} -22 ${cx + hw + 4} -34`, 5.4, '#3b2a1e');
    const lens = (gx: number, r: number, squash: number) => {
      const rim = ell(gx, gy, r, r * 0.92, 0); const glass = ell(gx, gy, r * 0.74 * squash + r * 0.74 * (1 - squash), r * 0.68);
      blob(c, rim, '#b08a3a', 3.8);
      c.fillStyle = '#7fc4d8'; c.fill(glass); stroke(c, glass, 2.6);
      c.save(); c.clip(glass); c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(gx - r * 0.28, gy - r * 0.28, r * 0.26, r * 0.14, -0.6, 0, Math.PI * 2); c.fill(); c.fillStyle = 'rgba(20,60,90,0.3)'; c.fillRect(gx - r, gy + r * 0.1, r * 2, r); c.restore();
    };
    // bridge
    blob(c, poly([[gx0 + near * 0.6, gy - 7], [gx1 - far * 0.6, gy - 7], [gx1 - far * 0.6, gy + 6], [gx0 + near * 0.6, gy + 6]]), '#b08a3a', 3.2);
    lens(gx0, near, 1); lens(gx1, far, v ? 0.8 : 1);
  } else {
    stroke(c, `M${cx - hw - 4} -34 Q${cx} -26 ${cx + hw + 4} -34`, 9, INK); stroke(c, `M${cx - hw - 4} -34 Q${cx} -26 ${cx + hw + 4} -34`, 5.4, '#3b2a1e');
    blob(c, ell(cx, -34, 12, 8), '#b08a3a', 3); // strap buckle at the back
  }
  c.restore();
}
function bushy(c: CanvasRenderingContext2D, v: number, col: string, hi: string) {
  const [mx, my] = HA.lip(v), sx = v ? 0.9 : 1;
  c.save(); c.translate(mx, my + 4); c.scale(sx, 1);
  const wing = (s: number, k: number) => {
    const X = (u: number) => s * u * k;
    const pts: V[] = [[X(0), -15], [X(26), -20], [X(54), -16], [X(76), -4], [X(82), 14], [X(72), 30], [X(52), 32], [X(30), 26], [X(12), 20], [X(0), 14]];
    return smoothPath(pts, true, 0.9);
  };
  const kF = v ? 0.78 : 1;
  unionBlob(c, [wing(-1, 1), wing(1, kF), ell(0, -1, 26, 17)], col, 3.8);
  c.strokeStyle = 'rgba(0,0,0,0.38)'; c.lineWidth = 1.8; c.lineCap = 'round';
  for (const [s, k] of [[-1, 1], [1, kF]] as [number, number][]) for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(s * (12 + i * 12) * k, -10 + i * 1.5); c.quadraticCurveTo(s * (20 + i * 12) * k, 8, s * (18 + i * 11) * k, 24 - i * 1.4); c.stroke(); }
  c.strokeStyle = hi; c.lineWidth = 2.2;
  for (const [s, k] of [[-1, 1], [1, kF]] as [number, number][]) { c.beginPath(); c.moveTo(s * 10 * k, -10); c.quadraticCurveTo(s * 48 * k, -18, s * 76 * k, -2); c.stroke(); }
  c.restore();
}
function driverDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, f3 = view === 1, nx = shift + (f3 ? 12 : 0), sy = P.shY - 30, ct = P.neckY + 4;
  const lea = x.O.torso as string, leaL = shadeHex(lea, 0.2), leaD = shadeHex(lea, -0.25), line = 'rgba(0,0,0,0.34)';
  // leather sheen: soft diagonal highlight bands
  c.save(); c.strokeStyle = 'rgba(255,230,190,0.13)'; c.lineWidth = 16; c.lineCap = 'butt';
  for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(nx - 150 * tw + i * 70 * tw, sy + 40); c.lineTo(nx - 90 * tw + i * 70 * tw, hemY - 20); c.stroke(); }
  c.restore();
  const beltY = hemY - 150;
  if (view === 2) {
    stroke(c, `M${nx} ${sy + 8} V${hemY - 8}`, 2.4, line);
    for (const s of [-1, 1]) stroke(c, `M${nx + s * 46} ${sy + 30} Q${nx + s * 60} ${sy + 150} ${nx + s * 50} ${hemY - 50}`, 2, line);
    const half = poly([[nx - 124 * tw, beltY - 12], [nx + 124 * tw, beltY - 12], [nx + 124 * tw, beltY + 14], [nx - 124 * tw, beltY + 14]]); c.fillStyle = leaD; c.fill(half); stroke(c, half, 3);
    stroke(c, `M${nx - 22} ${hemY - 6} L${nx + 22} ${hemY - 6}`, 2.2, line);
    // storm collar from behind
    blob(c, poly([[nx - 70, ct], [nx + 70, ct], [nx + 84, ct + 40], [nx, ct + 56], [nx - 84, ct + 40]]), leaL, 3.4);
    return;
  }
  const k = (s: number) => (f3 && s > 0 ? 0.78 : 1);
  // big turned-down storm collar / lapels
  for (const s of [-1, 1]) {
    const p = poly([[nx + s * 10, ct + 14], [nx + s * 72 * k(s), ct + 6], [nx + s * 100 * tw * k(s), ct + 54], [nx + s * 70 * tw * k(s), sy + 150], [nx + s * 8, sy + 96]]);
    c.fillStyle = leaL; c.fill(p); stroke(c, p, 3.8);
    stroke(c, `M${nx + s * 26} ${ct + 30} L${nx + s * 76 * k(s)} ${ct + 30}`, 2, line);
  }
  // double-breasted front: overlap edge + two rows of dark buttons
  stroke(c, `M${nx - 6} ${sy + 96} V${hemY - 6}`, 3.2); stroke(c, `M${nx + 40 * tw} ${sy + 150} V${hemY - 6}`, 2, line);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) button(c, nx + s * 44 * tw * k(s), sy + 190 + i * 44 + (i > 0 ? 0 : 0), 8, '#1c140e');
  // belt with a brass buckle
  const belt = poly([[nx - 124 * tw, beltY - 12], [nx + 124 * tw, beltY - 12], [nx + 124 * tw, beltY + 14], [nx - 124 * tw, beltY + 14]]); c.fillStyle = leaD; c.fill(belt); stroke(c, belt, 3.2);
  blob(c, poly([[nx - 16, beltY - 16], [nx + 16, beltY - 16], [nx + 16, beltY + 18], [nx - 16, beltY + 18]]), '#b08a3a', 3); c.fillStyle = leaD; c.fillRect(nx - 8, beltY - 8, 16, 18);
  // pocket flaps and hem seam
  for (const s of [-1, 1]) { const px = nx + s * 92 * tw * k(s), py = hemY - 92; const fl = poly([[px - 26, py], [px + 26, py + 6], [px + 26, py + 30], [px, py + 36], [px - 26, py + 28]]); c.fillStyle = leaL; c.fill(fl); stroke(c, fl, 2.6); }
  stroke(c, `M${nx - 128 * tw} ${hemY - 18} Q${nx} ${hemY - 4} ${nx + 128 * tw} ${hemY - 18}`, 2.4, line);
}
// gauntlet: a stiff flared leather cuff over the end of the sleeve (hand hook, origin = wrist, hand along +y)
function gauntlet(c: CanvasRenderingContext2D, col: string) {
  const p = poly([[-34, -44], [34, -44], [44, 8], [-44, 8]]);
  c.save();
  blob(c, p, col, 3.8);
  c.save(); c.clip(p); c.fillStyle = 'rgba(255,230,190,0.14)'; c.fillRect(-44, -44, 16, 60); c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(24, -44, 24, 60); c.restore();
  stroke(c, 'M-40 -4 L40 -4', 2.2, 'rgba(0,0,0,0.4)');
  c.restore();
}

// ================================================================================================ GAVRILO PRINCIP
function tweed(c: CanvasRenderingContext2D, base: string, x0: number, y0: number, x1: number, y1: number, seed = 1) {
  const lo = shadeHex(base, -0.22), hi = shadeHex(base, 0.22);
  c.lineCap = 'round'; c.lineWidth = 2.2;
  for (let i = 0; i < 520; i++) {
    const x = lerp(x0, x1, hash(i * 3 + seed)), y = lerp(y0, y1, hash(i * 7 + seed + 1)), a = hash(i + seed) < 0.5 ? 0.78 : -0.78;
    c.strokeStyle = i % 3 ? lo : hi; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); c.stroke();
  }
}
function principDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, f3 = view === 1, nx = shift + (f3 ? 12 : 0), sy = P.shY - 30, ct = P.neckY + 4;
  const wool = x.O.torso as string, woolD = shadeHex(wool, -0.2), line = 'rgba(0,0,0,0.32)';
  tweed(c, wool, nx - 200, sy - 20, nx + 200, hemY + 10, 5);
  if (view === 2) {
    stroke(c, `M${nx} ${sy + 8} V${hemY - 8}`, 2.4, line);
    for (const s of [-1, 1]) stroke(c, `M${nx + s * 44} ${sy + 30} Q${nx + s * 56} ${sy + 150} ${nx + s * 46} ${hemY - 40}`, 2, line);
    stroke(c, `M${nx} ${hemY - 90} l-4 84 M${nx} ${hemY - 90} l4 84`, 2.4, line);
    blob(c, poly([[nx - 66, ct], [nx + 66, ct], [nx + 78, ct + 34], [nx, ct + 46], [nx - 78, ct + 34]]), shadeHex(wool, -0.1), 3.4);
    return;
  }
  const k = (s: number) => (f3 && s > 0 ? 0.78 : 1);
  // grey shirt + dark tie at the throat, then notch lapels
  const sh = poly([[nx - 34, ct + 6], [nx + 34, ct + 6], [nx + 4, sy + 108], [nx - 4, sy + 108]]); c.fillStyle = '#d9d6cc'; c.fill(sh); stroke(c, sh, 2.6);
  blob(c, poly([[nx - 9, ct + 26], [nx + 9, ct + 26], [nx + 12, sy + 100], [nx, sy + 116], [nx - 12, sy + 100]]), '#2a2c36', 2.8);
  for (const s of [-1, 1]) {
    const p = poly([[nx + s * 30 * k(s), ct + 10], [nx + s * 78 * k(s), ct + 14], [nx + s * 70 * tw * k(s), sy + 64], [nx + s * 82 * tw * k(s), sy + 88], [nx + s * 52 * tw * k(s), sy + 150], [nx + s * 6, sy + 112]]);
    c.fillStyle = woolD; c.fill(p); stroke(c, p, 3.6);
  }
  // single-breasted, five dark horn buttons, centre edge
  stroke(c, `M${nx} ${sy + 112} V${hemY - 6}`, 3);
  for (let i = 0; i < 5; i++) { const by = sy + 160 + i * 46; button(c, nx + 8, by, 7.6, '#2b2118', false); c.fillStyle = '#d8cdb8'; c.beginPath(); c.arc(nx + 6, by - 2, 1.6, 0, Math.PI * 2); c.arc(nx + 11, by + 2, 1.6, 0, Math.PI * 2); c.fill(); }
  // flapped side pockets, a breast pocket and the hem
  for (const s of [-1, 1]) { const px = nx + s * 90 * tw * k(s), py = hemY - 120; const fl = poly([[px - 28, py], [px + 28, py + 6], [px + 28, py + 30], [px - 28, py + 24]]); c.fillStyle = woolD; c.fill(fl); stroke(c, fl, 2.6); }
  stroke(c, `M${nx + 60 * tw * k(1)} ${sy + 150} h30`, 2.4, line);
  stroke(c, `M${nx - 128 * tw} ${hemY - 14} Q${nx} ${hemY + 0} ${nx + 128 * tw} ${hemY - 14}`, 2.4, line);
}
// pistol held in the right hand, pointing forward (+x in the hand frame after the arm's own rotation); non-graphic: a small dark pistol + optional muzzle flash
function pistol(c: CanvasRenderingContext2D, flash: number) {
  c.save(); c.translate(0, 34); c.rotate(Math.PI / 2); // hand points along +y: the pistol barrel (local +x) follows the forearm
  const body = poly([[-14, -14], [46, -14], [50, -4], [50, 4], [2, 4], [-2, 30], [-22, 30], [-20, 4], [-14, 4]]);
  blob(c, body, '#2b2b32', 3.4);
  c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(-4, -10, 44, 3);
  blob(c, poly([[46, -10], [92, -10], [92, 0], [46, 0]]), '#1f1f25', 3.4); // barrel
  c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(50, -7, 38, 2.2);
  stroke(c, 'M-2 5 Q10 16 16 4', 2.6, INK); // trigger guard
  if (flash > 0.02) {
    const f = clamp(flash, 0, 1), L = 26 + 44 * f, R = 12 + 16 * f;
    c.save(); c.translate(94, -5);
    const star = new Path2D(); const n = 9; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? R * 0.42 : (i % 4 === 0 ? L : R * (0.9 + 0.5 * hash(i))); star.lineTo(Math.cos(a) * r * (Math.cos(a) > 0 ? 1.4 : 0.8), Math.sin(a) * r * 0.9); }
    star.closePath(); blob(c, star, '#ffb43c', 3.6);
    const inner = new Path2D(); for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, r = i % 2 ? R * 0.28 : R * 0.7; inner.lineTo(Math.cos(a) * r * (Math.cos(a) > 0 ? 1.3 : 0.8), Math.sin(a) * r); } inner.closePath();
    c.fillStyle = '#fff6c8'; c.fill(inner);
    c.restore();
  }
  c.restore();
}

// ================================================================================================ TIME TRAVELLER (White Wojak)
const CYAN = '#3ff1ff', CYAN_D = '#18b7c9';
function watch(c: CanvasRenderingContext2D, glow: number, side: -1 | 1, ang: number) {
  const g = clamp(glow, 0, 1), k = 0.55 + 0.45 * g;
  // orientation: arm hanging (forearm vertical) -> the case sits on the OUTER side of the wrist seen edge-on; forearm raised across the body -> the dial faces the lens
  const f0 = clamp((Math.abs(Math.sin(ang)) - 0.3) / 0.5, 0, 1), f = f0 * f0 * (3 - 2 * f0);
  const R = 19, rx = R * lerp(0.34, 1, f), off = side * (1 - f) * 20, cy = -2;
  c.save();
  // strap: a dark band round the wrist with cyan piping
  const strap = poly([[-24, -14], [24, -14], [24, 10], [-24, 10]]);
  blob(c, strap, '#20242c', 3.4); c.save(); c.clip(strap); stroke(c, 'M-26 -10 H26', 2, CYAN_D); stroke(c, 'M-26 6 H26', 2, CYAN_D); c.restore();
  // case (bezel) + dial, foreshortened by f
  blob(c, ell(off, cy, rx + 5, R + 5), '#cfd6dc', 3.8);
  c.fillStyle = '#0a1c30'; c.fill(ell(off, cy, rx, R));
  // glow spill: a small radius, painted only over opaque pixels (strap, sleeve edge), never over the whole hand
  c.save(); c.globalCompositeOperation = 'source-atop';
  const gr = c.createRadialGradient(off, cy, 4, off, cy, 24 + 14 * g);
  gr.addColorStop(0, `rgba(120,250,255,${0.5 * k})`); gr.addColorStop(1, 'rgba(63,241,255,0)');
  c.fillStyle = gr; c.fillRect(-90, -90, 180, 180); c.restore();
  // emissive ring + dial details, squeezed with the case
  c.save(); c.translate(off, cy); c.scale(rx / R, 1);
  c.strokeStyle = CYAN; c.lineWidth = 5 + 2.5 * g; c.beginPath(); c.arc(0, 0, R - 2.6, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = g > 0.5 ? '#eaffff' : '#9ef7ff'; c.lineWidth = 1.8; c.beginPath(); c.arc(0, 0, R - 2.6, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = CYAN; c.lineWidth = 2; c.lineCap = 'round';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * 9.5, Math.sin(a) * 9.5); c.lineTo(Math.cos(a) * 12, Math.sin(a) * 12); c.stroke(); }
  c.lineWidth = 2.6; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -9); c.moveTo(0, 0); c.lineTo(6.5, 3); c.stroke();
  c.fillStyle = '#eaffff'; c.beginPath(); c.arc(0, 0, 2.4 + 1.6 * g, 0, Math.PI * 2); c.fill();
  c.restore();
  blob(c, poly([[off + rx + 4, cy - 5], [off + rx + 10, cy - 5], [off + rx + 10, cy + 5], [off + rx + 4, cy + 5]]), '#cfd6dc', 2.6);
  EXT_STATE.out[side < 0 ? 'watchL' : 'watchR'] = extCanvasPt(c, off, cy);
  c.restore();
}

function travelerDetail(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; hemY: number; view: number }) {
  const { P, tw, shift, hemY, view } = x, nx = shift + (view === 1 ? 8 : 0), sy = P.shY - 30, ct = P.neckY + 4;
  const jk = x.O.torso as string, jkD = shadeHex(jk, -0.2), line = 'rgba(0,0,0,0.30)';
  const hood = '#565b66';
  // puffer quilting: horizontal channels with a soft light/dark alternation
  c.save();
  const y0 = sy + 20, step = 52;
  for (let y = y0, i = 0; y < hemY + 4; y += step, i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)'; c.fillRect(nx - 200, y, 400, step); stroke(c, `M${nx - 200} ${y} H${nx + 200}`, 3, line, 'butt'); }
  c.restore();
  if (view === 2) {
    stroke(c, `M${nx} ${ct + 64} V${hemY - 20}`, 2.6, line);
    blob(c, poly([[nx - 122 * tw, hemY - 40], [nx + 122 * tw, hemY - 40], [nx + 124 * tw, hemY + 8], [nx - 124 * tw, hemY + 8]]), jkD, 3);
    return;
  }
  const k = (s: number) => (view === 1 && s > 0 ? 0.82 : 1);
  // open V at the chest: the grey hoodie shows between the zipper tapes, white drawstrings hang from the hood
  const vee = poly([[nx - 40, ct + 10], [nx + 40, ct + 10], [nx + 22, sy + 160], [nx - 22, sy + 160]]);
  c.fillStyle = hood; c.fill(vee);
  stroke(c, `M${nx - 40} ${ct + 10} L${nx - 22} ${sy + 160}`, 3.6); stroke(c, `M${nx + 40} ${ct + 10} L${nx + 22} ${sy + 160}`, 3.6);
  for (const s of [-1, 1]) { const d = `M${nx + s * 12} ${ct + 40} Q${nx + s * 18} ${ct + 100} ${nx + s * 11} ${sy + 150}`; stroke(c, d, 5.4, INK); stroke(c, d, 2.6, '#f1f1ee'); button(c, nx + s * 11, sy + 152, 4.8, '#cfd6dc', false); }
  // zipper below the V, chest zip pockets, ribbed hem band
  c.setLineDash([3, 4]); stroke(c, `M${nx} ${sy + 162} V${hemY - 34}`, 3, '#d4dbe0', 'butt'); c.setLineDash([]);
  stroke(c, `M${nx - 22} ${sy + 160} L${nx - 3} ${hemY - 34}`, 3.4); stroke(c, `M${nx + 22} ${sy + 160} L${nx + 3} ${hemY - 34}`, 3.4);
  for (const s of [-1, 1]) { const px = nx + s * 82 * tw * k(s), py = sy + 206; stroke(c, `M${px - 28} ${py + 8} L${px + 28} ${py - 8}`, 3, line); stroke(c, `M${px - 28} ${py + 8} L${px - 24} ${py + 64}`, 2, line); }
  blob(c, poly([[nx - 124 * tw, hemY - 34], [nx + 124 * tw, hemY - 34], [nx + 126 * tw, hemY + 6], [nx - 126 * tw, hemY + 6]]), jkD, 3);
  for (let i = -11; i <= 11; i++) stroke(c, `M${nx + i * 11 * tw} ${hemY - 32} V${hemY + 4}`, 1.8, 'rgba(0,0,0,0.25)', 'butt');
}
/** neckwear after the head: the hoodie's hood bunched round the neck + the puffer's stand collar */
function travelerNeck(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number }) {
  const { P, tw, shift, view } = x, yb = P.shY - 38, wN = 58 * (0.5 + 0.5 * tw), cx = shift * 0.5 + (view === 1 ? 5 : 0);
  const hood = '#565b66', hoodL = shadeHex(hood, 0.16), rib = shadeHex(x.O.torso as string, -0.28), jk = shadeHex(x.O.torso as string, 0.06);
  if (view === 2) {
    const p = new Path2D(`M${cx - wN - 22} ${yb + 14} C${cx - wN - 26} ${yb - 14} ${cx - wN * 0.6} ${yb - 30} ${cx} ${yb - 30} C${cx + wN * 0.6} ${yb - 30} ${cx + wN + 26} ${yb - 14} ${cx + wN + 22} ${yb + 14} C${cx + wN} ${yb + 44} ${cx - wN} ${yb + 44} ${cx - wN - 22} ${yb + 14}Z`);
    blob(c, p, hood, 3.8); stroke(c, `M${cx - wN} ${yb + 10} Q${cx} ${yb + 34} ${cx + wN} ${yb + 10}`, 2.2, 'rgba(0,0,0,0.3)');
    return;
  }
  const kx = view === 1 ? 6 : 0, wH = wN + 4;
  // hood ring: a rolled, bunched hood around the throat; its top edge hides the head's flat neck cut
  const hp = new Path2D(`M${cx - wH - 6} ${yb - 40} C${cx - wH - 14} ${yb + 26} ${cx - 40} ${yb + 52} ${cx + kx} ${yb + 52} C${cx + 40} ${yb + 52} ${cx + wH + 14} ${yb + 26} ${cx + wH + 6} ${yb - 40} C${cx + wH - 10} ${yb - 20} ${cx + 34} ${yb - 16} ${cx + kx} ${yb - 16} C${cx - 34} ${yb - 16} ${cx - wH + 10} ${yb - 20} ${cx - wH - 6} ${yb - 40}Z`);
  blob(c, hp, hoodL, 3.8);
  stroke(c, `M${cx - wH + 4} ${yb - 4} Q${cx - 30} ${yb + 30} ${cx + kx} ${yb + 32} Q${cx + 30} ${yb + 30} ${cx + wH - 4} ${yb - 4}`, 2, 'rgba(0,0,0,0.28)');
  // stand collar wings (rib knit) flanking the hood, rising from the shoulders
  for (const s of [-1, 1]) {
    const w = wH + 6;
    const wing = new Path2D(`M${cx + s * (w + 36)} ${yb + 34} C${cx + s * (w + 42)} ${yb + 6} ${cx + s * (w + 34)} ${yb - 22} ${cx + s * (w + 12)} ${yb - 36} C${cx + s * (w - 2)} ${yb - 34} ${cx + s * (w - 8)} ${yb - 16} ${cx + s * (w - 6)} ${yb + 6} C${cx + s * (w - 4)} ${yb + 26} ${cx + s * (w - 18)} ${yb + 42} ${cx + s * 40} ${yb + 48} C${cx + s * (w + 8)} ${yb + 50} ${cx + s * (w + 30)} ${yb + 44} ${cx + s * (w + 36)} ${yb + 34}Z`);
    blob(c, wing, rib, 3.8);
    c.save(); c.clip(wing); for (let i = 0; i < 9; i++) stroke(c, `M${cx + s * (w + 40 - i * 7)} ${yb - 40} L${cx + s * (w + 40 - i * 5)} ${yb + 60}`, 1.6, 'rgba(0,0,0,0.3)', 'butt'); c.restore();
  }
  void jk; void tw;
}
/** Franz: the high stand collar, a gold-laced band round the throat */
function franzNeck(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number }) {
  const { P, shift, view } = x, y0 = P.neckY + 8, cx = shift * 0.5 + (view === 1 ? 4 : 0), W = 86;
  const tun = shadeHex(x.O.torso as string, -0.1);
  const band = new Path2D(`M${cx - W} ${y0 + 4} C${cx - W * 0.5} ${y0 + 16} ${cx + W * 0.5} ${y0 + 16} ${cx + W} ${y0 + 4} L${cx + W + 12} ${y0 + 42} C${cx + W * 0.5} ${y0 + 66} ${cx - W * 0.5} ${y0 + 66} ${cx - W - 12} ${y0 + 42}Z`);
  blob(c, band, tun, 3.8);
  c.save(); c.clip(band);
  stroke(c, `M${cx - W - 6} ${y0 + 8} C${cx - W * 0.5} ${y0 + 22} ${cx + W * 0.5} ${y0 + 22} ${cx + W + 6} ${y0 + 8}`, 4.4, GOLD);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const px = cx + s * (14 + i * 11), py = y0 + 36 + Math.sin(i / 6 * 1.4) * 4; stroke(c, `M${px} ${py - 8} l${s * 5} 9 l${s * 4} -9`, 2, GOLD); }
  c.restore();
  stroke(c, `M${cx - W - 10} ${y0 + 42} C${cx - W * 0.5} ${y0 + 64} ${cx + W * 0.5} ${y0 + 64} ${cx + W + 10} ${y0 + 42}`, 3.6, GOLD);
  stroke(c, `M${cx} ${y0 + 20} V${y0 + 62}`, 2.4, 'rgba(0,0,0,0.5)');
}
function principNeck(c: CanvasRenderingContext2D, x: { P: any; O: any; tw: number; shift: number; view: number }) {
  const { P, shift, view } = x, y0 = P.neckY + 8, cx = shift * 0.5 + (view === 1 ? 4 : 0), W = 70;
  if (view === 2) return;
  blob(c, new Path2D(`M${cx - 76} ${y0 - 14} Q${cx} ${y0 - 2} ${cx + 76} ${y0 - 14} L${cx + 84} ${y0 + 20} Q${cx} ${y0 + 40} ${cx - 84} ${y0 + 20}Z`), '#d9d6cc', 3.4);
  for (const s of [-1, 1]) {
    const k = view === 1 && s > 0 ? 0.8 : 1;
    blob(c, poly([[cx + s * 10, y0 + 10], [cx + s * W * k, y0 + 2], [cx + s * (W + 6) * k, y0 + 40], [cx + s * 14, y0 + 62]]), '#e4e1d6', 3.4);
  }
  blob(c, poly([[cx - 11, y0 + 34], [cx + 11, y0 + 34], [cx + 8, y0 + 56], [cx, y0 + 64], [cx - 8, y0 + 56]]), '#2a2c36', 2.8);
}

// ------------------------------------------------------------------------------------------------ rigs
const FRANZ: ExtRig = { detail: franzDetail, hat: franzHat, neckwear: franzNeck, face: (c, x) => handlebar(c, x.hv, '#2a1c14', '#7a6048') };
const DRIVER: ExtRig = {
  detail: driverDetail, hat: driverHat,
  neckwear: (c, x) => { const { P, shift, view } = x, y0 = P.neckY + 6, cx = shift * 0.5 + (view === 1 ? 4 : 0), lea = shadeHex(x.O.torso as string, 0.22); const W = view === 2 ? 84 : 92; blob(c, new Path2D(`M${cx - W} ${y0 - 6} Q${cx} ${y0 + (view === 2 ? 4 : 14)} ${cx + W} ${y0 - 6} L${cx + W + 12} ${y0 + 40} Q${cx} ${y0 + 62} ${cx - W - 12} ${y0 + 40}Z`), lea, 3.8); stroke(c, `M${cx - W + 4} ${y0 + 28} Q${cx} ${y0 + 48} ${cx + W - 4} ${y0 + 28}`, 2, 'rgba(0,0,0,0.35)'); },
  face: (c, x) => bushy(c, x.hv, '#4a382a', '#a08a70'),
  hand: (c, x) => { if (x.view === 2 && false) return; gauntlet(c, x.O.torso as string); },
  preArms: (c, x) => {
    const w = x.pose?.ww1?.wheel; if (!w) return;
    c.save(); c.translate(w.x, w.y); c.rotate(w.rot ?? 0);
    const rx = w.rx ?? 58, ry = w.ry ?? 112;
    c.strokeStyle = INK; c.lineWidth = 20; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#6b4a2a'; c.lineWidth = 12; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = INK; c.lineWidth = 12; c.beginPath(); c.moveTo(-rx * 0.96, 0); c.lineTo(rx * 0.96, 0); c.moveTo(0, -ry * 0.96); c.lineTo(0, ry * 0.96); c.stroke();
    c.strokeStyle = '#b08a3a'; c.lineWidth = 6; c.beginPath(); c.moveTo(-rx * 0.96, 0); c.lineTo(rx * 0.96, 0); c.moveTo(0, -ry * 0.96); c.lineTo(0, ry * 0.96); c.stroke();
    blob(c, ell(0, 0, 14, 17), '#b08a3a', 3.4);
    c.restore();
  },
};
const PRINCIP: ExtRig = {
  detail: principDetail, neckwear: principNeck,
  hand: (c, x) => { const p = x.pose?.ww1?.pistol; if (x.side > 0 && p !== undefined && p !== false && p !== null) pistol(c, typeof p === 'object' ? (p.flash ?? 0) : 0); },
};
const TRAVELER: ExtRig = {
  detail: travelerDetail, neckwear: travelerNeck,
  hand: (c, x) => { if (x.side < 0) watch(c, x.pose?.ww1?.watch?.glow ?? 0.35, -1, x.ang); },
};

/** register the four rigs + outfits with the scratch drawer (idempotent) */
export function registerWw1Ext() {
  EXT_RIGS.ww1_franz = FRANZ; EXT_RIGS.ww1_driver = DRIVER; EXT_RIGS.ww1_princip = PRINCIP; EXT_RIGS.ww1_traveler = TRAVELER;
  OUTFITS.ww1_franz = { torso: '#3a62b4', sleeve: '#3a62b4', trousers: '#1f2a52', shoe: '#16161b', hem: 'jacket', epaulette: GOLD, glove: '#f6f4ee', ext: 'ww1_franz', bands: [{ t: 0.84, w: 7, color: GOLD }, { t: 0.92, w: 7, color: GOLD }], palette: { gold: GOLD, moustache: '#2a1c14' } };
  OUTFITS.ww1_driver = { torso: '#4a3424', sleeve: '#4a3424', trousers: '#34343a', shoe: '#1a1410', hem: 'long', glove: '#2a1d14', ext: 'ww1_driver' };
  OUTFITS.ww1_princip = { torso: '#6d6355', sleeve: '#6d6355', trousers: '#3a3a3e', shoe: '#2a1f16', hem: 'long', hat: 'flat', hatColors: { cap: '#5c5a58', peak: '#3d3b3a' }, ext: 'ww1_princip', build: 0.9 };
  OUTFITS.ww1_traveler = { torso: '#1d8f98', sleeve: '#1d8f98', trousers: '#3b5f93', shoe: '#f1f1ee', hem: 'jacket', ext: 'ww1_traveler', bands: [{ t: 0.3, w: 3, color: 'rgba(0,0,0,0.28)' }, { t: 0.55, w: 3, color: 'rgba(0,0,0,0.28)' }, { t: 0.8, w: 3, color: 'rgba(0,0,0,0.28)' }, { t: 0.95, w: 12, color: '#14626a' }] };
}
