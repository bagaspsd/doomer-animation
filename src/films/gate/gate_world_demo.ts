// Demo FilmDefs for the 2026 payoff worlds of the gate episode (stills only):  GateCity (crossroads city at the strait) and GateForest (untouched forest + deer).
//   source env.sh; /home/user/ws/r13/slot.sh node scripts/stills.mjs <frames> --id GateForest --nocaps --out out/gate/forest
//   frames are at 60 fps: frame = seconds x 60. Shots are listed in FOREST_SHOTS / CITY_SHOTS (story shots first, then QA looks from t = 30 s).
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { FilmDef } from '../../types';
import { InteriorRig } from '../../engine/kit/interiors';
import { CamState } from '../../engine/kit/camera';
import { LUT_PRESETS, makeLUT, installSoftShadows, installToonLighting, POST_PRESETS } from '../../engine/kit/post';
import { materials, studioEnv } from '../../engine/kit/materials';
import { bindKit } from '../../engine/kit/props';
import { Forest, FOREST_CAMS } from './forest';
import { City, CITY_CAMS } from './city';

export interface Shot { a: number; b: number; shadow: number; id: string; cam?: string; rig?: (w: never) => CamState }
const sh = (a: number, b: number, shadow: number, cam: string): Shot => ({ a, b, shadow, cam, id: cam });
const raw = (a: number, shadow: number, id: string, rig: (w: never) => CamState): Shot => ({ a, b: a + 2, shadow, id, rig });
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, focus = 20, aperture = 0.1): CamState => ({ pos, tgt, fov, roll: 0, focus, aperture });
const deerSide = (F: Forest, i: number, dist: number, fov: number, ang = 0) => { const p = F.anchors.deer[i], yaw = F.anchors.yaw[i]; const a = yaw + ang; return C(V(p.x + Math.sin(a) * dist, 1.0, p.z + Math.cos(a) * dist), V(p.x, 0.85, p.z), fov, dist, 0.04); };
const fo = (f: (F: Forest) => CamState) => ((w: Forest) => f(w)) as unknown as (w: never) => CamState;

export const FOREST_SHOTS: Shot[] = [
  sh(0, 4, 40, 'whipArrival'), sh(4, 11, 34, 'pushThroughTrees'), sh(11, 16.5, 30, 'deerTrack'), sh(16.5, 24.5, 24, 'deerHold'),
  // QA (frame = a x 60)
  raw(30, 50, 'overview', fo((F) => FOREST_CAMS.overview.rig(0, F))),
  raw(32, 24, 'stag side', fo((F) => deerSide(F, 0, 7.0, 36))),
  raw(34, 24, 'doe side', fo((F) => deerSide(F, 2, 6.2, 36))),
  raw(36, 30, 'stream + ferns', fo(() => C(V(5, 1.1, 8), V(11, 0.3, 0), 52, 8, 0.05))),
  raw(38, 40, 'tree line ground', fo(() => C(V(-8, 1.5, 12), V(-12, 5, -8), 64, 16, 0.05))),
  raw(40, 50, 'hills + forest wide', fo(() => C(V(0, 3, 22), V(0, 8, -40), 54, 40, 0.04))),
  raw(42, 24, 'toadstools + log', fo(() => C(V(3.0, 0.9, 3.4), V(5, 0.4, -1), 48, 4, 0.04))),
  raw(44, 24, 'fawn side', fo((F) => deerSide(F, 5, 4.6, 36))),
  raw(46, 34, 'herd wide', fo((F) => { const h = F.anchors.herd; return C(V(h.x, 1.6, h.z + 15), V(h.x, 1.0, h.z), 54, 15, 0.05); })),
  raw(48, 40, 'birds + sky + canopy', fo(() => C(V(-4, 1.4, 10), V(-4, 11, -22), 62, 30, 0.05))),
  raw(50, 30, 'stag 2 side', fo((F) => deerSide(F, 1, 7.0, 36))),
  raw(52, 30, 'alert doe 3/4', fo((F) => deerSide(F, 4, 6.0, 34, 0.9))),
];

const ci = (f: (F: City) => CamState) => ((w: City) => f(w)) as unknown as (w: never) => CamState;
export const CITY_SHOTS: Shot[] = [
  sh(0, 3.5, 70, 'whipArrival'), sh(3.5, 12.5, 60, 'craneReveal'), sh(12.5, 18.5, 40, 'libertyPush'), sh(18.5, 24.5, 70, 'hollywoodTrack'), sh(24.5, 29.5, 30, 'junctionTraffic'),
  // QA (frame = a x 60)
  raw(30, 90, 'overview', ci(() => CITY_CAMS.overview.rig(0, null as never))),
  raw(32, 70, 'crane start', ci(() => CITY_CAMS.craneReveal.rig(0.1, null as never))),
  raw(34, 70, 'crane mid', ci(() => CITY_CAMS.craneReveal.rig(4.5, null as never))),
  raw(36, 90, 'crane end', ci(() => CITY_CAMS.craneReveal.rig(9, null as never))),
  raw(38, 40, 'liberty kebab', ci((F) => { const n = F.anchors.kebab; return C(V(n.x - 6, n.y - 4, n.z + 24), V(n.x, n.y - 1, n.z), 36, 24, 0.04); })),
  raw(40, 40, 'liberty full', ci((F) => { const n = F.anchors.liberty; return C(V(n.x - 6, 14, n.z + 62), V(n.x, 20, n.z), 44, 62, 0.04); })),
  raw(42, 60, 'hollywood sign', ci((F) => { const s = F.anchors.sign; return C(V(0, 40, -30), V(s.x, s.y, s.z), 36, 70, 0.04); })),
  raw(44, 40, 'sign close', ci((F) => { const s = F.anchors.sign; return C(V(-12, s.y + 4, s.z + 60), V(s.x - 10, s.y, s.z), 36, 60, 0.04); })),
  raw(46, 40, 'junction close', ci(() => C(V(-9, 2.4, 6), V(0, 3.5, -14), 52, 22, 0.05))),
  raw(48, 40, 'plaza overhead', ci(() => C(V(2, 40, 18), V(0, 2, -14), 50, 40, 0.05))),
  raw(50, 70, 'towers up', ci(() => C(V(-4, 2, 30), V(6, 48, -30), 70, 40, 0.05))),
  raw(52, 60, 'bridge + strait', ci(() => C(V(-60, 24, 70), V(-110, 14, -10), 56, 100, 0.05))),
  raw(54, 40, 'cabs honk', ci(() => C(V(-7, 2.0, -26), V(-2, 1.8, -35), 48, 10, 0.04))),
  raw(58, 90, 'topdown quay', ci(() => C(V(0, 90, 34), V(0, 0, 20), 50, 60, 0.04))),
  raw(56, 60, 'rooftops cranes', ci(() => C(V(40, 60, 40), V(-10, 40, -30), 50, 80, 0.04))),
];

class GateFilm {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  world: Forest | City;
  post = { haze: { color: [0.74, 0.88, 1.0] as [number, number, number], density: 0.0005 }, ink: { silhouette: 3.0, interior: 1.5, depthRef: 40, depthPow: 0.35, minW: 0.9, maxW: 2.4 } };
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, private kind: 'forest' | 'city') {
    installToonLighting();
    installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.neutral) });
    const s = this.scene;
    this.rig = new InteriorRig(s);
    this.rig.key.shadow.mapSize.set(4096, 4096);
    s.environment = studioEnv(this.core.renderer);
    s.environmentIntensity = 0.3;
    bindKit(materials);
    this.world = kind === 'forest' ? new Forest() : new City();
    s.add(this.world.group);
    this.core.collect(s);
  }
  frame(t: number, _fps: number, _q: number) {
    const shots = this.kind === 'forest' ? FOREST_SHOTS : CITY_SHOTS;
    const qa = t >= 30 ? shots.filter((q) => q.rig && t >= q.a).sort((a, b) => a.a - b.a).pop() : undefined;
    const s = qa ?? (shots.find((x) => !x.rig && t >= x.a && t < x.b) ?? shots[0]);
    const u = t - s.a;
    const w = this.world;
    const cs: CamState = s.rig ? (s.rig as (w: unknown) => CamState)(w) : (w as Forest).cam(s.cam as never, u);
    const cam = this.core.camera;
    cam.fov = cs.fov; cam.aspect = this.core.W / this.core.H; cam.near = 0.2; cam.far = 900; cam.updateProjectionMatrix();
    cam.position.copy(cs.pos); cam.up.set(0, 1, 0); cam.lookAt(cs.tgt); if (cs.roll) cam.rotateZ(cs.roll); cam.updateMatrixWorld();
    w.update(t, cam);
    const focus = new THREE.Vector3(cs.tgt.x, 0, cs.tgt.z);
    w.light(this.rig.hemi, this.rig.key, this.rig.fog, focus, s.shadow);
    this.scene.updateMatrixWorld();
    this.core.begin();
    this.core.view(this.scene, 1, { clear: w.clear(), ink: 0.85, inkFar: 420, bloom: 0.3, bloomThreshold: 0.92, focus: cs.focus, aperture: cs.aperture, post: this.post });
    this.core.finish({ ...DEFAULT_GRADE, ...w.grade() });
  }
  dispose() { this.core.dispose(); }
}
export const gateForest: FilmDef = { id: 'GateForest', duration: 60, words: [], create: (c, o) => new GateFilm(c, o, 'forest') };
export const gateCity: FilmDef = { id: 'GateCity', duration: 60, words: [], create: (c, o) => new GateFilm(c, o, 'city') };
