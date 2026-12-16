// INTERIORS KIT. A modular room shell (walls with real openings, wainscot, baseboards, crown, floor, ceiling beams), windows / doors / portholes with
// painted exterior backdrops and light shafts, fixtures (emissive + a real point light + glow halo), a seeded set-dressing generator that fills
// foreground / mid / background layers, and a lighting rig with moods. Everything is a pure function of (spec, seed) at build and of t in update(t).
//
// Typical use (see src/films/titanic/interior_demo.ts and src/engine/kit/interiors_sets.ts):
//   const lib = makeMaterialLib();                       // or the real materials.ts behind the same MaterialLib interface
//   const room = new Room(bridgeSpec, lib);              // shell
//   addLamp(room, 'pendant', V(0, 3.2, 0), { color: '#ffb35a' });
//   dress(room, { seed: 3, density: 1, theme: BRIDGE_THEME, keepOut: [{ x: 0, z: 1, w: 3, d: 3 }], cams: [{ pos, tgt }] });
//   room.finalize();                                     // bakes static geometry (call once, before core.collect(scene))
//   scene.add(room.group);   ...   room.update(t);       // per frame
//   rig.apply(MOODS.sunset, room.center(), room.shadowSize());   // lights + fog; then core.view(...)
import * as THREE from 'three';
import { makeMaterialLib, makeRealLib, paintMat } from './interiors_tex';
import type { MatSpec, MaterialLib } from './interiors_tex';
import { bake, emissive, glow, part, pick, projectUV, range, rngf, V, wbox, wcyl, wsph, wtor } from './interiors_geo';
import { ITEMS } from './interiors_items';

export { makeMaterialLib, makeRealLib, paintMat, V, rngf };
export type { MatSpec, MaterialLib };

export type WallName = 'back' | 'front' | 'left' | 'right';
export interface MatRef {
  mat: string;
  tint?: string;
}
export interface WallStyle {
  mat: string;
  tint?: string;
  trim?: MatRef;
  wainscot?: MatRef & { h: number; vertical?: boolean; panels?: boolean; cap?: boolean };
  /** baseboard height (m), 0 = none */
  base?: number;
  /** crown moulding size (m), 0 = none */
  crown?: number;
  /** a painted band along the wall */
  stripe?: { y: number; h: number; color: string };
  uvRot?: boolean;
}
export interface Opening {
  wall: WallName;
  kind: 'window' | 'door' | 'porthole' | 'void' | 'arch';
  /** centre along the wall in metres, left to right as seen from inside the room */
  x: number;
  /** bottom edge (windows; doors start at the floor) */
  y?: number;
  w: number;
  h: number;
  mullV?: number;
  mullH?: number;
  frame?: MatRef;
  /** door leaf open angle (radians), 0 = shut */
  ajar?: number;
  beyond?: 'sunset' | 'night' | 'day' | 'city' | 'dark' | 'warm';
  sill?: boolean;
  curtains?: string;
  sign?: string;
  /** glass tint colour */
  glass?: string;
}
export interface RoomSpec {
  w: number;
  d: number;
  h: number;
  thick?: number;
  seed?: number;
  wall: WallStyle;
  walls?: Partial<Record<WallName, Partial<WallStyle> | false>>;
  floor: MatRef & { rot?: boolean };
  ceiling: false | (MatRef & { beams?: { axis: 'x' | 'z'; n: number; w: number; h: number } & MatRef });
  openings?: (Omit<Opening, 'h'> & { h?: number })[];
  lightSlots?: number;
}
export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}
export interface Surface extends Rect {
  y: number;
}

const WALLS: WallName[] = ['back', 'right', 'front', 'left'];

// ====================================================================== backdrops (painted exteriors seen through windows)
export type BackdropKind = 'sunset' | 'night' | 'day' | 'city' | 'dark' | 'warm';
/** The canvas is 8-bit, so every long smooth gradient in it is a staircase of 1-level steps (rows 5-8 px tall); after the grade and a 2x
 *  magnification those steps are visible contour rows that slide over the picture when the camera moves, and adding noise to an
 *  already-quantised image cannot bring the lost sub-level back. So: blur rows y0..y1 in float (two box passes, radius r device px; this
 *  turns the staircase into a ramp), then re-quantise ONCE with triangular noise (+-1 level) from an integer hash. */
function smoothDither(c: HTMLCanvasElement, y0: number, y1: number, r: number, seed: number) {
  const g = c.getContext('2d')!;
  const W = c.width, H = Math.max(1, Math.min(c.height, Math.round(y1)) - Math.max(0, Math.round(y0)));
  const top = Math.max(0, Math.round(y0));
  const im = g.getImageData(0, top, W, H);
  const d = im.data;
  const a = new Float32Array(W * H * 3);
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { a[j] = d[i]; a[j + 1] = d[i + 1]; a[j + 2] = d[i + 2]; }
  const line = new Float32Array(Math.max(W, H));
  const box = (n: number, set: (i: number, v: number) => void) => {
    // running mean with the edge replicated
    let s = 0;
    for (let i = -r; i <= r; i++) s += line[Math.min(n - 1, Math.max(0, i))];
    for (let i = 0; i < n; i++) {
      set(i, s / (2 * r + 1));
      s += line[Math.min(n - 1, i + r + 1)] - line[Math.max(0, i - r)];
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let ch = 0; ch < 3; ch++) {
      for (let y = 0; y < H; y++) {
        const o = y * W * 3 + ch;
        for (let x = 0; x < W; x++) line[x] = a[o + x * 3];
        box(W, (i, v) => { a[o + i * 3] = v; });
      }
      for (let x = 0; x < W; x++) {
        const o = x * 3 + ch;
        for (let y = 0; y < H; y++) line[y] = a[o + y * W * 3];
        box(H, (i, v) => { a[o + i * W * 3] = v; });
      }
    }
  }
  const hash = (n: number) => {
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  for (let i = 0, j = 0, q = seed * 7919 + top * 13; i < d.length; i += 4, j += 3, q += 3) {
    d[i] = a[j] + hash(q) - hash(q + 100003);
    d[i + 1] = a[j + 1] + hash(q + 1) - hash(q + 100004);
    d[i + 2] = a[j + 2] + hash(q + 2) - hash(q + 100005);
  }
  g.putImageData(im, 0, top);
}
export function paintBackdrop(kind: BackdropKind, seed = 1, W = 4096, H = 2048, hf = 0.3): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  // everything below is laid out on a 2048-wide logical canvas, so the same painting serves any resolution
  const k = W / 2048;
  g.scale(k, k);
  const w = 2048, h = H / k;
  const rnd = rngf(seed);
  const hy = h * (1 - hf); // horizon y (logical px)
  const lin = (y0: number, y1: number, stops: [number, string][]) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    for (const [t, col] of stops) gr.addColorStop(t, col);
    return gr;
  };
  // a soft-edged ellipse: radial gradient with a gaussian-ish falloff, no hard rim anywhere
  const blob = (cx: number, cy: number, rx: number, ry: number, rgb: string, a: number) => {
    g.save();
    g.translate(cx, cy);
    g.scale(rx, ry);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (let i = 0; i <= 32; i++) gr.addColorStop(i / 32, `rgba(${rgb},${(a * 0.5 * (1 + Math.cos((Math.PI * i) / 32))).toFixed(4)})`); // cosine falloff, 33 stops: no slope kink, so no Mach-band rows
    g.fillStyle = gr;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  if (kind === 'dark' || kind === 'warm') {
    g.fillStyle = lin(0, h, kind === 'dark' ? [[0, '#0b0c18'], [1, '#1c1a2c']] : [[0, '#3a2230'], [1, '#c89466']]);
    g.fillRect(0, 0, w, h);
    return c;
  }
  const sunset = kind === 'sunset';
  const night = kind === 'night';
  const city = kind === 'city';
  // sky: a smooth multi-stop gradient (deep top, violet, rose, apricot, pale gold at the horizon)
  g.fillStyle = lin(
    0,
    hy,
    sunset
      ? [[0, '#1f2a78'], [0.2, '#34378a'], [0.42, '#6a4aa0'], [0.58, '#b85a8a'], [0.7, '#ef7a62'], [0.8, '#ff9650'], [0.9, '#ffb866'], [1, '#ffe0a0']]
      : night
        ? [[0, '#03071e'], [0.35, '#0c1650'], [0.7, '#1c2f76'], [1, '#3b4f9a']]
        : city
          ? [[0, '#1b1f6a'], [0.3, '#3a2f8a'], [0.55, '#7b46a2'], [0.75, '#d35a8f'], [0.9, '#ff8d78'], [1, '#ffb27a']]
          : [[0, '#2a7fe0'], [0.45, '#5aa4ee'], [0.8, '#a6d3f6'], [1, '#e8f4fb']],
  );
  g.fillRect(0, 0, w, hy + 2);
  const sunX = w * (sunset ? 0.56 : night ? 0.3 : 0.7);
  const sunY = hy - h * (sunset ? 0.05 : night ? 0.45 : 0.4);
  if (!city) {
    // sun / moon: a small soft core inside a wide warm glow, no disc edge; a flat glow band lies along the horizon
    const hr = h * (sunset ? 0.9 : 0.55);
    const hg = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, hr);
    const stops: [number, string][] = sunset
      ? [[0, 'rgba(255,252,232,1)'], [0.012, 'rgba(255,246,212,0.97)'], [0.035, 'rgba(255,230,165,0.78)'], [0.08, 'rgba(255,204,120,0.5)'], [0.18, 'rgba(255,170,95,0.28)'], [0.35, 'rgba(255,140,85,0.12)'], [0.65, 'rgba(255,110,80,0.04)'], [1, 'rgba(255,100,70,0)']]
      : night
        ? [[0, 'rgba(250,252,255,1)'], [0.014, 'rgba(236,242,255,0.95)'], [0.045, 'rgba(190,208,255,0.5)'], [0.12, 'rgba(140,165,235,0.22)'], [0.3, 'rgba(100,130,215,0.08)'], [1, 'rgba(80,110,200,0)']]
        : [[0, 'rgba(255,255,245,1)'], [0.012, 'rgba(255,255,235,0.95)'], [0.04, 'rgba(255,250,215,0.6)'], [0.12, 'rgba(255,248,225,0.25)'], [0.35, 'rgba(255,255,255,0.08)'], [1, 'rgba(255,255,255,0)']];
    for (const [t, col] of stops) hg.addColorStop(t, col);
    g.fillStyle = hg;
    g.fillRect(0, 0, w, hy + 2);
    if (sunset) blob(sunX, hy - h * 0.012, w * 0.55, h * 0.1, '255,196,120', 0.5);
  }
  // soft cloud strata: dusky body, warm lit underside, pale rim on the sun side; far strata thin and low, high ones long cirrus
  const clouds = city ? 6 : 20;
  g.filter = 'blur(2px)';
  const cp = sunset ? { body: '112,66,128', under: '255,160,92', rim: '255,226,176', ba: 0.34 } : night ? { body: '18,28,76', under: '96,124,204', rim: '168,190,238', ba: 0.4 } : city ? { body: '92,52,140', under: '255,150,120', rim: '255,200,170', ba: 0.3 } : { body: '255,255,255', under: '150,172,212', rim: '255,255,255', ba: 0.62 };
  for (let i = 0; i < clouds; i++) {
    const depth = i / clouds; // 0 = high / near the top, 1 = low / far
    const cy = hy - h * (0.03 + (1 - depth) * 0.5 * (0.35 + 0.65 * rnd()));
    const cx = rnd() * w;
    const len = w * (0.1 + rnd() * 0.22) * (1.4 - depth * 0.7);
    const th = h * (0.02 + rnd() * 0.035) * (1.1 - depth * 0.5);
    const lit = Math.max(0, 1 - Math.abs(cx - sunX) / (w * 0.45));
    for (let j = 0; j < 9; j++) {
      const ox = (rnd() - 0.5) * len * 1.3, oy = (rnd() - 0.5) * th * 0.9;
      const rx = len * (0.18 + rnd() * 0.22), ry = th * (0.5 + rnd() * 0.6);
      blob(cx + ox, cy + oy, rx, ry, cp.body, cp.ba * (0.55 + rnd() * 0.45));
      blob(cx + ox, cy + oy + th * 0.5, rx * 0.9, ry * 0.8, cp.under, (night ? 0.3 : 0.5) * (0.5 + 0.5 * lit));
      if (!night || lit > 0.4) blob(cx + ox, cy + oy - th * 0.35, rx * 0.7, ry * 0.8, cp.rim, 0.22 * lit);
    }
  }
  g.filter = 'none';
  smoothDither(c, 0, (hy - h * 0.05) * k, Math.round(8 * k), seed);
  if (night) {
    // stars: tiny soft dots, a few brighter with a faint halo
    for (let i = 0; i < 420; i++) {
      const bright = rnd() < 0.05;
      blob(rnd() * w, rnd() * hy * 0.9, bright ? 3.2 : 1.6, bright ? 3.2 : 1.6, '236,242,255', bright ? 0.9 : 0.25 + rnd() * 0.5);
    }
  }
  if (city) {
    // skyline: three layers, far to near, lit windows, antenna lights
    const layers: [string, number, number, number, number][] = [['rgba(96,62,150,1)', 0.16, 0.05, 40, 70], ['rgba(54,38,112,1)', 0.22, 0.06, 52, 90], ['rgba(24,22,70,1)', 0.34, 0.08, 70, 120]];
    for (const [col, tall, minH, bw0, bw1] of layers) {
      let x = -20;
      while (x < w) {
        const bw = range(rnd, bw0, bw1);
        const bh = h * (minH + rnd() * tall);
        g.fillStyle = col;
        g.fillRect(x, hy - bh, bw, bh + h);
        if (rnd() < 0.2) {
          g.fillRect(x + bw / 2 - 2, hy - bh - 40, 4, 40);
          g.fillStyle = '#ff4a3a';
          g.fillRect(x + bw / 2 - 3, hy - bh - 44, 6, 6);
        }
        const dark = col.includes('24,22');
        for (let wy = hy - bh + 10; wy < hy; wy += 14)
          for (let wx = x + 6; wx < x + bw - 8; wx += 12)
            if (rnd() < (dark ? 0.38 : 0.2)) {
              g.fillStyle = rnd() < 0.7 ? 'rgba(255,214,130,0.95)' : 'rgba(255,160,90,0.9)';
              g.fillRect(wx, wy, 6, 8);
            }
        x += bw + range(rnd, 0, 8);
      }
    }
    g.fillStyle = lin(hy, h, [[0, '#2a1d5a'], [1, '#0b0a24']]);
    g.fillRect(0, hy + 2, w, h - hy);
    return c;
  }
  // a distant headland / iceberg on the horizon (hazy, soft edge)
  if (sunset || night) {
    g.save();
    g.filter = 'blur(2px)';
    g.fillStyle = sunset ? 'rgba(205,160,190,0.9)' : 'rgba(80,100,170,0.85)';
    const bx = w * 0.14, bw = w * 0.09;
    g.beginPath();
    g.moveTo(bx - bw, hy + 2);
    g.lineTo(bx - bw * 0.6, hy - h * 0.035);
    g.lineTo(bx - bw * 0.25, hy - h * 0.02);
    g.lineTo(bx + bw * 0.1, hy - h * 0.065);
    g.lineTo(bx + bw * 0.5, hy - h * 0.025);
    g.lineTo(bx + bw, hy + 2);
    g.fill();
    g.restore();
  }
  // sea: a smooth gradient that picks up the sky colour at the horizon
  g.fillStyle = lin(hy, h, sunset ? [[0, '#f9a864'], [0.06, '#e4688a'], [0.2, '#a2509a'], [0.5, '#46408f'], [1, '#161d5c']] : night ? [[0, '#34478f'], [0.4, '#14246a'], [1, '#060c34']] : [[0, '#9bd8ee'], [0.5, '#2f9bd0'], [1, '#1a63ae']]);
  g.fillRect(0, hy, w, h - hy);
  // wave bands (darker, lighter): soft lenses, thicker toward the viewer
  for (let i = 0; i < 520; i++) {
    const t = Math.pow(rnd(), 1.7);
    const y = hy + 2 + t * (h - hy);
    const len = 30 + t * 300 * (0.4 + rnd());
    const x = rnd() * w;
    const dk = rnd() < 0.5;
    blob(x, y, len, 1.2 + t * 4.5, dk ? (sunset ? '40,30,100' : '10,40,100') : sunset ? '255,170,110' : '255,255,255', dk ? 0.22 : 0.2);
  }
  // sun / moon glitter path: a column of soft shimmering lenses widening toward the viewer
  if (!kind.startsWith('day')) {
    for (let i = 0; i < 1100; i++) {
      const t = Math.pow(rnd(), 1.4);
      const y = hy + 3 + t * (h - hy);
      const spread = 20 + t * 260;
      const x = sunX + (rnd() - 0.5) * 2 * spread * (0.4 + 0.6 * rnd());
      const len = 8 + rnd() * (14 + t * 90);
      blob(x, y, len, 0.9 + t * 3, sunset ? `255,${200 + Math.floor(rnd() * 50)},${110 + Math.floor(rnd() * 80)}` : '220,235,255', (sunset ? 0.3 : 0.22) + rnd() * 0.3);
    }
  }
  // horizon haze: the sea and sky melt into each other along a clean line
  g.fillStyle = lin(hy - h * 0.05, hy + h * 0.03, [[0, 'rgba(255,200,150,0)'], [0.5, sunset ? 'rgba(255,214,150,0.5)' : 'rgba(180,200,255,0.3)'], [1, 'rgba(255,200,150,0)']]);
  g.fillRect(0, hy - h * 0.05, w, h * 0.08);
  smoothDither(c, (hy + h * 0.03) * k, H, Math.round(2 * k), seed + 1);
  return c;
}

const backdropCache = new Map<string, THREE.Texture>();
function backdropTexture(kind: BackdropKind, seed: number, hf: number) {
  const key = `${kind}|${seed}|${hf}`;
  let t = backdropCache.get(key);
  if (!t) {
    t = new THREE.CanvasTexture(paintBackdrop(kind, seed, 4096, 2048, hf));
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 16;
    backdropCache.set(key, t);
  }
  return t;
}

// ====================================================================== light shafts and motes
const shaftVert = /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** the camera-facing character drawings are flat planes: a light shaft that crosses one would end on it in a hard vertical edge. Each plane (nx, ny, nz, d) fades the shafts out over
 *  SHAFT_FADE metres either side of it, so a shaft never meets a drawing in a line (set per frame by the film with setShaftPlanes) */
const SHAFT_FADE = 0.9;
const shaftPlanes: THREE.Vector4[] = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 1e4));
export function setShaftPlanes(planes: { n: THREE.Vector3; p: THREE.Vector3 }[]) {
  for (let i = 0; i < shaftPlanes.length; i++) {
    const q = planes[i];
    if (q) shaftPlanes[i].set(q.n.x, q.n.y, q.n.z, -q.n.dot(q.p));
    else shaftPlanes[i].set(0, 0, 0, 1e4);
  }
}
const shaftFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uI; uniform float uT; uniform float uSeed; uniform vec4 uPl[4]; uniform float uFade; varying vec2 vUv; varying vec3 vW;
  void main(){
    // a shaft wall seen edge-on collapses into a thin bright line: it fades out as it turns away from the lens (a volume is only visible where you look through a depth of it)
    vec3 fn = normalize(cross(dFdx(vW), dFdy(vW)));
    float facing = smoothstep(0.05, 0.4, abs(dot(fn, normalize(cameraPosition - vW))));
    float near = facing;
    for (int i = 0; i < 4; i++) near *= smoothstep(0.0, uFade, abs(dot(uPl[i].xyz, vW) + uPl[i].w));
    float along = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 0.9) * smoothstep(0.0, 0.05, vUv.y);
    float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    float streak = 0.62 + 0.38 * sin(vUv.x * 41.0 + uSeed + sin(vUv.y * 6.0 + uT * 0.25) * 1.4) * sin(vUv.x * 19.0 + uSeed * 2.0 + uT * 0.1);
    float a = uI * along * edge * streak * near;
    gl_FragColor = vec4(uColor, a);
  }`;
export interface ShaftOpts {
  /** the four corners of the lit opening in room space, in order around the rectangle */
  corners: THREE.Vector3[];
  /** direction the light travels (will be normalised; must point down) */
  dir: THREE.Vector3;
  color?: string;
  intensity?: number;
  seed?: number;
}
export function lightShaft(o: ShaftOpts) {
  const d = o.dir.clone().normalize();
  const P = o.corners;
  const Q = P.map((p) => p.clone().addScaledVector(d, d.y < -0.01 ? Math.max(0.5, -p.y / d.y) : 8));
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const q = [P[i], P[j], Q[j], P[i], Q[j], Q[i]];
    const u = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
    q.forEach((v, k) => {
      pos.push(v.x, v.y, v.z);
      uv.push(u[k][0], u[k][1]);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(o.color ?? '#ffd9a0') }, uI: { value: o.intensity ?? 0.12 }, uT: { value: 0 }, uSeed: { value: (o.seed ?? 1) * 3.7 }, uPl: { value: shaftPlanes }, uFade: { value: SHAFT_FADE } },
    vertexShader: shaftVert,
    fragmentShader: shaftFrag,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.layers.set(1);
  mesh.frustumCulled = false;
  mesh.userData.shaft = { P, Q };
  return mesh;
}
/** dust motes drifting in a shaft: positions are a pure function of t */
export function dustMotes(shaft: THREE.Mesh, n: number, seed: number, size = 0.05, color = '#fff0cf') {
  const { P, Q } = shaft.userData.shaft as { P: THREE.Vector3[]; Q: THREE.Vector3[] };
  const r = rngf(seed);
  const base = new Float32Array(n * 3);
  const ph = new Float32Array(n * 4);
  const lerp3 = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);
  for (let i = 0; i < n; i++) {
    const a = r(), b = r(), w = Math.pow(r(), 0.8);
    const top = lerp3(lerp3(P[0], P[1], a), lerp3(P[3], P[2], a), b);
    const bot = lerp3(lerp3(Q[0], Q[1], a), lerp3(Q[3], Q[2], a), b);
    const p = lerp3(top, bot, w);
    base.set([p.x, p.y, p.z], i * 3);
    ph.set([r() * 6.28, r() * 6.28, r() * 6.28, 0.4 + r() * 0.8], i * 4);
  }
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, map: glowSprite(), fog: false });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.layers.set(1);
  const update = (t: number) => {
    for (let i = 0; i < n; i++) {
      const s = ph[i * 4 + 3];
      pos[i * 3] = base[i * 3] + Math.sin(t * 0.31 * s + ph[i * 4]) * 0.18;
      pos[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.23 * s + ph[i * 4 + 1]) * 0.12 + 0.05 * Math.sin(t * 0.9 + ph[i * 4 + 2]);
      pos[i * 3 + 2] = base[i * 3 + 2] + Math.sin(t * 0.27 * s + ph[i * 4 + 2]) * 0.18;
    }
    g.attributes.position.needsUpdate = true;
  };
  update(0);
  return { points: pts, update };
}
let gsp: THREE.Texture | null = null;
function glowSprite() {
  if (gsp) return gsp;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.4)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  gsp = new THREE.CanvasTexture(c);
  return gsp;
}

// ====================================================================== the Room
interface Animator {
  (t: number): void;
}
export class Room {
  readonly group = new THREE.Group();
  readonly lib: MaterialLib;
  readonly occupied: Rect[] = [];
  readonly keepOut: Rect[] = [];
  readonly surfaces: Surface[] = [];
  readonly lights: THREE.PointLight[] = [];
  readonly openings: Opening[];
  private animators: Animator[] = [];
  private backdropKinds?: Map<string, number>;
  private used = 0;
  private wallItems: Record<WallName, { x0: number; x1: number; y0: number; y1: number }[]> = { back: [], front: [], left: [], right: [] };
  readonly r: () => number;
  readonly thick: number;

  constructor(readonly spec: RoomSpec, lib?: MaterialLib) {
    this.lib = lib ?? makeMaterialLib(spec.seed ?? 7);
    this.r = rngf((spec.seed ?? 7) * 7919 + 13);
    this.thick = spec.thick ?? 0.3;
    this.openings = (spec.openings ?? []).map((o) => ({ ...o, h: o.h ?? o.w }));
    const n = spec.lightSlots ?? 4;
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 8, 2);
      l.castShadow = false;
      this.group.add(l);
      this.lights.push(l);
    }
    this.build();
  }

  // ---- geometry of the walls in room space
  wallLen(w: WallName) {
    return w === 'back' || w === 'front' ? this.spec.w : this.spec.d;
  }
  /** pose of a wall's interior face: a point on it and the yaw that turns local +z (the outward normal into the room) correctly */
  wallPose(w: WallName, x: number, y: number, off = 0) {
    const { w: W, d: D } = this.spec;
    switch (w) {
      case 'back': return { pos: V(x, y, -D / 2 + off), yaw: 0 };
      case 'front': return { pos: V(-x, y, D / 2 - off), yaw: Math.PI };
      case 'left': return { pos: V(-W / 2 + off, y, -x), yaw: Math.PI / 2 };
      case 'right': return { pos: V(W / 2 - off, y, x), yaw: -Math.PI / 2 };
    }
  }
  style(w: WallName): WallStyle | false {
    const o = this.spec.walls?.[w];
    if (o === false) return false;
    return { ...this.spec.wall, ...(o ?? {}) };
  }
  m(ref: MatRef) {
    return this.lib.get(ref.mat, { tint: ref.tint });
  }

  private build() {
    const s = this.spec;
    const g = this.group;
    // floor
    const fl = this.m(s.floor);
    const floor = wbox(s.w + 0.6, 0.3, s.d + 0.6, fl, 0, -0.15, 0, g, { rot: s.floor.rot });
    floor.castShadow = false;
    // ceiling
    if (s.ceiling) {
      const c = this.m(s.ceiling);
      const ce = wbox(s.w + 0.6, 0.25, s.d + 0.6, c, 0, s.h + 0.125, 0, g);
      ce.castShadow = true;
      const b = s.ceiling.beams;
      if (b) {
        const bm = this.m(b);
        for (let i = 0; i < b.n; i++) {
          const t = (i + 0.5) / b.n;
          if (b.axis === 'x') wbox(s.w, b.h, b.w, bm, 0, s.h - b.h / 2, -s.d / 2 + t * s.d, g);
          else wbox(b.w, b.h, s.d, bm, -s.w / 2 + t * s.w, s.h - b.h / 2, 0, g);
        }
      }
    }
    for (const w of WALLS) this.buildWall(w);
  }

  private buildWall(wn: WallName) {
    const st = this.style(wn);
    if (st === false) return;
    const s = this.spec;
    const L = this.wallLen(wn);
    const H = s.h;
    const T = this.thick;
    const holes = this.openings.filter((o) => o.wall === wn);
    const shape = new THREE.Shape();
    shape.moveTo(-L / 2, 0);
    shape.lineTo(L / 2, 0);
    shape.lineTo(L / 2, H);
    shape.lineTo(-L / 2, H);
    shape.lineTo(-L / 2, 0);
    for (const o of holes) {
      const p = new THREE.Path();
      const y0 = o.kind === 'door' ? 0 : o.y ?? 0.9;
      if (o.kind === 'porthole') {
        p.absarc(o.x, y0 + o.w / 2, o.w / 2, 0, Math.PI * 2, true);
      } else if (o.kind === 'arch') {
        const r = o.w / 2;
        p.moveTo(o.x - r, y0);
        p.lineTo(o.x + r, y0);
        p.lineTo(o.x + r, y0 + o.h - r);
        p.absarc(o.x, y0 + o.h - r, r, 0, Math.PI, false);
        p.lineTo(o.x - r, y0);
      } else {
        p.moveTo(o.x - o.w / 2, y0);
        p.lineTo(o.x + o.w / 2, y0);
        p.lineTo(o.x + o.w / 2, y0 + o.h);
        p.lineTo(o.x - o.w / 2, y0 + o.h);
        p.lineTo(o.x - o.w / 2, y0);
      }
      shape.holes.push(p);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 28 });
    geo.translate(0, 0, -T);
    const wm = this.lib.get(st.mat, { tint: st.tint });
    const wall = new THREE.Mesh(projectUV(geo, wm.tile, wn.length * 0.37, 0, st.uvRot), wm.material);
    wall.castShadow = wall.receiveShadow = true;
    const holder = new THREE.Group();
    const pose = this.wallPose(wn, 0, 0);
    holder.position.copy(pose.pos);
    holder.rotation.y = pose.yaw;
    holder.add(wall);
    this.group.add(holder);
    holder.name = `wall_${wn}`;

    const trim = this.m(st.trim ?? { mat: 'darkWood' });
    // painted stripe
    if (st.stripe) {
      const sm = paintMat(st.stripe.color, { rough: 0.8 });
      wbox(L - 0.02, st.stripe.h, 0.012, sm, 0, st.stripe.y + st.stripe.h / 2, 0.006, holder, { cast: false });
    }
    // free intervals for run trims: cut at door openings (and at any opening that reaches below the trim)
    const cutsBelow = (yy: number) => holes.filter((o) => (o.kind === 'door' || o.kind === 'arch' || (o.y ?? 0.9) < yy) && o.kind !== 'porthole').sort((a, b) => a.x - b.x);
    const spans = (yy: number) => {
      const out: [number, number][] = [];
      let x = -L / 2;
      for (const o of cutsBelow(yy)) {
        const a = o.x - o.w / 2, b = o.x + o.w / 2;
        if (a > x) out.push([x, a]);
        x = Math.max(x, b);
      }
      if (x < L / 2) out.push([x, L / 2]);
      return out;
    };
    // wainscot
    const wz = st.wainscot;
    if (wz) {
      const wmat = this.lib.get(wz.mat, { tint: wz.tint });
      const sp = spans(wz.h);
      for (const [a, b] of sp) {
        const len = b - a;
        const panel = wbox(len, wz.h, 0.05, wmat, (a + b) / 2, wz.h / 2, 0.025, holder, { rot: wz.vertical });
        void panel;
        if (wz.cap !== false) wbox(len + 0.02, 0.05, 0.085, trim, (a + b) / 2, wz.h + 0.02, 0.042, holder);
        // no raised panel frames: bars a few cm thick are 2-6 px at a few metres, the ink pass draws them as broken, stair-stepped dashed lines (visible beside a close-up head). The
        // wainscot's own plank texture and its cap rail carry the look.
      }
    }
    // baseboard
    const bh = st.base ?? 0.14;
    if (bh > 0) {
      for (const [a, b] of spans(bh + 0.02)) {
        const o = wz ? 0.06 : 0;
        wbox(b - a, bh, 0.035, trim, (a + b) / 2, bh / 2, 0.02 + o, holder);
        wbox(b - a, 0.025, 0.06, trim, (a + b) / 2, bh, 0.03 + o, holder);
      }
    }
    // crown moulding: a flat band plus a 45 degree cove
    const cr = st.crown ?? 0.14;
    if (cr > 0 && s.ceiling) {
      wbox(L, cr * 0.42, 0.04, trim, 0, H - cr * 0.21, 0.02, holder);
      const bev = wbox(L, cr * 0.9, cr * 0.9, trim, 0, H - cr * 0.15, cr * 0.1, holder);
      bev.rotation.x = Math.PI / 4;
      bev.scale.set(1, 0.7, 0.7);
    }
    // openings: frames, glass, doors, backdrops
    for (const o of holes) this.buildOpening(holder, wn, o, st, trim);
  }

  private buildOpening(h: THREE.Group, wn: WallName, o: Opening, st: WallStyle, trimDefault: MatSpec) {
    const T = this.thick;
    const fm = o.frame ? this.m(o.frame) : trimDefault;
    const y0 = o.kind === 'door' ? 0 : o.y ?? 0.9;
    const fw = 0.085;
    const cy = y0 + o.h / 2;
    if (o.kind === 'window' || o.kind === 'door' || o.kind === 'arch') {
      const w = o.w, hh = o.h;
      const topY = y0 + hh;
      // casing
      const casing = [
        [w + 2 * fw, fw, 0, topY + fw / 2],
        [fw, hh + fw, -(w / 2 + fw / 2), y0 + (hh + fw) / 2],
        [fw, hh + fw, w / 2 + fw / 2, y0 + (hh + fw) / 2],
      ];
      if (o.kind !== 'door') casing.push([w + 2 * fw, fw, 0, y0 - fw / 2]);
      for (const [cw, ch, dx, dy] of casing) wbox(cw, ch, 0.07, fm, o.x + dx, dy, 0.035, h);
      // reveal lining (the wall's cut sides in the frame material)
      wbox(w, 0.03, T, fm, o.x, topY - 0.015, -T / 2, h, { cast: false });
      wbox(0.03, hh, T, fm, o.x - w / 2 + 0.015, cy, -T / 2, h, { cast: false });
      wbox(0.03, hh, T, fm, o.x + w / 2 - 0.015, cy, -T / 2, h, { cast: false });
      if (o.kind !== 'door') wbox(w + 0.1, 0.06, T + 0.16, fm, o.x, y0 - 0.02, -T / 2 + 0.08, h);
    }
    if (o.kind === 'window') {
      const mv = o.mullV ?? 1, mh = o.mullH ?? 1;
      const th = 0.045;
      for (let i = 1; i <= mv; i++) wbox(th, o.h, 0.05, fm, o.x - o.w / 2 + (o.w * i) / (mv + 1), y0 + o.h / 2, -0.06, h);
      for (let i = 1; i <= mh; i++) wbox(o.w, th, 0.05, fm, o.x, y0 + (o.h * i) / (mh + 1), -0.06, h);
      this.glass(h, o.x, y0 + o.h / 2, -0.09, o.w, o.h, o.glass);
    }
    if (o.kind === 'porthole') {
      const R = o.w / 2;
      const ring = wtor(R + 0.035, 0.05, fm, o.x, y0 + R, 0.03, h, {}, 36);
      ring.scale.z = 1.3;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        wsph(0.028, fm, o.x + Math.cos(a) * (R + 0.095), y0 + R + Math.sin(a) * (R + 0.095), 0.05, h, {}, 8, 6);
      }
      wtor(R, 0.018, fm, o.x, y0 + R, -0.08, h, {}, 36);
      this.glass(h, o.x, y0 + R, -0.1, R * 2, R * 2, o.glass, true);
    }
    if (o.kind === 'door') {
      const leafM = this.m(o.frame ?? { mat: 'darkWood' });
      const leaf = new THREE.Group();
      const lw = o.w - 0.02, lh = o.h - 0.02;
      wbox(lw, lh, 0.06, leafM, lw / 2, lh / 2, 0, leaf);
      // raised panels
      const pm = this.m({ mat: o.frame?.mat ?? 'darkWood', tint: o.frame?.tint });
      for (const [py, ph] of [[lh * 0.72, lh * 0.34], [lh * 0.3, lh * 0.36]] as [number, number][]) {
        wbox(lw * 0.66, ph, 0.025, pm, lw / 2, py, 0.04, leaf);
        wbox(lw * 0.66 + 0.04, 0.03, 0.03, fm, lw / 2, py + ph / 2, 0.04, leaf);
        wbox(lw * 0.66 + 0.04, 0.03, 0.03, fm, lw / 2, py - ph / 2, 0.04, leaf);
        wbox(0.03, ph, 0.03, fm, lw / 2 - lw * 0.33, py, 0.04, leaf);
        wbox(0.03, ph, 0.03, fm, lw / 2 + lw * 0.33, py, 0.04, leaf);
      }
      const knob = this.lib.get('brass');
      wsph(0.04, knob, lw - 0.1, lh * 0.48, 0.07, leaf, {}, 12, 8);
      wcyl(0.012, 0.012, 0.1, knob, lw - 0.1, lh * 0.48, 0.03, 8, leaf).rotation.x = Math.PI / 2;
      leaf.position.set(o.x - o.w / 2 + 0.01, 0.01, -0.02);
      leaf.rotation.y = -(o.ajar ?? 0);
      leaf.userData.keep = true;
      h.add(leaf);
      if (o.sign) this.addSign(h, o);
    }
    // what is beyond the hole
    const beyond = o.beyond ?? (o.kind === 'door' ? 'dark' : 'day');
    if (beyond) this.addBeyond(h, wn, o, beyond);
    if (o.curtains) this.addCurtains(h, o);
    void st;
  }

  private glass(h: THREE.Object3D, x: number, y: number, z: number, w: number, hh: number, tint = '#bfe6ff', round = false) {
    const geo = round ? new THREE.CircleGeometry(w / 2, 32) : new THREE.PlaneGeometry(w, hh);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(tint), transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const gl = new THREE.Mesh(geo, m);
    gl.position.set(x, y, z);
    gl.layers.set(1);
    gl.userData.round = round; // layer-1 glass has no depth test against the main pass: a porthole pane on a side wall drew over props standing in front of it
    h.add(gl);
    // two painted glints (a diagonal band and a thin one): the cartoon "this is glass" marks, feathered on both sides so no edge is hard
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d')!;
    const band = (d0: number, d1: number, a: number) => {
      // diagonal band between the lines x + y = d0 and x + y = d1 (px of the 256 canvas), peak alpha a in the middle
      const gr = g.createLinearGradient(d0 / 2, d0 / 2, d1 / 2, d1 / 2);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.5, `rgba(255,255,255,${a})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
    };
    // fade out toward the far corner so the glint is a corner sheen, not a stripe across the pane
    g.globalCompositeOperation = 'source-over';
    band(40, 150, 0.3);
    band(150, 215, 0.16);
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createLinearGradient(0, 0, 256, 256);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(0.45, 'rgba(0,0,0,0.8)');
    fade.addColorStop(0.7, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 256, 256);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    const sz = Math.min(w, hh);
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(sz * 0.8, sz * 0.8), new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
    glint.position.set(x - w / 2 + sz * 0.42, y + hh / 2 - sz * 0.42, z + 0.005);
    glint.layers.set(1);
    glint.userData.round = round;
    h.add(glint);
  }

  private addBeyond(h: THREE.Group, wn: WallName, o: Opening, kind: string) {
    // ONE backdrop per wall and kind, centred on the wall: with a plane per opening the planes were coplanar and overlapping, and where
    // their (shifted) skies differ they z-fought into rows of one sky and the other, 4-6 px apart, that crawled with every camera move.
    // Different kinds on one wall sit 0.25 m apart in depth (scaled to the same angular size) so they never tie either.
    const key = `${wn}|${kind}`;
    const seen = (this.backdropKinds ??= new Map<string, number>());
    if (seen.has(key)) return;
    seen.set(key, seen.size);
    const D = 46 + 0.25 * (seen.size - 1);
    const hf = kind === 'city' ? 0.38 : 0.3;
    const tex = backdropTexture(kind as BackdropKind, (this.spec.seed ?? 7) + 11, hf);
    const W = 150 * (D / 46), H = 75 * (D / 46);
    const hz = o.kind === 'door' ? 1.55 : (o.y ?? 0.9) + o.h * 0.5;
    const eye = Math.min(hz, 1.7);
    const mat = new THREE.MeshBasicMaterial({ map: tex, fog: false, toneMapped: false });
    mat.color.setScalar(kind === 'dark' ? 1 : 1.05);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
    plane.position.set(0, eye + H * (0.5 - hf), -this.thick - D);
    plane.layers.set(1);
    plane.userData.backdrop = true;
    h.add(plane);
  }

  private addSign(h: THREE.Group, o: Opening) {
    const lines = (o.sign ?? '').split('|');
    const w = Math.min(0.7, o.w * 0.8);
    const sg = document.createElement('canvas');
    sg.width = 512;
    sg.height = 320;
    const g = sg.getContext('2d')!;
    g.fillStyle = '#fbfcff';
    g.fillRect(0, 0, 512, 320);
    g.fillStyle = '#2d4a98';
    g.fillRect(0, 0, 512, 22);
    g.textAlign = 'center';
    lines.forEach((ln, i) => {
      g.font = `900 ${i === lines.length - 1 ? 92 : 56}px CapSans, Inter, sans-serif`;
      g.fillStyle = i === lines.length - 1 ? '#e94b3c' : '#2a3a6a';
      g.fillText(ln, 256, 100 + i * (lines.length > 2 ? 78 : 96));
    });
    const tx = new THREE.CanvasTexture(sg);
    tx.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.625), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.6 }));
    sign.position.set(o.x, o.h * 0.5, 0.075);
    sign.userData.keep = true;
    h.add(sign);
    for (const dx of [-1, 1]) {
      const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), new THREE.MeshBasicMaterial({ color: '#f1dc8a', transparent: true, opacity: 0.85 }));
      tape.position.set(o.x + dx * w * 0.47, o.h * 0.5 + w * 0.3, 0.078);
      tape.rotation.z = dx * 0.7;
      tape.userData.keep = true;
      h.add(tape);
    }
  }

  private addCurtains(h: THREE.Group, o: Opening) {
    const vm = this.lib.get('velvet', { tint: o.curtains });
    const y0 = (o.y ?? 0.9) - 0.1;
    const top = y0 + o.h + 0.45;
    for (const s of [-1, 1]) {
      const cw = 0.55;
      const geo = new THREE.PlaneGeometry(cw, top - 0.05, 18, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / cw + 0.5;
        p.setZ(i, 0.05 + 0.055 * Math.sin(u * 6.283 * 2.5) + 0.04 * (1 - u * s * 0));
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(projectUV(geo, 1.2, 0, 0), vm.material);
      m.position.set(o.x + s * (o.w / 2 + 0.2), top / 2 - 0.0, 0.14);
      m.castShadow = true;
      h.add(m);
    }
    wcyl(0.025, 0.025, o.w + 1.4, this.lib.get('brass'), o.x, top + 0.04, 0.2, 10, h).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) wsph(0.045, this.lib.get('brass'), o.x + s * (o.w / 2 + 0.78), top + 0.04, 0.2, h);
  }

  // ---- placing things
  center() {
    return V(0, this.spec.h * 0.4, 0);
  }
  shadowSize() {
    return Math.hypot(this.spec.w, this.spec.d) * 0.58;
  }
  /** footprint check against everything already placed and the keep-out zones */
  isFree(r: Rect, pad = 0.05, ignoreKeepOut = false) {
    const hit = (a: Rect, b: Rect) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + pad && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + pad;
    if (!ignoreKeepOut) for (const k of this.keepOut) if (hit(r, k)) return false;
    for (const o of this.occupied) if (hit(r, o)) return false;
    return Math.abs(r.x) + r.w / 2 <= this.spec.w / 2 - 0.02 && Math.abs(r.z) + r.d / 2 <= this.spec.d / 2 - 0.02;
  }
  /** put an item on the floor at (x,z), yaw; registers its footprint and surfaces */
  place(obj: THREE.Object3D, x: number, z: number, yaw = 0, y = 0, register = true) {
    obj.position.set(x, y, z);
    obj.rotation.y = yaw;
    this.group.add(obj);
    const fp = obj.userData.fp as { w: number; d: number } | undefined;
    if (fp && register) {
      const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
      this.occupied.push({ x, z, w: fp.w * c + fp.d * s, d: fp.w * s + fp.d * c });
    }
    const sf = obj.userData.surfaces as Surface[] | undefined;
    if (sf)
      for (const q of sf) {
        const cs = Math.cos(yaw), sn = Math.sin(yaw);
        const swap = Math.abs(Math.sin(yaw)) > 0.7;
        this.surfaces.push({ x: x + q.x * cs + q.z * sn, z: z - q.x * sn + q.z * cs, w: swap ? q.d : q.w, d: swap ? q.w : q.d, y: q.y + y });
      }
    return obj;
  }
  /** hang something on a wall at (x along, y up); the item is built facing +z, off = how far it stands out */
  onWall(obj: THREE.Object3D, wall: WallName, x: number, y: number, off = 0.0) {
    const p = this.wallPose(wall, x, y, off);
    obj.position.copy(p.pos);
    obj.rotation.y = p.yaw;
    this.group.add(obj);
    return obj;
  }
  /** a wall's span intervals still free at a height band, for the dressing pass */
  wallFree(wall: WallName, y0: number, y1: number, minW: number) {
    const L = this.wallLen(wall);
    const blocks: [number, number][] = [];
    for (const o of this.openings.filter((q) => q.wall === wall)) {
      const oy0 = o.kind === 'door' ? 0 : o.y ?? 0.9;
      if (oy0 < y1 && oy0 + o.h > y0) blocks.push([o.x - o.w / 2 - 0.2, o.x + o.w / 2 + 0.2]);
    }
    for (const b of this.wallItems[wall]) if (b.y0 < y1 && b.y1 > y0) blocks.push([b.x0 - 0.12, b.x1 + 0.12]);
    blocks.sort((a, b) => a[0] - b[0]);
    const out: [number, number][] = [];
    let x = -L / 2 + 0.25;
    for (const [a, b] of blocks) {
      if (a - x >= minW) out.push([x, a]);
      x = Math.max(x, b);
    }
    if (L / 2 - 0.25 - x >= minW) out.push([x, L / 2 - 0.25]);
    return out;
  }
  reserveWall(wall: WallName, x0: number, x1: number, y0: number, y1: number) {
    this.wallItems[wall].push({ x0, x1, y0, y1 });
  }
  /** hand out one of the room's point lights (a slot) */
  light(pos: THREE.Vector3, color: string, intensity: number, dist = 8): THREE.PointLight | null {
    const l = this.lights[this.used];
    if (!l) return null;
    this.used++;
    l.position.copy(pos);
    l.color.set(color);
    l.intensity = intensity;
    l.distance = dist;
    return l;
  }
  animate(fn: Animator) {
    this.animators.push(fn);
  }
  update(t: number) {
    for (const a of this.animators) a(t);
  }
  /** merge static geometry (call once after everything is placed and before Core.collect) */
  finalize() {
    return bake(this.group);
  }
  add<T extends THREE.Object3D>(o: T) {
    this.group.add(o);
    return o;
  }
}

// ====================================================================== fixtures
export interface LampOpts {
  color?: string;
  intensity?: number;
  /** claim a real point light from the room (limited slots) */
  light?: boolean;
  dist?: number;
  glowSize?: number;
  /** flicker amount 0..1 (a pure function of t) */
  flicker?: number;
  /** extra emissive multiplier */
  ei?: number;
}
/** 'pendant' (brass shade on a cord), 'sconce' (wall bracket), 'lantern' (caged ship lantern), 'banker' (green glass desk lamp), 'troffer' (office ceiling panel), 'bulb' (bare bulb in a cage) */
export function addLamp(room: Room, kind: 'pendant' | 'sconce' | 'lantern' | 'banker' | 'troffer' | 'bulb' | 'candle', pos: THREE.Vector3, o: LampOpts = {}, yaw = 0) {
  const col = o.color ?? '#ffc477';
  const g = new THREE.Group();
  const brass = room.lib.get('brass');
  const bulb = emissive(col, (o.ei ?? 3), '#fff2d0');
  let top = 0;
  let glowAt = V(0, 0, 0);
  switch (kind) {
    case 'pendant': {
      const drop = Math.max(0.3, room.spec.h - pos.y);
      wcyl(0.008, 0.008, drop, paintMat('#222'), 0, drop / 2, 0, 6, g);
      wcyl(0.05, 0.05, 0.05, brass, 0, drop, 0, 12, g);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.34, 0.26, 28, 1, true), new THREE.MeshStandardMaterial({ color: '#c58f33', metalness: 0.45, roughness: 0.35, side: THREE.DoubleSide, emissive: new THREE.Color('#ff9a3a'), emissiveIntensity: 0.18 }));
      shade.position.y = 0.02;
      shade.castShadow = false;
      g.add(shade);
      const rim = wtor(0.34, 0.012, brass, 0, -0.11, 0, g, { cast: false }, 28);
      rim.rotation.x = Math.PI / 2;
      wsph(0.09, bulb, 0, -0.05, 0, g, { cast: false });
      glowAt = V(0, -0.1, 0);
      break;
    }
    case 'sconce': {
      wbox(0.1, 0.22, 0.03, brass, 0, 0, 0.015, g);
      const arm = wcyl(0.014, 0.014, 0.2, brass, 0, 0.02, 0.11, 8, g);
      arm.rotation.x = Math.PI / 2;
      wlatheShade(g, brass, bulb);
      glowAt = V(0, 0.16, 0.2);
      break;
    }
    case 'lantern': {
      const frame = paintMat('#2a2a2e', { metal: 0.4, rough: 0.5 });
      wcyl(0.07, 0.09, 0.05, frame, 0, 0.17, 0, 8, g);
      wcyl(0.09, 0.09, 0.03, frame, 0, -0.17, 0, 8, g);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * 6.283 + 0.785;
        wcyl(0.008, 0.008, 0.34, frame, Math.cos(a) * 0.075, 0, Math.sin(a) * 0.075, 5, g);
      }
      wcyl(0.062, 0.062, 0.3, emissive(col, o.ei ?? 2.4, '#ffe9b0'), 0, 0, 0, 10, g, { cast: false });
      wtor(0.05, 0.008, frame, 0, 0.22, 0, g, {}, 12).rotation.x = Math.PI / 2;
      glowAt = V(0, 0, 0);
      break;
    }
    case 'banker': {
      const dark = paintMat('#1a3a2a', { metal: 0.2, rough: 0.4 });
      wcyl(0.1, 0.12, 0.03, brass, 0, 0.015, 0, 18, g);
      wcyl(0.014, 0.014, 0.3, brass, 0, 0.18, 0, 8, g);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.14, 4, 1, true, Math.PI / 4), new THREE.MeshStandardMaterial({ color: '#2f9b62', roughness: 0.2, emissive: new THREE.Color('#38d27f'), emissiveIntensity: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
      sh.scale.set(1, 1, 1.9);
      sh.rotation.z = 0.18;
      sh.position.set(0.04, 0.34, 0);
      sh.castShadow = false;
      g.add(sh);
      void dark;
      wsph(0.03, bulb, 0.05, 0.31, 0, g, { cast: false });
      glowAt = V(0.05, 0.28, 0);
      break;
    }
    case 'troffer': {
      wbox(1.2, 0.07, 0.6, paintMat('#e8ecf2'), 0, 0.035, 0, g);
      wbox(1.12, 0.012, 0.52, emissive('#f3f8ff', o.ei ?? 2.2, '#f7fbff'), 0, -0.005, 0, g, { cast: false });
      glowAt = V(0, -0.2, 0);
      break;
    }
    case 'bulb': {
      const cage = paintMat('#3a3a3e', { metal: 0.5, rough: 0.5 });
      wcyl(0.03, 0.03, 0.07, cage, 0, 0.1, 0, 8, g);
      wsph(0.05, bulb, 0, 0, 0, g, { cast: false });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.283;
        wcyl(0.005, 0.005, 0.2, cage, Math.cos(a) * 0.075, 0.02, Math.sin(a) * 0.075, 4, g);
      }
      wtor(0.075, 0.006, cage, 0, 0.1, 0, g, {}, 10).rotation.x = Math.PI / 2;
      wtor(0.075, 0.006, cage, 0, -0.07, 0, g, {}, 10).rotation.x = Math.PI / 2;
      glowAt = V(0, 0, 0);
      break;
    }
    case 'candle': {
      wcyl(0.025, 0.025, 0.14, paintMat('#f4ead2', { rough: 0.9 }), 0, 0.07, 0, 10, g);
      wsph(0.014, bulb, 0, 0.16, 0, g, { cast: false }, 8, 6);
      glowAt = V(0, 0.17, 0);
      break;
    }
  }
  void top;
  g.position.copy(pos);
  g.rotation.y = yaw;
  room.group.add(g);
  const gs = o.glowSize ?? (kind === 'troffer' ? 1.4 : kind === 'candle' ? 0.35 : 0.9);
  const spr = glow(col, gs, kind === 'troffer' ? 0.35 : 0.8, glowAt.x, glowAt.y, glowAt.z, g);
  let light: THREE.PointLight | null = null;
  if (o.light !== false) {
    const wp = pos.clone().add(glowAt.clone().applyAxisAngle(V(0, 1, 0), yaw));
    light = room.light(wp.add(V(0, kind === 'troffer' ? -0.3 : 0, 0)), col, o.intensity ?? 14, o.dist ?? 9);
  }
  const base = o.intensity ?? 14;
  if (o.flicker && light) {
    const ph = pos.x * 3.1 + pos.z * 1.7;
    room.animate((t) => {
      const f = 1 + o.flicker! * (0.5 * Math.sin(t * 17 + ph) + 0.3 * Math.sin(t * 41.3 + ph * 2) + 0.2 * Math.sin(t * 7.7 + ph * 3));
      light!.intensity = base * f;
      spr.material.opacity = 0.8 + 0.2 * f;
    });
  }
  return { group: g, light, glow: spr };
}
function wlatheShade(g: THREE.Group, brass: MatSpec, bulb: THREE.Material) {
  const sh = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#f1e3c1', roughness: 0.5, emissive: new THREE.Color('#ffd28a'), emissiveIntensity: 0.55, side: THREE.DoubleSide }));
  sh.position.set(0, 0.2, 0.2);
  sh.castShadow = false;
  g.add(sh);
  wsph(0.035, bulb, 0, 0.16, 0.2, g, { cast: false }, 8, 6);
  wcyl(0.02, 0.02, 0.04, brass, 0, 0.1, 0.2, 8, g);
}

/** a window light shaft + drifting dust for an opening of the room (sun direction = the way the light travels) */
export function addShaft(room: Room, openingIndex: number, dir: THREE.Vector3, o: { color?: string; intensity?: number; motes?: number; seed?: number } = {}) {
  const op = room.openings[openingIndex];
  const hw = op.w / 2;
  const y0 = op.kind === 'door' ? 0 : op.y ?? 0.9;
  const pa = room.wallPose(op.wall, op.x - hw, y0 + op.h, 0.12);
  const pb = room.wallPose(op.wall, op.x + hw, y0 + op.h, 0.12);
  const pc = room.wallPose(op.wall, op.x + hw, y0, 0.12);
  const pd = room.wallPose(op.wall, op.x - hw, y0, 0.12);
  const sh = lightShaft({ corners: [pa.pos, pb.pos, pc.pos, pd.pos], dir, color: o.color, intensity: o.intensity, seed: o.seed ?? openingIndex + 1 });
  room.group.add(sh);
  const u = sh.material as THREE.ShaderMaterial;
  room.animate((t) => {
    u.uniforms.uT.value = t;
  });
  if ((o.motes ?? 60) > 0) {
    const mt = dustMotes(sh, o.motes ?? 60, (o.seed ?? 1) * 31 + openingIndex, 0.045, o.color ?? '#fff0cf');
    room.group.add(mt.points);
    room.animate(mt.update);
  }
  return sh;
}

// ====================================================================== dressing (clutter generator)
export interface DressTheme {
  /** tall/big items that stand against walls */
  against: string[];
  /** floor items in the middle of the room */
  mid: string[];
  /** small floor clutter */
  small: string[];
  /** wall decor */
  wall: string[];
  /** things that hang from the ceiling */
  ceil: string[];
  /** small things for tabletops and shelves */
  surface: string[];
  /** big close items for the camera side of a shot (they will be out of focus) */
  fg: string[];
}
export interface DressOpts {
  seed: number;
  /** 0 = bare, 1 = a lived-in room, 2 = packed */
  density?: number;
  theme: DressTheme;
  /** floor rectangles (room coordinates) that stay clear for characters and the camera path */
  keepOut?: Rect[];
  /** cameras to dress for: foreground objects go between camera and subject, off-centre */
  cams?: { pos: THREE.Vector3; tgt: THREE.Vector3 }[];
  /** walls that carry furniture / decor (default: all that exist) */
  walls?: WallName[];
}
const ctxFor = (room: Room, r: () => number) => ({ r, lib: room.lib, animate: (fn: (t: number) => void) => room.animate(fn) });
export function dress(room: Room, o: DressOpts) {
  const r = rngf(o.seed * 104729 + 1);
  const dens = o.density ?? 1;
  const W = room.spec.w, D = room.spec.d, H = room.spec.h;
  for (const k of o.keepOut ?? []) room.keepOut.push(k);
  let placed = 0;
  const build = (name: string) => {
    const def = ITEMS[name];
    if (!def) throw new Error(`interiors: no item "${name}"`);
    return def.build(ctxFor(room, r));
  };
  // 1. big items against walls
  for (const wn of o.walls ?? (WALLS.filter((w) => room.style(w) !== false) as WallName[])) {
    const L = room.wallLen(wn);
    for (const [a, b] of room.wallFree(wn, 0.1, 1.5, 0.5)) {
      let x = a + r() * 0.3;
      let guard = 0;
      while (x < b - 0.3 && guard++ < 12) {
        if (r() > 0.75 * dens) {
          x += 0.5 + r() * 0.8;
          continue;
        }
        const name = pick(r, o.theme.against);
        const obj = build(name);
        const fp = obj.userData.fp as { w: number; d: number } | undefined;
        if (!fp) continue;
        if (x + fp.w > b) {
          x += 0.4;
          continue;
        }
        const cx = x + fp.w / 2;
        const pose = room.wallPose(wn, cx, 0, fp.d / 2 + 0.02);
        const yaw = pose.yaw;
        const sw = Math.abs(Math.sin(yaw)) > 0.7;
        const rect: Rect = { x: pose.pos.x, z: pose.pos.z, w: sw ? fp.d : fp.w, d: sw ? fp.w : fp.d };
        void L;
        if (room.isFree(rect, 0.04)) {
          room.place(obj, pose.pos.x, pose.pos.z, yaw);
          room.reserveWall(wn, cx - fp.w / 2, cx + fp.w / 2, 0, (obj.userData.h as number) ?? 1.5);
          placed++;
          x += fp.w + 0.1 + r() * 0.5 / Math.max(0.3, dens);
        } else x += 0.35;
      }
    }
  }
  // 2. mid-floor furniture
  const nMid = Math.round(W * D * 0.045 * dens);
  for (let i = 0, tries = 0; i < nMid && tries < nMid * 14; tries++) {
    const obj = build(pick(r, o.theme.mid));
    const fp = obj.userData.fp as { w: number; d: number };
    if (!fp) continue;
    const yaw = r() < 0.5 ? 0 : Math.PI / 2 * (r() < 0.5 ? 1 : 0) + (r() - 0.5) * 0.5;
    const x = range(r, -W / 2 + fp.w, W / 2 - fp.w), z = range(r, -D / 2 + fp.d, D / 2 - fp.d);
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    if (room.isFree({ x, z, w: fp.w * c + fp.d * s, d: fp.w * s + fp.d * c }, 0.25)) {
      room.place(obj, x, z, yaw);
      i++;
      placed++;
    }
  }
  // 3. small floor clutter
  const nSmall = Math.round(W * D * 0.06 * dens);
  for (let i = 0, tries = 0; i < nSmall && tries < nSmall * 10; tries++) {
    const obj = build(pick(r, o.theme.small));
    const fp = obj.userData.fp as { w: number; d: number };
    if (!fp) continue;
    const nearWall = r() < 0.6;
    const x = nearWall ? (r() < 0.5 ? -1 : 1) * (W / 2 - fp.w / 2 - 0.05 - r() * 0.2) : range(r, -W / 2 + 0.3, W / 2 - 0.3);
    const z = nearWall ? range(r, -D / 2 + 0.3, D / 2 - 0.3) : (r() < 0.5 ? -1 : 1) * (D / 2 - fp.d / 2 - 0.05 - r() * 0.2);
    const yaw = r() * 6.283;
    const rad = Math.max(fp.w, fp.d);
    if (room.isFree({ x, z, w: rad, d: rad }, 0.04)) {
      room.place(obj, x, z, yaw);
      i++;
      placed++;
    }
  }
  // 4. wall decor
  for (const wn of o.walls ?? (WALLS.filter((w) => room.style(w) !== false) as WallName[])) {
    for (let k = 0; k < Math.round(3 * dens + 1); k++) {
      const obj = build(pick(r, o.theme.wall));
      const wd = (obj.userData.w as number) ?? 0.5;
      const ht = (obj.userData.h as number) ?? 0.5;
      const lo = (obj.userData.yMin as number) ?? 1.2;
      const hi = Math.min(H - ht - 0.2, (obj.userData.yMax as number) ?? 2.0);
      if (hi < lo) continue;
      const y = range(r, lo, hi);
      const spans = room.wallFree(wn, y - 0.1, y + ht + 0.1, wd + 0.1);
      if (!spans.length) continue;
      const [a, b] = pick(r, spans);
      const cx = range(r, a + wd / 2, b - wd / 2);
      room.onWall(obj, wn, cx, y, 0.0);
      room.reserveWall(wn, cx - wd / 2, cx + wd / 2, y, y + ht);
      placed++;
    }
  }
  // 5. ceiling things
  const nCeil = Math.round(W * D * 0.03 * dens);
  for (let i = 0, tries = 0; i < nCeil && tries < nCeil * 6; tries++) {
    if (!o.theme.ceil.length) break;
    const obj = build(pick(r, o.theme.ceil));
    const x = range(r, -W / 2 + 0.6, W / 2 - 0.6), z = range(r, -D / 2 + 0.6, D / 2 - 0.6);
    obj.position.set(x, H, z);
    obj.rotation.y = r() * 6.283;
    room.group.add(obj);
    i++;
    placed++;
  }
  // 6. clutter on the surfaces of the furniture placed so far
  const surf = room.surfaces.slice();
  for (const s of surf) {
    if (!o.theme.surface.length) break;
    const n = Math.round((s.w * s.d > 0.5 ? 3 : 2) * dens * (0.4 + r()));
    for (let k = 0; k < n; k++) {
      const obj = build(pick(r, o.theme.surface));
      const fp = obj.userData.fp as { w: number; d: number };
      if (!fp || fp.w > s.w * 0.9 || fp.d > s.d * 0.9) continue;
      const x = s.x + range(r, -s.w / 2 + fp.w / 2, s.w / 2 - fp.w / 2);
      const z = s.z + range(r, -s.d / 2 + fp.d / 2, s.d / 2 - fp.d / 2);
      room.place(obj, x, z, r() * 6.283, s.y, false);
      placed++;
    }
  }
  // 7. foreground per camera: big close objects off-centre so the shot has a blurred depth layer in front of the subject
  for (const cam of o.cams ?? []) {
    if (!o.theme.fg.length) break;
    const fwd = cam.tgt.clone().sub(cam.pos).setY(0).normalize();
    const side = V(-fwd.z, 0, fwd.x);
    for (const sgn of [-1, 1]) {
      if (r() > 0.85 * Math.min(1, dens + 0.3)) continue;
      for (let tr = 0; tr < 10; tr++) {
        const dist = range(r, 1.0, 2.1);
        const lat = sgn * range(r, 0.5, 0.95) * dist * 0.62;
        const p = cam.pos.clone().addScaledVector(fwd, dist).addScaledVector(side, lat);
        const obj = build(pick(r, o.theme.fg));
        const fp = obj.userData.fp as { w: number; d: number };
        if (!fp) continue;
        const rad = Math.max(fp.w, fp.d);
        if (room.isFree({ x: p.x, z: p.z, w: rad, d: rad }, 0.0, true) && Math.abs(p.x) < W / 2 - 0.2 && Math.abs(p.z) < D / 2 - 0.2) {
          room.place(obj, p.x, p.z, r() * 6.283);
          placed++;
          break;
        }
      }
    }
  }
  return { placed };
}

// ====================================================================== moods and the lighting rig
export interface Mood {
  name: string;
  /** hemisphere sky/ground colours and intensity: the shadow colour (blue/violet in the reference) */
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  /** the key light: colour, intensity, and direction the light comes FROM (towards the light, like the films' keyDir) */
  keyColor: string;
  key: number;
  keyDir: THREE.Vector3;
  fog: string;
  fogD: number;
  clear: string;
  ink: number;
  bloom: number;
  bloomThr: number;
  /** a Core Grade partial */
  grade: { exposure?: number; lift?: number; sat?: number; contrast?: number; warm?: number; gamma?: number; liftTint?: [number, number, number] };
  /** tint for the 2D characters (StumbleActor colorMat uTint) */
  tint: [number, number, number];
}
export const MOODS: Record<string, Mood> = {
  // low gold sun through the wheelhouse windows, violet shade, warm brass lamps
  sunset: { name: 'sunset', hemiSky: '#7f86d8', hemiGround: '#8a4a56', hemi: 1.05, keyColor: '#ffb067', key: 3.4, keyDir: V(0.3, 0.32, -1).normalize(), fog: '#e79a74', fogD: 0.012, clear: '#f6b27d', ink: 0.78, bloom: 0.35, bloomThr: 1.05, grade: { exposure: 1.0, sat: 1.18, contrast: 1.12, lift: 0.045, liftTint: [0.85, 0.7, 1.15] }, tint: [1.02, 0.97, 0.93] },
  // cosy night cabin: deep blue ambient, lamp pools
  night: { name: 'night', hemiSky: '#4a5cc0', hemiGround: '#2a2058', hemi: 0.85, keyColor: '#8fa8ff', key: 1.2, keyDir: V(-0.4, 0.8, 0.5).normalize(), fog: '#241f58', fogD: 0.02, clear: '#171a46', ink: 0.8, bloom: 0.4, bloomThr: 1.0, grade: { exposure: 1.05, sat: 1.2, contrast: 1.1, lift: 0.05, liftTint: [0.8, 0.8, 1.3] }, tint: [0.95, 0.97, 1.05] },
  // hot industrial dark
  furnace: { name: 'furnace', hemiSky: '#6e86b8', hemiGround: '#5a2a1a', hemi: 2.3, keyColor: '#ffb070', key: 1.8, keyDir: V(0.2, 1, 0.3).normalize(), fog: '#3a2218', fogD: 0.028, clear: '#1d140f', ink: 0.85, bloom: 0.4, bloomThr: 1.1, grade: { exposure: 1.3, sat: 1.2, contrast: 1.12, lift: 0.05, liftTint: [1.1, 0.75, 0.8] }, tint: [1.05, 0.95, 0.88] },
  // flat bright office with a coloured dusk window
  office: { name: 'office', hemiSky: '#c9d8ff', hemiGround: '#8aa0e0', hemi: 0.95, keyColor: '#ffd59a', key: 1.2, keyDir: V(0.6, 0.45, 0.8).normalize(), fog: '#cfd9ff', fogD: 0.004, clear: '#c7d2f5', ink: 0.7, bloom: 0.2, bloomThr: 1.2, grade: { exposure: 0.8, sat: 1.15, contrast: 1.08, lift: 0.04, liftTint: [0.85, 0.9, 1.2] }, tint: [1, 1, 1.02] },
};
/** owns the hemisphere light, the key (sun) light with its shadow frustum, and the fog: apply a Mood each frame */
export class InteriorRig {
  readonly hemi = new THREE.HemisphereLight();
  readonly key = new THREE.DirectionalLight('#ffffff', 1);
  readonly fog = new THREE.FogExp2('#000000', 0.01);
  constructor(readonly scene: THREE.Scene) {
    scene.add(this.hemi, this.key, this.key.target);
    scene.fog = this.fog;
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 140;
  }
  apply(m: Mood, focus: THREE.Vector3, shadow = 10, keyScale = 1) {
    this.hemi.color.set(m.hemiSky);
    this.hemi.groundColor.set(m.hemiGround);
    this.hemi.intensity = m.hemi;
    this.key.color.set(m.keyColor);
    this.key.intensity = m.key * keyScale;
    this.key.target.position.copy(focus);
    this.key.position.copy(focus).addScaledVector(m.keyDir, 60);
    const sc = this.key.shadow.camera;
    if (sc.right !== shadow) {
      sc.left = sc.bottom = -shadow;
      sc.right = sc.top = shadow;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(m.fog);
    this.fog.density = m.fogD;
  }
}
