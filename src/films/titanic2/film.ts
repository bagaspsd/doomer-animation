// "Titanic Head-On" on the round-8 stack: exteriors kit (painted sky, Gerstner sea, crystal iceberg), the interiors kit's wheelhouse, ship2, the new
// Stumble performer (chars.ts), the camera rigs (camera.ts), the rich post core (AO, bokeh DoF, rays, LUT, bolder ink) and 5-frame dissolves.
// Every cut sits on a word. Everything is a pure function of t.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { StumbleActor } from '../../engine/stumble';
import { costume } from '../../engine/stumbledraw';
import { drawWojak, wojakSpec } from '../../engine/wojakdraw';
import { perform, lookAt as gaze } from '../../engine/kit/chars';
import { CamState, heroLow, orbit, pull, push, Rig, stumbleSubject, Subject } from '../../engine/kit/camera';
import { ATMOS, ExteriorKit, Iceberg } from '../../engine/kit/exteriors';
import { InteriorRig, V } from '../../engine/kit/interiors';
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

export const DURATION = T.end;
(globalThis as { __nofoam?: boolean }).__nofoam = false;
ATMOS.dusk.haze.density = 0.0016; // a clearer evening than the preset: the iceberg must read as a crystal mountain
const OFF = { ext: V(0, 0, 0), bridge: V(1000, 0, 0) };
type SceneKey = keyof typeof OFF;
const D = 0.08; // dissolve length (5 frames at 60 fps: fast; the slow cross-fade at 0:05 is now a hard cut)

interface Shot {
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
  cast: Record<'fabio' | 'lookout' | 'boss' | 'crew', StumbleActor>;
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
    this.core.setPost({ ...POST_PRESETS.rich, lut: makeLUT(LUT_PRESETS.split) });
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
    this.ship = buildShip2({ lod: 1 });
    this.shipRoot.add(this.ship.group);
    this.foam = makeBowFoam(36, 2.7, 18);
    this.foam.group.visible = !(globalThis as { __nofoam?: boolean }).__nofoam;
    this.shipRoot.add(this.foam.group);
    const ext = new THREE.Group();
    ext.add(this.kit.group, this.berg.group, this.shipRoot);
    ext.position.copy(OFF.ext);
    s.add(ext);
    (this as unknown as { extG: THREE.Group }).extG = ext;
    // ---- the wheelhouse
    this.set = SETS.bridge(makeRealLib(7), 1.4, 11);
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
    s.add(this.set.room.group);
    // ---- the client's cast
    const mk = (kind: 'wojak' | 'npc', cos: string, res: number) => new StumbleActor(wojakSpec(costume(COSTUMES.captain), kind, { costume: cos }), 1.8, { res, drawer: drawWojak });
    // White Wojak = our time-traveller host (captain, lookout); every other person is a Gray NPC
    this.cast = { fabio: mk('wojak', 'captain', 3), lookout: mk('npc', 'lookout', 2), boss: mk('npc', 'owner', 2), crew: mk('npc', 'stoker', 2) };
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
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
    const fabioAt = V(WHEEL.x, 0, WHEEL.z - 0.07); // behind the REAL wheel, hands on its rim
    const lookAt = V(1.15, 0, WHEEL.z + 0.5);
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
    const placeCast = (t: number, who: 'fabio' | 'lookout', clip: Parameters<typeof perform>[1], t0: number, p: THREE.Vector3, o: { flip?: boolean; yaw?: number; face?: string; mouth?: string; talk?: number; target?: readonly number[] | 'cam'; h?: number } = {}) => {
      const a = self.cast[who];
      const w = p.clone().add(OFF.bridge);
      a.place(w.x, w.y, w.z, self.core.camera, o.flip ?? false, { yaw: o.yaw ?? 0 });
      const pose = perform(who, clip, t0, t) as Record<string, unknown>;
      if (o.face) pose.face = o.face;
      if (o.mouth) pose.mouth = o.mouth;
      if (o.talk !== undefined) pose.talk = o.talk;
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
      // his hands rest on the TOP of the real wheel's rim (so they stay visible above the spokes), turning with it
      const th = 1.95;
      pose.handL = [R * 1.18 * Math.sin(-th + r), -(cy + R * Math.cos(-th + r) + 2)];
      pose.handR = [R * 1.18 * Math.sin(th + r), -(cy + R * Math.cos(th + r) + 2)];
      (pose as any).stretch = 0.6;
      (pose as any).hatLift = 30; // the cap sits on the crown, brim above the brows (the sheet's forehead wrinkles stay visible)
      pose.face = o.face;
      if (o.mouth) pose.mouth = o.mouth;
      if (o.target) apply(pose, gazeAt(fabioAt, 1.8, o.target));
      a.draw(pose as never);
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
    // 1  "He saw a mountain of": the bow's view, the berg looming (extreme wide, low, push)
    shots.push({
      a: 0, b: at('ice'), scene: 'ext',
      rig: (_f, t) => ({ pos: V(1.8, 7.4 + 0.3 * t, 8 + 24 * t + 11.5), tgt: V(0, -14 + 20 * t, 8 + 24 * t + 120), fov: 70 - 4 * t, roll: 0.02 * t, focus: 40, aperture: 0.3 }),
      act: (_f, t) => { self.berg.group.position.set(0, 0, 140); self.shipRoot.position.set(0, 0, 8 + 24 * t); self.shipRoot.rotation.set(0, 0, 0); self.ship.setFold(0); self.ship.update(t); self.foam.update(t, 1.2); },
    });
    // 2a "ice dead": a quick close-up of the lookout SHOUTING (mouth open with the syllables), eyes on the iceberg out of the window
    const lookSub: Subject = stumbleSubject(lookAt.clone().add(OFF.bridge), 1.7, 0);
    const r2a = push(lookSub, 'CU', { dur: at('ahead') - at('ice'), pct: 22, az: -16, dof: 14, seed: 12 });
    const castAct = (f: Film, t: number, capTarget: 'lookout' | 'ice') => {
      const wob = t - at('ice');
      const lkHead = headOf(lookAt, 1.7);
      placeFabio(t, { face: 'cold', mouth: 'teeth', yaw: 0.42, target: capTarget === 'lookout' ? [lkHead[0], lkHead[1], lkHead[2]] : [ICE.x, ICE.y, ICE.z] });
      const talk = wob < 1.15 ? 0.55 + 0.45 * Math.sin(t * 19) : 0;
      placeCast(t, 'lookout', 'panic', at('ice'), lookAt, { flip: true, yaw: -0.42, face: 'panic', talk, target: [ICE.x, ICE.y, ICE.z], h: 1.7 });
    };
    shots.push({
      a: at('ice'), b: at('ahead'), scene: 'bridge', dissolve: true,
      rig: local(r2a, at('ice')),
      focusAt: lookAt.clone().add(OFF.bridge).add(V(0, 1.2, 0)),
      act: (f, t) => castAct(f, t, 'lookout'),
    });
    // 2b "ahead,": both of them, the captain turns his head from the lookout to the iceberg
    const r2 = push(bridgeSub, 'MS', { dur: at('and') - at('ahead'), pct: 26, az: 22, dof: 18, seed: 2 });
    shots.push({
      a: at('ahead'), b: at('and'), scene: 'bridge',
      rig: local(r2, at('ahead')),
      focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 0.9, 0)),
      act: (f, t) => castAct(f, t, t - at('ahead') < 0.25 ? 'lookout' : 'ice'),
    });
    // 3  "and instead of turning,": the wheel, hands on it (low, close, shallow focus)
    const r3 = push(fSub, 'MS', { dur: at('he') - at('and'), pct: 35, angle: 'high', dof: 18, seed: 3, az: -18 });
    shots.push({
      a: at('and'), b: at('he'), scene: 'bridge', dissolve: true,
      rig: local(r3, at('and')),
      focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 0.9, 0)),
      act: (f, t) => placeFabio(t, { face: 'cold', mouth: 'teeth', yaw: 0.3, target: [WHEEL.x + OFF.bridge.x, WHEEL.cy, WHEEL.z + 0.2] }),
    });
    // 4a "he steered straight": the captain, hero low angle, eyes out of the window
    const r4 = heroLow(fSub, { size: 'MWS', dur: at('into') - at('he'), dof: 16, seed: 4 });
    shots.push({
      a: at('he'), b: at('into'), scene: 'bridge', dissolve: true,
      rig: local(r4, at('he')),
      focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 0.9, 0)),
      act: (f, t) => placeFabio(t, { face: 'cold', mouth: 'teeth', yaw: 0.34, target: [ICE.x, ICE.y, ICE.z] }),
    });
    // 4b "into it.": the clunk home, then the one deliberate glance into the lens: a deadpan smirk, close-up
    const r4b = push(fSub, 'CU', { dur: at('Wait') - at('into'), pct: 18, angle: 'eye', dof: 14, seed: 14, az: 8 });
    shots.push({
      a: at('into'), b: at('Wait'), scene: 'bridge',
      rig: local(r4b, at('into')),
      focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 1.15, 0)),
      act: (f, t) => placeFabio(t, { face: 'smug', mouth: 'smirk', yaw: 0.05, target: t - at('into') < 0.18 ? [ICE.x, ICE.y, ICE.z] : 'cam' }),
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
    return shots;
  }

  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    const L = this.shots;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      const inD = s.dissolve ? D / 2 : 0;
      const outD = L[i + 1]?.dissolve ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) out.push([L[L.length - 1], 1]);
    return out;
  }

  private renderShot(shot: Shot, t: number) {
    const c = this.core;
    const ext = (this as unknown as { extG: THREE.Group }).extG;
    ext.visible = shot.scene === 'ext';
    this.set.room.group.visible = shot.scene === 'bridge';
    const cs = shot.rig(this, t);
    if (shot.scene === 'bridge') { cs.pos = cs.pos.clone(); cs.pos.y = Math.max(cs.pos.y, 0.6); }
    const off = OFF[shot.scene];
    const cam = c.camera;
    cam.fov = cs.fov;
    cam.updateProjectionMatrix();
    cam.position.copy(cs.pos).add(shot.scene === 'bridge' ? V(0, 0, 0) : V(0, 0, 0));
    cam.up.set(0, 1, 0);
    cam.lookAt(cs.tgt);
    if (cs.roll) cam.rotateZ(cs.roll);
    cam.updateMatrixWorld();
    void off;
    for (const a of Object.values(this.cast)) a.hide();
    this.curT = t;
    shot.act(this, t);
    let clear: THREE.Color;
    let ink = 0.55, bloom = 0.2, thr = 0.95;
    let grade: Partial<Grade> = {};
    if (shot.scene === 'ext') {
      this.kit.env.set(shot.env ?? 'dusk');
      this.kit.env.setHeading(shot.heading ?? 100);
      this.kit.update(t, cam);
      this.kit.env.applyLights(this.rig.hemi, this.rig.key, cs.tgt, 140);
      this.kit.env.applyFog(this.rig.fog);
      this.berg.update(t);
      (this.kit.ocean!.mat.uniforms.uGlitter as { value: number }).value = (shot.env ?? 'dusk') === 'night' ? 0.28 : 1; // moon glitter on the night sea drew a hard-edged band near the camera
      clear = new THREE.Color(this.kit.env.horizonColour());
      grade = this.kit.env.gradeFor();
      for (const a of Object.values(this.cast)) a.colorMat.uniforms.uTint.value.setRGB(1, 1, 1);
    } else {
      this.set.room.update(t);
      if (this.wheelObj) this.wheelObj.rotation.z = this.wheelAngle(t);
      this.rig.apply(this.set.mood, this.set.room.center().add(OFF.bridge), this.set.room.shadowSize(), 0.8);
      clear = new THREE.Color(this.set.mood.clear);
      ink = this.set.mood.ink; bloom = this.set.mood.bloom * 0.4; thr = this.set.mood.bloomThr + 0.25;
      grade = this.set.mood.grade;
      const m = this.set.mood.tint;
      for (const a of Object.values(this.cast)) a.colorMat.uniforms.uTint.value.setRGB(m[0] * 0.8, m[1] * 0.8, m[2] * 0.8);
    }
    this.scene.updateMatrixWorld();
    c.setTime(t);
    c.view(this.scene, 1, { clear, ink, inkFar: 90, bloom, bloomThreshold: thr, focus: shot.focusAt ? Math.max(0.3, shot.focusAt.clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3()))) : cs.focus, aperture: cs.aperture, post: shot.scene === 'ext' ? { haze: { color: [0.8, 0.6, 0.7], density: 0.0012 } } : { haze: { color: [0.5, 0.5, 0.6], density: 0 } } });
    const gg = { ...DEFAULT_GRADE, ...grade, ...(shot.grade ?? {}) } as Grade;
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
    c.setGlitch(0, t);
    if (two) c.finish(grades[0], grades[1], shots[1][1] / Math.max(1e-6, shots[0][1] + shots[1][1]));
    else c.finish(grades[0]);
  }

  dispose() {
    this.core.dispose();
  }
}
void WORDS;
