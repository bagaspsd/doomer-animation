// Kit for props.ts: the parts bag and geometry helpers.
// The set dressing: every small prop of the bunker, modelled properly (rounded and bevelled forms, lathes, tubes, merged
// geometry with baked vertex colours and a touch of baked ambient occlusion) instead of stacked primitives.
// Everything is built in millimetres inside a Parts bag and baked to metres when the bag is built, so every builder hands
// back a plain THREE.Group in world units (x right, y up, +z towards the viewer) that film.ts can move and animate.
// Static geometry is merged to a handful of meshes per prop (software GL friendly); only the things the film animates
// (handset, flag fade, radar canvas) are kept apart.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../engine/util';

// ---------------------------------------------------------------- shared materials (vertex coloured, so one material serves every colour)
const MAT_DEFS = {
  matte: { roughness: 0.62, metalness: 0 },
  satin: { roughness: 0.42, metalness: 0.08 },
  gloss: { roughness: 0.2, metalness: 0.05 },
  metal: { roughness: 0.34, metalness: 0.55 },
  brass: { roughness: 0.3, metalness: 0.7 },
  rubber: { roughness: 0.9, metalness: 0 },
  cloth: { roughness: 0.92, metalness: 0 },
} as const;
export type MatKey = keyof typeof MAT_DEFS;
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function sharedMat(k: MatKey) {
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, ...MAT_DEFS[k] });
    matCache.set(k, m);
  }
  return m;
}

// ---------------------------------------------------------------- the parts bag
export interface Place {
  p?: [number, number, number];
  r?: [number, number, number];
  s?: number | [number, number, number];
}
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();
function placeMatrix(pl?: Place, out = new THREE.Matrix4()) {
  if (!pl) return out.identity();
  const s = pl.s === undefined ? [1, 1, 1] : typeof pl.s === 'number' ? [pl.s, pl.s, pl.s] : pl.s;
  tmpE.set(pl.r?.[0] ?? 0, pl.r?.[1] ?? 0, pl.r?.[2] ?? 0);
  tmpQ.setFromEuler(tmpE);
  return out.compose(new THREE.Vector3(...(pl.p ?? [0, 0, 0])), tmpQ, new THREE.Vector3(s[0], s[1], s[2]));
}

export class Parts {
  private bins = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private stack: THREE.Matrix4[] = [];
  /** baked ambient occlusion: darken towards the bottom of the model (y in model units) */
  ao: { y0: number; y1: number; min: number } | null = null;
  /** baked occlusion from a custom function of the model-space position (1 = lit) */
  aoFn: ((x: number, y: number, z: number) => number) | null = null;

  /** Everything added inside f is placed relative to `at`. */
  group(at: Place, f: () => void) {
    this.stack.push(placeMatrix(at));
    f();
    this.stack.pop();
  }

  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, mat: MatKey | THREE.Material = 'matte', at?: Place) {
    let geo = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((geo.attributes.position.count) * 2), 2));
    const m = placeMatrix(at, tmpM.clone());
    for (let i = this.stack.length - 1; i >= 0; i--) m.premultiply(this.stack[i]);
    geo.applyMatrix4(m);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    tmpC.set(color);
    for (let i = 0; i < pos.count; i++) {
      let k = 1;
      if (this.ao) k *= THREE.MathUtils.lerp(this.ao.min, 1, THREE.MathUtils.smoothstep(pos.getY(i), this.ao.y0, this.ao.y1));
      if (this.aoFn) k *= this.aoFn(pos.getX(i), pos.getY(i), pos.getZ(i));
      col[i * 3] = tmpC.r * k;
      col[i * 3 + 1] = tmpC.g * k;
      col[i * 3 + 2] = tmpC.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const material = typeof mat === 'string' ? sharedMat(mat) : mat;
    const key = material.uuid;
    let bin = this.bins.get(key);
    if (!bin) {
      bin = { mat: material, geos: [] };
      this.bins.set(key, bin);
    }
    bin.geos.push(geo);
    return geo;
  }

  /** A cylinder (or cone) from point a to point b. */
  rod(a: [number, number, number], b: [number, number, number], r: number, color: THREE.ColorRepresentation, mat: MatKey | THREE.Material = 'metal', seg = 12, r2 = r) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    const m = new THREE.Matrix4().compose(va.clone().add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    const e = new THREE.Euler().setFromQuaternion(q);
    return this.add(new THREE.CylinderGeometry(r2, r, len, seg), color, mat, { p: [m.elements[12], m.elements[13], m.elements[14]], r: [e.x, e.y, e.z] });
  }

  /** Merge each material's geometry into one mesh, bake the model units to metres (default mm), return a group. */
  build(unit = 0.001): THREE.Group {
    const out = new THREE.Group();
    for (const { mat, geos } of this.bins.values()) {
      const g = mergeGeometries(geos, false)!;
      g.scale(unit, unit, unit);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      out.add(mesh);
      for (const x of geos) x.dispose();
    }
    return out;
  }
}

// ---------------------------------------------------------------- small geometry helpers (model units)
export const RB = (w: number, h: number, d: number, r = 0.8, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
export const BOX = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const CYL = (rt: number, rb: number, h: number, seg = 24) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const SPH = (r: number, ws = 20, hs = 14) => new THREE.SphereGeometry(r, ws, hs);

/** A lathe from [radius, y] pairs (profile around the y axis); smooth normals come from the lathe itself. */
export function lathe(pts: [number, number][], seg = 32) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}
/** A lathe of a rounded-corner profile helper: arc from angle a0 to a1 around (cx, cy) with radius r. */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number, n = 6): [number, number][] {
  const o: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return o;
}
/** A closed 2D outline with rounded corners (rounded rectangle) as a Shape. */
export function roundRectShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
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
/** Extrude a shape along +z (centred on z = 0) with a soft bevel. */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0.6, curveSeg = 10, bevelSeg = 2) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: bevelSeg, curveSegments: curveSeg });
  g.translate(0, 0, -depth / 2);
  return g;
}
export function star(rOut: number, rIn: number, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 ? rIn : rOut;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}
/** A tube along a list of points (Catmull-Rom). */
export function tube(pts: [number, number, number][], r: number, segs = 48, radial = 8, closed = false) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
  return new THREE.TubeGeometry(c, segs, r, radial, closed);
}
/** A helix (coil cord, spring) along the x axis from x0 to x1. */
export function helixPoints(x0: number, x1: number, r: number, turns: number, perTurn = 10): [number, number, number][] {
  const n = Math.round(turns * perTurn);
  const o: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * turns * Math.PI * 2;
    o.push([x0 + (x1 - x0) * t, Math.cos(a) * r, Math.sin(a) * r]);
  }
  return o;
}

/** Canvas textures for the props (deterministic). */
export function propCanvas(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A soft blob shadow on the table under a miniature (contact shadow), width x depth in metres. */
let blobTex: THREE.CanvasTexture | null = null;
export function blobShadow(w: number, d: number, strength = 0.5) {
  if (!blobTex) {
    blobTex = propCanvas(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }, false);
  }
  const m = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: strength, depthWrite: false, color: '#10082a' });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
  o.rotation.x = -Math.PI / 2;
  o.position.y = 0.00015;
  o.layers.set(1); // colour pass only: layer 0 is the ink/normal pass, which must not see a soft shadow
  return o;
}
