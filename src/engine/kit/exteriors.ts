// =====================================================================================================================
// exteriors.ts  --  the outdoor / landscape set kit (round 8, agent "exteriors")
//
//   sky      PaintedSky     gradient + painted lit clouds (two layers) + sun disc/glow/rays + moon (phase) + stars
//   sea      Ocean          Gerstner waves (CPU twin for floating things), sky reflection, sun/moon glitter, foam,
//                           ship wakes, foam rings, ice-shelf glow, shallow caustic floor ("pool" look), reflection proxies
//   ice      Iceberg        crystal-cut faceted berg: snow cap, translucent blue interior glow, submerged shelf, calving
//   air      FarRanges, PuffField (fog banks / 3D cumulus), LightShafts (god rays), Motes (dust / plankton / pollen), BirdFlock
//   land     Terrain + scatter (trees, pines, bushes, grass tufts, flowers, rocks), Castle / Town builder, Banner cloth
//   under    Underwater (seabed + caustics, god rays, kelp, fish schools, particulate, surface seen from below)
//   facade   ExtEnv (one shared atmosphere: sun/moon/colours/haze/lights) and createExterior() which wires it all.
//
// Everything is seeded and a pure function of t (seconds): update(t, camera) can be called for any frame in any order.
// Colours are authored as sRGB hex and become linear through THREE.Color, like the rest of the engine.
// Materials that must receive the key light's shadow map are MeshStandardMaterial (so Core's lights/shadows/fog keep
// working); the sky, sea, ice and rays are ShaderMaterials that read the shared ExtEnv uniforms.
// Third-party ideas and licences: see THIRD_PARTY.md next to this file's handoff.
// =====================================================================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

// ------------------------------------------------------------------ small helpers
/** seeded PRNG (mulberry32), same as engine/util.rng; local so this file stands alone */
export function xrng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (h: string | number) => new THREE.Color(h as string);
/** unit direction from azimuth (deg, 0 = +z, 90 = +x) and elevation (deg) */
export function dirAzEl(azDeg: number, elDeg: number) {
  const a = (azDeg * Math.PI) / 180;
  const e = (elDeg * Math.PI) / 180;
  return V3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

// ------------------------------------------------------------------ the shared noise texture (one fetch = one value-noise sample)
let NOISE_TEX: THREE.DataTexture | null = null;
/** 256x256 RGBA random bytes (seed 7), repeat-wrapped, linear: the GLSL vn() below samples it with a quintic smoothing trick */
export function noiseTexture() {
  if (NOISE_TEX) return NOISE_TEX;
  const N = 256;
  const d = new Uint8Array(N * N * 4);
  const r = xrng(7);
  for (let i = 0; i < d.length; i++) d[i] = Math.floor(r() * 256);
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  NOISE_TEX = t;
  return t;
}

const GLSL_NOISE = /* glsl */ `
uniform sampler2D tNoise;
// smooth value noise, one texture fetch (interpolation done by hand: quintic on the cell fraction, hardware bilinear on top)
float vn(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return texture2D(tNoise, (i + f + 0.5) / 256.0).r; }
float vn2(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return texture2D(tNoise, (i + f + 0.5) / 256.0).g; }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.96875; }
float fbm3(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.875; }
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// the caustic net: two ridged noises sliding against each other (own construction, see THIRD_PARTY.md)
float causticNet(vec2 p, float t) {
  vec2 q = p + 0.35 * vec2(vn(p * 0.9 + t * 0.21), vn(p * 0.9 + 9.1 - t * 0.17));
  float a = 1.0 - abs(vn(q * 1.1 + vec2(t * 0.16, -t * 0.09)) * 2.0 - 1.0);
  float b = 1.0 - abs(vn2(q * 1.55 + vec2(-t * 0.11, t * 0.14) + 3.7) * 2.0 - 1.0);
  float c = pow(a, 5.0) * 0.9 + pow(b, 5.0) * 0.9 + pow(a * b, 3.0) * 1.2;
  return clamp(c, 0.0, 1.6);
}
`;

// ------------------------------------------------------------------ the atmosphere
export interface AtmosphereSpec {
  /** sky colours: zenith, mid sky, horizon band, below-horizon */
  zenith: string; mid: string; horizon: string; below: string;
  /** how high (sin elevation) the horizon colour reaches before the mid colour takes over */
  horizonWidth: number;
  sun: { az: number; el: number; col: string; size: number; glow: number; rays: number; ray2?: string };
  moon?: { az: number; el: number; col: string; size: number; glow: number; phase: number };
  stars: number;
  cloud: { cover: number; scale: number; lit: string; mid: string; shade: string; high: number; speed: number; sharp?: number };
  haze: { col?: string; density: number };
  /** lights for the scene's real lights (Hemisphere + Directional) */
  light: { key: string; keyI: number; hemiSky: string; hemiGround: string; hemiI: number; keyFrom?: 'sun' | 'moon' };
  water: { deep: string; shallow: string; foam: string; sss: string; clarity: number; floor: string; depth: number };
  /** the film's grade hint (Core's Grade fields), so a look carries its own colour decisions */
  grade: { exposure: number; sat: number; contrast: number; lift: number; warm?: number };
}

const SP = (s: AtmosphereSpec) => s;
/** Named atmospheres, each measured against a reference frame (see the evidence sheets). Blend two with ExtEnv.blend(). */
export const ATMOS: Record<string, AtmosphereSpec> = {
  // jar 0:30: magenta-violet top, rose, orange glow, giant white-yellow sun, soft rays, pink clouds with plum undersides
  sunset: SP({
    zenith: '#5d2a8c', mid: '#e0577f', horizon: '#ffae52', below: '#5a2a66', horizonWidth: 0.42,
    sun: { az: 25, el: 11, col: '#fff1b8', size: 0.052, glow: 1.0, rays: 0.8 },
    stars: 0, cloud: { cover: 0.42, scale: 2.4, lit: '#ffd0a0', mid: '#ff8f92', shade: '#7b3b86', high: 0.5, speed: 0.012 },
    haze: { density: 0.0042 },
    light: { key: '#ffb774', keyI: 3.1, hemiSky: '#c9a0e8', hemiGround: '#a85a5a', hemiI: 1.05 },
    water: { deep: '#2a1a70', shallow: '#c24a90', foam: '#ffe9d6', sss: '#ff8a5a', clarity: 0.0, floor: '#a06a60', depth: 30 },
    grade: { exposure: 0.95, sat: 1.22, contrast: 1.1, lift: 0.03, warm: 0.01 },
  }),
  // the Titanic dusk we already shoot: deep blue top, peach horizon
  dusk: SP({
    zenith: '#1f4fc0', mid: '#6f8fe0', horizon: '#ffb98a', below: '#1b3f8c', horizonWidth: 0.34,
    sun: { az: 12, el: 5, col: '#fff0b0', size: 0.045, glow: 1.0, rays: 0.45 },
    stars: 0, cloud: { cover: 0.34, scale: 2.2, lit: '#ffe2c0', mid: '#e8a8b0', shade: '#5b5fa8', high: 0.45, speed: 0.01 },
    haze: { density: 0.0036 },
    light: { key: '#ffcf9c', keyI: 3.0, hemiSky: '#bcd0ff', hemiGround: '#ffd0a8', hemiI: 1.15 },
    water: { deep: '#14357f', shallow: '#3f86d6', foam: '#ffffff', sss: '#5fc9ff', clarity: 0.0, floor: '#7a8aa0', depth: 40 },
    grade: { exposure: 1.0, sat: 1.12, contrast: 1.05, lift: 0.05 },
  }),
  // jar 0:28 / memory 0:40: clean blue sky, white painted cumulus, warm sun
  day: SP({
    zenith: '#2f7fe6', mid: '#74b9f3', horizon: '#dcf0ff', below: '#6fa5d8', horizonWidth: 0.30,
    sun: { az: 150, el: 52, col: '#fff6d8', size: 0.034, glow: 0.7, rays: 0.0 },
    stars: 0, cloud: { cover: 0.40, scale: 2.0, lit: '#ffffff', mid: '#f0f6ff', shade: '#a9c0e6', high: 0.55, speed: 0.012 },
    haze: { density: 0.0028 },
    light: { key: '#fff2d8', keyI: 3.0, hemiSky: '#cfe6ff', hemiGround: '#d8c8a0', hemiI: 1.25 },
    water: { deep: '#0f5fb8', shallow: '#43c1e8', foam: '#ffffff', sss: '#7ff0e0', clarity: 0.5, floor: '#e8d8a8', depth: 6 },
    grade: { exposure: 1.0, sat: 1.12, contrast: 1.05, lift: 0.045 },
  }),
  // memory 0:44: lake at golden hour, sun low, glitter column
  golden: SP({
    zenith: '#3d86dc', mid: '#8fc0ea', horizon: '#ffe0a8', below: '#4a86b8', horizonWidth: 0.30,
    sun: { az: 8, el: 9, col: '#fff3c4', size: 0.04, glow: 1.0, rays: 0.5 },
    stars: 0, cloud: { cover: 0.30, scale: 2.0, lit: '#fff0d0', mid: '#ffd9c0', shade: '#8aa6d8', high: 0.5, speed: 0.01 },
    haze: { density: 0.0034 },
    light: { key: '#ffd9a0', keyI: 3.0, hemiSky: '#cde4ff', hemiGround: '#e8c890', hemiI: 1.2 },
    water: { deep: '#14507f', shallow: '#3aa6c8', foam: '#ffffff', sss: '#7fe8d8', clarity: 0.2, floor: '#c8c090', depth: 8 },
    grade: { exposure: 1.0, sat: 1.14, contrast: 1.05, lift: 0.045, warm: 0.008 },
  }),
  // jar 0:34: saturated blue night, big cream moon, dark blue clouds with pale rims, stars
  night: SP({
    zenith: '#0a1148', mid: '#243a9a', horizon: '#5a68cf', below: '#10185a', horizonWidth: 0.34,
    sun: { az: 200, el: -30, col: '#000000', size: 0.0, glow: 0.0, rays: 0.0 },
    moon: { az: -20, el: 38, col: '#fff4d8', size: 0.032, glow: 1.0, phase: 1.0 },
    stars: 1.0, cloud: { cover: 0.34, scale: 2.1, lit: '#9fb0ff', mid: '#4a5cc0', shade: '#1a2470', high: 0.5, speed: 0.008 },
    haze: { density: 0.0034 },
    light: { key: '#98a8ff', keyI: 1.5, hemiSky: '#6a7ae0', hemiGround: '#2a2a80', hemiI: 0.9, keyFrom: 'moon' },
    water: { deep: '#0b1a66', shallow: '#3a56c8', foam: '#d8e0ff', sss: '#6f8cff', clarity: 0.0, floor: '#243070', depth: 40 },
    grade: { exposure: 1.0, sat: 1.18, contrast: 1.08, lift: 0.05 },
  }),
  // cashier 0:19: violet to magenta, GIANT pink moon, sea in the same colours
  pinkMoon: SP({
    zenith: '#331a86', mid: '#8a36c4', horizon: '#ff6fc4', below: '#3a1a80', horizonWidth: 0.34,
    sun: { az: 200, el: -30, col: '#000000', size: 0.0, glow: 0.0, rays: 0.0 },
    moon: { az: 18, el: 20, col: '#ffd6f2', size: 0.12, glow: 1.4, phase: 1.0 },
    stars: 0.9, cloud: { cover: 0.18, scale: 2.4, lit: '#ffb0f0', mid: '#c060d8', shade: '#5a2a9a', high: 0.4, speed: 0.008 },
    haze: { density: 0.0034 },
    light: { key: '#ffa8e8', keyI: 1.7, hemiSky: '#b78cff', hemiGround: '#5a2a90', hemiI: 1.0, keyFrom: 'moon' },
    water: { deep: '#2a1070', shallow: '#a83cc4', foam: '#ffe0f8', sss: '#ff7ad8', clarity: 0.0, floor: '#4a2a90', depth: 40 },
    grade: { exposure: 1.0, sat: 1.2, contrast: 1.08, lift: 0.05 },
  }),
  // pre-dawn / "payoff" sunrise of the film: gold + rose over calm sea
  sunrise: SP({
    zenith: '#4b64d8', mid: '#e48aa6', horizon: '#ffc16a', below: '#bf5a7e', horizonWidth: 0.36,
    sun: { az: 6, el: 7, col: '#fff5c8', size: 0.07, glow: 1.2, rays: 0.9 },
    stars: 0, cloud: { cover: 0.32, scale: 2.2, lit: '#fff0c0', mid: '#ffb0a0', shade: '#8a5aa8', high: 0.5, speed: 0.01 },
    haze: { density: 0.0034 },
    light: { key: '#ffc78a', keyI: 3.0, hemiSky: '#ffd6c0', hemiGround: '#c0597a', hemiI: 1.2 },
    water: { deep: '#3a3a98', shallow: '#e0709a', foam: '#fff2d6', sss: '#ffb070', clarity: 0.0, floor: '#a06a80', depth: 30 },
    grade: { exposure: 1.02, sat: 1.16, contrast: 1.05, lift: 0.05 },
  }),
  // a flat grey-blue overcast (storm clouds heavy and dark)
  storm: SP({
    zenith: '#39465c', mid: '#5b6a82', horizon: '#9aa8b8', below: '#2a3648', horizonWidth: 0.3,
    sun: { az: 40, el: 30, col: '#dfe6f0', size: 0.0, glow: 0.2, rays: 0.0 },
    stars: 0, cloud: { cover: 0.78, scale: 1.8, lit: '#b6c2d2', mid: '#7e8ca2', shade: '#3a475c', high: 0.7, speed: 0.02, sharp: 0.7 },
    haze: { density: 0.0055 },
    light: { key: '#c8d4e8', keyI: 1.7, hemiSky: '#9fb0c8', hemiGround: '#506070', hemiI: 1.3 },
    water: { deep: '#1a2a40', shallow: '#4a6a88', foam: '#e8f0f8', sss: '#7aa8b8', clarity: 0.0, floor: '#4a5a68', depth: 30 },
    grade: { exposure: 1.0, sat: 0.95, contrast: 1.08, lift: 0.05 },
  }),
  // memory pool 0:20: tropical turquoise, hard sun
  tropic: SP({
    zenith: '#2a78f0', mid: '#5fb4ff', horizon: '#c8ecff', below: '#5aa8e0', horizonWidth: 0.3,
    sun: { az: 200, el: 62, col: '#fffbe0', size: 0.03, glow: 0.5, rays: 0.0 },
    stars: 0, cloud: { cover: 0.18, scale: 2.0, lit: '#ffffff', mid: '#ffffff', shade: '#bcd4f4', high: 0.4, speed: 0.012 },
    haze: { density: 0.0022 },
    light: { key: '#fffbe6', keyI: 3.4, hemiSky: '#d8eeff', hemiGround: '#f0e0b0', hemiI: 1.3 },
    water: { deep: '#0a70b0', shallow: '#10c8d0', foam: '#ffffff', sss: '#60f0e0', clarity: 1.0, floor: '#e8dcb0', depth: 2.2 },
    grade: { exposure: 0.9, sat: 1.25, contrast: 1.05, lift: 0.04 },
  }),
  // inside the water: bright cyan above, deep teal below (matches the film's `under` look)
  underwater: SP({
    zenith: '#35c4d8', mid: '#1b92bd', horizon: '#0b78a6', below: '#04384f', horizonWidth: 0.4,
    sun: { az: 20, el: 80, col: '#d6fbff', size: 0.0, glow: 0.4, rays: 0.0 },
    stars: 0, cloud: { cover: 0, scale: 2, lit: '#ffffff', mid: '#ffffff', shade: '#ffffff', high: 0, speed: 0 },
    haze: { col: '#0a6f9c', density: 0.03 },
    light: { key: '#d6fbff', keyI: 3.2, hemiSky: '#9fe7ff', hemiGround: '#0a5a80', hemiI: 2.2 },
    water: { deep: '#0a4c7a', shallow: '#35c4d8', foam: '#e8ffff', sss: '#9ff8ff', clarity: 1.0, floor: '#e8d8a8', depth: 12 },
    grade: { exposure: 1.05, sat: 1.15, contrast: 1.05, lift: 0.04 },
  }),
};

type U = { value: unknown };
/** The one shared atmosphere. Every kit material reads these uniform objects by reference, so a single set()/blend() re-lights the whole exterior. */
export class ExtEnv {
  readonly u = {
    tNoise: { value: noiseTexture() } as U,
    uTime: { value: 0 } as U,
    uCam: { value: V3() } as U,
    uZen: { value: C('#000') } as U, uMid: { value: C('#000') } as U, uHor: { value: C('#000') } as U, uBelow: { value: C('#000') } as U,
    uHorW: { value: 0.3 } as U,
    uSunDir: { value: dirAzEl(0, 10) } as U, uSunCol: { value: C('#fff') } as U, uSunSize: { value: 0.04 } as U, uSunGlow: { value: 1 } as U, uRays: { value: 0 } as U,
    uMoonDir: { value: dirAzEl(0, 30) } as U, uMoonCol: { value: C('#fff') } as U, uMoonSize: { value: 0 } as U, uMoonGlow: { value: 1 } as U, uMoonPhase: { value: 1 } as U,
    uStars: { value: 0 } as U,
    uCloud: { value: 0.4 } as U, uCloudScale: { value: 2 } as U, uCloudLit: { value: C('#fff') } as U, uCloudMid: { value: C('#ccc') } as U, uCloudShade: { value: C('#888') } as U,
    uCloudHigh: { value: 0.5 } as U, uCloudSpeed: { value: 0.01 } as U, uCloudSharp: { value: 0.35 } as U,
    uHazeCol: { value: C('#fff') } as U, uHazeD: { value: 0.003 } as U, uHazeOwn: { value: 0 } as U,
    uWaterDeep: { value: C('#124') } as U, uWaterShallow: { value: C('#4ac') } as U, uFoam: { value: C('#fff') } as U, uSss: { value: C('#7fe') } as U,
    uClarity: { value: 0 } as U, uFloorCol: { value: C('#cba') } as U, uFloorDepth: { value: 10 } as U,
    uKeyCol: { value: C('#fff') } as U, uKeyDir: { value: dirAzEl(0, 30) } as U, uAmbSky: { value: C('#88a') } as U, uAmbGround: { value: C('#654') } as U,
    uNight: { value: 0 } as U,
    /** while the reflection pass runs, kit shaders discard everything below this y */
    uClipY: { value: -1e9 } as U,
  };
  spec: AtmosphereSpec = ATMOS.dusk;
  /** direction the key light shines FROM (towards the sun, or the moon at night) */
  keyDir = V3(0, 1, 0);
  keyIntensity = 3;
  hemiIntensity = 1;
  keyColor = C('#fff');
  hemiSky = C('#fff');
  hemiGround = C('#888');
  grade: AtmosphereSpec['grade'] = ATMOS.dusk.grade;
  constructor(preset: string | AtmosphereSpec = 'dusk') {
    this.set(preset);
  }
  /** set the atmosphere (a preset name or a spec); this is also the "t = 0" of blend() */
  set(s: string | AtmosphereSpec) {
    const spec = typeof s === 'string' ? ATMOS[s] : s;
    if (!spec) throw new Error(`ExtEnv: no atmosphere "${String(s)}"`);
    this.blend(spec, spec, 0);
  }
  /** a pure blend of two atmospheres (k = 0 -> a, 1 -> b): a sunset into night is blend(ATMOS.sunset, ATMOS.night, k) */
  blend(a: AtmosphereSpec, b: AtmosphereSpec, k: number) {
    const u = this.u;
    const col = (name: keyof typeof u, ha: string, hb: string) => (u[name].value as THREE.Color).copy(C(ha)).lerp(C(hb), k);
    const num = (name: keyof typeof u, va: number, vb: number) => (u[name].value = lerp(va, vb, k));
    this.spec = k < 0.5 ? a : b;
    col('uZen', a.zenith, b.zenith); col('uMid', a.mid, b.mid); col('uHor', a.horizon, b.horizon); col('uBelow', a.below, b.below);
    num('uHorW', a.horizonWidth, b.horizonWidth);
    const sunA = dirAzEl(a.sun.az, a.sun.el), sunB = dirAzEl(b.sun.az, b.sun.el);
    (u.uSunDir.value as THREE.Vector3).copy(sunA).lerp(sunB, k).normalize();
    col('uSunCol', a.sun.col, b.sun.col);
    num('uSunSize', a.sun.size, b.sun.size); num('uSunGlow', a.sun.glow, b.sun.glow); num('uRays', a.sun.rays, b.sun.rays);
    const ma = a.moon ?? { az: b.moon?.az ?? 0, el: -40, col: '#000', size: 0, glow: 0, phase: 1 };
    const mb = b.moon ?? { az: a.moon?.az ?? 0, el: -40, col: '#000', size: 0, glow: 0, phase: 1 };
    (u.uMoonDir.value as THREE.Vector3).copy(dirAzEl(ma.az, ma.el)).lerp(dirAzEl(mb.az, mb.el), k).normalize();
    col('uMoonCol', ma.col, mb.col);
    num('uMoonSize', ma.size, mb.size); num('uMoonGlow', ma.glow, mb.glow); num('uMoonPhase', ma.phase, mb.phase);
    num('uStars', a.stars, b.stars);
    num('uCloud', a.cloud.cover, b.cloud.cover); num('uCloudScale', a.cloud.scale, b.cloud.scale);
    col('uCloudLit', a.cloud.lit, b.cloud.lit); col('uCloudMid', a.cloud.mid, b.cloud.mid); col('uCloudShade', a.cloud.shade, b.cloud.shade);
    num('uCloudHigh', a.cloud.high, b.cloud.high); num('uCloudSpeed', a.cloud.speed, b.cloud.speed);
    num('uCloudSharp', a.cloud.sharp ?? 0.35, b.cloud.sharp ?? 0.35);
    const hz = (s: AtmosphereSpec) => s.haze.col ?? s.horizon;
    col('uHazeCol', hz(a), hz(b));
    num('uHazeD', a.haze.density, b.haze.density);
    num('uHazeOwn', a.haze.col ? 1 : 0, b.haze.col ? 1 : 0);
    col('uWaterDeep', a.water.deep, b.water.deep); col('uWaterShallow', a.water.shallow, b.water.shallow);
    col('uFoam', a.water.foam, b.water.foam); col('uSss', a.water.sss, b.water.sss);
    num('uClarity', a.water.clarity, b.water.clarity);
    col('uFloorCol', a.water.floor, b.water.floor); num('uFloorDepth', a.water.depth, b.water.depth);
    // the key light is the sun by day and the moon by night
    const fromMoon = (s: AtmosphereSpec) => (s.light.keyFrom === 'moon' && s.moon ? dirAzEl(s.moon.az, s.moon.el) : dirAzEl(s.sun.az, s.sun.el));
    this.keyDir.copy(fromMoon(a)).lerp(fromMoon(b), k).normalize();
    // a light below the horizon would light the world from underneath: keep it just above the horizon
    if (this.keyDir.y < 0.12) {
      this.keyDir.y = 0.12;
      this.keyDir.normalize();
    }
    this.keyColor.copy(C(a.light.key)).lerp(C(b.light.key), k);
    this.keyIntensity = lerp(a.light.keyI, b.light.keyI, k);
    this.hemiSky.copy(C(a.light.hemiSky)).lerp(C(b.light.hemiSky), k);
    this.hemiGround.copy(C(a.light.hemiGround)).lerp(C(b.light.hemiGround), k);
    this.hemiIntensity = lerp(a.light.hemiI, b.light.hemiI, k);
    (u.uKeyCol.value as THREE.Color).copy(this.keyColor).multiplyScalar(this.keyIntensity / 3);
    (u.uKeyDir.value as THREE.Vector3).copy(this.keyDir);
    (u.uAmbSky.value as THREE.Color).copy(this.hemiSky).multiplyScalar(this.hemiIntensity * 0.5);
    (u.uAmbGround.value as THREE.Color).copy(this.hemiGround).multiplyScalar(this.hemiIntensity * 0.5);
    u.uNight.value = clamp(((a.stars ?? 0) * (1 - k) + (b.stars ?? 0) * k));
    const g = (n: 'exposure' | 'sat' | 'contrast' | 'lift') => lerp(a.grade[n], b.grade[n], k);
    this.grade = { exposure: g('exposure'), sat: g('sat'), contrast: g('contrast'), lift: g('lift'), warm: lerp(a.grade.warm ?? 0, b.grade.warm ?? 0, k) };
  }
  /** turn the sun, moon and key light round the vertical axis by `deg` (so "the sun is in front of the camera" is one call) */
  setHeading(deg: number) {
    const u = this.u, ax = V3(0, 1, 0), a = (deg * Math.PI) / 180;
    for (const v of [u.uSunDir.value, u.uMoonDir.value, u.uKeyDir.value, this.keyDir] as THREE.Vector3[]) v.applyAxisAngle(ax, a);
  }
  /** frame update: time and camera */
  update(t: number, camera: THREE.Camera) {
    this.u.uTime.value = t;
    (this.u.uCam.value as THREE.Vector3).copy(camera.position);
  }
  /** point the scene's real lights at this atmosphere. `shadowRadius`: half-size of the shadow box around `focus`. */
  applyLights(hemi: THREE.HemisphereLight, key: THREE.DirectionalLight, focus: THREE.Vector3, shadowRadius = 40) {
    hemi.color.copy(this.hemiSky);
    hemi.groundColor.copy(this.hemiGround);
    hemi.intensity = this.hemiIntensity;
    key.color.copy(this.keyColor);
    key.intensity = this.keyIntensity;
    key.target.position.copy(focus);
    key.position.copy(focus).addScaledVector(this.keyDir, 120);
    const c = key.shadow.camera;
    c.left = c.bottom = -shadowRadius;
    c.right = c.top = shadowRadius;
    c.near = 1;
    c.far = 260;
    c.updateProjectionMatrix();
    key.target.updateMatrixWorld();
  }
  /** scene fog matching the haze (FogExp2 colour = horizon haze) */
  applyFog(fog: THREE.FogExp2) {
    fog.color.copy(this.u.uHazeCol.value as THREE.Color);
    fog.density = this.u.uHazeD.value as number;
  }
  /** the Grade (Core) this atmosphere asks for */
  gradeFor() {
    return { ...this.grade };
  }
  /** sky/horizon colour straight ahead of a given heading: for backdrops that must match the haze exactly */
  horizonColour() {
    return (this.u.uHor.value as THREE.Color).clone();
  }
}

// ------------------------------------------------------------------ GLSL: the sky function (shared by the dome and the sea's reflection)
const GLSL_SKY = /* glsl */ `
uniform vec3 uZen; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uBelow; uniform float uHorW;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uSunSize; uniform float uSunGlow; uniform float uRays;
uniform vec3 uMoonDir; uniform vec3 uMoonCol; uniform float uMoonSize; uniform float uMoonGlow; uniform float uMoonPhase;
uniform float uStars; uniform float uTime;
uniform float uCloud; uniform float uCloudScale; uniform vec3 uCloudLit; uniform vec3 uCloudMid; uniform vec3 uCloudShade;
uniform float uCloudHigh; uniform float uCloudSpeed; uniform float uCloudSharp;
uniform vec3 uHazeCol; uniform float uHazeD; uniform float uHazeOwn;

// the bare gradient + sun/moon glows. h = sin(elevation)
vec3 skyGradient(vec3 d) {
  float h = d.y;
  vec3 c = mix(uHor, uMid, smoothstep(0.0, uHorW, h));
  c = mix(c, uZen, pow(smoothstep(uHorW * 0.35, 1.0, h), 0.8));
  c = mix(c, uBelow, smoothstep(0.0, 0.30, -h));
  // warm glow round the sun, stronger along the horizon below it
  float gs = max(dot(d, uSunDir), 0.0);
  vec2 az = normalize(d.xz + 1e-5);
  vec2 sz = normalize(uSunDir.xz + 1e-5);
  float lat = pow(max(dot(az, sz), 0.0), 2.5);
  vec3 gc = mix(uSunCol, uHor, 0.45);
  c += gc * uSunGlow * (pow(gs, 6.0) * 0.12 + pow(gs, 40.0) * 0.30 + lat * exp(-abs(h) * 6.0) * 0.22 * (uSunDir.y < 0.5 ? 1.0 : 0.3));
  float gm = max(dot(d, uMoonDir), 0.0);
  c += mix(uMoonCol, uMid * 1.6, 0.55) * uMoonGlow * (pow(gm, 14.0) * 0.10 + pow(gm, 160.0) * 0.30) * step(0.001, uMoonSize);
  return c;
}
// the haze colour an object at distance sees along direction d (heading only): the horizon colour with the sun's glow on it
vec3 horizonAt(vec3 d) {
  vec3 dd = normalize(vec3(d.x, 0.02, d.z));
  vec3 c = uHazeOwn > 0.5 ? uHazeCol : skyGradient(dd);
  return c;
}
`;

const GLSL_SKY_CLOUDS = /* glsl */ `
// band-limited fbm: an octave whose lattice cell is smaller than a few pixels is faded to its mean, so the cloud edge never
// carries pixel-scale value-noise cells (they read as stair-steps). fw = lattice cells crossed per pixel at the first octave.
float fbmLod(vec2 p, float fw, int oct) {
  float a = 0.5, s = 0.0, tot = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    float w = 1.0 - smoothstep(0.06, 0.20, fw);
    s += a * mix(0.5, vn(p), w); tot += a;
    p = p * 2.03 + 17.1; fw *= 2.03; a *= 0.5;
  }
  return s / tot;
}
// painted clouds: density from fbm, lit by the sun through a pseudo-normal; three tones (shade / mid / lit rim)
vec4 cloudLayer(vec3 d, float scale, float cover, vec2 stretch, float speed, float top) {
  float h = d.y;
  vec2 p = d.xz / (h + 0.12) * scale * 1.15;
  p *= stretch;
  p += vec2(uTime * speed * 40.0, uTime * speed * 12.0);
  vec2 dpx = dFdx(p), dpy = dFdy(p);
  float fw = max(length(dpx), length(dpy));
  float thr = 1.0 - cover;
  float sharp = uCloudSharp;
  float n0 = fbmLod(p, fw, 5);
  // soft cel edge: the transition is never narrower than ~1.3 px (analytic anti-aliasing from the density's screen gradient)
  float aw = min(fwidth(n0) * 1.3, 0.14);
  float dens = smoothstep(thr - 0.006 - sharp * 0.02 - aw, thr + 0.012 + sharp * 0.07 + aw, n0);
  if (dens <= 0.001) return vec4(0.0);
  // pseudo normal from the density gradient (screen-space-ish, cheap): two more samples
  float e = 0.16;
  float m0 = fbmLod(p, fw, 3);
  float nx = fbmLod(p + vec2(e, 0.0), fw, 3); // the shading normal comes from the 3 coarse octaves only: five octaves made the lit/shade bands a leopard-spot mottling
  float nz = fbmLod(p + vec2(0.0, e), fw, 3);
  vec2 g = vec2(nx - m0, nz - m0) / e;
  vec2 sd = normalize(uSunDir.xz + 1e-4);
  vec2 sm = normalize(uMoonDir.xz + 1e-4);
  // the strongest light: sun by day, moon at night (so night clouds are rim-lit by the moon)
  float moonW = clamp(uNight, 0.0, 1.0);
  vec2 ld = mix(sd, sm, moonW);
  float lh = mix(max(uSunDir.y, 0.05), max(uMoonDir.y, 0.1), moonW);
  vec3 nrm = normalize(vec3(-g.x * 0.85, 1.0, -g.y * 0.85));
  vec3 L = normalize(vec3(ld.x * (1.0 - lh * 0.6), lh * 0.9 + 0.25, ld.y * (1.0 - lh * 0.6)));
  float lam = dot(nrm, L) * 0.5 + 0.5;
  float thick = smoothstep(thr, thr + 0.35, n0);
  // three painted tones; the band edges are anti-aliased from the screen gradient of their driver
  float jit = (vn(p * 1.3) - 0.5) * 0.04 * (1.0 - smoothstep(0.06, 0.20, fw * 1.3));
  float d1 = lam + (1.0 - thick) * 0.10 + jit;
  float d2 = lam + (1.0 - thick) * 0.20 + jit;
  float b1 = max(0.03, fwidth(d1) * 0.9), b2 = max(0.03, fwidth(d2) * 0.9);
  float t1 = smoothstep(0.43 - b1, 0.43 + b1, d1);
  float t2 = smoothstep(0.69 - b2, 0.69 + b2, d2);
  vec3 col = mix(uCloudShade, uCloudMid, t1);
  col = mix(col, uCloudLit, t2);
  // sunward rim glow: thin edges facing the sun go bright (the "silver lining")
  float rim = (1.0 - thick) * smoothstep(0.0, 0.8, dot(normalize(g + 1e-4), -ld * 1.0)) ;
  float gsun = pow(max(dot(d, mix(uSunDir, uMoonDir, moonW)), 0.0), 6.0);
  col += uCloudLit * rim * (0.15 + 0.5 * gsun) * 0.8;
  float fade = smoothstep(0.0, 0.10, h) * (1.0 - 0.0 * top);
  return vec4(col, dens * fade);
}
`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
${GLSL_NOISE}
uniform float uNight;
${GLSL_SKY}
${GLSL_SKY_CLOUDS}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 c = skyGradient(d);
  // stars (below the clouds): a cell grid on the sky, twinkling, fading near the horizon
  if (uStars > 0.01 && h > 0.02) {
    vec2 g = d.xz / (h + 0.35) * 70.0;
    vec2 id = floor(g);
    float r = hash21(id);
    vec2 f = fract(g) - 0.5 - (vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5) * 0.5;
    float size = mix(0.06, 0.16, hash21(id + 11.0) * hash21(id + 5.0));
    float star = step(0.90, r) * smoothstep(size, 0.0, length(f));
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + r * 4.0) + r * 40.0);
    c += vec3(1.5, 1.5, 1.7) * star * tw * uStars * smoothstep(0.02, 0.28, h) * (1.0 - 0.7 * clamp(dot(d, uMoonDir) * 2.0 - 1.0, 0.0, 1.0));
  }
  // moon disc with seas and a phase terminator
  if (uMoonSize > 0.001) {
    float am = dot(d, uMoonDir);
    float ang = acos(clamp(am, -1.0, 1.0));
    if (ang < uMoonSize * 1.6) {
      vec3 ux = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
      vec3 uy = cross(ux, uMoonDir);
      vec2 q = vec2(dot(d, ux), dot(d, uy)) / (sin(uMoonSize));
      float rr = length(q);
      float disc = smoothstep(1.0, 0.985, rr);
      // surface normal on the sphere and a light direction set by the phase (1 = full)
      float z = sqrt(max(1.0 - rr * rr, 0.0));
      float ph = (1.0 - uMoonPhase) * 3.14159;
      vec3 Ls = vec3(sin(ph), 0.25, cos(ph));
      float lit = smoothstep(-0.02, 0.08, dot(vec3(q, z), normalize(Ls)));
      float seas = smoothstep(0.55, 0.30, length(q - vec2(-0.30, 0.25))) + 0.8 * smoothstep(0.38, 0.14, length(q - vec2(0.30, -0.10)))
        + 0.7 * smoothstep(0.26, 0.08, length(q - vec2(0.05, 0.52))) + 0.5 * smoothstep(0.2, 0.06, length(q - vec2(-0.22, -0.48))) + 0.35 * vn(q * 5.0 + 3.0);
      vec3 mc = mix(uMoonCol, uMoonCol * vec3(0.72, 0.74, 0.82), clamp(seas, 0.0, 1.0) * 0.55) * (1.0 - 0.18 * rr * rr);
      c = mix(c, mc * 1.7, disc * lit);
      c = mix(c, c * 0.86 + uMoonCol * 0.04, disc * (1.0 - lit)); // earthshine on the dark limb
    }
  }
  // clouds: a low painted layer and a high thin one
  if (uCloud > 0.01 && h > -0.02) {
    vec4 hi = cloudLayer(d, uCloudScale * 0.8, 0.30 + uCloud * 0.28, vec2(0.45, 1.8), uCloudSpeed * 1.5, 1.0);
    c = mix(c, hi.rgb, hi.a * uCloudHigh * 0.7);
    vec4 lo = cloudLayer(d, uCloudScale, uCloud, vec2(1.0, 1.0), uCloudSpeed, 0.0);
    // the haze swallows clouds near the horizon
    vec3 hz = skyGradient(normalize(vec3(d.x, 0.02, d.z)));
    lo.rgb = mix(lo.rgb, hz, smoothstep(0.35, 0.0, h) * 0.55);
    c = mix(c, lo.rgb, lo.a);
  }
  // the sun: a hard disc with a soft shoulder, painted rays in wedges
  if (uSunSize > 0.001) {
    float gs = dot(d, uSunDir);
    float ang = acos(clamp(gs, -1.0, 1.0));
    float disc = smoothstep(uSunSize * 1.04, uSunSize * 0.94, ang);
    float shoulder = smoothstep(uSunSize * 2.4, uSunSize, ang);
    c += uSunCol * (shoulder * shoulder) * 0.55;
    c = mix(c, uSunCol * 3.2, disc);
    if (uRays > 0.01 && gs > 0.0) {
      vec3 ux = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
      vec3 uy = cross(ux, uSunDir);
      float a = atan(dot(d, uy), dot(d, ux));
      float n1 = vn(vec2(a * 3.2 + 7.0, 1.7 + floor(uTime * 0.0)));
      float n2 = vn2(vec2(a * 7.0 + 3.0, 5.3));
      float wedge = smoothstep(0.38, 0.62, n1 * 0.7 + n2 * 0.3);
      float fall = exp(-ang * 2.8) * smoothstep(uSunSize * 0.9, uSunSize * 2.2, ang);
      float sway = 0.85 + 0.15 * sin(uTime * 0.6 + a * 5.0);
      c += uSunCol * wedge * fall * uRays * 0.42 * sway;
    }
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export class PaintedSky {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  constructor(readonly env: ExtEnv) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { ...env.u },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 64, 32), this.mat);
    this.mesh.name = 'painted-sky';
    this.mesh.layers.set(1); // colour pass only: never in the ink pass
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
  update(camera: THREE.Camera) {
    this.mesh.position.copy(camera.position);
  }
}

// =====================================================================================================================
// OCEAN
// =====================================================================================================================
export interface OceanOpts {
  /** half-size of the water disc, metres (keep under the camera far plane: Core uses 600) */
  radius?: number;
  /** water level (y) */
  level?: number;
  /** crest-to-trough height of the dominant swell, metres */
  height?: number;
  /** dominant wavelength, metres */
  wavelength?: number;
  /** 0..1: horizontal Gerstner pinch (sharper crests) */
  choppy?: number;
  /** wind heading in degrees (0 = +z, 90 = +x): the direction the swell travels */
  windDeg?: number;
  /** how fast the swell moves (1 = physical) */
  speed?: number;
  /** 0..1 sparkling/glitter strength */
  glitter?: number;
  /** 0..1 crest foam */
  foam?: number;
  /** 0..1 how much submerged things show through (0 = opaque water, faster) */
  seeThrough?: number;
  /** 0..1 strength of the small ripple normals */
  ripples?: number;
  /** caustic scale and strength on the visible floor (clarity > 0) */
  caustics?: number;
  /** seed for the wave directions */
  seed?: number;
  /** a planar reflection of the scene (low-res extra render pass; needs renderReflection() each frame) */
  reflection?: boolean;
  /** scale of the reflection target relative to the Core target (0.3 = a ninth of the pixels) */
  reflectionScale?: number;
}
export interface Wake {
  /** ship reference point (xz) and unit heading (xz) */
  x: number; z: number; dx: number; dz: number;
  /** trail length m, half beam m, strength 0..1 */
  len: number; beam: number; strength?: number;
}
export interface FoamRing {
  x: number; z: number; rx: number; rz: number;
  /** width of the foam band, metres */
  width: number; strength?: number;
}
export interface Shelf {
  x: number; z: number; rx: number; rz: number;
  /** 0..1 glow of the submerged ice seen through the water */
  glow: number;
}

const NWAVE = 6;
const MAX_WAKE = 4, MAX_RING = 8, MAX_SHELF = 4;

const OCEAN_COMMON = /* glsl */ `
uniform vec4 uWv[${NWAVE}];   // dir.x, dir.z, k, A
uniform vec2 uWv2[${NWAVE}];  // omega, horizontal pinch
uniform float uAmpFade; uniform vec2 uFade; uniform float uLevel; uniform float uTimeW;
vec3 waveDisp(vec2 p, float t, float fade) {
  vec3 d = vec3(0.0);
  for (int i = 0; i < ${NWAVE}; i++) {
    float ph = uWv[i].z * dot(uWv[i].xy, p) - uWv2[i].x * t;
    float c = cos(ph);
    d.xz += uWv[i].xy * uWv2[i].y * c;
    d.y += uWv[i].w * sin(ph);
  }
  return d * fade;
}
vec3 waveNormal(vec2 p, float t, float fade) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < ${NWAVE}; i++) {
    float ph = uWv[i].z * dot(uWv[i].xy, p) - uWv2[i].x * t;
    g += uWv[i].xy * (uWv[i].z * uWv[i].w * cos(ph));
  }
  return normalize(vec3(-g.x * fade, 1.0, -g.y * fade));
}
`;

const OCEAN_VERT = /* glsl */ `
${OCEAN_COMMON}
uniform vec3 uCam;
varying vec3 vWP; varying float vH;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dist = length(wp.xz - uCam.xz);
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, dist);
  vec3 d = waveDisp(wp.xz, uTimeW, fade);
  wp.xz += d.xz;
  wp.y = uLevel + d.y;
  vH = d.y;
  vWP = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const OCEAN_FRAG = /* glsl */ `
${GLSL_NOISE}
uniform float uNight;
${GLSL_SKY}
${OCEAN_COMMON}
uniform vec3 uCam;
uniform vec3 uKeyDir; uniform vec3 uKeyCol; uniform vec3 uAmbSky;
uniform vec3 uWaterDeep; uniform vec3 uWaterShallow; uniform vec3 uFoam; uniform vec3 uSss;
uniform float uClarity; uniform vec3 uFloorCol; uniform float uFloorDepth;
uniform float uGlitter; uniform float uFoamAmt; uniform float uSeeThrough; uniform float uRipples; uniform float uCaustic; uniform float uAmpSum; uniform float uRadius;
uniform vec4 uWake[${MAX_WAKE}]; uniform vec4 uWakeP[${MAX_WAKE}];
uniform vec4 uRing[${MAX_RING}]; uniform vec4 uRingP[${MAX_RING}];
uniform vec4 uShelf[${MAX_SHELF}];
uniform sampler2D tRefl; uniform mat4 uReflM; uniform float uReflOn;
// an analytic mirror image of one liner (two boxes: hull + deck block) for shots where the planar reflection is off
uniform float uHullOn; uniform vec4 uHullA; uniform vec4 uHullB; uniform vec3 uHullCol; uniform vec3 uHullCol2;
varying vec3 vWP; varying float vH;
float hullHalfW(float t01, float hb) {
  float k = hb / 2.7;
  if (t01 < 0.15) return k * (1.35 + 1.35 * sin(t01 / 0.15 * 1.5708));
  if (t01 < 0.62) return k * 2.7;
  float u = (t01 - 0.62) / 0.38;
  return k * 2.7 * pow(max(0.0, 1.0 - pow(u, 2.1)), 0.62);
}
float boxT(vec3 ro, vec3 rd, vec3 bmin, vec3 bmax) {
  vec3 inv = 1.0 / (rd + vec3(1e-5));
  vec3 t0 = (bmin - ro) * inv, t1 = (bmax - ro) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
  return b > max(a, 0.0) ? max(a, 0.0) : -1.0;
}
// rgb + hit (0/1): what the reflected ray from a water point sees of the liner
vec4 hullMirror(vec3 ro, vec3 rd) {
  vec2 dd = ro.xz - uHullA.xy;
  if (dot(dd, dd) > 6400.0) return vec4(0.0);
  float yb = uHullB.x, hl = uHullA.z, hb = uHullA.w;
  float t1 = boxT(ro, rd, vec3(uHullA.x - hb, yb - 2.0, uHullA.y - hl), vec3(uHullA.x + hb, yb + uHullB.y, uHullA.y + hl));
  if (t1 > 0.0) {
    vec3 p = ro + rd * t1;
    float t01 = (p.z - uHullA.y) / (2.0 * hl) + 0.5;
    if (abs(p.x - uHullA.x) < hullHalfW(clamp(t01, 0.0, 1.0), hb) + 0.05) return vec4(uHullCol, 1.0);
  }
  float t2 = boxT(ro, rd, vec3(uHullA.x - hb * 0.7, yb + uHullB.y, uHullA.y - hl * 0.62), vec3(uHullA.x + hb * 0.7, yb + uHullB.z, uHullA.y + hl * 0.5));
  if (t2 > 0.0) return vec4(uHullCol2, 1.0);
  return vec4(0.0);
}

// ---- foam from the moving things: wakes behind ships, rings round floating ice, splashes
float wakeFoam(vec2 p, out float turb) {
  float f = 0.0; turb = 0.0;
  for (int i = 0; i < ${MAX_WAKE}; i++) {
    vec4 w = uWake[i];
    vec4 q = uWakeP[i];
    if (q.w < 0.5) continue;
    vec2 rel = p - w.xy;
    float s = -dot(rel, w.zw);
    float l = dot(rel, vec2(-w.w, w.z));
    float len = q.x; float beam = q.y;
    if (s < -beam * 2.5 || s > len) continue;
    float k = clamp(s / len, 0.0, 1.0);
    float fade = (1.0 - k) * (1.0 - k) * smoothstep(-beam * 2.5, beam, s);
    // turbulent core: the propeller wash, widening and breaking up with distance
    float cw = beam * (0.6 + 0.8 * k);
    float n = fbm3(vec2(s * 1.5, l * 2.6) + vec2(3.0, 7.0));
    float core = smoothstep(cw, cw * 0.35, abs(l)) * smoothstep(0.50 + 0.30 * k, 0.70 + 0.20 * k, n + 0.30 * (1.0 - k));
    // kelvin arms: two foam lines at about 19 degrees
    float arm = beam * 1.1 + s * 0.30;
    float ln = abs(abs(l) - arm);
    float armF = smoothstep(0.55 + 0.9 * k, 0.0, ln) * smoothstep(0.35, 0.6, fbm3(vec2(s * 0.8, l * 0.9) + 11.0)) * (1.0 - k * 0.7);
    // the bow wave: a fan of foam in front of the stem
    float bs = (s + beam * 2.2) / (beam * 2.2 + 0.001);
    float bow = smoothstep(0.0, 0.4, bs) * (1.0 - smoothstep(0.6, 1.8, bs)) * smoothstep(beam * 1.2, beam * 0.2, abs(abs(l) - beam * 0.8 * (0.4 + bs * 0.6)));
    float v = clamp(core + armF * 0.8 + bow * 0.9, 0.0, 1.0) * fade * q.z;
    f = max(f, v);
    turb = max(turb, smoothstep(cw * 1.6, 0.0, abs(l)) * fade * q.z);
  }
  return f;
}
float ringFoam(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < ${MAX_RING}; i++) {
    vec4 r = uRing[i];
    vec4 q = uRingP[i];
    if (q.z < 0.5) continue;
    vec2 e = (p - r.xy) / r.zw;
    float ed = length(e);
    float rm = 0.5 * (r.z + r.w);
    float dd = abs(ed - 1.0) * rm;
    float n = fbm3(p * 0.9 + vec2(float(i) * 13.0, 3.0));
    // a band hugging the ring, broken by noise; the inner side (against the ice) is solid
    float band = smoothstep(q.x, q.x * 0.15, ed > 1.0 ? dd : dd * 0.6);
    f = max(f, band * smoothstep(0.30, 0.58, n + 0.22) * q.y);
  }
  return f;
}
void main() {
  vec3 wp = vWP;
  vec3 toCam = uCam - wp;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, dist);
  vec3 N = waveNormal(wp.xz - 0.0, uTimeW, fade);
  // fine ripples: two scrolling noise gradients (painterly, not physical)
  if (uRipples > 0.0) {
    vec2 q1 = wp.xz * 0.65 + vec2(uTime * 0.18, uTime * 0.11);
    vec2 q2 = wp.xz * 1.7 + vec2(-uTime * 0.23, uTime * 0.19);
    float a1 = vn(q1), a2 = vn(q2);
    vec2 g1 = vec2(vn(q1 + vec2(0.07, 0.0)) - a1, vn(q1 + vec2(0.0, 0.07)) - a1) / 0.07;
    vec2 g2 = vec2(vn2(q2 + vec2(0.07, 0.0)) - vn2(q2), vn2(q2 + vec2(0.0, 0.07)) - vn2(q2)) / 0.07;
    N = normalize(N + vec3(g1.x * 0.07 + g2.x * 0.04, 0.0, g1.y * 0.07 + g2.y * 0.04) * uRipples * (1.0 - smoothstep(30.0, 140.0, dist)));
  }
  float hN = clamp(vH / max(uAmpSum, 0.01) * 0.5 + 0.5, 0.0, 1.0);
  float ndv = max(dot(N, V), 0.0);
  // stylised fresnel: a visible mirror at grazing angles, a window into the water from above
  float fres = clamp(0.05 + 0.95 * pow(1.0 - ndv, 4.2), 0.0, 1.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.002;
  vec3 skyR = skyGradient(normalize(R));
  vec3 refl = skyR;
  if (uReflOn > 0.5) {
    vec4 rc = uReflM * vec4(wp, 1.0);
    vec2 ruv = rc.xy / rc.w + N.xz * 0.045 * (1.0 + 0.5 * fres);
    vec4 rt = texture2D(tRefl, ruv);
    refl = mix(skyR, rt.rgb, rt.a * (1.0 - smoothstep(0.0, 1.0, 1.0 - exp(-dist * 0.002))));
  }
  // body colour: deep to shallow by wave height and by facing the sky; light scatters through crests
  vec3 L = normalize(uKeyDir);
  float ndl = dot(N, L);
  vec3 body = mix(uWaterDeep, uWaterShallow, clamp(0.12 + 0.55 * hN + 0.35 * pow(ndv, 2.0), 0.0, 1.0));
  float toon = mix(0.62, 1.0, smoothstep(-0.05, 0.55, ndl));
  body *= toon;
  float sss = pow(clamp(dot(V, -L + N * 0.35), 0.0, 1.0), 3.0) * smoothstep(0.25, 0.9, hN);
  body += uSss * uKeyCol * sss * 0.55;
  body += uAmbSky * 0.06;
  // shallow floor with caustics (pool / lake style)
  float see = 0.0;
  if (uClarity > 0.001) {
    float dep = uFloorDepth;
    vec2 fp = wp.xz + N.xz * dep * 0.5 - (V.xz / max(V.y, 0.2)) * dep * 0.6;
    float cs = causticNet(fp * uCaustic, uTime) * (0.55 + 0.45 * smoothstep(-0.2, 0.7, L.y));
    vec3 fl = uFloorCol * (0.62 + 0.38 * clamp(L.y, 0.0, 1.0)) + uKeyCol * vec3(0.55, 0.85, 1.0) * cs * 0.85;
    fl = mix(fl, uWaterShallow * 1.1, 0.50 + 0.35 * (1.0 - exp(-dep * 0.35)));
    see = uClarity * exp(-dep * 0.17) * (1.0 - fres * 0.8);
    body = mix(body, fl, see);
  }
  // submerged ice shelves glow up through the water
  float sh = 0.0;
  for (int i = 0; i < ${MAX_SHELF}; i++) {
    vec4 s = uShelf[i];
    if (s.z <= 0.0) continue;
    vec2 e = (wp.xz - s.xy) / vec2(s.z, s.z * 0.8);
    float g = 1.0 - smoothstep(0.25, 1.0, length(e) + 0.25 * (vn(wp.xz * 0.35 + float(i) * 9.0) - 0.5));
    sh = max(sh, g * s.w);
  }
  vec3 glowC = vec3(0.30, 0.95, 1.0);
  body = mix(body, glowC * 0.85 + uWaterShallow * 0.25, sh * 0.55 * (1.0 - fres * 0.8));
  // glitter: the key light's reflection, painted as broken dashes plus sparkles
  vec3 Lg = normalize(L);
  float rl = max(dot(R, Lg), 0.0);
  vec3 lcol = uKeyCol * 3.0;
  float dash = smoothstep(0.42, 0.62, vn(vec2(wp.x * 1.3 + uTime * 0.3, wp.z * 0.30 - uTime * 0.25)));
  float spec = pow(rl, 160.0) * 2.0 + pow(rl, 34.0) * 0.5 * dash + pow(rl, 6.0) * 0.05;
  float spark = step(0.80, vn2(wp.xz * 2.8 + vec2(uTime * 0.9, -uTime * 0.5))) * pow(rl, 18.0) * 3.0;
  float hullHit = 0.0;
  if (uHullOn > 0.5) {
    // a flattened normal: the full swell would throw the mirror rays all over the sky and the image would never form
    vec3 Nf = normalize(vec3(N.x * 0.10, 1.0, N.z * 0.10));
    vec3 Rf = reflect(-V, Nf); Rf.y = abs(Rf.y) + 0.002;
    // the ripples shift where the image falls along the hull, so its ends and its edge wobble instead of cutting straight
    float jz = (vn(vec2(wp.x * 0.30 + uTime * 0.12, wp.z * 0.7)) - 0.5) * 3.2;
    vec4 hm = hullMirror(wp + vec3(0.0, 0.0, jz), Rf);
    // streaks: long across the view, short in depth; fading with distance from the hull
    float streak = vn(vec2(wp.x * 1.7 + uTime * 0.25, wp.z * 0.22));
    float broken = smoothstep(0.18, 0.50, streak + 0.20);
    float nearK = 1.0 - smoothstep(14.0, 52.0, abs(wp.x - uHullA.x));
    hullHit = hm.a * broken * (0.35 + 0.65 * nearK);
    refl = mix(refl, hm.rgb, hullHit);
  }
  vec3 col = mix(body, refl, fres * mix(0.62, 0.98, hullHit));
  col += lcol * (spec * (0.30 + 0.70 * dash) + spark) * uGlitter * 0.55;
  col = mix(col, col * vec3(0.52, 0.47, 0.60), hullHit * 0.75); // the hull's image blocks the glare: darker, cooler water under the ship
  // foam: crest caps, wakes, rings
  float turb = 0.0;
  float fm = 0.0;
  if (uFoamAmt > 0.0) {
    float nf = fbm3(wp.xz * vec2(1.7, 2.4) + vec2(uTime * 0.07, 0.0));
    float cap = smoothstep(0.76, 0.90, hN + (nf - 0.5) * 0.6 - (1.0 - fade) * 0.4);
    fm = max(fm, cap * uFoamAmt * 0.85);
  }
  float wf = wakeFoam(wp.xz, turb) * 0.7;
  float rf = ringFoam(wp.xz);
  fm = max(fm, max(wf, rf));
  // aerated water round the foam: pale and milky
  col = mix(col, mix(body, uSss, 0.35) + 0.08, clamp(turb, 0.0, 1.0) * 0.35);
  float foamShade = mix(0.78, 1.0, smoothstep(-0.2, 0.6, ndl));
  col = mix(col, uFoam * foamShade, clamp(fm, 0.0, 1.0));
  // haze to the horizon colour of this heading
  vec3 hzC = horizonAt(-V);
  float hz = 1.0 - exp(-dist * uHazeD);
  hz = max(hz, smoothstep(uRadius * 0.82, uRadius * 0.98, dist));
  col = mix(col, hzC, clamp(hz, 0.0, 1.0));
  float alpha = 1.0;
  if (uSeeThrough > 0.001) alpha = 1.0 - uSeeThrough * (1.0 - fres) * (1.0 - smoothstep(40.0, 200.0, dist)) * (1.0 - clamp(fm, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}`;

/** the flat-normal twin of the ocean for Core's ink pass: same displacement (so the depth matches), constant normal */
const OCEAN_NORMAL_FRAG = /* glsl */ `varying vec3 vWP; varying float vH; void main() { gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); }`;

export class Ocean {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  readonly opts: Required<OceanOpts>;
  readonly wakes: Wake[] = [];
  readonly rings: FoamRing[] = [];
  readonly shelves: Shelf[] = [];
  private waves: { dir: THREE.Vector2; k: number; A: number; omega: number; pinch: number }[] = [];
  private uni: Record<string, { value: unknown }>;
  private reflRT: THREE.WebGLRenderTarget | null = null;
  private reflCam = new THREE.PerspectiveCamera();
  private reflM = new THREE.Matrix4();
  private hidden: THREE.Object3D[] = [];
  /** objects that must not appear in the reflection (the ocean itself and the sky are handled for you) */
  readonly reflectionHide: THREE.Object3D[] = [];

  constructor(readonly env: ExtEnv, o: OceanOpts = {}) {
    this.opts = {
      radius: 520, level: 0, height: 0.9, wavelength: 26, choppy: 0.45, windDeg: 20, speed: 1, glitter: 1, foam: 0.7, seeThrough: 0, ripples: 1, caustics: 0.4, seed: 5,
      reflection: false, reflectionScale: 0.34, ...o,
    };
    const op = this.opts;
    // the wave set: dominant swell + shorter chop around the wind direction
    const r = xrng(op.seed * 7919 + 13);
    const weights = [1, 0.62, 0.36, 0.2, 0.11, 0.06];
    const lens = [1, 0.55, 0.31, 0.19, 0.11, 0.065];
    const wsum = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < NWAVE; i++) {
      const ang = ((op.windDeg + (r() - 0.5) * 70 * (0.4 + i * 0.18)) * Math.PI) / 180;
      const lam = op.wavelength * lens[i];
      const k = (2 * Math.PI) / lam;
      this.waves.push({
        dir: new THREE.Vector2(Math.sin(ang), Math.cos(ang)),
        k,
        A: (op.height / 2) * (weights[i] / wsum) * 1.6,
        omega: Math.sqrt(9.81 * k) * op.speed,
        pinch: op.choppy / (k * NWAVE) * 1.0,
      });
    }
    const wv = this.waves.map((w) => new THREE.Vector4(w.dir.x, w.dir.y, w.k, w.A));
    const wv2 = this.waves.map((w) => new THREE.Vector2(w.omega, w.pinch));
    const ampSum = this.waves.reduce((a, w) => a + w.A, 0);
    const mkArr = (n: number, f: () => THREE.Vector4) => Array.from({ length: n }, f);
    this.uni = {
      ...env.u,
      uWv: { value: wv }, uWv2: { value: wv2 }, uAmpFade: { value: 1 }, uFade: { value: new THREE.Vector2(op.radius * 0.28, op.radius * 0.75) },
      uLevel: { value: op.level }, uTimeW: { value: 0 },
      uGlitter: { value: op.glitter }, uFoamAmt: { value: op.foam }, uSeeThrough: { value: op.seeThrough }, uRipples: { value: op.ripples }, uCaustic: { value: op.caustics },
      uAmpSum: { value: ampSum }, uRadius: { value: op.radius },
      uWake: { value: mkArr(MAX_WAKE, () => new THREE.Vector4()) }, uWakeP: { value: mkArr(MAX_WAKE, () => new THREE.Vector4()) },
      uRing: { value: mkArr(MAX_RING, () => new THREE.Vector4(0, 0, 1, 1)) }, uRingP: { value: mkArr(MAX_RING, () => new THREE.Vector4()) },
      uShelf: { value: mkArr(MAX_SHELF, () => new THREE.Vector4()) },
      tRefl: { value: null }, uReflM: { value: this.reflM }, uReflOn: { value: 0 },
      uHullOn: { value: 0 }, uHullA: { value: new THREE.Vector4(0, 0, 18, 2.7) }, uHullB: { value: new THREE.Vector4(0, 3.1, 7, 0) }, uHullCol: { value: new THREE.Color('#2b2236') }, uHullCol2: { value: new THREE.Color('#cdb597') },
    };
    // polar grid: dense near the camera, sparse far away (about 40k triangles)
    const RINGS = 110, SEG = 160;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= RINGS; j++) {
      const rr = op.radius * Math.pow(j / RINGS, 2.3);
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        pos.push(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      }
    }
    for (let j = 0; j < RINGS; j++)
      for (let i = 0; i < SEG; i++) {
        const a = j * SEG + i, b = j * SEG + ((i + 1) % SEG), c2 = (j + 1) * SEG + i, d = (j + 1) * SEG + ((i + 1) % SEG);
        idx.push(a, c2, b, b, c2, d);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uni,
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
      transparent: op.seeThrough > 0.001,
      depthWrite: true,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    // the ink pass: the same displaced surface, one flat normal (no facet lines on water)
    this.mesh.userData.normalMaterial = new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: OCEAN_VERT, fragmentShader: OCEAN_NORMAL_FRAG, side: THREE.DoubleSide });
    this.group.add(this.mesh);
    if (op.reflection) {
      this.reflRT = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    }
  }

  // ---- JS twin of the wave function: floating things ride the same sea
  /** water surface height at (x, z) and time t */
  heightAt(x: number, z: number, t: number) {
    let h = 0;
    for (const w of this.waves) h += w.A * Math.sin(w.k * (w.dir.x * x + w.dir.y * z) - w.omega * t);
    return this.opts.level + h;
  }
  /** surface normal (unit) at (x, z) */
  normalAt(x: number, z: number, t: number, out = V3()) {
    let gx = 0, gz = 0;
    for (const w of this.waves) {
      const c = Math.cos(w.k * (w.dir.x * x + w.dir.y * z) - w.omega * t) * w.k * w.A;
      gx += w.dir.x * c;
      gz += w.dir.y * c;
    }
    return out.set(-gx, 1, -gz).normalize();
  }
  /** y, pitch and roll for a hull of this length/beam heading (hx, hz) at (x, z): rides the swell */
  floatPose(x: number, z: number, t: number, hx: number, hz: number, length = 30, beam = 6) {
    const fx = hx * length * 0.5, fz = hz * length * 0.5;
    const bx = -hz * beam * 0.5, bz = hx * beam * 0.5;
    const h0 = this.heightAt(x, z, t);
    const hf = this.heightAt(x + fx, z + fz, t), hb = this.heightAt(x - fx, z - fz, t);
    const hl = this.heightAt(x + bx, z + bz, t), hr = this.heightAt(x - bx, z - bz, t);
    return { y: (h0 * 2 + hf + hb + hl + hr) / 6, pitch: Math.atan2(hf - hb, length), roll: Math.atan2(hl - hr, beam) };
  }

  /** per-frame: time, camera, and the foam sources. wakes/rings/shelves are copied into uniforms. */
  update(t: number, camera: THREE.Camera) {
    this.uni.uTimeW.value = t;
    this.mesh.position.set(camera.position.x, 0, camera.position.z);
    this.uni.uLevel.value = this.opts.level;
    const w = this.uni.uWake.value as THREE.Vector4[];
    const wp = this.uni.uWakeP.value as THREE.Vector4[];
    for (let i = 0; i < MAX_WAKE; i++) {
      const s = this.wakes[i];
      if (!s) { wp[i].set(0, 0, 0, 0); continue; }
      const l = Math.hypot(s.dx, s.dz) || 1;
      w[i].set(s.x, s.z, s.dx / l, s.dz / l);
      wp[i].set(s.len, s.beam, s.strength ?? 1, 1);
    }
    const rg = this.uni.uRing.value as THREE.Vector4[];
    const rp = this.uni.uRingP.value as THREE.Vector4[];
    for (let i = 0; i < MAX_RING; i++) {
      const s = this.rings[i];
      if (!s) { rp[i].set(0, 0, 0, 0); continue; }
      rg[i].set(s.x, s.z, Math.max(s.rx, 0.01), Math.max(s.rz, 0.01));
      rp[i].set(s.width, s.strength ?? 1, 1, 0);
    }
    const sh = this.uni.uShelf.value as THREE.Vector4[];
    for (let i = 0; i < MAX_SHELF; i++) {
      const s = this.shelves[i];
      if (!s) { sh[i].set(0, 0, 0, 0); continue; }
      sh[i].set(s.x, s.z, Math.max(s.rx, s.rz), s.glow);
    }
  }

  /**
   * Render the planar reflection of `scene` into the water's reflection map. Call once per frame BEFORE Core.view().
   * It hides the sky and the ocean, clips below the water line, skips shadows, and restores everything.
   */
  renderReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, scale = this.opts.reflectionScale, hide: THREE.Object3D[] = []) {
    const rt = this.reflRT;
    if (!rt) return;
    const size = renderer.getSize(new THREE.Vector2());
    const w = Math.max(64, Math.round(size.x * scale)), h = Math.max(64, Math.round(size.y * scale));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    const L = this.opts.level;
    const vc = this.reflCam;
    vc.fov = camera.fov; vc.aspect = camera.aspect; vc.near = camera.near; vc.far = camera.far;
    vc.updateProjectionMatrix();
    const p = camera.position;
    const fwd = V3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = V3(0, 1, 0).applyQuaternion(camera.quaternion);
    vc.position.set(p.x, 2 * L - p.y, p.z);
    vc.up.set(up.x, -up.y, up.z);
    vc.lookAt(p.x + fwd.x, 2 * L - p.y - fwd.y, p.z + fwd.z);
    vc.updateMatrixWorld();
    vc.matrixWorldInverse.copy(vc.matrixWorld).invert();
    // texture matrix: world -> reflection uv
    this.reflM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.reflM.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    // oblique near plane would be ideal; we clip with a global plane + the kit's own uClipY on its shaders
    const plane = new THREE.Plane(V3(0, 1, 0), -L - 0.02);
    const hide0 = [this.mesh, ...this.reflectionHide, ...hide];
    const vis = hide0.map((o) => o.visible);
    hide0.forEach((o) => (o.visible = false));
    const sky = scene.getObjectByName('painted-sky');
    const skyVis = sky ? sky.visible : true;
    if (sky) sky.visible = false;
    const prevRT = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevShadow = renderer.shadowMap.enabled;
    const prevAuto = renderer.autoClear;
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.shadowMap.enabled = false;
    renderer.clippingPlanes = [plane];
    this.env.u.uClipY.value = L;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    const oldLayers = vc.layers.mask;
    vc.layers.enableAll();
    renderer.render(scene, vc);
    vc.layers.mask = oldLayers;
    this.env.u.uClipY.value = -1e9;
    renderer.shadowMap.enabled = prevShadow;
    renderer.clippingPlanes = prevClip;
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAuto;
    hide0.forEach((o, i) => (o.visible = vis[i]));
    if (sky) sky.visible = skyVis;
    this.uni.tRefl.value = rt.texture;
    this.uni.uReflOn.value = 1;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.reflRT?.dispose();
  }
}

// =====================================================================================================================
// ICEBERGS
// =====================================================================================================================
function h3(ix: number, iy: number, iz: number, seed: number) {
  let h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** smooth 3D value noise in [0,1], deterministic */
export function noise3(x: number, y: number, z: number, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const g = (a: number, b: number, c: number) => h3(ix + a, iy + b, iz + c, seed);
  return lerp(
    lerp(lerp(g(0, 0, 0), g(1, 0, 0), ux), lerp(g(0, 1, 0), g(1, 1, 0), ux), uy),
    lerp(lerp(g(0, 0, 1), g(1, 0, 1), ux), lerp(g(0, 1, 1), g(1, 1, 1), ux), uy),
    uz,
  );
}

export interface IcebergOpts {
  /** half extents (x, up, z) of the part above water, metres */
  size?: [number, number, number];
  /** how deep the submerged part goes, as a multiple of the height above (real bergs: ~7x; we cheat to 1.4x so the shelf is seen) */
  depthRatio?: number;
  seed?: number;
  /** number of crystal cut planes (more = a more faceted, crystalline berg) */
  cuts?: number;
  /** icosphere detail (3 = ~1300 faces) */
  detail?: number;
  /** 0..1 amount of snow on the upward faces */
  snow?: number;
  /** water level y */
  level?: number;
  /** a ship's wake / foam ring is added around the waterline automatically by foamRing() */
  waterWidth?: number;
  /** calving events (seconds on the film clock) */
  calving?: CalveEvent[];
}
export interface CalveEvent {
  t0: number;
  /** where on the berg it breaks off (local x, z at the waterline side) and how big */
  x: number; z: number; y?: number; size: number;
  /** horizontal velocity m/s and fall start height above water */
  vx?: number; vz?: number;
  seed?: number;
}

import { CEL_ICE_VERT, celIceFrag, crystalBerg, crystalChunk, facetPatches, flatNormalMaterial } from './celice';

export function makeIceMaterial(env: ExtEnv, o: { level?: number; snow?: number; glow?: number; snowY?: number; height?: number; inkPx?: number } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...env.u,
      uLevel: { value: o.level ?? 0 }, uSnow: { value: o.snow ?? 0.9 }, uSnowY: { value: o.snowY ?? (o.level ?? 0) + 0.3 }, uHeight: { value: o.height ?? 20 },
      uInkPx: { value: o.inkPx ?? 4.5 }, uBevelPx: { value: 7.0 }, uInkCol: { value: new THREE.Color('#1b1640') },
      uBounce: { value: new THREE.Color(0x000000) }, uTint: { value: new THREE.Color(0xffffff) }, uBias: { value: 0 }, uFoam: { value: Math.min(1.4, Math.max(0.35, (o.height ?? 20) * 0.02)) },
    },
    vertexShader: CEL_ICE_VERT,
    fragmentShader: celIceFrag(GLSL_SKY, true),
    fog: false,
  });
}

const ICE_INK = 0x0b1536;
/** structural creases only (big dihedral angles) as constant-screen-width navy lines; shallow seams are skipped */
export function iceEdgeLines(geo: THREE.BufferGeometry, level: number, px: number, angle = 20) {
  const eg = new THREE.EdgesGeometry(geo, angle);
  const pa = eg.attributes.position;
  const pos: number[] = [];
  for (let i = 0; i + 1 < pa.count; i += 2) {
    if (pa.getY(i) < level - 0.6 && pa.getY(i + 1) < level - 0.6) continue;
    pos.push(pa.getX(i), pa.getY(i), pa.getZ(i), pa.getX(i + 1), pa.getY(i + 1), pa.getZ(i + 1));
  }
  eg.dispose();
  const lg = new LineSegmentsGeometry();
  lg.setPositions(pos);
  const lm = new LineMaterial({ color: ICE_INK, linewidth: px, worldUnits: false });
  lm.resolution.set(1080, 1920);
  const ls = new LineSegments2(lg, lm);
  ls.frustumCulled = false;
  return ls;
}
/** silhouette: an inverted hull pushed outward by a constant number of screen pixels */
export function iceOutline(geo: THREE.BufferGeometry, invSize: [number, number, number], px: number, level: number) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uInv: { value: V3(...invSize) }, uPx: { value: px }, uRes: { value: new THREE.Vector2(1080, 1920) }, uLv: { value: level } },
    vertexShader: /* glsl */ `
      uniform vec3 uInv; uniform float uPx; uniform vec2 uRes; varying float vY; uniform float uLv;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vY = wp.y;
        vec4 c = projectionMatrix * viewMatrix * wp;
        vec3 sn = normalize(position * uInv + vec3(0.0, 0.0, 1e-4));
        vec4 d = projectionMatrix * viewMatrix * vec4(mat3(modelMatrix) * sn, 0.0);
        vec2 dir = normalize(d.xy + vec2(1e-5));
        c.xy += dir * uPx * 2.0 / uRes * c.w;
        gl_Position = c;
      }`,
    fragmentShader: /* glsl */ `varying float vY; uniform float uLv; void main() { if (vY < uLv - 0.4) discard; gl_FragColor = vec4(${'0.043, 0.082, 0.212'}, 1.0); }`,
    side: THREE.BackSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  return mesh;
}

/** crystal-cut berg geometry: noisy ellipsoid, then cut by random planes (flat crystal faces), flat-shaded */
export function icebergGeometry(seed: number, size: [number, number, number], depthRatio: number, cuts: number, detail: number, jitter = 0) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const r = xrng(seed * 131 + 17);
  const planes: { n: THREE.Vector3; d: number }[] = [];
  for (let i = 0; i < cuts; i++) {
    const up = i < Math.ceil(cuts * 0.4);
    const a = r() * Math.PI * 2;
    const el = up ? 0.35 + r() * 0.9 : -0.2 + r() * 0.8;
    const n = V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize();
    planes.push({ n, d: up ? 0.55 + r() * 0.35 : 0.62 + r() * 0.3 });
  }
  const p = g.attributes.position;
  const v = V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const u = v.clone();
    // radial noise: broad lumps + ridged creases
    const n1 = noise3(u.x * 1.6 + 3, u.y * 1.6, u.z * 1.6, seed);
    const n2 = noise3(u.x * 3.4, u.y * 3.4 + 7, u.z * 3.4, seed + 5);
    const ridge = 1 - Math.abs(n2 * 2 - 1);
    let rad = 0.78 + 0.34 * n1 + 0.14 * ridge * ridge;
    v.multiplyScalar(rad);
    // the top climbs to a peak, the bottom spreads into a shelf
    if (v.y > 0) v.y *= 1.0 + 0.35 * Math.pow(Math.max(0, u.y), 1.5) * (0.5 + n1);
    for (const pl of planes) {
      const dd = v.dot(pl.n) - pl.d;
      if (dd > 0) v.addScaledVector(pl.n, -dd);
    }
    if (jitter > 0) {
      // crystal facets: each shared vertex is nudged by a hash of its rest position, so every triangle gets its own plane
      const kx = Math.round(u.x * 997), ky = Math.round(u.y * 997), kz = Math.round(u.z * 997);
      v.x += (h3(kx, ky, kz, seed + 1) - 0.5) * 2 * jitter;
      v.y += (h3(kx, ky, kz, seed + 2) - 0.5) * 2 * jitter;
      v.z += (h3(kx, ky, kz, seed + 3) - 0.5) * 2 * jitter;
    }
    v.x *= size[0];
    v.z *= size[2];
    v.y = v.y > 0 ? v.y * size[1] : v.y * size[1] * depthRatio;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export class Iceberg {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  readonly opts: Required<Omit<IcebergOpts, 'calving'>> & { calving: CalveEvent[] };
  private chunks: { ev: CalveEvent; mesh: THREE.Mesh; rnd: () => number; ty: number; p0: THREE.Vector3; v0: THREE.Vector3; spin: THREE.Vector3 }[] = [];
  /** the berg's waterline footprint (local half extents) for foam and shelf glow */
  readonly footprint: { rx: number; rz: number };
  private ocean: Ocean | null = null;
  private chunkGeo: THREE.BufferGeometry[] = [];

  constructor(readonly env: ExtEnv, o: IcebergOpts = {}) {
    this.opts = { size: [18, 14, 16], depthRatio: 1.4, seed: 3, cuts: 16, detail: 3, snow: 0.9, level: 0, waterWidth: 2.5, calving: [], ...o };
    const op = this.opts;
    const geo = crystalBerg(op.size, op.seed);
    this.mat = makeIceMaterial(env, { level: op.level, snow: op.snow, snowY: op.level + op.size[1] * 0.30, height: op.size[1], inkPx: 5.6 });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.userData.normalMaterial = flatNormalMaterial(); // the ink is drawn inside the ice shader along the patch borders; the post pass only outlines the silhouette
    this.group.add(this.mesh);
    this.footprint = { rx: op.size[0] * 0.78, rz: op.size[2] * 0.78 };
    // chunk shapes for calving (3 variants)
    for (let i = 0; i < 3; i++) this.chunkGeo.push(crystalChunk({ seed: op.seed * 7 + i, size: [1, 0.8, 1], cuts: 9, chips: 4, bevels: 3, base: -0.5 }));
    for (const ev of op.calving) {
      const rnd = xrng((ev.seed ?? 1) * 977 + 5);
      const m = new THREE.Mesh(this.chunkGeo[Math.floor(rnd() * 3)], this.mat);
      m.scale.setScalar(ev.size);
      m.userData.normalMaterial = this.mesh.userData.normalMaterial;
      m.visible = false;
      this.group.add(m);
      const p0 = V3(ev.x, ev.y ?? op.size[1] * 0.45, ev.z);
      const v0 = V3(ev.vx ?? (rnd() - 0.5) * 2, 0.5 + rnd(), ev.vz ?? (rnd() - 0.5) * 2 + Math.sign(ev.z) * 1.5);
      // time to the water: y0 + vy t - 4.9 t^2 = level - 0.2
      const y0 = p0.y - op.level, vy = v0.y;
      const disc = vy * vy + 19.6 * (y0 + 0.2);
      const ty = (vy + Math.sqrt(Math.max(disc, 0))) / 9.8;
      this.chunks.push({ ev, mesh: m, rnd, ty, p0, v0, spin: V3((rnd() - 0.5) * 3, (rnd() - 0.5) * 3, (rnd() - 0.5) * 3) });
    }
  }
  /** let chunks and the berg ride the ocean's swell (optional) */
  attachOcean(oc: Ocean) {
    this.ocean = oc;
  }
  /** the ocean foam ring around the berg's waterline (push into ocean.rings) */
  foamRing(): FoamRing {
    const p = this.group.position;
    return { x: p.x, z: p.z, rx: this.footprint.rx, rz: this.footprint.rz, width: this.opts.waterWidth, strength: 0.9 };
  }
  /** the glow of the submerged shelf for the ocean shader (push into ocean.shelves) */
  shelf(): Shelf {
    const p = this.group.position;
    return { x: p.x, z: p.z, rx: this.footprint.rx * 1.25, rz: this.footprint.rz * 1.25, glow: 0.85 };
  }
  /** splash rings from the calving chunks at time t (push into ocean.rings) */
  splashRings(t: number): FoamRing[] {
    const out: FoamRing[] = [];
    const bp = this.group.position;
    for (const c of this.chunks) {
      const ts = c.ev.t0 + c.ty;
      const k = t - ts;
      if (k < 0 || k > 3.2) continue;
      const x = bp.x + c.p0.x + c.v0.x * c.ty, z = bp.z + c.p0.z + c.v0.z * c.ty;
      const r = 0.5 + c.ev.size * (0.6 + 2.2 * Math.pow(k, 0.55));
      out.push({ x, z, rx: r, rz: r, width: 0.7 + c.ev.size * 0.25, strength: clamp(1 - k / 3.2) });
    }
    return out;
  }
  update(t: number) {
    const bp = this.group.position;
    for (const c of this.chunks) {
      const k = t - c.ev.t0;
      const m = c.mesh;
      if (k < 0) { m.visible = false; continue; }
      m.visible = true;
      const lvl = this.opts.level;
      if (k < c.ty) {
        // free fall, tumbling
        m.position.set(c.p0.x + c.v0.x * k, c.p0.y + c.v0.y * k - 4.9 * k * k, c.p0.z + c.v0.z * k);
        m.rotation.set(c.spin.x * k, c.spin.y * k, c.spin.z * k);
      } else {
        // afloat: bobbing on the swell, drifting away slowly
        const k2 = k - c.ty;
        const drift = 1 - Math.exp(-k2 * 0.8);
        const x = c.p0.x + c.v0.x * c.ty + c.v0.x * 0.35 * drift, z = c.p0.z + c.v0.z * c.ty + c.v0.z * 0.35 * drift;
        const sink = Math.exp(-k2 * 2.2) * 1.6 * c.ev.size; // plunges, then pops up
        const wy = this.ocean ? this.ocean.heightAt(bp.x + x, bp.z + z, t) : lvl;
        m.position.set(x, wy - bp.y + c.ev.size * 0.18 - sink * Math.cos(k2 * 3.0) * Math.exp(-k2 * 0.9), z);
        const fall = Math.exp(-k2 * 1.5);
        m.rotation.set(c.spin.x * c.ty * fall + 0.12 * Math.sin(t * 1.3 + c.ev.seed!), c.spin.y * c.ty, c.spin.z * c.ty * fall + 0.10 * Math.sin(t * 1.1));
      }
    }
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.chunkGeo.forEach((g) => g.dispose());
  }
}

/** a scatter of small floating chunks ("brash ice") bobbing on the swell */
export class IceField {
  readonly group = new THREE.Group();
  private items: { m: THREE.Mesh; x: number; z: number; phase: number; drift: number; s: number }[] = [];
  constructor(readonly env: ExtEnv, readonly ocean: Ocean | null, count: number, area: { cx: number; cz: number; rx: number; rz: number }, seed = 3, size: [number, number] = [0.6, 2.4], keepOut?: { x: number; z: number; r: number }) {
    const r = xrng(seed * 31 + 9);
    const mat = makeIceMaterial(env, { snow: 0.7 });
    const geos = [0, 1, 2].map((i) => crystalChunk({ seed: seed * 5 + i, size: [1, 0.6, 1], cuts: 10, chips: 3, bevels: 3, base: -0.45 }));
    for (let i = 0; i < count; i++) {
      let x = 0, z = 0, tries = 0;
      do {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r());
        x = area.cx + Math.cos(a) * rr * area.rx;
        z = area.cz + Math.sin(a) * rr * area.rz;
      } while (keepOut && Math.hypot(x - keepOut.x, z - keepOut.z) < keepOut.r && ++tries < 20);
      const s = lerp(size[0], size[1], Math.pow(r(), 2));
      const m = new THREE.Mesh(geos[i % 3], mat);
      m.userData.normalMaterial = flatNormalMaterial();
      m.scale.set(s, s, s);
      m.rotation.y = r() * 6.28;
      this.group.add(m);
      this.items.push({ m, x, z, phase: r() * 6.28, drift: 0.05 + r() * 0.12, s });
    }
  }
  update(t: number) {
    for (const it of this.items) {
      const x = it.x + Math.sin(t * 0.07 + it.phase) * it.drift * 20, z = it.z + Math.cos(t * 0.05 + it.phase) * it.drift * 20;
      const y = this.ocean ? this.ocean.heightAt(x, z, t) : 0;
      it.m.position.set(x, y + it.s * 0.12, z);
      it.m.rotation.x = 0.08 * Math.sin(t * 0.9 + it.phase);
      it.m.rotation.z = 0.08 * Math.sin(t * 0.7 + it.phase * 2);
    }
  }
}

// =====================================================================================================================
// AIR: far ranges, soft puffs (fog banks, 3D cumulus), light shafts (god rays), motes, birds
// =====================================================================================================================
export interface RangeLayer {
  /** distance of the silhouette cylinder from the camera, metres (stay under the far plane) */
  radius: number;
  /** tallest peak above the water line, metres */
  height: number;
  /** rock colour before haze */
  color: string;
  /** 0..1 how much of the haze colour is mixed in (distance) */
  haze: number;
  seed: number;
  /** peaks per full circle (about) */
  freq?: number;
  /** 0..1 snow caps */
  snow?: number;
  /** 0..1 pine-fringe along the top edge */
  trees?: number;
  /** only draw this arc: centre azimuth degrees and half width (undefined = all round) */
  arc?: [number, number];
}
export class FarRanges {
  readonly group = new THREE.Group();
  private mats: THREE.ShaderMaterial[] = [];
  constructor(readonly env: ExtEnv, layers: RangeLayer[], readonly base = 0, readonly follow = 1) {
    for (const L of layers) {
      const geo = new THREE.CylinderGeometry(L.radius, L.radius, L.height * 1.35 + 20, 160, 1, true);
      geo.translate(0, (L.height * 1.35 + 20) / 2 - 10, 0);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...env.u,
          uRock: { value: C(L.color) }, uHazeK: { value: L.haze }, uSeed: { value: L.seed }, uFreq: { value: L.freq ?? 5 }, uH: { value: L.height },
          uSnow: { value: L.snow ?? 0 }, uTrees: { value: L.trees ?? 0 },
          uArc: { value: L.arc ? new THREE.Vector2((L.arc[0] * Math.PI) / 180, (L.arc[1] * Math.PI) / 180) : new THREE.Vector2(0, 99) },
        },
        side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
        vertexShader: `varying vec3 vL; varying vec3 vW; void main(){ vL = position; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */ `
          ${GLSL_NOISE}
          uniform float uNight;
          ${GLSL_SKY}
          uniform vec3 uRock; uniform float uHazeK; uniform float uSeed; uniform float uFreq; uniform float uH; uniform float uSnow; uniform float uTrees; uniform vec2 uArc; uniform vec3 uCam;
          uniform vec3 uKeyCol; uniform vec3 uKeyDir; uniform vec3 uAmbSky;
          varying vec3 vL; varying vec3 vW;
          float ridge(float a) {
            vec2 p = vec2(cos(a), sin(a)) * uFreq * 0.55 + uSeed * 7.0;
            float n = fbm(p) ; float r = 1.0 - abs(fbm(p * 1.7 + 3.0) * 2.0 - 1.0);
            return clamp(0.12 + 0.55 * n + 0.45 * r * r - 0.05, 0.0, 1.0);
          }
          void main() {
            float a = atan(vL.x, vL.z);
            float da = abs(mod(a - uArc.x + 3.14159, 6.28318) - 3.14159);
            if (da > uArc.y) discard;
            float edgeA = 1.0 - smoothstep(uArc.y * 0.8, uArc.y, da);
            float h = ridge(a) * uH + (uArc.y < 9.0 ? 0.0 : 0.0);
            float e = 0.01;
            float slope = (ridge(a + e) - ridge(a - e)) / (2.0 * e);
            float y = vL.y;
            // tree fringe
            float tr = uTrees * (vn(vec2(a * 160.0, 3.0)) * 0.5 + 0.2) * 6.0 * smoothstep(8.0, 30.0, uH);
            float top = h + tr * (0.5 + 0.5 * step(0.4, vn(vec2(a * 60.0, 9.0))));
            if (y > top) discard;
            vec2 sd = normalize(uKeyDir.xz + 1e-4);
            vec2 outward = normalize(vec2(sin(a), cos(a)));
            // faces turned to the sun are lit: slope sign against the sun's side
            float side = dot(vec2(cos(a), -sin(a)), sd) ;
            float lit = smoothstep(-0.4, 0.4, -slope * side * 0.8 + dot(outward, sd) * 0.5);
            vec3 rock = uRock * mix(0.62, 1.12, lit);
            rock = mix(rock, rock * uKeyCol * 1.2 / max(max(uKeyCol.r, uKeyCol.g), max(uKeyCol.b, 0.01)), 0.25 * lit);
            float snowLine = uH * (0.55 + 0.1 * vn(vec2(a * 30.0, y * 0.05)));
            float sn = smoothstep(snowLine - 2.0, snowLine + 2.0, y) * uSnow * (1.0 - uTrees);
            rock = mix(rock, mix(vec3(0.72, 0.78, 0.98), vec3(1.0), lit) , sn);
            // gullies
            rock *= 0.9 + 0.2 * vn(vec2(a * 90.0, y * 0.12));
            // haze: toward the horizon colour of this heading, stronger low down
            vec3 dir = normalize(vW - uCam);
            vec3 hz = horizonAt(dir);
            float low = smoothstep(uH * 0.5, 0.0, y);
            float k = clamp(uHazeK + low * (1.0 - uHazeK) * 0.55, 0.0, 1.0);
            vec3 col = mix(rock, hz, k);
            float aa = smoothstep(top, top - 0.6, y) * edgeA;
            gl_FragColor = vec4(col, max(aa, 0.0));
          }`,
      });
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      m.renderOrder = -5 + layers.indexOf(L) * 0.01 - layers.indexOf(L) * 0.01;
      m.renderOrder = -9 + (layers.length - layers.indexOf(L)) * 0.1;
      m.layers.set(1);
      this.group.add(m);
      this.mats.push(mat);
    }
  }
  update(camera: THREE.Camera) {
    this.group.position.set(camera.position.x * this.follow, this.base, camera.position.z * this.follow);
  }
}

// ------------------------------------------------------------------ soft puffs: fog banks and cumulus
export interface Puff { x: number; y: number; z: number; s: number }
export interface PuffOpts {
  puffs: Puff[];
  /** 'fog': flat, low alpha, no shading. 'cloud': shaded like a sphere lit by the key (painted 3 tones) */
  mode?: 'fog' | 'cloud';
  /** colours: lit, shade (cloud) or just lit (fog) */
  lit?: string; shade?: string;
  alpha?: number;
  /** wind drift m/s (x, z); puffs wrap inside `wrap` (a box of this size, centred on the puff cloud) */
  wind?: [number, number];
  wrap?: [number, number];
  /** puffs fade out when closer to the camera than this (metres) */
  nearFade?: number;
  /** vertical squash of fog puffs */
  squash?: number;
  seed?: number;
  /** let the haze eat them with distance */
  hazy?: boolean;
}
export class PuffField {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  constructor(readonly env: ExtEnv, o: PuffOpts) {
    const n = o.puffs.length;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const off = new Float32Array(n * 4);
    const r = xrng((o.seed ?? 1) * 17 + 3);
    o.puffs.forEach((p, i) => { off[i * 4] = p.x; off[i * 4 + 1] = p.y; off[i * 4 + 2] = p.z; off[i * 4 + 3] = p.s; });
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    const sd = new Float32Array(n);
    for (let i = 0; i < n; i++) sd[i] = r();
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 1));
    geo.instanceCount = n;
    // wrap box around the centroid
    const c = V3();
    o.puffs.forEach((p) => c.add(V3(p.x, p.y, p.z)));
    c.multiplyScalar(1 / Math.max(n, 1));
    const fog = (o.mode ?? 'cloud') === 'fog';
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...env.u,
        uLitC: { value: C(o.lit ?? '#ffffff') }, uShadeC: { value: C(o.shade ?? '#8a9ac8') }, uAlpha: { value: o.alpha ?? (fog ? 0.35 : 0.95) },
        uWind: { value: new THREE.Vector2(...(o.wind ?? [0.4, 0.1])) }, uWrap: { value: new THREE.Vector2(...(o.wrap ?? [1e6, 1e6])) }, uCen: { value: c },
        uNear: { value: o.nearFade ?? 6 }, uSquash: { value: o.squash ?? (fog ? 0.32 : 1) }, uFog: { value: fog ? 1 : 0 }, uHazy: { value: o.hazy === false ? 0 : 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aOff; attribute float aSeed;
        uniform float uTime; uniform vec2 uWind; uniform vec2 uWrap; uniform vec3 uCen; uniform float uSquash;
        varying vec2 vUv; varying float vSeed; varying float vDepth; varying vec3 vWP; varying float vS;
        void main() {
          vec3 c = aOff.xyz;
          vec2 w = uWind * uTime;
          c.xz = uCen.xz + mod(c.xz - uCen.xz + w + uWrap * 0.5, uWrap) - uWrap * 0.5;
          vec4 mv = viewMatrix * vec4(c, 1.0);
          float s = aOff.w;
          mv.xy += position.xy * vec2(s, s * uSquash);
          vUv = position.xy; vSeed = aSeed; vDepth = -mv.z; vWP = c; vS = s;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform float uNight;
        ${GLSL_SKY}
        uniform vec3 uLitC; uniform vec3 uShadeC; uniform float uAlpha; uniform float uNear; uniform float uFog; uniform float uHazy;
        uniform vec3 uKeyDir; uniform vec3 uKeyCol; uniform vec3 uCam;
        varying vec2 vUv; varying float vSeed; varying float vDepth; varying vec3 vWP; varying float vS;
        void main() {
          float r2 = dot(vUv, vUv);
          if (r2 > 1.0) discard;
          // ragged edge: noise eats the rim
          float n = vn(vUv * 2.6 + vSeed * 31.0 + uTime * 0.03);
          float edge = 1.0 - r2 + (n - 0.5) * 0.55;
          if (edge < 0.0) discard;
          float a;
          vec3 col;
          if (uFog > 0.5) {
            a = smoothstep(0.0, 0.7, edge) * uAlpha;
            col = mix(uShadeC, uLitC, 0.55 + 0.45 * smoothstep(0.0, 0.9, edge));
          } else {
            vec3 nrm = vec3(vUv, sqrt(max(1.0 - r2, 0.0)));
            vec3 Lv = normalize((viewMatrix * vec4(normalize(uKeyDir), 0.0)).xyz);
            float lam = dot(nrm, Lv) * 0.5 + 0.5 + (n - 0.5) * 0.15;
            float t1 = smoothstep(0.38, 0.44, lam), t2 = smoothstep(0.66, 0.72, lam);
            col = mix(uShadeC, mix(uShadeC * 0.5 + uLitC * 0.5, uLitC, t2), t1);
            a = smoothstep(0.0, 0.08, edge) * uAlpha;
          }
          a *= smoothstep(uNear * 0.35, uNear, vDepth);
          vec3 dir = normalize(vWP - uCam);
          if (uHazy > 0.5) col = mix(col, horizonAt(dir), clamp(1.0 - exp(-vDepth * uHazeD * 0.8), 0.0, 0.85));
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.layers.set(1);
  }
}
/** puffs for one cumulus: a flat-bottomed heap of overlapping blobs */
export function cumulusPuffs(cx: number, cy: number, cz: number, radius: number, n: number, seed: number): Puff[] {
  const r = xrng(seed * 41 + 7);
  const out: Puff[] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * radius;
    const hgt = (1 - d / radius) * radius * 0.55 * (0.4 + r() * 0.6);
    out.push({ x: cx + Math.cos(a) * d, y: cy + hgt + radius * 0.15, z: cz + Math.sin(a) * d * 0.7, s: radius * (0.28 + 0.3 * r() * (1 - d / radius * 0.5)) });
  }
  return out;
}
/** a bank of ground fog: wide flat puffs scattered over a rectangle */
export function fogPuffs(cx: number, y: number, cz: number, w: number, d: number, n: number, size: [number, number], seed: number): Puff[] {
  const r = xrng(seed * 23 + 1);
  const out: Puff[] = [];
  for (let i = 0; i < n; i++) out.push({ x: cx + (r() - 0.5) * w, y: y + r() * 1.2, z: cz + (r() - 0.5) * d, s: lerp(size[0], size[1], r()) });
  return out;
}

// ------------------------------------------------------------------ light shafts (god rays)
export interface ShaftOpts {
  /** shaft starting points are scattered over this box (world), each runs along `dir` for `length` */
  origin: THREE.Vector3; spread: [number, number];
  dir: THREE.Vector3; length: number; width: [number, number];
  count: number; color?: string; intensity?: number; seed?: number;
  /** stripes along the shaft (dust streaks) */
  streaks?: number;
}
export class LightShafts {
  /** shafts are placed in world space by their own shader: move them with this, not mesh.position */
  readonly offset = new THREE.Vector3();
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  constructor(readonly env: ExtEnv, o: ShaftOpts) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const r = xrng((o.seed ?? 1) * 53 + 11);
    const off = new Float32Array(o.count * 4), pr = new Float32Array(o.count * 4);
    for (let i = 0; i < o.count; i++) {
      off[i * 4] = o.origin.x + (r() - 0.5) * o.spread[0];
      off[i * 4 + 1] = o.origin.y;
      off[i * 4 + 2] = o.origin.z + (r() - 0.5) * o.spread[1];
      off[i * 4 + 3] = lerp(o.width[0], o.width[1], r());
      pr[i * 4] = r(); pr[i * 4 + 1] = 0.4 + 0.6 * r(); pr[i * 4 + 2] = r(); pr[i * 4 + 3] = r();
    }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    geo.setAttribute('aPr', new THREE.InstancedBufferAttribute(pr, 4));
    geo.instanceCount = o.count;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...env.u, uOff: { value: new THREE.Vector3() }, uAxis: { value: o.dir.clone().normalize() }, uLen: { value: o.length }, uCol: { value: C(o.color ?? '#fff2c0') }, uInt: { value: o.intensity ?? 0.35 }, uStreaks: { value: o.streaks ?? 7 } },
      vertexShader: /* glsl */ `
        attribute vec4 aOff; attribute vec4 aPr; uniform vec3 uAxis; uniform float uLen; uniform vec3 uCam; uniform vec3 uOff;
        varying vec2 vUv; varying vec4 vPr; varying float vCamD;
        void main() {
          vec3 base = aOff.xyz + uOff;
          vec3 mid = base + uAxis * uLen * 0.5;
          vec3 toCam = normalize(uCam - mid);
          vec3 side = normalize(cross(uAxis, toCam));
          vec3 wp = base + uAxis * (position.y * uLen) + side * (position.x * aOff.w * (0.55 + 0.9 * position.y));
          vUv = uv; vPr = aPr; vCamD = length(uCam - mid);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform vec3 uCol; uniform float uInt; uniform float uStreaks; uniform float uTime;
        varying vec2 vUv; varying vec4 vPr; varying float vCamD;
        void main() {
          float x = vUv.x * 2.0 - 1.0;
          float across = smoothstep(1.0, 0.15, abs(x));
          float along = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
          float st = 0.55 + 0.45 * vn(vec2(x * uStreaks + vPr.z * 20.0, vUv.y * 2.0 + uTime * 0.05 + vPr.w * 9.0));
          float flick = 0.8 + 0.2 * sin(uTime * 0.7 + vPr.x * 40.0);
          float a = across * across * along * st * flick * vPr.y * uInt * smoothstep(2.0, 14.0, vCamD);
          gl_FragColor = vec4(uCol * a, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.layers.set(1);
  }
}

// ------------------------------------------------------------------ motes: dust in light, plankton, pollen, fireflies, snow
export interface MoteOpts {
  count: number; box: [number, number, number];
  /** drift velocity m/s */
  vel?: [number, number, number];
  /** size in px at 1 m (attenuates with distance) */
  size?: number; color?: string; alpha?: number; seed?: number;
  /** wobble amplitude (m) */
  wobble?: number;
  /** blink (fireflies): 0 = steady */
  blink?: number;
}
export class Motes {
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  constructor(readonly env: ExtEnv, o: MoteOpts) {
    const r = xrng((o.seed ?? 1) * 11 + 29);
    const pos = new Float32Array(o.count * 3), sd = new Float32Array(o.count);
    for (let i = 0; i < o.count; i++) { pos[i * 3] = r(); pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r(); sd[i] = r(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...env.u, uBox: { value: V3(...o.box) }, uVel: { value: V3(...(o.vel ?? [0, 0.05, 0])) }, uSize: { value: o.size ?? 5 }, uCol: { value: C(o.color ?? '#ffffff') }, uAlpha: { value: o.alpha ?? 0.7 }, uWob: { value: o.wobble ?? 0.3 }, uBlink: { value: o.blink ?? 0 }, uPx: { value: 1080 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform vec3 uBox; uniform vec3 uVel; uniform float uSize; uniform float uWob; uniform float uBlink; uniform float uPx; uniform vec3 uCam; uniform float uTime;
        varying float vA;
        void main() {
          vec3 p = position * uBox + uVel * uTime + vec3(sin(uTime * 0.7 + aSeed * 60.0), sin(uTime * 0.9 + aSeed * 30.0), cos(uTime * 0.6 + aSeed * 45.0)) * uWob;
          vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
          vec3 wp = uCam + rel;
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 0.1);
          gl_PointSize = clamp(uSize * (0.4 + aSeed) * uPx / (d * 12.0), 1.0, 28.0);
          float edge = 1.0 - smoothstep(0.35, 0.5, length(rel / uBox));
          float bl = uBlink > 0.0 ? smoothstep(0.2, 0.9, 0.5 + 0.5 * sin(uTime * uBlink * (0.5 + aSeed) + aSeed * 90.0)) : 1.0;
          vA = edge * bl * (0.5 + 0.5 * sin(uTime * 1.3 + aSeed * 50.0));
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol; uniform float uAlpha; varying float vA;
        void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; float a = smoothstep(1.0, 0.0, r) * vA * uAlpha; gl_FragColor = vec4(uCol * (1.0 + 0.6 * a), a); }`,
      transparent: true, depthWrite: false, fog: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.layers.set(1);
  }
  /** set the pixel height of the output (for point size scaling) */
  setViewport(h: number) {
    this.mat.uniforms.uPx.value = h / 1.0 * 0.5;
  }
}

// ------------------------------------------------------------------ birds
export class BirdFlock {
  readonly mesh: THREE.Mesh;
  constructor(readonly env: ExtEnv, o: { count: number; center: THREE.Vector3; radius: number; speed?: number; size?: number; color?: string; seed?: number; spread?: number }) {
    // one bird: a body triangle and two wings of two segments each, flat in the xz plane (wings along x)
    const pos = [0, 0, 0.5, -0.12, 0, -0.35, 0.12, 0, -0.35];
    const wing = (sgn: number) => [0, 0, 0.3, sgn * 0.55, 0, 0.05, sgn * 0.5, 0, -0.18, 0, 0, -0.1, sgn * 0.55, 0, 0.05, sgn * 1.1, 0, -0.12, sgn * 0.95, 0, -0.35, sgn * 0.55, 0, 0.05, sgn * 0.5, 0, -0.18];
    const vtx = [...pos, ...wing(1), ...wing(-1)];
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vtx, 3));
    const r = xrng((o.seed ?? 1) * 61 + 5);
    const n = o.count;
    const inst = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { inst[i * 4] = r(); inst[i * 4 + 1] = r(); inst[i * 4 + 2] = r(); inst[i * 4 + 3] = r(); }
    geo.setAttribute('aI', new THREE.InstancedBufferAttribute(inst, 4));
    geo.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...env.u, uC: { value: o.center.clone() }, uR: { value: o.radius }, uSp: { value: o.speed ?? 0.12 }, uSz: { value: o.size ?? 0.5 }, uCol: { value: C(o.color ?? '#1a1220') }, uSpread: { value: o.spread ?? 6 } },
      vertexShader: /* glsl */ `
        attribute vec4 aI; uniform vec3 uC; uniform float uR; uniform float uSp; uniform float uSz; uniform float uSpread; uniform float uTime;
        void main() {
          float ang = uTime * uSp + aI.x * 0.8;               // the flock circles together, each a little apart
          vec3 off = vec3((aI.y - 0.5) * uSpread, (aI.z - 0.5) * uSpread * 0.5, (aI.w - 0.5) * uSpread);
          vec3 c = uC + vec3(cos(ang) * uR, sin(uTime * 0.35 + aI.y * 6.0) * 0.8, sin(ang) * uR) + off;
          vec3 fwd = normalize(vec3(-sin(ang), 0.0, cos(ang)));
          vec3 right = vec3(fwd.z, 0.0, -fwd.x);
          float flap = sin(uTime * (7.0 + aI.z * 3.0) + aI.w * 30.0);
          vec3 p = position;
          p.y += flap * abs(p.x) * 0.45;
          p.x *= 1.0 - 0.15 * (flap * 0.5 + 0.5);
          vec3 w = c + (right * p.x + vec3(0.0, 1.0, 0.0) * p.y + fwd * p.z) * uSz * (0.8 + aI.x * 0.5);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `uniform vec3 uCol; void main(){ gl_FragColor = vec4(uCol, 1.0); }`,
      side: THREE.DoubleSide, fog: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
  }
}

// =====================================================================================================================
// LAND: painted textures (local fallback), terrain, foliage scatter, castle + town builder
// =====================================================================================================================
/** The few painted textures this file needs. Swap them for the shared materials kit with setExtTextures(). */
export interface ExtTextures {
  grass: THREE.Texture; dirt: THREE.Texture; stone: THREE.Texture; roof: THREE.Texture; plaster: THREE.Texture; wood: THREE.Texture; sand: THREE.Texture; blade: THREE.Texture;
}
let TEX_OVERRIDE: Partial<ExtTextures> | null = null;
export function setExtTextures(t: Partial<ExtTextures> | null) {
  TEX_OVERRIDE = t;
  TEX_CACHE.clear();
}
const TEX_CACHE = new Map<string, THREE.Texture>();
function canvasTex(key: string, size: number, draw: (g: CanvasRenderingContext2D, s: number, r: () => number) => void, srgb = true) {
  const hit = TEX_CACHE.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  draw(g, size, xrng(key.length * 977 + size));
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, t);
  return t;
}
function wrapPaint(g: CanvasRenderingContext2D, s: number, f: (dx: number, dy: number) => void) {
  for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) { g.save(); g.translate(dx, dy); f(dx, dy); g.restore(); }
}
export const EXT_TEX = {
  /** greyscale-ish blade strokes: multiply over vertex colour */
  grass(): THREE.Texture {
    return TEX_OVERRIDE?.grass ?? canvasTex('grass', 512, (g, s, r) => {
      g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 2600; i++) {
        const x = r() * s, y = r() * s, l = 8 + r() * 22, a = -Math.PI / 2 + (r() - 0.5) * 0.9;
        const v = 150 + Math.floor(r() * 105);
        g.strokeStyle = `rgba(${v},${v},${v},0.55)`; g.lineWidth = 1 + r() * 2.2;
        wrapPaint(g, s, () => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); });
      }
    });
  },
  dirt(): THREE.Texture {
    return TEX_OVERRIDE?.dirt ?? canvasTex('dirt', 512, (g, s, r) => {
      g.fillStyle = '#c9b49a'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 1800; i++) { const v = 150 + Math.floor(r() * 100); g.fillStyle = `rgba(${v},${v - 15},${v - 40},0.35)`; const x = r() * s, y = r() * s, w = 3 + r() * 9; wrapPaint(g, s, () => g.fillRect(x, y, w, w * 0.6)); }
    });
  },
  /** ashlar blocks: warm-grey, per-block colour, dark mortar, a painted edge highlight */
  stone(): THREE.Texture {
    return TEX_OVERRIDE?.stone ?? canvasTex('stone', 1024, (g, s, r) => {
      g.fillStyle = '#4a4650'; g.fillRect(0, 0, s, s);
      const rows = 8, rh = s / rows;
      for (let j = 0; j < rows; j++) {
        const cols = 4 + (j % 2 ? 0 : 0), cw = s / cols, off = j % 2 ? cw / 2 : 0;
        for (let i = -1; i <= cols; i++) {
          const x = i * cw + off, y = j * rh;
          const v = 168 + Math.floor(r() * 58), w = Math.floor(r() * 18);
          g.fillStyle = `rgb(${v + w},${v + 2},${v - w})`;
          g.fillRect(x + 4, y + 4, cw - 8, rh - 8);
          g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 4, y + 4, cw - 8, 5);
          g.fillStyle = 'rgba(40,30,50,0.20)'; g.fillRect(x + 4, y + rh - 12, cw - 8, 8);
          for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${r() < 0.5 ? 255 : 60},${r() < 0.5 ? 250 : 60},${r() < 0.5 ? 245 : 70},0.07)`; g.fillRect(x + 6 + r() * (cw - 14), y + 6 + r() * (rh - 14), 3 + r() * 9, 2 + r() * 6); }
        }
      }
    });
  },
  roof(): THREE.Texture {
    return TEX_OVERRIDE?.roof ?? canvasTex('roof', 512, (g, s, r) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
      const rows = 10, rh = s / rows;
      for (let j = 0; j < rows; j++) {
        const cols = 8, cw = s / cols, off = j % 2 ? cw / 2 : 0;
        for (let i = -1; i <= cols; i++) {
          const v = 205 + Math.floor(r() * 50);
          g.fillStyle = `rgb(${v},${v},${v})`;
          g.beginPath(); g.roundRect(i * cw + off + 2, j * rh, cw - 4, rh * 1.5, [0, 0, cw * 0.4, cw * 0.4]); g.fill();
          g.strokeStyle = 'rgba(60,30,40,0.55)'; g.lineWidth = 3; g.stroke();
        }
      }
    });
  },
  plaster(): THREE.Texture {
    return TEX_OVERRIDE?.plaster ?? canvasTex('plaster', 512, (g, s, r) => {
      g.fillStyle = '#f1e4cc'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 1400; i++) { const v = 215 + Math.floor(r() * 40); g.fillStyle = `rgba(${v},${v - 10},${v - 36},0.22)`; wrapPaint(g, s, () => g.fillRect(r() * s, r() * s, 4 + r() * 14, 4 + r() * 10)); }
      // half timbers
      g.fillStyle = '#4a3020';
      g.fillRect(0, 0, s, 18); g.fillRect(0, s - 18, s, 18); g.fillRect(0, 0, 18, s); g.fillRect(s - 18, 0, 18, s);
      g.save(); g.translate(s / 2, s / 2); g.rotate(Math.PI / 4); g.fillRect(-s * 0.7, -8, s * 1.4, 16); g.restore();
    });
  },
  wood(): THREE.Texture {
    return TEX_OVERRIDE?.wood ?? canvasTex('wood', 512, (g, s, r) => {
      g.fillStyle = '#9a6a3c'; g.fillRect(0, 0, s, s);
      const n = 8;
      for (let i = 0; i < n; i++) {
        const v = 120 + Math.floor(r() * 50);
        g.fillStyle = `rgb(${v + 40},${v},${v - 50})`; g.fillRect(0, (i * s) / n + 3, s, s / n - 6);
        for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(60,30,10,${0.1 + r() * 0.2})`; g.lineWidth = 1 + r() * 2; const y = (i * s) / n + 6 + r() * (s / n - 12); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + (r() - 0.5) * 6, s * 0.6, y + (r() - 0.5) * 6, s, y); g.stroke(); }
      }
    });
  },
  sand(): THREE.Texture {
    return TEX_OVERRIDE?.sand ?? canvasTex('sand', 512, (g, s, r) => {
      g.fillStyle = '#e6d6aa'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 40; i++) { const y = (i / 40) * s; g.strokeStyle = `rgba(190,165,110,${0.12 + r() * 0.12})`; g.lineWidth = 2 + r() * 3; g.beginPath(); for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x * 0.04 + i) * 6); g.stroke(); }
      for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(255,250,225,${r() * 0.3})`; g.fillRect(r() * s, r() * s, 2, 2); }
    });
  },
  /** one grass blade tuft with alpha, for crossed-quad tufts */
  blade(): THREE.Texture {
    return TEX_OVERRIDE?.blade ?? canvasTex('blade', 256, (g, s, r) => {
      g.clearRect(0, 0, s, s);
      for (let i = 0; i < 14; i++) {
        const x = s * (0.15 + 0.7 * (i / 13)) + (r() - 0.5) * 12, h = s * (0.5 + 0.45 * r()), lean = (r() - 0.5) * 60;
        const gr = g.createLinearGradient(0, s, 0, s - h);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#f0f0f0');
        g.fillStyle = gr; g.beginPath(); g.moveTo(x - 7, s); g.quadraticCurveTo(x - 2 + lean * 0.4, s - h * 0.6, x + lean, s - h); g.quadraticCurveTo(x + 4 + lean * 0.4, s - h * 0.6, x + 7, s); g.fill();
      }
    }, true);
  },
};

/** painted-detail clamp: set texture repeat so one tile covers `metres` of ground */
function tiled(t: THREE.Texture, repeat: number) {
  const c = t.clone();
  c.needsUpdate = true;
  c.repeat.set(repeat, repeat);
  return c;
}

/** bake box-projected UVs (world-ish scale: 1 uv = `metres`) into a geometry already in its final space */
export function boxUV(geo: THREE.BufferGeometry, metres: number) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / metres; uv[i * 2 + 1] = v / metres;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** wind sway for any MeshStandardMaterial: bends vertices above y = 0 (local) by sin(t); amp in metres per metre of height */
export function injectSway(mat: THREE.Material, env: ExtEnv, amp = 0.08, freq = 1.4, instanced = true) {
  const m = mat as THREE.MeshStandardMaterial;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = env.u.uTime as { value: number };
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       { float ph = ${instanced ? 'instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23' : 'position.x * 0.5'};
         float hh = max(position.y, 0.0);
         transformed.x += sin(uTime * ${freq.toFixed(2)} + ph + hh * 0.6) * ${amp.toFixed(3)} * hh;
         transformed.z += cos(uTime * ${(freq * 0.8).toFixed(2)} + ph * 1.3 + hh * 0.5) * ${amp.toFixed(3)} * 0.7 * hh; }`,
    );
  };
  m.customProgramCacheKey = () => `sway${amp}${freq}${instanced}`;
  return m;
}

// ------------------------------------------------------------------ terrain
export interface TerrainOpts {
  size?: number; seg?: number; seed?: number;
  /** base shape in metres (x, z) -> y; fbm detail is added on top */
  shape?: (x: number, z: number) => number;
  /** 0..1 "this is the road / path" mask (dirt, with wheel ruts) */
  road?: (x: number, z: number) => number;
  detail?: number;
  colors?: { grassA: string; grassB: string; dirt: string; rock: string; dry?: string };
  center?: [number, number];
  /** texture repeat in metres per tile */
  tile?: number;
}
export class Terrain {
  readonly mesh: THREE.Mesh;
  readonly size: number;
  private shape: (x: number, z: number) => number;
  private detail: number;
  private seed: number;
  constructor(readonly env: ExtEnv, o: TerrainOpts = {}) {
    this.size = o.size ?? 160;
    const seg = o.seg ?? 160;
    this.seed = o.seed ?? 1;
    this.detail = o.detail ?? 0.7;
    this.shape = o.shape ?? (() => 0);
    const cx = o.center?.[0] ?? 0, cz = o.center?.[1] ?? 0;
    const geo = new THREE.PlaneGeometry(this.size, this.size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const cA = C(o.colors?.grassA ?? '#7fb23a'), cB = C(o.colors?.grassB ?? '#3f7f2c'), cD = C(o.colors?.dirt ?? '#c8a574'), cR = C(o.colors?.rock ?? '#8a8478'), cDry = C(o.colors?.dry ?? '#c9b24a');
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + cx, z = p.getZ(i) + cz;
      p.setXYZ(i, p.getX(i) + cx, this.heightAt(x, z), p.getZ(i) + cz);
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
      const patch = noise3(x * 0.07, 0, z * 0.07, this.seed + 3), fine = noise3(x * 0.5, 3, z * 0.5, this.seed + 9);
      tmp.copy(cB).lerp(cA, clamp(patch * 1.3 - 0.1 + (fine - 0.5) * 0.25));
      tmp.lerp(cDry, clamp((noise3(x * 0.03, 8, z * 0.03, this.seed + 21) - 0.55) * 2.2) * 0.5);
      const slope = 1 - nrm.getY(i);
      tmp.lerp(cR, clamp((slope - 0.18) * 4));
      const road = o.road ? o.road(x, z) : 0;
      if (road > 0) {
        // two wheel ruts darker, grass strip between them
        const rut = Math.pow(Math.abs(Math.sin(road * 9.0)), 0.5);
        const d2 = tmp.clone().copy(cD).multiplyScalar(0.82 + 0.18 * fine).multiplyScalar(0.78 + 0.22 * rut);
        tmp.lerp(d2, clamp(road * 1.6));
      }
      tmp.multiplyScalar(0.92 + 0.16 * fine);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
      void y;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = new Float32Array(p.count * 2);
    const tile = o.tile ?? 6;
    for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / tile; uv[i * 2 + 1] = p.getZ(i) / tile; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: EXT_TEX.grass(), roughness: 1, metalness: 0 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
  }
  heightAt(x: number, z: number) {
    return this.shape(x, z) + this.detail * (noise3(x * 0.05, 1, z * 0.05, this.seed) - 0.5) * 3.2 + this.detail * (noise3(x * 0.21, 2, z * 0.21, this.seed + 1) - 0.5) * 0.7;
  }
}

// ------------------------------------------------------------------ foliage scatter
function blobGeo(seed: number, r: number, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  const v = V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.88 + 0.24 * noise3(v.x * 2, v.y * 2, v.z * 2, seed); v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}
function paint(g: THREE.BufferGeometry, bottom: THREE.Color, top: THREE.Color, y0: number, y1: number) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  const t = new THREE.Color();
  for (let i = 0; i < p.count; i++) { t.copy(bottom).lerp(top, clamp((p.getY(i) - y0) / (y1 - y0))); c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export type FoliageKind = 'tree' | 'pine' | 'bush' | 'rock' | 'flower' | 'tuft' | 'cypress';
export interface ScatterOpts {
  kind: FoliageKind; count: number; seed?: number;
  /** keep only spots where this returns true (x, z, ground y) */
  where?: (x: number, z: number, y: number) => boolean;
  area: { cx: number; cz: number; rx: number; rz: number };
  scale?: [number, number];
  /** tint variety: base colours (hex) picked at random */
  palette?: string[];
  sway?: number;
}
/** an InstancedMesh of trees / pines / bushes / rocks / flowers / grass tufts standing on the terrain. */
export function scatter(env: ExtEnv, terrain: Terrain, o: ScatterOpts) {
  const r = xrng((o.seed ?? 1) * 733 + 19);
  const parts: THREE.BufferGeometry[] = [];
  const stdMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false });
  const k = o.kind;
  const white = C('#ffffff');
  if (k === 'tree') {
    const trunk = new THREE.CylinderGeometry(0.16, 0.28, 2.2, 7); trunk.translate(0, 1.1, 0);
    parts.push(paint(trunk, C('#4a2f1c'), C('#7a5030'), 0, 2.2));
    const b = [[0, 3.4, 0, 1.7], [0.9, 2.8, 0.3, 1.2], [-0.8, 3.0, -0.4, 1.3], [0.1, 4.3, 0.2, 1.1]];
    b.forEach((q, i) => { const g = blobGeo(i + 3, q[3]); g.translate(q[0], q[1], q[2]); parts.push(paint(g, C('#ffffff').multiplyScalar(0.55), white, q[1] - q[3], q[1] + q[3])); });
  } else if (k === 'pine') {
    const trunk = new THREE.CylinderGeometry(0.12, 0.2, 1.4, 6); trunk.translate(0, 0.7, 0);
    parts.push(paint(trunk, C('#3a2616'), C('#5a3a20'), 0, 1.4));
    for (let i = 0; i < 4; i++) { const g = new THREE.ConeGeometry(1.5 - i * 0.28, 1.8, 8); g.translate(0, 1.7 + i * 1.05, 0); parts.push(paint(g, C('#ffffff').multiplyScalar(0.5), white, 0.8 + i * 1.05, 2.6 + i * 1.05)); }
  } else if (k === 'cypress') {
    const g = new THREE.CylinderGeometry(0.05, 0.7, 5, 8); g.translate(0, 2.5, 0); parts.push(paint(g, C('#ffffff').multiplyScalar(0.5), white, 0, 5));
  } else if (k === 'bush') {
    for (let i = 0; i < 3; i++) { const g = blobGeo(i + 11, 0.7 - i * 0.1); g.translate((i - 1) * 0.5, 0.5 + i * 0.1, (i % 2) * 0.3); parts.push(paint(g, C('#ffffff').multiplyScalar(0.55), white, 0, 1.2)); }
  } else if (k === 'rock') {
    const g = new THREE.DodecahedronGeometry(0.8, 0); const p = g.attributes.position; const v = V3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.8 + 0.4 * noise3(v.x * 3, v.y * 3, v.z * 3, 4)); v.y *= 0.7; p.setXYZ(i, v.x, v.y + 0.3, v.z); }
    g.computeVertexNormals(); parts.push(paint(g, C('#ffffff').multiplyScalar(0.62), white, -0.3, 0.9));
  } else if (k === 'flower') {
    const st = new THREE.CylinderGeometry(0.015, 0.02, 0.35, 4); st.translate(0, 0.17, 0); parts.push(paint(st, C('#2f6f2a'), C('#4a9a38'), 0, 0.35));
    const hd = new THREE.IcosahedronGeometry(0.09, 0); hd.translate(0, 0.38, 0); parts.push(paint(hd, white, white, 0, 1));
  }
  let geo: THREE.BufferGeometry;
  let mat: THREE.Material = stdMat;
  if (k === 'tuft') {
    const q = new THREE.PlaneGeometry(0.55, 0.42); q.translate(0, 0.21, 0);
    const q2 = q.clone().rotateY(Math.PI / 2), q3 = q.clone().rotateY(Math.PI / 4);
    geo = mergeGeometries([q, q2, q3].map((x) => x.toNonIndexed()))!;
    mat = new THREE.MeshStandardMaterial({ map: EXT_TEX.blade(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, color: '#ffffff' });
    injectSway(mat, env, o.sway ?? 0.35, 2.0);
  } else {
    geo = mergeGeometries(parts.map((x) => (x.index ? x.toNonIndexed() : x)))!;
    if (k === 'tree' || k === 'bush' || k === 'pine' || k === 'cypress') injectSway(stdMat, env, o.sway ?? 0.012, 1.1);
  }
  const mesh = new THREE.InstancedMesh(geo, mat, o.count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = V3(), sc = V3(), e = new THREE.Euler();
  const pal = (o.palette ?? ['#ffffff']).map((x) => C(x));
  let n = 0, tries = 0;
  while (n < o.count && tries++ < o.count * 40) {
    const x = o.area.cx + (r() * 2 - 1) * o.area.rx, z = o.area.cz + (r() * 2 - 1) * o.area.rz;
    const y = terrain.heightAt(x, z);
    if (o.where && !o.where(x, z, y)) continue;
    const s = lerp((o.scale ?? [0.8, 1.3])[0], (o.scale ?? [0.8, 1.3])[1], r());
    e.set(0, r() * 6.28, (r() - 0.5) * 0.1);
    q.setFromEuler(e);
    pos.set(x, y - 0.05, z);
    sc.set(s * (0.9 + 0.2 * r()), s, s * (0.9 + 0.2 * r()));
    m4.compose(pos, q, sc);
    mesh.setMatrixAt(n, m4);
    mesh.setColorAt(n, pal[Math.floor(r() * pal.length)]);
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = k !== 'tuft' && k !== 'flower';
  mesh.receiveShadow = true;
  if (k === 'tuft') mesh.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0), side: THREE.DoubleSide, alphaTest: 0.5, map: EXT_TEX.blade() });
  return mesh;
}

// ------------------------------------------------------------------ castle / town
export interface CastleOpts {
  seed?: number;
  /** wall banner colour and roof colour */
  banner?: string; roof?: string; roof2?: string;
  /** gate width, tower radius */
  towerR?: number; wallLen?: number; wallH?: number;
}
const bannerTex = (col: string) => canvasTex('banner' + col, 256, (g, s) => {
  g.fillStyle = col; g.fillRect(0, 0, s, s * 2 > 512 ? s : s);
  g.fillStyle = '#e8b840'; g.fillRect(0, 0, s, 12); g.fillRect(0, s - 12, s, 12);
  g.fillStyle = '#f2cf5a'; g.beginPath(); g.moveTo(s / 2, s * 0.2); g.lineTo(s * 0.72, s * 0.5); g.lineTo(s / 2, s * 0.8); g.lineTo(s * 0.28, s * 0.5); g.closePath(); g.fill();
  g.fillStyle = col; g.beginPath(); g.arc(s / 2, s / 2, s * 0.09, 0, 7); g.fill();
});
function xf(geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  g.computeVertexNormals();
  return g;
}
/**
 * The jar-reference gatehouse and walls: ashlar stone, crenellations, round towers with conical tile roofs, a pointed
 * arch gate with a dark passage, banners that wave. Local origin: ground centre of the gate, facing +z.
 */
export class Castle {
  readonly group = new THREE.Group();
  private banners: THREE.Mesh[] = [];
  constructor(readonly env: ExtEnv, o: CastleOpts = {}) {
    const R = o.towerR ?? 3.4, W = o.wallLen ?? 22, H = o.wallH ?? 9;
    const stone: THREE.BufferGeometry[] = [], roofA: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], wood: THREE.BufferGeometry[] = [], gold: THREE.BufferGeometry[] = [];
    const roofCol = C(o.roof ?? '#c23a3a');
    // curtain wall with a gate opening in the middle (extruded shape with an arched hole)
    const gw = 4.2, gh = 6.2;
    for (const side of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0); sh.lineTo(W / 2, 0); sh.lineTo(W / 2, H); sh.lineTo(0, H); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 2.4, bevelEnabled: false });
      g.translate(0, 0, -1.2);
      stone.push(xf(g, side > 0 ? gw / 2 + R * 0.4 : -gw / 2 - R * 0.4 - W / 2, 0, 0));
    }
    // gatehouse block over the opening, with the arched passage cut out as a Shape hole
    const gate = new THREE.Shape();
    const bw = gw + R * 0.8 + 3;
    gate.moveTo(-bw / 2, 0); gate.lineTo(bw / 2, 0); gate.lineTo(bw / 2, H + 3.2); gate.lineTo(-bw / 2, H + 3.2); gate.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-gw / 2, 0); hole.lineTo(-gw / 2, gh - gw / 2); hole.absarc(0, gh - gw / 2, gw / 2, Math.PI, 0, true); hole.lineTo(gw / 2, 0); hole.closePath();
    gate.holes.push(hole);
    stone.push(xf(new THREE.ExtrudeGeometry(gate, { depth: 3.4, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 1 }), 0, 0, -1.7));
    // the passage: a dark box behind, wooden portcullis
    dark.push(xf(new THREE.BoxGeometry(gw - 0.1, gh, 2.4), 0, gh / 2, -0.4));
    for (let i = -3; i <= 3; i++) wood.push(xf(new THREE.BoxGeometry(0.12, gh * 0.8, 0.12), i * 0.55, gh * 0.8 / 2 + gh * 0.2, 0.9));
    for (let j = 0; j < 5; j++) wood.push(xf(new THREE.BoxGeometry(gw - 0.4, 0.1, 0.12), 0, gh * 0.32 + j * 0.9, 0.9));
    // crenellations along the wall tops and the gatehouse
    const merlon = (x: number, y: number, z: number, w = 0.9) => stone.push(xf(new THREE.BoxGeometry(w, 0.9, 0.7), x, y + 0.45, z));
    for (const side of [-1, 1]) for (let i = 0; i < Math.floor(W / 2 / 1.6); i++) { merlon(side * (gw / 2 + R * 0.4 + 0.8 + i * 1.6), H, 0.85); merlon(side * (gw / 2 + R * 0.4 + 0.8 + i * 1.6), H, -0.85); }
    for (let i = -3; i <= 3; i++) merlon(i * 1.45, H + 3.2, 1.45, 0.9);
    // two round towers flanking the gate
    for (const side of [-1, 1]) {
      const tx = side * (gw / 2 + R * 0.4 + R * 0.55);
      stone.push(xf(new THREE.CylinderGeometry(R, R * 1.08, H + 6, 16), tx, (H + 6) / 2, 1.0));
      stone.push(xf(new THREE.CylinderGeometry(R * 1.12, R * 1.12, 0.7, 16), tx, H + 6, 1.0));
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; stone.push(xf(new THREE.BoxGeometry(0.9, 0.9, 0.7), tx + Math.cos(a) * R * 1.05, H + 6.7 + 0.45, 1.0 + Math.sin(a) * R * 1.05, -a + Math.PI / 2)); }
      roofA.push(xf(new THREE.ConeGeometry(R * 1.25, R * 2.6, 16), tx, H + 7.4 + R * 1.3, 1.0));
      gold.push(xf(new THREE.SphereGeometry(0.28, 8, 6), tx, H + 7.4 + R * 2.6 + 0.2, 1.0));
      // arrow slits
      for (let k = 0; k < 3; k++) dark.push(xf(new THREE.BoxGeometry(0.25, 1.0, 0.25), tx + Math.sin(0.5) * R, 3 + k * 3.2, 1.0 + R * 0.95));
    }
    const merged = (list: THREE.BufferGeometry[], uvScale: number) => boxUV(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)))!, uvScale);
    const stoneMat = new THREE.MeshStandardMaterial({ map: EXT_TEX.stone(), roughness: 0.95, color: '#ffffff' });
    const sm = new THREE.Mesh(merged(stone, 4.2), stoneMat); sm.castShadow = sm.receiveShadow = true; this.group.add(sm);
    const rm = new THREE.Mesh(merged(roofA, 5), new THREE.MeshStandardMaterial({ map: EXT_TEX.roof(), color: roofCol, roughness: 0.8 })); rm.castShadow = true; this.group.add(rm);
    const dm = new THREE.Mesh(merged(dark, 4), new THREE.MeshStandardMaterial({ color: '#1c1722', roughness: 1 })); this.group.add(dm);
    const wm = new THREE.Mesh(merged(wood, 2), new THREE.MeshStandardMaterial({ map: EXT_TEX.wood(), roughness: 0.9 })); wm.castShadow = true; this.group.add(wm);
    const gm = new THREE.Mesh(merged(gold, 3), new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.35, metalness: 0.6, emissive: '#5a3a08' })); this.group.add(gm);
    // banners: cloth planes hanging from the wall over each tower side, waving by vertex shader
    const bt = bannerTex(o.banner ?? '#b3262c');
    for (const side of [-1, 1]) {
      const bx = side * (gw / 2 + R * 0.4 + R * 1.5 + 1.8);
      const cg = new THREE.PlaneGeometry(1.8, 5.2, 4, 12);
      const cm = new THREE.MeshStandardMaterial({ map: bt, side: THREE.DoubleSide, roughness: 0.9 });
      injectSway(cm, env, 0.0, 1, false);
      cm.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = env.u.uTime as { value: number };
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float dd = (1.0 - (position.y / 5.2 + 0.5));
          transformed.z += sin(uTime * 2.2 + position.y * 1.4 + ${side > 0 ? '0.0' : '1.7'}) * 0.18 * dd + sin(uTime * 3.1 + position.x * 2.0) * 0.04 * dd;`);
      };
      cm.customProgramCacheKey = () => 'banner' + side;
      const b = new THREE.Mesh(cg, cm);
      b.position.set(bx, H - 0.6, 1.3);
      b.castShadow = true;
      this.group.add(b);
      this.banners.push(b);
    }
  }
}

export interface TownOpts { seed?: number; count: number; area: { cx: number; cz: number; rx: number; rz: number }; terrain?: Terrain; roofs?: string[]; minGap?: number; keepOut?: (x: number, z: number) => boolean }
/** half-timbered houses with tiled roofs, chimneys, scattered with spacing; one InstancedMesh each for walls and roofs. */
export function buildTown(env: ExtEnv, o: TownOpts) {
  const r = xrng((o.seed ?? 1) * 311 + 2);
  const group = new THREE.Group();
  const wall = new THREE.BoxGeometry(2, 1.6, 2.6); wall.translate(0, 0.8, 0);
  const roofShape = new THREE.Shape(); roofShape.moveTo(-1.35, 0); roofShape.lineTo(1.35, 0); roofShape.lineTo(0, 1.4); roofShape.closePath();
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 3.0, bevelEnabled: false }); roof.translate(0, 1.6, -1.5);
  const chimney = new THREE.BoxGeometry(0.34, 1.0, 0.34); chimney.translate(0.6, 2.4, 0.4);
  const upper = new THREE.BoxGeometry(2.3, 1.0, 2.8); upper.translate(0, 1.55, 0);
  const wallsG = boxUV(mergeGeometries([wall, upper.clone().translate(0, 0, 0)].map((g) => (g.index ? g.toNonIndexed() : g)))!, 2.2);
  void chimney;
  const n = o.count;
  const walls = new THREE.InstancedMesh(wallsG, new THREE.MeshStandardMaterial({ map: EXT_TEX.plaster(), roughness: 0.95 }), n);
  const roofs = new THREE.InstancedMesh(boxUV(roof.toNonIndexed(), 2.2), new THREE.MeshStandardMaterial({ map: EXT_TEX.roof(), roughness: 0.85 }), n);
  const pal = (o.roofs ?? ['#c8503a', '#b9473a', '#d36a3c', '#a8403f', '#3f6fb0']).map((c) => C(c));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = V3(), s = V3(), e = new THREE.Euler();
  const placed: [number, number, number][] = [];
  let k = 0, tries = 0;
  const gap = o.minGap ?? 6;
  while (k < n && tries++ < n * 60) {
    const x = o.area.cx + (r() * 2 - 1) * o.area.rx, z = o.area.cz + (r() * 2 - 1) * o.area.rz;
    if (o.keepOut?.(x, z)) continue;
    if (placed.some((a) => Math.hypot(a[0] - x, a[1] - z) < gap)) continue;
    const y = o.terrain ? o.terrain.heightAt(x, z) : 0;
    const sc = 1.3 + r() * 0.9;
    e.set(0, Math.floor(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.25, 0); q.setFromEuler(e);
    p.set(x, y - 0.1, z); s.set(sc, sc * (0.9 + 0.5 * r()), sc);
    m.compose(p, q, s);
    walls.setMatrixAt(k, m); roofs.setMatrixAt(k, m);
    roofs.setColorAt(k, pal[Math.floor(r() * pal.length)]);
    placed.push([x, z, sc]);
    k++;
  }
  walls.count = roofs.count = k;
  for (const x of [walls, roofs]) { x.castShadow = x.receiveShadow = true; group.add(x); }
  return { group, placed };
}

/** a postcard fairy-tale skyline (pink spires, white walls) that sits in the far haze: pure silhouette cards, cheap */
export class FarCastle {
  readonly group = new THREE.Group();
  constructor(readonly env: ExtEnv, o: { seed?: number; width?: number; height?: number; color?: string; roof?: string } = {}) {
    const r = xrng((o.seed ?? 1) * 97 + 4);
    const W = o.width ?? 60, H = o.height ?? 26;
    const wallC = C(o.color ?? '#f0d8e0'), roofC = C(o.roof ?? '#d870a0');
    const parts: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
    const n = 7 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * W + (r() - 0.5) * 4, h = H * (0.35 + 0.65 * r()), rad = 1.8 + r() * 2.4, z = (r() - 0.5) * 8;
      parts.push(xf(new THREE.CylinderGeometry(rad, rad * 1.1, h, 10), x, h / 2, z));
      roofs.push(xf(new THREE.ConeGeometry(rad * 1.3, rad * 3.2, 10), x, h + rad * 1.6, z));
    }
    parts.push(xf(new THREE.BoxGeometry(W * 0.8, H * 0.28, 5), 0, H * 0.14, 2));
    const sm = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!, new THREE.MeshStandardMaterial({ color: wallC, roughness: 1 }));
    const rm = new THREE.Mesh(mergeGeometries(roofs.map((g) => (g.index ? g.toNonIndexed() : g)))!, new THREE.MeshStandardMaterial({ color: roofC, roughness: 0.8 }));
    this.group.add(sm, rm);
  }
}

// =====================================================================================================================
// UNDERWATER
// =====================================================================================================================
/** animated caustics added to any MeshStandardMaterial (the light net on seabeds, rocks, hulls): pure function of t */
export function addCaustics(mat: THREE.MeshStandardMaterial, env: ExtEnv, strength = 1, scale = 0.45) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = env.u.tNoise as { value: THREE.Texture };
    sh.uniforms.uTime = env.u.uTime as { value: number };
    sh.uniforms.uKeyCol = env.u.uKeyCol as { value: THREE.Color };
    sh.uniforms.uCausticK = { value: strength };
    sh.uniforms.uCausticS = { value: scale };
    sh.vertexShader = 'varying vec3 vCWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vCWP; uniform float uCausticK; uniform float uCausticS; uniform vec3 uKeyCol;\n' + GLSL_NOISE + 'uniform float uTime;\n' + sh.fragmentShader.replace(
      '#include <dithering_fragment>',
      `float cs = causticNet(vCWP.xz * uCausticS, uTime) * smoothstep(-6.0, -0.5, vCWP.y + 4.0) ;
       gl_FragColor.rgb += uKeyCol * vec3(0.55, 0.95, 1.0) * cs * uCausticK * 0.55;
       #include <dithering_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => `caus${strength}${scale}`;
  return mat;
}

export interface UnderwaterOpts {
  seed?: number; size?: number;
  /** seabed depth below the surface (y = surface - depth) */
  depth?: number; surface?: number;
  kelp?: number; fish?: number; rocks?: number;
  fishColors?: string[];
}
/** seabed with caustics, rocks, kelp forest, fish schools, particulate, god rays and the silvery surface seen from below */
export class Underwater {
  readonly group = new THREE.Group();
  readonly floor: THREE.Mesh;
  readonly shafts: LightShafts;
  readonly motes: Motes;
  readonly surfaceMesh: THREE.Mesh;
  private fishMat: THREE.ShaderMaterial;
  floorY: number;
  private surfaceY = 0;
  constructor(readonly env: ExtEnv, o: UnderwaterOpts = {}) {
    const size = o.size ?? 120, seed = o.seed ?? 2, depth = o.depth ?? 14, surf = o.surface ?? 0;
    this.floorY = surf - depth;
    this.surfaceY = surf;
    const r = xrng(seed * 97 + 3);
    // seabed: sand dunes with ripple vertex colours
    const geo = new THREE.PlaneGeometry(size, size, 120, 120);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    const sandA = C('#e8d6a0'), sandB = C('#b9a070'), t = new THREE.Color();
    const dune = (x: number, z: number) => noise3(x * 0.03, 0, z * 0.03, seed) * 3.2 + noise3(x * 0.11, 1, z * 0.11, seed + 4) * 0.7;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, this.floorY + dune(x, z));
      const rip = 0.5 + 0.5 * Math.sin((x * 0.9 + z * 0.35 + noise3(x * 0.1, 3, z * 0.1, seed) * 6) * 2.0);
      t.copy(sandB).lerp(sandA, 0.35 + 0.35 * noise3(x * 0.08, 5, z * 0.08, seed + 2) + 0.2 * rip);
      col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 5; uv[i * 2 + 1] = p.getZ(i) / 5; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const fm = addCaustics(new THREE.MeshStandardMaterial({ vertexColors: true, map: EXT_TEX.sand(), roughness: 1 }), env, 1.3);
    this.floor = new THREE.Mesh(geo, fm);
    this.floor.receiveShadow = true;
    this.group.add(this.floor);
    const groundY = (x: number, z: number) => this.floorY + dune(x, z);
    // rocks and coral-coloured boulders
    const rockMat = addCaustics(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), env, 0.9);
    const nr = o.rocks ?? 14;
    for (let i = 0; i < nr; i++) {
      const g = new THREE.DodecahedronGeometry(1, 1); const pp = g.attributes.position; const v = V3();
      for (let k = 0; k < pp.count; k++) { v.fromBufferAttribute(pp, k); v.multiplyScalar(0.75 + 0.5 * noise3(v.x * 2, v.y * 2, v.z * 2, i)); pp.setXYZ(k, v.x, v.y * 0.7, v.z); }
      g.computeVertexNormals();
      const c1 = C(['#6a7a8a', '#7a6a80', '#5a8a86', '#8a7a6a'][i % 4]);
      paint(g, c1.clone().multiplyScalar(0.55), c1.clone().multiplyScalar(1.25), -0.8, 0.8);
      const m = new THREE.Mesh(g, rockMat);
      const x = (r() - 0.5) * size * 0.8, z = (r() - 0.5) * size * 0.8, s = 0.8 + r() * 2.6;
      m.position.set(x, groundY(x, z) + s * 0.25, z); m.scale.set(s * 1.3, s, s * 1.1); m.rotation.y = r() * 6.28;
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
    // kelp: ribbons that sway, dark at the root, lit at the tip
    const nk = o.kelp ?? 160;
    const blade = new THREE.PlaneGeometry(1.3, 1, 1, 10); blade.translate(0, 0.5, 0);
    const bp = blade.attributes.position, bc = new Float32Array(bp.count * 3);
    for (let i = 0; i < bp.count; i++) { t.set('#2a7a48').lerp(C('#b8f070'), clamp(bp.getY(i))); bc[i * 3] = t.r; bc[i * 3 + 1] = t.g; bc[i * 3 + 2] = t.b; const w = 1 - 0.45 * Math.pow(bp.getY(i), 1.5); bp.setX(i, bp.getX(i) * w); }
    blade.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    const kmat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7, emissive: '#0a3a20', emissiveIntensity: 0.35 });
    kmat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = env.u.uTime as { value: number };
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17; float hh = position.y;
          transformed.x += sin(uTime * 1.1 + ph + hh * 2.4) * 0.35 * hh * hh;
          transformed.z += cos(uTime * 0.9 + ph * 1.4 + hh * 2.0) * 0.28 * hh * hh; }`);
    };
    const kelp = new THREE.InstancedMesh(blade, kmat, nk);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = V3(), sc = V3();
    for (let i = 0; i < nk; i++) {
      // clusters: pick a cluster centre, scatter around it
      const cx = Math.floor(i / 8), rc = xrng(cx * 131 + seed);
      const bx = (rc() - 0.5) * size * 0.8, bz = (rc() - 0.5) * size * 0.8;
      const x = bx + (r() - 0.5) * 5, z = bz + (r() - 0.5) * 5;
      const h = 4 + r() * Math.min(9, depth * 0.7);
      e.set(0, r() * 6.28, 0); q.setFromEuler(e);
      pos.set(x, groundY(x, z) - 0.1, z); sc.set(0.45 + r() * 0.5, h, 1);
      m4.compose(pos, q, sc); kelp.setMatrixAt(i, m4);
    }
    kelp.frustumCulled = false;
    this.group.add(kelp);
    // fish: flat silhouettes swimming in loops, tails wagging; positions are a function of t in the vertex shader
    const nf = o.fish ?? 60;
    const fg = new THREE.InstancedBufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute([0.5, 0, 0, 0.1, 0.18, 0, -0.35, 0.05, 0, -0.35, -0.05, 0, 0.1, -0.16, 0, -0.35, 0.05, 0, -0.62, 0.2, 0, -0.62, -0.2, 0, -0.35, -0.05, 0, 0.1, 0.18, 0, 0.1, 0.18, 0, 0.1, -0.16, 0], 3));
    fg.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 5, 6, 7, 5, 7, 8]);
    const fi = new Float32Array(nf * 4), fc = new Float32Array(nf * 3);
    const pal = (o.fishColors ?? ['#ffb02e', '#ff6a3d', '#3ec7ff', '#ffe45e', '#7a8cff']).map((c) => C(c));
    for (let i = 0; i < nf; i++) {
      const school = Math.floor(i / 12);
      const rs = xrng(school * 71 + seed);
      fi[i * 4] = (rs() - 0.5) * size * 0.5; fi[i * 4 + 1] = this.floorY + 2 + rs() * Math.max(2, depth - 5); fi[i * 4 + 2] = (rs() - 0.5) * size * 0.5; fi[i * 4 + 3] = r();
      const c = pal[school % pal.length]; fc[i * 3] = c.r; fc[i * 3 + 1] = c.g; fc[i * 3 + 2] = c.b;
    }
    fg.setAttribute('aC', new THREE.InstancedBufferAttribute(fi, 4));
    fg.setAttribute('aCol', new THREE.InstancedBufferAttribute(fc, 3));
    fg.instanceCount = nf;
    this.fishMat = new THREE.ShaderMaterial({
      uniforms: { ...env.u, uOff: { value: new THREE.Vector3() } },
      vertexShader: /* glsl */ `
        attribute vec4 aC; attribute vec3 aCol; uniform float uTime; uniform vec3 uOff; varying vec3 vC; varying float vLight; varying vec3 vWP;
        void main() {
          float ph = aC.w * 6.283; float sp = 0.22 + 0.1 * fract(aC.w * 7.0);
          float a = uTime * sp + ph * 0.25 + aC.x * 0.01;
          float R = 9.0 + 6.0 * fract(aC.w * 3.1);
          vec3 cen = aC.xyz + uOff + vec3(cos(a) * R, sin(a * 1.7 + ph) * 0.9, sin(a) * R * 0.7);
          vec3 fwd = normalize(vec3(-sin(a) * R, 0.0, cos(a) * R * 0.7));
          vec3 side = vec3(fwd.z, 0.0, -fwd.x);
          vec3 p = position;
          p.z = sin(uTime * 9.0 + ph + p.x * 5.0) * 0.12 * (1.0 - smoothstep(-0.2, 0.5, p.x)) * (0.3 + abs(p.x) * 1.4);
          vec3 w = cen + (fwd * p.x + vec3(0.0, p.y, 0.0) + side * p.z) * 2.0;
          vWP = w; vC = aCol; vLight = 0.7 + 0.3 * p.y * 4.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform vec3 uHazeCol; uniform float uHazeD; uniform vec3 uCam; varying vec3 vC; varying float vLight; varying vec3 vWP;
        void main() { float d = length(vWP - uCam); vec3 c = mix(vC * clamp(vLight, 0.5, 1.2), uHazeCol, clamp(1.0 - exp(-d * uHazeD), 0.0, 0.92)); gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.DoubleSide, fog: false,
    });
    const fish = new THREE.Mesh(fg, this.fishMat);
    fish.frustumCulled = false;
    fish.layers.set(1);
    this.group.add(fish);
    // the surface from below: bright wobbling ceiling with the sun's spot
    const sg = new THREE.PlaneGeometry(size * 3, size * 3, 1, 1); sg.rotateX(Math.PI / 2);
    this.surfaceMesh = new THREE.Mesh(sg, new THREE.ShaderMaterial({
      uniforms: { ...env.u },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `${GLSL_NOISE}
        uniform float uTime; uniform vec3 uCam; uniform vec3 uHazeCol; uniform float uHazeD; uniform vec3 uKeyCol; uniform vec3 uWaterShallow;
        varying vec3 vW;
        void main() {
          float d = length(vW - uCam);
          float c = causticNet(vW.xz * 0.12, uTime * 0.7);
          vec3 col = mix(uWaterShallow * 1.15, vec3(0.85, 1.0, 1.0) * (0.8 + 0.4 * uKeyCol), clamp(c * 0.6, 0.0, 1.0));
          col = mix(col, uHazeCol, clamp(1.0 - exp(-d * uHazeD * 1.2), 0.0, 0.95));
          gl_FragColor = vec4(col, 1.0);
        }`, side: THREE.DoubleSide, fog: false,
    }));
    this.surfaceMesh.position.y = surf;
    this.surfaceMesh.layers.set(1);
    this.group.add(this.surfaceMesh);
    // god rays and plankton
    this.shafts = new LightShafts(env, { origin: V3(0, surf, 0), spread: [size * 0.6, size * 0.6], dir: V3(0.25, -1, 0.15), length: depth * 1.5, width: [2.5, 6], count: 26, color: '#c8fbff', intensity: 0.5, seed, streaks: 5 });
    this.group.add(this.shafts.mesh);
    this.motes = new Motes(env, { count: 520, box: [40, 20, 40], vel: [0.05, 0.08, 0.03], size: 4, color: '#d8ffff', alpha: 0.65, seed, wobble: 0.4 });
    this.group.add(this.motes.points);
  }
  /** keep the rays and the ceiling under the camera */
  update(camera: THREE.Camera) {
    this.surfaceMesh.position.x = camera.position.x;
    this.surfaceMesh.position.z = camera.position.z;
    this.surfaceMesh.position.y = this.group.position.y + this.surfaceY;
    this.shafts.mat.uniforms.uOff.value.copy(this.group.position);
    (this.fishMat.uniforms.uOff.value as THREE.Vector3).copy(this.group.position);
  }
}

// =====================================================================================================================
// FACADE: the whole exterior in one object
// =====================================================================================================================
export interface ExteriorKitOpts {
  atmosphere?: string | AtmosphereSpec;
  ocean?: OceanOpts | false;
}
/**
 * One-stop wiring: shared env + sky (+ ocean). Add your own pieces (Iceberg, Terrain, Castle ...) to `kit.group` or the scene, then per frame:
 *   kit.update(t, camera);  [kit.ocean?.renderReflection(core.renderer, scene, camera)];  core.view(...)
 */
export class ExteriorKit {
  readonly env: ExtEnv;
  readonly sky: PaintedSky;
  readonly ocean: Ocean | null;
  readonly group = new THREE.Group();
  constructor(o: ExteriorKitOpts = {}) {
    this.env = new ExtEnv(o.atmosphere ?? 'dusk');
    this.sky = new PaintedSky(this.env);
    this.group.add(this.sky.mesh);
    this.ocean = o.ocean === false ? null : new Ocean(this.env, o.ocean ?? {});
    if (this.ocean) this.group.add(this.ocean.group);
  }
  update(t: number, camera: THREE.Camera) {
    this.env.update(t, camera);
    this.sky.update(camera);
    this.ocean?.update(t, camera);
  }
}
