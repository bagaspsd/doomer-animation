// Static + wind-driven pieces of the 1914 street: real-geometry cobbles, pavements, gas lamps, plane trees, cafe furniture, cloth flags,
// bunting, hills with a minaret, and the wooden signpost. All pure functions of t (wind is sin of t), nothing random at render time.
import * as THREE from 'three';
import { Parts, PartMat } from '../../engine/kit/props';
import { materials, metricUVs } from '../../engine/kit/materials';
import { canvasTexture } from '../../engine/paint';
import { easeInOutCubic, rng } from '../../engine/util';
import { archMats } from './street_arch';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2;
const noInkBasic = () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });

// ------------------------------------------------------------------------------------------------ cobblestones
export interface CobbleRegion { x0: number; x1: number; z0: number; z1: number; along: 'x' | 'z' }
export class Cobbles {
  readonly group = new THREE.Group();
  readonly chunks: { mesh: THREE.InstancedMesh; c: THREE.Vector3 }[] = [];
  /** small setts (~12 cm), 1-2 cm proud with chamfered tops, laid in overlapping fans (segmental arcs), tiny height / tilt / tone variance */
  constructor(regions: CobbleRegion[], seed = 5, cell = 0.125, step = 5) {
    const geo = new THREE.CylinderGeometry(0.4, 0.5, 1, 4, 1, false);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0, emissive: '#6a5240', emissiveIntensity: 0.5 });
    const pal = ['#9a8e7e', '#948774', '#a09484', '#8f8576', '#a3977f', '#8c8272', '#9b9084', '#968a78', '#928a80', '#a0968a'].map((c) => new THREE.Color(c));
    const r = rng(seed * 101 + 9);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    for (const rg of regions) {
      for (let cx = rg.x0; cx < rg.x1; cx += step) for (let cz = rg.z0; cz < rg.z1; cz += step) {
        const x1 = Math.min(rg.x1, cx + step), z1 = Math.min(rg.z1, cz + step);
        const items: { x: number; z: number; sx: number; sz: number; ry: number; rx: number; rz: number; h: number; c: THREE.Color }[] = [];
        // fan: arcs around a centre `fanR` behind the cell along the street; arcs are rows, stones are laid along them
        const alongX = rg.along === 'x';
        const fanR = 2.4;
        const fx = Math.floor((alongX ? cx : cz) / (fanR * 2)) ; // which fan along the street
        const fc = (fx + 0.5) * fanR * 2; // fan centre coordinate along the street
        const cAcross = alongX ? (rg.z0 + rg.z1) / 2 : (rg.x0 + rg.x1) / 2;
        const C = alongX ? new THREE.Vector2(fc, cAcross - 9.0) : new THREE.Vector2(cAcross - 9.0, fc);
        const dir = r() > 0.5 ? 1 : -1;
        void dir;
        const rowW = cell * 0.9;
        const rmin = Math.hypot((alongX ? cx : cx) - C.x, (alongX ? cz : cz) - C.y) - step * 1.6, rmax = rmin + step * 3.4;
        for (let R = Math.max(0.5, rmin); R < rmax; R += rowW) {
          const nA = Math.max(4, Math.floor((Math.PI * 2 * R) / (cell * 1.05)));
          const aStep = (Math.PI * 2) / nA;
          const off = (Math.round(R / rowW) % 2) * 0.5 * aStep;
          for (let k = 0; k < nA; k++) {
            const a = k * aStep + off;
            const x = C.x + Math.cos(a) * R, z = C.y + Math.sin(a) * R;
            if (x < cx || x >= x1 || z < cz || z >= z1) continue;
            const c = pal[Math.floor(r() * pal.length)].clone();
            c.offsetHSL(0, (r() - 0.5) * 0.02, (r() - 0.5) * 0.04);
            items.push({ x: x + (r() - 0.5) * 0.008, z: z + (r() - 0.5) * 0.008, sx: aStep * R * 0.93 * (0.9 + r() * 0.15), sz: rowW * 0.9, ry: -a + Math.PI / 2 + (r() - 0.5) * 0.12, rx: (r() - 0.5) * 0.06, rz: (r() - 0.5) * 0.06, h: 0.028 + r() * 0.016, c });
          }
        }
        if (!items.length) continue;
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        items.forEach((it, i) => {
          e.set(it.rx, it.ry, it.rz, 'YXZ');
          q.setFromEuler(e);
          s.set(it.sx, 0.07, it.sz);
          p.set(it.x, it.h - 0.035, it.z);
          m.compose(p, q, s);
          im.setMatrixAt(i, m);
          im.setColorAt(i, it.c);
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        im.castShadow = false; im.receiveShadow = true;
        this.group.add(im);
        this.chunks.push({ mesh: im, c: new THREE.Vector3((cx + x1) / 2, 0, (cz + z1) / 2) });
      }
    }
  }
  /** hide chunks that are far from the camera (the painted road plane below keeps the colour) */
  cull(cam: THREE.Vector3, range = 34) {
    for (const k of this.chunks) k.mesh.visible = Math.hypot(k.c.x - cam.x, k.c.z - cam.z) < range;
  }
}

// ------------------------------------------------------------------------------------------------ gas lamp
export function gasLampParts(P: Parts, glass: THREE.Material) {
  P.ao = null;
  const I = '#1d1b21';
  P.lathe([[0, 0], [0.24, 0], [0.24, 0.1], [0.17, 0.16], [0.13, 0.5], [0.1, 0.62], [0.075, 0.7], [0, 0.7]], I, 'iron', {}, 14);
  P.cyl(0.05, 0.06, 3.1, I, 'iron', { p: [0, 2.2, 0] }, 10);
  for (const y of [0.9, 2.2, 3.7]) P.tor(0.075, 0.016, I, 'iron', { p: [0, y, 0], r: [HP, 0, 0] }, 12, 5);
  P.rod([-0.3, 3.3, 0], [0.3, 3.3, 0], 0.016, I, 'iron', 5); // the lamplighter's ladder bar
  P.sph(0.03, I, 'iron', { p: [0.3, 3.3, 0] }, 6, 4); P.sph(0.03, I, 'iron', { p: [-0.3, 3.3, 0] }, 6, 4);
  P.lathe([[0, 3.74], [0.1, 3.74], [0.12, 3.8], [0.1, 3.86], [0, 3.86]], I, 'iron', {}, 10);
  // lantern: tapered glass cage, a flared roof and a finial
  P.cyl(0.19, 0.12, 0.08, I, 'iron', { p: [0, 3.9, 0] }, 8);
  const lens = new THREE.CylinderGeometry(0.2, 0.12, 0.5, 8);
  P.add(lens, '#fff0c0', glass, { p: [0, 4.19, 0] });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; P.rod([Math.cos(a) * 0.12, 3.94, Math.sin(a) * 0.12], [Math.cos(a) * 0.2, 4.44, Math.sin(a) * 0.2], 0.012, I, 'iron', 4); }
  P.cyl(0.04, 0.3, 0.2, I, 'iron', { p: [0, 4.54, 0] }, 8);
  P.sph(0.05, I, 'iron', { p: [0, 4.68, 0] }, 8, 6);
  P.rod([0, 4.7, 0], [0, 4.85, 0], 0.01, I, 'iron', 4);
}

// ------------------------------------------------------------------------------------------------ plane tree
function flatIco(rad: number) { const g = new THREE.IcosahedronGeometry(rad, 1).toNonIndexed(); g.computeVertexNormals(); return g; }
let barkMat: THREE.MeshStandardMaterial | null = null;
function bark() {
  if (barkMat) return barkMat;
  const tex = canvasTexture(256, 256, (c) => {
    const rr = rng(5);
    c.fillStyle = '#a79c86'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) { c.fillStyle = ['#d8d0bc', '#8c8068', '#bfb59c', '#6f6a58'][Math.floor(rr() * 4)]; c.beginPath(); c.ellipse(rr() * 256, rr() * 256, 8 + rr() * 26, 6 + rr() * 18, rr() * 3, 0, 7); c.fill(); }
  }, [1, 3]);
  barkMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  return barkMat;
}
export function planeTree(seed: number, H = 7.2): THREE.Group {
  const r = rng(seed * 31 + 7);
  const P = new Parts();
  P.ao = null;
  const trunk = '#ffffff';
  const pts: [number, number, number][] = [[0, 0, 0], [0.05, H * 0.25, 0.02], [-0.04, H * 0.5, 0.0], [0.0, H * 0.62, 0.03]];
  P.tube(pts, 0.2, trunk, bark(), { segs: 14, radial: 8 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r();
    P.tube([[0, H * 0.56, 0], [Math.cos(a) * 0.9, H * 0.7, Math.sin(a) * 0.9], [Math.cos(a) * 1.7, H * 0.82 + r() * 0.4, Math.sin(a) * 1.7]], 0.07, trunk, bark(), { segs: 8, radial: 5 });
  }
  // layered canopy: flattened leaf-cluster discs in tiers, lighter on top, darker underneath; smooth shapes so the cel bands do the shading
  const tiers: [number, number, number][] = [[0.0, 2.7, 14], [0.8, 2.3, 14], [1.55, 1.7, 11], [2.2, 1.0, 7]];
  for (const [dy, rad, n] of tiers) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.8, d = rad * (0.35 + r() * 0.5);
      const rr = 0.42 + r() * 0.3 + rad * 0.05;
      const y = H * 0.68 + dy + r() * 0.25;
      const light = 0.95 + dy * 0.16 + (r() - 0.5) * 0.3;
      const col = new THREE.Color('#7ba03e').multiplyScalar(light).getStyle();
      const geo = new THREE.IcosahedronGeometry(rr, 2);
      P.add(geo, col, 'paint', { p: [Math.cos(a) * d, y, Math.sin(a) * d], s: [1.2, 0.7, 1.2] });
    }
  }
  const g = P.build();
  const G = new THREE.Group();
  G.add(g);
  // an iron tree grille at the foot
  const PG = new Parts();
  PG.ao = null;
  PG.tor(0.5, 0.03, '#26232a', 'iron', { p: [0, 0.01, 0], r: [HP, 0, 0] }, 20, 5);
  PG.tor(0.3, 0.02, '#26232a', 'iron', { p: [0, 0.01, 0], r: [HP, 0, 0] }, 16, 4);
  G.add(PG.build());
  return G;
}

// ------------------------------------------------------------------------------------------------ cafe furniture
function bentwoodChair(P: Parts, x: number, z: number, yaw: number) {
  const c = '#4a2a1a';
  const T = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), ly, z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  P.group({ p: [x, 0, z], r: [0, yaw, 0] }, () => {
    P.cyl(0.2, 0.2, 0.035, '#c79a52', 'paint', { p: [0, 0.46, 0] }, 16); // cane seat
    P.tor(0.205, 0.018, c, 'mahogany', { p: [0, 0.44, 0], r: [HP, 0, 0] }, 20, 6);
    P.tor(0.19, 0.012, c, 'mahogany', { p: [0, 0.18, 0], r: [HP, 0, 0] }, 18, 5);
    for (const [sx, sz, bx, bz] of [[-0.17, 0.15, -0.2, 0.2], [0.17, 0.15, 0.2, 0.2], [-0.17, -0.17, -0.2, -0.19], [0.17, -0.17, 0.2, -0.19]] as number[][])
      P.rod([sx, 0.44, sz], [bx, 0.0, bz], 0.014, c, 'mahogany', 6);
    // back: two posts bent back, a hoop at the top (the Thonet No. 14 loop)
    for (const sx of [-1, 1]) P.tube([[sx * 0.17, 0.44, -0.17], [sx * 0.17, 0.66, -0.21], [sx * 0.16, 0.9, -0.2]], 0.014, c, 'mahogany', { segs: 8, radial: 5 });
    const loop: [number, number, number][] = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; loop.push([Math.cos(a) * 0.16, 0.9 + Math.sin(a) * 0.1, -0.2]); }
    P.tube(loop, 0.012, c, 'mahogany', { segs: 14, radial: 5 });
    P.tor(0.06, 0.009, c, 'mahogany', { p: [0, 0.72, -0.205] }, 12, 4);
  });
  void T;
}
function marbleTable(P: Parts, A: ReturnType<typeof archMats>, x: number, z: number, withTop = true) {
  const I = '#1d1b21';
  P.lathe([[0, 0], [0.2, 0], [0.21, 0.03], [0.07, 0.06], [0.04, 0.2], [0.05, 0.5], [0.04, 0.66], [0, 0.66]], I, 'iron', { p: [x, 0, z] }, 14);
  P.cyl(0.4, 0.4, 0.03, '#f4f0e8', A.marble, { p: [x, 0.7, z] }, 28);
  P.tor(0.4, 0.014, I, 'iron', { p: [x, 0.7, z], r: [HP, 0, 0] }, 28, 5);
  if (withTop) {
    // coffee cups and glasses on the marble
    P.lathe([[0, 0], [0.04, 0], [0.05, 0.02], [0.055, 0.06], [0.05, 0.065], [0.0, 0.05]], '#f6f1e4', 'china', { p: [x + 0.12, 0.715, z + 0.05] }, 12);
    P.cyl(0.075, 0.075, 0.008, '#f6f1e4', 'china', { p: [x + 0.12, 0.718, z + 0.05] }, 14);
    P.lathe([[0, 0], [0.03, 0], [0.034, 0.12], [0, 0.12]], '#bcd6e6', 'glass', { p: [x - 0.13, 0.715, z - 0.08] }, 10);
  }
}
export function cafeTerrace(tables: [number, number][], faceAngle: (i: number) => number[]): THREE.Group {
  const A = archMats();
  const P = new Parts();
  P.ao = null;
  tables.forEach(([x, z], i) => {
    marbleTable(P, A, x, z);
    for (const a of faceAngle(i)) bentwoodChair(P, x + Math.sin(a) * 0.58, z + Math.cos(a) * 0.58, a + Math.PI);
  });
  const G = new THREE.Group();
  G.add(P.build());
  return G;
}

/** plant tubs, an A-frame menu board, a barrel and crates: small things that make a pavement a place */
export function streetClutter(spots: { kind: 'tub' | 'menu' | 'barrel' | 'crates' | 'bench'; x: number; z: number; yaw?: number }[]): THREE.Group {
  const A = archMats();
  const P = new Parts();
  P.ao = null;
  const r = rng(77);
  for (const s of spots) {
    P.group({ p: [s.x, 0, s.z], r: [0, s.yaw ?? 0, 0] }, () => {
      if (s.kind === 'tub') {
        P.cyl(0.36, 0.3, 0.55, '#5b3a22', 'staves', { p: [0, 0.3, 0] }, 14);
        for (const y of [0.1, 0.5]) P.tor(0.34, 0.015, '#2a2630', 'iron', { p: [0, y + 0.02, 0], r: [HP, 0, 0] }, 14, 4);
        for (let i = 0; i < 9; i++) P.add(new THREE.IcosahedronGeometry(0.2 + r() * 0.13, 1), ['#3f7a35', '#5a9a41', '#2f6a30'][i % 3], 'paint', { p: [(r() - 0.5) * 0.5, 0.85 + r() * 0.75, (r() - 0.5) * 0.5], s: [1, 1.2, 1] });
      } else if (s.kind === 'menu') {
        for (const sx of [-1, 1]) P.box(0.55, 0.9, 0.03, '#3a2a1f', A.planks, { p: [0, 0.45, sx * 0.17], r: [sx * 0.2, 0, 0] }, 0);
        P.box(0.5, 0.55, 0.012, '#26302a', 'paint', { p: [0, 0.5, 0.22], r: [0.2, 0, 0] }, 0);
        P.box(0.5, 0.55, 0.012, '#26302a', 'paint', { p: [0, 0.5, -0.22], r: [-0.2, Math.PI, 0] }, 0);
      } else if (s.kind === 'barrel') {
        P.add(new THREE.CylinderGeometry(0.34, 0.34, 0.8, 16), '#b88a54', 'staves', { p: [0, 0.4, 0], s: [1, 1, 1] });
        for (const y of [0.1, 0.4, 0.7]) P.tor(0.345 - Math.abs(y - 0.4) * 0.0, 0.016, '#2a2630', 'iron', { p: [0, y, 0], r: [HP, 0, 0] }, 16, 4);
      } else if (s.kind === 'crates') {
        P.box(0.7, 0.45, 0.5, '#c29a62', A.planks, { p: [0, 0.23, 0] }, 0);
        P.box(0.6, 0.42, 0.45, '#b58a52', A.planks, { p: [0.1, 0.66, 0.02], r: [0, 0.35, 0] }, 0);
        for (let i = 0; i < 4; i++) P.sph(0.09, ['#c9402c', '#e6b22a', '#7aa83c', '#d7662a'][i], 'paint', { p: [-0.2 + i * 0.12, 0.5, 0.05 * (i % 2)] }, 8, 6);
      } else {
        P.box(1.5, 0.06, 0.4, '#6a4a30', A.planks, { p: [0, 0.48, 0] }, 0);
        P.box(1.5, 0.35, 0.05, '#6a4a30', A.planks, { p: [0, 0.78, -0.18], r: [-0.18, 0, 0] }, 0);
        for (const sx of [-1, 1]) { P.box(0.06, 0.48, 0.38, '#1d1b21', 'iron', { p: [sx * 0.66, 0.24, 0] }, 0); }
      }
    });
  }
  const G = new THREE.Group();
  G.add(P.build());
  return G;
}

// ------------------------------------------------------------------------------------------------ cloth: flags and bunting
const flagTex = (kind: 'habsburg' | 'austria' | 'hungary' | 'bosnia' | 'banner') => kind === 'banner' ? canvasTexture(160, 256, (c) => {
  c.fillStyle = '#f3c316'; c.fillRect(0, 0, 80, 256); c.fillStyle = '#161316'; c.fillRect(80, 0, 80, 256);
  c.fillStyle = '#161316'; c.beginPath(); c.arc(40, 110, 22, 0, 7); c.fill(); c.fillStyle = '#f3c316'; c.beginPath(); c.arc(120, 110, 22, 0, 7); c.fill();
  c.fillStyle = '#d19a1a'; for (let x = 0; x < 160; x += 8) c.fillRect(x, 238, 5, 18);
}) : canvasTexture(256, 160, (c) => {
  const W = 256, H = 160;
  const bands: Record<string, string[]> = { habsburg: ['#161316', '#f3c316'], austria: ['#c8102e', '#f6f1e6', '#c8102e'], hungary: ['#c8102e', '#f6f1e6', '#2f7d4f'], bosnia: ['#f3c316', '#161316'] };
  const b = bands[kind];
  const h = H / b.length;
  b.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, i * h, W, h + 1); });
  if (kind === 'habsburg' || kind === 'bosnia') { c.fillStyle = '#161316'; c.beginPath(); c.arc(W * 0.2, H * 0.5, H * 0.17, 0, 7); c.fill(); c.fillStyle = '#f3c316'; c.beginPath(); c.arc(W * 0.2, H * 0.5, H * 0.11, 0, 7); c.fill(); }
  // frayed, slightly washed edge
  const g = c.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(1, 'rgba(255,255,255,0.08)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
});
export class FlagCloth {
  readonly mesh: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  private sv: Float32Array; // the grid coordinates (s along the fly, v down the hoist), kept: the position buffer is overwritten every frame
  constructor(private p0: THREE.Vector3, private hoist: THREE.Vector3, private fly: THREE.Vector3, private L: number, private Wd: number, kind: 'habsburg' | 'austria' | 'hungary' | 'bosnia' | 'banner', private seed: number, private amp = 0.14, private droop = 0.15) {
    this.geo = new THREE.PlaneGeometry(1, 1, 16, 7);
    const p = this.geo.attributes.position as THREE.BufferAttribute;
    this.sv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { this.sv[i * 2] = p.getX(i) + 0.5; this.sv[i * 2 + 1] = 0.5 - p.getY(i); }
    const m = new THREE.MeshStandardMaterial({ map: flagTex(kind), side: THREE.DoubleSide, roughness: 0.9 });
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.userData.normalMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    this.mesh.castShadow = true; this.mesh.receiveShadow = false; this.mesh.frustumCulled = false;
    this.update(0);
  }
  update(t: number) {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const nrm = new THREE.Vector3().crossVectors(this.hoist, this.fly).normalize();
    const n = new THREE.Vector3(), q = new THREE.Vector3();
    const gust = 0.75 + 0.25 * Math.sin(t * 0.7 + this.seed) + 0.1 * Math.sin(t * 1.9 + this.seed * 2.3);
    for (let i = 0; i < pos.count; i++) {
      const s = this.sv[i * 2], v = this.sv[i * 2 + 1]; // s along the fly 0..1, v down the hoist 0..1
      const ph = s * 5.2 - t * 3.4 - this.seed + v * 0.9;
      const w = this.amp * gust * s * (Math.sin(ph) + 0.35 * Math.sin(ph * 2.1 + 1.0)) * (0.6 + 0.4 * v);
      const sag = this.droop * (1 - gust * 0.5) * s * s * v;
      q.copy(this.p0).addScaledVector(this.fly, s * this.L * (1 - 0.05 * Math.abs(w))).addScaledVector(this.hoist, -v * this.Wd);
      q.y -= sag;
      n.copy(nrm).multiplyScalar(w);
      pos.setXYZ(i, q.x + n.x, q.y + n.y, q.z + n.z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

export class Bunting {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private n: number;
  constructor(private a: THREE.Vector3, private b: THREE.Vector3, private sag: number, n: number, private seed: number, pal: string[]) {
    this.n = n;
    const verts = n * 6;
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    const col = new Float32Array(verts * 3);
    for (let i = 0; i < n; i++) { const c = new THREE.Color(pal[i % pal.length]); for (let k = 0; k < 6; k++) { col[(i * 6 + k) * 3] = c.r; col[(i * 6 + k) * 3 + 1] = c.g; col[(i * 6 + k) * 3 + 2] = c.b; } }
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
    this.mesh.userData.normalMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.update(0);
  }
  private P(s: number, out: THREE.Vector3) { return out.lerpVectors(this.a, this.b, s).setY(this.a.y + (this.b.y - this.a.y) * s - this.sag * 4 * s * (1 - s)); }
  update(t: number) {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const nr = this.geo.attributes.normal as THREE.BufferAttribute;
    const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), pm = new THREE.Vector3(), tip = new THREE.Vector3();
    const side = new THREE.Vector3().subVectors(this.b, this.a).setY(0).normalize();
    const perp = new THREE.Vector3(-side.z, 0, side.x);
    for (let i = 0; i < this.n; i++) {
      const s0 = (i + 0.12) / this.n, s1 = (i + 0.88) / this.n;
      this.P(s0, p0); this.P(s1, p1); this.P((s0 + s1) / 2, pm);
      const sway = Math.sin(t * 1.6 + i * 0.9 + this.seed) * 0.14 + Math.sin(t * 2.7 + i * 1.7) * 0.05;
      tip.copy(pm); tip.y -= 0.62; tip.addScaledVector(perp, sway); tip.addScaledVector(side, Math.sin(t * 2.1 + i * 1.3 + this.seed) * 0.05);
      const k = i * 6;
      pos.setXYZ(k, p0.x, p0.y, p0.z); pos.setXYZ(k + 1, p1.x, p1.y, p1.z); pos.setXYZ(k + 2, tip.x, tip.y, tip.z);
      pos.setXYZ(k + 3, p0.x, p0.y, p0.z); pos.setXYZ(k + 4, tip.x, tip.y, tip.z); pos.setXYZ(k + 5, p1.x, p1.y, p1.z);
      const nx = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(tip, p0)).normalize();
      for (let j = 0; j < 3; j++) nr.setXYZ(k + j, nx.x, nx.y, nx.z);
      for (let j = 3; j < 6; j++) nr.setXYZ(k + j, -nx.x, -nx.y, -nx.z);
    }
    pos.needsUpdate = true; nr.needsUpdate = true;
  }
}

// ------------------------------------------------------------------------------------------------ hills, houses, minaret
export function hills(seed = 3): THREE.Group {
  const G = new THREE.Group();
  const r = rng(seed * 13 + 1);
  const N = 200;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const nz = (a: number, k: number) => Math.sin(a * 3 + k) * 0.5 + Math.sin(a * 7.3 + k * 2.1) * 0.3 + Math.sin(a * 17.1 + k * 3.7) * 0.2;
  const hAt = (a: number, ring: number) => (38 + 20 * nz(a, 1.3) + 9 * nz(a * 2, 4)) * (1 + ring * 0.5);
  // rows from the foot up: dark forest, forest, meadow, scrub, rock
  const rowF = [-0.04, 0.16, 0.38, 0.62, 0.84, 1.0];
  const rowC = ['#4f7a52', '#476e4c', '#5f8456', '#6f8f5c', '#7d8f78', '#8e9a8c'].map((c) => new THREE.Color(c));
  const rings = [230, 300];
  let vBase = 0;
  rings.forEach((R, ri) => {
    const rows = rowF.length;
    for (let j = 0; j < rows; j++) for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const hh = hAt(a, ri) * (rowF[j] < 0 ? 1 : 1) * (0.92 + 0.12 * Math.sin(a * 31 + j * 2));
      const f = rowF[j];
      const rr = R * (1 - f * 0.28) * (1 + (r() - 0.5) * 0.03);
      const y = f < 0 ? -6 : hh * f * (0.96 + r() * 0.08) + (r() - 0.5) * 2.2;
      pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
      const c = rowC[j].clone().offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.07 + 0.03 * Math.sin(a * 23 + j));
      c.lerp(new THREE.Color('#9fb9d0'), 0.16 + ri * 0.25);
      col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < N; i++) {
      const a = vBase + j * (N + 1) + i, b = a + (N + 1);
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    vBase += rows * (N + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide }));
  m.userData.normalMaterial = noInkBasic();
  G.add(m);
  // scattered white houses with red roofs on the lower slopes
  const hg = new THREE.BoxGeometry(1, 1, 1);
  const hm = new THREE.MeshStandardMaterial({ color: '#efe4cc', roughness: 0.9 });
  const rg = new THREE.ConeGeometry(0.85, 0.7, 4);
  rg.rotateY(Math.PI / 4);
  const rm = new THREE.MeshStandardMaterial({ color: '#a9553a', roughness: 0.9 });
  const nh = 260;
  const hi = new THREE.InstancedMesh(hg, hm, nh), ri2 = new THREE.InstancedMesh(rg, rm, nh);
  const mm = new THREE.Matrix4();
  for (let i = 0; i < nh; i++) {
    const a = r() * Math.PI * 2, f = 0.12 + r() * 0.3;
    const rr = 230 * (1 - f * 0.28) - 1;
    const w = 6 + r() * 6, h = 5 + r() * 4;
    const hy = hAt(a, 0) * f * 0.97;
    mm.compose(V(Math.cos(a) * rr, hy + h / 2, Math.sin(a) * rr), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r() * 3), V(w, h, w * 0.9));
    hi.setMatrixAt(i, mm);
    mm.compose(V(Math.cos(a) * rr, hy + h + 1.7, Math.sin(a) * rr), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r() * 3), V(w * 1.15, 3.4, w * 1.1));
    ri2.setMatrixAt(i, mm);
  }
  hi.userData.normalMaterial = noInkBasic(); ri2.userData.normalMaterial = noInkBasic();
  hi.frustumCulled = false; ri2.frustumCulled = false;
  G.add(hi, ri2);
  return G;
}

export function minaret(h = 30): THREE.Group {
  const P = new Parts();
  P.ao = null;
  const w = '#efe6d2', c = '#7b8a92';
  P.cyl(1.9, 2.3, 3.5, w, 'paint', { p: [0, 1.75, 0] }, 12);
  P.cyl(0.95, 1.05, h * 0.62, w, 'paint', { p: [0, 3.5 + (h * 0.62) / 2, 0] }, 16);
  P.cyl(1.4, 1.0, 0.5, w, 'paint', { p: [0, 3.5 + h * 0.62 + 0.25, 0] }, 16);
  P.tor(1.35, 0.13, w, 'paint', { p: [0, 3.5 + h * 0.62 + 0.55, 0], r: [HP, 0, 0] }, 20, 5);
  P.cyl(0.95, 0.95, 1.6, w, 'paint', { p: [0, 3.5 + h * 0.62 + 1.4, 0] }, 16);
  P.cyl(0.02, 0.9, h * 0.2, c, 'paint', { p: [0, 3.5 + h * 0.62 + 2.2 + (h * 0.2) / 2, 0] }, 16);
  P.sph(0.2, '#d1a54a', 'brass', { p: [0, 3.5 + h * 0.62 + 2.2 + h * 0.2 + 0.2, 0] }, 8, 6);
  const G = new THREE.Group();
  G.add(P.build());
  return G;
}

// ------------------------------------------------------------------------------------------------ the signpost
export interface SignpostBuild { group: THREE.Group; top: THREE.Group }
function signFace(text: string, sub: string, dir: 1 | -1) {
  const tex = canvasTexture(1024, 256, (c) => {
    c.fillStyle = '#f1e8cc'; c.fillRect(0, 0, 1024, 256);
    c.strokeStyle = '#1b2a4a'; c.lineWidth = 12; c.strokeRect(10, 10, 1004, 236);
    c.strokeStyle = '#8a1f24'; c.lineWidth = 4; c.strokeRect(26, 26, 972, 204);
    c.fillStyle = '#17161c'; c.textAlign = 'center'; c.textBaseline = 'middle';
    let s = 118; c.font = `900 ${s}px "CapSans","Inter",serif`;
    while (c.measureText(text).width > 900 && s > 20) { s -= 4; c.font = `900 ${s}px "CapSans","Inter",serif`; }
    c.fillText(text, 512, 108);
    c.font = `700 52px "Inter",sans-serif`; c.fillStyle = '#5a1b1f';
    c.fillText(sub, 512, 196);
  });
  tex.anisotropy = 8;
  void dir;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
}
export function buildSignpost(): SignpostBuild {
  const A = archMats();
  const G = new THREE.Group();
  const P = new Parts();
  P.ao = null;
  // post: stone plinth, a square wooden post with chamfered cap
  P.box(0.5, 0.25, 0.5, '#9a948a', A.stone, { p: [0, 0.125, 0] }, 0);
  P.box(0.16, 2.4, 0.16, '#6a4a2e', A.planks, { p: [0, 1.45, 0] }, 0);
  P.box(0.24, 0.1, 0.24, '#4a3220', A.planks, { p: [0, 2.7, 0] }, 0);
  P.box(0.3, 0.08, 0.3, '#2c2018', A.dark, { p: [0, 0.3, 0] }, 0);
  for (const y of [0.9, 1.7]) P.box(0.2, 0.05, 0.2, '#1d1b21', 'iron', { p: [0, y, 0] }, 0);
  G.add(P.build());
  // the rotating top: spindle, two boards (arrow ends) on a hub, a finial
  const top = new THREE.Group();
  top.position.set(0, 2.75, 0);
  const T = new Parts();
  T.ao = null;
  T.cyl(0.04, 0.04, 0.9, '#1d1b21', 'iron', { p: [0, 0.35, 0] }, 8);
  T.lathe([[0, 0], [0.12, 0], [0.13, 0.06], [0.09, 0.12], [0.05, 0.16], [0, 0.16]], '#4a3220', 'mahogany', { p: [0, -0.05, 0] }, 10);
  T.sph(0.09, '#d1a54a', 'brass', { p: [0, 0.82, 0] }, 10, 8);
  T.cyl(0.015, 0.04, 0.16, '#d1a54a', 'brass', { p: [0, 0.93, 0] }, 6);
  const arrow = (len: number, h: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -h / 2); sh.lineTo(len - 0.2, -h / 2); sh.lineTo(len + 0.08, 0); sh.lineTo(len - 0.2, h / 2); sh.lineTo(0, h / 2); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 1 });
    g.translate(0, 0, -0.025);
    return g;
  };
  // board A: "Franz Josef Strasse" at the top, pointing along local -z; board B: "Cumurija / Latin bridge" below, pointing along local +x
  T.add(arrow(1.55, 0.36), '#d8c9a2', A.planks, { p: [0.02, 0.5, 0], r: [0, HP, 0] });
  T.add(arrow(1.55, 0.36), '#d8c9a2', A.planks, { p: [0.02, 0.05, 0], r: [0, 0, 0] });
  for (const [y, ry] of [[0.5, HP], [0.05, 0]] as [number, number][]) {
    T.rod([0.0, y - 0.05, 0.0], [0.0, y + 0.05, 0.0], 0.06, '#1d1b21', 'iron', 8);
    void ry;
  }
  top.add(T.build());
  const faces: [string, string, number, number][] = [['FRANZ JOSEF STRASSE', 'Ulica Franje Josipa', 0.5, HP], ['ĆUMURIJA', 'Latinska ćuprija  ·  Latin Bridge', 0.05, 0]];
  for (const [txt, sub, y, ry] of faces) {
    const holder = new THREE.Group();
    holder.position.set(0.02, y, 0);
    holder.rotation.y = ry;
    for (const side of [1, -1] as const) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.31), signFace(txt, sub, side));
      pl.position.set(0.72, 0, side * 0.034);
      if (side < 0) { pl.rotation.y = Math.PI; pl.position.x = 0.72; }
      holder.add(pl);
    }
    top.add(holder);
  }
  G.add(top);
  return { group: G, top };
}

export function easeSpin(u: number) { return easeInOutCubic(Math.min(1, Math.max(0, u))); }
void materials; void metricUVs; void V; void ({} as PartMat);
