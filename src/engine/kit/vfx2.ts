// vfx2: the particle kit for the "reference production value" round (agent vfx).
//
// Every emitter is a PURE FUNCTION OF TIME: all randomness is drawn once in the constructor from a seed, update(t) only
// evaluates closed-form curves (no state carried between frames, so frames render in any order / in parallel chunks).
// Software-GL friendly: one draw call per emitter (an InstancedMesh of camera-facing quads whose look is a fragment
// style: toon puff, soft, 4-point glint, ring, streak, bubble, comic burst, impact spikes), or one InstancedMesh of real
// 3D tumbling pieces (shards, debris, confetti, paper cards).
//
// Usage:
//   const smoke = new Smoke({ seed: 1, origin: new THREE.Vector3(0, 8, 0), rate: 14 });
//   scene.add(smoke.object);            // after core.collect(scene) for billboard emitters (they live on layer 1: no ink, no DoF depth)
//   ...per frame:  smoke.update(t, camera);   // camera is optional; with it the quads are depth-sorted back to front
//   dispose():     smoke.dispose();
// 3D piece emitters (Shards, Confetti with ink:true) are on layer 0 so Core's ink pass outlines them like the sets:
// add them BEFORE core.collect(scene) (or call core.collect again).
//
// Timing facts measured in the references (ref5: jar/japan/cashier/tickets/memory, see HANDOFF.md):
//   paper/ticket burst: ~0.35 s spawn, ~1.6 s flight, pieces rest on the floor; impact spikes: 0.15-0.3 s; glints: 0.3-0.5 s;
//   white dust puffs: 0.5-0.8 s, erode (cartoon dissolve) rather than fade.
import * as THREE from 'three';
import { clamp01, easeOutBack, easeOutCubic, rng, smoothstep } from '../util';

// ------------------------------------------------------------------------------------------------ shared
export interface FxEmitter {
  /** add this to the scene (its position is the emitter's local origin: all positions below are in this space) */
  readonly object: THREE.Object3D;
  /** evaluate at film time t (seconds); pass the camera to depth-sort translucent quads */
  update(t: number, camera?: THREE.Camera): void;
  dispose(): void;
}

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = (c: THREE.ColorRepresentation) => new THREE.Color(c);
const TAU = Math.PI * 2;

/** integer hash -> [0,1): the emitter-independent random for looping particles (cycle c of slot i) */
function hash3(i: number, c: number, k: number) {
  let h = (Math.imul(i + 1, 0x27d4eb2d) ^ Math.imul(c + 7, 0x165667b1) ^ Math.imul(k + 13, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------------------------------------------ billboard batch
export type BillStyle = 'soft' | 'puff' | 'star' | 'ring' | 'streak' | 'bubble' | 'burst' | 'spikes' | 'disc' | 'shard';
const STYLE_ID: Record<BillStyle, number> = { soft: 0, puff: 1, star: 2, ring: 3, streak: 4, bubble: 5, burst: 6, spikes: 7, disc: 8, shard: 9 };

const billVert = /* glsl */ `
attribute vec3 aPos; attribute vec2 aSize; attribute vec4 aCol; attribute vec4 aData; attribute vec3 aAxis; attribute float aRot;
uniform float uFlat;
varying vec2 vUv; varying vec4 vCol; varying vec4 vData; varying float vAspect; varying float vFlatFacing;
void main() {
  vec2 q = position.xy; // -0.5..0.5
  vUv = q + 0.5; vCol = aCol; vData = aData; vAspect = aSize.x / max(aSize.y, 1e-4);
  vec3 center = (modelMatrix * vec4(aPos, 1.0)).xyz;
  vec4 c = viewMatrix * vec4(center, 1.0);
  float al = length(aAxis);
  vec3 vp;
  if (al > 1e-5) {
    // streak: long side along the world axis (aAxis = world vector, its length is the streak's length), width in screen
    vec3 vv = mat3(viewMatrix) * (mat3(modelMatrix) * aAxis);
    vec2 sd = vv.xy; float sl = length(sd);
    vec3 side = sl > 1e-5 ? vec3(-sd.y, sd.x, 0.0) / sl : vec3(0.0, 1.0, 0.0);
    vp = c.xyz + vv * q.x + side * (q.y * aSize.y);
  } else if (uFlat > 0.5) {
    // lies on the ground (xz plane), rotated by aRot
    float cr = cos(aRot), sr = sin(aRot);
    vec2 r = vec2(q.x * aSize.x, q.y * aSize.y);
    vec3 off = vec3(r.x * cr - r.y * sr, 0.0, r.x * sr + r.y * cr);
    vp = (viewMatrix * vec4(center + mat3(modelMatrix) * off, 1.0)).xyz;
  } else {
    float cr = cos(aRot), sr = sin(aRot);
    vec2 r = vec2(q.x * aSize.x, q.y * aSize.y);
    vp = c.xyz + vec3(r.x * cr - r.y * sr, r.x * sr + r.y * cr, 0.0);
  }
  gl_Position = projectionMatrix * vec4(vp, 1.0);
}`;

const billFrag = /* glsl */ `
uniform int uStyle; uniform vec3 uCol2; uniform vec3 uInk; uniform float uInkW; uniform float uBright; uniform vec3 uLight; uniform float uErode;
varying vec2 vUv; varying vec4 vCol; varying vec4 vData; varying float vAspect;
float h11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float seed = vData.x; float age = vData.y; float p1 = vData.z; float p2 = vData.w;
  vec2 p = (vUv - 0.5) * 2.0;
  vec3 rgb = vCol.rgb; float a = vCol.a; float alpha = 0.0;
  if (uStyle == 0) { // soft
    float r = length(p);
    float n = vn(p * 2.6 + seed * 17.0);
    float d = r + (n - 0.5) * 0.55;
    alpha = smoothstep(0.95, 0.35, d) * (1.0 - age * age * 0.7);
    if (p1 > 0.5) alpha = exp(-r * r * 4.5) * smoothstep(1.0, 0.7, r); // clean glow (motes)
  } else if (uStyle == 1) { // toon puff: lumpy outline (stays inside the quad), three-band cel light, crisp ink line, erodes with age
    float ang = atan(p.y, p.x);
    float lobes = 1.0 + 0.10 * sin(ang * 3.0 + seed * 17.0) + 0.07 * sin(ang * 5.0 + seed * 9.0) + 0.05 * sin(ang * 8.0 + seed * 3.0);
    float r = length(p) / (lobes * 0.8);
    float n = vn(p * 3.2 + seed * 13.0);
    float d = r + (n - 0.5) * 0.45 * uErode * age + age * age * uErode * 0.5;
    float aa = max(fwidth(d) * 1.1, 0.004);
    alpha = 1.0 - smoothstep(1.0 - aa, 1.0, d);
    vec3 nrm = vec3(p / (lobes * 0.8), sqrt(max(1.0 - r * r, 0.0)));
    float lam = dot(normalize(nrm + vec3(0.0, 0.0, 0.0001)), normalize(uLight));
    float vary = (h11(seed * 7.0) - 0.5) * 0.12;
    float band = lam > 0.42 + vary ? 1.0 : (lam > -0.2 + vary ? 0.8 : 0.58);
    rgb = mix(uCol2, rgb, band);
    if (uInkW > 0.0) { float ink = smoothstep(1.0 - uInkW - aa, 1.0 - uInkW, d); rgb = mix(rgb, uInk, ink); }
  } else if (uStyle == 2) { // four-point glint with a hot core
    float c = cos(vData.z), s = sin(vData.z);
    vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    float f = pow(abs(q.x), 0.5) + pow(abs(q.y), 0.5);
    float body = smoothstep(1.0, 0.7, f);
    float core = exp(-dot(p, p) * 22.0);
    alpha = clamp(body + core, 0.0, 1.0);
    rgb = mix(rgb, vec3(1.0), core);
  } else if (uStyle == 3) { // ring; p1 = thickness 0..1 of radius
    float r = length(p); float th = max(p1, 0.02);
    alpha = smoothstep(1.0, 1.0 - th * 0.4, r) * smoothstep(1.0 - th, 1.0 - th * 0.6, r);
  } else if (uStyle == 4) { // streak: head at +x
    float x = vUv.x; float y = abs(p.y);
    float body = smoothstep(1.0, 0.55, y);
    alpha = body * smoothstep(0.0, 0.7, x) * smoothstep(1.0, 0.92, x);
    rgb = mix(rgb, vec3(1.0), smoothstep(0.55, 1.0, x) * 0.6);
  } else if (uStyle == 5) { // bubble: thin rim, faint fill, a highlight
    float r = length(p);
    float rim = smoothstep(1.0, 0.93, r) * smoothstep(0.76, 0.9, r);
    float fill = smoothstep(1.0, 0.9, r) * 0.16;
    float hl = smoothstep(0.26, 0.1, length(p - vec2(-0.42, 0.45)));
    alpha = clamp(rim * 0.85 + fill + hl * 0.9, 0.0, 1.0);
    rgb = mix(rgb, vec3(1.0), clamp(hl + rim * 0.4, 0.0, 1.0));
    if (uInkW > 0.0) rgb = mix(rgb, uInk, smoothstep(0.88, 0.96, r) * 0.9);
  } else if (uStyle == 6) { // comic star burst; p1 = spikes, p2 = spikiness
    float n = max(p1, 5.0);
    float ang = atan(p.y, p.x) + seed * 6.28;
    float u = ang / 6.2831853 * n;
    float id = floor(u); float f = fract(u);
    float tri = 1.0 - abs(f - 0.5) * 2.0; // 0 at the valleys, 1 at the tips
    float tipH = mix(0.72, 1.0, h11(id + seed * 31.0));
    float rad = mix(1.0 - p2, tipH, pow(tri, 1.25));
    float r = length(p);
    float d = r / rad;
    float aab = max(fwidth(d) * 1.2, 0.004);
    alpha = 1.0 - smoothstep(1.0 - aab, 1.0, d);
    float inner = smoothstep(0.62, 0.58, d);
    rgb = mix(uCol2, rgb, smoothstep(0.35, 0.8, 1.0 - d * 0.9));
    rgb = mix(rgb, uCol2, inner * 0.0);
    float ink = smoothstep(1.0 - max(uInkW, 0.0) - aab, 1.0 - max(uInkW, 0.0), d);
    rgb = mix(rgb, uInk, uInkW > 0.0 ? ink : 0.0);
  } else if (uStyle == 7) { // impact spikes: radial black wedges, hand-drawn flicker comes from seed/age
    float n = max(p1, 6.0);
    float ang = atan(p.y, p.x) + seed * 6.28;
    float u = ang / 6.2831853 * n; float id = floor(u); float f = fract(u) - 0.5;
    float len = mix(0.55, 1.0, h11(id * 3.7 + seed * 19.0));
    float inr = mix(0.22, 0.45, h11(id * 5.3 + seed * 7.0));
    float r = length(p);
    float t = clamp((r - inr) / max(len - inr, 0.01), 0.0, 1.0);
    float w = mix(0.36, 0.02, t) * (0.6 + 0.4 * h11(id * 11.1 + seed));
    alpha = (1.0 - smoothstep(w * 0.8, w, abs(f))) * step(inr, r) * (1.0 - smoothstep(0.9, 1.0, t));
  } else if (uStyle == 8) { // hard disc with ink
    float r = length(p);
    float aad = max(fwidth(r) * 1.2, 0.004);
    alpha = 1.0 - smoothstep(1.0 - aad, 1.0, r);
    if (uInkW > 0.0) rgb = mix(rgb, uInk, smoothstep(1.0 - uInkW - aad, 1.0 - uInkW, r));
  } else { // 9: small rectangular shard / card (always facing the camera): paper-like, flutters via vAspect
    vec2 q = abs(vUv - 0.5) * 2.0;
    alpha = step(max(q.x, q.y), 1.0);
    if (uInkW > 0.0) rgb = mix(rgb, uInk, smoothstep(1.0 - uInkW * 2.0, 1.0 - uInkW * 2.0 + 0.02, max(q.x, q.y)));
  }
  float o = alpha * a;
  if (o < 0.003) discard;
  gl_FragColor = vec4(rgb * uBright, o);
}`;

export interface BatchOpts {
  style: BillStyle;
  max: number;
  /** second colour: the shade side of a puff, the inner colour of a burst */
  col2?: THREE.ColorRepresentation;
  ink?: THREE.ColorRepresentation;
  /** outline width as a fraction of the radius (0 = none) */
  inkW?: number;
  /** >1 pushes the colour into HDR so the core's bloom picks it up */
  bright?: number;
  additive?: boolean;
  /** quads lie on the ground (xz) instead of facing the camera */
  flat?: boolean;
  /** direction the cel light comes from, in the quad's plane + z toward the camera (puff shading) */
  light?: V3;
  /** how strongly a puff erodes (cartoon dissolve) as its age01 goes 0 -> 1 */
  erode?: number;
  layer?: number;
}

/** One draw call of camera-facing (or ground-flat, or axis-stretched) quads. The emitters fill it every update(). */
export class Batch {
  readonly mesh: THREE.InstancedMesh;
  readonly mat: THREE.ShaderMaterial;
  private pos: Float32Array; private size: Float32Array; private cl: Float32Array; private data: Float32Array; private axis: Float32Array; private rot: Float32Array;
  private aPos: THREE.InstancedBufferAttribute; private aSize: THREE.InstancedBufferAttribute; private aCol: THREE.InstancedBufferAttribute;
  private aData: THREE.InstancedBufferAttribute; private aAxis: THREE.InstancedBufferAttribute; private aRot: THREE.InstancedBufferAttribute;
  private n = 0;
  private depth: Float32Array;
  private order: number[] = [];
  readonly max: number;

  constructor(o: BatchOpts) {
    this.max = o.max;
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const m = o.max;
    this.pos = new Float32Array(m * 3); this.size = new Float32Array(m * 2); this.cl = new Float32Array(m * 4);
    this.data = new Float32Array(m * 4); this.axis = new Float32Array(m * 3); this.rot = new Float32Array(m); this.depth = new Float32Array(m);
    const mk = (arr: Float32Array, n: number, name: string) => {
      const at = new THREE.InstancedBufferAttribute(arr, n);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, at);
      return at;
    };
    this.aPos = mk(this.pos, 3, 'aPos'); this.aSize = mk(this.size, 2, 'aSize'); this.aCol = mk(this.cl, 4, 'aCol');
    this.aData = mk(this.data, 4, 'aData'); this.aAxis = mk(this.axis, 3, 'aAxis'); this.aRot = mk(this.rot, 1, 'aRot');
    this.mat = new THREE.ShaderMaterial({
      vertexShader: billVert,
      fragmentShader: billFrag,
      uniforms: {
        uStyle: { value: STYLE_ID[o.style] },
        uCol2: { value: col(o.col2 ?? '#8f98ad') },
        uInk: { value: col(o.ink ?? '#14101a') },
        uInkW: { value: o.inkW ?? 0 },
        uBright: { value: o.bright ?? 1 },
        uLight: { value: (o.light ?? v3(-0.45, 0.7, 0.55)).clone() },
        uErode: { value: o.erode ?? 1 },
        uFlat: { value: o.flat ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, m);
    // the InstancedMesh matrix buffer is unused by our shader; keep the mesh count in step with the filled quads
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(o.layer ?? 1);
    this.mesh.renderOrder = 10;
    this.mesh.count = 0;
  }

  begin() {
    this.n = 0;
  }
  push(p: V3, w: number, h: number, rot: number, r: number, g: number, b: number, a: number, seed = 0, age01 = 0, p1 = 0, p2 = 0, axis?: V3) {
    if (this.n >= this.max || a <= 0.002 || w <= 0 || h <= 0) return;
    const i = this.n++;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.size[i * 2] = w; this.size[i * 2 + 1] = h; this.rot[i] = rot;
    this.cl[i * 4] = r; this.cl[i * 4 + 1] = g; this.cl[i * 4 + 2] = b; this.cl[i * 4 + 3] = a;
    this.data[i * 4] = seed; this.data[i * 4 + 1] = age01; this.data[i * 4 + 2] = p1; this.data[i * 4 + 3] = p2;
    if (axis) { this.axis[i * 3] = axis.x; this.axis[i * 3 + 1] = axis.y; this.axis[i * 3 + 2] = axis.z; } else { this.axis[i * 3] = this.axis[i * 3 + 1] = this.axis[i * 3 + 2] = 0; }
  }
  /** finish the fill; with a camera the quads are sorted back to front (needs the object's world matrix up to date) */
  end(camera?: THREE.Camera) {
    const n = this.n;
    if (camera && n > 1 && !(this.mat.blending === THREE.AdditiveBlending)) {
      this.mesh.updateWorldMatrix(true, false);
      const cp = camera.getWorldPosition(new THREE.Vector3());
      const inv = new THREE.Matrix4().copy(this.mesh.matrixWorld).invert();
      cp.applyMatrix4(inv);
      for (let i = 0; i < n; i++) {
        const dx = this.pos[i * 3] - cp.x, dy = this.pos[i * 3 + 1] - cp.y, dz = this.pos[i * 3 + 2] - cp.z;
        this.depth[i] = dx * dx + dy * dy + dz * dz;
      }
      const ord = this.order; ord.length = n;
      for (let i = 0; i < n; i++) ord[i] = i;
      ord.sort((a, b) => this.depth[b] - this.depth[a] || a - b); // stable: ties keep the emit order
      const tmp = (arr: Float32Array, k: number) => {
        const c = arr.slice(0, n * k);
        for (let j = 0; j < n; j++) for (let q = 0; q < k; q++) arr[j * k + q] = c[ord[j] * k + q];
      };
      tmp(this.pos, 3); tmp(this.size, 2); tmp(this.cl, 4); tmp(this.data, 4); tmp(this.axis, 3); tmp(this.rot, 1);
    }
    for (const a of [this.aPos, this.aSize, this.aCol, this.aData, this.aAxis, this.aRot]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * a.itemSize); a.needsUpdate = true; }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/** shared base for emitters made of one or more Batches */
abstract class BillEmitter implements FxEmitter {
  readonly object = new THREE.Group();
  protected batches: Batch[] = [];
  protected add(b: Batch) {
    this.batches.push(b);
    this.object.add(b.mesh);
    return b;
  }
  abstract update(t: number, camera?: THREE.Camera): void;
  dispose() {
    for (const b of this.batches) b.dispose();
  }
}

/** set position of the whole emitter in its scene (cheap helper so call sites read well) */
export function placed<T extends FxEmitter>(e: T, x: number, y: number, z: number): T {
  e.object.position.set(x, y, z);
  return e;
}

// ------------------------------------------------------------------------------------------------ closed-form ballistics
interface Ballistic { p0: V3; v0: V3; g: number; k: number; ground: number }
/** position at age s with gravity g and linear drag k (k = 0: plain parabola); the ground clamps y and freezes xz */
function ballisticAt(b: Ballistic, s: number, out: V3): number {
  const { p0, v0, g, k } = b;
  const e = k > 1e-4 ? (1 - Math.exp(-k * s)) / k : s;
  const vt = k > 1e-4 ? g / k : 0;
  out.x = p0.x + v0.x * e;
  out.z = p0.z + v0.z * e;
  out.y = k > 1e-4 ? p0.y + (v0.y + vt) * e - vt * s : p0.y + v0.y * s - 0.5 * g * s * s;
  return s;
}
/** age when the piece reaches the ground (Infinity if it never does within 20 s) */
function landingAge(b: Ballistic): number {
  const o = v3();
  if (b.p0.y <= b.ground) return 0;
  let lo = 0, hi = 20;
  ballisticAt(b, hi, o);
  if (o.y > b.ground) return Infinity;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) * 0.5;
    ballisticAt(b, mid, o);
    if (o.y > b.ground) lo = mid; else hi = mid;
  }
  return hi;
}

function dirCone(r: () => number, axis: V3, spread: number): V3 {
  // uniform-ish direction inside a cone of half angle `spread` (radians) around axis
  const a = axis.clone().normalize();
  const up = Math.abs(a.y) > 0.95 ? v3(1, 0, 0) : v3(0, 1, 0);
  const t1 = v3().crossVectors(a, up).normalize();
  const t2 = v3().crossVectors(a, t1);
  const th = Math.acos(1 - r() * (1 - Math.cos(spread)));
  const ph = r() * TAU;
  return a.multiplyScalar(Math.cos(th)).addScaledVector(t1, Math.sin(th) * Math.cos(ph)).addScaledVector(t2, Math.sin(th) * Math.sin(ph));
}

// ------------------------------------------------------------------------------------------------ Smoke / Steam
export interface SmokeOpts {
  seed?: number;
  origin?: V3;
  /** puffs per second */
  rate?: number;
  /** seconds a puff lives */
  life?: number;
  /** emission window (puffs born outside it never appear); default: endless */
  t0?: number;
  t1?: number;
  size0?: number;
  size1?: number;
  rise?: number;
  /** constant drift (wind), m/s */
  wind?: V3;
  /** the wind's speed grows with the puff's height: how much extra wind per metre risen */
  windShear?: number;
  /** emission radius */
  spread?: number;
  /** sideways wobble amplitude (m) */
  billow?: number;
  color?: THREE.ColorRepresentation;
  shade?: THREE.ColorRepresentation;
  /** ink outline fraction (0 none; 0.05 = thin cartoon line) */
  ink?: number;
  opacity?: number;
  /** a hot colour the puff starts with, cooling to `color` */
  hot?: THREE.ColorRepresentation;
  hotTime?: number;
  style?: 'puff' | 'soft';
  /** max concurrent puffs (default rate * life) */
  max?: number;
  light?: V3;
}

/** Cartoon smoke column (a chimney, a funnel, a fire): lumpy toon puffs that grow, rise, drift and erode away. */
export class Smoke extends BillEmitter {
  private o: Required<Omit<SmokeOpts, 'hot' | 'max' | 'light'>> & { hot?: THREE.Color };
  private b: Batch;
  private n: number;
  private c0: THREE.Color; private c1: THREE.Color; private ch?: THREE.Color;
  private p = v3();
  constructor(opts: SmokeOpts = {}) {
    super();
    const o = {
      seed: 1, origin: v3(), rate: 10, life: 3.2, t0: -Infinity, t1: Infinity, size0: 0.5, size1: 2.2, rise: 1.6, wind: v3(0.6, 0, 0), windShear: 0.12, spread: 0.2, billow: 0.35,
      color: '#f1f1f4', shade: '#8d93a8', ink: 0, opacity: 1, hotTime: 0.6, style: 'puff' as const, ...opts,
    };
    this.o = { ...o, hot: opts.hot ? col(opts.hot) : undefined } as never;
    this.n = Math.ceil(o.rate * o.life) + 2;
    this.b = this.add(new Batch({ style: o.style, max: opts.max ?? this.n, col2: o.shade, inkW: o.ink, ink: '#14101a', light: opts.light, erode: 1 }));
    this.c0 = col(o.color); this.c1 = col(o.shade); this.ch = this.o.hot;
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o, n = this.n, b = this.b;
    b.begin();
    const cyc = (t - o.t0) / o.life;
    for (let i = 0; i < n; i++) {
      // slot i is reborn every `life` seconds, staggered across the cycle
      const ph = i / n + (hash3(i, 0, 0) - 0.5) * (0.6 / n);
      const tt = (t - ph * o.life);
      const c = Math.floor(tt / o.life);
      const age = tt - c * o.life;
      const birth = t - age;
      if (birth < o.t0 || birth > o.t1) continue;
      const u = age / o.life;
      const hs = (k: number) => hash3(i, c, k);
      const a0 = hs(1) * TAU, rr = Math.sqrt(hs(2)) * o.spread;
      const grow = easeOutCubic(clamp01(u * 1.6));
      const sz = o.size0 + (o.size1 - o.size0) * grow;
      const y = o.rise * age * (1 - 0.25 * u);
      this.p.set(
        o.origin.x + Math.cos(a0) * rr + o.wind.x * age + o.windShear * o.wind.x * y * age * 0.5 + Math.sin(age * 1.3 + hs(3) * 6) * o.billow * u,
        o.origin.y + y + o.wind.y * age,
        o.origin.z + Math.sin(a0) * rr + o.wind.z * age + Math.cos(age * 1.1 + hs(4) * 6) * o.billow * u,
      );
      const pop = easeOutBack(clamp01(age / 0.25), 1.4); // the cartoon "pop" at birth
      const w = sz * pop * (0.85 + 0.3 * hs(5));
      let r = this.c0.r, g = this.c0.g, bl = this.c0.b;
      if (this.ch) {
        const k = smoothstep(0, o.hotTime, age);
        r = this.ch.r + (r - this.ch.r) * k; g = this.ch.g + (g - this.ch.g) * k; bl = this.ch.b + (bl - this.ch.b) * k;
      }
      const fadeIn = clamp01(age / 0.12);
      b.push(this.p, w, w, (hs(6) - 0.5) * 0.8, r, g, bl, o.opacity * fadeIn * (o.style === 'soft' ? 1 - smoothstep(0.5, 1, u) : 1 - smoothstep(0.88, 1, u)), hs(7), u);
    }
    b.end(camera);
    void cyc;
  }
}

/** White billowing steam: soft, quick, translucent (use Smoke for the opaque toon version). */
export class Steam extends Smoke {
  constructor(opts: SmokeOpts = {}) {
    super({ rate: 16, life: 2.0, size0: 0.25, size1: 1.4, rise: 1.9, color: '#ffffff', shade: '#dfe8f5', opacity: 0.42, style: 'soft', billow: 0.25, windShear: 0.2, ...opts });
  }
}

// ------------------------------------------------------------------------------------------------ DustMotes / Glints
export interface MotesOpts {
  seed?: number;
  /** a light shaft: start, direction (world), length and radius at the far end; or a plain box with `box` */
  from?: V3;
  dir?: V3;
  length?: number;
  radius?: number;
  box?: V3;
  center?: V3;
  count?: number;
  size?: number;
  color?: THREE.ColorRepresentation;
  /** drift speed (m/s) */
  drift?: number;
  brightness?: number;
}

/** Dust motes floating inside a light shaft (or a box): soft discs that drift, swirl and twinkle as they cross the beam. */
export class DustMotes extends BillEmitter {
  private b: Batch;
  private pts: { u: number; ox: number; oy: number; ph: number; sp: number; sz: number; tw: number }[] = [];
  private ax: V3; private t1: V3; private t2: V3; private o: Required<Omit<MotesOpts, 'box' | 'center'>> & { box?: V3; center?: V3 };
  private c: THREE.Color; private p = v3();
  constructor(opts: MotesOpts = {}) {
    super();
    const o = { seed: 3, from: v3(0, 4, 0), dir: v3(0.3, -1, 0.1), length: 6, radius: 1.6, count: 90, size: 0.05, color: '#fff2c9', drift: 0.12, brightness: 1.0, ...opts } as never as typeof this.o;
    this.o = o;
    const r = rng(o.seed);
    this.ax = o.dir.clone().normalize();
    const up = Math.abs(this.ax.y) > 0.95 ? v3(1, 0, 0) : v3(0, 1, 0);
    this.t1 = v3().crossVectors(this.ax, up).normalize();
    this.t2 = v3().crossVectors(this.ax, this.t1);
    for (let i = 0; i < o.count; i++) {
      this.pts.push({ u: r(), ox: r() * 2 - 1, oy: r() * 2 - 1, ph: r() * TAU, sp: 0.4 + r() * 0.9, sz: 0.4 + r() * 1.0, tw: 0.4 + r() * 2.2 });
    }
    this.c = col(o.color);
    this.b = this.add(new Batch({ style: 'soft', max: o.count, bright: 1.5, additive: true }));
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o, b = this.b;
    b.begin();
    for (const m of this.pts) {
      const ph = m.ph;
      let x = m.ox + Math.sin(t * m.sp * 0.6 + ph) * 0.18, y = m.oy + Math.cos(t * m.sp * 0.5 + ph * 1.7) * 0.18;
      // drift along the shaft, wrapping
      const u = (((m.u + t * o.drift * m.sp / Math.max(o.length, 0.1)) % 1) + 1) % 1;
      const rad = o.radius * (0.25 + 0.75 * u);
      const rr = Math.hypot(x, y);
      if (rr > 1) { x /= rr; y /= rr; }
      if (o.box) {
        const c = o.center ?? v3();
        this.p.set(c.x + m.ox * o.box.x * 0.5 + Math.sin(t * 0.3 * m.sp + ph) * 0.2, c.y + (((m.u + t * o.drift * 0.35 * m.sp) % 1 + 1) % 1 - 0.5) * o.box.y, c.z + m.oy * o.box.z * 0.5 + Math.cos(t * 0.27 * m.sp + ph) * 0.2);
      } else {
        this.p.copy(o.from).addScaledVector(this.ax, u * o.length).addScaledVector(this.t1, x * rad).addScaledVector(this.t2, y * rad);
      }
      const tw = 0.55 + 0.45 * Math.sin(t * m.tw * 2.2 + ph * 3);
      const edge = smoothstep(0, 0.08, u) * (1 - smoothstep(0.85, 1, u));
      const s = o.size * m.sz;
      b.push(this.p, s, s, 0, this.c.r, this.c.g, this.c.b, tw * edge * 0.55 * o.brightness, ph, 0, 1);
    }
    b.end(camera);
  }
}

export interface GlintsOpts {
  seed?: number;
  /** points (object-local) where a shiny thing sparkles */
  points: V3[];
  /** glints per second per point on average */
  rate?: number;
  size?: number;
  /** seconds a glint lasts: refs 0.3-0.5 s */
  dur?: number;
  color?: THREE.ColorRepresentation;
  bright?: number;
  /** only glint inside this window */
  t0?: number;
  t1?: number;
  /** points jitter within this radius */
  jitter?: number;
}

/** Four-point sparkles with a hot core on gold, glass and wet things: pop in (overshoot), spin a little, shrink out. */
export class Glints extends BillEmitter {
  private b: Batch; private o: Required<GlintsOpts>; private c: THREE.Color; private p = v3();
  private slots: { pt: number; period: number; off: number }[] = [];
  constructor(opts: GlintsOpts) {
    super();
    const o = { seed: 5, rate: 0.9, size: 0.3, dur: 0.42, color: '#fff6d0', bright: 2.2, t0: -Infinity, t1: Infinity, jitter: 0.12, ...opts } as Required<GlintsOpts>;
    this.o = o;
    const r = rng(o.seed);
    o.points.forEach((_, i) => {
      const k = Math.max(1, Math.round(o.rate * 2));
      for (let j = 0; j < k; j++) this.slots.push({ pt: i, period: (1 / o.rate) * k * (0.8 + r() * 0.5), off: r() * 10 });
    });
    this.c = col(o.color);
    this.b = this.add(new Batch({ style: 'star', max: this.slots.length, bright: o.bright, additive: true }));
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o, b = this.b;
    b.begin();
    if (t >= o.t0 && t <= o.t1) {
      this.slots.forEach((s, i) => {
        const tt = t + s.off;
        const c = Math.floor(tt / s.period);
        const age = tt - c * s.period;
        if (age > o.dur) return;
        const u = age / o.dur;
        const pt = o.points[s.pt];
        const j = o.jitter;
        this.p.set(pt.x + (hash3(i, c, 1) - 0.5) * 2 * j, pt.y + (hash3(i, c, 2) - 0.5) * 2 * j, pt.z + (hash3(i, c, 3) - 0.5) * 2 * j);
        const sc = (u < 0.3 ? easeOutBack(u / 0.3, 2.2) : 1 - smoothstep(0.3, 1, u) * 0.95) * o.size * (0.6 + 0.8 * hash3(i, c, 4));
        b.push(this.p, sc, sc, (hash3(i, c, 5) - 0.5) * 0.9 + u * 0.6, this.c.r, this.c.g, this.c.b, 1, hash3(i, c, 6), u, u * 0.6);
      });
    }
    b.end(camera);
  }
}

// ------------------------------------------------------------------------------------------------ bursts: Sparks, Splash, DustUp, Ripples
export interface SparksOpts {
  seed?: number;
  /** burst moments (seconds); each fires `count` sparks from origin */
  times: number[];
  origin?: V3;
  /** burst direction and cone half angle (rad) */
  dir?: V3;
  cone?: number;
  count?: number;
  speed?: number;
  gravity?: number;
  life?: number;
  size?: number;
  /** streak length as a multiple of the velocity (seconds of motion) */
  stretch?: number;
  color?: THREE.ColorRepresentation;
  color2?: THREE.ColorRepresentation;
  bright?: number;
  drag?: number;
}

/** A shower of hot sparks: velocity-stretched streaks on ballistic arcs that go from white-yellow to orange to dark. */
export class Sparks extends BillEmitter {
  private b: Batch; private o: Required<SparksOpts>; private items: { ev: number; bal: Ballistic; sz: number; life: number; delay: number }[] = [];
  private c1: THREE.Color; private c2: THREE.Color; private p = v3(); private ax = v3();
  constructor(opts: SparksOpts) {
    super();
    const o = { seed: 11, origin: v3(), dir: v3(0, 1, 0), cone: 0.9, count: 36, speed: 6, gravity: 12, life: 0.75, size: 0.05, stretch: 0.045, color: '#fff3b0', color2: '#ff6a1a', bright: 2.4, drag: 0.8, ...opts } as Required<SparksOpts>;
    this.o = o;
    const r = rng(o.seed);
    o.times.forEach((_, ev) => {
      for (let i = 0; i < o.count; i++) {
        const d = dirCone(r, o.dir, o.cone);
        const sp = o.speed * (0.35 + 0.9 * r());
        this.items.push({ ev, bal: { p0: o.origin.clone(), v0: d.multiplyScalar(sp), g: o.gravity, k: o.drag, ground: -Infinity }, sz: o.size * (0.5 + r()), life: o.life * (0.55 + 0.6 * r()), delay: r() * 0.04 });
      }
    });
    this.c1 = col(o.color); this.c2 = col(o.color2);
    this.b = this.add(new Batch({ style: 'streak', max: this.items.length, bright: o.bright, additive: true }));
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o, b = this.b;
    b.begin();
    for (const it of this.items) {
      const age = t - o.times[it.ev] - it.delay;
      if (age < 0 || age > it.life) continue;
      ballisticAt(it.bal, age, this.p);
      // velocity at this age (finite difference): the streak points along it
      const q = v3(); ballisticAt(it.bal, age + 0.02, q);
      this.ax.copy(q).sub(this.p).multiplyScalar(o.stretch / 0.02);
      const u = age / it.life;
      const k = smoothstep(0.0, 0.6, u);
      const c = this.c1.clone().lerp(this.c2, k);
      b.push(this.p, 1, it.sz * (1 - u * 0.5), 0, c.r * (1 - u * 0.7), c.g * (1 - u * 0.7), c.b * (1 - u * 0.7), 1 - smoothstep(0.7, 1, u), 0, u, 0, 0, this.ax);
    }
    b.end(camera);
  }
}

export interface SplashOpts {
  seed?: number;
  times: number[];
  /** the water surface y and where the splash lands (x, z); origin.y is the surface */
  origin?: V3;
  size?: number;
  /** droplet count per splash */
  drops?: number;
  color?: THREE.ColorRepresentation;
  foam?: THREE.ColorRepresentation;
  height?: number;
}

/** Water splash: a crown of stretched droplets on arcs, a rising toon-foam column that collapses, a ring of ripples. */
export class Splash extends BillEmitter {
  private dr: Batch; private fo: Batch; private rg: Batch; private o: Required<SplashOpts>;
  private drops: { ev: number; bal: Ballistic; sz: number; life: number }[] = []; private puffs: { ev: number; a: number; r: number; h: number; sz: number; delay: number }[] = [];
  private cd: THREE.Color; private cf: THREE.Color; private p = v3(); private ax = v3();
  constructor(opts: SplashOpts) {
    super();
    const o = { seed: 21, origin: v3(), size: 1, drops: 46, color: '#cfeeff', foam: '#ffffff', height: 1, ...opts } as Required<SplashOpts>;
    this.o = o;
    const r = rng(o.seed);
    o.times.forEach((_, ev) => {
      for (let i = 0; i < o.drops; i++) {
        const a = r() * TAU, el = 0.5 + r() * 0.55;
        const sp = (3.2 + r() * 4.2) * o.size * Math.sqrt(o.height);
        const d = v3(Math.cos(a) * Math.cos(el) * 0.55, Math.sin(el), Math.sin(a) * Math.cos(el) * 0.55).normalize();
        this.drops.push({ ev, bal: { p0: o.origin.clone(), v0: d.multiplyScalar(sp), g: 11, k: 0.25, ground: o.origin.y }, sz: (0.06 + r() * 0.09) * o.size, life: 1.2 });
      }
      for (let i = 0; i < 9; i++) this.puffs.push({ ev, a: (i / 9) * TAU + r(), r: (0.2 + r() * 0.35) * o.size, h: (0.6 + r() * 1.1) * o.size * o.height, sz: (0.55 + r() * 0.5) * o.size, delay: r() * 0.05 });
    });
    this.cd = col(o.color); this.cf = col(o.foam);
    this.dr = this.add(new Batch({ style: 'streak', max: this.drops.length, bright: 1.15 }));
    this.fo = this.add(new Batch({ style: 'puff', max: this.puffs.length, col2: '#7fa8cf', ink: '#1b2b44', inkW: 0.04, erode: 1.2, bright: 0.92 }));
    this.rg = this.add(new Batch({ style: 'ring', max: o.times.length * 3, flat: true, bright: 1.1 }));
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o;
    this.dr.begin(); this.fo.begin(); this.rg.begin();
    for (const d of this.drops) {
      const age = t - o.times[d.ev];
      if (age < 0 || age > d.life) continue;
      ballisticAt(d.bal, age, this.p);
      if (this.p.y < o.origin.y) continue; // fell back into the water
      const q = v3(); ballisticAt(d.bal, age + 0.02, q);
      this.ax.copy(q).sub(this.p).multiplyScalar(0.05 / 0.02);
      this.dr.push(this.p, 1, d.sz, 0, this.cd.r, this.cd.g, this.cd.b, 0.95, 0, age / d.life, 0, 0, this.ax);
    }
    for (const f of this.puffs) {
      const age = t - o.times[f.ev] - f.delay;
      const life = 0.85;
      if (age < 0 || age > life) continue;
      const u = age / life;
      const up = easeOutCubic(clamp01(age / 0.28)); // shoots up, then settles
      const y = f.h * (up - 0.55 * smoothstep(0.35, 1, u) * up);
      this.p.set(o.origin.x + Math.cos(f.a) * f.r * (0.4 + u), o.origin.y + y, o.origin.z + Math.sin(f.a) * f.r * (0.4 + u));
      const s = f.sz * (0.5 + 0.7 * easeOutBack(clamp01(age / 0.22), 1.3));
      this.fo.push(this.p, s, s, f.a, this.cf.r, this.cf.g, this.cf.b, 1 - smoothstep(0.7, 1, u), f.a, u);
    }
    o.times.forEach((t0) => {
      for (let k = 0; k < 3; k++) {
        const age = t - t0 - k * 0.14;
        const life = 1.1;
        if (age < 0 || age > life) continue;
        const u = age / life;
        const R = (0.3 + easeOutCubic(u) * 2.6) * o.size;
        this.p.set(o.origin.x, o.origin.y + 0.02, o.origin.z);
        this.rg.push(this.p, R * 2, R * 2, 0, 1, 1, 1, (1 - u) * 0.8, 0, u, 0.07 + 0.05 * (1 - u));
      }
    });
    this.dr.end(camera); this.fo.end(camera); this.rg.end(camera);
  }
}

export interface DustUpOpts {
  seed?: number;
  /** each event: when and where (object-local) a foot lands / something hits the ground */
  events: { t: number; pos: V3; scale?: number }[];
  color?: THREE.ColorRepresentation;
  shade?: THREE.ColorRepresentation;
  ink?: number;
}

/** Cartoon dust-up at footsteps and landings: 4-6 little puffs shoot outward along the ground, grow, then erode away (0.55 s). */
export class DustUp extends BillEmitter {
  private b: Batch; private o: Required<DustUpOpts>; private c: THREE.Color; private p = v3();
  private items: { ev: number; a: number; sp: number; sz: number; h: number }[] = [];
  constructor(opts: DustUpOpts) {
    super();
    const o = { seed: 31, color: '#f4efe6', shade: '#b9ad9c', ink: 0.05, ...opts } as Required<DustUpOpts>;
    this.o = o;
    const r = rng(o.seed);
    o.events.forEach((_, ev) => {
      const n = 6;
      for (let i = 0; i < n; i++) this.items.push({ ev, a: (i / n) * TAU + r() * 0.8, sp: 0.8 + r() * 1.0, sz: 0.22 + r() * 0.2, h: r() });
    });
    this.c = col(o.color);
    this.b = this.add(new Batch({ style: 'puff', max: this.items.length, col2: o.shade, ink: '#14101a', inkW: o.ink, erode: 1.1 }));
  }
  update(t: number, camera?: THREE.Camera) {
    const b = this.b, life = 0.6;
    b.begin();
    for (const it of this.items) {
      const e = this.o.events[it.ev];
      const age = t - e.t;
      if (age < 0 || age > life) continue;
      const u = age / life, s = e.scale ?? 1;
      const d = easeOutCubic(u) * it.sp * s;
      this.p.set(e.pos.x + Math.cos(it.a) * d, e.pos.y + 0.12 * s + it.h * 0.25 * easeOutCubic(u) * s, e.pos.z + Math.sin(it.a) * d);
      const sz = it.sz * s * (0.5 + 1.2 * easeOutBack(clamp01(age / 0.18), 1.2));
      b.push(this.p, sz, sz, it.a, this.c.r, this.c.g, this.c.b, 1, it.a * 3 + it.ev, u);
    }
    b.end(camera);
  }
}

export interface RipplesOpts {
  seed?: number;
  /** water level and where rings begin: either events (a drop landing) or a steady source */
  events?: { t: number; x: number; z: number; scale?: number }[];
  /** steady rain-like ripples: random drops per second inside the rectangle */
  rain?: { rate: number; x: number; z: number; w: number; d: number; t0?: number; t1?: number };
  y?: number;
  color?: THREE.ColorRepresentation;
  rings?: number;
  life?: number;
  /** max radius in metres */
  radius?: number;
}

/** Water ripples: thin expanding rings lying on the surface, 2-3 per drop, fading as they spread. */
export class Ripples extends BillEmitter {
  private b: Batch; private o: Required<Omit<RipplesOpts, 'events' | 'rain'>> & Pick<RipplesOpts, 'events' | 'rain'>; private c: THREE.Color; private p = v3();
  private all: { t: number; x: number; z: number; s: number }[] = [];
  constructor(opts: RipplesOpts) {
    super();
    const o = { seed: 41, y: 0, color: '#ffffff', rings: 3, life: 1.3, radius: 2.4, ...opts } as typeof this.o;
    this.o = o;
    const r = rng(o.seed);
    for (const e of o.events ?? []) this.all.push({ t: e.t, x: e.x, z: e.z, s: e.scale ?? 1 });
    if (o.rain) {
      const rn = o.rain, t0 = rn.t0 ?? 0, t1 = rn.t1 ?? t0 + 30;
      const n = Math.ceil((t1 - t0) * rn.rate);
      for (let i = 0; i < n; i++) this.all.push({ t: t0 + (i + r()) / rn.rate, x: rn.x + (r() - 0.5) * rn.w, z: rn.z + (r() - 0.5) * rn.d, s: 0.25 + r() * 0.35 });
    }
    this.c = col(o.color);
    this.b = this.add(new Batch({ style: 'ring', max: Math.min(this.all.length * o.rings, 600), flat: true, bright: 1.1 }));
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o, b = this.b;
    b.begin();
    for (const e of this.all) {
      if (t < e.t || t > e.t + o.life + o.rings * 0.12) continue;
      for (let k = 0; k < o.rings; k++) {
        const age = t - e.t - k * 0.12;
        if (age < 0 || age > o.life) continue;
        const u = age / o.life;
        const R = (0.08 + easeOutCubic(u) * o.radius) * e.s;
        this.p.set(e.x, o.y + 0.015, e.z);
        b.push(this.p, R * 2, R * 2, 0, this.c.r, this.c.g, this.c.b, (1 - u) * (1 - u) * 0.85 * (1 - k * 0.22), 0, u, 0.06 + 0.07 * (1 - u));
      }
    }
    b.end(camera);
  }
}

/** Foam: soft white patches lying on the water that drift with a velocity and break up (wakes, shorelines, impact scars). */
export interface FoamOpts {
  seed?: number;
  /** a line the foam follows: from -> to over time (e.g. a wake), with `width` and the emission window */
  from: V3;
  to: V3;
  width?: number;
  count?: number;
  size?: number;
  y?: number;
  drift?: V3;
  life?: number;
  t0?: number;
  t1?: number;
  color?: THREE.ColorRepresentation;
}
export class Foam extends BillEmitter {
  private b: Batch; private o: Required<FoamOpts>; private c: THREE.Color; private p = v3();
  private slots: { u: number; side: number; sz: number; rot: number; ph: number }[] = [];
  constructor(opts: FoamOpts) {
    super();
    const o = { seed: 51, width: 2, count: 80, size: 0.7, y: 0.03, drift: v3(0, 0, 0), life: 3.5, t0: -Infinity, t1: Infinity, color: '#ffffff', ...opts } as Required<FoamOpts>;
    this.o = o;
    const r = rng(o.seed);
    for (let i = 0; i < o.count; i++) this.slots.push({ u: r(), side: r() * 2 - 1, sz: 0.5 + r(), rot: r() * TAU, ph: r() });
    this.c = col(o.color);
    this.b = this.add(new Batch({ style: 'soft', max: o.count, flat: true, bright: 1.05 }));
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o, b = this.b;
    b.begin();
    this.slots.forEach((s, i) => {
      const tt = t - s.ph * o.life;
      const c = Math.floor(tt / o.life);
      const age = tt - c * o.life, birth = t - age;
      if (birth < o.t0 || birth > o.t1) return;
      const u = age / o.life;
      this.p.copy(o.from).lerp(o.to, hash3(i, c, 1)).addScaledVector(o.drift, age);
      this.p.x += s.side * o.width * (0.6 + 0.8 * u); this.p.y = o.y;
      const sz = o.size * s.sz * (0.7 + 0.8 * u);
      b.push(this.p, sz * 1.5, sz, s.rot, this.c.r, this.c.g, this.c.b, 0.9 * smoothstep(0, 0.12, u) * (1 - smoothstep(0.45, 1, u)), hash3(i, c, 2), u);
    });
    b.end(camera);
  }
}

// ------------------------------------------------------------------------------------------------ 3D pieces: Shards / Confetti / PaperBurst
export type PieceKind = 'shard' | 'chunk' | 'card' | 'confetti' | 'plank';
function pieceGeometry(kind: PieceKind): THREE.BufferGeometry {
  switch (kind) {
    case 'shard': return new THREE.TetrahedronGeometry(0.5, 0).scale(0.7, 1.3, 0.5);
    case 'chunk': return new THREE.IcosahedronGeometry(0.5, 0).scale(1, 0.75, 0.9);
    case 'card': return new THREE.BoxGeometry(0.7, 1, 0.025);
    case 'confetti': return new THREE.PlaneGeometry(0.5, 0.9);
    case 'plank': return new THREE.BoxGeometry(1.4, 0.18, 0.4);
  }
}

export interface PiecesOpts {
  seed?: number;
  kind?: PieceKind;
  /** burst moments; each launches `count` pieces from origin */
  times: number[];
  origin?: V3;
  /** spawn jitter (box half-extent) */
  originJitter?: V3;
  dir?: V3;
  cone?: number;
  count?: number;
  speed?: number;
  /** gravity m/s^2 and linear drag (1/s): confetti/paper use high drag so they flutter down at g/k m/s */
  gravity?: number;
  drag?: number;
  size?: number;
  /** floor height: pieces land, tumble stops, they settle flat and stay (0 is the usual floor) */
  ground?: number;
  /** seconds over which each burst's pieces are released (0.35 for a paper stack thrown up) */
  spawn?: number;
  colors?: THREE.ColorRepresentation[];
  /** spin rate range, rad/s */
  spin?: number;
  /** side flutter amplitude (m) for light pieces */
  flutter?: number;
  /** pieces vanish this long after they land (Infinity: stay) */
  linger?: number;
  /** emissive-ish brightness for confetti */
  glow?: number;
  /** on layer 0 (ink outlines through Core) or layer 1 (no ink) */
  ink?: boolean;
  /** metallic/roughness for chunks/shards (ice: roughness 0.15) */
  roughness?: number;
  opacity?: number;
  /** make the piece mesh double sided (cards and confetti always are) */
  material?: THREE.Material;
}

/** Tumbling real 3D pieces on closed-form ballistic arcs with drag: ice shards, debris chunks, planks, paper cards, confetti. */
export class Pieces implements FxEmitter {
  readonly object = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;
  private o: Required<Omit<PiecesOpts, 'material'>>;
  private items: { ev: number; delay: number; bal: Ballistic; land: number; q0: THREE.Quaternion; axis: V3; spin: number; qRest: THREE.Quaternion; sc: V3; yRest: number; ph: number; fl: number }[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = v3(); private s = v3(); private qa = new THREE.Quaternion(); private zero = new THREE.Matrix4().makeScale(0, 0, 0);
  constructor(opts: PiecesOpts & { material?: THREE.Material }) {
    const kind = opts.kind ?? 'shard';
    const light = kind === 'card' || kind === 'confetti';
    const o = {
      seed: 61, kind, origin: v3(), originJitter: v3(0.1, 0.05, 0.1), dir: v3(0, 1, 0), cone: 0.8, count: 40, speed: 6, gravity: light ? 9 : 16, drag: light ? 2.2 : 0.15,
      size: 0.2, ground: 0, spawn: 0.05, colors: ['#e8f6ff'], spin: light ? 9 : 7, flutter: light ? 0.25 : 0, linger: Infinity, glow: 0, ink: !(kind === 'confetti'), roughness: 0.6, opacity: 1, ...opts,
    } as Required<Omit<PiecesOpts, 'material'>>;
    this.o = o;
    const r = rng(o.seed);
    const total = o.times.length * o.count;
    const geo = pieceGeometry(kind);
    const mat = opts.material ?? (kind === 'confetti'
      ? new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: o.opacity < 1, opacity: o.opacity, toneMapped: false })
      : new THREE.MeshStandardMaterial({ roughness: o.roughness, metalness: 0, flatShading: true, side: kind === 'card' ? THREE.DoubleSide : THREE.FrontSide, transparent: o.opacity < 1, opacity: o.opacity }));
    this.mesh = new THREE.InstancedMesh(geo, mat, total);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.layers.set(o.ink ? 0 : 1);
    const cs = o.colors.map(col);
    o.times.forEach((_, ev) => {
      for (let i = 0; i < o.count; i++) {
        const d = dirCone(r, o.dir, o.cone);
        const sp = o.speed * (0.4 + 0.8 * r());
        const p0 = o.origin.clone().add(v3((r() * 2 - 1) * o.originJitter.x, (r() * 2 - 1) * o.originJitter.y, (r() * 2 - 1) * o.originJitter.z));
        const bal: Ballistic = { p0, v0: d.multiplyScalar(sp), g: o.gravity, k: o.drag, ground: o.ground + o.size * 0.5 * (kind === 'confetti' || kind === 'card' ? 0.05 : 0.6) };
        const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * TAU, r() * TAU, r() * TAU));
        const axis = v3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
        const flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(light ? -Math.PI / 2 : 0, r() * TAU, 0, 'YXZ'));
        const rest = kind === 'card' || kind === 'confetti' ? flatQ : new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.7, r() * TAU, (r() - 0.5) * 0.7, 'YXZ'));
        const sz = o.size * (0.65 + 0.7 * r());
        const k = kind === 'card' ? v3(sz, sz * 1.4, sz) : kind === 'plank' ? v3(sz * 2, sz, sz) : v3(sz, sz, sz);
        this.items.push({ ev, delay: r() * o.spawn, bal, land: landingAge(bal), q0, axis, spin: o.spin * (0.3 + r()) * (r() < 0.5 ? -1 : 1), qRest: rest, sc: k, yRest: bal.ground, ph: r() * TAU, fl: o.flutter * (0.5 + r()) });
        this.mesh.setColorAt(ev * o.count + i, cs[Math.floor(r() * cs.length) % cs.length]);
      }
    });
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.object.add(this.mesh);
  }
  update(t: number) {
    const o = this.o;
    let any = false;
    this.items.forEach((it, idx) => {
      const age = t - o.times[it.ev] - it.delay;
      if (age < 0 || age - Math.min(it.land, 20) > o.linger) { this.mesh.setMatrixAt(idx, this.zero); return; }
      any = true;
      const s = Math.min(age, it.land);
      ballisticAt(it.bal, s, this.p);
      if (it.fl > 0 && s < it.land) {
        const damp = 1 - Math.exp(-s * 4);
        this.p.x += Math.sin(age * 5.3 + it.ph) * it.fl * damp;
        this.p.z += Math.cos(age * 4.1 + it.ph * 1.3) * it.fl * damp;
      }
      if (this.p.y < it.yRest) this.p.y = it.yRest;
      // tumble: axis-angle spin decaying with drag; the last 0.2 s before landing slerp to the resting pose
      const ang = it.spin * (1 - Math.exp(-s * 1.2)) / 1.2;
      this.qa.setFromAxisAngle(it.axis, ang);
      this.q.copy(this.qa).multiply(it.q0);
      if (it.land < Infinity) this.q.slerp(it.qRest, smoothstep(it.land - 0.25, it.land, age));
      const pop = easeOutBack(clamp01(age / 0.1), 1.5);
      const vis = o.linger === Infinity ? 1 : 1 - smoothstep(0, 0.4, age - it.land - o.linger + 0.4);
      this.s.copy(it.sc).multiplyScalar(Math.max(pop * vis, 1e-4));
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(idx, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** Ice shards (calving iceberg, a hull gouging ice). */
export const Shards = (o: Omit<PiecesOpts, 'kind'>) => new Pieces({ colors: ['#eaf8ff', '#bfe7f7', '#9ad4ee'], roughness: 0.2, ...o, kind: 'shard' });
/** Debris chunks (rock, wood splinters when `kind: 'plank'`). */
export const Debris2 = (o: Omit<PiecesOpts, 'kind'> & { planks?: boolean }) => new Pieces({ colors: ['#6b5444', '#8a6d52', '#4e4036'], ...o, kind: o.planks ? 'plank' : 'chunk' });
/** Confetti: flat bright flakes that flutter down (no ink, HDR-bright). */
export const Confetti = (o: Omit<PiecesOpts, 'kind'>) => new Pieces({ colors: ['#ff3b5c', '#ffd23f', '#3fd0ff', '#7dff6b', '#ff7ad9', '#ffffff'], size: 0.14, count: 90, speed: 7, cone: 0.7, ...o, kind: 'confetti' });
/** A burst of paper cards (the tickets reference: a stack flung up, 1.6 s of tumbling flight, lying on the floor). */
export const PaperBurst = (o: Omit<PiecesOpts, 'kind'>) => new Pieces({ colors: ['#2e2547', '#3a2f63', '#f1e8d0', '#e0c24e'], size: 0.3, count: 64, speed: 6.5, spawn: 0.35, cone: 0.55, ...o, kind: 'card' });

// ------------------------------------------------------------------------------------------------ Bubbles
export interface BubblesOpts {
  seed?: number;
  from?: V3;
  /** emitter box half extent */
  area?: V3;
  rate?: number;
  rise?: number;
  size?: number;
  life?: number;
  /** where the surface is: bubbles pop there (y); Infinity = they just fade */
  surface?: number;
  t0?: number;
  t1?: number;
  color?: THREE.ColorRepresentation;
  ink?: number;
}
/** Rising bubbles that wobble and wobble-grow, then pop (a quick ring burst) at the surface or at the end of their life. */
export class Bubbles extends BillEmitter {
  private b: Batch; private ring: Batch; private o: Required<BubblesOpts>; private c: THREE.Color; private p = v3(); private n: number;
  constructor(opts: BubblesOpts = {}) {
    super();
    const o = { seed: 71, from: v3(), area: v3(1, 0, 1), rate: 6, rise: 1.1, size: 0.18, life: 3.0, surface: Infinity, t0: -Infinity, t1: Infinity, color: '#dff6ff', ink: 0.05, ...opts } as Required<BubblesOpts>;
    this.o = o;
    this.n = Math.ceil(o.rate * o.life) + 2;
    this.c = col(o.color);
    this.b = this.add(new Batch({ style: 'bubble', max: this.n, ink: '#1d3c55', inkW: o.ink }));
    this.ring = this.add(new Batch({ style: 'ring', max: this.n, bright: 1.1 }));
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o, n = this.n;
    this.b.begin(); this.ring.begin();
    for (let i = 0; i < n; i++) {
      const ph = i / n + (hash3(i, 0, 0) - 0.5) * (0.5 / n);
      const tt = t - ph * o.life;
      const c = Math.floor(tt / o.life);
      const age = tt - c * o.life;
      if (t - age < o.t0 || t - age > o.t1) continue;
      const hs = (k: number) => hash3(i, c, k);
      const sz = o.size * (0.5 + hs(1));
      const sp = o.rise * (0.7 + 0.6 * hs(2));
      let y = sp * age * (1 + 0.15 * age);
      const x = o.from.x + (hs(3) * 2 - 1) * o.area.x + Math.sin(age * (2 + hs(4) * 2) + hs(5) * 6) * 0.18;
      const z = o.from.z + (hs(6) * 2 - 1) * o.area.z + Math.cos(age * (2 + hs(7) * 2) + hs(8) * 6) * 0.18;
      let popAge = Infinity;
      const ytop = o.surface - o.from.y;
      if (y >= ytop) { popAge = (age - (Math.sqrt(1 + 4 * 0.15 * ytop / sp) - 1) / (2 * 0.15)); y = ytop; }
      else if (age > o.life - 0.12) popAge = age - (o.life - 0.12);
      this.p.set(x, o.from.y + y, z);
      const wob = 1 + 0.08 * Math.sin(age * 9 + hs(9) * 6);
      if (popAge < 0 || popAge === Infinity) {
        const grow = 0.6 + 0.4 * smoothstep(0, 0.4, age);
        this.b.push(this.p, sz * grow * wob, sz * grow / wob, 0, this.c.r, this.c.g, this.c.b, 1, hs(10), age / o.life);
      } else if (popAge < 0.18) {
        const u = popAge / 0.18;
        const R = sz * (1 + 1.4 * easeOutCubic(u));
        this.ring.push(this.p, R, R, 0, this.c.r, this.c.g, this.c.b, (1 - u) * 0.9, 0, u, 0.12 * (1 - u) + 0.03);
      }
    }
    this.b.end(camera); this.ring.end(camera);
  }
}

// ------------------------------------------------------------------------------------------------ Impact stars, speed lines, trails
export interface ImpactOpts {
  seed?: number;
  /** each hit: time and place (object-local) and a scale */
  hits: { t: number; pos: V3; scale?: number }[];
  fill?: THREE.ColorRepresentation;
  inner?: THREE.ColorRepresentation;
  spikes?: number;
  /** impact lines (black wedges radiating, as the "fire" button hit in japan) */
  lines?: boolean;
  ring?: boolean;
  /** seconds: pop (overshoot) + hold + shrink-out. refs: 0.15-0.3 s */
  dur?: number;
  inkW?: number;
}

/** Comic impact: a spiky star that pops in with overshoot, radiating black impact lines, a shock ring. Flat 2D look, always facing the camera. */
export class Impact extends BillEmitter {
  private star: Batch; private lin: Batch; private rg: Batch; private o: Required<ImpactOpts>; private cf: THREE.Color; private ci: THREE.Color; private p = v3();
  constructor(opts: ImpactOpts) {
    super();
    const o = { seed: 81, fill: '#ffd60a', inner: '#fff7c2', spikes: 11, lines: true, ring: true, dur: 0.34, inkW: 0.07, ...opts } as Required<ImpactOpts>;
    this.o = o;
    this.cf = col(o.fill); this.ci = col(o.inner);
    const n = o.hits.length;
    this.star = this.add(new Batch({ style: 'burst', max: n, col2: o.inner, ink: '#14101a', inkW: o.inkW, bright: 1.08 }));
    this.lin = this.add(new Batch({ style: 'spikes', max: n * 2, bright: 1, ink: '#14101a' }));
    this.lin.mat.uniforms.uStyle.value = STYLE_ID.spikes;
    this.rg = this.add(new Batch({ style: 'ring', max: n, bright: 1.2 }));
    // the spikes style is black: tint comes from aCol (we pass near-black)
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o;
    this.star.begin(); this.lin.begin(); this.rg.begin();
    o.hits.forEach((h, i) => {
      const age = t - h.t;
      if (age < 0 || age > o.dur * 1.4) return;
      const sc = h.scale ?? 1;
      const u = age / o.dur;
      // pop: 0 -> 1.25 in 25% of the time, settle to 1, then shrink out in the last 30%
      const pop = u < 0.25 ? easeOutBack(u / 0.25, 2.4) : 1;
      const out = 1 - smoothstep(0.7, 1.0, u);
      const k = Math.max(pop * out, 0);
      // stutter the star's rotation at 12 fps like a hand-drawn smear
      const stutter = Math.floor(age * 12) * 0.35;
      this.p.copy(h.pos);
      const S = 1.5 * sc * k;
      if (S > 0.001) {
        this.star.push(this.p, S, S, stutter * 0.2, this.cf.r, this.cf.g, this.cf.b, 1, o.seed + i * 0.137, u, o.spikes, 0.3);
        if (o.lines) {
          const L = 3.1 * sc * easeOutCubic(clamp01(u * 1.6)) * (1 - smoothstep(0.55, 1, u));
          this.lin.push(this.p, L, L, 0, 0.05, 0.04, 0.07, 1, o.seed + i * 0.31 + Math.floor(age * 15) * 0.07, u, 14 + (i % 3) * 2, 0);
        }
        if (o.ring) {
          const R = 3.6 * sc * easeOutCubic(clamp01(u * 1.2));
          this.rg.push(this.p, R, R, 0, 1, 1, 1, (1 - u) * 0.75, 0, u, 0.05);
        }
      }
    });
    this.star.end(camera); this.lin.end(camera); this.rg.end(camera);
  }
}

export interface TrailOpts {
  /** a pure function of t returning the object's position (object-local) */
  path: (t: number) => V3;
  /** seconds of trail behind the moving point */
  length?: number;
  segments?: number;
  width?: number;
  color?: THREE.ColorRepresentation;
  color2?: THREE.ColorRepresentation;
  bright?: number;
  additive?: boolean;
  /** trail exists in this window */
  t0?: number;
  t1?: number;
}
/** A camera-facing ribbon that follows path(t) back in time: motion trails of fast things (a swing, a thrown prop, a ship wake line). */
export class Trail implements FxEmitter {
  readonly object = new THREE.Group();
  private mesh: THREE.Mesh; private o: Required<TrailOpts>;
  private pos: Float32Array; private nxt: Float32Array; private att: Float32Array; private g: THREE.BufferGeometry;
  constructor(opts: TrailOpts) {
    const o = { length: 0.35, segments: 24, width: 0.18, color: '#ffffff', color2: '#7fc8ff', bright: 1.2, additive: false, t0: -Infinity, t1: Infinity, ...opts } as Required<TrailOpts>;
    this.o = o;
    const n = o.segments + 1;
    this.pos = new Float32Array(n * 2 * 3); this.nxt = new Float32Array(n * 2 * 3); this.att = new Float32Array(n * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i < o.segments; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.g = new THREE.BufferGeometry();
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute('aNext', new THREE.BufferAttribute(this.nxt, 3).setUsage(THREE.DynamicDrawUsage));
    const att = this.att;
    for (let i = 0; i < n; i++) for (let s = 0; s < 2; s++) { att[(i * 2 + s) * 2] = i / o.segments; att[(i * 2 + s) * 2 + 1] = s ? 1 : -1; }
    this.g.setAttribute('aAtt', new THREE.BufferAttribute(att, 2));
    this.g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uW: { value: o.width }, uC1: { value: col(o.color) }, uC2: { value: col(o.color2) }, uB: { value: o.bright } },
      vertexShader: /* glsl */ `
        attribute vec3 aNext; attribute vec2 aAtt; uniform float uW; varying vec2 vA;
        void main() {
          vec4 c0 = viewMatrix * modelMatrix * vec4(position, 1.0);
          vec4 c1 = viewMatrix * modelMatrix * vec4(aNext, 1.0);
          vec2 d = c1.xy - c0.xy; float l = length(d);
          vec2 s = l > 1e-5 ? vec2(-d.y, d.x) / l : vec2(0.0, 1.0);
          float taper = 1.0 - aAtt.x;
          c0.xy += s * aAtt.y * uW * 0.5 * taper;
          vA = aAtt; gl_Position = projectionMatrix * c0;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uC1; uniform vec3 uC2; uniform float uB; varying vec2 vA;
        void main() {
          float fall = 1.0 - vA.x;
          float edge = 1.0 - smoothstep(0.55, 1.0, abs(vA.y));
          vec3 c = mix(uC1, uC2, vA.x);
          gl_FragColor = vec4(c * uB, fall * fall * edge);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(this.g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
    this.mesh.renderOrder = 11;
    this.object.add(this.mesh);
  }
  update(t: number) {
    const o = this.o, n = o.segments + 1;
    this.mesh.visible = t >= o.t0 && t <= o.t1 + o.length;
    if (!this.mesh.visible) return;
    const pts: V3[] = [];
    for (let i = 0; i < n; i++) pts.push(o.path(Math.min(t, o.t1) - (i / o.segments) * o.length));
    for (let i = 0; i < n; i++) {
      const a = pts[i], nb = i < n - 1 ? pts[i + 1] : pts[i - 1];
      const flip = i < n - 1 ? 1 : -1;
      for (let s = 0; s < 2; s++) {
        const k = (i * 2 + s) * 3;
        this.pos[k] = a.x; this.pos[k + 1] = a.y; this.pos[k + 2] = a.z;
        // direction of the strip is always from head toward tail: for the last point the neighbour is behind it, so mirror
        this.nxt[k] = flip === 1 ? nb.x : a.x + (a.x - nb.x); this.nxt[k + 1] = flip === 1 ? nb.y : a.y + (a.y - nb.y); this.nxt[k + 2] = flip === 1 ? nb.z : a.z + (a.z - nb.z);
      }
    }
    (this.g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.g.attributes.aNext as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose() {
    this.g.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ------------------------------------------------------------------------------------------------ comic words and floating text (BONK! / CLANG! / Zzz)
export interface TextItem {
  text: string;
  t: number;
  pos: V3;
  /** world height of the letters */
  size?: number;
  /** seconds on screen (pop 0.12 + hold + 0.12 out) */
  dur?: number;
  /** tilt, radians */
  tilt?: number;
  color?: string;
  stroke?: string;
  /** drifts up this many m/s while alive (Zzz) */
  rise?: number;
  /** wobble amplitude (rad) */
  wobble?: number;
  /** pop style: 'squash' (BONK), 'float' (Zzz: fade in and out softly) */
  style?: 'squash' | 'float';
}

const textVert = /* glsl */ `
uniform vec3 uPos; uniform vec2 uSize; uniform float uRot; varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 c = viewMatrix * modelMatrix * vec4(uPos, 1.0);
  float cr = cos(uRot), sr = sin(uRot);
  vec2 r = position.xy * uSize;
  c.xy += vec2(r.x * cr - r.y * sr, r.x * sr + r.y * cr);
  gl_Position = projectionMatrix * c;
}`;
const textFrag = /* glsl */ `uniform sampler2D uTex; uniform float uA; varying vec2 vUv; void main(){ vec4 c = texture2D(uTex, vUv); gl_FragColor = vec4(c.rgb, c.a * uA); if (gl_FragColor.a < 0.004) discard; }`;

/** Comic impact words and floating letters: canvas-drawn, thick-outlined, squash-pop animation (always faces the camera).
 *  Needs a DOM canvas (Remotion's Chromium: yes) and the 'CapSans' font loaded (loadFonts() runs before film.create). */
export class TextPops implements FxEmitter {
  readonly object = new THREE.Group();
  private meshes: { m: THREE.Mesh; it: Required<TextItem>; aspect: number }[] = [];
  constructor(items: TextItem[], font = '900 120px CapSans, Impact, sans-serif') {
    for (const raw of items) {
      const it = { size: 1.0, dur: 0.9, tilt: -0.12, color: '#ffd60a', stroke: '#111', rise: 0, wobble: 0.04, style: 'squash', ...raw } as Required<TextItem>;
      const cv = document.createElement('canvas');
      const ctx = cv.getContext('2d')!;
      ctx.font = font;
      const tw = Math.ceil(ctx.measureText(it.text).width) + 80;
      cv.width = Math.min(2048, tw); cv.height = 220;
      const c2 = cv.getContext('2d')!;
      c2.font = font; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.lineJoin = 'round';
      const cx = cv.width / 2, cy = cv.height / 2;
      c2.lineWidth = 34; c2.strokeStyle = it.stroke; c2.strokeText(it.text, cx, cy);
      c2.lineWidth = 14; c2.strokeStyle = '#ffffff'; c2.strokeText(it.text, cx, cy - 2); // a white inner keyline: the cartoon sticker look
      c2.lineWidth = 12; c2.strokeStyle = it.stroke; c2.strokeText(it.text, cx, cy);
      const grad = c2.createLinearGradient(0, cy - 60, 0, cy + 60);
      grad.addColorStop(0, '#fff7b0'); grad.addColorStop(0.35, it.color); grad.addColorStop(1, it.color);
      c2.fillStyle = grad; c2.fillText(it.text, cx, cy);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const mat = new THREE.ShaderMaterial({
        uniforms: { uPos: { value: it.pos.clone() }, uSize: { value: new THREE.Vector2(1, 1) }, uRot: { value: 0 }, uTex: { value: tex }, uA: { value: 0 } },
        vertexShader: textVert, fragmentShader: textFrag, transparent: true, depthWrite: false, depthTest: false,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.frustumCulled = false; m.layers.set(1); m.renderOrder = 20; m.visible = false;
      this.object.add(m);
      this.meshes.push({ m, it, aspect: cv.width / cv.height });
    }
  }
  update(t: number) {
    for (const { m, it, aspect } of this.meshes) {
      const age = t - it.t;
      if (age < 0 || age > it.dur) { m.visible = false; continue; }
      m.visible = true;
      const u = age / it.dur;
      const u_in = clamp01(age / 0.14), u_out = 1 - smoothstep(1 - 0.14 / it.dur, 1, u);
      let sx: number, sy: number, A = 1;
      if (it.style === 'squash') {
        // slams in tall-thin, squashes wide, settles with a damped wobble; leaves by shrinking
        const e = easeOutBack(u_in, 2.6);
        const damp = Math.exp(-age * 9) * Math.sin(age * 38);
        sx = e * (1 + 0.28 * damp); sy = e * (1 - 0.28 * damp);
        sx *= u_out; sy *= u_out;
      } else {
        const e = smoothstep(0, 0.25, u) * (1 - smoothstep(0.65, 1, u));
        sx = sy = 0.6 + 0.4 * e; A = e;
      }
      const u2 = m.material as THREE.ShaderMaterial;
      const h = it.size;
      u2.uniforms.uSize.value.set(h * aspect * sx, h * sy);
      u2.uniforms.uPos.value.set(it.pos.x, it.pos.y + it.rise * age, it.pos.z);
      u2.uniforms.uRot.value = it.tilt + Math.sin(age * 22) * it.wobble * Math.exp(-age * 5) + (it.style === 'float' ? Math.sin(age * 3) * 0.12 : 0);
      u2.uniforms.uA.value = A;
    }
  }
  dispose() {
    for (const { m } of this.meshes) {
      (m.material as THREE.ShaderMaterial).uniforms.uTex.value.dispose();
      (m.material as THREE.Material).dispose();
      m.geometry.dispose();
    }
  }
}

/** "Z z Z": sleeping letters rising and drifting, loops. A convenience over TextPops (the jar reference's night shot). */
export function zzz(at: V3, t0: number, count = 3, size = 0.55, period = 0.7, dur = 2.1): TextPops {
  const items: TextItem[] = [];
  for (let i = 0; i < count; i++) items.push({ text: 'Z', t: t0 + i * period, pos: at.clone().add(v3(i * 0.22, 0.1 * i, 0)), size: size * (0.7 + 0.3 * i), dur, rise: 0.5, tilt: -0.2 + i * 0.08, color: '#e9f2ff', stroke: '#26325e', wobble: 0, style: 'float' });
  return new TextPops(items);
}

// ------------------------------------------------------------------------------------------------ convenience
/** Update a list of emitters in one call. */
export function updateAll(list: FxEmitter[], t: number, camera?: THREE.Camera) {
  for (const e of list) e.update(t, camera);
}
export function disposeAll(list: FxEmitter[]) {
  for (const e of list) e.dispose();
}
