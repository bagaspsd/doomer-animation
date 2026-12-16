// props.ts: the bunker's small props, built properly. See propkit.ts for the parts bag. All builders return plain
// THREE.Groups in metres (x right, y up, +z towards the viewer), origin on the table / ground under the prop.
import * as THREE from 'three';
import { RB, BOX, CYL, SPH, Parts, lathe, arc, extrude, star, tube, helixPoints, propCanvas, blobShadow, roundRectShape, type Place } from './propkit';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../engine/util';

export { Parts };
const PI = Math.PI;
const rad = (d: number) => (d * PI) / 180;

// ================================================================= the toy tank (T-72 in miniature)
// forward is +x, 64 mm of hull, 36 mm wide over the tracks, a 33 mm gun. Built once, cloned per tank (shared geometry).
let tankTpl: THREE.Group | null = null;
function tankTemplate() {
  const C = { green: '#6fc23c', greenHi: '#8bd94c', greenDk: '#4b9a2a', greenDeep: '#2f6e22', rubber: '#262a36', steel: '#a8b4c4', steelDk: '#5a6678', link: '#5a6578', dark: '#1a1d2b', wood: '#c4702c', tan: '#e6c46c', red: '#ee2a2a', gold: '#ffc84a', glass: '#8fe4ff' };
  const P = new Parts();
  P.ao = { y0: 2, y1: 12, min: 0.74 };

  // ---- hull: a side profile extruded across, bevelled so every edge catches light
  const prof = new THREE.Shape();
  const pts: [number, number][] = [[-28, 3.2], [-30, 4.5], [-30.4, 12], [-28.6, 14], [11, 14], [31, 7.6], [31.6, 5], [29, 3.2]];
  pts.forEach(([x, y], i) => (i ? prof.lineTo(x, y) : prof.moveTo(x, y)));
  prof.closePath();
  const hull = new THREE.ExtrudeGeometry(prof, { depth: 20, bevelEnabled: true, bevelSize: 0.9, bevelThickness: 0.9, bevelSegments: 3, curveSegments: 4 });
  hull.translate(0, 0, -10);
  P.add(hull, C.green, 'satin');
  // lower hull dark band between the tracks
  P.add(BOX(58, 3, 25), C.greenDeep, 'matte', { p: [-1, 4.4, 0] });
  // fenders over the tracks, with a turned-up outer lip and curled front mudguards
  for (const s of [1, -1]) {
    P.add(RB(60, 1.1, 9, 0.5), C.greenHi, 'satin', { p: [-1, 12.6, s * 13.6] });
    P.add(RB(60, 1.6, 0.9, 0.4), C.greenDk, 'satin', { p: [-1, 13.2, s * 17.6] });
    P.add(RB(8, 1.1, 9, 0.5), C.greenHi, 'satin', { p: [32.5, 10.4, s * 13.6], r: [0, 0, -0.62] });
    P.add(RB(8, 1.6, 0.9, 0.4), C.greenDk, 'satin', { p: [32.5, 11.2, s * 17.6], r: [0, 0, -0.62] });
    P.add(RB(6, 1.1, 9, 0.5), C.greenHi, 'satin', { p: [-32.8, 11.4, s * 13.6], r: [0, 0, 0.5] }); // rear mudguards
  }

  // ---- tracks and running gear (both sides)
  const cy = 6;
  const Rt = 5.5;
  const half = 25.2;
  const perim = 4 * half + 2 * PI * Rt;
  const nLink = 46;
  const trackAt = (s: number) => {
    // a stadium path starting at the top, middle, going forward: returns x, y and the tangent angle
    let d = (((s + half * 1) % perim) + perim) % perim; // start at the top-back
    const top = 2 * half;
    const arcL = PI * Rt;
    if (d < top) return { x: -half + d, y: cy + Rt, a: 0 }; // top run, moving forward
    d -= top;
    if (d < arcL) {
      const t = d / Rt; // front arc, clockwise from the top
      return { x: half + Math.sin(t) * Rt, y: cy + Math.cos(t) * Rt, a: -t };
    }
    d -= arcL;
    if (d < top) return { x: half - d, y: cy - Rt, a: -PI };
    d -= top;
    const t = d / Rt;
    return { x: -half - Math.sin(t) * Rt, y: cy - Math.cos(t) * Rt, a: -PI - t };
  };
  const link = BOX(2.45, 0.9, 7.2);
  const cleat = BOX(0.8, 0.7, 7.2);
  const guide = BOX(1.2, 1.0, 1.4);
  for (const sd of [1, -1]) {
    const zc = sd * 13.6;
    for (let i = 0; i < nLink; i++) {
      const { x, y, a } = trackAt((i / nLink) * perim);
      const outward = new THREE.Vector2(-Math.sin(a), Math.cos(a)); // normal pointing out of the loop (tangent rotated)
      P.add(link, i % 2 ? C.link : '#5d6882', 'satin', { p: [x, y, zc], r: [0, 0, a] });
      P.add(cleat, C.rubber, 'rubber', { p: [x + outward.x * 0.75, y + outward.y * 0.75, zc], r: [0, 0, a] });
      if (i % 2 === 0) P.add(guide, C.steelDk, 'satin', { p: [x - outward.x * 0.9, y - outward.y * 0.9, zc], r: [0, 0, a] });
    }
    // road wheels: rubber tyre, steel hub, bolt ring
    const wheelXs = [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5];
    for (const wx of wheelXs) {
      for (const dz of [-1.8, 1.8]) {
        P.add(CYL(4.4, 4.4, 2.4, 22), C.rubber, 'rubber', { p: [wx, cy, zc + dz], r: [PI / 2, 0, 0] });
        P.add(CYL(2.9, 2.9, 2.5, 18), C.steel, 'satin', { p: [wx, cy, zc + dz], r: [PI / 2, 0, 0] });
      }
      P.add(CYL(3.2, 3.2, 1.8, 18), C.steelDk, 'satin', { p: [wx, cy, zc], r: [PI / 2, 0, 0] });
      P.add(CYL(1.1, 1.1, 0.6, 10), C.gold, 'brass', { p: [wx, cy, zc + sd * 3.35], r: [PI / 2, 0, 0] });
    }
    // idler (front) and sprocket (rear, toothed)
    P.add(CYL(4.6, 4.6, 4.8, 22), C.rubber, 'rubber', { p: [half, cy, zc], r: [PI / 2, 0, 0] });
    P.add(CYL(3.0, 3.0, 5.3, 18), C.steel, 'satin', { p: [half, cy, zc], r: [PI / 2, 0, 0] });
    P.add(CYL(1.2, 1.2, 0.6, 10), C.gold, 'brass', { p: [half, cy, zc + sd * 2.7], r: [PI / 2, 0, 0] });
    P.add(CYL(4.2, 4.2, 4.2, 20), C.steelDk, 'satin', { p: [-half, cy, zc], r: [PI / 2, 0, 0] });
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * PI * 2;
      P.add(BOX(1.5, 1.7, 4.4), C.steel, 'satin', { p: [-half + Math.cos(a) * 4.9, cy + Math.sin(a) * 4.9, zc], r: [0, 0, a] });
    }
    P.add(CYL(1.5, 1.5, 0.7, 10), C.gold, 'brass', { p: [-half, cy, zc + sd * 2.3], r: [PI / 2, 0, 0] });
    // return rollers hidden under the fender lip
    for (const rx of [-10, 3, 16]) P.add(CYL(1.5, 1.5, 3.5, 10), C.steelDk, 'satin', { p: [rx, 11.0, zc], r: [PI / 2, 0, 0] });
  }

  // ---- hull furniture
  // engine deck: dark grille with louvre bars
  P.add(RB(19, 0.7, 17, 0.35), C.dark, 'matte', { p: [-19, 14.4, 0] });
  for (let i = 0; i < 6; i++) P.add(RB(1.3, 0.9, 15, 0.3), C.greenHi, 'satin', { p: [-26.2 + i * 2.7 + 1, 14.9, 0], r: [0, 0, 0] });
  // driver's hatch and periscopes on the front of the deck
  P.add(CYL(3.4, 3.7, 1.5, 22), C.greenDk, 'satin', { p: [8.2, 14.9, -3.5] });
  P.add(CYL(2.8, 2.8, 0.7, 20), C.green, 'satin', { p: [8.2, 15.9, -3.5] });
  P.add(RB(3.4, 0.7, 0.35, 0.15), C.red, 'matte', { p: [8.2, 16.4, -3.5], r: [0, 0, 0] }); // hinge stripe
  for (const dz of [-3.2, 0, 3.2]) P.add(RB(1.5, 1.4, 2.6, 0.4), C.glass, 'gloss', { p: [12.4, 15.2, -3.5 + dz] });
  // glacis: splash board, headlamps, tow hooks, spare tow cable
  P.add(RB(1.0, 3.6, 21, 0.4), C.greenDk, 'satin', { p: [24.5, 10.6, 0], r: [0, 0, -0.5] });
  for (const s of [1, -1]) {
    P.add(RB(3, 2.8, 3, 0.8), C.steelDk, 'metal', { p: [19.5, 11.1, s * 8.6] });
    P.add(SPH(1.25, 14, 10), '#fff2a0', 'gloss', { p: [21.0, 11.1, s * 8.6], s: [0.7, 1, 1] });
    P.add(RB(2.2, 2.2, 2.4, 0.7), C.steelDk, 'metal', { p: [32.8, 4.9, s * 7.5] });
    P.add(CYL(0.55, 0.55, 2.8, 10), C.dark, 'metal', { p: [34.0, 4.9, s * 7.5], r: [PI / 2, 0, 0] });
  }
  const cable = tube([[16, 12.7, -10.5], [17, 12.4, -4], [18, 12.3, 3], [19, 12.0, 10.5]], 0.55, 20, 6);
  P.add(cable, C.rubber, 'rubber');
  P.add(tube([[16, 12.8, -10.5], [13, 13.3, -9], [13.5, 13.6, -7], [17, 12.4, -4]], 0.55, 16, 6), C.rubber, 'rubber');
  // rear: unditching log, with brackets and straps
  P.add(CYL(1.7, 1.7, 22, 14), C.wood, 'matte', { p: [-31.4, 11.2, 0], r: [PI / 2, 0, 0] });
  for (const dz of [-7, 7]) P.add(RB(1.0, 3.3, 1.4, 0.3), C.dark, 'metal', { p: [-31.4, 11.2, dz] });
  // fenders' stowage: fuel drums (right), tool box and exhaust (left)
  for (const [dx, col] of [[-16, C.greenDk], [-6.5, C.greenDk]] as [number, string][]) {
    P.add(CYL(2.5, 2.5, 8.6, 16), col, 'satin', { p: [dx, 15.4, 14.2], r: [0, 0, PI / 2] });
    for (const sx of [-3, 3]) P.add(CYL(2.62, 2.62, 0.7, 16), C.steelDk, 'metal', { p: [dx + sx, 15.4, 14.2], r: [0, 0, PI / 2] });
    P.add(CYL(0.9, 0.9, 0.7, 10), C.gold, 'brass', { p: [dx, 17.8, 14.2] });
  }
  P.add(RB(12, 2.8, 5.4, 0.6), C.greenDk, 'satin', { p: [-9, 14.4, -14.4] });
  P.add(RB(11.2, 0.5, 4.6, 0.2), C.green, 'satin', { p: [-9, 16.0, -14.4] });
  P.add(RB(2.4, 0.6, 1.2, 0.25), C.steel, 'metal', { p: [-9, 16.4, -14.4] }); // handle
  P.add(CYL(1.5, 1.7, 4.4, 14), C.dark, 'metal', { p: [-25, 15.0, -14.6] }); // exhaust
  P.add(CYL(1.0, 1.0, 0.5, 14), '#050608', 'matte', { p: [-25, 17.3, -14.6] });
  P.add(CYL(1.5, 1.5, 3, 10), C.steelDk, 'metal', { p: [-1, 11.6, 0], r: [0, 0, 0] });

  // ---- turret: an ellipse of revolution, the classic low dome, on a ring
  const tp = new THREE.Vector3(3, 14.9, 0);
  const sx = 1.2;
  const prof2: [number, number][] = [[0, 0.1], [11.9, 0.1], [12.0, 0.7], [11.9, 3.4]];
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * (PI / 2);
    prof2.push([11.9 * Math.cos(a), 3.4 + 5.4 * Math.sin(a)]);
  }
  prof2[prof2.length - 1][0] = 0;
  P.group({ p: [tp.x, tp.y, tp.z] }, () => {
    P.add(lathe(prof2, 48), C.green, 'satin', { s: [sx, 1, 1] });
    P.add(CYL(12.3, 12.5, 1.1, 40), C.greenDk, 'satin', { p: [0, 0.4, 0], s: [sx, 1, 1] });
    // cast turret seam
    P.add(new THREE.TorusGeometry(11.95, 0.28, 6, 48), C.greenDk, 'satin', { p: [0, 3.5, 0], r: [PI / 2, 0, 0], s: [sx, 1, 1] });
    const surfY = (x: number, z: number) => {
      const r = Math.hypot(x / sx, z);
      return r < 11.9 ? 3.4 + 5.4 * Math.sqrt(1 - (r / 11.9) ** 2) : 3.4;
    };
    // gun mantlet and dust boot
    P.add(RB(5.6, 6.8, 10.6, 1.6, 4), C.greenHi, 'satin', { p: [15.8, 4.2, 0] });
    P.add(CYL(3.4, 3.6, 2.4, 22), C.rubber, 'rubber', { p: [18.6, 4.4, 0], r: [0, 0, PI / 2] });
    // the barrel: collar, bore evacuator, muzzle brake with slots
    const bp: [number, number][] = [[0, 0], [2.0, 0], [2.0, 2], [1.55, 2.6], [1.45, 12], [1.45, 17.6], [1.95, 18.1], [1.95, 22.6], [1.45, 23.1], [1.4, 27.6], [1.4, 28.6], [2.1, 29.1], [2.1, 33], [1.3, 33], [1.1, 32], [1.1, 30.4], [0, 30.4]];
    P.add(lathe(bp, 24), C.greenDk, 'satin', { p: [19.6, 4.4, 0], r: [0, 0, -PI / 2 + 0.012] });
    for (const yy of [19.3, 21.4]) P.add(CYL(2.0, 2.0, 0.55, 20), C.steelDk, 'metal', { p: [19.6 + yy, 4.4 + yy * 0.012, 0], r: [0, 0, PI / 2] });
    for (const yy of [29.9, 31.2]) P.add(CYL(2.17, 2.17, 0.45, 20), C.dark, 'metal', { p: [19.6 + yy, 4.4 + yy * 0.012, 0], r: [0, 0, PI / 2] });
    P.add(CYL(1.55, 1.55, 0.6, 18), C.steel, 'metal', { p: [19.6 + 0.9, 4.4, 0], r: [0, 0, PI / 2] });
    // searchlight (infrared) on the right of the mantlet
    P.add(RB(4.6, 4.4, 4.4, 1.0), C.steelDk, 'metal', { p: [14.0, 5.0, 7.7] });
    P.add(CYL(1.7, 1.7, 0.6, 18), C.glass, 'gloss', { p: [16.5, 5.0, 7.7], r: [0, 0, PI / 2] });
    P.add(CYL(2.0, 2.0, 0.5, 18), C.steelDk, 'metal', { p: [16.4, 5.0, 7.7], r: [0, 0, PI / 2] });
    // smoke grenade launchers: three tubes each side
    for (const s of [1, -1])
      for (let k = 0; k < 3; k++) {
        const z = s * (7.0 + k * 1.35);
        const x = sx * Math.sqrt(11.9 ** 2 - z ** 2) - 0.2;
        P.add(CYL(0.62, 0.62, 3.2, 10), C.dark, 'metal', { p: [x, 2.0, z], r: [0, 0, PI / 2], s: 1 });
      }
    // commander's cupola (with a little AA machine gun) and gunner's hatch
    const cx = -3.2;
    const cz = 4.6;
    const cb = surfY(cx, cz) - 0.5;
    P.add(CYL(3.9, 4.2, 1.2, 24), C.greenDk, 'satin', { p: [cx, cb + 0.5, cz] });
    P.add(CYL(3.5, 3.7, 2.0, 24), C.green, 'satin', { p: [cx, cb + 1.9, cz] });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * PI * 2;
      P.add(RB(1.3, 1.1, 0.7, 0.2), C.glass, 'gloss', { p: [cx + Math.cos(a) * 3.65, cb + 2.2, cz + Math.sin(a) * 3.65], r: [0, -a + PI / 2, 0] });
    }
    P.add(CYL(3.3, 3.3, 0.8, 24), C.greenHi, 'satin', { p: [cx, cb + 3.3, cz] });
    P.add(new THREE.TorusGeometry(3.3, 0.3, 6, 24), C.steelDk, 'metal', { p: [cx, cb + 3.7, cz], r: [PI / 2, 0, 0] });
    P.add(RB(1.2, 1.3, 1.2, 0.3), C.steel, 'metal', { p: [cx, cb + 4.3, cz] }); // handle
    P.add(CYL(0.55, 0.55, 2.2, 8), C.dark, 'metal', { p: [cx + 1.2, cb + 4.6, cz - 1.5] }); // gun post
    P.add(RB(4.2, 1.3, 1.1, 0.35), C.dark, 'metal', { p: [cx + 1.5, cb + 5.9, cz - 1.5] }); // receiver
    P.add(CYL(0.35, 0.35, 5.6, 8), C.dark, 'metal', { p: [cx + 5.2, cb + 5.9, cz - 1.5], r: [0, 0, PI / 2] }); // barrel
    const gx = -0.6;
    const gz = -5.0;
    const gb = surfY(gx, gz) - 0.5;
    P.add(CYL(3.2, 3.4, 1.0, 22), C.greenDk, 'satin', { p: [gx, gb + 0.5, gz] });
    P.add(CYL(2.9, 2.9, 0.9, 22), C.greenHi, 'satin', { p: [gx, gb + 1.35, gz] });
    P.add(new THREE.TorusGeometry(1.1, 0.28, 6, 16), C.steelDk, 'metal', { p: [gx, gb + 1.95, gz], r: [PI / 2, 0, 0] });
    P.add(RB(2.4, 1.0, 1.4, 0.3), C.glass, 'gloss', { p: [gx + 3.2, gb + 0.5, gz + 0.4] }); // periscope
    // antenna: base, spring and a long whip
    P.add(CYL(1.5, 1.8, 1.3, 14), C.dark, 'metal', { p: [-8.6, surfY(-8.6, 6.4) - 0.4, 6.4] });
    P.add(new THREE.CylinderGeometry(0.28, 0.55, 22, 6), C.dark, 'metal', { p: [-8.6, surfY(-8.6, 6.4) + 11, 6.4], r: [0, 0, 0.06] });
    P.add(SPH(0.4, 8, 6), C.gold, 'brass', { p: [-8.6 - 1.3, surfY(-8.6, 6.4) + 22.4, 6.4] });
    // rear stowage bin, a rolled tarpaulin with straps, a couple of jerrycans
    P.add(RB(7.2, 3.6, 15.6, 1.0), C.greenDk, 'satin', { p: [-14.8, 2.2, 0] });
    P.add(RB(7.4, 0.5, 15.8, 0.2), C.green, 'satin', { p: [-14.8, 4.1, 0] });
    P.add(CYL(2.0, 2.0, 15.5, 16), C.tan, 'cloth', { p: [-15.2, 6.4, 0], r: [PI / 2, 0, 0] });
    for (const z of [-4.8, 0, 4.8]) P.add(CYL(2.12, 2.12, 0.8, 16), C.wood, 'matte', { p: [-15.2, 6.4, z], r: [PI / 2, 0, 0] });
    // the star: gold-edged red star on each flank of the turret wall
    for (const s of [1, -1]) {
      const th = s * rad(72);
      const a = sx * 11.9;
      const b = 11.9;
      const px = a * Math.cos(th);
      const pz = b * Math.sin(th);
      const nx = Math.cos(th) / a;
      const nz = Math.sin(th) / b;
      const yaw = Math.atan2(nx, nz);
      P.group({ p: [px, 2.0, pz], r: [0, yaw, 0] }, () => {
        P.add(extrude(star(3.3, 1.35), 0.3, 0.1, 4, 1), C.gold, 'satin', { p: [0, 0, 0.15] });
        P.add(extrude(star(2.6, 1.0), 0.3, 0.1, 4, 1), C.red, 'gloss', { p: [0, 0, 0.5] });
      });
    }
    // grab rails along the turret's rear flanks
    for (const s of [1, -1]) P.add(tube([[-9, 2.6, s * 7.5], [-11.8, 3.0, s * 4.2], [-12.6, 3.0, 0]], 0.36, 16, 6), C.steel, 'metal');
  });

  const g = P.build();
  const inner = new THREE.Group();
  inner.add(g);
  const sh = blobShadow(0.098, 0.062, 0.55);
  inner.add(sh);
  tankTpl = inner;
  return inner;
}

/** A detailed miniature T-72 tank: origin on the ground under the middle of the hull, forward = +x, 64 mm long. */
export function buildTank(): THREE.Group {
  const t = new THREE.Group();
  t.add((tankTpl ?? tankTemplate()).clone());
  return t;
}

// ================================================================= the padlock (brass body, steel shackle)
/** Adds a padlock to a Parts bag, in mm: origin at the middle of the body, hanging down, front towards +z. */
export function addPadlock(P: Parts, at: Place = {}, k = 1) {
  const brass = '#ffc23a';
  const brassHi = '#ffd866';
  const brassDk = '#9a6414';
  const steel = '#eef3f8';
  P.group({ ...at, s: (typeof at.s === 'number' ? at.s : 1) * k }, () => {
    // body silhouette: shoulders rounded, belly fuller
    const s = new THREE.Shape();
    s.moveTo(-4.6, -4.3);
    s.lineTo(4.6, -4.3);
    s.quadraticCurveTo(6.1, -4.3, 6.1, -2.8);
    s.lineTo(5.7, 2.7);
    s.quadraticCurveTo(5.5, 4.3, 3.9, 4.3);
    s.lineTo(-3.9, 4.3);
    s.quadraticCurveTo(-5.5, 4.3, -5.7, 2.7);
    s.lineTo(-6.1, -2.8);
    s.quadraticCurveTo(-6.1, -4.3, -4.6, -4.3);
    P.add(extrude(s, 3.4, 0.9, 10, 3), brass, 'brass');
    // face plate, slightly proud, with a stepped border
    const fp = new THREE.Shape();
    fp.moveTo(-4.1, -3.2);
    fp.lineTo(4.1, -3.2);
    fp.quadraticCurveTo(5.0, -3.2, 5.0, -2.3);
    fp.lineTo(4.7, 2.4);
    fp.quadraticCurveTo(4.6, 3.3, 3.7, 3.3);
    fp.lineTo(-3.7, 3.3);
    fp.quadraticCurveTo(-4.6, 3.3, -4.7, 2.4);
    fp.lineTo(-5.0, -2.3);
    fp.quadraticCurveTo(-5.0, -3.2, -4.1, -3.2);
    P.add(extrude(fp, 0.25, 0.22, 6, 2), brassHi, 'brass', { p: [0, 0, 2.55] });
    // engraved lines: a double rule top and bottom, a tiny star, rivets
    for (const [y, w] of [[2.35, 7.6], [2.0, 7.6], [-2.45, 7.4], [-2.8, 7.2]] as [number, number][]) P.add(BOX(w, 0.14, 0.2), brassDk, 'matte', { p: [0, y, 3.0] });
    P.add(extrude(star(0.85, 0.36), 0.15, 0.05, 2, 1), brassDk, 'matte', { p: [0, 0.95, 3.05] });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) P.add(SPH(0.42, 10, 8), brassHi, 'brass', { p: [sx * 4.1, sy * 2.6, 3.0], s: [1, 1, 0.6] });
    // keyhole: steel escutcheon, a round hole and a slot
    P.add(CYL(1.35, 1.45, 0.3, 20), steel, 'metal', { p: [0, -0.85, 3.05], r: [PI / 2, 0, 0] });
    P.add(CYL(0.62, 0.62, 0.34, 16), '#1c0f04', 'matte', { p: [0, -0.5, 3.1], r: [PI / 2, 0, 0] });
    const kh = new THREE.Shape();
    kh.moveTo(-0.32, -0.5);
    kh.lineTo(0.32, -0.5);
    kh.lineTo(0.55, -2.1);
    kh.lineTo(-0.55, -2.1);
    kh.closePath();
    P.add(extrude(kh, 0.1, 0.02, 1, 1), '#1c0f04', 'matte', { p: [0, 0, 3.2] });
    // the shackle: a steel U through two collars, with a small flat where it seats
    const r0 = 0.88;
    const legs: [number, number, number][] = [];
    const rr = 3.5;
    legs.push([-rr, 2.0, 0], [-rr, 5.2, 0]);
    for (let i = 1; i < 16; i++) {
      const a = PI - (i / 16) * PI;
      legs.push([Math.cos(a) * rr, 5.2 + Math.sin(a) * rr, 0]);
    }
    legs.push([rr, 5.2, 0], [rr, 2.0, 0]);
    P.add(tube(legs, r0, 90, 12), steel, 'metal');
    for (const sx of [-1, 1]) {
      P.add(CYL(1.35, 1.45, 1.0, 18), steel, 'metal', { p: [sx * rr, 4.6, 0] });
      P.add(CYL(1.0, 1.0, 0.3, 14), brassHi, 'brass', { p: [sx * rr, 5.3, 0] });
    }
  });
}

/** A brass padlock with a steel shackle, hanging: origin at the middle of the body, front +z, about 16 mm tall. */
export function buildPadlock(scale = 1): THREE.Group {
  const P = new Parts();
  addPadlock(P, {}, scale);
  return P.build();
}

// ================================================================= the dacha: a Crimean holiday villa on a table-top diorama base
const TEX = new Map<string, THREE.MeshStandardMaterial>();
/** A textured material: its canvas tiles with a period in mm (the geometry's UVs are in units of that period). */
function texMat(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, bump: ((c: CanvasRenderingContext2D, w: number, h: number) => void) | null, o: { rough?: number; metal?: number; bumpScale?: number } = {}) {
  let m = TEX.get(key);
  if (m) return m;
  const map = propCanvas(w, h, draw);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bm = bump ? propCanvas(w, h, bump, false) : null;
  if (bm) bm.wrapS = bm.wrapT = THREE.RepeatWrapping;
  m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map, bumpScale: o.bumpScale ?? 1.2, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0 });
  if (bm) { m.bumpMap = bm; m.needsUpdate = true; }
  TEX.set(key, m);
  return m;
}
/** A box whose UVs are in texture periods (dims in mm / period): the texture keeps its scale on every face. */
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
/** A flat polygon (3 or 4 points, in order) with UVs from an origin and two axes, flat normal. */
function poly(pts: [number, number, number][], uO: [number, number, number], uD: [number, number, number], vD: [number, number, number], pu: number, pv: number) {
  const V = pts.map((p) => new THREE.Vector3(...p));
  const o = new THREE.Vector3(...uO);
  const ud = new THREE.Vector3(...uD).normalize();
  const vd = new THREE.Vector3(...vD).normalize();
  const idx = pts.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
  const pos: number[] = [];
  const uvs: number[] = [];
  const nrm = new THREE.Vector3().crossVectors(V[1].clone().sub(V[0]), V[2].clone().sub(V[0])).normalize();
  const nn: number[] = [];
  for (const i of idx) {
    pos.push(V[i].x, V[i].y, V[i].z);
    nn.push(nrm.x, nrm.y, nrm.z);
    const d = V[i].clone().sub(o);
    uvs.push(d.dot(ud) / pu, d.dot(vd) / pv);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}
/** A lumpy bush: an icosphere with its vertices pushed around by smooth noise. */
function bushGeo(r: number, seed: number, lump = 0.18) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, 3);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVerts(g);
  const R = rng(seed);
  const a = [R() * 6, R() * 6, R() * 6];
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n = Math.sin(x * 0.9 + a[0]) * Math.sin(y * 1.1 + a[1]) + Math.sin(z * 1.3 + a[2]) * Math.sin(x * 1.7 + y * 0.8 + a[0]) * 0.6;
    const k = 1 + lump * n;
    p.setXYZ(i, x * k, y * k * 0.86, z * k);
  }
  g.computeVertexNormals();
  return g;
}
function mergeVerts(g: THREE.BufferGeometry) {
  return mergeVertices(g, 1e-4);
}

const dachaMats = () => {
  const stucco = texMat('stucco', 256, 256, (c, w, h) => {
    const R = rng(11);
    c.fillStyle = '#ffe3a6';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 10 + R() * 40);
      const x = R() * w;
      const y = R() * h;
      const rr = 14 + R() * 46;
      c.save();
      c.translate(x, y);
      const gg = c.createRadialGradient(0, 0, 0, 0, 0, rr);
      gg.addColorStop(0, R() > 0.5 ? 'rgba(255,214,150,0.28)' : 'rgba(255,255,250,0.30)');
      gg.addColorStop(1, 'rgba(255,230,190,0)');
      c.fillStyle = gg;
      c.fillRect(-rr, -rr, rr * 2, rr * 2);
      c.restore();
      void g;
    }
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(150,110,60,${0.03 + R() * 0.06})`;
      c.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2);
    }
  }, (c, w, h) => {
    const R = rng(12);
    c.fillStyle = '#808080';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = `rgba(${R() > 0.5 ? 255 : 0},${R() > 0.5 ? 255 : 0},${R() > 0.5 ? 255 : 0},0.08)`;
      c.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3);
    }
  }, { rough: 0.85, bumpScale: 0.6 });
  const stone = texMat('plinth', 256, 128, (c, w, h) => {
    const R = rng(21);
    c.fillStyle = '#6b5a46';
    c.fillRect(0, 0, w, h);
    const tones = ['#d9c4a0', '#c9b08a', '#e4d2b0', '#bfa47e', '#d2bc98'];
    let y = 4;
    while (y < h - 4) {
      const rh = 26 + R() * 8;
      let x = R() * 20 - 10;
      while (x < w) {
        const bw = 38 + R() * 30;
        c.fillStyle = tones[Math.floor(R() * tones.length)];
        c.beginPath();
        c.roundRect(x + 2, y + 2, bw - 4, rh - 4, 7);
        c.fill();
        const g = c.createLinearGradient(0, y, 0, y + rh);
        g.addColorStop(0, 'rgba(255,255,255,0.28)');
        g.addColorStop(0.6, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(60,40,20,0.22)');
        c.fillStyle = g;
        c.fill();
        x += bw;
      }
      y += rh;
    }
  }, (c, w, h) => {
    const R = rng(21);
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    let y = 4;
    while (y < h - 4) {
      const rh = 26 + R() * 8;
      let x = R() * 20 - 10;
      while (x < w) {
        const bw = 38 + R() * 30;
        R();
        c.fillStyle = '#fff';
        c.beginPath();
        c.roundRect(x + 2, y + 2, bw - 4, rh - 4, 7);
        c.fill();
        x += bw;
      }
      y += rh;
    }
  }, { rough: 0.9, bumpScale: 2.2 });
  const tile = texMat('tiles', 256, 256, (c, w, h) => {
    const R = rng(31);
    c.fillStyle = '#7a1c12';
    c.fillRect(0, 0, w, h);
    const rows = 4;
    const cols = 3;
    const rh = h / rows;
    const cw = w / cols;
    const cols_ = ['#f0583a', '#e8452e', '#f46a44', '#dc3c28', '#ee5a3c'];
    for (let r = rows - 1; r >= 0; r--) {
      for (let k = -1; k <= cols; k++) {
        const x = k * cw + (r % 2 ? cw / 2 : 0);
        const y = r * rh;
        c.fillStyle = cols_[Math.floor(R() * cols_.length)];
        c.beginPath();
        c.roundRect(x + 3, y + 2, cw - 6, rh * 1.25, [4, 4, cw * 0.4, cw * 0.4]);
        c.fill();
        // barrel shading: lit on the left, a shadowed groove on the right, a dark lip at the foot
        const g = c.createLinearGradient(x, 0, x + cw, 0);
        g.addColorStop(0, 'rgba(255,200,140,0.35)');
        g.addColorStop(0.35, 'rgba(255,255,255,0)');
        g.addColorStop(0.85, 'rgba(70,10,0,0.25)');
        g.addColorStop(1, 'rgba(60,0,0,0.5)');
        c.fillStyle = g;
        c.fill();
        const g2 = c.createLinearGradient(0, y + rh * 0.7, 0, y + rh * 1.25);
        g2.addColorStop(0, 'rgba(60,0,0,0)');
        g2.addColorStop(1, 'rgba(60,0,0,0.55)');
        c.fillStyle = g2;
        c.fill();
      }
    }
  }, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    const rows = 4;
    const cols = 3;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = rows - 1; r >= 0; r--)
      for (let k = -1; k <= cols; k++) {
        const x = k * cw + (r % 2 ? cw / 2 : 0);
        const y = r * rh;
        const g = c.createLinearGradient(x, 0, x + cw, 0);
        g.addColorStop(0, '#9a9a9a');
        g.addColorStop(0.45, '#fff');
        g.addColorStop(1, '#505050');
        c.fillStyle = g;
        c.beginPath();
        c.roundRect(x + 3, y + 2, cw - 6, rh * 1.25, [4, 4, cw * 0.4, cw * 0.4]);
        c.fill();
      }
  }, { rough: 0.55, bumpScale: 2.6 });
  const grass = texMat('grass', 256, 256, (c, w, h) => {
    const R = rng(41);
    c.fillStyle = '#5ec74a';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      c.fillStyle = `rgba(${R() > 0.5 ? '120,215,70' : '40,150,60'},0.18)`;
      c.beginPath();
      c.ellipse(R() * w, R() * h, 14 + R() * 30, 6 + R() * 12, R() * 3, 0, 7);
      c.fill();
    }
    for (let i = 0; i < 2600; i++) {
      const x = R() * w;
      const y = R() * h;
      c.strokeStyle = R() > 0.5 ? 'rgba(150,235,90,0.6)' : 'rgba(30,120,50,0.45)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (R() - 0.5) * 4, y - 3 - R() * 5);
      c.stroke();
    }
    for (let i = 0; i < 26; i++) {
      c.fillStyle = ['#fff7c0', '#ffffff', '#ffd23a'][i % 3];
      c.beginPath();
      c.arc(R() * w, R() * h, 1.4 + R() * 1.2, 0, 7);
      c.fill();
    }
  }, null, { rough: 0.95 });
  const glass = texMat('glass', 128, 160, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#bff0ff');
    g.addColorStop(0.5, '#4aa6e8');
    g.addColorStop(1, '#2a5fb8');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // net curtains, drawn back from the middle, and a warm lamp glow inside
    const gl = c.createRadialGradient(w / 2, h * 0.65, 4, w / 2, h * 0.65, w * 0.7);
    gl.addColorStop(0, 'rgba(255,230,150,0.55)');
    gl.addColorStop(1, 'rgba(255,230,150,0)');
    c.fillStyle = gl;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,248,235,0.92)';
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w * 0.34, 0);
    c.quadraticCurveTo(w * 0.18, h * 0.5, w * 0.3, h);
    c.lineTo(0, h);
    c.fill();
    c.beginPath();
    c.moveTo(w, 0);
    c.lineTo(w * 0.66, 0);
    c.quadraticCurveTo(w * 0.82, h * 0.5, w * 0.7, h);
    c.lineTo(w, h);
    c.fill();
    c.fillStyle = 'rgba(230,70,60,0.9)';
    c.fillRect(0, 0, w, h * 0.07);
    // a sky streak across the pane
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath();
    c.moveTo(w * 0.1, h);
    c.lineTo(w * 0.32, h);
    c.lineTo(w * 0.9, 0);
    c.lineTo(w * 0.68, 0);
    c.fill();
  }, null, { rough: 0.12, metal: 0.1 });
  return { stucco, stone, tile, grass, glass };
};

/** Crimean villa on a diorama base, ~100 x 84 mm. Front (door, padlock) faces +z; origin on the base's centre, y = 0 under the plinth.
 *  The door's padlock is part of the model. Returns the group; `.userData.doorZ` is the door's z (m). */
export function buildDacha(): THREE.Group {
  const M = dachaMats();
  const P = new Parts();
  P.ao = { y0: 3.5, y1: 14, min: 0.8 };
  const H0 = 3.6; // lawn level
  const cream = '#fff0d2';
  const white = '#fff8ec';
  const teal = '#1fb4a8';
  const tealHi = '#43d3c4';
  const brown = '#b05a26';
  const yE = 30.5;
  const tanT = 0.62;
  const yR = yE + 24 * tanT;
  const hx = 34;
  const zF = 26;
  const zB = -22;
  const WZ = 22;

  // ---- diorama base: wooden plinth with a bevel, a lawn slab with a darker edge
  P.add(RB(100, 3.0, 88, 1.2, 4), '#9a5a2c', 'satin', { p: [0, 1.5, 2] });
  P.add(RB(98, 0.7, 86, 0.5, 3), '#d2822e', 'satin', { p: [0, 2.9, 2] });
  P.add(RB(94, 0.7, 82, 0.5, 3), '#7a4c2a', 'matte', { p: [0, 3.2, 2] });
  P.add(texBox(92, 0.5, 80, 40, 40), '#ffffff', M.grass, { p: [0, 3.5, 2] });
  // soil edge
  // ---- the house: stone plinth, stucco walls with corner quoins, cornice
  const wx = 30;
  P.add(texBox(2 * wx + 1.6, 3.0, WZ - zB + 1.6, 32, 16), '#ffffff', M.stone, { p: [0, H0 + 1.5, (WZ + zB) / 2] });
  const wallH = yE - 1.5 - (H0 + 3.0);
  P.add(texBox(2 * wx, wallH, WZ - zB, 64, 64), '#ffffff', M.stucco, { p: [0, H0 + 3.0 + wallH / 2, (WZ + zB) / 2] });
  // string course above the plinth and a cornice under the eaves
  P.add(RB(2 * wx + 2.2, 0.8, WZ - zB + 2.2, 0.3), '#f3d9a4', 'satin', { p: [0, H0 + 3.2, (WZ + zB) / 2] });
  P.add(RB(2 * wx + 2.6, 1.3, WZ - zB + 2.6, 0.4), white, 'satin', { p: [0, yE - 1.9, (WZ + zB) / 2] });
  // quoins at the corners (alternating long/short sandy blocks)
  for (const sx of [-1, 1])
    for (const [sz, zc] of [[1, WZ], [-1, zB]] as [number, number][])
      for (let i = 0; i < 6; i++) {
        const y = H0 + 4.5 + i * 3.7;
        const long = i % 2 === 0;
        P.add(RB(long ? 4.8 : 2.8, 3.2, long ? 2.8 : 4.8, 0.5), '#f4d9a2', 'satin', { p: [sx * (wx - (long ? 1.2 : 0.2) + 0.1), y, zc - sz * (long ? 0.2 : 1.2) + sz * 0.1] });
      }
  // ---- stoop, steps and the door
  P.add(RB(26, 2.2, 8.6, 0.6), '#d9d0c2', 'satin', { p: [0, H0 + 1.1, WZ + 4.2] });
  P.add(RB(22, 1.2, 6.4, 0.5), '#e8e0d2', 'satin', { p: [0, H0 + 0.6, WZ + 7.3] });
  for (const sx of [-1, 1]) {
    P.add(RB(1.6, 7.5, 1.6, 0.4), white, 'satin', { p: [sx * 12.2, H0 + 2.2 + 3.2, WZ + 7.8] });
    P.add(SPH(1.1, 12, 8), '#ffd24a', 'brass', { p: [sx * 12.2, H0 + 2.2 + 7.2, WZ + 7.8] });
    P.add(RB(1.0, 1.2, 6, 0.3), white, 'satin', { p: [sx * 12.2, H0 + 2.2 + 4.2, WZ + 4.6] });
  }
  const doorY = H0 + 2.2; // door sill
  const arch = (w: number, hStraight: number) => {
    const s = new THREE.Shape();
    const r = w / 2;
    s.moveTo(-r, 0);
    s.lineTo(r, 0);
    s.lineTo(r, hStraight);
    s.absarc(0, hStraight, r, 0, PI, false);
    s.lineTo(-r, 0);
    return s;
  };
  P.group({ p: [0, doorY, WZ] }, () => {
    P.add(extrude(arch(19.4, 14), 1.4, 0.45, 18, 2), white, 'satin', { p: [0, 0, 0.8] }); // frame
    P.add(extrude(arch(15.4, 14.2), 1.0, 0.3, 18, 2), '#3a2210', 'matte', { p: [0, 0, 1.0] }); // dark reveal
    P.add(extrude(arch(14.6, 14.2), 0.7, 0.25, 18, 2), brown, 'satin', { p: [0, 0, 1.6] }); // the door leaf
    // panels: two lower, two upper, a fan above
    for (const sx of [-1, 1]) {
      P.add(RB(5.2, 6.4, 0.5, 0.5), '#c87434', 'satin', { p: [sx * 3.45, 4.0, 2.2] });
      P.add(RB(5.2, 4.6, 0.5, 0.5), '#c87434', 'satin', { p: [sx * 3.45, 10.8, 2.2] });
    }
    P.add(extrude(arch(11.6, 0.1), 0.4, 0.2, 14, 2), '#c87434', 'satin', { p: [0, 14.2 - 0.1, 2.15] });
    P.add(BOX(0.3, 15.8, 0.3), '#7a3a14', 'matte', { p: [0, 7.6, 2.4] }); // meeting stile
    P.add(SPH(0.75, 12, 8), '#ffd24a', 'brass', { p: [-4.6, 8.6, 2.6] }); // knob
    for (const y of [3, 11]) P.add(RB(2.6, 0.9, 0.45, 0.3), '#2a2a2f', 'metal', { p: [-6.2, y, 2.3] }); // hinges
    // a hasp, a staple and the padlock on it
    P.add(RB(8.4, 3.4, 0.6, 0.6), '#c4d0e2', 'metal', { p: [0, 19.4, 2.75] });
    for (const sx of [-1, 1]) P.add(SPH(0.4, 8, 6), '#ffd24a', 'brass', { p: [sx * 3.3, 19.4, 3.1] });
    P.add(new THREE.TorusGeometry(2.0, 0.42, 8, 18), '#dfe7f2', 'metal', { p: [0, 17.6, 4.7], r: [0, PI / 2, 0] });
    P.add(BOX(0.9, 2.2, 1.6), '#c4d0e2', 'metal', { p: [0, 18.6, 3.5] });
    addPadlock(P, { p: [0, 9.6, 5.9] }, 0.84);
  });
  // ---- windows (front pair, side pairs, back pair) with shutters and sills
  const window_ = (at: Place, w = 8.6, h = 11.6) => {
    P.group(at, () => {
      const t = 1.0;
      const dz = 0.6;
      P.add(RB(w + 2 * t, t, 1.5, 0.3), white, 'satin', { p: [0, h / 2 + t / 2, dz] });
      P.add(RB(w + 2 * t, t, 1.5, 0.3), white, 'satin', { p: [0, -h / 2 - t / 2, dz] });
      for (const sx of [-1, 1]) P.add(RB(t, h, 1.5, 0.3), white, 'satin', { p: [sx * (w / 2 + t / 2), 0, dz] });
      const gg = BOX(w, h, 0.4);
      const uvq = gg.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uvq.count; i++) uvq.setXY(i, uvq.getX(i), uvq.getY(i));
      P.add(gg, '#ffffff', M.glass, { p: [0, 0, 0.05] });
      P.add(BOX(0.5, h, 0.6), white, 'satin', { p: [0, 0, 0.55] });
      P.add(BOX(w, 0.5, 0.6), white, 'satin', { p: [0, h * 0.18, 0.55] });
      P.add(RB(w + 4.2, 1.1, 3.0, 0.4), '#f6efe2', 'satin', { p: [0, -h / 2 - t - 0.5, 1.2] }); // sill
      P.add(RB(w + 3.4, 1.4, 1.8, 0.4), '#f4d9a2', 'satin', { p: [0, h / 2 + t + 0.9, 0.9] }); // lintel
      P.add(RB(2.4, 2.0, 2.0, 0.5), '#f4d9a2', 'satin', { p: [0, h / 2 + t + 1.5, 1.1] }); // keystone
      for (const sx of [-1, 1]) {
        const sw = 4.1;
        const cx = sx * (w / 2 + t + sw / 2 + 0.25);
        const sh = h + 1.6;
        P.add(RB(sw, sh, 0.9, 0.35), teal, 'satin', { p: [cx, 0, 0.9] });
        P.add(RB(sw - 0.9, 0.55, 0.4, 0.2), tealHi, 'satin', { p: [cx, sh / 2 - 0.6, 1.5] });
        P.add(RB(sw - 0.9, 0.55, 0.4, 0.2), tealHi, 'satin', { p: [cx, -sh / 2 + 0.6, 1.5] });
        for (let i = 0; i < 8; i++) P.add(RB(sw - 1.0, 0.5, 0.5, 0.2), '#168c82', 'satin', { p: [cx, -sh / 2 + 2.0 + i * ((sh - 4) / 7), 1.55], r: [0.5, 0, 0] });
        P.add(RB(1.0, 0.6, 0.3, 0.2), '#2a2a2f', 'metal', { p: [cx - sx * (sw / 2 - 0.2), sh / 2 - 2, 1.5] });
        P.add(RB(1.0, 0.6, 0.3, 0.2), '#2a2a2f', 'metal', { p: [cx - sx * (sw / 2 - 0.2), -sh / 2 + 2, 1.5] });
      }
    });
  };
  const wy = H0 + 3.0 + 10.2;
  for (const sx of [-1, 1]) window_({ p: [sx * 19.6, wy, WZ] });
  for (const z of [-4, 12]) for (const sx of [-1, 1]) window_({ p: [sx * wx, wy, z], r: [0, sx * PI / 2, 0] });
  for (const sx of [-1, 1]) window_({ p: [sx * 19.6, wy, zB], r: [0, PI, 0] });

  // ---- hip roof: four tiled faces, fascia, soffit, ridge and hip caps
  const tileUV = (a: [number, number, number][], o: [number, number, number], u: [number, number, number], v: [number, number, number]) => P.add(poly(a, o, u, v, 12, 9.6), '#ffffff', M.tile);
  const E = (x: number, z: number): [number, number, number] => [x, yE, z];
  const Rg = (x: number): [number, number, number] => [x, yR, (zF + zB) / 2];
  const slopeLen = Math.hypot(24, 24 * tanT);
  const sl = (dz: number, dy: number) => [0, dy, dz] as [number, number, number];
  tileUV([E(-hx, zF), E(hx, zF), Rg(10), Rg(-10)], E(0, zF), [1, 0, 0], sl(-24, 24 * tanT));
  tileUV([E(hx, zB), E(-hx, zB), Rg(-10), Rg(10)], E(0, zB), [-1, 0, 0], sl(24, 24 * tanT));
  tileUV([E(-hx, zB), E(-hx, zF), Rg(-10)], E(-hx, 0), [0, 0, -1], [24, 24 * tanT, 0]);
  tileUV([E(hx, zF), E(hx, zB), Rg(10)], E(hx, 0), [0, 0, 1], [-24, 24 * tanT, 0]);
  void slopeLen;
  // under-side of the eaves and the fascia board
  P.add(RB(2 * hx, 0.7, zF - zB, 0.2), '#c9a272', 'matte', { p: [0, yE - 1.2, (zF + zB) / 2] });
  for (const z of [zF, zB]) P.add(RB(2 * hx + 1.2, 1.9, 0.9, 0.3), white, 'satin', { p: [0, yE - 0.55, z + (z > 0 ? 0.2 : -0.2)] });
  for (const x of [-hx, hx]) P.add(RB(0.9, 1.9, zF - zB + 1.2, 0.3), white, 'satin', { p: [x + (x > 0 ? 0.2 : -0.2), yE - 0.55, (zF + zB) / 2] });
  // caps
  const capCol = '#c7301f';
  const zc = (zF + zB) / 2;
  P.add(tube([[-10, yR + 0.5, zc], [10, yR + 0.5, zc]], 1.35, 12, 10), capCol, 'satin');
  for (const sx of [-1, 1]) {
    P.add(SPH(1.4, 12, 8), capCol, 'satin', { p: [sx * 10, yR + 0.5, zc] });
    for (const z of [zF, zB]) {
      const a: [number, number, number] = [sx * 10, yR + 0.5, zc];
      const b: [number, number, number] = [sx * hx, yE + 0.35, z];
      P.add(tube([a, [(a[0] * 2 + b[0]) / 3, (a[1] * 2 + b[1]) / 3 + 0.2, (a[2] * 2 + b[2]) / 3], [(a[0] + b[0] * 2) / 3, (a[1] + b[1] * 2) / 3 + 0.1, (a[2] + b[2] * 2) / 3], b], 1.0, 14, 8), capCol, 'satin');
      P.add(SPH(1.05, 10, 8), capCol, 'satin', { p: b });
    }
  }
  // chimney: stucco stack, stone cap, two clay pots
  const cxm = 17;
  const czm = -7;
  const roofAt = (x: number, z: number) => yE + tanT * Math.min(hx - Math.abs(x), 24 - Math.abs(z - zc));
  const cb = roofAt(cxm, czm) - 2;
  P.add(texBox(7.2, 52 - cb, 7.2, 64, 64), '#ffffff', M.stucco, { p: [cxm, (cb + 52) / 2 - 0.5, czm] });
  P.add(texBox(9.4, 1.8, 9.4, 32, 16), '#ffffff', M.stone, { p: [cxm, 52.3, czm] });
  P.add(RB(7.4, 1.0, 7.4, 0.3), '#e8d6b0', 'satin', { p: [cxm, 50.0, czm] });
  for (const dx of [-1.9, 1.9]) {
    P.add(CYL(1.5, 1.8, 3.4, 14), '#d2682a', 'matte', { p: [cxm + dx, 55.0, czm] });
    P.add(CYL(1.9, 1.9, 0.7, 14), '#b8501e', 'matte', { p: [cxm + dx, 57.0, czm] });
    P.add(CYL(1.2, 1.2, 0.2, 12), '#1a1008', 'matte', { p: [cxm + dx, 57.4, czm] });
  }
  // a swallow-tail weather vane on the ridge
  P.rod([0, yR + 1, zc], [0, yR + 8, zc], 0.3, '#2a2a30', 'metal', 6);
  P.add(extrude(star(2.2, 0.9, 4), 0.3, 0.05, 2, 1), '#ffd24a', 'brass', { p: [0, yR + 8.4, zc] });
  P.add(RB(5.0, 1.2, 0.3, 0.3), '#2a2a30', 'metal', { p: [0.4, yR + 5.4, zc] });

  // ---- garden: path of pavers, flower beds with flowers, hedge bushes, a cypress and a plane tree
  const R = rng(5);
  for (let i = 0; i < 5; i++) P.add(RB(11 - (i % 2) * 1.6, 0.7, 6.0, 0.5), i % 2 ? '#e4d8c4' : '#d2c4aa', 'satin', { p: [(i % 2 ? 0.8 : -0.7), H0 + 0.55, WZ + 15.5 + i * 6.7], r: [0, (R() - 0.5) * 0.12, 0] });
  for (const sx of [-1, 1]) {
    P.add(RB(22, 1.6, 8, 0.6), '#7a4e2c', 'satin', { p: [sx * 17.5, H0 + 0.6, WZ + 14], r: [0, sx * 0.0, 0] });
    P.add(RB(20, 0.9, 6.2, 0.5), '#4a2c18', 'matte', { p: [sx * 17.5, H0 + 1.2, WZ + 14] });
    const cols = ['#ff4a5a', '#ffd23a', '#ff8ad0', '#ffffff', '#ff8a3a'];
    for (let i = 0; i < 14; i++) {
      const x = sx * 17.5 + (R() - 0.5) * 18;
      const z = WZ + 14 + (R() - 0.5) * 5.6;
      const hgt = 2.4 + R() * 3.2;
      P.rod([x, H0 + 1.4, z], [x, H0 + 1.4 + hgt, z], 0.18, '#2e9a3e', 'matte', 5);
      P.add(SPH(0.9 + R() * 0.4, 10, 8), cols[i % cols.length], 'satin', { p: [x, H0 + 1.4 + hgt + 0.3, z] });
      P.add(SPH(0.4, 6, 5), '#ffe27a', 'matte', { p: [x, H0 + 1.4 + hgt + 0.8, z + 0.3] });
      P.add(new THREE.ConeGeometry(0.9, 0.4, 6), '#2e9a3e', 'matte', { p: [x, H0 + 1.8, z + 0.6], r: [PI, 0, 0] });
    }
  }
  // bushes hugging the walls and the corners of the yard
  const greens = ['#3aa84a', '#2e9a48', '#4cbc50', '#278a46', '#5ec858'];
  const bush = (x: number, z: number, r: number, i: number, lump = 0.2) => {
    P.add(bushGeo(r, 100 + i, lump), greens[i % greens.length], 'matte', { p: [x, H0 + r * 0.78, z] });
  };
  let bi = 0;
  for (const [x, z, r] of [[-27, WZ + 4, 4.6], [-22.5, WZ + 3, 3.2], [27, WZ + 4, 5.0], [22.5, WZ + 3.2, 3.2], [-34, 10, 4.4], [-35, 0, 4.0], [-35, -10, 4.8], [34, 12, 4.2], [35, 2, 4.4], [34, -9, 5.2], [-26, -26, 5], [-12, -27, 4.4], [12, -27, 4.6], [27, -26, 5.2], [-38, 30, 4], [38, 32, 4.2], [-39, 44, 3.4], [39, 44, 3.6]] as number[][]) bush(x, z, r, bi++);
  // hydrangea balls on the two front corner bushes
  for (const [x, z, col] of [[-27, WZ + 4, '#ff8ad0'], [27, WZ + 4, '#9ab8ff'], [-22.5, WZ + 3, '#ffffff']] as [number, number, string][])
    for (let i = 0; i < 6; i++) P.add(SPH(1.1, 10, 8), col, 'satin', { p: [x + (R() - 0.5) * 6, H0 + 4 + R() * 3, z + 2 + R() * 2] });
  // cypress (a tall dark flame) and a plane tree, back corners
  const cy = (x: number, z: number, h: number) => {
    const pts: [number, number][] = [[0, 0], [3.2, 0], [4.4, h * 0.2], [4.0, h * 0.5], [2.6, h * 0.8], [1.0, h * 0.95], [0, h]];
    P.add(lathe(pts, 14), '#1f7a3e', 'matte', { p: [x, H0, z] });
    P.add(lathe(pts.map(([r, y]) => [r * 0.8, y * 0.96 + 1] as [number, number]), 12), '#2c9a4c', 'matte', { p: [x + 0.6, H0, z + 0.3], r: [0, 0.5, 0.05] });
  };
  cy(-39, -24, 52);
  cy(-39, -12, 40);
  cy(40, -26, 46);
  P.rod([-30, H0, 36], [-30, H0 + 12, 36], 1.1, '#6a4428', 'matte', 8);
  P.add(bushGeo(8.5, 77, 0.22), '#4cbc50', 'matte', { p: [-30, H0 + 17, 36] });
  P.add(bushGeo(5.5, 78, 0.22), '#3aa84a', 'matte', { p: [-24.5, H0 + 14, 38] });

  // ---- picket fence around the lawn, with a gateway and an open gate
  const fx = 45;
  const fz0 = -34;
  const fz1 = 46;
  const pk = BOX(1.5, 8.6, 0.8);
  const tip = new THREE.ConeGeometry(1.06, 1.8, 4);
  const picket = (x: number, z: number, ry = 0, h = 1) => {
    P.add(pk, white, 'satin', { p: [x, H0 + 4.3 * h + 0.2, z], r: [0, ry, 0], s: [1, h, 1] });
    P.add(tip, white, 'satin', { p: [x, H0 + 8.6 * h + 1.1, z], r: [0, ry + PI / 4, 0], s: [1, h, 1] });
  };
  const run = (x0: number, z0: number, x1: number, z1: number, skip?: (t: number) => boolean) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(L / 3.6);
    const ry = -Math.atan2(z1 - z0, x1 - x0);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (skip?.(t)) continue;
      picket(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, ry);
    }
    for (const y of [3.3, 7.0]) {
      const m: [number, number, number] = [(x0 + x1) / 2, H0 + y, (z0 + z1) / 2];
      P.add(RB(L, 1.1, 0.7, 0.25), '#f3e4c8', 'satin', { p: [m[0], m[1], m[2] - 0.7 * (Math.abs(z1 - z0) < 1e-3 ? 1 : 0) + 0.7 * (Math.abs(x1 - x0) < 1e-3 ? 0 : 0)], r: [0, ry, 0] });
    }
  };
  const gap = 6.2;
  run(-fx, fz0, fx, fz0);
  run(-fx, fz0, -fx, fz1);
  run(fx, fz0, fx, fz1);
  run(-fx, fz1, -gap - 1.5, fz1);
  run(gap + 1.5, fz1, fx, fz1);
  // posts with caps and ball finials
  const post = (x: number, z: number, h = 1) => {
    P.add(RB(2.8, 11.5 * h, 2.8, 0.5), '#f6ecd4', 'satin', { p: [x, H0 + 5.6 * h, z] });
    P.add(RB(3.6, 0.9, 3.6, 0.3), white, 'satin', { p: [x, H0 + 11.6 * h, z] });
    P.add(SPH(1.3, 12, 8), '#ffd24a', 'brass', { p: [x, H0 + 12.8 * h + 0.2, z] });
  };
  for (const [x, z] of [[-fx, fz0], [fx, fz0], [-fx, fz1], [fx, fz1], [0, fz0], [-fx, 6], [fx, 6]] as [number, number][]) post(x, z);
  post(-gap, fz1, 1.12);
  post(gap, fz1, 1.12);
  // the gate: a leaf swung open on the right hinge
  P.group({ p: [gap - 0.2, 0, fz1], r: [0, -0.95, 0] }, () => {
    for (let i = 0; i < 3; i++) picket(-1.8 - i * 3.5, 0);
    for (let i = 3; i < 4; i++) picket(-1.8 - i * 3.5, 0);
    for (const y of [3.3, 7.4]) P.add(RB(11, 1.0, 0.7, 0.25), '#f3e4c8', 'satin', { p: [-5.6, H0 + y, 0.5] });
    P.add(RB(0.8, 7.4, 0.5, 0.2), '#f3e4c8', 'satin', { p: [-4.4, H0 + 5.2, 0.5], r: [0, 0, 0.5] });
  });
  // a mailbox on the right-hand gatepost and a small lantern on the left
  P.add(RB(5.4, 3.2, 3.2, 0.9), '#e8363a', 'satin', { p: [-gap, H0 + 15.8, fz1] });
  P.add(RB(5.4, 0.5, 3.0, 0.2), '#a82020', 'satin', { p: [-gap, H0 + 17.4, fz1] });

  const inner = P.build();
  const g = new THREE.Group();
  g.add(inner);
  g.userData.doorZ = (WZ + 1.6) * 0.001;
  return g;
}

// ================================================================= the red desk phone (a heavy, glossy 1980s set with a rotary dial)
function dialTexture() {
  return propCanvas(512, 512, (c, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const T = Math.PI * 2;
    const disc = (r: number, fill: string | CanvasGradient) => {
      c.fillStyle = fill;
      c.beginPath();
      c.arc(cx, cy, r, 0, T);
      c.closePath();
      c.fill();
    };
    c.fillStyle = '#14161d';
    c.fillRect(0, 0, w, h);
    const rim = c.createRadialGradient(cx, cy, 200, cx, cy, 256);
    rim.addColorStop(0, '#9aa4b4');
    rim.addColorStop(0.5, '#f4f7fb');
    rim.addColorStop(1, '#7a8498');
    disc(256, rim);
    disc(226, '#f9f1da'); // the number card
    disc(200, '#e6dcc0'); // the finger wheel
    c.strokeStyle = 'rgba(70,50,20,0.6)';
    c.lineWidth = 3;
    for (const r of [200, 66]) {
      c.beginPath();
      c.arc(cx, cy, r, 0, T);
      c.stroke();
    }
    disc(66, '#f9f1da');
    const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    for (let i = 0; i < 10; i++) {
      const ang = ((150 + i * 30) * Math.PI) / 180;
      const hx = cx + Math.cos(ang) * 138;
      const hy = cy + Math.sin(ang) * 138;
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.arc(hx, hy, 34, 0, T);
      c.fill();
      c.strokeStyle = '#6a5a3a';
      c.lineWidth = 5;
      c.stroke();
      c.fillStyle = '#1a1612';
      c.font = '800 42px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(digits[i], hx, hy + 2);
    }
    disc(52, '#d8d2c0');
    disc(44, '#e8272a');
    c.fillStyle = '#ffe27a';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 10 : 26;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
  });
}

/** Classic red Soviet-style desk phone. Returns the whole set and its handset (a group at y = 0.12 m, z = -0.045 m that
 *  film.ts jitters: position.y and rotation.z). The set is 0.215 m wide, 0.2 m deep. */
export function buildPhone(): { group: THREE.Group; handset: THREE.Group } {
  const red = '#ff3326';
  const redHi = '#ff6a50';
  const redDk = '#c4160f';
  const cream = '#fff3d6';
  const P = new Parts();
  P.ao = { y0: 0, y1: 60, min: 0.82 };
  // black base plate with rubber feet
  P.add(RB(222, 6, 196, 3, 4), '#20232d', 'rubber', { p: [0, 3, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add(CYL(7, 8, 3, 14), '#0d0f14', 'rubber', { p: [sx * 92, 1.2, sz * 80] });
  // the body: a bevelled wedge, high at the back, sloping to the front
  const body = new THREE.Shape();
  const pts: [number, number][] = [[-92, 6], [-92, 60], [-82, 66], [86, 36], [92, 31], [92, 6]]; // (-z, y) pairs, x here is -z
  pts.forEach(([u, v], i) => (i ? body.lineTo(-u, v) : body.moveTo(-u, v)));
  body.closePath();
  const bg = new THREE.ExtrudeGeometry(body, { depth: 190, bevelEnabled: true, bevelSize: 6, bevelThickness: 6, bevelSegments: 6, curveSegments: 8 });
  bg.translate(0, 0, -95);
  bg.rotateY(PI / 2); // shape x -> world -z ... see pts
  P.add(bg, red, 'gloss');
  // the front slope's surface y at depth z (world): polygon line + bevel
  const topY = (z: number) => {
    const u = -z; // shape x
    // line from (-92... ) mirrored: points were stored as (-u) so world z = u
    const z0 = -82;
    const z1 = 86;
    const t = THREE.MathUtils.clamp((z - z0) / (z1 - z0), 0, 1);
    void u;
    return 66 + (36 - 66) * t + 6.1;
  };
  const slope = Math.atan2(66 - 36, 86 + 82);
  // a darker shoulder band round the foot of the body
  P.add(RB(210, 3.4, 186, 1.5, 3), redDk, 'gloss', { p: [0, 8.2, 0] });
  // the dial: chrome ring, finger wheel on a canvas
  const dialMat = new THREE.MeshStandardMaterial({ map: dialTexture(), roughness: 0.28, metalness: 0.1 });
  const dialZ = 40;
  const dialY = topY(dialZ);
  const dial = new THREE.Group();
  dial.position.set(0, (dialY + 0.6) * 0.001, dialZ * 0.001);
  dial.scale.setScalar(0.001);
  dial.rotation.x = -PI / 2 + slope;
  const dm = new THREE.Mesh(new THREE.CircleGeometry(62, 48), dialMat);
  dm.position.z = 1.6;
  dial.add(dm);
  // dial well: dark ring + raised chrome rim + finger stop
  const dp = new Parts();
  dp.add(new THREE.TorusGeometry(63, 4, 12, 56), '#dfe6f0', 'metal', { p: [0, 0, 1.0] });
  dp.add(CYL(66, 68, 2.4, 48), '#14161d', 'matte', { p: [0, 0, -0.2], r: [PI / 2, 0, 0] });
  dp.add(extrude(roundRectShape(10, 26, 4), 1.6, 0.6, 5, 2), '#e8eef7', 'metal', { p: [48, -34, 3.2], r: [0, 0, 0.7] });
  dp.add(CYL(3.4, 3.4, 1.4, 12), '#ffd24a', 'brass', { p: [0, 0, 2.2], r: [PI / 2, 0, 0] });
  const dg = dp.build(1);
  dial.add(dg);
  // ---- cradle: two saddles for the handset, a hook switch plunger between, and cream label plate
  const hsY = 120;
  const hsZ = -45;
  for (const sx of [-1, 1]) {
    P.add(CYL(31, 34, 7, 32), redDk, 'gloss', { p: [sx * 82, topY(hsZ) + 1.5, hsZ] });
    P.add(CYL(26, 26, 2, 28), '#1a1c24', 'rubber', { p: [sx * 82, topY(hsZ) + 5.5, hsZ] });
  }
  P.add(CYL(7, 8, 8, 14), cream, 'satin', { p: [0, topY(hsZ) + 4, hsZ] });
  P.add(CYL(5, 5, 3, 14), '#e8dcbc', 'satin', { p: [0, topY(hsZ) + 9, hsZ] });
  // a gold star badge under the dial, and a recessed lamp window
  P.add(extrude(star(11, 4.6), 2.2, 0.6, 3, 2), '#ffd24a', 'brass', { p: [0, topY(78) + 0.8, 78], r: [-PI / 2 + slope, 0, 0] });
  for (const sx of [-1, 1]) P.add(RB(26, 2.4, 8, 1.2), '#e8e2cc', 'satin', { p: [sx * 74, topY(70) + 0.5, 70], r: [slope, 0, 0] }); // name plates
  P.add(RB(190, 2.5, 3, 1), redHi, 'gloss', { p: [0, topY(-82) + 1.2, -82], r: [slope, 0, 0] }); // rear highlight ridge
  // the line cord: from the back of the body, across the table to the edge
  P.add(tube([[70, 18, -98], [100, 3, -140], [150, 2.5, -90], [185, 2.5, 10], [150, 2.5, 100], [95, 2.5, 190], [60, 2.5, 300], [58, 1.5, 420], [58, -40, 440]], 2.3, 80, 8), '#e82a1c', 'satin');
  const g = P.build();
  g.add(dial);
  // contact shadow
  g.add(blobShadow(0.26, 0.24, 0.55));

  // ---- the handset (own group: the film ring-jitters it)
  const handset = new THREE.Group();
  handset.position.set(0, hsY * 0.001, hsZ * 0.001);
  const H = new Parts();
  // handle: a bowed tube with a flattened section, ends swelling into the cups
  const handlePts: [number, number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const x = -84 + t * 168;
    const bow = 1 - Math.pow((x / 84), 2);
    handlePts.push([x, 3.5 * bow, 0]);
  }
  const hg = tube(handlePts, 8.5, 60, 20);
  H.add(hg, red, 'gloss', { s: [1, 0.92, 1.18] });
  // finger grooves under the handle
  const cup = (x: number, big: number) => {
    const rb = 29 * big;
    const prof: [number, number][] = [[0, -47], [rb - 5, -47], [rb, -45], [rb + 0.5, -41], [rb - 3, -26], [rb - 9, -14], [14, -4], [0, -3]];
    H.add(lathe(prof, 36), red, 'gloss', { p: [x, 0, 0] });
    H.add(CYL(rb + 0.6, rb + 0.6, 4.4, 36), '#16181f', 'rubber', { p: [x, -44.6, 0] }); // earpiece / mouthpiece seat
    H.add(CYL(rb - 5.5, rb - 5.5, 0.5, 32), '#2a2d38', 'rubber', { p: [x, -47.2, 0] });
    H.add(new THREE.TorusGeometry(rb - 9, 1.3, 6, 36), redHi, 'gloss', { p: [x, -17, 0], r: [PI / 2, 0, 0] });
  };
  cup(-82, 1.0);
  cup(82, 0.93);
  // hang-up button decal and coil cord, curling from the underside of the handle down into the body
  const cordPath = new THREE.CatmullRomCurve3([new THREE.Vector3(-46, -8, 0), new THREE.Vector3(-70, -22, 20), new THREE.Vector3(-98, -42, 34), new THREE.Vector3(-110, -64, 40)]);
  const cp: THREE.Vector3[] = [];
  const N = 210;
  const turns = 26;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const pt = cordPath.getPoint(t);
    const tg = cordPath.getTangent(t);
    const n1 = new THREE.Vector3(0, 0, 1).cross(tg).normalize();
    const n2 = tg.clone().cross(n1).normalize();
    const a = t * turns * PI * 2;
    cp.push(pt.clone().addScaledVector(n1, Math.cos(a) * 4.0).addScaledVector(n2, Math.sin(a) * 4.0));
  }
  H.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cp, false, 'catmullrom', 0.2), 520, 0.85, 6), '#ff4a38', 'gloss');
  handset.add(H.build());
  g.add(handset);
  return { group: g, handset };
}

// ================================================================= the radar console (a round CRT scope in a blue steel case)
function labelPlate(w: number, h: number, lines: string[], knobXs: number[]) {
  return propCanvas(w, h, (c) => {
    c.fillStyle = '#ece5cf';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2a2a30';
    c.lineWidth = 3;
    c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = '#1c1c22';
    c.font = '800 22px Arial, sans-serif';
    c.textAlign = 'center';
    knobXs.forEach((x, i) => {
      c.fillText(lines[i % lines.length], x * w, h * 0.2);
      // tick arc round each knob
      c.lineWidth = 2;
      for (let k = 0; k < 9; k++) {
        const a = Math.PI * 0.8 + (k * Math.PI * 1.4) / 8;
        c.beginPath();
        c.moveTo(x * w + Math.cos(a) * 38, h * 0.62 + Math.sin(a) * 38);
        c.lineTo(x * w + Math.cos(a) * 46, h * 0.62 + Math.sin(a) * 46);
        c.stroke();
      }
    });
  });
}

/** CRT radar console, ~0.58 m wide, 0.46 m tall, 0.46 m deep, screen facing +z. `draw(angle, blips)` repaints the scope. */
export function buildRadar(): { group: THREE.Group; draw: (angle: number, blips: number) => void; screenMat: THREE.MeshStandardMaterial } {
  const blue = '#3b72d4';
  const blueHi = '#5b92f0';
  const blueDk = '#244a98';
  const navy = '#1b2a5a';
  const cream = '#efe6c8';
  const P = new Parts();
  P.ao = { y0: 0, y1: 120, min: 0.8 };
  // base plate with rubber feet, then the case: a bevelled box with a lighter lid
  P.add(RB(640, 30, 470, 8, 3), navy, 'satin', { p: [0, 20, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add(CYL(20, 24, 12, 18), '#0f1118', 'rubber', { p: [sx * 270, 6, sz * 190] });
  P.add(RB(580, 400, 440, 22, 5), blue, 'satin', { p: [0, 232, 0] });
  P.add(RB(592, 40, 452, 14, 4), blueHi, 'satin', { p: [0, 428, 0] });
  P.add(RB(560, 20, 424, 8, 3), blueDk, 'satin', { p: [0, 36 + 14, 0] });
  // lid: louvred vents and a carrying handle
  for (let i = 0; i < 9; i++) P.add(RB(300, 5, 12, 3), '#12183a', 'matte', { p: [-30, 450, -140 + i * 22] });
  for (const sx of [-1, 1]) {
    P.add(RB(26, 30, 26, 6), blueDk, 'satin', { p: [sx * 210, 460, 140] });
  }
  P.add(tube([[-210, 470, 140], [-210, 520, 140], [-150, 536, 140], [150, 536, 140], [210, 520, 140], [210, 470, 140]], 9, 60, 10), '#cfd9ea', 'metal');
  // side vent grilles
  for (const sx of [-1, 1]) for (let i = 0; i < 12; i++) P.add(RB(6, 150, 8, 3), '#12183a', 'matte', { p: [sx * 292, 270, -150 + i * 24] });
  // screws on the face and corners
  for (const sx of [-1, 1]) for (const y of [90, 400]) P.add(CYL(9, 9, 5, 12), '#cfd9ea', 'metal', { p: [sx * 262, y, 222], r: [PI / 2, 0, 0] });
  // the scope: a hood (lathe), a cream scale ring with ticks, brass bezel
  const hood = lathe([[150, 0], [150, 38], [158, 46], [178, 46], [182, 40], [182, 0]], 56);
  P.add(hood, navy, 'rubber', { p: [0, 285, 222], r: [PI / 2, 0, 0] });
  P.add(new THREE.TorusGeometry(166, 5, 10, 56), '#ffc84a', 'brass', { p: [0, 285, 268] });
  const ring = propCanvas(512, 512, (c, w) => {
    const cx = w / 2;
    c.fillStyle = '#efe6c8';
    c.beginPath();
    c.arc(cx, cx, 250, 0, Math.PI * 2);
    c.arc(cx, cx, 200, 0, Math.PI * 2, true);
    c.fill('evenodd');
    c.strokeStyle = '#1c1c22';
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const long = i % 6 === 0;
      c.lineWidth = long ? 4 : 2;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (long ? 214 : 226), cx + Math.sin(a) * (long ? 214 : 226));
      c.lineTo(cx + Math.cos(a) * 246, cx + Math.sin(a) * 246);
      c.stroke();
      if (long) {
        c.fillStyle = '#1c1c22';
        c.font = '800 20px Arial, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(((i / 6) * 30 + 0) % 360), cx + Math.cos(a - 0.0) * 206 - 0, cx + Math.sin(a) * 206 + 0);
      }
    }
  });
  const ringMat = new THREE.MeshStandardMaterial({ map: ring, transparent: true, roughness: 0.5, alphaTest: 0.5 });
  const g = P.build();
  const rm = new THREE.Mesh(new THREE.CircleGeometry(0.19, 56), ringMat);
  rm.position.set(0, 0.285, 0.2215);
  g.add(rm);
  // the glass: a shallow spherical cap carrying the canvas texture
  const rcv = document.createElement('canvas');
  rcv.width = rcv.height = 512;
  const rctx = rcv.getContext('2d')!;
  const rtex = new THREE.CanvasTexture(rcv);
  rtex.colorSpace = THREE.SRGBColorSpace;
  rtex.anisotropy = 8;
  const radarMat = new THREE.MeshStandardMaterial({ map: rtex, emissive: '#ffffff', emissiveMap: rtex, emissiveIntensity: 1.5, roughness: 0.2, color: '#0a1a0c', envMapIntensity: 0.12 });
  const Rs = 0.9;
  const rScreen = 0.15;
  const cap = new THREE.SphereGeometry(Rs, 48, 16, 0, PI * 2, 0, Math.asin(rScreen / Rs));
  cap.rotateX(PI / 2);
  cap.translate(0, 0, -Rs);
  const cp = cap.attributes.position as THREE.BufferAttribute;
  const cuv = cap.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) cuv.setXY(i, cp.getX(i) / (2 * rScreen) + 0.5, cp.getY(i) / (2 * rScreen) + 0.5);
  const glass = new THREE.Mesh(cap, radarMat);
  glass.position.set(0, 0.285, 0.2375);
  g.add(glass);
  // lower control panel: label plate, five knobs, toggles, lamps
  const knobXs = [0.14, 0.32, 0.5, 0.68, 0.86];
  const plateTex = labelPlate(512, 128, ['ЯРК', 'ФОКУС', 'ДАЛЬН', 'УСИЛ', 'ШКАЛА'], knobXs);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.115), new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 }));
  plate.position.set(0, 0.082, 0.2216);
  g.add(plate);
  const kn = new Parts();
  knobXs.forEach((kx, i) => {
    const x = (kx - 0.5) * 460;
    const y = 84;
    const prof: [number, number][] = [[0, 0], [22, 0], [22, 5], [17, 8], [15, 24], [12, 27], [0, 27]];
    kn.add(lathe(prof, 28), i % 2 ? cream : '#232733', 'satin', { p: [x, y, 222], r: [PI / 2, 0, 0] });
    kn.add(BOX(2.6, 2.6, 14), '#ee2a2a', 'matte', { p: [x, y + 10 * Math.cos(i), 252], r: [0, 0, i * 0.8] });
  });
  // toggles and lamps on the lower right strip, above the plate
  for (let i = 0; i < 3; i++) {
    kn.add(CYL(7, 8, 5, 6), '#cfd9ea', 'metal', { p: [-170 + i * 34, 140, 222], r: [PI / 2, 0, 0] });
    kn.rod([-170 + i * 34, 140, 224], [-170 + i * 34 + (i - 1) * 6, 140 + 12, 244], 2.4, '#e8eef7', 'metal', 8);
    kn.add(SPH(3.4, 8, 6), '#e8eef7', 'metal', { p: [-170 + i * 34 + (i - 1) * 6, 152, 245] });
  }
  for (const [i, col] of ['#ff3a2a', '#ffb23a', '#5aff7a'].entries()) {
    kn.add(CYL(13, 14, 6, 18), '#cfd9ea', 'metal', { p: [120 + i * 40, 140, 222], r: [PI / 2, 0, 0] });
    kn.add(SPH(10, 14, 10), col, 'gloss', { p: [120 + i * 40, 140, 226], s: [1, 1, 0.7] });
  }
  g.add(kn.build());
  // a cable out of the back
  const cb = new Parts();
  cb.add(tube([[160, 120, -220], [230, 90, -300], [260, 20, -420], [200, 2, -520]], 8, 40, 8), '#14161d', 'rubber');
  g.add(cb.build());

  const draw = (angle: number, blips: number) => {
    const c = rctx;
    const k = 2; // the canvas is 512 now, the drawing was made for 256
    c.save();
    c.scale(k, k);
    c.fillStyle = '#031006';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = 'rgba(80,255,120,0.55)';
    c.lineWidth = 2;
    for (const rr of [36, 72, 108]) {
      c.beginPath();
      c.arc(128, 128, rr, 0, Math.PI * 2);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(128, 12);
    c.lineTo(128, 244);
    c.moveTo(12, 128);
    c.lineTo(244, 128);
    c.stroke();
    const gr = c.createConicGradient(angle - Math.PI * 0.9, 128, 128);
    gr.addColorStop(0, 'rgba(60,255,110,0)');
    gr.addColorStop(0.28, 'rgba(60,255,110,0.65)');
    gr.addColorStop(0.2800001, 'rgba(60,255,110,0)');
    gr.addColorStop(1, 'rgba(60,255,110,0)');
    c.save();
    c.beginPath();
    c.arc(128, 128, 112, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = gr;
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = 'rgba(190,255,200,0.95)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(128, 128);
    c.lineTo(128 + Math.cos(angle) * 112, 128 + Math.sin(angle) * 112);
    c.stroke();
    c.restore();
    const r = rng(9);
    for (let i = 0; i < blips; i++) {
      const a = 0.6 + r() * 1.3;
      const rr = 40 + r() * 70;
      c.fillStyle = 'rgba(200,255,210,0.95)';
      c.fillRect(128 + Math.cos(a) * rr - 4, 128 + Math.sin(a) * rr - 4, 8, 8);
    }
    c.restore();
    rtex.needsUpdate = true;
  };
  draw(0, 0);
  return { group: g, draw, screenMat: radarMat };
}

// ================================================================= the brass desk lamp (articulated arms, banker's-green enamel shade)
/** Brass desk lamp, origin at the middle of the base on the table, ~0.5 m tall, shade out to +x. `glow` is the emissive
 *  material (world.ts's deskShade) used for the bulb and the inside of the shade; the PointLight stays in world.ts at (0.32, 0.5, 0.05). */
export function buildDeskLamp(glow: THREE.Material): THREE.Group {
  const brass = '#e6a838';
  const brassHi = '#f6c860';
  const brassDk = '#b07a22';
  const P = new Parts();
  P.ao = { y0: 0, y1: 40, min: 0.85 };
  // base: stepped, domed brass casting on a green felt pad
  P.add(CYL(112, 114, 3, 40), '#1d6a44', 'cloth', { p: [0, 1.5, 0] });
  P.add(lathe([[0, 3], [112, 3], [116, 8], [112, 14], [96, 20], [62, 30], [40, 40], [30, 52], [0, 52]], 48), brass, 'brass');
  P.add(new THREE.TorusGeometry(100, 2.2, 8, 48), brassHi, 'brass', { p: [0, 15, 0], r: [PI / 2, 0, 0] });
  // pivot block on the base
  const p0: [number, number, number] = [0, 66, 0];
  P.add(RB(54, 36, 40, 8), brassDk, 'brass', { p: [0, 58, 0] });
  const joint = (c: [number, number, number], r = 17) => {
    P.add(CYL(r, r, 36, 28), brass, 'brass', { p: c, r: [PI / 2, 0, 0] });
    P.add(CYL(r * 0.62, r * 0.62, 40, 20), brassHi, 'brass', { p: c, r: [PI / 2, 0, 0] });
    for (const sz of [-1, 1]) P.add(CYL(r * 0.42, r * 0.42, 3, 8), '#6a4a14', 'metal', { p: [c[0], c[1], c[2] + sz * 21], r: [PI / 2, 0, 0] });
  };
  const e1: [number, number, number] = [105, 440, 0]; // elbow
  const hd: [number, number, number] = [312, 548, 0]; // the head pivot
  joint(p0);
  joint(e1);
  joint(hd, 15);
  // twin-rod arms (a pair either side of the centre line, like a parallelogram)
  for (const dz of [-11, 11]) {
    P.rod([p0[0], p0[1], dz], [e1[0], e1[1], dz], 4.6, brass, 'brass', 14);
    P.rod([e1[0], e1[1], dz], [hd[0], hd[1], dz], 4.2, brass, 'brass', 14);
  }
  // the balance spring along the lower arm
  const a: THREE.Vector3 = new THREE.Vector3(24, 120, 26);
  const b: THREE.Vector3 = new THREE.Vector3(e1[0] - 22, e1[1] - 70, 26);
  const d = b.clone().sub(a);
  const len = d.length();
  const dir = d.clone().normalize();
  const n1 = new THREE.Vector3(0, 0, 1).cross(dir).normalize();
  const n2 = dir.clone().cross(n1).normalize();
  const sp: [number, number, number][] = [];
  for (let i = 0; i <= 160; i++) {
    const t = i / 160;
    const ang = t * 24 * PI * 2;
    const p = a.clone().addScaledVector(dir, t * len).addScaledVector(n1, Math.cos(ang) * 6).addScaledVector(n2, Math.sin(ang) * 6);
    sp.push([p.x, p.y, p.z]);
  }
  P.add(tube(sp, 1.2, 320, 5), '#d8dde6', 'metal');
  P.rod([a.x, a.y, a.z - 4], [a.x, a.y, a.z + 4], 4, brassDk, 'brass', 8);
  P.rod([b.x, b.y, b.z - 4], [b.x, b.y, b.z + 4], 4, brassDk, 'brass', 8);
  // the shade: a banker's-green enamel bell, brass rim and finial, hung from the head pivot, opening down and towards +x
  const tilt = 0.55;
  const sh = new Parts();
  const outer: [number, number][] = [[0, 0], [14, 1], [30, 8], [52, 28], [70, 54], [84, 84], [88, 96]];
  const inner: [number, number][] = [[86, 94], [82, 83], [68, 54], [50, 28], [28, 9], [12, 3], [0, 3]];
  sh.add(lathe(outer, 44), '#13a863', 'gloss', { p: [0, -4, 0] });
  sh.add(new THREE.TorusGeometry(87, 3, 10, 44), brass, 'brass', { p: [0, 92, 0], r: [PI / 2, 0, 0] });
  sh.add(CYL(14, 17, 14, 20), brass, 'brass', { p: [0, 3, 0] });
  sh.add(CYL(7, 7, 8, 14), brassHi, 'brass', { p: [0, 14, 0] });
  void inner;
  const shg = sh.build(1);
  // flip: bell opens downward (y -> -y), then tilt; pivot of the shade at its apex
  const shade = new THREE.Group();
  shg.scale.y = -1;
  shg.children.forEach((m) => ((m as THREE.Mesh).material = (m as THREE.Mesh).material));
  shade.add(shg);
  // the inside of the shade glows (deskShade), plus the bulb
  const innerGeo = lathe(outer.map(([r, y]) => [r - 3, y + 1] as [number, number]), 44);
  const innerMesh = new THREE.Mesh(innerGeo, new THREE.MeshStandardMaterial({ side: THREE.BackSide, color: '#000000', emissive: '#ffffff' }));
  void innerMesh;
  const glowIn = new THREE.Mesh(innerGeo, glow);
  glowIn.scale.set(1, -1, 1);
  glowIn.position.y = 4;
  glowIn.material = glow;
  shade.add(glowIn);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(23, 20, 14), glow);
  bulb.position.set(0, -42, 0);
  shade.add(bulb);
  shade.position.set((hd[0] + 8) * 0.001, (hd[1] - 14) * 0.001, 0);
  shade.rotation.z = tilt;
  shade.scale.setScalar(1);
  const g = P.build();
  shade.scale.multiplyScalar(0.001);
  g.add(shade);
  // power cable curling off the back of the base
  const cb = new Parts();
  cb.add(tube([[-60, 8, -40], [-120, 6, -120], [-60, 4, -220], [-90, 3, -340], [-60, 3, -480]], 3.6, 50, 8), '#1a1c24', 'rubber');
  g.add(cb.build());
  g.add(blobShadow(0.28, 0.28, 0.45));
  return g;
}

// ================================================================= the board of fifteen flags (cloth flags on brass poles, sixteen slots)
/** Wall board, 1.5 m wide, 0.94 m tall, facing +z (world.ts rotates it to face the room). `colors` are the 15 flag colours.
 *  `set(fade)` greys the cloth and strikes the board through, as drawFlags(fade) did. */
export function buildFlagBoard(colors: string[]): { group: THREE.Group; set: (fade: number) => void; lit: (k: number[], glow?: number) => void } {
  const COLS = 4;
  const ROWS = 4;
  const BW = 1.5;
  const BH = 0.94;
  const cw = 0.345;
  const ch = 0.2;
  const AW = 2048;
  const AH = 1280;
  const acv = document.createElement('canvas');
  acv.width = AW;
  acv.height = AH;
  const actx = acv.getContext('2d')!;
  const atex = new THREE.CanvasTexture(acv);
  atex.colorSpace = THREE.SRGBColorSpace;
  atex.anisotropy = 8;
  const shade = (hex: string, k: number) => {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    c.setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l * k, 0, 1));
    return '#' + c.getHexString();
  };
  const cellW = AW / COLS;
  const cellH = AH / ROWS;
  /** The fifteen republic flags as flown in autumn 1991 / early 1992 (slot order = REPUBLIC order in world.ts: Russia, then lt lv ee by ua md ge am az kz uz tm kg tj).
   *  Each is drawn in "flag units" (hoist height = 1, length = FLAG_R[i]) with the real ratio, stripe proportions and colours; emblems are canvas paths. */
  const FLAG_R = [2, 5 / 3, 2, 11 / 7, 2, 1.5, 2, 1.5, 2, 2, 2, 2, 1.5, 5 / 3, 2];
  /** where flag i sits inside its atlas cell (top-left aligned, real aspect): shared by the painter and the cloth UVs */
  const flagRect = (i: number) => {
    const pad = 12;
    const w0 = cellW - pad * 2;
    const h0 = cellH - pad * 2;
    const h = Math.min(h0, w0 / FLAG_R[i]);
    return { x: (i % COLS) * cellW + pad, y: Math.floor(i / COLS) * cellH + pad, w: h * FLAG_R[i], h };
  };
  const drawFlag = (c: CanvasRenderingContext2D, i: number) => {
    const r = flagRect(i);
    const R = FLAG_R[i];
    c.save();
    c.translate(r.x, r.y);
    c.scale(r.h, r.h);
    c.beginPath();
    c.rect(0, 0, R, 1);
    c.clip();
    const TAU = Math.PI * 2;
    const rect = (x0: number, y0: number, w0: number, h0: number, col: string) => { c.fillStyle = col; c.fillRect(x0, y0, w0, h0); };
    const H = (cols: string[], ratios: number[]) => { let yy = 0; cols.forEach((col, k) => { rect(0, yy, R, ratios[k] + 0.004, col); yy += ratios[k]; }); };
    const V = (cols: string[]) => cols.forEach((col, k) => rect((R * k) / cols.length, 0, R / cols.length + 0.004, 1, col));
    const disc = (cx: number, cy: number, rr: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(cx, cy, rr, 0, TAU); c.fill(); };
    const poly = (pts: number[][], col: string) => { c.fillStyle = col; c.beginPath(); pts.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); c.fill(); };
    /** n-pointed star; `ang` is the direction of the first point (default straight up) */
    const star = (cx: number, cy: number, rr: number, col: string, n = 5, ang = -Math.PI / 2, inner = 0.382) => {
      const pts: number[][] = [];
      for (let k = 0; k < n * 2; k++) { const q = k % 2 ? rr * inner : rr; const an = ang + (k * Math.PI) / n; pts.push([cx + Math.cos(an) * q, cy + Math.sin(an) * q]); }
      poly(pts, col);
    };
    /** crescent opening towards angle `ang` (0 = opens to the right): outer disc minus an offset inner disc in the ground colour */
    const crescent = (cx: number, cy: number, ro: number, ri: number, off: number, bg: string, col: string, ang = 0) => {
      disc(cx, cy, ro, col);
      disc(cx + Math.cos(ang) * off, cy + Math.sin(ang) * off, ri, bg);
    };
    /** a sun: disc plus n straight triangular rays */
    const sun = (cx: number, cy: number, r0: number, r1: number, n: number, col: string) => {
      disc(cx, cy, r0, col);
      c.fillStyle = col;
      for (let k = 0; k < n; k++) {
        const an = (k * TAU) / n;
        const hw = (TAU / n) * 0.2;
        c.beginPath();
        c.moveTo(cx + Math.cos(an - hw) * r0 * 0.96, cy + Math.sin(an - hw) * r0 * 0.96);
        c.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1);
        c.lineTo(cx + Math.cos(an + hw) * r0 * 0.96, cy + Math.sin(an + hw) * r0 * 0.96);
        c.fill();
      }
    };
    /** a soaring eagle seen from above/front: body, spread wings with feather tips, fanned tail; head turned to `dir` */
    const soar = (cx: number, cy: number, span: number, col: string, dir: number) => {
      const half = span / 2;
      for (const s of [-1, 1]) {
        const w: number[][] = [[cx, cy - 0.02 * span]];
        w.push([cx + s * half * 0.35, cy - 0.16 * span], [cx + s * half * 0.75, cy - 0.12 * span], [cx + s * half, cy - 0.02 * span]);
        for (let k = 0; k < 5; k++) { w.push([cx + s * half * (0.97 - k * 0.17), cy + (0.05 + k * 0.045) * span], [cx + s * half * (0.9 - k * 0.17), cy + (0.02 + k * 0.045) * span]); }
        w.push([cx + s * half * 0.12, cy + 0.2 * span]);
        poly(w, col);
      }
      c.fillStyle = col;
      c.beginPath(); c.ellipse(cx, cy + 0.05 * span, 0.075 * span, 0.17 * span, 0, 0, TAU); c.fill();
      poly([[cx - 0.07 * span, cy + 0.18 * span], [cx - 0.12 * span, cy + 0.34 * span], [cx - 0.04 * span, cy + 0.31 * span], [cx, cy + 0.36 * span], [cx + 0.04 * span, cy + 0.31 * span], [cx + 0.12 * span, cy + 0.34 * span], [cx + 0.07 * span, cy + 0.18 * span]], col);
      disc(cx + dir * 0.03 * span, cy - 0.15 * span, 0.045 * span, col);
      poly([[cx + dir * 0.06 * span, cy - 0.17 * span], [cx + dir * 0.115 * span, cy - 0.13 * span], [cx + dir * 0.055 * span, cy - 0.12 * span]], col);
    };
    switch (i) {
      case 0: // RSFSR 1991 tricolour, white-blue-red equal bands
        H(['#ffffff', '#0039a6', '#d52b1e'], [1 / 3, 1 / 3, 1 / 3]);
        break;
      case 1: // Lithuania: yellow, green, red equal bands
        H(['#fdb913', '#006a44', '#c1272d'], [1 / 3, 1 / 3, 1 / 3]);
        break;
      case 2: // Latvia: carmine 2, white 1, carmine 2
        H(['#9e3039', '#ffffff', '#9e3039'], [0.4, 0.2, 0.4]);
        break;
      case 3: // Estonia: blue, black, white equal bands
        H(['#0072ce', '#000000', '#ffffff'], [1 / 3, 1 / 3, 1 / 3]);
        break;
      case 4: // Belarus 1991-95: white, red, white (1:2:1)
        H(['#ffffff', '#c8313e', '#ffffff'], [0.25, 0.5, 0.25]);
        break;
      case 5: // Ukraine: blue over yellow
        H(['#0057b7', '#ffd700'], [0.5, 0.5]);
        break;
      case 6: { // Moldova: blue-yellow-red vertical, arms (eagle with cross, shield with aurochs head) on the yellow
        V(['#0046ae', '#ffd200', '#cc092f']);
        const cx = R / 2;
        const gold = '#b8791e';
        c.save(); c.translate(cx, 0.5); c.scale(1.45, 1.45); c.translate(-cx, -0.5);
        // wings, spread and raised
        for (const s of [-1, 1]) {
          poly([[cx + s * 0.04, 0.36], [cx + s * 0.1, 0.27], [cx + s * 0.15, 0.3], [cx + s * 0.17, 0.4], [cx + s * 0.165, 0.5], [cx + s * 0.15, 0.56], [cx + s * 0.12, 0.54], [cx + s * 0.1, 0.62], [cx + s * 0.07, 0.6], [cx + s * 0.04, 0.66], [cx + s * 0.02, 0.6]], gold);
        }
        poly([[cx - 0.045, 0.4], [cx + 0.045, 0.4], [cx + 0.05, 0.6], [cx + 0.03, 0.74], [cx, 0.71], [cx - 0.03, 0.74], [cx - 0.05, 0.6]], gold);
        disc(cx - 0.008, 0.33, 0.032, gold); // head looking left
        poly([[cx - 0.03, 0.32], [cx - 0.062, 0.345], [cx - 0.03, 0.355]], gold); // beak
        rect(cx - 0.072, 0.29, 0.005, 0.07, gold); rect(cx - 0.088, 0.31, 0.037, 0.005, gold); // cross in the beak
        // shield on the breast: red over blue, gold aurochs head
        c.fillStyle = '#cc092f';
        c.beginPath(); c.moveTo(cx - 0.05, 0.43); c.lineTo(cx + 0.05, 0.43); c.lineTo(cx + 0.05, 0.54); c.quadraticCurveTo(cx + 0.05, 0.62, cx, 0.65); c.quadraticCurveTo(cx - 0.05, 0.62, cx - 0.05, 0.54); c.closePath(); c.fill();
        c.save(); c.clip(); rect(cx - 0.05, 0.54, 0.1, 0.12, '#0046ae'); c.restore();
        disc(cx, 0.5, 0.017, '#ffd200');
        poly([[cx - 0.032, 0.44], [cx - 0.018, 0.47], [cx + 0.018, 0.47], [cx + 0.032, 0.44], [cx + 0.026, 0.49], [cx + 0.01, 0.54], [cx - 0.01, 0.54], [cx - 0.026, 0.49]], '#ffd200');
        star(cx, 0.455, 0.009, '#cc092f', 5);
        c.restore();
        break;
      }
      case 7: { // Georgia 1990-2004: maroon field, black-over-white canton at the hoist
        rect(0, 0, R, 1, '#7b1c28');
        rect(0, 0, R * 0.25, 0.17, '#000000');
        rect(0, 0.17, R * 0.25, 0.17, '#ffffff');
        break;
      }
      case 8: // Armenia: red, blue, orange equal bands
        H(['#d90012', '#0033a0', '#f2a800'], [1 / 3, 1 / 3, 1 / 3]);
        break;
      case 9: { // Azerbaijan: blue, red, green; white crescent and eight-pointed star on the red
        H(['#0092bc', '#e8112d', '#00af66'], [1 / 3, 1 / 3, 1 / 3]);
        crescent(R / 2 - 0.035, 0.5, 0.1, 0.082, 0.026, '#e8112d', '#ffffff');
        star(R / 2 + 0.085, 0.5, 0.062, '#ffffff', 8, -Math.PI / 2, 0.55);
        break;
      }
      case 10: { // Kazakhstan 1992: sky blue, golden sun with 32 rays over a soaring steppe eagle, gold ornament at the hoist
        const gold = '#fec50c';
        rect(0, 0, R, 1, '#00afca');
        sun(R * 0.52, 0.34, 0.13, 0.19, 32, gold);
        soar(R * 0.52, 0.72, 0.6, gold, -1);
        rect(0.01, 0.035, 0.115, 0.93, '#00afca');
        c.strokeStyle = gold; c.lineWidth = 0.014; c.lineCap = 'round';
        for (let k = 0; k < 7; k++) { // koshkar-muiz ram's-horn motifs stacked in the hoist band
          const yy = 0.1 + k * 0.13;
          c.beginPath(); c.arc(0.04, yy, 0.026, Math.PI * 0.3, Math.PI * 1.7); c.stroke();
          c.beginPath(); c.arc(0.095, yy, 0.026, Math.PI * 1.3, Math.PI * 2.7); c.stroke();
          c.beginPath(); c.moveTo(0.0675, yy - 0.05); c.lineTo(0.0675, yy + 0.05); c.stroke();
        }
        break;
      }
      case 11: { // Uzbekistan 1991: blue, white, green with thin red fillets; crescent and twelve stars in the blue
        H(['#0099b5', '#ce1126', '#ffffff', '#ce1126', '#1eb53a'], [0.31, 0.02, 0.34, 0.02, 0.31]);
        crescent(0.2, 0.155, 0.1, 0.082, 0.028, '#0099b5', '#ffffff');
        let n = 0;
        for (let row = 0; row < 3; row++) for (let k = 0; k < 3 + row; k++) { n++; star(0.37 + k * 0.058 + (2 - row) * 0.03, 0.065 + row * 0.07, 0.024, '#ffffff'); }
        break;
      }
      case 12: { // Turkmenistan 1992: green with a carpet-gul band near the hoist, crescent and five stars
        rect(0, 0, R, 1, '#00843d');
        const bx = R * 0.115;
        const bw = R * 0.155;
        rect(bx, 0, bw, 1, '#a4123f');
        for (let k = 0; k < 5; k++) { // five guls (octagonal carpet medallions)
          const cy = 0.1 + k * 0.2;
          const oct = (rr: number, col: string) => poly(Array.from({ length: 8 }, (_, m) => [bx + bw / 2 + Math.cos(Math.PI / 8 + (m * Math.PI) / 4) * rr, cy + Math.sin(Math.PI / 8 + (m * Math.PI) / 4) * rr]), col);
          oct(bw * 0.43, '#1a1a1a');
          oct(bw * 0.37, '#e8e0d0');
          oct(bw * 0.27, '#a4123f');
          star(bx + bw / 2, cy, bw * 0.2, '#f2a800', 4, -Math.PI / 2, 0.45);
        }
        const mx = R * 0.42;
        crescent(mx, 0.2, 0.115, 0.095, 0.03, '#00843d', '#ffffff', 0);
        for (let k = 0; k < 5; k++) star(mx + 0.09 - Math.abs(k - 2) * 0.012, 0.2 + (k - 2) * 0.04, 0.02, '#ffffff'); // the five stars in the crescent's mouth
        break;
      }
      case 13: { // Kyrgyzstan 1992: red, golden sun with 40 rays, tunduk (crossed roof poles) in the middle
        rect(0, 0, R, 1, '#e8112d');
        const cx = R / 2;
        sun(cx, 0.5, 0.25, 0.34, 40, '#ffef00');
        disc(cx, 0.5, 0.19, '#e8112d');
        c.strokeStyle = '#ffef00'; c.lineWidth = 0.014;
        for (const rot of [0, Math.PI / 2]) for (const o of [-0.075, 0, 0.075]) {
          c.save(); c.translate(cx, 0.5); c.rotate(rot);
          c.beginPath(); c.moveTo(o, -0.18); c.quadraticCurveTo(o * 0.2, 0, o, 0.18); c.stroke();
          c.restore();
        }
        c.beginPath(); c.arc(cx, 0.5, 0.19, 0, TAU); c.lineWidth = 0.02; c.stroke();
        break;
      }
      case 14: { // Tajikistan: red 2, white 3, green 2; golden crown under seven stars on the white
        H(['#cc0000', '#ffffff', '#006600'], [2 / 7, 3 / 7, 2 / 7]);
        const cx = R / 2;
        const cy = 0.58;
        const gold = '#f8c300';
        c.save(); c.translate(cx, cy); c.scale(1.4, 1.4); c.translate(-cx, -cy);
        c.fillStyle = gold;
        c.beginPath();
        c.moveTo(cx - 0.1, cy + 0.06); c.lineTo(cx - 0.1, cy - 0.01);
        c.bezierCurveTo(cx - 0.1, cy - 0.12, cx - 0.04, cy - 0.15, cx, cy - 0.15);
        c.bezierCurveTo(cx + 0.04, cy - 0.15, cx + 0.1, cy - 0.12, cx + 0.1, cy - 0.01);
        c.lineTo(cx + 0.1, cy + 0.06); c.closePath(); c.fill();
        rect(cx - 0.115, cy + 0.045, 0.23, 0.03, gold);
        c.strokeStyle = '#ffffff'; c.lineWidth = 0.008; // the crown's band and seams
        c.beginPath(); c.moveTo(cx - 0.1, cy + 0.025); c.lineTo(cx + 0.1, cy + 0.025); c.stroke();
        for (const o of [-0.035, 0.035]) { c.beginPath(); c.moveTo(cx + o, cy - 0.13); c.lineTo(cx + o, cy + 0.025); c.stroke(); }
        for (let k = 0; k < 7; k++) { const an = Math.PI * (1.12 + (k * 0.76) / 6); star(cx + Math.cos(an) * 0.2, cy - 0.01 + Math.sin(an) * 0.2 - 0.04, 0.032, gold); }
        c.restore();
        break;
      }
    }
    c.restore();
  };
  const strike = new THREE.Group();
  const set = (fade: number) => {
    const c = actx;
    c.fillStyle = '#1c2a5a';
    c.fillRect(0, 0, AW, AH);
    for (let i = 0; i < 15; i++) drawFlag(c, i);
    c.fillStyle = `rgba(36,34,30,${0.82 * fade})`;
    c.fillRect(0, 0, AW, AH);
    atex.needsUpdate = true;
    strike.visible = fade > 0.3;
    const k = Math.min(1, Math.max(0, (fade - 0.3) * 2));
    strike.scale.set(k, k, 1);
  };

  /** per-flag light: k[i] 0 (dark, cloth dimmed to a navy silhouette) .. 1 (lit full colour). Redraws the atlas; `glow` raises the cloth's emissive. */
  const lit = (k: number[], glow = 0.16) => {
    const c = actx;
    c.fillStyle = '#1c2a5a';
    c.fillRect(0, 0, AW, AH);
    for (let i = 0; i < 15; i++) {
      drawFlag(c, i);
      const r = flagRect(i);
      const dark = 1 - (k[i] ?? 0);
      if (dark > 0.001) {
        c.fillStyle = `rgba(18,24,58,${0.86 * dark})`;
        c.fillRect(r.x, r.y, r.w, r.h);
      }
    }
    atex.needsUpdate = true;
    strike.visible = false;
    flagMat.emissiveIntensity = glow;
  };

  const wood = '#6a3a1c';
  const P2 = new Parts();
  const mm = (v: number) => v * 1000;
  P2.add(RB(mm(BW + 0.12), mm(0.06), mm(0.07), 10), wood, 'satin', { p: [0, mm(BH / 2 + 0.03), 0] });
  P2.add(RB(mm(BW + 0.12), mm(0.06), mm(0.07), 10), wood, 'satin', { p: [0, -mm(BH / 2 + 0.03), 0] });
  for (const sx of [-1, 1]) P2.add(RB(mm(0.06), mm(BH + 0.06), mm(0.07), 10), wood, 'satin', { p: [sx * mm(BW / 2 + 0.03), 0, 0] });
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) P2.add(SPH(11, 14, 10), '#ffc84a', 'brass', { p: [sx * mm(BW / 2 + 0.03), sy * mm(BH / 2 + 0.03), 34] });
  P2.add(RB(mm(BW), mm(BH), 20, 4), '#1c2a5a', 'cloth', { p: [0, 0, -12] });
  // sixteen niches: dark inset, brass nameplate, a vertical brass pole with a ball finial
  const flagMat = new THREE.MeshStandardMaterial({ map: atex, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color('#ffffff'), emissiveMap: atex, emissiveIntensity: 0.16 });
  const R = rng(3);
  for (let i = 0; i < 16; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx = mm((col - (COLS - 1) / 2) * 0.355);
    const cy = mm(((ROWS - 1) / 2 - row) * 0.22);
    P2.add(RB(mm(cw), mm(ch), 6, 3), '#0f1840', 'matte', { p: [cx, cy + 6, 4] });
    P2.add(RB(mm(0.11), mm(0.016), 3, 3), '#ffc84a', 'brass', { p: [cx, cy - mm(ch / 2) + 6, 8] });
    P2.add(BOX(mm(0.07), 1.4, 1), '#8a5a12', 'matte', { p: [cx, cy - mm(ch / 2) + 6, 9.6] });
    if (i < 15) {
      const px = cx - mm(0.14);
      P2.rod([px, cy - mm(ch / 2) + 14, 14], [px, cy + mm(ch / 2) - 4, 14], 3, '#ffd24a', 'brass', 8);
      P2.add(SPH(5.2, 12, 8), '#ffd24a', 'brass', { p: [px, cy + mm(ch / 2) - 1, 14] });
      // the cloth: a grid with a travelling wave, calm at the pole
      const fh = mm(0.145);
      const fw = fh * FLAG_R[i];
      const g = new THREE.PlaneGeometry(fw, fh, 24, 10);
      const pos = g.attributes.position as THREE.BufferAttribute;
      const ph = R() * 6;
      const amp = 9 + R() * 4;
      for (let k = 0; k < pos.count; k++) {
        const u = Math.max(0, pos.getX(k) / fw + 0.5); // 0 at the pole
        const v = pos.getY(k) / fh + 0.5;
        const wv = (0.5 + 0.5 * Math.sin(u * PI * 3.4 + ph)) * amp * Math.pow(u, 0.9);
        pos.setXYZ(k, pos.getX(k) + fw / 2 - u * u * 6, pos.getY(k) - (1 - v) * 0 - u * u * 8 * (1 - v * 0.3) - v * 0, 8 + wv + Math.sin(v * 5 + ph) * 1.6 * u);
      }
      g.computeVertexNormals();
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const fr = flagRect(i);
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (fr.x + uv.getX(k) * fr.w) / AW, 1 - (fr.y + (1 - uv.getY(k)) * fr.h) / AH);
      const baked = P2.add(g, '#ffffff', flagMat, { p: [px + 3, cy + mm(ch / 2) - mm(0.075) - 6, 6] });
      // fold shading baked into the vertex colours (Parts rewrites them): light from the upper left, slopes facing it brighten, troughs darken
      const bn = baked.attributes.normal as THREE.BufferAttribute;
      const bc = baked.attributes.color as THREE.BufferAttribute;
      for (let k = 0; k < bc.count; k++) { const lum = THREE.MathUtils.clamp(0.92 + bn.getX(k) * 1.2 + bn.getY(k) * 0.2, 0.5, 1.1); bc.setXYZ(k, lum, lum, lum); }
    }
  }
  const g = P2.build();
  // the strike: two red bars across the board, grown by set(fade)
  const sp = new Parts();
  const L = Math.hypot(mm(BW), mm(BH)) * 0.98;
  for (const s of [1, -1]) sp.add(RB(L, 30, 12, 6), '#e2281e', 'satin', { r: [0, 0, s * Math.atan2(mm(BH), mm(BW))] });
  strike.add(sp.build());
  strike.position.z = 0.05;
  g.add(strike);
  set(0);
  return { group: g, set, lit };
}

// ================================================================= small table things
/** A hexagonal yellow pencil with a sharpened tip, ferrule and eraser; lies along +x, 0.18 m long, resting on y = 0. */
export function buildPencil(color = '#ffc72a'): THREE.Group {
  const P = new Parts();
  const r = 3.6;
  const L = 150;
  const hexRot = PI / 6;
  P.add(CYL(r, r, L, 6), color, 'gloss', { p: [-4, r * 0.87, 0], r: [0, hexRot, PI / 2] });
  P.add(new THREE.ConeGeometry(r * 0.99, 18, 6), '#e8c48a', 'matte', { p: [L / 2 - 4 + 9, r * 0.87, 0], r: [0, hexRot, -PI / 2] });
  P.add(new THREE.ConeGeometry(1.5, 5, 10), '#2a2a30', 'matte', { p: [L / 2 - 4 + 20.2, r * 0.87, 0], r: [0, 0, -PI / 2] });
  P.add(CYL(r * 0.92, r * 0.92, 9, 16), '#c8d2e0', 'metal', { p: [-L / 2 - 4 - 3, r * 0.87, 0], r: [0, 0, PI / 2] });
  P.add(CYL(r * 0.78, r * 0.78, 7, 14), '#ee5a6a', 'rubber', { p: [-L / 2 - 4 - 10, r * 0.87, 0], r: [0, 0, PI / 2] });
  for (const dx of [-2, 0]) P.add(BOX(2, 0.4, 0.4), '#2a2a30', 'matte', { p: [-L / 2 + 14 + dx * 3, r * 0.87 + r * 0.87 + 0.01, 0] }); // stripe marks
  return P.build();
}

/** A rubber hand stamp: turned wooden handle on a red-brown base; origin on the table, 0.06 m tall. */
export function buildStamp(): THREE.Group {
  const P = new Parts();
  P.add(lathe([[0, 0], [16, 0], [17, 3], [14, 7], [5, 9], [4.4, 30], [7, 36], [10, 44], [9, 52], [5, 56], [0, 57]], 28), '#c8702c', 'satin', { p: [0, 3, 0] });
  P.add(RB(40, 6, 28, 2.5), '#7a2a18', 'satin', { p: [0, 3, 0] });
  P.add(BOX(36, 0.8, 24), '#c8101c', 'rubber', { p: [0, 0.4, 0] });
  P.add(new THREE.TorusGeometry(9.6, 0.9, 6, 20), '#ffc84a', 'brass', { p: [0, 37, 0], r: [PI / 2, 0, 0] });
  return P.build();
}

/** A heavy glass ashtray with three stubs; origin on the table, 0.05 m across. */
export function buildAshtray(): THREE.Group {
  const P = new Parts();
  P.add(lathe([[0, 0], [30, 0], [36, 3], [38, 12], [34, 12.5], [30, 6], [0, 5]], 40), '#7ad8ff', 'gloss');
  for (let i = 0; i < 3; i++) {
    const a = i * 2.2 + 0.4;
    P.add(CYL(2, 2, 14, 8), '#fff8ec', 'matte', { p: [Math.cos(a) * 14, 8.2, Math.sin(a) * 12], r: [PI / 2 - 0.1, a, 0.2] });
    P.add(CYL(2.02, 2.02, 4, 8), '#e8a02a', 'matte', { p: [Math.cos(a) * 14 + Math.cos(a) * 7, 8.5, Math.sin(a) * 12 + 5], r: [PI / 2, a, 0.2] });
  }
  P.add(SPH(5, 10, 8), '#8a8a92', 'matte', { p: [-10, 5.2, 8], s: [1.4, 0.4, 1] });
  return P.build();
}

/** A tidy stack of sheets with typed lines, a paper clip and a rubber-stamp mark; 0.21 x 0.297 m, origin on the table. */
export function buildPapers(seed = 1, n = 5): THREE.Group {
  const R = rng(seed);
  const tex = propCanvas(256, 360, (c, w, h) => {
    c.fillStyle = '#fbf6e6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#2a2630';
    for (let y = 40; y < h - 24; y += 12) {
      const len = w * (0.5 + R() * 0.4);
      for (let x = 22; x < len; x += 5 + R() * 9) c.fillRect(x, y, 3 + R() * 5, 3);
    }
    c.fillRect(22, 18, 110, 8);
    c.strokeStyle = 'rgba(200,20,30,0.8)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(190, 290, 28, 0, 7);
    c.stroke();
    c.fillStyle = 'rgba(200,20,30,0.8)';
    c.font = '800 14px Arial';
    c.textAlign = 'center';
    c.fillText('СЕКРЕТНО', 190, 294);
  });
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, vertexColors: true });
  const P = new Parts();
  for (let i = 0; i < n; i++) {
    const g = new THREE.BoxGeometry(210, 0.5, 297);
    P.add(g, i === n - 1 ? '#ffffff' : '#f1ead6', i === n - 1 ? mat : 'matte', { p: [(R() - 0.5) * 6, 0.25 + i * 0.55, (R() - 0.5) * 6], r: [0, (R() - 0.5) * 0.08, 0] });
  }
  P.add(tube([[-60, n * 0.55 + 0.8, -90], [-60, n * 0.55 + 0.8, -70], [-52, n * 0.55 + 0.8, -70], [-52, n * 0.55 + 0.8, -96], [-68, n * 0.55 + 0.8, -96]], 0.6, 20, 5), '#c8d2e0', 'metal');
  return P.build();
}

/** A wooden crate: slatted sides, corner posts, a rope handle; 0.7 x 0.5 x 0.5 m, origin on the floor. */
export function buildCrate(w = 700, h = 500, d = 500, plank = '#d0802a'): THREE.Group {
  const P = new Parts();
  P.ao = { y0: 0, y1: h, min: 0.78 };
  const nP = Math.round(h / 90);
  const ph = h / nP;
  for (let i = 0; i < nP; i++) {
    const tone = i % 2 ? plank : '#e09a3c';
    P.add(RB(w - 20, ph - 4, d - 20, 3), tone, 'satin', { p: [0, ph / 2 + i * ph, 0] });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add(RB(30, h, 30, 4), '#8a4a1a', 'satin', { p: [sx * (w / 2 - 15), h / 2, sz * (d / 2 - 15)] });
  for (const y of [h * 0.12, h * 0.88]) {
    P.add(RB(w + 4, 24, d + 4, 3), '#7a8aa8', 'metal', { p: [0, y, 0] });
  }
  P.add(RB(w - 24, 26, d - 24, 4), '#a85a1a', 'satin', { p: [0, h + 6, 0] });
  for (const sz of [-1, 1]) P.add(tube([[-60, h * 0.7, sz * (d / 2 + 6)], [-40, h * 0.62, sz * (d / 2 + 14)], [40, h * 0.62, sz * (d / 2 + 14)], [60, h * 0.7, sz * (d / 2 + 6)]], 7, 20, 6), '#d8c08a', 'cloth');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [h * 0.12, h * 0.88]) P.add(SPH(6, 8, 6), '#e8eef7', 'metal', { p: [sx * (w / 2 - 15), y, sz * (d / 2 + 4)] });
  return P.build();
}

/** A rolled map in a tube with a red ribbon, lying along +y (stand it up or tilt it); 0.9 m high at scale 1. */
export function buildMapRoll(len = 900, r = 50): THREE.Group {
  const P = new Parts();
  P.add(CYL(r, r, len, 28), '#fff0c0', 'cloth', { p: [0, len / 2, 0] });
  for (const e of [0, len]) {
    const spiral: [number, number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const a = i * 0.5;
      const rr = 6 + (i / 40) * (r - 8);
      spiral.push([Math.cos(a) * rr, e + (e ? 0.3 : -0.3), Math.sin(a) * rr]);
    }
    P.add(tube(spiral, 1.4, 80, 4), '#b8a470', 'matte');
  }
  P.add(CYL(r + 1.5, r + 1.5, 16, 28), '#e8363a', 'cloth', { p: [0, len * 0.3, 0] });
  P.add(CYL(r + 1.5, r + 1.5, 16, 28), '#e8363a', 'cloth', { p: [0, len * 0.7, 0] });
  P.add(tube([[r, len * 0.7, 0], [r + 20, len * 0.7 - 30, 8], [r + 8, len * 0.7 - 60, 0]], 2.2, 16, 5), '#e8363a', 'cloth');
  return P.build();
}
