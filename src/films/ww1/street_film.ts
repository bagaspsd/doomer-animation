// Demo film for the 1914 street set: the six recommended shots in a row (stills only until the keyframes are approved).
// Build a still:   /home/user/ws/r13/slot.sh node scripts/stills.mjs <frames> --id Ww1Street --nocaps --out out/ww1/street
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { FilmDef } from '../../types';
import { InteriorRig } from '../../engine/kit/interiors';
import { CamState } from '../../engine/kit/camera';
import { LUT_PRESETS, makeLUT, installSoftShadows, installToonLighting, POST_PRESETS } from '../../engine/kit/post';
import { materials, studioEnv } from '../../engine/kit/materials';
import { bindKit } from '../../engine/kit/props';
import { STREET_CAMS, Street } from './street';

/** the demo timeline (seconds): shot -> [start, preset name] */
export const DEMO_SHOTS: { a: number; b: number; cam: keyof typeof STREET_CAMS; shadow: number; id: string }[] = [
  { a: 0, b: 5.5, cam: 'establishing', shadow: 44, id: 'S1 establishing crane rise' },
  { a: 5.5, b: 9.7, cam: 'trackCar', shadow: 26, id: 'S2 tracking pan with the car' },
  { a: 9.7, b: 13.3, cam: 'stallMedium', shadow: 20, id: 'S3 stall medium' },
  { a: 13.3, b: 16.3, cam: 'principOTS', shadow: 18, id: 'S4 Princip over-shoulder' },
  { a: 16.3, b: 19.7, cam: 'signClose', shadow: 18, id: 'S5 signpost close' },
  { a: 19.7, b: 22.3, cam: 'motorcadeWhip', shadow: 30, id: 'S6 motorcade whip' },
];
/** QA shots (frames after the six story shots): close looks at the pieces, used to verify them at full resolution */
const QA: { a: number; rig: (S: Street) => CamState; shadow: number }[] = [
  { a: 24, shadow: 16, rig: () => ({ pos: new THREE.Vector3(9.0, 8.6, 6.0), tgt: new THREE.Vector3(7.0, 11.0, -7), fov: 60, roll: 0, focus: 8, aperture: 0 }) }, // flags + bunting
  { a: 26, shadow: 14, rig: () => ({ pos: new THREE.Vector3(10.2, 1.9, -3.2), tgt: new THREE.Vector3(15.4, 0.8, -7.6), fov: 40, roll: 0, focus: 7, aperture: 0.1 }) }, // car 3/4 (stalled)
  { a: 28, shadow: 14, rig: () => ({ pos: new THREE.Vector3(24.5, 1.6, -1.2), tgt: new THREE.Vector3(25.8, 1.8, -7.5), fov: 50, roll: 0, focus: 6.5, aperture: 0.1 }) }, // cafe front
  { a: 30, shadow: 20, rig: () => ({ pos: new THREE.Vector3(12.5, 1.7, 4.5), tgt: new THREE.Vector3(14, 3.5, -30), fov: 58, roll: 0, focus: 18, aperture: 0.1 }) }, // down the side street
  { a: 32, shadow: 30, rig: () => ({ pos: new THREE.Vector3(2, 2.2, -2.5), tgt: new THREE.Vector3(-14, 3.5, 20), fov: 60, roll: 0, focus: 20, aperture: 0.1 }) }, // river side + Latin bridge
];
export const DEMO_DURATION = 34;
const T_REAL = -1.0; // the Archduke's car enters at x = -34 at t = -1 s, stalls at t = 9.35 s
const T_ALT = 19.7 + 1.05 - 4.19; // the lead car crosses x = 12.5 at u = 1.05 s of the whip shot
const SPIN_T = 17.3;

class StreetFilm {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  street: Street;
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting();
    installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    const s = this.scene;
    this.rig = new InteriorRig(s);
    this.rig.key.shadow.mapSize.set(4096, 4096);
    s.environment = studioEnv(this.core.renderer);
    s.environmentIntensity = 0.28;
    bindKit(materials);
    this.street = new Street({ placeholders: true });
    this.street.plan('real', T_REAL).plan('alt', T_ALT).spinSign(SPIN_T, 1.7, 1);
    this.street.trackT0 = 5.5; this.street.whipT0 = 19.7;
    this.street.shotFlash(14.6); this.street.shotFlash(15.05);
    s.add(this.street.group);
    this.core.collect(s);
  }
  frame(t: number, _fps: number, _q: number) {
    const qa = t >= 24 ? QA.filter((q) => t >= q.a).pop() : undefined;
    const sh = qa ? { a: qa.a, shadow: qa.shadow } : (DEMO_SHOTS.find((x) => t >= x.a && t < x.b) ?? DEMO_SHOTS[DEMO_SHOTS.length - 1]) as { a: number; shadow: number; cam?: keyof typeof STREET_CAMS };
    const u = t - sh.a;
    const cs: CamState = qa ? qa.rig(this.street) : this.street.cam((sh as { cam: keyof typeof STREET_CAMS }).cam, u);
    const cam = this.core.camera;
    cam.fov = cs.fov; cam.aspect = this.core.W / this.core.H; cam.updateProjectionMatrix();
    cam.position.copy(cs.pos); cam.up.set(0, 1, 0); cam.lookAt(cs.tgt); if (cs.roll) cam.rotateZ(cs.roll); cam.updateMatrixWorld();
    this.street.update(t, cam);
    const focus = new THREE.Vector3(cs.tgt.x, 0, cs.tgt.z);
    this.street.light(this.rig.hemi, this.rig.key, this.rig.fog, focus, sh.shadow);
    this.scene.updateMatrixWorld();
    this.core.begin();
    this.core.view(this.scene, 1, { clear: this.street.clear(), ink: 0.62, inkFar: 120, bloom: 0.22, bloomThreshold: 0.95, focus: cs.focus, aperture: cs.aperture, post: { haze: { color: [0.8, 0.72, 0.7], density: 0.0012 } } });
    this.core.finish({ ...DEFAULT_GRADE, ...this.street.grade() });
  }
  dispose() { this.core.dispose(); }
}

export const ww1Street: FilmDef = { id: 'Ww1Street', duration: DEMO_DURATION, words: [], create: (c, o) => new StreetFilm(c, o) };
