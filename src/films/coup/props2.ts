// props2: the round-7 set pieces of "USSR 1991" (Timeline B and the finale), built to the director's API:
//   buildRingingPhone, buildParliament, buildFlagShutters, buildDividingWall, buildRocket, buildSiren.
// Every builder returns { group, update(t), dispose() }; update(t) is a PURE function of t (film seconds): no accumulated state, so any
// frame renders the same in any order (particles are closed-form functions of t, never integrated). Units are metres, y up, +z towards
// the viewer (the film's camera mostly looks along -z), exactly like props.ts. Built out of propkit's Parts (merged, vertex-coloured,
// baked AO), roomkit's texture painters, and a few single-draw-call helpers (instanced slats, camera-facing billboards).
// Ink-pass notes (core.ts collect()): every mesh that should get ink lines is on layer 0 and must exist when the director calls
// core.collect(scene); glows, smoke, flames and light beams are on layer 1 (colour pass only, never inked). Nothing here uses an
// alpha cut-out, so the default normal material is right for all of it; the one double-sided cloth (the parliament's flag) carries its
// own userData.normalMaterial.
import * as THREE from 'three';
import { easeInOutCubic, easeOutCubic, rng, remap, smoothstep, clamp01, lerp, noise1 } from '../../engine/util';
import { Parts, RB, BOX, CYL, SPH, lathe, extrude, star, tube, propCanvas, roundRectShape } from './propkit';
import { buildTank, buildPadlock, buildPhone } from './props';
import { TABLE } from './world';

const PI = Math.PI;
const TAU = Math.PI * 2;

export interface Prop {
  group: THREE.Group;
  update(t: number): void;
  dispose(): void;
}
export interface SirenProp extends Prop {
  /** the rotating red beam (a child of `group`, as is its target: add only `group` to the scene) */
  light: THREE.SpotLight;
  /** a dim un-shadowed red fill (also a child of `group`) so the room never goes fully black between sweeps */
  fill: THREE.PointLight;
  /** 0..1 how "on" the siren is at the last update(t) (for the director's looks: grade / alert lamp) */
  level(): number;
}

// ---------------------------------------------------------------- suggested world positions on the map table (TABLE.top from world.ts)
const TOP = TABLE.top;
export const P2_ANCHORS = {
  /** Moscow on the table map is mapPos(37.6, 55.7) (film.ts MOSCOW); the parliament sits on it. Footprint ~0.55 m with its tank ring. */
  parliament: { pos: [-0.82, TOP + 0.012, -1.63] as [number, number, number], scale: 1, rotY: 0 },
  /** the flag board hangs on the left wall: centre (-4.16, 2.0, -2.0), turned to face +x (world.ts). w x h = 1.62 x 1.02 covers its frame. */
  shutters: { pos: [-4.12, 2.0, -2.0] as [number, number, number], rotY: PI / 2, w: 1.62, h: 1.02 },
  /** a wall along x across the middle of the map (facing the viewer at +z), 2.6 m long, 0.36 m high: splits the map north / south */
  wall: { pos: [0, TOP + 0.012, -1.5] as [number, number, number], length: 2.6, height: 0.36, rotY: 0 },
  /** the pad stands on the east of the table, clear of the radar (2.45, -3.3) and the phone (-1.9, -1.42) */
  rocket: { base: [1.35, TOP + 0.012, -1.25] as [number, number, number] },
  /** same spot as SPOT.phone (world.ts): the phone prop REPLACES the world's phone while it rings (hide world.handset's parent) */
  phone: { pos: [-1.9, TOP, -1.42] as [number, number, number] },
  /** the beacon hangs from the ceiling just in front of the pendant (0.2, 3.0, -1.5; ceiling is y 3.5); beam aims 54 degrees below horizontal */
  siren: { pos: [1.1, 3.3, -0.6] as [number, number, number], tilt: 0.95 },
};

// ---------------------------------------------------------------- plumbing
/** builders accept (opts) or (THREE, opts): the director's contract says "takes THREE". */
function pick<T>(a: unknown, b: unknown): T {
  return ((b !== undefined ? b : a) as T) ?? ({} as T);
}
class Own {
  geos: THREE.BufferGeometry[] = [];
  mats: THREE.Material[] = [];
  texs: THREE.Texture[] = [];
  g<T extends THREE.BufferGeometry>(x: T) {
    this.geos.push(x);
    return x;
  }
  m<T extends THREE.Material>(x: T) {
    this.mats.push(x);
    return x;
  }
  t<T extends THREE.Texture>(x: T) {
    this.texs.push(x);
    return x;
  }
  dispose(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh || (o as THREE.Points).isPoints) m.geometry?.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.texs) t.dispose();
  }
}
const shadowOn = (g: THREE.Object3D, cast = true, recv = true) =>
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.layers.isEnabled(0) && !o.layers.isEnabled(1)) {
      o.castShadow = cast;
      o.receiveShadow = recv;
    }
  });
const fx = <T extends THREE.Object3D>(o: T, order = 6): T => {
  o.layers.set(1); // colour pass only: not inked
  o.renderOrder = order;
  return o;
};
const canvasTex = (w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) => {
  const t = propCanvas(w, h, draw, srgb);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
/** a BoxGeometry whose UVs run in tile units (pu x pv metres... here millimetres, like the Parts bags) */
function texBox(w: number, h: number, d: number, pu: number, pv = pu) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / pu, (uv.getY(k) * dims[f][1]) / pv);
    }
  return g;
}
/** a soft gradient helper for canvases */
function radial(c: CanvasRenderingContext2D, x: number, y: number, r: number, stops: [number, string][]) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  for (const [p, col] of stops) g.addColorStop(p, col);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---------------------------------------------------------------- camera-facing billboards in one draw call
// Four cells in one atlas: 0 smoke puff (lit from the upper left), 1 flash star, 2 soft glow, 3 spark streak. Each particle is set by
// set(i, ...) every update from a closed-form function of t; unused ones are hidden (size 0).
let atlasTex: THREE.CanvasTexture | null = null;
function atlas() {
  if (atlasTex) return atlasTex;
  const S = 128;
  const t = propCanvas(S * 4, S, (c) => {
    const R = rng(11);
    // 0: a lumpy puff, white lit top-left, cool shaded bottom-right, soft edge
    for (let k = 0; k < 14; k++) {
      const a = R() * TAU;
      const d = 14 + R() * 20;
      const x = S / 2 + Math.cos(a) * d;
      const y = S / 2 + Math.sin(a) * d;
      const r = 20 + R() * 14;
      radial(c, x, y, r, [[0, 'rgba(255,255,255,0.55)'], [0.55, 'rgba(235,238,250,0.32)'], [1, 'rgba(210,215,240,0)']]);
    }
    radial(c, S / 2 - 6, S / 2 - 6, 42, [[0, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]);
    radial(c, S / 2 + 18, S / 2 + 20, 40, [[0, 'rgba(150,160,200,0.28)'], [1, 'rgba(150,160,200,0)']]);
    // 1: flash star, white core, 6 spikes
    c.save();
    c.translate(S * 1.5, S / 2);
    radial(c, 0, 0, 60, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,240,190,0.85)'], [1, 'rgba(255,170,60,0)']]);
    for (let k = 0; k < 6; k++) {
      c.save();
      c.rotate((k * PI) / 3 + 0.2);
      const g = c.createLinearGradient(0, 0, 62, 0);
      g.addColorStop(0, 'rgba(255,255,230,0.95)');
      g.addColorStop(1, 'rgba(255,170,60,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, -4);
      c.lineTo(62, 0);
      c.lineTo(0, 4);
      c.fill();
      c.restore();
    }
    c.restore();
    // 2: soft glow
    radial(c, S * 2.5, S / 2, 62, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]);
    // 3: streak (horizontal, bright in the middle)
    const g3 = c.createLinearGradient(S * 3, 0, S * 4, 0);
    g3.addColorStop(0, 'rgba(255,255,255,0)');
    g3.addColorStop(0.5, 'rgba(255,255,255,1)');
    g3.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g3;
    c.beginPath();
    c.ellipse(S * 3.5, S / 2, 62, 9, 0, 0, TAU);
    c.fill();
  }, false);
  t.colorSpace = THREE.NoColorSpace;
  atlasTex = t;
  return t;
}
class Billboards {
  mesh: THREE.Mesh;
  private pos: Float32Array;
  private size: Float32Array;
  private rot: Float32Array;
  private col: Float32Array;
  private cell: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  constructor(readonly n: number, additive: boolean, order = 7) {
    const g = new THREE.BufferGeometry();
    const corners = new Float32Array(n * 4 * 2);
    const idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) {
      corners.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    this.pos = new Float32Array(n * 4 * 3);
    this.size = new Float32Array(n * 4);
    this.rot = new Float32Array(n * 4);
    this.col = new Float32Array(n * 4 * 4);
    this.cell = new Float32Array(n * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCell', new THREE.BufferAttribute(this.cell, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uMap: { value: atlas() } },
      vertexShader: /* glsl */ `attribute vec2 aCorner; attribute float aSize; attribute float aRot; attribute vec4 aCol; attribute float aCell;
        varying vec2 vUv; varying vec4 vCol;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float c = cos(aRot), s = sin(aRot);
          mv.xy += vec2(aCorner.x * c - aCorner.y * s, aCorner.x * s + aCorner.y * c) * aSize * 0.5;
          gl_Position = projectionMatrix * mv;
          vUv = vec2((aCorner.x * 0.5 + 0.5 + aCell) * 0.25, aCorner.y * 0.5 + 0.5);
          vCol = aCol;
        }`,
      fragmentShader: /* glsl */ `uniform sampler2D uMap; varying vec2 vUv; varying vec4 vCol;
        void main(){ vec4 t = texture2D(uMap, vUv); gl_FragColor = vec4(vCol.rgb * t.rgb, vCol.a * t.a); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    fx(this.mesh, order);
    this.clear();
  }
  clear() {
    this.size.fill(0);
    this.col.fill(0);
    this.used = 0;
  }
  private used = 0;
  /** add one particle, size = its diameter in metres (cell 0 puff, 1 flash, 2 glow, 3 streak); silently drops past n */
  add(x: number, y: number, z: number, size: number, rot: number, r: number, g: number, b: number, a: number, cell = 0) {
    if (this.used >= this.n || a <= 0.002 || size <= 0) return;
    const i = this.used++;
    for (let k = 0; k < 4; k++) {
      const v = i * 4 + k;
      this.pos[v * 3] = x;
      this.pos[v * 3 + 1] = y;
      this.pos[v * 3 + 2] = z;
      this.size[v] = size;
      this.rot[v] = rot;
      this.col[v * 4] = r;
      this.col[v * 4 + 1] = g;
      this.col[v * 4 + 2] = b;
      this.col[v * 4 + 3] = a;
      this.cell[v] = cell;
    }
  }
  /** call after the adds of one update */
  flush() {
    for (let i = this.used; i < this.n; i++) for (let k = 0; k < 4; k++) this.size[i * 4 + k] = 0;
    this.mesh.visible = this.used > 0;
    for (const k of ['position', 'aSize', 'aRot', 'aCol', 'aCell']) (this.geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
/** begin a fresh frame of particles */
const begin = (...bb: Billboards[]) => bb.forEach((b) => b.clear());
const end = (...bb: Billboards[]) => bb.forEach((b) => b.flush());
const mixc = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ================================================================= the ringing red phone
/** The ring cadence inside [tRing0, tRing1): a burst of RING_ON seconds, then a gap, repeating every RING_PERIOD (the sfx agent can
 *  match it). A burst has a 5 ms-ish snap on and a short ring-down. */
export const RING_PERIOD = 1.5;
export const RING_ON = 0.95;
export function ringEnvelope(t: number, t0: number, t1: number) {
  if (t < t0 || t >= t1) return 0;
  const p = (t - t0) % RING_PERIOD;
  if (p >= RING_ON) return 0;
  return smoothstep(0, 0.04, p) * (1 - smoothstep(RING_ON - 0.12, RING_ON, p));
}
export interface PhoneOpts {
  pos: [number, number, number];
  tRing0: number;
  tRing1: number;
  rotY?: number;
  scale?: number;
}
export function buildRingingPhone(a: unknown, b?: unknown): Prop & { light: THREE.PointLight; handset: THREE.Group } {
  const o = pick<PhoneOpts>(a, b);
  const own = new Own();
  const root = new THREE.Group();
  const base = new THREE.Group();
  root.add(base);
  const { group: phone, handset } = buildPhone();
  base.add(phone);
  shadowOn(phone, true, true);
  root.position.set(...o.pos);
  root.rotation.y = o.rotY ?? 0;
  root.scale.setScalar(o.scale ?? 1);
  const hy0 = handset.position.y;
  // glow on the table, a red halo and a point light that pulse with the bell
  const glowTex = own.t(canvasTex(128, 128, (c) => radial(c, 64, 64, 62, [[0, 'rgba(255,60,40,1)'], [0.4, 'rgba(255,40,30,0.4)'], [1, 'rgba(255,30,20,0)']])));
  glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;
  const glowMat = own.m(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }));
  const glow = fx(new THREE.Mesh(own.g(new THREE.PlaneGeometry(0.62, 0.62)), glowMat), 3);
  glow.rotation.x = -PI / 2;
  glow.position.y = 0.0016;
  base.add(glow);
  // ring arcs: two pairs of curved bars, left and right of the handset, flying outwards
  const arcMat: THREE.MeshBasicMaterial[] = [];
  const arcs: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const m = own.m(new THREE.MeshBasicMaterial({ color: '#ff6a4a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }));
    const arc = fx(new THREE.Mesh(own.g(new THREE.TorusGeometry(0.05, 0.0035, 6, 18, 1.0)), m), 5);
    arc.visible = false;
    base.add(arc);
    arcs.push(arc);
    arcMat.push(m);
  }
  const light = new THREE.PointLight('#ff2a1a', 0, 1.6, 2);
  light.position.set(0, 0.22, 0.04);
  base.add(light);
  const update = (t: number) => {
    const e = ringEnvelope(t, o.tRing0, o.tRing1);
    const ph = (t - o.tRing0) * TAU * 15; // 15 Hz shake
    const sh = Math.sin(ph) * e;
    const sh2 = Math.sin(ph * 1.37 + 1.3) * e;
    // the whole set hops and shudders on the table
    base.position.set(sh2 * 0.0007, Math.abs(Math.sin(ph * 0.5)) * 0.0022 * e, sh * 0.0006);
    base.rotation.set(sh2 * 0.006, sh * 0.012, sh * 0.008);
    // the handset rattles in its cradle, harder
    handset.position.set(sh2 * 0.0011, hy0 + Math.abs(Math.sin(ph * 0.5 + 0.7)) * 0.0042 * e, sh * 0.0009);
    handset.rotation.set(sh2 * 0.025, sh * 0.03, Math.sin(ph * 0.5 + 0.4) * 0.07 * e);
    const pulse = e * (0.55 + 0.45 * Math.sin((t - o.tRing0) * TAU * 7));
    glowMat.opacity = 0.9 * pulse;
    light.intensity = 1.6 * pulse;
    for (let i = 0; i < arcs.length; i++) {
      const side = i % 2 ? 1 : -1;
      const k = (((t - o.tRing0) * 3.6 + Math.floor(i / 2) / 3) % 1 + 1) % 1;
      const a = arcs[i];
      a.visible = e > 0.01;
      const s = 0.6 + k * 1.35;
      a.scale.setScalar(s);
      a.position.set(side * 0.05, 0.215 + k * 0.01, 0.0);
      a.rotation.set(0, 0, side > 0 ? -0.5 : PI - 0.5);
      arcMat[i].opacity = e * (1 - k) * Math.min(1, k * 8) * 0.95;
    }
  };
  update(0);
  return { group: root, update, light, handset, dispose: () => own.dispose(root) };
}

// ================================================================= the parliament and its ring of firing mini tanks
export interface ParliamentOpts {
  pos: [number, number, number];
  scale?: number;
  rotY?: number;
  tFire0: number;
  tFire1: number;
  /** how many tanks stand round it (6-8, default 8) */
  tanks?: number;
  /** tank scale against the film's 64 mm toy tank (default 1.35, so they read next to a 0.25 m building) */
  tankScale?: number;
}
/** ivory facade tile: 2 bays x 2 floors, 40 x 36 mm. Window glass blue with a glint, stone surrounds, a few warm lit windows. */
function facadeMaps(own: Own) {
  const S = 256;
  const draw = (kind: 'col' | 'emi' | 'rough' | 'bump') => (c: CanvasRenderingContext2D) => {
    const R = rng(5);
    if (kind === 'col') {
      const g = c.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, '#fff8e6');
      g.addColorStop(1, '#f1e8d0');
      c.fillStyle = g;
    } else c.fillStyle = kind === 'emi' ? '#000000' : kind === 'rough' ? '#d4d4d4' : '#808080';
    c.fillRect(0, 0, S, S);
    if (kind === 'col') {
      // faint ashlar courses and a few stains
      c.fillStyle = 'rgba(190,170,130,0.22)';
      for (let y = 0; y < S; y += 18) c.fillRect(0, y, S, 1.5);
      for (let i = 0; i < 30; i++) {
        c.fillStyle = `rgba(160,140,100,${0.03 + R() * 0.05})`;
        c.fillRect(R() * S, R() * S, 3 + R() * 20, 3 + R() * 8);
      }
    }
    for (let bx = 0; bx < 2; bx++)
      for (let fl = 0; fl < 2; fl++) {
        const x0 = bx * 128;
        const y0 = fl * 128;
        const wx = x0 + 28;
        const wy = y0 + 24;
        const ww = 72;
        const wh = 82;
        const lit = (bx + fl * 2 + 1) % 3 === 0;
        if (kind === 'col') {
          // surround: stone frame with a gold-lined lintel, sill
          c.fillStyle = '#d9cdb0';
          c.fillRect(wx - 9, wy - 9, ww + 18, wh + 18);
          c.fillStyle = '#ffc83a';
          c.fillRect(wx - 9, wy - 13, ww + 18, 5);
          c.fillStyle = '#c9bb9a';
          c.fillRect(wx - 12, wy + wh + 6, ww + 24, 8);
          c.fillStyle = '#26324e';
          c.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
          const g = c.createLinearGradient(0, wy, 0, wy + wh);
          g.addColorStop(0, lit ? '#ffe9b0' : '#9fdcff');
          g.addColorStop(0.55, lit ? '#ffc66a' : '#3d8fe8');
          g.addColorStop(1, lit ? '#ff9d3a' : '#1f55b8');
          c.fillStyle = g;
          c.fillRect(wx, wy, ww, wh);
          if (!lit) {
            c.fillStyle = 'rgba(255,255,255,0.4)';
            c.beginPath();
            c.moveTo(wx + 6, wy + wh - 4);
            c.lineTo(wx + 34, wy + 4);
            c.lineTo(wx + 48, wy + 4);
            c.lineTo(wx + 20, wy + wh - 4);
            c.fill();
          }
          c.fillStyle = '#fbf6e8';
          c.fillRect(wx + ww / 2 - 2, wy, 4, wh);
          c.fillRect(wx, wy + wh * 0.42, ww, 4);
        } else if (kind === 'emi') {
          if (lit) {
            c.fillStyle = '#ffb860';
            c.fillRect(wx, wy, ww, wh);
            c.fillStyle = '#000';
            c.fillRect(wx + ww / 2 - 2, wy, 4, wh);
            c.fillRect(wx, wy + wh * 0.42, ww, 4);
          }
        } else if (kind === 'rough') {
          c.fillStyle = '#3a3a3a';
          c.fillRect(wx, wy, ww, wh);
        } else {
          c.fillStyle = '#c0c0c0';
          c.fillRect(wx - 9, wy - 9, ww + 18, wh + 18);
          c.fillStyle = '#404040';
          c.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        }
      }
  };
  const mk = (k: 'col' | 'emi' | 'rough' | 'bump', srgb: boolean) => {
    const t = own.t(canvasTex(S, S, draw(k), srgb));
    t.anisotropy = 8;
    return t;
  };
  const mat = own.m(
    new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: mk('col', true), emissiveMap: mk('emi', true), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.1, roughnessMap: mk('rough', false), bumpMap: mk('bump', false), bumpScale: 1.6, roughness: 1, metalness: 0.0 }),
  );
  return mat;
}
/** one fluted classical column (mm): square plinth, torus base, tapered shaft with entasis, necking ring, capital and abacus */
function addColumn(P: Parts, x: number, z: number, y0: number, h: number, r: number) {
  const prof: [number, number][] = [[0, 0], [r * 1.38, 0], [r * 1.38, h * 0.02], [r * 1.15, h * 0.045], [r * 1.0, h * 0.07]];
  for (let i = 0; i <= 8; i++) {
    const k = i / 8;
    prof.push([r * (1.0 - 0.12 * k + 0.035 * Math.sin(k * PI)), h * (0.07 + 0.78 * k)]);
  }
  prof.push([r * 0.9, h * 0.86], [r * 1.12, h * 0.88], [r * 1.12, h * 0.91], [r * 1.5, h * 0.94], [r * 1.55, h * 0.98], [r * 1.55, h], [0, h]);
  P.add(lathe(prof, 18), '#fff7e4', 'satin', { p: [x, y0, z] });
  P.add(BOX(r * 3.5, h * 0.025, r * 3.5), '#e8dcc0', 'satin', { p: [x, y0 + h * 0.0125, z] });
}
let sharedTankInst: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; shadow: boolean }[] | null = null;
function tankParts() {
  if (sharedTankInst) return sharedTankInst;
  const t = buildTank();
  const out: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; shadow: boolean }[] = [];
  t.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.layers.isEnabled(0)) out.push({ geo: m.geometry, mat: m.material, shadow: true });
  });
  sharedTankInst = out;
  return out;
}

export function buildParliament(a: unknown, b?: unknown): Prop {
  const o = pick<ParliamentOpts>(a, b);
  const own = new Own();
  const root = new THREE.Group();
  root.position.set(...o.pos);
  root.rotation.y = o.rotY ?? 0;
  root.scale.setScalar(o.scale ?? 1);
  const bldg = new THREE.Group();
  root.add(bldg);

  // ---------------- the building (mm; built once, merged)
  const facade = facadeMaps(own);
  const P = new Parts();
  P.ao = { y0: 0, y1: 26, min: 0.8 };
  const ivory = '#fff4dc';
  const stone = '#e9dfc6';
  const gold = '#ffc83a';
  const goldDk = '#d9951c';
  const WW = 80; // wing / tower bay width (2 tiles of 40)
  const TH = 144; // tower height: 4 tiles of 36
  const WH = 72; // wing height
  // plaza: a wide stone slab with a paved top, bevelled, and two shallow steps up to the building
  const paveTex = own.t(
    canvasTex(128, 128, (c) => {
      const R = rng(9);
      c.fillStyle = '#d8cfba';
      c.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 32)
        for (let x = 0; x < 128; x += 32) {
          const off = (y / 32) % 2 ? 16 : 0;
          c.fillStyle = `rgb(${210 + R() * 24},${200 + R() * 22},${176 + R() * 20})`;
          c.fillRect(x + off + 1.5, y + 1.5, 29, 29);
        }
    }),
  );
  const paveMat = own.m(new THREE.MeshStandardMaterial({ map: paveTex, vertexColors: true, roughness: 0.85 }));
  P.add(RB(330, 7, 190, 2, 4), '#b9ad92', 'satin', { p: [0, 3.5, 0] });
  const slab = texBox(322, 1.2, 182, 36, 36);
  P.add(slab, '#ffffff', paveMat, { p: [0, 7.4, 0] });
  const Y0 = 8; // ground level of the building
  P.add(RB(250, 4, 96, 1.2, 3), stone, 'satin', { p: [0, Y0 + 2, -6] }); // stylobate
  P.add(RB(236, 3.2, 90, 1, 3), '#f6eed8', 'satin', { p: [0, Y0 + 5.6, -6] });
  const yB = Y0 + 7.2; // the facade starts here
  // wings and tower: textured boxes (window rows). origin z: tower front face at +34, wings front at +30
  const wing = (x: number) => {
    P.add(texBox(WW, WH, 66, 40, 36), '#ffffff', facade, { p: [x, yB + WH / 2, -4] });
    // cornice, gold band and balustraded roof
    P.add(RB(WW + 6, 4, 72, 1), stone, 'satin', { p: [x, yB + WH + 2, -4] });
    P.add(BOX(WW + 6.5, 1.6, 72.5), gold, 'brass', { p: [x, yB + WH - 1.5, -4] });
    P.add(RB(WW + 2, 2.6, 68, 0.8), '#fbf3df', 'satin', { p: [x, yB + WH + 5.3, -4] });
    for (let i = 0; i < 9; i++) {
      P.add(CYL(1.0, 1.3, 5, 8), '#fff7e6', 'satin', { p: [x - WW / 2 + 5 + i * 8.75, yB + WH + 9, 33] });
    }
    P.add(RB(WW + 2, 1.4, 3, 0.4), '#fbf3df', 'satin', { p: [x, yB + WH + 12, 33] });
    // pilasters at the wing's outer edge
    P.add(RB(5, WH, 5, 1), stone, 'satin', { p: [x + Math.sign(x) * (WW / 2 + 1.5), yB + WH / 2, 30.5] });
    P.add(SPH(3.2, 10, 8), gold, 'brass', { p: [x + Math.sign(x) * (WW / 2 - 1), yB + WH + 15, 33] });
  };
  wing(-WW);
  wing(WW);
  // central tower
  P.add(texBox(WW, TH, 72, 40, 36), '#ffffff', facade, { p: [0, yB + TH / 2, -3] });
  P.add(RB(WW + 8, 5, 78, 1.2), stone, 'satin', { p: [0, yB + TH + 2.5, -3] });
  P.add(BOX(WW + 8.5, 1.8, 78.5), gold, 'brass', { p: [0, yB + TH - 2, -3] });
  P.add(BOX(WW + 4, 1.4, 74), gold, 'brass', { p: [0, yB + WH + 2, -3] });
  for (const sx of [-1, 1]) {
    P.add(RB(7, TH, 7, 1.2), stone, 'satin', { p: [sx * (WW / 2 + 1), yB + TH / 2, 34] });
    for (let k = 0; k < 3; k++) P.add(SPH(2.0, 8, 6), gold, 'brass', { p: [sx * (WW / 2 - 0.2), yB + TH + 9 + k * 0, 34 - k * 0] });
  }
  // portico: six columns on a podium, entablature, gold-edged pediment with a star roundel
  const pz = 52;
  P.add(RB(WW + 14, 4, 40, 1), stone, 'satin', { p: [0, yB + 2, 48] });
  for (let s = 0; s < 3; s++) P.add(RB(66 - s * 6, 3, 8, 0.8), '#f6eed8', 'satin', { p: [0, yB - 1.5 - s * 2.6 + 3, 70 + s * 3.5] });
  const colH = 58;
  for (let i = 0; i < 6; i++) addColumn(P, -32.5 + i * 13, pz, yB + 4, colH, 4.2);
  P.add(RB(WW + 8, 6, 34, 0.8), stone, 'satin', { p: [0, yB + 4 + colH + 3, 46] });
  P.add(BOX(WW + 8.4, 1.6, 34.4), gold, 'brass', { p: [0, yB + 4 + colH + 6.6, 46] });
  P.add(RB(WW + 8, 2.4, 36, 0.6), '#fbf3df', 'satin', { p: [0, yB + 4 + colH + 8.4, 46] });
  const ped = new THREE.Shape();
  ped.moveTo(-(WW + 8) / 2, 0);
  ped.lineTo((WW + 8) / 2, 0);
  ped.lineTo(0, 17);
  ped.closePath();
  P.add(extrude(ped, 30, 0.8, 1, 1), ivory, 'satin', { p: [0, yB + 4 + colH + 9.6, 46] });
  const ped2 = new THREE.Shape();
  ped2.moveTo(-(WW - 2) / 2, 1.2);
  ped2.lineTo((WW - 2) / 2, 1.2);
  ped2.lineTo(0, 14.6);
  ped2.closePath();
  P.add(extrude(ped2, 1.2, 0.3, 1, 1), '#d12a2a', 'satin', { p: [0, yB + 4 + colH + 9.6, 61.5] });
  P.add(CYL(5.2, 5.2, 1.2, 28), gold, 'brass', { p: [0, yB + 4 + colH + 15, 62.3], r: [PI / 2, 0, 0] });
  P.add(extrude(star(4.0, 1.7), 1.0, 0.2, 1, 1), '#d12a2a', 'satin', { p: [0, yB + 4 + colH + 15, 63.2] });
  // great door behind the colonnade
  P.add(RB(22, 34, 3, 1), '#4b2a1a', 'satin', { p: [0, yB + 17 + 4, 33] });
  P.add(RB(16, 28, 1.2, 1), '#7a4526', 'satin', { p: [0, yB + 17 + 4, 34.6] });
  P.add(SPH(1.2, 8, 6), gold, 'brass', { p: [-3, yB + 21, 35.4] });
  P.add(SPH(1.2, 8, 6), gold, 'brass', { p: [3, yB + 21, 35.4] });
  // roof of the tower and the drum, the dome, the lantern and the flag pole
  const yR = yB + TH + 5;
  P.add(RB(WW - 6, 4, 62, 1), '#f6eed8', 'satin', { p: [0, yR + 2, -3] });
  const drumR = 26;
  const yD = yR + 4;
  P.add(CYL(drumR + 3, drumR + 4, 3, 36), stone, 'satin', { p: [0, yD + 1.5, -3] });
  P.add(CYL(drumR, drumR + 0.6, 18, 36), ivory, 'satin', { p: [0, yD + 12, -3] });
  for (let i = 0; i < 12; i++) {
    const an = (i / 12) * TAU;
    P.add(RB(6, 11, 1.6, 0.5), '#2d6fd6', 'gloss', { p: [Math.cos(an) * (drumR + 0.5), yD + 12, -3 + Math.sin(an) * (drumR + 0.5)], r: [0, -an + PI / 2, 0] });
    P.add(CYL(1.1, 1.3, 15, 8), '#fff7e4', 'satin', { p: [Math.cos(an + PI / 12) * (drumR + 1), yD + 12, -3 + Math.sin(an + PI / 12) * (drumR + 1)] });
  }
  P.add(CYL(drumR + 2.5, drumR + 2.5, 3.2, 36), gold, 'brass', { p: [0, yD + 22.5, -3] });
  P.add(CYL(drumR + 1, drumR + 3, 2.4, 36), stone, 'satin', { p: [0, yD + 24.8, -3] });
  const domeProf: [number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const k = (i / 16) * (PI / 2);
    domeProf.push([drumR * 1.01 * Math.cos(k), drumR * 1.02 * Math.sin(k) * (1 + 0.18 * Math.sin(k))]);
  }
  const dome = lathe(domeProf, 40);
  P.add(dome, gold, 'brass', { p: [0, yD + 26, -3] });
  for (let i = 0; i < 16; i++) {
    const an = (i / 16) * TAU;
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 10; k++) {
      const kk = (k / 10) * (PI / 2) * 0.98;
      const rr = drumR * 1.025 * Math.cos(kk);
      const yy = drumR * 1.02 * Math.sin(kk) * (1 + 0.18 * Math.sin(kk));
      pts.push([Math.cos(an) * rr, yy, Math.sin(an) * rr]);
    }
    P.add(tube(pts, 0.55, 12, 5), goldDk, 'brass', { p: [0, yD + 26, -3] });
  }
  const yT = yD + 26 + drumR * 1.02 * 1.18 - 1;
  P.add(CYL(5.2, 6, 7, 18), ivory, 'satin', { p: [0, yT + 3.5, -3] });
  P.add(CYL(6.4, 6.4, 1.6, 18), gold, 'brass', { p: [0, yT + 7.6, -3] });
  P.add(lathe([[0, 0], [5.4, 0], [4.8, 3], [2.4, 6], [0.6, 8.4], [0, 9]].map(([r, y]) => [r, y] as [number, number]), 20), gold, 'brass', { p: [0, yT + 8, -3] });
  const poleTop = yT + 56;
  P.rod([0, yT + 16, -3], [0, poleTop, -3], 1.0, '#e6e9f2', 'metal', 8);
  P.add(SPH(1.8, 10, 8), gold, 'brass', { p: [0, poleTop + 1, -3] });
  // lamp posts on the plaza and two flag staffs at the front corners
  for (const sx of [-1, 1])
    for (const sz of [0, 1]) {
      const lx = sx * (110 + sz * 28);
      const lz = 56 + sz * 14;
      P.rod([lx, 8, lz], [lx, 40, lz], 1.3, '#26324e', 'metal', 8);
      P.add(CYL(2.4, 3.2, 3, 12), '#26324e', 'metal', { p: [lx, 9.5, lz] });
      P.add(SPH(3.4, 12, 8), '#fff2c8', 'gloss', { p: [lx, 42, lz] });
    }
  // sandbag barricade arcs in front of the steps (the coup is serious)
  const R = rng(21);
  for (const sx of [-1, 1])
    for (let k = 0; k < 7; k++) {
      const lx = sx * (52 + k * 11);
      for (let row = 0; row < 2; row++) P.add(RB(10, 4.2, 6, 1.6, 2), ['#c9b27a', '#b89c62', '#d6c08a'][Math.floor(R() * 3)], 'cloth', { p: [lx + (row % 2) * 4, Y0 + 2.4 + row * 4, 84], r: [0, (R() - 0.5) * 0.14, 0] });
    }
  const built = P.build();
  shadowOn(built);
  bldg.add(built);
  // the flag: a cloth with a travelling wave; Soviet red, gold star and sickle-less hammer-free simple emblem
  const flagTex = own.t(
    canvasTex(128, 80, (c, w, h) => {
      c.fillStyle = '#e8201a';
      c.fillRect(0, 0, w, h);
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0.12)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      const gold = '#ffd24a';
      // hammer and sickle, upper left, and the gold-edged star above them
      c.strokeStyle = gold;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(27, 38, 14, PI * 0.15, PI * 1.55);
      c.stroke();
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(27 + Math.cos(PI * 1.55) * 14, 38 + Math.sin(PI * 1.55) * 14);
      c.lineTo(40, 22);
      c.stroke();
      c.save();
      c.translate(27, 40);
      c.rotate(-0.75);
      c.fillStyle = gold;
      c.fillRect(-2, -17, 4, 34);
      c.fillRect(-8, -19, 16, 7);
      c.restore();
      c.strokeStyle = gold;
      c.lineWidth = 2;
      c.fillStyle = '#e8201a';
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 4 : 9;
        const an = -PI / 2 + (i * PI) / 5;
        c.lineTo(27 + Math.cos(an) * r, 13 + Math.sin(an) * r);
      }
      c.closePath();
      c.fill();
      c.stroke();
    }),
  );
  flagTex.wrapS = flagTex.wrapT = THREE.ClampToEdgeWrapping;
  const flagGeo = own.g(new THREE.PlaneGeometry(30, 19, 14, 5));
  const flagMat = own.m(new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.8, side: THREE.DoubleSide, emissive: new THREE.Color('#ff2a1a'), emissiveIntensity: 0.12 }));
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.userData.normalMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  flag.scale.setScalar(0.001);
  flag.position.set(0, poleTop * 0.001, -3 * 0.001);
  flag.castShadow = false;
  bldg.add(flag);
  const flagBase = (flagGeo.attributes.position as THREE.BufferAttribute).array.slice() as Float32Array;
  const flutter = (t: number) => {
    const pos = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = flagBase[i * 3] + 15; // 0..30 from the pole
      const y = flagBase[i * 3 + 1];
      const k = x / 30;
      const wv = Math.sin(k * 7 - t * 7.5 + y * 0.12) * 3.4 * k + Math.sin(k * 11 - t * 11) * 0.9 * k;
      pos.setXYZ(i, x + 0.5, y - 9.5 - k * k * 1.5 - Math.abs(wv) * 0.15 + 0, wv);
    }
    pos.needsUpdate = true;
    flagGeo.computeVertexNormals();
  };

  // ---------------- the tanks: InstancedMesh per tank part (a handful of draw calls for all of them)
  const N = Math.max(1, Math.min(8, o.tanks ?? 8));
  const TS = o.tankScale ?? 1.35;
  const parts = tankParts();
  const inst = parts.map((p) => {
    const im = new THREE.InstancedMesh(p.geo, p.mat, N);
    im.frustumCulled = false;
    im.castShadow = true;
    im.receiveShadow = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(im);
    return im;
  });
  const ring: { x: number; z: number; yaw: number; off: number; per: number; tx: number; ty: number; tz: number; pitch: number }[] = [];
  const RA = 0.27;
  const RBz = 0.215;
  const hx = 0.125; // half extents of the building footprint, m
  const hz = 0.07;
  const Rn = rng(77);
  const ang0 = [0.25, 0.8, 1.3, 1.85, 2.4, 2.9, 3.4, 4.0]; // spread in a rough ring, front-heavy (the camera sees the front)
  for (let i = 0; i < N; i++) {
    const an = (i + 0.4) * (TAU / N) + (i % 2 ? 0.07 : -0.05);
    void ang0;
    const x = Math.cos(an) * RA * (1 + (Rn() - 0.5) * 0.12);
    const z = 0.012 + Math.sin(an) * RBz * (1 + (Rn() - 0.5) * 0.12);
    const dx = -x;
    const dz = -z;
    const L = Math.hypot(dx, dz);
    const sc = Math.min(hx / Math.max(1e-4, Math.abs(x)), hz / Math.max(1e-4, Math.abs(z)));
    ring.push({ x, z, yaw: Math.atan2(-dz / L, dx / L), off: i * 0.31 + Rn() * 0.2, per: 0.95 + Rn() * 0.5, tx: x * sc, tz: z * sc - 0.006, ty: 0.03 + Rn() * 0.05, pitch: 0 });
  }
  const Q = new THREE.Quaternion();
  const M4 = new THREE.Matrix4();
  const E = new THREE.Euler();
  const one = new THREE.Vector3(TS, TS, TS);
  const muzzle = new THREE.Vector3(0.0526 * TS, 0.0058 * TS, 0);
  // effects: smoke puffs (normal blend), flashes, glows and tracer streaks (additive), one flash light
  const smoke = new Billboards(8 * 2 * 6 + 8 * 2 * 3 + 8, false, 8);
  const flare = new Billboards(8 * 3 + 12, true, 9);
  root.add(smoke.mesh, flare.mesh);
  const flashLight = new THREE.PointLight('#ffa23a', 0, 0.8, 2);
  root.add(flashLight);
  const SHOT_LIFE = 1.9;
  const update = (t: number) => {
    flutter(t);
    begin(smoke, flare);
    let bestE = 0;
    const bestP = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const r = ring[i];
      // which shots of this tank are alive: shot k fires at tFire0 + off + k * per while inside the window
      const kNow = Math.floor((t - o.tFire0 - r.off) / r.per);
      let recoil = 0;
      let bob = 0;
      for (let k = kNow; k >= kNow - 2; k--) {
        const ts = o.tFire0 + r.off + k * r.per;
        if (k < 0 || ts >= o.tFire1 || ts < o.tFire0) continue;
        const dt = t - ts;
        if (dt < 0 || dt > SHOT_LIFE) continue;
        const c = Math.cos(r.yaw);
        const s = Math.sin(r.yaw);
        // muzzle position (tank forward +x rotated about y by yaw: x' = cos, z' = -sin)
        const mx = r.x + (muzzle.x * c) * 1;
        const mz = r.z - muzzle.x * s;
        const my = muzzle.y;
        // kick the hull back, shudder
        recoil = Math.max(recoil, Math.exp(-dt * 14) * (dt < 0.35 ? 1 : 0));
        bob = Math.max(bob, Math.exp(-dt * 20) * Math.sin(dt * 90));
        // the flash: white-yellow star for 0.09 s, glow for 0.2 s
        const fl = 1 - smoothstep(0, 0.09, dt);
        if (fl > 0) flare.add(mx, my, mz, (0.03 + 0.05 * fl) * TS, ts * 7, 1.6, 1.25, 0.7, fl, 1);
        const gl = Math.exp(-dt * 12);
        flare.add(mx, my, mz, 0.045 * TS * (0.6 + 0.8 * gl), 0, 1.0, 0.5, 0.15, gl * 0.7, 2);
        if (gl * 0.9 > bestE && dt < 0.25) {
          bestE = gl * 0.9;
          bestP.set(mx, my + 0.01, mz);
        }
        // tracer: the shell crosses to the facade in 0.11 s
        const fly = remap(dt, 0.0, 0.11);
        if (dt < 0.115) flare.add(lerp(mx, r.tx, fly), lerp(my, r.ty, fly), lerp(mz, r.tz, fly), 0.014, 0, 1.4, 1.0, 0.5, 0.95, 2);
        // muzzle smoke: a cluster rolling forward and up, growing and fading
        const Rk = rng(1000 + i * 37 + k * 11);
        for (let p = 0; p < 5; p++) {
          const age = dt - p * 0.012;
          if (age < 0) continue;
          const u = age / SHOT_LIFE;
          const sp = 0.045 + Rk() * 0.04;
          const dirx = c * sp * (1 - Math.exp(-age * 4)) * 1.6 + (Rk() - 0.5) * 0.02 * u;
          const dirz = -s * sp * (1 - Math.exp(-age * 4)) * 1.6 + (Rk() - 0.5) * 0.02 * u;
          const al = 0.42 * Math.pow(1 - u, 1.4) * Math.min(1, age * 14);
          const sz = (0.022 + 0.07 * Math.sqrt(u)) * TS * (0.8 + Rk() * 0.5);
          smoke.add(mx + dirx, my + 0.004 + age * 0.03 + Rk() * 0.006, mz + dirz, sz, Rk() * 6, 0.96, 0.95, 1.0, al, 0);
        }
        // impact on the facade 0.11 s later: a flash and a grey-brown puff of plaster dust
        const di = dt - 0.11;
        if (di > 0) {
          const ux = di / 1.2;
          const al = 0.4 * Math.max(0, 1 - ux) * Math.min(1, di * 20);
          const sz = (0.018 + 0.05 * Math.sqrt(Math.min(1, ux))) * 1.0;
          smoke.add(r.tx, r.ty + di * 0.02, r.tz, sz, Rk() * 6, 0.86, 0.78, 0.7, al, 0);
          smoke.add(r.tx + 0.01, r.ty + 0.01 + di * 0.03, r.tz + 0.006, sz * 0.7, Rk() * 6, 0.9, 0.84, 0.76, al * 0.8, 0);
          const ifl = 1 - smoothstep(0, 0.1, di);
          if (ifl > 0) flare.add(r.tx, r.ty, r.tz + 0.004, 0.035 * ifl + 0.012, 0, 1.4, 0.9, 0.4, ifl * 0.8, 1);
        }
      }
      // the tank's own matrix: back along its axis by the recoil, with a little pitch shudder
      const c = Math.cos(r.yaw);
      const s = Math.sin(r.yaw);
      const back = recoil * 0.006 * TS;
      E.set(0, r.yaw, bob * 0.012);
      Q.setFromEuler(E);
      M4.compose(new THREE.Vector3(r.x - c * back, 0.0, r.z + s * back), Q, one);
      for (const im of inst) im.setMatrixAt(i, M4);
    }
    for (const im of inst) im.instanceMatrix.needsUpdate = true;
    flashLight.position.copy(bestP);
    flashLight.intensity = bestE * 0.55;
    end(smoke, flare);
  };
  update(0);
  return {
    group: root,
    update,
    dispose: () => {
      smoke.dispose();
      flare.dispose();
      own.dispose(root);
    },
  };
}

// ================================================================= red roller shutters over the flag board
export interface ShutterOpts {
  pos: [number, number, number]; // centre of the board's face
  rotY?: number; // the board's yaw (faces +z at 0; the wall board is rotated PI / 2 to face +x)
  w?: number; // board frame width, m (default 1.62)
  h?: number; // board frame height, m (default 1.02)
  tDrop0: number; // the bar starts to fall
  tDrop1: number; // the bar slams home and the padlock snaps shut
}
export function buildFlagShutters(a: unknown, b?: unknown): Prop {
  const o = pick<ShutterOpts>(a, b);
  const own = new Own();
  const root = new THREE.Group();
  root.position.set(...o.pos);
  root.rotation.y = o.rotY ?? 0;
  const mmG = new THREE.Group();
  mmG.scale.setScalar(0.001);
  root.add(mmG);
  const W = (o.w ?? 1.62) * 1000;
  const H = (o.h ?? 1.02) * 1000;
  const slotY = H / 2 + 36; // the roller box's underside
  const Z = 84; // the curtain plane, in front of the board's brass finials (+34)
  const barH = 56;
  const barClosedY = -(H / 2) - 18 + barH / 2; // closed: the bar's underside just below the frame
  const travel = slotY - (barClosedY + barH / 2); // how far the curtain moves
  const pitch = 25;
  const nSlat = Math.ceil((slotY - (barClosedY + barH / 2)) / pitch) - 0;

  // ---- textures
  const slatTex = own.t(
    canvasTex(128, 64, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ff7058');
      g.addColorStop(0.18, '#ff4630');
      g.addColorStop(0.62, '#e12a1b');
      g.addColorStop(0.9, '#9d1510');
      g.addColorStop(1, '#6a0c0a');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      // a slot every tile (the ventilation holes of real roller shutters)
      c.fillStyle = '#3a0705';
      c.beginPath();
      c.roundRect(w * 0.3, h * 0.38, w * 0.4, h * 0.2, 6);
      c.fill();
      c.fillStyle = 'rgba(255,200,180,0.5)';
      c.fillRect(w * 0.3, h * 0.58, w * 0.4, 2);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fillRect(0, h * 0.04, w, 3);
    }),
  );
  slatTex.repeat.set(W / 60, 1);
  const slatBump = own.t(
    canvasTex(128, 64, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.2, '#d0d0d0');
      g.addColorStop(0.8, '#606060');
      g.addColorStop(1, '#202020');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#000';
      c.beginPath();
      c.roundRect(w * 0.3, h * 0.38, w * 0.4, h * 0.2, 6);
      c.fill();
    }, false),
  );
  slatBump.repeat.set(W / 60, 1);
  const slatMat = own.m(new THREE.MeshStandardMaterial({ color: '#ffffff', map: slatTex, bumpMap: slatBump, bumpScale: 2.2, roughness: 0.38, metalness: 0.35 }));
  const slatGeo = own.g(new THREE.BoxGeometry(W - 6, pitch - 2.5, 14));
  const slats = new THREE.InstancedMesh(slatGeo, slatMat, nSlat);
  slats.frustumCulled = false;
  slats.castShadow = true;
  const rngc = rng(4);
  for (let i = 0; i < nSlat; i++) slats.setColorAt(i, new THREE.Color().setScalar(0.9 + rngc() * 0.14));
  mmG.add(slats);

  const hazTex = own.t(
    canvasTex(128, 64, (c, w, h) => {
      c.fillStyle = '#ffd020';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#15151f';
      for (let k = -2; k < 8; k++) {
        c.beginPath();
        c.moveTo(k * 32, h);
        c.lineTo(k * 32 + 16, h);
        c.lineTo(k * 32 + 16 + h, 0);
        c.lineTo(k * 32 + h, 0);
        c.fill();
      }
      c.fillStyle = 'rgba(255,255,255,0.22)';
      c.fillRect(0, 0, w, 4);
    }),
  );
  const hazMat = own.m(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: hazTex, roughness: 0.42, metalness: 0.2 }));
  const boxTex = own.t(
    canvasTex(256, 128, (c, w, h) => {
      const R = rng(8);
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ff5a44');
      g.addColorStop(0.5, '#e02a1c');
      g.addColorStop(1, '#a8160f');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        c.fillStyle = `rgba(255,255,255,${0.03 + R() * 0.05})`;
        c.fillRect(R() * w, R() * h, 20 + R() * 80, 1);
      }
      c.fillStyle = 'rgba(80,0,0,0.5)';
      c.fillRect(0, 0, 3, h);
      c.fillRect(w - 3, 0, 3, h);
      for (let y = 14; y < h; y += h - 28) for (let x = 12; x < w; x += 32) {
        c.fillStyle = '#7a1008';
        c.beginPath();
        c.arc(x, y, 3.4, 0, TAU);
        c.fill();
        c.fillStyle = 'rgba(255,200,180,0.8)';
        c.beginPath();
        c.arc(x - 0.8, y - 0.8, 1.6, 0, TAU);
        c.fill();
      }
    }),
  );
  const boxMat = own.m(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: boxTex, roughness: 0.4, metalness: 0.3 }));

  // ---- the housing, rails and lock bar
  const P = new Parts();
  P.ao = { y0: slotY - 20, y1: slotY + 60, min: 0.9 };
  const boxW = W + 90;
  const boxH = 120;
  P.add(texBox(boxW, boxH, 124, 256, 128), '#ffffff', boxMat, { p: [0, slotY + boxH / 2, Z] });
  P.add(RB(boxW + 16, 12, 134, 4, 2), '#7d0f0a', 'satin', { p: [0, slotY + boxH + 4, Z] });
  P.add(RB(boxW + 6, 10, 130, 3, 2), '#c11a14', 'satin', { p: [0, slotY + 3, Z] });
  for (const sx of [-1, 1]) {
    P.add(CYL(46, 46, 14, 28), '#2c3550', 'metal', { p: [sx * (boxW / 2 + 6), slotY + boxH / 2, Z], r: [0, 0, PI / 2] });
    P.add(CYL(30, 30, 18, 24), '#ffd24a', 'brass', { p: [sx * (boxW / 2 + 12), slotY + boxH / 2, Z], r: [0, 0, PI / 2] });
    P.add(CYL(10, 10, 22, 12), '#c0c8d8', 'metal', { p: [sx * (boxW / 2 + 14), slotY + boxH / 2, Z], r: [0, 0, PI / 2] });
  }
  // a nameplate and the beacon
  const plate = own.t(
    canvasTex(512, 128, (c, w, h) => {
      c.fillStyle = '#f6efe0';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#c81c14';
      c.fillRect(0, 0, w, 14);
      c.fillRect(0, h - 14, w, 14);
      c.fillStyle = '#1a1a24';
      c.font = '900 70px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('ЗАКРЫТО', w / 2, h / 2 + 3);
    }),
  );
  const plateMat = own.m(new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5, metalness: 0.1 }));
  const plateMesh = new THREE.Mesh(own.g(new THREE.PlaneGeometry(300, 75)), plateMat);
  plateMesh.position.set(0, slotY + boxH / 2 + 2, Z + 62.6);
  mmG.add(plateMesh);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) P.add(SPH(4, 8, 6), '#c9d0de', 'metal', { p: [sx * 158, slotY + boxH / 2 + 2 + sy * 32, Z + 63] });
  const lampMat = own.m(new THREE.MeshStandardMaterial({ color: '#601010', emissive: new THREE.Color('#ff3020'), emissiveIntensity: 0, roughness: 0.2 }));
  const lamp = new THREE.Mesh(own.g(new THREE.SphereGeometry(30, 18, 12, 0, TAU, 0, PI / 2)), lampMat);
  lamp.position.set(0, slotY + boxH + 10, Z);
  mmG.add(lamp);
  P.add(CYL(36, 40, 10, 24), '#2c3550', 'metal', { p: [0, slotY + boxH + 8, Z] });
  // rails: C-channels either side with bolt heads and a warning stripe cap
  for (const sx of [-1, 1]) {
    const rx = sx * (W / 2 + 22);
    const yTop = slotY;
    const yBot = barClosedY - barH / 2 - 14;
    P.add(RB(30, yTop - yBot, 100, 5, 2), '#2e3856', 'metal', { p: [rx, (yTop + yBot) / 2, Z] });
    P.add(RB(8, yTop - yBot, 70, 2, 1), '#12182a', 'matte', { p: [rx - sx * 11, (yTop + yBot) / 2, Z] });
    for (let k = 0; k < 11; k++) P.add(SPH(4.6, 8, 6), '#dfe5f2', 'metal', { p: [rx + sx * 1, yBot + 40 + k * ((yTop - yBot - 80) / 10), Z + 51], s: [1, 1, 0.5] });
    P.add(RB(34, 70, 104, 4, 2), '#ffd020', 'satin', { p: [rx, yBot + 35, Z] });
    P.add(RB(34, 22, 106, 3, 1), '#15151f', 'satin', { p: [rx, yBot + 12, Z] });
    // wall brackets
    for (const yy of [yBot + 130, 0, yTop - 130]) P.add(RB(30, 36, Z - 22, 3, 1), '#2e3856', 'metal', { p: [rx, yy, (Z - 22) / 2 + 10] });
  }
  const built = P.build(1);
  shadowOn(built);
  mmG.add(built);
  // the bar (own group: it falls with the curtain)
  const bar = new THREE.Group();
  mmG.add(bar);
  const BP = new Parts();
  BP.add(texBox(W + 24, barH, 44, 128, 64), '#ffffff', hazMat, { p: [0, 0, 0] });
  BP.add(RB(W + 44, 12, 52, 4, 2), '#2a3350', 'metal', { p: [0, -barH / 2 - 2, 0] });
  for (const sx of [-1, 1]) {
    BP.add(RB(36, barH + 8, 56, 5, 2), '#e8eef7', 'metal', { p: [sx * (W / 2 + 16), 0, 0] });
    BP.add(CYL(9, 9, 12, 14), '#ffd24a', 'brass', { p: [sx * (W / 2 + 16), 0, 29], r: [PI / 2, 0, 0] });
  }
  // a hasp plate where the padlock goes
  BP.add(RB(80, 46, 8, 3, 2), '#2a3350', 'metal', { p: [0, 0, 26] });
  BP.add(RB(52, 20, 10, 3, 2), '#ffd24a', 'brass', { p: [0, 6, 30] });
  const barMesh = BP.build(1);
  shadowOn(barMesh);
  bar.add(barMesh);
  // the padlock (metres): snaps shut on tDrop1 with a hop
  const lock = buildPadlock(7.5);
  lock.visible = false;
  root.add(lock);
  // the soft shadow the curtain throws on the board (a dark gradient following the bar, colour pass only)
  const shTex = own.t(
    canvasTex(4, 64, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(10,6,40,0.55)');
      g.addColorStop(1, 'rgba(10,6,40,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }),
  );
  shTex.wrapS = shTex.wrapT = THREE.ClampToEdgeWrapping;
  const shMat = own.m(new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, fog: false }));
  const sh = fx(new THREE.Mesh(own.g(new THREE.PlaneGeometry(W * 0.98, 200)), shMat), 2);
  sh.position.z = 45;
  mmG.add(sh);
  const dust = new Billboards(18, false, 8);
  const sparks = new Billboards(24, true, 9);
  root.add(dust.mesh, sparks.mesh);
  const M4 = new THREE.Matrix4();
  const Q0 = new THREE.Quaternion();
  const impactY = (barClosedY - barH / 2) * 0.001;
  const update = (t: number) => {
    const u = remap(t, o.tDrop0, o.tDrop1);
    const p = u * u * (0.35 + 0.65 * u) + 0; // accelerating, gravity-like
    const dt = t - o.tDrop1;
    const rebound = dt > 0 ? 11 * Math.exp(-dt * 10) * Math.abs(Math.sin(dt * 24)) : 0; // mm, a short bounce after the slam
    const off = (1 - p) * travel + rebound; // curtain offset above its closed position
    const rattle = u > 0 && u < 1 ? Math.sin(t * 130) * 2.2 * u : dt > 0 && dt < 0.4 ? Math.sin(dt * 110) * 3 * Math.exp(-dt * 9) : 0;
    // slats: clip against the slot
    for (let i = 0; i < nSlat; i++) {
      const yc = slotY - (i + 0.5) * pitch + off;
      const h = pitch;
      const ymin = yc - h / 2;
      const ymax = Math.min(yc + h / 2, slotY);
      const vis = ymax - ymin;
      if (vis <= 0.5) {
        M4.makeScale(0, 0, 0);
      } else {
        M4.compose(new THREE.Vector3(rattle * 0.3, (ymax + ymin) / 2, Z), Q0, new THREE.Vector3(1, vis / h, 1));
      }
      slats.setMatrixAt(i, M4);
    }
    slats.instanceMatrix.needsUpdate = true;
    const barY = barClosedY + off;
    bar.position.set(rattle * 0.5, barY, Z);
    bar.visible = barY - barH / 2 < slotY + 2; // fully inside the housing before the drop
    sh.position.y = barY - barH / 2 - 100;
    shMat.opacity = smoothstep(0, 0.15, u) * (u > 0 ? 1 : 0);
    sh.visible = u > 0.01;
    // beacon: blinks amber-red while the shutter moves, steady red once locked
    const moving = u > 0 && u < 1;
    lampMat.emissiveIntensity = moving ? (Math.sin(t * 28) > 0 ? 3.2 : 0.3) : dt >= 0 ? 2.4 : t > o.tDrop0 - 0.35 ? (Math.sin(t * 20) > 0 ? 2.5 : 0.2) : 0;
    // the padlock
    const k = dt >= 0 ? remap(dt, 0, 0.22) : 0;
    lock.visible = k > 0;
    if (k > 0) {
      const sc = easeOutCubic(k) * (1 + 0.25 * Math.sin(k * PI));
      lock.scale.setScalar(Math.max(0.001, sc));
      lock.position.set(0, (barClosedY + 8 + rebound) * 0.001 - 0.002, (Z + 36) * 0.001);
      lock.rotation.z = Math.sin(dt * 40) * 0.12 * Math.exp(-dt * 7);
    }
    // sparks and dust at the slam
    begin(dust, sparks);
    if (dt >= 0 && dt < 1.6) {
      const Rk = rng(55);
      for (let i = 0; i < 12; i++) {
        const x = (-0.5 + (i + Rk() * 0.8) / 12) * W * 0.001 * 0.96;
        const vy = 0.25 + Rk() * 0.5;
        const vx = (Rk() - 0.5) * 0.9;
        const sd = dt * (0.7 + Rk() * 0.6);
        const fadeS = Math.max(0, 1 - dt / (0.18 + Rk() * 0.18));
        if (fadeS > 0) sparks.add(x + vx * sd, impactY + 0.02 + vy * sd - 2.8 * sd * sd, 0.1 + Rk() * 0.06, 0.03 + 0.02 * fadeS, Rk() * 6, 1.5, 0.95, 0.4, fadeS, 1);
        const du = dt / 1.5;
        dust.add(x + vx * dt * 0.12, impactY - 0.01 + du * 0.05, 0.12, 0.05 + 0.14 * Math.sqrt(du) * (0.8 + Rk() * 0.5), Rk() * 6, 0.92, 0.9, 0.95, 0.34 * (1 - du) * Math.min(1, dt * 12), 0);
      }
    }
    end(dust, sparks);
  };
  update(-1);
  return {
    group: root,
    update,
    dispose: () => {
      dust.dispose();
      sparks.dispose();
      own.dispose(root);
    },
  };
}

// ================================================================= the dividing wall with the broken network icon
export interface WallOpts {
  pos: [number, number, number]; // centre of the wall's base on the table
  length?: number; // m, default 2.6
  height?: number; // m, default 0.36 (the barbed wire included)
  rotY?: number;
  tUp0: number; // the first segment (the middle one) starts to rise
  tUp1: number; // the last segment has landed
  tSplit: number; // the icon breaks in two
}
/** angular band of a ring (annular sector) as a Shape: radii r0..r1, angles a0..a1 (radians, CCW from +x) */
function ringBand(r0: number, r1: number, a0: number, a1: number) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, a0, a1, false);
  s.absarc(0, 0, r0, a1, a0, true);
  s.closePath();
  return s;
}
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function buildDividingWall(a: unknown, b?: unknown): Prop {
  const o = pick<WallOpts>(a, b);
  const own = new Own();
  const root = new THREE.Group();
  root.position.set(...o.pos);
  root.rotation.y = o.rotY ?? 0;
  const L = (o.length ?? 2.6) * 1000;
  const Ht = (o.height ?? 0.36) * 1000;
  const k = Ht / 360; // everything below is drawn for 360 mm and scaled in y,z,x together
  const mmG = new THREE.Group();
  mmG.scale.setScalar(0.001 * k);
  root.add(mmG);
  const nSeg = 5;
  const SW = L / k / nSeg; // segment width in model mm (model height is 360)
  const D = 84; // thickness
  const FRONT = D / 2;

  // ---- textures
  const concrete = own.t(
    canvasTex(512, 512, (c) => {
      const R = rng(31);
      const g = c.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, '#d2d6ea');
      g.addColorStop(1, '#b6bbd4');
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 512);
      blotchesLocal(c, R, 26, '#9aa0c0', 0.14);
      blotchesLocal(c, R, 16, '#eef0ff', 0.14);
      for (let i = 0; i < 1800; i++) {
        c.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '40,40,90'},${0.04 + R() * 0.07})`;
        c.fillRect(R() * 512, R() * 512, 1 + R() * 2, 1 + R() * 2);
      }
      // formwork joints and tie holes
      for (const y of [0, 256]) {
        c.fillStyle = 'rgba(40,40,100,0.45)';
        c.fillRect(0, y, 512, 3);
        c.fillStyle = 'rgba(255,255,255,0.4)';
        c.fillRect(0, y + 3, 512, 2);
      }
      for (const [x, y] of [[96, 128], [416, 128], [96, 384], [416, 384]]) {
        c.fillStyle = 'rgba(30,30,80,0.65)';
        c.beginPath();
        c.arc(x, y, 10, 0, TAU);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,0.45)';
        c.beginPath();
        c.arc(x - 1, y + 1, 11, 0.4, 2.8);
        c.lineWidth = 1.6;
        c.strokeStyle = 'rgba(255,255,255,0.45)';
        c.stroke();
      }
      // rust-orange streaks under the tie holes
      for (const x of [96, 416]) {
        const gr = c.createLinearGradient(0, 128, 0, 250);
        gr.addColorStop(0, 'rgba(200,110,60,0.3)');
        gr.addColorStop(1, 'rgba(200,110,60,0)');
        c.fillStyle = gr;
        c.fillRect(x - 4, 128, 8, 130);
        c.fillRect(x - 4, 384, 8, 128);
      }
    }),
  );
  const concBump = own.t(
    canvasTex(512, 512, (c) => {
      const R = rng(32);
      c.fillStyle = '#808080';
      c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2200; i++) {
        const v = R() > 0.5 ? 160 + R() * 80 : 30 + R() * 80;
        c.fillStyle = `rgba(${v},${v},${v},0.5)`;
        c.fillRect(R() * 512, R() * 512, 1 + R() * 3, 1 + R() * 3);
      }
      for (const y of [0, 256]) {
        c.fillStyle = '#303030';
        c.fillRect(0, y, 512, 5);
      }
      for (const [x, y] of [[96, 128], [416, 128], [96, 384], [416, 384]]) {
        c.fillStyle = '#202020';
        c.beginPath();
        c.arc(x, y, 10, 0, TAU);
        c.fill();
      }
    }, false),
  );
  const concMat = own.m(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: concrete, bumpMap: concBump, bumpScale: 2.5, roughness: 0.82, metalness: 0 }));
  const warnTex = own.t(
    canvasTex(128, 64, (c, w, h) => {
      c.fillStyle = '#fff6ee';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#e8261c';
      for (let q = -2; q < 8; q++) {
        c.beginPath();
        c.moveTo(q * 32, h);
        c.lineTo(q * 32 + 16, h);
        c.lineTo(q * 32 + 16 + h, 0);
        c.lineTo(q * 32 + h, 0);
        c.fill();
      }
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.fillRect(0, h - 5, w, 5);
      c.fillStyle = 'rgba(255,255,255,0.3)';
      c.fillRect(0, 0, w, 4);
    }),
  );
  const warnMat = own.m(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: warnTex, roughness: 0.5, metalness: 0.05 }));

  // ---- screen canvases: before and after the split
  const screenTex = (broken: boolean) =>
    own.t(
      canvasTex(512, 256, (c, w, h) => {
        const R = rng(broken ? 71 : 70);
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, broken ? '#2a0c20' : '#082a58');
        g.addColorStop(1, broken ? '#14060f' : '#04153a');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.strokeStyle = broken ? 'rgba(255,90,60,0.18)' : 'rgba(90,220,255,0.16)';
        c.lineWidth = 1;
        for (let x = 0; x <= w; x += 32) {
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x, h);
          c.stroke();
        }
        for (let y = 0; y <= h; y += 32) {
          c.beginPath();
          c.moveTo(0, y);
          c.lineTo(w, y);
          c.stroke();
        }
        c.fillStyle = broken ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.18)';
        for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.6);
        radial(c, w / 2, h * 0.62, 190, [[0, broken ? 'rgba(255,60,40,0.3)' : 'rgba(40,200,255,0.3)'], [1, 'rgba(0,0,0,0)']]);
        c.fillStyle = broken ? '#ff7a5a' : '#6fe8ff';
        c.font = '700 22px Inter, Arial, sans-serif';
        c.textAlign = 'left';
        c.fillText('GLOBAL NETWORK', 22, 36);
        c.textAlign = 'right';
        c.fillStyle = broken ? '#ff4a3a' : '#5dff9a';
        c.fillText(broken ? 'NO SIGNAL' : 'ONLINE', w - 22, 36);
        c.fillStyle = broken ? '#ff4a3a' : '#5dff9a';
        c.beginPath();
        c.arc(w - 22 - (broken ? 138 : 98), 29, 7, 0, TAU);
        c.fill();
        // signal bars
        for (let i = 0; i < 5; i++) {
          c.fillStyle = broken ? (i < 1 ? '#ff4a3a' : 'rgba(255,255,255,0.14)') : '#6fe8ff';
          c.fillRect(24 + i * 14, h - 24 - i * 6, 9, 6 + i * 6);
        }
        c.fillStyle = broken ? '#ff8a6a' : '#9fe6ff';
        c.font = '600 18px Inter, Arial, sans-serif';
        c.textAlign = 'right';
        c.fillText(broken ? 'ERROR 1991-B' : '7,400,000 NODES', w - 22, h - 20);
        if (broken) {
          for (let i = 0; i < 9; i++) {
            c.fillStyle = `rgba(255,${60 + R() * 120},60,${0.25 + R() * 0.3})`;
            c.fillRect(R() * w, R() * h, 30 + R() * 140, 2 + R() * 5);
          }
        }
      }),
    );
  const screenA = own.m(new THREE.MeshStandardMaterial({ map: screenTex(false), emissiveMap: screenTex(false), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.1 }));
  const screenB = own.m(new THREE.MeshStandardMaterial({ map: screenTex(true), emissiveMap: screenTex(true), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.1 }));

  // ---- the segments
  const segs: THREE.Group[] = [];
  const mid = (nSeg - 1) / 2;
  const R = rng(17);
  for (let i = 0; i < nSeg; i++) {
    const g = new THREE.Group();
    g.position.x = (i - mid) * SW;
    mmG.add(g);
    segs.push(g);
    const P = new Parts();
    P.ao = { y0: 0, y1: 60, min: 0.82 };
    const isMid = i === Math.round(mid);
    const w = SW - 10;
    // footing: red/white stripes (the tough bottom band)
    P.add(texBox(SW - 2, 44, D + 12, 128, 64), '#ffffff', warnMat, { p: [0, 22, 0] });
    // body
    if (!isMid) {
      P.add(texBox(w, 244, D, 420, 256), '#ffffff', concMat, { p: [0, 44 + 122, 0] });
      // warning plate on the outer segments: yellow triangle, bolted on
      if (i === 1 || i === nSeg - 2) {
        const tri = new THREE.Shape();
        tri.moveTo(0, 38);
        tri.lineTo(-33, -20);
        tri.lineTo(33, -20);
        tri.closePath();
        P.add(extrude(tri, 4, 2.2, 1, 1), '#15151f', 'satin', { p: [0, 160, FRONT + 2] });
        const tri2 = new THREE.Shape();
        tri2.moveTo(0, 30);
        tri2.lineTo(-26, -14.5);
        tri2.lineTo(26, -14.5);
        tri2.closePath();
        P.add(extrude(tri2, 4, 1.2, 1, 1), '#ffd020', 'satin', { p: [0, 160, FRONT + 5.2] });
        P.add(RB(4.6, 15, 3, 1), '#15151f', 'satin', { p: [0, 163, FRONT + 8.4] });
        P.add(SPH(2.6, 8, 6), '#15151f', 'satin', { p: [0, 148, FRONT + 8] });
      } else {
        // a red stencil bar and three cross-bars: concrete barrier markings
        P.add(RB(w * 0.62, 22, 2, 1), '#e8261c', 'satin', { p: [0, 150, FRONT + 1] });
        P.add(RB(w * 0.62, 6, 2, 1), '#fff6ee', 'satin', { p: [0, 132, FRONT + 1] });
      }
    } else {
      // the middle segment: a steel frame round a lit screen
      P.add(RB(w, 244, D, 3, 2), '#39466a', 'metal', { p: [0, 44 + 122, 0] });
      P.add(RB(w - 30, 200, 8, 4, 2), '#10162c', 'matte', { p: [0, 44 + 122, FRONT + 1] });
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) P.add(SPH(4.5, 8, 6), '#dfe5f2', 'metal', { p: [sx * (w / 2 - 10), 44 + 122 + sy * 112, FRONT + 2], s: [1, 1, 0.6] });
    }
    // steel cap with bolt heads, and posts at the joints
    P.add(RB(SW - 2, 34, D + 14, 5, 2), '#4a5a84', 'metal', { p: [0, 44 + 244 + 17, 0] });
    P.add(RB(SW - 14, 6, D + 6, 2, 1), '#8fa0c8', 'metal', { p: [0, 44 + 244 + 33, 0] });
    for (let b = 0; b < 6; b++) P.add(SPH(3.4, 8, 6), '#dfe5f2', 'metal', { p: [-SW / 2 + 26 + b * ((SW - 52) / 5), 44 + 244 + 17, FRONT + 7], s: [1, 1, 0.6] });
    for (const sx of [-1, 1]) {
      P.add(RB(26, 322, D + 16, 3, 1), '#2e3a5c', 'metal', { p: [sx * (SW / 2 - 4), 161 + 30, 0] });
      P.add(RB(32, 10, D + 24, 2, 1), '#8fa0c8', 'metal', { p: [sx * (SW / 2 - 4), 330, 0] });
      for (let b = 0; b < 4; b++) P.add(SPH(3.2, 8, 6), '#dfe5f2', 'metal', { p: [sx * (SW / 2 - 4), 70 + b * 70, FRONT + 9], s: [1, 1, 0.6] });
    }
    // barbed wire: a coil along the top, two straight strands, barbs
    const yW = 360 - 16;
    const turns = Math.round(SW / 22);
    const pts: [number, number, number][] = [];
    for (let q = 0; q <= turns * 9; q++) {
      const u = q / (turns * 9);
      const an = u * turns * TAU;
      pts.push([-SW / 2 + u * SW, yW + Math.cos(an) * 14, Math.sin(an) * 14]);
    }
    P.add(tube(pts, 1.5, turns * 9, 4), '#aab4cc', 'metal');
    P.rod([-SW / 2, yW - 1, 0], [SW / 2, yW - 1, 0], 1.2, '#aab4cc', 'metal', 4);
    for (let q = 0; q < 7; q++) {
      const bx = -SW / 2 + 14 + q * ((SW - 28) / 6);
      P.add(BOX(1.2, 8, 1.2), '#d8deee', 'metal', { p: [bx, yW + 1, 0], r: [0, 0, 0.7] });
      P.add(BOX(1.2, 8, 1.2), '#d8deee', 'metal', { p: [bx, yW + 1, 0], r: [0.7, 0, -0.7] });
    }
    // little floodlights on the outer posts
    if (i === 0 || i === nSeg - 1) {
      const sx = i === 0 ? -1 : 1;
      P.add(RB(22, 14, 28, 3, 1), '#15151f', 'metal', { p: [sx * (SW / 2 - 4), 344, FRONT + 24], r: [0.5, 0, 0] });
      P.add(RB(16, 9, 5, 2, 1), '#fff4c8', 'gloss', { p: [sx * (SW / 2 - 4), 340, FRONT + 36], r: [0.5, 0, 0] });
    }
    const mesh = P.build(1);
    shadowOn(mesh);
    g.add(mesh);
    if (isMid) {
      const scr = new THREE.Mesh(own.g(new THREE.PlaneGeometry(w - 38, 192)), screenA);
      scr.position.set(0, 44 + 122, FRONT + 5.2);
      scr.name = 'screen';
      g.add(scr);
    }
    void R;
  }
  const midSeg = segs[Math.round(mid)];
  const screen = midSeg.getObjectByName('screen') as THREE.Mesh;
  // ---- the icon: three arcs and a dot, each in two halves (left / right of the vertical axis)
  const iconMatOf = () => own.m(new THREE.MeshStandardMaterial({ color: '#0a2a30', emissive: new THREE.Color('#2ee6ff'), emissiveIntensity: 2.6, roughness: 0.35, metalness: 0.1 }));
  const matL = iconMatOf();
  const matR = iconMatOf();
  const radii: [number, number][] = [[58, 80], [102, 124], [146, 168]];
  const half = (side: 1 | -1, mat: THREE.Material) => {
    const g = new THREE.Group();
    const a0 = side > 0 ? PI * 0.25 : PI * 0.5 + 0.012;
    const a1 = side > 0 ? PI * 0.5 - 0.012 : PI * 0.75;
    for (const [r0, r1] of radii) {
      const geo = own.g(extrude(ringBand(r0, r1, a0, a1), 12, 2.4, 14, 2));
      const m = new THREE.Mesh(geo, mat);
      g.add(m);
    }
    // half a dot
    const s = new THREE.Shape();
    s.absarc(0, 0, 25, side > 0 ? -PI / 2 : PI / 2, side > 0 ? PI / 2 : PI * 1.5, false);
    s.closePath();
    const dot = new THREE.Mesh(own.g(extrude(s, 12, 2.4, 14, 2)), mat);
    dot.position.x = side * 0.012;
    g.add(dot);
    return g;
  };
  const iconL = half(-1, matL);
  const iconR = half(1, matR);
  const icon = new THREE.Group();
  icon.add(iconL, iconR);
  icon.scale.setScalar(0.72);
  icon.position.set(0, 44 + 122 - 84, FRONT + 6 + 6);
  midSeg.add(icon);
  // glow behind the icon, and a light that colours the map in front of the wall
  const haloTex = own.t(canvasTex(128, 128, (c) => radial(c, 64, 64, 62, [[0, 'rgba(255,255,255,0.9)'], [0.35, 'rgba(255,255,255,0.32)'], [1, 'rgba(255,255,255,0)']])));
  haloTex.wrapS = haloTex.wrapT = THREE.ClampToEdgeWrapping;
  const haloMat = own.m(new THREE.MeshBasicMaterial({ map: haloTex, color: '#2ee6ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.8 }));
  const halo = fx(new THREE.Mesh(own.g(new THREE.PlaneGeometry(300, 300)), haloMat), 6);
  halo.position.set(0, 44 + 122 - 20, FRONT + 9);
  midSeg.add(halo);
  // crack across the screen between the halves: a jagged glowing bolt, grown from the middle
  const crackPts: [number, number][] = [[0, 80], [8, 62], [-6, 44], [10, 22], [-8, 2], [6, -22], [-10, -44], [4, -64], [0, -82]];
  const crackShape = (wd: number) => {
    const s = new THREE.Shape();
    crackPts.forEach(([x, y], q) => (q ? s.lineTo(x + wd, y) : s.moveTo(x + wd, y)));
    for (let q = crackPts.length - 1; q >= 0; q--) s.lineTo(crackPts[q][0] - wd, crackPts[q][1]);
    s.closePath();
    return s;
  };
  const crackMat = own.m(new THREE.MeshStandardMaterial({ color: '#2a0a04', emissive: new THREE.Color('#ff7a2a'), emissiveIntensity: 3.0, roughness: 0.5 }));
  const crack = new THREE.Mesh(own.g(new THREE.ShapeGeometry(crackShape(1.6))), crackMat);
  crack.position.set(0, 44 + 122, FRONT + 5.6);
  crack.visible = false;
  midSeg.add(crack);
  const wallLight = new THREE.PointLight('#38e0ff', 0, 1.4, 2);
  wallLight.position.set(0, 0.34, 0.42);
  root.add(wallLight);
  const dust = new Billboards(5 * 5 + 6, false, 8);
  const sparks = new Billboards(20, true, 9);
  root.add(dust.mesh, sparks.mesh);

  const cyan = new THREE.Color('#2ee6ff');
  const hot = new THREE.Color('#ff4a2a');
  const tmpC = new THREE.Color();
  const Dd = Math.max(0.05, o.tUp1 - o.tUp0);
  const maxd = Math.max(1, mid);
  const ease = (x: number) => {
    // ease-out with a small overshoot
    const c1 = 1.9;
    const c3 = c1 + 1;
    const y = clamp01(x) - 1;
    return 1 + c3 * y * y * y + c1 * y * y;
  };
  const yMmScale = 0.001 * k;
  const update = (t: number) => {
    begin(dust, sparks);
    for (let i = 0; i < nSeg; i++) {
      const dd = Math.abs(i - mid) / maxd;
      const t0 = o.tUp0 + dd * 0.45 * Dd;
      const t1 = t0 + 0.55 * Dd;
      const pr = ease(remap(t, t0, t1));
      segs[i].position.y = -(1 - Math.min(1.12, pr)) * 380;
      segs[i].visible = t >= t0 - 0.001;
      // a squash on landing
      const land = t - t1;
      segs[i].scale.y = land > 0 && land < 0.3 ? 1 - 0.035 * Math.exp(-land * 14) * Math.sin(land * 30 + 0.8) : 1;
      // dust ring while it rises and after it lands
      const du = (t - (t0 + 0.2 * Dd)) / 1.4;
      if (du > 0 && du < 1) {
        const Rk = rng(100 + i);
        for (let q = 0; q < 4; q++) {
          const dx = (Rk() - 0.5) * SW * 0.9 * yMmScale * 0.001 * 1000;
          dust.add((i - mid) * SW * yMmScale + dx, 0.01 + du * 0.05, (q % 2 ? 1 : -1) * (0.05 + du * 0.1) * (0.5 + Rk()), (0.05 + 0.15 * Math.sqrt(du)) * (0.7 + Rk() * 0.5), Rk() * 6, 0.9, 0.9, 1.0, 0.38 * (1 - du) * Math.min(1, du * 10), 0);
        }
      }
    }
    // icon: whole and pulsing until tSplit, then it breaks apart, flickering
    const ts = t - o.tSplit;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
    const open = ts > 0 ? easeOutCubic(remap(ts, 0, 0.45)) : 0;
    const flick = ts > 0 ? (hash(Math.floor(t * 24)) > 0.28 || ts < 0.12 ? 1 : 0.1) : 1;
    const flickR = ts > 0 ? (hash(Math.floor(t * 20) + 99) > 0.4 ? 1 : 0.15) : 1;
    const shake = ts > 0 && ts < 0.5 ? Math.sin(ts * 150) * 3 * (1 - ts / 0.5) : 0;
    const sag = ts > 0 ? Math.min(14, ts * ts * 30) : 0;
    iconL.position.set(-open * 50 + shake - (ts > 0 ? noise1(t * 6, 2) * 2 : 0), -sag, 0);
    iconR.position.set(open * 50 - shake + (ts > 0 ? noise1(t * 6, 3) * 2 : 0), -sag * 0.6 - open * 4, 0);
    iconL.rotation.z = open * 0.22 + (ts > 0 ? Math.sin(t * 2.3) * 0.02 : 0);
    iconR.rotation.z = -open * 0.12 + (ts > 0 ? Math.sin(t * 2.9) * 0.02 : 0);
    tmpC.copy(cyan).lerp(hot, smoothstep(0, 0.25, ts));
    matL.emissive.copy(tmpC);
    matR.emissive.copy(tmpC);
    const base = ts > 0 ? 2.2 : 2.3 + pulse * 0.9;
    matL.emissiveIntensity = base * flick;
    matR.emissiveIntensity = base * flickR;
    haloMat.color.copy(tmpC);
    haloMat.opacity = (ts > 0 ? 0.45 : 0.55 + pulse * 0.3) * (0.4 + 0.6 * (flick + flickR) / 2);
    halo.scale.setScalar(ts > 0 ? 0.9 : 1 + pulse * 0.08);
    // the screen swaps to its broken face, which flickers
    screen.material = ts > 0 ? screenB : screenA;
    const sm = screen.material as THREE.MeshStandardMaterial;
    sm.emissiveIntensity = ts > 0 ? 0.55 + 0.45 * flick * flickR : 0.8 + pulse * 0.25;
    crack.visible = ts > 0;
    if (ts > 0) {
      crack.scale.set(1, easeOutCubic(remap(ts, 0, 0.25)), 1);
      crackMat.emissiveIntensity = (2.2 + Math.sin(t * 17) * 0.8) * (0.4 + 0.6 * flick);
    }
    wallLight.color.copy(tmpC);
    wallLight.intensity = t < o.tUp1 - 0.2 ? 0 : (ts > 0 ? 0.07 + 0.07 * flick * flickR : 0.1 + pulse * 0.06);
    // sparks off the crack for half a second
    if (ts > 0 && ts < 0.7) {
      const Rk = rng(303);
      for (let q = 0; q < 12; q++) {
        const sd = ts * (0.5 + Rk());
        const life = 0.25 + Rk() * 0.35;
        const f = 1 - ts / life;
        if (f <= 0) continue;
        const ang = Rk() * TAU;
        const sp = 0.25 + Rk() * 0.5;
        const y0 = (44 + 122 + (Rk() - 0.5) * 140) * yMmScale;
        sparks.add(Math.cos(ang) * sp * sd, y0 + Math.sin(ang) * sp * sd - 1.2 * sd * sd, (FRONT + 18) * yMmScale, 0.02 + 0.025 * f, Rk() * 6, 1.4, 0.7, 0.3, f, 1);
      }
    }
    end(dust, sparks);
  };
  update(-1);
  return {
    group: root,
    update,
    dispose: () => {
      dust.dispose();
      sparks.dispose();
      own.dispose(root);
    },
  };
}
function blotchesLocal(c: CanvasRenderingContext2D, R: () => number, n: number, tone: string, alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = R() * 512;
    const y = R() * 512;
    const r = 30 + R() * 90;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `${tone}${Math.round(alpha * 255 * (0.4 + R() * 0.6)).toString(16).padStart(2, '0')}`);
    g.addColorStop(1, `${tone}00`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

// ================================================================= the red-and-white rocket on its pad
export interface RocketOpts {
  base: [number, number, number]; // the pad's centre on the table
  tLaunch: number; // lift-off (the engines light 1.4 s earlier)
  tEnd: number; // the end of the flight: the rocket is at `apex` metres above the pad
  apex?: number; // default 2.3 m (the ceiling is 2.57 m above the table)
  scale?: number;
}
export function buildRocket(a: unknown, b?: unknown): Prop & { light: THREE.PointLight; heightAt(t: number): number } {
  const o = pick<RocketOpts>(a, b);
  const own = new Own();
  const root = new THREE.Group();
  root.position.set(...o.base);
  root.scale.setScalar(o.scale ?? 1);
  const apex = o.apex ?? 2.3;
  const Dur = Math.max(0.5, o.tEnd - o.tLaunch);
  const IGN = 1.4;
  const heightAt = (t: number) => (t <= o.tLaunch ? 0 : apex * Math.pow(Math.min(1.25, (t - o.tLaunch) / Dur), 2));
  const driftX = (t: number) => (t <= o.tLaunch ? 0 : 0.16 * Math.pow((t - o.tLaunch) / Dur, 2.4));

  // ---------------- the pad (mm)
  const pad = new THREE.Group();
  pad.scale.setScalar(0.001);
  root.add(pad);
  const PP = new Parts();
  PP.ao = { y0: 0, y1: 40, min: 0.8 };
  const hazPad = own.t(
    canvasTex(128, 64, (c, w, h) => {
      c.fillStyle = '#ffd020';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#15151f';
      for (let q = -2; q < 8; q++) {
        c.beginPath();
        c.moveTo(q * 32, h);
        c.lineTo(q * 32 + 16, h);
        c.lineTo(q * 32 + 16 + h, 0);
        c.lineTo(q * 32 + h, 0);
        c.fill();
      }
    }),
  );
  const hazPadMat = own.m(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: hazPad, roughness: 0.5, metalness: 0.2 }));
  PP.add(texBox(270, 10, 270, 128, 64), '#ffffff', hazPadMat, { p: [0, 5, 0] });
  PP.add(RB(246, 20, 246, 4, 2), '#4a5a84', 'metal', { p: [0, 20, 0] });
  PP.add(RB(236, 4, 236, 2, 1), '#7f90b8', 'metal', { p: [0, 32, 0] });
  for (let i = 0; i < 12; i++) {
    const an = (i / 12) * TAU;
    PP.add(SPH(3.6, 8, 6), '#e6ecf8', 'metal', { p: [Math.cos(an) * 112, 33, Math.sin(an) * 112], s: [1, 0.6, 1] });
  }
  // flame trench (dark) and a scorched ring
  PP.add(CYL(48, 52, 3, 32), '#0c0a14', 'matte', { p: [0, 33.5, 0] });
  PP.add(CYL(60, 64, 1.2, 32), '#2a2f48', 'metal', { p: [0, 33, 0] });
  // four hold-down clamps
  for (let i = 0; i < 4; i++) {
    const an = (i / 4) * TAU + PI / 4;
    PP.add(RB(26, 22, 22, 3, 1), '#c4161c', 'satin', { p: [Math.cos(an) * 62, 44, Math.sin(an) * 62], r: [0, -an, 0] });
    PP.add(BOX(8, 8, 8), '#ffd24a', 'brass', { p: [Math.cos(an) * 62, 58, Math.sin(an) * 62] });
  }
  // fuel line from a drum
  PP.add(CYL(26, 26, 52, 20), '#e8eef7', 'satin', { p: [-130, 28, -90], r: [PI / 2, 0, 0.3] });
  PP.add(CYL(26.4, 26.4, 8, 20), '#c4161c', 'satin', { p: [-130, 28, -78], r: [PI / 2, 0, 0.3] });
  PP.add(CYL(26.4, 26.4, 8, 20), '#c4161c', 'satin', { p: [-130, 28, -102], r: [PI / 2, 0, 0.3] });
  PP.add(tube([[-130, 40, -66], [-100, 58, -40], [-70, 46, -12], [-58, 44, 4]], 3.2, 24, 8), '#2b3350', 'rubber');
  // service tower: four posts, braces, a platform and a catwalk
  const tx = 140;
  const tz = -20;
  const TH = 330;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) PP.rod([tx + sx * 16, 30, tz + sz * 16], [tx + sx * 16, TH, tz + sz * 16], 3.4, '#e83222', 'satin', 8);
  for (let k = 0; k < 7; k++) {
    const y0 = 40 + k * 41;
    const y1 = y0 + 41;
    for (const s of [-1, 1]) {
      PP.rod([tx + s * 16, y0, tz + 16], [tx - s * 16, y1, tz + 16], 1.7, '#f4f0e8', 'satin', 6);
      PP.rod([tx + s * 16, y0, tz - 16], [tx - s * 16, y1, tz - 16], 1.7, '#f4f0e8', 'satin', 6);
    }
    PP.add(RB(38, 3, 38, 1, 1), '#f4f0e8', 'satin', { p: [tx, y0, tz] });
  }
  PP.add(RB(52, 6, 52, 2, 1), '#2e3a5c', 'metal', { p: [tx, TH + 4, tz] });
  PP.add(RB(66, 8, 66, 2, 1), '#c4161c', 'satin', { p: [tx, 28, tz] });
  PP.add(SPH(4.2, 10, 8), '#fff2a0', 'gloss', { p: [tx, TH + 12, tz] });
  const padMesh = PP.build(1);
  shadowOn(padMesh);
  pad.add(padMesh);
  // the swing arm: pivots at the tower, reaches to the rocket until just before lift-off
  const armPivot = new THREE.Group();
  armPivot.position.set(tx - 18, 200, tz);
  pad.add(armPivot);
  const AP = new Parts();
  AP.add(RB(86, 9, 14, 2, 1), '#c4161c', 'satin', { p: [-43, 0, 0] });
  AP.add(RB(86, 3, 12, 1, 1), '#f4f0e8', 'satin', { p: [-43, 6, 0] });
  AP.add(RB(18, 12, 20, 3, 1), '#4a5a84', 'metal', { p: [-92, 0, 0] });
  AP.add(CYL(5, 5, 22, 10), '#dfe5f2', 'metal', { p: [0, 0, 0], r: [PI / 2, 0, 0] });
  const armMesh = AP.build(1);
  shadowOn(armMesh);
  armPivot.add(armMesh);

  // ---------------- the rocket (mm; origin: the bottom of the central bell)
  const rk = new THREE.Group();
  root.add(rk);
  const rm = new THREE.Group();
  rm.scale.setScalar(0.001);
  rk.add(rm);
  const RP = new Parts();
  RP.ao = { y0: 0, y1: 90, min: 0.85 };
  const white = '#fffdf6';
  const red = '#e5201c';
  const ogive = (r: number, y0: number, h: number, n = 14) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      pts.push([r * Math.sqrt(Math.max(0, 1 - Math.pow(u, 1.8))), y0 + u * h]);
    }
    return pts;
  };
  // core
  RP.add(lathe([[0, 0], [20, 0], [24, 14], [27, 34], [27, 40]], 24), '#2a2f44', 'metal'); // engine bell
  RP.add(lathe([[0, 40], [30, 40], [34, 52], [34, 70]], 28), '#5a6684', 'metal');
  RP.add(CYL(34, 34, 140, 36), white, 'satin', { p: [0, 140, 0] });
  RP.add(CYL(34.7, 34.7, 14, 36), red, 'gloss', { p: [0, 90, 0] });
  RP.add(CYL(34.7, 34.7, 10, 36), red, 'gloss', { p: [0, 205, 0] });
  RP.add(CYL(34.9, 34.9, 3, 36), '#c0c8d8', 'metal', { p: [0, 150, 0] });
  RP.add(CYL(34.9, 34.9, 3, 36), '#c0c8d8', 'metal', { p: [0, 172, 0] });
  RP.add(lathe([[34, 210], [33.5, 222], [31, 238], [27, 252], [21, 266]], 36), white, 'satin');
  RP.add(lathe(ogive(21, 266, 90).map(([r, y]) => [r, y] as [number, number]), 36), red, 'gloss');
  RP.add(SPH(3.2, 10, 8), '#ffd24a', 'brass', { p: [0, 356, 0] });
  // portholes front and back: gold rim, blue glass
  for (const s of [1, -1]) {
    RP.add(new THREE.TorusGeometry(10, 2.6, 10, 24), '#ffc83a', 'brass', { p: [0, 188, s * 33.6], r: [0, s > 0 ? 0 : PI, 0] });
    RP.add(CYL(9.6, 9.6, 2, 24), '#3a9bff', 'gloss', { p: [0, 188, s * 33.4], r: [PI / 2, 0, 0] });
    RP.add(SPH(4.2, 10, 8), '#bfe6ff', 'gloss', { p: [-3, 191, s * 35.2], s: [1, 1, 0.3] });
  }
  // fins on the core
  const fin = new THREE.Shape();
  fin.moveTo(0, 0);
  fin.lineTo(40, -18);
  fin.lineTo(40, 20);
  fin.lineTo(0, 104);
  fin.closePath();
  for (let i = 0; i < 4; i++) {
    const an = (i / 4) * TAU + PI / 4;
    RP.add(extrude(fin, 5, 1.4, 1, 1), red, 'gloss', { p: [Math.cos(an) * 33, 70, Math.sin(an) * 33], r: [0, -an, 0] });
  }
  // boosters
  const bellPts: [number, THREE.Vector3][] = [];
  for (let i = 0; i < 4; i++) {
    const an = (i / 4) * TAU;
    const bx = Math.cos(an) * 52;
    const bz = Math.sin(an) * 52;
    RP.add(CYL(15, 15, 150, 24), white, 'satin', { p: [bx, 125, bz] });
    RP.add(CYL(15.6, 15.6, 12, 24), red, 'gloss', { p: [bx, 80, bz] });
    RP.add(lathe(ogive(15, 200, 54, 10).map(([r, y]) => [r, y] as [number, number]), 24), red, 'gloss', { p: [bx, 0, bz] });
    RP.add(lathe([[0, 8], [10, 8], [13, 30], [15, 50]], 20), '#2a2f44', 'metal', { p: [bx, 0, bz] });
    RP.add(BOX(8, 6, 14), '#c0c8d8', 'metal', { p: [Math.cos(an) * 40, 190, Math.sin(an) * 40], r: [0, -an, 0] });
    bellPts.push([15, new THREE.Vector3(bx, 8, bz)]);
  }
  const rMesh = RP.build(1);
  shadowOn(rMesh);
  rm.add(rMesh);
  // emblem band: CCCP and a gold star, wrapped on the core's front
  const embTex = own.t(
    canvasTex(512, 128, (c, w, h) => {
      c.fillStyle = '#fffdf6';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#e5201c';
      c.font = '900 84px "Archivo Black", Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('СССР', w / 2, h / 2 + 4);
    }),
  );
  embTex.wrapS = embTex.wrapT = THREE.ClampToEdgeWrapping;
  const embMat = own.m(new THREE.MeshStandardMaterial({ map: embTex, roughness: 0.4, metalness: 0.05 }));
  for (const s of [0, PI]) {
    const emb = new THREE.Mesh(own.g(new THREE.CylinderGeometry(34.3, 34.3, 36, 24, 1, true, -0.62, 1.24)), embMat);
    emb.position.set(0, 122, 0);
    emb.rotation.y = s + PI / 2;
    rm.add(emb);
  }
  // flames: nested cones (additive, not inked), flickering with thrust
  const coneGeo = (rTop: number, h: number, c0: [number, number, number], c1: [number, number, number]) => {
    const g = new THREE.CylinderGeometry(rTop, 0, h, 16, 4, true);
    g.translate(0, -h / 2, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const u = Math.min(1, Math.max(0, -pos.getY(i) / h));
      const k = Math.pow(1 - u, 1.4);
      col[i * 3] = lerp(c1[0], c0[0], k);
      col[i * 3 + 1] = lerp(c1[1], c0[1], k);
      col[i * 3 + 2] = lerp(c1[2], c0[2], k);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  const flameMat = own.m(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
  const outer = new THREE.Group();
  const inner = new THREE.Group();
  const mkFlames = (grp: THREE.Group, scaleR: number, scaleH: number, c0: [number, number, number], c1: [number, number, number]) => {
    const geos: THREE.BufferGeometry[] = [coneGeo(24 * scaleR, 190 * scaleH, c0, c1).translate(0, 4, 0)];
    for (const [, p] of bellPts) geos.push(coneGeo(13 * scaleR, 120 * scaleH, c0, c1).translate(p.x, p.y + 4, p.z));
    const merged = own.g(mergeGeoms(geos));
    const m = fx(new THREE.Mesh(merged, flameMat), 6);
    grp.add(m);
    rm.add(grp);
  };
  mkFlames(outer, 1, 1, [1.4, 0.55, 0.1], [0.6, 0.05, 0.0]);
  mkFlames(inner, 0.55, 0.65, [1.6, 1.5, 1.1], [1.0, 0.55, 0.1]);
  const light = new THREE.PointLight('#ff9a3a', 0, 2.4, 2);
  root.add(light);
  const sootTex = own.t(canvasTex(128, 128, (c) => radial(c, 64, 64, 62, [[0, 'rgba(10,6,20,0.85)'], [0.6, 'rgba(10,6,20,0.4)'], [1, 'rgba(10,6,20,0)']])));
  sootTex.wrapS = sootTex.wrapT = THREE.ClampToEdgeWrapping;
  const sootMat = own.m(new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false, opacity: 0, fog: false }));
  const soot = fx(new THREE.Mesh(own.g(new THREE.PlaneGeometry(0.5, 0.5)), sootMat), 2);
  soot.rotation.x = -PI / 2;
  soot.position.y = 0.0012;
  root.add(soot);
  const smoke = new Billboards(190, false, 8);
  const glow = new Billboards(12, true, 9);
  root.add(smoke.mesh, glow.mesh);

  const T0 = o.tLaunch - IGN;
  const EM = 0.03; // emission step of the trail, s
  const LIFE = 3.2;
  const nozzle = (t: number) => new THREE.Vector3(driftX(t), 0.04 + heightAt(t) + 0.002, 0);
  const update = (t: number) => {
    const tau = t - o.tLaunch;
    const ign = remap(t, T0, o.tLaunch);
    const thrust = t < T0 ? 0 : Math.min(1, 0.25 + ign * 0.75) * (t > o.tEnd + 0.8 ? 0 : 1);
    const fl = 0.8 + 0.2 * Math.sin(t * 61) + 0.1 * Math.sin(t * 97 + 1);
    // the rocket
    const hh = heightAt(t);
    const shake = t >= T0 && t < o.tLaunch + 0.4 ? Math.sin(t * 140) * 0.0006 * ign : 0;
    rk.position.set(driftX(t) + shake, 0.04 + hh, shake * 0.7);
    rk.rotation.set(0, tau > 0 ? tau * 0.9 : 0, tau > 0 ? -0.12 * Math.pow(Math.min(1.2, tau / Dur), 2.4) : 0);
    // the swing arm lets go just before lift-off
    armPivot.rotation.z = -easeInOutCubic(remap(t, o.tLaunch - 0.7, o.tLaunch - 0.15)) * 1.35;
    // the flame
    const spd = Math.min(1, 0.45 + ign * 0.3 + (tau > 0 ? tau / 1.2 : 0));
    const len = thrust * spd * (1 + 0.5 * Math.min(1, Math.max(0, tau) / 2));
    outer.scale.set(1, len * fl * 1.0 + 0.0001, 1);
    inner.scale.set(1, len * (0.9 + 0.2 * Math.sin(t * 83)) + 0.0001, 1);
    outer.visible = inner.visible = thrust > 0.01;
    // light and soot
    const np = nozzle(t);
    light.position.set(np.x, Math.max(0.05, np.y - 0.1), 0.05);
    light.intensity = thrust * (0.4 + 0.2 * fl) * (hh > 0.8 ? Math.max(0.3, 1 - (hh - 0.8) / 2) : 1);
    sootMat.opacity = 0.8 * smoothstep(0, 0.8, t - T0) * (t > T0 ? 1 : 0);
    soot.visible = t > T0;
    // smoke: ground-hugging clouds from ignition, then a trail along the path
    begin(smoke, glow);
    const jMin = Math.max(0, Math.floor((t - LIFE - T0) / EM));
    const jMax = Math.floor((t - T0) / EM);
    for (let j = jMin; j <= jMax; j++) {
      const te = T0 + j * EM;
      if (te > o.tEnd + 0.8) break;
      const age = t - te;
      const Rj = rng(900 + j);
      const u = age / LIFE;
      if (u < 0 || u > 1) continue;
      const hE = heightAt(te);
      const ground = hE < 0.12; // still on the pad
      const th = Math.min(1, 0.25 + remap(te, T0, o.tLaunch) * 0.75);
      if (ground) {
        // billows rolling out across the table
        if (j % 2) continue;
        const ph = Rj() * TAU;
        const reach = 0.34 * (1 - Math.exp(-age * 1.5)) * (0.5 + Rj() * 0.7) * th;
        const sz = (0.07 + 0.2 * Math.sqrt(u)) * (0.8 + Rj() * 0.6) * th;
        const al = 0.55 * Math.pow(1 - u, 1.3) * Math.min(1, age * 8) * th;
        smoke.add(Math.cos(ph) * reach, 0.045 + age * 0.03 + Rj() * 0.03, Math.sin(ph) * reach, sz, Rj() * 6, 1.0, 0.97 - 0.08 * (1 - u), 0.95 - 0.2 * Math.max(0, 1 - age * 2), al, 0);
      } else {
        const wob = 0.02 + 0.1 * u;
        const px = driftX(te) + (Rj() - 0.5) * wob + noise1(te * 3 + j, 4) * 0.02 * age;
        const py = 0.04 + hE - 0.03 + age * 0.05;
        const pz = (Rj() - 0.5) * wob;
        const sz = (0.05 + 0.34 * Math.sqrt(u)) * (0.8 + Rj() * 0.5);
        const al = 0.5 * Math.pow(1 - u, 1.2) * Math.min(1, age * 10);
        const hot = Math.max(0, 1 - age * 2.5);
        smoke.add(px, py, pz, sz, Rj() * 6, 1.0, 0.96 - 0.3 * hot * 0.5, 0.94 - 0.5 * hot, al, 0);
      }
    }
    if (thrust > 0.05) {
      const g = thrust * (0.8 + 0.2 * fl);
      glow.add(np.x, np.y - 0.01, np.z, 0.16 * g + 0.04, 0, 1.0, 0.55, 0.15, 0.85 * g, 2);
      glow.add(np.x, np.y - 0.02, np.z, 0.08 * g + 0.03, 0, 1.3, 1.1, 0.8, 0.9 * g, 2);
      if (tau < 0.6) glow.add(0, 0.06, 0, 0.2 * g, 0, 1.0, 0.5, 0.15, 0.3 * g * (1 - Math.max(0, tau) / 0.6), 2);
    }
    end(smoke, glow);
  };
  update(-10);
  return { group: root, update, light, heightAt, dispose: () => { smoke.dispose(); glow.dispose(); own.dispose(root); } };
}
function mergeGeoms(gs: THREE.BufferGeometry[]) {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let off = 0;
  for (const g of gs) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const c = g.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      col.push(c.getX(i), c.getY(i), c.getZ(i));
    }
    const ix = g.index!;
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off);
    off += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

// ================================================================= the rotating red emergency siren
export interface SirenOpts {
  pos: [number, number, number]; // the lamp's centre (hang it from the ceiling: stem and plate go up from here)
  tOn: number;
  tOff: number;
  /** beam angle below horizontal, radians (default 0.95 = 54 degrees: the sweep crosses the table) */
  tilt?: number;
  /** turns per second (default 0.72) */
  rps?: number;
  /** spot intensity in candela (default 26) */
  power?: number;
  shadows?: boolean;
}
export function buildSiren(a: unknown, b?: unknown): SirenProp {
  const o = pick<SirenOpts>(a, b);
  const own = new Own();
  const root = new THREE.Group();
  root.position.set(...o.pos);
  const tilt = o.tilt ?? 0.95;
  const w = (o.rps ?? 0.72) * TAU;
  const power = o.power ?? 26;
  // fixture (mm)
  const mm = new THREE.Group();
  mm.scale.setScalar(0.001);
  root.add(mm);
  const P = new Parts();
  P.add(RB(190, 14, 190, 6, 2), '#39466a', 'metal', { p: [0, 215, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add(SPH(8, 8, 6), '#dfe5f2', 'metal', { p: [sx * 74, 224, sz * 74], s: [1, 0.6, 1] });
  P.add(CYL(14, 14, 160, 14), '#c0c8d8', 'metal', { p: [0, 128, 0] });
  P.add(CYL(30, 30, 10, 20), '#2a3350', 'metal', { p: [0, 200, 0] });
  P.add(CYL(64, 70, 24, 32), '#e8eef7', 'satin', { p: [0, 40, 0] });
  P.add(CYL(72, 72, 8, 32), '#e83222', 'gloss', { p: [0, 24, 0] });
  P.add(CYL(72, 72, 8, 32), '#ffd020', 'gloss', { p: [0, 60, 0] });
  for (let i = 0; i < 6; i++) {
    const an = (i / 6) * TAU;
    P.add(RB(8, 78, 8, 2, 1), '#c0c8d8', 'metal', { p: [Math.cos(an) * 66, 5, Math.sin(an) * 66] }); // cage bars
  }
  P.add(new THREE.TorusGeometry(66, 3.4, 8, 32), '#c0c8d8', 'metal', { p: [0, -34, 0], r: [PI / 2, 0, 0] });
  const fm = P.build(1);
  shadowOn(fm, false, false);
  mm.add(fm);
  // the red dome (emissive, pulses with the beam) and a spinning reflector + bulb inside
  const domeMat = own.m(new THREE.MeshStandardMaterial({ color: '#c01810', emissive: new THREE.Color('#ff0a04'), emissiveIntensity: 0, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.94 }));
  const dome = new THREE.Mesh(own.g(new THREE.SphereGeometry(60, 28, 18, 0, TAU, PI / 2, PI / 2)), domeMat);
  dome.position.y = 0;
  mm.add(dome);
  const spin = new THREE.Group();
  mm.add(spin);
  const SP = new Parts();
  SP.add(lathe([[0, -8], [18, -6], [34, 4], [40, 16], [36, 18], [28, 8], [10, 0], [0, 0]].map(([r, y]) => [r, y] as [number, number]), 20), '#e8eef7', 'metal', { r: [0, 0, 0] });
  const rf = SP.build(1);
  rf.rotation.set(PI / 2 + 0.0, 0, 0);
  rf.position.set(0, -10, 12);
  spin.add(rf);
  const bulbMat = own.m(new THREE.MeshBasicMaterial({ color: '#ffd0c0' }));
  const bulb = new THREE.Mesh(own.g(new THREE.SphereGeometry(10, 12, 8)), bulbMat);
  bulb.position.set(0, -8, 0);
  mm.add(bulb);
  // the beam: a SpotLight in a pivot that turns about the vertical axis
  const pivot = new THREE.Group();
  root.add(pivot);
  const light = new THREE.SpotLight('#ff1a1a', 0, 0, 0.5, 0.3, 1.2);
  light.castShadow = o.shadows ?? true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 0.25;
  light.shadow.camera.far = 14;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.02;
  pivot.add(light);
  light.position.set(0, -0.02, 0);
  light.target.position.set(0, -Math.sin(tilt) * 5, Math.cos(tilt) * 5);
  pivot.add(light.target);
  const fill = new THREE.PointLight('#ff2a2a', 0, 9, 1.5);
  fill.position.set(0, -0.12, 0);
  root.add(fill);
  // visible beam: an additive cone along the spot, faded along its length (colour pass only)
  const L = 4.5;
  const R0 = Math.tan(0.5) * L * 0.85;
  const cg = new THREE.CylinderGeometry(0, R0, L, 28, 6, true);
  cg.translate(0, -L / 2, 0);
  {
    const pos = cg.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const u = clamp01(-pos.getY(i) / L);
      const k = Math.pow(1 - u, 1.5) * (u < 0.04 ? u / 0.04 : 1);
      col[i * 3] = 0.85 * k;
      col[i * 3 + 1] = 0.05 * k;
      col[i * 3 + 2] = 0.04 * k;
    }
    cg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const coneMat = own.m(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, opacity: 0.25 }));
  const cone = fx(new THREE.Mesh(own.g(cg), coneMat), 5);
  cone.rotation.x = tilt - PI / 2;
  pivot.add(cone);
  const glow = new Billboards(3, true, 9);
  root.add(glow.mesh);
  let lvl = 0;
  const update = (t: number) => {
    const on = smoothstep(o.tOn, o.tOn + 0.22, t) * (1 - smoothstep(o.tOff - 0.3, o.tOff, t));
    // a short stutter as the mains kick in
    const st = t - o.tOn;
    const stut = st > 0 && st < 0.3 ? (hash(Math.floor(st * 40)) > 0.45 ? 1 : 0.25) : 1;
    lvl = on * stut;
    const ph = w * (t - o.tOn) + 0.4;
    pivot.rotation.y = ph;
    spin.rotation.y = -ph;
    const pulse = 0.88 + 0.12 * Math.sin(t * 46);
    light.intensity = lvl * power * pulse;
    light.visible = lvl > 0.001;
    fill.intensity = lvl * 0.9;
    domeMat.emissiveIntensity = 0.1 + lvl * 1.1 * pulse;
    bulbMat.color.setRGB(1, 0.35 + 0.65 * lvl, 0.3 + 0.5 * lvl);
    coneMat.opacity = 0.3 * lvl;
    cone.visible = lvl > 0.01;
    begin(glow);
    glow.add(0, -0.03, 0, 0.5 * (0.7 + 0.3 * pulse), 0, 1.0, 0.08, 0.05, 0.9 * lvl, 2);
    end(glow);
  };
  update(-10);
  return { group: root, update, light, fill, level: () => lvl, dispose: () => { glow.dispose(); own.dispose(root); } };
}
