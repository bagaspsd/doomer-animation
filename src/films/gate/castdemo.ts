// GateCast: demo FilmDef for the Gate cast (stills only; see cast.ts for the API). Seconds (frame = s x 60):
//   0-1.5 front line-up | 1.5-3 three-quarter line-up | 3-7 SLAM (Ruler slams the barrier, Sailor panics) | 7-14 LIFT (Traveler lifts the barrier, swaps the board, Ruler shrugs) | 14-20 SACK + CART (Ruler hands the sack, Sailor hops on the cart)
//   plus 20-24 close-ups with the pepper grinder + watch + compass props (hook pose)
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { initCharacters } from '../../engine/char/init';
import { staticFile } from 'remotion';
import type { FilmDef, FilmEngine } from '../../types';
import { createActor, drawCast, pose, track, SEQ, registerGateCast, handAnchor, watchAnchor, easeInOutSine, type CastId, type PoseOpts } from './cast';

const IDS: CastId[] = ['traveler', 'ruler', 'sailor'];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ss = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const mat = (c: string, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
function boardTex(txt: string, bg: string, fg: string) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d')!;
  c.fillStyle = bg; c.fillRect(0, 0, 512, 256); c.strokeStyle = '#3a2412'; c.lineWidth = 14; c.strokeRect(7, 7, 498, 242);
  c.fillStyle = fg; c.font = 'bold 74px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  txt.split('\n').forEach((l, i, a) => c.fillText(l, 256, 128 + (i - (a.length - 1) / 2) * 84));
  const t = new THREE.CanvasTexture(cv); return t;
}

class GateDemo implements FilmEngine {
  core: Core; scene = new THREE.Scene(); actors: Record<CastId, ReturnType<typeof createActor>>;
  hemi = new THREE.HemisphereLight(0xfff4e6, 0x8a8f9c, 1.1); key = new THREE.DirectionalLight(0xffffff, 1.4);
  bar = new THREE.Group(); board: THREE.Mesh; boardMat: THREE.MeshStandardMaterial; texTax = boardTex('TAX\n9 GOLD', '#c9a36a', '#4a1f10'); texOpen = boardTex('OPEN\nDISCOUNT SPICE', '#d8c28a', '#1d5a2e');
  grinder = new THREE.Group(); sack = new THREE.Group(); cart = new THREE.Group(); lastSack = new THREE.Vector3(-0.35, 0.85, 0.25); glow = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), new THREE.MeshBasicMaterial({ color: '#4aa0ff', transparent: true, opacity: 0.6 }));
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    this.scene.background = new THREE.Color('#d8e6f2'); this.key.position.set(3, 6, 5);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat('#c9b48a', 1)); floor.rotation.x = -Math.PI / 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), mat('#cdbf9f', 1)); wall.position.set(0, 10, -2.4);
    this.scene.add(this.hemi, this.key, floor, wall);
    // barrier: a heavy wooden beam on a hinge post at x = -1.6 (group origin = hinge), lies along +x
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.16), mat('#7a4a22')); beam.position.set(1.0, 0, 0);
    const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.17, 0.17), mat('#b4302a')); stripe1.position.set(0.4, 0, 0); const stripe2 = stripe1.clone(); stripe2.position.set(1.4, 0, 0);
    this.bar.add(beam, stripe1, stripe2);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.0, 0.2), mat('#5a3a1c')); post.position.set(-1.25, 0.6, 0.35);
    this.boardMat = new THREE.MeshStandardMaterial({ map: this.texTax, roughness: 0.8 }); this.board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 0.06), this.boardMat);
    // pepper grinder (lathe) 0.26 m tall
    const prof = [[0.0, 0], [0.045, 0], [0.05, 0.02], [0.04, 0.1], [0.03, 0.16], [0.045, 0.18], [0.04, 0.24], [0.012, 0.26], [0.0, 0.265]].map(([r, y]) => new THREE.Vector2(r, y));
    const gb = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), mat('#2b2b30', 0.4, 0.3)); const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), mat('#d9b23c', 0.3, 0.6)); knob.position.y = 0.275; this.grinder.add(gb, knob);
    const sb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), mat('#b9955a', 1)); sb.scale.set(1, 0.85, 0.8); const tie = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 8, 16), mat('#6a3c1a')); tie.rotation.x = Math.PI / 2; tie.position.y = 0.15; this.sack.add(sb, tie);
    // spice cart: plank bed + 2 wheels, seat plane at 0.6 m
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.8), mat('#8a5a2a')); bed.position.y = 0.54; const mkWheel = () => { const g = new THREE.Group(); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 10, 28), mat('#5a3a1c')); g.add(rim); for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.04), mat('#7a4a22')); sp.rotation.z = (i / 6) * Math.PI; g.add(sp); } g.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mat('#3a2412'))); return g; }; const w1 = mkWheel(); w1.position.set(-0.35, 0.34, 0.42); const w2 = mkWheel(); w2.position.set(-0.35, 0.34, -0.42);
    this.cart.add(bed, w1, w2); for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), mat(['#c0392b', '#e0a93c', '#6b3f22'][i], 1)); s.position.set(-0.4 + i * 0.12 - 0.3 * (i === 1 ? 0 : 0), 0.7, -0.15 + i * 0.12); s.position.x = -0.45 - i * 0.05; s.position.z = -0.2 + i * 0.22; this.cart.add(s); }
    this.scene.add(this.bar, post, this.board, this.grinder, this.sack, this.cart, this.glow);
    this.actors = {} as never;
    for (const id of IDS) { const a = createActor(id, { res: 3 }); this.actors[id] = a; this.scene.add(a.mesh, a.blob); }
    this.core.collect(this.scene);
  }
  frame(t: number, _fps: number, _q: number) {
    const cam = this.core.camera, tq = Math.floor(t * 30) / 30;
    const base: PoseOpts = { t: tq }; const X: Record<CastId, number> = { traveler: -1.0, ruler: 0, sailor: 1.0 };
    let cx = 0, cy = 1.1, d = 7.4, fov = 40; const P: Record<CastId, ReturnType<typeof pose>> = {} as never; let sec = 'line';
    let barAng = 0, barOn = false, boardOn = false, grOn = false, sackOn = false, cartOn = false, glowOn = false;
    const vis: Record<CastId, boolean> = { traveler: true, ruler: true, sailor: true };
    if (t < 3) {
      const q34 = t >= 1.5, o: PoseOpts = { ...base, view: q34 ? 'q34' : 'front' };
      P.traveler = pose('traveler', 'stand', { ...o, facing: 1, face: 'smug' }); P.ruler = pose('ruler', 'stand', { ...o, facing: -1, face: 'smug', smug: 0.4 }); P.sailor = pose('sailor', 'stand', { ...o, facing: -1 });
    } else if (t < 7) {
      sec = 'slam'; const ts = t - 3; vis.traveler = false; X.traveler = -9; X.ruler = 0.55; X.sailor = -0.55;
      P.ruler = track('ruler', SEQ.SLAM.R!, ts, base); P.sailor = track('sailor', SEQ.SLAM.S!, ts, base); P.traveler = pose('traveler', 'stand', base);
      barOn = true; boardOn = true; const imp = 1.3;
      barAng = ts < 0.3 ? 0 : ts < imp - 0.25 ? 1.25 * ss((ts - 0.3) / 0.6) : ts < imp ? 1.25 * (1 - ss((ts - (imp - 0.25)) / 0.25)) : 0.05 * Math.exp(-9 * (ts - imp)) * Math.sin(2 * Math.PI * 6 * (ts - imp));
      cx = -0.2;
    } else if (t < 14) {
      sec = 'lift'; vis.sailor = false; X.sailor = 9; X.traveler = -0.45; X.ruler = 0.95;
      P.traveler = track('traveler', SEQ.LIFT.T!, t - 7, base); P.ruler = track('ruler', SEQ.LIFT.R!, t - 7, base); P.sailor = pose('sailor', 'stand', base);
      barOn = true; boardOn = true; cx = 0.0;
    } else if (t < 20) {
      sec = 'sack'; const ts = t - 14; vis.traveler = false; X.traveler = 9; X.ruler = -1.1; X.sailor = ts < 2.0 ? -0.35 : -0.35 + 1.25 * ss((ts - 2.0) / 1.2);
      P.ruler = track('ruler', SEQ.SACK.R!, ts, base); P.sailor = track('sailor', SEQ.SACK.S!, ts, base); P.traveler = pose('traveler', 'stand', base);
      sackOn = true; cartOn = true; cx = 0.25;
    } else {
      sec = 'hook'; const u = t - 20; X.traveler = -0.55; X.ruler = 9; X.sailor = 0.75; vis.ruler = false;
      P.traveler = track('traveler', [{ t: 0, move: 'hold', o: (v) => ({ k: ss(v / 0.5), face: 'smug' }) }, { t: 1.5, ramp: 0.4, move: 'show', o: (v) => ({ k: ss(v / 0.5), face: 'smug' }) }, { t: 2.8, ramp: 0.4, move: 'tap', o: (v) => ({ k: ss(v / 0.4), glow: v > 0.6 ? 1 : 0.35, face: 'smug' }) }], u, base);
      P.sailor = pose('sailor', 'stand', { ...base, compass: false }); P.ruler = pose('ruler', 'stand', base); grOn = u < 2.8; glowOn = u > 3.4; cx = 0.0; cy = 1.1; d = 6.2; fov = 36;
    }
    d *= 1 - 0.03 * easeInOutSine(((t % 7) / 7));
    cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(cx + 0.2 * Math.sin(t * 0.4), cy + 0.3, d); cam.up.set(0, 1, 0); cam.lookAt(cx, cy, 0); cam.updateMatrixWorld();
    for (const id of IDS) {
      const a = this.actors[id]; a.mesh.visible = vis[id]; a.blob.visible = vis[id];
      let y = 0;
      if (sec === 'sack' && id === 'sailor') { const ts = t - 14; if (ts >= 2.0 && ts < 3.4) y = 0.55 * Math.sin(Math.PI * clamp01((ts - 2.0) / 1.4)) + 0.0; }
      a.place(X[id], y, id === 'sailor' && sec === 'sack' ? -0.15 : 0, cam, false, {}); a.setLight({ strength: 0 }); a.colorMat.uniforms.uOutPx.value = 0;
      drawCast(a, P[id]);
    }
    // props
    const R = (id: CastId, s: 'L' | 'R') => handAnchor(this.actors[id], s).world;
    this.bar.visible = barOn; this.board.visible = boardOn; this.grinder.visible = grOn; this.sack.visible = sackOn; this.cart.visible = cartOn; this.glow.visible = glowOn;
    if (sec === 'slam') { this.bar.position.set(-1.2, 0.8, -0.12); this.bar.rotation.z = barAng; this.board.position.set(1.15, 1.75, -0.2); this.boardMat.map = this.texTax; this.boardMat.needsUpdate = true; }
    if (sec === 'lift') {
      const ts = t - 7, a = R('traveler', 'L'), b = R('traveler', 'R');
      if (a && b && ts > 0.3) { this.bar.position.set((a.x + b.x) / 2 - 1.0, (a.y + b.y) / 2 + 0.07, -0.1); } else this.bar.position.set(-1.5, 0.8, -0.1);
      this.bar.rotation.z = 0;
      this.boardMat.map = ts >= 4.0 ? this.texOpen : this.texTax; this.boardMat.needsUpdate = true;
      if (a && b && ts >= 3.2 && ts < 4.8) this.board.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.15, -0.1); else this.board.position.set(0.5, 1.85, -0.2);
    }
    if (sec === 'sack') {
      const ts = t - 14, g = R('ruler', 'L'), h = R('ruler', 'R'), s1 = R('sailor', 'L'), s2 = R('sailor', 'R');
      const onCart = new THREE.Vector3(0.45, 0.78, 0.0);
      if (ts < 1.7 && g && h) this.sack.position.set((g.x + h.x) / 2, (g.y + h.y) / 2 + 0.12, 0.25);
      else if (ts < 2.2 && s1 && s2) this.sack.position.set((s1.x + s2.x) / 2, (s1.y + s2.y) / 2 + 0.12, 0.25);
      else { const k = ss((ts - 2.2) / 1.0); const from = this.lastSack; this.sack.position.lerpVectors(from, onCart, k); this.sack.position.y += 0.5 * Math.sin(Math.PI * k); }
      this.cart.position.set(0.9, 0.0, 0.05);
    }
    if (grOn) { const h = R('traveler', 'R'); if (h) { this.grinder.position.copy(h).add(new THREE.Vector3(0, -0.05, 0.1)); } }
    if (glowOn) { const w = watchAnchor(this.actors.traveler); if (w) this.glow.position.copy(w).add(new THREE.Vector3(0, 0, 0.1)); }
    this.scene.updateMatrixWorld(); this.core.begin();
    this.core.view(this.scene, 1, { clear: new THREE.Color('#d8e6f2'), ink: 0, inkFar: 60, bloom: 0, bloomThreshold: 1.5, focus: d, aperture: 0 });
    this.core.finish({ ...DEFAULT_GRADE });
  }
  dispose() { this.core.dispose(); }
}

export const gateCast: FilmDef = {
  id: 'GateCast', duration: 24, words: [],
  create: async (canvas, o) => { await initCharacters(staticFile('char')); registerGateCast(); return new GateDemo(canvas, o); },
};
