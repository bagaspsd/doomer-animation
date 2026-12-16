// Local fallback MaterialLib for the interiors kit: seeded, tiling, painterly canvas textures (colour + bump) for the surfaces a room needs.
// The real library (src/engine/kit/materials.ts, agent "materials") replaces this behind the `MaterialLib` interface in interiors.ts:
// give `makeRoom` / the set builders any object with `get(name, opts) -> { material, tile }` and nothing else changes.
// Everything here is a pure function of (name, seed, tint): no Math.random, no state between frames.
import * as THREE from 'three';

export interface MatSpec {
  material: THREE.Material;
  /** metres of world per texture repeat (the interiors kit projects UVs in world metres divided by this) */
  tile: number;
}
export interface MatOpts {
  /** recolour: a css colour the texture's base is built from (where the painter supports it) */
  tint?: string;
  seed?: number;
}
export interface MaterialLib {
  get(name: string, opts?: MatOpts): MatSpec;
}

// ------------------------------------------------------------------ small helpers
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function strHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
type RGB = [number, number, number];
function parse(c: string): RGB {
  const k = new THREE.Color(c);
  const s = k.getRGB({ r: 0, g: 0, b: 0 } as THREE.RGB, THREE.SRGBColorSpace);
  return [Math.round(s.r * 255), Math.round(s.g * 255), Math.round(s.b * 255)];
}
function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
/** css colour from a base with hue/sat/light offsets (light in 0..1 units, sat multiplier) */
function sh(base: string, dl = 0, ds = 1, dh = 0, a = 1) {
  const [h, s, l] = rgbToHsl(parse(base));
  const L = Math.max(0, Math.min(1, l + dl));
  const S = Math.max(0, Math.min(1, s * ds));
  return `hsla(${(h + dh + 360) % 360},${(S * 100).toFixed(1)}%,${(L * 100).toFixed(1)}%,${a})`;
}
function mk(S: number) {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  return { c, g: c.getContext('2d')! };
}
/** run fn at (x,y) and at the wrap-around copies if a disc of radius r crosses the tile edge, so strokes tile seamlessly */
function wrap(S: number, x: number, y: number, r: number, fn: (ox: number, oy: number) => void) {
  const xs = [0];
  const ys = [0];
  if (x - r < 0) xs.push(S);
  if (x + r > S) xs.push(-S);
  if (y - r < 0) ys.push(S);
  if (y + r > S) ys.push(-S);
  for (const ox of xs) for (const oy of ys) fn(ox, oy);
}
/** soft large painterly blotches over the whole tile (hand-painted variation) */
function blotches(g: CanvasRenderingContext2D, S: number, rnd: () => number, base: string, n: number, amt: number) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * S, y = rnd() * S, r = S * (0.04 + rnd() * 0.16);
    const light = rnd() < 0.5;
    wrap(S, x, y, r, (ox, oy) => {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, sh(base, light ? 0.07 : -0.08, 1, rnd() * 10 - 5, amt));
      gr.addColorStop(1, sh(base, 0, 1, 0, 0));
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    });
  }
}
function speckle(g: CanvasRenderingContext2D, S: number, rnd: () => number, base: string, n: number, size: number, amt: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = sh(base, rnd() < 0.5 ? 0.12 : -0.14, 1, 0, amt * (0.3 + rnd()));
    const z = size * (0.5 + rnd());
    g.fillRect(rnd() * S, rnd() * S, z, z);
  }
}
function toTex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

interface Painted {
  color: HTMLCanvasElement;
  bump?: HTMLCanvasElement;
  tile: number;
  rough: number;
  metal: number;
  bumpScale?: number;
  clamp?: boolean;
  emissive?: number;
}

// ------------------------------------------------------------------ painters
function planks(base: string, seed: number, boards: number, tile: number, S = 1024): Painted {
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const b = mk(S);
  b.g.fillStyle = '#9a9a9a';
  b.g.fillRect(0, 0, S, S);
  const bh = S / boards;
  for (let i = 0; i < boards; i++) {
    const y0 = i * bh;
    g.fillStyle = sh(base, (rnd() - 0.5) * 0.09, 1 + (rnd() - 0.5) * 0.15, (rnd() - 0.5) * 8);
    g.fillRect(0, y0, S, bh);
    // grain: wavy long strokes that tile in x
    const nGrain = 26;
    for (let k = 0; k < nGrain; k++) {
      const yy = y0 + 4 + rnd() * (bh - 8);
      const cyc = 1 + Math.floor(rnd() * 3);
      const ph = rnd() * 6.28;
      const amp = 1 + rnd() * 5;
      g.beginPath();
      for (let x = 0; x <= S; x += 16) g.lineTo(x, yy + Math.sin((x / S) * cyc * 6.283 + ph) * amp + Math.sin((x / S) * 31 + ph) * 0.6);
      g.strokeStyle = sh(base, rnd() < 0.55 ? -0.1 : 0.09, 1.05, 0, 0.1 + rnd() * 0.25);
      g.lineWidth = 0.8 + rnd() * 2.4;
      g.stroke();
    }
    // knots
    if (rnd() < 0.5) {
      const kx = rnd() * S, ky = y0 + bh * (0.3 + rnd() * 0.4);
      wrap(S, kx, ky, 60, (ox) => {
        for (let r = 5; r < 26; r += 4) {
          g.beginPath();
          g.ellipse(kx + ox, ky, r * 1.9, r * 0.62, 0, 0, 6.283);
          g.strokeStyle = sh(base, -0.14, 1.1, 0, 0.45 - r * 0.012);
          g.lineWidth = 2;
          g.stroke();
        }
        g.fillStyle = sh(base, -0.18, 1.1, 0, 0.7);
        g.beginPath();
        g.ellipse(kx + ox, ky, 5, 2.6, 0, 0, 6.283);
        g.fill();
      });
    }
    // end joint (staggered)
    const jx = rnd() * S;
    g.fillStyle = sh(base, -0.24, 1, 0, 0.8);
    g.fillRect(jx, y0, 3, bh);
    b.g.fillStyle = '#303030';
    b.g.fillRect(jx, y0, 3, bh);
    // gap + bevel
    g.fillStyle = sh(base, -0.3, 1, 0, 0.9);
    g.fillRect(0, y0 + bh - 3, S, 3);
    g.fillStyle = sh(base, 0.12, 1, 0, 0.5);
    g.fillRect(0, y0 + 1, S, 2);
    b.g.fillStyle = '#202020';
    b.g.fillRect(0, y0 + bh - 3, S, 3);
    b.g.fillStyle = '#c8c8c8';
    b.g.fillRect(0, y0 + 1, S, 2);
  }
  blotches(g, S, rnd, base, 28, 0.35);
  return { color: c, bump: b.c, tile, rough: 0.62, metal: 0, bumpScale: 1.4 };
}

function bricks(colors: string[], mortar: string, seed: number, cols: number, rows: number, tile: number, o: { jitter?: number; gloss?: boolean; S?: number; hl?: number } = {}): Painted {
  const S = o.S ?? 1024;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const b = mk(S);
  g.fillStyle = mortar;
  g.fillRect(0, 0, S, S);
  b.g.fillStyle = '#202020';
  b.g.fillRect(0, 0, S, S);
  const bw = S / cols, bh = S / rows;
  const m = Math.max(3, bh * 0.1);
  for (let r = 0; r < rows; r++) {
    for (let k = -1; k <= cols; k++) {
      const x = k * bw + (r % 2 ? bw / 2 : 0);
      const y = r * bh;
      const col = colors[Math.floor(rnd() * colors.length)];
      const j = o.jitter ?? 0.06;
      const fill = sh(col, (rnd() - 0.5) * j * 2, 1 + (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 6);
      for (const ox of [0, S, -S]) {
        const xx = x + ox + m / 2, yy = y + m / 2, ww = bw - m, hh = bh - m;
        if (xx > S || xx + ww < 0) continue;
        g.fillStyle = fill;
        g.fillRect(xx, yy, ww, hh);
        // painted light from the top-left, shade at the bottom
        const gr = g.createLinearGradient(0, yy, 0, yy + hh);
        gr.addColorStop(0, sh(col, 0.1, 1, 0, 0.55));
        gr.addColorStop(0.18, sh(col, 0.02, 1, 0, 0));
        gr.addColorStop(0.8, sh(col, -0.02, 1, 0, 0));
        gr.addColorStop(1, sh(col, -0.14, 1.05, 0, 0.5));
        g.fillStyle = gr;
        g.fillRect(xx, yy, ww, hh);
        g.fillStyle = sh(col, 0.14 * (o.hl ?? 1), 1, 0, 0.6);
        g.fillRect(xx, yy, ww, Math.max(2, hh * 0.06));
        // pocks and chips
        for (let q = 0; q < 8; q++) {
          g.fillStyle = sh(col, rnd() < 0.5 ? 0.12 : -0.16, 1, 0, 0.35);
          g.fillRect(xx + rnd() * ww, yy + rnd() * hh, 2 + rnd() * 4, 2 + rnd() * 3);
        }
        b.g.fillStyle = '#b0b0b0';
        b.g.fillRect(xx, yy, ww, hh);
      }
    }
  }
  blotches(g, S, rnd, colors[0], 22, 0.22);
  return { color: c, bump: b.c, tile, rough: o.gloss ? 0.4 : 0.85, metal: 0, bumpScale: 2.2 };
}

function plaster(base: string, seed: number, tile: number, o: { stains?: number; cracks?: number; S?: number } = {}): Painted {
  const S = o.S ?? 1024;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  blotches(g, S, rnd, base, 70, 0.3);
  speckle(g, S, rnd, base, 5000, 2, 0.1);
  // water-stain streaks hanging from the top of the tile
  for (let i = 0; i < (o.stains ?? 6); i++) {
    const x = rnd() * S, w = 8 + rnd() * 40, h = S * (0.1 + rnd() * 0.4);
    wrap(S, x, 0, w, (ox) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, sh(base, -0.1, 1.1, 0, 0.14));
      gr.addColorStop(1, sh(base, -0.1, 1.1, 0, 0));
      g.fillStyle = gr;
      g.fillRect(x + ox - w / 2, 0, w, h);
    });
  }
  for (let i = 0; i < (o.cracks ?? 0); i++) {
    let x = rnd() * S, y = rnd() * S;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += (rnd() - 0.5) * 40;
      y += rnd() * 30;
      g.lineTo(x, y);
    }
    g.strokeStyle = sh(base, -0.3, 1, 0, 0.5);
    g.lineWidth = 1.5;
    g.stroke();
  }
  return { color: c, tile, rough: 0.9, metal: 0 };
}

function tiles(a: string, b2: string, seed: number, n: number, tile: number, grout: string, gloss = true): Painted {
  const S = 1024;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const bump = mk(S);
  g.fillStyle = grout;
  g.fillRect(0, 0, S, S);
  bump.g.fillStyle = '#202020';
  bump.g.fillRect(0, 0, S, S);
  const w = S / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const col = (i + j) % 2 ? a : b2;
      g.fillStyle = sh(col, (rnd() - 0.5) * 0.04, 1, (rnd() - 0.5) * 4);
      g.fillRect(i * w + 3, j * w + 3, w - 6, w - 6);
      const gr = g.createLinearGradient(i * w, j * w, i * w + w, j * w + w);
      gr.addColorStop(0, sh(col, 0.1, 1, 0, 0.35));
      gr.addColorStop(0.5, sh(col, 0, 1, 0, 0));
      gr.addColorStop(1, sh(col, -0.08, 1, 0, 0.3));
      g.fillStyle = gr;
      g.fillRect(i * w + 3, j * w + 3, w - 6, w - 6);
      if (gloss && rnd() < 0.5) {
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.beginPath();
        g.moveTo(i * w + w * 0.2, j * w + 3);
        g.lineTo(i * w + w * 0.4, j * w + 3);
        g.lineTo(i * w + 3, j * w + w * 0.4);
        g.lineTo(i * w + 3, j * w + w * 0.2);
        g.fill();
      }
      bump.g.fillStyle = '#b8b8b8';
      bump.g.fillRect(i * w + 3, j * w + 3, w - 6, w - 6);
    }
  speckle(g, S, rnd, a, 1800, 2, 0.1);
  return { color: c, bump: bump.c, tile, rough: gloss ? 0.35 : 0.8, metal: 0, bumpScale: 1.2 };
}

function carpet(base: string, seed: number, tile: number): Painted {
  const S = 512;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  blotches(g, S, rnd, base, 30, 0.25);
  for (let i = 0; i < 16000; i++) {
    g.fillStyle = sh(base, (rnd() - 0.5) * 0.22, 1 + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 12, 0.5);
    g.fillRect(rnd() * S, rnd() * S, 1.5 + rnd() * 1.5, 1.5 + rnd() * 2);
  }
  return { color: c, tile, rough: 1, metal: 0 };
}

function rug(main: string, border: string, accent: string, seed: number, S = 1024): Painted {
  const rnd = prng(seed);
  const { c, g } = mk(S);
  g.fillStyle = main;
  g.fillRect(0, 0, S, S);
  // field: diamond lattice with small motifs
  g.strokeStyle = sh(accent, 0, 1, 0, 0.55);
  g.lineWidth = 3;
  const m = S * 0.19;
  const cell = (S - 2 * m) / 4;
  for (let i = -4; i <= 8; i++) {
    g.beginPath();
    g.moveTo(m + i * cell, m);
    g.lineTo(m + (i + 4) * cell, S - m);
    g.moveTo(m + i * cell, S - m);
    g.lineTo(m + (i + 4) * cell, m);
    g.stroke();
  }
  g.save();
  g.beginPath();
  g.rect(m, m, S - 2 * m, S - 2 * m);
  g.clip();
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const cx = m + (i + 0.5) * cell, cy = m + (j + 0.5) * cell;
      g.fillStyle = sh(border, 0, 1, 0, 0.9);
      g.beginPath();
      g.moveTo(cx, cy - cell * 0.3);
      g.lineTo(cx + cell * 0.22, cy);
      g.lineTo(cx, cy + cell * 0.3);
      g.lineTo(cx - cell * 0.22, cy);
      g.fill();
      g.fillStyle = accent;
      g.beginPath();
      g.arc(cx, cy, cell * 0.07, 0, 6.283);
      g.fill();
    }
  g.restore();
  // central medallion
  const mc = S / 2;
  for (let k = 0; k < 4; k++) {
    g.fillStyle = [border, accent, main, border][k];
    g.beginPath();
    g.moveTo(mc, mc - (150 - k * 30));
    g.lineTo(mc + (110 - k * 22), mc);
    g.lineTo(mc, mc + (150 - k * 30));
    g.lineTo(mc - (110 - k * 22), mc);
    g.fill();
  }
  // border bands
  const band = (x0: number, w: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(x0, x0, S - 2 * x0, w);
    g.fillRect(x0, S - x0 - w, S - 2 * x0, w);
    g.fillRect(x0, x0, w, S - 2 * x0);
    g.fillRect(S - x0 - w, x0, w, S - 2 * x0);
  };
  g.fillStyle = border;
  g.fillRect(0, 0, S, S);
  g.fillStyle = main;
  g.fillRect(m * 0.55, m * 0.55, S - m * 1.1, S - m * 1.1);
  // inner field redraw clipped (so the border stays clean)
  g.save();
  g.beginPath();
  g.rect(m * 0.55, m * 0.55, S - m * 1.1, S - m * 1.1);
  g.clip();
  g.strokeStyle = sh(accent, 0, 1, 0, 0.55);
  for (let i = -4; i <= 8; i++) {
    g.beginPath();
    g.moveTo(m + i * cell, m);
    g.lineTo(m + (i + 4) * cell, S - m);
    g.moveTo(m + i * cell, S - m);
    g.lineTo(m + (i + 4) * cell, m);
    g.stroke();
  }
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const cx = m + (i + 0.5) * cell, cy = m + (j + 0.5) * cell;
      g.fillStyle = sh(border, 0, 1, 0, 0.9);
      g.beginPath();
      g.moveTo(cx, cy - cell * 0.3);
      g.lineTo(cx + cell * 0.22, cy);
      g.lineTo(cx, cy + cell * 0.3);
      g.lineTo(cx - cell * 0.22, cy);
      g.fill();
    }
  for (let k = 0; k < 4; k++) {
    g.fillStyle = [border, accent, main, border][k];
    g.beginPath();
    g.moveTo(mc, mc - (150 - k * 30));
    g.lineTo(mc + (110 - k * 22), mc);
    g.lineTo(mc, mc + (150 - k * 30));
    g.lineTo(mc - (110 - k * 22), mc);
    g.fill();
  }
  g.restore();
  band(m * 0.3, 10, accent);
  band(m * 0.5, 6, accent);
  // ornamental strip in the border: alternating lozenges
  const nO = 16;
  for (let i = 0; i < nO; i++) {
    const t = (i + 0.5) / nO;
    const p = m * 0.14, q = S * t;
    for (const [x, y] of [[q, p], [q, S - p], [p, q], [S - p, q]]) {
      g.fillStyle = i % 2 ? accent : main;
      g.beginPath();
      g.moveTo(x, y - 14);
      g.lineTo(x + 10, y);
      g.lineTo(x, y + 14);
      g.lineTo(x - 10, y);
      g.fill();
    }
  }
  // weave noise
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rnd() * 0.05})`;
    g.fillRect(rnd() * S, rnd() * S, 2, 1 + rnd() * 3);
  }
  return { color: c, tile: 3.0, rough: 1, metal: 0, clamp: true };
}

function metalPlate(base: string, seed: number, tile: number, o: { rust?: number; rivets?: boolean; grid?: number; paintChips?: boolean } = {}): Painted {
  const S = 1024;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const b = mk(S);
  const n = o.grid ?? 2;
  const pw = S / n;
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  b.g.fillStyle = '#909090';
  b.g.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      g.fillStyle = sh(base, (rnd() - 0.5) * 0.06, 1, (rnd() - 0.5) * 6);
      g.fillRect(i * pw + 2, j * pw + 2, pw - 4, pw - 4);
      // brushed streaks
      for (let k = 0; k < 90; k++) {
        const y = j * pw + rnd() * pw;
        const x0 = i * pw + rnd() * pw * 0.6;
        g.strokeStyle = sh(base, rnd() < 0.5 ? 0.08 : -0.08, 1, 0, 0.12);
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x0, y);
        g.lineTo(x0 + rnd() * pw * 0.5 + 30, y);
        g.stroke();
      }
      const gr = g.createLinearGradient(i * pw, j * pw, i * pw + pw, j * pw + pw);
      gr.addColorStop(0, sh(base, 0.07, 1, 0, 0.4));
      gr.addColorStop(0.5, sh(base, 0, 1, 0, 0));
      gr.addColorStop(1, sh(base, -0.09, 1, 0, 0.4));
      g.fillStyle = gr;
      g.fillRect(i * pw + 2, j * pw + 2, pw - 4, pw - 4);
      // seam: shadow + highlight
      g.fillStyle = sh(base, -0.25, 1, 0, 0.9);
      g.fillRect(i * pw, j * pw, pw, 3);
      g.fillRect(i * pw, j * pw, 3, pw);
      g.fillStyle = sh(base, 0.14, 1, 0, 0.6);
      g.fillRect(i * pw + 3, j * pw + 3, pw - 3, 2);
      b.g.fillStyle = '#303030';
      b.g.fillRect(i * pw, j * pw, pw, 3);
      b.g.fillRect(i * pw, j * pw, 3, pw);
      if (o.rivets !== false) {
        const m = 22;
        const per = 10;
        for (let q = 0; q < per; q++) {
          const t = m + ((pw - 2 * m) * q) / (per - 1);
          for (const [x, y] of [[i * pw + t, j * pw + m], [i * pw + t, j * pw + pw - m], [i * pw + m, j * pw + t], [i * pw + pw - m, j * pw + t]]) {
            g.fillStyle = sh(base, -0.22, 1, 0, 0.8);
            g.beginPath();
            g.arc(x + 1.5, y + 2, 6.5, 0, 6.283);
            g.fill();
            g.fillStyle = sh(base, 0.04, 1, 0, 1);
            g.beginPath();
            g.arc(x, y, 6, 0, 6.283);
            g.fill();
            g.fillStyle = sh(base, 0.3, 1, 0, 0.9);
            g.beginPath();
            g.arc(x - 2, y - 2, 2.3, 0, 6.283);
            g.fill();
            b.g.fillStyle = '#f0f0f0';
            b.g.beginPath();
            b.g.arc(x, y, 6, 0, 6.283);
            b.g.fill();
            // rust tears below some rivets
            if ((o.rust ?? 0) > 0 && rnd() < o.rust!) {
              const len = 30 + rnd() * 120;
              const gg = g.createLinearGradient(0, y, 0, y + len);
              gg.addColorStop(0, 'rgba(150,70,25,0.55)');
              gg.addColorStop(1, 'rgba(150,70,25,0)');
              g.fillStyle = gg;
              g.fillRect(x - 2, y, 4, len);
            }
          }
        }
      }
    }
  for (let k = 0; k < 40; k++) {
    g.strokeStyle = `rgba(255,255,255,${0.05 + rnd() * 0.12})`;
    g.lineWidth = 1;
    const x = rnd() * S, y = rnd() * S;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 80, y + (rnd() - 0.5) * 80);
    g.stroke();
  }
  blotches(g, S, rnd, base, 24, 0.3);
  if (o.paintChips) {
    for (let k = 0; k < 90; k++) {
      g.fillStyle = sh('#a0562a', (rnd() - 0.5) * 0.1, 1, 0, 0.7);
      const x = rnd() * S, y = rnd() * S;
      g.beginPath();
      g.ellipse(x, y, 2 + rnd() * 7, 1.5 + rnd() * 4, rnd() * 3, 0, 6.283);
      g.fill();
    }
  }
  return { color: c, bump: b.c, tile, rough: 0.55, metal: 0.4, bumpScale: 2 };
}

function brass(base: string, seed: number): Painted {
  const S = 512;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const gr = g.createLinearGradient(0, 0, S, 0);
  const stops = 9;
  for (let i = 0; i <= stops; i++) gr.addColorStop(i / stops, sh(base, i % 2 ? 0.2 : -0.12, 1, i % 2 ? 3 : -3));
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 160; k++) {
    g.strokeStyle = sh(base, rnd() < 0.5 ? 0.28 : -0.22, 1, 0, 0.12 + rnd() * 0.2);
    g.lineWidth = 1 + rnd() * 3;
    const x = rnd() * S;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + (rnd() - 0.5) * 10, S);
    g.stroke();
  }
  speckle(g, S, rnd, base, 600, 1.5, 0.35);
  return { color: c, tile: 1.0, rough: 0.3, metal: 0.55 };
}

function ceilingTile(seed: number): Painted {
  const S = 1024;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const b = mk(S);
  const base = '#e8edf3';
  g.fillStyle = '#c9d0da';
  g.fillRect(0, 0, S, S);
  b.g.fillStyle = '#202020';
  b.g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const x = i * 512 + 6, y = j * 512 + 6;
      g.fillStyle = base;
      g.fillRect(x, y, 500, 500);
      for (let k = 0; k < 900; k++) {
        g.fillStyle = `rgba(110,120,140,${0.1 + rnd() * 0.25})`;
        g.fillRect(x + rnd() * 500, y + rnd() * 500, 2 + rnd() * 6, 1 + rnd() * 1.4);
      }
      for (let k = 0; k < 140; k++) {
        g.fillStyle = 'rgba(90,100,120,0.45)';
        g.beginPath();
        g.arc(x + rnd() * 500, y + rnd() * 500, 1.4 + rnd() * 1.5, 0, 6.283);
        g.fill();
      }
      const gr = g.createLinearGradient(x, y, x + 500, y + 500);
      gr.addColorStop(0, 'rgba(255,255,255,0.35)');
      gr.addColorStop(1, 'rgba(120,140,180,0.25)');
      g.fillStyle = gr;
      g.fillRect(x, y, 500, 500);
      b.g.fillStyle = '#b0b0b0';
      b.g.fillRect(x, y, 500, 500);
    }
  return { color: c, bump: b.c, tile: 1.2, rough: 0.95, metal: 0, bumpScale: 1.5 };
}

function damask(bg: string, fg: string, seed: number, n: number, tile: number): Painted {
  const S = 1024;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);
  blotches(g, S, rnd, bg, 24, 0.25);
  const w = S / n;
  const motif = (cx: number, cy: number, s: number) => {
    g.fillStyle = fg;
    g.beginPath();
    g.moveTo(cx, cy - s);
    g.bezierCurveTo(cx + s * 0.55, cy - s * 0.45, cx + s * 0.3, cy + s * 0.1, cx, cy + s * 0.05);
    g.bezierCurveTo(cx - s * 0.3, cy + s * 0.1, cx - s * 0.55, cy - s * 0.45, cx, cy - s);
    g.fill();
    for (const d of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx, cy + s * 0.1);
      g.bezierCurveTo(cx + d * s * 0.8, cy - s * 0.1, cx + d * s * 0.9, cy + s * 0.55, cx + d * s * 0.35, cy + s * 0.6);
      g.bezierCurveTo(cx + d * s * 0.6, cy + s * 0.35, cx + d * s * 0.3, cy + s * 0.2, cx, cy + s * 0.25);
      g.fill();
    }
    g.fillRect(cx - s * 0.18, cy + s * 0.3, s * 0.36, s * 0.07);
    g.beginPath();
    g.moveTo(cx - s * 0.25, cy + s * 0.5);
    g.lineTo(cx, cy + s * 0.34);
    g.lineTo(cx + s * 0.25, cy + s * 0.5);
    g.lineTo(cx, cy + s * 0.9);
    g.fill();
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      motif(i * w + w / 2, j * w + w * 0.45, w * 0.32);
      g.fillStyle = sh(fg, 0, 1, 0, 0.6);
      g.beginPath();
      g.arc(i * w, j * w + w * 0.05, w * 0.045, 0, 6.283);
      g.arc(i * w + w, j * w + w * 0.05, w * 0.045, 0, 6.283);
      g.fill();
    }
  // light and shade sweep so it reads as fabric
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, 'rgba(255,255,255,0.06)');
  gr.addColorStop(1, 'rgba(0,0,0,0.10)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  speckle(g, S, rnd, bg, 5000, 2, 0.08);
  return { color: c, tile, rough: 0.85, metal: 0 };
}

function tufted(base: string, seed: number, n: number): Painted {
  const S = 512;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const b = mk(S);
  g.fillStyle = sh(base, -0.12);
  g.fillRect(0, 0, S, S);
  b.g.fillStyle = '#101010';
  b.g.fillRect(0, 0, S, S);
  const w = S / n;
  for (let i = -1; i <= n; i++)
    for (let j = -1; j <= n; j++)
      for (const [ox, oy] of [[0, 0], [0.5, 0.5]]) {
        const cx = (i + ox) * w + w / 2, cy = (j + oy) * w + w / 2;
        const r = w * 0.5;
        for (const [px, py, gg] of [[cx, cy, g], [cx, cy, b.g]] as [number, number, CanvasRenderingContext2D][]) {
          const isBump = gg === b.g;
          const grd = gg.createRadialGradient(px - r * 0.15, py - r * 0.2, 0, px, py, r * 0.95);
          if (isBump) {
            grd.addColorStop(0, '#e6e6e6');
            grd.addColorStop(1, '#202020');
          } else {
            grd.addColorStop(0, sh(base, 0.14 + (rnd() - 0.5) * 0.03, 1.05));
            grd.addColorStop(0.7, sh(base, 0, 1));
            grd.addColorStop(1, sh(base, -0.18, 1.1));
          }
          gg.fillStyle = grd;
          gg.beginPath();
          gg.moveTo(px, py - r * 0.95);
          gg.lineTo(px + r * 0.95, py);
          gg.lineTo(px, py + r * 0.95);
          gg.lineTo(px - r * 0.95, py);
          gg.closePath();
          gg.fill();
        }
      }
  // buttons at the lattice nodes
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++)
      for (const [ox, oy] of [[0, 0], [0.5, 0.5]]) {
        const x = (i + ox) * w, y = (j + oy) * w;
        g.fillStyle = sh(base, -0.3, 1, 0, 0.9);
        g.beginPath();
        g.arc(x + 1, y + 2, 7, 0, 6.283);
        g.fill();
        g.fillStyle = sh(base, 0.05, 1);
        g.beginPath();
        g.arc(x, y, 5.5, 0, 6.283);
        g.fill();
        g.fillStyle = sh(base, 0.3, 1, 0, 0.9);
        g.beginPath();
        g.arc(x - 1.5, y - 1.5, 1.8, 0, 6.283);
        g.fill();
      }
  speckle(g, S, rnd, base, 2500, 1.5, 0.12);
  return { color: c, bump: b.c, tile: 1.0, rough: 0.55, metal: 0, bumpScale: 3 };
}

function velvet(base: string, seed: number): Painted {
  const S = 512;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  const folds = 6;
  const gr = g.createLinearGradient(0, 0, S, 0);
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const f = 0.5 + 0.5 * Math.sin(t * folds * 6.283 + 0.7) + 0.25 * Math.sin(t * folds * 12.566 + 1.3);
    gr.addColorStop(t, sh(base, -0.16 + f * 0.22, 1 + f * 0.05));
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 400; k++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '255,235,225' : '30,0,10'},${0.02 + rnd() * 0.05})`;
    g.fillRect(rnd() * S, 0, 1 + rnd() * 2, S);
  }
  return { color: c, tile: 1.0, rough: 0.9, metal: 0 };
}

function grating(base: string, under: string, seed: number): Painted {
  const S = 512;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  g.fillStyle = under;
  g.fillRect(0, 0, S, S);
  const n = 8;
  const w = S / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = sh(base, (rnd() - 0.5) * 0.05);
    g.fillRect(i * w + 2, 0, w * 0.22, S);
    g.fillRect(0, i * w + 2, S, w * 0.22);
    g.fillStyle = sh(base, 0.18, 1, 0, 0.8);
    g.fillRect(i * w + 2, 0, 2, S);
    g.fillRect(0, i * w + 2, S, 2);
  }
  speckle(g, S, rnd, base, 600, 2, 0.4);
  return { color: c, tile: 1.0, rough: 0.6, metal: 0.4 };
}

function chart(seed: number, ocean = '#9ec9d4', paper = '#efe0b8'): Painted {
  const S = 1024;
  const rnd = prng(seed);
  const { c, g } = mk(S);
  g.fillStyle = paper;
  g.fillRect(0, 0, S, S);
  blotches(g, S, rnd, paper, 40, 0.35);
  // sea: a big water region with depth contours
  g.fillStyle = ocean;
  g.beginPath();
  g.moveTo(40, 40);
  g.lineTo(S - 40, 40);
  g.lineTo(S - 40, S - 40);
  g.lineTo(40, S - 40);
  g.fill();
  // land masses
  const land = (cx: number, cy: number, r: number) => {
    g.beginPath();
    for (let a = 0; a <= 6.4; a += 0.2) {
      const rr = r * (0.7 + rnd() * 0.5);
      const x = cx + Math.cos(a) * rr * 1.3, y = cy + Math.sin(a) * rr;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = sh('#c9b078', (rnd() - 0.5) * 0.06);
    g.fill();
    g.strokeStyle = '#3a2f20';
    g.lineWidth = 3;
    g.stroke();
    // hatch
    g.strokeStyle = 'rgba(80,60,30,0.35)';
    g.lineWidth = 1;
    for (let k = -r * 2; k < r * 2; k += 9) {
      g.beginPath();
      g.moveTo(cx + k, cy - r);
      g.lineTo(cx + k + r * 0.5, cy + r);
      g.stroke();
    }
  };
  land(180, 200, 120);
  land(820, 820, 150);
  land(880, 160, 70);
  // contours
  for (let k = 0; k < 7; k++) {
    g.beginPath();
    for (let a = 0; a <= 6.4; a += 0.25) {
      const rr = 200 + k * 55 + Math.sin(a * 3 + k) * 20;
      const x = 180 + Math.cos(a) * rr * 1.3, y = 200 + Math.sin(a) * rr;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = 'rgba(40,90,110,0.45)';
    g.lineWidth = 2;
    g.stroke();
  }
  // soundings (tiny numerals as dashes)
  for (let k = 0; k < 160; k++) {
    g.fillStyle = 'rgba(30,70,90,0.7)';
    g.fillRect(60 + rnd() * (S - 120), 60 + rnd() * (S - 120), 7 + rnd() * 6, 3);
  }
  // rhumb lines from compass roses
  const rose = (cx: number, cy: number, r: number) => {
    g.strokeStyle = 'rgba(150,40,40,0.5)';
    g.lineWidth = 1;
    for (let a = 0; a < 16; a++) {
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos((a / 16) * 6.283) * S, cy + Math.sin((a / 16) * 6.283) * S);
      g.stroke();
    }
    g.fillStyle = '#efe0b8';
    g.beginPath();
    g.arc(cx, cy, r, 0, 6.283);
    g.fill();
    g.strokeStyle = '#3a2f20';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#b33a2a';
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * 6.283;
      g.beginPath();
      g.moveTo(cx + Math.cos(ang) * r * 0.95, cy + Math.sin(ang) * r * 0.95);
      g.lineTo(cx + Math.cos(ang + 0.2) * r * 0.2, cy + Math.sin(ang + 0.2) * r * 0.2);
      g.lineTo(cx + Math.cos(ang - 0.2) * r * 0.2, cy + Math.sin(ang - 0.2) * r * 0.2);
      g.fill();
    }
  };
  rose(560, 420, 80);
  rose(300, 760, 56);
  // graticule + frame
  g.strokeStyle = '#2f2a22';
  g.lineWidth = 2;
  for (let k = 40; k <= S - 40; k += 62) {
    g.beginPath();
    g.moveTo(k, 40);
    g.lineTo(k, S - 40);
    g.moveTo(40, k);
    g.lineTo(S - 40, k);
    g.globalAlpha = 0.28;
    g.stroke();
    g.globalAlpha = 1;
  }
  g.lineWidth = 6;
  g.strokeRect(40, 40, S - 80, S - 80);
  g.lineWidth = 2;
  g.strokeRect(30, 30, S - 60, S - 60);
  // a pencilled route and an X
  g.strokeStyle = '#8c1d18';
  g.lineWidth = 5;
  g.setLineDash([16, 12]);
  g.beginPath();
  g.moveTo(270, 640);
  g.bezierCurveTo(400, 560, 540, 640, 720, 470);
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.moveTo(700, 450);
  g.lineTo(745, 495);
  g.moveTo(745, 450);
  g.lineTo(700, 495);
  g.stroke();
  return { color: c, tile: 1.0, rough: 0.9, metal: 0, clamp: true };
}

// ------------------------------------------------------------------ the library
const PRESET: Record<string, (tint: string | undefined, seed: number) => Painted> = {
  teak: (t, s) => planks(t ?? '#b97a3e', s, 8, 2.0),
  darkWood: (t, s) => planks(t ?? '#5a2f1a', s + 1, 8, 2.0),
  pine: (t, s) => planks(t ?? '#d9a86a', s + 2, 10, 2.0),
  mahogany: (t, s) => planks(t ?? '#7a3320', s + 3, 6, 2.4),
  brick: (t, s) => bricks([t ?? '#b5533a', sh(t ?? '#b5533a', 0.05, 1, 6), sh(t ?? '#b5533a', -0.06, 1, -5), '#c46a45'], '#d8c9ae', s, 6, 16, 1.6),
  cinder: (t, s) => bricks([t ?? '#a8dc7c', sh(t ?? '#a8dc7c', -0.02, 1.05, 3), sh(t ?? '#a8dc7c', 0.02, 0.95, -3)], sh(t ?? '#a8dc7c', -0.2, 1.1), s, 4, 12, 2.4, { jitter: 0.03, hl: 1.4 }),
  stone: (t, s) => bricks([t ?? '#9a9aa3', sh(t ?? '#9a9aa3', 0.05, 0.9, 6), sh(t ?? '#9a9aa3', -0.07, 1, -6), sh(t ?? '#9a9aa3', 0.0, 1.1, 14)], sh(t ?? '#9a9aa3', -0.22, 1), s, 3, 8, 3.0, { jitter: 0.07 }),
  plaster: (t, s) => plaster(t ?? '#efe3c8', s, 3.0, { cracks: 2 }),
  paint: (t, s) => plaster(t ?? '#dfe6ee', s, 3.0, { stains: 2 }),
  tile: (t, s) => tiles(t ?? '#f1f1ec', sh(t ?? '#f1f1ec', -0.06, 1, 0), s, 8, 2.4, '#8a8f98'),
  checker: (t, s) => tiles(t ?? '#efe6d2', '#2c2f3a', s, 8, 2.8, '#555'),
  carpet: (t, s) => carpet(t ?? '#1f4fd8', s, 1.5),
  rug: (t, s) => rug(t ?? '#7a1f26', '#d9a441', '#1d2b4a', s),
  metal: (t, s) => metalPlate(t ?? '#76808a', s, 2.0),
  steel: (t, s) => metalPlate(t ?? '#3d4650', s + 5, 2.0, { rust: 0.25, paintChips: true }),
  hull: (t, s) => metalPlate(t ?? '#2f3338', s + 9, 2.4, { rust: 0.4, paintChips: true, grid: 3 }),
  boiler: (t, s) => metalPlate(t ?? '#3a5a6a', s + 11, 1.8, { rust: 0.15, grid: 4 }),
  brass: (t, s) => brass(t ?? '#d8a22e', s),
  gold: (t, s) => brass(t ?? '#f0bd32', s + 1),
  ceilingTile: (_t, s) => ceilingTile(s),
  damask: (t, s) => damask(t ?? '#7c1c28', '#d6a84a', s, 4, 2.0),
  wallpaper: (t, s) => damask(t ?? '#1f4d3a', '#c9a24b', s + 2, 6, 2.4),
  leather: (t, s) => tufted(t ?? '#7b2d1c', s, 4),
  velvet: (t, s) => velvet(t ?? '#a01828', s),
  grating: (t, s) => grating(t ?? '#8b949c', '#0d0b0a', s),
  chart: (t, s) => chart(s),
};

export const MATERIAL_NAMES = Object.keys(PRESET);

/** The fallback library. `seed` shifts every texture. Materials and textures are cached per (name, tint, seed). */
export function makeMaterialLib(seed = 7): MaterialLib {
  const cache = new Map<string, MatSpec>();
  return {
    get(name, opts = {}) {
      const key = `${name}|${opts.tint ?? ''}|${opts.seed ?? seed}`;
      const hit = cache.get(key);
      if (hit) return hit;
      const fn = PRESET[name];
      if (!fn) throw new Error(`interiors_tex: no material "${name}" (have ${MATERIAL_NAMES.join(', ')})`);
      const p = fn(opts.tint, (opts.seed ?? seed) + strHash(name) % 1000);
      const map = toTex(p.color);
      if (p.clamp) map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
      const m = new THREE.MeshStandardMaterial({ map, roughness: p.rough, metalness: p.metal });
      if (p.bump) {
        m.bumpMap = toTex(p.bump, false);
        m.bumpScale = p.bumpScale ?? 1;
        if (p.clamp) m.bumpMap.wrapS = m.bumpMap.wrapT = THREE.ClampToEdgeWrapping;
      }
      const spec = { material: m, tile: p.tile };
      cache.set(key, spec);
      return spec;
    },
  };
}

/** A plain painted (untextured) material at a given colour: for doors, trim, enamel. */
export function paintMat(color: string, o: { rough?: number; metal?: number; emissive?: string; ei?: number } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0 });
  if (o.emissive) {
    m.emissive = new THREE.Color(o.emissive);
    m.emissiveIntensity = o.ei ?? 1;
  }
  return m;
}

// ------------------------------------------------------------------ the real library (materials.ts, agent "materials") behind the same interface
import { materials as RM } from './materials';
import type { MatOpts as RMOpts } from './materials';
/** Hybrid library: every name the materials kit covers comes from it (PBR + normal/ORM maps + painterly ramp, UVs in metres so tile = 1);
 *  the few it does not have (damask, wallpaper, velvet, grating) come from the local painters above. `tint` is used as the texture's base colour. */
export function makeRealLib(seed = 7, size: 512 | 1024 | 2048 = 1024): MaterialLib {
  const fb = makeMaterialLib(seed);
  const cache = new Map<string, MatSpec>();
  const real: Record<string, (b: string | undefined, o: RMOpts) => THREE.MeshStandardMaterial> = {
    teak: (b, o) => RM.teak({ ...o, base: b }),
    darkWood: (b, o) => RM.wood({ ...o, base: b ?? '#5a2f1a' }),
    pine: (b, o) => RM.wood({ ...o, base: b ?? '#d9a86a' }),
    mahogany: (b, o) => RM.polishedWood({ ...o, base: b ?? '#7a3320' }),
    brick: (b, o) => RM.brick({ ...o, base: b }),
    cinder: (b, o) => RM.cinder({ ...o, base: b }),
    stone: (b, o) => RM.stone({ ...o, base: b }),
    plaster: (b, o) => RM.plaster({ ...o, base: b }),
    plasterClean: (b, o) => RM.plaster({ ...o, base: b, wear: 0 }),
    paint: (b, o) => RM.plaster({ ...o, base: b, wear: 0.05 }),
    tile: (b, o) => RM.tile({ ...o, base: b }),
    checker: (b, o) => RM.checker({ ...o, base: b }),
    carpet: (b, o) => RM.carpet({ ...o, base: b }),
    rug: (b, o) => RM.rug({ ...o, base: b }),
    metal: (b, o) => RM.metal({ ...o, base: b }),
    steel: (b, o) => RM.metal({ ...o, base: b, wear: 0.5 }),
    hull: (b, o) => RM.hull({ ...o, base: b }),
    boiler: (b, o) => RM.metal({ ...o, base: b, variant: 'painted' }),
    brass: (b, o) => RM.brass({ ...o, base: b }),
    gold: (b, o) => RM.gold({ ...o, base: b }),
    ceilingTile: (_b, o) => RM.ceiling(o),
    leather: (b, o) => RM.leather({ ...o, base: b }),
    chart: (_b, o) => RM.chart(o),
  };
  return {
    get(name, opts = {}) {
      const key = `${name}|${opts.tint ?? ''}|${opts.seed ?? seed}`;
      const hit = cache.get(key);
      if (hit) return hit;
      const f = real[name];
      let spec: MatSpec;
      if (!f) spec = fb.get(name, opts);
      else {
        const m = f(opts.tint, { seed: (opts.seed ?? seed) + (strHash(name) % 97), size });
        if (name === 'rug' || name === 'chart') m.map && (m.map.wrapS = m.map.wrapT = THREE.ClampToEdgeWrapping);
        spec = { material: m, tile: 1 };
      }
      cache.set(key, spec);
      return spec;
    },
  };
}
