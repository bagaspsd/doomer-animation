// "Titanic Head-On" on the round-8 stack: exteriors kit (painted sky, Gerstner sea, crystal iceberg), the interiors kit's wheelhouse, ship2, the new
// Stumble performer (chars.ts), the camera rigs (camera.ts), the rich post core (AO, bokeh DoF, rays, LUT, bolder ink) and 5-frame dissolves.
// Every cut sits on a word. Everything is a pure function of t.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { StumbleActor } from '../../engine/stumble';
import { costume } from '../../engine/stumbledraw';
import { wojakSpec } from '../../engine/wojakdraw';
import { drawChar as drawWojak } from '../../engine/char/scratch'; // R10 test copy: the from-scratch drawer (after the merge wojakdraw.ts re-exports it and this copy is dropped)
import { perform, lookAt as gaze } from '../../engine/kit/chars';
import { CamState, LENS, orbit, pull, push, Rig, stumbleSubject, Subject } from '../../engine/kit/camera';
import { ATMOS, ExteriorKit, Iceberg } from '../../engine/kit/exteriors';
import { InteriorRig, setShaftPlanes, V } from '../../engine/kit/interiors';
import { ITEMS } from '../../engine/kit/interiors_items';
import { SETS, SetPiece, WHEEL } from '../../engine/kit/interiors_sets';
import { makeRealLib } from '../../engine/kit/interiors_tex';
import { LUT_PRESETS, makeLUT, installSoftShadows, installToonLighting, POST_PRESETS } from '../../engine/kit/post';
import { materials, studioEnv } from '../../engine/kit/materials';
import { bindKit } from '../../engine/kit/props';
import { easeInOutCubic, remap } from '../../engine/util';
import { buildShip2, Ship2 } from '../titanic/ship2';
import { COSTUMES, registerCostumes } from './costumes';
import { BowFoam, makeBowFoam } from './foam';
import { at, T, WORDS } from '../titanic/times';
import { registerPartA, partShotsA } from './parts/partA';
import { registerPartC, partShotsC } from './parts/partC';
import { glitchB, partShotsB, registerPartB } from './parts/partB';
import { registerPartE, partShotsE } from './parts/partE';
import { registerPartD, partShotsD } from './parts/partD';

export const DURATION = T.end;
(globalThis as { __nofoam?: boolean }).__nofoam = false;
ATMOS.dusk.haze.density = 0.0016; // a clearer evening than the preset: the iceberg must read as a crystal mountain
/** world offsets of every scene set (far apart so each one is its own universe; the camera never sees the others: group.visible is toggled per shot) */
export const OFF = { ext: V(0, 0, 0), bridge: V(1000, 0, 0), under: V(2000, 0, 0), cut: V(3000, 0, 0), deck: V(4000, 0, 0), payoff: V(5000, 0, 0) };
export type SceneKey = keyof typeof OFF;
/** what a scene tells the compositor for one frame (see HANDOFF.md) */
export interface SceneLight {
  clear: THREE.Color;
  grade: Partial<Grade>;
  ink: number;
  bloom: number;
  bloomThr: number;
  tint: [number, number, number]; // actors' uTint = tint * tintStrength
  tintStrength?: number; // default 1
  post?: any; // c.view post overrides (haze / ca ...)
}
export interface SceneDef {
  group: THREE.Object3D;
  /** advance the scene to time t (after shot.act ran); cs = this shot's camera state */
  update(t: number, cam: THREE.PerspectiveCamera, cs: CamState): void;
  /** lights/fog are applied here too; returns the frame's look */
  light(shot: Shot, t: number, cam: THREE.PerspectiveCamera, cs: CamState): SceneLight;
  /** optional: adjust the camera state before it is applied (e.g. keep the lens above a floor) */
  camFix?(cs: CamState): CamState;
}
/** the 12 background NPCs' costumes (COSTUMES keys); crowd[i] wears CROWD_COSTUMES[i] */
export const CROWD_COSTUMES = ['stoker', 'stoker', 'sailor', 'sailor', 'lookout', 'owner', 'captain', 'sailor', 'owner', 'lookout_coat', 'lookout_coat', 'sailor'];
const SCENE_KEYS = Object.keys(OFF) as SceneKey[];
// foreground props for the bridge two-shots (room coordinates)
const FG = { tele: { x: 0.62, z: 2.2, yaw: -0.5, sc: 0.8 }, rail: { x: -0.2, z: 1.7, yaw: 0.5, y: -0.6 } };
const D = 0.08; // dissolve length (5 frames at 60 fps: fast; the slow cross-fade at 0:05 is now a hard cut)

export interface Shot {
  a: number;
  b: number;
  scene: SceneKey;
  dissolve?: boolean; // comes in on a dissolve
  env?: string; // exterior atmosphere preset (default dusk)
  heading?: number; // exterior heading so the sun/moon sits in frame
  rig: (f: Film, t: number) => CamState; // absolute t
  act: (f: Film, t: number) => void;
  grade?: Partial<Grade>;
  haze?: number;
  focusAt?: THREE.Vector3; // focus on this world point (e.g. the actor's face)
}

const S = (c: CamState, o: THREE.Vector3): CamState => ({ ...c, pos: c.pos.clone().add(o), tgt: c.tgt.clone().add(o) });
const local = (rig: Rig, a: number): ((f: Film, t: number) => CamState) => (_f, t) => rig(Math.max(0, t - a));

export class Film {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  kit: ExteriorKit;
  berg: Iceberg;
  ship: Ship2;
  shipRoot = new THREE.Group();
  foam!: BowFoam;
  set: SetPiece;
  fgProps: THREE.Object3D[] = []; // foreground dressing for the two-shots (hidden in every other shot)
  cast: Record<'fabio' | 'fabioHands' | 'lookout' | 'boss' | 'crew', StumbleActor>;
  /** 12 Gray NPC background actors (see CROWD_COSTUMES); parts place them with placeCrowd(i, ...) in their shot's act; all hidden every frame */
  crowd: StumbleActor[] = [];
  /** the scene registry: every SceneKey with a def is rendered by renderShot; keys without a def render nothing but the sea-less void */
  scenes: Partial<Record<SceneKey, SceneDef>> = {};
  curShot: Shot | null = null;
  /** dissolve length in seconds (the references: median 0.28 s, both layers keep moving) */
  dissolveLen = D;
  shots: Shot[];
  private curT = 0;
  wheelObj: THREE.Object3D | null = null;
  /** the helm: small corrections while he steers, a hard clunk home on "into" */
  wheelAngle(t: number) {
    if (t < at('and')) return 0.12 * Math.sin(t * 1.3);
    if (t < at('into')) return 0.32 * Math.sin((t - at('and')) * 2.6) * Math.exp(-(t - at('and')) * 0.35);
    return 0.02 * Math.exp(-(t - at('into')) * 6) * Math.sin((t - at('into')) * 40);
  }

  static async create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    return new Film(canvas, o);
  }

  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    registerCostumes();
    installToonLighting();
    installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) }); // lens CA split the 2D outlines into red/blue copies: ~0.1 px
    const s = this.scene;
    this.rig = new InteriorRig(s);
    s.environment = studioEnv(this.core.renderer);
    s.environmentIntensity = 0.14; // less reflection: the golden wheel must not blow out the captain's hands
    bindKit(materials);
    // ---- the open sea: painted sky, Gerstner ocean, crystal iceberg, the liner
    this.kit = new ExteriorKit({ atmosphere: 'dusk', ocean: { reflection: false } });
    this.berg = new Iceberg(this.kit.env, { size: [64, 74, 42], seed: 4, cuts: 30, snow: 1.0, detail: 3 });
    this.berg.group.position.set(0, 0, 140);
    this.berg.attachOcean(this.kit.ocean!);
    this.ship = buildShip2({ lod: 1, mainmast: false });
    this.shipRoot.add(this.ship.group);
    this.foam = makeBowFoam(36, 2.7, 18);
    this.foam.group.visible = !(globalThis as { __nofoam?: boolean }).__nofoam;
    this.shipRoot.add(this.foam.group);
    const ext = new THREE.Group();
    ext.add(this.kit.group, this.berg.group, this.shipRoot);
    ext.position.copy(OFF.ext);
    s.add(ext);
    // ---- the wheelhouse
    const wheelLib = makeRealLib(7);
    { const get = wheelLib.get.bind(wheelLib); wheelLib.get = (name, opts) => get(name === 'plaster' ? 'plasterClean' : name, opts); } // clean painted walls: no cracks / chips (stray scribbles under the ink pass)
    this.set = SETS.bridge(wheelLib, 1.4, 11);
    this.set.room.group.position.copy(OFF.bridge);
    this.set.room.group.traverse((o) => { if (o.userData.wheel) this.wheelObj = o.userData.wheel as THREE.Object3D; });
    // the drifting dust motes read as yellow sparkles around the wheel: make them small and faint
    this.set.room.group.traverse((o) => {
      const pt = o as THREE.Points;
      if (pt.isPoints) { const pm = pt.material as THREE.PointsMaterial; pm.size *= 0.45; pm.opacity = Math.min(pm.opacity ?? 1, 0.35); pm.transparent = true; }
    });
    // tone down the golden wheel: no blown specular beads, so the captain's hands read cleanly against it
    this.wheelObj?.traverse((m) => {
      const me = m as THREE.Mesh;
      if (!me.isMesh) return;
      const mm = (me.material as THREE.MeshStandardMaterial).clone();
      mm.roughness = Math.max(mm.roughness, 0.62);
      mm.metalness = Math.min(mm.metalness, 0.18);
      mm.envMapIntensity = 0.15;
      if (mm.emissive) mm.emissiveIntensity = 0;
      me.material = mm;
    });
    // foreground dressing, only shown in the bridge two-shots: an engine-order telegraph and a brass rail near the lens, out of focus
    {
      const room = this.set.room;
      const fg = (name: string, x: number, z: number, yaw: number, sc: number, y = 0) => {
        const o = ITEMS[name].build({ r: room.r, lib: room.lib, animate: (f) => room.animate(f) });
        o.scale.setScalar(sc);
        room.place(o, x, z, yaw, y, false);
        o.visible = false;
        this.fgProps.push(o);
        return o;
      };
      fg('telegraph', FG.tele.x, FG.tele.z, FG.tele.yaw, FG.tele.sc);
      fg('brassRail', FG.rail.x, FG.rail.z, FG.rail.yaw, 1, FG.rail.y);
    }
    s.add(this.set.room.group);
    // ---- the client's cast
    const mk = (kind: 'wojak' | 'npc', cos: string, res: number) => new StumbleActor(wojakSpec(costume(COSTUMES.captain), kind, { costume: cos }), 1.8, { res, drawer: drawWojak });
    // White Wojak = our time-traveller host (captain, lookout); every other person is a Gray NPC
    this.cast = { fabio: mk('wojak', 'captain', 3), fabioHands: mk('wojak', 'captain', 3), lookout: mk('npc', 'lookout', 2), boss: mk('npc', 'owner', 2), crew: mk('npc', 'stoker', 2) };
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    { // the front-hands layer: only the arms/hands, drawn over the 3D wheel so the grip is never hidden by the rim or spokes
      const m = this.cast.fabioHands.mesh.material as THREE.Material; m.depthTest = false; this.cast.fabioHands.mesh.renderOrder = 999; this.cast.fabioHands.blob.visible = false;
    }
    // the background crowd: Gray NPCs, one costume each (parts may restyle with crowd[i].setSpec if the drawer allows)
    for (let i = 0; i < CROWD_COSTUMES.length; i++) {
      const a = mk('npc', CROWD_COSTUMES[i], 2);
      this.crowd.push(a);
      s.add(a.mesh, a.blob);
      a.hide();
    }
    // ---- the scene registry
    this.scenes.ext = {
      group: ext,
      update: (t, cam, cs) => {
        const shot = this.curShot!;
        this.kit.env.set(shot.env ?? 'dusk');
        this.kit.env.setHeading(shot.heading ?? 100);
        this.kit.update(t, cam);
        this.kit.env.applyLights(this.rig.hemi, this.rig.key, cs.tgt, 140);
        this.kit.env.applyFog(this.rig.fog);
        this.berg.update(t);
        (this.kit.ocean!.mat.uniforms.uGlitter as { value: number }).value = (shot.env ?? 'dusk') === 'night' ? 0.28 : 1; // moon glitter on the night sea drew a hard-edged band near the camera
      },
      light: () => ({
        clear: new THREE.Color(this.kit.env.horizonColour()), grade: this.kit.env.gradeFor(), ink: 0.55, bloom: 0.2, bloomThr: 0.95, tint: [1, 1, 1],
        post: { haze: { color: [0.8, 0.6, 0.7], density: 0.0012 }, ca: { strength: 0.0001 } },
      }),
    };
    this.scenes.bridge = {
      group: this.set.room.group,
      camFix: (cs) => { cs.pos = cs.pos.clone(); cs.pos.y = Math.max(cs.pos.y, 0.6); return cs; },
      update: (t) => {
        this.set.room.update(t);
        if (this.wheelObj) this.wheelObj.rotation.z = this.wheelAngle(t);
        this.rig.apply(this.set.mood, this.set.room.center().add(OFF.bridge), this.set.room.shadowSize(), 0.8);
      },
      light: () => ({
        clear: new THREE.Color(this.set.mood.clear), grade: this.set.mood.grade, ink: this.set.mood.ink, bloom: this.set.mood.bloom * 0.4, bloomThr: this.set.mood.bloomThr + 0.25,
        tint: [this.set.mood.tint[0], this.set.mood.tint[1], this.set.mood.tint[2]], tintStrength: 0.8,
        post: { haze: { color: [0.5, 0.5, 0.6], density: 0 }, ca: { strength: 0 } },
      }),
    };
    // @@SCENES_BEGIN  (each part: build its scene group at OFF.<key>, s.add(group), then this.scenes.<key> = {...}; before core.collect)
    // @@PART_A scenes
    registerPartA(this);
    // @@PART_B scenes
    registerPartB(this);
    // @@PART_C scenes
    registerPartC(this);
    // @@PART_D scenes
    registerPartD(this);
    // @@PART_E scenes
    registerPartE(this);
    // @@SCENES_END
    this.core.collect(s);
    this.shots = this.buildShots();
  }

  /** the liner: forward along +z, swerving to starboard after "exact opposite" */
  shipPose(t: number) {
    const v = 14;
    const psi = (u: number) => 0.9 * easeInOutCubic(remap(u, T.exact, T.exact + 1.1));
    const t0 = 4.5;
    let x = 0, z = 40;
    const n = Math.max(1, Math.ceil(Math.abs(t - t0) * 20));
    const dt = (t - t0) / n;
    for (let i = 0; i < n; i++) {
      const p = psi(t0 + (i + 0.5) * dt);
      x += Math.sin(p) * v * dt;
      z += Math.cos(p) * v * dt;
    }
    return { x, z, yaw: psi(t), roll: 0.16 * remap(t, T.exact, T.exact + 0.9) };
  }

  private buildShots(): Shot[] {
    const self = this;
    const stand = this.set.stand.clone();
    const SIDE = 0.26; // the captain stands this far to the side of the wheel's axis: a 3/4 stance, one hand reaching a little further
    const fabioAt = V(WHEEL.x + SIDE, 0, WHEEL.z - 0.07); // behind the REAL wheel, hands on its rim
    const lookAt = V(-0.7, 0, -0.55);
    const RM = (x: number, y: number, z: number) => V(x + OFF.bridge.x, y, z + OFF.bridge.z);
    const fSub: Subject = stumbleSubject(fabioAt.clone().add(OFF.bridge), 1.8, 0);
    const bridgeSub: Subject = stumbleSubject(stand.clone().add(V(0.25, 0, 0.1)).add(OFF.bridge), 1.8, 0);
    const cam3 = () => self.core.camera.position;
    const headOf = (p: THREE.Vector3, h: number) => [p.x + OFF.bridge.x, p.y + h * 0.85, p.z + OFF.bridge.z] as const;
    const ICE = V(4.0 + OFF.bridge.x, 2.6, -14); // the iceberg, out of the bridge windows
    const gazeAt = (who: THREE.Vector3, h: number, target: readonly number[] | 'cam', mirror = false) => {
      const hd = headOf(who, h);
      const c = cam3();
      return gaze({ head: hd, target: target === 'cam' ? [c.x, c.y, c.z] : target, cam: [c.x, c.y, c.z], mirror });
    };
    const apply = (pose: Record<string, unknown>, g: ReturnType<typeof gazeAt>) => {
      pose.turn = g.turn;
      pose.look = g.look;
      pose.lookY = g.lookY;
      pose.tilt = ((pose.tilt as number) ?? 0) + g.tilt;
    };
    const placeCast = (t: number, who: 'fabio' | 'lookout', clip: Parameters<typeof perform>[1], t0: number, p: THREE.Vector3, o: { flip?: boolean; yaw?: number; face?: string; mouth?: string; talk?: number; target?: readonly number[] | 'cam'; h?: number; arms?: boolean } = {}) => {
      const a = self.cast[who];
      const w = p.clone().add(OFF.bridge);
      a.place(w.x, w.y, w.z, self.core.camera, o.flip ?? false, { yaw: o.yaw ?? 0 });
      const pose = perform(who, clip, t0, t) as Record<string, unknown>;
      if (o.face) pose.face = o.face;
      if (o.mouth) pose.mouth = o.mouth;
      if (o.talk !== undefined) pose.talk = o.talk;
      if (o.arms) { const w = 0.12 * Math.sin(t * 9); pose.armL = [2.55 + w, 0.3]; pose.armR = [2.55 - w, 0.3]; } // both arms up and out of the window (a small shake), never reaching across to the captain
      if (o.target) apply(pose, gazeAt(p, o.h ?? a.height, o.target, o.flip ?? false));
      a.draw(pose as never);
    };
    const PXM = 900 / 1.8; // canvas px per metre of the 1.8 m characters
    const placeFabio = (t: number, o: { face: string; mouth?: string; yaw?: number; target?: readonly number[] | 'cam' }) => {
      const a = self.cast.fabio;
      const w = fabioAt.clone().add(OFF.bridge);
      a.place(w.x, w.y, w.z, self.core.camera, false, { yaw: o.yaw ?? 0 });
      const r = self.wheelAngle(t);
      const pose = perform('fabio', 'steer', 0, t) as Record<string, unknown>;
      delete pose.item; // no drawn wheel: his hands go to the rim of the real one
      const R = WHEEL.R * PXM, cy = WHEEL.cy * PXM;
      // the sprite is offset SIDE from the wheel's axis: express the axis in sprite pixels (screen-right metres seen by the lens x px/m)
      const cam = self.core.camera, fw = cam.getWorldDirection(new THREE.Vector3());
      const rx = -fw.z, rz = fw.x, rl = Math.hypot(rx, rz) || 1;
      const axisPx = -(((fabioAt.x - WHEEL.x) * rx + (fabioAt.z - WHEEL.z) * rz) / rl) * PXM;
      // hands grip the real rim at ten and two o'clock, midway between two spokes (so no spoke handle sits under a hand); the grip turns with the wheel
      // (the wheel's z-rotation is counter-clockwise on screen, so a clockwise-from-top rim angle goes DOWN by r). The arms+hands are re-drawn by the front layer (depthTest off).
      const th = 1.18, hr = R * 0.97;
      pose.handL = [axisPx + hr * Math.sin(-th - r), -(cy + hr * Math.cos(-th - r) + 2)];
      pose.handR = [axisPx + hr * Math.sin(th - r), -(cy + hr * Math.cos(th - r) + 2)];
      pose.holdL = 'wheel'; pose.holdR = 'wheel';
      (pose as any).stretch = 0.9; // the far arm reaches across the 3/4 offset
      (pose as any).hatLift = 0; // the cap sits snug: band low on the forehead just above the brows, no lift
      pose.face = o.face;
      (pose as any).headDy = ((pose as any).headDy ?? 0) + (o.face === 'smug' ? 0 : 10); // seat the head a little into the collar: the long neck column under the jaw (as wide as the head) disappears
      if (o.mouth) pose.mouth = o.mouth;
      if (o.target) apply(pose, gazeAt(fabioAt, 1.8, o.target));
      if (typeof pose.turn === 'number') pose.turn = Math.max(-0.78, Math.min(0.78, pose.turn)); // a strong turn flips the body to 3/4 and hides the far arm: keep both hands on the rim (the head still turns 3/4 above 0.35)
      a.draw(pose as never);
      const hb = self.cast.fabioHands;
      hb.place(w.x, w.y, w.z, self.core.camera, false, { yaw: o.yaw ?? 0 });
      hb.draw({ ...(pose as object), onlyArms: true } as never);
    };
    const shipSet = (t: number) => {
      const p = self.shipPose(t);
      self.shipRoot.position.set(p.x, 0, p.z);
      self.shipRoot.rotation.set(0, p.yaw, p.roll, 'YXZ');
      self.ship.setFold(0);
      self.ship.update(t);
      self.foam.update(t, 1);
    };
    const shots: Shot[] = [];
    // @@PART_A acts
    // @@PART_B acts
    // @@PART_C acts
    // @@PART_D acts
    // @@PART_E acts
    // 1  "He saw a mountain of": the bow's view, the berg looming (extreme wide, low, push)
    shots.push({
      a: 0, b: at('ice'), scene: 'ext',
      rig: (_f, t) => ({ pos: V(1.8, 7.4 + 0.3 * t, 8 + 24 * t + 11.5), tgt: V(0, -14 + 20 * t, 8 + 24 * t + 120), fov: 70 - 4 * t, roll: 0.02 * t, focus: 40, aperture: 0.3 }),
      act: (_f, t) => { self.berg.group.position.set(0, 0, 140); self.shipRoot.position.set(0, 0, 8 + 24 * t); self.shipRoot.rotation.set(0, 0, 0); self.ship.setFold(0); self.ship.update(t); self.foam.update(t, 1.2); },
    });
    // a slow dolly between two framings (world = room + OFF.bridge), eased; `dof` = blur strength (camera.ts DOF scale)
    const dolly = (a: { pos: [number, number, number]; tgt: [number, number, number]; fov: number }, b: { pos: [number, number, number]; tgt: [number, number, number]; fov: number }, dur: number, t0: number, dof: number) => (_f: Film, t: number): CamState => {
      const e = easeInOutCubic(Math.min(1, Math.max(0, (t - t0) / dur)));
      const l = (i: number, k: 'pos' | 'tgt') => a[k][i] + (b[k][i] - a[k][i]) * e;
      return { pos: RM(l(0, 'pos'), l(1, 'pos'), l(2, 'pos')), tgt: RM(l(0, 'tgt'), l(1, 'tgt'), l(2, 'tgt')), fov: a.fov + (b.fov - a.fov) * e, roll: 0, focus: 4, aperture: dof / 10 };
    };
    const lkHeadW = () => headOf(lookAt, 1.7);
    const castAct = (f: Film, t: number, capTarget: 'lookout' | 'ice', tele: { x: number; z: number; yaw: number; sc?: number } = FG.tele) => {
      const wob = t - at('ice');
      for (const o of self.fgProps) o.visible = true; // telegraph + rail in the foreground of the two-shots
      self.fgProps[0].position.set(tele.x, 0, tele.z);
      self.fgProps[0].rotation.y = tele.yaw;
      self.fgProps[0].scale.setScalar(tele.sc ?? FG.tele.sc);
      const lkHead = lkHeadW();
      placeFabio(t, { face: 'cold', mouth: 'teeth', yaw: -0.42, target: capTarget === 'lookout' ? [lkHead[0], lkHead[1], lkHead[2]] : [ICE.x, ICE.y, ICE.z] });
      const talk = wob < 1.15 ? 0.55 + 0.45 * Math.sin(t * 19) : 0;
      placeCast(t, 'lookout', 'panic', at('ice'), lookAt, { flip: false, yaw: 0.42, face: 'panic', talk, target: [ICE.x, ICE.y, ICE.z], h: 1.7, arms: true });
    };
    // 2a "ice dead": the lookout shouting, closer, low lens from the captain's side: the brass telegraph soft and dark in the foreground, the captain at the frame edge behind
    shots.push({
      a: at('ice'), b: at('ahead'), scene: 'bridge', dissolve: true,
      rig: dolly({ pos: [0.5, 0.95, 3.0], tgt: [-0.6, 1.3, -0.6], fov: 40 }, { pos: [0.35, 1.0, 2.5], tgt: [-0.6, 1.35, -0.6], fov: 37 }, at('ahead') - at('ice'), at('ice'), 16),
      focusAt: lookAt.clone().add(OFF.bridge).add(V(0, 1.45, 0)),
      act: (f, t) => castAct(f, t, 'lookout', { x: 0.5, z: 1.9, yaw: -0.4, sc: 0.55 }),
    });
    // 2b "ahead,": the two-shot: lookout front-left pointing out of the window, the captain at the wheel back-right, rail + telegraph in the foreground, a slow push
    shots.push({
      a: at('ahead'), b: at('and'), scene: 'bridge',
      rig: dolly({ pos: [0.3, 0.85, 4.5], tgt: [-0.3, 1.05, -1.4], fov: 40 }, { pos: [0.2, 0.9, 3.9], tgt: [-0.3, 1.05, -1.4], fov: 40 }, at('and') - at('ahead'), at('ahead'), 14),
      focusAt: V(-0.2 + OFF.bridge.x, 1.0, -1.2 + OFF.bridge.z),
      act: (f, t) => castAct(f, t, t - at('ahead') < 0.25 ? 'lookout' : 'ice'),
    });
    // 3  "and instead of turning,": the wheel, hands on it (low, close, shallow focus)
    const r3 = push(fSub, 'MS', { dur: at('he') - at('and'), pct: 12, angle: 'eye', fov: LENS.normal, dof: 7, seed: 3, az: -18 });
    shots.push({
      a: at('and'), b: at('he'), scene: 'bridge', dissolve: true,
      rig: local(r3, at('and')),
      focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 0.9, 0)),
      act: (f, t) => placeFabio(t, { face: 'cold', mouth: 'teeth', yaw: -0.42, target: [WHEEL.x + OFF.bridge.x, WHEEL.cy, WHEEL.z + 0.2] }),
    });
    // 4a "he steered straight": the captain, hero low angle, eyes out of the window
    const r4 = push(fSub, 'MWS', { dur: at('into') - at('he'), pct: 20, angle: 'eye', fov: LENS.normal, dof: 6, seed: 4 }); // eye level, moderate lens: a low/high angle or wide lens stretches the standee's head
    shots.push({
      a: at('he'), b: at('into'), scene: 'bridge', dissolve: true,
      rig: local(r4, at('he')),
      focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 0.9, 0)),
      act: (f, t) => placeFabio(t, { face: 'cold', mouth: 'teeth', yaw: -0.42, target: [ICE.x, ICE.y, ICE.z] }),
    });
    // 4b "into it.": the clunk home, then the one deliberate glance into the lens: a deadpan smirk, close-up
    const r4b = push(fSub, 'CU', { dur: at('Wait') - at('into'), pct: 18, angle: 'eye', dof: 6, seed: 14, az: 8 });
    shots.push({
      a: at('into'), b: at('Wait'), scene: 'bridge',
      rig: local(r4b, at('into')),
      focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 1.15, 0)),
      act: (f, t) => placeFabio(t, { face: 'smug', mouth: 'smirk', yaw: -0.12, target: t - at('into') < 0.18 ? [ICE.x, ICE.y, ICE.z] : 'cam' }),
    });
    // 5  "Wait, in our timeline, the Titanic": the liner from behind-left, the berg ahead, a slow push-in
    shots.push({
      a: at('Wait'), b: T.exact, scene: 'ext', env: 'night', heading: 40,
      rig: (f, t) => {
        const p = f.shipPose(t), u = remap(t, at('Wait'), T.exact);
        const e = easeInOutCubic(u);
        return { pos: V(p.x - 36 + 20 * e, 7.0 - 2.4 * e, p.z - 28 + 20 * e), tgt: V(p.x + 2 + 5 * e, 9 + 2 * e, p.z + 28 + 6 * e), fov: 60 - 9 * e, roll: 0.03 - 0.03 * e, focus: 34 - 8 * e, aperture: 0.45 };
      },
      act: (_f, t) => { self.berg.group.position.set(0, 0, 140); shipSet(t); },
    });
    // 6  "did the exact opposite.": the swerve, from low on the starboard side
    shots.push({
      a: T.exact, b: at('In'), scene: 'ext', env: 'night', heading: 55,
      rig: (f, t) => {
        const p = f.shipPose(t), u = remap(t, T.exact, at('In'));
        const e = easeInOutCubic(u);
        return { pos: V(p.x + 38 - 12 * e, 3.8 - 0.4 * e, p.z - 14 + 12 * e), tgt: V(p.x - 1, 6.8, p.z + 4), fov: 62 - 6 * e, roll: -0.07 * e, focus: 30 - 8 * e, aperture: 0.5 };
      },
      act: (_f, t) => { self.berg.group.position.set(0, 0, 140); shipSet(t); },
    });
    // @@PART_A shots
    shots.push(...partShotsA(self, { OFF, RM, placeFabio, fabioAt, ICE, headOf, gazeAt, apply, shipSet }));
    // @@PART_B shots
    shots.push(...partShotsB(self, {}));
    // @@PART_C shots
    shots.push(...partShotsC(this));
    // @@PART_D shots
    shots.push(...partShotsD(self));
    // @@PART_E shots
    shots.push(...partShotsE(self));
    return shots;
  }

  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    const L = this.shots;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      const inD = s.dissolve ? this.dissolveLen / 2 : 0;
      const outD = L[i + 1]?.dissolve ? this.dissolveLen / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) { // a gap (or past the end): hold the last shot that has started
      let k = 0;
      for (let i = 0; i < L.length; i++) if (L[i].a <= t) k = i;
      out.push([L[k], 1]);
    }
    return out;
  }

  private renderShot(shot: Shot, t: number) {
    const c = this.core;
    const def = this.scenes[shot.scene] ?? this.scenes.ext!;
    for (const k of SCENE_KEYS) { const d = this.scenes[k]; if (d) d.group.visible = d === def; }
    let cs = shot.rig(this, t);
    if (def.camFix) cs = def.camFix(cs);
    const cam = c.camera;
    cam.fov = cs.fov;
    cam.updateProjectionMatrix();
    cam.position.copy(cs.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(cs.tgt);
    if (cs.roll) cam.rotateZ(cs.roll);
    cam.updateMatrixWorld();
    for (const a of Object.values(this.cast)) a.hide();
    for (const a of this.crowd) a.hide();
    for (const o of this.fgProps) o.visible = false;
    this.curT = t;
    this.curShot = shot;
    shot.act(this, t);
    { // the drawings are flat planes: light shafts fade out around them instead of ending on them in a hard line
      const up = new THREE.Vector3(0, 1, 0);
      setShaftPlanes([...Object.values(this.cast), ...this.crowd].filter((a) => a.mesh.visible).map((a) => {
        const n = cam.position.clone().sub(a.mesh.position); n.y = 0; if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
        return { n: n.normalize(), p: a.mesh.position.clone().addScaledVector(up, 0.9) };
      }));
    }
    def.update(t, cam, cs);
    const L = def.light(shot, t, cam, cs);
    const k = L.tintStrength ?? 1;
    const tintR = L.tint[0] * k, tintG = L.tint[1] * k, tintB = L.tint[2] * k;
    for (const a of [...Object.values(this.cast), ...this.crowd]) a.colorMat.uniforms.uTint.value.setRGB(tintR, tintG, tintB);
    this.scene.updateMatrixWorld();
    c.setTime(t);
    c.view(this.scene, 1, { clear: L.clear, ink: L.ink, inkFar: 90, bloom: L.bloom, bloomThreshold: L.bloomThr, focus: shot.focusAt ? Math.max(0.3, shot.focusAt.clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3()))) : cs.focus, aperture: cs.aperture, post: L.post ?? {} });
    const gg = { ...DEFAULT_GRADE, ...L.grade, ...(shot.grade ?? {}) } as Grade;
    gg.sat = (gg.sat ?? 1) * 0.9; // the references are less saturated than our first look
    return gg;
  }

  frame(t: number, _fps: number, _quality: number) {
    const shots = this.shotsAt(t);
    const two = shots.length === 2;
    const c = this.core;
    c.begin();
    const grades: Grade[] = [];
    shots.forEach(([shot, w], li) => {
      c.setLayer(two ? li : 0);
      const g = this.renderShot(shot, t);
      grades.push(g);
      void w;
    });
    c.setLayer(0);
    c.setGlitch(glitchB(t), t);
    if (two) c.finish(grades[0], grades[1], shots[1][1] / Math.max(1e-6, shots[0][1] + shots[1][1]));
    else c.finish(grades[0]);
  }

  dispose() {
    this.core.dispose();
  }
}
void WORDS;
