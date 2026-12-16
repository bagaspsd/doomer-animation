// "Almost History: Titanic Head-On": 2D Stumble-style characters in six cel-shaded 3D scenes. Every cut, move and expression is
// anchored to the words (times.ts T), never to raw seconds. The renderer is the engine's core (ink lines, bloom, VHS glitch).
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { StumbleActor } from '../../engine/stumble';
import { StumblePose } from '../../engine/stumbledraw';
import { easeInOutCubic, easeInOutSine, easeOutBack, easeOutCubic, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { makeSky, textPlane, V } from './kit';
import { buildBridge, buildDeck, buildUnder, Bridge, Deck, Under } from './sets1';
import { buildCut, buildExt, buildPayoff, cellWidth, cellZ, CELL_L, Cut, Ext, NCELL, Payoff } from './sets2';
import { DURATION, glitch, T } from './times';

export { DURATION };

// ---------------------------------------------------------------- scenes live far apart so lights and fog never mix
const OFF = { ext: V(0, 0, 0), bridge: V(1000, 0, 0), under: V(2000, 0, 0), cut: V(3000, 0, 0), deck: V(4000, 0, 0), payoff: V(5000, 0, 0) };
type SceneKey = keyof typeof OFF;

export interface Cam { pos: THREE.Vector3; tgt: THREE.Vector3; fov?: number; roll?: number }

// ---------------------------------------------------------------- looks
interface Look {
  top: string; hor: string; bot: string;
  sunDir?: THREE.Vector3; sunSize?: number; sunCol?: string; stars?: number;
  fog: string; fogD: number;
  hemiSky: string; hemiGround: string; hemi: number;
  keyColor: string; key: number; keyDir: THREE.Vector3;
  ink: number; bloom: number; bloomThr: number;
  tint: [number, number, number];
  grade: Partial<Grade>;
  shadow: number;
}
const dusk: Look = {
  top: '#2257c9', hor: '#ffb27a', bot: '#1a3f8f', sunDir: V(0.2, 0.05, -1), sunSize: 0.05, sunCol: '#fff0b0',
  fog: '#ffc9a0', fogD: 0.0028, hemiSky: '#cfe3ff', hemiGround: '#ffd9b0', hemi: 1.15, keyColor: '#ffe2bd', key: 2.9, keyDir: V(-0.4, 0.55, -0.6).normalize(),
  ink: 0.55, bloom: 0.16, bloomThr: 0.95, tint: [1, 1, 1], grade: { exposure: 1.0, sat: 1.12, contrast: 1.04, lift: 0.05 }, shadow: 60,
};
const LOOKS: Record<string, Look> = {
  ext: dusk,
  extBow: { ...dusk, sunDir: V(0.3, 0.07, 1), sunSize: 0.055 },
  bridge: { ...dusk, fog: '#ffd9b8', fogD: 0.0, hemi: 1.1, hemiSky: '#ffe3c2', hemiGround: '#d9a56a', key: 2.4, keyDir: V(0.3, 0.8, 0.6).normalize(), shadow: 12, grade: { exposure: 1.02, sat: 1.12, contrast: 1.05, lift: 0.05 } },
  under: { ...dusk, top: '#2fb0c8', hor: '#0b78a6', bot: '#04384f', fog: '#0a6f9c', fogD: 0.022, hemiSky: '#9fe7ff', hemiGround: '#0a5a80', hemi: 2.3, keyColor: '#d6fbff', key: 3.2, keyDir: V(-0.3, 1, 0.2).normalize(), shadow: 30, ink: 0.55, bloom: 0.25, grade: { exposure: 1.05, sat: 1.15, contrast: 1.05, lift: 0.04 } },
  cut: { ...dusk, top: '#9fd8ff', hor: '#e9f7ff', bot: '#9fd0f5', sunSize: 0, fog: '#d8efff', fogD: 0.0, hemiSky: '#ffffff', hemiGround: '#b9d6f2', hemi: 1.5, keyColor: '#ffffff', key: 2.4, keyDir: V(-0.3, 1, -0.4).normalize(), shadow: 14, grade: { exposure: 1.0, sat: 1.1, contrast: 1.06, lift: 0.05 } },
  deck: { ...dusk, top: '#2f7be8', hor: '#bfe3ff', bot: '#3a7ad0', sunDir: V(-0.5, 0.35, -1), sunSize: 0.04, fog: '#cfe6ff', fogD: 0.002, hemiSky: '#e6f3ff', hemiGround: '#e9c79a', hemi: 1.2, keyColor: '#fff1d6', key: 3.0, keyDir: V(-0.4, 0.7, 0.5).normalize(), shadow: 16, grade: { exposure: 1.02, sat: 1.12, contrast: 1.05, lift: 0.05 } },
  payoff: { ...dusk, top: '#4a63d8', hor: '#ffb066', bot: '#c0597a', sunDir: V(0.15, 0.07, 1), sunSize: 0.085, sunCol: '#fff2c4', fog: '#ffb48a', fogD: 0.0035, hemiSky: '#ffd6c0', hemiGround: '#c0597a', hemi: 1.25, keyColor: '#ffc78a', key: 3.0, keyDir: V(0.1, 0.35, -1).normalize(), shadow: 40, bloom: 0.3, grade: { exposure: 1.02, sat: 1.16, contrast: 1.05, lift: 0.05 } },
};

// ---------------------------------------------------------------- shots
interface Shot {
  id: string;
  a: number;
  b: number;
  scene: SceneKey;
  look: string;
  cam: (t: number) => Cam;
  act: (t: number, f: Film) => void;
  hand?: number;
  grade?: (t: number) => Partial<Grade>;
}

const sm = (a: number, b: number, t: number) => smoothstep(a, b, t);
const R = (t: number, a: number, b: number) => remap(t, a, b);
/** shake that dies away after an impact at t0 */
function shake(t: number, t0: number, amp: number, dur = 0.9) {
  const k = t - t0;
  if (k < 0 || k > dur) return V(0, 0, 0);
  const e = Math.pow(1 - k / dur, 2) * amp;
  return V(noise1(t * 31, 1) * e, noise1(t * 29, 2) * e, noise1(t * 27, 3) * e);
}
function mv(t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, ease = easeInOutSine) {
  return p0.clone().lerp(p1, ease(R(t, a, b)));
}

// ---- the ship's whereabouts in the open-sea scene
const FACE_Z = 205; // where the iceberg's face is, found by a ray at build time (Film sets it)
let ICE_FACE = FACE_Z;
const shipZHit = () => ICE_FACE - 18.5;
function crashFold(t: number) {
  if (t < T.crash) return 0;
  const a = 0.3 * sm(T.crash, T.crash + 0.35, t);
  const b = 0.7 * easeInOutCubic(R(t, T.folds - 0.1, T.can + 0.1));
  return Math.min(1, a + b);
}
function crashZ(t: number) {
  if (t < T.crash) return shipZHit() - 20 * (T.crash - t);
  return shipZHit() + 1.2 * (1 - Math.exp(-(t - T.crash) * 4));
}

/** a deterministic bouncing ragdoll: launched at t0 from x0, bonks the deck at each time in `hits`, comes to rest at x1 */
function ragdoll(t: number, t0: number, x0: number, x1: number, hits: number[], spin: number) {
  const g = 9.8;
  const legs: [number, number, number, number][] = []; // [tStart, tEnd, xStart, xEnd]
  let ts = t0;
  let xs = x0;
  const total = hits.length;
  hits.forEach((th, i) => {
    const xe = lerp(x0, x1, (i + 1) / total + (i === total - 1 ? 0 : 0));
    legs.push([ts, th, xs, xe]);
    ts = th;
    xs = xe;
  });
  if (t < t0) return { x: x0, y: 0, air: false, bonk: 0, rot: 0, lying: 0, idx: -1 };
  for (let i = 0; i < legs.length; i++) {
    const [a, b, xa, xb] = legs[i];
    if (t >= a && t < b) {
      const k = (t - a) / (b - a);
      const T2 = b - a;
      const v = (g * T2) / 2;
      const y = v * (t - a) - 0.5 * g * (t - a) * (t - a);
      return { x: lerp(xa, xb, k), y: Math.max(0, y) * (i === 0 ? 1 : 0.55 / Math.pow(1.6, i)) * (i === 0 ? 1 : 1), air: true, bonk: 0, rot: spin * (t - t0) * Math.pow(0.82, i), lying: 0, idx: i };
    }
  }
  const last = legs[legs.length - 1];
  const since = t - last[1];
  return { x: last[3], y: 0, air: false, bonk: since < 0.18 ? 1 - since / 0.18 : 0, rot: spin * (last[1] - t0) * Math.pow(0.82, legs.length - 1), lying: 1, idx: legs.length };
}

// ---------------------------------------------------------------- the film
type Who = 'fabio' | 'lookout' | 'crew' | 'boss';

export class Film {
  core: Core;
  scene = new THREE.Scene();
  sky = makeSky();
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  ext!: Ext;
  bridge!: Bridge;
  under!: Under;
  cut!: Cut;
  deck!: Deck;
  payoff!: Payoff;
  cast: Record<Who, StumbleActor>;
  shots: Shot[];
  groups: Record<SceneKey, THREE.Object3D> = {} as Record<SceneKey, THREE.Object3D>;
  private placed = new Set<Who>();
  private curT = 0;
  private debris!: THREE.Points;
  private clang!: THREE.Mesh;
  private rig = new THREE.Raycaster();

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    return new Film(canvas, o);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 220;
    this.ext = buildExt();
    this.bridge = buildBridge();
    this.under = buildUnder();
    this.cut = buildCut();
    this.deck = buildDeck();
    this.payoff = buildPayoff();
    const sets: [SceneKey, THREE.Object3D][] = [['ext', this.ext.group], ['bridge', this.bridge.group], ['under', this.under.group], ['cut', this.cut.group], ['deck', this.deck.group], ['payoff', this.payoff.group]];
    for (const [k, g] of sets) {
      g.position.copy(OFF[k]);
      s.add(g);
      this.groups[k] = g;
    }
    // the iceberg's face, found with a ray along the ship's axis
    this.ext.berg.position.set(0, 0, 222);
    this.ext.berg.updateMatrixWorld(true);
    this.rig.set(V(0, 6, 20), V(0, 0, 1));
    const hit = this.rig.intersectObject(this.ext.berg, true)[0];
    ICE_FACE = hit ? hit.point.z : FACE_Z;
    // debris spray (impact) and the CLANG word
    const NP = 220;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP * 3), 3));
    this.debris = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#f4fbff', size: 1.1, sizeAttenuation: true }));
    this.debris.frustumCulled = false;
    this.debris.layers.set(1);
    this.ext.group.add(this.debris);
    this.clang = textPlane('CLANG!', 3.6, 1.2, { color: '#ffd23a', stroke: '#111' });
    this.clang.visible = false;
    this.cut.group.add(this.clang);
    this.cast = {
      fabio: new StumbleActor('fabio', 2.0),
      lookout: new StumbleActor('lookout', 1.8),
      crew: new StumbleActor('crew', 1.8),
      boss: new StumbleActor('boss', 2.0),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    this.shots = this.buildShots();
    this.core.collect(s);
  }

  /** place a character (scene-local feet position) */
  put(scene: SceneKey, who: Who, p: THREE.Vector3, pose: StumblePose, flip = false) {
    const a = this.cast[who];
    const w = p.clone().add(OFF[scene]);
    a.place(w.x, w.y, w.z, this.core.camera, flip);
    a.draw(this.alive(who, pose));
    this.placed.add(who);
  }
  private alive(who: Who, pose: StumblePose): StumblePose {
    const T0 = this.curT;
    const ph = 1.7 * (Object.keys(this.cast).indexOf(who) + 1);
    const blinkOk = pose.face === 'pill' || pose.face === 'cold' || pose.face === 'angry';
    return {
      ...pose,
      tilt: (pose.tilt ?? 0) + 0.025 * Math.sin(T0 * 1.6 + ph),
      bob: (pose.bob ?? 0) + 3 * Math.sin(T0 * 2.2 + ph),
      blink: pose.blink || (blinkOk && (T0 + ph * 0.61) % 3.1 < 0.08),
    };
  }

  // ------------------------------------------------------------ shot list
  private buildShots(): Shot[] {
    const self = this;
    const ex = () => self.ext;
    const br = () => self.bridge;
    // the ship in the open-sea scene
    const setShip = (p: { x?: number; y?: number; z?: number; yaw?: number; roll?: number; pitch?: number; fold?: number }) => {
      const e = ex();
      e.shipRoot.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
      e.shipRoot.rotation.set(p.pitch ?? 0, p.yaw ?? 0, p.roll ?? 0, 'YXZ');
      e.ship.setFold(p.fold ?? 0);
    };
    const bridgeCam = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, roll = 0): Cam => ({ pos: pos.clone().add(OFF.bridge), tgt: tgt.clone().add(OFF.bridge), fov, roll });
    const loc = (scene: SceneKey, pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, roll = 0): Cam => ({ pos: pos.clone().add(OFF[scene]), tgt: tgt.clone().add(OFF[scene]), fov, roll });
    const bergAt = (x: number, y: number, z: number) => br().berg.position.set(x, y, z);

    const S: Shot[] = [];

    // 1. HOOK "mountain of ice dead ahead": the bow's view of the berg
    S.push({
      id: 'bow POV: mountain of ice', a: 0, b: T.instead, scene: 'ext', look: 'extBow', hand: 0.6,
      cam: (t) => {
        const z = 60 + 30 * t;
        return loc('ext', V(0.0, 5.0, z + 10 + 1.5 * t), V(0, 13 + 4 * R(t, 0, T.instead), z + 120), lerp(62, 54, easeOutCubic(R(t, 0, T.instead))));
      },
      act: (t) => {
        ex().berg.position.set(0, 0, 222);
        setShip({ z: 60 + 30 * t, yaw: 0 });
      },
    });

    // 2. "instead of turning, he steered straight into it": the captain locks the wheel
    S.push({
      id: 'bridge: Fabio locks the wheel', a: T.instead, b: T.wait, scene: 'bridge', look: 'bridge', hand: 0.8,
      cam: (t) => bridgeCam(mv(t, T.instead, T.wait, V(0.6, 1.3, 4.6), V(0.2, 1.25, 3.5)), V(0, 1.0, 0), lerp(46, 42, R(t, T.instead, T.wait))),
      act: (t) => {
        const b = br();
        const spin = t < at4() ? 0.35 * Math.sin((t - T.instead) * 7) * Math.exp(-(t - T.instead) * 1.2) : 0;
        b.wheel.rotation.z = spin;
        b.lever.rotation.z = 0;
        bergAt(3.5, -4, lerp(-96, -34, easeInOutSine(R(t, T.instead - 0.5, T.wait))));
        self.put('bridge', 'fabio', V(0, 0, 0), { face: t < at4() ? 'pill' : 'cold', arms: 'wheel', look: 0.3 });
      },
    });
    const at4 = () => T.instead + 2.04; // "into": the wheel clunks home

    // 3. "Wait, in our timeline ... the exact opposite": the real ship, wide, then the hard swerve
    S.push({
      id: 'ext: the real ship swerves', a: T.wait, b: T.y1912 - 0.1, scene: 'ext', look: 'ext', hand: 0.5,
      cam: (t) => {
        const p = self.shipPoseReal(t);
        return loc('ext', V(-20, 8.5, p.z - 30).add(V(p.x * 0.35, 0, 0)), V(p.x * 0.6 + 6, 7, p.z + 55), lerp(52, 56, R(t, T.wait, T.y1912)), 0);
      },
      act: (t) => {
        ex().berg.position.set(0, 0, 222);
        setShip(self.shipPoseReal(t));
      },
    });

    // 4. "In 1912, the crew spotted the iceberg and slammed the wheel hard to swerve": the bridge panics
    S.push({
      id: 'bridge: spotted, slammed the wheel', a: T.y1912 - 0.1, b: T.the1, scene: 'bridge', look: 'bridge', hand: 1.2,
      cam: (t) => {
        const slam = R(t, T.slammed, T.swerve);
        const base = mv(t, T.y1912, T.slammed, V(0.2, 1.6, 7.6), V(0.1, 1.4, 6.4));
        const pos = t < T.slammed ? base : V(0.1, 1.3, 6.4 - 1.5 * easeOutCubic(slam));
        const sh = shake(t, T.slammed, 0.05, 1.5);
        return bridgeCam(pos.add(sh), V(0, 1.1, 0), lerp(48, 42, easeOutCubic(slam)), 0.16 * sm(T.slammed, T.swerve, t) * Math.sin(t * 2.2 + 1));
      },
      act: (t) => {
        const b = br();
        const sp = t < T.slammed ? 0 : -10 * (1 - Math.exp(-(t - T.slammed) * 3.2));
        b.wheel.rotation.z = sp;
        bergAt(lerp(9, -14, easeInOutSine(R(t, T.y1912, T.the1))), -4, lerp(-40, -16, R(t, T.y1912, T.the1)));
        const panic = t > T.spotted;
        self.put('bridge', 'fabio', V(0, 0, 0), { face: t > T.slammed ? 'angry' : panic ? 'panic' : 'pill', arms: 'wheel', sweat: panic ? (t * 0.7) % 1 : undefined, look: -0.4 });
        self.put('bridge', 'lookout', V(1.15, 0, 0.25), { face: panic ? 'panic' : 'pill', arms: panic ? 'pointUp' : 'down', armsFrom: 'down', armsK: R(t, T.spotted - 0.15, T.spotted + 0.2), sweat: panic ? (t * 0.9 + 0.3) % 1 : undefined, bob: panic ? 8 * Math.abs(Math.sin(t * 14)) : 0 }, true);
        self.put('bridge', 'boss', V(-1.2, 0, 0.3), { face: t > T.y1912 + 1.0 ? 'shock' : 'pill', arms: t > T.y1912 + 1.0 ? 'up' : 'down', armsFrom: 'down', armsK: R(t, T.y1912 + 1.0, T.y1912 + 1.3), tilt: 0.06 });
        b.bell.rotation.z = Math.sin(t * 18) * 0.5 * Math.exp(-Math.max(0, t - T.spotted) * 1.5) * (t > T.spotted ? 1 : 0);
      },
    });

    // 5. "The ice sliced open the side of the ship": underwater, ice scraping the hull, sparks
    const scrape = (t: number) => {
      const k = R(t, T.the1, T.later);
      return 24 - 40 * k;
    };
    S.push({
      id: 'underwater: the ice scrapes the hull', a: T.the1, b: T.later, scene: 'under', look: 'under', hand: 1.4,
      cam: (t) => {
        const zc = scrape(t);
        return loc('under', V(-1.1, 1.8, zc + 12), V(-0.2, 0.3, zc - 3.5), 56, 0.08 * Math.sin(t * 1.3));
      },
      act: (t) => {
        self.under.update(t, { scrapeA: scrape(t), scrapeB: 24 });
      },
    });

    // 6. "three hours later, the unsinkable giant was gone": she tilts and goes under
    const sinkPose = (t: number) => {
      const k = R(t, T.later, T.gone + 0.2);
      const e = easeInOutCubic(k);
      return { x: 58, z: 196, yaw: 1.15, roll: 0.5 * e, pitch: 0.55 * sm(0.25, 1, k), y: -22 * Math.pow(k, 1.6) };
    };
    S.push({
      id: 'ext: she sinks', a: T.later, b: T.now, scene: 'ext', look: 'ext', hand: 0.6,
      cam: (t) => loc('ext', V(88, 9, 172), V(56, 3, 200), lerp(52, 48, R(t, T.later, T.now))),
      act: (t) => {
        ex().berg.position.set(0, 0, 222);
        setShip(sinkPose(t));
      },
    });

    // 7. "Now flip the clock": VHS rewind, the sinking runs backwards
    const REW = 0.9;
    S.push({
      id: 'ext: rewind (reverse of the sinking)', a: T.now, b: T.now + REW, scene: 'ext', look: 'ext', hand: 1.0,
      cam: (t) => loc('ext', V(88, 9, 172), V(56, 3, 200), 48),
      act: (t) => {
        ex().berg.position.set(0, 0, 222);
        const tau = T.gone + 0.2 - (t - T.now) * 3.2; // runs backwards, faster
        setShip(sinkPose(Math.max(T.later, tau)));
      },
    });

    // 8. "What if the captain never turned?": back on the bridge, the captain's stare
    S.push({
      id: 'bridge: What if the captain never turned', a: T.now + REW, b: T.what2, scene: 'bridge', look: 'bridge', hand: 0.6,
      cam: (t) => bridgeCam(mv(t, T.now + REW, T.what2, V(0.35, 1.25, 3.0), V(0.1, 1.2, 2.0)), V(0, 1.15, 0), lerp(44, 38, R(t, T.now + REW, T.what2))),
      act: (t) => {
        const b = br();
        b.wheel.rotation.z = 0;
        b.lever.rotation.z = 0;
        bergAt(3.5, -4, -40);
        self.put('bridge', 'fabio', V(0, 0, 0), { face: t < T.what1 + 1.0 ? 'pill' : 'cold', arms: 'wheel', look: t < T.what1 ? 0.5 : 0 });
      },
    });

    // 9. "What if he ordered full speed": he slams the brass telegraph to FULL AHEAD
    S.push({
      id: 'bridge: telegraph to FULL AHEAD', a: T.what2, b: T.straight2, scene: 'bridge', look: 'bridge', hand: 0.9,
      cam: (t) => {
        const sh = shake(t, T.speed, 0.07, 0.8);
        return bridgeCam(mv(t, T.what2, T.straight2, V(-1.0, 1.5, 7.0), V(-1.5, 1.5, 5.8)).add(sh), V(-1.5, 1.3, 0.2), lerp(52, 47, R(t, T.what2, T.straight2)), 0.0);
      },
      act: (t) => {
        const b = br();
        const k = R(t, T.full, T.speed);
        b.lever.rotation.z = -2.25 * easeOutBack(k, 1.9);
        b.wheel.rotation.z = 0;
        b.bell.rotation.z = t > T.speed ? Math.sin((t - T.speed) * 20) * 0.6 * Math.exp(-(t - T.speed) * 2.2) : 0;
        bergAt(3.5, -4, lerp(-40, -22, R(t, T.what2, T.straight2)));
        const slam = R(t, T.full - 0.1, T.speed);
        self.put('bridge', 'fabio', V(-0.85, 0, 0.1), { face: slam > 0.2 ? 'angry' : 'cold', arms: 'slamL', armsFrom: 'wheel', armsK: R(t, T.what2 + 0.4, T.full), look: -0.5, squash: t > T.speed && t < T.speed + 0.15 ? 0.3 : 0, lean: -0.1 * slam });
      },
    });

    // 10. "straight into the ice?": a fast push at the berg
    S.push({
      id: 'bow POV: full ahead at the ice', a: T.straight2, b: T.here, scene: 'ext', look: 'extBow', hand: 1.2,
      cam: (t) => {
        const z = 120 + 34 * (t - T.straight2) + 25 * (t - T.straight2) * (t - T.straight2);
        return loc('ext', V(0, 5.2, z + 12), V(0, 13, z + 130), lerp(52, 66, R(t, T.straight2, T.here)));
      },
      act: (t) => {
        ex().berg.position.set(0, 0, 222);
        setShip({ z: 120 + 34 * (t - T.straight2) + 25 * (t - T.straight2) * (t - T.straight2) });
      },
    });

    // 11-14. the cutaway
    self.cutShots(S, loc);

    // 15. "In this timeline, there's a massive crash": the bow meets the ice
    S.push({
      id: 'ext: massive crash', a: T.in2, b: T.the3, scene: 'ext', look: 'ext', hand: 0.8,
      cam: (t) => {
        const z = crashZ(t);
        const sh = shake(t, T.crash, 0.9, 1.0);
        return loc('ext', V(-16, 8, z - 9).add(sh), V(1, 4, z + 14), lerp(56, 50, R(t, T.in2, T.the3)), 0.05 * Math.sin(t * 40) * (t > T.crash && t < T.crash + 0.6 ? 1 : 0));
      },
      act: (t) => {
        ex().berg.position.set(0, 0, 222);
        setShip({ z: crashZ(t), fold: crashFold(t), pitch: 0.03 * Math.sin((t - T.crash) * 9) * (t > T.crash ? Math.exp(-(t - T.crash) * 2) : 0) });
        self.debrisUpdate(t, T.crash);
      },
    });

    // 16. "The crew flies across the deck": comical BONK tumbles
    S.push({
      id: 'deck: the crew flies across the deck', a: T.the3, b: T.front2, scene: 'deck', look: 'deck', hand: 1.0,
      cam: (t) => {
        const sh = shake(t, T.the3, 0.12, 1.2);
        return loc('deck', V(-0.3, 1.6, 10.2).add(sh), V(-0.2, 1.1, 0), 52, 0.04 * Math.sin(t * 5));
      },
      act: (t) => self.tumble(t),
    });

    // 17. "the front nose folds like a tin can": the bow crumples
    S.push({
      id: 'ext: the nose folds like a tin can', a: T.front2, b: T.then, scene: 'ext', look: 'ext', hand: 0.8,
      cam: (t) => {
        const z = crashZ(t);
        const sh = shake(t, T.folds, 0.35, 1.0);
        return loc('ext', mv(t, T.front2, T.then, V(-20, 7.5, z - 14), V(-17, 6.5, z - 6)).add(sh), V(0, 3.2, z + 9), lerp(52, 46, R(t, T.front2, T.then)));
      },
      act: (t) => {
        ex().berg.position.set(0, 0, 222);
        setShip({ z: crashZ(t), fold: crashFold(t) });
      },
    });

    // 18. "and then, nothing": the crew stands up, shocked, the deck level
    S.push({
      id: 'deck: standing up, shocked', a: T.then, b: T.the4, scene: 'deck', look: 'deck', hand: 0.5,
      cam: (t) => loc('deck', mv(t, T.then, T.the4, V(0.15, 1.5, 10.5), V(0.15, 1.35, 8.6)), V(0.15, 1.15, 0), 48),
      act: (t) => self.tumble(t),
    });

    // 19. "The ship just sits there, floating": sunrise
    self.payoffShots(S, loc);
    return S;
  }

  private shipPoseReal(t: number) {
    // the real ship: 14 m/s, a hard turn to starboard at "exact opposite"
    const v = 14;
    const t0 = T.wait;
    const psi = (u: number) => 0.95 * easeOutCubic(R(u, T.exact, T.exact + 1.0));
    let x = 0;
    let z = 30;
    const n = Math.max(1, Math.ceil((t - t0) * 30));
    const dt = (t - t0) / n;
    for (let i = 0; i < n; i++) {
      const p = psi(t0 + (i + 0.5) * dt);
      x += Math.sin(p) * v * dt;
      z += Math.cos(p) * v * dt;
    }
    const heel = 0.2 * sm(T.exact, T.exact + 0.9, t);
    return { x, z, yaw: psi(t), roll: heel, pitch: 0 };
  }

  private debrisUpdate(t: number, t0: number) {
    const NP = 220;
    const p = this.debris.geometry.attributes.position.array as Float32Array;
    const k = t - t0;
    this.debris.visible = k > 0 && k < 2.6;
    if (!this.debris.visible) return;
    const hs = (n: number) => {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < NP; i++) {
      const a = hs(i) * Math.PI * 2;
      const sp = 3 + hs(i + 9) * 16;
      p[i * 3] = Math.cos(a) * sp * k * 0.9 + (hs(i + 3) - 0.5) * 3;
      p[i * 3 + 1] = 3 + Math.abs(Math.sin(a)) * sp * k * 0.8 + hs(i + 5) * 6 * k - 9.8 * 0.5 * k * k * (0.4 + hs(i + 7));
      p[i * 3 + 2] = ICE_FACE - 2 - hs(i + 11) * 10 * k * 0.6;
    }
    this.debris.geometry.attributes.position.needsUpdate = true;
    (this.debris.material as THREE.PointsMaterial).size = 1.3 * (1 - k / 3);
  }

  /** the three crewmen: flung, bonking across the deck, lying there, then standing up shocked */
  private tumble(t: number) {
    const hitsB = [T.flies, T.flies + 0.5, T.flies + 0.95];
    const hitsC = [T.flies + 0.44, T.flies + 0.9, T.flies + 1.3];
    const hitsL = [T.flies + 0.94, T.flies + 1.34];
    const spec: [Who, number, number, number[], number, number][] = [
      ['boss', -3.0, 1.5, hitsB, 5.5, 0.2],
      ['crew', -2.2, -1.2, hitsC, -6.5, -0.1],
      ['lookout', -1.4, 0.15, hitsL, 7.0, 0.35],
    ];
    const up = T.then + 0.3;
    for (const [who, x0, x1, hits, spin, zz] of spec) {
      const launch = T.the3 + 0.12;
      const r = ragdoll(t, launch, x0, x1, hits, spin);
      const rest = hits[hits.length - 1];
      // lying on the deck face-up or on the side until they stand
      const lyingRot = who === 'crew' ? -1.5 : 1.5;
      let rot = r.rot;
      let dy = 0;
      let face: StumblePose['face'] = 'dizzy';
      let arms = 'fall';
      let squash = r.bonk * 0.5;
      if (r.lying) {
        const settle = 1 - Math.exp(-(t - rest) * 6);
        rot = lerp(r.rot % (Math.PI * 2), lyingRot, settle);
        dy = 220 * Math.abs(Math.sin(rot)) * 1;
        face = 'dizzy';
      }
      if (t > up) {
        const k = easeOutBack(R(t, up, up + 0.55), 1.5);
        rot = lerp(lyingRot, 0, k);
        dy = lerp(220 * Math.abs(Math.sin(lyingRot)), 0, k);
        face = k > 0.7 ? 'shock' : 'dizzy';
        arms = k > 0.8 ? 'headgrab' : 'fall';
        squash = (1 - k) * 0.1;
      }
      const standing = t > up + 0.55;
      this.put('deck', who, V(r.lying ? r.x : r.x, r.y, zz), {
        face: standing ? 'shock' : face,
        arms: standing ? 'headgrab' : arms,
        rot: standing ? 0 : rot,
        dy: standing ? 0 : dy,
        squash: standing ? 0.04 * Math.sin((t - up) * 9) : squash,
        legSpread: r.lying && !standing ? 0.7 : r.air ? 1 : 0,
        sweat: standing ? (t * 0.8) % 1 : undefined,
        brow: standing ? 1 : 0,
      });
    }
  }

  // ------------------------------------------------------------ cutaway shots
  private cutShots(S: Shot[], loc: (scene: SceneKey, pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, roll?: number) => Cam) {
    const self = this;
    const C = () => self.cut;
    const showCells = (n: number) => C().cells.forEach((c, i) => (c.g.visible = i < n));
    void showCells;
    // shared per-frame state for the whole cutaway: derived from t only
    const state = (t: number) => {
      const c = C();
      // reset
      c.ship.rotation.set(0, 0, 0);
      c.ship.position.set(0, 0, 0);
      c.berg.visible = false;
      c.tip.scale.set(1, 1, 0.78);
      c.tip.rotation.set(Math.PI / 2, 0, Math.PI / 4);
      c.tip.position.set(0, 0.72, NCELL * CELL_L + 0.75);
      c.oceanFront.visible = false;
      c.lockIcon.visible = false;
      self.clang.visible = false;
      c.alarm.intensity = 0;
      const popStart = T.built - 0.15; // the compartments appear as "built like an ice cube tray" starts
      c.cells.forEach((cell, i) => {
        // dividers (bulkheads) rise one by one from "built" to "walls"
        const kb = R(t, T.built + i * 0.09, T.built + i * 0.09 + 0.3);
        cell.bulk.scale.y = Math.max(0.001, easeOutBack(kb, 1.4));
        cell.bulk.visible = t > T.built || false;
        // the ice cube drops into each tray cell on "ice cube tray"
        const kc = R(t, T.ice3 + i * 0.045, T.ice3 + i * 0.045 + 0.35);
        cell.tray.visible = kc > 0 && t < T.walls - 0.2;
        cell.tray.position.y = lerp(3.4, 0.45, kc * kc);
        cell.tray.scale.setScalar(t > T.walls - 0.55 ? Math.max(0.01, 1 - R(t, T.walls - 0.55, T.walls - 0.2)) : 1);
        cell.door.position.y = 3.0;
        cell.door.visible = false;
        cell.water.scale.set(1, 0.001, 1);
        cell.g.scale.set(1, 1, 1);
        cell.g.position.z = cellZ(i);
        cell.rip.visible = false;
        cell.mats.forEach((m, j) => m.color.copy(cell.base[j]));
        cell.rip.scale.set(1, 1, 1);
        cell.rip.position.x = cellWidth(i) / 2 + 0.02;
        void popStart;
      });
      return c;
    };
    // a shared dressing function: flooding, crush, doors
    const swerveFlood = (t: number, c: Cut) => {
      // the scrape runs down the starboard side from compartment 10 to 5 (indices 9 .. 4), each floods a moment after the ice passes
      const k0 = T.swerving + 0.1;
      const k1 = T.six + 1.4;
      const zIce = lerp(cellZ(10), cellZ(3), easeInOutSine(R(t, k0, k1)));
      c.berg.visible = t > T.swerving - 0.6 && t < T.under + 0.6;
      const bk = R(t, T.swerving - 0.6, T.swerving + 0.15);
      c.berg.position.set(lerp(7.5, cellWidth(8) / 2 + 1.35, easeOutCubic(bk)), 0, t < k0 ? lerp(cellZ(11) + 4, cellZ(10), bk) : zIce);
      c.berg.scale.setScalar(1);
      for (let i = 3; i <= 9; i++) {
        const tPass = k0 + (k1 - k0) * ((cellZ(10) - cellZ(i)) / (cellZ(10) - cellZ(3)));
        if (t > tPass) {
          const cell = c.cells[i];
          cell.rip.visible = true;
          cell.water.scale.y = Math.max(0.001, easeOutCubic(R(t, tPass + 0.1, tPass + 1.1)) * 0.92);
        }
      }
      const sink = R(t, T.six, T.under + 0.2);
      c.ship.rotation.z = 0.2 * easeInOutCubic(sink);
      c.ship.rotation.x = -0.12 * easeInOutCubic(sink);
      c.ship.position.y = -0.9 * easeInOutCubic(sink);
      c.alarm.intensity = 18 * (0.5 + 0.5 * Math.sin(t * 9)) * sm(T.six, T.six + 0.4, t);
    };
    const headOn = (t: number, c: Cut) => {
      // the ice comes in from the bow, crushes the first two compartments (indices 15, 14); the doors behind slam shut
      const tHit = T.crushes;
      c.berg.visible = t > T.but - 0.3;
      const zFront = NCELL * CELL_L;
      const approach = R(t, T.but - 0.3, tHit);
      c.berg.position.set(0, 0, lerp(zFront + 9, zFront + 1.3, easeInOutCubic(approach)));
      const push = sm(tHit, T.boxes + 0.05, t);
      c.berg.position.z -= 1.5 * push;
      c.berg.scale.setScalar(1);
      for (const i of [14, 15]) {
        const cell = c.cells[i];
        const sq = 1 - 0.62 * easeOutCubic(R(t, tHit + (i === 15 ? 0 : 0.28), tHit + (i === 15 ? 0.25 : 0.55)));
        cell.g.scale.z = sq;
        cell.g.position.z = cellZ(i) - (1 - sq) * CELL_L * (i === 15 ? 1.0 : 0.5) - (i === 15 ? 0 : (1 - c.cells[15].g.scale.z) * 0);
        const rr = R(t, tHit + (i === 15 ? 0 : 0.28), tHit + 0.7);
        cell.water.scale.y = Math.max(0.001, 0.95 * easeOutCubic(R(t, tHit + 0.35, tHit + 1.1)));
        cell.mats.forEach((m) => m.color.lerp(new THREE.Color('#e5301f'), 0.55 * rr));
        cell.rip.visible = rr > 0.1;
        cell.rip.position.x = 0;
        cell.rip.scale.set(2.6, 1, 1);
      }
      c.tip.scale.set(1, 1, 0.78 * (1 - 0.55 * easeOutCubic(R(t, tHit, tHit + 0.4))));
      c.tip.position.z = NCELL * CELL_L + 0.75 - 1.15 * easeOutCubic(R(t, tHit, tHit + 0.4));
      c.oceanFront.visible = t > tHit;
      // all the bulkhead doors slam shut, front to back, on "slam shut"
      c.cells.forEach((cell, i) => {
        const d = (NCELL - 1 - i) * 0.018;
        const kd = R(t, T.slam + d, T.slam + d + 0.09);
        cell.door.position.y = lerp(3.0, 0.64, kd * kd);
        cell.door.visible = kd > 0.001;
      });
      const clangK = t - T.slam;
      self.clang.visible = clangK > 0 && clangK < 0.9;
      self.clang.position.set(0, 3.4, 19.5);
      self.clang.rotation.set(-0.9, 0, 0.12);
      self.clang.scale.setScalar(easeOutBack(R(t, T.slam, T.slam + 0.14), 2.6) * (1 - 0.3 * R(clangK, 0.5, 0.9)));
      c.lockIcon.visible = t > T.lock;
      c.lockIcon.position.set(0, 1.7, cellZ(13) + 0.2);
      c.lockIcon.scale.setScalar(easeOutBack(R(t, T.lock, T.lock + 0.25), 2.0));
      const sh = shake(t, T.slam, 0.05, 0.5);
      c.ship.position.add(sh);
    };
    void headOn;
    const invEase = (x: number) => x; // water follows the ice linearly down the side
    void invEase;

    // 11. "Here is why it works. The Titanic wasn't one giant room": an empty hull, one giant room
    S.push({
      id: 'cutaway: one giant room', a: T.here, b: T.built - 0.5, scene: 'cut', look: 'cut', hand: 0.6,
      cam: (t) => loc('cut', mv(t, T.here, T.built - 0.5, V(-0.6, 30, -4), V(0.6, 24, 4)), mv(t, T.here, T.built - 0.5, V(0, 0, 11.5), V(0, 0, 14)), 54),
      act: (t) => {
        state(t);
        C().cells.forEach((c) => (c.bulk.visible = false));
      },
    });
    // 12. "It was built like an ice cube tray with 16 watertight walls": cubes drop in, the walls rise
    S.push({
      id: 'cutaway: ice cube tray, 16 walls', a: T.built - 0.5, b: T.swerving, scene: 'cut', look: 'cut', hand: 0.6,
      cam: (t) => loc('cut', mv(t, T.built - 0.5, T.swerving, V(0.6, 24, 4), V(-1.0, 19, 5.0), easeInOutSine), mv(t, T.built - 0.5, T.swerving, V(0, 0, 14), V(0, 0, 11)), 52),
      act: (t) => state(t),
    });
    // 13. "Swerving scraped open six sections down the side, pulling the whole ship under"
    S.push({
      id: 'cutaway: swerve floods six', a: T.swerving, b: T.but, scene: 'cut', look: 'cut', hand: 1.0,
      cam: (t) => {
        const sink = easeInOutCubic(R(t, T.six, T.under + 0.2));
        return loc('cut', V(-2.0, 21, 2.4 + 0 * t), V(0.2, 0, 10.2), 50, 0.1 * sink + 0.04 * Math.sin(t * 6) * sm(T.swerving, T.swerving + 0.3, t));
      },
      act: (t) => {
        const c = state(t);
        c.cells.forEach((cell) => (cell.bulk.visible = true));
        swerveFlood(t, c);
      },
    });
    // 14. "But hitting head-on only crushes the first two front boxes, while the steel doors behind them slam shut"
    S.push({
      id: 'cutaway: head-on crushes two, doors slam', a: T.but, b: T.in2, scene: 'cut', look: 'cut', hand: 1.0,
      cam: (t) => {
        const k = R(t, T.but, T.in2);
        return loc('cut', mv(t, T.but, T.in2, V(1.2, 19, 15.5), V(0.0, 15.5, 14.5), easeInOutSine), V(0, 0, lerp(23.5, 21.0, k)), lerp(50, 52, k));
      },
      act: (t) => {
        const c = state(t);
        c.cells.forEach((cell) => (cell.bulk.visible = true));
        headOn(t, c);
      },
    });
  }

  // ------------------------------------------------------------ payoff shots
  private payoffShots(S: Shot[], loc: (scene: SceneKey, pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, roll?: number) => Cam) {
    const self = this;
    const P = () => self.payoff;
    const bob = (t: number) => 0.14 * Math.sin(t * 1.3);
    const shipPlace = (t: number) => {
      const p = P();
      p.shipRoot.position.y = -0.25 + bob(t);
      p.shipRoot.rotation.z = 0.035 * Math.sin(t * 0.9);
    };
    const boat = (t: number, show = true) => {
      const p = P();
      p.lifeboat.visible = show;
      p.lifeboat.position.set(0.8, 0.35 + bob(t * 1.4) * 1.3, 7.0);
      p.lifeboat.rotation.set(0.03 * Math.sin(t * 1.5), -0.5, 0.05 * Math.sin(t * 1.1));
    };
    const icons = (t: number) => {
      const p = P();
      const pop = (g: THREE.Object3D, t0: number, base = 1) => {
        g.visible = t >= t0;
        g.scale.setScalar(base * Math.max(0.001, easeOutBack(R(t, t0, t0 + 0.28), 2.2)));
      };
      // the shrink-out of icons at the end
      const fadeOut = (t0: number, t1: number) => 1 - R(t, t0, t1);
      for (const m of p.fadeMats) {
        m.transparent = true;
        (m as THREE.MeshStandardMaterial).opacity = 1;
      }
      p.wreck.position.set(-0.55, 3.9 + 0.12 * Math.sin(t * 2.2), 0);
      pop(p.wreck, T.wreck - 0.05);
      p.wreck.scale.multiplyScalar(t > T.blockbuster - 0.2 ? Math.max(0.001, 1 - R(t, T.blockbuster - 0.2, T.blockbuster + 0.15) * 0.45) : 1);
      p.xWreck.position.copy(p.wreck.position).add(V(0, 0, -0.35));
      p.xWreck.visible = t > T.sea - 0.1;
      p.xWreck.scale.setScalar(Math.max(0.001, easeOutBack(R(t, T.sea - 0.1, T.sea + 0.2), 2.4)) * p.wreck.scale.x);
      p.clap.position.set(0.5, 2.1 + 0.12 * Math.sin(t * 2.0 + 1), 0);
      p.clap.rotation.set(0, Math.PI, 0.08 * Math.sin(t * 1.4));
      p.wreck.rotation.set(0, Math.PI, 0);
      p.xWreck.rotation.set(0, Math.PI, 0);
      p.xClap.rotation.set(0, Math.PI, 0);
      pop(p.clap, T.blockbuster - 0.1);
      p.clapArm.rotation.z = -0.9 * (1 - easeOutBack(R(t, T.movie - 0.05, T.movie + 0.12), 1.3)) * (t > T.blockbuster ? 1 : 0.0);
      p.xClap.position.copy(p.clap.position).add(V(0, 0, -0.4));
      p.xClap.visible = t > T.movie;
      p.xClap.scale.setScalar(Math.max(0.001, easeOutBack(R(t, T.movie, T.movie + 0.22), 2.4)));
      // the first two icons clear away as the safety icons arrive
      const out = t > T.safety - 0.35 ? Math.max(0.001, fadeOut(T.safety - 0.35, T.safety + 0.15)) : 1;
      for (const g of [p.wreck, p.clap, p.xWreck, p.xClap]) g.scale.multiplyScalar(out);
      p.safety.forEach((g, i) => {
        const t0 = T.safety + 0.05 + i * 0.22;
        const base: [number, number, number][] = [[-0.95, 2.1, 0], [0.9, 3.1, 0], [-0.7, 4.2, 0]];
        g.position.set(base[i][0], base[i][1] + 0.12 * Math.sin(t * 2.1 + i), base[i][2]);
        g.rotation.y = Math.PI + 0.5 * Math.sin(t * 1.3 + i);
        g.visible = t >= t0;
        const appear = easeOutBack(R(t, t0, t0 + 0.28), 2.0);
        const gone = 1 - easeInOutCubic(R(t, T.today + 0.3 + i * 0.25, T.written + 0.3 + i * 0.12));
        g.scale.setScalar(Math.max(0.001, appear * gone));
        g.rotation.z = 0.5 * (1 - gone);
        g.position.y += 1.2 * (1 - gone);
      });
      // opacity of everything fades together with scale for the "fade away"
      const ofade = 1 - R(t, T.today + 0.5, T.written + 0.35) * 0.9;
      for (const m of p.fadeMats) (m as THREE.MeshStandardMaterial).opacity = ofade;
    };
    const hideIcons = () => {
      const p = P();
      [p.wreck, p.clap, p.xWreck, p.xClap, ...p.safety].forEach((g) => (g.visible = false));
    };
    const crowd = (t: number, mood: 'relieved' | 'happy') => {
      const bt = P().lifeboat;
      const o = (dx: number) => V(bt.position.x + dx * Math.cos(0.5), bt.position.y + 0.35, bt.position.z + dx * Math.sin(0.5) * 0.0);
      const j = (i: number) => (mood === 'happy' ? Math.abs(Math.sin(t * 7 + i * 1.7)) * 10 : 0);
      self.put('payoff', 'crew', o(-0.95), { face: mood, arms: 'cheer', bob: 4 + j(0) * 3, squash: mood === 'happy' ? 0.1 * Math.sin(t * 14) : 0 });
      self.put('payoff', 'lookout', o(0.05), { face: mood, arms: 'cheer', bob: 4 + j(1) * 3, squash: mood === 'happy' ? 0.1 * Math.sin(t * 14 + 1) : 0 }, true);
      self.put('payoff', 'boss', o(1.05), { face: mood, arms: 'cheer', bob: 4 + j(2) * 3, squash: mood === 'happy' ? 0.1 * Math.sin(t * 14 + 2) : 0 });
    };
    const setLook = () => {
      const p = P();
      void p;
    };
    void setLook;

    // 19. "The ship just sits there, floating"
    S.push({
      id: 'payoff: dented ship floating at sunrise', a: T.the4, b: T.y1500, scene: 'payoff', look: 'payoff', hand: 0.5,
      cam: (t) => loc('payoff', mv(t, T.the4, T.y1500, V(-17, 3.4, -10), V(-13, 4.0, -4), easeInOutSine), mv(t, T.the4, T.y1500, V(-4, 4.8, 34), V(-4, 5.0, 34)), lerp(52, 46, R(t, T.the4, T.y1500))),
      act: (t) => {
        P().ship.setFold(0.9);
        shipPlace(t);
        boat(t, false);
        hideIcons();
      },
    });
    // 20. "1500 people survive."
    const NUM = textPlane('1500', 3.6, 1.5, { color: '#ffe14a', stroke: '#111' });
    NUM.visible = false;
    self.payoff.group.add(NUM);
    S.push({
      id: 'payoff: 1500 survive in the lifeboat', a: T.y1500, b: T.no, scene: 'payoff', look: 'payoff', hand: 0.8,
      cam: (t) => loc('payoff', mv(t, T.y1500, T.no, V(-1.6, 1.5, 2.6), V(-0.6, 1.6, 3.4), easeInOutSine), V(0.8, 1.55, 7.0), 54),
      act: (t) => {
        P().ship.setFold(0.9);
        shipPlace(t);
        boat(t);
        hideIcons();
        crowd(t, t > T.survive - 0.2 ? 'happy' : 'relieved');
        NUM.visible = t > T.y1500 && t < T.no;
        NUM.position.set(0.8, 2.95 + 0.08 * Math.sin(t * 3), 7.0);
        NUM.lookAt(self.core.camera.position);
        NUM.scale.setScalar(Math.max(0.001, easeOutBack(R(t, T.y1500, T.y1500 + 0.3), 2.4)) * 0.75 * (1 - 0.6 * R(t, T.no - 0.25, T.no)));
      },
    });
    // 21. "No famous wreck at the bottom of the sea, no blockbuster movie": two icons crossed out
    S.push({
      id: 'payoff: no wreck, no movie (crossed out)', a: T.no, b: T.safety, scene: 'payoff', look: 'payoff', hand: 0.7,
      cam: (t) => loc('payoff', mv(t, T.no, T.safety, V(0, 3.0, -8.0), V(0, 3.2, -7.0), easeInOutSine), V(0, 3.1, 0), 48),
      act: (t) => {
        NUM.visible = false;
        P().ship.setFold(0.9);
        shipPlace(t);
        boat(t, false);
        icons(t);
        for (const w of ['crew', 'lookout', 'boss'] as Who[]) self.cast[w].hide();
      },
    });
    // 22. "and the safety laws that protect your cruise ship today never even written": icons fade away
    S.push({
      id: 'payoff: safety rules fade away', a: T.safety, b: T.end + 1, scene: 'payoff', look: 'payoff', hand: 0.7,
      cam: (t) => loc('payoff', mv(t, T.safety, T.end, V(0, 3.0, -7.0), V(0, 3.6, -3.4), easeInOutSine), mv(t, T.safety, T.end, V(0, 3.1, 0), V(-3, 5.0, 30), easeInOutSine), lerp(48, 44, R(t, T.safety, T.end))),
      act: (t) => {
        NUM.visible = false;
        P().ship.setFold(0.9);
        shipPlace(t);
        boat(t, false);
        icons(t);
      },
    });
  }

  // ------------------------------------------------------------ rendering
  private aim(q: THREE.PerspectiveCamera, c: Cam) {
    q.fov = c.fov ?? 50;
    q.updateProjectionMatrix();
    q.position.copy(c.pos);
    q.up.set(0, 1, 0);
    q.lookAt(c.tgt);
    if (c.roll) q.rotateZ(c.roll);
    q.updateMatrixWorld();
  }
  private shotAt(t: number) {
    for (const s of this.shots) if (t >= s.a && t < s.b) return s;
    return this.shots[this.shots.length - 1];
  }
  private setLook(look: Look, cam: Cam, scene: SceneKey) {
    const s = this.scene;
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    this.key.color.set(look.keyColor);
    this.key.intensity = look.key;
    const o = OFF[scene];
    const c = cam.tgt;
    this.key.target.position.copy(c);
    this.key.position.copy(c).addScaledVector(look.keyDir, 80);
    const sc = this.key.shadow.camera;
    if (sc.right !== look.shadow) {
      sc.left = sc.bottom = -look.shadow;
      sc.right = sc.top = look.shadow;
      sc.updateProjectionMatrix();
    }
    void o;
    this.fog.color.set(look.fog);
    this.fog.density = look.fogD;
    const u = this.sky.uniforms;
    u.uTop.value.set(look.top);
    u.uHor.value.set(look.hor);
    u.uBot.value.set(look.bot);
    u.uSun.value.copy(look.sunDir ?? V(0, 1, 0));
    u.uSunSize.value = look.sunSize ?? 0;
    u.uSunCol.value.set(look.sunCol ?? '#ffffff');
    u.uStars.value = look.stars ?? 0;
    this.sky.mesh.position.copy(cam.pos);
    for (const a of Object.values(this.cast)) (a.colorMat.uniforms.uTint.value as THREE.Color).setRGB(...look.tint);
    s.background = null;
  }

  frame(t: number, fps: number, quality: number) {
    const shot = this.shotAt(t);
    this.curT = t;
    for (const k of Object.keys(this.groups) as SceneKey[]) this.groups[k].visible = k === shot.scene;
    const look = LOOKS[shot.look];
    let cam = shot.cam(t);
    // handheld
    {
      const k = shot.hand ?? 1;
      const d = cam.pos.distanceTo(cam.tgt);
      const a = 0.005 * k;
      const fw = cam.tgt.clone().sub(cam.pos).normalize();
      const r = fw.clone().cross(V(0, 1, 0)).normalize();
      const u = r.clone().cross(fw).normalize();
      cam = { ...cam, tgt: cam.tgt.clone().addScaledVector(r, (noise1(t * 2.4, 21) + 0.6 * noise1(t * 5.5, 22)) * a * d).addScaledVector(u, (noise1(t * 2.2, 23) + 0.6 * noise1(t * 4.7, 24)) * a * d * 0.8), roll: (cam.roll ?? 0) + noise1(t * 1.2, 25) * 0.004 * k };
    }
    this.aim(this.core.camera, cam);
    this.placed.clear();
    shot.act(t, this);
    for (const k of Object.keys(this.cast) as Who[]) if (!this.placed.has(k)) this.cast[k].hide();
    // the sea and the open-water scene follow the camera in x/z
    if (shot.scene === 'ext') this.ext.sea.update(t, cam.pos.x - OFF.ext.x, cam.pos.z - OFF.ext.z);
    if (shot.scene === 'payoff') this.payoff.sea.update(t * 0.8, cam.pos.x - OFF.payoff.x, cam.pos.z - OFF.payoff.z);
    this.setLook(look, cam, shot.scene);
    this.core.begin();
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, 1, { clear: new THREE.Color(look.hor), ink: look.ink, inkFar: 90, bloom: look.bloom, bloomThreshold: look.bloomThr, focus: cam.pos.distanceTo(cam.tgt), aperture: 0 });
    const g: Grade = { ...DEFAULT_GRADE, ...look.grade, ...(shot.grade ? shot.grade(t) : {}) };
    // impacts flash the frame
    g.flash = (g.flash ?? 0) + 0.35 * Math.exp(-Math.max(0, t - T.crash) * 9) * (t >= T.crash ? 1 : 0) + 0.18 * Math.exp(-Math.max(0, t - T.slam) * 12) * (t >= T.slam ? 1 : 0);
    this.core.setGlitch(glitch(t), t);
    this.core.finish(g);
    void fps;
    void quality;
  }

  dispose() {
    this.core.dispose();
  }
}
