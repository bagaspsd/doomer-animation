// Demo FilmDef 'Ww1Room': the 2026 room (normal + altered) and the time portal, 6 shots of 2.5 s. Stills: frame = 60 * (2.5 i + 1.25).
//   0 normal wide push-in | 1 normal close on the watch tap | 2 portal opening (in) | 3 altered wide crane to the royal portraits | 4 altered phone close | 5 altered portal out
// No characters here (they come from cast.ts); the marked spots are set.anchors.stand / watch.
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
  { set: 1, spot: 'wall' }, { set: 1, spot: 'phone' }, { set: 1, spot: 'portal', zap: { t0: 0.3, mode: 'out', hold: 1.0 } },
];
const OFF = [V(0, 0, 0), V(100, 0, 0)];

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
    this.core.view(this.scene, 1, { clear: set.clear(), ink: m.ink, inkFar: 60, bloom: m.bloom, bloomThreshold: m.bloomThr, focus, aperture: sh.spot === 'phone' ? 0.45 : 0.18, post: { haze: { color: [0.5, 0.5, 0.6], density: 0.0 } } });
    this.core.setGlitch(0, t);
    this.core.setTime(t);
    this.core.finish({ ...DEFAULT_GRADE, ...m.grade });
  }
  dispose() { this.core.dispose(); }
}

export const ww1Room: FilmDef = { id: 'Ww1Room', duration: SHOT * SHOTS.length, words: [], create: (canvas, o) => new Demo(canvas, o) };
