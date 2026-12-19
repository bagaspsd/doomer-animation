// QUIET RURAL MANHATTAN in 2026 (the funny twist): a sleepy nutmeg farm. Grounded, cel-shaded, all procedural 3D.
//
//   import { Manhattan, FARM, FARM_CAMS } from './manhattan';
//   bindKit(materials); installToonLighting();                    // before building
//   const farm = new Manhattan();                                 // build once
//   scene.add(farm.group); core.collect(scene);                   // collect LAST
//   per frame: farm.update(t, camera);  farm.light(rig.hemi, rig.key, rig.fog, focus, shadowHalfSize);
//              core.view(scene, 1, { clear: farm.clear(), ... }); core.finish({ ...DEFAULT_GRADE, ...farm.grade() });
//   cameras:   farm.cam('whipArrival' | 'pushNpc' | 'npcHold' | 'cowsTrack' | 'overview', u) -> CamState   (u = seconds since the shot started)
//   the bored Gray NPC billboard stands at farm.anchors.npc (feet position), facing +z (towards the camera), next to the NO SIGNAL sign at farm.anchors.sign.
//
// WORLD (metres, +y up, camera side is +z): a dirt road winds from the camera (z = +40) away to the hills (z = -60); the NO SIGNAL post sign stands on its
// right shoulder near the origin; the cow pasture is to the left (x < -3), the nutmeg orchard and the red barn to the right (x > 6); hills ring the horizon.
import * as THREE from 'three';
import { ATMOS, AtmosphereSpec, ExteriorKit, scatter, Terrain } from '../../engine/kit/exteriors';
import { CamState } from '../../engine/kit/camera';
import { REF_CAMERA, profileFromSpeedTable } from '../../engine/kit/camera_ref';
import { Parts } from '../../engine/kit/props';
import { canvasTexture } from '../../engine/paint';
import { lerp, rng } from '../../engine/util';
import { Prop } from './island_props';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2, TAU = Math.PI * 2;
const sm = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const FONT = (px: number) => `900 ${px}px "CapSans","Inter",sans-serif`;
const std = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o });
const shadowed = <T extends THREE.Object3D>(o: T, cast = true) => { o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = cast; me.receiveShadow = true; } }); return o; };

export const FARM_SKY: AtmosphereSpec = {
  ...ATMOS.golden,
  zenith: '#3b86e4', mid: '#86bff0', horizon: '#ffe6b4', below: '#7ab0d6', horizonWidth: 0.34,
  sun: { az: 42, el: 27, col: '#fff0c0', size: 0.045, glow: 1.0, rays: 0.5 },
  cloud: { cover: 0.36, scale: 2.0, lit: '#fff6e2', mid: '#ffe2c4', shade: '#a9b8e0', high: 0.5, speed: 0.03 },
  haze: { col: '#ffe9c4', density: 0.0017 },
  light: { key: '#ffd89a', keyI: 3.1, hemiSky: '#cfe3ff', hemiGround: '#d8c07c', hemiI: 1.25 },
  grade: { exposure: 0.98, sat: 1.18, contrast: 1.06, lift: 0.05, warm: 0.012 },
};

/** the dirt road's centre line x at depth z */
export const roadX = (z: number) => 1.0 + 2.3 * Math.sin(z * 0.07 + 0.4) + 0.03 * z;
const SIGN_X = roadX(0) + 3.3;
export const FARM = {
  sign: V(SIGN_X, 0, 0.5),
  npc: V(SIGN_X - 1.5, 0, 1.1),
  barn: V(17, 0, -16),
  pasture: { x0: -22, x1: -4, z0: -14, z1: 0 },
};

// ---------------------------------------------------------------------------------------------------------- cameras
export interface FarmCam { name: string; dur: number; note: string; rig: (u: number, F: Manhattan) => CamState }
const cs = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, focus: number, aperture = 0.1, roll = 0): CamState => ({ pos, tgt, fov, roll, focus, aperture });
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
const lerpCS = (a: CamState, b: CamState, k: number): CamState => ({ pos: lerpV(a.pos, b.pos, k), tgt: lerpV(a.tgt, b.tgt, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll, b.roll, k), focus: lerp(a.focus, b.focus, k), aperture: lerp(a.aperture, b.aperture, k) });
const cl = (x: number) => Math.max(0, Math.min(1, x));
const decay = profileFromSpeedTable(REF_CAMERA.speedCurve.decay);
const drift = profileFromSpeedTable(REF_CAMERA.speedCurve.drift);
const bell = profileFromSpeedTable(REF_CAMERA.speedCurve.bell);

export const FARM_CAMS: Record<string, FarmCam> = {
  /** whip-pan arrival: the camera sits at the road, the aim whips in from the left over 0.9 s (decay profile, 2.7 deg roll), then settles into a slow push on the sign + NPC */
  whipArrival: {
    name: 'whip-pan arrival', dur: 3.5, note: 'aim starts 62 deg to the left of the sign (already moving at 0.9 x peak speed, as after a whip), decelerates over ~1 s, then a slow push-in; 2.7 deg roll that eases out',
    rig: (u, F) => {
      const s = F.anchors.sign, base = V(s.x + 2.6, 1.55, s.z + 12.5);
      const k = decay(cl(u / 1.15)); // 0 -> 1 across the whip, speed starts at its peak
      const ang0 = -1.08; // radians of yaw still to go at u = 0
      const yaw = ang0 * (1 - k);
      const aim = V(s.x - 0.9, 1.55, s.z);
      const dir = aim.clone().sub(base); const r = Math.hypot(dir.x, dir.z); const a = Math.atan2(dir.x, -dir.z) + yaw;
      const tgt = V(base.x + Math.sin(a) * r, lerp(2.9, 1.55, k), base.z - Math.cos(a) * r);
      const push = drift(cl((u - 0.6) / 2.9));
      const c = cs(lerpV(base, V(s.x + 2.2, 1.5, s.z + 10.2), push), tgt, lerp(58, 46, cl(u / 3.5)), 12, 0.12, 0.047 * (1 - k));
      return c;
    },
  },
  /** slow push-in on the bored NPC and the NO SIGNAL sign */
  pushNpc: {
    name: 'push-in NPC + NO SIGNAL', dur: 4.5, note: 'camera 8 m in front of the sign at chest height, pushing to 5 m while the fov tightens 44 -> 34; the NPC (left) and the sign (right) share the frame',
    rig: (u, F) => {
      const s = F.anchors.sign, n = F.anchors.npc; const k = drift(cl(u / 4.5));
      const mid = V((s.x + n.x) / 2 + 0.2, 1.5, s.z);
      return lerpCS(cs(V(mid.x + 1.4, 1.45, s.z + 8.4), mid, 44, 8.4, 0.12), cs(V(mid.x + 0.9, 1.42, s.z + 5.2), V(mid.x, 1.52, s.z), 34, 5.2, 0.12), k);
    },
  },
  /** the last shot, held until the end with a gentle push-in (u up to ~10 s) */
  npcHold: {
    name: 'NPC hold (gentle push-in)', dur: 10, note: 'very slow push (3.4 m over 10 s) towards the squinting NPC; fov 36 -> 30',
    rig: (u, F) => {
      const s = F.anchors.sign, n = F.anchors.npc; const k = drift(cl(u / 10));
      const mid = V((s.x + n.x) / 2 + 0.1, 1.5, s.z);
      return lerpCS(cs(V(mid.x + 0.9, 1.44, s.z + 6.6), mid, 36, 6.6, 0.1), cs(V(mid.x + 0.7, 1.46, s.z + 3.6), V(mid.x, 1.52, s.z), 30, 3.7, 0.1), k);
    },
  },
  /** tracking pan along the grazing cows (camera glides to the right at 1.3 m, panning to hold the herd) */
  cowsTrack: {
    name: 'cows tracking pan', dur: 5, note: 'dolly from x = -22 to -2 along the pasture fence at z = +5.5, aim leads the herd; fov 50; bell speed profile',
    rig: (u) => { const k = bell(cl(u / 5)); const x = lerp(-21, -3, k); return cs(V(x, 1.7, 7.6), V(x + 6.5, 0.95, -5.0), 50, 13, 0.16, 0.012 * Math.sin(cl(u / 5) * Math.PI)); },
  },
  /** wide establishing look over the hills, the barn and the orchard */
  overview: { name: 'overview', dur: 4, note: 'high wide look from the road: pasture, orchard, barn, hills', rig: () => cs(V(-4, 7.5, 24), V(5, 2.2, -8), 62, 28, 0.04) },
};

// ---------------------------------------------------------------------------------------------------------- props
function woodSignTextures(kind: 'nosignal' | 'town') {
  const W = 1024, H = 560;
  const draw = (c: CanvasRenderingContext2D, bump: boolean) => {
    const r = rng(kind === 'town' ? 31 : 17);
    if (bump) { c.fillStyle = '#b0b0b0'; c.fillRect(0, 0, W, H); } else { c.fillStyle = '#c28f55'; c.fillRect(0, 0, W, H); }
    // planks
    const pl = [0, 0.33, 0.66, 1.0];
    for (let i = 0; i < 3; i++) {
      const y0 = pl[i] * H, y1 = pl[i + 1] * H;
      if (!bump) { c.fillStyle = ['#c8955a', '#b98650', '#c28f55'][i]; c.fillRect(0, y0, W, y1 - y0); }
      for (let g = 0; g < 26; g++) { const y = y0 + r() * (y1 - y0); c.strokeStyle = bump ? `rgba(0,0,0,${0.08 + r() * 0.1})` : `rgba(110,66,28,${0.15 + r() * 0.25})`; c.lineWidth = 1 + r() * 2.5; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(W * 0.3, y + (r() - 0.5) * 10, W * 0.7, y + (r() - 0.5) * 10, W, y + (r() - 0.5) * 8); c.stroke(); }
      for (let k = 0; k < 2; k++) { const x = r() * W, y = y0 + (0.2 + r() * 0.6) * (y1 - y0); c.fillStyle = bump ? 'rgba(0,0,0,0.5)' : 'rgba(92,52,20,0.8)'; c.beginPath(); c.ellipse(x, y, 16 + r() * 10, 9 + r() * 5, 0, 0, TAU); c.fill(); }
      c.fillStyle = bump ? '#000' : '#4a2a10'; c.fillRect(0, y1 - 3, W, 5); // plank gap
    }
    // engraved art: dark = deep
    const ink = bump ? '#000000' : '#4a2c12';
    c.lineCap = 'round'; c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (kind === 'nosignal') {
      // wifi glyph with a carved cross-out (left) + four signal bars with a cross-out (right)
      const wifi = (cx: number, cy: number, s: number) => { c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = s * 0.13; for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(cx, cy, s * k * 0.36, -HP - 0.78, -HP + 0.78); c.stroke(); } c.beginPath(); c.arc(cx, cy, s * 0.11, 0, TAU); c.fill(); };
      wifi(290, 292, 128);
      c.strokeStyle = ink; c.lineWidth = 11; c.fillStyle = ink;
      for (let k = 0; k < 4; k++) { const h = 40 + k * 44; c.fillRect(610 + k * 76, 316 - h, 52, h); }
      // cross-outs: big carved X over both, painted red in the colour pass
      const cross = (x0: number, y0: number, x1: number, y1: number) => { c.strokeStyle = bump ? '#000' : '#c4261c'; c.lineWidth = 17; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.moveTo(x1, y0); c.lineTo(x0, y1); c.stroke(); };
      cross(130, 70, 450, 340); cross(580, 70, 930, 340);
      c.fillStyle = ink; c.font = FONT(150); c.fillText('NO SIGNAL', W / 2, 452);
      if (!bump) { c.strokeStyle = 'rgba(255,225,170,0.55)'; c.lineWidth = 3; c.strokeText('NO SIGNAL', W / 2 - 2, 436); }
    } else {
      c.fillStyle = ink; c.font = FONT(150); c.fillText('MANHATTAN', W / 2, 150);
      c.font = FONT(80); c.fillText('POP. 6 COWS', W / 2, 300);
      c.font = FONT(64); c.fillText('NO WI-FI  NO TAXIS', W / 2, 440);
    }
    // frame
    c.strokeStyle = bump ? '#202020' : '#6a3c18'; c.lineWidth = 14; c.strokeRect(10, 10, W - 20, H - 20);
  };
  const map = canvasTexture(W, H, (c) => draw(c, false)); const bump = canvasTexture(W, H, (c) => draw(c, true)); bump.colorSpace = THREE.NoColorSpace;
  return { map, bump };
}
/** a post-and-board wooden sign: physical wood with engraved + red-painted art (bump map) */
export function woodSign(kind: 'nosignal' | 'town', w = 1.9): Prop & { w: number; h: number } {
  const { map, bump } = woodSignTextures(kind); const h = w * 560 / 1024;
  const G = new THREE.Group();
  const face = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 3.5, roughness: 0.85 });
  const edge = std('#8a5a2c', { roughness: 0.9 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), [edge, edge, edge, edge, face, edge]); board.position.y = 1.35 + h / 2; G.add(board);
  const P = new Parts(); P.ao = null;
  for (const sx of [-1, 1]) P.box(0.16, 2.9, 0.16, '#7a4c26', 'darkwood', { p: [sx * (w / 2 - 0.2), 1.45, -0.14], r: [0, 0, sx * 0.015] }, 0.02);
  P.box(w * 0.98, 0.1, 0.07, '#7a4c26', 'darkwood', { p: [0, 1.35 + h + 0.0, -0.1] }, 0.01); P.box(w * 0.98, 0.1, 0.07, '#7a4c26', 'darkwood', { p: [0, 1.35 + 0.0, -0.1] }, 0.01);
  for (const sx of [-1, 1]) for (const sy of [0.12, h - 0.12]) P.sph(0.03, '#3a3a44', 'paint', { p: [sx * (w / 2 - 0.2), 1.35 + sy, 0.07] }, 6, 5);
  G.add(P.build());
  shadowed(G);
  return { group: G, w, h, update() { /* static */ } };
}

function orient(n: THREE.Vector3): [number, number, number] { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n.clone().normalize()); const e = new THREE.Euler().setFromQuaternion(q); return [e.x, e.y, e.z]; }
/** a low-poly cel-shaded cow: pivots for the grazing head (headPivot, rotation.z <0 = down), tail swish (tailPivot), chewing jaw; +x is forward */
export interface CowProp extends Prop { head: THREE.Group; tail: THREE.Group; jaw: THREE.Group; cowPhase: number; length: number }
export function cow(seed: number, o: { brown?: boolean } = {}): CowProp {
  const r = rng(seed * 71 + 5); const G = new THREE.Group(); const body = new THREE.Group(); G.add(body);
  const hide = o.brown ? '#9b6a44' : '#f8f4ea', patch = o.brown ? '#f0e2c8' : '#2a2430', pink = '#f4a8b0';
  const P = new Parts(); P.ao = null;
  P.sph(1, hide, 'paint', { p: [0, 1.12, 0], s: [1.18, 0.62, 0.52] }, 22, 14); // barrel
  P.sph(1, hide, 'paint', { p: [0.55, 1.2, 0], s: [0.6, 0.52, 0.47] }, 18, 12); // shoulders
  P.sph(1, hide, 'paint', { p: [-0.7, 1.15, 0], s: [0.55, 0.5, 0.46] }, 18, 12); // rump
  P.sph(1, pink, 'paint', { p: [-0.55, 0.62, 0], s: [0.24, 0.2, 0.2] }, 10, 8); // udder
  for (let i = 0; i < 4; i++) P.cyl(0.03, 0.04, 0.11, '#e88a98', 'paint', { p: [-0.55 + (i % 2) * 0.13 - 0.06, 0.48, (i < 2 ? 1 : -1) * 0.06] }, 6);
  for (const [lx, lz] of [[0.72, 0.28], [0.72, -0.28], [-0.74, 0.27], [-0.74, -0.27]]) {
    P.cyl(0.11, 0.085, 0.82, hide, 'paint', { p: [lx, 0.62, lz] }, 10);
    P.cyl(0.092, 0.1, 0.16, '#26202a', 'paint', { p: [lx, 0.1, lz] }, 8);
    P.sph(0.12, hide, 'paint', { p: [lx, 0.96, lz] }, 8, 6);
  }
  // spots: flattened discs lying on the barrel / shoulder / rump (placed on the true surface of the barrel ellipsoid)
  for (let i = 0; i < 9; i++) {
    const th = (i % 2 ? 1 : -1) * (0.9 + r() * 1.3) + (i % 2 ? 0 : 0), ph = (r() - 0.25) * 1.2; const sx = 1.18, sy = 0.62, sz = 0.52;
    const dir = V(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph)).normalize(); // i%2 picks the cow's side (z sign via sin(th))
    const p = V(dir.x * sx * 1.03, 1.12 + dir.y * sy * 1.03, dir.z * sz * 1.03);
    if (p.y > 1.62 || Math.abs(p.x) > 1.05) continue;
    const n = V(dir.x / sx, dir.y / sy, dir.z / sz).normalize();
    const rr = 0.2 + r() * 0.22; P.sph(rr, patch, 'paint', { p: [p.x, p.y, p.z], s: [1.15, 1.0, 0.4], r: orient(n) }, 10, 8);
  }
  body.add(P.build());
  // neck + head on a pivot (grazing = rotation.z negative)
  const head = new THREE.Group(); head.position.set(0.98, 1.3, 0); body.add(head);
  const H = new Parts(); H.ao = null;
  H.rod([0, -0.02, 0], [0.34, 0.0, 0], 0.27, hide, 'paint', 12, 0.22);
  H.sph(1, hide, 'paint', { p: [0.52, -0.06, 0], s: [0.3, 0.24, 0.24] }, 14, 10);
  H.sph(1, pink, 'paint', { p: [0.8, -0.14, 0], s: [0.14, 0.12, 0.16] }, 10, 8);
  H.sph(0.03, '#8a3a4a', 'paint', { p: [0.9, -0.1, 0.07] }, 6, 5); H.sph(0.03, '#8a3a4a', 'paint', { p: [0.9, -0.1, -0.07] }, 6, 5);
  for (const sz of [-1, 1]) {
    H.sph(0.065, '#ffffff', 'paint', { p: [0.64, 0.04, sz * 0.2], s: [1, 1, 0.5] }, 8, 6); H.sph(0.04, '#14101c', 'paint', { p: [0.66, 0.04, sz * 0.225] }, 6, 5);
    H.sph(1, hide, 'paint', { p: [0.32, 0.18, sz * 0.3], s: [0.1, 0.05, 0.17], r: [sz * 0.5, 0, sz * 0.3] }, 8, 6);
    H.cyl(0.0, 0.045, 0.18, '#f4ecd8', 'paint', { p: [0.34, 0.27, sz * 0.14], r: [sz * -0.5, 0, 0] }, 6);
  }
  H.sph(1, patch, 'paint', { p: [0.3, 0.14, 0], s: [0.16, 0.08, 0.2] }, 8, 6); // forelock patch
  head.add(H.build());
  const jaw = new THREE.Group(); jaw.position.set(0.58, -0.17, 0); head.add(jaw);
  { const J = new Parts(); J.ao = null; J.sph(1, hide, 'paint', { p: [0.14, -0.03, 0], s: [0.22, 0.09, 0.17] }, 10, 7); jaw.add(J.build()); }
  // tail with a tuft
  const tail = new THREE.Group(); tail.position.set(-1.28, 1.35, 0); body.add(tail);
  { const T = new Parts(); T.ao = null; T.tube([[0, 0, 0], [-0.1, -0.3, 0], [-0.12, -0.7, 0], [-0.1, -1.0, 0]], 0.04, hide, 'paint', { segs: 8, radial: 6 }); T.sph(1, patch, 'paint', { p: [-0.1, -1.1, 0], s: [0.1, 0.17, 0.1] }, 8, 6); tail.add(T.build()); }
  shadowed(G);
  const ph = r() * TAU, period = 7 + r() * 4;
  const out: CowProp = {
    group: G, head, tail, jaw, cowPhase: ph, length: 2.8,
    update(t) {
      // a graze cycle: head down (chew-bob), up and look around (once), down again; pure function of t
      const u = ((t + ph * 2) % period) / period;
      const look = sm(0.78, 0.84, u) * (1 - sm(0.93, 0.99, u));
      const down = 1 - look;
      const bob = 0.07 * Math.sin(t * 5.1 + ph) * down;
      head.rotation.z = -(0.95 * down + 0.0) + bob + 0.06 * look; head.rotation.y = 0.35 * look * Math.sin(u * 40) * 0.0 + 0.32 * look * Math.sin((u - 0.78) * 20);
      body.rotation.z = 0.025 * down * Math.sin(t * 0.9 + ph);
      jaw.rotation.z = -0.12 * (0.5 + 0.5 * Math.sin(t * 7 + ph)) * (down * 0.8 + 0.2);
      tail.rotation.z = 0.35 * Math.sin(t * 2.3 + ph) + 0.1; tail.rotation.x = 0.25 * Math.sin(t * 1.7 + ph * 2);
      body.position.y = 0.012 * Math.sin(t * 1.1 + ph);
    },
  };
  return out;
}

let leafMat: THREE.MeshStandardMaterial | null = null;
/** a nutmeg tree: slim trunk, dense dark glossy canopy of leaf tufts with golden fruit (some split open showing red mace) */
export function nutmegTree(seed: number, H = 5.6): Prop {
  const r = rng(seed * 43 + 9); const G = new THREE.Group(); const P = new Parts(); P.ao = null;
  leafMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.03, envMapIntensity: 1.0 });
  const bark = '#6a4a2e';
  const lean = (r() - 0.5) * 0.5;
  P.tube([[0, -0.1, 0], [lean * 0.2, H * 0.3, 0], [lean * 0.5, H * 0.55, 0.05], [lean * 0.7, H * 0.7, 0]], 0.2, bark, 'paint', { segs: 14, radial: 8 });
  P.cyl(0.2, 0.36, 0.5, bark, 'paint', { p: [0, 0.1, 0] }, 8);
  const cy = H * 0.74, cx = lean * 0.7, R = 2.2 + r() * 0.5;
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + r(); P.tube([[cx, H * 0.6, 0], [cx + Math.cos(a) * 0.9, cy - 0.5, Math.sin(a) * 0.9], [cx + Math.cos(a) * 1.7, cy + 0.0, Math.sin(a) * 1.7]], 0.07, bark, 'paint', { segs: 8, radial: 5 }); }
  // canopy: smooth overlapping lobes shaded dark under / light on top (aoFn), a rim of leaf blades, glossy
  P.aoFn = (_x, y) => lerp(0.32, 1.15, sm(cy - 1.8, cy + 1.9, y));
  const blobs: { c: THREE.Vector3; rad: number }[] = [];
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + r() * 0.5, d = R * (0.45 + 0.5 * r()); blobs.push({ c: V(cx + Math.cos(a) * d, cy + (r() - 0.35) * 0.9, Math.sin(a) * d), rad: 0.95 + r() * 0.5 }); }
  for (let i = 0; i < 3; i++) blobs.push({ c: V(cx + (r() - 0.5) * 1.2, cy + 0.95 + r() * 0.4, (r() - 0.5) * 1.2), rad: 1.0 + r() * 0.4 });
  for (const b of blobs) P.add(new THREE.SphereGeometry(b.rad, 16, 11), '#2a7d48', leafMat, { p: [b.c.x, b.c.y, b.c.z], s: [1.12, 0.86, 1.12] });
  for (let i = 0; i < 230; i++) {
    const b = blobs[Math.floor(r() * blobs.length)]; const th = r() * TAU, ph = Math.acos(1 - r() * 1.9);
    const n = V(Math.sin(ph) * Math.cos(th), Math.cos(ph) * 0.85, Math.sin(ph) * Math.sin(th)).normalize();
    const p = b.c.clone().add(V(n.x * b.rad * 1.12, n.y * b.rad * 0.86, n.z * b.rad * 1.12));
    const sc = 0.16 + r() * 0.12;
    P.add(new THREE.SphereGeometry(1, 6, 4), ['#3fa85a', '#58c070', '#2c8c4c', '#6ccd7c'][i % 4], leafMat, { p: [p.x, p.y, p.z], s: [sc * 1.6, sc * 0.35, sc * 0.75], r: [orient(n)[0], orient(n)[1], orient(n)[2] + (r() - 0.5) * 1.2] });
  }
  P.aoFn = null;
  // fruit: golden, at the lower outer edge; a few split open to show red mace + dark seed
  let nf = 0;
  for (let i = 0; i < 220 && nf < 34; i++) {
    const b = blobs[Math.floor(r() * blobs.length)]; const th = r() * TAU, ph = 1.2 + r() * 0.9;
    const n = V(Math.sin(ph) * Math.cos(th), Math.cos(ph) * 0.9, Math.sin(ph) * Math.sin(th)).normalize();
    if (n.y > 0.2) continue;
    const p = b.c.clone().add(V(n.x * b.rad * 1.14, n.y * b.rad * 0.9 - 0.05, n.z * b.rad * 1.14));
    if (Math.hypot(p.x - cx, p.z) < R * 0.6) continue;
    const split = nf % 3 === 1; const fr = 0.27 + r() * 0.05;
    P.sph(fr, split ? '#ffc61a' : '#ffd62e', 'paint', { p: [p.x, p.y, p.z], s: [1, 1.12, 1] }, 10, 8);
    if (split) { P.sph(fr * 0.8, '#e02a2a', 'paint', { p: [p.x + n.x * 0.1, p.y, p.z + n.z * 0.1], s: [1, 1.1, 0.8], r: orient(n) }, 8, 6); P.sph(fr * 0.5, '#4a2a14', 'paint', { p: [p.x + n.x * 0.15, p.y, p.z + n.z * 0.15] }, 7, 5); }
    nf++;
  }
  // fallen fruit on the ground
  for (let i = 0; i < 6; i++) { const a = r() * TAU, d = 0.8 + r() * 2.4; P.sph(0.12, '#ffd62e', 'paint', { p: [Math.cos(a) * d, 0.1, Math.sin(a) * d], s: [1, 0.9, 1] }, 8, 6); }
  G.add(P.build());
  shadowed(G);
  G.rotation.y = r() * TAU;
  return { group: G, update(t) { G.rotation.z = 0.004 * Math.sin(t * 0.8 + seed); } };
}

function redBarn(): Prop {
  const G = new THREE.Group(); const P = new Parts(); P.ao = null;
  const W = 8.4, D = 11, WH = 4.0;
  const red = '#b8352a', trim = '#f6efe0';
  // lower walls (planks via vertical ribs), gambrel roof as an extruded profile
  P.box(W, WH, D, red, 'paint', { p: [0, WH / 2, 0] }, 0.03);
  for (let i = -3; i <= 3; i++) for (const sz of [-1, 1]) P.box(0.08, WH, 0.05, '#9a2a20', 'paint', { p: [i * (W / 7) , WH / 2, sz * (D / 2 + 0.02)] }, 0.005);
  const sh = new THREE.Shape(); sh.moveTo(-W / 2 - 0.4, WH - 0.05); sh.lineTo(-W / 2 - 0.4, WH + 0.8); sh.lineTo(-W * 0.3, WH + 2.6); sh.lineTo(0, WH + 3.5); sh.lineTo(W * 0.3, WH + 2.6); sh.lineTo(W / 2 + 0.4, WH + 0.8); sh.lineTo(W / 2 + 0.4, WH - 0.05); sh.closePath();
  const roofG = new THREE.ExtrudeGeometry(sh, { depth: D + 0.8, bevelEnabled: false }); roofG.translate(0, 0, -(D + 0.8) / 2);
  P.add(roofG, '#7a7f88', 'paint');
  // gable ends with the red wall filling the roof triangle
  const gab = new THREE.Shape(); gab.moveTo(-W / 2, WH); gab.lineTo(-W / 2, WH + 0.8 - 0.0); gab.lineTo(-W * 0.3 + 0.1, WH + 2.5); gab.lineTo(0, WH + 3.4); gab.lineTo(W * 0.3 - 0.1, WH + 2.5); gab.lineTo(W / 2, WH + 0.8); gab.lineTo(W / 2, WH); gab.closePath();
  for (const sz of [-1, 1]) { const g = new THREE.ExtrudeGeometry(gab, { depth: 0.1, bevelEnabled: false }); P.add(g, red, 'paint', { p: [0, 0, sz * (D / 2 - 0.05)] }); }
  // big doors with white X trim on the front (+z), a hay-loft door above, a cupola on the ridge and a weathervane
  P.box(3.6, 3.0, 0.1, '#a72f25', 'paint', { p: [0, 1.5, D / 2 + 0.06] }, 0.02);
  for (const t of [[1, 0], [-1, 0]]) { void t; }
  P.box(3.8, 0.16, 0.12, trim, 'paint', { p: [0, 3.05, D / 2 + 0.1] }, 0.01); P.box(0.16, 3.1, 0.12, trim, 'paint', { p: [-1.9, 1.55, D / 2 + 0.1] }, 0.01); P.box(0.16, 3.1, 0.12, trim, 'paint', { p: [1.9, 1.55, D / 2 + 0.1] }, 0.01); P.box(0.12, 3.1, 0.12, trim, 'paint', { p: [0, 1.55, D / 2 + 0.1] }, 0.01);
  for (const sx of [-1, 1]) { P.rod([sx * 0.1, 0.1, D / 2 + 0.12], [sx * 1.8, 2.95, D / 2 + 0.12], 0.07, trim, 'paint', 4); P.rod([sx * 1.8, 0.1, D / 2 + 0.12], [sx * 0.1, 2.95, D / 2 + 0.12], 0.07, trim, 'paint', 4); }
  P.box(1.3, 1.2, 0.1, '#3a2a22', 'paint', { p: [0, WH + 1.5, D / 2 - 0.02] }, 0.02); P.box(1.5, 0.12, 0.14, trim, 'paint', { p: [0, WH + 2.15, D / 2 + 0.02] }, 0.01);
  P.box(1.0, 0.9, 1.0, '#a72f25', 'paint', { p: [0, WH + 3.9, 0] }, 0.03); P.cyl(0.0, 0.8, 0.6, '#7a7f88', 'paint', { p: [0, WH + 4.65, 0] }, 4);
  P.rod([0, WH + 4.9, 0], [0, WH + 5.9, 0], 0.03, '#2a2630', 'iron', 5); P.box(0.9, 0.05, 0.04, '#2a2630', 'iron', { p: [0.3, WH + 5.5, 0] }, 0.005); P.cyl(0.0, 0.11, 0.3, '#2a2630', 'iron', { p: [0.8, WH + 5.5, 0], r: [0, 0, -HP] }, 4);
  // silo
  P.cyl(1.35, 1.4, 7.5, '#d9d4c8', 'paint', { p: [W / 2 + 1.9, 3.75, -1.5] }, 18); P.sph(1.38, '#a8a49a', 'paint', { p: [W / 2 + 1.9, 7.5, -1.5], s: [1, 0.6, 1] }, 18, 8);
  for (let i = 1; i < 6; i++) P.tor(1.38, 0.04, '#8a867c', 'paint', { p: [W / 2 + 1.9, i * 1.2, -1.5], r: [HP, 0, 0] }, 18, 4);
  // hay bales + trough
  for (const [bx, bz, by] of [[-2.8, D / 2 + 1.6, 0.0], [-1.7, D / 2 + 1.8, 0.0], [-2.3, D / 2 + 1.7, 0.85]]) P.cyl(0.52, 0.52, 0.95, '#e0b845', 'paint', { p: [bx, 0.52 + by, bz], r: [0, 0, HP] }, 14);
  P.box(2.0, 0.5, 0.6, '#8a5a2c', 'darkwood', { p: [3.4, 0.3, D / 2 + 2.0] }, 0.03); P.box(1.8, 0.04, 0.46, '#6fb8e8', 'paint', { p: [3.4, 0.52, D / 2 + 2.0] }, 0.01);
  G.add(P.build());
  shadowed(G);
  return { group: G, update() { /* static */ } };
}

/** a tumbleweed: a tangle of tan rings; rolls and hops along the road (pure function of t) */
function tumbleweed(): Prop & { at: (t: number) => THREE.Vector3 } {
  const G = new THREE.Group(); const r = rng(5); const P = new Parts(); P.ao = null; P.castShadow = true;
  for (let i = 0; i < 9; i++) { P.tor(0.34 * (0.85 + r() * 0.25), 0.018 + r() * 0.012, ['#b8925a', '#caa56a', '#9c7a46'][i % 3], 'paint', { r: [r() * Math.PI, r() * Math.PI, r() * Math.PI], s: [1, 1, 1] }, 16, 4); }
  for (let i = 0; i < 30; i++) { const a = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.34), b = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.3); P.rod([a.x, a.y, a.z], [b.x, b.y, b.z], 0.01, '#a8844e', 'paint', 3); }
  const g = P.build(); G.add(g); shadowed(G);
  const rad = 0.36;
  const at = (t: number) => { const per = 26, s = ((t * 1.9 + 11) % per) / per; const x = lerp(-22, 24, s); const z = 8.2 - x * 0.12; return V(x, 0, z); };
  return { group: G, at, update(t) { const p = at(t); const x = p.x; const hop = 0.22 * Math.abs(Math.sin(x * 0.95)); G.position.set(x, 0, p.z); G.userData.hop = hop; G.rotation.z = -x / rad; G.rotation.x = 0.4 * Math.sin(x * 0.2); } };
}

// ---------------------------------------------------------------------------------------------------------- the farm
export class Manhattan {
  readonly group = new THREE.Group();
  readonly kit: ExteriorKit;
  readonly terrain: Terrain;
  readonly props: Prop[] = [];
  readonly cows: CowProp[] = [];
  readonly sign: ReturnType<typeof woodSign>;
  readonly anchors: { sign: THREE.Vector3; npc: THREE.Vector3; npcFacing: number; cows: THREE.Vector3[]; barn: THREE.Vector3; signBoardCentre: THREE.Vector3 };
  private weed: ReturnType<typeof tumbleweed>;
  private placeholder: THREE.Group | null = null;
  private cowBase: { x: number; z: number; yaw: number; y: number }[] = [];

  constructor() {
    const G = this.group; const r = rng(77);
    this.kit = new ExteriorKit({ atmosphere: FARM_SKY, ocean: false });
    G.add(this.kit.group);
    const roadD = (x: number, z: number) => Math.abs(x - roadX(z));
    this.terrain = new Terrain(this.kit.env, {
      size: 460, seg: 230, seed: 5, detail: 0.12, tile: 5, center: [0, -60],
      colors: { grassA: '#9cd044', grassB: '#5aac3a', dirt: '#a47a4a', rock: '#9a9486', dry: '#e0cc66' },
      shape: (x, z) => {
        const rr = Math.hypot(x * 0.8, z + 20); const ring = sm(52, 130, rr);
        const rolling = 0.5 * Math.sin(x * 0.045 + 0.7) * Math.cos(z * 0.05) + 0.3 * Math.sin(z * 0.03 + x * 0.02);
        const a = Math.atan2(x, -(z + 20));
        const hills = ring * (7 + 11 * (0.5 + 0.5 * Math.sin(a * 3.0 + 1.1)) + 5 * Math.sin(a * 7 + 0.4) + 4 * Math.sin(x * 0.03 + z * 0.02));
        const flat = 1 - sm(5, 45, Math.hypot(x, z));
        return rolling * (1 - flat * 0.8) + hills - roadD(x, z) * 0 + 0.0;
      },
      road: (x, z) => { const d = roadD(x, z), hw = 2.5 + 0.35 * Math.sin(z * 0.13); return d < hw ? Math.pow(1 - d / hw, 0.6) : 0; },
    });
    G.add(this.terrain.mesh);
    const gy = (x: number, z: number) => this.terrain.heightAt(x, z);
    const place = (p: Prop, x: number, z: number, yaw = 0, dy = 0) => { p.group.position.set(x, gy(x, z) + dy, z); p.group.rotation.y = yaw; G.add(p.group); this.props.push(p); return p; };

    // grass tufts, flowers, bushes, rocks (instanced, swaying)
    const nearRoad = (x: number, z: number) => roadD(x, z) < 2.4;
    G.add(scatter(this.kit.env, this.terrain, { kind: 'tuft', count: 4200, seed: 3, area: { cx: 0, cz: -4, rx: 34, rz: 46 }, where: (x, z) => !nearRoad(x, z) && !(x > FARM.barn.x - 6 && x < FARM.barn.x + 6 && z < FARM.barn.z + 8 && z > FARM.barn.z - 8), scale: [0.5, 1.0], palette: ['#b4e060', '#8cc850', '#a0d858', '#c4e868'] }));
    G.add(scatter(this.kit.env, this.terrain, { kind: 'flower', count: 200, seed: 4, area: { cx: -6, cz: -4, rx: 30, rz: 40 }, where: (x, z) => !nearRoad(x, z), scale: [0.7, 1.2], palette: ['#fff6a0', '#ff8ab4', '#ffffff', '#ffb04a', '#c09aff'] }));
    {
      const bp = new Parts(); bp.ao = null; const br = rng(12);
      leafMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, envMapIntensity: 1.4 });
      for (let i = 0; i < 34; i++) {
        const x = (br() - 0.5) * 90, z = 10 - br() * 70; if (nearRoad(x, z) || Math.hypot(x - FARM.sign.x, z - FARM.sign.z) < 5 || Math.hypot(x - FARM.npc.x, z - FARM.npc.z) < 5) continue;
        const y = gy(x, z), sc = 0.8 + br() * 0.9; bp.aoFn = (_x, yy) => lerp(0.55, 1.1, sm(y - 0.1, y + 1.2 * sc, yy));
        for (let k = 0; k < 4; k++) { const a = br() * TAU, d = br() * 0.55 * sc; bp.add(new THREE.SphereGeometry((0.5 + br() * 0.25) * sc, 12, 9), ['#4fa04a', '#3f9048', '#5cae4e'][k % 3], leafMat, { p: [x + Math.cos(a) * d, y + 0.35 * sc, z + Math.sin(a) * d], s: [1.2, 0.85, 1.2] }); }
        if (br() < 0.4) for (let k = 0; k < 5; k++) { const a = br() * TAU; bp.sph(0.07, ['#ff6aa0', '#fff2a0', '#ffffff'][k % 3], 'paint', { p: [x + Math.cos(a) * 0.6 * sc, y + 0.4 * sc + br() * 0.3, z + Math.sin(a) * 0.6 * sc] }, 6, 5); }
      }
      bp.aoFn = null; const bg = bp.build(); shadowed(bg); G.add(bg);
    }
    G.add(scatter(this.kit.env, this.terrain, { kind: 'rock', count: 14, seed: 7, area: { cx: 0, cz: -20, rx: 40, rz: 50 }, where: (x, z) => !nearRoad(x, z), scale: [0.5, 1.2], palette: ['#b8b0a0', '#9a948a'] }));

    // wheel ruts (two darker strips following the road, draped on the terrain) + pebbles on the road
    {
      const strip = (off: number, w: number, col: string, dy: number) => {
        const pos: number[] = [], idx: number[] = []; let k = 0;
        for (let z = 46; z >= -78; z -= 1.0) { const cx = roadX(z) + off + 0.18 * Math.sin(z * 0.31 + off * 4); for (const sx of [-1, 1]) { const x = cx + sx * w / 2; pos.push(x, gy(x, z) + dy, z); } if (k > 0) { const b = (k - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } k++; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide })); m.receiveShadow = true; m.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); return m;
      };
      G.add(strip(-0.85, 0.42, '#7d5832', 0.035), strip(0.85, 0.42, '#7d5832', 0.035), strip(-0.85, 0.12, '#654526', 0.04), strip(0.85, 0.12, '#654526', 0.04));
      const pr = rng(31); const geo = new THREE.IcosahedronGeometry(1, 0); const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true }), 420);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); const cols = ['#9a8a74', '#85775f', '#a89880', '#756a58'];
      for (let i = 0; i < 420; i++) { const z = 30 - pr() * 90, x = roadX(z) + (pr() - 0.5) * 4.2, sc = 0.035 + pr() * 0.055; e.set(pr() * 3, pr() * 3, pr() * 3); q.setFromEuler(e); m4.compose(V(x, gy(x, z) + sc * 0.3, z), q, V(sc * 1.3, sc * 0.7, sc)); im.setMatrixAt(i, m4); im.setColorAt(i, new THREE.Color(cols[i % 4])); }
      im.instanceMatrix.needsUpdate = true; im.castShadow = false; im.receiveShadow = true; im.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); G.add(im);
    }
    // the NO SIGNAL post sign + the town sign at the entrance of the road
    this.sign = woodSign('nosignal', 1.95); place(this.sign, FARM.sign.x, FARM.sign.z, -0.12);
    const town = woodSign('town', 1.7); place(town, roadX(18) + 3.6, 18, 0.35);
    // nutmeg orchard (right) and two big trees framing the foreground (left)
    const treeSpots: [number, number, number][] = [[9, -4, 5.4], [13.5, -3, 5.9], [9.5, -11, 5.8], [13, -10, 5.2], [8.5, -18, 6.0], [13, -19, 5.5], [-27, 5, 6.4], [-26, -6, 6.0], [20, -3, 5.8], [24, -9, 5.6], [-3, -22, 5.9], [4.5, -27, 6.1], [17.5, -27, 6.0], [-12, -24, 6.4]];
    treeSpots.forEach(([x, z, h], i) => place(nutmegTree(i + 1, h), x, z, 0, -0.05));
    // the barn
    const barn = redBarn(); place(barn, FARM.barn.x, FARM.barn.z, -0.35);
    // fences: the pasture (left of the road) + a broken one along the road
    {
      const F = new Parts(); F.ao = null; F.castShadow = true;
      const fence = (pts: [number, number][], rails = 2, broken = -1) => {
        for (let s = 0; s < pts.length - 1; s++) {
          const [x0, z0] = pts[s], [x1, z1] = pts[s + 1]; const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2.3));
          for (let i = 0; i <= n; i++) {
            const x = lerp(x0, x1, i / n), z = lerp(z0, z1, i / n), y = gy(x, z); const lean = (r() - 0.5) * 0.06;
            F.box(0.14, 1.25, 0.14, '#8a5a30', 'darkwood', { p: [x, y + 0.6, z], r: [lean, 0, lean * 0.7] }, 0.02);
            if (i < n) for (let k = 0; k < rails; k++) {
              if (broken === s * 100 + i && k === 0) continue;
              const xn = lerp(x0, x1, (i + 1) / n), zn = lerp(z0, z1, (i + 1) / n); const yn = gy(xn, zn);
              const a: [number, number, number] = [x, y + 0.5 + k * 0.42, z], b: [number, number, number] = [xn, yn + 0.5 + k * 0.42 + (broken === s * 100 + i ? -0.25 : 0), zn];
              F.rod(a, b, 0.045, '#a8703c', 'darkwood', 6);
            }
          }
        }
      };
      fence([[-4.2, 3], [-4.6, -6], [-4.2, -15], [-14, -16], [-23, -15]], 2, 103);
      fence([[-4.2, 3], [-12, 4.2], [-23, 3.4]], 2);
      G.add(F.build());
    }
    // cows: six grazing in the pasture
    const cowSpots: [number, number, number, boolean][] = [[-8.5, -3.2, 0.25, false], [-13.5, -6.8, -0.5, true], [-6.8, -9.4, 2.6, false], [-17, -2.8, 0.1, false], [-11.2, -12.4, -2.4, false], [-19.5, -9.4, 1.4, false]];
    cowSpots.forEach(([x, z, yaw, brown], i) => { const c = cow(i + 1, { brown }); c.group.position.set(x, gy(x, z), z); c.group.rotation.y = yaw; G.add(c.group); this.props.push(c); this.cows.push(c); this.cowBase.push({ x, z, yaw, y: gy(x, z) }); });
    // tumbleweed
    this.weed = tumbleweed(); G.add(this.weed.group); this.props.push(this.weed);

    this.anchors = {
      sign: FARM.sign.clone().setY(gy(FARM.sign.x, FARM.sign.z)),
      npc: FARM.npc.clone().setY(gy(FARM.npc.x, FARM.npc.z)),
      npcFacing: 0.0,
      cows: this.cowBase.map((c) => V(c.x, c.y, c.z)),
      barn: FARM.barn.clone().setY(gy(FARM.barn.x, FARM.barn.z)),
      signBoardCentre: V(FARM.sign.x, gy(FARM.sign.x, FARM.sign.z) + 1.35 + this.sign.h / 2, FARM.sign.z),
    };
    G.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh && me.castShadow === undefined) me.castShadow = false; });
  }
  /** a crude gray stand-in for the NPC at anchors.npc (stills only; the real Gray NPC is drawn by the cast agent) */
  setPlaceholder(on: boolean) {
    if (on && !this.placeholder) { const P = new Parts(); P.ao = null; P.cyl(0.2, 0.26, 0.9, '#8f929c', 'paint', { p: [0, 0.95, 0] }, 12); P.cyl(0.09, 0.09, 0.55, '#6a6d78', 'paint', { p: [-0.1, 0.27, 0] }, 8); P.cyl(0.09, 0.09, 0.55, '#6a6d78', 'paint', { p: [0.1, 0.27, 0] }, 8); P.sph(0.23, '#b4b7c0', 'paint', { p: [0, 1.62, 0], s: [1, 1.12, 1] }, 14, 10); P.cyl(0.42, 0.42, 0.04, '#d8bc6a', 'paint', { p: [0, 1.82, 0] }, 16); P.cyl(0.22, 0.24, 0.16, '#d8bc6a', 'paint', { p: [0, 1.9, 0] }, 14); this.placeholder = P.build(); this.placeholder.position.copy(this.anchors.npc); this.group.add(this.placeholder); }
    if (this.placeholder) this.placeholder.visible = on;
  }

  /** advance everything to film time t (cows graze, tails swish, grass sways, the tumbleweed rolls, clouds drift) */
  update(t: number, camera: THREE.PerspectiveCamera) {
    this.kit.update(t, camera);
    for (const p of this.props) p.update(t, camera);
    const w = this.weed.at(t); this.weed.group.position.y = this.terrain.heightAt(w.x, w.z) + 0.36 + (this.weed.group.userData.hop as number);
    this.group.updateMatrixWorld(true);
  }
  light(hemi: THREE.HemisphereLight, key: THREE.DirectionalLight, fog: THREE.FogExp2, focus: THREE.Vector3, shadow = 30) {
    this.kit.env.applyLights(hemi, key, focus, shadow);
    this.kit.env.applyFog(fog);
  }
  grade() { return this.kit.env.gradeFor(); }
  clear() { return this.kit.env.horizonColour(); }
  /** ground height (y) at x, z */
  groundY(x: number, z: number) { return this.terrain.heightAt(x, z); }
  cam(name: keyof typeof FARM_CAMS, u: number): CamState { return FARM_CAMS[name].rig(u, this); }
}
