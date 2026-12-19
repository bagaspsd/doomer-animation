// PULAU RUN in 2026: the tiny tropical island, absurdly packed with New York. Grounded, cel-shaded, all procedural 3D.
//
//   import { Island, ISL } from './island';
//   bindKit(materials); installToonLighting();                    // before building
//   const island = new Island();                                  // build once
//   scene.add(island.group); core.collect(scene);                 // collect LAST
//   per frame: island.update(t, camera);  island.light(rig.hemi, rig.key, rig.fog, focus, shadowHalfSize);
//              core.view(scene, 1, { clear: island.clear(), ... }); core.finish({ ...DEFAULT_GRADE, ...island.grade() });
//   cameras:   const cs = island.cam('craneReveal', u)  // u = seconds since the shot started -> CamState (see ISLAND_CAMS)
//
// WORLD (metres, +y up, sea level y = 0): the island sits at the origin, its beach radius ~13 m; the camera side is +z; the Empire State Building
// (51.8 m, taller than the island is wide) stands at (0, -1.5); Liberty (scaled 0.78) at the front right (8, 6) holds the giant nutmeg at ISL.nutmeg;
// the boat traffic jam queues up the diagonal lane towards the pier at ISL.pier; the ferry crosses behind the island.
import * as THREE from 'three';
import { ATMOS, AtmosphereSpec, ExteriorKit } from '../../engine/kit/exteriors';
import { CamState } from '../../engine/kit/camera';
import { REF_CAMERA, profileFromSpeedTable } from '../../engine/kit/camera_ref';
import { Parts } from '../../engine/kit/props';
import { canvasTexture } from '../../engine/paint';
import { easeInOutSine, lerp, rng } from '../../engine/util';
import { BoatProp, BillKind, billboard, coralCluster, empireState, ferry, hotDogCart, liberty, neonSign, palm, Prop, seagull, skyscraper, trafficBuoy, yellowBoat } from './island_props';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2, TAU = Math.PI * 2;
const sm = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export const RUN_SKY: AtmosphereSpec = {
  ...ATMOS.tropic,
  zenith: '#2a78ee', mid: '#62b6fb', horizon: '#d6f1ff', below: '#4aa0e0', horizonWidth: 0.3,
  sun: { az: 28, el: 50, col: '#fffbe0', size: 0.03, glow: 0.7, rays: 0.0 },
  cloud: { cover: 0.28, scale: 2.1, lit: '#ffffff', mid: '#f4f9ff', shade: '#b4cdf2', high: 0.5, speed: 0.012 },
  haze: { col: '#bfe4ff', density: 0.0012 },
  light: { key: '#fff3d6', keyI: 3.1, hemiSky: '#d0e8ff', hemiGround: '#f2e2b0', hemiI: 1.5 },
  water: { deep: '#0877c8', shallow: '#10cfd6', foam: '#ffffff', sss: '#7ffbe6', clarity: 0.12, floor: '#7fd8c8', depth: 2.0 },
  grade: { exposure: 0.96, sat: 1.2, contrast: 1.05, lift: 0.045, warm: 0.004 },
};

/** shore radius (m) at angle a: where the beach meets the water */
export const shoreR = (a: number) => 13.0 + 0.95 * Math.sin(2 * a + 0.7) + 0.65 * Math.sin(3 * a + 2.1) + 0.35 * Math.sin(5 * a + 1.0);
/** seabed / island height profile: d = metres beyond the shoreline (negative = on land) */
export function islandH(d: number) {
  if (d <= -2.6) return 0.62;
  if (d <= 0) return lerp(0.62, 0.05, sm(-2.6, 0, d));
  if (d <= 2.0) return lerp(0.05, -0.45, sm(0, 2.0, d));
  return lerp(-0.45, -1.7, sm(2.0, 9.0, d));
}
export const ISL = {
  esb: V(0, 0.6, -1.5),
  liberty: { at: V(8.3, 0.6, 5.6), scale: 1.0, ry: -0.3 },
  nutmeg: V(0, 0, 0), // filled below (world position of the giant nutmeg centre)
  pier: V(-3.0, 0, 15.0),
  lane: { start: V(-4.2, 0, 19.0), dir: V(-0.34, 0, 0.94).normalize(), spacing: 4.95, gap: 3.5 },
};

// ---------------------------------------------------------------------------------------------------------- the camera presets
export interface IslandCam { name: string; dur: number; note: string; rig: (u: number, I: Island) => CamState }
const cs = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, focus: number, aperture = 0.1, roll = 0): CamState => ({ pos, tgt, fov, roll, focus, aperture });
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
const lerpCS = (a: CamState, b: CamState, k: number): CamState => ({ pos: lerpV(a.pos, b.pos, k), tgt: lerpV(a.tgt, b.tgt, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll, b.roll, k), focus: lerp(a.focus, b.focus, k), aperture: lerp(a.aperture, b.aperture, k) });
const cl = (x: number) => Math.max(0, Math.min(1, x));
const bell = profileFromSpeedTable(REF_CAMERA.speedCurve.bell);
const decay = profileFromSpeedTable(REF_CAMERA.speedCurve.decay);
const drift = profileFromSpeedTable(REF_CAMERA.speedCurve.drift);

export const ISLAND_CAMS: Record<string, IslandCam> = {
  /** crane rise: starts low at the water edge among the boats looking UP at the packed island, rises and tilts down to reveal all of it */
  craneReveal: {
    name: 'crane rise reveal', dur: 9, note: 'water-level start (0.9 m) looking up at the Empire State Building, rises to 26 m and tilts to frame island + ferry + sky; fov 78 -> 60; bell profile; slight arc to the left',
    rig: (u) => {
      const k = bell(cl(u / 9)), kk = easeInOutSine(cl(u / 9));
      const a = cs(V(-9.2, 1.0, 50), V(1.5, 19, -2), 80, 26, 0.3);
      const b = cs(V(-6.5, 25, 76), V(0.6, 13, 0), 60, 76, 0.12);
      const c = lerpCS(a, b, k);
      c.pos.x += Math.sin(kk * Math.PI) * 2.2; c.roll = 0.03 * Math.sin(kk * Math.PI);
      return c;
    },
  },
  /** slow push on the Statue of Liberty + the giant golden nutmeg */
  libertyPush: {
    name: 'slow push on Liberty + nutmeg', dur: 6, note: 'camera low-ish in front of the statue, pushing in and drifting up to the nutmeg; fov 56 -> 40',
    rig: (u, I) => {
      const k = drift(cl(u / 6)), n = I.nutmegAt;
      return lerpCS(cs(V(15.5, 6.5, 36), V(n.x - 1.2, n.y - 2.5, n.z), 56, 30, 0.2), cs(V(11.6, 10.5, 24.5), V(n.x - 0.2, n.y - 0.4, n.z), 40, 19, 0.2), k);
    },
  },
  /** tracking pan alongside the boat traffic jam, from the tail of the queue towards the pier */
  boatsTrack: {
    name: 'boats traffic tracking pan', dur: 5, note: 'camera glides alongside the two-lane queue on its island-less (left) side 12 m out at 2.4 m height, panning to hold the boats with the island behind them; ends near the pier and the traffic-light buoy',
    rig: (u, I) => {
      const k = decay(cl(u / 5)), L = ISL.lane;
      const side = V(-L.dir.z, 0, L.dir.x); // to the camera's left of the queue direction
      const at = (s: number, off: number, y: number) => L.start.clone().addScaledVector(L.dir, s).addScaledVector(side, off).setY(y);
      void I;
      const s0 = 5.6 * L.spacing, s1 = 0.2 * L.spacing;
      const s = lerp(s0, s1, k);
      return cs(at(s + 3.5, 12.5, 2.4), at(s - 5.5, -2.5, 1.3), 56, 13, 0.25, 0.012 * Math.sin(cl(u / 5) * Math.PI));
    },
  },
  /** close-up of the glowing Wall Street billboards (glow, bloom, ticker) */
  billboardGlow: {
    name: 'billboard glow close-up', dur: 4, note: 'camera low and close to the WALL ST sign, slow push and a small orbit; fov 50 -> 40',
    rig: (u, I) => {
      const k = easeInOutSine(cl(u / 4)), b = I.billboards[0].at;
      const tgt = V(b.x + 0.2, 8.6, b.z);
      return lerpCS(cs(V(b.x + 9.5, 4.0, b.z + 16), tgt, 50, 18, 0.3), cs(V(b.x + 5.0, 5.8, b.z + 11), tgt, 40, 12, 0.3), k);
    },
  },
  /** top-down-ish high orbit used as a QA overview */
  overview: { name: 'overview', dur: 4, note: 'high wide look at the whole island from the camera side', rig: () => cs(V(0, 34, 62), V(0, 8, 2), 58, 66, 0.05) },
  /** the whole composition from the end of the crane move (hold) */
  wideHold: { name: 'wide hold', dur: 4, note: 'the last frame of the crane reveal, held with a gentle creep', rig: (u) => { const k = drift(cl(u / 4)); return lerpCS(cs(V(-6.5, 25, 76), V(0.6, 13, 0), 60, 76, 0.12), cs(V(-5.2, 24.2, 70), V(0.6, 13.4, 0), 58, 70, 0.12), k); } },
};

// ---------------------------------------------------------------------------------------------------------- the island
function plazaTexture() {
  return canvasTexture(1024, 1024, (c) => {
    c.fillStyle = '#5a596a'; c.fillRect(0, 0, 1024, 1024);
    const r = rng(9); for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '20,20,40'},0.05)`; c.fillRect(r() * 1024, r() * 1024, 8 + r() * 30, 4 + r() * 12); }
    c.strokeStyle = '#ffd23a'; c.lineWidth = 7; c.setLineDash([34, 26]);
    c.beginPath(); c.moveTo(0, 512); c.lineTo(1024, 512); c.moveTo(512, 0); c.lineTo(512, 1024); c.stroke();
    c.beginPath(); c.arc(512, 512, 330, 0, TAU); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#f2f0e8'; // crosswalk stripes
    for (const [x, y, w, h] of [[512 - 70, 400, 140, 12], [512 - 70, 640, 140, 12]] as number[][]) for (let i = 0; i < 9; i++) c.fillRect(x + i * 17, y, 9, h * 2.4);
    for (const [x, y, w, h] of [[400, 512 - 70, 12, 140], [640, 512 - 70, 12, 140]] as number[][]) for (let i = 0; i < 9; i++) c.fillRect(x, y + i * 17, h * 2.4, 9);
  });
}
function foamTexture() {
  return canvasTexture(512, 64, (c) => {
    const r = rng(3);
    const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.35, 'rgba(255,255,255,0.95)'); g.addColorStop(0.7, 'rgba(235,252,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 512, 64);
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(0,0,0,${0.35 + r() * 0.65})`; c.beginPath(); c.ellipse(r() * 512, 8 + r() * 52, 10 + r() * 34, 4 + r() * 10, 0, 0, TAU); c.fill(); }
    // keep the tile seamless: fade the horizontal ends
  }, [6, 1]);
}

export interface IslandOpts { seed?: number }
export class Island {
  readonly group = new THREE.Group();
  readonly kit: ExteriorKit;
  readonly world = new THREE.Group();
  readonly props: Prop[] = [];
  readonly boats: { p: BoatProp; x: number; z: number; yaw: number; lane: number }[] = [];
  readonly gulls: { p: Prop; r: number; h: number; w: number; ph: number; cx: number; cz: number }[] = [];
  readonly billboards: { p: Prop; at: THREE.Vector3; kind: BillKind }[] = [];
  readonly esb: ReturnType<typeof empireState>;
  readonly liberty: ReturnType<typeof liberty>;
  readonly ferryProp: Prop;
  /** world centre of the giant nutmeg (at t = 0) */
  readonly nutmegAt: THREE.Vector3;
  /** world anchor where Liberty stands, the tip of the Empire State Building, the pier foot and the traffic light */
  readonly anchors: { liberty: THREE.Vector3; esbTop: THREE.Vector3; pier: THREE.Vector3; trafficLight: THREE.Vector3 };
  private foamMeshes: THREE.Mesh[] = [];
  private foamTex: THREE.CanvasTexture;
  private reef: THREE.Group[] = [];
  private sparkleCam = new THREE.Vector3();

  constructor(o: IslandOpts = {}) {
    const G = this.group;
    const r = rng((o.seed ?? 1) * 313 + 17);
    this.kit = new ExteriorKit({
      atmosphere: RUN_SKY,
      ocean: { radius: 520, level: 0, height: 0.5, wavelength: 12, choppy: 0.3, windDeg: 65, speed: 0.55, glitter: 0.7, foam: 0.45, seeThrough: 0.6, ripples: 1.0, caustics: 0.5, seed: 4 },
    });
    G.add(this.kit.group);
    // the ink pass sees a flat water plane (no wave-crest outlines out to the horizon)
    this.kit.ocean!.mesh.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0), side: THREE.DoubleSide, fog: false });
    G.add(this.world);

    // ---- reef patch layout first (the seabed darkens under each patch so the reefs read as reef flats)
    const reefs: { x: number; z: number; R: number; a: number; d: number; sc: number }[] = [];
    {
      const rr = rng(21);
      for (let tries = 0; tries < 1600 && reefs.length < 95; tries++) {
        const a = rr() * TAU, d = 2.6 + Math.pow(rr(), 0.8) * 22, Rr = shoreR(a) + d; const x = Math.cos(a) * Rr, z = Math.sin(a) * Rr;
        if (z > 12 && Math.abs(x + 9 + (z - 19) * -0.36) < 5.5) continue; // keep the boat lane clear
        if (reefs.some((q) => Math.hypot(q.x - x, q.z - z) < 3.4)) continue;
        reefs.push({ x, z, R: 1.7 + rr() * 1.3, a, d, sc: 1.0 + rr() * 0.8 });
      }
    }
    // ---- terrain + seabed: one polar mesh, island top / beach / shallows / reef flats; vertex colours
    {
      const NA = 220; const rings: number[] = [];
      for (let i = 0; i <= 90; i++) rings.push(i < 60 ? i * 0.5 : 30 + (i - 60) * (i - 60) * 0.55 + (i - 60) * 1.0);
      const pos: number[] = [], col: number[] = [], idx: number[] = [];
      const cGrass = new THREE.Color('#6cbf45'), cGrass2 = new THREE.Color('#4da63a'), cSand = new THREE.Color('#f6e4a6'), cWet = new THREE.Color('#e0cf8e'), cSea = new THREE.Color('#e8e2a8'), cSea2 = new THREE.Color('#62c8a8'), cDeep = new THREE.Color('#2a9aa8'), cReef = new THREE.Color('#2c8f84');
      const tc = new THREE.Color();
      const nz = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 0.7 + Math.sin(z * 0.5) * 2) + 0.25 * Math.sin(z * 0.9 - x * 0.4 + 1.3);
      for (let j = 0; j < rings.length; j++) for (let i = 0; i < NA; i++) {
        const a = (i / NA) * TAU, rr = rings[j], d = rr - shoreR(a);
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr; const bump = (rr > 3 && d < -1 ? 0.06 * Math.sin(x * 0.8) * Math.sin(z * 0.9) : 0);
        const y = j === 0 || d > 9 ? (d > 9 ? -1.7 : islandH(d)) : islandH(d) + bump;
        pos.push(x, y, z);
        if (d < -3.0) tc.copy(cGrass).lerp(cGrass2, nz(x, z));
        else if (d < -0.3) tc.copy(cGrass).lerp(cGrass2, nz(x, z)).lerp(cSand, sm(-3.0, -0.6, d));
        else if (d < 0.8) tc.copy(cSand).lerp(cWet, sm(-0.2, 0.8, d));
        else tc.copy(cWet).lerp(cSea, sm(0.5, 2.0, d)).lerp(cSea2, sm(2.5, 8, d) * (0.5 + 0.5 * nz(x * 2, z * 2))).lerp(cDeep, sm(9, 30, d));
        if (d > 1.0) { let m = 0; for (const q of reefs) { const dd = ((x - q.x) ** 2 + (z - q.z) ** 2) / ((q.R * q.sc * 1.5) ** 2); if (dd < 1.6) m = Math.max(m, 1 - dd / 1.6); } if (m > 0) tc.lerp(cReef, Math.min(1, m * 1.1)); }
        col.push(tc.r, tc.g, tc.b);
      }
      for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < NA; i++) { const a = j * NA + i, b = j * NA + (i + 1) % NA, c2 = (j + 1) * NA + i, d2 = (j + 1) * NA + (i + 1) % NA; idx.push(a, b, c2, b, d2, c2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); m.receiveShadow = true; m.castShadow = false;
      // under water the ink pass would draw the sea floor through the translucent surface: leave it ink-free
      m.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
      this.world.add(m);
    }
    // ---- the plaza (asphalt with a ring road) on the island top, framed by a stone kerb
    {
      const tex = plazaTexture();
      const g = new THREE.CircleGeometry(11.4, 64); g.rotateX(-HP);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })); m.position.y = 0.665; m.receiveShadow = true; this.world.add(m);
      const kerb = new THREE.Mesh(new THREE.TorusGeometry(11.4, 0.2, 6, 72), new THREE.MeshStandardMaterial({ color: '#d8d2c0', roughness: 0.8 })); kerb.rotation.x = HP; kerb.position.y = 0.66; kerb.scale.set(1, 1, 1.4); this.world.add(kerb);
    }
    // ---- the reef: colourful clusters on the sea floor around the island, visible through the water
    {
      const rr = rng(23);
      reefs.forEach((q, n) => { const cc = coralCluster(n * 3 + 1, q.R); cc.position.set(q.x, islandH(q.d) - 0.03, q.z); cc.rotation.y = rr() * TAU; cc.scale.setScalar(q.sc); this.world.add(cc); this.reef.push(cc); });
      // a few seabed boulders
      for (let i = 0; i < 18; i++) { const a = rr() * TAU, d = 3 + rr() * 14, R = shoreR(a) + d; const s = 0.35 + rr() * 0.6; const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), new THREE.MeshStandardMaterial({ color: new THREE.Color('#8f9a8e').offsetHSL(0, 0, (rr() - 0.5) * 0.1), roughness: 0.95, flatShading: true })); m.position.set(Math.cos(a) * R, islandH(d) + s * 0.2, Math.sin(a) * R); m.scale.y = 0.65; this.world.add(m); }
    }
    // ---- shoreline foam: soft white ribbons that breathe in and out around the beach
    {
      this.foamTex = foamTexture();
      for (let k = 0; k < 2; k++) {
        const pos: number[] = [], uv: number[] = [], idx: number[] = []; const NA = 180;
        for (let i = 0; i <= NA; i++) { const a = (i / NA) * TAU; for (let s = 0; s < 2; s++) { const R = shoreR(a) + (s ? 1.9 : 0.1); pos.push(Math.cos(a) * R, 0, Math.sin(a) * R); uv.push(i / NA, s); } }
        for (let i = 0; i < NA; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        const tex = this.foamTex.clone(); tex.needsUpdate = true; tex.repeat.set(5 + k * 2, 1);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9, color: '#ffffff', side: THREE.DoubleSide }));
        m.renderOrder = 4; m.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.userData.k = k; m.frustumCulled = false;
        this.world.add(m); this.foamMeshes.push(m);
      }
    }

    // ---- the city, absurdly packed
    this.esb = empireState(); this.esb.group.position.copy(ISL.esb); this.add(this.esb);
    const blocks: [number, number, number, number, number, string, string, string, 'flat' | 'step' | 'water' | 'dome' | 'spire', string?][] = [
      [-8.4, -5.6, 6.0, 6.0, 25, '#8fd0c8', '#5a9c96', '#4a7a78', 'step'],
      [8.0, -6.2, 6.4, 6.0, 31, '#e08a63', '#aa5a3e', '#8a4a34', 'water'],
      [-10.2, 0.6, 5.0, 5.2, 13.2, '#f6dc8c', '#c8a85a', '#a8884a', 'flat'],
      [10.6, -0.8, 4.8, 5.0, 17.6, '#c3b0ee', '#8a78bc', '#6a5a9a', 'dome', '#44b5a0'],
      [-3.8, -8.2, 4.6, 4.6, 38.5, '#a9cff0', '#4c7eb0', '#3a6a98', 'spire'],
      [4.6, -9.0, 4.4, 4.4, 28, '#f4b7c4', '#c07a8a', '#9a5a6a', 'step'],
      [-3.2, 5.0, 5.4, 4.4, 8.8, '#f7a8bb', '#c47084', '#9a5468', 'flat'],
      [3.0, 6.0, 4.6, 3.8, 7.0, '#9fe0b4', '#5fa87a', '#4a8a62', 'flat'],
    ];
    blocks.forEach(([x, z, w, d, h, wall, pier, roof, top, accent], i) => {
      const b = skyscraper({ w, d, h, wall, pier, roof, top, accent, seed: i + 3, sign: i === 6 ? { text: 'BANK OF SPICE', col: '#ffd84a', bg: '#4a0a18' } : i === 7 ? { text: 'PIZZA', col: '#ff9ad0', bg: '#1a1228' } : undefined });
      b.group.position.set(x, 0.62, z); b.group.rotation.y = (i % 3 - 1) * 0.06; this.add(b);
    });
    // glowing billboards on legs (physical signs)
    const bills: { x: number; z: number; ry: number; o: Parameters<typeof billboard>[0]; kind: BillKind }[] = [
      { x: -8.6, z: 8.6, ry: 0.38, kind: 'wallst', o: { w: 8.0, h: 4.0, kind: 'wallst', leg: 6.2, neon: '#ff4fa0', phase: 0 } },
      { x: -1.6, z: 10.8, ry: 0.1, kind: 'nutmeg', o: { w: 6.8, h: 3.4, kind: 'nutmeg', leg: 3.2, neon: '#c8ff3a', phase: 1.3 } },
      { x: -11.2, z: -2.6, ry: 0.55, kind: 'dollars', o: { w: 4.2, h: 4.2, kind: 'dollars', leg: 5.0, neon: '#fff08a', phase: 2.1 } },
      { x: 5.0, z: 2.2, ry: 0.0, kind: 'ticker', o: { w: 8.0, h: 1.3, kind: 'ticker', leg: 5.6, neon: '#38e8ff', phase: 0.4 } },
      { x: -1.0, z: -11.6, ry: 0.0, kind: 'bank', o: { w: 4.2, h: 2.0, kind: 'bank', leg: 12.0, neon: '#ffd84a', phase: 3.0 } },
    ];
    this.billboards = [];
    for (const b of bills) { const p = billboard(b.o); p.group.position.set(b.x, 0.62, b.z); p.group.rotation.y = b.ry; this.add(p); this.billboards.push({ p, at: V(b.x, 0.62, b.z), kind: b.kind }); }
    // neon signs on the building fronts + the hot dog cart + a few street lamps
    const neons: [string, string, number, number, number, number, number][] = [['PIZZA', '#ff5fa2', -4.4, 3.0, 9.1, 0.0, 1.9], ['BAR', '#38e8ff', 2.9, 3.4, 9.35, 0.0, 1.3], ['OPEN 24H', '#b6ff3a', -10.2, 5.4, 3.3, 0.35, 2.4], ['NYC', '#ffd23a', 10.6, 7.6, 1.6, -0.3, 2.0]];
    for (const [t, c, x, y, z, ry, w] of neons) { const n = neonSign(t, c, w, w * 0.34); n.group.position.set(x, y, z); n.group.rotation.y = ry; this.add(n); }
    const cart = hotDogCart(); cart.group.position.set(-0.8, 0.66, 8.3); cart.group.rotation.y = 0.3; cart.group.scale.setScalar(1.15); this.add(cart);
    // Liberty at the front right, holding the giant golden nutmeg
    this.liberty = liberty(); this.liberty.group.position.copy(ISL.liberty.at); this.liberty.group.scale.setScalar(ISL.liberty.scale); this.liberty.group.rotation.y = ISL.liberty.ry; this.add(this.liberty);
    this.nutmegAt = this.liberty.nutmegAt.clone().multiplyScalar(ISL.liberty.scale).applyAxisAngle(V(0, 1, 0), ISL.liberty.ry).add(ISL.liberty.at);
    ISL.nutmeg.copy(this.nutmegAt);
    // palms squeezed between everything
    const palms: [number, number, number, number][] = [[-12.0, 3.6, 7.5, 0.7], [-6.0, 9.6, 6.2, 0.5], [12.6, -2.4, 8.0, 0.6], [1.6, 11.6, 6.0, 0.6], [11.0, -5.6, 9.0, 0.5], [-6.6, -9.6, 8.5, 0.6], [0.5, -9.8, 7.5, 0.4], [-2.2, 3.6, 6.0, 0.4], [4.6, 11.2, 5.4, 0.7], [-12.4, -3.4, 7.2, 0.6], [-13.0, 7.0, 5.6, 0.7]];
    palms.forEach(([x, z, h, l], i) => { const p = palm(i + 2, h, l); const y = islandH(Math.hypot(x, z) - shoreR(Math.atan2(z, x))); p.group.position.set(x, Math.max(0.62, y), z); this.add(p); });

    // ---- the pier and the boat traffic jam
    {
      const P = new Parts(); P.ao = null;
      const pr = ISL.pier;
      for (let i = 0; i < 9; i++) P.box(3.4, 0.14, 0.72, i % 2 ? '#b98652' : '#a8774a', 'paint', { p: [pr.x, 0.42, pr.z - 0.2 - i * 0.74 + 4.2] }, 0.015);
      for (const sx of [-1.8, 1.8]) for (let i = 0; i < 5; i++) { P.cyl(0.11, 0.13, 1.5, '#6a4a2e', 'darkwood', { p: [pr.x + sx, -0.2, pr.z + 4.0 - i * 1.6] }, 8); }
      P.rod([pr.x - 1.8, 1.0, pr.z + 4.0], [pr.x - 1.8, 1.0, pr.z - 2.4], 0.045, '#e8dcc0', 'paint', 5);
      P.rod([pr.x + 1.8, 1.0, pr.z + 4.0], [pr.x + 1.8, 1.0, pr.z - 2.4], 0.045, '#e8dcc0', 'paint', 5);
      this.world.add(P.build());
      const toll = neonSign('TOLL: 1 NUTMEG', '#ffcf3a', 2.4, 0.55); toll.group.position.set(pr.x, 2.4, pr.z + 3.2); this.add(toll);
      const pole = new Parts(); pole.ao = null; pole.rod([pr.x - 1.2, 0.4, pr.z + 3.2], [pr.x - 1.2, 2.9, pr.z + 3.2], 0.05, '#4a4858', 'iron', 6); pole.rod([pr.x + 1.2, 0.4, pr.z + 3.2], [pr.x + 1.2, 2.9, pr.z + 3.2], 0.05, '#4a4858', 'iron', 6); this.world.add(pole.build());
    }
    const L = ISL.lane; const sideV = V(-L.dir.z, 0, L.dir.x);
    let bi = 0;
    for (let lane = 0; lane < 2; lane++) for (let i = 0; i < 7; i++) {
      if (lane === 1 && i === 6) continue;
      const off = (lane ? 1 : -1) * L.gap * 0.5 + (lane ? 0.0 : 0.0);
      const s = i * L.spacing + (lane ? L.spacing * 0.5 : 0);
      const p = L.start.clone().addScaledVector(L.dir, s).addScaledVector(sideV, off);
      const jitter = (r() - 0.5) * 0.16 + (bi === 4 ? 0.5 : 0); // one boat trying to cut in
      const yaw = Math.atan2(-L.dir.z, -L.dir.x) + jitter; // boat +x = bow; heads towards the pier (-dir)
      const b = yellowBoat(bi + 1); b.group.position.set(p.x, 0, p.z); b.group.scale.setScalar(1.12); this.add(b);
      this.boats.push({ p: b, x: p.x, z: p.z, yaw, lane }); bi++;
    }
    // traffic-light buoy at the head of the queue + a row of orange lane floats
    const tb = trafficBuoy(); tb.group.position.set(L.start.x + sideV.x * 0 - 1.0, 0.5, L.start.z - 3.2); this.add(tb); this.anchors = { liberty: ISL.liberty.at.clone(), esbTop: V(0, 52.4, -1.5), pier: ISL.pier.clone(), trafficLight: V(tb.group.position.x, 3.6, tb.group.position.z) };
    this.trafficBuoyProp = tb;
    {
      const fl = new THREE.Group();
      const fm = new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.5 });
      for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), fm); const p = L.start.clone().addScaledVector(L.dir, i * 2.6 - 1.0); m.position.set(p.x, 0, p.z); m.userData.p = p; fl.add(m); }
      this.laneFloats = fl; this.world.add(fl);
    }
    // ---- the ferry crossing behind the island, and the gulls
    this.ferryProp = ferry(); this.add(this.ferryProp);
    for (let i = 0; i < 7; i++) { const sg = seagull(i + 1); this.add(sg); this.gulls.push({ p: sg, r: 9 + (i % 4) * 5, h: 16 + (i % 3) * 7 + r() * 5, w: (i % 2 ? 1 : -1) * (0.22 + r() * 0.08), ph: r() * TAU, cx: (i % 3 - 1) * 2, cz: -1 }); }
    // a gull standing on the antenna and on the nutmeg torch cup
    const perch = seagull(11); perch.group.position.set(0.0, 52.55, -1.5); perch.group.scale.setScalar(2.2); this.perched = [perch]; this.world.add(perch.group);
    this.props.push(perch);
    G.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh && me.castShadow === undefined) me.castShadow = false; });
    void this.sparkleCam;
  }
  trafficBuoyProp!: Prop;
  private perched: Prop[] = [];
  private laneFloats!: THREE.Group;
  private add(p: Prop) { this.world.add(p.group); this.props.push(p); }

  // ---------------------------------------------------------------------------------------------------------- per frame
  /** advance everything to film time t (waves, bobbing boats, foam, glow, gulls, ferry, sparkles, sky) */
  update(t: number, camera: THREE.PerspectiveCamera) {
    this.kit.update(t, camera);
    const oc = this.kit.ocean!;
    for (const p of this.props) p.update(t, camera);
    for (const b of this.boats) {
      const hx = Math.cos(b.yaw), hz = -Math.sin(b.yaw);
      const wob = oc.floatPose(b.x, b.z, t, hx, hz, 4.2, 1.8);
      b.p.group.position.set(b.x, wob.y + 0.02, b.z);
      b.p.group.rotation.set(0, 0, 0);
      b.p.group.rotation.order = 'YXZ'; b.p.group.rotation.y = b.yaw; b.p.group.rotation.z = wob.pitch * 1.0 + 0.012 * Math.sin(t * 1.7 + b.x); b.p.group.rotation.x = wob.roll * 1.0;
    }
    for (const f of this.laneFloats.children) { const p = f.userData.p as THREE.Vector3; f.position.y = oc.heightAt(p.x, p.z, t) + 0.05; }
    this.trafficBuoyProp.group.position.y = 0.5 + oc.heightAt(this.trafficBuoyProp.group.position.x, this.trafficBuoyProp.group.position.z, t) * 0.8;
    // ferry: one slow crossing behind the island, a pure function of t
    const fx = ((12 + (t - 40) * 1.7 + 95) % 190 + 190) % 190 - 95; this.ferryProp.group.position.set(fx, oc.heightAt(fx, -34, t) + 0.15, -34); this.ferryProp.group.rotation.y = 0; this.ferryProp.group.rotation.z = 0.02 * Math.sin(t * 0.9);
    // gulls circle the towers
    for (const g of this.gulls) {
      const a = g.ph + t * g.w; const x = g.cx + Math.cos(a) * g.r, z = g.cz + Math.sin(a) * g.r * 0.8;
      g.p.group.position.set(x, g.h + 0.6 * Math.sin(t * 1.3 + g.ph), z);
      const vx = -Math.sin(a) * Math.sign(g.w), vz = Math.cos(a) * 0.8 * Math.sign(g.w);
      g.p.group.rotation.set(0, Math.atan2(-vz, vx), 0); g.p.group.rotation.x = -0.25 * Math.sign(g.w);
    }
    // shoreline foam breathes in and out and slides along the beach
    for (const m of this.foamMeshes) { const k = m.userData.k as number; const br = Math.sin(t * 0.9 + k * 2.1); m.position.y = 0.17 + 0.01 * k; m.scale.set(1 + 0.012 * br, 1, 1 + 0.012 * br); (m.material as THREE.MeshBasicMaterial).opacity = 0.62 + 0.3 * (0.5 + 0.5 * br); const tx = (m.material as THREE.MeshBasicMaterial).map!; tx.offset.x = t * (0.011 + 0.007 * k); }
    this.world.updateMatrixWorld(true);
  }
  /** point the scene's lights at the tropical afternoon (shadow box of half-size `shadow` m around `focus`) */
  light(hemi: THREE.HemisphereLight, key: THREE.DirectionalLight, fog: THREE.FogExp2, focus: THREE.Vector3, shadow = 48) {
    this.kit.env.applyLights(hemi, key, focus, shadow);
    this.kit.env.applyFog(fog);
  }
  grade() { return this.kit.env.gradeFor(); }
  clear() { return this.kit.env.horizonColour(); }
  /** world position of the boat `i` at film time t (for follow cameras) */
  boatAt(i: number, t: number) { const b = this.boats[i]; return V(b.x, this.kit.ocean!.heightAt(b.x, b.z, t), b.z); }
  /** camera preset by name at u seconds into the shot */
  cam(name: keyof typeof ISLAND_CAMS, u: number): CamState { return ISLAND_CAMS[name].rig(u, this); }
}
