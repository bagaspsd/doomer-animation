// Interiors kit demo: the four set-pieces (bridge, captain's cabin, engine room, office), three cameras each, 2 s a shot (12 shots, 24 s).
// Stills: node scripts/stills.mjs <frames at 60fps> --id InteriorDemo ; shot i is on screen from 2i s (frame 120 i) to 2i+2.
// Env var-free: pick a density with the composition's film id "InteriorDemo" (1.0) or "InteriorDemoLite" (0.5) / "InteriorDemoRich" (1.6).
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { StumbleActor } from '../../engine/stumble';
import { InteriorRig, V } from '../../engine/kit/interiors';
import type { Mood } from '../../engine/kit/interiors';
import { SETS } from '../../engine/kit/interiors_sets';
import type { SetPiece } from '../../engine/kit/interiors_sets';
import { makeRealLib } from '../../engine/kit/interiors_tex';
import { POST_PRESETS, LUT_PRESETS, makeLUT } from '../../engine/kit/post';
import { studioEnv } from '../../engine/kit/materials';
import { easeInOutSine, noise1 } from '../../engine/util';
import type { FilmDef, FilmEngine } from '../../types';

const KEYS = ['bridge', 'cabin', 'engine', 'office'] as const;
const OFF = KEYS.map((_, i) => V(i * 200, 0, 0));
export const SHOT_LEN = 2;

class Demo implements FilmEngine {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  sets: SetPiece[] = [];
  actors: StumbleActor[];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, density: number) {
    this.core = new Core(canvas, o);
    this.rig = new InteriorRig(this.scene);
    this.scene.environment = studioEnv(this.core.renderer);
    this.scene.environmentIntensity = 0.3;
    if (!/nopost/.test(location.search)) this.core.setPost({ ...POST_PRESETS.lite, lut: makeLUT(LUT_PRESETS.neutral) });
    const lib = makeRealLib(7);
    KEYS.forEach((k, i) => {
      const s = SETS[k](lib, density * [1, 1.1, 1.8, 2.0][i]);
      s.room.group.position.copy(OFF[i]);
      this.scene.add(s.room.group);
      this.sets.push(s);
    });
    this.actors = [new StumbleActor('fabio', 1.5), new StumbleActor('boss', 1.5), new StumbleActor('lookout', 1.45), new StumbleActor('crew', 1.45)];
    for (const a of this.actors) this.scene.add(a.mesh, a.blob);
    this.core.collect(this.scene);
  }
  frame(t: number) {
    const si = Math.min(11, Math.floor(t / SHOT_LEN));
    const k = si % 3, setI = Math.floor(si / 3);
    const lt = (t - si * SHOT_LEN) / SHOT_LEN;
    const s = this.sets[setI];
    this.sets.forEach((x, i) => (x.room.group.visible = i === setI));
    const c = s.cams[k];
    const e = easeInOutSine(lt);
    // slow push toward the target plus handheld
    const pos = c.pos.clone().lerp(c.tgt.clone().setY(c.pos.y), 0.12 * e);
    const tgt = c.tgt.clone();
    pos.x += noise1(t * 1.7, 3) * 0.01;
    pos.y += noise1(t * 1.9, 4) * 0.008;
    const off = OFF[setI];
    const cam = this.core.camera;
    cam.fov = c.fov;
    cam.updateProjectionMatrix();
    cam.position.copy(pos).add(off);
    cam.up.set(0, 1, 0);
    cam.lookAt(tgt.clone().add(off));
    cam.updateMatrixWorld();
    s.room.update(t);
    // two characters at the hero spot
    const place = (a: StumbleActor, dx: number, dz: number, face: string, arms: string, flip = false) => {
      const fw = tgt.clone().sub(pos).setY(0).normalize();
      const sd = V(-fw.z, 0, fw.x);
      const base = pos.clone().addScaledVector(fw, [3.4, 4.4, 5.6][k]).setY(0);
      const p = base.addScaledVector(sd, dx - 0.2).addScaledVector(fw, dz).add(off);
      a.place(p.x, p.y, p.z, cam, flip);
      a.colorMat.uniforms.uTint.value.setRGB(s.mood.tint[0] * 0.78, s.mood.tint[1] * 0.78, s.mood.tint[2] * 0.78);
      a.draw({ face: face as never, arms, bob: 3 * Math.sin(t * 2.2 + dx) });
    };
    this.actors.forEach((a) => a.hide());
    place(this.actors[setI % 2], 0, 0, setI === 2 ? 'panic' : 'pill', setI === 0 ? 'wheel' : 'relax');
    place(this.actors[2 + (setI % 2)], 0.8, -0.3, 'pill', 'down', true);
    this.rig.apply({ ...(s.mood as Mood), hemi: s.mood.hemi * 0.72 }, s.room.center().add(off), s.room.shadowSize(), 0.8);
    const m = s.mood;
    this.scene.background = null;
    this.core.begin();
    this.scene.updateMatrixWorld();
    const dist = cam.position.distanceTo(tgt.clone().add(off));
    this.core.view(this.scene, 1, { clear: new THREE.Color(m.clear), ink: m.ink, inkFar: 60, bloom: m.bloom, bloomThreshold: m.bloomThr, focus: dist * 0.9, aperture: 0.5, post: { haze: { color: [0.5, 0.5, 0.6], density: 0.0 } } });
    this.core.setGlitch(0, t);
    this.core.setTime(t);
    this.core.finish({ ...DEFAULT_GRADE, ...m.grade, exposure: (m.grade.exposure ?? 1) * 0.82 });
  }
  dispose() {
    this.core.dispose();
  }
}

const mkDef = (id: string, density: number): FilmDef => ({
  id,
  duration: 12 * SHOT_LEN,
  words: [],
  create: (canvas, o) => new Demo(canvas, o, density),
});
export const interiorDemo = mkDef('InteriorDemo', 1);
export const interiorDemoLite = mkDef('InteriorDemoLite', 0.5);
export const interiorDemoRich = mkDef('InteriorDemoRich', 1.6);
