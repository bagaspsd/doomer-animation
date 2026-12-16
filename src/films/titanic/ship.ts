// The liner: a lofted, flat-shaded hull (so the bow can fold like an accordion), a white superstructure, four funnels, masts and boats.
// The ship points along +z, up is +y, the waterline is y = 0. 36 m long, 5.4 m wide (a toy-scale liner: the camera is close).
import * as THREE from 'three';
import { box, cyl, mat, tor } from './kit';

export const SHIP_L = 36;
const N = 30; // stations
const RING = 8;
const ZS = -18; // stern
const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

function halfWidth(t: number) {
  if (t < 0.18) return 1.7 + (2.7 - 1.7) * Math.sqrt(t / 0.18); // rounded stern
  if (t < 0.7) return 2.7;
  const u = (t - 0.7) / 0.3;
  return 2.7 * Math.pow(Math.max(0, 1 - u * u), 0.55);
}
function freeboard(t: number) {
  return 3.1 + 1.1 * smooth(0.68, 1.0, t) + 0.35 * (1 - smooth(0, 0.25, t));
}

export interface Ship {
  group: THREE.Group;
  /** bow fold 0..1: the front of the hull crumples like an accordion */
  setFold(f: number): void;
  hullTop: number;
  bowZ(): number;
  foremast: THREE.Object3D;
}

export function buildShip(): Ship {
  const group = new THREE.Group();
  // ---- the lofted hull
  const vertsPerStation = RING * 2;
  const count = (N + 1) * vertsPerStation;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const idx: number[] = [];
  const black = new THREE.Color('#2b3350');
  const red = new THREE.Color('#d2402c');
  const deck = new THREE.Color('#e3bd83');
  const edgeCol = [black, red, red, red, red, red, black, deck];
  for (let i = 0; i <= N; i++)
    for (let e = 0; e < RING; e++)
      for (let k = 0; k < 2; k++) {
        const v = (i * RING + e) * 2 + k;
        const cc = edgeCol[e];
        col[v * 3] = cc.r;
        col[v * 3 + 1] = cc.g;
        col[v * 3 + 2] = cc.b;
      }
  for (let i = 0; i < N; i++)
    for (let e = 0; e < RING; e++) {
      const a0 = (i * RING + e) * 2;
      const a1 = a0 + 1;
      const b0 = ((i + 1) * RING + e) * 2;
      const b1 = b0 + 1;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const hull = new THREE.Mesh(geo, mat('#ffffff', { vc: true, rough: 0.6 }));
  hull.material.side = THREE.DoubleSide;
  hull.castShadow = hull.receiveShadow = true;
  hull.frustumCulled = false;
  group.add(hull);

  const ring = (t: number, fold: number) => {
    const w = halfWidth(t);
    const H = freeboard(t);
    return [
      [-w, H], [-w, 0], [-w * 0.78, -1.1], [-w * 0.3, -1.8], [w * 0.3, -1.8], [w * 0.78, -1.1], [w, 0], [w, H],
    ].map(([x, y]) => [x, y]) as number[][];
  };
  const setFold = (f: number) => {
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const s = Math.max(0, (t - 0.6) / 0.4); // 0 .. 1 along the folding bow
      const tt = t > 0.6 ? 0.6 + (t - 0.6) * (1 - 0.42 * f) : t;
      const z = ZS + SHIP_L * tt;
      const zig = Math.sin(s * Math.PI * 5.0) * f * s;
      const dy = zig * 1.05 - f * 0.9 * s * s;
      const wz = 1 + f * 0.32 * Math.sin(s * Math.PI * 5.0 + 1.2) * s;
      const rr = ring(t, f);
      for (let e = 0; e < RING; e++) {
        const p0 = rr[e];
        const p1 = rr[(e + 1) % RING];
        for (let k = 0; k < 2; k++) {
          const p = k === 0 ? p0 : p1;
          const v = (i * RING + e) * 2 + k;
          pos[v * 3] = p[0] * wz;
          pos[v * 3 + 1] = p[1] + dy * (p[1] > 0 ? 1 : 0.7);
          pos[v * 3 + 2] = z + zig * f * 0.35 * (p[1] > 1 ? 1 : 0);
        }
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    foremast.position.z = 8.5 - 3.4 * f;
    foremast.rotation.x = f * 0.5;
  };

  // ---- superstructure: three tiers with window rows, white with a warm tint
  const white = mat('#f6f2e8', { rough: 0.8 });
  const trim = mat('#d9a441', { rough: 0.5 });
  const glass = mat('#2a3a66', { rough: 0.2, emissive: '#274a8a', ei: 0.35 });
  const H0 = 3.1;
  const tiers: [number, number, number, number][] = [
    // [z centre, length, width, height]
    [-5.5, 22, 4.6, 1.5],
    [-5.5, 17, 3.9, 1.4],
    [-4.8, 9, 3.1, 1.2],
  ];
  let y = H0;
  tiers.forEach(([zc, L, W, Hh], k) => {
    box(W, Hh, L, white, 0, y + Hh / 2, zc, group);
    box(W + 0.12, 0.12, L + 0.12, trim, 0, y + Hh + 0.04, zc, group);
    // window rows both sides
    const n = Math.floor(L / 1.15);
    for (let j = 0; j < n; j++) {
      const wz = zc - L / 2 + 0.7 + j * ((L - 1.4) / Math.max(1, n - 1));
      for (const sd of [-1, 1]) box(0.06, 0.45, 0.62, glass, sd * (W / 2 + 0.02), y + Hh * 0.55, wz, group);
    }
    y += Hh;
    void k;
  });
  // the bridge house on top, at the front of the superstructure
  box(3.0, 1.0, 2.2, white, 0, y + 0.5, 1.6, group);
  box(3.1, 0.08, 2.3, trim, 0, y + 1.02, 1.6, group);
  box(3.04, 0.45, 0.06, glass, 0, y + 0.55, 2.72, group);
  // funnels: buff with a black top, a white stripe
  const buff = mat('#f2a93a', { rough: 0.7 });
  const blk = mat('#1b1b22', { rough: 0.8 });
  [-11.2, -7.4, -3.6, 0.2].forEach((z, i) => {
    const h = 5.2;
    const f = cyl(1.12, 1.25, h, buff, 0, y + h / 2 + 0.2, z, 18, group);
    f.scale.z = 1.35;
    const top = cyl(1.13, 1.12, 0.8, blk, 0, y + h + 0.2, z, 18, group);
    top.scale.z = 1.35;
    void i;
    const stripe = cyl(1.19, 1.22, 0.3, white, 0, y + 1.9, z, 18, group);
    stripe.scale.z = 1.35;
    // stays
    box(0.05, 3.2, 0.05, blk, 0, y + 4.6, z + 1.2, group);
  });
  // masts
  const mastMat = mat('#8c6a43', { rough: 0.9 });
  cyl(0.14, 0.2, 9, mastMat, 0, H0 + 4.5, -15, 8, group);
  const foremast = new THREE.Group();
  cyl(0.14, 0.2, 9, mastMat, 0, 4.5, 0, 8, foremast);
  foremast.position.set(0, H0 + 1.1, 8.5);
  group.add(foremast);
  // lifeboats along both sides
  const boat = mat('#fff8ec', { rough: 0.7 });
  const boatTrim = mat('#e44b2d', { rough: 0.7 });
  for (let i = 0; i < 8; i++)
    for (const sd of [-1, 1]) {
      const b = box(0.9, 0.5, 2.0, boat, sd * 3.1, y - 2.9 + 0.1, -12 + i * 2.7, group);
      b.position.y = H0 + 1.2;
      box(0.94, 0.12, 2.04, boatTrim, sd * 3.1, H0 + 1.35, -12 + i * 2.7, group);
    }
  // bow: an anchor and a flag at the stern
  box(0.1, 1.2, 0.1, blk, 0, H0 + 1.6, -17, group);
  box(0.9, 0.5, 0.05, mat('#e44b2d'), 0.45, H0 + 2.0, -17, group);
  void tor;
  group.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : 0));
  setFold(0);
  return { group, setFold, hullTop: H0, bowZ: () => ZS + SHIP_L, foremast };
}
