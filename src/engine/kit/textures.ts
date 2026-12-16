// Painterly procedural texture library (round 8, "materials").
//
// Every surface is DRAWN IN CODE from a seed, at 512 / 1024 / 2048 px, as a tileable set of maps:
//   map (colour, sRGB) + normalMap + orm (R = ambient occlusion from cavities, G = roughness, B = metalness, glTF packing)
//   + optional anisotropyMap, emissiveMap (ice glow), bumpMap (the height).
// Everything is a pure function of (kind, opts): no Math.random, no state, so every Remotion worker paints identical pixels.
//
// The look is the reference's: hand-painted colour with soft mottling and brush strokes, crisp structure (joints, seams,
// rivets), and detail that survives at the distances the references show (broad variation per brick/plank/plate, not
// fine noise). All sizes below are in "design units": a 1024 px tile, whatever the real resolution.
//
//   const t = makeTexture('brick', { seed: 3, size: 1024 });      // TexSet (three CanvasTextures)
//   t.meters                                                       // world size of one tile, for UVs in metres
//   canvasesOf('brick', opts)                                      // the raw canvases only (no three objects): previews
//
// Pure canvas: needs `document` (Remotion's Chromium). Painting a 1024 tile takes 60-250 ms, a 2048 one 4x that; results
// are cached per (kind, options) so a texture is painted once per film.
import * as THREE from 'three';
import { rng } from '../util';

// ---------------------------------------------------------------------------------------------------------------- types
export type TexKind =
  | 'stone' | 'brick' | 'cinder' | 'planks' | 'deck' | 'polishedWood' | 'teak' | 'plaster' | 'rug' | 'carpet'
  | 'fabric' | 'leather' | 'tile' | 'checker' | 'ceiling' | 'concrete' | 'metalPlate' | 'brass' | 'gold' | 'rust' | 'hull'
  | 'ice' | 'water' | 'marble' | 'paper' | 'chart' | 'glass' | 'snow';

export interface TexOpts {
  seed?: number;
  /** px of one tile edge: 512, 1024 (default) or 2048 */
  size?: 512 | 1024 | 2048;
  /** the main colour (CSS hex); every kind has a default */
  base?: string;
  /** a second colour (mortar, grain, border...): meaning per kind, see TEXTURES[kind].doc */
  accent?: string;
  /** kind-specific switches, see TEXTURES[kind].doc */
  variant?: string;
  /** how strong the relief is in the normal map (1 = default) */
  relief?: number;
  /** how much worn/dirty it is, 0..1 (default per kind) */
  wear?: number;
}

export interface Canvases {
  color: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  /** R ao, G roughness, B metalness */
  orm: HTMLCanvasElement;
  height: HTMLCanvasElement;
  aniso?: HTMLCanvasElement;
  glow?: HTMLCanvasElement;
  /** world size of one tile in metres (x, y) */
  meters: [number, number];
  /** false for single-piece art (rug, chart): clamp, do not repeat */
  tiles: boolean;
  /** true when the colour map's alpha channel carries transparency (glass) */
  alpha: boolean;
  metal: boolean;
}

export interface TexSet {
  kind: TexKind;
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  /** one texture used for aoMap (R), roughnessMap (G) and metalnessMap (B) */
  orm: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  anisotropyMap?: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
  meters: [number, number];
  tiles: boolean;
  alpha: boolean;
  metal: boolean;
  canvases: Canvases;
}

// ---------------------------------------------------------------------------------------------------------------- colour
type RGB = [number, number, number];
type R = () => number;
export const hex = (h: string): RGB => {
  let s = h.replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const css = (c: RGB, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mulc = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function rgb2hsl([r, g, b]: RGB): RGB {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hsl2rgb([h, s, l]: RGB): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const f = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
}
/** a colour nudged in value, hue and saturation: the per-brick/per-plank variation. */
export function vary(c: RGB, r: R, v = 0.12, hue = 0.02, sat = 0.12): RGB {
  const [h, s, l] = rgb2hsl(c);
  return hsl2rgb([(h + (r() - 0.5) * 2 * hue + 1) % 1, clamp(s * (1 + (r() - 0.5) * 2 * sat)), clamp(l * (1 + (r() - 0.5) * 2 * v))]);
}
const shift = (c: RGB, dl: number, ds = 0): RGB => {
  const [h, s, l] = rgb2hsl(c);
  return hsl2rgb([h, clamp(s + ds), clamp(l + dl)]);
};

// ---------------------------------------------------------------------------------------------------------------- noise
/** Periodic fractal value noise in 0..1 over a W x H grid, repeating every `cx` x `cy` cells at the first octave. */
export function fbm(W: number, H: number, cx: number, cy: number, seed: number, oct = 4, gain = 0.5): Float32Array {
  const out = new Float32Array(W * H);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const nx = cx << o, ny = cy << o;
    const rr = rng(seed * 7919 + o * 104729 + 17);
    const lat = new Float32Array(nx * ny);
    for (let i = 0; i < lat.length; i++) lat[i] = rr();
    const xi = new Int32Array(W), xj = new Int32Array(W), xf = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const g = (x / W) * nx;
      const i = Math.floor(g);
      const f = g - i;
      xi[x] = i % nx; xj[x] = (i + 1) % nx; xf[x] = f * f * f * (f * (f * 6 - 15) + 10);
    }
    for (let y = 0; y < H; y++) {
      const g = (y / H) * ny;
      const j = Math.floor(g);
      let f = g - j;
      f = f * f * f * (f * (f * 6 - 15) + 10);
      const r0 = (j % ny) * nx, r1 = ((j + 1) % ny) * nx;
      for (let x = 0; x < W; x++) {
        const a = lat[r0 + xi[x]], b = lat[r0 + xj[x]], c = lat[r1 + xi[x]], d = lat[r1 + xj[x]];
        const t = xf[x];
        const top = a + (b - a) * t, bot = c + (d - c) * t;
        out[y * W + x] += (top + (bot - top) * f) * amp;
      }
    }
    tot += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

/** Periodic cellular noise: distance to the nearest (f1) and second nearest (f2) jittered point, in cells, and a random id per cell. */
export function worley(W: number, H: number, cells: number, seed: number, jitter = 1) {
  const r = rng(seed * 6007 + 3);
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), pid = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) { px[i] = 0.5 + (r() - 0.5) * jitter; py[i] = 0.5 + (r() - 0.5) * jitter; pid[i] = r(); }
  const f1 = new Float32Array(W * H), f2 = new Float32Array(W * H), id = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const gy = (y / H) * cells, cyi = Math.floor(gy), fy = gy - cyi;
    for (let x = 0; x < W; x++) {
      const gx = (x / W) * cells, cxi = Math.floor(gx), fx = gx - cxi;
      let a = 9, b = 9, ai = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const k = (((cyi + dy) % cells + cells) % cells) * cells + (((cxi + dx) % cells + cells) % cells);
          const ox = dx + px[k] - fx, oy = dy + py[k] - fy;
          const d = ox * ox + oy * oy;
          if (d < a) { b = a; a = d; ai = k; } else if (d < b) b = d;
        }
      const i = y * W + x;
      f1[i] = Math.sqrt(a); f2[i] = Math.sqrt(b); id[i] = pid[ai];
    }
  }
  return { f1, f2, id };
}

/** separable box blur with wrap-around (tileable), in place, radius in px */
export function blur(a: Float32Array, W: number, H: number, rad: number, passes = 2) {
  if (rad < 1) return a;
  const tmp = new Float32Array(a.length);
  const n = rad * 2 + 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < H; y++) {
      const o = y * W;
      let s = 0;
      for (let k = -rad; k <= rad; k++) s += a[o + ((k + W) % W)];
      for (let x = 0; x < W; x++) {
        tmp[o + x] = s / n;
        s += a[o + ((x + rad + 1) % W)] - a[o + ((x - rad + W * 4) % W)];
      }
    }
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -rad; k <= rad; k++) s += tmp[((k + H) % H) * W + x];
      for (let y = 0; y < H; y++) {
        a[y * W + x] = s / n;
        s += tmp[((y + rad + 1) % H) * W + x] - tmp[((y - rad + H * 4) % H) * W + x];
      }
    }
  }
  return a;
}

// ---------------------------------------------------------------------------------------------------------------- layers
type Fill = string | CanvasGradient | CanvasPattern | ((c: CanvasRenderingContext2D) => string | CanvasGradient | CanvasPattern);
export interface Pix {
  /** RGBA, 8 bit */
  c: Uint8ClampedArray;
  /** height 0..1 */
  h: Float32Array;
  /** roughness 0..1 */
  q: Float32Array;
  /** metalness 0..1 */
  m: Float32Array;
  /** extra cavity darkening (0..1, 1 = none) multiplied into the ao channel */
  ao: Float32Array;
  W: number;
  H: number;
}

/** A paint surface: three canvases (colour, height, roughness) drawn together in design units (1024 wide). */
export class Lay {
  readonly W: number;
  readonly H: number;
  /** pixels per design unit */
  readonly S: number;
  /** design size */
  readonly DW = 1024;
  readonly DH: number;
  readonly r: R;
  readonly cv: Record<'col' | 'hgt' | 'rgh', HTMLCanvasElement>;
  readonly cx: Record<'col' | 'hgt' | 'rgh', CanvasRenderingContext2D>;
  constructor(W: number, H: number, readonly seed: number, bg: { col: string; hgt?: number; rgh?: number }) {
    this.W = W;
    this.H = H;
    this.S = W / 1024;
    this.DH = H / this.S;
    this.r = rng(seed * 31 + 5);
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return c;
    };
    this.cv = { col: mk(), hgt: mk(), rgh: mk() };
    this.cx = { col: this.cv.col.getContext('2d', { willReadFrequently: true })!, hgt: this.cv.hgt.getContext('2d', { willReadFrequently: true })!, rgh: this.cv.rgh.getContext('2d', { willReadFrequently: true })! };
    const grey = (v: number) => `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})`;
    for (const k of ['col', 'hgt', 'rgh'] as const) {
      const c = this.cx[k];
      c.fillStyle = k === 'col' ? bg.col : k === 'hgt' ? grey(bg.hgt ?? 0.5) : grey(bg.rgh ?? 0.8);
      c.fillRect(0, 0, W, H);
      c.scale(this.S, this.S);
    }
  }
  private fill(c: CanvasRenderingContext2D, f: Fill) {
    return typeof f === 'function' ? f(c) : f;
  }
  /** Draw one shape on the three canvases. `path` builds the path (design units). col/hgt/rgh: a fill, or a 0..1 number for the
   *  grey ones. wrap: the shape's radius if it can cross a tile edge (it is then drawn again on the far side). */
  shape(path: (c: CanvasRenderingContext2D) => void, f: { col?: Fill; hgt?: number | Fill; rgh?: number | Fill; alpha?: number; stroke?: number; wrap?: number; x?: number; y?: number; comp?: GlobalCompositeOperation }) {
    const offs: [number, number][] = [[0, 0]];
    if (f.wrap && f.x !== undefined && f.y !== undefined) {
      for (const dx of [-this.DW, 0, this.DW])
        for (const dy of [-this.DH, 0, this.DH]) {
          if (dx === 0 && dy === 0) continue;
          const x = f.x + dx, y = f.y + dy;
          if (x + f.wrap > 0 && x - f.wrap < this.DW && y + f.wrap > 0 && y - f.wrap < this.DH) offs.push([dx, dy]);
        }
    }
    const grey = (v: number) => `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})`;
    for (const k of ['col', 'hgt', 'rgh'] as const) {
      const spec = k === 'col' ? f.col : k === 'hgt' ? f.hgt : f.rgh;
      if (spec === undefined) continue;
      const c = this.cx[k];
      for (const [dx, dy] of offs) {
        c.save();
        c.translate(dx, dy);
        c.globalAlpha = f.alpha ?? 1;
        if (f.comp) c.globalCompositeOperation = f.comp;
        const style = typeof spec === 'number' ? grey(spec) : this.fill(c, spec);
        c.beginPath();
        path(c);
        if (f.stroke) {
          c.strokeStyle = style;
          c.lineWidth = f.stroke;
          c.lineJoin = 'round';
          c.lineCap = 'round';
          c.stroke();
        } else {
          c.fillStyle = style;
          c.fill();
        }
        c.restore();
      }
    }
  }
  rect(x: number, y: number, w: number, h: number, f: Parameters<Lay['shape']>[1], rad = 0) {
    this.shape((c) => (rad > 0 ? c.roundRect(x, y, w, h, rad) : c.rect(x, y, w, h)), { wrap: Math.max(w, h), x: x + w / 2, y: y + h / 2, ...f });
  }
  ellipse(x: number, y: number, rx: number, ry: number, f: Parameters<Lay['shape']>[1], rot = 0) {
    this.shape((c) => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2), { wrap: Math.max(rx, ry), x, y, ...f });
  }
  line(pts: [number, number][], f: Parameters<Lay['shape']>[1] & { stroke: number }) {
    this.shape((c) => { c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); }, { wrap: 40, x: pts[0][0], y: pts[0][1], ...f });
  }
  /** read all three canvases into float arrays for per-pixel work */
  pixels(): Pix {
    const { W, H } = this;
    const c = this.cx.col.getImageData(0, 0, W, H).data;
    const hd = this.cx.hgt.getImageData(0, 0, W, H).data;
    const rd = this.cx.rgh.getImageData(0, 0, W, H).data;
    const n = W * H;
    const h = new Float32Array(n), q = new Float32Array(n), m = new Float32Array(n), ao = new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) { h[i] = hd[i * 4] / 255; q[i] = rd[i * 4] / 255; }
    return { c: new Uint8ClampedArray(c), h, q, m, ao, W, H };
  }
}

/** a thick, wobbling brush stroke: the hand-painted streaks inside a shape */
export function strokes(L: Lay, x: number, y: number, w: number, h: number, r: R, n: number, tones: RGB[], alpha: number, len = 0.5, th = 6, ang = -0.3) {
  for (let i = 0; i < n; i++) {
    const px = x + r() * w, py = y + r() * h;
    const l = (0.3 + r()) * Math.min(w, 200) * len;
    const a = ang + (r() - 0.5) * 0.5;
    const t = tones[Math.floor(r() * tones.length)];
    L.shape((c) => { c.moveTo(px, py); c.quadraticCurveTo(px + Math.cos(a) * l * 0.5, py + Math.sin(a) * l * 0.5 + (r() - 0.5) * 6, px + Math.cos(a) * l, py + Math.sin(a) * l); }, { col: css(t, alpha * (0.4 + r() * 0.6)), stroke: th * (0.5 + r()), wrap: 80, x: px, y: py });
  }
}

// ---------------------------------------------------------------------------------------------------------------- finishing
interface Finish { relief: number; aoStrength: number; heightBlur: number; aniso?: Uint8ClampedArray; glow?: Uint8ClampedArray; keepAlpha?: boolean; tiles?: boolean; metal?: boolean }

/** Build the output canvases from the pixel arrays: colour, normal (Sobel on the blurred height, wrapping), ORM, height. */
function build(P: Pix, f: Finish, meters: [number, number]): Canvases {
  const { W, H } = P;
  const n = W * H;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const color = mk(), normal = mk(), orm = mk(), height = mk();
  // height blur (bevels) then cavity AO = blurred - local, normal from the height
  const h = f.heightBlur > 0 ? blur(P.h.slice(), W, H, f.heightBlur, 2) : P.h;
  const wide = blur(P.h.slice(), W, H, Math.max(3, Math.round(W / 96)), 2);
  const nd = new Uint8ClampedArray(n * 4), od = new Uint8ClampedArray(n * 4), hd = new Uint8ClampedArray(n * 4);
  const k = f.relief * (W / 1024) * 6;
  for (let y = 0; y < H; y++) {
    const y0 = ((y - 1 + H) % H) * W, y1 = ((y + 1) % H) * W, yy = y * W;
    for (let x = 0; x < W; x++) {
      const xl = (x - 1 + W) % W, xr = (x + 1) % W;
      const dx = (h[yy + xr] - h[yy + xl]) * k;
      const dy = (h[y1 + x] - h[y0 + x]) * k;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (yy + x) * 4;
      nd[i] = (-dx * il * 0.5 + 0.5) * 255;
      nd[i + 1] = (dy * il * 0.5 + 0.5) * 255; // image y runs down, v runs up
      nd[i + 2] = (il * 0.5 + 0.5) * 255;
      nd[i + 3] = 255;
      const cav = clamp(0.5 + (h[yy + x] - wide[yy + x]) * 5.0) ; // <0.5 in grooves
      const ao = clamp(1 - f.aoStrength * (1 - cav) * 1.4 + f.aoStrength * 0.3) * P.ao[yy + x];
      od[i] = clamp(ao) * 255;
      od[i + 1] = clamp(P.q[yy + x]) * 255;
      od[i + 2] = clamp(P.m[yy + x]) * 255;
      od[i + 3] = 255;
      const hv = clamp(P.h[yy + x]) * 255;
      hd[i] = hd[i + 1] = hd[i + 2] = hv;
      hd[i + 3] = 255;
    }
  }
  if (!f.keepAlpha) for (let i = 3; i < P.c.length; i += 4) P.c[i] = 255;
  color.getContext('2d')!.putImageData(new ImageData(P.c, W, H), 0, 0);
  normal.getContext('2d')!.putImageData(new ImageData(nd, W, H), 0, 0);
  orm.getContext('2d')!.putImageData(new ImageData(od, W, H), 0, 0);
  height.getContext('2d')!.putImageData(new ImageData(hd, W, H), 0, 0);
  const out: Canvases = { color, normal, orm, height, meters, tiles: f.tiles ?? true, alpha: !!f.keepAlpha, metal: !!f.metal };
  if (f.aniso) { out.aniso = mk(); out.aniso.getContext('2d')!.putImageData(new ImageData(f.aniso, W, H), 0, 0); }
  if (f.glow) { out.glow = mk(); out.glow.getContext('2d')!.putImageData(new ImageData(f.glow, W, H), 0, 0); }
  return out;
}

// helpers used by many painters ------------------------------------------------------------------------------------------
/** per-pixel tone: multiply colour by 1 + k*(n-0.5)*2 where n is a noise field */
function tone(P: Pix, nz: Float32Array, k: number, warmShift = 0) {
  const c = P.c;
  for (let i = 0, j = 0; i < nz.length; i++, j += 4) {
    const m = 1 + (nz[i] - 0.5) * 2 * k;
    c[j] = clamp(c[j] * m + warmShift * (nz[i] - 0.5) * 40, 0, 255);
    c[j + 1] = clamp(c[j + 1] * m, 0, 255);
    c[j + 2] = clamp(c[j + 2] * m - warmShift * (nz[i] - 0.5) * 40, 0, 255);
  }
}
/** blend a colour into the picture with a per-pixel amount */
function paintOver(P: Pix, col: RGB, amt: (i: number) => number) {
  const c = P.c;
  for (let i = 0, j = 0; i < P.W * P.H; i++, j += 4) {
    const a = amt(i);
    if (a <= 0) continue;
    c[j] += (col[0] - c[j]) * a; c[j + 1] += (col[1] - c[j + 1]) * a; c[j + 2] += (col[2] - c[j + 2]) * a;
  }
}
const lum = (c: Uint8ClampedArray, j: number) => (c[j] * 0.3 + c[j + 1] * 0.59 + c[j + 2] * 0.11) / 255;
/** fine sparkle/speckle noise (hash per pixel), -0.5..0.5 */
function hash2(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function grain(P: Pix, seed: number, amt: number, size = 1) {
  const { W, H, c } = P;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = (hash2((x / size) | 0, (y / size) | 0, seed) - 0.5) * 2 * amt;
      const j = (y * W + x) * 4;
      c[j] = clamp(c[j] * (1 + v), 0, 255); c[j + 1] = clamp(c[j + 1] * (1 + v), 0, 255); c[j + 2] = clamp(c[j + 2] * (1 + v), 0, 255);
    }
}

// registry filled by the painters below
export interface Painter {
  /** painter: draws and returns finished canvases */
  paint: (o: Required<Pick<TexOpts, 'seed' | 'size'>> & TexOpts) => Canvases;
  /** world size of one tile, metres (x, y) */
  meters: [number, number];
  base: string;
  /** what base/accent/variant/wear mean for this kind */
  doc: string;
}
export const TEXTURES = {} as Record<TexKind, Painter>;

function reg(kind: TexKind, meters: [number, number], base: string, doc: string, paint: Painter['paint']) {
  TEXTURES[kind] = { paint, meters, base, doc };
}
type PO = Required<Pick<TexOpts, 'seed' | 'size'>> & TexOpts;
const col01 = (c: Uint8ClampedArray, j: number, v: RGB, a = 1) => { c[j] = v[0]; c[j + 1] = v[1]; c[j + 2] = v[2]; c[j + 3] = a * 255; };
/** split 1024 into n random widths between lo and hi (relative weights), summing to exactly 1024 */
function split(r: R, n: number, lo = 0.7, hi = 1.3, total = 1024) {
  const w = Array.from({ length: n }, () => lo + r() * (hi - lo));
  const s = w.reduce((a, b) => a + b, 0);
  return w.map((x) => (x / s) * total);
}
/** random-walk crack polyline */
function crack(r: R, x: number, y: number, ang: number, len: number, step = 12): [number, number][] {
  const pts: [number, number][] = [[x, y]];
  let a = ang;
  for (let l = 0; l < len; l += step) {
    a += (r() - 0.5) * 0.9;
    x += Math.cos(a) * step; y += Math.sin(a) * step;
    pts.push([x, y]);
  }
  return pts;
}

// ================================================================================================================ STONE
reg('stone', [3, 3], '#85827f', 'base = block colour, accent = mortar, wear = chips/moss 0..1. Castle blocks (reference "jar"): grey-blue, varied per block, dark mortar, lit edge.', (o) => {
  const base = hex(o.base ?? '#85827f'), mort = hex(o.accent ?? '#2b2830');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(mort), hgt: 0.18, rgh: 0.95 });
  const r = L.r, rows = 12, rh = 1024 / rows, gap = 3.2, wear = o.wear ?? 0.4;
  for (let j = 0; j < rows; j++) {
    const n = 4 + (r() < 0.5 ? 1 : 0) + (j % 3 === 0 ? 0 : 0);
    const ws = split(r, n, 0.65, 1.4);
    let x = r() * 200 * (j % 2);
    for (let i = 0; i < n; i++) {
      const w = ws[i], y = j * rh;
      const c0 = vary(mixc(base, r() < 0.5 ? [150, 128, 112] : [112, 118, 140], 0.2), r, 0.17, 0.012, 0.12);
      const lit = shift(c0, 0.035), dark = shift(c0, -0.06);
      const bx = x + gap, by = y + gap, bw = w - gap * 2, bh = rh - gap * 2;
      L.shape((c) => c.roundRect(bx, by, bw, bh, 7), {
        col: (c) => { const g = c.createLinearGradient(bx, by, bx + bw * 0.6, by + bh); g.addColorStop(0, css(lit)); g.addColorStop(0.55, css(c0)); g.addColorStop(1, css(dark)); return g; },
        hgt: 0.5 + r() * 0.12, rgh: 0.8 + r() * 0.12, wrap: 260, x: bx + bw / 2, y: by + bh / 2,
      });
      // painted strokes inside the block
      strokes(L, bx + 6, by + 6, bw - 12, bh - 12, r, 3 + Math.floor(r() * 4), [shift(c0, 0.1), shift(c0, -0.09), mixc(c0, [120, 130, 170], 0.4)], 0.16, 0.5, 5);
      // lit top edge, shadowed bottom edge: the inked-set bevel
      L.line([[bx + 6, by + 1.5], [bx + bw - 6, by + 1.5]], { col: css(shift(c0, 0.17), 0.55), stroke: 2.4, wrap: 260, x: bx, y: by });
      L.line([[bx + 6, by + bh - 1.5], [bx + bw - 6, by + bh - 1.5]], { col: css(shift(c0, -0.16), 0.55), stroke: 2.4, wrap: 260, x: bx, y: by + bh });
      // chips at the corners
      if (r() < 0.45 + wear * 0.3) {
        const cx = bx + (r() < 0.5 ? 0 : bw), cy = by + (r() < 0.5 ? 0 : bh), s = 6 + r() * 14;
        L.shape((c) => { c.moveTo(cx - s * (cx > bx + 1 ? 1 : -1), cy); c.lineTo(cx, cy); c.lineTo(cx, cy - s * (cy > by + 1 ? 1 : -1)); c.closePath(); }, { col: css(mort, 0.85), hgt: 0.2, rgh: 0.95, wrap: 40, x: cx, y: cy });
      }
      x += w;
    }
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 3, 3, o.seed + 1, 4), 0.11, 0.2);
  tone(P, fbm(W, H, 24, 24, o.seed + 2, 3), 0.05);
  const pits = fbm(W, H, 96, 96, o.seed + 3, 2);
  for (let i = 0; i < pits.length; i++) { P.h[i] += (pits[i] - 0.5) * 0.06; if (pits[i] < 0.12 && P.h[i] > 0.4) { P.c[i * 4] *= 0.9; P.c[i * 4 + 1] *= 0.9; P.c[i * 4 + 2] *= 0.92; } }
  if (wear > 0.5) { const moss = fbm(W, H, 5, 5, o.seed + 9, 4); paintOver(P, [86, 112, 62], (i) => (P.h[i] < 0.3 ? sstep(0.58, 0.8, moss[i]) * (wear - 0.4) * 0.8 : 0)); }
  grain(P, o.seed, 0.035, Math.max(1, N / 1024));
  return build(P, { relief: 1.1, aoStrength: 0.6, heightBlur: Math.round(2.2 * N / 1024) }, [3, 3]);
});

// ================================================================================================================ BRICK
reg('brick', [1.5, 1.04], '#a8523f', 'base = brick colour, accent = mortar, wear 0..1 (burnt bricks, chips). Hand-painted: every brick its own hue and value.', (o) => {
  const base = hex(o.base ?? '#a8523f'), mort = hex(o.accent ?? '#cdbfa6');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(mort), hgt: 0.2, rgh: 0.95 });
  const r = L.r, rows = 16, rh = 1024 / rows, per = 7, bw = 1024 / per, g = 4.2, wear = o.wear ?? 0.4;
  for (let j = 0; j < rows; j++) for (let i = 0; i < per; i++) {
    const x = i * bw + (j % 2 ? bw / 2 : 0), y = j * rh;
    let c0 = vary(base, r, 0.13, 0.025, 0.18);
    if (r() < 0.1 + wear * 0.12) c0 = mixc(c0, [60, 34, 40], 0.4 + r() * 0.2);
    else if (r() < 0.07) c0 = mixc(c0, [214, 150, 90], 0.35);
    const bx = x + g, by = y + g, w = bw - g * 2, h = rh - g * 2;
    L.shape((c) => c.roundRect(bx, by, w, h, 6), {
      col: (c) => { const gr = c.createLinearGradient(bx, by, bx, by + h); gr.addColorStop(0, css(shift(c0, 0.05))); gr.addColorStop(1, css(shift(c0, -0.06))); return gr; },
      hgt: 0.55 + r() * 0.1, rgh: 0.78 + r() * 0.15, wrap: 150, x: bx + w / 2, y: by + h / 2,
    });
    strokes(L, bx + 4, by + 4, w - 8, h - 8, r, 3, [shift(c0, 0.1), shift(c0, -0.1), mixc(c0, [240, 200, 150], 0.3)], 0.2, 0.45, 4);
    L.line([[bx + 4, by + 1.5], [bx + w - 4, by + 1.5]], { col: css(shift(c0, 0.14), 0.5), stroke: 2, wrap: 150, x: bx, y: by });
    if (r() < 0.25 + wear * 0.25) { const cx = bx + (r() < 0.5 ? 0 : w), cy = by + (r() < 0.5 ? 0 : h), s = 5 + r() * 10; L.ellipse(cx, cy, s, s * 0.8, { col: css(mort, 0.8), hgt: 0.25, rgh: 0.95 }); }
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 4, 4, o.seed + 1, 4), 0.09, 0.3);
  tone(P, fbm(W, H, 40, 40, o.seed + 2, 2), 0.06);
  const pits = fbm(W, H, 120, 120, o.seed + 3, 2);
  for (let i = 0; i < pits.length; i++) { P.h[i] += (pits[i] - 0.5) * 0.07; if (pits[i] < 0.18 && P.h[i] > 0.4) { P.c[i * 4] *= 0.8; P.c[i * 4 + 1] *= 0.78; P.c[i * 4 + 2] *= 0.8; } }
  grain(P, o.seed, 0.04, Math.max(1, N / 1024));
  return build(P, { relief: 1.2, aoStrength: 0.6, heightBlur: Math.round(2 * N / 1024) }, [1.5, 1.04]);
});

// ================================================================================================================ CINDER (painted block wall, reference "japan")
reg('cinder', [1.6, 1.6], '#8dc58a', 'base = paint colour, accent = joint colour. Pastel painted cinder block with soft inner shading and thick quiet joints.', (o) => {
  const base = hex(o.base ?? '#8dc58a'), joint = hex(o.accent ?? shiftHex(o.base ?? '#8dc58a', -0.13));
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(joint), hgt: 0.2, rgh: 0.9 });
  const r = L.r, rows = 8, rh = 128, bw = 256, g = 3.2;
  for (let j = 0; j < rows; j++) for (let i = 0; i < 4; i++) {
    const x = i * bw + (j % 2 ? bw / 2 : 0), y = j * rh;
    const c0 = vary(base, r, 0.045, 0.006, 0.05);
    const bx = x + g, by = y + g, w = bw - g * 2, h = rh - g * 2;
    L.shape((c) => c.roundRect(bx, by, w, h, 9), {
      col: (c) => { const gr = c.createLinearGradient(bx, by, bx + w * 0.3, by + h); gr.addColorStop(0, css(shift(c0, 0.03))); gr.addColorStop(0.5, css(c0)); gr.addColorStop(1, css(shift(c0, -0.035))); return gr; },
      hgt: 0.6 + r() * 0.05, rgh: 0.85, wrap: 160, x: bx + w / 2, y: by + h / 2,
    });
    strokes(L, bx + 6, by + 6, w - 12, h - 12, r, 3, [shift(c0, 0.03), shift(c0, -0.03)], 0.14, 0.7, 14, -0.12);
    L.line([[bx + 8, by + 2], [bx + w - 8, by + 2]], { col: css(shift(c0, 0.06), 0.16), stroke: 2.4, wrap: 160, x: bx, y: by });
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 3, 3, o.seed + 1, 4), 0.06, 0.1);
  grain(P, o.seed, 0.02, Math.max(1, N / 1024));
  const pits = fbm(W, H, 80, 80, o.seed + 3, 2);
  for (let i = 0; i < pits.length; i++) P.h[i] += (pits[i] - 0.5) * 0.05;
  return build(P, { relief: 0.9, aoStrength: 0.5, heightBlur: Math.round(3 * N / 1024) }, [1.6, 1.6]);
});
function shiftHex(h: string, dl: number) { const c = shift(hex(h), dl); return '#' + [c[0], c[1], c[2]].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }

// ================================================================================================================ WOOD family
interface WoodCfg {
  planks: number; light: RGB; dark: RGB; gap: number; gapCol: RGB; ring: number; rough: number; roughVar: number; knots: number; vary: number;
  joints: number; plug?: boolean; wearGrey?: number; rotate?: boolean; fine: number; sheen?: number;
}
function paintWood(o: PO, c: WoodCfg, meters: [number, number]): Canvases {
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(c.gapCol), hgt: 0.2, rgh: 0.9 });
  const r = L.r, P = L.pixels(), { W, H } = P;
  const nPl = c.planks, pw = W / nPl;
  // per plank segments
  interface Seg { y0: number; y1: number; col: RGB; ph: number; k: number; kx: number; ky: number; kr: number; shade: number }
  const segs: Seg[][] = [];
  for (let i = 0; i < nPl; i++) {
    const nj = Math.max(1, c.joints + (r() < 0.4 ? 1 : 0));
    const cuts: number[] = [];
    const o0 = r() * H;
    for (let k = 0; k < nj; k++) cuts.push((o0 + (k / nj + (r() - 0.5) * 0.3 / nj) * H + H) % H);
    cuts.sort((a, b) => a - b);
    const list: Seg[] = [];
    for (let k = 0; k < cuts.length; k++) {
      const y0 = cuts[k], y1 = k + 1 < cuts.length ? cuts[k + 1] : cuts[0] + H;
      const cc = vary(mixc(c.dark, c.light, 0.5), r, c.vary, 0.02, 0.15);
      list.push({ y0, y1, col: cc, ph: r() * 100, k: r() < c.knots ? 1 : 0, kx: (0.25 + r() * 0.5) * pw, ky: y0 + (y1 - y0) * (0.2 + r() * 0.6), kr: (0.07 + r() * 0.06) * pw * 2.2, shade: (r() - 0.5) });
    }
    segs.push(list);
  }
  const warp = fbm(W, H, 2, 1, o.seed + 1, 3);
  const warp2 = fbm(W, H, 6, 1, o.seed + 2, 3);
  const aniso = fbm(W, H, Math.max(8, Math.round(nPl * 14)), 2, o.seed + 3, 3);
  const aniso2 = fbm(W, H, nPl * 40, 3, o.seed + 4, 2);
  const pores = fbm(W, H, nPl * 90, 10, o.seed + 5, 1);
  const mott = fbm(W, H, 3, 3, o.seed + 6, 4);
  const sc = W / 1024;
  const gapPx = c.gap * sc;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, j = i * 4;
      const pi = Math.min(nPl - 1, Math.floor(x / pw));
      const lx = x - pi * pw;
      const list = segs[pi];
      let s = list[list.length - 1];
      let yy = y;
      for (const q of list) { if ((y >= q.y0 && y < q.y1) || (y + H >= q.y0 && y + H < q.y1)) { s = q; yy = y >= q.y0 && y < q.y1 ? y : y + H; break; } }
      const ly = yy - s.y0;
      const edge = Math.min(lx, pw - lx, ly, s.y1 - yy);
      if (edge < gapPx) {
        const e = edge / gapPx;
        col01(P.c, j, mulc(c.gapCol, 0.7 + 0.5 * e));
        P.h[i] = 0.1 + 0.2 * e; P.q[i] = 0.95; continue;
      }
      // grain coordinate across the plank: tangential cut = wavy parabola-ish lines
      let u = (lx / pw) * 5.5 + (warp[i] - 0.5) * 2.6 * c.ring + (warp2[i] - 0.5) * 1.1 + s.ph + ly * 0.0016;
      let dk = 0;
      if (s.k) {
        const dx = lx - s.kx, dy = yy - s.ky, d = Math.sqrt(dx * dx * 1.0 + (dy * 0.55) * (dy * 0.55)) / s.kr;
        if (d < 3.2) { u += (1 / (0.35 + d * d)) * 0.9 * (dx >= 0 ? 1 : -1) * 0.4; dk = Math.exp(-d * d * 1.3); u += dk * 2.4 * c.ring; }
      }
      const ring = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
      const ring2 = Math.pow(ring, 2.2);
      const fine = aniso[i] * 0.55 + aniso2[i] * 0.45;
      let g = ring2 * 0.45 * c.ring + (fine - 0.5) * c.fine + 0.5;
      g = clamp(g + s.shade * 0.18 + (mott[i] - 0.5) * 0.35, 0, 1);
      let cc = mixc(c.dark, c.light, g);
      cc = mixc(cc, s.col, 0.35);
      if (dk > 0.02) cc = mixc(cc, mulc(c.dark, 0.5), dk * 0.85);
      if (pores[i] < 0.14) cc = mulc(cc, 0.82);
      // bevel at the plank edges
      const bev = sstep(gapPx, gapPx + 5 * sc, edge);
      cc = mulc(cc, 0.78 + 0.22 * bev + (lx < pw * 0.5 ? 0 : 0));
      col01(P.c, j, cc);
      P.h[i] = 0.5 * bev + 0.12 + (g - 0.5) * 0.06 * c.ring + (pores[i] < 0.14 ? -0.03 : 0) + (dk > 0.05 ? dk * 0.05 : 0);
      P.q[i] = clamp(c.rough + (fine - 0.5) * c.roughVar + (ring2 - 0.5) * 0.1 * c.roughVar);
    }
  }
  if (c.plug) for (let pi = 0; pi < nPl; pi++) for (const s of segs[pi]) for (const yy of [s.y0 + 14 * sc, s.y1 - 14 * sc]) for (const dx of [14 * sc, pw - 14 * sc]) {
    L.ellipse(0, 0, 0, 0, {});
    const cx = pi * pw + dx, cy = ((yy % H) + H) % H;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { if (a * a + b * b > 9) continue; const xx = Math.round(cx + a * sc), y2 = Math.round(cy + b * sc); if (xx < 0 || xx >= W || y2 < 0 || y2 >= H) continue; const k = y2 * W + xx; col01(P.c, k * 4, mulc(c.dark, 0.5)); P.h[k] = 0.25; }
  }
  if (c.wearGrey) { const wg = fbm(W, H, 6, 6, o.seed + 8, 3); paintOver(P, [160, 156, 150], (i) => sstep(0.45, 0.8, wg[i]) * c.wearGrey! * 0.35); }
  grain(P, o.seed, 0.025, Math.max(1, N / 1024));
  return build(P, { relief: 0.9, aoStrength: 0.55, heightBlur: Math.round(1.6 * sc) }, meters);
}
reg('planks', [1.2, 1.2], '#a8703c', 'base = mid wood colour. Warm painted floor/wall planks with grain, knots and visible butt joints.', (o) => {
  const b = hex(o.base ?? '#a8703c');
  return paintWood(o, { planks: o.variant === 'narrow' ? 10 : 6, light: shift(b, 0.13), dark: shift(b, -0.15), gap: 3.2, gapCol: mulc(b, 0.22), ring: 1, rough: 0.62, roughVar: 0.25, knots: 0.35, vary: 0.1, joints: 2, fine: 0.5, wearGrey: o.wear ?? 0.1 }, [1.2, 1.2]);
});
reg('polishedWood', [1.4, 1.4], '#8a4b24', 'base = wood colour. Varnished wide boards/veneer: strong flowing grain, low roughness (glossy).', (o) => {
  const b = hex(o.base ?? '#8a4b24');
  return paintWood(o, { planks: o.variant === 'narrow' ? 6 : 3, light: shift(b, 0.14), dark: shift(b, -0.17), gap: 1.8, gapCol: mulc(b, 0.18), ring: 1.35, rough: 0.28, roughVar: 0.2, knots: 0.15, vary: 0.07, joints: 1, fine: 0.6 }, [1.4, 1.4]);
});
reg('teak', [1.0, 1.0], '#4e2c16', 'base = dark teak. Ship panelling: very dark, oiled, thin planks, light fine grain.', (o) => {
  const b = hex(o.base ?? '#4e2c16');
  return paintWood(o, { planks: 8, light: shift(b, 0.14), dark: shift(b, -0.07), gap: 2.2, gapCol: mulc(b, 0.25), ring: 1.1, rough: 0.4, roughVar: 0.25, knots: 0.1, vary: 0.09, joints: 2, fine: 0.7 }, [1.0, 1.0]);
});
reg('deck', [1.0, 1.0], '#cdb287', 'base = scrubbed deck wood. 10 planks of 10 cm with black caulk seams, staggered butts, plugs.', (o) => {
  const b = hex(o.base ?? '#cdb287');
  return paintWood(o, { planks: 10, light: shift(b, 0.08), dark: shift(b, -0.1), gap: 4.2, gapCol: [34, 28, 26], ring: 0.7, rough: 0.82, roughVar: 0.2, knots: 0.05, vary: 0.05, joints: 2, plug: true, wearGrey: 0.6 * (o.wear ?? 0.5), fine: 0.4 }, [1.0, 1.0]);
});

// ================================================================================================================ PLASTER
reg('plaster', [2, 2], '#e6d2ae', 'base = wall paint. wear 0..1 = cracks, chips, stains (default 0.5). Painted plaster: trowel strokes, damp stains, hairline cracks.', (o) => {
  const base = hex(o.base ?? '#e6d2ae'), wear = o.wear ?? 0.5;
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.88 });
  const r = L.r;
  // broad stains
  for (let i = 0; i < 10 + wear * 14; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 60 + r() * 220;
    const tone = r() < 0.5 ? shift(base, -0.12 - r() * 0.08, -0.03) : mixc(base, [120, 96, 70], 0.4);
    L.shape((c) => c.rect(x - rad, y - rad, rad * 2, rad * 2), {
      col: (c) => { const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, css(tone, 0.12 + wear * 0.16)); g.addColorStop(1, css(tone, 0)); return g; }, wrap: rad * 1.4, x, y,
    });
  }
  // trowel arcs
  for (let i = 0; i < 46; i++) {
    const x = r() * 1024, y = r() * 1024, len = 120 + r() * 260, a = r() * Math.PI, bend = (r() - 0.5) * 120;
    const t = r() < 0.5 ? shift(base, 0.05) : shift(base, -0.05);
    L.shape((c) => { c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * len * 0.5 - Math.sin(a) * bend, y + Math.sin(a) * len * 0.5 + Math.cos(a) * bend, x + Math.cos(a) * len, y + Math.sin(a) * len); }, { col: css(t, 0.16), hgt: r() < 0.5 ? 0.54 : 0.46, stroke: 22 + r() * 40, wrap: len, x, y });
  }
  // cracks with branches
  const nC = wear <= 0 ? 0 : Math.round(2 + wear * 7); // wear 0 = a clean painted wall: no hairline cracks (they read as stray scribbles under the ink pass)
  for (let i = 0; i < nC; i++) {
    const x = r() * 1024, y = r() * 1024;
    const main = crack(r, x, y, r() * 6.28, 100 + r() * 240, 14);
    const all = [main];
    for (let b = 0; b < 3; b++) { const p = main[Math.floor(r() * main.length)]; all.push(crack(r, p[0], p[1], r() * 6.28, 40 + r() * 120, 9)); }
    for (const pl of all) {
      L.line(pl, { col: css(mixc(mulc(base, 0.42), [90, 60, 50], 0.3), 0.75), hgt: 0.1, rgh: 0.95, stroke: 2.4 + r() * 1.8 });
      L.line(pl.map(([px, py]) => [px - 1.8, py - 1.8] as [number, number]), { col: css(shift(base, 0.1), 0.5), stroke: 1.5 });
    }
  }
  // chips showing the darker coat under
  const nChip = Math.round(wear * 7);
  for (let i = 0; i < nChip; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 14 + r() * 34;
    const pts: [number, number][] = Array.from({ length: 9 }, (_, k) => { const a = (k / 9) * 6.283; const rr = rad * (0.6 + r() * 0.6); return [x + Math.cos(a) * rr, y + Math.sin(a) * rr]; });
    const under = r() < 0.5 ? [150, 96, 74] as RGB : mulc(base, 0.62);
    L.shape((c) => { c.moveTo(pts[0][0], pts[0][1]); for (const p of pts) c.lineTo(p[0], p[1]); c.closePath(); }, { col: css(under), hgt: 0.22, rgh: 0.95, wrap: 60, x, y });
    L.shape((c) => { c.moveTo(pts[0][0] - 2, pts[0][1] - 2); for (const p of pts) c.lineTo(p[0] - 2, p[1] - 2); c.closePath(); }, { col: css(shift(base, 0.12), 0.6), stroke: 2, wrap: 60, x, y });
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 3, 3, o.seed + 1, 5), 0.06, 0.25);
  tone(P, fbm(W, H, 40, 40, o.seed + 2, 2), 0.03);
  const b = fbm(W, H, 20, 20, o.seed + 3, 4);
  for (let i = 0; i < b.length; i++) P.h[i] += (b[i] - 0.5) * 0.12;
  grain(P, o.seed, 0.03, Math.max(1, N / 1024));
  return build(P, { relief: 0.8, aoStrength: 0.5, heightBlur: Math.round(1.4 * N / 1024) }, [2, 2]);
});

// ================================================================================================================ RUG (single piece, pixel-knot pattern like the reference carpet)
reg('rug', [1.5, 2.25], '#233a7a', 'base = field colour, accent = border colour. Single non-tiling 2:3 rug (UV 0..1), stepped knotted diamonds, gold lines, fringe. size = width px.', (o) => {
  const field = hex(o.base ?? '#233a7a'), border = hex(o.accent ?? '#9c2a2c'), gold: RGB = [222, 176, 70], cream: RGB = [236, 224, 196];
  const W = o.size, H = Math.round(o.size * 1.5);
  const L = new Lay(W, H, o.seed, { col: '#000', hgt: 0.5, rgh: 0.95 });
  const P = L.pixels();
  const GW = 128, GH = 192, cw = W / GW, ch = H / GH;
  const rr = rng(o.seed * 17 + 3);
  const cellNoise = new Float32Array(GW * GH).map(() => rr());
  const dark = mulc(field, 0.7), light = mixc(field, [120, 150, 230], 0.35);
  const cell = (gx: number, gy: number): { c: RGB; h: number } => {
    if (gy < 3 || gy >= GH - 3) { // fringe: strands of cream with gaps
      const k = (gx % 3 === 2) ? 0.35 : 1;
      return { c: mulc(cream, k * (0.85 + cellNoise[gy * GW + gx] * 0.15)), h: 0.3 };
    }
    const e = Math.min(gx, GW - 1 - gx, gy - 3, GH - 4 - gy);
    const s = (Math.min(gx, GW - 1 - gx) <= Math.min(gy - 3, GH - 4 - gy)) ? gy : gx;
    if (e < 1) return { c: cream, h: 0.55 };
    if (e < 3) return { c: e === 1 ? dark : gold, h: 0.6 };
    if (e < 23) {
      if (e >= 21) return { c: gold, h: 0.62 };
      const px = ((s % 18) + 18) % 18 - 9, py = e - 12;
      const d = Math.abs(px) + Math.abs(py);
      if (d <= 2) return { c: cream, h: 0.65 };
      if (d <= 4) return { c: field, h: 0.55 };
      if (d <= 7) return { c: gold, h: 0.62 };
      if (Math.abs(px) === 9 && Math.abs(py) <= 1) return { c: light, h: 0.55 };
      return { c: border, h: 0.5 };
    }
    if (e < 25) return { c: e === 23 ? cream : dark, h: 0.55 };
    // field
    const dx = gx - (GW - 1) / 2, dy = gy - 3 - (GH - 7) / 2;
    const m = Math.abs(dx) + Math.abs(dy) * 0.62;
    if (m < 8) return { c: ((Math.round(m) % 2) ? gold : border), h: 0.64 };
    if (m < 11) return { c: dark, h: 0.5 };
    if (m < 19) { const ring = Math.floor((m - 11) / 2); return { c: ring % 2 ? border : mixc(border, gold, 0.5), h: 0.6 }; }
    if (m < 21) return { c: gold, h: 0.64 };
    if (m < 24) return { c: cream, h: 0.58 };
    if (m < 26) return { c: dark, h: 0.5 };
    const lx = ((gx - 25) % 16 + 16) % 16 - 8, ly = ((gy - 25) % 16 + 16) % 16 - 8;
    const dd = Math.abs(lx) + Math.abs(ly);
    const idx = Math.floor((gx - 25) / 16) + Math.floor((gy - 25) / 16);
    if (dd <= 2) return { c: idx % 2 ? gold : cream, h: 0.6 };
    if (dd <= 4) return { c: idx % 2 ? border : light, h: 0.56 };
    if (dd === 8) return { c: dark, h: 0.5 };
    return { c: field, h: 0.5 };
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = Math.min(GW - 1, Math.floor(x / cw)), gy = Math.min(GH - 1, Math.floor(y / ch));
    const { c, h } = cell(gx, gy);
    const fx = x / cw - gx, fy = y / ch - gy;
    const knot = 0.9 + 0.1 * Math.sin(Math.min(fx, 1 - fx) * Math.PI) * Math.sin(Math.min(fy, 1 - fy) * Math.PI) * 1.4;
    const n = 0.92 + cellNoise[gy * GW + gx] * 0.16;
    const j = (y * W + x) * 4, i = y * W + x;
    col01(P.c, j, mulc(c, knot * n));
    P.h[i] = h + (cellNoise[gy * GW + gx] - 0.5) * 0.08 + Math.sin(Math.min(fx, 1 - fx) * Math.PI) * Math.sin(Math.min(fy, 1 - fy) * Math.PI) * 0.12;
    P.q[i] = 0.93;
  }
  const f = fbm(W, H, 3, 4, o.seed + 1, 4);
  tone(P, f, 0.1, 0.1);
  grain(P, o.seed, 0.04);
  return build(P, { relief: 1.0, aoStrength: 0.5, heightBlur: 1, tiles: false }, [1.5, 2.25]);
});

// ================================================================================================================ CARPET (tiles, office)
reg('carpet', [1.6, 1.6], '#2a4a9c', 'base = carpet colour. Office carpet tiles (0.4 m squares, 4x4 per texture), speckled pile, thin seams.', (o) => {
  const base = hex(o.base ?? '#2a4a9c');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(mulc(base, 0.7)), hgt: 0.3, rgh: 0.97 });
  const r = L.r;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const c0 = vary(base, r, 0.05, 0.004, 0.04);
    L.rect(i * 256 + 2, j * 256 + 2, 252, 252, { col: css(c0), hgt: 0.55, rgh: 0.96 }, 4);
    const dir = (i + j) % 2;
    L.line(dir ? [[i * 256 + 24, j * 256 + 128], [i * 256 + 232, j * 256 + 128]] : [[i * 256 + 128, j * 256 + 24], [i * 256 + 128, j * 256 + 232]], { col: css(shift(c0, 0.05), 0.15), stroke: 90, wrap: 0 });
  }
  const P = L.pixels(), { W, H } = P;
  const sp = fbm(W, H, 128, 128, o.seed + 1, 2), sp2 = fbm(W, H, 300, 300, o.seed + 2, 1);
  for (let i = 0; i < sp.length; i++) { const v = (sp[i] - 0.5) * 0.28 + (sp2[i] - 0.5) * 0.3; const j = i * 4; P.c[j] = clamp(P.c[j] * (1 + v), 0, 255); P.c[j + 1] = clamp(P.c[j + 1] * (1 + v), 0, 255); P.c[j + 2] = clamp(P.c[j + 2] * (1 + v * 1.1), 0, 255); P.h[i] += (sp2[i] - 0.5) * 0.08; }
  tone(P, fbm(W, H, 4, 4, o.seed + 3, 3), 0.05);
  return build(P, { relief: 0.7, aoStrength: 0.4, heightBlur: 1 }, [1.6, 1.6]);
});

// ================================================================================================================ FABRIC
reg('fabric', [0.5, 0.5], '#b8483c', 'base = thread colour, accent = stripe colour (variant "stripe"). Plain weave, 64 threads per tile, soft fuzz.', (o) => {
  const base = hex(o.base ?? '#b8483c'), acc = hex(o.accent ?? '#e8d8b0');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.95 });
  const P = L.pixels(), { W, H } = P;
  const T = 64, tw = W / T, r = rng(o.seed * 13 + 1);
  const tv = Array.from({ length: T * 2 }, () => 0.9 + r() * 0.2);
  const fib = fbm(W, H, 128, 8, o.seed + 1, 2), fib2 = fbm(W, H, 8, 128, o.seed + 2, 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const tx = Math.floor(x / tw), ty = Math.floor(y / tw);
    const fx = (x / tw) - tx, fy = (y / tw) - ty;
    const over = (tx + ty) % 2 === 0; // warp (vertical thread) on top
    const prof = over ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
    const stripe = o.variant === 'stripe' && (Math.floor(tx / 8) % 2 === 1);
    const thread = stripe ? acc : base;
    const tvv = over ? tv[tx] : tv[T + ty];
    const fz = over ? fib2[y * W + x] : fib[y * W + x];
    const i = y * W + x, j = i * 4;
    const sh = (0.62 + 0.5 * prof) * tvv * (0.94 + fz * 0.12);
    col01(P.c, j, mulc(over || !stripe ? thread : base, sh));
    if (!over && stripe) col01(P.c, j, mulc(base, sh));
    P.h[i] = 0.35 + prof * 0.35 * (over ? 1 : 0.8);
    P.q[i] = 0.93;
  }
  tone(P, fbm(W, H, 4, 4, o.seed + 4, 3), 0.05);
  return build(P, { relief: 1.4, aoStrength: 0.7, heightBlur: 0 }, [0.5, 0.5]);
});

// ================================================================================================================ LEATHER (tufted)
reg('leather', [1.0, 1.0], '#9a1d24', 'base = leather colour, accent = button metal. variant "fine" = twice as many, smaller pillows (the reference throne). Diamond-tufted upholstery (red throne in "jar"): pillows, creases, brass buttons. wear = scuffs.', (o) => {
  const base = hex(o.base ?? '#9a1d24'), btn = hex(o.accent ?? '#e0b04a'), wear = o.wear ?? 0.3;
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.5 });
  const P = L.pixels(), { W, H } = P;
  const D = W / (o.variant === 'fine' ? 8 : 4);
  const wo = worley(W, H, 40, o.seed + 1);
  const mott = fbm(W, H, 3, 3, o.seed + 2, 4), scuff = fbm(W, H, 10, 10, o.seed + 3, 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i * 4;
    const i0 = Math.floor(x / D), j0 = Math.floor(y / D);
    let best = 1e9, bdx = 0, bdy = 0, bn = 1e9;
    for (let a = i0 - 1; a <= i0 + 2; a++) for (let b = j0 - 1; b <= j0 + 2; b++) {
      const dx = x - a * D, dy = y - b * D, m = Math.abs(dx) + Math.abs(dy);
      if (((a + b) % 2 + 2) % 2 === 1) { if (m < best) { best = m; bdx = dx; bdy = dy; } } else { const d = Math.hypot(dx, dy); if (d < bn) bn = d; }
    }
    const m = best / D; // 0 at pillow centre, 1 on the creases
    const dome = 1 - Math.pow(m, 1.7);
    const crease = sstep(0.78, 1.0, m);
    let lit = 0.5 - 0.5 * (bdx + bdy) / D * 1.1;
    lit = clamp(lit * 0.85 + (dome - 0.5) * 0.3 + 0.12);
    let cc = mulc(base, 0.55 + 0.75 * lit * (0.55 + 0.6 * dome));
    cc = mixc(cc, mulc(base, 0.3), crease * 0.7);
    // painted spec on the pillow top, offset to the light
    const hx = (bdx / D) + 0.18, hy = (bdy / D) + 0.2;
    const hl = Math.exp(-(hx * hx + hy * hy) * 9);
    cc = mixc(cc, mixc(base, [255, 190, 170], 0.55), hl * 0.5);
    // leather grain: cell edges
    const edge = wo.f2[i] - wo.f1[i];
    const gr = 1 - 0.05 * (1 - sstep(0, 0.12, edge));
    cc = mulc(cc, gr * (0.93 + mott[i] * 0.14));
    const sc = scuff[i] > 0.55 ? (scuff[i] - 0.55) * 2.2 * wear * dome : 0;
    cc = mixc(cc, shift(base, 0.14, -0.1), clamp(sc));
    col01(P.c, j, cc);
    P.h[i] = 0.15 + 0.7 * dome * (1 - crease * 0.3) + (edge < 0.1 ? -0.015 : 0);
    P.q[i] = clamp(0.42 + sc * 1.2 + crease * 0.3 + (wo.f1[i] > 0.4 ? 0.04 : 0));
    P.ao[i] = 1 - 0.4 * crease;
    // buttons at the nodes of the lattice
    if (bn < 0.085 * D * (o.variant === 'fine' ? 0.9 : 1)) {
      const k = bn / (0.085 * D);
      const dome2 = Math.sqrt(1 - k * k);
      const bl = clamp(0.4 + 0.6 * (-0.6 * (x - Math.round(x / D) * D) - 0.6 * (y - Math.round(y / D) * D)) / (0.085 * D) * 0.8 + 0.3);
      col01(P.c, j, mixc(mulc(btn, 0.55 + 0.6 * dome2), [255, 245, 200], Math.pow(clamp(bl * dome2), 3) * 0.7));
      P.h[i] = 0.95 + dome2 * 0.05; P.q[i] = 0.25; P.m[i] = 1; P.ao[i] = 1;
    } else if (bn < 0.12 * D) { const k = sstep(0.085 * D, 0.12 * D, bn); P.c[j] *= 0.6 + 0.4 * k; P.c[j + 1] *= 0.6 + 0.4 * k; P.c[j + 2] *= 0.6 + 0.4 * k; P.ao[i] = 0.5 + 0.5 * k; }
  }
  grain(P, o.seed, 0.02, Math.max(1, N / 1024));
  return build(P, { relief: 1.4, aoStrength: 0.4, heightBlur: Math.round(1.5 * N / 1024), metal: true }, [1, 1]);
});

// ================================================================================================================ TILE / CHECKER
function paintTile(o: PO, checker: boolean): Canvases {
  const A = hex(o.base ?? (checker ? '#f1efe8' : '#8fb4d8')), B = hex(o.accent ?? (checker ? '#1c2640' : '#f1efe8'));
  const grout = checker ? mulc(A, 0.55) : mulc(A, 0.62);
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(grout), hgt: 0.2, rgh: 0.9 });
  const r = L.r, n = 4, ts = 1024 / n, g = checker ? 3 : 4.5;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c0 = checker ? ((i + j) % 2 ? B : A) : vary(A, r, 0.035, 0.004, 0.04);
    const tx = i * ts + g, ty = j * ts + g, w = ts - g * 2;
    L.shape((c) => c.roundRect(tx, ty, w, w, 6), {
      col: (c) => { const gr = c.createLinearGradient(tx, ty, tx + w, ty + w); gr.addColorStop(0, css(shift(c0, 0.045))); gr.addColorStop(0.5, css(c0)); gr.addColorStop(1, css(shift(c0, -0.035))); return gr; },
      hgt: 0.62, rgh: 0.38 + r() * 0.1, wrap: 260, x: tx + w / 2, y: ty + w / 2,
    });
    // glaze reflection: a soft diagonal band
    L.shape((c) => { c.moveTo(tx + w * 0.1, ty + w * 0.9); c.lineTo(tx + w * 0.55, ty + w * 0.1); c.lineTo(tx + w * 0.7, ty + w * 0.1); c.lineTo(tx + w * 0.25, ty + w * 0.9); c.closePath(); }, { col: css([255, 255, 255], checker && (i + j) % 2 ? 0.07 : 0.1), wrap: 260, x: tx, y: ty });
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 3, 3, o.seed + 1, 4), 0.045, 0.1);
  // terrazzo specks (the reference's pale floor has fine dark flecks)
  const sp = fbm(W, H, 160, 160, o.seed + 2, 1);
  for (let i = 0; i < sp.length; i++) if (sp[i] < 0.07 && P.h[i] > 0.5) { const j = i * 4; const k = checker ? 0.86 : 0.8; P.c[j] *= k; P.c[j + 1] *= k; P.c[j + 2] *= k; }
  grain(P, o.seed, 0.015);
  return build(P, { relief: 0.8, aoStrength: 0.5, heightBlur: Math.round(1.6 * N / 1024) }, [1.6, 1.6]);
}
reg('tile', [1.6, 1.6], '#8fb4d8', 'base = tile colour (tiles vary slightly), 0.4 m glazed tiles with grout and fine flecks.', (o) => paintTile(o, false));
reg('checker', [1.6, 1.6], '#f1efe8', 'base = light square, accent = dark square. Glazed checkerboard floor (4x4 squares per texture; reference "japan"/"cashier").', (o) => paintTile(o, true));

// ================================================================================================================ CEILING (acoustic tile with T-bar grid)
reg('ceiling', [1.2, 1.2], '#e8e2d4', 'base = tile colour. 2x2 acoustic ceiling tiles (0.6 m) with white T-bar grid and fissure flecks.', (o) => {
  const base = hex(o.base ?? '#e8e2d4');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(shift(base, 0.04)), hgt: 0.7, rgh: 0.9 });
  const r = L.r;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const c0 = vary(base, r, 0.015, 0.003, 0.03);
    L.rect(i * 512 + 14, j * 512 + 14, 484, 484, { col: css(c0), hgt: 0.42, rgh: 0.95 }, 3);
    for (let k = 0; k < 160; k++) { const x = i * 512 + 20 + r() * 472, y = j * 512 + 20 + r() * 472; const l = 4 + r() * 14, a = r() * 3.14; L.line([[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], { col: css(mulc(c0, 0.62), 0.7), hgt: 0.2, stroke: 1.6 }); }
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 4, 4, o.seed + 1, 3), 0.025);
  grain(P, o.seed, 0.035);
  return build(P, { relief: 0.9, aoStrength: 0.5, heightBlur: 1 }, [1.2, 1.2]);
});

// ================================================================================================================ CONCRETE
reg('concrete', [2.4, 2.4], '#9a9a96', 'base = concrete grey. Poured panels (1.2 m) with seams, tie holes, pits, rain streaks. wear 0..1.', (o) => {
  const base = hex(o.base ?? '#9a9a96'), wear = o.wear ?? 0.5;
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.9 });
  const r = L.r;
  for (let k = 0; k < 2; k++) {
    L.line([[k * 512, 0], [k * 512, 1024]], { col: css(mulc(base, 0.55), 0.8), hgt: 0.15, stroke: 3 });
    L.line([[0, k * 512], [1024, k * 512]], { col: css(mulc(base, 0.55), 0.8), hgt: 0.15, stroke: 3 });
  }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) for (const [dx, dy] of [[0.2, 0.25], [0.8, 0.25], [0.2, 0.75], [0.8, 0.75]]) {
    const x = i * 512 + dx * 512, y = j * 512 + dy * 512;
    L.ellipse(x, y, 11, 11, { col: css(mulc(base, 0.5)), hgt: 0.15 });
    L.ellipse(x - 1.5, y - 1.5, 11, 11, { col: css(shift(base, 0.12), 0.5), stroke: 2, hgt: 0.55 });
  }
  for (let i = 0; i < 22 * wear + 4; i++) {
    const x = r() * 1024, y = r() * 600, len = 100 + r() * 400;
    L.shape((c) => { c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 20, y + len); }, { col: css(mulc(base, 0.6), 0.1 + r() * 0.1), stroke: 4 + r() * 12, wrap: len, x, y });
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 3, 3, o.seed + 1, 5), 0.1, 0.1);
  const pit = worley(W, H, 90, o.seed + 2);
  for (let i = 0; i < pit.f1.length; i++) { if (pit.id[i] > 0.82 && pit.f1[i] < 0.22) { const k = 1 - (0.22 - pit.f1[i]) * 2.2; P.c[i * 4] *= k; P.c[i * 4 + 1] *= k; P.c[i * 4 + 2] *= k; P.h[i] -= (0.22 - pit.f1[i]) * 0.6; } }
  const f = fbm(W, H, 30, 30, o.seed + 3, 3);
  for (let i = 0; i < f.length; i++) P.h[i] += (f[i] - 0.5) * 0.1;
  grain(P, o.seed, 0.045, Math.max(1, N / 1024));
  return build(P, { relief: 1.0, aoStrength: 0.5, heightBlur: Math.round(1.2 * N / 1024) }, [2.4, 2.4]);
});

// ================================================================================================================ METAL PLATE
reg('metalPlate', [1.2, 1.2], '#7d8794', 'base = steel/paint colour. variant: "steel" (default, bare brushed) | "painted" (accent = chipped paint over steel) | "tread" (diamond plate). Riveted 0.6 m plates, scratches. wear 0..1.', (o) => {
  const variant = o.variant ?? 'steel';
  const base = hex(o.base ?? (variant === 'painted' ? '#2f6b57' : '#7d8794')), wear = o.wear ?? 0.5;
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(mulc(base, 0.45)), hgt: 0.3, rgh: 0.5 });
  const r = L.r;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const c0 = vary(base, r, 0.05, 0.004, 0.05), x = i * 512 + 4, y = j * 512 + 4;
    L.rect(x, y, 504, 504, {
      col: (c) => { const g = c.createLinearGradient(x, y, x + 504, y + 504); g.addColorStop(0, css(shift(c0, 0.05))); g.addColorStop(1, css(shift(c0, -0.05))); return g; }, hgt: 0.6, rgh: 0.42 + r() * 0.1,
    }, 5);
    L.line([[x + 6, y + 2], [x + 498, y + 2]], { col: css(shift(c0, 0.16), 0.6), stroke: 2.4 });
    L.line([[x + 6, y + 502], [x + 498, y + 502]], { col: css(shift(c0, -0.16), 0.6), stroke: 2.4 });
    if (variant === 'tread') {
      for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) { const cx = x + 20 + a * 41.5 + (b % 2 ? 0 : 0), cy = y + 20 + b * 41.5, rot = (a + b) % 2 ? 0.8 : -0.8; L.shape((c) => { c.save(); c.translate(cx, cy); c.rotate(rot); c.roundRect(-15, -4, 30, 8, 4); c.restore(); }, { col: css(shift(c0, 0.1), 0.7), hgt: 0.95, rgh: 0.35 }); }
    }
    const pts: [number, number][] = [];
    for (let k = 0; k < 6; k++) { pts.push([x + 22 + k * (460 / 5), y + 22], [x + 22 + k * (460 / 5), y + 482]); }
    for (let k = 1; k < 5; k++) { pts.push([x + 22, y + 22 + k * (460 / 5)], [x + 482, y + 22 + k * (460 / 5)]); }
    if (variant !== 'tread') for (const [px, py] of pts) {
      L.ellipse(px + 1.8, py + 2.2, 9, 9, { col: css([0, 0, 0], 0.35), hgt: 0.5 });
      L.ellipse(px, py, 8.5, 8.5, { col: (c) => { const g = c.createRadialGradient(px - 3, py - 3, 1, px, py, 9); g.addColorStop(0, css(shift(c0, 0.3))); g.addColorStop(1, css(shift(c0, -0.12))); return g; }, hgt: 0.95, rgh: 0.3 });
    }
  }
  for (let i = 0; i < 90 * (0.4 + wear); i++) {
    const x = r() * 1024, y = r() * 1024, l = 20 + r() * 130, a = (r() < 0.6 ? 0 : r() * 3.14) + (r() - 0.5) * 0.2;
    L.line([[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], { col: css([235, 240, 250], 0.12 + r() * 0.18), hgt: 0.4 + r() * 0.1, stroke: 0.9 + r() * 0.8, wrap: l, x, y });
  }
  const P = L.pixels(), { W, H } = P;
  const brushed = fbm(W, H, 2, 300, o.seed + 1, 2), blot = fbm(W, H, 4, 4, o.seed + 2, 4), chip = fbm(W, H, 7, 7, o.seed + 3, 5);
  for (let i = 0; i < W * H; i++) {
    const j = i * 4, m = 1 + (brushed[i] - 0.5) * 0.14 + (blot[i] - 0.5) * 0.2;
    P.c[j] = clamp(P.c[j] * m, 0, 255); P.c[j + 1] = clamp(P.c[j + 1] * m, 0, 255); P.c[j + 2] = clamp(P.c[j + 2] * m, 0, 255);
    P.q[i] = clamp(P.q[i] + (brushed[i] - 0.5) * 0.25 + (blot[i] - 0.5) * 0.25);
    P.m[i] = 1;
    P.h[i] += (brushed[i] - 0.5) * 0.015;
    if (variant === 'painted') {
      const bare = sstep(0.66 - wear * 0.12, 0.72 - wear * 0.12, chip[i]);
      if (bare > 0) { const steel = mulc([150, 156, 166], 0.8 + brushed[i] * 0.3); P.c[j] += (steel[0] - P.c[j]) * bare; P.c[j + 1] += (steel[1] - P.c[j + 1]) * bare; P.c[j + 2] += (steel[2] - P.c[j + 2]) * bare; P.h[i] -= bare * 0.04; }
      P.m[i] = bare; P.q[i] = P.q[i] * (1 - bare) + (0.45 + 0.1 * brushed[i]) * bare + (1 - bare) * 0.25;
      if (bare > 0.2 && bare < 0.9) { const rust = [150, 76, 34] as RGB; P.c[j] += (rust[0] - P.c[j]) * 0.4; P.c[j + 1] += (rust[1] - P.c[j + 1]) * 0.4; P.c[j + 2] += (rust[2] - P.c[j + 2]) * 0.4; }
    }
  }
  return build(P, { relief: 1.2, aoStrength: 0.5, heightBlur: Math.round(1.2 * N / 1024), metal: true }, [1.2, 1.2]);
});

// ================================================================================================================ BRASS / GOLD
function paintGold(o: PO, gold: boolean): Canvases {
  const variant = o.variant ?? 'brushed';
  const base = hex(o.base ?? (gold ? '#efb92f' : '#c79a45'));
  const deep = mixc(shift(base, -0.2, 0.05), [120, 54, 14], 0.3), hi = mixc(base, [255, 244, 170], 0.55);
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.35 });
  const r = L.r;
  if (variant === 'scales') {
    const cols = 12, rows = 16, sw = 1024 / cols, sh = 1024 / rows;
    for (let j = rows - 1; j >= 0; j--) for (let i = 0; i < cols; i++) {
      const cx = i * sw + (j % 2 ? sw / 2 : 0) + sw / 2, cy = j * sh + sh * 0.2, rad = sw * 0.62;
      const c0 = vary(base, r, 0.08, 0.01, 0.1);
      L.shape((c) => { c.moveTo(cx - sw / 2, cy - sh * 0.5); c.quadraticCurveTo(cx - sw / 2, cy + sh * 1.6, cx, cy + sh * 1.65); c.quadraticCurveTo(cx + sw / 2, cy + sh * 1.6, cx + sw / 2, cy - sh * 0.5); c.closePath(); }, {
        col: (c) => { const g = c.createLinearGradient(cx, cy - sh * 0.5, cx, cy + sh * 1.6); g.addColorStop(0, css(mulc(c0, 0.78))); g.addColorStop(0.5, css(c0)); g.addColorStop(1, css(shift(c0, 0.12))); return g; }, hgt: (c) => { const g = c.createLinearGradient(cx, cy - sh * 0.5, cx, cy + sh * 1.6); g.addColorStop(0, 'rgb(90,90,90)'); g.addColorStop(1, 'rgb(215,215,215)'); return g; }, wrap: 120, x: cx, y: cy,
      });
      L.shape((c) => { c.moveTo(cx - sw / 2, cy - sh * 0.5); c.quadraticCurveTo(cx - sw / 2, cy + sh * 1.6, cx, cy + sh * 1.65); c.quadraticCurveTo(cx + sw / 2, cy + sh * 1.6, cx + sw / 2, cy - sh * 0.5); }, { col: css(deep, 0.95), hgt: 0.15, stroke: 2.4, wrap: 120, x: cx, y: cy });
    }
  } else if (variant === 'hammered') {
    // dents are worked out per pixel below
  }
  const P = L.pixels(), { W, H } = P;
  const brush = fbm(W, H, 2, 220, o.seed + 1, 3), blot = fbm(W, H, 4, 4, o.seed + 2, 4), dark = fbm(W, H, 6, 6, o.seed + 3, 5);
  const ham = variant === 'hammered' ? worley(W, H, 12, o.seed + 4) : null;
  const aniso = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    let k = 1 + (blot[i] - 0.5) * 0.12;
    let cc: RGB = [P.c[j], P.c[j + 1], P.c[j + 2]];
    if (variant === 'brushed' || variant === 'plain') cc = mixc(deep, hi, clamp(0.55 + (blot[i] - 0.5) * 0.22 + (brush[i] - 0.5) * 0.3 + (dark[i] - 0.5) * 0.1));
    else if (variant === 'hammered') { const d = ham!.f1[i]; P.h[i] = 0.35 + 0.5 * sstep(0, 0.65, d) * 0.9; cc = mixc(deep, hi, clamp(0.5 + (blot[i] - 0.5) * 0.7 + (ham!.id[i] - 0.5) * 0.4)); const e = ham!.f2[i] - d; k *= 0.85 + 0.25 * sstep(0, 0.12, e); }
    else cc = mulc(cc, 1 + (blot[i] - 0.5) * 0.2);
    // tarnish: dark brownish-green in low, patchy areas
    const tar = sstep(0.6, 0.8, dark[i]) * (o.wear ?? 0.05) * 1.2 * (variant === 'plain' ? 0.6 : 1);
    cc = mixc(mulc(cc, k), mixc([70, 48, 22], [60, 70, 40], 0.3), clamp(tar) * 0.7);
    col01(P.c, j, cc);
    P.m[i] = clamp(1 - tar * 0.3);
    P.q[i] = clamp((variant === 'hammered' ? 0.26 : 0.34) + (brush[i] - 0.5) * 0.18 + tar * 0.5 + (blot[i] - 0.5) * 0.1);
    if (variant === 'brushed') P.h[i] = 0.5 + (brush[i] - 0.5) * 0.06;
    else if (variant === 'plain') P.h[i] = 0.5;
    aniso[j] = 255; aniso[j + 1] = 128; aniso[j + 2] = clamp(0.9 - tar) * 255; aniso[j + 3] = 255;
  }
  return build(P, { relief: 1.2, aoStrength: 0.5, heightBlur: variant === 'scales' ? Math.round(1.2 * N / 1024) : 1, metal: true, aniso }, [0.5, 0.5]);
}
reg('brass', [0.5, 0.5], '#c79a45', 'base = brass. variant: "brushed" (default) | "hammered" | "scales" | "plain". Brushed anisotropy map included (use MeshPhysicalMaterial.anisotropy). wear = tarnish.', (o) => paintGold(o, false));
reg('gold', [0.5, 0.5], '#efb92f', 'base = gold (richer/yellower than brass; the dragons in "jar"). variants as brass. "scales" gives a dragon-scale armour.', (o) => paintGold(o, true));

// ================================================================================================================ RUST
reg('rust', [1.5, 1.5], '#40424a', 'base = underlying steel/paint, accent = rust orange. wear 0..1 = coverage (default 0.6): flaking blotches, pits, streaks.', (o) => {
  const steel = hex(o.base ?? '#40424a'), orange = hex(o.accent ?? '#8e5226'), wear = o.wear ?? 0.45;
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(steel), hgt: 0.55, rgh: 0.55 });
  const P = L.pixels(), { W, H } = P;
  const n1 = fbm(W, H, 4, 4, o.seed + 1, 5), n2 = fbm(W, H, 9, 9, o.seed + 2, 4), st = fbm(W, H, 40, 2, o.seed + 3, 3), pit = worley(W, H, 70, o.seed + 4);
  const thr = 0.66 - wear * 0.32;
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    const cover = sstep(thr, thr + 0.1, n1[i] + (st[i] - 0.5) * 0.08);
    const edge = cover * (1 - sstep(thr + 0.1, thr + 0.2, n1[i]));
    const flake = n2[i];
    let cc = mulc(steel, 0.85 + n2[i] * 0.3);
    const rustc = mixc(mixc([86, 38, 18], orange, sstep(0.25, 0.8, flake)), [196, 128, 66], edge * 0.4 + (flake > 0.7 ? 0.12 : 0));
    cc = mixc(cc, rustc, cover);
    const bare = sstep(0.72, 0.8, n2[i]) * (1 - cover) * 0.4;
    cc = mixc(cc, [150, 150, 158], bare);
    col01(P.c, j, cc);
    const pits = pit.f1[i] < 0.2 && pit.id[i] > 0.4 ? (0.2 - pit.f1[i]) : 0;
    P.h[i] = 0.55 - cover * 0.18 * (0.5 + flake * 0.8) - pits * 1.2 + (n2[i] - 0.5) * 0.12 + edge * 0.1;
    P.q[i] = clamp(0.5 + cover * 0.45 + (n2[i] - 0.5) * 0.2);
    P.m[i] = clamp(1 - cover * 0.9);
    if (pits > 0) { P.c[j] *= 0.8; P.c[j + 1] *= 0.78; P.c[j + 2] *= 0.78; }
  }
  grain(P, o.seed, 0.045, Math.max(1, N / 1024));
  return build(P, { relief: 1.4, aoStrength: 0.7, heightBlur: 1, metal: true }, [1.5, 1.5]);
});

// ================================================================================================================ HULL (riveted ship plates)
reg('hull', [3, 3], '#1b2230', 'base = hull paint (default near-black navy), accent = rust streak colour. Flush plates in 6 strakes, sunken seams, rivet rows, rust streaks and chalky wear. wear 0..1.', (o) => {
  const base = hex(o.base ?? '#1b2230'), rustc = hex(o.accent ?? '#8a4a24'), wear = o.wear ?? 0.45;
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(mulc(base, 0.4)), hgt: 0.35, rgh: 0.6 });
  const r = L.r, strakes = 6, sh = 1024 / strakes, g = 3;
  for (let j = 0; j < strakes; j++) {
    const nPl = 2, off = r() * 512;
    for (let i = 0; i < nPl; i++) {
      const x0 = i * 512 + off, w = 512;
      const c0 = vary(base, r, 0.1, 0.01, 0.1);
      L.rect(x0 + g, j * sh + g, w - g * 2, sh - g * 2, { col: (c) => { const gr = c.createLinearGradient(0, j * sh, 0, j * sh + sh); gr.addColorStop(0, css(shift(c0, 0.03))); gr.addColorStop(1, css(shift(c0, -0.025))); return gr; }, hgt: 0.62 + r() * 0.04, rgh: 0.48 + r() * 0.2 }, 2);
      // chalky weathered patch
      if (r() < wear) strokes(L, x0 + 10, j * sh + 8, w - 20, sh - 16, r, 6, [shift(c0, 0.1, -0.05), shift(c0, -0.04)], 0.18, 1.2, 14, 0);
      // rivet rows: along the seams (top & bottom) and the butt joints
      const rv = (px: number, py: number) => {
        L.ellipse(px + 1.2, py + 1.6, 4.6, 4.6, { col: css([0, 0, 0], 0.4), hgt: 0.55 });
        L.ellipse(px, py, 4.4, 4.4, { col: (c) => { const gr = c.createRadialGradient(px - 1.4, py - 1.6, 0.5, px, py, 4.6); gr.addColorStop(0, css(shift(c0, 0.28))); gr.addColorStop(1, css(shift(c0, -0.06))); return gr; }, hgt: 0.95, rgh: 0.4 });
        if (r() < wear * 0.5) L.line([[px, py + 3], [px + (r() - 0.5) * 5, py + 22 + r() * 90]], { col: css(rustc, 0.18 + r() * 0.2), stroke: 2.4 + r() * 2.5, wrap: 100, x: px, y: py });
      };
      for (let k = 0; k < w / 22; k++) { rv(x0 + 12 + k * 22 + 0, j * sh + 12); rv(x0 + 12 + k * 22, j * sh + sh - 12); }
      for (let k = 1; k < 7; k++) { rv(x0 + 12, j * sh + 12 + k * ((sh - 24) / 7)); rv(x0 + 24, j * sh + 12 + k * ((sh - 24) / 7)); }
    }
  }
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 3, 3, o.seed + 1, 4), 0.1, 0.1);
  const streak = fbm(W, H, 120, 3, o.seed + 2, 3);
  paintOver(P, rustc, (i) => sstep(0.62, 0.8, streak[i]) * wear * 0.18);
  grain(P, o.seed, 0.04, Math.max(1, N / 1024));
  for (let i = 0; i < W * H; i++) { P.m[i] = 0; }
  return build(P, { relief: 1.2, aoStrength: 0.5, heightBlur: Math.round(1.1 * N / 1024) }, [3, 3]);
});

// ================================================================================================================ ICE
reg('ice', [2, 2], '#a8dcf0', 'base = surface ice, accent = deep ice blue. Faceted blue ice: thickness gradient per facet, white fracture veins, bubbles, frost. Has a glow map (fake subsurface: use as emissiveMap). wear = frost 0..1.', (o) => {
  const sur = hex(o.base ?? '#a8dcf0'), deep = hex(o.accent ?? '#1f6fb8'), frost = o.wear ?? 0.35;
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(sur), hgt: 0.5, rgh: 0.2 });
  const P = L.pixels(), { W, H } = P;
  const wo = worley(W, H, 7, o.seed + 1, 0.9), wf = worley(W, H, 22, o.seed + 2), n1 = fbm(W, H, 3, 3, o.seed + 3, 5), n2 = fbm(W, H, 12, 12, o.seed + 4, 4), fr = fbm(W, H, 5, 5, o.seed + 5, 5);
  const bub = worley(W, H, 38, o.seed + 6);
  const glow = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    const thick = clamp(wo.f1[i] * 1.5 + (n1[i] - 0.5) * 0.7 + (wo.id[i] - 0.5) * 0.5);
    let cc = mixc(sur, deep, Math.pow(thick, 1.25) * 0.85);
    const vein = 1 - sstep(0, 0.055, wo.f2[i] - wo.f1[i]);
    const vein2 = (1 - sstep(0, 0.04, wf.f2[i] - wf.f1[i])) * (n2[i] > 0.5 ? 0.45 : 0);
    cc = mixc(cc, [235, 248, 255], clamp(vein * 0.85 + vein2));
    const bd = bub.id[i] > 0.7 && bub.f1[i] < 0.12 ? (0.12 - bub.f1[i]) * 6 : 0;
    cc = mixc(cc, [225, 245, 255], clamp(bd) * 0.6);
    const fz = sstep(0.55 - frost * 0.3, 0.8, fr[i]) * frost;
    cc = mixc(cc, [240, 248, 255], clamp(fz * 0.9));
    col01(P.c, j, cc);
    P.h[i] = 0.5 + (wo.f1[i] - 0.4) * 0.25 + (n2[i] - 0.5) * 0.06 - vein * 0.1 - vein2 * 0.1 + fz * 0.05;
    P.q[i] = clamp(0.1 + fz * 0.7 + vein * 0.25 + (n2[i] - 0.5) * 0.12);
    const gl = mixc([40, 150, 230], [10, 70, 190], thick);
    glow[j] = gl[0] * (0.2 + 0.8 * thick) * (1 - fz); glow[j + 1] = gl[1] * (0.2 + 0.8 * thick) * (1 - fz); glow[j + 2] = gl[2] * (0.2 + 0.8 * thick) * (1 - fz); glow[j + 3] = 255;
  }
  return build(P, { relief: 1.3, aoStrength: 0.3, heightBlur: Math.round(2 * N / 1024), glow }, [2, 2]);
});

// ================================================================================================================ WATER
reg('water', [4, 4], '#2a8fb4', 'base = mid water colour, accent = deep colour. Tileable wave field: colour, normal and foam (in the roughness map). Use materials.water(): it scrolls two layers with t.', (o) => {
  const mid = hex(o.base ?? '#2a8fb4'), deep = hex(o.accent ?? '#103f66');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(mid), hgt: 0.5, rgh: 0.05 });
  const P = L.pixels(), { W, H } = P;
  const r = rng(o.seed * 7 + 11);
  const waves: { kx: number; ky: number; a: number; ph: number }[] = [];
  for (let k = 0; k < 22; k++) { const kx = Math.round((r() - 0.5) * 2 * (4 + k)), ky = Math.round((r() - 0.5) * 2 * (4 + k)); if (kx === 0 && ky === 0) continue; waves.push({ kx, ky, a: 1 / (1 + Math.hypot(kx, ky) * 0.25), ph: r() * 6.28 }); }
  const det = fbm(W, H, 16, 16, o.seed + 1, 4), foamN = fbm(W, H, 24, 24, o.seed + 2, 3), big = fbm(W, H, 2, 2, o.seed + 3, 3);
  const hf = new Float32Array(W * H);
  let mn = 1e9, mx = -1e9;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    let h = 0;
    for (const w of waves) { const s = Math.sin((w.kx * u + w.ky * v) * 6.2832 + w.ph); h += w.a * Math.pow(1 - Math.abs(s), 1.6); }
    h += (det[y * W + x] - 0.5) * 0.12;
    hf[y * W + x] = h; if (h < mn) mn = h; if (h > mx) mx = h;
  }
  for (let i = 0; i < W * H; i++) {
    const j = i * 4, h = (hf[i] - mn) / (mx - mn);
    P.h[i] = h;
    let cc = mixc(deep, mid, clamp(0.25 + h * 0.9 + (big[i] - 0.5) * 0.5));
    cc = mixc(cc, [150, 226, 232], sstep(0.72, 0.95, h) * 0.55);
    const foam = sstep(0.8, 0.92, h) * sstep(0.45, 0.6, foamN[i]);
    cc = mixc(cc, [245, 252, 255], foam);
    col01(P.c, j, cc);
    P.q[i] = clamp(0.06 + foam * 0.8);
  }
  return build(P, { relief: 1.8, aoStrength: 0.1, heightBlur: 1 }, [4, 4]);
});

// ================================================================================================================ MARBLE
reg('marble', [1.2, 1.2], '#ece7df', 'base = stone, accent = vein colour. variant "slabs" = 2x2 polished slabs with seams. Polished (roughness ~0.15).', (o) => {
  const base = hex(o.base ?? '#ece7df'), vein = hex(o.accent ?? '#6f7580');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.16 });
  const slabs = o.variant === 'slabs';
  if (slabs) { for (const k of [0, 512]) { L.line([[k, 0], [k, 1024]], { col: css(mulc(base, 0.5), 0.9), hgt: 0.15, rgh: 0.8, stroke: 3 }); L.line([[0, k], [1024, k]], { col: css(mulc(base, 0.5), 0.9), hgt: 0.15, rgh: 0.8, stroke: 3 }); } }
  const P = L.pixels(), { W, H } = P;
  const w1 = fbm(W, H, 2, 2, o.seed + 1, 4), w2 = fbm(W, H, 3, 3, o.seed + 2, 4), cl = fbm(W, H, 4, 4, o.seed + 3, 5), w3 = fbm(W, H, 6, 6, o.seed + 4, 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i * 4;
    const u = x / W, v = y / H;
    const sl = slabs ? ((x >= W / 2 ? 1 : 0) + (y >= H / 2 ? 2 : 0)) : 0;
    const t = (u * 2 + v * 1) * 3.0 + (w1[i] - 0.5) * 4.0 + sl * 0.37;
    const a = Math.abs(Math.sin(t * 3.1416));
    const vv = Math.pow(1 - a, 9);
    const t2 = (u * -1 + v * 2) * 4.0 + (w2[i] - 0.5) * 5.0 + sl * 0.21;
    const v2 = Math.pow(1 - Math.abs(Math.sin(t2 * 3.1416)), 16) * 0.7;
    const t3 = (u + v) * 9 + (w3[i] - 0.5) * 6;
    const v3 = Math.pow(1 - Math.abs(Math.sin(t3 * 3.1416)), 90) * 0.3 * sstep(0.45, 0.7, w3[i]);
    const veinA = clamp(vv * 0.9 + v2 + v3);
    let cc = mixc(base, mulc(base, 0.86), sstep(0.35, 0.8, cl[i]) * 0.8);
    cc = mixc(cc, vein, veinA);
    const edge = slabs ? Math.min(Math.abs(x - W / 2), Math.abs(y - H / 2), x, y, W - x, H - y) : 99;
    if (edge < 3 * W / 1024) cc = mulc(cc, 0.55 + 0.45 * edge / (3 * W / 1024));
    col01(P.c, j, cc);
    P.h[i] = 0.5 - veinA * 0.01 + (edge < 3 * W / 1024 ? -0.2 : 0);
    P.q[i] = clamp(0.14 + veinA * 0.1 + (cl[i] - 0.5) * 0.12 + (edge < 3 * W / 1024 ? 0.7 : 0));
  }
  return build(P, { relief: 0.5, aoStrength: 0.3, heightBlur: 1 }, [1.2, 1.2]);
});

// ================================================================================================================ PAPER / CHART
function paperBase(L: Lay, base: RGB, r: R) {
  for (let i = 0; i < 12; i++) {
    const x = r() * 1024, y = r() * L.DH, rad = 80 + r() * 260, t = mixc(base, [140, 100, 50], 0.45);
    L.shape((c) => c.rect(x - rad, y - rad, rad * 2, rad * 2), { col: (c) => { const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, css(t, 0.12 + r() * 0.12)); g.addColorStop(1, css(t, 0)); return g; }, wrap: rad * 1.4, x, y });
  }
  for (let i = 0; i < 260; i++) { const x = r() * 1024, y = r() * L.DH, l = 4 + r() * 12, a = r() * 6.28; L.line([[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], { col: css(r() < 0.5 ? mulc(base, 0.82) : shift(base, 0.08), 0.35), stroke: 0.9, wrap: 20, x, y }); }
}
reg('paper', [0.6, 0.6], '#e8dab5', 'base = paper. Tileable aged paper with fibres and stains.', (o) => {
  const base = hex(o.base ?? '#e8dab5');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.88 });
  paperBase(L, base, L.r);
  const P = L.pixels(), { W, H } = P;
  tone(P, fbm(W, H, 4, 4, o.seed + 1, 5), 0.06, 0.4);
  grain(P, o.seed, 0.025);
  const f = fbm(W, H, 80, 80, o.seed + 2, 2); for (let i = 0; i < f.length; i++) P.h[i] += (f[i] - 0.5) * 0.08;
  return build(P, { relief: 0.5, aoStrength: 0.2, heightBlur: 0 }, [0.6, 0.6]);
});
reg('chart', [1, 1], '#e8d9b0', 'base = parchment, accent = sea tint. Single 1:1 navigation chart (UV 0..1): coasts, depth contours, lat/long grid, compass rose, rhumb lines, route X, folds, burnt edges.', (o) => {
  const base = hex(o.base ?? '#e8d9b0'), sea = hex(o.accent ?? '#9ab4b4');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(base), hgt: 0.5, rgh: 0.88 });
  const r = L.r, ink: RGB = [58, 42, 30], land: RGB = [214, 188, 126];
  paperBase(L, base, r);
  L.rect(40, 40, 944, 944, { col: css(sea, 0.28) });
  // depth contours: nested wobbly loops
  for (let k = 0; k < 7; k++) {
    const cx = 300 + r() * 420, cy = 300 + r() * 420, rad = 60 + k * 50;
    const pts: [number, number][] = []; for (let a = 0; a <= 32; a++) { const t = a / 32 * 6.2832; const rr = rad * (1 + 0.25 * Math.sin(t * 3 + k) + 0.12 * Math.sin(t * 5 + k * 2)); pts.push([cx + Math.cos(t) * rr * 1.2, cy + Math.sin(t) * rr * 0.9]); }
    L.shape((c) => { c.moveTo(pts[0][0], pts[0][1]); for (const p of pts) c.lineTo(p[0], p[1]); }, { col: css(mixc(ink, sea, 0.5), 0.45), stroke: 1.3 });
  }
  // coast: two land masses
  for (const [cx, cy, rx, ry, seedk] of [[190, 200, 190, 130, 1], [820, 770, 210, 200, 2]] as const) {
    const pts: [number, number][] = []; for (let a = 0; a < 40; a++) { const t = a / 40 * 6.2832; const rr = 1 + 0.28 * Math.sin(t * 3 + seedk) + 0.14 * Math.sin(t * 7 + seedk * 3) + (r() - 0.5) * 0.09; pts.push([cx + Math.cos(t) * rx * rr, cy + Math.sin(t) * ry * rr]); }
    const path = (c: CanvasRenderingContext2D) => { c.moveTo(pts[0][0], pts[0][1]); for (const p of pts) c.lineTo(p[0], p[1]); c.closePath(); };
    L.shape(path, { col: css(land, 0.9), hgt: 0.6 });
    L.shape(path, { col: css(ink, 0.9), stroke: 2.6 });
    for (let k = 0; k < 40; k++) { const x = cx - rx * 0.7 + r() * rx * 1.4, y = cy - ry * 0.7 + r() * ry * 1.4; L.line([[x, y], [x + 16, y + 9]], { col: css(ink, 0.35), stroke: 1.1 }); }
  }
  // lat/long grid
  for (let k = 1; k < 8; k++) { L.line([[k * 128, 40], [k * 128, 984]], { col: css(ink, 0.35), stroke: 1 }); L.line([[40, k * 128], [984, k * 128]], { col: css(ink, 0.35), stroke: 1 }); }
  L.shape((c) => c.rect(40, 40, 944, 944), { col: css(ink, 0.9), stroke: 4 });
  L.shape((c) => c.rect(56, 56, 912, 912), { col: css(ink, 0.7), stroke: 1.2 });
  // compass rose + rhumb lines
  const rx = 520, ry = 380;
  for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.2832; L.line([[rx, ry], [rx + Math.cos(a) * 700, ry + Math.sin(a) * 700]], { col: css(ink, 0.12), stroke: 0.9 }); }
  L.ellipse(rx, ry, 84, 84, { col: css(ink, 0.85), stroke: 2.2 }); L.ellipse(rx, ry, 64, 64, { col: css(ink, 0.8), stroke: 1.2 });
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832, l = k % 2 ? 62 : 110; L.shape((c) => { c.moveTo(rx + Math.cos(a - 0.2) * 14, ry + Math.sin(a - 0.2) * 14); c.lineTo(rx + Math.cos(a) * l, ry + Math.sin(a) * l); c.lineTo(rx + Math.cos(a + 0.2) * 14, ry + Math.sin(a + 0.2) * 14); c.closePath(); }, { col: css(k % 2 ? ink : [150, 40, 30], 0.85) }); }
  // route
  const route: [number, number][] = [[250, 280], [330, 400], [470, 470], [560, 600], [700, 640], [770, 700]];
  L.shape((c) => { c.setLineDash([14, 10]); c.moveTo(route[0][0], route[0][1]); for (const p of route) c.lineTo(p[0], p[1]); }, { col: css([170, 40, 30], 0.95), stroke: 4 });
  L.shape((c) => { c.setLineDash([]); c.moveTo(755, 685); c.lineTo(785, 715); c.moveTo(785, 685); c.lineTo(755, 715); }, { col: css([170, 40, 30], 1), stroke: 6 });
  // scribbled labels
  for (let k = 0; k < 26; k++) { const x = 70 + r() * 800, y = 80 + r() * 860, n = 4 + Math.floor(r() * 8); const pts: [number, number][] = []; for (let a = 0; a < n * 2; a++) pts.push([x + a * 4, y + ((a % 2) ? -4 : 3) + (r() - 0.5) * 3]); L.line(pts, { col: css(ink, 0.55), stroke: 1.6 }); }
  const P = L.pixels(), { W, H } = P;
  // folds (3x3 panels) and burnt edges
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i * 4;
    const fu = Math.min(Math.abs(x / W - 1 / 3), Math.abs(x / W - 2 / 3), Math.abs(y / H - 1 / 3), Math.abs(y / H - 2 / 3)) * W;
    const fold = 1 - sstep(0, 3.2 * W / 1024, fu);
    const ex = Math.min(x, y, W - 1 - x, H - 1 - y) / W;
    const burn = 1 - sstep(0, 0.07, ex);
    const k = 1 - fold * 0.16 - burn * 0.28;
    P.c[j] *= k; P.c[j + 1] *= k * (1 - burn * 0.03); P.c[j + 2] *= k * (1 - burn * 0.1);
    P.h[i] += -fold * 0.05;
  }
  tone(P, fbm(W, H, 4, 4, o.seed + 1, 5), 0.05, 0.4);
  grain(P, o.seed, 0.02);
  return build(P, { relief: 0.6, aoStrength: 0.2, heightBlur: 1, tiles: false }, [1, 1]);
});

// ================================================================================================================ GLASS (colour map with alpha: smudges, reflection streaks, dust)
reg('glass', [1, 1], '#dff2ff', 'base = glass tint. Single pane (UV 0..1): colour map WITH ALPHA = smudges + two reflection streaks + dust + rain specks. Use materials.glass(). variant "dirty" = more grime. wear = grime.', (o) => {
  const tint = hex(o.base ?? '#dff2ff'), grime = (o.variant === 'dirty' ? 0.8 : 0.3) * (o.wear === undefined ? 1 : o.wear / 0.3);
  const N = o.size, L = new Lay(N, N, o.seed, { col: 'rgba(0,0,0,0)', hgt: 0.5, rgh: 0.08 });
  const r = L.r;
  // two diagonal reflection bands + a thin one
  const band = (x0: number, w: number, a: number) => L.shape((c) => { c.moveTo(x0, 0); c.lineTo(x0 + w, 0); c.lineTo(x0 + w - 520, 1024); c.lineTo(x0 - 520, 1024); c.closePath(); }, { col: (c) => { const g = c.createLinearGradient(x0 - 260, 512, x0 + w - 260, 512); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, css([255, 255, 255], a)); g.addColorStop(0.7, css([255, 255, 255], a)); g.addColorStop(1, 'rgba(255,255,255,0)'); return g; } });
  band(560, 220, 0.28); band(840, 70, 0.34); band(430, 26, 0.22);
  const P = L.pixels(), { W, H } = P;
  const sm = fbm(W, H, 5, 5, o.seed + 1, 5), sm2 = fbm(W, H, 18, 18, o.seed + 2, 3), wipe = fbm(W, H, 3, 3, o.seed + 3, 3);
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    const refl = P.c[j + 3] / 255;
    const sm_ = sstep(0.5, 0.78, sm[i]) * 0.10 * grime * (0.5 + sm2[i]) * (0.4 + 0.6 * sstep(0.3, 0.6, wipe[i]));
    const dust = hash2(i % W, (i / W) | 0, o.seed) > 0.9975 ? 0.5 : 0;
    const a = clamp(refl + sm_ + dust);
    const col = mixc(tint, [255, 255, 255], refl / (a + 1e-3));
    P.c[j] = col[0]; P.c[j + 1] = col[1]; P.c[j + 2] = col[2]; P.c[j + 3] = a * 255;
    P.q[i] = clamp(0.06 + sm_ * 2.5);
  }
  return build(P, { relief: 0.2, aoStrength: 0, heightBlur: 0, keepAlpha: true, tiles: false }, [1, 1]);
});

// ================================================================================================================ SNOW
reg('snow', [3, 3], '#f4f8ff', 'base = snow, accent = shadow blue. Drifts, wind ripples, blue cavity tint, sparkle (hash flecks).', (o) => {
  const sn = hex(o.base ?? '#f4f8ff'), bl = hex(o.accent ?? '#9db8e6');
  const N = o.size, L = new Lay(N, N, o.seed, { col: css(sn), hgt: 0.5, rgh: 0.65 });
  const P = L.pixels(), { W, H } = P;
  const d1 = fbm(W, H, 2, 2, o.seed + 1, 4), d2 = fbm(W, H, 10, 10, o.seed + 2, 3), rip = fbm(W, H, 12, 6, o.seed + 3, 2);
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    const ridge = 1 - Math.abs(Math.sin(rip[i] * 14 + d1[i] * 8));
    const h = d1[i] * 0.7 + d2[i] * 0.18 + Math.pow(ridge, 3) * 0.025;
    P.h[i] = h;
    const sh = sstep(0.62, 0.35, h);
    let cc = mixc(sn, bl, clamp(sh * 0.7 + (1 - d2[i]) * 0.1));
    cc = mixc(cc, [255, 255, 255], sstep(0.62, 0.8, h) * 0.5);
    if (hash2(i % W, (i / W) | 0, o.seed + 5) > 0.9985) cc = [255, 255, 255];
    col01(P.c, j, cc);
    P.q[i] = 0.62 - sstep(0.6, 0.8, h) * 0.15;
  }
  return build(P, { relief: 1.6, aoStrength: 0.2, heightBlur: Math.round(2 * N / 1024) }, [3, 3]);
});

// ---------------------------------------------------------------------------------------------------------------- API
const cache = new Map<string, TexSet>();
const cvCache = new Map<string, Canvases>();
const keyOf = (kind: TexKind, o: TexOpts) => JSON.stringify([kind, o.seed ?? 1, o.size ?? 1024, o.base, o.accent, o.variant, o.relief, o.wear]);
/** The raw canvases of a texture (no three objects): previews, tools. Cached. */
export function canvasesOf(kind: TexKind, o: TexOpts = {}): Canvases {
  const k = keyOf(kind, o);
  let c = cvCache.get(k);
  if (!c) {
    const p = TEXTURES[kind];
    if (!p) throw new Error(`unknown texture kind "${kind}"`);
    c = p.paint({ ...o, seed: o.seed ?? 1, size: o.size ?? 1024 });
    cvCache.set(k, c);
  }
  return c;
}
/** Paint (once) and wrap as three textures: map (sRGB), normalMap, orm, bumpMap [, anisotropyMap, emissiveMap]. UVs are expected in
 *  METRES (see metricUVs): repeat is 1 / meters so one tile covers `meters` of surface; single-piece art (rug, chart, glass) is
 *  clamped and spans UV 0..1. */
export function makeTexture(kind: TexKind, o: TexOpts = {}): TexSet {
  const k = keyOf(kind, o);
  const hit = cache.get(k);
  if (hit) return hit;
  const cv = canvasesOf(kind, o);
  const mk = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    if (cv.tiles) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / cv.meters[0], 1 / cv.meters[1]); } else t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const set: TexSet = {
    kind, map: mk(cv.color, true), normalMap: mk(cv.normal, false), orm: mk(cv.orm, false), bumpMap: mk(cv.height, false),
    meters: cv.meters, tiles: cv.tiles, alpha: cv.alpha, metal: cv.metal, canvases: cv,
  };
  if (cv.aniso) set.anisotropyMap = mk(cv.aniso, false);
  if (cv.glow) set.emissiveMap = mk(cv.glow, true);
  cache.set(k, set);
  return set;
}
/** Free the painted canvases of everything cached (call between films in a long-lived page). */
export function disposeTextures() {
  for (const t of cache.values()) for (const k of ['map', 'normalMap', 'orm', 'bumpMap', 'anisotropyMap', 'emissiveMap'] as const) t[k]?.dispose();
  cache.clear();
  cvCache.clear();
}

/** Rewrite a geometry's UVs to METRES by planar projection along each face's dominant normal axis (box-projection), so any
 *  prop, wall or hull gets the texture at true scale with no stretching. `rot` rotates the projection about the dominant
 *  axis (radians, e.g. PI/2 to run planks the other way), `scale` multiplies the metres (2 = a texture twice as big). */
export function metricUVs(g: THREE.BufferGeometry, o: { scale?: number; rot?: number; offset?: [number, number]; world?: THREE.Matrix4 } = {}) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  if (!g.attributes.normal) g.computeVertexNormals();
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const s = 1 / (o.scale ?? 1), c = Math.cos(o.rot ?? 0), sn = Math.sin(o.rot ?? 0);
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
    if (o.world) { v.applyMatrix4(o.world); n.transformDirection(o.world); }
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let u: number, w: number;
    if (ay >= ax && ay >= az) { u = v.x; w = v.z; } else if (ax >= az) { u = v.z; w = v.y; } else { u = v.x; w = v.y; }
    const ur = (u * c - w * sn) * s + (o.offset?.[0] ?? 0), wr = (u * sn + w * c) * s + (o.offset?.[1] ?? 0);
    uv[i * 2] = ur; uv[i * 2 + 1] = wr;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
