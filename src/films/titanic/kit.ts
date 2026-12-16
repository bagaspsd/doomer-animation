// Small helpers shared by the Titanic film's scenes: flat-shaded materials, boxes and cylinders, a sky dome, the sea, ice, text sprites.
import * as THREE from 'three';
import { facetPatches, flatNormalMaterial, localCelIceMaterial } from '../../engine/kit/celice';
import { noise1 } from '../../engine/util';

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** flat-shaded standard material (cel look: the film's ink pass draws the outlines) */
export function mat(color: string | number, o: { rough?: number; metal?: number; emissive?: string | number; ei?: number; flat?: boolean; vc?: boolean; opacity?: number } = {}) {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: o.rough ?? 0.72,
    metalness: o.metal ?? 0.0,
    flatShading: o.flat ?? true,
    vertexColors: o.vc ?? false,
  });
  if (o.emissive !== undefined) {
    m.emissive = new THREE.Color(o.emissive);
    m.emissiveIntensity = o.ei ?? 1;
  }
  if (o.opacity !== undefined && o.opacity < 1) {
    m.transparent = true;
    m.opacity = o.opacity;
    m.depthWrite = false;
  }
  return m;
}

export function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  parent?.add(o);
  return o;
}
export function cyl(rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 16, parent?: THREE.Object3D) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  parent?.add(o);
  return o;
}
export function sph(r: number, m: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D, w = 14, h = 10) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, w, h), m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  parent?.add(o);
  return o;
}
export function tor(R: number, r: number, m: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D, seg = 20) {
  const o = new THREE.Mesh(new THREE.TorusGeometry(R, r, 10, seg), m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  parent?.add(o);
  return o;
}

/** a mesh the ink pass should treat as one flat surface (no facet lines): water, sky, light shafts */
const FLAT_N = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
export function noInk(o: THREE.Mesh) {
  o.userData.normalMaterial = FLAT_N;
  return o;
}

/** a gradient sky dome (layer 1: never in the ink pass), follows the camera; colours set per shot */
export function makeSky() {
  const uniforms = { uTop: { value: new THREE.Color('#2a6fe0') }, uHor: { value: new THREE.Color('#ffd1a3') }, uBot: { value: new THREE.Color('#1a3a7a') }, uSun: { value: new THREE.Vector3(0, 0.1, 1) }, uSunCol: { value: new THREE.Color('#fff2c0') }, uSunSize: { value: 0.0 }, uStars: { value: 0 } };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(500, 24, 16),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uBot; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uSunSize; uniform float uStars; varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        void main(){
          float y = vP.y;
          vec3 c = y > 0.0 ? mix(uHor, uTop, pow(clamp(y,0.0,1.0), 0.55)) : mix(uHor, uBot, pow(clamp(-y,0.0,1.0), 0.6));
          float d = distance(normalize(vP), normalize(uSun));
          if (uSunSize > 0.0) { c = mix(c, uSunCol, smoothstep(uSunSize * 1.08, uSunSize * 0.96, d)); c += uSunCol * 0.35 * smoothstep(uSunSize * 5.0, uSunSize, d); }
          if (uStars > 0.0 && y > 0.05) { vec2 g = floor(vP.xz / (y + 0.4) * 60.0); float s = step(0.985, h(g)); c += vec3(s) * uStars * smoothstep(0.05, 0.5, y); }
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  mesh.layers.set(1);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/** the sea: a big grid of flat facets, waves a pure function of t, white caps by vertex colour */
export function makeSea(size: number, seg: number, deep: string, light: string, foam = '#ffffff') {
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const n = geo.attributes.position.count;
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const base = (geo.attributes.position.array as Float32Array).slice();
  const m = mat('#ffffff', { vc: true, rough: 0.55, flat: true });
  const mesh = new THREE.Mesh(geo, m);
  mesh.receiveShadow = true;
  noInk(mesh);
  const cd = new THREE.Color(deep);
  const cl = new THREE.Color(light);
  const cf = new THREE.Color(foam);
  const c = new THREE.Color();
  const amp = { v: 0.55 };
  const H = (x: number, z: number, t: number) => amp.v * (Math.sin(x * 0.11 + t * 0.9) * 0.55 + Math.sin(z * 0.08 - t * 0.7 + x * 0.03) * 0.45 + Math.sin((x + z) * 0.23 + t * 1.6) * 0.2);
  return {
    mesh,
    amp,
    height: H,
    update(t: number, cx: number, cz: number) {
      mesh.position.set(Math.round(cx / 10) * 10, 0, Math.round(cz / 10) * 10);
      const p = geo.attributes.position.array as Float32Array;
      const col = geo.attributes.color.array as Float32Array;
      for (let i = 0; i < n; i++) {
        const x = base[i * 3] + mesh.position.x;
        const z = base[i * 3 + 2] + mesh.position.z;
        const h = H(x, z, t);
        p[i * 3 + 1] = h;
        const k = Math.min(1, Math.max(0, (h / amp.v + 0.8) / 1.6));
        c.copy(cd).lerp(cl, k * 0.9);
        if (h / amp.v > 0.62) c.lerp(cf, Math.min(1, (h / amp.v - 0.62) * 3));
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}

/** a faceted iceberg: a stretched, noise-pushed icosahedron with a snow top and blue shadow side */
export function makeIce(radius: number, sx: number, sy: number, sz: number, seed: number, detail = 1) {
  const g0 = new THREE.IcosahedronGeometry(radius, detail);
  const p = g0.attributes.position;
  const r = rng(seed);
  const jit = new Map<string, number>();
  const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = key(x, y, z);
    if (!jit.has(k)) jit.set(k, 0.8 + r() * 0.4);
    const j = jit.get(k)!;
    p.setXYZ(i, x * j * sx, y * j * sy, z * j * sz);
  }
  // physical low-poly ice: planar facet patches, one tone per patch, ink along the patch borders only (see engine/kit/celice.ts)
  const g = facetPatches(g0, { angle: detail <= 1 ? 40 : 22, minArea: detail <= 1 ? 0.05 : 0.01 });
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, localCelIceMaterial({ snow: 0.55, snowY: radius * sy * 0.15, height: radius * sy, inkPx: 4.5 }));
  m.userData.normalMaterial = flatNormalMaterial();
  m.castShadow = true;
  m.receiveShadow = false;
  return m;
}

/** a text label on a transparent plane (sprites for the in-world callouts) */
export function textPlane(text: string, w: number, h: number, o: { color?: string; stroke?: string; font?: string; bg?: string } = {}) {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = Math.round((1024 * h) / w);
  const c = cv.getContext('2d')!;
  if (o.bg) {
    c.fillStyle = o.bg;
    c.beginPath();
    c.roundRect(8, 8, cv.width - 16, cv.height - 16, 40);
    c.fill();
    c.strokeStyle = '#111';
    c.lineWidth = 16;
    c.stroke();
  }
  c.font = o.font ?? `900 ${Math.round(cv.height * 0.6)}px CapSans, Inter, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 22;
  c.strokeStyle = o.stroke ?? '#111';
  c.strokeText(text, cv.width / 2, cv.height / 2 + 6);
  c.fillStyle = o.color ?? '#fff';
  c.fillText(text, cv.width / 2, cv.height / 2 + 6);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.layers.set(1);
  return mesh;
}

export { noise1 };
