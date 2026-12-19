// Demo FilmDefs for the 2026 payoff worlds (stills only):  RunIsland (Pulau Run) and RunFarm (rural Manhattan).
//   source env.sh; /home/user/ws/r13/slot.sh node scripts/stills.mjs <frames> --id RunIsland --nocaps --out out/run/island
//   frames are at 60 fps: frame = seconds x 60. Shots are listed in ISLAND_SHOTS / FARM_SHOTS (story shots first, then QA close looks).
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { FilmDef } from '../../types';
import { InteriorRig } from '../../engine/kit/interiors';
import { CamState } from '../../engine/kit/camera';
import { LUT_PRESETS, makeLUT, installSoftShadows, installToonLighting, POST_PRESETS } from '../../engine/kit/post';
import { materials, studioEnv } from '../../engine/kit/materials';
import { bindKit } from '../../engine/kit/props';
import { Island, ISLAND_CAMS } from './island';
import { Manhattan, FARM_CAMS } from './manhattan';

export interface Shot { a: number; b: number; shadow: number; id: string; cam?: string; rig?: (w: never) => CamState }
const sh = (a: number, b: number, shadow: number, cam: string): Shot => ({ a, b, shadow, cam, id: cam });
const raw = (a: number, shadow: number, id: string, rig: (w: never) => CamState): Shot => ({ a, b: a + 2, shadow, id, rig });
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, focus = 20, aperture = 0.1): CamState => ({ pos, tgt, fov, roll: 0, focus, aperture });
const ig = (f: (I: Island) => CamState) => ((w: Island) => f(w)) as unknown as (w: never) => CamState;
const fg = (f: (F: Manhattan) => CamState) => ((w: Manhattan) => f(w)) as unknown as (w: never) => CamState;

export const ISLAND_SHOTS: Shot[] = [
  sh(0, 9, 52, 'craneReveal'), sh(9, 15, 36, 'libertyPush'), sh(15, 20, 40, 'boatsTrack'), sh(20, 24, 30, 'billboardGlow'),
  // QA: (frame = a x 60)
  raw(26, 52, 'overview', ig(() => ISLAND_CAMS.overview.rig(0, null as never))),
  raw(28, 30, 'esb crown + spire', ig(() => C(V(8, 36, 18), V(0, 44, -1.5), 46, 22, 0.05))),
  raw(30, 30, 'liberty + nutmeg 3/4', ig((I) => { const n = I.nutmegAt; return C(V(n.x + 6, n.y - 1.0, n.z + 22), V(n.x, n.y - 3.5, n.z), 38, 22, 0.05); })),
  raw(32, 30, 'boats close', ig((I) => { void I; return C(V(-2, 3.0, 36), V(-9, 0.6, 29), 46, 9, 0.05); })),
  raw(34, 30, 'coral reef', ig(() => C(V(-19, 4.5, 26), V(-14, -1, 13), 58, 16, 0.03))),
  raw(36, 40, 'beach foam + palms', ig(() => C(V(-16, 3.2, 26), V(-8, 2.5, 6), 62, 20, 0.05))),
  raw(38, 40, 'city ground level', ig(() => C(V(0, 1.7, 15), V(0, 7, -2), 70, 14, 0.05))),
  raw(40, 52, 'crane mid', ig(() => ISLAND_CAMS.craneReveal.rig(4.5, null as never))),
  raw(42, 52, 'crane start', ig(() => ISLAND_CAMS.craneReveal.rig(0.1, null as never))),
  raw(44, 52, 'crane end', ig(() => ISLAND_CAMS.craneReveal.rig(9, null as never))),
  raw(46, 52, 'ferry + back side', ig(() => C(V(16, 12, -44), V(2, 10, -4), 62, 40, 0.05))),
  raw(48, 30, 'nutmeg close', ig((I) => { const n = I.nutmegAt; return C(V(n.x + 5.5, n.y + 0.5, n.z + 11), V(n.x, n.y - 0.2, n.z), 34, 12, 0.03); })),
  raw(50, 30, 'liberty head + shades', ig((I) => { const n = I.nutmegAt; return C(V(n.x - 3, n.y - 7.5, n.z + 12), V(n.x - 1.3, n.y - 6.4, n.z), 34, 12, 0.03); })),
  raw(53.0, 30, 'horn honk (boat 1)', ig((I) => { const b = I.boatAt(0, 53.0); return C(V(b.x + 6, 2.8, b.z + 5.5), V(b.x - 0.5, 1.1, b.z), 40, 8, 0.04); })),
  raw(52, 30, 'pier + traffic light', ig(() => C(V(6, 3.2, 32), V(-4, 1.0, 17.5), 50, 14, 0.04))),
];
export const FARM_SHOTS: Shot[] = [
  sh(0, 3.5, 40, 'whipArrival'), sh(3.5, 8, 30, 'pushNpc'), sh(8, 13, 30, 'cowsTrack'), sh(13, 16, 30, 'npcHold'),
  // QA (frame = a x 60)
  raw(16, 40, 'overview', fg((F) => FARM_CAMS.overview.rig(0, F as never))),
  raw(18, 20, 'sign close', fg((F) => { const s = F.anchors.signBoardCentre; return C(V(s.x - 0.8, s.y, s.z + 4.4), s, 40, 4.4, 0.04); })),
  raw(20, 24, 'cows close', fg((F) => { const c = F.anchors.cows[0]; return C(V(c.x + 1.5, 1.2, c.z + 5.8), V(c.x, 1.0, c.z), 42, 6, 0.04); })),
  raw(21.5, 24, 'cows close t2', fg((F) => { const c = F.anchors.cows[2]; return C(V(c.x + 3.5, 1.4, c.z + 5.0), V(c.x, 1.0, c.z), 42, 6, 0.04); })),
  raw(23.3, 24, 'cows close t3', fg((F) => { const c = F.anchors.cows[1]; return C(V(c.x + 3.0, 1.4, c.z + 5.4), V(c.x, 1.0, c.z), 42, 6, 0.04); })),
  raw(22, 30, 'trees nutmeg fruit', fg(() => C(V(4.5, 1.7, 6), V(9, 3.2, -3), 46, 10, 0.04))),
  raw(24, 40, 'barn + hills', fg((F) => { const b = F.anchors.barn; return C(V(b.x - 6, 2.5, b.z + 20), V(b.x, 3, b.z), 56, 22, 0.04); })),
  raw(26, 30, 'cow herd wide', fg(() => C(V(-3, 2.2, 8), V(-12, 1.0, -7), 62, 14, 0.04))),
  raw(28, 30, 'road + tumbleweed', fg(() => C(V(1, 1.4, 14), V(6, 0.8, 4), 50, 10, 0.04))),
  raw(30, 40, 'NPC spot dressed', fg((F) => { const n = F.anchors.npc; return C(V(n.x + 1.2, 1.35, n.z + 6), V(n.x + 0.8, 1.45, n.z), 40, 6, 0.04); })),
];

class RunFilm {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  world: Island | Manhattan;
  post = { haze: { color: [0.74, 0.88, 1.0] as [number, number, number], density: 0.0005 }, ink: { silhouette: 3.0, interior: 1.5, depthRef: 40, depthPow: 0.35, minW: 0.9, maxW: 2.4 } };
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, private kind: 'island' | 'farm') {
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
    this.world = kind === 'island' ? new Island() : new Manhattan();
    s.add(this.world.group);
    if (this.world instanceof Manhattan) this.world.setPlaceholder(true);
    this.core.collect(s);
  }
  frame(t: number, _fps: number, _q: number) {
    const shots = this.kind === 'island' ? ISLAND_SHOTS : FARM_SHOTS;
    const qaStart = this.kind === 'island' ? 26 : 16;
    const qa = t >= qaStart ? shots.filter((q) => q.rig && t >= q.a).sort((a, b) => a.a - b.a).pop() : undefined;
    const s = qa ?? (shots.find((x) => !x.rig && t >= x.a && t < x.b) ?? shots[0]);
    const u = t - s.a;
    const w = this.world;
    const cs: CamState = s.rig ? (s.rig as (w: unknown) => CamState)(w) : (w as Island).cam(s.cam as never, u);
    const cam = this.core.camera;
    cam.fov = cs.fov; cam.aspect = this.core.W / this.core.H; cam.near = 0.2; cam.far = 700; cam.updateProjectionMatrix();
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
export const runIsland: FilmDef = { id: 'RunIsland', duration: 60, words: [], create: (c, o) => new RunFilm(c, o, 'island') };
export const runFarm: FilmDef = { id: 'RunFarm', duration: 30, words: [], create: (c, o) => new RunFilm(c, o, 'farm') };
