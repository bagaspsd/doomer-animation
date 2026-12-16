// PART B: "The ice sliced open the side of the ship" (underwater scrape), "three hours later, the unsinkable giant was gone" (the night sinking)
// and "Now flip the clock" (the same sinking run in REVERSE through the VHS glitch, landing on the dusk bridge).
// Everything is a pure function of t. The sinking is one function of STORY time `st`; the rewind just feeds it a running-backwards clock.
import * as THREE from 'three';
import { easeInOutCubic, easeOutCubic, remap } from '../../../engine/util';
import { V } from '../../../engine/kit/interiors';
import { barrel, crate, deckChair, lifeRing, PropObj } from '../../../engine/kit/props';
import { buildUnder, Under } from '../../titanic/sets1';
import { box, mat } from '../../titanic/kit';
import { T } from '../../titanic/times';
import { Film, OFF, Shot } from '../film_scratch';

export const REW = 0.9; // length of the rewind shot; the next shot (bridge, PART A) starts at T.now + REW
const END_SINK = 19.25; // story time at which the liner is fully under
// the sinking liner and the camera, shared by the sinking shot and its rewind
const SHIP0 = { x: 0, z: 62 };
const sinkPose = (st: number) => {
  const k = remap(st, T.later, END_SINK);
  const pit = 0.72 * easeOutCubic(Math.min(1, k * 1.5));
  return { x: SHIP0.x, z: SHIP0.z, yaw: 0, roll: 0.07 * Math.sin(k * 3.1), pitch: pit, y: -1.5 * k - 44 * Math.pow(k, 2.3) };
};
const camS = (st: number) => {
  const k = remap(st, T.later, T.now);
  return { pos: V(108 - 50 * k, 7.5 - 2.5 * k, 50 - 12 * k), tgt: V(0, 8.0 - 5.5 * k, 66 - 4 * k), fov: 48 - 8 * k, roll: 0.025 - 0.03 * k, focus: 108, aperture: 0.3 };
};
/** the VHS glitch amount (0 elsewhere): full on the flip, easing out over the rewind */
export function glitchB(t: number) {
  const a = T.now, b = T.now + REW + 0.1;
  if (t < a || t > b) return 0;
  const k = (t - a) / (b - a);
  const jump = Math.sin(t * 37) > 0.55 ? 0.15 : 0;
  return Math.min(1, (1 - k * k * k) * 0.95 + jump);
}
const rewindClock = (t: number) => Math.max(T.later, T.now - (t - T.now) * ((T.now - T.later) / (REW * 0.8)));

// ---------------------------------------------------------------- floating wreckage (ext scene, only shown by Part B's shots)
interface Piece { o: THREE.Object3D; x: number; z: number; vx: number; vz: number; s: number; yaw: number; spin: number; t0: number }
let under: Under;
let debris: THREE.Group;
let pieces: Piece[] = [];
const TAG = '__partB';
export function registerPartB(film: Film): void {
  // ---- underwater set (old builder, re-lit with the toon look)
  under = buildUnder();
  under.group.position.copy(OFF.under);
  film.scene.add(under.group);
  // the water's bright ceiling must not be tooned: it is layer 1 already (no ink)
  // round particle sprites instead of the square default points
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx = cv.getContext('2d')!; const gr = cx.createRadialGradient(32, 32, 0, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const dot = new THREE.CanvasTexture(cv);
    const sm = under.sparks.material as THREE.PointsMaterial; sm.map = dot; sm.size = 0.55; sm.color.set('#ffb347'); sm.needsUpdate = true;
    const bm = under.bubbles.material as THREE.PointsMaterial; bm.map = dot; bm.size = 0.17; bm.needsUpdate = true;
  }
  // ---- the gash: the flat orange box and the dark box are replaced by a torn slit in the plating (ragged edge, dark rim, a glow of the flooding boiler light inside)
  const ripDark = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#16090d', side: THREE.DoubleSide }));
  const ripGlow = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  ripGlow.layers.set(1);
  under.group.children.forEach((o) => { const m = o as THREE.Mesh, gp = (m.geometry as THREE.BoxGeometry | undefined)?.parameters; if (m.isMesh && gp && gp.width !== undefined && ((gp.width === 0.5 && gp.height === 1.7) || (gp.width === 0.2 && gp.height === 1.1))) m.visible = false; });
  under.group.add(ripDark, ripGlow);
  let ripLen = -1;
  const rh = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const buildRip = (len: number, H: number, inner: boolean) => {
    const N = Math.max(10, Math.round(len * 1.6)), pts: [number, number][] = [];
    const prof = (i: number, side: number) => { const u = i / N; const env = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.55); const jag = inner ? 0.8 + 0.2 * rh(i * 3 + side * 17 + 5) : 0.55 + 0.45 * rh(i * 3 + side * 17); return Math.max(0.02, H * env * jag) * (i % 2 ? 1 : 0.8); };
    for (let i = 0; i <= N; i++) pts.push([(i / N - 0.5) * len, prof(i, 1)]);
    for (let i = N; i >= 0; i--) pts.push([(i / N - 0.5) * len, -prof(i, -1)]);
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const rings: [number, [number, number, number]][] = inner ? [[1, [0.7, 0.2, 0.08]], [0.62, [0.95, 0.5, 0.16]], [0.3, [1, 0.72, 0.3]]] : [[1, [1, 1, 1]]]; // glow: dark red rim, orange, a hot core
    const M = pts.length;
    rings.forEach(([k, c]) => pts.forEach(([z, y]) => { pos.push(0, y * k, z * (inner ? (0.55 + 0.45 * k) : 1)); col.push(c[0], c[1], c[2]); }));
    const cIdx = pos.length / 3; pos.push(0, 0, 0); col.push(...(inner ? [1, 0.85, 0.5] : [1, 1, 1]));
    for (let r = 0; r + 1 < rings.length; r++) for (let q = 0; q < M; q++) { const a = r * M + q, b = r * M + (q + 1) % M, c2 = (r + 1) * M + q, d = (r + 1) * M + (q + 1) % M; idx.push(a, b, c2, b, d, c2); }
    for (let q = 0; q < M; q++) idx.push((rings.length - 1) * M + q, (rings.length - 1) * M + (q + 1) % M, cIdx);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gg.setIndex(idx);
    return gg;
  };
  const updateRip = (z0: number, zc: number) => {
    const len = Math.max(0.2, z0 - zc), mid = (z0 + zc) / 2;
    if (Math.abs(len - ripLen) > 0.25) { ripLen = len; ripDark.geometry.dispose(); ripGlow.geometry.dispose(); ripDark.geometry = buildRip(len, 0.85, false); ripGlow.geometry = buildRip(len * 0.96, 0.5, true); }
    ripDark.position.set(-0.352, 0.4, mid); ripGlow.position.set(-0.356, 0.4, mid);
  };
  // the water's ceiling seen from below was one flat cyan plane: paint soft ripple streaks and bright caustic ridges on it (still layer 1, no ink)
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
    const g = cv.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, 1024); grd.addColorStop(0, '#9fe8f2'); grd.addColorStop(1, '#b8f2ff'); g.fillStyle = grd; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 90; i++) {
      const x = rh(i + 1) * 1024, y = rh(i + 77) * 1024, w = 60 + rh(i + 9) * 220, h = 18 + rh(i + 31) * 40;
      const sg = g.createRadialGradient(x, y, 0, x, y, w); sg.addColorStop(0, `rgba(235,255,255,${0.18 + 0.14 * rh(i + 5)})`); sg.addColorStop(1, 'rgba(235,255,255,0)');
      g.save(); g.translate(x, y); g.scale(1, h / w); g.translate(-x, -y); g.fillStyle = sg; g.beginPath(); g.arc(x, y, w, 0, 6.283); g.fill(); g.restore();
      g.fillStyle = 'rgba(110,200,225,0.16)'; g.beginPath(); g.ellipse((x + 200) % 1024, (y + 60) % 1024, w * 0.8, h * 0.7, 0, 0, 6.283); g.fill();
    }
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(5, 5); tx.anisotropy = 8;
    under.group.children.forEach((o) => { const m = o as THREE.Mesh, gp = (m.geometry as THREE.PlaneGeometry | undefined)?.parameters; if (m.isMesh && gp && gp.width === 300 && gp.height === 300) { const mm = m.material as THREE.MeshBasicMaterial; mm.map = tx; mm.color.set('#ffffff'); mm.needsUpdate = true; } });
  }
  const mood = { name: 'under', hemiSky: '#9fe7ff', hemiGround: '#0b5a7e', hemi: 1.7, keyColor: '#d6fbff', key: 2.3, keyDir: V(-0.3, 1, 0.2).normalize(), fog: '#07526e', fogD: 0.04, clear: '#085874', ink: 0.7, bloom: 0.25, bloomThr: 0.9, grade: { exposure: 1.02, sat: 1.1, contrast: 1.08, lift: 0.045 }, tint: [0.7, 0.92, 1] as [number, number, number] };
  film.scenes.under = {
    group: under.group,
    update: (t) => {
      const k = remap(t, T.the1, T.later);
      under.update(t, { scrapeA: 24 - 40 * k, scrapeB: 24, speed: 40 / Math.max(0.01, T.later - T.the1) });
      updateRip(24, 24 - 40 * k);
      film.rig.apply(mood as never, V(OFF.under.x - 2, 0, 0), 30, 1);
    },
    light: () => ({ clear: new THREE.Color(mood.clear), grade: mood.grade, ink: mood.ink, bloom: mood.bloom, bloomThr: mood.bloomThr, tint: mood.tint, tintStrength: 0.9, post: { haze: { color: [0.05, 0.3, 0.42], density: 0.01 }, ca: { strength: 0 } } }),
  };
  // ---- wreckage on the night sea
  debris = new THREE.Group();
  debris.visible = false;
  const props: PropObj[] = [lifeRing(), deckChair(), barrel(), crate(), lifeRing(), deckChair({ reclined: 0.3 }), barrel(), crate()];
  const plankM = mat('#b98a52', { rough: 0.8 });
  const mk = (i: number): THREE.Object3D => {
    if (i < props.length) { props[i].update(0); props[i].group.traverse((m) => { (m as THREE.Mesh).castShadow = false; }); return props[i].group; }
    const g = new THREE.Group();
    box(2.4 + (i % 3) * 0.8, 0.14, 0.34, plankM, 0, 0, 0, g);
    return g;
  };
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 20; i++) {
    const o = mk(i);
    debris.add(o);
    const a = rnd() * Math.PI * 2, r = 3 + rnd() * 16;
    pieces.push({ o, x: SHIP0.x + Math.cos(a) * r * 0.8 - 2, z: SHIP0.z + Math.sin(a) * r * 1.1, vx: (rnd() - 0.5) * 0.5, vz: (rnd() - 0.5) * 0.5, s: i < props.length ? 2.6 : 1.4, yaw: rnd() * 6.28, spin: (rnd() - 0.5) * 0.4, t0: T.later + 0.9 + rnd() * 1.1 });
  }
  const ext = film.scenes.ext!;
  ext.group.add(debris);
  const upd = ext.update;
  ext.update = (t, cam, cs) => {
    const mine = !!(film.curShot as unknown as Record<string, unknown>)?.[TAG];
    debris.visible = mine;
    film.foam.group.visible = !mine && !(globalThis as { __nofoam?: boolean }).__nofoam;
    upd(t, cam, cs);
  };
}

/** poses the sinking ship + wreckage for story time st (pure) */
function sinkAt(f: Film, t: number, st: number) {
  const p = sinkPose(st);
  f.berg.group.position.set(-6, 0, 168);
  f.shipRoot.position.set(p.x, p.y, p.z);
  f.shipRoot.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
  f.ship.setFold(0);
  f.ship.update(st);
  f.foam.update(st, 0.15);
  const oc = f.kit.ocean!;
  for (const q of pieces) {
    const age = st - q.t0;
    const x = q.x + q.vx * age, z = q.z + q.vz * age;
    const pop = age < 0 ? -9 : -3.5 * Math.exp(-Math.max(0, age) * 2.2); // shoots up from under the ship, then settles
    q.o.position.set(x, oc.heightAt(x, z, t) + 0.06 + (age < 0 ? pop : pop * 0.5), z);
    q.o.rotation.set(0.06 * Math.sin(t * 1.3 + q.x), q.yaw + q.spin * age, 0.07 * Math.cos(t * 1.1 + q.z), 'YXZ');
    q.o.scale.setScalar(q.s);
    q.o.visible = age > -0.05;
  }
}

export function partShotsB(film: Film, _h?: unknown): Shot[] {
  const f = film;
  void f;
  const out: Shot[] = [];
  // B1  "The ice sliced open the side of the ship": underwater, the ice drags along the hull, sparks and bubbles, the gash opens
  out.push({
    a: T.the1, b: T.later, scene: 'under',
    rig: (_f, t) => {
      const k = remap(t, T.the1, T.later);
      const zc = 24 - 40 * k;
      return { pos: V(OFF.under.x - 3.6, 1.3 + 0.5 * k, zc + 13), tgt: V(OFF.under.x - 0.6, 0.2, zc - 3), fov: 60, roll: 0.05 * Math.sin(t * 1.3), focus: 11, aperture: 0.3 };
    },
    act: () => { /* the scene's update advances everything from t */ },
  });
  // B2  "three hours later, the unsinkable giant was gone": the stern rises, the bow slides under, the sea goes calm, wreckage and stars
  const b2: Shot = {
    a: T.later, b: T.now, scene: 'ext', env: 'night', heading: 40,
    rig: (_f, t) => ({ ...camS(t), pos: camS(t).pos, tgt: camS(t).tgt }),
    act: (fl, t) => sinkAt(fl, t, t),
  };
  // B3  "Now flip the clock": the same shot, time running backwards, VHS glitch (see glitchB in film.frame), the ship rises out of the sea
  const b3: Shot = {
    a: T.now, b: T.now + REW, scene: 'ext', env: 'night', heading: 40,
    rig: (_f, t) => camS(rewindClock(t)),
    act: (fl, t) => sinkAt(fl, t, rewindClock(t)),
  };
  (b2 as unknown as Record<string, unknown>)[TAG] = true;
  (b3 as unknown as Record<string, unknown>)[TAG] = true;
  out.push(b2, b3);
  void easeInOutCubic;
  return out;
}
