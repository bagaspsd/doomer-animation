// Demo FilmDef 'Ww1Room': the 2026 room (normal + altered) and the time portal, 7 shots of 2.5 s. Stills: frame = 60 * (2.5 i + 1.25).
//   0 normal wide push-in | 1 normal close on the watch tap | 2 portal opening (in) | 3 altered wide | 4 altered phone close | 5 altered portal out | 6 altered crane to the royal portraits
// No characters here (they come from cast.ts): a grey PLACEHOLDER mannequin (1.75 m, glowing watch) marks set.anchors.stand / watch in the two 2026 sets for scale only.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { InteriorRig } from '../../engine/kit/interiors';
import { studioEnv } from '../../engine/kit/materials';
import { installSoftShadows, installToonLighting, LUT_PRESETS, makeLUT, POST_PRESETS } from '../../engine/kit/post';
import { makeRealLib } from '../../engine/kit/interiors_tex';
import { V } from '../../engine/kit/interiors';
import type { FilmDef, FilmEngine } from '../../types';
import { applyRoomLight, buildRoom, portalOpen, shotCamera, ROOM_SPOTS } from './room';
import type { RoomSet } from './room';

export const SHOT = 2.5;
const SHOTS: { set: 0 | 1; spot: keyof typeof ROOM_SPOTS; zap?: { t0: number; mode: 'in' | 'out'; hold?: number } }[] = [
  { set: 0, spot: 'wide' }, { set: 0, spot: 'watch', zap: { t0: 1.1, mode: 'in' } }, { set: 0, spot: 'portal', zap: { t0: 0.3, mode: 'in' } },
  { set: 1, spot: 'wide' }, { set: 1, spot: 'phone' }, { set: 1, spot: 'portal', zap: { t0: 0.3, mode: 'out', hold: 1.0 } }, { set: 1, spot: 'wall' },
];
const OFF = [V(0, 0, 0), V(100, 0, 0)];

/** a grey mannequin 1.75 m tall standing at anchors.stand with the left wrist raised to anchors.watch (scale / framing reference only: NOT a character) */
function placeholder(set: RoomSet) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#8d8aa0', roughness: 0.8 });
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; };
  add(new THREE.CylinderGeometry(0.09, 0.08, 0.85, 12), -0.1, 0.425, 0); add(new THREE.CylinderGeometry(0.09, 0.08, 0.85, 12), 0.1, 0.425, 0);
  add(new THREE.CapsuleGeometry(0.2, 0.5, 6, 12), 0, 1.12, 0); add(new THREE.SphereGeometry(0.13, 16, 12), 0, 1.6, 0);
  const a = new THREE.Vector3().copy(set.anchors.watch).sub(set.anchors.stand);
  const arm = add(new THREE.CylinderGeometry(0.045, 0.04, 0.5, 8), 0, 0, 0); const from = new THREE.Vector3(0.22, 1.3, 0.0), to = a.clone();
  arm.position.copy(from).lerp(to, 0.5); arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()); arm.scale.y = to.distanceTo(from) / 0.5;
  const w = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshBasicMaterial({ color: '#7fe8ff' })); w.position.copy(to); g.add(w);
  g.position.copy(set.anchors.stand);
  return g;
}

class Demo implements FilmEngine {
  core: Core;
  scene = new THREE.Scene();
  rig: InteriorRig;
  sets: RoomSet[];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting();
    installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    this.rig = new InteriorRig(this.scene);
    this.scene.environment = studioEnv(this.core.renderer);
    this.scene.environmentIntensity = 0.14;
    const lib = makeRealLib(7);
    this.sets = (['normal', 'altered'] as const).map((v, i) => { const s = buildRoom(v, { lib }); s.group.position.copy(OFF[i]); this.scene.add(s.group); return s; });
    for (const [i, s] of this.sets.entries()) { void i; s.group.add(placeholder(s)); }
    this.core.collect(this.scene);
  }
  frame(t: number) {
    const si = Math.min(SHOTS.length - 1, Math.floor(t / SHOT));
    const lt = t - si * SHOT, u = lt / SHOT;
    const sh = SHOTS[si], set = this.sets[sh.set], off = OFF[sh.set];
    this.sets.forEach((s, i) => (s.group.visible = i === sh.set));
    const ps = sh.zap ? portalOpen(sh.zap.t0, lt, { mode: sh.zap.mode, hold: sh.zap.hold ?? 1e9 }) : portalOpen(1e9, lt);
    set.update(t, ps);
    applyRoomLight(this.rig, set);
    this.rig.key.position.add(off); this.rig.key.target.position.add(off);
    const c = shotCamera(sh.spot, u);
    const cam = this.core.camera;
    cam.fov = c.fov; cam.updateProjectionMatrix();
    cam.position.copy(c.pos).add(off); cam.up.set(0, 1, 0); cam.lookAt(c.tgt.clone().add(off)); if (c.roll) cam.rotateZ(c.roll); cam.updateMatrixWorld();
    const focus = cam.position.distanceTo(c.tgt.clone().add(off));
    this.scene.updateMatrixWorld();
    this.core.begin();
    const m = set.mood;
    this.core.view(this.scene, 1, { clear: set.clear(), ink: m.ink, inkFar: 60, bloom: sh.spot === 'phone' ? 0.12 : m.bloom, bloomThreshold: m.bloomThr, focus, aperture: sh.spot === 'phone' ? 0.14 : 0.1, post: { haze: { color: [0.5, 0.5, 0.6], density: 0.0 } } });
    this.core.setGlitch(0, t);
    this.core.setTime(t);
    this.core.finish({ ...DEFAULT_GRADE, ...m.grade });
  }
  dispose() { this.core.dispose(); }
}

export const ww1Room: FilmDef = { id: 'Ww1Room', duration: SHOT * SHOTS.length, words: [], create: (canvas, o) => new Demo(canvas, o) };

// ---- clean portal-zap demo with the Time Traveler placeholder at the right place: 'Ww1Zap' (6 s). Stills at t = 0.6, 1.5, 2.4, 3.3, 4.2, 5.2 -> frames 36, 90, 144, 198, 252, 312.
// t 0-1.2 stands at anchors.stand, wrist raised; 1.2 taps the watch (glow flashes) and the portal opens (in, 0.8 s); 2.0-3.4 walks into the ring and vanishes at its plane; 4.2 the portal closes.
class Zap extends Demo {
  mannequin: THREE.Group;
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    super(canvas, o);
    this.mannequin = this.sets[0].group.children[this.sets[0].group.children.length - 1] as THREE.Group;
  }
  frame(t: number) {
    const set = this.sets[0];
    const T_TAP = 1.2, ps = portalOpen(T_TAP, t, { mode: 'in', hold: 3.0, closeDur: 0.7 });
    const u = Math.min(1, Math.max(0, (t - 2.0) / 1.4)), e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    const a = set.anchors, from = a.stand, to = new THREE.Vector3(a.portal.x, 0, a.portal.z + 0.05);
    this.mannequin.position.lerpVectors(from, to, e);
    this.mannequin.scale.setScalar(1 - 0.12 * e);
    this.mannequin.visible = u < 0.985;
    set.update(t, ps);
    applyRoomLight(this.rig, set);
    const cam = this.core.camera, c = shotCamera('portal', Math.min(1, t / 6));
    cam.fov = c.fov; cam.updateProjectionMatrix(); cam.position.copy(c.pos); cam.up.set(0, 1, 0); cam.lookAt(c.tgt); cam.updateMatrixWorld();
    this.sets[1].group.visible = false; set.group.visible = true;
    this.scene.updateMatrixWorld();
    this.core.begin();
    const m = set.mood;
    this.core.view(this.scene, 1, { clear: set.clear(), ink: m.ink, inkFar: 60, bloom: m.bloom, bloomThreshold: m.bloomThr, focus: cam.position.distanceTo(c.tgt), aperture: 0.1, post: { haze: { color: [0.5, 0.5, 0.6], density: 0.0 } } });
    this.core.setGlitch(0, t); this.core.setTime(t);
    this.core.finish({ ...DEFAULT_GRADE, ...m.grade });
  }
}
export const ww1Zap: FilmDef = { id: 'Ww1Zap', duration: 6, words: [], create: (canvas, o) => new Zap(canvas, o) };
