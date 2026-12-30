// THE CROSSROADS CITY of 2026 (the "toll booth never happened" payoff): a sunny, absurdly packed modern city at a strait, glassy colourful skyscrapers,
// a jammed junction with a pepper-grinder fountain, a bridge, a glowing HOLLYWOOD sign on the hill behind and the Statue of Liberty in the water holding
// a GIANT GOLDEN KEBAB. Grounded, cel-shaded, all procedural 3D; everything is a pure function of the film time t.
//
//   import { City, CITY_CAMS } from './city';
//   bindKit(materials); installToonLighting();                    // before building
//   const city = new City();                                      // build once (a few seconds)
//   scene.add(city.group); core.collect(scene);                   // collect LAST
//   per frame: city.update(t, camera);  city.light(rig.hemi, rig.key, rig.fog, focus, shadowHalfSize);
//              core.view(scene, 1, { clear: city.clear(), ... }); core.finish({ ...DEFAULT_GRADE, ...city.grade() });
//   cameras:   const cs = city.cam('craneReveal', u)   // u = seconds since the shot started -> CamState (see CITY_CAMS)
//
// WORLD (metres, +y up, sea level y = 0, camera side = +z): the city sits on a strip of land (x -50..50, z -62..22) between two arms of the sea; the
// plaza with the pepper-grinder fountain is at CITY.plaza (0, -14); the avenue runs along z, the cross street along x; the bridge leaves the left
// quay at z = -14; the HOLLYWOOD hill rises behind the city (sign at z ~ -98, ~60 m up); Liberty stands in the water at the front right (CITY.liberty).
import * as THREE from 'three';
import { ATMOS, AtmosphereSpec, ExteriorKit, noise3 } from '../../engine/kit/exteriors';
import { CamState } from '../../engine/kit/camera';
import { REF_CAMERA, profileFromSpeedTable } from '../../engine/kit/camera_ref';
import { Parts } from '../../engine/kit/props';
import { canvasTexture } from '../../engine/paint';
import { easeInOutSine, lerp, rng } from '../../engine/util';
import { liberty, seagull } from '../run/island_props';
import { PALETTES, Prop, TowerKind, TowerProp, beamCone, billboardRoof, carGeo, giantKebab, hollywoodSign, palmTree, pepperMonument, personGeo, sailboat, streetLamp, streetTree, tower } from './city_props';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2, TAU = Math.PI * 2;
const sm = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const cl = (x: number) => Math.max(0, Math.min(1, x));
const clearInk = () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
const shadowed = <T extends THREE.Object3D>(o: T, cast = true) => { o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = cast; me.receiveShadow = true; } }); return o; };

export const CITY_SKY: AtmosphereSpec = {
  ...ATMOS.tropic,
  zenith: '#2c7cf0', mid: '#66b8fc', horizon: '#dff3ff', below: '#4aa0e0', horizonWidth: 0.3,
  sun: { az: -22, el: 46, col: '#fffbe0', size: 0.03, glow: 0.7, rays: 0.0 },
  cloud: { cover: 0.3, scale: 2.1, lit: '#ffffff', mid: '#f4f9ff', shade: '#b4cdf2', high: 0.5, speed: 0.012 },
  haze: { col: '#c4e6ff', density: 0.0010 },
  light: { key: '#fff3d6', keyI: 3.1, hemiSky: '#d0e8ff', hemiGround: '#f2e8c0', hemiI: 1.5 },
  water: { deep: '#0877c8', shallow: '#10cfd6', foam: '#ffffff', sss: '#7ffbe6', clarity: 0.0, floor: '#7fd8c8', depth: 2.0 },
  grade: { exposure: 0.96, sat: 1.2, contrast: 1.05, lift: 0.045, warm: 0.004 },
};

export const CITY = {
  plaza: V(0, 0.75, -14),
  liberty: { at: V(27, 0.5, 40), scale: 1.7, ry: -0.35 },
  sign: { z: -122, letterH: 11.5 },
  bridgeZ: -14,
};
// ---------------------------------------------------------------------------------------------------------- terrain
const LAND_Z0 = 22; // quay at the front
const halfW = (z: number) => lerp(50, 150, sm(-62, -112, z));
/** ground height (y) of the land / sea floor at (x, z) */
export function groundH(x: number, z: number) {
  const sdx = Math.abs(x) - halfW(z), sdz = z - LAND_Z0;
  const d = Math.max(sdx, sdz); // signed distance-ish to the shore (negative inside)
  let h = lerp(0.75, -3.4, sm(-1.5, 5, d)); // city plateau -> quay -> sea floor
  // the hill behind the city: starts at the back edge of the city plateau (z = -64) and climbs at ~27 deg to a broad crest
  const u = (-64 - z) / 112;
  if (u > 0) { const prof = u <= 1 ? 66 * (0.88 * u + 0.12 * sm(0, 1, u)) : 66 * (1 - 0.3 * sm(1, 1.9, u)); const wx = Math.exp(-Math.pow((x - 4) / 140, 2)); const land = 1 - sm(halfW(z) - 14, halfW(z) + 2, Math.abs(x)); h += prof * sm(0, 0.1, u) * wx * land * (1 + 0.05 * Math.sin(x * 0.05 + 1) + 0.04 * Math.sin(z * 0.07)); }
  // the far shores across both arms of the sea: soft green hills
  const fx = Math.abs(x) - 215; if (fx > 0) h = Math.max(h, -3.4 + 44 * sm(0, 90, fx) * (0.55 + 0.45 * noise3(x * 0.02, 0, z * 0.02, 3)) + 14 * sm(0, 40, fx));
  // distant ranges at the back
  const bz = -(z + 240); if (bz > 0) h = Math.max(h, 38 * sm(0, 120, bz) * (0.6 + 0.4 * noise3(x * 0.015, 1, 0, 5)));
  if (h > 0.9) h += 1.2 * (noise3(x * 0.09, 2, z * 0.09, 7) - 0.5) * sm(0.9, 6, h);
  return h;
}

// ---------------------------------------------------------------------------------------------------------- cameras
export interface CityCam { name: string; dur: number; note: string; rig: (u: number, C: City) => CamState }
const cs = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, focus: number, aperture = 0.1, roll = 0): CamState => ({ pos, tgt, fov, roll, focus, aperture });
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
const lerpCS = (a: CamState, b: CamState, k: number): CamState => ({ pos: lerpV(a.pos, b.pos, k), tgt: lerpV(a.tgt, b.tgt, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll, b.roll, k), focus: lerp(a.focus, b.focus, k), aperture: lerp(a.aperture, b.aperture, k) });
const bell = profileFromSpeedTable(REF_CAMERA.speedCurve.bell);
const decay = profileFromSpeedTable(REF_CAMERA.speedCurve.decay);
const drift = profileFromSpeedTable(REF_CAMERA.speedCurve.drift);

function craneRig(u: number): CamState {
  const k = bell(cl(u / 9)), kk = easeInOutSine(cl(u / 9));
  const a = cs(V(8, 1.3, 66), V(1, 40, -10), 80, 40, 0.3);
  const b = cs(V(-3, 64, 118), V(0, 38, -66), 60, 150, 0.1);
  const c = lerpCS(a, b, k);
  c.pos.x += Math.sin(kk * Math.PI) * 4; c.roll = 0.03 * Math.sin(kk * Math.PI);
  return c;
}
export const CITY_CAMS: Record<string, CityCam> = {
  /** crane rise: starts low just behind the water edge looking UP at the skyscrapers (Liberty and her kebab bottom-right), rises and tilts down to reveal the whole city, the HOLLYWOOD hill behind and Liberty in the foreground */
  craneReveal: {
    name: 'crane rise reveal', dur: 9,
    note: 'water-level start (1.3 m) at z = 66 looking up the avenue at the towers, fov 80; rises on a bell profile to 52 m / z = 112, tilting to frame skyline + HOLLYWOOD sign + Liberty, fov 56; 4 m arc, <= 1.7 deg roll',
    rig: (u) => craneRig(u),
  },
  /** whip arrival: lands on the crane start frame (aim starts 66 deg to the LEFT = west, already at ~0.9 x peak speed), then the crane rise begins */
  whipArrival: {
    name: 'whip-pan arrival into the crane rise', dur: 3.5,
    note: 'aim starts 66 deg left (west) already whipping, decays over 1.1 s onto the crane-start frame, then continues into the first 2.4 s of the crane rise; 2.7 deg roll that eases out',
    rig: (u) => {
      const base = craneRig(Math.max(0, u - 0.6) * 0.9); const k = decay(cl(u / 1.1));
      const aim = base.tgt.clone().sub(base.pos); const r = Math.hypot(aim.x, aim.z); const a = Math.atan2(aim.x, -aim.z) - 1.15 * (1 - k);
      const tgt = V(base.pos.x + Math.sin(a) * r, lerp(base.pos.y + 6, base.tgt.y, k), base.pos.z - Math.cos(a) * r);
      return { ...base, tgt, roll: base.roll + 0.047 * (1 - k) };
    },
  },
  /** slow push on Liberty and the giant kebab */
  libertyPush: {
    name: 'slow push on Liberty + kebab', dur: 6, note: 'camera on the water in front of the statue, pushing in and rising towards the golden kebab; fov 54 -> 38; drift profile',
    rig: (u, C) => {
      const k = drift(cl(u / 6)), n = C.anchors.kebab;
      return lerpCS(cs(V(n.x - 14, 7, n.z + 50), V(n.x - 0.5, n.y - 11, n.z), 54, 52, 0.2), cs(V(n.x - 7, n.y - 3, n.z + 25), V(n.x - 0.2, n.y - 0.5, n.z), 38, 25, 0.2), k);
    },
  },
  /** tracking pan along the glowing HOLLYWOOD letters */
  hollywoodTrack: {
    name: 'HOLLYWOOD sign tracking pan', dur: 6, note: 'camera glides left to right above the rooftops (y 50, z = -24) panning to hold the letters at the hill; fov 40; bell profile; the beams sway',
    rig: (u, C) => {
      const k = bell(cl(u / 6)), s = C.anchors.sign;
      const x = lerp(-34, 30, k);
      return cs(V(x, 48, -20), V(x * 0.55 + s.x * 0.45 + 5, s.y + 1.5, s.z), 40, 80, 0.12, 0.012 * Math.sin(cl(u / 6) * Math.PI));
    },
  },
  /** low, close tracking shot through the jammed junction */
  junctionTraffic: {
    name: 'junction traffic close', dur: 5, note: 'camera glides at 2.6 m along the avenue towards the plaza between two stopped lanes, cabs honking, skyscrapers and the pepper fountain ahead; fov 52 -> 44',
    rig: (u) => { const k = drift(cl(u / 5)); return cs(lerpV(V(0.1, 2.7, 15), V(0.0, 2.9, 0.5), k), lerpV(V(0, 4.2, -18), V(0, 6.0, -24), k), lerp(54, 46, k), 14, 0.16, 0.012 * Math.sin(cl(u / 5) * Math.PI)); },
  },
  overview: { name: 'overview', dur: 4, note: 'high wide look at the city from the camera side', rig: () => cs(V(0, 70, 120), V(0, 28, -40), 56, 120, 0.04) },
};

// ---------------------------------------------------------------------------------------------------------- textures
function asphaltTex() {
  const W = 256, H = 256;
  return canvasTexture(W, H, (c) => {
    c.fillStyle = '#4c5266'; c.fillRect(0, 0, W, H); const r = rng(4);
    for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '10,10,30'},0.045)`; c.fillRect(r() * W, r() * H, 3 + r() * 14, 2 + r() * 7); }
    c.fillStyle = '#f4f2e8'; c.fillRect(6, 0, 4, H); c.fillRect(W - 10, 0, 4, H);
    c.fillStyle = '#ffd23a'; c.fillRect(W / 2 - 6, 0, 4, H); c.fillRect(W / 2 + 2, 0, 4, H);
    c.fillStyle = '#f4f2e8'; for (const x of [W * 0.25, W * 0.75]) for (let y = 0; y < H; y += 64) c.fillRect(x - 2, y + 8, 4, 36);
  }, [1, 1]);
}
function plazaTex() {
  return canvasTexture(1024, 1024, (c) => {
    c.fillStyle = '#f0e6cc'; c.fillRect(0, 0, 1024, 1024);
    const cx = 512, cy = 512; const R = 512;
    c.fillStyle = '#4c5266'; c.beginPath(); c.arc(cx, cy, R * 0.98, 0, TAU); c.arc(cx, cy, R * 0.47, 0, TAU, true); c.fill('evenodd');
    c.strokeStyle = '#ffd23a'; c.lineWidth = 6; c.setLineDash([40, 28]); c.beginPath(); c.arc(cx, cy, R * 0.725, 0, TAU); c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#f4f2e8'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, R * 0.96, 0, TAU); c.stroke(); c.beginPath(); c.arc(cx, cy, R * 0.5, 0, TAU); c.stroke();
    c.strokeStyle = '#d9c8a0'; c.lineWidth = 4; for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 0.1, cy + Math.sin(a) * R * 0.1); c.lineTo(cx + Math.cos(a) * R * 0.45, cy + Math.sin(a) * R * 0.45); c.stroke(); }
    c.fillStyle = '#e8d6a8'; c.beginPath(); c.arc(cx, cy, R * 0.18, 0, TAU); c.fill();
  }, [1, 1]);
}

// ---------------------------------------------------------------------------------------------------------- the city
type Lane = { kind: 'line'; p0: THREE.Vector3; dir: THREE.Vector3; len: number } | { kind: 'ring'; R: number; cw: number };
interface CarRec { type: 'car' | 'taxi' | 'van' | 'bus' | 'tram'; lane: Lane; s: number; ph: number; col: THREE.Color; y: number; idx: number; honkPh: number; len: number }
const CAR_LEN = { car: 4.1, taxi: 4.1, van: 4.6, bus: 9.5, tram: 15 } as const;

export class City {
  readonly group = new THREE.Group();
  readonly kit: ExteriorKit;
  readonly world = new THREE.Group();
  readonly props: Prop[] = [];
  readonly towers: { p: TowerProp; x: number; z: number; h: number }[] = [];
  anchors!: { liberty: THREE.Vector3; kebab: THREE.Vector3; sign: THREE.Vector3; plaza: THREE.Vector3; junction: THREE.Vector3; bridge: THREE.Vector3 };
  kebab!: ReturnType<typeof giantKebab>;
  libertyProp!: ReturnType<typeof liberty>;
  signProp!: ReturnType<typeof hollywoodSign>;
  private cars: CarRec[] = [];
  private carMeshes = new Map<string, { mesh: THREE.InstancedMesh; recs: CarRec[] }>();
  private people: { x0: number; z0: number; x1: number; z1: number; sp: number; ph: number; i: number }[] = [];
  private peopleMesh!: THREE.InstancedMesh;
  private beams: { m: THREE.Mesh; ph: number; base: number; sway: number }[] = [];
  private gulls: { p: Prop; r: number; h: number; w: number; ph: number; cx: number; cz: number }[] = [];
  private boats: { p: Prop; x: number; z: number; yaw: number; ph: number }[] = [];
  private lights: { mats: THREE.MeshStandardMaterial[]; ph: number }[] = [];
  private honkPuffs: { m: THREE.Mesh[]; rec: CarRec }[] = [];
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler();

  constructor() {
    const G = this.group; const r = rng(2026);
    this.kit = new ExteriorKit({
      atmosphere: CITY_SKY,
      ocean: { radius: 560, level: 0, height: 0.42, wavelength: 11, choppy: 0.3, windDeg: 80, speed: 0.55, glitter: 0.8, foam: 0.35, seeThrough: 0.12, ripples: 1.0, caustics: 0.0, seed: 6 },
    });
    G.add(this.kit.group);
    this.kit.ocean!.mesh.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0), side: THREE.DoubleSide, fog: false });
    G.add(this.world);
    const W = this.world;
    const add = (p: Prop) => { W.add(p.group); this.props.push(p); return p; };
    this.anchors = { liberty: V(0, 0, 0), kebab: V(0, 0, 0), sign: V(0, 0, 0), plaza: CITY.plaza.clone(), junction: V(0, 0.8, -14), bridge: V(0, 0, 0) };

    // ---- the land: one big grid mesh (city plateau, quays, sea floor, the hill, far shores), vertex-coloured
    {
      const x0 = -420, x1 = 420, z0 = -330, z1 = 120; const sx = 2.4; const nx = Math.round((x1 - x0) / sx), nz = Math.round((z1 - z0) / sx);
      const pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array((nx + 1) * (nz + 1) * 3); const idx: number[] = [];
      const cStone = new THREE.Color('#d6d0c0'), cGrassA = new THREE.Color('#a4dc4a'), cGrassB = new THREE.Color('#4c9c3c'), cDry = new THREE.Color('#d8d064'), cSand = new THREE.Color('#f0e4a8'), cSea = new THREE.Color('#2a9ac0'), cFar = new THREE.Color('#78b86a'); const tc = new THREE.Color();
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = x0 + i * sx, z = z0 + j * sx, y = groundH(x, z), k = (j * (nx + 1) + i) * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        const inCity = Math.abs(x) < 52 && z > -64 && z < LAND_Z0 + 2;
        const n1 = noise3(x * 0.05, 0, z * 0.05, 2), n2 = noise3(x * 0.2, 1, z * 0.2, 4);
        if (y < -0.4) tc.copy(cSand).lerp(cSea, sm(-0.4, -3.2, y));
        else if (inCity) tc.copy(cStone);
        else { tc.copy(cGrassB).lerp(cGrassA, cl(n1 * 1.3 - 0.1 + (n2 - 0.5) * 0.3)).lerp(cDry, sm(25, 60, y) * 0.55 * cl(n1 * 1.8)); if (y < 1.4) tc.lerp(cSand, sm(1.4, -0.2, y)); if (Math.abs(x) > 215) tc.lerp(cFar, 0.5); }
        tc.multiplyScalar(0.94 + 0.12 * n2); col[k] = tc.r; col[k + 1] = tc.g; col[k + 2] = tc.b;
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c2 = a + nx + 1, d = c2 + 1; idx.push(a, c2, b, b, c2, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false;
      m.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
      W.add(m);
    }
    const gy = (x: number, z: number) => groundH(x, z);

    // ---- quay wall: a stone rim around the city plateau with bollards
    {
      const P = new Parts(); P.ao = null;
      const rim = (x0: number, z0: number, x1: number, z1: number, h = 1.6) => { const L = Math.hypot(x1 - x0, z1 - z0); const ry = -Math.atan2(z1 - z0, x1 - x0); P.box(L, h, 1.1, '#c9c2b0', 'paint', { p: [(x0 + x1) / 2, 0.75 - h / 2 + 0.4, (z0 + z1) / 2], r: [0, ry, 0] }, 0.08); P.box(L, 0.22, 1.5, '#e4ddc8', 'paint', { p: [(x0 + x1) / 2, 0.82, (z0 + z1) / 2], r: [0, ry, 0] }, 0.05); };
      rim(-50, LAND_Z0 + 0.4, 50, LAND_Z0 + 0.4); rim(-50.4, LAND_Z0, -50.4, -62); rim(50.4, LAND_Z0, 50.4, -62);
      for (let i = 0; i <= 10; i++) { const x = -48 + i * 9.6; P.cyl(0.22, 0.26, 0.7, '#ffd23a', 'paint', { p: [x, 1.2, LAND_Z0 - 0.4] }, 8); }
      W.add(shadowed(P.build()));
    }
    // ---- roads, sidewalks, plaza
    const roads: { x0: number; x1: number; z0: number; z1: number; along: 'z' | 'x' }[] = [
      { x0: -6, x1: 6, z0: -62, z1: LAND_Z0, along: 'z' },
      { x0: -32, x1: -24, z0: -62, z1: LAND_Z0, along: 'z' }, { x0: 24, x1: 32, z0: -62, z1: LAND_Z0, along: 'z' },
      { x0: -50, x1: 50, z0: -19, z1: -9, along: 'x' }, { x0: -50, x1: 50, z0: -46, z1: -38, along: 'x' }, { x0: -50, x1: 50, z0: 2, z1: 10, along: 'x' },
    ];
    const roadTex = asphaltTex(); roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
    roads.forEach((rd, ri) => {
      const across = rd.along === 'z' ? rd.x1 - rd.x0 : rd.z1 - rd.z0, len = rd.along === 'z' ? rd.z1 - rd.z0 : rd.x1 - rd.x0;
      const g = new THREE.PlaneGeometry(rd.along === 'z' ? across : len, rd.along === 'z' ? len : across); g.rotateX(-HP);
      const uv = g.attributes.uv as THREE.BufferAttribute; const p = g.attributes.position; for (let i = 0; i < uv.count; i++) { if (rd.along === 'z') uv.setXY(i, (p.getX(i) / across + 0.5), -p.getZ(i) / 8); else uv.setXY(i, (p.getZ(i) / across + 0.5), p.getX(i) / 8); }
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9 })); m.position.set((rd.x0 + rd.x1) / 2, 0.8 + ri * 0.002, (rd.z0 + rd.z1) / 2); m.receiveShadow = true; m.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.renderOrder = 1; W.add(m);
    });
    {
      const R = 12.5; const g = new THREE.CircleGeometry(R, 64); g.rotateX(-HP); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: plazaTex(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(0, 0.83, -14); m.receiveShadow = true; m.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.renderOrder = 2; W.add(m);
      const kerb = new THREE.Mesh(new THREE.TorusGeometry(R * 0.465, 0.28, 6, 64), new THREE.MeshStandardMaterial({ color: '#e8e0c8', roughness: 0.8 })); kerb.rotation.x = HP; kerb.position.set(0, 0.9, -14); W.add(kerb);
      const mon = pepperMonument(); mon.group.position.set(0, 0.9, -14); add(mon);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3; const t = streetTree(i + 40, 3.4); t.group.position.set(Math.cos(a) * 4.6, 0.9, -14 + Math.sin(a) * 4.6); add(t); }
    }
    const X = [[-50, -32], [-24, -6], [6, 24], [32, 50]], Z = [[-62, -46], [-38, -19], [-9, 2], [10, LAND_Z0]];
    {
      const P = new Parts(); P.ao = null;
      for (const [xa, xb] of X) for (const [za, zb] of Z) P.box(xb - xa, 0.18, zb - za, '#e6e0d2', 'paint', { p: [(xa + xb) / 2, 0.8, (za + zb) / 2] }, 0.04);
      for (const [cx, cz, along] of [[0, -23.6, 'x'], [0, -4.4, 'x'], [-13.6, -14, 'z'], [13.6, -14, 'z']] as [number, number, string][]) {
        const rl = along === 'x' ? 12 : 10; const n = Math.round(rl / 1.0);
        for (let i = 0; i < n; i++) { const o = (i - n / 2 + 0.5) * 1.0; if (along === 'x') P.box(0.55, 0.02, 2.2, '#f6f2e6', 'paint', { p: [cx + o, 0.835, cz] }, 0.005); else P.box(2.2, 0.02, 0.55, '#f6f2e6', 'paint', { p: [cx, 0.835, cz + o] }, 0.005); }
      }
      W.add(P.build());
    }
    {
      const mk = (x: number, z: number, ry: number, ph: number) => {
        const P = new Parts(); P.ao = null; P.rod([0, 0, 0], [0, 4.4, 0], 0.09, '#3a3a46', 'iron', 6); P.box(0.5, 1.3, 0.4, '#1d1a24', 'paint', { p: [0, 4.9, 0] }, 0.06); const grp = P.build(); grp.position.set(x, 0.9, z); grp.rotation.y = ry; W.add(grp);
        const mats = ['#ff2a2a', '#ffb81a', '#2aff6a'].map((c, i) => { const mm = new THREE.MeshStandardMaterial({ color: '#111', emissive: c, emissiveIntensity: 0.1, roughness: 0.5 }); const s = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mm); s.position.set(0, 5.3 - i * 0.38, 0.22); s.userData.normalMaterial = clearInk(); grp.add(s); return mm; });
        this.lights.push({ mats, ph }); shadowed(grp);
      };
      mk(-7.5, -4.2, 0, 0); mk(7.5, -23.8, Math.PI, 0); mk(14.6, -9.5, -HP, 15); mk(-14.6, -18.5, HP, 15);
    }

    // ---- skyscrapers: filled cell by cell, taller at the sides and the back, lower in front and down the middle
    const NEON: [string, string][] = [['KEBAB 24H', '#ff7a2a'], ['TOLL FREE', '#ffd23a'], ['NO TOLLS', '#6aff9a'], ['PEPPER', '#ff4f9a'], ['CINEMA', '#4ad8ff'], ['SPICE CO', '#ffa03a'], ['COFFEE', '#c8ff3a'], ['TAXI', '#fff4a0'], ['OPEN 24H', '#ff6aff'], ['SALE 50%', '#ff5a5a'], ['FREE WIFI', '#4affc8'], ['PIZZA', '#ff5a5a']];
    const kinds: TowerKind[] = ['slab', 'step', 'wedge', 'cyl', 'spire', 'crown', 'twin', 'slab', 'step'];
    let ti = 0; const craneCells = new Set(['0,1', '3,1', '0,2', '3,0']);
    X.forEach(([xa, xb], ci) => Z.forEach(([za, zb], cj) => {
      const cw = xb - xa, cd = zb - za; const front = cj === 3; const mid = cj === 2;
      const lots: [number, number, number, number][] = []; // x, z, w, d
      const nl = front ? 2 : cw > 17 ? 2 : 1; const m = 1.6;
      if (nl === 1) lots.push([(xa + xb) / 2, (za + zb) / 2, cw - m * 2, cd - m * 2]);
      else { const split = r() < 0.5; if (split) { const w1 = (cw - m * 3) * (0.4 + 0.2 * r()); lots.push([xa + m + w1 / 2, (za + zb) / 2, w1, cd - m * 2], [xa + m * 2 + w1 + (cw - m * 3 - w1) / 2, (za + zb) / 2, cw - m * 3 - w1, cd - m * 2]); } else { const d1 = (cd - m * 3) * (0.45 + 0.1 * r()); lots.push([(xa + xb) / 2, za + m + d1 / 2, cw - m * 2, d1], [(xa + xb) / 2, za + m * 2 + d1 + (cd - m * 3 - d1) / 2, cw - m * 2, cd - m * 3 - d1]); } }
      lots.forEach(([lx0, lz0, lw0, ld0], li) => {
        let lx = lx0, lz = lz0, lw = lw0, ld = ld0;
        { // keep the plaza clear: pull the lot's near edges away from the plaza until its corner is outside the circle (or drop it when too small)
          let xa2 = lx - lw / 2, xb2 = lx + lw / 2, za2 = lz - ld / 2, zb2 = lz + ld / 2;
          const dist = () => Math.hypot(Math.max(0, xa2 > 0 ? xa2 : xb2 < 0 ? -xb2 : 0), Math.max(0, za2 > -14 ? za2 + 14 : zb2 < -14 ? -(zb2 + 14) : 0));
          if (dist() < 13.4) {
            // candidates: push the x edge or the z edge away from the plaza
            const A = { xa: xa2, xb: xb2, za: za2, zb: zb2 }, Bq = { xa: xa2, xb: xb2, za: za2, zb: zb2 };
            for (let k = 0; k < 40; k++) { const d1 = Math.hypot(Math.max(0, A.xa > 0 ? A.xa : A.xb < 0 ? -A.xb : 0), Math.max(0, A.za > -14 ? A.za + 14 : A.zb < -14 ? -(A.zb + 14) : 0)); if (d1 >= 13.4) break; if (A.xa > 0) A.xa += 0.5; else if (A.xb < 0) A.xb -= 0.5; else break; }
            for (let k = 0; k < 40; k++) { const d1 = Math.hypot(Math.max(0, Bq.xa > 0 ? Bq.xa : Bq.xb < 0 ? -Bq.xb : 0), Math.max(0, Bq.za > -14 ? Bq.za + 14 : Bq.zb < -14 ? -(Bq.zb + 14) : 0)); if (d1 >= 13.4) break; if (Bq.za > -14) Bq.za += 0.5; else if (Bq.zb < -14) Bq.zb -= 0.5; else break; }
            const ar = (q: { xa: number; xb: number; za: number; zb: number }) => (q.xb - q.xa > 5 && q.zb - q.za > 5 ? (q.xb - q.xa) * (q.zb - q.za) : 0);
            const pick = ar(A) >= ar(Bq) ? A : Bq; if (ar(pick) <= 0) return; xa2 = pick.xa; xb2 = pick.xb; za2 = pick.za; zb2 = pick.zb;
            if (dist() < 13.2) return;
          }
          lx = (xa2 + xb2) / 2; lz = (za2 + zb2) / 2; lw = xb2 - xa2; ld = zb2 - za2;
        }
        const outer = Math.abs(lx) > 22, back = lz < -30;
        let hgt: number;
        if (front) hgt = 13 + 9 * r(); else if (mid) hgt = outer ? 40 + 30 * r() : 26 + 14 * r(); else hgt = outer ? 52 + 26 * r() : back ? 34 + 14 * r() : 30 + 14 * r();
        if (Math.abs(lx) > 30 && lz < -10) hgt = Math.min(hgt, 64);
        if (Math.abs(lx) > 30 && lz < -44) hgt = Math.min(hgt, 42);
        if (lz < -36 && !outer) hgt = Math.min(hgt, 38);
        const kind: TowerKind = front ? (r() < 0.5 ? 'low' : 'slab') : kinds[Math.floor(r() * kinds.length)];
        const crane = !front && craneCells.has(`${ci},${cj}`) && li === 0;
        const t = tower({ w: Math.min(lw, 17), d: Math.min(ld, 15), h: hgt, pal: (ti * 3 + ci + cj * 2 + li) % PALETTES.length, seed: ti + 5, kind: crane ? 'slab' : kind, garden: !crane && r() < 0.5, crane, podium: !front && cd > 14 && r() < 0.5, neon: r() < 0.5 ? { text: NEON[ti % NEON.length][0], col: NEON[ti % NEON.length][1] } : undefined });
        t.group.position.set(lx, 0.9, lz); add(t); this.towers.push({ p: t, x: lx, z: lz, h: t.height }); ti++;
      });
    }));
    // roof billboards on a few buildings (funny callbacks, physical glowing props)
    {
      const BB: [string, string, string, string, number, number][] = [['NO TOLLS', '#ffe23a', '#1c2a6a', 'SINCE 1453', 17, 33], ['KEBAB OF LIBERTY', '#fff3c0', '#a8321c', 'FRESH EVERY DAY', -7, 38], ['PEPPER 50% OFF', '#ffffff', '#27a85a', 'GRIND RESPONSIBLY', -38, 18], ['TOLL FREE', '#ffd23a', '#d4308a', 'ALL ROADS OPEN', 38, 22]];
      const used = new Set<number>();
      for (const [txt, col, bg, sub, bx, bz] of BB) {
        let best = -1, bd = 1e9; this.towers.forEach((t, i) => { if (used.has(i)) return; const d = Math.hypot(t.x - bx, t.z - bz); if (d < bd) { bd = d; best = i; } });
        if (best < 0) continue; used.add(best); const T = this.towers[best]; const b = billboardRoof(txt, col, bg, 11, 5, 2.4, sub); b.group.position.set(T.x, T.p.roofAt.y + 0.9 + 0.9, T.z + 1.5); W.add(b.group); this.props.push(b);
      }
    }
    // ---- trees along the avenues, palms on the quay, street lamps
    {
      let k = 0;
      for (const sx of [-1, 1]) for (let z = -58; z < 20; z += 8.5) { if (Math.hypot(sx * 7.2, z + 14) < 13) continue; const t = streetTree(k++, 5 + r() * 1.2); t.group.position.set(sx * 7.0, 0.9, z + r() * 1.5); add(t); }
      for (let i = 0; i < 10; i++) { const x = -45 + i * 10 + r() * 2, p = palmTree(i + 1, 8 + r() * 3); p.group.position.set(x, 0.9, LAND_Z0 - 2.2 - r() * 0.6); add(p); }
      for (let z = -60; z < 20; z += 12) for (const sx of [-1, 1]) { const l = streetLamp(); l.group.position.set(sx * 6.7, 0.9, z + 3); l.group.rotation.y = sx > 0 ? Math.PI : 0; add(l); }
    }
    // ---- the bridge: a candy-orange suspension bridge from the left quay across the strait
    {
      const P = new Parts(); P.ao = null; const z = CITY.bridgeZ, xa = -50, xb = -232, dy = 7.2, tw = [-108, -178];
      const orange = '#ff5a2a';
      P.box(xa - xb + 2, 0.9, 11, '#6a6e7c', 'paint', { p: [(xa + xb) / 2, dy, z] }, 0.08);
      P.box(xa - xb + 2, 0.12, 9.6, '#4c5266', 'paint', { p: [(xa + xb) / 2, dy + 0.5, z] }, 0.02);
      for (let x = xb; x < xa; x += 7) P.box(3.4, 0.03, 0.2, '#ffd23a', 'paint', { p: [x + 1.7, dy + 0.58, z] }, 0.005);
      for (const sz of [-1, 1]) P.box(xa - xb, 0.9, 0.2, '#e8e8f0', 'paint', { p: [(xa + xb) / 2, dy + 1.2, z + sz * 5.5] }, 0.04);
      for (const x of tw) {
        for (const sz of [-1, 1]) P.box(1.5, 36, 1.5, orange, 'paint', { p: [x, dy + 18, z + sz * 6.2] }, 0.2);
        for (const yy of [8, 20, 33]) P.box(1.2, 1.4, 13.6, orange, 'paint', { p: [x, dy + yy, z] }, 0.15);
      }
      const ty = dy + 36.5; const cable = (zz: number) => {
        const full: [number, number, number][] = [[xa, dy + 1.4, zz]];
        for (let i = 1; i <= 6; i++) { const u = i / 6, x = lerp(xa, tw[0], u); full.push([x, lerp(dy + 1.4, ty, Math.pow(u, 1.6)), zz]); }
        for (let i = 1; i <= 10; i++) { const u = i / 10, x = lerp(tw[0], tw[1], u); full.push([x, ty - 4 * u * (1 - u) * (ty - dy - 6), zz]); }
        for (let i = 1; i <= 6; i++) { const u = i / 6, x = lerp(tw[1], xb, u); full.push([x, lerp(ty, dy + 1.4, Math.pow(u, 0.7)), zz]); }
        P.tube(full, 0.32, orange, 'paint', { segs: 90, radial: 6 });
        for (let x = tw[0] - 6; x > tw[1] + 6; x -= 6) { const u = (tw[0] - x) / (tw[0] - tw[1]); const y = ty - 4 * u * (1 - u) * (ty - dy - 6); P.rod([x, dy + 1.0, zz], [x, y, zz], 0.05, '#e8e8f0', 'paint', 4); }
      };
      cable(z - 6.2); cable(z + 6.2);
      for (const x of [xa - 3, xb + 3]) for (const sz of [-1, 1]) P.box(4, dy, 3, '#cfc8b8', 'paint', { p: [x, dy / 2, z + sz * 4] }, 0.1);
      const g = P.build(); shadowed(g); W.add(g);
      this.anchors.bridge = V((xa + xb) / 2, dy, z);
    }

    // ---- the HOLLYWOOD hill: the sign on the slope with a terrace, warm glow and spotlight beams; trees and houses on the hill
    {
      const word = 'HOLLYWOOD'; const LH = CITY.sign.letterH;
      const S = hollywoodSign(word, LH, 1.4, 1.4); this.signProp = S;
      const zs = CITY.sign.z; const y0 = gy(0, zs);
      const G2 = new THREE.Group(); W.add(G2);
      const L = S.letterAt;
      const slope = Math.atan2(gy(0, zs - 4) - gy(0, zs + 4), 8); G2.add(S.group);
      G2.position.set(0, y0 + 0.6, zs); G2.rotation.x = -Math.min(0.2, Math.max(0, slope) * 0.35);
      this.anchors.sign = V(0, y0 + 0.6 + LH * 0.5, zs);
      const T = new Parts(); T.ao = null; T.box(S.width + 14, 0.8, 7, '#bcae88', 'paint', { p: [0, y0 - 0.2, zs + 3.2] }, 0.2); W.add(T.build());
      for (let i = 0; i < L.length; i++) {
        const lx = L[i].x; const lampZ = zs + 5.5, ly = gy(lx, lampZ) + 0.5;
        const lamp = new Parts(); lamp.ao = null; lamp.box(1.2, 0.5, 0.9, '#33323c', 'paint', { p: [0, 0.25, 0] }, 0.08); lamp.cyl(0.4, 0.3, 0.5, '#fff6d0', 'paint', { p: [0, 0.65, 0], r: [-0.5, 0, 0] }, 12); const lg = lamp.build(); lg.position.set(lx, ly, lampZ); W.add(lg);
        const b = beamCone(LH * 2.4, 0.2, '#fff0c0', 0.6); b.position.set(lx, ly + 0.8, lampZ); b.rotation.x = -0.42; W.add(b); this.beams.push({ m: b, ph: i * 0.7, base: -0.42, sway: 0.035 });
        const b2 = beamCone(LH * 3.0, 0.11, '#ffe9a8', 0.3); b2.position.set(lx, ly + 0.8, lampZ + 0.3); b2.rotation.x = -0.33; b2.rotation.z = (i % 2 ? 1 : -1) * 0.08; W.add(b2); this.beams.push({ m: b2, ph: i * 1.1 + 2, base: -0.33, sway: 0.05 });
      }
      const tr = new Parts(); tr.ao = null; const rh = rng(31);
      const blob = new THREE.IcosahedronGeometry(1, 1);
      for (let i = 0; i < 520; i++) {
        const x = (rh() - 0.5) * 300, z = -68 - rh() * 130; const y = gy(x, z); if (y < 2 || Math.abs(x) > halfW(z) - 3) continue; if (z > zs - 8 && z < zs + 32 && Math.abs(x) < S.width / 2 + 12) continue;
        const s = 2.4 + rh() * 2.6;
        tr.cyl(0.07 * s, 0.11 * s, s * 1.0, '#7a5430', 'paint', { p: [x, y + s * 0.5, z] }, 6);
        tr.add(blob, ['#3fae48', '#58c85a', '#2f9a44', '#7ad060'][i % 4], 'paint', { p: [x, y + s * 1.4, z], s: [s * 0.9, s * 0.8, s * 0.9] });
        if (rh() < 0.5) tr.add(blob, ['#58c85a', '#7ad060'][i % 2], 'paint', { p: [x + s * 0.45, y + s * 1.9, z + s * 0.1], s: [s * 0.6, s * 0.55, s * 0.6] });
      }
      W.add(shadowed(tr.build()));
      const hs = new Parts(); hs.ao = null;
      for (let i = 0; i < 22; i++) { const a = rh(); const x = (a - 0.5) * 210, z = -68 - rh() * 30; const y = gy(x, z); if (y < 0.8 || Math.abs(x) > halfW(z) - 4) continue; const w = 5 + rh() * 3, d = 5 + rh() * 3, hh = 3.5 + rh() * 2; const wc = ['#ffffff', '#ffd9e0', '#fff0c0', '#d8f0ff', '#e0ffd8'][i % 5]; hs.box(w, hh, d, wc, 'paint', { p: [x, y + hh / 2, z], r: [0, rh() * 0.5, 0] }, 0.05); hs.cyl(0, Math.max(w, d) * 0.78, 2.0, ['#e0603a', '#c8482a'][i % 2], 'paint', { p: [x, y + hh + 1.0, z], r: [0, rh() * 0.5 + 0.78, 0] }, 4); }
      W.add(shadowed(hs.build()));
    }

    // ---- Liberty in the water, holding the giant golden kebab
    {
      const L = CITY.liberty; const lib = liberty(); this.libertyProp = lib; lib.nutmeg.group.visible = false;
      const holder = new THREE.Group(); holder.position.copy(L.at); holder.rotation.y = L.ry; holder.scale.setScalar(L.scale); holder.add(lib.group); W.add(holder);
      this.props.push({ group: new THREE.Group(), update: (t, cam) => { lib.update(t, cam); lib.nutmeg.group.visible = false; } });
      const kb = giantKebab(2.1); this.kebab = kb; kb.group.position.copy(lib.nutmegAt); kb.group.position.y -= 1.6; holder.add(kb.group); // sits on the torch cup
      this.props.push({ group: new THREE.Group(), update: (t, cam) => kb.update(t, cam) });
      const P = new Parts(); P.ao = null; P.cyl(8.2, 9.6, 3.2, '#9aa08e', 'paint', { p: [L.at.x, -0.6, L.at.z] }, 24); P.cyl(7.0, 8.2, 0.7, '#6cc04a', 'paint', { p: [L.at.x, 0.65, L.at.z] }, 24);
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.3, rr = 9.2 + (i % 3) * 1.2; P.add(new THREE.DodecahedronGeometry(1.2 + (i % 3) * 0.4, 0), '#8a9084', 'paint', { p: [L.at.x + Math.cos(a) * rr, 0.0, L.at.z + Math.sin(a) * rr], s: [1.3, 0.8, 1.1] }); }
      W.add(shadowed(P.build()));
      const foam = new THREE.Mesh(new THREE.RingGeometry(8.6, 12.5, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })); foam.rotation.x = -HP; foam.position.set(L.at.x, 0.1, L.at.z); foam.userData.normalMaterial = clearInk(); foam.renderOrder = 4; W.add(foam);
      const nm = lib.nutmegAt.clone().multiplyScalar(L.scale).applyAxisAngle(V(0, 1, 0), L.ry).add(L.at);
      this.anchors.liberty = L.at.clone(); this.anchors.kebab = V(nm.x, nm.y - 1.6 * L.scale + (2.1 * 1.35) * L.scale, nm.z);
    }
    this.buildTraffic(r);
    this.buildPeople(r);
    for (let i = 0; i < 7; i++) { const b = sailboat(i); const x = i < 4 ? -70 - i * 38 : 66 + (i - 4) * 36, z = 22 + (i * 31) % 90 - 10 * (i % 3); b.group.position.set(x, 0, z); W.add(b.group); this.boats.push({ p: b, x, z, yaw: (i * 1.3) % 6.28, ph: i }); }
    for (let i = 0; i < 9; i++) { const sg = seagull(i + 1); W.add(sg.group); this.gulls.push({ p: sg, r: 20 + (i % 4) * 9, h: 20 + (i % 3) * 8 + r() * 6, w: (i % 2 ? 1 : -1) * (0.15 + r() * 0.06), ph: r() * TAU, cx: i < 5 ? 14 : -12, cz: i < 5 ? 36 : 8 }); }
    G.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh && me.castShadow === undefined) me.castShadow = false; });
  }

  // ---------------------------------------------------------------------------------------------------------- traffic
  private buildTraffic(r: () => number) {
    const lanes: { lane: Lane; slots: [number, number][] }[] = [];
    const add = (lane: Lane, ranges: [number, number][]) => lanes.push({ lane, slots: ranges });
    for (const [x, dirz] of [[-4.5, -1], [-1.5, -1], [1.5, 1], [4.5, 1]] as [number, number][]) {
      const p0 = V(x, 0.95, dirz < 0 ? 20 : -60); add({ kind: 'line', p0, dir: V(0, 0, dirz), len: 80 }, dirz < 0 ? [[0, 21], [39.5, 78]] : [[0, 31], [50.5, 78]]);
    }
    for (const [z, dirx] of [[-17.5, 1], [-15.4, 1], [-12.6, -1], [-10.5, -1]] as [number, number][]) {
      const p0 = V(dirx > 0 ? -49 : 49, 0.95, z); add({ kind: 'line', p0, dir: V(dirx, 0, 0), len: 98 }, [[0, 36.5], [61.5, 96]]);
    }
    for (const x of [-28, 28]) for (const [dx, dz] of [[-1.7, -1], [1.7, 1]] as [number, number][]) add({ kind: 'line', p0: V(x + dx, 0.95, dz < 0 ? 20 : -60), dir: V(0, 0, dz), len: 80 }, [[0, 75]]);
    add({ kind: 'ring', R: 7.7, cw: 1 }, [[0, TAU * 7.7]]); add({ kind: 'ring', R: 10.2, cw: 1 }, [[0, TAU * 10.2]]);
    const palette = ['#ff5a5a', '#3a8aff', '#f6f6f6', '#2f3340', '#7ae05a', '#ff9a3a', '#b06aff', '#ffd23a', '#4ad8ff', '#ff7ac0', '#e8e8f0'];
    let ci = 0;
    for (const { lane, slots } of lanes) {
      for (const [a, b] of slots) {
        let s = a + 1.5 + r() * 1.2;
        for (;;) {
          const roll = r(); const isRing = lane.kind === 'ring';
          const type: CarRec['type'] = roll < 0.2 ? 'taxi' : roll < 0.3 ? 'van' : roll < 0.38 && !isRing ? 'bus' : roll < 0.43 && lane.kind === 'line' && Math.abs(lane.p0.x) > 20 ? 'tram' : 'car';
          const L = CAR_LEN[type]; if (s + L > b) break;
          const col = new THREE.Color(type === 'taxi' ? '#ffcf1a' : type === 'bus' ? ['#2fb8ff', '#ff6a3a', '#7ae05a'][ci % 3] : type === 'tram' ? ['#ff4a4a', '#ffd23a'][ci % 2] : palette[Math.floor(r() * palette.length)]);
          this.cars.push({ type, lane, s: s + L / 2, ph: r() * TAU, col, y: 0.95, idx: 0, honkPh: r() * 30, len: L }); ci++;
          s += L + 0.9 + r() * 0.5;
        }
      }
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1, envMapIntensity: 1.2 });
    for (const type of ['car', 'taxi', 'van', 'bus', 'tram'] as const) {
      const recs = this.cars.filter((c) => c.type === type); if (!recs.length) continue;
      const mesh = new THREE.InstancedMesh(carGeo(type), mat, recs.length); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      recs.forEach((c, i) => { c.idx = i; mesh.setColorAt(i, c.col); });
      this.carMeshes.set(type, { mesh, recs }); this.world.add(mesh);
    }
    const puffM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#dfe8f0', emissiveIntensity: 0.4 });
    this.cars.filter((c) => c.type === 'taxi').slice(0, 10).forEach((rec) => { const ms = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.2 + i * 0.04, 10, 8), puffM); m.visible = false; this.world.add(m); return m; }); this.honkPuffs.push({ m: ms, rec }); });
    this.updateTraffic(0);
  }
  /** pose of a car record at time t: position on its lane (creeping stop-and-go), heading */
  private carPose(c: CarRec, t: number, out: { p: THREE.Vector3; yaw: number }) {
    const creep = 0.55 * Math.sin(t * 0.43 + c.ph) + 0.3 * Math.sin(t * 0.91 + c.ph * 2.1);
    const L = c.lane;
    if (L.kind === 'line') { const s = c.s + creep; out.p.set(L.p0.x + L.dir.x * s, c.y, L.p0.z + L.dir.z * s); out.yaw = Math.atan2(-L.dir.z, L.dir.x); }
    else { const a = (c.s + creep) / L.R * L.cw; out.p.set(Math.cos(a) * L.R, c.y, -14 + Math.sin(a) * L.R); out.yaw = Math.atan2(-Math.cos(a) * L.cw, -Math.sin(a) * L.cw); }
  }
  private updateTraffic(t: number) {
    const pose = { p: V(0, 0, 0), yaw: 0 };
    for (const { mesh, recs } of this.carMeshes.values()) {
      for (const c of recs) {
        this.carPose(c, t, pose);
        const wob = 0.012 * Math.sin(t * 7 + c.ph);
        this.tmpE.set(0.008 * Math.sin(t * 2.3 + c.ph), pose.yaw, wob); this.tmpQ.setFromEuler(this.tmpE);
        this.tmpM.compose(V(pose.p.x, pose.p.y + 0.012 * Math.sin(t * 9 + c.ph), pose.p.z), this.tmpQ, V(1, 1, 1)); mesh.setMatrixAt(c.idx, this.tmpM);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const h of this.honkPuffs) {
      const period = 6 + (h.rec.honkPh % 5), u = (((t + h.rec.honkPh) % period) / period) / 0.12; const k = u < 1 ? Math.sin(u * Math.PI) : 0; this.carPose(h.rec, t, pose);
      const fx = Math.cos(pose.yaw), fz = -Math.sin(pose.yaw);
      h.m.forEach((m, i) => { m.visible = k > 0.02; m.scale.setScalar(Math.max(0.001, k * (1.2 + i * 0.5))); m.position.set(pose.p.x + fx * (2.6 + i * 0.7 * (0.4 + k)), 2.0 + 0.3 * i + 0.3 * k, pose.p.z + fz * (2.6 + i * 0.7 * (0.4 + k))); });
    }
  }
  private buildPeople(r: () => number) {
    const n = 90; const mesh = new THREE.InstancedMesh(personGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), n); mesh.castShadow = true; mesh.frustumCulled = false;
    const pal = ['#ff5a5a', '#3a8aff', '#ffd23a', '#7ae05a', '#ff9a3a', '#b06aff', '#ffffff', '#ff7ac0'];
    for (let i = 0; i < n; i++) {
      const k = r(); let x0: number, z0: number, x1: number, z1: number;
      if (k < 0.45) {
        const horiz = r() < 0.5; if (horiz) { const z = r() < 0.5 ? -23.6 : -4.4; x0 = -6; x1 = 6; z0 = z + (r() - 0.5) * 1.6; z1 = z0; } else { const x = r() < 0.5 ? -13.6 : 13.6; z0 = -19; z1 = -9; x0 = x + (r() - 0.5) * 1.6; x1 = x0; }
      } else {
        if (r() < 0.5) { const z = [-50, -28, -4, 14][Math.floor(r() * 4)] + (r() - 0.5) * 6; x0 = -48 + r() * 30; x1 = x0 + 10 + r() * 20; z0 = z1 = z; } else { const x = [-33, -22, 22, 33][Math.floor(r() * 4)] + (r() - 0.5) * 1.5; z0 = -55 + r() * 40; z1 = z0 + 10 + r() * 20; x0 = x1 = x; }
      }
      this.people.push({ x0, z0, x1, z1, sp: 0.04 + r() * 0.05, ph: r(), i }); mesh.setColorAt(i, new THREE.Color(pal[Math.floor(r() * pal.length)]));
    }
    this.peopleMesh = mesh; this.world.add(mesh);
  }
  private updatePeople(t: number) {
    for (const p of this.people) {
      const u0 = (t * p.sp + p.ph) % 2; const u = u0 < 1 ? u0 : 2 - u0; const dirSign = u0 < 1 ? 1 : -1;
      const x = lerp(p.x0, p.x1, u), z = lerp(p.z0, p.z1, u); const hop = Math.abs(Math.sin(t * 7 + p.i)) * 0.06;
      this.tmpE.set(0, Math.atan2(-(p.z1 - p.z0) * dirSign, (p.x1 - p.x0) * dirSign), 0.07 * Math.sin(t * 7 + p.i)); this.tmpQ.setFromEuler(this.tmpE);
      this.tmpM.compose(V(x, 0.9 + hop, z), this.tmpQ, V(1, 1, 1)); this.peopleMesh.setMatrixAt(p.i, this.tmpM);
    }
    this.peopleMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------------------------------------- per frame
  /** advance everything to film time t (waves, traffic creep, honks, kebab spin + steam, cranes, glow, beams, gulls, boats, clouds) */
  update(t: number, camera: THREE.PerspectiveCamera) {
    this.kit.update(t, camera);
    const oc = this.kit.ocean!;
    for (const p of this.props) p.update(t, camera);
    for (const tw of this.towers) tw.p.update(t);
    this.updateTraffic(t); this.updatePeople(t);
    for (const b of this.beams) b.m.rotation.x = b.base + b.sway * Math.sin(t * 0.6 + b.ph);
    this.signProp.glow.emissiveIntensity = 0.95 + 0.12 * Math.sin(t * 1.7);
    for (const l of this.lights) { const ph = (t + l.ph) % 30; const stage = ph < 22 ? 0 : ph < 28 ? 2 : 1; l.mats.forEach((m, i) => { m.emissiveIntensity = i === stage ? 2.6 : 0.1; }); }
    for (const b of this.boats) { const hx = Math.cos(b.yaw), hz = -Math.sin(b.yaw); const w = oc.floatPose(b.x, b.z, t, hx, hz, 6, 2.4); b.p.group.position.set(b.x, w.y, b.z); b.p.group.rotation.order = 'YXZ'; b.p.group.rotation.set(w.roll * 0.8, b.yaw, w.pitch * 0.8 + 0.08 * Math.sin(t * 0.7 + b.ph)); }
    for (const g of this.gulls) { const a = g.ph + t * g.w; const x = g.cx + Math.cos(a) * g.r, z = g.cz + Math.sin(a) * g.r * 0.8; g.p.group.position.set(x, g.h + 0.6 * Math.sin(t * 1.3 + g.ph), z); const vx = -Math.sin(a) * Math.sign(g.w), vz = Math.cos(a) * 0.8 * Math.sign(g.w); g.p.group.rotation.set(0, Math.atan2(-vz, vx), 0); g.p.group.rotation.x = -0.25 * Math.sign(g.w); g.p.update(t); }
    this.world.updateMatrixWorld(true);
  }
  light(hemi: THREE.HemisphereLight, key: THREE.DirectionalLight, fog: THREE.FogExp2, focus: THREE.Vector3, shadow = 60) {
    this.kit.env.applyLights(hemi, key, focus, shadow);
    this.kit.env.applyFog(fog);
  }
  grade() { return this.kit.env.gradeFor(); }
  clear() { return this.kit.env.horizonColour(); }
  groundY(x: number, z: number) { return groundH(x, z); }
  cam(name: keyof typeof CITY_CAMS, u: number): CamState { return CITY_CAMS[name].rig(u, this); }
}
