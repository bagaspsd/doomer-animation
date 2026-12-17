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

export const DEMO_T = { tapReal: 5.4, tempoReal: 0.5, launch: 23.4, tapAlt: 32.2, tempoAlt: 0.6, crownFall: 33.6, end: 39 };
export const DEMO_DURATION = DEMO_T.end;

class MapDemo {
  core: Core; scene = new THREE.Scene(); rig: InteriorRig; table: MapTable;
  private cams: { a: number; b: number; cam: (t: number) => CamState }[];
  /** the seconds of the key moments (printed for the stills list) */
  readonly marks: Record<string, number> = {};
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting(); installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    this.rig = new InteriorRig(this.scene);
    this.scene.environment = studioEnv(this.core.renderer);
    this.scene.environmentIntensity = 0.2;
    this.table = buildMapTable();
    this.scene.add(this.table.group);
    const S = this.table.shots, T = DEMO_T, d = this.table.doms;
    const idx = d.nearest(6.5, 51.2), tip = T.tapReal + d.tipTime(idx) / T.tempoReal;
    this.marks.fallingClose = tip + 0.3;
    this.cams = [
      { a: 0, b: 5, cam: S.wide(0, 5) },
      { a: 5, b: tip - 0.6, cam: S.track(5, tip - 0.6, T.tapReal, T.tempoReal) },
      { a: tip - 0.6, b: tip + 1.6, cam: S.closeDomino(tip - 0.6, tip + 1.6, idx) },
      { a: tip + 1.6, b: 15, cam: S.wide(tip + 1.6, 15) },
      { a: 15, b: 19, cam: S.closeDomino(15, 19, d.nearest(16.37, 48.21)) },
      { a: 19, b: 23.4, cam: S.rocket(19, 23.4, 4) },
      { a: 23.4, b: 28, cam: S.rocket(23.4, 28, 4, T.launch) },
      { a: 28, b: 32, cam: S.crowns(28, 32) },
      { a: 32, b: DEMO_DURATION + 1, cam: S.wide(32, DEMO_DURATION + 1) },
    ];
    this.core.collect(this.scene);
  }
  frame(t: number) {
    const c = this.core, T = DEMO_T, tb = this.table;
    const real = t >= 5 && t < 15; // the 'real 1914' map: only dominoes
    tb.show({ dominoes: true, rockets: !real, crowns: !real });
    if (real) tb.dominoes(T.tapReal, 'topple', T.tempoReal); else if (t >= T.tapAlt) tb.dominoes(T.tapAlt, 'topple', T.tempoAlt); else tb.dominoes(0, 'standing');
    tb.rockets(T.launch, t >= T.launch && t < 28 ? 'launch' : 'standing');
    tb.crowns(T.crownFall, t >= T.crownFall ? 'fall' : 'on');
    let seg = this.cams[this.cams.length - 1]; for (const s of this.cams) if (t >= s.a) seg = s;
    const cs = seg.cam(t), cam = c.camera;
    cam.fov = cs.fov; cam.updateProjectionMatrix(); cam.position.copy(cs.pos); cam.up.set(0, 1, 0); cam.lookAt(cs.tgt); if (cs.roll) cam.rotateZ(cs.roll); cam.updateMatrixWorld();
    tb.update(t, cam);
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
