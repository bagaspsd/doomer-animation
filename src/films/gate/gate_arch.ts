// GATE SET: the stone architecture and the land. Procedural, cel-shaded Core look: a big sandstone gateway (arch with voussoirs + keystone, two round towers with
// corbelled battlements, curtain wall with merlons, thousands of instanced ashlar blocks with 1-2 cm depth jitter), the dusty road with ruts and a cobbled apron,
// golden hills, cypress and olive trees, grass tufts, boulders. NO text, NO crescents, NO flags with symbols. Local frame: road along +x (east), gate wall at x = 0,
// camera usually on the west side (x < 0) looking east; +z is screen-right then.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paint, planeUVs } from '../../engine/paint';
import { lerp, rng } from '../../engine/util';
import { Parts } from '../../engine/kit/props';
import { paintApronMask, paintDirt, paintDirtBump, paintPennant, toTex } from './gate_art';

export const GATE_OFF = new THREE.Vector3(7000, 0, 0);
export const WALL = { t: 2.4, h: 8.0, h2: 10.6, half: 15, op: 2.2, spring: 3.0, towerZ: 6.2, towerR: 2.7, towerH: 11.0 };
const HP = Math.PI / 2;

// ------------------------------------------------------------------------------------------------ the stone material (world-space weathering, no texture seams)
const GLSL_N = /* glsl */ `
float gh(vec3 p){ p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
export interface StoneOpts { color?: string; vc?: boolean; grime?: number; speck?: number; warm?: number; rough?: number; bump?: boolean }
export function stoneMat(o: StoneOpts = {}) {
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? '#e9cd96', roughness: o.rough ?? 0.96, metalness: 0, vertexColors: !!o.vc, emissive: '#5a4a3a', emissiveIntensity: 0.08 });
  const grime = o.grime ?? 0.5, speck = o.speck ?? 0.5;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOff = { value: GATE_OFF };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wp_ = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp_ = instanceMatrix * wp_;\n#endif\nvWP = (modelMatrix * wp_).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform vec3 uOff;\n${GLSL_N}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 p = vWP - uOff;
          float big = gn(p * 0.55) * 0.6 + gn(p * 1.7) * 0.4;
          float fine = gn(p * 9.0) * 0.55 + gn(p * 23.0) * 0.45;
          float k = 0.84 + 0.3 * big + ${speck.toFixed(2)} * 0.12 * (fine - 0.5);
          float low = smoothstep(0.0, 1.9, p.y);
          k *= mix(${(1 - grime * 0.42).toFixed(2)}, 1.0, low);
          vec3 warmT = mix(vec3(1.0), vec3(1.02, 0.98, 0.9), ${(o.warm ?? 0.5).toFixed(2)} * (1.0 - low));
          diffuseColor.rgb *= k * warmT; }`);
  };
  m.customProgramCacheKey = () => `stone${grime}${speck}${o.warm ?? 0.5}`;
  return m;
}
const instMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, items: { m: THREE.Matrix4; c: THREE.Color }[]) => {
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => { im.setMatrixAt(i, it.m); im.setColorAt(i, it.c); });
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = im.receiveShadow = true; im.frustumCulled = false; return im;
};
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const mat4 = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) => { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); };

/** wedge / ring pieces in the (z, y) plane extruded along x by `depth` (x from x0 to x0 + depth) */
function planeExtrude(shape: THREE.Shape, x0: number, depth: number, bevel = 0.025) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 18 });
  g.rotateY(-HP); g.translate(x0 + depth, 0, 0); return g;
}

// ================================================================================================================================ the gateway
export function buildGateway(seed = 4) {
  const G = new THREE.Group(); const r = rng(seed * 977 + 3);
  const { t, h, h2, half, op, spring, towerZ, towerR, towerH } = WALL;
  const mCore = stoneMat({ color: '#c9b08a', grime: 0.7 });
  const mBlock = stoneMat({ color: '#ffffff', grime: 0.6 });
  const mVC = stoneMat({ color: '#ffffff', vc: true, grime: 0.6 });
  const pal = ['#e9d3ac', '#e0c69e', '#eedbb8', '#d8bb92', '#e4cda6', '#f0dfc0', '#d3b58c', '#e6cca4'].map((c) => new THREE.Color(c));
  const pick = () => pal[Math.floor(r() * pal.length)].clone().offsetHSL((r() - 0.5) * 0.012, (r() - 0.5) * 0.05, (r() - 0.5) * 0.035);

  // ---- the curtain wall core with the arched opening (shape in z-y, extruded along x)
  {
    const s = new THREE.Shape(); s.moveTo(-half, -1); s.lineTo(half, -1); s.lineTo(half, h); s.lineTo(3.9, h); s.lineTo(3.9, h2); s.lineTo(-3.9, h2); s.lineTo(-3.9, h); s.lineTo(-half, h); s.closePath();
    const hole = new THREE.Path(); hole.moveTo(-op, -0.5); hole.lineTo(-op, spring); hole.absarc(0, spring, op, Math.PI, 0, true); hole.lineTo(op, -0.5); hole.closePath(); s.holes.push(hole);
    const g = planeExtrude(s, -t / 2, t, 0); const m = new THREE.Mesh(g, mCore); m.castShadow = m.receiveShadow = true; G.add(m);
  }
  // ---- ashlar blocks on both faces (instanced), skipping the arch zone and the towers
  const blocks: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  for (const side of [-1, 1]) {
    let y0 = 0, row = 0;
    while (y0 < h2 - 0.05) {
      const bh = Math.min(h2 - y0, 0.46 - 0.15 * (y0 / h2) + (r() - 0.5) * 0.04);
      let z = -half + (row % 2 ? 0.4 : 0) - r() * 0.3;
      while (z < half) {
        const len = 0.58 + r() * 0.5, cz = z + len / 2, cy = y0 + bh / 2; z += len + 0.02;
        const az = Math.abs(cz);
        if (az > 3.85 && az < 8.55) continue;
        if (cy > h - 0.05 && az > 3.75) continue;
        if (cy < spring ? az < op + 0.62 : Math.hypot(cz, cy - spring) < op + 0.74) continue;
        const dep = 0.34, jit = 0.012 + r() * 0.02;
        blocks.push({ m: mat4(side * (t / 2 - dep / 2 + jit), cy, cz, dep, bh - 0.025, len - 0.02, (r() - 0.5) * 0.01), c: pick() });
      }
      y0 += bh + 0.022; row++;
    }
  }
  G.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.06), mBlock, blocks));

  // ---- voussoirs of the arch (both faces), keystone with a carved rosette
  {
    const parts: THREE.BufferGeometry[] = [];
    const n = 17, rin = op + 0.02, rout = op + 0.74;
    for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI + 0.004, a1 = ((i + 1) / n) * Math.PI - 0.004, key = i === (n - 1) / 2;
      const ro = key ? rout + 0.2 : rout + (i % 2 ? 0.0 : 0.08);
      const s = new THREE.Shape(); const P = (a: number, rr: number): [number, number] => [Math.cos(a) * rr, spring + Math.sin(a) * rr];
      const aa = key ? a0 - 0.02 : a0, bb = key ? a1 + 0.02 : a1;
      s.moveTo(...P(aa, rin)); s.lineTo(...P(aa, ro)); s.absarc(0, spring, ro, aa, bb, false); s.lineTo(...P(bb, rin)); s.absarc(0, spring, rin, bb, aa, true);
      const dep = key ? 0.62 : 0.5;
      const g = planeExtrude(s, side < 0 ? -t / 2 - dep + 0.2 : t / 2 - 0.2, dep, 0.022);
      const col = pick().multiplyScalar(key ? 1.06 : 0.97), cnt = g.attributes.position.count, ca = new Float32Array(cnt * 3);
      for (let k = 0; k < cnt; k++) { ca[k * 3] = col.r; ca[k * 3 + 1] = col.g; ca[k * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3)); g.deleteAttribute('uv'); parts.push(g.toNonIndexed());
    }
    const mg = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p; }), false); const m = new THREE.Mesh(mg, mVC); m.castShadow = m.receiveShadow = true; G.add(m);
    // carved rosette on each keystone face
    for (const side of [-1, 1]) {
      const rosM = new THREE.MeshStandardMaterial({ color: '#8a6a3c', roughness: 1 });
      const cx = side * (t / 2 + 0.62 - 0.2 + 0.02), cy = spring + rout + 0.1;
      for (let k = 0; k < 2; k++) { const tor = new THREE.Mesh(new THREE.TorusGeometry(0.12 + k * 0.09, 0.025, 8, 28), rosM); tor.rotation.y = HP; tor.position.set(cx, cy, 0); tor.castShadow = true; G.add(tor); }
      for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, p = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), rosM); p.position.set(cx, cy + Math.sin(a) * 0.17, Math.cos(a) * 0.17); G.add(p); }
    }
    // two rib arches inside the tunnel
    for (const x of [-0.55, 0.55]) {
      const s = new THREE.Shape(); const ro = op + 0.22;
      s.moveTo(ro, -0.2); s.lineTo(ro, spring); s.absarc(0, spring, ro, 0, Math.PI, false); s.lineTo(-ro, -0.2); s.lineTo(-op, -0.2); s.lineTo(-op, spring); s.absarc(0, spring, op, Math.PI, 0, true); s.lineTo(op, -0.2); s.closePath();
      const rib = new THREE.Mesh(planeExtrude(s, x - 0.15, 0.3, 0.02), mCore); rib.castShadow = rib.receiveShadow = true; G.add(rib);
    }
  }

  // ---- parapets + merlons on top of the wall; string courses; corbels
  {
    const merl: { m: THREE.Matrix4; c: THREE.Color }[] = [], plain: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const span = (z0: number, z1: number, hh: number) => {
      for (const side of [-1, 1]) {
        const xc = side * (t / 2 - 0.3);
        plain.push({ m: mat4(xc, hh + 0.45, (z0 + z1) / 2, 0.6, 0.9, z1 - z0, 0), c: pick() });
        const n = Math.floor((z1 - z0) / 1.5);
        for (let i = 0; i < n; i++) merl.push({ m: mat4(xc + side * 0.03, hh + 1.18, z0 + (i + 0.5) * ((z1 - z0) / n), 0.7, 0.62, 0.92, 0), c: pick() });
      }
    };
    span(-half, -(towerZ + towerR - 0.3), h); span(towerZ + towerR - 0.3, half, h); span(-(towerZ - towerR + 0.3), towerZ - towerR + 0.3, h2);
    G.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.07), mBlock, plain)); G.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.09), mBlock, merl));
    // walkway paving on top
    const wk = new THREE.Mesh(new THREE.BoxGeometry(t, 0.12, 2 * half), mCore); wk.position.set(0, h + 0.02, 0); wk.receiveShadow = true; G.add(wk);
    const wk2 = new THREE.Mesh(new THREE.BoxGeometry(t, 0.12, 7.6), mCore); wk2.position.set(0, h2 + 0.02, 0); wk2.receiveShadow = true; G.add(wk2);
    // string course (projecting band) at y = 3.1 and under the parapet, with corbels
    const sc: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    for (const side of [-1, 1]) {
      for (let z = -half + 0.5; z < half; z += 0.78) { const az = Math.abs(z); if (az > 3.7 && az < 8.7) continue; if (az < op + 0.9 && az < 3.6) { sc.push({ m: mat4(side * (t / 2 + 0.07), h2 - 0.14, z, 0.3, 0.28, 0.7, 0), c: pick() }); continue; } sc.push({ m: mat4(side * (t / 2 + 0.07), h - 0.14, z, 0.3, 0.28, 0.7, 0), c: pick() }); }
      for (let z = -half + 0.5; z < half; z += 1.9) { const az = Math.abs(z); if (az > 3.7 && az < 8.7) continue; sc.push({ m: mat4(side * (t / 2 + 0.04), 3.9, z, 0.2, 0.2, 1.8, 0), c: pick() }); }
    }
    G.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.05), mBlock, sc));
  }

  // ---- the two round towers + two end stubs
  const flags: { cloth: THREE.Mesh; base: Float32Array; ph: number }[] = [];
  const tower = (z: number, R: number, H: number, big: boolean) => {
    const grp = new THREE.Group(); grp.position.set(0, 0, z); G.add(grp);
    const rAt = (y: number) => R + Math.pow(Math.max(0, 1.2 - y) / 1.2, 2) * 0.45;
    const prof: THREE.Vector2[] = []; for (let y = -0.5; y <= H - 0.9; y += 0.3) prof.push(new THREE.Vector2(rAt(y) - 0.14, y));
    prof.push(new THREE.Vector2(0.01, H - 0.9));
    const core = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), mCore); core.castShadow = core.receiveShadow = true; grp.add(core);
    // block rings
    const tb: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    let y0 = 0, row = 0;
    while (y0 < H - 1.0) {
      const bh = 0.44 - 0.12 * (y0 / H) + (r() - 0.5) * 0.03, rr = rAt(y0 + bh / 2);
      const len0 = 0.74, n = Math.round((2 * Math.PI * rr) / len0), step = (2 * Math.PI) / n, off = (row % 2 ? 0.5 : 0) * step;
      for (let k = 0; k < n; k++) {
        const a = off + k * step; const px = Math.cos(a) * rr, pz = Math.sin(a) * rr; // a = 0 faces +x (east)
        const jit = 0.012 + r() * 0.02;
        tb.push({ m: mat4(Math.cos(a) * (rr - 0.12 + jit), y0 + bh / 2, Math.sin(a) * (rr - 0.12 + jit), 0.34, bh - 0.025, step * rr * 0.97, -a), c: pick() });
        void px; void pz;
      }
      y0 += bh + 0.022; row++;
    }
    grp.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.06), mBlock, tb));
    // corbel ring, machicolation drum and merlons
    const nCorb = big ? 30 : 20, cb: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    for (let k = 0; k < nCorb; k++) { const a = (k / nCorb) * 6.283; cb.push({ m: mat4(Math.cos(a) * (R + 0.12), H - 1.25 - (k % 2) * 0.0, Math.sin(a) * (R + 0.12), 0.3, 0.42, 0.34, -a), c: pick() }); }
    grp.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.06), mBlock, cb));
    const drumR = R + 0.34;
    const drum = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.01, H - 0.95), new THREE.Vector2(drumR, H - 0.95), new THREE.Vector2(drumR + 0.02, H - 0.2), new THREE.Vector2(drumR - 0.02, H - 0.2), new THREE.Vector2(drumR - 0.02, H)], 48), mCore); drum.castShadow = drum.receiveShadow = true; grp.add(drum);
    const dr: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const nR = Math.round((2 * Math.PI * drumR) / 0.42);
    for (let k = 0; k < nR; k++) { const a = (k / nR) * 6.283; dr.push({ m: mat4(Math.cos(a) * drumR, H - 0.58, Math.sin(a) * drumR, 0.26, 0.74, ((2 * Math.PI * drumR) / nR) * 0.98, -a), c: pick() }); }
    grp.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.05), mBlock, dr));
    const nM = big ? 16 : 11, mr: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    for (let k = 0; k < nM; k++) { const a = ((k + 0.5) / nM) * 6.283; mr.push({ m: mat4(Math.cos(a) * (drumR - 0.1), H + 0.32, Math.sin(a) * (drumR - 0.1), 0.5, 0.64, 0.92 * (big ? 1 : 0.7), -a), c: pick() }); }
    grp.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.08), mBlock, mr));
    const roofM = new THREE.Mesh(new THREE.CylinderGeometry(drumR - 0.05, drumR - 0.05, 0.12, 40), mCore); roofM.position.y = H - 0.05; roofM.receiveShadow = true; grp.add(roofM);
    // string course ring
    for (const yy of big ? [4.2, 8.0] : [3.0, 6.0]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(rAt(yy) + 0.05, 0.09, 8, 56), mCore); ring.rotation.x = HP; ring.position.y = yy; ring.castShadow = true; grp.add(ring); }
    // arrow slits (west and east facing, plus the road side)
    const slitM = new THREE.MeshStandardMaterial({ color: '#2a1c14', roughness: 1 });
    const frameM = mBlock;
    for (const [yy, ang] of (big ? [[2.6, Math.PI], [2.6, 0], [5.6, Math.PI], [5.6, 0], [7.8, Math.PI * 0.8], [7.8, Math.PI * 1.2], [7.8, 0.2 * Math.PI], [7.8, -0.2 * Math.PI]] : [[3.2, Math.PI], [3.2, 0], [5.4, Math.PI]]) as [number, number][]) {
      const rr = rAt(yy) - 0.1;
      const sl = new THREE.Mesh(new RoundedBoxGeometry(0.1, 1.0, 0.22, 1, 0.03), slitM); sl.position.set(Math.cos(ang) * rr, yy, Math.sin(ang) * rr); sl.rotation.y = -ang; grp.add(sl);
      const fr = new THREE.Mesh(new RoundedBoxGeometry(0.14, 1.32, 0.56, 1, 0.05), frameM); fr.material = mBlock; fr.position.set(Math.cos(ang) * (rr - 0.04), yy, Math.sin(ang) * (rr - 0.04)); fr.rotation.y = -ang; fr.castShadow = true;
      (fr.material as THREE.Material); grp.add(fr); sl.position.multiplyScalar(1.004);
      fr.position.multiplyScalar(0.985);
    }
    // flagpole + pennant (plain stripes, NO symbols)
    if (big) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 3.4, 8), new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 0.8 })); pole.position.set(0, H + 1.7, 0); pole.castShadow = true; grp.add(pole);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: '#d9a93a', metalness: 0.6, roughness: 0.35 })); ball.position.set(0, H + 3.42, 0); grp.add(ball);
      const gp = new THREE.PlaneGeometry(1.9, 0.9, 18, 4); gp.translate(0.95, 0, 0);
      const pm = new THREE.MeshStandardMaterial({ map: toTex(paintPennant(), true), side: THREE.DoubleSide, roughness: 0.9 });
      const cloth = new THREE.Mesh(gp, pm); cloth.position.set(0, H + 2.85, 0); cloth.castShadow = true; grp.add(cloth);
      flags.push({ cloth, base: Float32Array.from(gp.attributes.position.array as Float32Array), ph: z });
    }
    return grp;
  };
  tower(-towerZ, towerR, towerH, true); tower(towerZ, towerR, towerH, true);
  tower(-half - 0.4, 1.8, 8.8, false); tower(half + 0.4, 1.8, 8.8, false);

  // ---- iron hoist rings on the parapet cap (architecture: a ring for lifting ropes)
  for (const z of [-1.05, 1.05]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 8, 16), new THREE.MeshStandardMaterial({ color: '#34323a', metalness: 0.5, roughness: 0.5 })); ring.position.set(-t / 2 - 0.14, h2 + 0.88, z); ring.rotation.y = HP; ring.castShadow = true; G.add(ring); const bk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mBlock); bk.position.set(-t / 2 - 0.06, h2 + 0.92, z); G.add(bk); }
  // ---- door leaves swung open inside the tunnel (planks + iron straps + studs)
  {
    const woodM = paint('wood', { base: '#6a4426', seed: 4, grime: 0.1, rough: 0.7, bump: 0.8, scale: 1.5 });
    const ironM = new THREE.MeshStandardMaterial({ color: '#2d2a30', roughness: 0.5, metalness: 0.55 });
    for (const side of [-1, 1]) {
      const d = new THREE.Mesh(new RoundedBoxGeometry(2.3, 3.5, 0.16, 1, 0.03), woodM); d.position.set(0.0, 1.78, side * (op - 0.1)); d.castShadow = d.receiveShadow = true; G.add(d);
      for (const y of [0.7, 1.8, 2.9]) { const st = new THREE.Mesh(new RoundedBoxGeometry(2.3, 0.14, 0.04, 1, 0.012), ironM); st.position.set(0, y, side * (op - 0.1) - side * 0.1); G.add(st); }
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const sp = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), ironM); sp.position.set(-0.85 + i * 0.57, 0.7 + j * 0.73, side * (op - 0.1) - side * 0.12); G.add(sp); }
    }
  }
  const update = (t_: number) => {
    for (const f of flags) {
      const pos = f.cloth.geometry.attributes.position as THREE.BufferAttribute, b = f.base;
      for (let i = 0; i < pos.count; i++) {
        const x = b[i * 3], y = b[i * 3 + 1], k = Math.min(1, x / 1.9);
        pos.setXYZ(i, x, y + 0.1 * k * Math.sin(t_ * 3.4 - x * 3.0 + f.ph), b[i * 3 + 2] + 0.28 * k * Math.sin(t_ * 4.1 - x * 3.6 + f.ph * 2.1) * (0.5 + 0.5 * k));
      }
      pos.needsUpdate = true; f.cloth.geometry.computeVertexNormals();
    }
  };
  return { group: G, update };
}

// ================================================================================================================================ the land
const hn = (x: number, z: number, s = 0) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.7) * 43758.5453; return v - Math.floor(v); };
const vnz = (x: number, z: number, s = 0) => { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return lerp(lerp(hn(ix, iz, s), hn(ix + 1, iz, s), ux), lerp(hn(ix, iz + 1, s), hn(ix + 1, iz + 1, s), ux), uz); };
const fbm = (x: number, z: number, s = 0) => vnz(x, z, s) * 0.5 + vnz(x * 2.1, z * 2.1, s + 1) * 0.25 + vnz(x * 4.3, z * 4.3, s + 2) * 0.125 + vnz(x * 8.7, z * 8.7, s + 3) * 0.0625;
/** terrain height: flat in the road corridor and around the gate, golden dunes + hills rising away (east), low ridges north/south */
export function groundH(x: number, z: number) {
  const az = Math.abs(z);
  const corridor = Math.min(1, Math.max(0, (az - 13) / 40)); // 0 on the road, 1 well off it
  const ridge = Math.pow(corridor, 1.4) * (6 + 16 * fbm(x * 0.012, z * 0.012, 5)) + Math.pow(corridor, 2) * 10 * fbm(x * 0.03, z * 0.03, 8);
  const east = Math.min(1, Math.max(0, (x - 150) / 190)); // dunes at the far end of the road
  const dune = east * east * (18 + 40 * fbm(x * 0.006, z * 0.009, 2)) * (0.4 + 0.6 * Math.min(1, az / 50 + east * 0.5));
  const west = Math.min(1, Math.max(0, (-x - 160) / 200));
  const nearGate = Math.min(1, Math.max(0, Math.hypot(x, az * 0.6) / 24));
  return (ridge + dune + west * west * 25 * fbm(x * 0.01, z * 0.01, 3)) * (0.15 + 0.85 * nearGate) + 0.12 * (fbm(x * 0.7, z * 0.7, 11) - 0.5) * corridor;
}
export function buildLand(seed = 2) {
  const G = new THREE.Group(); const r = rng(seed * 61 + 5);
  // ground: vertex-coloured golden earth, with a tiled painted-grass sheet under the colour for fine detail
  const N = 300, SZ = 1500;
  const geo = new THREE.PlaneGeometry(SZ, SZ, N, N); geo.rotateX(-HP);
  const pos = geo.attributes.position as THREE.BufferAttribute, col = new Float32Array(pos.count * 3);
  const c1 = new THREE.Color('#d8b66c'), c2 = new THREE.Color('#c58f4a'), c3 = new THREE.Color('#b8b45c'), c4 = new THREE.Color('#e8cd86'), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + 150, z = pos.getZ(i); const h = groundH(x, z); pos.setY(i, h - 0.02);
    const n = fbm(x * 0.02, z * 0.02, 21), n2 = fbm(x * 0.07, z * 0.07, 22);
    tmp.copy(c1).lerp(c2, Math.min(1, h / 22) * 0.9 + n * 0.25).lerp(c3, Math.max(0, n2 - 0.55) * 1.7 * (1 - Math.min(1, h / 12))).lerp(c4, Math.max(0, 0.5 - n) * 0.6);
    const band = Math.floor((0.9 + 0.2 * n2) * 5) / 5; tmp.multiplyScalar(band * 0.96 + 0.06);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); planeUVs(geo, SZ, SZ); geo.computeVertexNormals();
  const gm = paint('grass', { base: '#b9a45c', seed: 3, grime: 0, rough: 1, bump: 0.5, scale: 2.6 }).clone(); gm.vertexColors = true;
  const ground = new THREE.Mesh(geo, gm); ground.position.x = 150; ground.receiveShadow = true; G.add(ground);
  // road: one dirt strip along x (ruts), a cobbled apron around the gate (alpha-tested irregular edge), kerb stones
  const dirtT = toTex(paintDirt(), true, true), dirtB = toTex(paintDirtBump(), false, true);
  const RW = 6.6, RL = 520;
  const rg = new THREE.PlaneGeometry(RL, RW); rg.rotateX(-HP); planeUVs(rg, RL, RW);
  dirtT.repeat.set(1 / 4, 1 / 4); dirtB.repeat.set(1 / 4, 1 / 4);
  const road = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: dirtT, bumpMap: dirtB, bumpScale: 3.2, roughness: 1, emissive: '#5a3c1a', emissiveIntensity: 0.16 })); road.position.set(150, 0.012, 0); road.receiveShadow = true; G.add(road);
  const ap = new THREE.PlaneGeometry(22, 8.4); ap.rotateX(-HP); planeUVs(ap, 22, 8.4);
  const cob = paint('cobbles', { base: '#b09a76', seed: 7, grime: 0.05, rough: 1, bump: 2.2, scale: 1.1 }).clone(); cob.alphaMap = toTex(paintApronMask(), false, false); (cob.alphaMap as THREE.Texture).repeat.set(1 / 22, 1 / 8.4); cob.alphaMap!.wrapS = cob.alphaMap!.wrapT = THREE.ClampToEdgeWrapping;
  // the alpha mask is stretched over the whole plane: reset its UV to 0..1 via a transform
  cob.alphaMap!.repeat.set(1 / 22, 1 / 8.4); cob.color = new THREE.Color('#e6cfa4'); cob.alphaTest = 0.5; cob.emissive = new THREE.Color('#5a4630'); cob.emissiveIntensity = 0.2;
  const apron = new THREE.Mesh(ap, cob); apron.position.set(-3.2, 0.02, 0); apron.receiveShadow = true; G.add(apron);
  const apTun = new THREE.PlaneGeometry(2.6, 4.4); apTun.rotateX(-HP); planeUVs(apTun, 2.6, 4.4);
  const tunM = paint('cobbles', { base: '#a58f6c', seed: 8, grime: 0.05, rough: 1, bump: 2.2, scale: 1.1 }).clone(); tunM.color = new THREE.Color('#d8c096'); const tun = new THREE.Mesh(apTun, tunM); tun.position.set(0, 0.022, 0); tun.receiveShadow = true; G.add(tun);
  // roadside kerb stones (instanced, rounded) along the road edges, plus loose pebbles near the gate
  const kerbs: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  for (const side of [-1, 1]) for (let x = -34; x < 120; x += 0.9 + r() * 0.5) { if (Math.abs(x) < 3) continue; const dense = x < 8 && x > -16; if (!dense && r() < 0.55) continue; kerbs.push({ m: mat4(x, 0.07, side * (RW / 2 + 0.05 + r() * 0.12), 0.7 + r() * 0.4, 0.14 + r() * 0.1, 0.28 + r() * 0.1, (r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.2), c: new THREE.Color('#d3b784').offsetHSL(0, 0, (r() - 0.5) * 0.08) }); }
  G.add(instMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.12), stoneMat({ color: '#ffffff', grime: 0.3 }), kerbs));
  // boulders + pebbles
  const rocks: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  for (let i = 0; i < 70; i++) { const x = -60 + r() * 260, z = (r() < 0.5 ? -1 : 1) * (5 + r() * 26); if (Math.abs(x) < 16 && Math.abs(z) < 18) continue; const s = 0.35 + r() * r() * 2.2; rocks.push({ m: mat4(x, groundH(x, z) + s * 0.2, z, s * 1.3, s * 0.8, s, r() * 6, 0, 0), c: new THREE.Color('#cdaa72').offsetHSL(0, 0, (r() - 0.5) * 0.1) }); }
  const rg2 = new THREE.IcosahedronGeometry(1, 1); { const p = rg2.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.3 * hn(Math.round(p.getX(i) * 40), Math.round(p.getZ(i) * 40), Math.round(p.getY(i) * 40)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } rg2.computeVertexNormals(); }
  G.add(instMesh(rg2, stoneMat({ color: '#ffffff', grime: 0.2 }), rocks));
  // grass tufts (instanced blades: 3-triangle fans)
  {
    const blade = new THREE.ConeGeometry(0.03, 0.2, 3, 1); blade.translate(0, 0.1, 0);
    const tuft = (() => { const parts: THREE.BufferGeometry[] = []; for (let i = 0; i < 6; i++) { const b = blade.clone(); b.rotateZ((r() - 0.5) * 0.9); b.rotateY(r() * 6.28); b.translate((r() - 0.5) * 0.18, 0, (r() - 0.5) * 0.18); b.scale(1, 0.7 + r() * 0.8, 1); parts.push(b); } return mergeGeometries(parts, false); })();
    const its: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    for (let i = 0; i < 3200; i++) { const x = -50 + r() * 190, z = (r() - 0.5) * 70; if (Math.abs(z) < 3.9) continue; if (Math.abs(x) < 14 && Math.abs(z) < 12.5) continue; const s = 0.7 + r() * 1.2; its.push({ m: mat4(x, groundH(x, z) - 0.01, z, s, s, s, r() * 6), c: new THREE.Color('#8f9a4a').lerp(new THREE.Color('#c9b062'), r()).offsetHSL(0, -0.08, (r() - 0.5) * 0.06) }); }
    const tm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#4a4018', emissiveIntensity: 0.25 }); G.add(instMesh(tuft, tm, its));
  }
  return G;
}

// ------------------------------------------------------------------------------------------------ trees
const foliageM = () => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, emissive: '#1a2a10', emissiveIntensity: 0.2 });
let FM: THREE.MeshStandardMaterial | null = null;
const FOL = () => (FM ??= foliageM());
const woodTrunk = () => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.95 });
let TM: THREE.MeshStandardMaterial | null = null;
const TRUNK = () => (TM ??= woodTrunk());
function lumpy(g0: THREE.BufferGeometry, amp: number, seed: number, k = 1.6) {
  let g = g0; if (!g.index) { g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4); }
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + amp * (fbm(x * k + seed, z * k + y * k, seed) - 0.5) * 2; p.setXYZ(i, x * n, y, z * n); }
  g.computeVertexNormals(); return g;
}
export function cypress(seed: number, h = 7) {
  const P = new Parts(); P.ao = { y0: 0, y1: 1.6, min: 0.55 }; const r = rng(seed * 17 + 1);
  const prof: THREE.Vector2[] = []; for (let i = 0; i <= 14; i++) { const u = i / 14, y = u * h; const rr = h * 0.115 * Math.sin(Math.PI * Math.pow(u, 0.62)) * (0.9 + 0.1 * Math.sin(u * 20)); prof.push(new THREE.Vector2(Math.max(0.01, rr), y)); }
  const g = lumpy(new THREE.LatheGeometry(prof, 14), 0.1, seed, 1.4); P.add(g, new THREE.Color('#38663f').offsetHSL((r() - 0.5) * 0.02, -0.06, (r() - 0.5) * 0.05), FOL(), { p: [0, 0.5, 0] });
  const g2 = lumpy(new THREE.LatheGeometry(prof.map((v) => new THREE.Vector2(v.x * 0.72, v.y * 0.78)), 12), 0.12, seed + 3, 2.0); P.add(g2, '#4a7a48', FOL(), { p: [0.1, 0.9, 0.05] });
  P.cyl(0.07, 0.11, 0.8, '#5a3d28', TRUNK(), { p: [0, 0.2, 0] }, 7);
  return P.build();
}
export function olive(seed: number) {
  const P = new Parts(); P.ao = { y0: 1.3, y1: 3.4, min: 0.6 }; const r = rng(seed * 29 + 3);
  const lean = (r() - 0.5) * 0.5;
  P.tube([[0, 0, 0], [0.06, 0.5, 0.0], [lean * 0.4, 1.1, 0.05], [lean * 0.7, 1.7, -0.05]], 0.16, '#6b5848', TRUNK(), { segs: 20, radial: 8 });
  P.tube([[lean * 0.2, 1.0, 0], [lean + 0.55, 1.7, 0.1], [lean + 0.95, 2.1, 0.0]], 0.085, '#6b5848', TRUNK(), { segs: 12, radial: 6 });
  P.tube([[lean * 0.4, 1.2, 0], [lean - 0.55, 1.8, -0.1], [lean - 0.8, 2.2, 0.1]], 0.08, '#6b5848', TRUNK(), { segs: 12, radial: 6 });
  const cols = ['#9aa874', '#8c9d68', '#a6b27c', '#97a56e'];
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + r(), rr = 0.5 + r() * 0.5, y = 1.9 + r() * 0.8; const g = lumpy(new THREE.IcosahedronGeometry(0.75 + r() * 0.35, 2), 0.18, seed + i, 2.2); g.scale(1.2, 0.72, 1.1); P.add(g, cols[i % 4], FOL(), { p: [lean + Math.cos(a) * rr * 0.9, y, Math.sin(a) * rr * 0.8] }); }
  return P.build();
}
export function bush(seed: number) {
  const P = new Parts(); P.ao = { y0: 0, y1: 0.5, min: 0.6 }; const r = rng(seed * 7 + 1);
  for (let i = 0; i < 4; i++) { const g = lumpy(new THREE.IcosahedronGeometry(0.4 + r() * 0.25, 2), 0.2, seed + i, 3); g.scale(1.2, 0.7, 1.1); P.add(g, ['#9aa455', '#8a9a4c', '#b2a85a', '#a09a50'][i % 4], FOL(), { p: [(r() - 0.5) * 0.7, 0.28, (r() - 0.5) * 0.6] }); }
  return P.build();
}
export function buildTrees(seed = 3) {
  const G = new THREE.Group(); const r = rng(seed * 111 + 7); const swayers: { g: THREE.Object3D; ph: number; a: number }[] = [];
  const put = (o: THREE.Object3D, x: number, z: number, s = 1, sway = 0.0) => { o.position.set(x, groundH(x, z), z); o.scale.setScalar(s); o.rotation.y = r() * 6.28; o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = true; me.receiveShadow = true; } }); G.add(o); if (sway) swayers.push({ g: o, ph: r() * 6, a: sway }); };
  // cypress pairs and rows along the road (west approach and beyond the gate)
  const cy = [[-14, 5.6], [-14, -5.8], [-22, 6.2], [-22, -6.0], [-31, 5.9], [-31, -6.3], [-42, 6.1], [-42, -5.9], [14, 6.4], [14, -6.2], [26, 6.0], [24, -6.5], [40, 6.3], [40, -6.1], [58, 6.6], [62, -6.0], [92, 7.2], [95, -7.0]];
  cy.forEach(([x, z], i) => put(cypress(i + 1, 6.5 + r() * 3), x + (r() - 0.5) * 1.4, z + (r() - 0.5) * 1.2, 1, 0.012));
  // olives and bushes scattered nearer the gate; clusters in the hills
  const ol = [[-14, 13.5], [-12, -9.2], [-3.5, 15.5], [-17, 10], [-20, -11], [10, 10.5], [12, -10], [19, 12], [20, -13], [-26, 12], [-28, -12], [34, 12], [32, -13]];
  ol.forEach(([x, z], i) => put(olive(i + 5), x + (r() - 0.5), z + (r() - 0.5), 1.0 + r() * 0.35, 0.01));
  for (let i = 0; i < 26; i++) { const x = -40 + r() * 160, z = (r() < 0.5 ? -1 : 1) * (8 + r() * 24); if (Math.abs(x) < 6 && Math.abs(z) < 16) continue; put(bush(i + 20), x, z, 0.8 + r() * 0.9); }
  for (let i = 0; i < 40; i++) { const x = 20 + r() * 260, z = (r() < 0.5 ? -1 : 1) * (20 + r() * 80); put(i % 3 ? cypress(60 + i, 8 + r() * 4) : olive(70 + i), x, z, 1.1 + r() * 0.8); }
  const update = (t: number) => { for (const s of swayers) { s.g.rotation.z = s.a * Math.sin(t * 1.3 + s.ph); s.g.rotation.x = s.a * 0.7 * Math.sin(t * 1.1 + s.ph * 1.7); } };
  return { group: G, update };
}
