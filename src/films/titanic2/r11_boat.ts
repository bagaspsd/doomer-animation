// R11 payoff lifeboat: a clean closed clinker-style boat (pointed stem and stern post, sheer rising at both ends, white gunwale rail, thwarts, rope fenders),
// built in natural proportions (length : beam about 2.8) around a local frame with the water line at y = 0, bow +z, starboard +x.
// Also the chalkboard "1500" plaque on a wooden pole that stands in the boat (a physical object: framed board, brass screws, pole stepped on the floor boards).
import * as THREE from 'three';

export const BOAT_L = 7.4;
export const BOAT_B = 2.7;
const N_ST = 48, N_SEC = 16;
const DRAFT = 0.5; // how deep the keel sits below the water line at midships
const FREEBOARD = 0.58; // gunwale height above the water at midships
const SHEER = 0.42; // extra rise of the gunwale at the stem / stern

const e = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.62);
const halfW = (t: number) => (BOAT_B / 2) * e(t);
const keelY = (t: number) => -DRAFT * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.5));
const gunY = (t: number) => FREEBOARD + SHEER * Math.pow(Math.abs(2 * t - 1), 2.4);
/** half-section point: s 0 (keel) .. 1 (gunwale) at station t */
function sec(t: number, s: number): [number, number] {
  const a = s * Math.PI * 0.5;
  const k = keelY(t), g = gunY(t);
  return [halfW(t) * Math.pow(Math.sin(a), 0.9), k + (g - k) * (1 - Math.cos(a)) * 0.92 + (g - k) * 0.08 * s];
}
export const gunwaleX = (t: number) => sec(t, 1)[0];
/** half beam at the water line (y = 0) at station t */
export function waterHalfW(t: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (sec(t, m)[1] < 0) lo = m; else hi = m; }
  return sec(t, (lo + hi) / 2)[0];
}

function hullGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const per = N_SEC * 2 + 1;
  for (let i = 0; i <= N_ST; i++) {
    const t = i / N_ST, z = -BOAT_L / 2 + BOAT_L * t;
    for (let j = N_SEC; j >= 0; j--) { const p = sec(t, j / N_SEC); pos.push(-p[0], p[1], z); }
    for (let j = 1; j <= N_SEC; j++) { const p = sec(t, j / N_SEC); pos.push(p[0], p[1], z); }
  }
  for (let i = 0; i < N_ST; i++) for (let j = 0; j < per - 1; j++) { const a = i * per + j, b = a + 1, c = a + per, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const stdMat = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

export interface LifeboatBuild {
  group: THREE.Group;
  /** deck (floor board) height above the water line, where people stand */
  floorY: number;
  /** half beam at the gunwale at local z (for seating) */
  halfBeamAt: (z: number) => number;
}

export function buildLifeboat(): LifeboatBuild {
  const g = new THREE.Group();
  const geo = hullGeometry();
  const outer = new THREE.Mesh(geo, stdMat('#d8472b', { side: THREE.FrontSide }));
  const inner = new THREE.Mesh(geo, stdMat('#e8c9a0', { side: THREE.BackSide }));
  outer.castShadow = inner.castShadow = false;
  g.add(outer, inner);
  // clinker strake: a cream band following the sheer, 0.2 m below the gunwale
  const railPts = (sd: number, dz: number, lift: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) { const t = i / 64; const p = sec(t, 1); pts.push(new THREE.Vector3(sd * (p[0] + dz), p[1] + lift, -BOAT_L / 2 + BOAT_L * t)); }
    return pts;
  };
  // gunwale rail: one closed loop (starboard bow -> stern, port stern -> bow), smooth round section
  const loop = [...railPts(1, 0.0, 0.015), ...railPts(-1, 0.0, 0.015).reverse()];
  const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, 'catmullrom', 0.5), 220, 0.05, 12, true), stdMat('#f4efe2', { roughness: 0.5 }));
  g.add(rail);
  // sheer strake (cream stripe) 0.22 below the rail on both sides
  for (const sd of [-1, 1]) {
    const pts = railPts(sd, 0.012, -0.24);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5), 96, 0.03, 8, false), stdMat('#f4efe2', { roughness: 0.55 })));
  }
  // stem and stern posts
  for (const sg of [-1, 1]) {
    const p = sec(sg > 0 ? 1 : 0, 1), k = sec(sg > 0 ? 1 : 0, 0);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, p[1] - k[1] + 0.12, 12), stdMat('#f4efe2', { roughness: 0.5 }));
    post.position.set(0, (p[1] + k[1]) / 2 + 0.03, sg * (BOAT_L / 2 - 0.02));
    post.rotation.x = sg * 0.16;
    g.add(post);
  }
  // floor boards: a flat deck just above the water line, clipped to the hull (so the sea never shows inside the boat)
  const FLOOR = 0.1;
  {
    const sh = new THREE.Shape();
    const pts: [number, number][] = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40; const z = -BOAT_L / 2 + BOAT_L * t; const xs = Math.max(0, waterHalfW(t) * 1.0 - 0.0); pts.push([xs, z]); }
    // inner width at floor height: the hull section at y = FLOOR
    const wAt = (t: number) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (sec(t, m)[1] < FLOOR) lo = m; else hi = m; } return sec(t, (lo + hi) / 2)[0]; };
    pts.length = 0;
    for (let i = 1; i < 40; i++) { const t = i / 40; pts.push([wAt(t) - 0.005, -BOAT_L / 2 + BOAT_L * t]); }
    sh.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts) sh.lineTo(p[0], p[1]);
    for (let i = pts.length - 1; i >= 0; i--) sh.lineTo(-pts[i][0], pts[i][1]);
    sh.closePath();
    const fg = new THREE.ShapeGeometry(sh);
    const fl = new THREE.Mesh(fg, stdMat('#b98a56', { side: THREE.DoubleSide }));
    fl.rotation.x = -Math.PI / 2; fl.position.y = FLOOR;
    // ShapeGeometry lies in XY with the shape's y mapped to z after the rotation (rotate -90 about X: y -> -z), so flip z
    fl.scale.set(1, -1, 1);
    g.add(fl);
  }
  // thwarts (seats): a plank across the boat at each of four stations, resting on the hull
  for (const z of [-2.6, -0.9, 0.9, 2.6]) {
    const t = (z + BOAT_L / 2) / BOAT_L;
    const wy = 0.34;
    let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (sec(t, m)[1] < wy) lo = m; else hi = m; }
    const w = sec(t, (lo + hi) / 2)[0];
    const th = new THREE.Mesh(new THREE.BoxGeometry(2 * w - 0.02, 0.05, 0.3), stdMat('#c99a58'));
    th.position.set(0, wy, z); g.add(th);
  }
  // rope fenders hung outside the gunwale
  for (const z of [-2.2, -0.7, 0.8, 2.3]) {
    const t = (z + BOAT_L / 2) / BOAT_L;
    for (const sd of [-1, 1]) {
      const p = sec(t, 1);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), stdMat('#c9a06a', { roughness: 0.95 }));
      f.scale.set(0.8, 1, 1);
      f.position.set(sd * (p[0] + 0.09), p[1] - 0.22, z);
      g.add(f);
    }
  }
  const halfBeamAt = (z: number) => gunwaleX(Math.min(1, Math.max(0, (z + BOAT_L / 2) / BOAT_L)));
  return { group: g, floorY: FLOOR, halfBeamAt };
}

function chalkTex() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 640;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#2b4a3b'; c.fillRect(0, 0, 1024, 640);
  // chalk dust smears (hand-wiped board)
  for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(255,255,255,${0.025 + 0.02 * (i % 3)})`; c.beginPath(); c.ellipse((i * 211) % 1024, (i * 137) % 640, 160, 26, ((i * 0.37) % 1) - 0.5, 0, 6.283); c.fill(); }
  c.fillStyle = '#f2eedc'; c.font = "900 380px 'Comic Sans MS', 'Chalkboard SE', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText('1500', 512, 450);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** the chalkboard on a pole: the group origin is the foot of the pole (on the floor boards); the board faces +x ... rotate the group to face the lens */
export function buildPlaque(height = 3.6, bw = 2.1, bh = 1.3): THREE.Group {
  const g = new THREE.Group();
  const wood = stdMat('#8a5a30', { roughness: 0.8 });
  const dark = stdMat('#6e4526', { roughness: 0.8 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, height, 14), dark);
  pole.position.y = height / 2; g.add(pole);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.36), wood); foot.position.y = 0.05; g.add(foot); // a step block on the boards
  // the board hangs on the pole: its centre a little below the pole's top
  const cy = height - bh / 2 + 0.12;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: chalkTex(), roughness: 0.95 }));
  face.position.set(0, cy, 0.06); g.add(face);
  const fw = 0.08;
  const bars: [number, number, number, number][] = [[0, bh / 2 - fw / 2, bw, fw], [0, -bh / 2 + fw / 2, bw, fw], [-bw / 2 + fw / 2, 0, fw, bh], [bw / 2 - fw / 2, 0, fw, bh]];
  for (const [x, y, w, h] of bars) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), wood); b.position.set(x, cy + y, 0.03); g.add(b); }
  const back = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.1, bh - 0.1, 0.03), dark); back.position.set(0, cy, -0.03); g.add(back);
  // the pole is lashed to the board with two cross battens
  for (const y of [-bh * 0.3, bh * 0.3]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.05), dark); b.position.set(0, cy + y, -0.075); g.add(b); }
  const brass = stdMat('#e0a92f', { roughness: 0.35, metalness: 0.45 });
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), brass); s.position.set(sx * (bw / 2 - fw / 2), cy + sy * (bh / 2 - fw / 2), 0.085); g.add(s); }
  return g;
}
