// RunHall: the demo film for the 1667 treaty hall (run/hall.ts). Not part of the episode: it shows every state of the set (wide push, island slides, the stamp,
// the trade, the page flip, the secret swap, the shock shake, the reverse and pop-in shots) through the real post stack.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { InteriorRig } from '../../engine/kit/interiors';
import { installSoftShadows, installToonLighting, LUT_PRESETS, makeLUT, POST_PRESETS } from '../../engine/kit/post';
import { studioEnv } from '../../engine/kit/materials';
import { CamState } from '../../engine/kit/camera';
import { FilmDef } from '../../types';
import { buildHall, Hall, HALL_MOOD, HALL_SHADOW } from './hall';

export const HALL_DEMO = { slide: 3.6, stampA: 9.6, trade: 11.4, flip: 14.0, secret: 17.2, stampB: 18.7, pop: 42.0, flip2: 47.0, stampC: 50.0, end: 56 };
const DUMMIES = true;
class HallDemo {
  trav?: THREE.Group;
  core: Core; scene = new THREE.Scene(); rig: InteriorRig; hall: Hall;
  private cams: { a: number; cam: (t: number) => CamState }[];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting(); installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    this.rig = new InteriorRig(this.scene); this.rig.key.shadow.mapSize.set(4096, 4096);
    this.scene.environment = studioEnv(this.core.renderer); this.scene.environmentIntensity = 0.2;
    const h = (this.hall = buildHall()), T = HALL_DEMO;
    this.scene.add(h.group);
    // stand-ins for the cast (grey capsules with big heads, 1.75 m) so the framing can be judged; the episode replaces them with the 2D characters
    const dm = new THREE.MeshStandardMaterial({ color: '#8a8f99', roughness: 0.8 });
    for (const [k, c] of [['dutch', '#222'], ['british', '#a02a2a'], ['traveler', '#2a8f88']] as [string, string][]) {
      const g = new THREE.Group(), a = h.anchors[k]; g.position.copy(a);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.1, 16), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })); body.position.y = 0.75; const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), dm); head.position.y = 1.5; head.scale.set(0.95, 1.1, 0.8);
      g.add(body, head); g.visible = DUMMIES; g.userData.dummy = k; this.scene.add(g); if (k === 'traveler') g.visible = false; if (k === 'traveler') this.trav = g;
    }
    h.setIslands({ dutchSide: 'manhattan', slideT0: T.slide, slideDur: 1.5, stagger: 0.6 });
    h.stamp(T.stampA, { face: 'front' });
    h.swap(T.trade, 1.0);
    h.flip(T.flip, 1.1);
    h.puff(T.secret - 0.45, h.anchors.traveler.clone().setY(0.95), 2.4);
    h.swap(T.secret, 0.8, { lift: 0.24 });
    h.stamp(T.stampB, { face: 'back' });
    h.shake('both', T.stampB, 1.8, 0.014);
    h.puff(T.pop, h.anchors.traveler.clone().setY(0.95), 2.4); h.flip(T.flip2, 1.1); h.stamp(T.stampC, { face: 'front', dx: -0.06, dz: 0.07 });
    const C = h.camPresets;
    this.cams = [
      { a: 0, cam: C.widePush(0, 3.4) }, { a: 3.4, cam: C.tableSlide(3.4, 8, { follow: 'mid', from: 'left' }) }, { a: 8, cam: C.stampClose(8, 10.9, { index: 0 }) },
      { a: 10.9, cam: C.islandsClose(10.9, 13.4) }, { a: 13.4, cam: C.flipClose(13.4, 15.8) }, { a: 15.8, cam: C.tableSlide(15.8, 18, { follow: 'mid', from: 'right' }) },
      { a: 18, cam: C.stampClose(18, 20.2, { index: 1 }) }, { a: 20.2, cam: C.reverse(20.2, 23.2) }, { a: 23.2, cam: C.popIn(23.2, 28) }, { a: 28, cam: C.stampClose(28, 30, { index: 1 }) }, { a: 30, cam: C.islandClose(30, 32, { which: 'manhattan' }) }, { a: 32, cam: C.islandClose(32, 34, { which: 'run' }) }, { a: 34, cam: C.propsClose(34, 37) }, { a: 37, cam: C.mapTop(37, 40) }, { a: 40, cam: C.widePush(40, 41.6) }, { a: 41.6, cam: C.popIn(41.6, 44.6) }, { a: 44.6, cam: C.flipClose(44.6, 49) }, { a: 49, cam: C.stampClose(49, 52, { index: 2 }) }, { a: 52, cam: C.widePush(52, 57) },
    ];
    this.core.collect(this.scene);
  }
  frame(t: number) {
    const c = this.core, hall = this.hall;
    let seg = this.cams[this.cams.length - 1]; for (const s of this.cams) if (t >= s.a) seg = s;
    const cs = seg.cam(t), cam = c.camera;
    cam.fov = cs.fov; cam.updateProjectionMatrix(); cam.position.copy(cs.pos); cam.up.set(0, 1, 0); cam.lookAt(cs.tgt); if (cs.roll) cam.rotateZ(cs.roll); cam.updateMatrixWorld();
    if (this.trav) this.trav.visible = (t > 16.9 && t < 19.6) || (t > 41.9 && t < 44.5);
    hall.update(t, cam);
    this.rig.apply(HALL_MOOD, hall.focus, HALL_SHADOW, 1);
    const sh = this.rig.key.shadow; sh.normalBias = 0.004; sh.bias = -0.0002; sh.radius = 2.5;
    if (sh.camera.near !== 40) { sh.camera.near = 40; sh.camera.far = 80; sh.camera.updateProjectionMatrix(); }
    if (cam.near !== 0.05) { cam.near = 0.05; cam.far = 90; cam.updateProjectionMatrix(); }
    this.scene.updateMatrixWorld();
    c.begin(); c.setLayer(0); c.setTime(t);
    c.view(this.scene, 1, { clear: new THREE.Color(HALL_MOOD.clear), ink: HALL_MOOD.ink, inkFar: 90, bloom: HALL_MOOD.bloom, bloomThreshold: HALL_MOOD.bloomThr, focus: cs.focus, aperture: cs.aperture, post: { haze: { color: [0.4, 0.34, 0.5], density: 0.0 }, ca: { strength: 0.0001 } } });
    const g = { ...DEFAULT_GRADE, ...HALL_MOOD.grade } as Grade; c.finish(g);
  }
  dispose() { this.core.dispose(); }
}
export const runHall: FilmDef = { id: 'RunHall', duration: HALL_DEMO.end, words: [], create: async (canvas, o) => new HallDemo(canvas, o) };
