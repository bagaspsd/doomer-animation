// Soft smoke / steam / dust for the street: unoutlined, partly transparent wisps (never cotton-ball blobs), plus a small non-graphic gun flash.
// Everything is a closed-form function of the film time t: an emitter owns a pool of quads, each born at a fixed time.
import * as THREE from 'three';
import { easeOutCubic, rng } from '../../engine/util';

type V3 = THREE.Vector3;

const texCache = new Map<string, THREE.CanvasTexture>();
/** 'tall': a thin rising streak (steam, dust column); 'soft': a feathered irregular puff with no hard edge (exhaust, gun smoke); 'flat': a wide low dust smear */
function wispTexture(kind: 'tall' | 'soft' | 'flat', seed: number) {
  const key = `${kind}${seed}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const W = kind === 'tall' ? 96 : kind === 'flat' ? 192 : 128, H = kind === 'tall' ? 192 : kind === 'flat' ? 96 : 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const im = g.createImageData(W, H);
  const hs = (x: number, y: number) => { const q = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453; return q - Math.floor(q); };
  const vn = (x: number, y: number) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return hs(ix, iy) * (1 - fx) * (1 - fy) + hs(ix + 1, iy) * fx * (1 - fy) + hs(ix, iy + 1) * (1 - fx) * fy + hs(ix + 1, iy + 1) * fx * fy; };
  const fbm = (x: number, y: number) => 0.55 * vn(x, y) + 0.3 * vn(x * 2.1 + 5, y * 2.1 + 3) + 0.15 * vn(x * 4.3 + 9, y * 4.3 + 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = 0;
    if (kind === 'tall') {
      const v = y / (H - 1), u = (x - (W - 1) / 2) / (W / 2);
      const wid = 0.42 + 0.5 * Math.pow(v, 0.8) * (0.75 + 0.5 * vn(v * 4, 3)) + (vn(v * 6, 9) - 0.5) * 0.25;
      const edge = Math.max(0, 1 - Math.abs(u) / Math.max(0.12, wid));
      const along = Math.min(1, v * 5) * (1 - Math.pow(Math.max(0, (v - 0.82) / 0.18), 2));
      a = Math.pow(edge, 1.9) * along * (0.25 + 0.75 * vn(x * 0.11 + 3, y * 0.07 + 8));
    } else {
      const u = (x - (W - 1) / 2) / (W / 2), v = (y - (H - 1) / 2) / (H / 2);
      const rr = Math.hypot(u * (kind === 'flat' ? 0.75 : 1), v * (kind === 'flat' ? 1.6 : 1));
      const n = fbm(x * 0.06 + 2, y * 0.06 + 7);
      a = Math.max(0, 1 - rr / (0.55 + 0.45 * n)) ;
      a = Math.pow(a, 1.35) * (0.45 + 0.9 * n);
    }
    const k = (y * W + x) * 4;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = 255;
    im.data[k + 3] = Math.round(Math.min(1, a) * 255);
  }
  g.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export interface PlumeOpts {
  seed: number;
  kind?: 'tall' | 'soft' | 'flat';
  /** where a wisp born at time tb starts (a moving emitter returns a different point per tb) */
  origin: V3 | ((tb: number) => V3);
  count: number;
  t0: number; dur: number; // births spread over [t0, t0 + dur]
  life: number;
  spread?: [number, number]; // random x / z offset of the birth point
  rise: number; // m/s upward
  w: [number, number]; h: [number, number];
  alpha: number;
  color: string;
  wind?: V3;
  grow?: number; // size growth over life (default 0.6)
  /** whether the quad faces the lens (default true); false = lies flat on the ground */
  billboard?: boolean;
}

export class Plume {
  readonly object = new THREE.Group();
  private items: { m: THREE.Mesh; tb: number; x: number; z: number; w: number; h: number; roll: number; vx: number; vz: number; k: number }[] = [];
  private o: PlumeOpts;
  constructor(o: PlumeOpts) {
    this.o = o;
    const r = rng(o.seed * 7919 + 3);
    const tex = wispTexture(o.kind ?? 'tall', o.seed % 3);
    const base = new THREE.MeshBasicMaterial({ map: tex, color: o.color, transparent: true, opacity: 0, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: false });
    const noInk = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    const sp = o.spread ?? [0.1, 0.1];
    for (let i = 0; i < o.count; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), base.clone());
      m.userData.normalMaterial = noInk;
      m.renderOrder = 40; m.visible = false; m.frustumCulled = false;
      this.object.add(m);
      this.items.push({ m, tb: o.t0 + (i / Math.max(1, o.count) + (r() - 0.5) / Math.max(1, o.count)) * o.dur, x: (r() * 2 - 1) * sp[0], z: (r() * 2 - 1) * sp[1], w: o.w[0] + r() * (o.w[1] - o.w[0]), h: o.h[0] + r() * (o.h[1] - o.h[0]), roll: (r() - 0.5) * 0.9, vx: (r() - 0.5) * 0.5, vz: (r() - 0.5) * 0.5, k: 0.6 + 0.8 * r() });
    }
  }
  update(_t: number, camera?: THREE.Camera) {
    const t = _t, o = this.o, wind = o.wind ?? new THREE.Vector3();
    for (const it of this.items) {
      const age = t - it.tb, u = age / o.life;
      const mm = it.m;
      if (age < 0 || u > 1) { mm.visible = false; continue; }
      mm.visible = true;
      const fade = Math.min(1, age / 0.14) * (1 - Math.pow(Math.max(0, (u - 0.22) / 0.78), 1.4));
      (mm.material as THREE.MeshBasicMaterial).opacity = o.alpha * it.k * Math.max(0, fade);
      const grow = 0.7 + (o.grow ?? 0.6) * easeOutCubic(Math.min(1, u * 1.4));
      const hh = it.h * grow, ww = it.w * grow;
      const org = typeof o.origin === 'function' ? o.origin(it.tb) : o.origin;
      const rise = o.rise * age * (1 - 0.3 * u);
      const tall = (o.kind ?? 'tall') === 'tall';
      mm.position.set(org.x + it.x + (wind.x + it.vx) * age, org.y + rise + (tall ? hh * 0.5 : 0), org.z + it.z + (wind.z + it.vz) * age);
      if (o.billboard === false) { mm.rotation.set(-Math.PI / 2, 0, it.roll); }
      else {
        if (camera) mm.quaternion.copy(camera.quaternion);
        mm.rotateZ(it.roll);
      }
      mm.scale.set(ww * (0.85 + 0.35 * u), hh, 1);
    }
  }
  dispose() { for (const it of this.items) (it.m.material as THREE.Material).dispose(); }
}

/** A small gun flash: a hot core, soft spikes and a puff of grey smoke that rises and thins. Non-graphic: only the muzzle. */
export class ShotFlashFx {
  readonly object = new THREE.Group();
  private core: THREE.Mesh; private spikes: THREE.Mesh[] = []; private glow: THREE.Mesh;
  private smoke: Plume;
  constructor(public t0: number, public from: V3, public dir: V3, seed = 1) {
    const hot = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2b8').multiplyScalar(2.2), transparent: true, fog: false });
    const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb347').multiplyScalar(1.5), transparent: true, fog: false });
    const noInk = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 1), hot);
    this.glow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), warm);
    const r = rng(seed * 31 + 5);
    this.object.add(this.glow, this.core);
    for (let i = 0; i < 7; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.26, 5), i % 2 ? warm : hot);
      sp.geometry.translate(0, 0.1, 0);
      const a = (i / 7) * Math.PI * 2 + r() * 0.4, el = (r() - 0.5) * 0.7;
      sp.quaternion.setFromEuler(new THREE.Euler(el, 0, -Math.PI / 2 + (a - Math.PI) * 0.35));
      sp.rotateY(a);
      sp.userData.len = 0.7 + r() * 0.6;
      this.spikes.push(sp);
      this.object.add(sp);
    }
    for (const m of [this.core, this.glow, ...this.spikes]) { m.userData.normalMaterial = noInk; m.renderOrder = 60; m.frustumCulled = false; m.visible = false; }
    // the barrel's axis points along dir: build everything along +x then orient
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());
    this.object.quaternion.copy(q);
    this.object.position.copy(from);
    this.smoke = new Plume({ seed: seed + 11, kind: 'soft', origin: from.clone().addScaledVector(dir.clone().normalize(), 0.15), count: 9, t0, dur: 0.22, life: 1.5, spread: [0.04, 0.04], rise: 0.55, w: [0.18, 0.34], h: [0.16, 0.3], alpha: 0.34, color: '#e6e2dc', wind: dir.clone().normalize().multiplyScalar(0.25).add(new THREE.Vector3(0.1, 0, 0.05)), grow: 1.4 });
  }
  get plume() { return this.smoke; }
  update(t: number, camera?: THREE.Camera) {
    const age = t - this.t0, life = 0.11;
    const on = age >= 0 && age < life;
    for (const m of [this.core, this.glow, ...this.spikes]) m.visible = on;
    if (on) {
      const u = age / life;
      const k = 0.55 + 1.0 * easeOutCubic(Math.min(1, u * 3)) ;
      const fade = 1 - Math.pow(u, 1.5);
      this.core.scale.setScalar(k * fade + 0.1);
      this.glow.scale.setScalar(k * 1.2 * fade + 0.1);
      for (const s of this.spikes) { const L = (s.userData.len as number) * (0.4 + 1.2 * easeOutCubic(Math.min(1, u * 2.5))) * fade; s.scale.set(Math.max(0.05, fade), Math.max(0.01, L), Math.max(0.05, fade)); }
      (this.core.material as THREE.MeshBasicMaterial).opacity = fade;
      (this.glow.material as THREE.MeshBasicMaterial).opacity = 0.7 * fade;
    }
    this.smoke.update(t, camera);
  }
  dispose() { this.smoke.dispose(); }
}
