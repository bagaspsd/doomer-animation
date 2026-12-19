// RUN EPISODE: the physical props of the 1667 treaty hall: two island MODELS on round wooden bases (muddy tiny Manhattan, golden sparkling Run),
// the Treaty of Breda CONTRACT (a page that flips over with a paper bend), the brass wax-seal STAMP (raise, slam, squash, dust, ink splat + wax seal),
// quill + inkwell, a pile of gold coins and a glowing bowl of nutmegs. Everything is a pure function of t. Hall-local coordinates (the hall.ts group
// moves them to the world): x right, y up, z toward the camera; the table top is TABLE_TOP.
import * as THREE from 'three';
import { box, cyl, mat, sph, tor } from '../titanic/kit';
import { clamp01, easeInOutCubic, easeOutCubic, lerp, rng } from '../../engine/util';
import { glow } from '../../engine/kit/interiors_geo';
import { paintContract, paintPuff, paintSeal, paintSparkle, toTex } from './hall_art';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const TABLE_TOP = 0.86;
export const MAP_Y = TABLE_TOP + 0.004; // the parchment surface
/** the ink pass must not outline these (soft decals, flames, puffs): a material that writes neither colour nor depth in the normal pass */
export const NO_INK = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
export const noInk = <T extends THREE.Mesh>(m: T) => { m.userData.normalMaterial = NO_INK; return m; };
const lathe = (pts: [number, number][], m: THREE.Material, seg = 24) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m); o.castShadow = o.receiveShadow = true; return o; };
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mean = (...a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
void mean;

// ---------------------------------------------------------------------------------------------------------------- slots on the table
export type Which = 'manhattan' | 'run';
export type Slot = 'dutchHome' | 'offerD' | 'centre' | 'offerB' | 'britishHome';
/** table-local (x, z) of each resting place of an island model (base centre); the Dutch negotiator stands behind dutchHome, the British behind britishHome */
export const SLOT_XZ: Record<Slot, [number, number]> = { dutchHome: [-0.82, -0.26], offerD: [-0.3, -0.26], centre: [0, -0.26], offerB: [0.3, -0.26], britishHome: [0.82, -0.26] };

// ---------------------------------------------------------------------------------------------------------------- soft puffs (dust)
export class Puffs {
  readonly group = new THREE.Group();
  private pool: { m: THREE.Mesh; ang: number; sp: number; rot: number; sz: number }[][] = [];
  private ev: { t0: number; x: number; z: number; y: number; s: number; g: number }[] = [];
  private tex = toTex(paintPuff());
  constructor(groups = 10, per = 9) {
    const geo = new THREE.PlaneGeometry(1, 1), r = rng(41);
    for (let g = 0; g < groups; g++) {
      const arr: typeof this.pool[0] = [];
      for (let i = 0; i < per; i++) {
        const m = noInk(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, color: '#d2bd94', transparent: true, depthWrite: false, fog: false, opacity: 0 })));
        m.visible = false; m.castShadow = m.receiveShadow = false; m.renderOrder = 6; this.group.add(m);
        arr.push({ m, ang: (i / per) * Math.PI * 2 + r() * 0.5, sp: 0.7 + r() * 0.6, rot: (r() - 0.5) * 1.6, sz: 0.7 + r() * 0.6 });
      }
      this.pool.push(arr);
    }
  }
  /** a ring of dust puffs at table-local (x, z), height y, scale s, starting at t0 */
  add(t0: number, x: number, y: number, z: number, s = 1) { this.ev.push({ t0, x, z, y, s, g: this.ev.length % this.pool.length }); }
  update(t: number, camera?: THREE.Camera) {
    for (const arr of this.pool) for (const p of arr) p.m.visible = false;
    for (const e of this.ev) {
      const tau = t - e.t0; if (tau < 0 || tau > 0.8) continue;
      const u = tau / 0.8, arr = this.pool[e.g];
      for (const p of arr) {
        const rad = (0.03 + 0.2 * easeOutCubic(Math.min(1, tau / 0.55)) * p.sp) * e.s;
        p.m.visible = true; p.m.position.set(e.x + Math.cos(p.ang) * rad, e.y + 0.012 * e.s + 0.05 * e.s * easeOutCubic(u) * p.sp, e.z + Math.sin(p.ang) * rad);
        const sc = (0.04 + 0.12 * easeOutCubic(Math.min(1, tau / 0.6))) * p.sz * e.s; p.m.scale.set(sc, sc, 1);
        (p.m.material as THREE.MeshBasicMaterial).opacity = 0.58 * (1 - u) * smooth(0, 0.08, tau);
        if (camera) p.m.quaternion.copy(camera.quaternion); p.m.rotateZ(p.rot * tau);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- island models
const BASE_R = 0.27, TOP_Y = 0.04, LAND_R = 0.245;
/** a round wooden display base (turned oak, brass inlay ring, a brass nameplate) with a recessed top; local y = 0 is the table */
function island_base(woodMat: THREE.Material, brass: THREE.Material, plaque: string, g: THREE.Group) {
  const wood = lathe([[0, 0], [0.255, 0], [0.268, 0.006], [0.27, 0.016], [0.265, 0.03], [0.272, 0.04], [0.262, 0.046], [0.25, 0.047], [0.249, 0.036], [0, 0.036]], woodMat, 48);
  g.add(wood);
  tor(0.2595, 0.0024, brass, 0, 0.0305, 0, g, 48).rotation.x = Math.PI / 2;
  // the plaque: a small brass tablet on the lip, engraved (a physical sign)
  const pl = document.createElement('canvas'); pl.width = 512; pl.height = 96; const c = pl.getContext('2d')!;
  c.fillStyle = '#d4a443'; c.fillRect(0, 0, 512, 96); c.fillStyle = '#4a300a'; c.textAlign = 'center'; c.textBaseline = 'middle';
  let fs = 60; c.font = `bold ${fs}px "Caladea","DejaVu Serif",serif`; while (c.measureText(plaque).width > 440 && fs > 16) { fs -= 2; c.font = `bold ${fs}px "Caladea","DejaVu Serif",serif`; }
  c.fillText(plaque, 256, 52); c.strokeStyle = '#4a300a'; c.lineWidth = 6; c.strokeRect(5, 5, 502, 86);
  const tx = new THREE.CanvasTexture(pl); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.032, 0.006), new THREE.MeshStandardMaterial({ map: tx, metalness: 0.35, roughness: 0.45 }));
  plate.position.set(0, 0.019, BASE_R * 1.0 + 0.004); plate.rotation.x = -0.05; plate.castShadow = true; g.add(plate);
}
/** a polar height-field with vertex colours: the land and the water of one island in a single smooth skin */
function polarTerrain(Rr: number, nr: number, na: number, fn: (x: number, z: number, r: number) => { h: number; c: [number, number, number] }, rough = 0.85) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const put = (x: number, z: number) => { const o = fn(x, z, Math.hypot(x, z)); pos.push(x, o.h, z); col.push(...o.c); };
  put(0, 0);
  for (let i = 1; i <= nr; i++) { const rr = (i / nr) * Rr; for (let j = 0; j < na; j++) { const a = (j / na) * Math.PI * 2; put(Math.cos(a) * rr, Math.sin(a) * rr); } }
  const at = (i: number, j: number) => 1 + (i - 1) * na + ((j + na) % na);
  for (let j = 0; j < na; j++) idx.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < nr; i++) for (let j = 0; j < na; j++) { const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1); idx.push(a, b, c, b, d, c); }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gm.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gm.setIndex(idx); gm.computeVertexNormals();
  const m = new THREE.Mesh(gm, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, flatShading: false })); m.castShadow = m.receiveShadow = true; return m;
}
const C3 = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mixC = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const vnoise = (x: number, y: number, s = 0) => { const h = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + s * 17.3) * 43758.5453; return q - Math.floor(q); }; const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return h(ix, iy) * (1 - fx) * (1 - fy) + h(ix + 1, iy) * fx * (1 - fy) + h(ix, iy + 1) * (1 - fx) * fy + h(ix + 1, iy + 1) * fx * fy; };

interface Sparkle { s: THREE.Sprite; ph: number; w: number; size: number }
export class Island {
  readonly group = new THREE.Group();
  /** the model itself (tilts, shakes); the base sits at y = 0 */
  readonly body = new THREE.Group();
  readonly sparkles: Sparkle[] = [];
  private flag?: THREE.Mesh; private flagGeo?: THREE.PlaneGeometry; private boat?: THREE.Group; private haloS?: THREE.Sprite;
  private anim: ((t: number) => void)[] = [];
  /** world offset of the highest point (for hands that lift it) */
  readonly height: number;
  constructor(readonly kind: Which, woodMat: THREE.Material, brass: THREE.Material) {
    this.group.add(this.body);
    if (kind === 'manhattan') { island_base(woodMat, brass, 'NEW AMSTERDAM', this.body); this.buildManhattan(); this.height = 0.2; }
    else { island_base(woodMat, brass, 'ISLE OF RUN', this.body); this.buildRun(); this.height = 0.3; }
  }

  // ---------------- MANHATTAN: a drab muddy sliver of land, mud huts, puddles, a pair of cows, dead sticks, a pier and a droopy tiny flag
  private buildManhattan() {
    const g = this.body, r = rng(12);
    const ROT = 0.62, cs = Math.cos(ROT), sn = Math.sin(ROT);
    const loc = (x: number, z: number): [number, number] => [x * cs + z * sn, -x * sn + z * cs]; // world -> island-length axis (u) and across (w)
    const sdf = (x: number, z: number) => { const [u, w] = loc(x, z); const L = 0.225, hw = 0.082 * (0.62 + 0.55 * smooth(0, 1, 1 - Math.abs(u) / L)) * (u > 0 ? 1 : 0.85); const e = Math.pow(Math.abs(u) / L, 2.6) + Math.pow(Math.abs(w) / hw, 2.4); return (Math.pow(e, 1 / 2.5) - 1) * 0.045 + (vnoise(x * 38, z * 38, 2) - 0.5) * 0.008; };
    const path = (x: number, z: number) => { const [u, w] = loc(x, z); const wy = 0.012 * Math.sin(u * 28); return Math.abs(w - wy) < 0.0085 && Math.abs(u) < 0.17 ? 1 : (Math.abs(w + 0.03 * Math.sign(u) - 0.01 * Math.cos(u * 40)) < 0.005 && Math.abs(u) < 0.14 && Math.abs(u) > 0.05 ? 1 : 0); };
    const mud = C3('#5c442c'), mudD = C3('#3c2c1d'), dirt = C3('#8a7452'), water = C3('#27341f'), waterL = C3('#46522f'), shore = C3('#8a7a52');
    const terr = polarTerrain(LAND_R, 110, 240, (x, z) => {
      const d = sdf(x, z), land = smooth(0.004, -0.004, d), inland = smooth(0, -0.05, d);
      const hill = vnoise(x * 18, z * 18, 3) * 0.012 + vnoise(x * 28, z * 28, 4) * 0.003;
      const h = land * (0.02 + 0.04 * inland + hill);
      let c = mixC(mud, mudD, smooth(0.3, 0.8, vnoise(x * 30, z * 30, 5))); c = mixC(c, mixC(mud, C3('#7a6a48'), 0.6), smooth(0.62, 0.9, vnoise(x * 90, z * 90, 11)) * 0.7);
      if (path(x, z) && land > 0.5) c = mixC(c, dirt, 0.85);
      c = mixC(c, shore, smooth(-0.012, 0.0, d) * 0.7);
      const wv = 0.5 + 0.5 * Math.sin(d * 110);
      const wc = mixC(mixC(waterL, water, smooth(0.0, 0.1, Math.max(0, d))), mixC(waterL, C3('#7a8450'), 0.6), wv * 0.35 * smooth(0.01, 0.03, Math.max(0, d)) + 0.2 * smooth(0.012, 0.0, Math.max(0, d)));
      const out = mixC(wc, c, land);
      return { h: h + (1 - land) * 0.0012 * Math.sin(d * 90 + x * 40), c: out };
    }, 0.95);
    terr.position.y = TOP_Y - 0.001; g.add(terr);
    const ground = (x: number, z: number) => TOP_Y - 0.001 + Math.max(0, 0) + (smooth(0.004, -0.004, sdf(x, z)) * (0.02 + 0.04 * smooth(0, -0.05, sdf(x, z)) + vnoise(x * 18, z * 18, 3) * 0.012 + vnoise(x * 28, z * 28, 4) * 0.003));
    const onLand = (u: number, w: number): [number, number] => [u * cs - w * sn, u * sn + w * cs]; // island axes -> world x,z
    // puddles: glossy dark blue-grey ovals lying in the mud
    const puddle = new THREE.MeshStandardMaterial({ color: '#3a4a5a', roughness: 0.12, metalness: 0.05 });
    for (const [u, w, rx, rz] of [[-0.08, 0.02, 0.02, 0.012], [0.06, -0.015, 0.018, 0.011], [0.13, 0.012, 0.012, 0.008], [-0.14, -0.01, 0.014, 0.009], [0.0, 0.03, 0.01, 0.007]]) {
      const [x, z] = onLand(u, w), p = new THREE.Mesh(new THREE.CircleGeometry(1, 20), puddle); p.rotation.x = -Math.PI / 2; p.scale.set(rx, rz, 1); p.position.set(x, ground(x, z) + 0.0028, z); p.rotation.z = ROT; p.receiveShadow = true; noInk(p); g.add(p);
    }
    // mud huts: round wattle walls, rounded thatch cones with an overhanging rim, an arched door, a glowing window, a chimney
    const wall = mat('#7a5a38', { rough: 0.95, flat: false }), thatch = mat('#a08648', { rough: 1, flat: false }), doorM = mat('#2a1c12', { rough: 0.9 });
    const hut = (u: number, w: number, ry: number, s = 1) => {
      const [x, z] = onLand(u, w), h = new THREE.Group(); h.position.set(x, ground(x, z) - 0.002, z); h.rotation.y = ry; h.scale.setScalar(1.25); g.add(h);
      cyl(0.0125 * s, 0.0138 * s, 0.015 * s, wall, 0, 0.0075 * s, 0, 14, h);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(0.0185 * s, 0.017 * s, 14), thatch); rf.position.y = 0.0235 * s; rf.castShadow = rf.receiveShadow = true; h.add(rf);
      tor(0.0178 * s, 0.0016 * s, thatch, 0, 0.0158 * s, 0, h, 14).rotation.x = Math.PI / 2;
      sph(0.0022 * s, thatch, 0, 0.0328 * s, 0, h, 8, 6);
      const door = sph(0.0042 * s, doorM, 0, 0.0043 * s, 0.0128 * s, h, 10, 8); door.scale.set(0.9, 1.25, 0.35);
      sph(0.0026 * s, mat('#f0c86a', { emissive: '#ffb030', ei: 1.1 }), 0.0095 * s, 0.0105 * s, 0.0085 * s, h, 8, 6).scale.z = 0.4;
      cyl(0.0024 * s, 0.0026 * s, 0.01 * s, mat('#6a5a50', { rough: 0.9 }), -0.0075 * s, 0.027 * s, -0.004 * s, 8, h);
    };
    hut(-0.13, 0.015, 0.4); hut(-0.04, -0.03, -0.3, 1.1); hut(0.03, 0.028, 0.9, 0.9); hut(0.11, -0.012, 0.1);
    // two funny cows: round bodies, big heads, horns, ears, pink muzzles, spots, swishing tails, grazing heads
    const cowCream = mat('#efe6d2', { rough: 0.8, flat: false }), cowBrown = mat('#6a4028', { rough: 0.8, flat: false }), cowDark = mat('#2e2018', { rough: 0.8, flat: false }), hornM = mat('#f2ead0', { rough: 0.6 }), pink = mat('#e8a0a0', { rough: 0.7, flat: false });
    const cow = (u: number, w: number, ry: number, brown: boolean) => {
      const [x, z] = onLand(u, w), c = new THREE.Group(); c.position.set(x, ground(x, z), z); c.rotation.y = ry; c.scale.setScalar(1.45); g.add(c);
      const m1 = brown ? cowBrown : cowCream, m2 = brown ? cowCream : cowBrown;
      const body = sph(0.0105, m1, 0, 0.0155, 0, c, 14, 10); body.scale.set(1.55, 1.0, 1.0);
      for (const [sx, sy, sz, r] of [[-0.004, 0.0185, 0.0088, 0.0046], [0.006, 0.0135, 0.0092, 0.0035], [-0.006, 0.0135, -0.0092, 0.0042], [0.004, 0.0195, -0.007, 0.0038], [0.0, 0.0245, 0.0, 0.0034]] as number[][]) { const sp = sph(r, m2, sx, sy, sz, c, 8, 6); sp.scale.set(1.2, 0.9, 0.9); sp.castShadow = false; }
      sph(0.0036, pink, 0.003, 0.0088, 0.0, c, 8, 6);
      const head = new THREE.Group(); head.position.set(0.0165, 0.0195, 0); c.add(head);
      const hd = sph(0.0072, m1, 0.004, 0.0, 0, head, 12, 9); hd.scale.set(1.1, 1.0, 1.0);
      const mz = sph(0.0042, pink, 0.0105, -0.0022, 0, head, 10, 8); mz.scale.set(0.9, 0.8, 1.2);
      for (const s2 of [-1, 1]) { sph(0.0011, mat('#ffffff'), 0.0092, 0.0022, s2 * 0.0047, head, 6, 5); sph(0.0006, mat('#101010'), 0.0099, 0.0022, s2 * 0.0051, head, 5, 4); sph(0.0004, mat('#101010'), 0.0118, 0.0, s2 * 0.0014, head, 4, 3);
        const hn = cyl(0.0004, 0.0012, 0.0062, hornM, 0.0038, 0.0078, s2 * 0.0036, 6, head); hn.rotation.x = -s2 * 0.5; const ear = sph(0.0026, m2, 0.0005, 0.0036, s2 * 0.0075, head, 6, 5); ear.scale.set(0.8, 0.5, 1.2); }
      for (const [lx, lz] of [[-0.0085, -0.0052], [-0.0085, 0.0052], [0.0085, -0.0052], [0.0085, 0.0052]]) { cyl(0.0019, 0.0017, 0.0095, m1, lx, 0.0058, lz, 7, c); cyl(0.0019, 0.0019, 0.0022, cowDark, lx, 0.0011, lz, 7, c); }
      const tail = new THREE.Group(); tail.position.set(-0.0158, 0.0185, 0); c.add(tail); cyl(0.0004, 0.0004, 0.011, m1, -0.002, -0.0045, 0, 5, tail).rotation.z = 0.35; sph(0.0014, cowDark, -0.0038, -0.0098, 0, tail, 6, 5);
      this.anim.push((t) => { const ph = t * 1.1 + u * 40, graze = Math.max(0, Math.sin(ph)); head.rotation.z = -0.55 * graze; head.position.y = 0.0195 - 0.0045 * graze; tail.rotation.z = 0.35 * Math.sin(t * 3.2 + u * 30); });
    };
    cow(-0.03, 0.03, 0.8, false); cow(0.085, 0.022, -0.5, true);
    // dead sticks (a few bare trees) and a rail fence
    const bark = mat('#4a3626', { rough: 1 });
    for (const [u, w, hgt] of [[-0.17, -0.005, 0.05], [0.16, 0.02, 0.042], [-0.1, -0.03, 0.036], [0.06, 0.036, 0.04]] as number[][]) {
      const [x, z] = onLand(u, w), t = new THREE.Group(); t.position.set(x, ground(x, z), z); g.add(t);
      cyl(0.0014, 0.0026, hgt, bark, 0, hgt / 2, 0, 6, t).rotation.z = (r() - 0.5) * 0.2;
      for (let k = 0; k < 4; k++) { const bh = cyl(0.0006, 0.0012, hgt * 0.4, bark, Math.cos(k * 1.9) * 0.0035, hgt * (0.55 + k * 0.1), Math.sin(k * 1.9) * 0.0035, 5, t); bh.rotation.set(Math.sin(k * 1.9) * 0.9, 0, -Math.cos(k * 1.9) * 0.9); }
    }
    for (let k = 0; k < 7; k++) { const [x, z] = onLand(-0.14 + k * 0.015, 0.02 - k * 0.001); cyl(0.0012, 0.0012, 0.015, bark, x, ground(x, z) + 0.006, z, 5, g);  }
    { const rr = rng(5), rock = mat('#7a6c5a', { rough: 0.95 }); let n = 0; for (let tries = 0; tries < 400 && n < 34; tries++) { const x = (rr() - 0.5) * 0.46, z = (rr() - 0.5) * 0.46, d = sdf(x, z); if (d > -0.004 || Math.hypot(x, z) > LAND_R - 0.02) continue; n++; const rs = 0.0028 + rr() * 0.0035; const rk = new THREE.Mesh(new THREE.IcosahedronGeometry(rs, 0), rock); rk.scale.set(1.2, 0.7, 1); rk.position.set(x, ground(x, z) + rs * 0.2, z); rk.rotation.set(rr() * 3, rr() * 3, rr() * 3); rk.castShadow = true; g.add(rk); } }
    // animated murky water: expanding ripple rings + glints on the puddles (deterministic in t)
    { const rm = new THREE.MeshBasicMaterial({ color: '#a8a880', transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide, fog: false }); const rg = new THREE.RingGeometry(0.92, 1.0, 40); rg.rotateX(-Math.PI / 2);
      const rr = rng(90); const rings: { m: THREE.Mesh; ph: number; per: number }[] = []; let n2 = 0;
      for (let tries = 0; tries < 300 && n2 < 9; tries++) { const a = rr() * 6.283, rd = 0.06 + rr() * 0.17, x = Math.cos(a) * rd, z = Math.sin(a) * rd; if (sdf(x, z) < 0.03) continue; n2++; const m = noInk(new THREE.Mesh(rg, rm.clone())); m.position.set(x, TOP_Y + 0.0018, z); m.renderOrder = 4; g.add(m); rings.push({ m, ph: rr() * 3, per: 2.2 + rr() * 1.2 }); }
      this.anim.push((t) => { for (const r of rings) { const u = ((t + r.ph) % r.per) / r.per; r.m.scale.setScalar(0.006 + 0.034 * u); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.5 * Math.sin(Math.PI * u) ** 1.5; } });
      for (const [u, w] of [[-0.08, 0.02], [0.06, -0.015], [0.13, 0.012], [-0.14, -0.01]] as number[][]) { const [x, z] = onLand(u, w); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: Island.sparkTex(), color: '#cfe4ff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); sp.layers.set(1); sp.position.set(x, ground(x, z) + 0.006, z); sp.scale.setScalar(0.0001); g.add(sp); this.sparkles.push({ s: sp, ph: u * 31, w: 1.6, size: 0.028 }); } }
    // a little pier of planks with a barrel and a rowing boat tied to it
    { const [px, pz] = onLand(0.215, 0.0), pr = new THREE.Group(); pr.position.set(px, TOP_Y + 0.001, pz); pr.rotation.y = -ROT; g.add(pr);
      for (let k = 0; k < 5; k++) box(0.0105, 0.0022, 0.03, mat(k % 2 ? '#7a5a36' : '#6a4a2c', { rough: 0.9 }), 0.0125 + k * 0.0115, 0.0048, 0, pr);
      for (const sx of [0.008, 0.062]) for (const sz of [-0.012, 0.012]) cyl(0.0022, 0.0022, 0.012, bark, sx, 0.002, sz, 6, pr);
      const bar = cyl(0.0055, 0.0055, 0.011, mat('#6a4326', { rough: 0.8 }), 0.05, 0.0132, 0.007, 12, pr); void bar; tor(0.0055, 0.0007, mat('#2a2a2e', { rough: 0.5, metal: 0.5 }), 0.05, 0.0105, 0.007, pr, 12).rotation.x = Math.PI / 2;
      const bt = new THREE.Group(); bt.position.set(0.045, 0.0026, -0.026); bt.rotation.y = 0.5; pr.add(bt);
      const hull = new THREE.Mesh(new THREE.SphereGeometry(0.01, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#7a4e2c', { rough: 0.8, flat: false })); hull.scale.set(1.9, 0.9, 0.9); hull.rotation.x = Math.PI; hull.position.y = 0.006; hull.castShadow = true; bt.add(hull);
      this.anim.push((t) => { bt.position.y = 0.0026 + 0.0008 * Math.sin(t * 1.9); bt.rotation.z = 0.05 * Math.sin(t * 1.5); });
    }
    // THE TINY SAD FLAG: a pole at the high end and a limp orange-white-blue cloth that hangs straight down
    { const [fx, fz] = onLand(-0.185, 0.0), pole = new THREE.Group(); pole.position.set(fx, ground(fx, fz), fz); g.add(pole);
      cyl(0.0012, 0.0012, 0.12, mat('#6a5a4a', { rough: 0.6 }), 0, 0.06, 0, 6, pole); sph(0.0022, mat('#b8892f', { metal: 0.6, rough: 0.4 }), 0, 0.122, 0, pole, 8, 6);
      const c = document.createElement('canvas'); c.width = 96; c.height = 64; const q = c.getContext('2d')!; q.fillStyle = '#e9702b'; q.fillRect(0, 0, 96, 22); q.fillStyle = '#f3ecd8'; q.fillRect(0, 22, 96, 21); q.fillStyle = '#2b4f9a'; q.fillRect(0, 43, 96, 21);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      this.flagGeo = new THREE.PlaneGeometry(0.036, 0.024, 8, 4);
      this.flag = new THREE.Mesh(this.flagGeo, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.9, side: THREE.DoubleSide })); this.flag.castShadow = true; pole.add(this.flag);
      this.flag.position.set(0.0012, 0.112, 0); this.flag.userData.droop = true;
    }
  }

  // ---------------- RUN: a golden sand island ringed by turquoise water, nutmeg trees hung with golden nutmegs, palms, a treasure chest, a sloop and sparkles
  private buildRun() {
    const g = this.body, r = rng(33);
    const R0 = (a: number) => 0.128 + 0.016 * Math.sin(3 * a + 1) + 0.01 * Math.sin(5 * a + 2) + 0.006 * Math.sin(8 * a);
    const sdf = (x: number, z: number) => Math.hypot(x, z) - R0(Math.atan2(z, x));
    const gold = C3('#f3c54a'), goldD = C3('#d79e2a'), goldL = C3('#ffe08a'), grass = C3('#9bb847'), grassD = C3('#5f9a3c'), t1 = C3('#6fe6d6'), t2 = C3('#27bfcb'), t3 = C3('#1479b8'), foam = C3('#ffffff');
    const hgt = (x: number, z: number) => { const d = sdf(x, z), land = smooth(0.004, -0.006, d); return land * (0.008 + 0.06 * smooth(0, -0.1, d) + 0.007 * vnoise(x * 24, z * 24, 7)); };
    const terr = polarTerrain(LAND_R, 100, 220, (x, z) => {
      const d = sdf(x, z), land = smooth(0.003, -0.003, d), inland = smooth(-0.025, -0.075, d), hh = hgt(x, z);
      let c = mixC(gold, goldD, smooth(0.35, 0.85, vnoise(x * 34, z * 34, 8)) * 0.8); c = mixC(c, goldL, smooth(-0.02, 0, d) * 0.9);
      c = mixC(c, mixC(grass, grassD, vnoise(x * 20, z * 20, 9)), inland * smooth(0.25, 0.7, vnoise(x * 14, z * 14, 10)));
      const dd = Math.max(0, d), sea = mixC(t1, t2, smooth(0.0, 0.035, dd)); const deep = mixC(sea, t3, smooth(0.035, 0.11, dd));
      const ring = 0.5 + 0.5 * Math.sin(dd * 150 - 0.5); let w = mixC(deep, mixC(deep, t1, 0.5), ring * 0.28 * smooth(0.02, 0.05, dd));
      w = mixC(w, foam, smooth(0.015, 0.0, dd) * (0.55 + 0.4 * Math.sin(Math.atan2(z, x) * 14 + dd * 60)));
      return { h: hh + (1 - land) * 0.0015 * Math.sin(dd * 110 + 1.7), c: mixC(w, c, land) };
    }, 0.55);
    (terr.material as THREE.MeshStandardMaterial).emissive = new THREE.Color('#6a4400'); (terr.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5;
    terr.position.y = TOP_Y - 0.001; g.add(terr);
    const gy = (x: number, z: number) => TOP_Y - 0.001 + hgt(x, z);
    const goldMat = new THREE.MeshStandardMaterial({ color: '#f5c030', emissive: '#d08a10', emissiveIntensity: 0.9, metalness: 0.6, roughness: 0.25 });
    const trunkM = mat('#6a4a2c', { rough: 0.9, flat: false }), leaf = [mat('#2e7d3a', { rough: 0.6, flat: false }), mat('#3f9c46', { rough: 0.6, flat: false }), mat('#2a6e36', { rough: 0.6, flat: false })];
    const spark = (x: number, y: number, z: number, size: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: Island.sparkTex(), color: '#ffe890', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.layers.set(1); s.position.set(x, y, z); s.scale.setScalar(0.0001); g.add(s); this.sparkles.push({ s, ph: r() * 6.28, w: 2.4 + r() * 2.2, size }); };
    const tree = (x: number, z: number, hh: number, nuts: number) => {
      const T = new THREE.Group(); T.position.set(x, gy(x, z) - 0.002, z); g.add(T);
      const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.004, hh * 0.4, 0.003), V(-0.003, hh * 0.75, 0), V(0.001, hh, 0)]);
      const tr = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0042, 8), trunkM); tr.castShadow = true; T.add(tr); cyl(0.0042, 0.0075, 0.012, trunkM, 0, 0.005, 0, 8, T);
      const blobs: THREE.Mesh[] = [];
      for (let k = 0; k < 7; k++) { const a = k * 2.4 + r(), rr = k === 0 ? 0 : 0.016 + r() * 0.01, b = sph(0.021 + r() * 0.009, leaf[k % 3], Math.cos(a) * rr, hh + (k === 0 ? 0.012 : (r() - 0.3) * 0.012), Math.sin(a) * rr, T, 12, 9); b.scale.y = 0.78; blobs.push(b); }
      for (let k = 0; k < nuts; k++) { const a = r() * 6.28, el = 0.2 + r() * 0.9, R1 = 0.034, nx = Math.cos(a) * Math.cos(el) * R1 * 0.95, nz = Math.sin(a) * Math.cos(el) * R1 * 0.95, ny = hh + Math.sin(el) * 0.02 - 0.004; const n = sph(0.0062, goldMat, nx, ny, nz, T, 10, 8); n.scale.set(1, 1.18, 1); n.rotation.set(r(), r(), r()); if (k % 2 === 0) spark(x + nx, gy(x, z) + ny, z + nz, 0.05); }
      this.anim.push((t) => { T.rotation.z = 0.012 * Math.sin(t * 0.9 + x * 30); T.rotation.x = 0.009 * Math.sin(t * 0.7 + z * 30); });
    };
    tree(-0.03, 0.02, 0.085, 11); tree(0.055, -0.02, 0.1, 13); tree(0.0, -0.075, 0.08, 9); tree(-0.075, -0.045, 0.07, 8); tree(0.07, 0.07, 0.074, 8);
    // palms: curved trunks, drooping fronds
    const palmCol = (c: THREE.Color) => c;
    void palmCol;
    const frondM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    const frond = (len: number, wd: number) => {
      const N = 12, pos: number[] = [], col: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) { const s = i / N, x = s * len, y = Math.sin(s * 1.5) * len * 0.34 - s * s * len * 0.55, w = wd * Math.sin(Math.PI * Math.pow(s, 0.75)) * (i % 2 ? 1 : 0.7);
        pos.push(x, y, -w, x, y, w); const cc = mixC(C3('#2f7d3a'), C3('#7ccd52'), s); col.push(...cc, ...cc); if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
      const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gm.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gm.setIndex(idx); gm.computeVertexNormals();
      const m = new THREE.Mesh(gm, frondM); m.castShadow = true; return m;
    };
    const palm = (x: number, z: number, hh: number, lean: number) => {
      const P = new THREE.Group(); P.position.set(x, gy(x, z) - 0.002, z); g.add(P);
      const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(lean * 0.35, hh * 0.5, 0), V(lean * 0.9, hh * 0.85, 0), V(lean * 1.2, hh, 0)]);
      P.add(Object.assign(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0036, 8), mat('#a6794a', { rough: 0.9, flat: false })), { castShadow: true }));
      const top = new THREE.Group(); top.position.set(lean * 1.2, hh, 0); P.add(top);
      for (let k = 0; k < 8; k++) { const f = frond(0.05 + (k % 2) * 0.008, 0.0078); f.rotation.y = (k / 8) * Math.PI * 2; f.rotation.z = 0.12 * (k % 3); top.add(f); }
      sph(0.0042, mat('#7a5a30', { rough: 0.9 }), 0, 0, 0, top, 8, 6); sph(0.003, goldMat, 0.003, -0.004, 0.002, top, 8, 6); sph(0.003, goldMat, -0.003, -0.004, -0.002, top, 8, 6);
      this.anim.push((t) => { top.rotation.y = 0.07 * Math.sin(t * 0.8 + x * 40); top.rotation.z = 0.04 * Math.sin(t * 1.1 + z * 40); });
    };
    palm(0.1, 0.0, 0.1, -0.03); palm(-0.1, 0.035, 0.092, 0.025); palm(-0.02, 0.095, 0.085, -0.02); palm(0.03, -0.1, 0.09, 0.03);
    // a treasure chest at the beach spilling gold, with coins around it
    { const cx = -0.065, cz = 0.085, C = new THREE.Group(); C.position.set(cx, gy(cx, cz) - 0.001, cz); C.rotation.y = 0.5; g.add(C);
      const wd = mat('#6a3c1c', { rough: 0.8 }), brs = mat('#caa043', { rough: 0.35, metal: 0.6 });
      box(0.032, 0.014, 0.02, wd, 0, 0.007, 0, C); box(0.0335, 0.003, 0.0208, brs, 0, 0.0035, 0, C); box(0.0335, 0.003, 0.0208, brs, 0, 0.0105, 0, C);
      const lid = new THREE.Group(); lid.position.set(0, 0.014, -0.01); lid.rotation.x = -1.15; C.add(lid);
      const lidM = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.032, 12, 1, false, 0, Math.PI), wd); lidM.rotation.z = Math.PI / 2; lidM.rotation.y = Math.PI / 2; lidM.position.set(0, 0.0, 0.01); lidM.castShadow = true; lid.add(lidM);
      const pile = sph(0.0155, goldMat, 0, 0.0145, 0.001, C, 14, 8); pile.scale.set(1.05, 0.5, 0.62);
      for (let k = 0; k < 9; k++) { const cn = cyl(0.0034, 0.0034, 0.0009, goldMat, (r() - 0.5) * 0.026, 0.017 + r() * 0.005, (r() - 0.5) * 0.014, 12, C); cn.rotation.set(r() - 0.5, 0, r() - 0.5); }
      for (let k = 0; k < 7; k++) { const cn = cyl(0.0034, 0.0034, 0.0009, goldMat, 0.022 + (r() - 0.2) * 0.03, 0.0016, 0.012 + (r() - 0.5) * 0.03, 12, C); cn.rotation.set((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3); }
      spark(cx, TOP_Y + 0.045, cz, 0.05); spark(cx + 0.02, TOP_Y + 0.04, cz + 0.015, 0.035);
    }
    // a tiny English flag at the summit (St George's cross, fluttering)
    { const fx = 0.015, fz = -0.01, hy = gy(fx, fz), P = new THREE.Group(); P.position.set(fx, hy, fz); g.add(P);
      cyl(0.0011, 0.0011, 0.16, mat('#8a7a5a', { rough: 0.6 }), 0, 0.08, 0, 6, P); sph(0.0022, mat('#b8892f', { metal: 0.6, rough: 0.4 }), 0, 0.163, 0, P, 8, 6);
      const c = document.createElement('canvas'); c.width = 96; c.height = 64; const q = c.getContext('2d')!; q.fillStyle = '#f1e9d6'; q.fillRect(0, 0, 96, 64); q.fillStyle = '#c3262b'; q.fillRect(0, 24, 96, 16); q.fillRect(40, 0, 16, 64);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      this.flagGeo = new THREE.PlaneGeometry(0.04, 0.027, 10, 4); this.flag = new THREE.Mesh(this.flagGeo, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8, side: THREE.DoubleSide })); this.flag.castShadow = true; this.flag.position.set(0.0215, 0.149, 0); P.add(this.flag);
    }
    // a sloop riding the turquoise water
    { const B = new THREE.Group(); this.boat = B; g.add(B);
      const hull = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#e8dcc0', { rough: 0.7, flat: false })); hull.scale.set(1.9, 0.9, 0.8); hull.rotation.x = Math.PI; hull.position.y = 0.0086; hull.castShadow = true; B.add(hull);
      cyl(0.0009, 0.0009, 0.05, mat('#6a4a2c', { rough: 0.9 }), 0, 0.034, 0, 6, B);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.04, 1, 1), new THREE.MeshStandardMaterial({ color: '#f6f0de', roughness: 0.9, side: THREE.DoubleSide })); sail.geometry.translate(0.0, 0, 0); sail.position.set(0.0, 0.036, 0.001); sail.castShadow = true; B.add(sail);
      const sail2 = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.026), new THREE.MeshStandardMaterial({ color: '#d9473a', roughness: 0.9, side: THREE.DoubleSide })); sail2.position.set(0.021, 0.028, -0.0005); B.add(sail2);
      this.anim.push((t) => { const a = t * 0.35 + 1.0, rr = 0.2; B.position.set(Math.cos(a) * rr, TOP_Y + 0.0008 + 0.0014 * Math.sin(t * 2.2), Math.sin(a) * rr); B.rotation.y = -a + Math.PI; B.rotation.z = 0.06 * Math.sin(t * 1.7); B.rotation.x = 0.04 * Math.sin(t * 1.3 + 1); });
    }
    // sparkles on the sand and the water, plus a golden halo
    for (let k = 0; k < 34; k++) { const a = r() * 6.28, rr = 0.02 + r() * 0.22, x = Math.cos(a) * rr, z = Math.sin(a) * rr; spark(x, Math.max(gy(x, z), TOP_Y) + 0.008 + r() * 0.05, z, 0.05 + r() * 0.07); }
    const halo = glow('#ffcf4a', 1.1, 0.7, 0, 0.1, 0, g); this.haloS = halo;
    this.anim.push((t) => { halo.material.opacity = 0.9 + 0.1 * Math.sin(t * 2.0); });
    const gl = new THREE.PointLight('#ffc84a', 0.12, 0.9, 2); gl.position.set(0, 0.3, 0.06); g.add(gl);
  }
  private static _sp: THREE.Texture | null = null;
  static sparkTex() { return (Island._sp ??= toTex(paintSparkle())); }

  /** per frame: sparkles (a deterministic twinkle), sway, the flag */
  update(t: number) {
    for (const f of this.anim) f(t);
    for (const s of this.sparkles) { const k = Math.pow(Math.max(0, Math.sin(t * s.w + s.ph)), 7); s.s.scale.setScalar(Math.max(0.0001, s.size * k)); (s.s.material as THREE.SpriteMaterial).rotation = t * 0.5 + s.ph; }
    if (this.flagGeo && this.flag) {
      const pa = this.flagGeo.attributes.position as THREE.BufferAttribute, w = this.flagGeo.parameters.width, h = this.flagGeo.parameters.height, sad = this.kind === 'manhattan';
      for (let i = 0; i < pa.count; i++) {
        const u = pa.getX(i) / w + 0.5 /* 0 at the pole */, v = pa.getY(i) / h; void v;
        const ix = i % (this.flagGeo.parameters.widthSegments + 1), s = ix / this.flagGeo.parameters.widthSegments, iy = Math.floor(i / (this.flagGeo.parameters.widthSegments + 1)), yv = 0.5 - iy / this.flagGeo.parameters.heightSegments;
        void u;
        if (sad) { const y = yv * h - s * s * 0.012; pa.setXYZ(i, s * w * (1 - 0.35 * s), y - s * w * 0.0, 0.0016 * Math.sin(t * 1.4 + s * 3) * s); }
        else pa.setXYZ(i, s * w, yv * h, 0.0045 * Math.sin(t * 7 - s * 7 + 0.4) * s + 0.002 * Math.sin(t * 3 + s * 3));
      }
      pa.needsUpdate = true; this.flagGeo.computeVertexNormals();
    }
  }
  /** world-ish helper: the local point of the top of the model (where a hand grips) */
  readonly grip = V(0, 0.14, 0);
}

// ---------------------------------------------------------------------------------------------------------------- the contract
export const PAGE_W = 0.3, PAGE_L = 0.42;
export interface StampEv { tImpact: number; face: 'front' | 'back'; dx: number; dz: number; lead: number; tail: number }
export class Contract {
  readonly group = new THREE.Group();
  readonly flips: { t0: number; dur: number }[] = [];
  private N = 28; private M = 10;
  private rows: { p: THREE.Vector3; phi: number }[] = [];
  private gF: THREE.BufferGeometry; private gB: THREE.BufferGeometry; private posAttr: THREE.BufferAttribute;
  private under: THREE.Mesh[] = [];
  /** the page's resting spot on the table (hall-local) */
  readonly origin = V(0.0, MAP_Y + 0.0125, 0.3);
  readonly yaw = 0.05;
  private stamps: StampEv[] = [];
  private decals: { ev: StampEv; splat: THREE.Mesh; wax: THREE.Mesh; sg: THREE.BufferAttribute; wg: THREE.BufferAttribute }[] = [];
  constructor() {
    this.group.position.copy(this.origin); this.group.rotation.y = this.yaw;
    const N = this.N, M = this.M, nv = (N + 1) * (M + 1);
    this.posAttr = new THREE.BufferAttribute(new Float32Array(nv * 3), 3);
    const uvF = new Float32Array(nv * 2), uvB = new Float32Array(nv * 2), idx: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const k = i * (M + 1) + j; uvF[k * 2] = j / M; uvF[k * 2 + 1] = 1 - i / N; uvB[k * 2] = j / M; uvB[k * 2 + 1] = i / N; }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + 1, c = a + (M + 1), d = c + 1; idx.push(a, c, b, b, c, d); }
    // rows i go from the far (hinge) edge to the near edge; j goes from the left to the right edge. triangle winding: front face up (+y)
    this.gF = new THREE.BufferGeometry(); this.gF.setAttribute('position', this.posAttr); this.gF.setAttribute('uv', new THREE.BufferAttribute(uvF, 2)); this.gF.setIndex(idx);
    this.gB = new THREE.BufferGeometry(); this.gB.setAttribute('position', this.posAttr); this.gB.setAttribute('uv', new THREE.BufferAttribute(uvB, 2)); this.gB.setIndex(idx);
    const mf = new THREE.MeshStandardMaterial({ map: toTex(paintContract('front')), roughness: 0.9, side: THREE.FrontSide });
    const mb = new THREE.MeshStandardMaterial({ map: toTex(paintContract('back')), roughness: 0.9, side: THREE.BackSide });
    const front = new THREE.Mesh(this.gF, mf), back = new THREE.Mesh(this.gB, mb); back.userData.normalMaterial = new THREE.MeshNormalMaterial({ side: THREE.BackSide });
    for (const m of [front, back]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    // the writing blotter under the page (green leather, gold tooling, brass corners) and a second blank sheet peeking out
    const lea = new THREE.MeshStandardMaterial({ color: '#2f5a42', roughness: 0.6 }), brs = new THREE.MeshStandardMaterial({ color: '#d2a743', metalness: 0.6, roughness: 0.35 });
    box(0.4, 0.01, 0.54, lea, 0, -0.008, 0, this.group); // top at -0.003
    box(0.372, 0.001, 0.512, mat('#b8892f', { rough: 0.5, metal: 0.4 }), 0, -0.0025, 0, this.group); // gold tooling, top -0.002
    box(0.364, 0.001, 0.504, lea, 0, -0.0015, 0, this.group); // inner leather, top -0.001
    const sheet = box(0.285, 0.0012, 0.4, mat('#eadcb2', { rough: 0.95 }), 0.012, -0.0016, 0.006, this.group); sheet.rotation.y = -0.07; // a blank sheet under the contract, top -0.001
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const cp = box(0.05, 0.003, 0.05, brs, sx * 0.185, -0.0022, sz * 0.255, this.group); void cp; }
    this.rest();
    for (let k = 0; k < 6; k++) { this.makeDecal(); }
    this.update(0);
  }
  private rest() { for (let i = 0; i <= this.N; i++) this.rows.push({ p: V(0, 0, 0), phi: 0 }); }
  /** the page-turn: a hinge on the far edge, the sheet lifts, curls and lands face-down on the same footprint */
  flip(t0: number, dur = 1.1) { this.flips.push({ t0, dur }); }
  stamp(ev: StampEv) { this.stamps.push(ev); this.decals[this.stamps.length - 1].ev = ev; }
  private makeDecal() {
    const sg = new THREE.BufferGeometry(), nS = 9, pos = new Float32Array(nS * nS * 3), uv = new Float32Array(nS * nS * 2), ix: number[] = [];
    for (let i = 0; i < nS; i++) for (let j = 0; j < nS; j++) { uv[(i * nS + j) * 2] = j / (nS - 1); uv[(i * nS + j) * 2 + 1] = 1 - i / (nS - 1); }
    for (let i = 0; i < nS - 1; i++) for (let j = 0; j < nS - 1; j++) { const a = i * nS + j; ix.push(a, a + nS, a + 1, a + 1, a + nS, a + nS + 1); }
    const spa = new THREE.BufferAttribute(pos, 3); sg.setAttribute('position', spa); sg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); sg.setIndex(ix);
    const splat = noInk(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: SPL(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0.85, fog: false }))); splat.frustumCulled = false; splat.visible = false; splat.renderOrder = 3;
    // the wax coin: polar grid, raised by a thickness profile
    const wg = new THREE.BufferGeometry(), nr = 7, na = 32, wp = new Float32Array((1 + nr * na) * 3), wu = new Float32Array((1 + nr * na) * 2), wi: number[] = [];
    wu[0] = 0.5; wu[1] = 0.5; for (let i = 1; i <= nr; i++) for (let j = 0; j < na; j++) { const a = (j / na) * Math.PI * 2, k = 1 + (i - 1) * na + j; wu[k * 2] = 0.5 + Math.cos(a) * 0.5 * (i / nr); wu[k * 2 + 1] = 0.5 - Math.sin(a) * 0.5 * (i / nr); }
    const at = (i: number, j: number) => 1 + (i - 1) * na + ((j + na) % na);
    for (let j = 0; j < na; j++) wi.push(0, at(1, j + 1), at(1, j));
    for (let i = 1; i < nr; i++) for (let j = 0; j < na; j++) { const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1); wi.push(a, c, b, b, c, d); }
    const wpa = new THREE.BufferAttribute(wp, 3); wg.setAttribute('position', wpa); wg.setAttribute('uv', new THREE.BufferAttribute(wu, 2)); wg.setIndex(wi);
    const tx = toTex(paintSeal('wax'));
    const wax = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 2.5, roughness: 0.32, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide })); wax.frustumCulled = false; wax.castShadow = true; wax.visible = false;
    noInk(wax); this.group.add(splat, wax);
    this.decals.push({ ev: undefined as unknown as StampEv, splat, wax, sg: spa, wg: wpa });
  }
  /** the page's flip progress 0..1 at time t (the last flip that has started; earlier ones count as done) and how many flips are done: the side up */
  private state(t: number) {
    let done = 0, u = 0, a: { t0: number; dur: number } | null = null;
    for (const f of [...this.flips].sort((p, q) => p.t0 - q.t0)) { if (t >= f.t0 + f.dur) done++; else if (t >= f.t0) { a = f; u = (t - f.t0) / f.dur; } }
    return { done, u, active: a };
  }
  /** is the back face up at time t (after an odd number of flips)? */
  backUp(t: number) { const s = this.state(t); return (s.done % 2 === 1) || (s.active && s.done % 2 === 1); }
  /** table-local world position of a point on the (resting) page: dx right, dz toward the camera from the page centre */
  pageToLocal(dx: number, dz: number, yOff = 0) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return V(this.origin.x + dx * c + dz * s, this.origin.y + yOff, this.origin.z - dx * s + dz * c); }
  private pose(t: number) {
    const st = this.state(t), N = this.N;
    const flippedOdd = st.done % 2 === 1;
    // progress of the current flip, or the resting value
    let u: number, dirUp = !flippedOdd; // resting: front up (phi 0) or back up (phi PI)
    if (st.active) { u = st.u; dirUp = !flippedOdd; } else u = 0;
    const e = easeInOutCubic(u), th = st.active ? (flippedOdd ? Math.PI * (1 - e) : Math.PI * e) : (flippedOdd ? Math.PI : 0);
    const sinT = Math.sin(th), lift = st.active ? 0.07 * Math.sin(Math.PI * u) ** 1.3 : 0, kap = flippedOdd ? 0.75 : -0.75, shiftE = st.active ? (flippedOdd ? 1 - e : e) : (flippedOdd ? 1 : 0);
    let p = V(0, lift + 0.0004, -PAGE_L / 2 + PAGE_L * shiftE); const ds = PAGE_L / N;
    for (let i = 0; i <= N; i++) {
      const f = i / N, phi = th + kap * sinT * f * (st.active ? 1 : 0) + (st.active ? 0.12 * Math.sin(Math.PI * u) * f * f : 0);
      this.rows[i].p.copy(p); this.rows[i].phi = phi;
      p = p.clone().add(V(0, Math.sin(phi) * ds, Math.cos(phi) * ds));
    }
    void dirUp;
    return { th, sinT, active: !!st.active, u, flippedOdd };
  }
  /** a point on the page surface at a (-1..1 across) and f (0..1 from the far/hinge edge, in page-row space); returns local pos + the face-up normal (front face) */
  private surf(a: number, f: number, out: { p: THREE.Vector3; n: THREE.Vector3 }, sinT: number, bend: number) {
    const x = clamp01(f) * this.N, i = Math.min(this.N - 1, Math.floor(x)), w = x - i, r0 = this.rows[i], r1 = this.rows[i + 1];
    const phi = lerp(r0.phi, r1.phi, w);
    out.p.set(0, 0, 0).lerp(r0.p, 1 - w).addScaledVector(r1.p, w);
    const cup = a * a * 0.014 * bend * f, roll = a * PAGE_W / 2 * 0.2 * bend * f * (sinT >= 0 ? 1 : -1);
    out.n.set(0, Math.cos(phi), -Math.sin(phi));
    out.p.x += a * PAGE_W / 2; out.p.addScaledVector(out.n, cup + roll * 0.0); out.p.y += roll * 0.5;
    return out;
  }
  update(t: number) {
    const ps = this.pose(t), M = this.M, N = this.N, pa = this.posAttr, tmp = { p: V(0, 0, 0), n: V(0, 1, 0) };
    const bend = ps.active ? Math.sin(ps.th) : 0;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { this.surf((j / M) * 2 - 1, i / N, tmp, ps.th, Math.abs(bend)); const k = i * (M + 1) + j; pa.setXYZ(k, tmp.p.x, tmp.p.y, tmp.p.z); }
    pa.needsUpdate = true; this.gF.computeVertexNormals(); this.gB.setAttribute('normal', this.gF.attributes.normal);
    // decals ride the surface
    for (let di = 0; di < this.decals.length; di++) {
      const d = this.decals[di], ev = this.stamps[di];
      if (!ev || t < ev.tImpact) { d.splat.visible = d.wax.visible = false; continue; }
      const back = ev.face === 'back', f0 = back ? 0.5 - ev.dz / PAGE_L : 0.5 + ev.dz / PAGE_L, a0 = ev.dx / (PAGE_W / 2), tau = t - ev.tImpact;
      const pop = tau < 0.14 ? 0.55 + 0.7 * easeOutCubic(tau / 0.14) : 1.0 + 0.08 * Math.exp(-(tau - 0.14) * 9) * Math.cos((tau - 0.14) * 30), spread = 0.35 + 0.65 * easeOutCubic(clamp01(tau / 0.22));
      const side = back ? -1 : 1;
      // the splat
      const nS = 9, hs = 0.075 * spread, sa = d.sg;
      for (let i = 0; i < nS; i++) for (let j = 0; j < nS; j++) {
        const aa = a0 + ((j / (nS - 1)) * 2 - 1) * hs / (PAGE_W / 2), ff = f0 + ((i / (nS - 1)) * 2 - 1) * hs / PAGE_L * (back ? -1 : 1);
        this.surf(aa, ff, tmp, ps.th, Math.abs(bend)); const o = 0.0009 * side; sa.setXYZ(i * nS + j, tmp.p.x + tmp.n.x * o, tmp.p.y + tmp.n.y * o, tmp.p.z + tmp.n.z * o);
      }
      sa.needsUpdate = true; d.splat.visible = true; (d.splat.material as THREE.MeshBasicMaterial).opacity = 0.85 * smooth(0, 0.03, tau);
      // the wax coin
      const wa = d.wg, nr = 7, na = 32, R = 0.034 * pop;
      this.surf(a0, f0, tmp, ps.th, Math.abs(bend)); const c0 = tmp.p.clone(), n0 = tmp.n.clone().multiplyScalar(side);
      wa.setXYZ(0, c0.x + n0.x * 0.0052 * pop, c0.y + n0.y * 0.0052 * pop, c0.z + n0.z * 0.0052 * pop);
      for (let i = 1; i <= nr; i++) for (let j = 0; j < na; j++) {
        const an = (j / na) * Math.PI * 2, rr = (i / nr) * R, aa = a0 + Math.cos(an) * rr / (PAGE_W / 2), ff = f0 + Math.sin(an) * rr / PAGE_L * (back ? -1 : 1);
        this.surf(aa, ff, tmp, ps.th, Math.abs(bend)); const prof = (i / nr) < 0.84 ? 0.0052 * (1 - 0.35 * Math.pow(i / nr / 0.84, 2)) : 0.0052 * 0.65 * (1 - smooth(0.84, 1.0, i / nr)) + 0.0004; const o = prof * pop * side + 0.0006 * side;
        wa.setXYZ(1 + (i - 1) * na + j, tmp.p.x + tmp.n.x * o, tmp.p.y + tmp.n.y * o, tmp.p.z + tmp.n.z * o);
      }
      wa.needsUpdate = true; (d.wax.geometry as THREE.BufferGeometry).computeVertexNormals(); if (back) { /* normals of the back face point down along n: flip */ const nn = d.wax.geometry.attributes.normal as THREE.BufferAttribute; void nn; }
      d.wax.visible = true;
    }
    void ps;
  }
  /** the page-centre world pose (hall-local) at time t, for the NPC hand that turns the page */
  hinge(t: number) { void t; return this.pageToLocal(0, -PAGE_L / 2, 0.01); }
}
let _spl: THREE.Texture | null = null;
const SPL = () => (_spl ??= toTex(paintSeal('splat')));

// ---------------------------------------------------------------------------------------------------------------- the stamp
export const STAMP_REST = V(0.46, MAP_Y, 0.5);
export class Stamp {
  readonly group = new THREE.Group();
  private evs: StampEv[] = [];
  private tray: THREE.Group;
  readonly H = 0.185;
  constructor() {
    const brass = new THREE.MeshStandardMaterial({ color: '#d2a743', metalness: 0.7, roughness: 0.3, emissive: '#3a2605', emissiveIntensity: 0.3 });
    const wood = new THREE.MeshStandardMaterial({ color: '#8a4a22', roughness: 0.45 });
    // brass seal drum: a wide die with a milled edge, a waist, a turned boxwood handle with a mushroom knob
    const g = this.group;
    g.add(lathe([[0, 0], [0.043, 0], [0.046, 0.004], [0.046, 0.016], [0.04, 0.02], [0.03, 0.026], [0.02, 0.034], [0.018, 0.05], [0.026, 0.055], [0.028, 0.062]], brass, 30));
    g.add(lathe([[0.0, 0.0602], [0.024, 0.0602], [0.026, 0.066], [0.02, 0.078], [0.013, 0.094], [0.011, 0.112], [0.015, 0.124], [0.026, 0.138], [0.031, 0.156], [0.027, 0.172], [0.016, 0.182], [0, 0.186]], wood, 30));
    tor(0.0455, 0.0015, brass, 0, 0.01, 0, g, 32).rotation.x = Math.PI / 2; tor(0.0275, 0.0025, brass, 0, 0.0605, 0, g, 24).rotation.x = Math.PI / 2;
    const wx = new THREE.Mesh(new THREE.CircleGeometry(0.039, 28), new THREE.MeshStandardMaterial({ color: '#a8221a', roughness: 0.4 })); wx.rotation.x = Math.PI / 2; wx.position.y = -0.0008; g.add(wx);
    // the resting stand: a brass dish with a red wax lump beside it
    this.tray = new THREE.Group(); this.tray.position.copy(STAMP_REST);
    this.tray.add(lathe([[0, 0], [0.058, 0], [0.065, 0.004], [0.066, 0.01], [0.06, 0.011], [0.056, 0.006], [0, 0.005]], brass, 30));
    cyl(0.044, 0.044, 0.004, new THREE.MeshStandardMaterial({ color: '#8a1f1a', roughness: 0.9 }), 0, 0.0075, 0, 24, this.tray);
    const stick = cyl(0.007, 0.007, 0.09, new THREE.MeshStandardMaterial({ color: '#a8221a', roughness: 0.4 }), 0.1, 0.008, 0.02, 12, this.tray); stick.rotation.set(Math.PI / 2, 0, 0.5);
  }
  get trayGroup() { return this.tray; }
  add(ev: StampEv) { this.evs.push(ev); }
  /** pose at time t: base (contact point) in hall-local coords, scale.y squash, tilt; `target` converts an event to its table point */
  pose(t: number, target: (ev: StampEv) => THREE.Vector3) {
    const rest = { p: STAMP_REST.clone().add(V(0, 0.011, 0)), sy: 1, tilt: 0, spin: 0 };
    for (const e of this.evs) {
      const tA = e.tImpact - e.lead, tB = e.tImpact + e.tail; if (t < tA || t > tB) continue;
      const P = target(e), tI = e.tImpact, H1 = 0.16, H2 = 0.34;
      const res = { p: rest.p.clone(), sy: 1, tilt: 0, spin: 0 };
      if (t < tI - 0.55) { const u = easeInOutCubic((t - tA) / (tI - 0.55 - tA)); res.p.lerpVectors(rest.p, P.clone().setY(P.y + H1), u); res.p.y += 0.05 * Math.sin(Math.PI * u); res.tilt = -0.1 * Math.sin(Math.PI * u); }
      else if (t < tI - 0.2) { const u = (t - (tI - 0.55)) / 0.35; const eu = easeOutCubic(u); res.p.copy(P).setY(P.y + lerp(H1, H2, eu)); res.tilt = -0.14 * eu; res.sy = 1 + 0.05 * Math.sin(Math.PI * Math.min(1, u * 2)); res.spin = 0.06 * Math.sin(u * Math.PI); }
      else if (t < tI) { const u = (t - (tI - 0.2)) / 0.2; res.p.copy(P).setY(P.y + H2 * (1 - Math.pow(u, 2.4))); res.tilt = -0.14 * (1 - u); res.sy = 1 + 0.07 * u; }
      else if (t < tI + 0.14) { const tau = t - tI; res.p.copy(P); res.sy = 1 - 0.17 * Math.exp(-tau * 18) * Math.cos(tau * 34); res.tilt = 0.012 * Math.sin(tau * 60) * Math.exp(-tau * 14); }
      else if (t < tI + 0.5) { const u = easeOutCubic((t - (tI + 0.14)) / 0.36); res.p.copy(P).setY(P.y + 0.24 * u); res.sy = 1 + 0.05 * (1 - u); res.tilt = 0.07 * Math.sin(Math.PI * u); }
      else { const u = easeInOutCubic((t - (tI + 0.5)) / (tB - tI - 0.5)); const from = P.clone().setY(P.y + 0.24); res.p.lerpVectors(from, rest.p, u); res.p.y += 0.07 * Math.sin(Math.PI * u) * (1 - u * 0.2); res.tilt = 0.05 * Math.sin(Math.PI * u); }
      return res;
    }
    return rest;
  }
}

// ---------------------------------------------------------------------------------------------------------------- coins, nutmegs, quill
export function buildCoins(parent: THREE.Object3D, x: number, z: number) {
  const g = new THREE.Group(); g.position.set(x, MAP_Y, z); parent.add(g);
  const gold = new THREE.MeshStandardMaterial({ color: '#f0c030', metalness: 0.75, roughness: 0.28, emissive: '#6a4a08', emissiveIntensity: 0.28 }), goldD = new THREE.MeshStandardMaterial({ color: '#d9a62a', metalness: 0.7, roughness: 0.35, emissive: '#4a3205', emissiveIntensity: 0.25 });
  const r = rng(5), geo = new THREE.CylinderGeometry(0.0155, 0.0155, 0.0032, 20);
  const coins: THREE.Mesh[] = [];
  for (let i = 0; i < 74; i++) {
    const a = r() * Math.PI * 2, rad = Math.pow(r(), 0.6) * 0.1, h = Math.max(0, 0.04 * (1 - rad / 0.11)) * (0.6 + 0.4 * r());
    const m = new THREE.Mesh(geo, i % 3 ? gold : goldD); m.position.set(Math.cos(a) * rad, 0.002 + h + i * 0.00006, Math.sin(a) * rad); m.rotation.set((r() - 0.5) * 0.9 * (rad / 0.1 + 0.2), r() * 6, (r() - 0.5) * 0.9 * (rad / 0.1 + 0.2)); m.castShadow = m.receiveShadow = true; g.add(m); coins.push(m);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0135, 0.0009, 5, 16), goldD); rim.rotation.x = Math.PI / 2; rim.position.y = 0.0016; m.add(rim);
  }
  for (let i = 0; i < 12; i++) { const a = r() * Math.PI * 2, rad = 0.11 + r() * 0.07, m = new THREE.Mesh(geo, i % 2 ? gold : goldD); m.position.set(Math.cos(a) * rad, 0.0016, Math.sin(a) * rad); m.rotation.y = r() * 6; m.castShadow = true; g.add(m); }
  const st = new THREE.Mesh(geo, gold); st.position.set(0.12, 0.0155, 0.07); st.rotation.set(Math.PI / 2, 0, 0.6); st.castShadow = true; g.add(st);
  const tow = new THREE.Group(); tow.position.set(-0.115, 0, 0.03); g.add(tow); for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(geo, i % 2 ? gold : goldD); m.position.set((r() - 0.5) * 0.002, 0.0017 + i * 0.0033, (r() - 0.5) * 0.002); m.castShadow = true; tow.add(m); }
  return { group: g, coins };
}
export function buildNutmegBowl(parent: THREE.Object3D, x: number, z: number) {
  const g = new THREE.Group(); g.position.set(x, MAP_Y, z); parent.add(g);
  const brass = new THREE.MeshStandardMaterial({ color: '#d2a743', metalness: 0.7, roughness: 0.3, emissive: '#4a3205', emissiveIntensity: 0.4, side: THREE.DoubleSide });
  const bowl = lathe([[0, 0], [0.04, 0], [0.05, 0.006], [0.085, 0.03], [0.108, 0.07], [0.112, 0.078], [0.108, 0.08], [0.104, 0.074], [0.082, 0.038], [0.048, 0.014], [0, 0.011]], brass, 40); g.add(bowl);
  tor(0.11, 0.0025, brass, 0, 0.0785, 0, g, 40).rotation.x = Math.PI / 2;
  const nut = new THREE.MeshStandardMaterial({ color: '#74461c', emissive: '#ffbf45', emissiveIntensity: 0.26, roughness: 0.55, metalness: 0.1 });
  const nutB = new THREE.MeshStandardMaterial({ color: '#623a16', emissive: '#f0a830', emissiveIntensity: 0.24, roughness: 0.6, metalness: 0.1 });
  const r = rng(8), geo = new THREE.SphereGeometry(0.0175, 12, 9);
  for (let i = 0; i < 38; i++) { const a = r() * 6.28, rad = Math.pow(r(), 0.7) * 0.082, y = 0.035 + 0.04 * (1 - rad / 0.09) + r() * 0.012; const m = new THREE.Mesh(geo, i % 2 ? nut : nutB); m.scale.set(0.78, 1.12, 0.78); m.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad); m.rotation.set(r() * 3, r() * 3, r() * 3); m.castShadow = m.receiveShadow = true; g.add(m); }
  for (let i = 0; i < 5; i++) { const a = r() * 6.28, rad = 0.125 + r() * 0.04; const m = new THREE.Mesh(geo, nut); m.scale.set(0.82, 1, 0.82); m.position.set(Math.cos(a) * rad, 0.0145, Math.sin(a) * rad); m.rotation.set(1.5, 0, r() * 3); m.castShadow = true; g.add(m); }
  const h = glow('#ffb52a', 0.62, 0.5, 0, 0.1, 0, g); const l = new THREE.PointLight('#ffb030', 0.07, 1.3, 2); l.position.set(0, 0.16, 0.0); g.add(l);
  const sparks: Sparkle[] = [];
  for (let k = 0; k < 6; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: Island.sparkTex(), color: '#ffe08a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.layers.set(1); s.position.set((r() - 0.5) * 0.15, 0.09 + r() * 0.06, (r() - 0.5) * 0.15); s.scale.setScalar(0.0001); g.add(s); sparks.push({ s, ph: r() * 6, w: 2 + r() * 2, size: 0.045 }); }
  return { group: g, light: l, halo: h, update: (t: number) => { l.intensity = 0.07 * (1 + 0.06 * Math.sin(t * 2.3)); h.material.opacity = 0.85 + 0.15 * Math.sin(t * 2.6); for (const s of sparks) { s.s.scale.setScalar(Math.max(0.0001, s.size * Math.pow(Math.max(0, Math.sin(t * s.w + s.ph)), 6))); (s.s.material as THREE.SpriteMaterial).rotation = t * 0.4 + s.ph; } } };
}
export function buildInkwell(parent: THREE.Object3D, x: number, z: number) {
  const g = new THREE.Group(); g.position.set(x, MAP_Y, z); parent.add(g);
  const pew = new THREE.MeshStandardMaterial({ color: '#9a9ea8', metalness: 0.6, roughness: 0.35 }), glass = new THREE.MeshStandardMaterial({ color: '#141c3a', roughness: 0.12, metalness: 0.1 });
  g.add(lathe([[0, 0], [0.04, 0], [0.043, 0.004], [0.041, 0.034], [0.03, 0.044], [0.024, 0.05], [0.028, 0.054], [0.0, 0.054]], glass, 24));
  g.add(lathe([[0.0, 0.0], [0.046, 0.0], [0.046, 0.004], [0.0, 0.004]], pew, 24)); tor(0.0265, 0.003, pew, 0, 0.052, 0, g, 20).rotation.x = Math.PI / 2;
  const quill = new THREE.Group(); quill.position.set(0.006, 0.05, 0); quill.rotation.set(0.0, 0.0, -0.38); g.add(quill);
  { // a real goose quill: a curved shaft that droops at the tip, a barbed vane on both sides with a notched edge and three tone bands
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.006, 0.07, 0.002), V(0.018, 0.14, 0.008), V(0.036, 0.19, 0.022), V(0.06, 0.2, 0.04)]);
    const shaft = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0022, 6), mat('#efe8d6', { rough: 0.5, flat: false })); shaft.castShadow = true; quill.add(shaft);
    const N = 40, pos: number[] = [], col: number[] = [], idx: number[] = [], up = V(0, 0, 1);
    const tones = [[0.5, 0.46, 0.4], [0.36, 0.3, 0.24], [0.24, 0.2, 0.16], [0.1, 0.08, 0.07]];
    for (let i = 0; i <= N; i++) { const s0 = i / N, pt = curve.getPoint(0.14 + s0 * 0.86), tg = curve.getTangent(0.14 + s0 * 0.86), side = new THREE.Vector3().crossVectors(tg, up).normalize();
      const w = 0.04 * Math.sin(Math.PI * Math.pow(s0, 0.62)) * (0.8 + 0.2 * Math.sin(s0 * 40)) + 0.001, wl = w * (1 - 0.1 * s0), wr = w * 0.78;
      const band = s0 < 0.38 ? tones[0] : s0 < 0.7 ? (Math.floor(s0 * 60) % 2 ? tones[1] : tones[0]) : s0 < 0.9 ? tones[2] : tones[3];
      const notch = i % 2 === 0 ? 0.86 : 1;
      pos.push(pt.x - side.x * wl * notch, pt.y - side.y * wl * notch, pt.z - side.z * wl * notch, pt.x, pt.y, pt.z, pt.x + side.x * wr * notch, pt.y + side.y * wr * notch, pt.z + side.z * wr * notch);
      col.push(...band, band[0] * 0.8, band[1] * 0.78, band[2] * 0.75, ...band); if (i < N) { const a0 = i * 3; idx.push(a0, a0 + 3, a0 + 1, a0 + 1, a0 + 3, a0 + 4, a0 + 1, a0 + 4, a0 + 2, a0 + 2, a0 + 4, a0 + 5); } }
    const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gm.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gm.setIndex(idx); gm.computeVertexNormals();
    const vane = new THREE.Mesh(gm, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); quill.add(vane); }
  return { group: g, update: (t: number) => { quill.rotation.z = -0.38 + 0.004 * Math.sin(t * 1.1); } };
}
