// GateSet: the demo film for the 1453 gate set (gate.ts). Not part of the episode: it runs every camera preset and every prop animation through the real post stack.
//   /home/user/ws/r13/slot.sh node scripts/stills.mjs <frames> --id GateSet --nocaps --out out/gate/set      (frame = seconds x 60)
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { InteriorRig } from '../../engine/kit/interiors';
import { installSoftShadows, installToonLighting, LUT_PRESETS, makeLUT, POST_PRESETS } from '../../engine/kit/post';
import { studioEnv } from '../../engine/kit/materials';
import { CamState } from '../../engine/kit/camera';
import { FilmDef } from '../../types';
import { buildGate, Gate, GATE_OFF } from './gate';

/** the demo timeline (seconds). Plaque reveal at 58.0 (>= 57.06); stone-only from 50 s. */
export const GATE_DEMO = { slam: 5.0, coin: 11.2, purses: 15.6, portal: 21.4, lift: 27.0, swap: 31.0, hand: 34.2, cart: 38.0, plaque: 58.0, stoneOnlyFrom: 50, end: 90 };
interface Shot { a: number; b: number; id: string; cam: (g: Gate, T: typeof GATE_DEMO) => (t: number) => CamState }
export const SHOTS: Shot[] = [
  { a: 0, b: 4.4, id: 'whipApproach', cam: (g) => g.camPresets.whipApproach(0, 4.4) },
  { a: 4.4, b: 8.6, id: 'slamClose', cam: (g) => g.camPresets.slamClose(4.4, 8.6) },
  { a: 8.6, b: 11.0, id: 'taxClose', cam: (g) => g.camPresets.taxClose(8.6, 11.0) },
  { a: 11.0, b: 14.6, id: 'priceClose', cam: (g) => g.camPresets.priceClose(11.0, 14.6) },
  { a: 14.6, b: 18.6, id: 'cushionClose', cam: (g) => g.camPresets.cushionClose(14.6, 18.6) },
  { a: 18.6, b: 21.2, id: 'widePush', cam: (g) => g.camPresets.widePush(18.6, 21.2) },
  { a: 21.2, b: 25.4, id: 'portalClose', cam: (g) => g.camPresets.portalClose(21.2, 25.4) },
  { a: 25.4, b: 30.2, id: 'liftTrack', cam: (g) => g.camPresets.liftTrack(25.4, 30.2) },
  { a: 30.2, b: 33.6, id: 'swapClose', cam: (g) => g.camPresets.swapClose(30.2, 33.6) },
  { a: 33.6, b: 37.4, id: 'handoverClose', cam: (g) => g.camPresets.handoverClose(33.6, 37.4) },
  { a: 37.4, b: 45.0, id: 'cartTrack', cam: (g) => g.camPresets.cartTrack(37.4, 45.0) },
  { a: 45.0, b: 50.0, id: 'gateLow', cam: (g) => g.camPresets.gateLow(45.0, 50.0) },
  { a: 50.0, b: 54.0, id: 'widePush (stone only)', cam: (g) => g.camPresets.widePush(50.0, 54.0) },
  { a: 54.0, b: 64.0, id: 'finalReveal', cam: (g) => g.camPresets.finalReveal(54.0, 64.0) },
];
/** QA shots (t >= 70, one per 2 s): static looks at the pieces, for full-res review */
const cs = (pos: [number, number, number], tgt: [number, number, number], fov = 60, focus = 8, aperture = 0.08): CamState => ({ pos: new THREE.Vector3(...pos).add(GATE_OFF), tgt: new THREE.Vector3(...tgt).add(GATE_OFF), fov, roll: 0, focus, aperture });
export const QA: { tt: number; c: CamState }[] = [
  { tt: 2, c: cs([-20, 2, 0], [0, 45, 0], 70, 50) }, // 70 sky
  { tt: 7, c: cs([-9, 1.2, 1.5], [-3, 1.0, 0], 50, 6) }, // 72 barrier down, low
  { tt: 5.8, c: cs([-8.5, 1.9, 5.8], [-3, 0.8, 1.2], 56, 7) }, // 74 slam impact: dust at the tip + fork post
  { tt: 12, c: cs([-7.2, 1.3, 6.0], [-5.8, 0.6, 5.0], 46, 3, 0.06) }, // 76 pepper sack + coins
  { tt: 36, c: cs([-12.5, 1.5, 2.9], [-8.8, 1.1, 0.4], 52, 4) }, // 78 cart (3/4) + donkey
  { tt: 8, c: cs([-6.5, 1.6, -4.2], [-3.5, 1.0, -2.2], 44, 4) }, // 80 ruler spot + hinge post + counterweight
  { tt: 8, c: cs([-5.5, 1.5, 6.4], [-9.5, 0.7, 9.4], 50, 4, 0.06) }, // 82 crates + barrels
  { tt: 8, c: cs([-4, 3.2, -9], [-1, 2.8, 4], 66, 12, 0.06) }, // 84 west face wide from the south, props
  { tt: 8, c: cs([12, 2.2, -5], [0, 3.5, 0], 66, 14, 0.06) }, // 86 east side of the gate
  { tt: 8, c: cs([60, 4, 8], [150, 6, 0], 62, 90, 0.04) }, // 88 the road into the golden hills
];
class GateDemo {
  core: Core; scene = new THREE.Scene(); rig: InteriorRig; gate: Gate; cams: ((t: number) => CamState)[]; dummies: THREE.Group[] = [];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting(); installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    this.rig = new InteriorRig(this.scene); this.rig.key.shadow.mapSize.set(4096, 4096);
    this.scene.environment = studioEnv(this.core.renderer); this.scene.environmentIntensity = 0.28;
    const g = (this.gate = buildGate()), T = GATE_DEMO;
    this.scene.add(g.group);
    // grey stand-ins for the cast (demo only): the episode replaces them with the 2D characters
    const dm = new THREE.MeshStandardMaterial({ color: '#8a8f99', roughness: 0.8 });
    for (const [k, c] of [['ruler', '#2f8a5a'], ['sailor', '#7a4a2a'], ['traveler', '#2a8f88']] as [string, string][]) {
      const d = new THREE.Group(), a = g.anchors[k]; d.position.copy(a);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.1, 16), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })); body.position.y = 0.75;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), dm); head.position.y = 1.5; head.scale.set(0.95, 1.1, 0.8);
      d.add(body, head); d.userData.k = k; this.scene.add(d); this.dummies.push(d);
    }
    g.barrier(T.slam, 'slam', 0.55); g.coinGrow(T.coin, 1.8);
    g.purses(T.purses, () => g.anchors.sailor.clone().add(new THREE.Vector3(0.1, 1.0, 0.18)), { stagger: 0.25 });
    g.portal(T.portal, { hold: 6 });
    g.barrier(T.lift, 'lift', 2.2); g.swapBoard(T.swap);
    g.sackHandover(T.hand, 0.7, () => g.anchors.ruler.clone().add(new THREE.Vector3(0.1, 1.1, 0.3)), () => g.anchors.sailor.clone().add(new THREE.Vector3(0, 1.1, 0.2)), { then: { t0: T.cart - 1.4, dur: 0.7 } });
    g.cart(T.cart, 3.6, { arriveT0: 33.0 });
    g.plaque(T.plaque);
    this.cams = SHOTS.map((s) => s.cam(g, T));
    this.core.collect(this.scene);
  }
  frame(t0: number, _fps: number, _q: number) {
    let t = t0; const c = this.core, T = GATE_DEMO;
    let i = SHOTS.length - 1; for (let k = 0; k < SHOTS.length; k++) if (t >= SHOTS[k].a && t < SHOTS[k].b) i = k;
    const q = t >= 70 ? QA[Math.min(QA.length - 1, Math.floor((t - 70) / 2))] : null; if (q) t = q.tt; const cs = q ? q.c : this.cams[i](t), cam = c.camera;
    cam.fov = cs.fov; cam.aspect = c.W / c.H; cam.near = 0.1; cam.far = 1800; cam.updateProjectionMatrix();
    cam.position.copy(cs.pos); cam.up.set(0, 1, 0); cam.lookAt(cs.tgt); if (cs.roll) cam.rotateZ(cs.roll); cam.updateMatrixWorld();
    this.gate.setStoneOnly(t >= T.stoneOnlyFrom && t0 < 70);
    for (const d of this.dummies) d.visible = !this.gate.stoneOnly;
    this.gate.update(t, cam);
    const focus = cs.tgt.clone(); focus.y = 0;
    this.gate.light(this.rig, focus, Math.min(40, Math.max(10, cs.pos.distanceTo(cs.tgt) * 1.15)));
    const sh = this.rig.key.shadow; sh.normalBias = 0.03; sh.bias = -0.0004; sh.radius = 2;
    this.scene.updateMatrixWorld();
    c.begin(); c.setLayer(0); c.setTime(t);
    c.view(this.scene, 1, { clear: this.gate.clear(), ink: 0.62, inkFar: 140, bloom: 0.22, bloomThreshold: 0.95, focus: cs.focus, aperture: cs.aperture, post: { haze: { on: false } as never, rays: { on: false } as never, vignette: { strength: 0.26, power: 2.0, tint: [0.1, 0.05, 0.1], round: 0.6 } } });
    c.finish({ ...DEFAULT_GRADE, ...this.gate.grade() });
  }
  dispose() { this.core.dispose(); }
}
export const gateSet: FilmDef = { id: 'GateSet', duration: GATE_DEMO.end, words: [], create: async (canvas, o) => new GateDemo(canvas, o) };
