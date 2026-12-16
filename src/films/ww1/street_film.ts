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
export const DEMO_DURATION = 22.3;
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
    this.street.trackT0 = 5.5;
    this.street.shotFlash(14.6); this.street.shotFlash(15.05);
    s.add(this.street.group);
    this.core.collect(s);
  }
  frame(t: number, _fps: number, _q: number) {
    const sh = DEMO_SHOTS.find((x) => t >= x.a && t < x.b) ?? DEMO_SHOTS[DEMO_SHOTS.length - 1];
    const u = t - sh.a;
    const cs: CamState = this.street.cam(sh.cam, u);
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
