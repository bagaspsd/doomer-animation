// RunCast: demo FilmDef for the Run cast (stills only; see cast.ts for the API). 2 s sections, frame = seconds x 60:
//   0-2 front line-up | 2-4 three-quarter line-up | 4-6 map table: Dutch + British slide, Traveler pops in | 6-8 stamp + swap | 8-10 frozen shock (both) | 10-12 grin triumph + indignant
//   16-30 REAL SEQUENCE (tracks, no snaps): Dutch slide -> British slide -> both sign -> stamp -> Dutch triumph | again: sign, Traveler peek -> swap -> pop, stamp slam, both FROZEN SHOCK, Traveler wave, pop out
//   12-14 Traveler: hold (nutmeg + figurine on the palm anchors), tap watch | 14-16 Bored NPC: squint, crossed, shift, sigh
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { initCharacters } from '../../engine/char/init';
import { staticFile } from 'remotion';
import type { FilmDef, FilmEngine } from '../../types';
import { createActor, drawCast, pose, blendPose, track, TABLE_RAISE, RUN_SEQ, registerRunCast, handAnchor, easeInOutSine, easeOutCubic, HEIGHT, type CastId, type Move, type PoseOpts } from './cast';

const IDS: CastId[] = ['traveler', 'dutch', 'british', 'bored'];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
type Spec = { move: Move; o: PoseOpts };

class CastDemo implements FilmEngine {
  core: Core; scene = new THREE.Scene(); actors: Record<CastId, ReturnType<typeof createActor>>;
  hemi = new THREE.HemisphereLight(0xfff4e6, 0x8a8f9c, 1.1); key = new THREE.DirectionalLight(0xffffff, 1.4);
  table: THREE.Mesh; paper: THREE.Mesh; stamp: THREE.Group; nutmeg: THREE.Mesh; liberty: THREE.Group; isleA: THREE.Mesh; isleB: THREE.Mesh;
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    this.scene.background = new THREE.Color('#cfd6dc');
    this.key.position.set(3, 6, 5);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: '#dcd8cf', roughness: 1 }));
    wall.position.set(0, 10, -2.2);
    this.scene.add(this.hemi, this.key, floor, wall);
    // map table: top 0.68 m above the floor (the palms-on-table height of every character), in front of the sprites
    this.table = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.68, 0.7), new THREE.MeshStandardMaterial({ color: '#7a5436', roughness: 0.8 }));
    this.table.position.set(0, 0.34, 0.42);
    const mk = (c: string, r: number) => new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    this.nutmeg = mk('#6b3f22', 0.035);
    this.liberty = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 16), new THREE.MeshStandardMaterial({ color: '#4ca58a' })), torch = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 8), new THREE.MeshStandardMaterial({ color: '#d9b23c' }));
    torch.position.set(0.02, 0.1, 0); body.position.y = 0.06; this.liberty.add(body, torch);
    this.isleA = mk('#7a5a3a', 0.2); this.isleA.scale.set(1, 0.3, 0.8); this.isleB = mk('#e0b53c', 0.15); this.isleB.scale.set(1, 0.45, 0.8);
    this.paper = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.01, 0.45), new THREE.MeshStandardMaterial({ color: '#efe4c4', roughness: 1 })); this.paper.position.set(0, 0.685, 0.2);
    this.stamp = new THREE.Group(); const sb = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 20), new THREE.MeshStandardMaterial({ color: '#8a1f1f' })), sh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.1, 12), new THREE.MeshStandardMaterial({ color: '#4a3020' })); sh.position.y = 0.07; this.stamp.add(sb, sh); this.scene.add(this.paper, this.stamp);
    this.scene.add(this.table, this.nutmeg, this.liberty, this.isleA, this.isleB);
    this.actors = {} as never;
    for (const id of IDS) { const a = createActor(id, { res: 3 }); this.actors[id] = a; this.scene.add(a.mesh, a.blob); }
    this.core.collect(this.scene);
  }
  seq(t: number) {
    const cam = this.core.camera, ts = t - 16, ss = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); }, inQ = (x: number) => clamp01(x) ** 2;
    const kD = ss((ts - 0.8) / 1.0), kB = ss((ts - 2.7) / 1.0), XD = -1.3 + 0.5 * kD, XB = 1.3 - 0.5 * kB;
    const base: PoseOpts = { t: Math.floor(t * 30) / 30 };
    const { D, B, T } = RUN_SEQ;
    const X: Record<CastId, number> = { traveler: 0, dutch: XD, british: XB, bored: 9 };
    const cx = 0, cy = 0.95, d = 6.6, fov = 38;
    cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(cx + 0.3 * Math.sin(ts * 0.25), cy + 1.0, d - 0.3 * ts / 14); cam.up.set(0, 1, 0); cam.lookAt(cx, cy, 0); cam.updateMatrixWorld();
    this.table.visible = true; this.table.scale.set(1.35, 1, 1.1); this.table.position.set(0, 0.34, 0.37);
    const poses: Record<CastId, ReturnType<typeof pose>> = { traveler: track('traveler', T, ts, base), dutch: track('dutch', D, ts, base), british: track('british', B, ts, base), bored: pose('bored', 'stand', base) };
    for (const id of IDS) {
      const a = this.actors[id];
      a.mesh.visible = id === 'bored' ? false : id === 'traveler' ? ts >= 8.55 && ts < 13.2 : true;
      a.blob.visible = a.mesh.visible;
      a.place(X[id], TABLE_RAISE[id] + 0.03, -0.02, cam, false, {});
      a.setLight({ strength: 0 }); a.colorMat.uniforms.uOutPx.value = 0;
      drawCast(a, poses[id]);
    }
    // islands ride the pushing palms; the Traveler swaps them (A -> B's spot and B -> A's spot) between 9.5 and 10.2
    const swap = ss((ts - 9.5) / 0.7);
    const aPush = XD + 90 * kD * (2 / 900) * 1 + 0.06, bPush = XB - 90 * kB * (2 / 900) - 0.06;
    this.isleA.visible = this.isleB.visible = true;
    this.isleA.position.set(aPush + (bPush - aPush) * swap, 0.72 + 0.1 * Math.sin(Math.PI * swap), 0.15);
    this.isleB.position.set(bPush + (aPush - bPush) * swap, 0.72 + 0.1 * Math.sin(Math.PI * swap), 0.15);
    this.nutmeg.visible = this.liberty.visible = false;
    const stampOn = (ts >= 5.2 && ts < 6.6) || (ts >= 9.6 && ts < 10.95);
    this.stamp.visible = stampOn; this.paper.visible = true;
    if (stampOn) { const h = handAnchor(this.actors.dutch, 'R'); if (h.world) this.stamp.position.copy(h.world).add(new THREE.Vector3(0, -0.02, 0.02)); }
    this.scene.updateMatrixWorld(); this.core.begin();
    this.core.view(this.scene, 1, { clear: new THREE.Color('#cfd6dc'), ink: 0, inkFar: 60, bloom: 0, bloomThreshold: 1.5, focus: d, aperture: 0 });
    this.core.finish({ ...DEFAULT_GRADE });
  }
  frame(t: number, _fps: number, _q: number) {
    if (t >= 16) return this.seq(t);
    this.actors.traveler.mesh.visible = this.actors.dutch.mesh.visible = this.actors.british.mesh.visible = this.actors.bored.mesh.visible = true;
    for (const id of IDS) this.actors[id].blob.visible = true;
    this.paper.visible = false; this.stamp.visible = false;
    const cam = this.core.camera;
    const sec = Math.floor(t / 2), u = t - sec * 2, tq = Math.floor(t * 30) / 30;
    const k = easeOutCubic(clamp01((u - 0.15) / 0.6)), X: Record<CastId, number> = { traveler: -1.5, dutch: -0.5, british: 0.5, bored: 1.5 };
    const S: Record<CastId, Spec> = {} as never;
    const st = (id: CastId, move: Move, o: PoseOpts = {}) => (S[id] = { move, o: { t: tq, ...o } });
    for (const id of IDS) st(id, 'stand');
    let cx = 0, cy = 1.0, d = 8, fov = 40, tableOn = false, props = false;
    if (sec === 1) { st('traveler', 'stand', { view: 'q34', facing: 1, face: 'smug' }); st('dutch', 'stand', { view: 'q34', facing: -1, face: 'smug', smug: 0.5 }); st('british', 'stand', { view: 'q34', facing: 1, face: 'smug', smug: 0.5 }); st('bored', 'stand', { view: 'q34', facing: -1, face: 'cold' }); }
    if (sec >= 2 && sec <= 5) {
      tableOn = true; X.dutch = -1.0; X.british = 1.0; X.traveler = 0; X.bored = 6; cy = 1.1; d = 7.0; fov = 40;
      const dz = 0; void dz;
    }
    if (sec === 2) { st('dutch', 'slide', { view: 'q34', facing: 1, dir: 1, k, face: 'smug', smug: 0.4 }); st('british', 'slide', { view: 'q34', facing: -1, dir: -1, k, face: 'smug', smug: 0.3 }); st('traveler', 'peek', { k: easeOutCubic(clamp01((u - 0.6) / 0.7)), face: 'smug', swap: 0 }); }
    if (sec === 3) { st('dutch', 'stamp', { view: 'q34', facing: 1, k: easeInOutSine(clamp01(u / 0.5)), smug: 0.6, face: 'smug' }); st('british', 'indignant', { view: 'q34', facing: -1, k, face: 'smug' }); st('traveler', 'peek', { k: 1, swap: easeInOutSine(clamp01((u - 0.2) / 1.0)) * 2 - 1, face: 'smug', smug: 0 }); }
    if (sec === 4) { cx = 0; cy = 1.25; d = 6.6; fov = 36; st('dutch', 'shock', { view: 'front', tau: u, face: 'shock' }); st('british', 'shock', { view: 'front', tau: u, face: 'shock' }); st('traveler', 'wave', { k: 1, face: 'smug' }); }
    if (sec === 5) { cx = 0; cy = 1.25; d = 6.6; fov = 36; st('dutch', 'triumph', { view: 'q34', facing: 1, k, smug: 1, face: 'smug' }); st('british', 'indignant', { view: 'q34', facing: -1, k, face: 'smug' }); st('traveler', 'point', { k: 1, face: 'smug' }); }
    if (sec === 6) { cx = -1.5; cy = 1.3; d = 5.0; fov = 36; props = true; /* hold -> tap is a blend (no snap) */ }
    if (sec === 7) {
      cx = 1.5; cy = 1.3; d = 5.0; fov = 36;
      const seq: [Move, number][] = [['squint', 0], ['crossed', 0.5], ['shift', 1.0], ['sigh', 1.5]];
      const [m] = seq.filter(([, s]) => u >= s).slice(-1)[0] ?? seq[0], s0 = seq.filter(([, s]) => u >= s).slice(-1)[0]?.[1] ?? 0;
      st('bored', m, { k: m === 'sigh' ? clamp01((u - s0) / 0.5) : easeOutCubic(clamp01((u - s0) / 0.4)) });
    }
    d *= 1 - 0.04 * easeInOutSine(u / 2);
    cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(cx + 0.25 * (u - 1), cy + 0.2, d); cam.up.set(0, 1, 0); cam.lookAt(cx, cy, 0); cam.updateMatrixWorld();
    this.table.visible = tableOn;
    for (const id of IDS) {
      const a = this.actors[id], s = S[id];
      a.place(X[id], 0, id === 'traveler' && tableOn ? -0.25 : 0, cam, false, {});
      a.setLight({ strength: 0 }); a.colorMat.uniforms.uOutPx.value = 0;
      let pz = pose(id, s.move, s.o);
      if (id === 'traveler' && sec === 6) pz = blendPose(pose(id, 'hold', { t: tq, k, face: 'smug' }), pose(id, 'tap', { t: tq, k: easeOutCubic(clamp01((u - 1.0) / 0.5)), glow: u > 1.3 ? 1 : 0.35, face: 'smug' }), easeInOutSine(clamp01((u - 0.9) / 0.5)));
      drawCast(a, pz);
    }
    // 3D props parented to the palm anchors (valid after actor.draw)
    this.nutmeg.visible = this.liberty.visible = props;
    if (props) {
      const R = handAnchor(this.actors.traveler, 'R'), L = handAnchor(this.actors.traveler, 'L');
      if (R.world) this.nutmeg.position.copy(R.world).add(new THREE.Vector3(0, 0.05, 0.08));
      if (L.world) this.liberty.position.copy(L.world).add(new THREE.Vector3(0, 0.02, 0.08));
    }
    this.isleA.visible = this.isleB.visible = tableOn;
    const sw = sec === 3 ? easeInOutSine(clamp01((u - 0.2) / 1.0)) : 0;
    this.isleA.position.set(-0.45 + 0.9 * sw, 0.7, 0.45); this.isleB.position.set(0.45 - 0.9 * sw, 0.7, 0.45);
    void HEIGHT;
    this.scene.updateMatrixWorld();
    this.core.begin();
    this.core.view(this.scene, 1, { clear: new THREE.Color('#cfd6dc'), ink: 0, inkFar: 60, bloom: 0, bloomThreshold: 1.5, focus: d, aperture: 0 });
    this.core.finish({ ...DEFAULT_GRADE });
  }
  dispose() { this.core.dispose(); }
}

export const runCast: FilmDef = {
  id: 'RunCast', duration: 30, words: [],
  create: async (canvas, o) => { await initCharacters(staticFile('char')); registerRunCast(); return new CastDemo(canvas, o); },
};
