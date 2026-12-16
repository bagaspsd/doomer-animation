// Ww1Cast: demo FilmDef that shows the four WW1 characters side by side in several poses (stills only; see cast.ts for the API).
//   t 0-2 front standing | 2-4 three-quarter standing | 4-6 actions (watch tap, shot flash, seated car poses) | 6-8 close-up Traveler + Franz | 8-10 close-up Driver + Princip
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { initCharacters } from '../../engine/char/init';
import { staticFile } from 'remotion';
import type { FilmDef, FilmEngine } from '../../types';
import { createActor, pose, registerWw1Cast, watchLight, easeInOutSine, easeOutCubic, SEAT_HIP, type CastId } from './cast';

const IDS: CastId[] = ['traveler', 'franz', 'driver', 'princip'];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

class CastDemo implements FilmEngine {
  core: Core; scene = new THREE.Scene(); actors: Record<CastId, ReturnType<typeof createActor>>;
  hemi = new THREE.HemisphereLight(0xfff4e6, 0x8a8f9c, 1.1); key = new THREE.DirectionalLight(0xffffff, 1.4);
  glow: THREE.PointLight;
  seats: THREE.Mesh[] = [];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    this.scene.background = new THREE.Color('#cfd6dc');
    this.key.position.set(3, 6, 5);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: '#dcd8cf', roughness: 1 }));
    wall.position.set(0, 10, -2.2);
    this.glow = new THREE.PointLight(0x3ff1ff, 0, 1.2);
    this.scene.add(this.hemi, this.key, floor, wall, this.glow);
    // two car seats with a door panel in front: the seated sprites' pelvis sits on the seat surface, the door (nearer the lens) hides the legs
    const seatMat = new THREE.MeshStandardMaterial({ color: '#6b3b2a', roughness: 0.9 }), doorMat = new THREE.MeshStandardMaterial({ color: '#2a2a32', roughness: 0.6 });
    for (const x of [-0.5, 0.5]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.7), seatMat); seat.position.set(x, 0.25, -0.15);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.62, 0.08), doorMat); door.position.set(x, 0.31, 0.3);
      seat.visible = door.visible = false; this.seats.push(seat, door); this.scene.add(seat, door);
    }
    this.actors = {} as never;
    for (const id of IDS) { const a = createActor(id, { res: 3 }); this.actors[id] = a; this.scene.add(a.mesh, a.blob); }
    this.core.collect(this.scene);
  }
  frame(t: number, _fps: number, _q: number) {
    const cam = this.core.camera;
    const X = [-1.5, -0.5, 0.5, 1.5];
    const sec = Math.floor(t / 2), u = t - sec * 2;
    const tq = Math.floor(t * 30) / 30;
    const spec: Record<CastId, () => ReturnType<typeof pose>> = {
      traveler: () => pose('traveler', 'stand', { t: tq }), franz: () => pose('franz', 'stand', { t: tq }), driver: () => pose('driver', 'stand', { t: tq }), princip: () => pose('princip', 'stand', { t: tq }),
    };
    let facing: Record<CastId, 1 | -1> = { traveler: 1, franz: 1, driver: 1, princip: 1 };
    let cx = 0, cy = 0.95, d = 11.5, fov = 40;
    if (sec === 0) { /* front */ }
    if (sec === 1) {
      spec.traveler = () => pose('traveler', 'stand', { t: tq, view: 'q34', facing: 1, face: 'smug' }); spec.franz = () => pose('franz', 'stand', { t: tq, view: 'q34', facing: -1, face: 'worried' });
      spec.driver = () => pose('driver', 'stand', { t: tq, view: 'q34', facing: 1, face: 'shock' }); spec.princip = () => pose('princip', 'stand', { t: tq, view: 'q34', facing: -1, face: 'stare' });
    }
    if (sec === 2) { cx = 0.35; d = 12.6; }
    if (sec >= 2) {
      const k = easeOutCubic(clamp01((u - 0.2) / 0.5)), fl = clamp01(1 - Math.abs(u - 1.0) / 0.12) * (u > 0.85 && u < 1.2 ? 1 : 0);
      spec.traveler = () => pose('traveler', 'watch', { t: tq, view: 'front', k, glow: 0.35 + 0.65 * clamp01(1 - Math.abs(u - 1.2) / 0.5), face: 'smug' });
      spec.franz = () => pose('franz', 'sit', { t: tq, view: 'q34', facing: 1, face: 'worried' });
      spec.driver = () => pose('driver', 'sit', { t: tq, view: 'q34', facing: 1, face: 'shock', wheel: { x: 105, y: -375, rx: 40, ry: 92, rot: 0.3 } });
      spec.princip = () => pose('princip', 'shot', { t: tq, view: 'q34', facing: 1, face: 'neutral', k: easeOutCubic(clamp01((u - 0.1) / 0.3)), flash: fl });
      if (sec === 3) { // close-up of the Traveler + Franz
        cx = -1.0; cy = 1.35; d = 5.4; fov = 36;
      }
      if (sec === 4) { cx = 1.0; cy = 1.35; d = 5.4; fov = 36; }
    }
    // slow push-in
    d *= 1 - 0.04 * easeInOutSine(u / 2);
    cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(cx + 0.25 * (u - 1), cy + 0.2, d); cam.up.set(0, 1, 0); cam.lookAt(cx, cy, 0); cam.updateMatrixWorld();
    this.seats.forEach((m) => (m.visible = sec >= 2));
    for (const id of IDS) {
      const a = this.actors[id], i = IDS.indexOf(id);
      const seated = sec >= 2 && (id === 'franz' || id === 'driver');
      a.place(X[i], seated ? 0.5 - SEAT_HIP[id] : 0, 0, cam, false, {});
      a.setLight({ strength: 0 });
      a.colorMat.uniforms.uOutPx.value = 0;
      a.draw(spec[id]());
    }
    void facing;
    const wl = watchLight(this.actors.traveler, 0.8);
    if (wl.world) { this.glow.position.copy(wl.world); this.glow.intensity = 0; } // the sprite is unlit (flat); a scene would pulse a real light/glow sprite at wl.world with wl.intensity
    this.scene.updateMatrixWorld();
    this.core.begin();
    this.core.view(this.scene, 1, { clear: new THREE.Color('#cfd6dc'), ink: 0, inkFar: 60, bloom: 0, bloomThreshold: 1.5, focus: d, aperture: 0 });
    this.core.finish({ ...DEFAULT_GRADE });
  }
  dispose() { this.core.dispose(); }
}

export const ww1Cast: FilmDef = {
  id: 'Ww1Cast', duration: 10, words: [],
  create: async (canvas, o) => { await initCharacters(staticFile('char')); registerWw1Cast(); return new CastDemo(canvas, o); },
};
