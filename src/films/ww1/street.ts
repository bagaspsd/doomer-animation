// 1914 SARAJEVO STREET SET for the "wrong turn" Short: a grounded, cel-shaded 3D early-1900s street in warm afternoon sun.
//
//   import { Street, ST, STREET_CAMS } from './street';
//   const street = new Street({ placeholders: true });            // build once (after bindKit(materials), installToonLighting())
//   street.plan('real', 12.0);                                     // the stall timeline starts (the car appears) at film time 12.0 s
//   street.plan('alt', 40.0);                                      // the motorcade passes from film time 40.0 s
//   scene.add(street.group);  core.collect(scene);                 // collect AFTER everything (cast included) is built
//   per frame:  street.update(t, camera);  street.light(rig.hemi, rig.key, rig.fog, focusPoint);
//
// WORLD (metres, +y up, right-handed; the camera mostly looks towards -z):
//   the avenue ("Appel Quay": a riverside road) runs along x, its carriageway z in [-5, 5]; north pavement z in [-8,-5] with the town houses behind
//   (front plane z = -8); south pavement z in [5, 8.2] with plane trees, lamps and the river embankment parapet; the river beyond.
//   The side street ("Franz Josef Strasse") leaves the avenue to the NORTH at x in [10.5, 17.5] (pavements to 8.5 / 19.5), going away along -z.
//   The CAFE is the corner house on the north-east corner: facade z = -8, x in [19.5, 31.5], awning + terrace in front, side wing on the side street.
//   Traffic drives on the right: eastbound (+x) cars use the south lane z = +2.4, the wrong turn is a LEFT turn across the avenue into the side street.
import * as THREE from 'three';
import { ATMOS, AtmosphereSpec, ExteriorKit } from '../../engine/kit/exteriors';
import { CamState } from '../../engine/kit/camera';
import { materials, mesh as kitMesh } from '../../engine/kit/materials';
import { Parts } from '../../engine/kit/props';
import { easeInOutCubic, easeInOutSine, easeOutCubic, lerp, remap, rng } from '../../engine/util';
import { archMats, awningMesh, building, BuildingOpts, signBoard } from './street_arch';
import { Car, CAR_LOOKS, CarPose } from './street_car';
import { Plume, ShotFlashFx } from './street_fx';
import { Bunting, buildSignpost, Cobbles, FlagCloth, gasLampParts, hills, minaret, planeTree, cafeTerrace, streetClutter } from './street_world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2;

// ------------------------------------------------------------------------------------------------ the coordinates (the contract)
export const ST = {
  /** carriageway of the avenue */
  avenue: { z0: -5, z1: 5, laneEast: 2.4, laneWest: -2.4 },
  /** the side street (Franz Josef Strasse): carriageway x in [x0, x1], pavements 2 m each side, runs towards -z */
  side: { x0: 10.5, x1: 17.5, cx: 14, laneSouthbound: 15.6, laneNorthbound: 12.4, zEnd: -70 },
  /** where the Archduke's car stalls: car origin (middle of the wheelbase), heading -z (towards the camera's "away"), driver's side (right) faces +x = the cafe pavement */
  stall: V(15.4, 0, -7.6),
  /** Gavrilo Princip's spot on the pavement corner by the cafe, facing -x (towards the car); he stares at the avenue / empty street in the alt timeline */
  princip: V(18.6, 0, -6.5),
  /** the front of the cafe: facade plane z = -8 from x = 19.5 to 31.5; door at x = 25.5 (local 6); awning out to z = -5.4; terrace tables below */
  cafe: { x0: 19.5, x1: 31.5, z: -8, door: V(25.5, 0, -8), awningOut: 2.6, tables: [[23.2, -6.2], [25.7, -6.3], [28.2, -6.1], [30.5, -6.4]] as [number, number][] },
  /** the signpost at the kerb corner where the choice is made (post foot); the top rotates about +y */
  sign: V(9.9, 0, -5.7),
  /** the wrong turn: a left arc of radius turnR from the east lane into the side street's southbound lane */
  turn: { xs: 10.4, R: 5.2 },
  /** time traveler / extras: positions only (people are drawn by another agent); y = 0 pavement level is 0.16 */
  bystanders: [
    { id: 'b1', at: V(4.5, 0.16, -6.4), face: HP * 0 + Math.PI }, // west pavement, watching the road
    { id: 'b2', at: V(21.2, 0.16, -5.7), face: Math.PI }, // by the cafe corner window
    { id: 'b3', at: V(24.4, 0.16, -4.9), face: Math.PI },
    { id: 'b4', at: V(-6, 0.16, -6.6), face: Math.PI },
    { id: 'b5', at: V(13.4, 0.16, 6.2), face: 0 }, // south pavement, opposite the mouth of the side street
    { id: 'b6', at: V(9.0, 0.16, -11), face: HP }, // in the side street, west pavement
    { id: 'b7', at: V(18.4, 0.16, -13), face: -HP },
    { id: 'b8', at: V(-14, 0.16, 6.3), face: 0 },
  ],
  /** the Time Traveler Host's suggested spot to spin the sign (beside the post, on the avenue pavement) */
  hostAtSign: V(8.5, 0.16, -4.6),
} as const;

/** the whole look in one spec: Sarajevo, a June afternoon, a warm low-ish sun from the south-south-west */
export const SARAJEVO_SKY: AtmosphereSpec = {
  ...ATMOS.golden,
  zenith: '#3f88dc', mid: '#8fc4ee', horizon: '#ffe3b2', below: '#9fc2da', horizonWidth: 0.34,
  sun: { az: -22, el: 37, col: '#fff0c8', size: 0.04, glow: 1.0, rays: 0.5 },
  cloud: { cover: 0.34, scale: 2.1, lit: '#fff8ea', mid: '#ffe8d4', shade: '#a9bde0', high: 0.5, speed: 0.01 },
  haze: { density: 0.0021 },
  light: { key: '#ffe6b8', keyI: 2.7, hemiSky: '#bcd6f6', hemiGround: '#d9b48a', hemiI: 1.3 },
  grade: { exposure: 0.96, sat: 1.0, contrast: 1.05, lift: 0.05, warm: 0.008 },
};

// ------------------------------------------------------------------------------------------------ the car timelines
export type CarKind = 'real' | 'alt';
export type CarSlot = 0 | 1 | 2; // 0 lead police car, 1 the Archduke's car (the hero), 2 the rear car
export interface CarState extends CarPose {
  speed: number; // m/s
  accel: number;
  /** 'rolling' | 'braking' | 'sputtering' | 'stalled' (the real timeline) | 'cruising' (alt) */
  engine: 'rolling' | 'braking' | 'sputtering' | 'stalled' | 'cruising';
  /** 0..1 how hard the engine shakes right now */
  shake: number;
  /** seconds since this timeline's t0 */
  s: number;
  /** ground position of the car origin and its heading (unit vector in xz) */
  pos: THREE.Vector3; dir: THREE.Vector3;
}
/** speed key: [seconds, m/s]; speed blends with a smoothstep between keys, distance is its exact integral (pure function of s) */
const REAL_KEYS: [number, number][] = [
  [0, 7.0], [5.2, 6.6], [6.4, 4.4], [7.8, 3.9], // roll along, brake into the turn, through the arc
  [8.4, 2.3], [8.75, 3.4], [9.15, 1.5], [9.5, 2.2], [9.95, 0.5], [10.35, 0.0], // the sputtering: cough, lurch, cough, lurch, die
];
const REAL = { xStart: -34, sSputter0: 8.3, sStop: 10.35, sMax: 18 };
function speedTable(keys: [number, number][]) {
  const cum: number[] = [0];
  for (let i = 1; i < keys.length; i++) cum.push(cum[i - 1] + (keys[i][0] - keys[i - 1][0]) * (keys[i - 1][1] + keys[i][1]) / 2);
  return cum;
}
const SM = (u: number) => u * u * (3 - 2 * u);
function speedAt(keys: [number, number][], s: number) {
  if (s <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (s <= keys[i][0]) { const u = (s - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]); return lerp(keys[i - 1][1], keys[i][1], SM(u)); }
  return keys[keys.length - 1][1];
}
function distAt(keys: [number, number][], cum: number[], s: number) {
  if (s <= keys[0][0]) return keys[0][1] * (s - keys[0][0]);
  for (let i = 1; i < keys.length; i++) if (s <= keys[i][0]) {
    const h = keys[i][0] - keys[i - 1][0], u = (s - keys[i - 1][0]) / h, a = keys[i - 1][1], b = keys[i][1];
    return cum[i - 1] + h * (a * u + (b - a) * (u * u * u - u * u * u * u / 2));
  }
  return cum[keys.length - 1] + keys[keys.length - 1][1] * (s - keys[keys.length - 1][0]);
}
const REAL_CUM = speedTable(REAL_KEYS);
const ARC_LEN = (Math.PI / 2) * ST.turn.R;
const STRAIGHT1 = ST.turn.xs - REAL.xStart;
const STRAIGHT2 = (ST.avenue.laneEast - ST.turn.R) - ST.stall.z; // from the end of the arc (z = 2.4 - R) to the stall (z < that)
const L_TOTAL = STRAIGHT1 + ARC_LEN + Math.abs(STRAIGHT2);
const L_SCALE = L_TOTAL / REAL_CUM[REAL_CUM.length - 1]; // speeds are scaled so the car stops exactly at the stall spot

/** pure function: the Archduke's car on the stall timeline, s seconds after the timeline's t0 */
export function realCarState(s: number): CarState {
  const sc = L_SCALE;
  const L = Math.min(L_TOTAL, distAt(REAL_KEYS, REAL_CUM, Math.max(0, s)) * sc);
  const v = (s > REAL.sStop ? 0 : speedAt(REAL_KEYS, Math.max(0, s))) * sc;
  const a = (speedAt(REAL_KEYS, s + 0.02) - speedAt(REAL_KEYS, s - 0.02)) * sc / 0.04;
  const z0 = ST.avenue.laneEast, R = ST.turn.R, xs = ST.turn.xs;
  let x: number, z: number, yaw: number, curv = 0;
  if (L < STRAIGHT1) { x = REAL.xStart + L; z = z0; yaw = HP; }
  else if (L < STRAIGHT1 + ARC_LEN) {
    const phi = (L - STRAIGHT1) / R; // 0..pi/2, turning left
    x = xs + R * Math.sin(phi); z = z0 - R + R * Math.cos(phi); yaw = HP + phi; curv = 1 / R;
  } else { x = xs + R; z = z0 - R - (L - STRAIGHT1 - ARC_LEN); yaw = Math.PI; }
  // the front wheels turn in a little before the arc and straighten a little after it (smoothstep ramps, never a snap)
  const dMax = Math.atan(3.1 / R) * 0.8;
  const rampIn = SM(Math.max(0, Math.min(1, (L - (STRAIGHT1 - 2.2)) / 2.2)));
  const rampOut = SM(Math.max(0, Math.min(1, (L - (STRAIGHT1 + ARC_LEN)) / 2.0)));
  const steer = dMax * (rampIn - rampOut);
  const dir = V(Math.sin(yaw), 0, Math.cos(yaw));
  // engine / shake: idle shiver always, coughs during the sputter, a big shudder at the last cough, then still
  let shake = 0.1;
  let engine: CarState['engine'] = s < 5.0 ? 'rolling' : s < REAL.sSputter0 ? 'braking' : s < REAL.sStop + 0.15 ? 'sputtering' : 'stalled';
  const coughs = [8.45, 8.85, 9.25, 9.65, 10.05, 10.3];
  for (const c of coughs) { const d = s - c; if (d > 0) shake += (c > 10 ? 1.0 : 0.65) * Math.exp(-d * 6.5); }
  if (s > REAL.sSputter0 && s < REAL.sStop) shake += 0.35;
  if (s > REAL.sStop + 0.4) shake = 0.0 + 0.05 * Math.exp(-(s - REAL.sStop) * 0.9);
  const idleHz = s > REAL.sStop + 0.4 ? 0 : 1;
  const ph = s * 38;
  const shx = 0.0045 * shake * Math.sin(ph) * idleHz, shy = 0.006 * shake * Math.sin(ph * 1.31 + 1.1) * idleHz;
  const lat = v * v * curv;
  return {
    x, z, yaw, dist: L, steer,
    bob: 0.012 * Math.sin(L * 7.0) * Math.min(1, v / 5) * (L < STRAIGHT1 + ARC_LEN ? 1 : 0.5) + 0.004 * shake * Math.sin(ph * 0.7),
    pitch: Math.max(-0.03, Math.min(0.04, -a * 0.006)) + 0.012 * shake * Math.sin(ph * 0.5 + 0.7) * idleHz + (s > REAL.sStop ? 0.0 : 0),
    roll: -0.0075 * lat + 0.018 * shake * Math.sin(ph * 0.43),
    shakeX: shx, shakeY: shy,
    speed: v, accel: a, engine, shake, s, pos: V(x, 0, z), dir,
  };
}

/** pure function: the motorcade car `slot` (0 police lead, 1 Archduke, 2 rear) passing straight along the avenue, s seconds after t0 */
export const MOTORCADE = { xStart: -44, speed: 13.5, gap: 9.0 };
export function altCarState(slot: CarSlot, s: number): CarState {
  const v = MOTORCADE.speed;
  const rise = easeOutCubic(Math.min(1, s / 1.2)); // not needed for a path that begins off-screen, kept for a gentle start
  const dist = v * s * (1 - 0.0 * rise) - slot * MOTORCADE.gap;
  const x = MOTORCADE.xStart + dist + 0;
  const z = ST.avenue.laneEast + (slot === 0 ? -0.35 : slot === 2 ? 0.3 : 0.0);
  const ph = s * 31 + slot * 2;
  return {
    x, z, yaw: HP, dist: dist + 60, steer: 0.012 * Math.sin(s * 1.3 + slot),
    bob: 0.016 * Math.sin(ph) + 0.008 * Math.sin(ph * 2.3 + 1), pitch: 0.006 * Math.sin(ph * 0.5 + 0.3), roll: 0.007 * Math.sin(ph * 0.37 + slot),
    shakeX: 0.002 * Math.sin(ph * 1.7), shakeY: 0.004 * Math.sin(ph * 1.2),
    speed: v, accel: 0, engine: 'cruising', shake: 0.15, s, pos: V(x, 0, z), dir: V(1, 0, 0),
  };
}

// ------------------------------------------------------------------------------------------------ the camera presets
/** A camera preset is a pure function of seconds since the shot started (u) -> CamState (fov = vertical degrees; the frame is 9:16). `dur` is the length the move is designed for. */
export interface StreetCam { name: string; dur: number; note: string; rig: (u: number, S: Street) => CamState }
const cs = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, focus: number, aperture = 0.35, roll = 0): CamState => ({ pos, tgt, fov, roll, focus, aperture });
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
const lerpCS = (a: CamState, b: CamState, k: number): CamState => ({ pos: lerpV(a.pos, b.pos, k), tgt: lerpV(a.tgt, b.tgt, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll, b.roll, k), focus: lerp(a.focus, b.focus, k), aperture: lerp(a.aperture, b.aperture, k) });
const cl = (x: number) => Math.max(0, Math.min(1, x));

export const STREET_CAMS: Record<string, StreetCam> = {
  /** 1 wide establishing crane-rise: starts low on the south pavement, rises over the plane trees while pushing towards the cafe corner */
  establishing: {
    name: 'establishing crane rise', dur: 5.5, note: 'starts over the river at (8, 2.8, 16), rises to y = 10.5 at z = 21, push-in (fov 72 -> 56); sun behind the lens',
    rig: (u) => { const k = easeInOutSine(cl(u / 5.5)); return lerpCS(cs(V(8, 2.8, 16), V(14.5, 5.0, -10), 72, 28, 0.15), cs(V(8.5, 10.5, 21), V(14.5, 3.4, -12), 56, 34, 0.15), k); },
  },
  /** 2 tracking pan with the car (stage 'real'): from over the parapet on the river side, slides east with the car and pans to hold it */
  trackCar: {
    name: 'tracking pan with the car', dur: 4.2, note: 'camera over the river parapet at z = 11.8, y = 1.9, slides with the car 3 m behind it (fov 42); the parapet is the foreground; set street.trackT0 = shot start',
    rig: (u, S) => { const c = S.carAt('real', S.trackT0 + u); const e = S.carAt('real', S.trackT0 + Math.min(u + 0.45, 4.2)); return cs(V(c.x - 3.4 - 0.3 * u, 2.1, 11.8), V(e.x + 0.6, 0.95, c.z - 0.2), 42, 11.2, 0.3); },
  },
  /** 3 medium on the stall: from the west pavement of the side street, low, the stalled car with Princip behind it; slow push */
  stallMedium: {
    name: 'stall medium', dur: 3.6, note: 'from the side street 8.5 m north of the car, looking south back at it (front 3/4, sunlit side to the lens); slow push-in; Princip stands left of the car, the cafe corner behind',
    rig: (u) => { const k = easeInOutSine(cl(u / 3.6)); return lerpCS(cs(V(12.4, 1.5, -16.4), V(16.4, 1.2, -7.6), 48, 8.8, 0.3), cs(V(13.2, 1.5, -15.0), V(16.6, 1.25, -7.6), 42, 7.4, 0.3), k); },
  },
  /** 4 over the shoulder of Princip: behind and right of him, looking at the car and the Archduke through the gap */
  principOTS: {
    name: 'Princip over-shoulder', dur: 3.0, note: 'camera 1.4 m behind Princip (east), 0.5 m above his shoulder, looking west at the car; slow creep',
    rig: (u) => { const k = easeInOutSine(cl(u / 3.0)); return lerpCS(cs(V(21.2, 1.66, -5.7), V(15.4, 1.2, -7.6), 42, 6.4, 0.35), cs(V(20.8, 1.62, -5.95), V(15.4, 1.22, -7.6), 40, 4.8, 0.35), k); },
  },
  /** 5 signpost close: camera low and near, looking up at the boards, with the side street behind; the top spins during the shot */
  signClose: {
    name: 'signpost close', dur: 3.4, note: 'camera at (7.0, 1.9, -2.0) -> (7.4, 2.3, -3.0), aims at the boards (y ~ 3); side street + cafe blur behind',
    rig: (u) => { const k = easeInOutSine(cl(u / 3.4)); return lerpCS(cs(V(6.7, 1.7, -1.4), V(9.9, 3.0, -5.7), 46, 5.4, 0.35), cs(V(7.5, 2.2, -2.8), V(9.9, 3.0, -5.7), 36, 3.6, 0.35), k); },
  },
  /** 6 motorcade whip: camera on the south pavement looks west along the empty road, then whip-pans east (0.33 s) to follow the lead car as it passes the mouth */
  motorcadeWhip: {
    name: 'motorcade whip pan', dur: 2.8, note: 'camera fixed over the river parapet at (12.5, 1.7, 9.6); it follows the Archduke\'s car with a 0.16 s lag, so the pan whips as the motorcade crosses x = 12.5 (the lead car at u = 1.05 s, the Archduke car at u = 1.72 s)',
    rig: (u, S) => {
      const lag = 0.16;
      const c = S.carAt('alt', S.whipT0 + u - lag, 1), d = S.carAt('alt', S.whipT0 + u - lag + 0.4, 1);
      const sp = Math.min(1, Math.abs(d.x - c.x) / 9);
      const tgt = V(c.x + 2.0, 0.95, c.z);
      const pos = V(12.5, 1.7, 9.6);
      const ang = Math.atan2(tgt.x - pos.x, -(tgt.z - pos.z));
      const roll = 0.045 * Math.sin(Math.min(Math.PI, Math.abs(ang) * 2.2)) * Math.sign(-ang);
      void sp;
      return cs(pos, tgt, 58, 8, 0.15, roll);
    },
  },
};

// ------------------------------------------------------------------------------------------------ the Street
export interface StreetOpts { placeholders?: boolean; seed?: number }
interface Plan { kind: CarKind; t0: number; plumes: Plume[] }

export class Street {
  readonly group = new THREE.Group();
  readonly kit: ExteriorKit;
  /** [0] lead police car, [1] the Archduke's car (hero; also used on the stall timeline), [2] rear car */
  readonly cars: Car[];
  readonly signpost: ReturnType<typeof buildSignpost>;
  readonly crowdSlots = ST.bystanders;
  /** timelines registered with plan(); the first of each kind is the default for car()/signpost() */
  plans: Plan[] = [];
  /** film time at which the tracking shot starts (set by the demo so STREET_CAMS.trackCar can look up the car) */
  trackT0 = 0;
  t0real = 0;
  /** the alt timeline's t0 (set by plan('alt', t0)) */
  altT0 = 0;
  /** film time at which the motorcade whip shot starts */
  whipT0 = 0;
  /** the spin of the signpost top (pure function of t): angle at t */
  signCfg = { t0: 1e9, dur: 1.6, turns: 1, from: HP, to: 0 };
  private cobbles: Cobbles;
  private flags: FlagCloth[] = [];
  private bunting: Bunting[] = [];
  private lampGlass: THREE.MeshStandardMaterial;
  private flashes: ShotFlashFx[] = [];
  private fx: { update(t: number, cam?: THREE.Camera): void }[] = [];
  private fxGroup = new THREE.Group();
  private placeholders: THREE.Group[] = [];
  private cur: { kind: CarKind; t0: number } | null = null;

  constructor(o: StreetOpts = {}) {
    const A = archMats();
    const G = this.group;
    this.kit = new ExteriorKit({ atmosphere: SARAJEVO_SKY, ocean: false });
    G.add(this.kit.group);
    const r = rng((o.seed ?? 1) * 313 + 17);

    // ---- ground: earth, the road plane (painted stones; real cobbles sit on it near the camera), pavements, kerbs
    const earth = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: '#8a9a68', roughness: 1 }));
    earth.rotation.x = -HP; earth.position.y = -0.06; earth.receiveShadow = true;
    G.add(earth);
    // the far road: a mip-mapped cobble-pattern texture (same palette / stone size as the real cobbles), so the instanced cobbles near the camera blend into it without a seam and nothing aliases in the distance
    const cobTex = (() => {
      const N = 1024, tileM = 4, cvs = document.createElement('canvas'); cvs.width = cvs.height = N;
      const c = cvs.getContext('2d')!, rr = rng(77);
      c.fillStyle = '#4a3e36'; c.fillRect(0, 0, N, N);
      const pal = ['#9a8e7e', '#948774', '#a09484', '#8f8576', '#a3977f', '#8c8272', '#9b9084', '#968a78', '#928a80', '#a0968a'];
      const sz = (0.125 / tileM) * N, rows = Math.round(N / sz), cols = Math.round(N / sz);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = (i + (j % 2) * 0.5) * (N / cols), y = j * (N / rows);
        c.fillStyle = pal[Math.floor(rr() * pal.length)];
        const w = N / cols * 0.88, h = N / rows * 0.86;
        c.beginPath(); c.roundRect(x + 1, y + 1, w, h, 2); c.fill();
        c.fillStyle = 'rgba(255,240,215,0.12)'; c.fillRect(x + 2, y + 2, w - 2, h * 0.4);
        if (x + w > N) { c.fillStyle = pal[Math.floor(rr() * pal.length)]; c.beginPath(); c.roundRect(x - N + 1, y + 1, w, h, 2); c.fill(); }
      }
      const t = new THREE.CanvasTexture(cvs);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
      return { t, tileM };
    })();
    const road = (x0: number, x1: number, z0: number, z1: number, y = 0.0) => {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
      g.rotateX(-HP);
      const tt = cobTex.t.clone(); tt.needsUpdate = true; tt.repeat.set((x1 - x0) / cobTex.tileM, (z1 - z0) / cobTex.tileM);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tt, color: '#a08f7c', roughness: 0.95, metalness: 0, emissive: '#6a5240', emissiveIntensity: 0.4 }));
      m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      m.receiveShadow = true;
      G.add(m);
    };
    road(-90, 90, -5.05, 5.05);
    road(ST.side.x0 - 0.05, ST.side.x1 + 0.05, -88, -4.95);
    const regions = [
      { x0: -14, x1: 44, z0: -5, z1: 5, along: 'x' as const },
      { x0: ST.side.x0, x1: ST.side.x1, z0: -46, z1: -5, along: 'z' as const },
    ];
    this.cobbles = new Cobbles(regions, o.seed ?? 5);
    G.add(this.cobbles.group);
    // manhole covers and a tram-less gutter line
    const iron = new THREE.MeshStandardMaterial({ color: '#3a373f', roughness: 0.6, metalness: 0.4 });
    void iron; // (the manhole discs were removed: a flat dark disc read as a render glitch on the cobbles)
    // pavements: big flagstones; high kerbs
    const pave = materials.stone({ base: '#cbc2b0', scale: 0.32, bump: 1.2 });
    const slab = (x0: number, x1: number, z0: number, z1: number) => {
      const g = new THREE.BoxGeometry(x1 - x0, 0.16, z1 - z0);
      const m = kitMesh(g, pave);
      m.position.set((x0 + x1) / 2, 0.08, (z0 + z1) / 2);
      m.castShadow = true; m.receiveShadow = true;
      G.add(m);
    };
    const S = ST.side;
    slab(-90, S.x0 - 2, -8, -5); slab(S.x0 - 2, S.x0, -70, -5); slab(S.x1, S.x1 + 2, -70, -8); slab(S.x1, 90, -8, -5); slab(-90, 90, 5, 8.2);
    const kerbMat = materials.stone({ base: '#d9d2c4', scale: 0.4 });
    const kerb = (x0: number, x1: number, z0: number, z1: number) => { const m = kitMesh(new THREE.BoxGeometry(x1 - x0, 0.17, z1 - z0), kerbMat); m.position.set((x0 + x1) / 2, 0.085, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true; G.add(m); };
    kerb(-90, S.x0 - 0.0, -5.0 - 0.28, -5.0); kerb(S.x1, 90, -5.0 - 0.28, -5.0); kerb(-90, 90, 5.0, 5.28);
    kerb(S.x0 - 0.28, S.x0, -70, -5.28); kerb(S.x1, S.x1 + 0.28, -70, -5.28);

    // ---- the houses
    const WALLS = ['#e6cc98', '#efe3c8', '#e2b49a', '#d2dabd', '#dbbfb2', '#efdcaa', '#c3d2dc', '#e8d6b0'];
    const TRIMS = ['#f6efdd', '#efe6d0', '#e8dcc0', '#f2e9d6'];
    const SHUT = ['#3f6b52', '#7a3b2a', '#2f4f78', '#4d6a46', '#8a5a2e'];
    const ROOFS = ['#e8b490', '#dca684', '#eebb92', '#d49c7c'];
    let bi = 0;
    const house = (x: number, z: number, rotY: number, w: number, d: number, floors: number, extra: Partial<BuildingOpts> = {}) => {
      const i = bi++;
      const b = building({
        w, d, floors, wall: WALLS[(i * 3 + 1) % WALLS.length], trim: TRIMS[i % TRIMS.length], roofCol: ROOFS[i % ROOFS.length], shutter: SHUT[(i * 2) % SHUT.length],
        seed: i + 3, ground: i % 3 === 1 ? 'plain' : 'shop', balconies: floors >= 4 && i % 2 === 0 ? [2] : floors >= 3 && i % 2 ? [1] : [], roof: i % 3 === 0 ? 'dormer' : 'gable',
        sign: ['APOTHEKE', 'BÄCKEREI', 'DELIKATESSEN', 'BUCHHANDLUNG', 'TABAK', 'KONDITOREI', 'SCHNEIDEREI', 'WEINHANDLUNG'][i % 8], flowerBoxes: i % 2 === 0, ...extra,
      });
      b.position.set(x, 0, z); b.rotation.y = rotY;
      G.add(b);
      return b;
    };
    // west block (facing +z at z = -8): the corner house first (its east wall faces the side street), then westwards
    let x = S.x0 - 2; // 8.5
    const west: [number, number, number][] = [[14, 12, 4], [11, 12, 4], [13, 11, 5], [10, 12, 4], [12, 13, 4], [14, 12, 5], [11, 12, 4], [13, 12, 4], [12, 12, 5], [12, 12, 4]];
    west.forEach(([w, d, f], i) => { x -= w; house(x, -8, 0, w, d, f, { right: i === 0, lod: i > 4, ottoman: i === 2, awningCol: undefined }); });
    // east block: the CAFE, then eastwards
    x = ST.cafe.x0;
    const cafeB = house(x, -8, 0, 12, 13, 4, { ground: 'cafe', left: true, sign: 'KAFFEEHAUS', balconies: [2], roof: 'dormer', ottoman: false, flowerBoxes: true });
    // the cafe's awning, hanging blade sign and lamp bracket (in the cafe building's local frame)
    {
      const PA = new Parts(); PA.ao = null;
      awningMesh(PA, A, 6.0, 11.0, 3.75, 0.95, ST.cafe.awningOut, '#b8372f');
      cafeB.add(PA.build());
      const blade = signBoard(1.1, 0.8, 'CAFÉ', { bg: '#233f31', fg: '#f4de98', border: '#d9b24a', font: 0.5 });
      blade.position.set(0.9, 5.3, 1.1); blade.rotation.y = HP; cafeB.add(blade);
      const blade2 = blade.clone(); blade2.rotation.y = -HP; blade2.position.x = 0.9 - 0.0; blade2.position.z = 1.1; cafeB.add(blade2);
      const PB = new Parts(); PB.ao = null;
      PB.rod([0.9, 5.0, 0.05], [0.9, 5.0, 1.7], 0.025, '#1d1b21', 'iron', 6);
      PB.rod([0.9, 5.9, 0.05], [0.9, 5.9, 1.7], 0.02, '#1d1b21', 'iron', 6);
      PB.rod([0.9, 5.9, 1.7], [0.9, 5.0, 1.7], 0.02, '#1d1b21', 'iron', 6);
      PB.rod([0.9, 5.0, 0.7], [0.9, 5.9, 1.7], 0.012, '#1d1b21', 'iron', 5);
      cafeB.add(PB.build());
    }
    x = ST.cafe.x1;
    const east: [number, number, number][] = [[12, 12, 4], [11, 12, 5], [13, 12, 4], [10, 12, 4], [14, 12, 5], [12, 12, 4], [12, 12, 4], [12, 12, 4], [12, 12, 5]];
    east.forEach(([w, d, f], i) => { house(x, -8, 0, w, d, f, { lod: i > 3 }); x += w; });
    // the side street rows: west row faces +x at x = 8.5, east row faces -x at x = 19.5 (the cafe wing ends at z = -21)
    let zc = -8 - 12;
    [[12, 12, 4], [11, 12, 4], [13, 12, 3], [10, 12, 4], [12, 12, 5], [12, 12, 4]].forEach(([w, d, f], i) => { house(S.x0 - 2, zc, HP, w, d, f, { ground: i % 2 ? 'shop' : 'plain', lod: i > 2 }); zc -= w; });
    zc = -8 - 13;
    [[11, 12, 4], [12, 12, 4], [12, 12, 5], [10, 12, 4], [13, 12, 3], [12, 12, 4]].forEach(([w, d, f], i) => { zc -= w; house(S.x1 + 2, zc, -HP, w, d, f, { ground: i % 2 ? 'plain' : 'shop', lod: i > 2 }); });
    // the building that closes the street, and a minaret behind it
    house(S.x0 - 2, -72, 0, 11, 12, 4, { ground: 'arch', lod: true, sign: undefined });
    const mn = minaret(32); mn.position.set(4, 0, -92); G.add(mn);
    // river side: parapet, trees, lamps, the river, the opposite bank
    const parapetMat = materials.stone({ base: '#bcb4a4', scale: 0.2 });
    const par = kitMesh(new THREE.BoxGeometry(180, 0.7, 0.5), parapetMat); par.position.set(0, 0.55, 8.5); par.castShadow = par.receiveShadow = true; G.add(par);
    const cop = kitMesh(new THREE.BoxGeometry(180, 0.12, 0.7), kerbMat); cop.position.set(0, 0.96, 8.5); cop.castShadow = true; G.add(cop);
    const wall = kitMesh(new THREE.BoxGeometry(180, 3.7, 0.5), parapetMat); wall.position.set(0, -1.7, 8.6); G.add(wall);
    const river = new THREE.Mesh(new THREE.PlaneGeometry(500, 34), new THREE.MeshStandardMaterial({ color: '#3d6b73', roughness: 0.55, metalness: 0.0, envMapIntensity: 0.25 }));
    river.rotation.x = -HP; river.position.set(0, -3.0, 25.5); G.add(river);
    const far = kitMesh(new THREE.BoxGeometry(180, 4.2, 0.6), parapetMat); far.position.set(0, -1.3, 42.2); G.add(far);
    for (let i = 0; i < 9; i++) { const f = building({ w: 11 + (i % 3), d: 8, floors: 3 + (i % 3), wall: WALLS[(i * 5 + 2) % WALLS.length], trim: TRIMS[i % 4], roofCol: ROOFS[i % 4], shutter: SHUT[i % 5], seed: 40 + i, ground: 'plain', roof: 'gable', lod: true, front: true }); f.position.set(-70 + i * 17.5, 1.4, 44); f.rotation.y = Math.PI; G.add(f); }
    // the Latin bridge: a stone arch over the river at x = -34
    {
      const bw = 7.4, z0 = 8.2, z1 = 42.2;
      const sh = new THREE.Shape();
      sh.moveTo(z0, -3.6); sh.lineTo(z1, -3.6); sh.lineTo(z1, 0.35); sh.lineTo(z0, 0.35); sh.closePath();
      const nA = 4, span = (z1 - z0) / nA;
      for (let i = 0; i < nA; i++) { const cz = z0 + span * (i + 0.5), rad = span * 0.42; const h = new THREE.Path(); h.absarc(cz, -3.4, rad, 0, Math.PI, false); h.closePath(); sh.holes.push(h); }
      const g = new THREE.ExtrudeGeometry(sh, { depth: bw, bevelEnabled: false, curveSegments: 20 });
      g.rotateY(-HP); // shape x -> world z... after rotation extrusion runs along x
      const bm = kitMesh(g, parapetMat, { scale: 0.7 });
      bm.position.set(-34 + bw / 2, 0, 0);
      bm.castShadow = bm.receiveShadow = true;
      G.add(bm);
      const deck = kitMesh(new THREE.BoxGeometry(bw, 0.14, z1 - z0), pave); deck.position.set(-34, 0.28, (z0 + z1) / 2); G.add(deck);
      for (const sx of [-1, 1]) { const pr = kitMesh(new THREE.BoxGeometry(0.5, 1.0, z1 - z0), parapetMat); pr.position.set(-34 + sx * (bw / 2 - 0.25), 0.8, (z0 + z1) / 2); pr.castShadow = true; G.add(pr); }
    }
    // trees and lamps
    for (let i = 0; i < 16; i++) { const px = -78 + i * 10.2; if (Math.abs(px + 34) < 5.5 || (px > -2 && px < 28)) continue; const t = planeTree(i + 3, 6.6 + r() * 1.6); t.position.set(px, 0.16, 6.7); t.rotation.y = r() * 6; G.add(t); }
    this.lampGlass = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffcf80', emissiveIntensity: 0.55, roughness: 0.3, vertexColors: true });
    const lampP = new Parts(); gasLampParts(lampP, this.lampGlass);
    const lampG = lampP.build();
    const lamp = (px: number, pz: number, ry = 0) => { const l = lampG.clone(); l.position.set(px, 0.16, pz); l.rotation.y = ry; G.add(l); };
    for (let px = -66; px < 80; px += 14) { if (px > 7 && px < 21) continue; lamp(px, -5.45); }
    for (let px = -59; px < 80; px += 14) lamp(px, 5.45);
    for (let pz = -14; pz > -64; pz -= 13) { lamp(S.x0 - 0.35, pz, 0); lamp(S.x1 + 0.35, pz - 6.5, 0); }
    lamp(19.1, -5.45); lamp(9.2, -5.45);
    // the cafe terrace (round marble tables, bentwood chairs), clutter and the cafe's plants
    G.add(cafeTerrace(ST.cafe.tables, (i) => [[0.35, 3.6], [-1.4, 1.5, 3.3], [0.25, 2.9], [3.7, -1.2]][i]));
    G.add(streetClutter([
      { kind: 'tub', x: 20.6, z: -7.2 }, { kind: 'tub', x: 31.0, z: -7.3 }, { kind: 'menu', x: 22.0, z: -5.3, yaw: 0.3 }, { kind: 'barrel', x: 8.7, z: -9.3 }, { kind: 'crates', x: 8.9, z: -10.7, yaw: 0.2 },
      { kind: 'bench', x: -10, z: 7.3, yaw: 0 }, { kind: 'bench', x: 40, z: 7.3, yaw: 0 }, { kind: 'barrel', x: 36, z: -7.3 }, { kind: 'crates', x: -18, z: -7.2, yaw: 0.5 }, { kind: 'tub', x: 17.9, z: -19 },
    ]));
    // ---- cloth: Habsburg yellow-black, Austrian and Hungarian flags on poles from the balconies, a long banner, bunting across the avenue
    const kinds = ['habsburg', 'austria', 'hungary', 'habsburg', 'bosnia'] as const;
    const poleP = new Parts(); poleP.ao = null;
    const pole = (bx: number, by: number, bz: number, k: number, face: THREE.Vector3 = V(0, 0, 1)) => {
      const dirOut = face.clone().multiplyScalar(1.6).add(V(0, 1.0, 0)).normalize();
      const end = V(bx, by, bz).addScaledVector(dirOut, 2.2);
      poleP.rod([bx, by, bz], [end.x, end.y, end.z], 0.03, '#2a1c12', 'darkwood', 6);
      poleP.sph(0.05, '#d1a54a', 'brass', { p: [end.x, end.y, end.z] }, 8, 6);
      const hoist = dirOut.clone();
      const f = new FlagCloth(V(bx, by, bz).addScaledVector(dirOut, 0.35 + 1.25), hoist, V(1, 0, 0.05).normalize(), 1.9, 1.5 * 0 + 1.25, kinds[k % kinds.length], k * 1.7 + 0.5);
      this.flags.push(f); G.add(f.mesh);
    };
    for (const [bx, by] of [[-2, 11.2], [-28, 12.4], [4.2, 12.4], [-17, 11.4], [-41, 11], [22, 11.8], [28.8, 12.2], [38, 12.4], [52, 11.6], [-54, 12]] as [number, number][]) pole(bx, by - 2.2, -7.85, this.flags.length);
    // tall vertical banners hung from the corner houses
    for (const [bx, by, k] of [[7.2, 15.0, 0], [21.5, 15.5, 3]] as [number, number, number][]) {
      const f = new FlagCloth(V(bx + 1.3, by, -7.7), V(1, 0, 0), V(0, -1, 0.0), 4.2, 1.3, 'banner', 4 + k, 0.1, 0.05);
      f.mesh.material = new THREE.MeshStandardMaterial({ map: (f.mesh.material as THREE.MeshStandardMaterial).map, side: THREE.DoubleSide, roughness: 0.9 });
      this.flags.push(f); G.add(f.mesh);
      poleP.rod([bx - 0.1, by + 0.08, -7.7], [bx + 1.5, by + 0.08, -7.7], 0.03, '#2a1c12', 'darkwood', 6);
    }
    // masts on the river pavement carrying bunting to the houses
    for (const mx of [-12, 26, 54]) { poleP.rod([mx, 0.16, 6.2], [mx, 9.4, 6.2], 0.07, '#e8dec6', 'paint', 8); poleP.sph(0.1, '#d1a54a', 'brass', { p: [mx, 9.5, 6.2] }, 8, 6); }
    G.add(poleP.build());
    const pal = ['#161316', '#f3c316', '#c8102e', '#f6f1e6'];
    for (const [mx, hx] of [[-12, -8], [26, 22], [54, 50]] as [number, number][]) { const b = new Bunting(V(mx, 9.0, 6.2), V(hx, 9.8, -7.7), 1.1, 24, mx, pal); this.bunting.push(b); G.add(b.mesh); }
    // street-name plaque and house numbers: enamel plates on the corner house
    {
      const plate = signBoard(1.3, 0.42, 'FRANZ JOSEF STRASSE', { bg: '#1b3d78', fg: '#f4f0e0', border: '#f4f0e0', font: 0.3 });
      plate.position.set(S.x0 - 2 + 0.07, 3.1, -8 - 1.2); plate.rotation.y = HP; G.add(plate);
      const plate2 = signBoard(1.5, 0.42, 'APPEL KAI', { bg: '#1b3d78', fg: '#f4f0e0', border: '#f4f0e0', font: 0.4 });
      plate2.position.set(ST.cafe.x0 + 0.15, 3.1, -8 + 0.07); G.add(plate2);
    }
    // ---- the signpost
    this.signpost = buildSignpost();
    this.signpost.group.position.copy(ST.sign).add(V(0, 0.16, 0));
    G.add(this.signpost.group);
    // ---- the cars
    this.cars = [new Car(CAR_LOOKS.police), new Car(CAR_LOOKS.archduke), new Car(CAR_LOOKS.rear)];
    for (const c of this.cars) { c.group.visible = false; G.add(c.group); }
    // ---- backdrop and fx
    G.add(hills(3));
    G.add(this.fxGroup);
    if (o.placeholders) this.addPlaceholders();
    G.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh && me.castShadow === undefined) me.castShadow = false; });
  }

  // ---------------------------------------------------------------------------------------------- stand-in figures for stills (the cast agent draws the real people)
  private addPlaceholders() {
    const mk = (h: number, body: string, hat: string | null, hatH = 0.1) => {
      const P = new Parts(); P.ao = null;
      P.cyl(0.19, 0.22, h * 0.42, body, 'cloth', { p: [0, h * 0.5, 0] }, 10);
      P.sph(0.14, '#c9c2b8', 'paint', { p: [0, h * 0.82, 0] }, 10, 8);
      if (hat) P.cyl(0.15, 0.15, hatH, hat, 'cloth', { p: [0, h * 0.82 + 0.15, 0] }, 10);
      P.cyl(0.07, 0.07, h * 0.42, '#2a2630', 'cloth', { p: [-0.09, h * 0.2, 0] }, 6);
      P.cyl(0.07, 0.07, h * 0.42, '#2a2630', 'cloth', { p: [0.09, h * 0.2, 0] }, 6);
      return P.build();
    };
    // seated in the car (child of the sprung body, so they shake with it): driver (right front), Archduke (right rear)
    const arch = this.cars[1];
    const drv = mk(1.15, '#3a3d44', '#1c1c20'); drv.position.copy(arch.anchors.driverSeat).add(V(0, 0.03, 0.05)); arch.sprung.add(drv);
    const ad = mk(1.2, '#2c4a8a', '#e8e3d2', 0.2); ad.position.copy(arch.anchors.archdukeSeat).add(V(0, 0.03, 0)); arch.sprung.add(ad);
    const pr = mk(1.72, '#6a4a32', '#3a3028', 0.06); pr.position.copy(ST.princip); this.group.add(pr);
    this.placeholders.push(drv, ad, pr);
  }

  // ---------------------------------------------------------------------------------------------- the timelines (API)
  /** register a car timeline: 'real' = the stall (the Archduke's car appears at x = -34 at t0, stalls at t0 + 10.35 s), 'alt' = the motorcade crosses x = 12.5 at about t0 + 4.2 s */
  plan(kind: CarKind, t0: number) {
    const plumes: Plume[] = [];
    const wind = V(0.3, 0, 0.12);
    if (kind === 'real') {
      this.t0real = t0;
      const c = this.cars[1];
      const worldAnchor = (l: THREE.Vector3, tb: number) => {
        const st = realCarState(tb - t0);
        const pm = new THREE.Matrix4().compose(V(st.x, 0, st.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), st.yaw), V(1, 1, 1));
        return l.clone().applyMatrix4(pm);
      };
      // exhaust coughs during the sputter: grey soft puffs from the tail pipe, a thicker one at the last cough
      const coughs = [8.45, 8.85, 9.25, 9.65, 10.05, 10.3];
      coughs.forEach((cs_, i) => plumes.push(new Plume({ seed: 20 + i, kind: 'soft', origin: (tb) => worldAnchor(c.anchors.exhaust, tb), count: 5, t0: t0 + cs_, dur: 0.06, life: 1.4, spread: [0.03, 0.03], rise: 0.35, w: [0.24, 0.46], h: [0.2, 0.4], alpha: i > 3 ? 0.5 : 0.36, color: i > 3 ? '#5e5a58' : '#8f8a86', wind: V(0.0, 0, -0.3), grow: 1.5 })));
      // radiator steam after the stall: tall thin wisps from the cap, for a long while
      const cap = worldAnchor(c.anchors.hoodSteam, t0 + REAL.sStop + 1);
      plumes.push(new Plume({ seed: 3, kind: 'tall', origin: cap, count: 26, t0: t0 + REAL.sStop + 0.3, dur: 8, life: 1.3, spread: [0.05, 0.12], rise: 0.4, w: [0.18, 0.32], h: [0.3, 0.5], alpha: 0.16, color: '#f8fafc', wind: V(0, 0, 0) })); // a thin low column between the two heads (Driver x=-0.34, Archduke x=+0.3): both faces stay readable
      // a thin dust haze kicked up at the kerb as the car dies
      plumes.push(new Plume({ seed: 8, kind: 'flat', origin: V(15.4, 0.1, -7.6), count: 6, t0: t0 + 9.9, dur: 0.9, life: 1.6, spread: [1.2, 1.5], rise: 0.12, w: [1.4, 2.4], h: [0.5, 0.9], alpha: 0.14, color: '#d8c9ae', wind: V(0.2, 0, 0), billboard: false, grow: 1.0 }));
    } else {
      this.altT0 = t0;
      // dust behind each speeding car: low flat smears left on the road and tall wisps off the wheels
      for (let slot = 0; slot < 3; slot++) {
        const wheelBack = (tb: number) => { const st = altCarState(slot as CarSlot, tb - t0); return V(st.x - 2.1, 0.12, st.z); };
        plumes.push(new Plume({ seed: 40 + slot, kind: 'tall', origin: wheelBack, count: 46, t0: t0 + 0.3, dur: 7, life: 1.8, spread: [0.2, 0.75], rise: 0.55, w: [0.9, 1.7], h: [0.8, 1.5], alpha: 0.2, color: '#e4d6bb', wind: V(-0.6, 0, 0.1) }));
        plumes.push(new Plume({ seed: 50 + slot, kind: 'flat', origin: wheelBack, count: 30, t0: t0 + 0.3, dur: 7, life: 1.5, spread: [0.2, 0.9], rise: 0.1, w: [1.4, 2.6], h: [0.5, 1.0], alpha: 0.14, color: '#d8c9ae', wind: V(-0.5, 0, 0.1), billboard: false, grow: 0.9 }));
      }
    }
    for (const p of plumes) this.fxGroup.add(p.object);
    this.plans.push({ kind, t0, plumes });
    return this;
  }

  /** pure function: the pose of the car on timeline `kind` at film time t (slot 1 = the Archduke's car; alt also has slots 0 and 2). Uses the first registered plan of that kind unless t0 is given. */
  carAt(kind: CarKind, t: number, slot: CarSlot = 1, t0?: number): CarState {
    const p = this.plans.find((q) => q.kind === kind);
    const base = t0 ?? p?.t0 ?? 0;
    return kind === 'real' ? realCarState(t - base) : altCarState(slot, t - base);
  }
  /** the Archduke's car on the stall timeline */
  car(t: number) { return this.carAt('real', t); }
  /** the motorcade (alt): [lead police car, the Archduke's car, rear car] */
  motorcade(t: number): CarState[] { return [0, 1, 2].map((i) => this.carAt('alt', t, i as CarSlot)); }
  /** world position of a car-local anchor of car `slot` at film time t on timeline `kind` (driverSeat, archdukeSeat, archdukeHead, driverHead, steeringWheel, ...) */
  anchorWorld(kind: CarKind, t: number, slot: CarSlot, name: keyof Car['anchors']): THREE.Vector3 {
    const st = this.carAt(kind, t, slot);
    const m = new THREE.Matrix4().compose(V(st.x, st.bob, st.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), st.yaw), V(1, 1, 1));
    return this.cars[slot].anchors[name].clone().applyMatrix4(m);
  }
  /** pure function: yaw (rad about +y) of the signpost top. Angle 0 = both boards correct (Franz Josef Strasse -> -z into the side street, Cumurija / Latin bridge -> +x along the avenue);
   *  the boards start MIS-SET (angle pi/2: the Cumurija board points into the side street) and the Time Traveler spins the top at signCfg.t0 so it ends at 0 after `turns` extra full turns. */
  signAngle(t: number) {
    const c = this.signCfg;
    const u = Math.min(1, Math.max(0, (t - c.t0) / c.dur));
    if (u <= 0) return c.from;
    const e = easeInOutCubic(u);
    const total = -(c.from - c.to + Math.PI * 2 * c.turns); // negative: spins clockwise seen from above
    const settle = u >= 1 ? 0 : 0;
    const wob = (t - c.t0 > c.dur) ? 0.06 * Math.exp(-(t - c.t0 - c.dur) * 7) * Math.sin((t - c.t0 - c.dur) * 22) : 0;
    return c.from + total * e + settle + wob;
  }
  signpostAngle(t: number) { return this.signAngle(t); }
  /** make the signpost top spin during [t0, t0 + dur] (a full extra turn, eased, ending corrected) */
  spinSign(t0: number, dur = 1.6, turns = 1) { this.signCfg = { ...this.signCfg, t0, dur, turns }; return this; }
  /** a small non-graphic pistol flash + puff of smoke at film time t0 from `from` (default: Princip's raised hand, aimed at the car along -x) */
  shotFlash(t0: number, o: { from?: THREE.Vector3; dir?: THREE.Vector3 } = {}) {
    const ex = this.flashes.find((f) => Math.abs(f.t0 - t0) < 1e-4);
    if (ex) return ex;
    const f = new ShotFlashFx(t0, o.from ?? V(ST.princip.x - 0.55, 1.38, ST.princip.z - 0.12), o.dir ?? V(-1, 0.02, -0.12), this.flashes.length + 1);
    this.flashes.push(f);
    this.fxGroup.add(f.object, f.plume.object);
    return f;
  }

  // ---------------------------------------------------------------------------------------------- per frame
  /** advance everything to film time t (cars, wheels, flags, bunting, smoke, flash, sky) */
  update(t: number, camera: THREE.PerspectiveCamera) {
    this.kit.update(t, camera);
    this.cobbles.cull(camera.position, 26);
    // cars: show the ones of the active plan
    for (const c of this.cars) c.group.visible = false;
    const act = this.plans.filter((p) => (p.kind === 'real' ? t >= p.t0 - 0.05 && t < p.t0 + 40 : t >= p.t0 - 0.05 && t < p.t0 + 8)).sort((a, b) => b.t0 - a.t0)[0];
    this.cur = act ? { kind: act.kind, t0: act.t0 } : null;
    if (act) {
      const slots: CarSlot[] = act.kind === 'real' ? [1] : [0, 1, 2];
      for (const slot of slots) {
        const st = this.carAt(act.kind, t, slot, act.t0);
        const car = this.cars[slot];
        const farX = Math.abs(st.x) > 95;
        car.group.visible = !farX;
        car.pose(st);
      }
    }
    // the signpost top
    this.signpost.top.rotation.y = this.signAngle(t);
    // wind
    this.flags.forEach((f) => f.update(t));
    this.bunting.forEach((b) => b.update(t));
    for (const p of this.plans) for (const pl of p.plumes) pl.update(t, camera);
    for (const f of this.flashes) f.update(t, camera);
    // the lamps are lit softly all afternoon
    this.lampGlass.emissiveIntensity = 0.5;
    this.group.updateMatrixWorld(true);
  }

  /** point the scene's lights at the afternoon atmosphere (shadow box of half-size 26 m around `focus`) */
  light(hemi: THREE.HemisphereLight, key: THREE.DirectionalLight, fog: THREE.FogExp2, focus: THREE.Vector3, shadow = 26) {
    this.kit.env.applyLights(hemi, key, focus, shadow);
    this.kit.env.applyFog(fog);
  }
  /** colour grade hint of the atmosphere */
  grade() { return this.kit.env.gradeFor(); }
  /** colour behind everything (horizon) for Core.view's `clear` */
  clear() { return this.kit.env.horizonColour(); }
  /** show / hide the stand-in figures (they are never part of the delivered set, only for stills) */
  setPlaceholders(on: boolean) { this.placeholders.forEach((p) => { p.visible = on; }); }
  /** camera preset by name at u seconds into the shot */
  cam(name: keyof typeof STREET_CAMS, u: number) { return STREET_CAMS[name].rig(u, this); }
}
void remap;
