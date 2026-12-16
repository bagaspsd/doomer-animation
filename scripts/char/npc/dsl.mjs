// Tiny authoring DSL for the Gray NPC historical layers. Everything is authored in "canonical NPC-front sheet px":
//   x = px from the head/body axis (sheet x 393.5), y = px from the top of the head (sheet y 26)  -> exported x 2.05 (char units).
// Shapes are lists of sub-paths (point lists, Catmull-Rom smoothed to cubic beziers; [x,y,1] marks a sharp corner).
export const SCALE = 2.05;
export const INK = '#000000';
export const W_INK = 2.5; // main line, sheet px (about 2-3 px as the sheet)
export const W_FINE = 1.5; // detail strokes

/** closed ellipse as points */
export function ell(cx, cy, rx, ry, n = 12, a0 = 0) {
  const p = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2;
    p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return p;
}
/** arc points from angle a0 to a1 (radians, y down) */
export function arc(cx, cy, rx, ry, a0, a1, n = 8) {
  const p = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return p;
}
/** a closed outline from its RIGHT half (x >= 0), listed top to bottom; mirrored to the left. Points with x === 0 are not doubled. */
export function sym(half) {
  const right = half.map((p) => p.slice());
  const left = [];
  for (let i = right.length - 1; i >= 0; i--) {
    const [x, y, c] = right[i];
    if (Math.abs(x) < 1e-6) continue;
    left.push(c ? [-x, y, c] : [-x, y]);
  }
  return [...right, ...left];
}
export const mirrorPts = (pts) => pts.map(([x, y, c]) => (c ? [-x, y, c] : [-x, y]));
export const mirrorRev = (pts) => mirrorPts(pts).reverse();

/** points -> SVG path data (units), Catmull-Rom -> cubic */
export function toD(pts, closed, tx = (x, y) => [x, y], k = 1) {
  const P = pts.map(([x, y, c]) => {
    const [a, b] = tx(x, y);
    return [a * SCALE, b * SCALE, c];
  });
  const n = P.length;
  const f = (v) => (Math.round(v * 10) / 10).toString();
  if (n === 0) return '';
  if (n === 1) return `M${f(P[0][0])} ${f(P[0][1])}`;
  const get = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(P[0][0])} ${f(P[0][1])}`;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const c1 = p1[2] ? [p1[0], p1[1]] : [p1[0] + ((p2[0] - p0[0]) / 6) * k, p1[1] + ((p2[1] - p0[1]) / 6) * k];
    const c2 = p2[2] ? [p2[0], p2[1]] : [p2[0] - ((p3[0] - p1[0]) / 6) * k, p2[1] - ((p3[1] - p1[1]) / 6) * k];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + (closed ? 'Z' : '');
}
/** straight polygon (no smoothing) */
export const poly = (pts) => pts.map(([x, y]) => [x, y, 1]);

/**
 * A layer spec. subs = [{pts, closed}]. fill: colour token or hex (or null), ink: line width in px (or 0), rule: 'evenodd'.
 * front: true -> only drawn in the front / 3-4 view (details such as badges); face: true -> a face-attached layer (shifts with the face in 3/4).
 */
export function shape(subs, o = {}) {
  return { subs: subs.map((s) => (Array.isArray(s) ? { pts: s, closed: true } : s)), fill: o.fill ?? null, ink: o.ink ?? 0, rule: o.rule, front: !!o.front, cap: o.cap, join: o.join, alpha: o.alpha, sharp: !!o.sharp };
}
/** an open ink stroke */
export const line = (pts, w = W_INK, o = {}) => shape([{ pts, closed: false }], { ink: w, ...o });
export const dot = (x, y, r = 1.6, o = {}) => shape([ell(x, y, r, r, 6)], { fill: INK, ...o });

/** view transforms for the three heads (canonical front px -> that head's frame). face = face-attached, skull = rides the cranium. */
export const VIEW = {
  front: { face: (x, y) => [x, y], skull: (x, y) => [x, y], body: (x, y) => [x, y], limb: (x, y) => [x, y] },
  '34': { face: (x, y) => [0.92 * x + 19, y], skull: (x, y) => [1.16 * x, y], body: (x, y) => [0.9 * x + 4, y], limb: (x, y) => [x, y] },
  back: { face: null, skull: (x, y) => [1.16 * x, y], body: (x, y) => [x, y], limb: (x, y) => [x, y] },
};

/** compile an element: parts = { attach: [shape,...] } -> { view: { attach: [layer,...] } } */
export function compile(parts, kindOfAttach) {
  const out = {};
  for (const view of ['front', '34', 'back']) {
    out[view] = {};
    for (const [attach, shapes] of Object.entries(parts)) {
      const cls = kindOfAttach(attach); // 'face' | 'skull' | 'body'
      let tx = VIEW[view][cls];
      const layers = [];
      for (const sh of shapes) {
        const useTx = sh.face ? VIEW[view].face : tx;
        if (!useTx) continue; // face layers vanish in the back view
        if (view === 'back' && sh.front) continue;
        const d = sh.subs.map((s) => toD(s.pts, s.closed, useTx, sh.sharp ? 0.0 : 1)).join('');
        if (sh.fill) layers.push({ role: roleOf(sh.fill), color: sh.fill, d, ...(sh.rule ? { rule: sh.rule } : {}), ...(sh.alpha ? { alpha: sh.alpha } : {}) });
        if (sh.ink) layers.push({ role: 'ink', color: INK, d, w: Math.round(sh.ink * SCALE * 10) / 10, fillNone: true, ...(sh.cap ? { cap: sh.cap } : {}) });
      }
      if (layers.length) out[view][attach] = layers;
    }
    if (!Object.keys(out[view]).length) delete out[view];
  }
  return out;
}
function roleOf(c) {
  if (c === INK) return 'ink';
  if (typeof c === 'string' && c.startsWith('$')) return c.slice(1).replace(/\d$/, '') === 'hair' ? 'hair' : 'cloth';
  return 'cloth';
}
