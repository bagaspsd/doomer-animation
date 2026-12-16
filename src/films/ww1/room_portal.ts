// TIME PORTAL: a physical glowing gateway (torus ring + rune blocks + swirling emissive vortex shader layers + 3D spark points + a pulsing coloured
// point light + a light pool on the floor). Everything is a PURE FUNCTION of t (no state between frames):
//   const s = portalOpen(t0, t, { openDur: 0.8, hold: 3, closeDur: 0.6, mode: 'in' });   // { amp, scale, flash, closing, mode }
//   portal.apply(t, s);    // poses every part for time t (call every frame, before core.view)
// mode 'in'  : the zap INTO the past: the vortex pulls sparks inward (spiral sucks into the centre).
// mode 'out' : the return zap: a flash at the opening, sparks burst outward, the vortex spins the other way, a bright rim pulse; a character can step out.
import * as THREE from 'three';
import { easeInCubic, smoothstep } from '../../engine/util';
import { glow } from '../../engine/kit/interiors_geo';

export type PortalMode = 'in' | 'out';
export interface PortalTiming {
  /** seconds the portal takes to open (eased, ~0.8) */
  openDur?: number;
  /** seconds it stays fully open (default: forever) */
  hold?: number;
  /** seconds it takes to close */
  closeDur?: number;
  mode?: PortalMode;
}
export interface PortalState {
  /** 0..1 brightness / presence (0 = nothing visible) */
  amp: number;
  /** size multiplier (a damped spring on opening: ~6 % overshoot, then 1; shrinks on closing) */
  scale: number;
  /** 0..1 flash at the moment of opening (light spike + rim pulse) */
  flash: number;
  closing: boolean;
  mode: PortalMode;
}
/** The portal's opening/closing as a pure function of time. t0 = the moment it starts opening (e.g. the watch tap). */
export function portalOpen(t0: number, t: number, o: PortalTiming = {}): PortalState {
  const od = o.openDur ?? 0.8, hold = o.hold ?? 1e9, cd = o.closeDur ?? 0.6, mode = o.mode ?? 'in';
  const u = (t - t0) / od;
  if (u <= 0) return { amp: 0, scale: 0, flash: 0, closing: false, mode };
  const tc = t0 + od + hold;
  if (t >= tc) {
    const v = (t - tc) / cd;
    if (v >= 1) return { amp: 0, scale: 0, flash: 0, closing: true, mode };
    return { amp: 1 - easeInCubic(v), scale: 1 - v * v * (3 - 2 * v) * 0.92, flash: 0, closing: true, mode };
  }
  if (u >= 1) return { amp: 1, scale: 1, flash: 0, closing: false, mode };
  // damped spring 0 -> 1 (decay 8, 9 rad/s: zeta 0.66, ~6 % overshoot); brightness leads with a smoothstep
  const sp = 1 - Math.exp(-8 * u) * (Math.cos(9 * u) + (8 / 9) * Math.sin(9 * u));
  return { amp: smoothstep(0, 0.7, u), scale: Math.max(0, sp), flash: Math.exp(-5 * u), closing: false, mode };
}

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime, uAmp, uDir, uMode, uFlash;
uniform vec3 uCore, uMid, uOuter, uDeep;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main(){
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);
  float tt = uTime * uDir;
  // logarithmic spiral arms, distorted by slow noise so they swirl rather than rotate rigidly
  float wob = vnoise(p * 2.6 + vec2(tt * 0.5, -tt * 0.4)) - 0.5;
  float sp = a * 3.0 + 6.5 * pow(r, 0.6) - tt * 2.4 + wob * 1.6;
  float arms = 0.5 + 0.5 * sin(sp);
  float arms2 = 0.5 + 0.5 * sin(a * 5.0 - 9.0 * pow(r, 0.5) + tt * 3.1 + wob * 2.0);
  float ripple = 0.5 + 0.5 * sin(r * 16.0 - tt * 5.0 + wob * 4.0);
  float v = clamp(arms * 0.62 + arms2 * 0.22 + ripple * 0.16, 0.0, 1.0);
  if (uMode > 0.5) {
    // overlay layer: thin bright streak lines only, additive
    float line = smoothstep(0.86, 0.96, arms) + 0.6 * smoothstep(0.9, 0.98, arms2);
    float fade = smoothstep(0.0, 0.18, r) * (1.0 - smoothstep(0.82, 1.0, r));
    vec3 c = mix(uMid, uCore, smoothstep(0.7, 1.0, line)) * line * fade * 1.6;
    gl_FragColor = vec4(c * uAmp, 1.0);
    return;
  }
  // base layer: cel-banded colour ramp, deep indigo troughs -> violet -> cyan ridges -> white-hot core
  float band = floor(v * 4.0 + 0.5) / 4.0;
  vec3 col = mix(uDeep, uOuter, smoothstep(0.0, 0.5, band));
  col = mix(col, uMid, smoothstep(0.45, 0.9, band));
  float core = 1.0 - smoothstep(0.0, 0.42, r);
  col = mix(col, uCore, core * core * 0.9);
  float rim = smoothstep(0.78, 1.0, r);
  col = mix(col, uOuter * 1.4, rim * 0.5);
  col *= 0.55 + 0.9 * core + uFlash * 1.2;
  gl_FragColor = vec4(col * (0.35 + 0.65 * uAmp), 1.0);
}`;

const N_SPARK = 170;
const hashf = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export interface Portal {
  /** add this to the scene (not under Room.group: Room.finalize() bakes that). Local frame: ring in the XY plane facing +z, centre at the origin. */
  group: THREE.Group;
  radius: number;
  light: THREE.PointLight;
  apply(t: number, s: PortalState): void;
}
export function buildPortal(o: { radius?: number; centreY?: number } = {}): Portal {
  const R = o.radius ?? 0.9, CY = o.centreY ?? R + 0.12;
  const group = new THREE.Group();
  const inner = new THREE.Group(); // scaled by the opening spring
  group.add(inner);
  const noInkN = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
  const flat = <T extends THREE.Mesh>(m: T) => { m.userData.normalMaterial = noInkN; m.castShadow = false; m.receiveShadow = false; return m; };
  // ---- the ring (a physical torus, emissive cyan, with a thinner violet one inside) and 14 rune blocks around it
  const ringMat = new THREE.MeshStandardMaterial({ color: '#0b2a3a', emissive: new THREE.Color('#41dcff'), emissiveIntensity: 2.6, roughness: 0.4 });
  const ring = flat(new THREE.Mesh(new THREE.TorusGeometry(R, 0.055, 14, 72), ringMat));
  inner.add(ring);
  const ring2Mat = new THREE.MeshStandardMaterial({ color: '#1a0f4a', emissive: new THREE.Color('#9b6bff'), emissiveIntensity: 2.4, roughness: 0.4 });
  const ring2 = flat(new THREE.Mesh(new THREE.TorusGeometry(R * 0.94, 0.028, 12, 72), ring2Mat));
  ring2.position.z = 0.03; inner.add(ring2);
  const runeMat = new THREE.MeshStandardMaterial({ color: '#122046', emissive: new THREE.Color('#7fe9ff'), emissiveIntensity: 1.8, roughness: 0.5 });
  const runes = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const b = flat(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.1), runeMat));
    b.position.set(Math.cos(a) * (R + 0.062), Math.sin(a) * (R + 0.062), 0);
    b.rotation.z = a + Math.PI / 2;
    runes.add(b);
  }
  inner.add(runes);
  // a docking pad on the floor + a post holding the ring (physical, so the gateway is not floating)
  const padMat = new THREE.MeshStandardMaterial({ color: '#2a2a40', roughness: 0.5, metalness: 0.3 });
  const pad = flat(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.05, 32), padMat)); pad.position.set(0, -CY + 0.025, 0.0); group.add(pad);
  const padRim = flat(new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.012, 8, 40), new THREE.MeshStandardMaterial({ color: '#0b2a3a', emissive: new THREE.Color('#41dcff'), emissiveIntensity: 2.0 }))); padRim.rotation.x = Math.PI / 2; padRim.position.set(0, -CY + 0.052, 0); group.add(padRim);
  const post = flat(new THREE.Mesh(new THREE.BoxGeometry(0.09, CY - R - 0.05 + 0.02, 0.07), padMat)); post.position.set(0, (-CY + 0.05 + (-R - 0.04)) / 2, 0); group.add(post);
  // ---- the vortex: a base disc (opaque, cel-banded spiral) + an additive streak layer turning the other way
  const mk = (mode: number, dir: number) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAmp: { value: 0 }, uDir: { value: dir }, uMode: { value: mode }, uFlash: { value: 0 }, uCore: { value: new THREE.Color('#e8fbff') }, uMid: { value: new THREE.Color('#2fd0ff') }, uOuter: { value: new THREE.Color('#7a4bff') }, uDeep: { value: new THREE.Color('#150a44') } },
    ...(mode ? { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } : {}),
  });
  const baseMat = mk(0, 1), overMat = mk(1, -1.3);
  const disc = flat(new THREE.Mesh(new THREE.CircleGeometry(R * 0.97, 96), baseMat));
  disc.position.z = -0.01; inner.add(disc);
  const over = flat(new THREE.Mesh(new THREE.CircleGeometry(R * 0.97, 96), overMat));
  over.position.z = 0.012; over.layers.set(1); inner.add(over); // additive streaks: layer 1 (not in the ink pass)
  // ---- sparks: 3D points around the ring (positions are a function of t)
  const pos = new Float32Array(N_SPARK * 3), col = new Float32Array(N_SPARK * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.35, 'rgba(255,255,255,0.8)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const pm = new THREE.PointsMaterial({ size: 0.055, map: dot, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, opacity: 1 });
  const sparks = new THREE.Points(geo, pm);
  sparks.layers.set(1); sparks.frustumCulled = false;
  group.add(sparks);
  // ---- light: a pulsing point light (cyan <-> violet), a halo behind the ring, a pool of light on the floor under it
  const light = new THREE.PointLight('#5ae0ff', 0, 8, 1.6);
  light.position.set(0, 0, 0.7);
  group.add(light);
  const halo = glow('#5ae0ff', R * 4.2, 0.0, 0, 0, -0.05, group);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,0.9)'); q.addColorStop(0.5, 'rgba(255,255,255,0.28)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(), color: new THREE.Color('#5ae0ff'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  pool.layers.set(1); pool.rotation.x = -Math.PI / 2; group.add(pool);
  group.visible = false;

  const cyan = new THREE.Color('#5ae0ff'), violet = new THREE.Color('#9b6bff'), tmp = new THREE.Color();
  const apply = (t: number, s: PortalState) => {
    group.visible = s.amp > 0.002;
    if (!group.visible) { light.intensity = 0; return; }
    const out = s.mode === 'out';
    inner.scale.setScalar(Math.max(0.001, s.scale));
    runes.rotation.z = t * 0.35 * (out ? -1 : 1);
    ring2.rotation.z = -t * 0.6;
    baseMat.uniforms.uTime.value = t; overMat.uniforms.uTime.value = t;
    baseMat.uniforms.uDir.value = out ? -1 : 1; overMat.uniforms.uDir.value = out ? 1.3 : -1.3;
    for (const m of [baseMat, overMat]) { m.uniforms.uAmp.value = s.amp; m.uniforms.uFlash.value = s.flash; }
    ringMat.emissiveIntensity = (2.2 + 0.5 * Math.sin(t * 6)) * s.amp + s.flash * 3;
    ring2Mat.emissiveIntensity = (2.0 + 0.5 * Math.sin(t * 5 + 1)) * s.amp + s.flash * 2;
    runeMat.emissiveIntensity = (1.2 + 0.6 * Math.sin(t * 8)) * s.amp;
    // sparks
    const p = geo.attributes.position as THREE.BufferAttribute, c = geo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < N_SPARK; i++) {
      const h0 = hashf(i + 1), h1 = hashf(i * 3.1 + 7), h2 = hashf(i * 5.7 + 13), h3 = hashf(i * 1.3 + 29);
      const life = 1.2 + h1 * 1.4;
      const ph = (t / life + h0) % 1; // 0..1 along the spark's life
      const a0 = h2 * Math.PI * 2;
      let rr: number, ang: number, zz: number;
      if (out) { rr = R * (0.15 + ph * (1.0 + 0.6 * h3)) * (1 + 0.8 * s.flash); ang = a0 + ph * 1.2 * (h1 - 0.5) * 4; zz = (0.1 + ph * 0.9) * (0.4 + h3); }
      else { rr = R * (1.25 - ph * 1.15) + 0.04; ang = a0 + (1 - rr / R) * 3.6 + t * 0.4; zz = (1 - ph) * 0.35 * (h3 - 0.3); }
      p.setXYZ(i, Math.cos(ang) * rr * s.scale, Math.sin(ang) * rr * s.scale, zz);
      const k = (out ? 1 - ph * 0.6 : 0.4 + ph * 0.8) * s.amp * (0.5 + h3);
      tmp.copy(h1 > 0.5 ? cyan : violet).multiplyScalar(1.6 * k);
      c.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    p.needsUpdate = true; c.needsUpdate = true;
    // light: colour pulse between cyan and violet, a spike on the opening flash
    tmp.copy(cyan).lerp(violet, 0.5 + 0.5 * Math.sin(t * 3.1));
    light.color.copy(tmp);
    light.intensity = s.amp * (9 + 2.5 * Math.sin(t * 7.3)) + s.flash * 12;
    (halo.material as THREE.SpriteMaterial).color.copy(tmp).multiplyScalar(0.9 * s.amp + 0.8 * s.flash);
    pool.position.set(0, -CY + 0.012, 0.2); // on the floor (group.position.y is the ring's centre height)
    pool.scale.set(R * 1.7 * s.scale, R * 1.7 * s.scale, 1);
    (pool.material as THREE.MeshBasicMaterial).color.copy(tmp).multiplyScalar(0.55 * s.amp + 0.5 * s.flash);
  };
  return { group, radius: R, light, apply };
}
