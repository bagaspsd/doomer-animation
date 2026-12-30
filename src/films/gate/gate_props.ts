// GATE SET: the physical props. Every builder returns plain THREE groups; every pose is a pure function of t (see gate.ts for the timeline API).
// toll barrier (striped pole, counterweight, fork post, chains + bell), carved tax board + painted OPEN sign, spice sacks, gold coin towers,
// crowns on a velvet cushion, coin purses, the spice cart (spoked wheels, donkey with a straw hat), crates, barrels, the stone plaque, dust + sparkles.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paint } from '../../engine/paint';
import { clamp01, easeOutCubic, lerp, rng } from '../../engine/util';
import { Parts } from '../../engine/kit/props';
import { noInk } from '../run/hall_props';
import { paintOpenSign, paintPlaque, paintStripes, paintTarp, paintTaxBoard, toTex } from './gate_art';
import { paintSparkle } from '../run/hall_art';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2;
export const smooth = (a: number, b: number, x: number) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
/** damped spring step response 0 -> 1 (overshoot), u in seconds since the start */
export const springOut = (u: number, w = 14, z = 0.42) => { if (u <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * u) * (Math.cos(wd * u) + ((z * w) / wd) * Math.sin(wd * u)); };
const shadowed = <T extends THREE.Object3D>(o: T) => { o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = true; me.receiveShadow = true; } }); return o; };
export const goldM = () => new THREE.MeshStandardMaterial({ color: '#e8a91c', metalness: 0.6, roughness: 0.3, emissive: '#7a4a00', emissiveIntensity: 0.4 });
const ironM = () => new THREE.MeshStandardMaterial({ color: '#34323a', metalness: 0.55, roughness: 0.5 });
const woodM = (base: string, seed = 5, scale = 1.4) => paint('wood', { base, seed, grime: 0.05, rough: 0.75, bump: 0.9, scale });
const mUV = (g: THREE.BufferGeometry, su: number, sv: number) => { const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); uv.needsUpdate = true; return g; };

// ================================================================================================================================ dust + sparkles
export class Sparkles {
  readonly group = new THREE.Group();
  private ev: { t0: number; p: THREE.Vector3; n: number; s: number; sp: number; seed: number }[] = [];
  private pool: THREE.Mesh[] = []; private tex = toTex(paintSparkle());
  constructor(max = 40) {
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < max; i++) { const m = noInk(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, color: '#ffe6a0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }))); m.visible = false; m.renderOrder = 8; m.castShadow = m.receiveShadow = false; this.group.add(m); this.pool.push(m); }
  }
  add(t0: number, p: THREE.Vector3, o: { n?: number; size?: number; spread?: number } = {}) { this.ev.push({ t0, p: p.clone(), n: o.n ?? 9, s: o.size ?? 0.35, sp: o.spread ?? 1.0, seed: this.ev.length * 7 + 3 }); }
  update(t: number, cam?: THREE.Camera) {
    let k = 0; for (const m of this.pool) m.visible = false;
    for (const e of this.ev) {
      const tau = t - e.t0; if (tau < 0 || tau > 1.2) continue; const r = rng(e.seed);
      for (let i = 0; i < e.n && k < this.pool.length; i++) {
        const a = r() * 6.283, el = (r() - 0.3) * 1.4, sp = (0.5 + r() * 0.9) * e.sp, ph = r() * 6, life = 0.7 + r() * 0.5;
        const u = tau / life; if (u >= 1) continue;
        const m = this.pool[k++]; m.visible = true;
        m.position.set(e.p.x + Math.cos(a) * Math.cos(el) * sp * easeOutCubic(u) * 0.9, e.p.y + Math.sin(el) * sp * easeOutCubic(u) * 0.9 - 0.25 * u * u, e.p.z + Math.sin(a) * Math.cos(el) * sp * easeOutCubic(u) * 0.9);
        const sc = e.s * (0.5 + r() * 0.9) * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (0.7 + 0.3 * Math.sin(tau * 22 + ph)); m.scale.set(sc, sc, 1);
        (m.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - u * u);
        if (cam) m.quaternion.copy(cam.quaternion); m.rotateZ(ph + tau * 2);
      }
    }
  }
}

// ================================================================================================================================ chains
export class Chain {
  readonly mesh: THREE.InstancedMesh; private n: number; private link: number;
  constructor(n = 14, link = 0.1) {
    this.n = n; this.link = link;
    const g = new THREE.TorusGeometry(link * 0.42, link * 0.1, 6, 12); g.scale(1, 1.55, 1);
    this.mesh = new THREE.InstancedMesh(g, ironM(), n); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
  }
  /** a quadratic curve a -> b bulging by `sag` towards `bulge` (unit); links are laid evenly along it */
  pose(a: THREE.Vector3, b: THREE.Vector3, sag: number, bulge = V(0, -1, 0)) {
    const c = a.clone().add(b).multiplyScalar(0.5).addScaledVector(bulge, sag * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), p = new THREE.Vector3(), tg = new THREE.Vector3(), one = V(1, 1, 1);
    const roll = new THREE.Quaternion();
    for (let i = 0; i < this.n; i++) {
      const u = (i + 0.5) / this.n, w = 1 - u;
      p.set(w * w * a.x + 2 * w * u * c.x + u * u * b.x, w * w * a.y + 2 * w * u * c.y + u * u * b.y, w * w * a.z + 2 * w * u * c.z + u * u * b.z);
      tg.set(2 * w * (c.x - a.x) + 2 * u * (b.x - c.x), 2 * w * (c.y - a.y) + 2 * u * (b.y - c.y), 2 * w * (c.z - a.z) + 2 * u * (b.z - c.z)).normalize();
      q.setFromUnitVectors(up, tg.clone().negate().multiplyScalar(-1)); roll.setFromAxisAngle(up, i % 2 ? HP : 0);
      m.compose(p, q.clone().multiply(roll), one); this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  get len() { return this.n * this.link * 0.74; }
}

// ================================================================================================================================ the toll barrier
export const BAR = { x: -3.0, y: 1.35, hingeZ: -3.1, short: 0.85, long: 6.2, up: 1.22 };
export function buildBarrier() {
  const G = new THREE.Group(); G.position.set(BAR.x, 0, BAR.hingeZ);
  const wood = woodM('#8a5c34', 3, 1.2), woodD = woodM('#5e3b20', 8, 1.2), stone = paint('stone', { base: '#cdb68a', seed: 4, grime: 0.2, rough: 1, bump: 1.2, scale: 0.7 }), iron = ironM();
  const rb = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, par: THREE.Object3D, rad = 0.025) => { const g = new RoundedBoxGeometry(w, h, d, 2, rad); mUV(g, w * 1.3, h * 1.3); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  // hinge post: two timbers + footing + cap + axle
  rb(1.0, 0.3, 1.0, stone, 0, 0.15, 0, G, 0.06);
  for (const dx of [-0.2, 0.2]) { rb(0.26, 1.95, 0.34, wood, dx, 1.2, 0, G, 0.03); }
  rb(0.64, 0.12, 0.44, woodD, 0, 2.2, 0, G, 0.03); rb(0.5, 0.1, 0.28, woodD, 0, 2.3, 0, G, 0.03);
  for (const y of [0.55, 1.05, 1.95]) rb(0.7, 0.07, 0.4, new THREE.MeshStandardMaterial({ color: '#2d2a30', metalness: 0.5, roughness: 0.55 }), 0, y, 0, G, 0.02);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.9, 14), iron); axle.rotation.z = HP; axle.position.set(0, BAR.y, 0); axle.castShadow = true; G.add(axle);
  for (const dx of [-0.46, 0.46]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 16), iron); w.rotation.z = HP; w.position.set(dx, BAR.y, 0); G.add(w); }
  // the pole (pivot group): striped, tapered, brass finial, counterweight on the short arm
  const pivot = new THREE.Group(); pivot.position.set(0, BAR.y, 0); G.add(pivot);
  const sm = new THREE.MeshStandardMaterial({ map: toTex(paintStripes(), true, true), roughness: 0.7 });
  const L = BAR.long + BAR.short;
  const pg = new THREE.CylinderGeometry(0.085, 0.115, L, 20, 1); mUV(pg, 1, 1);
  const pole = new THREE.Mesh(pg, sm); pole.rotation.x = HP; pole.position.z = (BAR.long - BAR.short) / 2; pole.castShadow = pole.receiveShadow = true; pivot.add(pole);
  const gold = goldM();
  const fin = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), gold); fin.position.z = BAR.long + 0.04; fin.castShadow = true; pivot.add(fin);
  for (const z of [BAR.long - 0.05, -BAR.short + 0.05]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 20), iron); ring.position.z = z; pivot.add(ring); }
  // counterweight: stone block with iron straps and a ring
  const cw = new THREE.Group(); cw.position.set(0, 0, -BAR.short + 0.05); pivot.add(cw);
  rb(0.62, 0.58, 0.56, stone, 0, 0, -0.1, cw, 0.08);
  for (const z of [-0.28, 0.06]) rb(0.66, 0.62, 0.05, iron, 0, 0, z, cw, 0.02);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 16), iron); eye.position.set(0, -0.34, -0.1); cw.add(eye);
  // fork post at the far end where the pole rests
  const fork = new THREE.Group(); G.add(fork); fork.position.z = BAR.long - 0.4;
  rb(0.8, 0.26, 0.8, stone, 0, 0.13, 0, fork, 0.06); rb(0.3, 1.1, 0.3, wood, 0, 0.8, 0, fork, 0.03);
  for (const dx of [-0.17, 0.17]) { const h = rb(0.1, 0.4, 0.16, woodD, dx, 1.5, 0, fork, 0.02); h.rotation.z = -dx * 1.1; }
  rb(0.28, 0.08, 0.2, iron, 0, 1.22, 0, fork, 0.015);
  const forkTop = fork;
  // chains: pole tip pendulum with a brass bell; swag chain between two eyelets
  const tipChain = new Chain(11, 0.1), swag = new Chain(24, 0.1);
  const bell = new THREE.Mesh(new THREE.LatheGeometry([[0.0, 0.2], [0.05, 0.2], [0.07, 0.17], [0.1, 0.09], [0.15, 0.0], [0.17, -0.04], [0.14, -0.04]].map(([r, y]) => new THREE.Vector2(r, y)), 18), new THREE.MeshStandardMaterial({ color: '#e0a830', metalness: 0.7, roughness: 0.3, emissive: '#5a3a00', emissiveIntensity: 0.3, side: THREE.DoubleSide }));
  bell.castShadow = true;
  const clap = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), iron);
  const world = new THREE.Group(); world.add(tipChain.mesh, swag.mesh, bell, clap); // posed in barrier-group space by Gate.update
  G.add(world);
  shadowed(G);
  return { group: G, pivot, cw, forkTop, tipChain, swag, bell, clap, pole, world };
}

// ================================================================================================================================ boards
const boardShape = (w: number, h: number, arch: boolean, r = 0.1) => {
  const s = new THREE.Shape(); const x = w / 2;
  if (arch) { s.moveTo(-x, 0); s.lineTo(x, 0); s.lineTo(x, h - x); s.absarc(0, h - x, x, 0, Math.PI, false); s.lineTo(-x, 0); }
  else { s.moveTo(-x + r, 0); s.lineTo(x - r, 0); s.quadraticCurveTo(x, 0, x, r); s.lineTo(x, h - r); s.quadraticCurveTo(x, h, x - r, h); s.lineTo(-x + r, h); s.quadraticCurveTo(-x, h, -x, h - r); s.lineTo(-x, r); s.quadraticCurveTo(-x, 0, -x + r, 0); }
  return s;
};
/** shape (x, y) -> world: shape x -> +z, shape y -> y, shape z (depth) -> -x (front faces the west) */
const toWorldBoard = (g: THREE.BufferGeometry, depth: number) => { g.rotateY(-HP); g.translate(0, 0, 0); void depth; return g; };
function boardMesh(w: number, h: number, arch: boolean, thick: number, faceMap: HTMLCanvasElement, bumpMap: HTMLCanvasElement | null, bodyMat: THREE.Material, faceRough = 0.78) {
  const g = new THREE.Group();
  const sh = boardShape(w, h, arch);
  const body = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 20 }); body.translate(0, 0, -thick);
  mUV(body, 1.2, 1.2); const bm = new THREE.Mesh(toWorldBoard(body, thick), bodyMat); bm.castShadow = bm.receiveShadow = true; g.add(bm);
  const fg = new THREE.ShapeGeometry(boardShape(w - 0.01, h - 0.01, arch), 24); const p = fg.attributes.position as THREE.BufferAttribute, uv = fg.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, p.getY(i) / h);
  fg.translate(0, 0, 0.0035 + 0.018);
  const fm = new THREE.MeshStandardMaterial({ map: toTex(faceMap, true), bumpMap: bumpMap ? toTex(bumpMap, false) : null, bumpScale: 4.5, roughness: faceRough });
  const face = new THREE.Mesh(toWorldBoard(fg, thick), fm); face.receiveShadow = true; face.castShadow = false; g.add(face);
  return g;
}
export function buildTaxBoard() {
  const G = new THREE.Group(); const wood = woodM('#6b4528', 6, 1.0);
  const { map, bump } = paintTaxBoard();
  const board = boardMesh(1.7, 2.1, true, 0.12, map, bump, wood); board.position.y = 0.62; G.add(board);
  // posts (z = +-1.0), cross beams, a little pitched roof of planks (the booth hat)
  for (const z of [-1.0, 1.0]) { const p = new THREE.Mesh(new RoundedBoxGeometry(0.2, 2.95, 0.2, 2, 0.03), wood); mUV(p.geometry, 1, 3); p.position.set(0.12, 1.47, z); p.castShadow = p.receiveShadow = true; G.add(p); const f = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.2, 0.5, 2, 0.05), paint('stone', { base: '#cdb68a', seed: 4, grime: 0.2, rough: 1, bump: 1.2, scale: 0.7 })); f.position.set(0.12, 0.1, z); f.castShadow = true; G.add(f); }
  const roofM = woodM('#7a4a28', 9, 0.9);
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.07, 2.5, 1, 0.02), roofM); mUV(r.geometry, 1, 3); r.position.set(0.12 + s * 0.24 * -1 * 0 + (s * -0.0), 3.03 + 0.12, 0); r.rotation.x = 0; r.position.x = 0.12 - s * 0.26; r.rotation.z = s * 0.52; r.castShadow = true; G.add(r); }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.55, 8), woodM('#4a2c18', 2, 1)); ridge.rotation.x = HP; ridge.position.set(0.12, 3.26, 0); G.add(ridge);
  return shadowed(G);
}
export function buildOpenSign() {
  const G = new THREE.Group(); const wood = woodM('#c89a58', 12, 1.0);
  const sign = boardMesh(1.7, 1.45, false, 0.1, paintOpenSign(), null, wood, 0.7); sign.position.y = 0.0; G.add(sign);
  // hangs by two ropes/chains from a crossbar between the same posts (the bar belongs to the gate, the sign swings under it)
  return { group: shadowed(G), sign };
}

// ================================================================================================================================ sacks
let BURL: THREE.MeshStandardMaterial | null = null;
const burlap = (tint = '#ffffff') => { BURL ??= paint('burlap', { base: '#cdbb98', seed: 3, grime: 0, rough: 1, bump: 2.2, scale: 0.6 }) as THREE.MeshStandardMaterial; if (tint === '#ffffff') return BURL; const m = BURL.clone(); m.color = new THREE.Color(tint); return m; };
export function sackGeo(seed: number, h = 0.9, r = 0.27, open = false) {
  const R = rng(seed * 13 + 5);
  const pts: [number, number][] = open
    ? [[0, 0], [0.62, 0.012], [0.9, 0.08], [1.04, 0.3], [1.06, 0.55], [0.98, 0.78], [0.9, 0.92], [0.98, 0.97], [1.0, 1.02], [0.9, 1.04], [0.8, 0.98]]
    : [[0, 0], [0.62, 0.012], [0.9, 0.08], [1.04, 0.3], [1.06, 0.55], [0.96, 0.78], [0.78, 0.92], [0.5, 1.0], [0.34, 1.08], [0.44, 1.14], [0.3, 1.22], [0.12, 1.26], [0.0, 1.22]];
  const g = new THREE.LatheGeometry(pts.map(([rr, y]) => new THREE.Vector2(rr * r, y * h * (open ? 0.98 : 0.8))), 32, 0, Math.PI * 2);
  const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute; const ph = R() * 6, ph2 = R() * 6;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), rr = Math.hypot(x, z), yy = y / h;
    const fold = 1 + 0.07 * Math.sin(a * 5 + ph + yy * 3) + 0.05 * Math.sin(a * 3 + ph2) * (0.4 + yy);
    const nx = rr * fold * Math.cos(a) * 1.12, nz = rr * fold * Math.sin(a) * 0.86;
    p.setXYZ(i, nx + 0.06 * yy * yy, y - 0.03 * Math.sin(a * 4 + ph) * (1 - yy), nz);
    uv.setXY(i, (a / (Math.PI * 2)) * 2 * Math.PI * r / 1.0, y);
  }
  g.computeVertexNormals(); return g;
}
export interface SackOpts { seed: number; open?: boolean; spice?: string; tint?: string; h?: number; r?: number; tag?: boolean }
export function buildSack(o: SackOpts) {
  const G = new THREE.Group(); const h = o.h ?? 0.9, r = o.r ?? 0.27;
  const m = new THREE.Mesh(sackGeo(o.seed, h, r, !!o.open), burlap(o.tint)); m.castShadow = m.receiveShadow = true; G.add(m);
  if (o.open) {
    const hm = new THREE.MeshStandardMaterial({ color: o.spice ?? '#2a2320', roughness: 0.9, vertexColors: false });
    const heap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.82, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), hm); heap.scale.set(1.08, 0.9, 0.84); heap.position.y = h * 0.93; heap.castShadow = heap.receiveShadow = true; G.add(heap);
    // peppercorns on the heap (tiny spheres) when it is black pepper
    if (!o.spice || o.spice === '#2a2320') {
      const R = rng(o.seed + 9), pc = new THREE.InstancedMesh(new THREE.SphereGeometry(0.019, 6, 5), new THREE.MeshStandardMaterial({ color: '#3a2e28', roughness: 0.45 }), 150);
      const mm = new THREE.Matrix4();
      for (let i = 0; i < 150; i++) { const a = R() * 6.283, rr = Math.sqrt(R()) * r * 0.8, y = h * 0.93 + Math.sqrt(Math.max(0, 1 - (rr / (r * 0.82)) ** 2)) * r * 0.82 * 0.9 * 0.93; mm.compose(V(Math.cos(a) * rr * 1.08, y - 0.01, Math.sin(a) * rr * 0.84), new THREE.Quaternion(), V(1 + R() * 0.3, 1, 1 + R() * 0.3)); pc.setMatrixAt(i, mm); }
      G.add(pc);
    }
  } else {
    const rope = new THREE.Mesh(new THREE.TorusGeometry(r * 0.36, 0.024, 8, 18), new THREE.MeshStandardMaterial({ color: '#8a6a3c', roughness: 1 })); rope.rotation.x = HP; rope.position.set(0.03, h * 0.8 * 1.0 + 0.03, 0); rope.castShadow = true; G.add(rope);
    if (o.spice) { const dust = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: o.spice, roughness: 1 })); dust.scale.set(1, 0.4, 0.8); dust.position.set(0.02, h * 0.78 - 0.03, 0); dust.visible = false; G.add(dust); }
  }
  return G;
}

// ================================================================================================================================ gold coins
export function coinGeo() {
  // a crisp disc (own flat caps, no smooth-shaded dome) + a raised rim ring on each face; vertex tones: edge darker, rim brighter, face a touch deeper
  const parts: THREE.BufferGeometry[] = [];
  const tone = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number, nx: number, ny: number) => number) => { const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
  parts.push(tone(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 22, 1), (x, y, z, nx, ny) => (Math.abs(ny) > 0.5 ? 0.88 : 0.62)));
  for (const s of [1, -1]) { const t = new THREE.TorusGeometry(0.082, 0.0065, 5, 22); t.rotateX(HP); t.translate(0, s * 0.0152, 0); parts.push(tone(t, () => 1.25)); }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
}
export class CoinPile {
  readonly mesh: THREE.InstancedMesh; readonly n: number;
  private base: { x: number; y: number; z: number; ry: number; tw: number; tower: number; idx: number; rx: number; rz: number }[] = [];
  private towerTop: number[] = [];
  count: number;
  constructor(seed = 11) {
    const R = rng(seed * 31 + 7), heights = [64, 44, 31, 22];
    const towers: [number, number][] = [[0, 0], [0.27, 0.08], [-0.22, 0.2], [0.12, -0.26]];
    heights.forEach((hN, ti) => { for (let i = 0; i < hN; i++) this.base.push({ x: towers[ti][0] + (R() - 0.5) * 0.02, y: i * 0.0215 + 0.01, z: towers[ti][1] + (R() - 0.5) * 0.02, ry: R() * 6.28, tw: (R() - 0.5) * 0.045, tower: ti, idx: i, rx: (R() - 0.5) * 0.05, rz: (R() - 0.5) * 0.05 }); this.towerTop.push(hN); });
    // a heap of coins around the base, and a few spilled further out
    for (let i = 0; i < 150; i++) { const a = R() * 6.283, rr = 0.3 + Math.pow(R(), 0.7) * 0.8, hh = Math.max(0, 0.14 * (1 - rr / 1.1)) * R(); this.base.push({ x: Math.cos(a) * rr, y: hh + 0.01, z: Math.sin(a) * rr, ry: R() * 6.28, tw: 0, tower: -1, idx: i, rx: (R() - 0.5) * 0.45, rz: (R() - 0.5) * 0.45 }); }
    this.n = this.base.length; this.count = this.n;
    const cm = goldM(); cm.vertexColors = true; this.mesh = new THREE.InstancedMesh(coinGeo(), cm, this.n); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    const cl = new THREE.Color(); for (let i = 0; i < this.n; i++) { cl.set('#ffffff').multiplyScalar(0.84 + R() * 0.24); this.mesh.setColorAt(i, cl); }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  /** grow: 0..1 fraction of the coins present (towers grow from the heap up, coins pop with a spring), wobble: sway of the towers at time t */
  update(t: number, grow: number, tOf: (i: number) => number, wob = 1) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(), s = V();
    let c = 0;
    for (let i = 0; i < this.n; i++) {
      const b = this.base[i]; const k = grow >= 1 ? 1 : springOut(grow * this.n * 0.0 + (t - tOf(i)), 16, 0.5);
      if (grow < 1 && t < tOf(i)) { m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, m); continue; }
      let x = b.x, z = b.z, y = b.y;
      if (b.tower >= 0) { const hh = b.idx * 0.0215, sw = wob * (0.0014 * hh * hh * 18) * Math.sin(t * (1.9 + b.tower * 0.31) + b.tower * 2) + wob * b.tw * Math.sin(t * 0.9 + b.idx * 0.2) * 0.4; x += sw; z += wob * 0.0009 * hh * hh * 18 * Math.sin(t * 1.5 + b.tower); }
      e.set(b.rx, b.ry, b.rz); q.setFromEuler(e); p.set(x, y, z); const sc = Math.max(0.0001, k); s.set(sc, sc, sc); m.compose(p, q, s); this.mesh.setMatrixAt(i, m); c++;
    }
    void c; this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** order in which coins appear when growing: heap first, then towers bottom-up (round-robin) */
  appearIndex(i: number) { const b = this.base[i]; return b.tower < 0 ? b.idx * 0.4 : 150 * 0.4 + b.idx * 4 + b.tower; }
  get total() { return this.n; }
}

// ================================================================================================================================ crowns, cushion, purses
export function buildCrown(seed: number, s = 1) {
  const G = new THREE.Group(); const gold = goldM(), velvet = new THREE.MeshStandardMaterial({ color: '#8c1e34', roughness: 1 });
  const band = new THREE.Mesh(new THREE.LatheGeometry([[0.14, 0.0], [0.15, 0.015], [0.155, 0.075], [0.145, 0.09], [0.135, 0.075], [0.135, 0.015]].map(([r, y]) => new THREE.Vector2(r, y)), 28), gold); G.add(band);
  const R = rng(seed), n = 5 + (seed % 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283; const pt = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12 + 0.03 * (i % 2), 6), gold); pt.position.set(Math.cos(a) * 0.145, 0.15 + 0.015 * (i % 2), Math.sin(a) * 0.145); G.add(pt);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), gold); ball.position.set(Math.cos(a) * 0.145, 0.225 + 0.03 * (i % 2), Math.sin(a) * 0.145); G.add(ball);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshStandardMaterial({ color: ['#d63a3a', '#2f8ae0', '#2fb86a'][i % 3], roughness: 0.15, emissive: ['#601010', '#103060', '#104a28'][i % 3], emissiveIntensity: 0.7 })); gem.position.set(Math.cos(a) * 0.158, 0.048, Math.sin(a) * 0.158); gem.scale.set(1, 1.3, 1); G.add(gem);
  }
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 10, 0, 6.283, 0, 1.2), velvet); cap.position.y = 0.07; cap.scale.y = 0.75; G.add(cap);
  void R; G.scale.setScalar(s); return shadowed(G);
}
export function buildCushion() {
  const G = new THREE.Group();
  // stool: three splayed legs + round seat; cushion with sag, piping, tassels
  const wood = woodM('#6b4528', 6, 1.2);
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 28), wood); seat.position.y = 0.62; G.add(seat);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.4; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.66, 8), wood); l.position.set(Math.cos(a) * 0.28, 0.3, Math.sin(a) * 0.28); l.rotation.z = -Math.cos(a) * 0.16; l.rotation.x = Math.sin(a) * 0.16; G.add(l); }
  const cg = new THREE.BoxGeometry(0.78, 0.2, 0.52, 14, 4, 10); const p = cg.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const ux = Math.abs(x) / 0.39, uz = Math.abs(z) / 0.26; const bulge = 1 - Math.pow(Math.max(ux, uz), 3.2); const k = 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - (Math.pow(ux, 2.4) + Math.pow(uz, 2.4)) * 0.5)); p.setXYZ(i, x * (0.96 + 0.04 * k), y > 0 ? y * (0.55 + 0.8 * bulge * 0.5) - 0.02 * (1 - bulge) : y * 0.8, z * (0.96 + 0.04 * k)); }
  cg.computeVertexNormals();
  const velvet = new THREE.MeshStandardMaterial({ color: '#a21f3a', roughness: 1, emissive: '#3a0814', emissiveIntensity: 0.25 });
  const cush = new THREE.Mesh(cg, velvet); cush.position.y = 0.76; G.add(cush);
  const gold = goldM();
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
    const tb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), gold); tb.position.set(sx * 0.4, 0.72, sz * 0.27); G.add(tb);
    const tas = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 10), gold); tas.position.set(sx * 0.44, 0.62, sz * 0.3); tas.rotation.x = Math.PI; tas.rotation.z = sx * 0.3; G.add(tas);
  }
  const crowns = [buildCrown(1, 1.0), buildCrown(2, 0.86), buildCrown(3, 0.74)]; crowns[0].position.set(-0.22, 0.83, 0.0); crowns[1].position.set(0.05, 0.83, -0.08); crowns[2].position.set(0.26, 0.83, 0.06); crowns[0].rotation.z = 0.04; crowns[2].rotation.z = -0.07;
  crowns.forEach((c) => G.add(c));
  return { group: shadowed(G), crowns, cushionTop: V(0, 0.84, 0) };
}
export function buildPurse(seed: number) {
  const G = new THREE.Group(); const cols = ['#7a1e2c', '#1f5a3a', '#233e7a', '#6a3a8a'];
  const cloth = new THREE.MeshStandardMaterial({ color: cols[seed % cols.length], roughness: 0.95, emissive: '#1a0a10', emissiveIntensity: 0.2 });
  const pts: [number, number][] = [[0, 0], [0.09, 0.005], [0.145, 0.05], [0.16, 0.11], [0.12, 0.18], [0.07, 0.225], [0.04, 0.245], [0.07, 0.275], [0.05, 0.3], [0.0, 0.3]];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20), cloth); body.castShadow = true; G.add(body);
  const gold = goldM();
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 16), gold); tie.rotation.x = HP; tie.position.y = 0.24; G.add(tie);
  const tas = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.07, 6), gold); tas.position.set(0.06, 0.205, 0.02); tas.rotation.z = 2.7; G.add(tas);
  const coin = new THREE.Mesh(coinGeo(), goldM()); coin.rotation.x = HP; coin.scale.setScalar(0.75); coin.position.set(0, 0.115, 0.152); G.add(coin);
  return shadowed(G);
}

// ================================================================================================================================ cart + donkey
export const CART = { wheelR: 0.72, axleZ: 0.92, bedY: 0.88 };
export function buildWheel(seed: number) {
  const G = new THREE.Group(); const wood = woodM('#7a4f2a', seed, 1.2), iron = ironM();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.05, 10, 40), wood); rim.castShadow = true; G.add(rim);
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.028, 8, 44), iron); tyre.scale.set(1, 1, 1.5); tyre.castShadow = true; G.add(tyre);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; const sp = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.64, 0.07, 1, 0.02), wood); sp.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0); sp.rotation.z = a - HP; sp.castShadow = true; G.add(sp); }
  const hub = new THREE.Mesh(new THREE.LatheGeometry([[0.0, 0.1], [0.07, 0.1], [0.13, 0.06], [0.14, 0.0], [0.13, -0.06], [0.07, -0.1], [0.0, -0.1]].map(([r, y]) => new THREE.Vector2(r, y)), 16), wood); hub.rotation.x = HP; hub.castShadow = true; G.add(hub);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), iron); cap.position.z = 0.1; G.add(cap);
  return G;
}
export function buildDonkey() {
  const G = new THREE.Group(); const R = rng(5);
  const fur = new THREE.MeshStandardMaterial({ color: '#a4917d', roughness: 1, emissive: '#2a2018', emissiveIntensity: 0.15 });
  const furL = new THREE.MeshStandardMaterial({ color: '#eadfcf', roughness: 1 }), dark = new THREE.MeshStandardMaterial({ color: '#4a3a30', roughness: 1 }), pink = new THREE.MeshStandardMaterial({ color: '#d79a8f', roughness: 1 });
  const body = new THREE.Group(); G.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), fur); torso.scale.set(1.5, 0.82, 0.72); torso.position.set(0, 1.06, 0); body.add(torso);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 12, 0, 6.283, HP * 0.9, HP * 0.9), furL); belly.scale.set(1.5, 0.78, 0.7); belly.position.set(0, 1.06, 0); body.add(belly);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 12), fur); rump.scale.set(1.0, 0.95, 0.78); rump.position.set(-0.52, 1.1, 0); body.add(rump);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 12), fur); chest.scale.set(0.95, 1.0, 0.78); chest.position.set(0.52, 1.14, 0); body.add(chest);
  const neck = new THREE.Group(); neck.position.set(0.7, 1.3, 0); body.add(neck);
  const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 0.62, 14), fur); nk.position.set(0.13, 0.22, 0); nk.rotation.z = -0.62; neck.add(nk);
  const head = new THREE.Group(); head.position.set(0.4, 0.5, 0); neck.add(head);
  const sk = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), fur); sk.scale.set(1.15, 1.0, 0.92); head.add(sk);
  const muz = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), furL); muz.scale.set(1.3, 0.95, 0.95); muz.position.set(0.22, -0.1, 0); muz.rotation.z = -0.35; head.add(muz);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), dark); nose.scale.set(1, 0.7, 1.1); nose.position.set(0.36, -0.14, 0); head.add(nose);
  for (const z of [-0.07, 0.07]) { const n = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), new THREE.MeshStandardMaterial({ color: '#1a1010' })); n.position.set(0.425, -0.12, z * 1.2); head.add(n); }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 6, 14, 3.0), dark); mouth.position.set(0.31, -0.2, 0.0); mouth.rotation.set(0, HP, 0); head.add(mouth);
  const eyes: THREE.Group[] = [];
  for (const z of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(0.1, 0.07, z * 0.165); head.add(eg);
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), new THREE.MeshStandardMaterial({ color: '#fffdf4', roughness: 0.3 })); w.scale.set(1, 1.1, 0.7); eg.add(w);
    const pu = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: '#1a1210', roughness: 0.3 })); pu.position.set(0.016, -0.004, z * 0.026); eg.add(pu);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 8, 0, 6.283, 0, HP), fur); lid.scale.set(1, 1.1, 0.74); lid.position.y = 0.0; lid.rotation.x = 0; eg.add(lid); eg.userData.lid = lid; eyes.push(eg);
  }
  const ears: THREE.Group[] = [];
  for (const z of [-1, 1]) { const e = new THREE.Group(); e.position.set(-0.06, 0.17, z * 0.1); const c = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.42, 10), fur); c.position.y = 0.2; e.add(c); const inn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.34, 8), pink); inn.position.set(0.02, 0.2, z * 0.012); inn.scale.set(0.5, 1, 1); e.add(inn); e.rotation.x = -z * 0.38; e.rotation.z = -0.22; head.add(e); ears.push(e); }
  // straw hat (brim + crown + red band) sitting between the ears
  const straw = new THREE.MeshStandardMaterial({ color: '#e0bf6c', roughness: 1, emissive: '#4a3810', emissiveIntensity: 0.2 });
  const hat = new THREE.Group(); hat.position.set(-0.03, 0.2, 0); hat.rotation.z = 0.12; head.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.02, 30), straw); hat.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.17, 20), straw); crown.position.y = 0.09; hat.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.171, 0.175, 0.035, 20), new THREE.MeshStandardMaterial({ color: '#c9322a', roughness: 0.9 })); band.position.y = 0.035; hat.add(band);
  const flower = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffd23a' })); flower.position.set(0.14, 0.04, 0.1); hat.add(flower);
  // mane + forelock
  for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 5), dark); m.position.set(-0.04 + i * 0.07, 0.38 - i * 0.045, 0); m.rotation.z = 0.5; nk.add(m); m.position.set(0.12 - i * 0.0, -0.22 + i * 0.09, 0); m.rotation.z = 0.15; m.rotation.y = 0; }
  // legs: pivot at hip, upper+lower, hoof
  const legs: THREE.Group[] = [];
  for (const [x, z] of [[0.55, -0.22], [-0.55, 0.22], [0.55, 0.22], [-0.55, -0.22]] as [number, number][]) {
    const lg = new THREE.Group(); lg.position.set(x, 0.86, z); body.add(lg);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.065, 0.46, 10), fur); up.position.y = -0.23; lg.add(up);
    const kn = new THREE.Group(); kn.position.y = -0.46; lg.add(kn);
    const lo = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.4, 9), fur); lo.position.y = -0.2; kn.add(lo);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.07, 0.07, 10), dark); hoof.position.y = -0.43; kn.add(hoof);
    lg.userData.knee = kn; legs.push(lg);
  }
  // tail: swishing tube + tuft
  const tail = new THREE.Group(); tail.position.set(-0.9, 1.2, 0); body.add(tail);
  const tl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.5, 8), fur); tl.position.y = -0.25; tail.add(tl);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), dark); tuft.scale.set(0.9, 1.7, 0.9); tuft.position.y = -0.58; tail.add(tuft);
  // harness: collar + a strap round the belly
  const lea = new THREE.MeshStandardMaterial({ color: '#6a3c20', roughness: 0.7 });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.05, 8, 20), lea); collar.position.set(0.25, 0.08, 0); collar.rotation.y = HP; collar.rotation.x = 0.0; collar.rotation.z = -0.62; nk.add(collar); collar.position.set(0.0, 0.0, 0); collar.rotation.set(HP, 0, 0); collar.position.y = -0.16;
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 6, 24), lea); strap.rotation.y = HP; strap.scale.set(1, 1, 0.74); strap.position.set(0.05, 1.05, 0); body.add(strap);
  void R; shadowed(G);
  return { group: G, body, neck, head, legs, tail, ears, eyes, torso, hat };
}
export function buildCart() {
  const G = new THREE.Group(); const wood = woodM('#8a5a30', 4, 1.0), woodD = woodM('#6a4224', 14, 1.0), iron = ironM();
  const rb = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, par: THREE.Object3D, rad = 0.02) => { const g = new RoundedBoxGeometry(w, h, d, 2, rad); mUV(g, Math.max(w, d) * 1.2, h * 1.2); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  const body = new THREE.Group(); G.add(body);
  // floor planks, side boards, front board, rear tailgate, two cross beams, axle
  for (let i = 0; i < 7; i++) rb(2.3, 0.06, 0.2, i % 2 ? wood : woodD, 0, CART.bedY, -0.69 + i * 0.23, body, 0.012);
  for (const z of [-0.78, 0.78]) { rb(2.34, 0.34, 0.07, wood, 0, CART.bedY + 0.2, z, body); rb(2.4, 0.06, 0.1, woodD, 0, CART.bedY + 0.4, z, body); for (let i = 0; i < 5; i++) rb(0.08, 0.38, 0.09, woodD, -1.0 + i * 0.5, CART.bedY + 0.2, z, body, 0.015); }
  rb(0.07, 0.4, 1.6, wood, 1.18, CART.bedY + 0.2, 0, body); rb(0.07, 0.3, 1.6, wood, -1.18, CART.bedY + 0.15, 0, body);
  for (const x of [-0.8, 0.5]) rb(0.1, 0.1, 1.62, woodD, x, CART.bedY - 0.1, 0, body);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 10), iron); axle.rotation.x = HP; axle.position.set(-0.1, CART.wheelR, 0); axle.castShadow = true; G.add(axle);
  // driver bench with a back rail
  const bench = new THREE.Group(); bench.position.set(0.72, CART.bedY + 0.34, 0); body.add(bench);
  rb(0.5, 0.07, 1.3, wood, 0, 0, 0, bench); for (const z of [-0.55, 0.55]) rb(0.08, 0.34, 0.08, woodD, 0.05, -0.17, z, bench);
  // shafts to the donkey (two long poles, slightly rising), with iron brackets
  for (const z of [-0.5, 0.5]) { const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.9, 8), woodD); sh.rotation.z = -HP + 0.05; sh.position.set(2.3, CART.bedY - 0.02 + 0.1, z); sh.castShadow = true; G.add(sh); }
  const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8), woodD); yoke.rotation.x = HP; yoke.position.set(3.7, CART.bedY + 0.2, 0); G.add(yoke);
  // wheels (spin about z)
  const wheels: THREE.Group[] = [];
  for (const z of [-CART.axleZ, CART.axleZ]) { const w = buildWheel(z > 0 ? 5 : 6); w.position.set(-0.1, CART.wheelR, z); G.add(w); wheels.push(w); }
  // cargo: spice sacks stacked in the bed, a barrel, a bundle of red chillies hanging at the back
  const cargo = new THREE.Group(); body.add(cargo);
  const sacks: [number, number, number, number, SackOpts][] = [
    [-0.78, CART.bedY + 0.03, -0.35, 0.3, { seed: 21, tint: '#f6ecd6', spice: '#c93a1a' }], [-0.78, CART.bedY + 0.03, 0.3, -0.2, { seed: 22, tint: '#f2e6cc', spice: '#e0a31a' }], [-0.2, CART.bedY + 0.03, -0.38, 0.1, { seed: 23, tint: '#eadcc0' }],
    [-0.28, CART.bedY + 0.03, 0.3, -0.5, { seed: 24, tint: '#f0e2c6' }], [-0.52, CART.bedY + 0.62, -0.05, 0.4, { seed: 25, tint: '#f4e8d0', h: 0.8 }], [0.3, CART.bedY + 0.03, -0.35, 0.0, { seed: 26, tint: '#ebdec2', h: 0.75 }],
  ];
  sacks.forEach(([x, y, z, ry, o]) => { const s = buildSack({ r: 0.27, h: 0.85, ...o }); s.position.set(x, y, z); s.rotation.y = ry; cargo.add(s); });
  const sp = buildSack({ seed: 27, open: true, spice: '#2a2320', r: 0.27, h: 0.8, tint: '#efe0c4' }); sp.position.set(0.3, CART.bedY + 0.03, 0.34); sp.rotation.y = 0.6; cargo.add(sp);
  const pepper = buildPepperGarland(); pepper.position.set(-1.22, CART.bedY + 0.18, 0); body.add(pepper);
  // anchors (cart-local): the Sailor's seat on the bench, the cargo top, the step by the wheel
  const anchors = { seat: V(0.72, CART.bedY + 0.34 + 0.04, 0.05), cargo: V(-0.3, CART.bedY + 0.9, 0), step: V(0.2, 0, CART.axleZ + 0.55), donkeyHead: V(4.6, 1.9, 0) };
  const don = buildDonkey(); don.group.position.set(3.7, 0, 0); G.add(don.group);
  shadowed(G);
  return { group: G, body, wheels, donkey: don, anchors };
}
function buildPepperGarland() {
  const G = new THREE.Group(); const red = new THREE.MeshStandardMaterial({ color: '#d12a1c', roughness: 0.45, emissive: '#400a06', emissiveIntensity: 0.3 });
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 6), new THREE.MeshStandardMaterial({ color: '#8a6a3c' })); cord.rotation.x = HP; G.add(cord);
  for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 4, 8), red); c.position.set(0.02 * (i % 2), -0.12, -0.6 + i * 0.15); c.rotation.z = 0.08 * (i % 3); G.add(c); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.05, 5), new THREE.MeshStandardMaterial({ color: '#3a7a3a' })); st.position.set(c.position.x, -0.02, c.position.z); G.add(st); }
  return shadowed(G);
}

// ================================================================================================================================ crates + barrels
export function buildCrate(seed: number, w = 0.9, h = 0.6, d = 0.7, spice?: string) {
  const G = new THREE.Group(); const wood = woodM(['#8a5a30', '#7a4f2a', '#946438'][seed % 3], seed, 1.0), woodD = woodM('#5a3820', seed + 3, 1.0);
  const rb = (ww: number, hh: number, dd: number, m: THREE.Material, x: number, y: number, z: number) => { const g = new RoundedBoxGeometry(ww, hh, dd, 2, 0.012); mUV(g, Math.max(ww, dd) * 1.4, hh * 1.4); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; G.add(o); };
  const n = 4; for (let i = 0; i < n; i++) { const y = (i + 0.5) * (h / n); rb(w, h / n - 0.012, d, i % 2 ? wood : woodD, 0, y, 0); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(0.07, h + 0.02, 0.07, woodD, sx * (w / 2 - 0.02), h / 2, sz * (d / 2 - 0.02));
  rb(w + 0.02, 0.05, 0.08, woodD, 0, h, d / 2 - 0.0); rb(w + 0.02, 0.05, 0.08, woodD, 0, h, -d / 2 + 0.0); rb(0.08, 0.05, d, woodD, w / 2, h, 0); rb(0.08, 0.05, d, woodD, -w / 2, h, 0);
  if (spice) { const heap = new THREE.Mesh(new THREE.SphereGeometry(Math.min(w, d) * 0.46, 16, 8, 0, 6.283, 0, 1.05), new THREE.MeshStandardMaterial({ color: spice, roughness: 1 })); heap.scale.set(w / (Math.min(w, d)) * 0.95, 0.55, d / Math.min(w, d) * 0.95); heap.position.y = h - 0.02; heap.castShadow = true; G.add(heap); }
  return G;
}
export function buildBarrel(seed: number, spice?: string) {
  const G = new THREE.Group(); const wood = woodM(['#8a5a30', '#7a4f2a'][seed % 2], seed, 1.0), iron = ironM();
  const pr: [number, number][] = [[0, 0], [0.26, 0], [0.32, 0.18], [0.35, 0.45], [0.32, 0.72], [0.27, 0.9], [0.0, 0.9]];
  const g = new THREE.LatheGeometry(pr.map(([r, y]) => new THREE.Vector2(r, y)), 22); mUV(g, 2.2, 1.0); const b = new THREE.Mesh(g, wood); b.castShadow = b.receiveShadow = true; G.add(b);
  for (const [y, r] of [[0.12, 0.29], [0.3, 0.34], [0.6, 0.345], [0.8, 0.3]] as [number, number][]) { const h = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 28), iron); h.rotation.x = HP; h.position.y = y; h.castShadow = true; G.add(h); }
  if (spice) { const top = new THREE.Mesh(new THREE.CircleGeometry(0.255, 22), new THREE.MeshStandardMaterial({ color: spice, roughness: 1 })); top.rotation.x = -HP; top.position.y = 0.92; G.add(top); const dome = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 8, 0, 6.283, 0, 0.9), new THREE.MeshStandardMaterial({ color: spice, roughness: 1 })); dome.scale.y = 0.4; dome.position.y = 0.89; dome.castShadow = true; G.add(dome); }
  return G;
}
/** a stack of closed spice sacks (pyramid), seeded */
export function buildSackStack(seed: number, rows = 3) {
  const G = new THREE.Group(); const R = rng(seed * 5 + 1); let k = 0;
  const tints = ['#f6ecd6', '#efe0c4', '#f2e6cc', '#eadcc0'];
  for (let r = 0; r < rows; r++) for (let i = 0; i < rows - r; i++) { const s = buildSack({ seed: seed * 10 + k++, tint: tints[k % 4], r: 0.28, h: 0.82, spice: R() > 0.6 ? '#c93a1a' : undefined }); s.rotation.set(HP * 0.97, R() * 6, 0); s.rotation.set(0, R() * 6.28, 0); const lie = new THREE.Group(); lie.add(s); lie.rotation.z = HP; lie.position.set((i - (rows - r - 1) / 2) * 0.62 + (R() - 0.5) * 0.04, 0.3 + r * 0.46, (R() - 0.5) * 0.06); lie.rotation.y = 0; G.add(lie); lie.rotation.x = (R() - 0.5) * 0.12; s.position.set(0, -0.4, 0); lie.rotation.set((R() - 0.5) * 0.1, (R() - 0.5) * 0.3, HP); }
  return G;
}

// ================================================================================================================================ the stone plaque
/** hidden (not rendered, no text texture) until t >= t0; then a heavy slab wrapped in a dusty tarp is lowered on two ropes from the parapet rings (a dust cloud covers its start),
 *  thuds into its niche, and the tarp is hauled up to uncover the gold-cut lettering */
export function buildPlaque() {
  const G = new THREE.Group(); G.visible = false;
  const W = 3.4, H = 2.0, T = 0.36, DROP = 2.3;
  const rockM = new THREE.MeshStandardMaterial({ color: '#7a6e5c', roughness: 1, emissive: '#2a2218', emissiveIntensity: 0.1 });
  const slab = new THREE.Group(); G.add(slab);
  const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, T, 3, 0.06), rockM); body.castShadow = body.receiveShadow = true; slab.add(body);
  const frame = new THREE.Mesh(new RoundedBoxGeometry(W + 0.34, H + 0.34, 0.2, 3, 0.07), new THREE.MeshStandardMaterial({ color: '#8c7f68', roughness: 1, emissive: '#2a2218', emissiveIntensity: 0.1 })); frame.position.z = -0.12; frame.castShadow = true; slab.add(frame);
  // studs at the corners
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const st = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), goldM()); st.position.set(sx * (W / 2 + 0.07), sy * (H / 2 + 0.07), 0.04); slab.add(st); }
  const textMat = new THREE.MeshStandardMaterial({ color: '#7a6e5c', roughness: 0.9, emissive: '#2a2218', emissiveIntensity: 0.1, bumpScale: 5 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.03, H - 0.03), textMat); face.position.z = T / 2 + 0.004; face.receiveShadow = true; slab.add(face);
  const rope = new THREE.MeshStandardMaterial({ color: '#8a6a3c', roughness: 1 });
  const ringL = [V(-1.05, 3.43, -0.18), V(1.05, 3.43, -0.18)];
  const ropes: THREE.Mesh[] = []; for (let i = 0; i < 2; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), rope); G.add(r); ropes.push(r); const hk = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 6, 12), ironM()); hk.position.set(i ? 1.05 : -1.05, H / 2 + 0.16, 0.05); slab.add(hk); }
  // tarp hung from a rail over the face
  const tg = new THREE.PlaneGeometry(W + 0.45, H + 0.4, 34, 16); tg.translate(0, -(H + 0.4) / 2, 0);
  const tarp = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: toTex(paintTarp(), true, true), side: THREE.DoubleSide, roughness: 1 })); tarp.castShadow = true; G.add(tarp);
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, W + 0.6, 8), woodM('#5a3a1e', 3, 1)); rail.rotation.z = HP; G.add(rail);
  const baseP = Float32Array.from(tg.attributes.position.array as Float32Array);
  let painted = false;
  const upv = V(0, 1, 0), tmpq = new THREE.Quaternion();
  const update = (t: number, t0: number | null) => {
    if (t0 === null || t < t0) { G.visible = false; return; }
    G.visible = true;
    if (!painted) { const { map, bump } = paintPlaque(); textMat.map = toTex(map, true); textMat.bumpMap = toTex(bump, false); textMat.color.set('#ffffff'); textMat.needsUpdate = true; painted = true; }
    const tau = t - t0, dropU = clamp01((tau - 0.15) / 0.95);
    const fall = 1 - dropU * dropU * (2.1 - 1.1 * dropU); const thud = Math.max(0, tau - 1.1);
    const yOff = fall * DROP + (tau > 1.1 ? -0.03 * Math.exp(-thud * 9) * Math.cos(thud * 28) : 0);
    slab.position.y = yOff; const sq = tau > 1.1 ? Math.exp(-thud * 10) * Math.cos(thud * 30) : 0; slab.scale.set(1 + 0.012 * sq, 1 - 0.022 * sq, 1);
    slab.rotation.z = 0.05 * (1 - dropU) * Math.sin(tau * 7);
    // ropes: hook -> parapet ring
    ropes.forEach((r, i) => {
      const hook = V(i ? 1.05 : -1.05, H / 2 + 0.16 + yOff, 0.05), top = ringL[i], d = top.clone().sub(hook), len = d.length();
      r.position.copy(hook).addScaledVector(d, 0.5); r.scale.set(1, len, 1); tmpq.setFromUnitVectors(upv, d.normalize()); r.quaternion.copy(tmpq); r.visible = tau < 1.9;
    });
    // tarp is hauled up (1.25 .. 2.1 s)
    const pull = smooth(1.25, 2.1, tau), haul = pull * pull * (3 - 2 * pull);
    const top = H / 2 + 0.2 + yOff + haul * 2.4; tarp.position.set(0, top, T / 2 + 0.08); rail.position.set(0, top + 0.02, T / 2 + 0.08); rail.visible = tarp.visible = haul < 0.995;
    const pos = tg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = baseP[i * 3], y = baseP[i * 3 + 1], dn = -y / (H + 0.4);
      const gather = 1 - haul * 0.93 * smooth(0, 1, dn + 0.25 + haul * 0.2);
      const wob = 0.05 * Math.sin(x * 5 + tau * 6 + dn * 4) * (0.3 + dn) * (1 + haul * 2.5), fold = 0.018 * Math.sin(x * 6.0 + 1.3) * (1 - 0.7 * dn);
      pos.setXYZ(i, x * (1 - 0.12 * haul * dn), y * gather, wob * (1 - 0.35 * dn) + fold + haul * 0.2 * Math.sin(dn * 3 + 1));
    }
    pos.needsUpdate = true; tg.computeVertexNormals();
    textMat.emissiveIntensity = 0.1 + 0.55 * Math.exp(-Math.pow((tau - 2.25) / 0.2, 2));
  };
  return { group: G, update, W, H, T, slab };
}
