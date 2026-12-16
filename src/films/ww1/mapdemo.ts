// Ww1Map: the demo film for the war-room map table (ww1/maptable.ts). Not part of the episode: it exists to show every state of the set
// (wide establishing, dominoes standing / mid-topple / fallen, rockets standing / launching, crowns on / toppled) through the real post stack.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { InteriorRig } from '../../engine/kit/interiors';
import { installSoftShadows, installToonLighting, LUT_PRESETS, makeLUT, POST_PRESETS } from '../../engine/kit/post';
import { studioEnv } from '../../engine/kit/materials';
import { CamState } from '../../engine/kit/camera';
import { FilmDef } from '../../types';
import { buildMapTable, MAP_MOOD, MAP_SHADOW, MapTable } from './maptable';

export const DEMO_T = { topple: 5.4, rocket: 22.4, crown: 31.5, end: 37 };
export const DEMO_DURATION = DEMO_T.end;

class MapDemo {
  core: Core; scene = new THREE.Scene(); rig: InteriorRig; table: MapTable;
  private cams: { a: number; b: number; cam: (t: number) => CamState }[];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting(); installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    this.rig = new InteriorRig(this.scene);
    this.scene.environment = studioEnv(this.core.renderer);
    this.scene.environmentIntensity = 0.2;
    this.table = buildMapTable();
    this.scene.add(this.table.group);
    const S = this.table.shots, T = DEMO_T;
    this.cams = [
      { a: 0, b: 5, cam: S.wide(0, 5) },
      { a: 5, b: 6.4, cam: S.track(5, 6.4, T.topple, 0.5) },
      { a: 6.4, b: 8.6, cam: S.closeDomino(6.4, 8.6) },
      { a: 8.6, b: 14, cam: S.wide(8.6, 14) },
      { a: 14, b: 18, cam: S.closeDomino(14, 18) },
      { a: 18, b: 22.4, cam: S.rocket(18, 22.4, 0) },
      { a: 22.4, b: 27, cam: S.rocket(22.4, 27, 0, T.rocket) },
      { a: 27, b: 31.5, cam: S.crowns(27, 31.5) },
      { a: 31.5, b: DEMO_DURATION + 1, cam: S.crowns(31.5, DEMO_DURATION + 1) },
    ];
    this.core.collect(this.scene);
  }
  frame(t: number) {
    const c = this.core, T = DEMO_T, tb = this.table;
    tb.dominoes(T.topple, t >= 5.4 && t < 14 ? 'topple' : 'standing', 0.5);
    tb.rockets(T.rocket, t >= T.rocket && t < 27 ? 'launch' : 'standing');
    tb.crowns(T.crown, t >= T.crown ? 'fall' : 'on');
    tb.update(t);
    let seg = this.cams[this.cams.length - 1]; for (const s of this.cams) if (t >= s.a) seg = s;
    const cs = seg.cam(t), cam = c.camera;
    cam.fov = cs.fov; cam.updateProjectionMatrix(); cam.position.copy(cs.pos); cam.up.set(0, 1, 0); cam.lookAt(cs.tgt); if (cs.roll) cam.rotateZ(cs.roll); cam.updateMatrixWorld();
    this.rig.apply(MAP_MOOD, tb.focus, MAP_SHADOW, 1);
    const sh = this.rig.key.shadow; sh.normalBias = 0.004; sh.bias = -0.0002; sh.radius = 2.5;
    if (sh.camera.near !== 40) { sh.camera.near = 40; sh.camera.far = 80; sh.camera.updateProjectionMatrix(); }
    if (cam.near !== 0.05) { cam.near = 0.05; cam.far = 90; cam.updateProjectionMatrix(); }
    this.scene.updateMatrixWorld();
    c.begin(); c.setLayer(0); c.setTime(t);
    c.view(this.scene, 1, { clear: new THREE.Color(MAP_MOOD.clear), ink: MAP_MOOD.ink, inkFar: 90, bloom: MAP_MOOD.bloom, bloomThreshold: MAP_MOOD.bloomThr, focus: cs.focus, aperture: cs.aperture, post: { haze: { color: [0.4, 0.34, 0.5], density: 0.0 }, ca: { strength: 0.0001 } } });
    const g = { ...DEFAULT_GRADE, ...MAP_MOOD.grade } as Grade; g.sat = (g.sat ?? 1) * 0.95;
    c.finish(g);
  }
  dispose() { this.core.dispose(); }
}

export const ww1Map: FilmDef = {
  id: 'Ww1Map',
  duration: DEMO_DURATION,
  words: [],
  create: async (canvas, o) => new MapDemo(canvas, o),
};
