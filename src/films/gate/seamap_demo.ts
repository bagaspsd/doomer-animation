// GateSea: the demo film for the sea-map set (gate/seamap.ts). Not part of the episode: it shows every camera preset and state of the set
// (moored ship, sailing, fog edge, lost in circles, the BOOM bump, the continent revealed, the plaque) through the real post stack.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { InteriorRig } from '../../engine/kit/interiors';
import { installSoftShadows, installToonLighting, LUT_PRESETS, makeLUT, POST_PRESETS } from '../../engine/kit/post';
import { studioEnv } from '../../engine/kit/materials';
import { CamState } from '../../engine/kit/camera';
import { FilmDef } from '../../types';
import { buildSeaMap, SEA_MOOD, SEA_SHADOW, SeaMap } from './seamap';

export const SEA_DEMO = { ship0: 5.0, ship1: 16.5, lostAt: 9.0, bumpAt: 14.0, plaque: 23.0, end: 44 };
class SeaDemo {
  core: Core; scene = new THREE.Scene(); rig: InteriorRig; sea: SeaMap;
  private cams: { a: number; cam: (t: number) => CamState }[];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting(); installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    this.rig = new InteriorRig(this.scene); this.rig.key.shadow.mapSize.set(4096, 4096);
    this.scene.environment = studioEnv(this.core.renderer); this.scene.environmentIntensity = 0.25;
    const s = (this.sea = buildSeaMap()), T = SEA_DEMO;
    this.scene.add(s.group);
    s.ship(T.ship0, T.ship1, { lostAt: T.lostAt, bumpAt: T.bumpAt });
    s.plaque(T.plaque);
    const S = s.shots;
    this.cams = [
      { a: 0, cam: S.wideCrane(0, 4.6) }, { a: 4.6, cam: S.pushFog(4.6, 7.4) }, { a: 7.4, cam: S.trackPan(7.4, 9.4) }, { a: 9.4, cam: S.lostSpin(9.4, 12.8) },
      { a: 12.8, cam: S.boomClose(12.8, 16.2) }, { a: 16.2, cam: S.continentReveal(16.2, 21) }, { a: 21, cam: S.plaqueClose(21, 26) }, { a: 26, cam: S.wideCrane(26, 31) }, { a: 31, cam: S.mapTop(31, 33) }, { a: 33, cam: S.towerClose(33, 35) }, { a: 35, cam: S.waterfall(35, 37) }, { a: 37, cam: S.compassClose(37, 39) }, { a: 39, cam: S.shipClose(39, 41) }, { a: 41, cam: S.harbor(41, 44) },
    ];
    this.core.collect(this.scene);
    for (const v of s.veils) this.core.veils.push(v as unknown as THREE.Points);
  }
  frame(t: number) {
    const c = this.core, sea = this.sea;
    let seg = this.cams[this.cams.length - 1]; for (const s of this.cams) if (t >= s.a) seg = s;
    const cs = seg.cam(t), cam = c.camera;
    cam.fov = cs.fov; cam.updateProjectionMatrix(); cam.position.copy(cs.pos); cam.up.set(0, 1, 0); cam.lookAt(cs.tgt); if (cs.roll) cam.rotateZ(cs.roll); cam.updateMatrixWorld();
    sea.update(t, cam);
    this.rig.apply(SEA_MOOD, sea.focus, SEA_SHADOW, 1);
    const sh = this.rig.key.shadow; sh.normalBias = 0.004; sh.bias = -0.0002; sh.radius = 2.5;
    if (sh.camera.near !== 40) { sh.camera.near = 40; sh.camera.far = 80; sh.camera.updateProjectionMatrix(); }
    if (cam.near !== 0.05) { cam.near = 0.05; cam.far = 90; cam.updateProjectionMatrix(); }
    this.scene.updateMatrixWorld();
    c.begin(); c.setLayer(0); c.setTime(t);
    c.view(this.scene, 1, { clear: new THREE.Color(SEA_MOOD.clear), ink: SEA_MOOD.ink, inkFar: 90, bloom: SEA_MOOD.bloom, bloomThreshold: SEA_MOOD.bloomThr, focus: cs.focus, aperture: cs.aperture, post: { haze: { color: [0.7, 0.8, 0.9], density: 0.0 }, ca: { strength: 0.0001 }, ...sea.post(t) } });
    const g = { ...DEFAULT_GRADE, ...SEA_MOOD.grade } as Grade; c.finish(g);
  }
  dispose() { this.core.dispose(); }
}
export const gateSea: FilmDef = { id: 'GateSea', duration: SEA_DEMO.end, words: [], create: async (canvas, o) => new SeaDemo(canvas, o) };
