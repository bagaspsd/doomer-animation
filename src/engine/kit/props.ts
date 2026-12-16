// props.ts: hero props at reference fidelity (round 8, agent "props").
// A "Parts" bag turns many bevelled / turned / tubed primitives into a handful of merged meshes (software-GL friendly), with baked
// ambient occlusion in vertex colours, world-space texture projection (constant texel density on every part) and shared textured materials.
// Every prop is a pure function of t: `PropObj.update(t)` poses the moving bits (wheel spin, bell swing, flag cloth, clapper...), nothing is carried between frames.
//
// Materials: src/engine/kit/materials.ts (agent "materials") is written in parallel. Props only ask for a material by KEY ('teak', 'brass', ...) through
// the thin `PropMaterials` interface below; a local procedural fallback fills every key. To plug the shared kit in once it lands:
//     bindPropMaterials({ brass: kit.brass(), teak: kit.wood('teak'), ... })   // any subset; keep vertexColors:true on them for per-part tints
// Units: metres, +y up, the front of a prop faces +z. Origin: centre of the base unless the prop says otherwise.
//
// Borrowed ideas (see THIRD_PARTY.md): RoundedBoxGeometry + mergeGeometries (three.js, MIT).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../util';

// =====================================================================================================================
// textures
// =====================================================================================================================
export function propCanvas(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, o: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = o.aniso ?? 8;
  return t;
}
const rgb = (c: [number, number, number], k = 1, a = 1) => `rgba(${Math.max(0, Math.min(255, c[0] * k)) | 0},${Math.max(0, Math.min(255, c[1] * k)) | 0},${Math.max(0, Math.min(255, c[2] * k)) | 0},${a})`;

function drawWood(c: CanvasRenderingContext2D, w: number, h: number, seed: number, base: [number, number, number], o: { planks: number; knots?: number; seam?: number; stripe?: number }) {
  const r = rng(seed);
  const ph = h / o.planks;
  for (let p = 0; p < o.planks; p++) {
    const y0 = p * ph;
    const tone = 0.82 + r() * 0.34;
    c.fillStyle = rgb(base, tone);
    c.fillRect(0, y0, w, ph);
    // broad tonal drift along the plank
    const gr = c.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, rgb(base, 0.9 + r() * 0.2, 0.0));
    gr.addColorStop(0.5, rgb(base, 0.75 + r() * 0.2, 0.28));
    gr.addColorStop(1, rgb(base, 1.05 + r() * 0.1, 0.0));
    c.fillStyle = gr;
    c.fillRect(0, y0, w, ph);
    // grain
    const n = Math.round(ph / 3.2);
    for (let i = 0; i < n; i++) {
      const y = y0 + r() * ph;
      c.strokeStyle = rgb(base, 0.45 + r() * 0.2, 0.1 + r() * 0.22);
      c.lineWidth = 0.6 + r() * 1.8;
      c.beginPath();
      const amp = 0.8 + r() * 2.6;
      const f = 0.008 + r() * 0.02;
      const ph0 = r() * 6.28;
      c.moveTo(0, y);
      for (let x = 0; x <= w; x += 12) c.lineTo(x, y + Math.sin(x * f + ph0) * amp + (r() - 0.5) * 0.5);
      c.stroke();
    }
    for (let i = 0; i < n / 3; i++) {
      const y = y0 + r() * ph;
      c.strokeStyle = rgb(base, 1.25, 0.08 + r() * 0.1);
      c.lineWidth = 0.7 + r() * 1.2;
      c.beginPath();
      c.moveTo(0, y);
      for (let x = 0; x <= w; x += 12) c.lineTo(x, y + Math.sin(x * 0.012 + i) * 1.8);
      c.stroke();
    }
    // knots
    for (let k = 0; k < (o.knots ?? 0); k++) {
      if (r() > 0.45) continue;
      const kx = r() * w;
      const ky = y0 + ph * (0.25 + r() * 0.5);
      for (let q = 5; q > 0; q--) {
        c.strokeStyle = rgb(base, 0.35 + q * 0.07, 0.5);
        c.lineWidth = 1.4;
        c.beginPath();
        c.ellipse(kx, ky, q * 4.2, q * 1.9, 0, 0, Math.PI * 2);
        c.stroke();
      }
      c.fillStyle = rgb(base, 0.3, 0.8);
      c.beginPath();
      c.ellipse(kx, ky, 3.2, 1.4, 0, 0, Math.PI * 2);
      c.fill();
    }
    // butt joint
    if (o.seam) {
      const sx = r() * w;
      c.fillStyle = rgb(base, 0.28, 0.85);
      c.fillRect(sx, y0, o.seam, ph);
    }
    // plank edge: dark seam + light catch below
    c.fillStyle = rgb(base, 0.22, 0.95);
    c.fillRect(0, y0, w, Math.max(2, ph * 0.045));
    c.fillStyle = rgb(base, 1.35, 0.35);
    c.fillRect(0, y0 + Math.max(2, ph * 0.045), w, 1.5);
  }
}

function noiseFill(c: CanvasRenderingContext2D, w: number, h: number, seed: number, amp: number, cell = 1) {
  const r = rng(seed);
  for (let y = 0; y < h; y += cell)
    for (let x = 0; x < w; x += cell) {
      const v = r();
      c.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * amp})` : `rgba(0,0,0,${(0.5 - v) * amp})`;
      c.fillRect(x, y, cell, cell);
    }
}
function blotches(c: CanvasRenderingContext2D, w: number, h: number, seed: number, n: number, rMin: number, rMax: number, col: string, aMax: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = rMin + r() * (rMax - rMin);
    for (const ox of [-w, 0, w])
      for (const oy of [-h, 0, h]) {
        if (x + ox < -rad || x + ox > w + rad || y + oy < -rad || y + oy > h + rad) continue;
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        g.addColorStop(0, col.replace('A', String(aMax * (0.4 + r() * 0.6))));
        g.addColorStop(1, col.replace('A', '0'));
        c.fillStyle = g;
        c.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
  }
}

// =====================================================================================================================
// materials (thin interface + local fallback)
// =====================================================================================================================
export type MatKey =
  | 'paint' | 'teak' | 'oak' | 'pine' | 'mahogany' | 'deck' | 'darkwood' | 'staves'
  | 'brass' | 'gold' | 'steel' | 'iron' | 'rust' | 'canvas' | 'rope' | 'leather' | 'china' | 'rubber' | 'cloth' | 'glass' | 'glassWarm' | 'paper';

/** a metres-per-texture-tile hint: parts using the material get world-projected UVs at this density */
const TILE: Partial<Record<MatKey, number>> = {
  paint: 0.9, teak: 0.9, oak: 0.9, pine: 0.9, mahogany: 0.9, deck: 0.9, darkwood: 0.9, brass: 0.35, gold: 0.35, steel: 0.5, iron: 0.5, rust: 0.6,
  canvas: 0.4, leather: 0.25, cloth: 0.3, rubber: 0.3, paper: 0.5,
};
/** global metal level of the fallback brass/steel: the render core has no environment map yet, so metal stays mostly diffuse. Raise when post lands PMREM. */
export const PROP_ENV = { metal: 0.3 };
const matCache = new Map<MatKey, THREE.Material>();
const bound: Partial<Record<MatKey, THREE.Material>> = {};
/** plug in materials from the shared kit (any subset of keys) */
export function bindPropMaterials(lib: Partial<Record<MatKey, THREE.Material>>) {
  Object.assign(bound, lib);
  for (const k of Object.keys(lib) as MatKey[]) matCache.delete(k);
}
/** The structural part of materials.ts's MaterialLib that props needs (so this file does not import the kit). */
export interface KitLike {
  teak(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  wood(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  polishedWood(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  deck(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  brass(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  gold(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  metal(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  rust(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  fabric(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  paper(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  hull(o?: Record<string, unknown>): THREE.MeshStandardMaterial;
  plain(color: THREE.ColorRepresentation, o?: Record<string, unknown>): THREE.MeshStandardMaterial;
}
let kitLib: KitLike | null = null;
export const getKit = () => kitLib;
/** Use the shared materials kit (src/engine/kit/materials.ts) for every prop material key it covers:
 *      import { materials } from './materials';  bindKit(materials);   // once, before building props
 *  The kit materials get vertexColors (per-part tints + baked AO) and the metre-UV convention automatically.
 *  KNOWN ISSUE (kit brass): in 2 of 186 turntable frames (the lantern at azimuth 150/330 deg) the textured kit brass produced a NaN that bloom spread over
 *  the whole frame (black frame). `bindKit(lib, { safeBrass: true })` swaps brass for a plain metal and removes it; ships/other props never showed it.
 *  Keys the kit has no equivalent for (staves, rope, leather for the trunk, glass, glassWarm) stay on the local fallback. */
export function bindKit(lib: KitLike, o: { safeBrass?: boolean } = {}) {
  kitLib = lib;
  const prep = (m: THREE.MeshStandardMaterial) => {
    m.vertexColors = true;
    m.userData.metric = true;
    m.needsUpdate = true;
    return m;
  };
  bindPropMaterials({
    teak: prep(lib.teak({ scale: 1 })),
    oak: prep(lib.polishedWood({ base: '#a67a46' })),
    pine: prep(lib.wood({ base: '#d6b57a' })),
    mahogany: prep(lib.polishedWood({ base: '#7a3422' })),
    darkwood: prep(lib.polishedWood({ base: '#3e2616' })),
    deck: prep(lib.deck()),
    brass: prep(o.safeBrass ? lib.plain('#d6a43c', { rough: 0.3, metal: 0.8 }) : lib.brass()),
    gold: prep(lib.gold()),
    steel: prep(lib.metal()),
    iron: prep(lib.metal({ tint: '#5a5c64' })),
    rust: prep(lib.rust()),
    canvas: prep(lib.fabric({ base: '#e2d5ae' })),
    cloth: prep(lib.fabric()),
    paper: prep(lib.paper()),
    paint: prep(lib.plain('#ffffff', { rough: 0.55 })),
    china: prep(lib.plain('#fdfbf4', { rough: 0.18 })),
    rubber: prep(lib.plain('#2a2a2e', { rough: 0.9 })),
  });
}

const std = (o: THREE.MeshStandardMaterialParameters, tile?: number) => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  if (tile) {
    // uv convention of the kit: texture coordinates in METRES, one texture tile = `tile` metres
    m.userData.metric = true;
    if (m.map) m.map.repeat.set(1 / tile, 1 / tile);
  }
  return m;
};
function makeFallback(k: MatKey): THREE.Material {
  const seed = [...k].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
  const woodMat = (base: [number, number, number], planks: number, rough = 0.62, o: { knots?: number; seam?: number } = {}) =>
    std({ map: propCanvas(512, 512, (c, w, h) => drawWood(c, w, h, seed, base, { planks, ...o })), roughness: rough }, TILE[k]);
  switch (k) {
    case 'teak': return woodMat([168, 108, 56], 5, 0.5, { knots: 2, seam: 3 });
    case 'oak': return woodMat([178, 138, 86], 6, 0.55, { knots: 3, seam: 3 });
    case 'pine': return woodMat([212, 178, 122], 6, 0.75, { knots: 5, seam: 3 });
    case 'mahogany': return woodMat([128, 58, 36], 4, 0.38, { knots: 1 });
    case 'deck': return woodMat([205, 170, 118], 8, 0.85, { seam: 3, knots: 1 });
    case 'darkwood': return woodMat([72, 46, 30], 4, 0.45);
    case 'staves':
      return std({ map: propCanvas(512, 512, (c, w, h) => {
        const r = rng(seed);
        const n = 14;
        for (let i = 0; i < n; i++) {
          const x0 = (i * w) / n;
          c.fillStyle = rgb([170, 125, 78], 0.8 + r() * 0.35);
          c.fillRect(x0, 0, w / n, h);
          for (let g = 0; g < 26; g++) {
            c.strokeStyle = rgb([100, 66, 36], 1, 0.08 + r() * 0.2);
            c.lineWidth = 0.7 + r() * 1.4;
            const x = x0 + r() * (w / n);
            c.beginPath();
            c.moveTo(x, 0);
            for (let y = 0; y <= h; y += 16) c.lineTo(x + Math.sin(y * 0.02 + g) * 1.4, y);
            c.stroke();
          }
          c.fillStyle = 'rgba(30,16,8,0.85)';
          c.fillRect(x0, 0, 3, h);
        }
      }), roughness: 0.7 });
    case 'brass':
    case 'gold': {
      const base: [number, number, number] = k === 'gold' ? [236, 176, 48] : [206, 156, 62];
      return std({
        map: propCanvas(256, 256, (c, w, h) => {
          const r = rng(seed);
          c.fillStyle = rgb(base);
          c.fillRect(0, 0, w, h);
          for (let x = 0; x < w; x++) { // brushed vertical streaks
            c.fillStyle = r() > 0.5 ? `rgba(255,236,170,${r() * 0.16})` : `rgba(70,36,6,${r() * 0.2})`;
            c.fillRect(x, 0, 1, h);
          }
          blotches(c, w, h, seed + 3, 14, 18, 52, 'rgba(120,70,20,A)', 0.3);
          blotches(c, w, h, seed + 5, 10, 14, 40, 'rgba(255,240,180,A)', 0.28);
        }),
        roughness: 0.3, metalness: PROP_ENV.metal, emissive: new THREE.Color(base[0] / 255, base[1] / 255, base[2] / 255).multiplyScalar(0.06),
      }, TILE[k]);
    }
    case 'steel':
      return std({ map: propCanvas(256, 256, (c, w, h) => {
        c.fillStyle = 'rgb(150,156,164)'; c.fillRect(0, 0, w, h);
        const r = rng(seed);
        for (let y = 0; y < h; y++) { c.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.14})` : `rgba(0,0,0,${r() * 0.16})`; c.fillRect(0, y, w, 1); }
        blotches(c, w, h, seed, 10, 20, 60, 'rgba(60,70,90,A)', 0.25);
      }), roughness: 0.38, metalness: PROP_ENV.metal }, TILE[k]);
    case 'iron':
      return std({ map: propCanvas(256, 256, (c, w, h) => {
        c.fillStyle = 'rgb(92,94,104)'; c.fillRect(0, 0, w, h);
        noiseFill(c, w, h, seed, 0.22, 2);
        blotches(c, w, h, seed + 1, 18, 8, 30, 'rgba(120,70,40,A)', 0.22);
        blotches(c, w, h, seed + 2, 10, 20, 50, 'rgba(255,255,255,A)', 0.07);
      }), roughness: 0.55, metalness: PROP_ENV.metal * 0.6 }, TILE[k]);
    case 'rust':
      return std({ map: propCanvas(256, 256, (c, w, h) => {
        c.fillStyle = 'rgb(120,58,30)'; c.fillRect(0, 0, w, h);
        noiseFill(c, w, h, seed, 0.3, 2);
        blotches(c, w, h, seed, 30, 6, 34, 'rgba(60,24,10,A)', 0.5);
        blotches(c, w, h, seed + 1, 22, 6, 28, 'rgba(210,120,50,A)', 0.4);
      }), roughness: 0.9 }, TILE[k]);
    case 'canvas':
      return std({ map: propCanvas(256, 256, (c, w, h) => {
        c.fillStyle = 'rgb(222,208,172)'; c.fillRect(0, 0, w, h);
        for (let i = 0; i < w; i += 3) { c.fillStyle = `rgba(90,70,40,${0.07 + ((i * 7) % 5) * 0.015})`; c.fillRect(i, 0, 1, h); c.fillRect(0, i, w, 1); }
        blotches(c, w, h, seed, 12, 20, 60, 'rgba(120,96,56,A)', 0.2);
      }), roughness: 0.95 }, TILE[k]);
    case 'rope':
      return std({ map: propCanvas(128, 128, (c, w, h) => {
        c.fillStyle = 'rgb(196,160,98)'; c.fillRect(0, 0, w, h);
        for (let i = -h; i < w + h; i += 16) { // diagonal strand twist
          c.fillStyle = 'rgba(70,44,16,0.55)';
          c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 6, 0); c.lineTo(i + 6 + h * 0.6, h); c.lineTo(i + h * 0.6, h); c.fill();
          c.fillStyle = 'rgba(255,230,160,0.32)';
          c.beginPath(); c.moveTo(i + 9, 0); c.lineTo(i + 12, 0); c.lineTo(i + 12 + h * 0.6, h); c.lineTo(i + 9 + h * 0.6, h); c.fill();
        }
        noiseFill(c, w, h, seed, 0.2, 1);
      }), roughness: 0.95 });
    case 'leather':
      return std({ map: propCanvas(256, 256, (c, w, h) => {
        c.fillStyle = 'rgb(120,74,44)'; c.fillRect(0, 0, w, h);
        noiseFill(c, w, h, seed, 0.32, 3);
        blotches(c, w, h, seed, 20, 10, 40, 'rgba(40,20,8,A)', 0.3);
        blotches(c, w, h, seed + 1, 16, 10, 36, 'rgba(210,150,100,A)', 0.2);
      }), roughness: 0.58 }, TILE[k]);
    case 'china': return std({ color: '#fdfbf4', roughness: 0.18 });
    case 'rubber': return std({ color: '#2a2a2e', roughness: 0.9 }, TILE[k]);
    case 'cloth':
      return std({ map: propCanvas(128, 128, (c, w, h) => {
        c.fillStyle = '#e6e6e6'; c.fillRect(0, 0, w, h);
        for (let i = 0; i < w; i += 2) { c.fillStyle = 'rgba(0,0,0,0.07)'; c.fillRect(i, 0, 1, h); c.fillRect(0, i, w, 1); }
      }), roughness: 0.95 }, TILE[k]);
    case 'paper':
      return std({ map: propCanvas(256, 256, (c, w, h) => { c.fillStyle = '#eee3c6'; c.fillRect(0, 0, w, h); noiseFill(c, w, h, seed, 0.1, 2); blotches(c, w, h, seed, 10, 20, 60, 'rgba(160,120,60,A)', 0.2); }), roughness: 0.92 }, TILE[k]);
    case 'glass':
    case 'glassWarm': {
      const warm = k === 'glassWarm';
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: propCanvas(64, 64, (c, w, h) => {
          const g = c.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, warm ? '#fff2b0' : '#6c92c6');
          g.addColorStop(0.45, warm ? '#ffcf68' : '#2c4268');
          g.addColorStop(1, warm ? '#ffb040' : '#1b2a48');
          c.fillStyle = g; c.fillRect(0, 0, w, h);
        }, { repeat: false }),
        emissive: new THREE.Color(warm ? '#ff9a2a' : '#1b3a6a'), emissiveIntensity: warm ? 0.9 : 0.25, roughness: 0.1,
      });
    }
    case 'paint':
    default:
      return std({ map: propCanvas(256, 256, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); blotches(c, w, h, seed, 40, 12, 70, 'rgba(0,0,0,A)', 0.07); blotches(c, w, h, seed + 1, 24, 12, 60, 'rgba(255,255,255,A)', 0.2); noiseFill(c, w, h, seed, 0.04, 2); }), roughness: 0.55 }, 0.9);
  }
}
/** the shared material for a key: bound kit material, else the cached fallback */
export function propMat(k: MatKey): THREE.Material {
  let m = bound[k] ?? matCache.get(k);
  if (!m) {
    m = makeFallback(k);
    matCache.set(k, m);
  }
  return m;
}

/** a material WITHOUT vertexColors, for hand-built meshes that have no colour attribute (a missing colour attribute renders black) */
const plainCache = new Map<string, THREE.Material>();
export function plainMat(k: MatKey): THREE.Material {
  let m = plainCache.get(k);
  if (!m) {
    const src = propMat(k) as THREE.MeshStandardMaterial;
    const c = src.clone();
    c.vertexColors = false;
    if (c.map) { c.map = c.map.clone(); c.map.needsUpdate = true; }
    plainCache.set(k, c);
    m = c;
  }
  return m;
}

// =====================================================================================================================
// the parts bag
// =====================================================================================================================
export interface Place {
  p?: [number, number, number];
  r?: [number, number, number];
  s?: number | [number, number, number];
}
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
function placeMatrix(pl?: Place, out = new THREE.Matrix4()) {
  if (!pl) return out.identity();
  const s = pl.s === undefined ? [1, 1, 1] : typeof pl.s === 'number' ? [pl.s, pl.s, pl.s] : pl.s;
  _e.set(pl.r?.[0] ?? 0, pl.r?.[1] ?? 0, pl.r?.[2] ?? 0);
  _q.setFromEuler(_e);
  return out.compose(new THREE.Vector3(...(pl.p ?? [0, 0, 0])), _q, new THREE.Vector3(s[0], s[1], s[2]));
}
export type PartMat = MatKey | THREE.Material;

export class Parts {
  private bins = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private stack: THREE.Matrix4[] = [];
  /** baked occlusion: darken towards the bottom (y0..y1 in model metres), min = the darkest factor */
  ao: { y0: number; y1: number; min: number } | null = { y0: 0, y1: 0.12, min: 0.72 };
  aoFn: ((x: number, y: number, z: number) => number) | null = null;
  castShadow = true;

  /** everything added in f is placed relative to `at` */
  group(at: Place, f: () => void) {
    this.stack.push(placeMatrix(at));
    f();
    this.stack.pop();
  }

  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, mat: PartMat = 'paint', at?: Place, o: { uv?: 'world' | 'native'; shade?: number } = {}) {
    const geo = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    const m = placeMatrix(at, _m.clone());
    for (let i = this.stack.length - 1; i >= 0; i--) m.premultiply(this.stack[i]);
    geo.applyMatrix4(m);
    const material = typeof mat === 'string' ? propMat(mat) : mat;
    const metric = !!material.userData.metric;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const nor = geo.attributes.normal as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    if (metric && o.uv !== 'native') {
      // box projection from the dominant normal axis: constant texel density whatever the part's size
      for (let i = 0; i < pos.count; i++) {
        const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (ay >= ax && ay >= az) uv.setXY(i, x, z);
        else if (ax >= az) uv.setXY(i, z, y);
        else uv.setXY(i, x, y);
      }
    }
    const col = new Float32Array(pos.count * 3);
    _c.set(color);
    const shade = o.shade ?? 1;
    for (let i = 0; i < pos.count; i++) {
      let k = shade;
      if (this.ao) k *= THREE.MathUtils.lerp(this.ao.min, 1, THREE.MathUtils.smoothstep(pos.getY(i), this.ao.y0, this.ao.y1));
      if (this.aoFn) k *= this.aoFn(pos.getX(i), pos.getY(i), pos.getZ(i));
      col[i * 3] = _c.r * k;
      col[i * 3 + 1] = _c.g * k;
      col[i * 3 + 2] = _c.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    let bin = this.bins.get(material.uuid);
    if (!bin) {
      bin = { mat: material, geos: [] };
      this.bins.set(material.uuid, bin);
    }
    bin.geos.push(geo);
    return geo;
  }

  /** bevelled box */
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, mat: PartMat = 'paint', at?: Place, r = 0.012) {
    const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
    return this.add(rr > 0.0004 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d), color, mat, at);
  }
  cyl(rt: number, rb: number, h: number, color: THREE.ColorRepresentation, mat: PartMat = 'paint', at?: Place, seg = 24) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, mat, at);
  }
  sph(r: number, color: THREE.ColorRepresentation, mat: PartMat = 'paint', at?: Place, ws = 20, hs = 14) {
    return this.add(new THREE.SphereGeometry(r, ws, hs), color, mat, at);
  }
  tor(R: number, r: number, color: THREE.ColorRepresentation, mat: PartMat = 'paint', at?: Place, seg = 32, tseg = 10) {
    return this.add(new THREE.TorusGeometry(R, r, tseg, seg), color, mat, at);
  }
  /** a profile [radius, y] turned around the y axis; sharp corners are kept crisp (profile split where the direction turns > 55 deg) */
  lathe(pts: [number, number][], color: THREE.ColorRepresentation, mat: PartMat = 'brass', at?: Place, seg = 32) {
    for (const g of latheGeos(pts, seg)) this.add(g, color, mat, at);
  }
  /** a cylinder (or cone) from a to b */
  rod(a: [number, number, number], b: [number, number, number], r: number, color: THREE.ColorRepresentation, mat: PartMat = 'iron', seg = 10, r2 = r) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va);
    const len = Math.max(1e-5, d.length());
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    return this.add(new THREE.CylinderGeometry(r2, r, len, seg), color, mat, { p: [mid.x, mid.y, mid.z], r: [e.x, e.y, e.z] });
  }
  /** a smooth tube through points. uvRepeat: how many texture repeats along the path (native UVs: for rope) */
  tube(pts: [number, number, number][], r: number, color: THREE.ColorRepresentation, mat: PartMat = 'iron', o: { segs?: number; radial?: number; closed?: boolean; at?: Place; twistPerM?: number } = {}) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), o.closed ?? false, 'centripetal');
    const g = new THREE.TubeGeometry(c, o.segs ?? Math.max(8, pts.length * 8), r, o.radial ?? 8, o.closed ?? false);
    if (o.twistPerM) {
      const len = c.getLength();
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len * o.twistPerM, uv.getY(i));
    }
    return this.add(g, color, mat, o.at, { uv: 'native' });
  }
  /** merge each material's geometry into one mesh and return the group */
  build(): THREE.Group {
    const out = new THREE.Group();
    for (const { mat, geos } of this.bins.values()) {
      const g = mergeGeometries(geos, false);
      if (!g) continue;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = this.castShadow;
      mesh.receiveShadow = true;
      out.add(mesh);
      for (const x of geos) x.dispose();
    }
    this.bins.clear();
    return out;
  }
}

/** profile -> crisp-creased lathe geometries */
export function latheGeos(pts: [number, number][], seg = 32): THREE.BufferGeometry[] {
  const groups: THREE.Vector2[][] = [[]];
  for (let i = 0; i < pts.length; i++) {
    const p = new THREE.Vector2(Math.max(0.0008, pts[i][0]), pts[i][1]); // never exactly on the axis: a zero-radius pole gives NaN tangents with the kit's anisotropic brass (whole frame black via bloom)
    groups[groups.length - 1].push(p);
    if (i > 0 && i < pts.length - 1) {
      const a = new THREE.Vector2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]).normalize();
      const b = new THREE.Vector2(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]).normalize();
      if (a.dot(b) < Math.cos((55 * Math.PI) / 180)) groups.push([p.clone()]);
    }
  }
  return groups.filter((g) => g.length > 1).map((g) => new THREE.LatheGeometry(g, seg));
}
export function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, n = 6): [number, number][] {
  const o: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return o;
}
export function roundRectShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export function extrudeShape(shape: THREE.Shape, depth: number, bevel = 0.006, bevelSeg = 2) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: bevelSeg, curveSegments: 12 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** a mesh in a group (moving bit): bake a Parts bag into a Group that can be posed */
export function bag(f: (p: Parts) => void, ao: Parts['ao'] = { y0: 0, y1: 0.12, min: 0.72 }) {
  const p = new Parts();
  p.ao = ao;
  f(p);
  return p.build();
}

// =====================================================================================================================
// the prop object contract
// =====================================================================================================================
export interface PropObj {
  name: string;
  group: THREE.Group;
  /** pose the moving bits for time t (seconds). Pure function of t. */
  update(t: number): void;
  /** approx height (m) of the prop, for framing */
  height: number;
}
export interface PropOpts {
  seed?: number;
  /** tint override for the main colour where it makes sense */
  color?: string;
  [k: string]: unknown;
}
const mk = (name: string, group: THREE.Group, height: number, update: (t: number) => void = () => {}): PropObj => ({ name, group, height, update });
const D2R = Math.PI / 180;
const ph = (a: THREE.Object3D, sx: number) => a.scale.setScalar(sx);
void ph;

// =====================================================================================================================
// painted faces (dials, labels, flags, signs)
// =====================================================================================================================
function labelFont(px: number, weight = 700) {
  return `${weight} ${px}px "Inter", "CapSans", sans-serif`;
}
export function dialTexture(kind: 'telegraph' | 'barometer' | 'compass' | 'clock' | 'pressure', size = 512) {
  return propCanvas(size, size, (c, w) => {
    const R = w / 2;
    c.translate(R, R);
    const disc = (r: number, f: string) => { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); };
    disc(R, kind === 'telegraph' ? '#16120f' : '#14110e');
    const face = c.createRadialGradient(-R * 0.2, -R * 0.25, R * 0.1, 0, 0, R);
    face.addColorStop(0, '#fffaf0');
    face.addColorStop(1, '#eadfc4');
    disc(R * 0.94, face as unknown as string);
    c.strokeStyle = '#1a1410';
    c.lineCap = 'butt';
    const tick = (a: number, r0: number, r1: number, lw: number) => {
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.stroke();
    };
    const text = (s: string, a: number, r: number, px: number, col = '#1a1410', rot = true) => {
      c.save();
      c.rotate(a);
      c.translate(r, 0);
      if (rot) c.rotate(Math.PI / 2);
      c.fillStyle = col;
      c.font = labelFont(px, 800);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(s, 0, 0);
      c.restore();
    };
    if (kind === 'telegraph') {
      // sector bands: ahead (right, green-ish ring) and astern (left, red), STOP on top
      const top = -Math.PI / 2;
      const band = (a0: number, a1: number, col: string) => { c.strokeStyle = col; c.lineWidth = R * 0.12; c.beginPath(); c.arc(0, 0, R * 0.8, top + a0, top + a1); c.stroke(); };
      band(8 * D2R, 140 * D2R, '#b9d3b0');
      band(-140 * D2R, -8 * D2R, '#e3b0a0');
      c.strokeStyle = '#1a1410';
      for (let a = -140; a <= 140; a += 10) tick(top + a * D2R, R * 0.68, R * (a % 30 === 0 ? 0.9 : 0.8), a % 30 === 0 ? 5 : 2.5);
      const lab: [string, number][] = [['STOP', 0], ['SLOW', 30], ['HALF', 70], ['FULL', 112], ['AHEAD', 134], ['SLOW', -30], ['HALF', -70], ['FULL', -112], ['ASTERN', -134]];
      for (const [s, a] of lab) text(s, top + a * D2R, R * (s === 'AHEAD' || s === 'ASTERN' ? 0.56 : 0.58), R * (s === 'STOP' ? 0.1 : 0.075), s === 'STOP' ? '#a82418' : '#1a1410');
      text('STAND BY', top + 52 * D2R, R * 0.43, R * 0.055);
      text('STAND BY', top - 52 * D2R, R * 0.43, R * 0.055);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.translate(R, R);
      c.fillStyle = '#1a1410';
      c.font = labelFont(R * 0.07, 800);
      c.textAlign = 'center';
      c.fillText('ENGINE ORDER', 0, R * 0.3);
    } else if (kind === 'clock') {
      for (let i = 0; i < 60; i++) tick((i / 60) * Math.PI * 2, R * (i % 5 ? 0.82 : 0.74), R * 0.88, i % 5 ? 2.5 : 6);
      for (let i = 1; i <= 12; i++) text(String(i), (i / 12) * Math.PI * 2 - Math.PI / 2, R * 0.62, R * 0.15, '#1a1410', false);
    } else if (kind === 'compass') {
      // 32-point compass card
      for (let i = 0; i < 32; i++) tick((i / 32) * Math.PI * 2, R * (i % 8 === 0 ? 0.3 : i % 4 === 0 ? 0.5 : 0.7), R * 0.88, i % 8 === 0 ? 5 : 2);
      for (let i = 0; i < 360; i += 10) tick(i * D2R, R * 0.8, R * 0.88, 1.5);
      const star = (a: number, long: number, col: string) => {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(Math.cos(a) * R * long, Math.sin(a) * R * long);
        c.lineTo(Math.cos(a + 0.18) * R * 0.1, Math.sin(a + 0.18) * R * 0.1);
        c.lineTo(Math.cos(a - 0.18) * R * 0.1, Math.sin(a - 0.18) * R * 0.1);
        c.fill();
      };
      for (let i = 0; i < 4; i++) star((i * Math.PI) / 2, 0.66, i === 0 ? '#b52418' : '#26201a');
      for (let i = 0; i < 4; i++) star((i * Math.PI) / 2 + Math.PI / 4, 0.4, '#6a5a40');
      text('N', -Math.PI / 2, R * 0.74, R * 0.13, '#b52418', true);
      text('E', 0, R * 0.74, R * 0.1);
      text('S', Math.PI / 2, R * 0.74, R * 0.1);
      text('W', Math.PI, R * 0.74, R * 0.1);
    } else if (kind === 'pressure') {
      for (let i = 0; i <= 20; i++) { const a = (-225 + i * 13.5) * D2R; tick(a, R * 0.7, R * (i % 5 ? 0.82 : 0.88), i % 5 ? 2.5 : 5); if (i % 5 === 0) text(String(i * 10), a, R * 0.58, R * 0.1, '#1a1410', false); }
      c.fillStyle = '#b52418';
      c.beginPath(); c.arc(0, 0, R * 0.82, (-45 + 0) * D2R, 45 * D2R); c.lineWidth = 6; c.strokeStyle = '#b52418'; c.stroke();
      text('STEAM', -Math.PI / 2, R * 0.38, R * 0.09, '#1a1410', false);
    } else {
      // aneroid barometer: weather words round the dial
      const words = ['STORMY', 'RAIN', 'CHANGE', 'FAIR', 'VERY DRY'];
      words.forEach((s, i) => text(s, (-210 + i * 60) * D2R, R * 0.68, R * 0.065, '#1a1410', true));
      for (let i = 0; i <= 40; i++) { const a = (-230 + i * 6.5) * D2R; tick(a, R * 0.76, R * (i % 5 ? 0.82 : 0.9), i % 5 ? 1.5 : 3); }
      for (let i = 0; i <= 8; i++) text(String(28 + i * 0.25), (-230 + i * 32.5) * D2R, R * 0.52, R * 0.06, '#5a3a20', true);
      text('BAROMETER', -Math.PI / 2, R * 0.28, R * 0.07, '#1a1410', false);
    }
  }, { repeat: false });
}

function labelTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  return propCanvas(w, h, draw, { repeat: false });
}
function plateMat(tex: THREE.Texture, o: { emissive?: number; rough?: number } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: o.rough ?? 0.5, vertexColors: false });
  if (o.emissive) { m.emissive = new THREE.Color('#ffffff'); m.emissiveMap = tex; m.emissiveIntensity = o.emissive; }
  return m;
}
const discMesh = (r: number, mat: THREE.Material, z = 0) => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), mat);
  m.position.z = z;
  return m;
};
const dampSwing = (t: number, t0: number, amp: number, w: number, k: number) => (t < t0 ? 0 : amp * Math.exp(-k * (t - t0)) * Math.sin(w * (t - t0)));

// =====================================================================================================================
// 1. ship's wheel on a pedestal
// =====================================================================================================================
export function shipWheel(o: PropOpts & { stand?: boolean; angle?: (t: number) => number } = {}): PropObj {
  const root = new THREE.Group();
  const wheel = bag((p) => {
    p.ao = null;
    p.tor(0.5, 0.042, '#ffffff', 'mahogany', undefined, 56, 12);
    p.tor(0.542, 0.012, '#ffffff', 'brass', undefined, 56, 8);
    p.tor(0.458, 0.012, '#ffffff', 'brass', undefined, 56, 8);
    // turned hub
    p.lathe([[0, -0.1], [0.11, -0.1], [0.13, -0.085], [0.12, -0.06], [0.085, -0.04], [0.09, -0.01], [0.15, 0.0], [0.15, 0.03], [0.1, 0.045], [0.075, 0.08], [0.04, 0.11], [0, 0.12]], '#ffffff', 'brass', { r: [Math.PI / 2, 0, 0] }, 40);
    for (let i = 0; i < 8; i++) {
      const at: Place = { r: [0, 0, (i * Math.PI) / 4] };
      p.lathe([[0, 0.1], [0.03, 0.1], [0.024, 0.14], [0.03, 0.2], [0.024, 0.28], [0.03, 0.38], [0.034, 0.46], [0.03, 0.54], [0.02, 0.58], [0.028, 0.62], [0.02, 0.66], [0.026, 0.69], [0.036, 0.76], [0.034, 0.83], [0.022, 0.87], [0.032, 0.9], [0.03, 0.935], [0, 0.95]], '#ffffff', 'mahogany', at, 14);
      p.lathe([[0.034, 0.675], [0.04, 0.68], [0.04, 0.705], [0.034, 0.71]], '#ffffff', 'brass', at, 14);
      p.lathe([[0.04, 0.74], [0.046, 0.745], [0.046, 0.76], [0.04, 0.765]], '#ffffff', 'brass', at, 14);
      p.add(new THREE.BoxGeometry(0.02, 0.06, 0.012), '#ffffff', 'brass', { p: [0, 0.5 + 0.03, 0.0], r: [0, 0, (i * Math.PI) / 4] }); // rim lug (hidden in rim)
    }
  });
  wheel.name = 'wheel';
  const stand = o.stand !== false;
  const body = bag((p) => {
    // shaft + gearbox behind, wooden pedestal
    p.cyl(0.035, 0.035, 0.4, '#ffffff', 'brass', { p: [0, 0, -0.23], r: [Math.PI / 2, 0, 0] }, 16);
    if (stand) {
      p.box(0.34, 0.3, 0.3, '#ffffff', 'mahogany', { p: [0, 0, -0.33] }, 0.04);
      p.box(0.36, 0.04, 0.32, '#ffffff', 'brass', { p: [0, 0.16, -0.33] }, 0.012);
      p.lathe([[0, -1.1], [0.26, -1.1], [0.27, -1.06], [0.22, -1.04], [0.2, -0.98], [0.15, -0.9], [0.14, -0.5], [0.17, -0.42], [0.17, -0.18], [0.2, -0.15], [0.2, -0.12], [0, -0.12]], '#ffffff', 'mahogany', { p: [0, 0, -0.33] }, 8);
      p.lathe([[0.23, -1.1], [0.23, -1.07]], '#ffffff', 'brass', { p: [0, 0, -0.33] }, 8);
      p.tor(0.15, 0.012, '#ffffff', 'brass', { p: [0, -0.6, -0.33], r: [Math.PI / 2, 0, 0] }, 8, 8);
    }
    // rudder indicator arc above
    p.cyl(0.05, 0.05, 0.02, '#ffffff', 'brass', { p: [0, 0, 0.02], r: [Math.PI / 2, 0, 0] }, 20);
  });
  root.add(wheel, body);
  const base = stand ? 1.1 : 0;
  root.position.y = base;
  const outer = new THREE.Group();
  outer.add(root);
  return mk('shipWheel', outer, base + 0.95, (t) => (wheel.rotation.z = o.angle ? o.angle(t) : 0));
}

// =====================================================================================================================
// 2. engine-order telegraph
// =====================================================================================================================
export function telegraph(o: PropOpts & { lever?: (t: number) => number } = {}): PropObj {
  const root = new THREE.Group();
  const body = bag((p) => {
    p.lathe([[0, 0], [0.25, 0], [0.26, 0.02], [0.24, 0.05], [0.18, 0.09], [0.12, 0.14], [0.085, 0.2], [0.07, 0.3], [0.075, 0.6], [0.065, 0.66], [0.085, 0.7], [0.07, 0.74], [0.1, 0.92], [0.11, 0.98], [0.09, 1.02], [0, 1.02]], '#ffffff', 'brass', undefined, 36);
    p.tor(0.088, 0.012, '#ffffff', 'brass', { p: [0, 0.4, 0], r: [Math.PI / 2, 0, 0] }, 24, 8);
    p.tor(0.082, 0.01, '#ffffff', 'brass', { p: [0, 0.2, 0], r: [Math.PI / 2, 0, 0] }, 24, 8);
    // the dial drum: a squat cylinder facing +z, brass bezel + glass
    p.cyl(0.305, 0.305, 0.11, '#ffffff', 'brass', { p: [0, 1.28, 0], r: [Math.PI / 2, 0, 0] }, 48);
    p.tor(0.3, 0.02, '#ffffff', 'brass', { p: [0, 1.28, 0.055] }, 48, 10);
    p.tor(0.255, 0.008, '#ffffff', 'brass', { p: [0, 1.28, 0.055] }, 48, 8);
    p.lathe([[0.08, 0.9], [0.09, 0.96], [0.12, 1.0], [0.2, 1.06], [0.15, 1.12], [0.06, 1.1]], '#ffffff', 'brass', undefined, 24);
    // brass feet bolts
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.78; p.cyl(0.012, 0.012, 0.014, '#ffffff', 'gold', { p: [Math.cos(a) * 0.2, 0.03, Math.sin(a) * 0.2] }, 8); }
  });
  const face = discMesh(0.275, plateMat(dialTexture('telegraph'), { rough: 0.3 }), 0.057);
  face.position.y = 1.28;
  const lever = new THREE.Group();
  lever.position.set(0, 1.28, 0.075);
  lever.add(bag((p) => {
    p.ao = null;
    p.box(0.04, 0.36, 0.022, '#ffffff', 'gold', { p: [0, 0.12, 0] }, 0.008);
    p.lathe([[0, 0.3], [0.03, 0.3], [0.045, 0.34], [0.04, 0.4], [0.02, 0.45], [0, 0.46]], '#ffffff', 'gold', { p: [0, 0, 0] }, 16);
    p.add(new THREE.ConeGeometry(0.03, 0.06, 4), '#ffffff', 'gold', { p: [0, 0.22, 0.0] });
    p.cyl(0.05, 0.05, 0.03, '#ffffff', 'brass', { r: [Math.PI / 2, 0, 0] }, 20);
    p.cyl(0.02, 0.02, 0.04, '#ffffff', 'iron', { p: [0, 0, 0.01], r: [Math.PI / 2, 0, 0] }, 12);
  }));
  root.add(body, face, lever);
  return mk('telegraph', root, 1.6, (t) => (lever.rotation.z = -(o.lever ? o.lever(t) : 0)));
}

// =====================================================================================================================
// 3. ship's bell
// =====================================================================================================================
export function shipBell(o: PropOpts & { ringAt?: number[] } = {}): PropObj {
  const root = new THREE.Group();
  const frame = bag((p) => {
    p.ao = null;
    // wall bracket: wooden back plate + brass arm + hanger
    p.box(0.3, 0.55, 0.04, '#ffffff', 'mahogany', { p: [0, 0.05, -0.2] }, 0.015);
    p.box(0.07, 0.07, 0.4, '#ffffff', 'brass', { p: [0, 0.37, -0.01] }, 0.012);
    p.box(0.26, 0.05, 0.05, '#ffffff', 'brass', { p: [0, 0.4, 0.14] }, 0.01);
    p.cyl(0.018, 0.018, 0.34, '#ffffff', 'brass', { p: [0, 0.4, 0.14], r: [0, 0, Math.PI / 2] }, 12);
    p.sph(0.03, '#ffffff', 'brass', { p: [0.17, 0.4, 0.14] }, 12, 8);
    p.sph(0.03, '#ffffff', 'brass', { p: [-0.17, 0.4, 0.14] }, 12, 8);
  });
  const swing = new THREE.Group();
  swing.position.set(0, 0.4, 0.14);
  const bell = bag((p) => {
    p.ao = null;
    const prof: [number, number][] = [[0, 0], [0.04, -0.01], [0.05, -0.04], [0.09, -0.07], [0.1, -0.1], [0.12, -0.17], [0.14, -0.23], [0.17, -0.3], [0.21, -0.35], [0.235, -0.38], [0.24, -0.395], [0.225, -0.4], [0.2, -0.385], [0.17, -0.36], [0.12, -0.3], [0.1, -0.2], [0.07, -0.12], [0.0, -0.09]];
    p.lathe(prof, '#ffffff', 'gold', undefined, 40);
    p.tor(0.21, 0.01, '#ffffff', 'gold', { p: [0, -0.37, 0], r: [Math.PI / 2, 0, 0] }, 36, 8);
    p.tor(0.168, 0.008, '#ffffff', 'gold', { p: [0, -0.3, 0], r: [Math.PI / 2, 0, 0] }, 36, 8);
    p.lathe([[0.03, 0.05], [0.04, 0.03], [0.05, 0.0]], '#ffffff', 'brass', undefined, 12);
    p.box(0.014, 0.09, 0.014, '#ffffff', 'brass', { p: [0, 0.07, 0] }, 0.003);
    p.add(new THREE.SphereGeometry(0.03, 12, 8), '#ffffff', 'brass', { p: [0, 0.12, 0] });
  });
  const clap = new THREE.Group();
  clap.position.set(0, -0.08, 0);
  clap.add(bag((p) => {
    p.ao = null;
    p.cyl(0.006, 0.006, 0.26, '#ffffff', 'iron', { p: [0, -0.13, 0] }, 8);
    p.sph(0.032, '#ffffff', 'iron', { p: [0, -0.285, 0] }, 14, 10);
  }));
  swing.add(bell, clap);
  root.add(frame, swing);
  const rings = o.ringAt ?? [];
  return mk('shipBell', root, 0.8, (t) => {
    let a = 0, c = 0;
    for (const r0 of rings) { a += dampSwing(t, r0, 0.28, 11, 2.2); c += dampSwing(t, r0 + 0.04, 0.5, 14, 2.6); }
    swing.rotation.x = a;
    clap.rotation.x = c;
  });
}

// =====================================================================================================================
// 4. barometer, 5. binnacle (compass), 6. pressure gauge
// =====================================================================================================================
export function barometer(): PropObj {
  const root = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.13, -0.38); s.lineTo(0.13, -0.38); s.lineTo(0.14, -0.2); s.lineTo(0.14, 0.12);
  s.quadraticCurveTo(0.2, 0.2, 0.14, 0.27); s.lineTo(0.0, 0.42); s.lineTo(-0.14, 0.27);
  s.quadraticCurveTo(-0.2, 0.2, -0.14, 0.12); s.lineTo(-0.14, -0.2); s.closePath();
  const wood = bag((p) => {
    p.ao = null;
    p.add(extrudeShape(s, 0.035, 0.008), '#ffffff', 'mahogany', { p: [0, 0, 0] });
    p.tor(0.118, 0.014, '#ffffff', 'brass', { p: [0, 0.14, 0.03] }, 40, 10);
    p.tor(0.1, 0.006, '#ffffff', 'brass', { p: [0, 0.14, 0.028] }, 40, 8);
    // thermometer: brass channel, glass tube, red column
    p.box(0.036, 0.3, 0.014, '#ffffff', 'brass', { p: [0, -0.18, 0.03] }, 0.004);
    p.box(0.012, 0.27, 0.01, '#f4efe0', 'paper', { p: [0, -0.18, 0.04] }, 0.003);
    p.box(0.006, 0.16, 0.008, '#c82418', 'paper', { p: [0, -0.23, 0.047] }, 0.002);
    p.sph(0.022, '#c82418', 'paper', { p: [0, -0.35, 0.044] }, 12, 8);
    p.sph(0.014, '#ffffff', 'gold', { p: [0, 0.4, 0.0] }, 12, 8);
    p.box(0.1, 0.014, 0.012, '#ffffff', 'brass', { p: [0, 0.285, 0.03] }, 0.003);
  });
  const face = discMesh(0.098, plateMat(dialTexture('barometer'), { rough: 0.3 }), 0.034);
  face.position.y = 0.14;
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.085, 0.003), new THREE.MeshStandardMaterial({ color: '#16110e' }));
  needle.position.set(0, 0.14, 0.037);
  needle.rotation.z = 0.5;
  root.add(wood, face, needle);
  return mk('barometer', root, 0.85);
}

export function binnacle(): PropObj {
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.lathe([[0, 0], [0.2, 0], [0.21, 0.02], [0.19, 0.04], [0.15, 0.06], [0.14, 0.3], [0.15, 0.34], [0.14, 0.38], [0.135, 0.72], [0.17, 0.76], [0.17, 0.82], [0.15, 0.85], [0, 0.85]], '#ffffff', 'mahogany', undefined, 8);
    p.lathe([[0.21, 0.0], [0.215, 0.012]], '#ffffff', 'brass', undefined, 8);
    // doors with brass handles in the column
    p.box(0.1, 0.3, 0.014, '#ffffff', 'brass', { p: [0, 0.5, 0.15] }, 0.004);
    p.box(0.08, 0.26, 0.012, '#ffffff', 'mahogany', { p: [0, 0.5, 0.158] }, 0.004);
    p.sph(0.014, '#ffffff', 'brass', { p: [0.03, 0.5, 0.168] }, 10, 8);
    // brass bowl and dome hood with a window
    p.lathe([[0.0, 0.84], [0.18, 0.84], [0.2, 0.87], [0.2, 0.92], [0.18, 0.95], [0.16, 0.95], [0.16, 0.94]], '#ffffff', 'brass', undefined, 36);
    p.lathe([[0.18, 0.95], [0.2, 1.0], [0.18, 1.06], [0.15, 1.12], [0.09, 1.19], [0.04, 1.23], [0.0, 1.24]], '#ffffff', 'brass', undefined, 36);
    p.sph(0.025, '#ffffff', 'gold', { p: [0, 1.25, 0] }, 12, 8);
    // quadrantal correctors on arms
    for (const sd of [-1, 1]) {
      p.rod([sd * 0.2, 0.9, 0], [sd * 0.32, 0.9, 0], 0.012, '#ffffff', 'brass', 8);
      p.sph(0.085, '#ffffff', 'iron', { p: [sd * 0.4, 0.9, 0] }, 22, 16);
      p.box(0.1, 0.16, 0.1, '#ffffff', 'brass', { p: [sd * 0.14, 1.04, 0.0] }, 0.012);
      p.cyl(0.036, 0.036, 0.09, '#ffffff', 'glassWarm', { p: [sd * 0.14, 1.04, 0.052], r: [Math.PI / 2, 0, 0] }, 14);
    }
  }));
  const card = discMesh(0.152, plateMat(dialTexture('compass'), { rough: 0.4 }), 0);
  card.rotation.x = -Math.PI / 2;
  card.rotation.z = 0.0;
  card.position.set(0, 0.96, 0);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.155, 40), new THREE.MeshStandardMaterial({ color: '#c8e0ff', roughness: 0.05, emissive: '#223a66', emissiveIntensity: 0.3, transparent: true, opacity: 0.28, depthWrite: false }));
  glass.rotation.x = -Math.PI / 2;
  glass.position.set(0, 0.985, 0);
  glass.layers.set(1);
  root.add(card, glass);
  return mk('binnacle', root, 1.3);
}

export function pressureGauge(): PropObj {
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.ao = null;
    p.lathe([[0, -0.02], [0.14, -0.02], [0.15, 0.0], [0.15, 0.04], [0.14, 0.05], [0.13, 0.05], [0, 0.05]], '#ffffff', 'brass', { r: [Math.PI / 2, 0, 0] }, 40);
    p.tor(0.138, 0.014, '#ffffff', 'brass', { p: [0, 0, 0.05] }, 40, 10);
    p.cyl(0.03, 0.03, 0.12, '#ffffff', 'brass', { p: [0, -0.2, -0.0], r: [0, 0, 0] }, 16);
    p.lathe([[0.03, -0.14], [0.04, -0.16], [0.04, -0.2], [0.05, -0.22], [0.05, -0.26], [0.03, -0.27]], '#ffffff', 'brass', undefined, 16);
  }));
  const face = discMesh(0.125, plateMat(dialTexture('pressure'), { rough: 0.3 }), 0.052);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.1, 0.003), new THREE.MeshStandardMaterial({ color: '#b3201a' }));
  needle.position.set(0, 0, 0.055);
  needle.geometry.translate(0, 0.04, 0);
  needle.rotation.z = -0.6;
  root.add(face, needle);
  return mk('pressureGauge', root, 0.55, (t) => (needle.rotation.z = -0.6 + 0.02 * Math.sin(t * 9)));
}

// =====================================================================================================================
// 7. life ring
// =====================================================================================================================
export function lifeRing(o: PropOpts & { name?: string } = {}): PropObj {
  const root = new THREE.Group();
  const tex = propCanvas(512, 64, (c, w, h) => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      c.fillStyle = i % 2 ? '#f6f1e4' : '#d12a1c';
      c.fillRect((i * w) / n, 0, w / n + 1, h);
    }
    const r = rng(5);
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(60,30,10,${r() * 0.07})`; c.fillRect(r() * w, r() * h, 3 + r() * 14, 1 + r() * 2); }
  });
  const ringMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.075, 18, 56), ringMat);
  ring.castShadow = true;
  const rope = bag((p) => {
    p.ao = null;
    // grab rope: four swags
    for (let i = 0; i < 4; i++) {
      const a0 = (i * Math.PI) / 2 + 0.3;
      const a1 = a0 + 1.05;
      const pts: [number, number, number][] = [];
      for (let k = 0; k <= 8; k++) {
        const a = a0 + ((a1 - a0) * k) / 8;
        const sag = Math.sin((k / 8) * Math.PI) * 0.05;
        pts.push([Math.cos(a) * (0.4 + sag), Math.sin(a) * (0.4 + sag), 0.0]);
      }
      p.tube(pts, 0.007, '#ffffff', 'rope', { segs: 30, radial: 6, twistPerM: 40 });
      p.sph(0.012, '#ffffff', 'rope', { p: pts[0] }, 8, 6);
      p.sph(0.012, '#ffffff', 'rope', { p: pts[8] }, 8, 6);
    }
    p.box(0.1, 0.04, 0.01, '#ffffff', 'brass', { p: [0, 0.31, 0.078] }, 0.003);
  });
  root.add(ring, rope);
  root.add(bag((p) => { p.ao = null; p.box(0.05, 0.05, 0.03, '#ffffff', 'iron', { p: [0, 0.4, -0.08] }, 0.005); }));
  const g = new THREE.Group();
  g.add(root);
  root.position.y = 0.45;
  return mk('lifeRing', g, 0.95);
}

// =====================================================================================================================
// 8. deck chair (steamer chair)
// =====================================================================================================================
export function deckChair(o: PropOpts & { reclined?: number } = {}): PropObj {
  const root = bag((p) => {
    const W = 0.55;
    const hw = W / 2;
    const slat = (a: [number, number], b: [number, number], n: number, ww = 0.045) => {
      const dy = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dy, dz);
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n;
        p.box(W, 0.012, len / n - 0.008 + (ww - 0.045), '#ffffff', 'teak', { p: [0, a[0] + dy * k, a[1] + dz * k], r: [Math.atan2(dy, dz) * -1, 0, 0] }, 0.004);
      }
    };
    // side profile points (y, z)
    const F: [number, number] = [0.34, 0.68]; // foot-rest end
    const S1: [number, number] = [0.27, 0.32];
    const S2: [number, number] = [0.2, -0.12];
    const B: [number, number] = [0.84, -0.52];
    for (const sd of [-1, 1]) {
      const x = sd * (hw + 0.016);
      // main frame: foot -> seat front -> seat rear -> back top
      p.tube([[x, F[0], F[1]], [x, S1[0], S1[1]], [x, S2[0], S2[1]], [x, B[0], B[1]]], 0.017, '#ffffff', 'oak', { segs: 40, radial: 8 });
      p.rod([x, S1[0], S1[1]], [x, 0.0, 0.2], 0.018, '#ffffff', 'oak', 8);
      p.rod([x, S2[0], S2[1]], [x, 0.0, -0.3], 0.018, '#ffffff', 'oak', 8);
      p.rod([x, 0.45, 0.2 + 0.0], [x, 0.46, -0.36], 0.014, '#ffffff', 'oak', 8); // arm rest
      p.rod([x, S1[0] + 0.12, S1[1] - 0.03], [x, 0.46, 0.2], 0.014, '#ffffff', 'oak', 8);
      p.box(0.05, 0.02, 0.2, '#ffffff', 'oak', { p: [x, 0.47, 0.16] }, 0.008);
      p.sph(0.014, '#ffffff', 'brass', { p: [x + sd * 0.012, S1[0], S1[1]] }, 8, 6);
      p.sph(0.014, '#ffffff', 'brass', { p: [x + sd * 0.012, S2[0], S2[1]] }, 8, 6);
    }
    slat(F, S1, 6);
    slat(S1, S2, 9);
    slat(S2, B, 13);
    // headrest rail and crossbars
    p.rod([-hw - 0.02, B[0], B[1]], [hw + 0.02, B[0], B[1]], 0.014, '#ffffff', 'oak', 8);
    p.rod([-hw - 0.02, 0.0, 0.2], [hw + 0.02, 0.0, 0.2], 0.012, '#ffffff', 'oak', 8);
    p.rod([-hw - 0.02, 0.0, -0.3], [hw + 0.02, 0.0, -0.3], 0.012, '#ffffff', 'oak', 8);
  });
  return mk('deckChair', new THREE.Group().add(root) as THREE.Group, 0.9);
}

// =====================================================================================================================
// 9. lantern
// =====================================================================================================================
export function lantern(o: PropOpts & { light?: boolean; flicker?: number } = {}): PropObj {
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.ao = null;
    p.lathe([[0, 0], [0.09, 0], [0.1, 0.012], [0.095, 0.03], [0.08, 0.05], [0.075, 0.07], [0.0, 0.07]], '#ffffff', 'brass', undefined, 24);
    p.cyl(0.07, 0.07, 0.2, '#ffffff', 'glassWarm', { p: [0, 0.17, 0] }, 24);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      p.rod([Math.cos(a) * 0.075, 0.07, Math.sin(a) * 0.075], [Math.cos(a) * 0.075, 0.27, Math.sin(a) * 0.075], 0.006, '#ffffff', 'brass', 6);
    }
    p.tor(0.074, 0.006, '#ffffff', 'brass', { p: [0, 0.2, 0], r: [Math.PI / 2, 0, 0] }, 20, 6);
    p.lathe([[0.08, 0.27], [0.09, 0.275], [0.085, 0.29], [0.055, 0.32], [0.04, 0.33], [0.045, 0.345], [0.025, 0.36], [0.03, 0.37], [0.0, 0.375]], '#ffffff', 'brass', undefined, 24);
    p.tor(0.045, 0.006, '#ffffff', 'brass', { p: [0, 0.4, 0] }, 20, 6);
    p.rod([0.045, 0.395, 0], [0.06, 0.37, 0], 0.005, '#ffffff', 'brass', 6);
    p.rod([-0.045, 0.395, 0], [-0.06, 0.37, 0], 0.005, '#ffffff', 'brass', 6);
  }));
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff3c0' }));
  flame.scale.set(0.7, 1.3, 0.7);
  flame.position.y = 0.15;
  flame.layers.set(1);
  root.add(flame);
  let pl: THREE.PointLight | null = null;
  if (o.light) {
    pl = new THREE.PointLight('#ffb050', 3.2, 6, 1.6);
    pl.position.y = 0.17;
    root.add(pl);
  }
  return mk('lantern', root, 0.45, (t) => {
    const f = 1 + (o.flicker ?? 0.08) * (Math.sin(t * 17) * 0.5 + Math.sin(t * 29.3 + 1.2) * 0.5);
    flame.scale.set(0.7, 1.3 * f, 0.7);
    if (pl) pl.intensity = 3.2 * f;
  });
}

// =====================================================================================================================
// 10. crates, barrels, rope coil
// =====================================================================================================================
export function crate(o: PropOpts & { w?: number; h?: number; d?: number; label?: string } = {}): PropObj {
  const w = o.w ?? 0.6, h = o.h ?? 0.46, d = o.d ?? 0.46;
  const r = rng(o.seed ?? 3);
  const g = bag((p) => {
    const bat = 0.05, t = 0.018;
    const faces = (dx: number, dy: number, dz: number, axis: 'x' | 'y' | 'z') => {
      void dx; void dy; void dz; void axis;
    };
    void faces;
    // panel boards: three on each of the 4 side faces + top
    const nb = 3;
    const tints = ['#f4e4c4', '#ead6af', '#f7ebd0'];
    for (const sz of [-1, 1]) {
      for (let i = 0; i < nb; i++) {
        const bh = (h - 0.002) / nb;
        p.box(w, bh - 0.006, t, tints[(i + (sz > 0 ? 1 : 0)) % 3], 'pine', { p: [0, bh * (i + 0.5) - h / 2 + h / 2, sz * (d / 2 - t / 2)] }, 0.004);
      }
    }
    for (const sx of [-1, 1])
      for (let i = 0; i < nb; i++) {
        const bh = h / nb;
        p.box(t, bh - 0.006, d - 2 * t, tints[(i + 2) % 3], 'pine', { p: [sx * (w / 2 - t / 2), bh * (i + 0.5), 0] }, 0.004);
      }
    for (let i = 0; i < 4; i++) p.box(w - 2 * t, t, d / 4 - 0.006, tints[i % 3], 'pine', { p: [0, h - t / 2, -d / 2 + t + (i + 0.5) * ((d - 2 * t) / 4)] }, 0.004);
    p.box(w - 2 * t, t, d - 2 * t, '#d9c49a', 'pine', { p: [0, t / 2, 0] }, 0.004);
    // corner battens (darker), and cross braces on the front/back
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(bat, h, bat, '#c9ab7a', 'pine', { p: [sx * (w / 2 - bat / 2 + 0.004), h / 2, sz * (d / 2 - bat / 2 + 0.004)] }, 0.006);
    for (const sx of [-1, 1]) for (const sy of [0, 1]) p.box(bat, bat * 0.6, d, '#c9ab7a', 'pine', { p: [sx * (w / 2 - bat / 2 + 0.004), sy ? h - bat * 0.3 : bat * 0.3, 0] }, 0.005);
    for (const sz of [-1, 1]) {
      const len = Math.hypot(w - 0.1, h - 0.06);
      p.box(len, bat * 0.8, 0.012, '#c9ab7a', 'pine', { p: [0, h / 2, sz * (d / 2 + 0.006)], r: [0, 0, Math.atan2(h - 0.06, w - 0.1)] }, 0.004);
    }
    // nails
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) for (const sy of [0.12, 0.88]) p.cyl(0.006, 0.006, 0.006, '#4a4038', 'iron', { p: [sx * (w / 2 - 0.025), h * sy, sz * (d / 2 + 0.003)], r: [Math.PI / 2, 0, 0] }, 6);
    void r;
  });
  const lab = new THREE.Mesh(
    new THREE.PlaneGeometry(0.2, 0.12),
    plateMat(labelTexture(256, 154, (c, ww, hh) => {
      c.fillStyle = '#efe2c0'; c.fillRect(0, 0, ww, hh);
      c.strokeStyle = '#7a1a10'; c.lineWidth = 6; c.strokeRect(5, 5, ww - 10, hh - 10);
      c.fillStyle = '#7a1a10'; c.font = labelFont(26, 900); c.textAlign = 'center';
      c.fillText(o.label ?? 'FRAGILE', ww / 2, 56); c.font = labelFont(18, 700); c.fillText('THIS SIDE UP', ww / 2, 90);
      c.font = labelFont(34, 900); c.fillText('↑↑', ww / 2, 130);
    })),
  );
  lab.position.set(0.03, h * 0.5, d / 2 + 0.0095);
  const root = new THREE.Group();
  root.add(g, lab);
  return mk('crate', root, h);
}

export function barrel(o: PropOpts = {}): PropObj {
  const H = 0.74;
  const rad = (y: number) => 0.205 + 0.065 * Math.sin((y / H) * Math.PI);
  const root = new THREE.Group();
  const body = bag((p) => {
    const prof: [number, number][] = [];
    for (let i = 0; i <= 14; i++) { const y = (i / 14) * H; prof.push([rad(y), y]); }
    prof.unshift([0.0, 0.0], [rad(0) - 0.012, 0.0]);
    prof.push([rad(H) - 0.012, H], [0.0, H - 0.018]);
    p.lathe(prof, '#ffffff', 'staves', undefined, 28);
    for (const y of [0.06, 0.2, 0.52, 0.68]) p.tor(rad(y) + 0.003, 0.009, '#ffffff', 'iron', { p: [0, y, 0], r: [Math.PI / 2, 0, 0] }, 32, 8);
    p.lathe([[0.0, H - 0.015], [rad(H) - 0.012, H - 0.015], [rad(H) - 0.012, H - 0.026], [0, H - 0.026]], '#d8b982', 'oak', undefined, 28);
    p.cyl(0.02, 0.02, 0.01, '#ffffff', 'iron', { p: [0.0, 0.37, rad(0.37) + 0.003], r: [Math.PI / 2, 0, 0] }, 12);
  });
  root.add(body);
  return mk('barrel', root, H);
}

export function ropeCoil(o: PropOpts & { turns?: number } = {}): PropObj {
  const n = o.turns ?? 4;
  return mk('ropeCoil', bag((p) => {
    p.ao = null;
    const pts: [number, number, number][] = [];
    const seg = n * 18;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * n * Math.PI * 2;
      const rr = 0.32 - 0.25 * (i / seg);
      pts.push([Math.cos(a) * rr, 0.02 + 0.006 * Math.sin(a * 3) + (i / seg) * 0.03, Math.sin(a) * rr]);
    }
    p.tube(pts, 0.022, '#ffffff', 'rope', { segs: seg * 2, radial: 8, twistPerM: 18 });
    // tail leading off, with a whipped end
    const tail: [number, number, number][] = [pts[0], [0.38, 0.02, 0.1], [0.55, 0.02, 0.32], [0.62, 0.022, 0.52]];
    p.tube(tail, 0.022, '#ffffff', 'rope', { segs: 24, radial: 8, twistPerM: 18 });
    p.sph(0.024, '#e8d6a8', 'rope', { p: [0.62, 0.022, 0.52] }, 8, 6);
  }), 0.1);
}

// =====================================================================================================================
// 11. clapperboard
// =====================================================================================================================
export function clapperboard(o: PropOpts & { clapAt?: number; title?: string } = {}): PropObj {
  const root = new THREE.Group();
  const W = 0.34, H = 0.26;
  const slate = new THREE.Mesh(
    new RoundedBoxGeometry(W, H, 0.022, 2, 0.006),
    [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? plateMat(labelTexture(512, 384, (c, w, h) => {
      c.fillStyle = '#17171a'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#f2f2f2'; c.lineWidth = 4;
      const rows = [0, 0.22, 0.44, 0.62, 0.8, 1];
      rows.forEach((y) => { c.beginPath(); c.moveTo(14, 14 + y * (h - 28)); c.lineTo(w - 14, 14 + y * (h - 28)); c.stroke(); });
      c.beginPath(); c.moveTo(w * 0.5, 14 + 0.44 * (h - 28)); c.lineTo(w * 0.5, h - 14); c.stroke();
      c.beginPath(); c.moveTo(w * 0.75, 14 + 0.44 * (h - 28)); c.lineTo(w * 0.75, h - 14); c.stroke();
      c.strokeRect(14, 14, w - 28, h - 28);
      c.fillStyle = '#f2f2f2'; c.font = labelFont(26, 800); c.textAlign = 'left';
      c.fillText('PROD.', 24, 14 + 0.22 * (h - 28) * 0.8); c.fillText('DIRECTOR', 24, 14 + 0.44 * (h - 28) * 0.9);
      c.fillText('SCENE', 24, 14 + 0.62 * (h - 28) * 0.98); c.fillText('ROLL', w * 0.5 + 10, 14 + 0.62 * (h - 28) * 0.98); c.fillText('TAKE', w * 0.75 + 10, 14 + 0.62 * (h - 28) * 0.98);
      c.font = labelFont(34, 900); c.fillText(o.title ?? 'ALMOST HISTORY', 140, 14 + 0.22 * (h - 28) * 0.78);
      c.font = '700 54px "Comic Sans MS", cursive'; c.fillStyle = '#f7f0d0'; c.fillText('1912', 40, 270); c.fillText('A', w * 0.5 + 40, 270); c.fillText('7', w * 0.75 + 40, 270);
    }), { rough: 0.9 }) : new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.6 }))),
  );
  slate.castShadow = true;
  const stripeTex = propCanvas(256, 48, (c, w, h) => {
    c.fillStyle = '#17171a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f2f2f2';
    for (let i = -2; i < 8; i++) { c.beginPath(); c.moveTo(i * 44, h); c.lineTo(i * 44 + 22, h); c.lineTo(i * 44 + 22 + h * 0.7, 0); c.lineTo(i * 44 + h * 0.7, 0); c.fill(); }
  }, { repeat: false });
  const stickMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.6 });
  const stick = (z: number) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new RoundedBoxGeometry(W, 0.045, 0.02, 2, 0.005), [dark, dark, dark, dark, stickMat, dark]);
    m.position.set(W / 2, 0.0225, 0);
    m.castShadow = true;
    g.add(m);
    g.position.set(-W / 2, H / 2 + z, 0.0);
    return g;
  };
  const arm = stick(0.0);
  arm.position.set(-W / 2, H / 2 + 0.002, 0.012);
  const fixed = new THREE.Group();
  const f = stick(0);
  f.position.set(-W / 2, H / 2 + 0.0, -0.012);
  fixed.add(f);
  const hinge = bag((p) => { p.ao = null; p.cyl(0.011, 0.011, 0.05, '#ffffff', 'iron', { p: [-W / 2, H / 2, 0], r: [Math.PI / 2, 0, 0] }, 12); });
  root.add(slate, arm, fixed, hinge);
  root.position.y = 0.0;
  const clapAt = o.clapAt ?? 1.0;
  return mk('clapperboard', root, 0.4, (t) => {
    // opens 28 deg, snaps shut at clapAt, tiny bounce
    let a = 0.5;
    const k = t - (clapAt - 0.09);
    if (k > 0) a = k < 0.09 ? 0.5 * (1 - (k / 0.09) ** 2) : Math.max(0, 0.06 * Math.exp(-(k - 0.09) * 30) * Math.sin((k - 0.09) * 60));
    arm.rotation.z = a;
  });
}

// =====================================================================================================================
// 12. steamer trunk
// =====================================================================================================================
export function trunk(o: PropOpts & { color?: string; stickers?: boolean } = {}): PropObj {
  const col = o.color ?? '#a8744a';
  const W = 0.9, H = 0.46, D = 0.52;
  const r = rng(o.seed ?? 9);
  const body = bag((p) => {
    p.box(W, H * 0.62, D, col, 'leather', { p: [0, H * 0.31, 0] }, 0.02);
    // domed lid: half cylinder along x
    const lid = new THREE.CylinderGeometry(D / 2, D / 2, W - 0.004, 28, 1, false, 0, Math.PI);
    p.add(lid, col, 'leather', { p: [0, H * 0.62, 0], r: [0, 0, Math.PI / 2] , s: [1, 1, 0.6] });
    // wooden slat bands + brass corners
    for (const x of [-0.3, 0, 0.3]) {
      p.box(0.05, H * 0.62 + 0.004, D + 0.008, '#a8743c', 'oak', { p: [x, H * 0.31, 0] }, 0.01);
      const bandPts: [number, number, number][] = [];
      for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; bandPts.push([x, H * 0.62 + Math.sin(a) * (D / 2) * 0.6 + 0.004, Math.cos(a) * (D / 2 + 0.004)]); }
      p.tube(bandPts, 0.011, '#a8743c', 'oak', { segs: 24, radial: 6 });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      p.box(0.06, 0.06, 0.06, '#ffffff', 'brass', { p: [sx * (W / 2 - 0.02), 0.03, sz * (D / 2 - 0.02)] }, 0.01);
      p.sph(0.016, '#ffffff', 'brass', { p: [sx * (W / 2 + 0.002), H * 0.62 - 0.02, sz * (D / 2 - 0.04)] }, 8, 6);
    }
    // lock plate, hasp and handles
    p.box(0.1, 0.075, 0.01, '#ffffff', 'brass', { p: [0, H * 0.58, D / 2 + 0.004] }, 0.004);
    p.box(0.02, 0.03, 0.012, '#2a1c10', 'iron', { p: [0, H * 0.58, D / 2 + 0.01] }, 0.002);
    for (const sx of [-1, 1]) {
      p.tube([[sx * (W / 2 + 0.002), 0.2, -0.1], [sx * (W / 2 + 0.04), 0.2, -0.08], [sx * (W / 2 + 0.04), 0.2, 0.08], [sx * (W / 2 + 0.002), 0.2, 0.1]], 0.008, '#4a3426', 'leather', { segs: 20, radial: 6 });
    }
    // feet
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.sph(0.02, '#ffffff', 'brass', { p: [sx * (W / 2 - 0.05), 0.0, sz * (D / 2 - 0.05)] }, 8, 6);
    void r;
  });
  const root = new THREE.Group();
  root.add(body);
  if (o.stickers !== false) {
    const labels: [string, string, number, number][] = [['#d8c27a', 'SOUTHAMPTON', 0.2, -0.22], ['#c43a2c', 'NEW YORK', -0.15, -0.0], ['#2d5fa0', 'FIRST CLASS', 0.3, 0.2], ['#e8e0c8', 'WANTED ON VOYAGE', -0.32, 0.12]];
    labels.forEach(([c0, s, x, y], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.09), plateMat(labelTexture(256, 154, (c, w, h) => {
        c.fillStyle = c0; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 6; c.strokeRect(6, 6, w - 12, h - 12);
        c.fillStyle = c0 === '#e8e0c8' || c0 === '#d8c27a' ? '#1a1410' : '#fff'; c.font = labelFont(i === 3 ? 22 : 28, 900); c.textAlign = 'center'; c.fillText(s, w / 2, h / 2 + 10);
      })));
      m.position.set(x, H * 0.3 + (i % 2) * 0.03, D / 2 + 0.0035 + i * 0.0002);
      m.rotation.z = (i - 1.5) * 0.06;
      root.add(m);
    });
  }
  return mk('trunk', root, H + 0.1);
}

// =====================================================================================================================
// 13. binoculars, 14. cup & saucer / plate
// =====================================================================================================================
export function binoculars(): PropObj {
  const root = bag((p) => {
    p.ao = null;
    for (const sx of [-1, 1]) {
      const x = sx * 0.045;
      const prof: [number, number][] = [[0, 0], [0.026, 0], [0.026, 0.02], [0.03, 0.03], [0.034, 0.08], [0.034, 0.16], [0.033, 0.17], [0.026, 0.19], [0.026, 0.23], [0.024, 0.24], [0.02, 0.24], [0, 0.24]];
      p.lathe(prof, '#ffffff', 'rubber', { p: [x, 0, 0], r: [Math.PI / 2, 0, 0] }, 24);
      p.lathe([[0.044, 0.19], [0.05, 0.2], [0.052, 0.28], [0.05, 0.3], [0.046, 0.32], [0.0, 0.32]], '#ffffff', 'iron', { p: [x, 0, 0], r: [Math.PI / 2, 0, 0] }, 28);
      p.lathe([[0.052, 0.28], [0.054, 0.3], [0.05, 0.31]], '#ffffff', 'brass', { p: [x, 0, 0], r: [Math.PI / 2, 0, 0] }, 28);
      p.cyl(0.04, 0.04, 0.002, '#ffffff', 'glass', { p: [x, 0, 0.3205], r: [Math.PI / 2, 0, 0] }, 20);
      p.cyl(0.018, 0.018, 0.002, '#ffffff', 'glass', { p: [x, 0, -0.0], r: [Math.PI / 2, 0, 0] }, 14);
      p.lathe([[0.024, 0.0], [0.03, -0.01], [0.033, -0.03], [0.03, -0.04], [0.0, -0.04]], '#ffffff', 'rubber', { p: [x, 0, 0], r: [Math.PI / 2, 0, 0] }, 16);
    }
    p.box(0.045, 0.02, 0.12, '#ffffff', 'brass', { p: [0, 0.02, 0.12] }, 0.006);
    p.cyl(0.012, 0.012, 0.05, '#ffffff', 'brass', { p: [0, 0.035, 0.13] }, 12);
    p.cyl(0.02, 0.02, 0.02, '#ffffff', 'brass', { p: [0, 0.055, 0.13] }, 16);
  });
  const g = new THREE.Group();
  g.add(root);
  root.rotation.y = 0;
  root.position.y = 0.04;
  return mk('binoculars', g, 0.12);
}

export function teaCup(o: PropOpts & { coffee?: boolean } = {}): PropObj {
  return mk('teaCup', bag((p) => {
    p.ao = null;
    // saucer
    p.lathe([[0, 0.0], [0.04, 0.0], [0.045, 0.004], [0.075, 0.016], [0.082, 0.02], [0.08, 0.022], [0.072, 0.018], [0.04, 0.008], [0, 0.008]], '#ffffff', 'china', undefined, 36);
    p.lathe([[0.08, 0.02], [0.083, 0.0205]], '#e0b040', 'gold', undefined, 36);
    // cup
    p.lathe([[0.0, 0.008], [0.03, 0.008], [0.033, 0.012], [0.04, 0.02], [0.048, 0.04], [0.054, 0.06], [0.056, 0.07], [0.0545, 0.0705], [0.05, 0.06], [0.043, 0.04], [0.034, 0.02], [0.0, 0.016]], '#ffffff', 'china', undefined, 36);
    p.lathe([[0.0545, 0.066], [0.056, 0.07]], '#2a4a9a', 'gold', undefined, 36);
    p.lathe([[0.0505, 0.056], [0.0535, 0.058]], '#2a4a9a', 'gold', undefined, 36);
    p.cyl(0.0485, 0.0485, 0.002, o.coffee === false ? '#e0d6b0' : '#3a2010', 'iron', { p: [0, 0.058, 0] }, 28);
    p.tube([[0.052, 0.06, 0], [0.074, 0.062, 0], [0.078, 0.048, 0], [0.056, 0.026, 0]], 0.005, '#ffffff', 'china', { segs: 16, radial: 8 });
  }), 0.09);
}

export function plate(o: PropOpts = {}): PropObj {
  return mk('plate', bag((p) => {
    p.ao = null;
    p.lathe([[0, 0], [0.07, 0], [0.075, 0.004], [0.11, 0.014], [0.125, 0.024], [0.122, 0.026], [0.11, 0.018], [0.075, 0.01], [0, 0.01]], '#ffffff', 'china', undefined, 40);
    p.lathe([[0.123, 0.024], [0.126, 0.025]], '#e0b040', 'gold', undefined, 40);
    p.lathe([[0.09, 0.0128], [0.098, 0.0135], [0.098, 0.014], [0.09, 0.0135]], '#2a4a9a', 'gold', undefined, 40);
  }), 0.03);
}

// =====================================================================================================================
// 15. flags (cloth as a pure function of t)
// =====================================================================================================================
function flagTexture(kind: 'ensign' | 'houseflag' | 'pennant' | 'jack') {
  return propCanvas(512, 320, (c, w, h) => {
    const jack = (x: number, y: number, ww: number, hh: number) => {
      c.save(); c.beginPath(); c.rect(x, y, ww, hh); c.clip();
      c.fillStyle = '#1b2f6b'; c.fillRect(x, y, ww, hh);
      const ln = (col: string, lw: number) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(x, y); c.lineTo(x + ww, y + hh); c.moveTo(x + ww, y); c.lineTo(x, y + hh); c.stroke(); };
      ln('#ffffff', hh * 0.2); ln('#c8102e', hh * 0.07);
      c.fillStyle = '#ffffff'; c.fillRect(x, y + hh * 0.38, ww, hh * 0.24); c.fillRect(x + ww * 0.42, y, ww * 0.16, hh);
      c.fillStyle = '#c8102e'; c.fillRect(x, y + hh * 0.43, ww, hh * 0.14); c.fillRect(x + ww * 0.455, y, ww * 0.09, hh);
      c.restore();
    };
    if (kind === 'ensign') { c.fillStyle = '#b3202a'; c.fillRect(0, 0, w, h); jack(0, 0, w * 0.5, h * 0.5); }
    else if (kind === 'jack') jack(0, 0, w, h);
    else if (kind === 'houseflag') {
      c.fillStyle = '#f4f0e4'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#c8102e'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w * 0.5, h * 0.5); c.fill();
      c.beginPath(); c.moveTo(0, h); c.lineTo(w, h); c.lineTo(w * 0.5, h * 0.5); c.fill();
      c.fillStyle = '#1b2f6b'; c.font = labelFont(h * 0.34, 900); c.textAlign = 'center'; c.fillText('W S', w * 0.5, h * 0.62);
    } else { c.fillStyle = '#f7e3a0'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8102e'; c.fillRect(0, 0, w * 0.34, h); }
    // fabric weave
    for (let i = 0; i < w; i += 3) { c.fillStyle = 'rgba(0,0,0,0.05)'; c.fillRect(i, 0, 1, h); }
  }, { repeat: false });
}
export function flag(o: PropOpts & { kind?: 'ensign' | 'houseflag' | 'pennant' | 'jack'; width?: number; wind?: number; pole?: boolean; speed?: number } = {}): PropObj {
  const W = o.width ?? 1.2, Hh = W * 0.625;
  const nx = 24, ny = 12;
  const geo = new THREE.PlaneGeometry(W, Hh, nx, ny);
  geo.translate(W / 2, -Hh / 2, 0);
  const base = (geo.attributes.position.array as Float32Array).slice();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: flagTexture(o.kind ?? 'ensign'), roughness: 0.85, side: THREE.DoubleSide }));
  m.castShadow = true;
  const root = new THREE.Group();
  const pole = bag((p) => {
    p.ao = null;
    p.cyl(0.022, 0.03, 2.6, '#ffffff', 'deck', { p: [0, 1.3 - 0.4, 0] }, 12);
    p.sph(0.045, '#ffffff', 'gold', { p: [0, 2.2 + 0.07, 0] }, 14, 10);
    p.tor(0.03, 0.008, '#ffffff', 'brass', { p: [0, 2.12, 0], r: [Math.PI / 2, 0, 0] }, 12, 6);
    p.cyl(0.04, 0.04, 0.02, '#ffffff', 'brass', { p: [0, 1.45, 0] }, 12);
  });
  m.position.set(0.03, 2.1, 0);
  const wind = o.wind ?? 1;
  const sp = o.speed ?? 5;
  const update = (t: number) => {
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      const u = Math.max(0, x / W);
      const amp = wind * 0.16 * Math.pow(u, 1.2) * W;
      const z = amp * Math.sin(u * 7.5 - t * sp + y * 1.2) + amp * 0.35 * Math.sin(u * 13 - t * sp * 1.7 + 1.3 + y * 2.4);
      p.setXYZ(i, x * (1 - 0.06 * u * wind), y + 0.04 * wind * u * Math.sin(u * 5 - t * sp * 0.9) * W, z);
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
  };
  update(0);
  root.add(pole, m);
  return mk('flag', root, 2.4, update);
}

// =====================================================================================================================
// 16. sign
// =====================================================================================================================
export function sign(o: PropOpts & { text?: string; sub?: string; style?: 'wood' | 'enamel' | 'brass'; w?: number; h?: number; post?: boolean } = {}): PropObj {
  const W = o.w ?? 0.8, H = o.h ?? 0.32;
  const style = o.style ?? 'wood';
  const tex = propCanvas(1024, Math.round(1024 * H / W), (c, w, h) => {
    if (style === 'enamel') { c.fillStyle = '#f4f1e6'; c.fillRect(0, 0, w, h); c.strokeStyle = '#17306a'; c.lineWidth = 22; c.strokeRect(24, 24, w - 48, h - 48); c.fillStyle = '#17306a'; }
    else if (style === 'brass') { c.fillStyle = '#b98a34'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a2410'; c.lineWidth = 8; c.strokeRect(20, 20, w - 40, h - 40); c.fillStyle = '#2a1808'; }
    else { drawWood(c, w, h, 12, [150, 98, 52], { planks: 3, knots: 2 }); c.fillStyle = '#f2e6c8'; }
    c.textAlign = 'center';
    c.font = labelFont(h * (o.sub ? 0.36 : 0.46), 900);
    c.fillText(o.text ?? 'BRIDGE', w / 2, h * (o.sub ? 0.5 : 0.6));
    if (o.sub) { c.font = labelFont(h * 0.17, 700); c.fillText(o.sub, w / 2, h * 0.78); }
  }, { repeat: false });
  const root = new THREE.Group();
  const board = new THREE.Mesh(new RoundedBoxGeometry(W, H, 0.035, 2, 0.01), [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? plateMat(tex, { rough: style === 'enamel' ? 0.25 : 0.6 }) : plainMat('darkwood'))));
  board.position.y = o.post ? 1.2 : 0;
  board.castShadow = true;
  root.add(board);
  if (o.post) root.add(bag((p) => { p.box(0.07, 1.2, 0.07, '#ffffff', 'oak', { p: [0, 0.6, -0.04] }, 0.012); p.box(0.1, 0.06, 0.1, '#ffffff', 'oak', { p: [0, 0.03, -0.04] }, 0.01); }));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const b = bag((p) => { p.ao = null; p.sph(0.012, '#ffffff', 'brass', undefined, 8, 6); });
    b.position.set(sx * (W / 2 - 0.03), (o.post ? 1.2 : 0) + sy * (H / 2 - 0.03), 0.02);
    root.add(b);
  }
  return mk('sign', root, (o.post ? 1.2 : 0) + H / 2);
}

// =====================================================================================================================
// 17. desk set: captain's desk, banker's lamp, books, inkwell, globe, chart
// =====================================================================================================================
export function captainsDesk(o: PropOpts = {}): PropObj {
  const W = 1.6, D = 0.8, H = 0.76;
  const root = bag((p) => {
    p.ao = { y0: 0, y1: 0.3, min: 0.7 };
    // top with a leather inlay
    p.box(W + 0.06, 0.045, D + 0.06, '#ffffff', 'mahogany', { p: [0, H - 0.0225, 0] }, 0.012);
    p.box(W - 0.14, 0.004, D - 0.14, '#3f6a4a', 'leather', { p: [0, H + 0.001, 0] }, 0.001);
    p.box(W - 0.1, 0.01, 0.012, '#ffffff', 'gold', { p: [0, H + 0.002, D / 2 - 0.058] }, 0.002);
    p.box(W - 0.1, 0.01, 0.012, '#ffffff', 'gold', { p: [0, H + 0.002, -D / 2 + 0.058] }, 0.002);
    // two pedestals with drawers
    for (const sx of [-1, 1]) {
      const x = sx * (W / 2 - 0.2);
      p.box(0.4, H - 0.09, D - 0.08, '#ffffff', 'mahogany', { p: [x, (H - 0.05) / 2 + 0.04, 0] }, 0.01);
      p.box(0.44, 0.07, D - 0.04, '#ffffff', 'darkwood', { p: [x, 0.035, 0] }, 0.01);
      for (let i = 0; i < 3; i++) {
        const y = 0.16 + i * 0.185;
        p.box(0.36, 0.165, 0.016, '#ffffff', 'mahogany', { p: [x, y + 0.08, D / 2 - 0.036] }, 0.008);
        p.box(0.3, 0.12, 0.006, '#ffffff', 'darkwood', { p: [x, y + 0.08, D / 2 - 0.026] }, 0.003);
        p.cyl(0.016, 0.016, 0.01, '#ffffff', 'brass', { p: [x, y + 0.08, D / 2 - 0.02], r: [Math.PI / 2, 0, 0] }, 14);
        p.box(0.07, 0.025, 0.006, '#ffffff', 'brass', { p: [x, y + 0.11, D / 2 - 0.026] }, 0.003);
        p.tor(0.02, 0.003, '#ffffff', 'brass', { p: [x, y + 0.1, D / 2 - 0.016] }, 14, 6);
      }
    }
    // kneehole panel and apron
    p.box(W - 0.8, 0.5, 0.03, '#ffffff', 'darkwood', { p: [0, 0.34, -D / 2 + 0.06] }, 0.006);
    p.box(W - 0.8, 0.08, D - 0.2, '#ffffff', 'mahogany', { p: [0, H - 0.085, -0.04] }, 0.008);
    // crown mouldings
    p.box(W + 0.08, 0.02, D + 0.08, '#ffffff', 'brass', { p: [0, H - 0.05, 0] }, 0.006);
  });
  const g = new THREE.Group();
  g.add(root);
  return mk('captainsDesk', g, H);
}

const SHADE_MAT = (() => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffffff', roughness: 0.15, emissive: new THREE.Color('#1b6a3a'), emissiveIntensity: 0.5, side: THREE.DoubleSide }); return m; })();
export function deskLamp(o: PropOpts & { on?: boolean } = {}): PropObj {
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.ao = null;
    p.lathe([[0, 0], [0.09, 0], [0.095, 0.012], [0.085, 0.03], [0.05, 0.05], [0.025, 0.1], [0.02, 0.18], [0.03, 0.2], [0.02, 0.225], [0.016, 0.3], [0.0, 0.3]], '#ffffff', 'brass', undefined, 28);
    p.tor(0.022, 0.006, '#ffffff', 'brass', { p: [0, 0.14, 0], r: [Math.PI / 2, 0, 0] }, 14, 6);
    p.rod([0, 0.3, 0], [0.0, 0.32, 0.0], 0.012, '#ffffff', 'brass', 8);
    p.box(0.28, 0.02, 0.2, '#ffffff', 'brass', { p: [0, 0.325, 0] }, 0.008);
    // green glass shade: a half cylinder lying along x
    p.add(new THREE.CylinderGeometry(0.075, 0.075, 0.3, 24, 1, true, Math.PI * 0.12, Math.PI * 0.76), '#3aa06a', SHADE_MAT, { p: [0, 0.37, 0], r: [0, 0, Math.PI / 2] }, { uv: 'native' });
    p.cyl(0.014, 0.014, 0.1, '#ffffff', 'brass', { p: [0.15, 0.33, 0], r: [0, 0, Math.PI / 2] }, 10);
    p.sph(0.018, '#ffffff', 'brass', { p: [0.2, 0.33, 0] }, 8, 6);
    p.rod([0.0, 0.34, 0.1], [0.0, 0.32, 0.0], 0.006, '#ffffff', 'brass', 6);
    p.rod([0.0, 0.3, 0.0], [0.07, 0.3, 0.01], 0.008, '#ffffff', 'brass', 6);
    p.sph(0.012, '#fff0b0', 'glassWarm', { p: [0, 0.35, 0] }, 8, 6);
  }));
  return mk('deskLamp', root, 0.45);
}

export function bookStack(o: PropOpts & { n?: number } = {}): PropObj {
  const n = o.n ?? 5;
  const r = rng(o.seed ?? 21);
  const cols = ['#7a1f1a', '#1f3a5a', '#2e5a3a', '#6a4a22', '#4a2a4a', '#8a6a2a', '#243a3a'];
  const root = new THREE.Group();
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.2 + r() * 0.07, d = 0.15 + r() * 0.05, h = 0.025 + r() * 0.03;
    const c0 = cols[Math.floor(r() * cols.length)];
    const spine = propCanvas(128, 64, (c, ww, hh) => {
      c.fillStyle = c0; c.fillRect(0, 0, ww, hh);
      c.fillStyle = '#d6b05a'; c.fillRect(0, 5, ww, 3); c.fillRect(0, hh - 8, ww, 3); c.fillRect(ww * 0.3, 14, ww * 0.4, hh - 28 > 8 ? 6 : 0);
      for (let k = 0; k < 120; k++) { c.fillStyle = `rgba(0,0,0,${r() * 0.12})`; c.fillRect(r() * ww, r() * hh, 6, 1); }
    }, { repeat: false });
    const pages = new THREE.MeshStandardMaterial({ color: '#efe3c4', roughness: 0.9 });
    const cover = new THREE.MeshStandardMaterial({ color: c0, roughness: 0.55 });
    const sp = new THREE.MeshStandardMaterial({ map: spine, roughness: 0.5 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [pages, sp, cover, cover, pages, cover]);
    b.position.set((r() - 0.5) * 0.03, y + h / 2, (r() - 0.5) * 0.02);
    b.rotation.y = (r() - 0.5) * 0.4;
    b.castShadow = b.receiveShadow = true;
    root.add(b);
    y += h;
  }
  return mk('bookStack', root, y);
}

export function inkwell(): PropObj {
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.ao = null;
    p.box(0.16, 0.025, 0.1, '#ffffff', 'mahogany', { p: [0, 0.0125, 0] }, 0.008);
    p.lathe([[0, 0.025], [0.034, 0.025], [0.04, 0.04], [0.04, 0.06], [0.03, 0.072], [0.022, 0.075], [0.022, 0.08], [0.0, 0.08]], '#ffffff', 'glass', { p: [-0.035, 0, 0] }, 20);
    p.lathe([[0.024, 0.074], [0.028, 0.08], [0.026, 0.085], [0.0, 0.086]], '#ffffff', 'brass', { p: [-0.035, 0, 0] }, 20);
    p.lathe([[0, 0.025], [0.03, 0.025], [0.034, 0.04], [0.03, 0.06], [0.0, 0.06]], '#ffffff', 'glass', { p: [0.05, 0, 0.0] }, 16);
    // quill leaning in the well, feather vane
    p.rod([-0.035, 0.07, 0], [-0.1, 0.27, -0.02], 0.0035, '#f4efe0', 'paper', 6);
    p.add(new THREE.SphereGeometry(0.03, 10, 8), '#f4efe0', 'paper', { p: [-0.085, 0.22, -0.02], r: [0, 0, 0.3], s: [0.35, 2.2, 0.12] });
  }));
  return mk('inkwell', root, 0.2);
}

export function globe(): PropObj {
  const root = new THREE.Group();
  const tex = propCanvas(1024, 512, (c, w, h) => {
    c.fillStyle = '#c9d8c2'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#d4c08a';
    const r = rng(11);
    for (let i = 0; i < 40; i++) {
      c.beginPath();
      const x = r() * w, y = h * (0.2 + r() * 0.6);
      c.moveTo(x, y);
      for (let k = 0; k < 8; k++) c.lineTo(x + (r() - 0.5) * 140, y + (r() - 0.5) * 100);
      c.closePath();
      c.fill();
    }
    c.strokeStyle = 'rgba(70,40,20,0.5)'; c.lineWidth = 1.5;
    for (let i = 0; i < 24; i++) { c.beginPath(); c.moveTo((i * w) / 24, 0); c.lineTo((i * w) / 24, h); c.stroke(); }
    for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo(0, (i * h) / 12); c.lineTo(w, (i * h) / 12); c.stroke(); }
  }, { repeat: false });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 40, 28), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
  ball.position.y = 0.4;
  ball.rotation.z = 0.41;
  ball.castShadow = true;
  const frame = bag((p) => {
    p.ao = null;
    p.lathe([[0, 0], [0.12, 0], [0.13, 0.015], [0.1, 0.04], [0.05, 0.08], [0.03, 0.2], [0.04, 0.24], [0.0, 0.25]], '#ffffff', 'mahogany', undefined, 28);
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 24; i++) { const a = -0.45 * Math.PI + (i / 24) * 1.1 * Math.PI; pts.push([Math.cos(a) * 0.215 * -1, 0.4 + Math.sin(a) * 0.215, 0]); }
    p.tube(pts, 0.007, '#ffffff', 'brass', { segs: 48, radial: 8 });
    p.sph(0.014, '#ffffff', 'brass', { p: [0, 0.4 - 0.215 * 0.95, 0] }, 8, 6);
  });
  root.add(frame, ball);
  return mk('globe', root, 0.65, (t) => (ball.rotation.y = t * 0.6));
}

export function chart(o: PropOpts & { rolled?: boolean } = {}): PropObj {
  const root = new THREE.Group();
  if (o.rolled) {
    root.add(bag((p) => {
      p.ao = null;
      p.cyl(0.03, 0.03, 0.6, '#ffffff', 'paper', { r: [0, 0, Math.PI / 2], p: [0, 0.03, 0] }, 16);
      p.cyl(0.032, 0.032, 0.03, '#a8452a', 'leather', { r: [0, 0, Math.PI / 2], p: [0.0, 0.03, 0] }, 16);
      p.add(new THREE.CylinderGeometry(0.033, 0.033, 0.02, 14), '#a8452a', 'leather', { r: [0, 0, Math.PI / 2], p: [-0.22, 0.03, 0] });
    }));
    return mk('chart', root, 0.07);
  }
  const tex = propCanvas(1024, 640, (c, w, h) => {
    c.fillStyle = '#ecdfbd'; c.fillRect(0, 0, w, h);
    blotches(c, w, h, 4, 18, 30, 110, 'rgba(150,110,50,A)', 0.2);
    c.strokeStyle = '#6a4a22'; c.lineWidth = 3;
    c.strokeRect(24, 24, w - 48, h - 48); c.strokeRect(36, 36, w - 72, h - 72);
    // coast + depth soundings + compass rose + course line
    const r = rng(17);
    c.fillStyle = '#d6c08a'; c.beginPath(); c.moveTo(60, 60);
    for (let x = 60; x < 520; x += 40) c.lineTo(x, 100 + r() * 90);
    c.lineTo(520, 60); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(w - 60, h - 60); for (let x = w - 60; x > w - 400; x -= 40) c.lineTo(x, h - 140 - r() * 80); c.lineTo(w - 400, h - 60); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#4a3a22'; c.font = '700 20px serif';
    for (let i = 0; i < 90; i++) c.fillText(String(Math.round(r() * 80)), 80 + r() * (w - 160), 120 + r() * (h - 200));
    c.strokeStyle = '#b02a20'; c.lineWidth = 4; c.setLineDash([16, 10]); c.beginPath(); c.moveTo(80, h - 120); c.quadraticCurveTo(w * 0.5, h * 0.2, w - 120, 150); c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#2a4a8a'; c.lineWidth = 3;
    c.save(); c.translate(w * 0.78, h * 0.28);
    for (let i = 0; i < 16; i++) { c.rotate(Math.PI / 8); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, i % 2 ? 50 : 80); c.stroke(); }
    c.beginPath(); c.arc(0, 0, 90, 0, Math.PI * 2); c.stroke(); c.restore();
    c.fillStyle = '#4a3a22'; c.font = '900 34px serif'; c.textAlign = 'center'; c.fillText('NORTH ATLANTIC OCEAN', w * 0.4, 66);
  }, { repeat: false });
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.004, 0.5), [0, 1, 2, 3, 4, 5].map((i) => (i === 2 ? Object.assign(plateMat(tex, { rough: 0.9 }), { color: new THREE.Color('#9a9488') }) : plainMat('paper'))));
  sheet.position.y = 0.002;
  sheet.castShadow = sheet.receiveShadow = true;
  root.add(sheet);
  // brass dividers and a pencil on it
  root.add(bag((p) => {
    p.ao = null;
    p.rod([0.1, 0.005, 0.0], [0.28, 0.005, 0.1], 0.004, '#ffffff', 'brass', 6);
    p.rod([0.1, 0.005, 0.0], [0.3, 0.005, -0.05], 0.004, '#ffffff', 'brass', 6);
    p.sph(0.012, '#ffffff', 'brass', { p: [0.1, 0.01, 0] }, 8, 6);
    p.cyl(0.004, 0.004, 0.17, '#e0b030', 'paper', { p: [-0.2, 0.008, 0.12], r: [Math.PI / 2, 0, 1.2] }, 6);
  }));
  return mk('chart', root, 0.05);
}

// =====================================================================================================================
// 17b. wall clock (office / bridge), the `japan` reference's red-rimmed clock
// =====================================================================================================================
export function wallClock(o: PropOpts & { rim?: string; time?: (t: number) => number } = {}): PropObj {
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.ao = null;
    p.lathe([[0, 0], [0.205, 0], [0.215, 0.012], [0.215, 0.04], [0.2, 0.05], [0.185, 0.045], [0.0, 0.03]], o.rim ?? '#c8281e', 'paint', { r: [Math.PI / 2, 0, 0] }, 48);
    p.tor(0.19, 0.008, '#ffffff', 'steel', { p: [0, 0, 0.046] }, 48, 8);
    p.cyl(0.012, 0.012, 0.03, '#ffffff', 'steel', { p: [0, 0, 0.06], r: [Math.PI / 2, 0, 0] }, 10);
  }));
  const face = discMesh(0.182, plateMat(dialTexture('clock'), { rough: 0.4 }), 0.044);
  const hand = (len: number, w: number, col: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.004), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
    m.geometry.translate(0, len * 0.4, 0);
    m.castShadow = true;
    return m;
  };
  const hh = hand(0.09, 0.012, '#15110e'), mh = hand(0.14, 0.008, '#15110e'), sh = hand(0.15, 0.003, '#c8281e');
  hh.position.z = 0.05; mh.position.z = 0.054; sh.position.z = 0.058;
  root.add(face, hh, mh, sh);
  return mk('wallClock', root, 0.44, (t) => {
    const sec = o.time ? o.time(t) : 9 * 3600 + t;
    sh.rotation.z = -((sec % 60) / 60) * Math.PI * 2;
    mh.rotation.z = -((sec % 3600) / 3600) * Math.PI * 2;
    hh.rotation.z = -((sec % 43200) / 43200) * Math.PI * 2;
  });
}

// =====================================================================================================================
// 18. anchor, bollard, cowl vent, capstan, davit (also used by ship2)
// =====================================================================================================================
export function anchor(o: PropOpts & { size?: number } = {}): PropObj {
  const root = bag((p) => {
    p.ao = null;
    const m: PartMat = 'iron';
    const L = 1.0;
    // shank: tapered square bar, ring at the top
    p.add(new THREE.CylinderGeometry(0.03, 0.045, L, 4, 1), '#ffffff', m, { p: [0, L / 2 + 0.05, 0], r: [0, Math.PI / 4, 0] });
    p.tor(0.05, 0.014, '#ffffff', m, { p: [0, L + 0.12, 0] }, 20, 8);
    // stock: a bar across (along z), with knobs
    p.cyl(0.018, 0.018, 0.78, '#ffffff', m, { p: [0, L * 0.86, 0], r: [Math.PI / 2, 0, 0] }, 10);
    p.sph(0.03, '#ffffff', m, { p: [0, L * 0.86, 0.39] }, 10, 8);
    p.sph(0.03, '#ffffff', m, { p: [0, L * 0.86, -0.39] }, 10, 8);
    p.cyl(0.04, 0.04, 0.05, '#ffffff', m, { p: [0, L * 0.86, 0], r: [Math.PI / 2, 0, 0] }, 12);
    // crown arms: an arc from palm to palm
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI * (1.12 + 0.76 * (i / 24)); pts.push([Math.cos(a) * 0.42, 0.45 + Math.sin(a) * 0.42 + 0.02, 0]); }
    p.tube(pts, 0.034, '#ffffff', m, { segs: 56, radial: 10 });
    p.sph(0.05, '#ffffff', m, { p: [0, 0.05, 0] }, 12, 8);
    for (const sd of [-1, 1]) {
      const e = pts[sd < 0 ? 0 : 24];
      // palm: a flat triangular fluke
      const s = new THREE.Shape();
      s.moveTo(0, 0); s.lineTo(0.11, 0.0); s.lineTo(0.0, 0.2); s.closePath();
      p.add(extrudeShape(s, 0.022, 0.004), '#ffffff', m, { p: [e[0] + sd * 0.02, e[1] - 0.02, 0], r: [0, Math.PI / 2, 0], s: [sd, 1, 1] });
    }
  });
  const g = new THREE.Group();
  g.add(root);
  g.scale.setScalar(o.size ?? 1);
  return mk('anchor', g, 1.2 * (o.size ?? 1));
}

export function bollard(o: PropOpts = {}): PropObj {
  return mk('bollard', bag((p) => {
    p.lathe([[0, 0], [0.12, 0], [0.12, 0.02], [0.08, 0.04], [0.07, 0.1], [0.07, 0.3], [0.09, 0.34], [0.1, 0.38], [0.09, 0.4], [0.0, 0.4]], '#9aa0ac', 'iron', undefined, 16);
    p.lathe([[0, 0.0], [0.13, 0.0], [0.13, 0.015], [0, 0.015]], '#9aa0ac', 'iron', undefined, 16);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.78; p.cyl(0.012, 0.012, 0.012, '#c0c4cc', 'iron', { p: [Math.cos(a) * 0.1, 0.02, Math.sin(a) * 0.1] }, 8); }
  }), 0.4);
}

export function cowlVent(o: PropOpts & { color?: string; turn?: number } = {}): PropObj {
  const col = o.color ?? '#e8e2d2';
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.ao = null;
    p.lathe([[0, 0], [0.19, 0], [0.19, 0.02], [0.155, 0.04], [0.15, 0.32], [0.15, 0.36], [0.0, 0.36]], col, 'paint', undefined, 20);
    p.tor(0.158, 0.014, '#ffffff', 'brass', { p: [0, 0.36, 0], r: [Math.PI / 2, 0, 0] }, 20, 8);
  }));
  const hood = new THREE.Group();
  hood.position.y = 0.36;
  hood.rotation.y = o.turn ?? 0.4;
  hood.add(bag((p) => {
    p.ao = null;
    // bent trumpet: a tube sweeping up then over with a flared mouth
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 0.9; pts.push([0, 0.0 + Math.sin(a) * 0.28 + 0.1 * i / 14, 0.2 - Math.cos(a) * 0.2 - 0.0]); }
    p.tube(pts, 0.12, col, 'paint', { segs: 40, radial: 16 });
    const e = pts[14];
    p.lathe([[0.12, 0], [0.18, 0.06], [0.2, 0.1], [0.18, 0.1], [0.115, 0.01]], col, 'paint', { p: [e[0], e[1], e[2]], r: [-Math.PI / 2 + 0.3, 0, 0] }, 24);
    p.cyl(0.1, 0.1, 0.012, '#10100f', 'iron', { p: [e[0], e[1] - 0.02, e[2] + 0.07], r: [-Math.PI / 2 + 0.3, 0, 0] }, 20);
  }));
  root.add(hood);
  return mk('cowlVent', root, 0.9);
}

export function capstan(o: PropOpts = {}): PropObj {
  const root = new THREE.Group();
  root.add(bag((p) => {
    p.lathe([[0, 0], [0.32, 0], [0.33, 0.03], [0.3, 0.06], [0.26, 0.1], [0.24, 0.2], [0.18, 0.26], [0.16, 0.4], [0.2, 0.47], [0.2, 0.52], [0.12, 0.54], [0.1, 0.58], [0.0, 0.58]], '#7d9088', 'iron', undefined, 24);
    p.tor(0.2, 0.01, '#ffffff', 'brass', { p: [0, 0.5, 0], r: [Math.PI / 2, 0, 0] }, 24, 6);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      p.rod([Math.cos(a) * 0.1, 0.56, Math.sin(a) * 0.1], [Math.cos(a) * 0.1, 0.56, Math.sin(a) * 0.1], 0.0, '#ffffff', 'iron', 4);
    }
    p.lathe([[0.0, 0.58], [0.08, 0.58], [0.06, 0.62], [0.0, 0.64]], '#ffffff', 'brass', undefined, 16);
    // deck wear plate
    p.cyl(0.4, 0.4, 0.012, '#9aa0ac', 'iron', { p: [0, 0.006, 0] }, 24);
  }));
  return mk('capstan', root, 0.64);
}

// =====================================================================================================================
// 19. lifeboat (used by the ship's davits), generic loft helper
// =====================================================================================================================
/** loft a hull-like surface from stations. section(t) returns the half-section as [x, y] from the keel (x=0) up to the gunwale; closed bow/stern by x -> 0 */
export function loft(L: number, nStations: number, section: (t: number) => [number, number][], o: { cap?: boolean } = {}): THREE.BufferGeometry {
  const rows: [number, number][][] = [];
  for (let i = 0; i <= nStations; i++) rows.push(section(i / nStations));
  const m = rows[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // each station: left side (mirror) from gunwale to keel, then right side keel to gunwale
  const per = m * 2 - 1;
  for (let i = 0; i <= nStations; i++) {
    const z = -L / 2 + (L * i) / nStations;
    const row = rows[i];
    let k = 0;
    for (let j = m - 1; j >= 0; j--) { pos.push(-row[j][0], row[j][1], z); uv.push(k / (per - 1), i / nStations); k++; }
    for (let j = 1; j < m; j++) { pos.push(row[j][0], row[j][1], z); uv.push(k / (per - 1), i / nStations); k++; }
  }
  for (let i = 0; i < nStations; i++)
    for (let j = 0; j < per - 1; j++) {
      const a = i * per + j, b = a + 1, c = a + per, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  void o;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function lifeboat(o: PropOpts & { covered?: boolean; length?: number; hull?: string; rim?: string } = {}): PropObj {
  const L = o.length ?? 2.0;
  const beam = L * 0.3;
  const plan = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.55);
  const dims = (t: number) => { const e = plan(t); return { W: (beam / 2) * (0.08 + 0.92 * e), D: 0.5 * (0.45 + 0.55 * e), rise: 0.16 * Math.pow(Math.abs(t - 0.5) * 2, 2.2) }; };
  const sect = (t: number): [number, number][] => {
    const { W, D, rise } = dims(t);
    const pts: [number, number][] = [[0, 0]];
    for (let k = 1; k <= 7; k++) { const a = (k / 7) * Math.PI * 0.5; pts.push([W * Math.sin(a) * 0.96, D * 0.5 * (1 - Math.cos(a))]); }
    pts.push([W * 1.04, D * 0.8 + rise * 0.5], [W * 1.08, D + rise]);
    return pts;
  };
  const root = new THREE.Group();
  const hullGeo = loft(L, 28, sect);
  const colArr = new Float32Array(hullGeo.attributes.position.count * 3);
  const c0 = new THREE.Color(o.hull ?? '#f3efe4');
  for (let i = 0; i < colArr.length / 3; i++) { colArr[i * 3] = c0.r; colArr[i * 3 + 1] = c0.g; colArr[i * 3 + 2] = c0.b; }
  hullGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  const hullMesh = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }));
  hullMesh.castShadow = hullMesh.receiveShadow = true;
  root.add(hullMesh);
  const gun = (t: number) => { const s = sect(t); return s[s.length - 1]; };
  root.add(bag((p) => {
    p.ao = null;
    const edge = (sd: number) => { const pts: [number, number, number][] = []; for (let i = 0; i <= 28; i++) { const t = i / 28; const q = gun(t); pts.push([sd * q[0], q[1] + 0.004, -L / 2 + L * t]); } return pts; };
    p.tube(edge(1), 0.016, '#ffffff', 'oak', { segs: 56, radial: 6 });
    p.tube(edge(-1), 0.016, '#ffffff', 'oak', { segs: 56, radial: 6 });
    if (!o.covered) for (let i = 0; i < 4; i++) p.box(beam * 0.95, 0.025, 0.14, '#ffffff', 'oak', { p: [0, 0.3, -L * 0.3 + i * L * 0.2] }, 0.006);
    for (let i = 0; i < 4; i++) { const t = 0.3 + i * 0.13; const q = gun(t); for (const sd of [-1, 1]) p.sph(0.05, '#ffffff', 'rope', { p: [sd * (q[0] + 0.035), q[1] - 0.13, -L / 2 + L * t] }, 8, 6); }
    p.box(0.03, 0.3, 0.05, '#ffffff', 'oak', { p: [0, 0.4, L / 2 - 0.02] }, 0.006);
    p.box(0.03, 0.3, 0.05, '#ffffff', 'oak', { p: [0, 0.4, -L / 2 + 0.02] }, 0.006);
  }));
  if (o.covered) {
    const t0 = 0.09, t1 = 0.91;
    const cs = (t: number): [number, number][] => {
      const tt = t0 + (t1 - t0) * t;
      const q = gun(tt);
      const hh = 0.2 * Math.pow(Math.sin(Math.PI * t), 0.5);
      const pts: [number, number][] = [];
      for (let k = 0; k <= 7; k++) { const a = (k / 7) * Math.PI * 0.5; pts.push([q[0] * Math.sin(a), q[1] + 0.01 + hh * Math.cos(a)]); }
      return pts;
    };
    const geo = loft(L * (t1 - t0), 24, cs);
    const cm = new THREE.Mesh(geo, plainMat('canvas'));
    cm.castShadow = true;
    root.add(cm);
  }
  return mk('lifeboat', root, 0.8);
}

// =====================================================================================================================
// the generic builder: a prop from a JSON-able list of primitives (bevels, lathes, tubes, panel lines)
// =====================================================================================================================
export type PartSpec =
  | { t: 'box'; size: [number, number, number]; r?: number; panel?: { rows?: number; cols?: number; depth?: number } | undefined }
  | { t: 'cyl'; rt: number; rb?: number; h: number; seg?: number }
  | { t: 'sph'; r: number }
  | { t: 'tor'; R: number; r: number }
  | { t: 'lathe'; profile: [number, number][]; seg?: number }
  | { t: 'rod'; a: [number, number, number]; b: [number, number, number]; r: number }
  | { t: 'tube'; pts: [number, number, number][]; r: number };
export type PartDef = PartSpec & { at?: Place; color?: string; mat?: MatKey; groove?: boolean };
/** Build a prop from primitives: `makeProp('toolbox', [{t:'box', size:[.4,.18,.2], r:.01, panel:{cols:2}, color:'#a0301f', mat:'paint'}, ...])`.
 *  Boxes get bevels (r) and optional panel grooves (dark inset lines on the +z face, `panel`), so edges catch light and the ink pass finds clean lines. */
export function makeProp(name: string, parts: PartDef[], opts: { ao?: Parts['ao'] } = {}): PropObj {
  const g = bag((p) => {
    for (const d of parts) {
      const col = d.color ?? '#ffffff';
      const m = d.mat ?? 'paint';
      switch (d.t) {
        case 'box': {
          p.box(d.size[0], d.size[1], d.size[2], col, m, d.at, d.r ?? 0.01);
          const pn = d.panel;
          if (pn) {
            const [w, h, dd] = d.size;
            const cols = pn.cols ?? 1, rows = pn.rows ?? 1, dep = pn.depth ?? 0.003;
            const base = d.at ?? {};
            const cx = base.p?.[0] ?? 0, cy = base.p?.[1] ?? 0, cz = base.p?.[2] ?? 0;
            for (let i = 1; i < cols; i++) p.box(0.004, h * 0.96, dep, '#1a1a1a', 'iron', { p: [cx - w / 2 + (w * i) / cols, cy, cz + dd / 2 + dep / 2 - 0.0005] }, 0.0005);
            for (let i = 1; i < rows; i++) p.box(w * 0.96, 0.004, dep, '#1a1a1a', 'iron', { p: [cx, cy - h / 2 + (h * i) / rows, cz + dd / 2 + dep / 2 - 0.0005] }, 0.0005);
          }
          break;
        }
        case 'cyl': p.cyl(d.rt, d.rb ?? d.rt, d.h, col, m, d.at, d.seg ?? 24); break;
        case 'sph': p.sph(d.r, col, m, d.at); break;
        case 'tor': p.tor(d.R, d.r, col, m, d.at); break;
        case 'lathe': p.lathe(d.profile, col, m, d.at, d.seg ?? 32); break;
        case 'rod': p.rod(d.a, d.b, d.r, col, m); break;
        case 'tube': p.tube(d.pts, d.r, col, m); break;
      }
    }
  }, opts.ao ?? { y0: 0, y1: 0.12, min: 0.72 });
  const bb = new THREE.Box3().setFromObject(g);
  return mk(name, g, bb.max.y - Math.min(0, bb.min.y));
}

// =====================================================================================================================
// registry
// =====================================================================================================================
export const PROPS: Record<string, (o?: PropOpts) => PropObj> = {
  shipWheel, telegraph, shipBell, barometer, binnacle, pressureGauge, lifeRing, deckChair, lantern, crate, barrel, ropeCoil, clapperboard, trunk,
  binoculars, teaCup, plate, flag, sign, captainsDesk, deskLamp, bookStack, inkwell, globe, chart, anchor, bollard, cowlVent, capstan, lifeboat, wallClock,
};
export function buildProp(name: keyof typeof PROPS | string, o: PropOpts = {}): PropObj {
  const f = PROPS[name];
  if (!f) throw new Error(`no prop "${name}"; have ${Object.keys(PROPS).join(', ')}`);
  return f(o);
}
