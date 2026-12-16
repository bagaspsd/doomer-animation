// PART D: "In this timeline, there's a massive crash" (exterior: the bow meets the ice), "The crew flies across the deck" (foredeck,
// comic BONK tumbles), "the front nose folds like a tin can" (ext: the crumple, chunky) and "and then, nothing" (deck, quiet, dizzy crew).
// Everything is a pure function of t (trajectories are closed-form legs; emitters are vfx2 closed-form).
import * as THREE from 'three';
import { easeInOutCubic, easeOutBack, easeOutCubic, noise1, remap } from '../../../engine/util';
import { V } from '../../../engine/kit/interiors';
import { Iceberg } from '../../../engine/kit/exteriors';
import type { PropObj } from '../../../engine/kit/props';
import { DustUp, Impact, Pieces, Smoke, Sparks, Splash, TextPops, FxEmitter, Shards } from '../../../engine/kit/vfx2';
import { lookAt as gaze, perform } from '../../../engine/kit/chars';
import { box, cyl, mat, sph, tor } from '../../titanic/kit';
import { at, T } from '../../titanic/times';
import { Film, OFF, Shot } from '../film_scratch';
import type { StumbleActor } from '../../../engine/stumble';

const TAG = '__partD';
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const c01 = (x: number) => Math.max(0, Math.min(1, x));
/** camera shake that dies away after t0 (pure of t) */
function shake(t: number, t0: number, amp: number, dur = 0.9) {
  const k = t - t0;
  if (k < 0 || k > dur) return V(0, 0, 0);
  const e = Math.pow(1 - k / dur, 2) * amp;
  return V(noise1(t * 31, 1) * e, noise1(t * 29, 2) * e, noise1(t * 27, 3) * e);
}

// ------------------------------------------------------------------ sound / beat cues (see HANDOFF.md)
export const CUE = {
  impact: T.crash, // the bow hits the ice: BOOM + ice crack (freeze 0.11 s)
  freeEnd: T.crash + 0.11,
  creak: [T.crash + 0.3], // first metal groan after the hit
  bonks: [] as { t: number; who: string; text: string }[], // filled below (deck)
  fold: [at('folds') + 0.02, at('folds') + 0.5, at('can') - 0.05], // three chunky crunches (metal squeal + crunch)
  tin: at('can') + 0.02, // the last "tin can" clang
  dust: at('can') + 0.1,
  quiet: T.then,
  dizzy: T.then + 0.3,
};

// ------------------------------------------------------------------ the ice face and the ship's state (ext)
let FACE = 0; // z of the iceberg's front (min along the ship's axis), found lazily by ray casts
function faceZ(f: Film) {
  if (FACE) return FACE;
  f.berg.group.position.set(0, 0, 140);
  f.berg.group.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  let best = 1e9;
  for (const x of [-3, -1.5, 0, 1.5, 3]) for (const y of [1, 3, 5, 7]) {
    rc.set(V(x, y, 0), V(0, 0, 1));
    const hit = rc.intersectObject(f.berg.mesh, false)[0];
    if (hit) best = Math.min(best, hit.point.z);
  }
  FACE = best < 1e8 ? best : 118;
  return FACE;
}
const V0 = 15; // approach speed, m/s
const tf = (t: number) => (R11_FLAGS.smoothFold || t < T.crash ? t : t < T.crash + 0.11 ? T.crash + 0.02 * ((t - T.crash) / 0.11) : t - 0.11 + 0.02); // freeze-ish hit frame
/** crumple 0..1.15: a first dent on impact, then three chunky crunches on "folds" */
export const R11_FLAGS = { smoothFold: false };
const eFold = (x: number, s: number) => (R11_FLAGS.smoothFold ? (() => { const k = c01(x / 2.6); return k * k * (3 - 2 * k); })() : easeOutBack(c01(x), s));
function foldAt(t: number) {
  const dent = 0.3 * eFold((t - T.crash) / 0.28 * (R11_FLAGS.smoothFold ? 0.5 : 1), 1.6);
  let f = dent;
  CUE.fold.forEach((c, i) => { f += [0.3, 0.35, 0.45][i] * eFold((t - c) / 0.16 * (R11_FLAGS.smoothFold ? 0.5 : 1), 2.2); });
  return t < T.crash ? 0 : f;
}
function shipState(f: Film, t: number) {
  const zc = faceZ(f);
  const fold = foldAt(t);
  const tip = 6.05 * fold; // the tip stays on the ice while the hull crumples: the stern slides forward
  const z0 = zc - 18 - 1.4; // bow stem (ship z 18) touches the face
  const z = t < T.crash ? z0 - V0 * (T.crash - t) + 0 : z0 + tip + 0.5 * (1 - Math.exp(-(t - T.crash) * 5));
  const k = Math.max(0, t - T.crash);
  const pitch = -0.045 * Math.exp(-k * 2.5) * Math.sin(k * 9) + 0.012 * c01(k);
  const roll = 0.03 * Math.exp(-k * 1.6) * Math.sin(k * 6);
  return { z, fold, pitch, roll };
}

// ------------------------------------------------------------------ comic crew trajectories (deck-local: +x = bow)
interface Leg { t0: number; t1: number; x1: number; h: number; r1: number }
interface Crew {
  id: string; slot: number | 'cap'; costume: string; z: number; x0: number; legs: Leg[]; slide: number; lie: number; up: number; hat?: 'cap' | 'top' | 'flat' | 'beanie'; hatT: number; ph: number; look: 'cam' | number; face0: string;
}
const L0 = T.crash + 0.9; // = 47.64 'crew' roughly
const crew: Crew[] = [
  { id: 'captain', slot: 'cap', costume: 'captain', z: 0.1, x0: -2.2, slide: 0.6, lie: TAU + 1.5, up: 52.18, hat: 'cap', hatT: 47.72, ph: 0.3, look: 'cam', face0: 'shock',
    legs: [{ t0: 47.62, t1: 48.12, x1: 3.6, h: 2.1, r1: Math.PI }, { t0: 48.12, t1: 48.56, x1: 7.0, h: 1.2, r1: TAU }, { t0: 48.56, t1: 48.88, x1: 9.0, h: 0.75, r1: TAU + 1.3 }, { t0: 48.88, t1: 49.12, x1: 9.7, h: 0.25, r1: TAU + 1.5 }] },
  { id: 'stoker', slot: 0, costume: 'stoker', z: -0.8, x0: -3.2, slide: 0.5, lie: -(TAU + 1.5), up: 52.05, hat: 'flat', hatT: 47.74, ph: 1.1, look: 2, face0: 'panic',
    legs: [{ t0: 47.7, t1: 48.16, x1: 2.4, h: 1.7, r1: -Math.PI }, { t0: 48.16, t1: 48.5, x1: 5.0, h: 0.9, r1: -TAU }, { t0: 48.5, t1: 48.82, x1: 6.6, h: 0.6, r1: -(TAU + 1.0) }, { t0: 48.82, t1: 49.02, x1: 7.0, h: 0.18, r1: -(TAU + 1.5) }] },
  { id: 'sailor', slot: 2, costume: 'sailor', z: 0.95, x0: -1.4, slide: 0.4, lie: TAU + 1.55, up: 52.12, hat: 'beanie', hatT: 47.86, ph: 2.0, look: 'cam', face0: 'shock',
    legs: [{ t0: 47.8, t1: 48.26, x1: 2.8, h: 1.9, r1: TAU * 0.75 }, { t0: 48.26, t1: 48.62, x1: 5.6, h: 1.0, r1: TAU * 1.0 }, { t0: 48.62, t1: 48.96, x1: 7.9, h: 0.55, r1: TAU * 1.25 }, { t0: 48.96, t1: 49.2, x1: 8.4, h: 0.2, r1: TAU + 1.55 }] },
  { id: 'owner', slot: 5, costume: 'owner', z: -0.2, x0: -4.0, slide: 0.7, lie: -(TAU * 2 + 1.5), up: 52.24, hat: 'top', hatT: 47.9, ph: 3.2, look: 0, face0: 'yell',
    legs: [{ t0: 47.88, t1: 48.4, x1: 3.2, h: 2.4, r1: -TAU * 1.0 }, { t0: 48.4, t1: 48.84, x1: 7.4, h: 1.5, r1: -TAU * 1.6 }, { t0: 48.84, t1: 49.14, x1: 10.4, h: 0.8, r1: -(TAU * 2 + 1.0) }, { t0: 49.14, t1: 49.34, x1: 11.0, h: 0.2, r1: -(TAU * 2 + 1.5) }] },
  { id: 'lookout', slot: 4, costume: 'lookout', z: 1.6, x0: -0.4, slide: 0.35, lie: TAU + 1.4, up: 52.3, hatT: 0, ph: 4.4, look: 1, face0: 'panic',
    legs: [{ t0: 47.96, t1: 48.42, x1: 2.2, h: 1.4, r1: TAU * 0.5 }, { t0: 48.42, t1: 48.78, x1: 4.8, h: 0.8, r1: TAU }, { t0: 48.78, t1: 49.0, x1: 5.5, h: 0.3, r1: TAU + 1.4 }] },
  { id: 'stoker2', slot: 1, costume: 'stoker', z: -1.5, x0: -1.0, slide: 0.45, lie: -(TAU + 1.45), up: 52.16, hatT: 0, ph: 5.1, look: 'cam', face0: 'shock',
    legs: [{ t0: 47.76, t1: 48.3, x1: 3.0, h: 1.6, r1: -TAU * 0.6 }, { t0: 48.3, t1: 48.7, x1: 6.2, h: 0.9, r1: -TAU }, { t0: 48.7, t1: 49.06, x1: 8.1, h: 0.45, r1: -(TAU + 1.45) }] },
];
const REST: Record<string, number> = { captain: 8.7, stoker: 6.7, sailor: 8.0, owner: 9.5, lookout: 5.9, stoker2: 7.4 };
crew.forEach((c) => { // pull every leg's landing in proportion so each crew member comes to rest at REST (a tight group for the quiet shot)
  const last = c.legs[c.legs.length - 1].x1, tgt = REST[c.id] - c.slide;
  c.legs.forEach((l) => { l.x1 = c.x0 + ((l.x1 - c.x0) / (last - c.x0)) * (tgt - c.x0); });
});
const BONK_TEXT = ['BONK!', 'WHAM!', 'THUD', 'OOF!', 'BOING!', 'WHUMP', 'CLONK!', 'BAM!'];
interface Hit { t: number; x: number; z: number; i: number; who: string; big: boolean }
const hits: Hit[] = [];
crew.forEach((c, ci) => c.legs.forEach((l, i) => hits.push({ t: l.t1, x: l.x1, z: c.z, i, who: c.id, big: i < c.legs.length - 1 && l.h > 0.7 })));
hits.sort((a, b) => a.t - b.t);

function trajAt(c: Crew, t: number) {
  const L = c.legs;
  if (t < L[0].t0) return { x: c.x0, y: 0, rot: 0, st: 0, since: -1, leg: -1 };
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (t < l.t1) {
      const xs = i === 0 ? c.x0 : L[i - 1].x1, rs = i === 0 ? 0 : L[i - 1].r1;
      const u = (t - l.t0) / (l.t1 - l.t0);
      return { x: lerp(xs, l.x1, u), y: l.h * 4 * u * (1 - u), rot: lerp(rs, l.r1, easeInOutCubic(u)), st: 1, since: -1, leg: i };
    }
  }
  const last = L[L.length - 1];
  const since = t - last.t1;
  return { x: last.x1 + c.slide * (1 - Math.exp(-since * 5)), y: 0, rot: last.r1, st: 2, since, leg: L.length };
}
/** squash at the last landing(s): a punchy bump */
function landSquash(c: Crew, t: number) {
  let s = 0;
  for (const l of c.legs) { const k = t - l.t1; if (k >= 0 && k < 0.4) s += 0.4 * Math.exp(-k * 13) * Math.cos(k * 18); }
  return s;
}

/** deck-local ground offset so that a body rotated by rot about its middle touches the ground (the sprite pivots near the mid-body) */
const CC = 0.95;
const lieDrop = (rot: number) => -CC * (1 - Math.abs(Math.cos(rot))) + 0.15 * Math.abs(Math.sin(rot));

// ------------------------------------------------------------------ the deck set
interface DeckSet { near: THREE.Group; group: THREE.Group; props: PropObj[]; berg: Iceberg; boats: THREE.Object3D[] }
const DY = 9; // the deck floor is 9 m above the sea
function buildDeckSet(film: Film): DeckSet {
  const g = new THREE.Group();
  const white = mat('#f4efe4', { rough: 0.7 });
  const cream = mat('#e9dcc0', { rough: 0.75 });
  const brass = mat('#e0a92f', { rough: 0.35, metal: 0.45 });
  const hull = mat('#1d2233', { rough: 0.6 });
  const red = mat('#c8372a', { rough: 0.7 });
  const navy = mat('#1b2a52', { rough: 0.6 });
  const glass = mat('#27406b', { rough: 0.3, emissive: '#ffcf80', ei: 0.55 });
  const buff = mat('#f1a73a', { rough: 0.65 });
  const blk = mat('#17171c', { rough: 0.8 });
  const X0 = -34, X1 = 13.6, W = 4.2;
  // planks: alternating tones along the ship
  const pl = [mat('#d9aa6a', { rough: 0.8 }), mat('#c99a58', { rough: 0.8 })];
  const near = new THREE.Group(); // the camera-side hull, bulwark band and rail: hidden in the side-on shots so the action is not behind bars
  g.add(near);
  for (let i = 0; i < 17; i++) box(X1 - X0, 0.14, 0.5, pl[i % 2], (X0 + X1) / 2, -0.07, -W + 0.25 + i * 0.5, g);
  for (let i = 0; i < 9; i++) box(0.05, 0.02, 2 * W, mat('#7a5a30'), X0 + 3 + i * 5.2, 0.005, 0, g); // butt joints
  // the hull sides below the deck, a bulwark band and a boot of white
  for (const s of [-1, 1]) {
    box(X1 - X0, 8, 0.4, hull, (X0 + X1) / 2, -4.1, s * (W + 0.2), g);
    box(X1 - X0, 0.5, 0.5, white, (X0 + X1) / 2, -0.35, s * (W + 0.22), g);
    for (let i = 0; i < 30; i++) cyl(0.2, 0.2, 0.06, mat('#ffcf80', { emissive: '#ffcf80', ei: 0.5 }), X0 + 1.5 + i * 1.5, -2.2, s * (W + 0.42), 32, g).rotation.x = Math.PI / 2;
  }
  // the stem: a chunky prow across the bow
  box(0.5, 0.6, 2 * W + 0.6, white, X1 + 0.1, 0.3, 0, g);
  box(0.6, 0.12, 2 * W + 0.7, brass, X1 + 0.1, 0.64, 0, g);
  // railings: posts as one instanced mesh, rails as long boxes
  for (const s of [-1, 1]) {
    const pg = s > 0 ? near : g;
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), white, 40);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 40; i++) { m4.makeTranslation(X0 + 0.5 + i * 1.2, 0.55, s * W); posts.setMatrixAt(i, m4); }
    posts.castShadow = true; posts.frustumCulled = false;
    pg.add(posts);
    box(X1 - X0, 0.09, 0.16, brass, (X0 + X1) / 2, 1.1, s * W, pg);
    box(X1 - X0, 0.05, 0.08, white, (X0 + X1) / 2, 0.75, s * W, pg);
    box(X1 - X0, 0.05, 0.08, white, (X0 + X1) / 2, 0.4, s * W, pg);
  }
  // the bridge house at the stern end of the foredeck: tiered, windows, funnels rising behind it
  box(14, 7.2, 2 * W + 0.4, white, X0 + 9.3, 3.6, 0, g);
  box(14.4, 0.3, 2 * W + 0.8, brass, X0 + 9.3, 7.3, 0, g);
  box(9, 3.4, 2 * W - 1.5, cream, X0 + 9.3, 9.1, 0, g);
  box(9.4, 0.25, 2 * W - 1.1, brass, X0 + 9.3, 10.9, 0, g);
  for (let i = 0; i < 6; i++) { box(1.1, 1.3, 0.1, glass, -20.6 + 0.0, 4.4, -3.4 + i * 1.36, g); box(1.1, 1.3, 0.1, glass, -20.6 + 0.0, 1.9, -3.4 + i * 1.36, g); }
  box(0.12, 1.1, 1.2, navy, -20.55, 9.0, 0, g);
  for (let i = 0; i < 5; i++) box(0.12, 1.1, 1.2, glass, -14.55 - 0, 9.0, -2.6 + i * 1.3, g).position.x = X0 + 9.3 + 4.55;
  // door
  box(0.1, 2.6, 1.5, mat('#9a5a2c'), -20.6 + 0.02, 1.3, 0, g);
  // funnels
  for (let i = 0; i < 4; i++) {
    const fx = -18.5 - i * 8.2;
    const f = cyl(2.4, 2.6, 14, buff, fx, 14.2 + 0.0, 0, 28, g);
    f.scale.z = 1.35;
    const band = cyl(2.45, 2.45, 2.6, blk, fx, 20.3, 0, 28, g);
    band.scale.z = 1.35;
    cyl(2.3, 2.3, 0.4, mat('#2a1c14'), fx, 21.7, 0, 28, g).scale.z = 1.35;
    cyl(0.14, 0.14, 8, brass, fx + 1.6, 14, 0, 8, g); // steam pipe
    for (const s of [-1, 1]) cyl(0.04, 0.04, 14, blk, fx, 14, s * 3.4, 4, g).rotation.x = s * 0.2; // stays
  }
  // foremast and a crane at the bow
  // deck dressing: plain toon geometry (the kit props carry glittering wood/rope materials that read as fairy lights at this scale)
  const props: PropObj[] = [];
  const dark = mat('#2b2e38', { rough: 0.6 });
  const rope = mat('#c9a86a', { rough: 0.9 });
  const bollardAt = (x: number, z: number) => { cyl(0.28, 0.36, 0.7, dark, x, 0.35, z, 14, g); cyl(0.4, 0.3, 0.16, dark, x, 0.75, z, 14, g); };
  bollardAt(11.4, 2.6); bollardAt(11.4, -2.6);
  cyl(0.8, 0.95, 1.0, dark, 12.0, 0.5, 0.1, 16, g); cyl(0.7, 0.8, 0.2, brass, 12.0, 1.1, 0.1, 16, g); // capstan
  tor(0.6, 0.16, rope, 10.3, 0.17, -1.8, g, 18).rotation.x = Math.PI / 2; // rope coil
  const cowl = (x: number, z: number, c: THREE.Material) => { cyl(0.34, 0.34, 1.1, c, x, 0.55, z, 14, g); const h = cyl(0.55, 0.3, 0.7, c, x, 1.4, z, 14, g); h.rotation.z = 0.9; h.position.x = x + 0.2; };
  cowl(7.2, -3.3, red); cowl(3.4, -3.4, white);
  { // cargo: planked wooden crates with iron straps and nails, and a hooped barrel (they were flat orange blocks)
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    const c2 = cv.getContext('2d')!;
    c2.fillStyle = '#a9743f'; c2.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6; i++) {
      const y0 = i * 42.7, sh = [0, -10, 8, -4, 12, -8][i];
      c2.fillStyle = `rgb(${170 + sh},${116 + sh},${64 + sh})`; c2.fillRect(0, y0 + 1.5, 256, 39.5);
      for (let k = 0; k < 14; k++) { const gy = y0 + 4 + ((k * 37 + i * 11) % 34); c2.fillStyle = `rgba(70,40,15,${0.10 + (k % 3) * 0.04})`; c2.fillRect(((k * 53) % 200), gy, 40 + (k * 29) % 140, 1.4); }
      c2.fillStyle = '#4a2c14'; c2.fillRect(0, y0, 256, 2.5);
      for (const nx of [10, 246]) { c2.fillStyle = '#2a2018'; c2.beginPath(); c2.arc(nx, y0 + 21, 2.6, 0, 6.283); c2.fill(); }
    }
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    const plank = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.9 });
    const iron = mat('#2c2a30', { rough: 0.5, metal: 0.4 });
    const crateAt = (w: number, h: number, d: number, x: number, y: number, z: number, ry: number) => {
      const grp = new THREE.Group(); g.add(grp); grp.position.set(x, y, z); grp.rotation.y = ry;
      box(w, h, d, plank, 0, 0, 0, grp);
      for (const sx of [-0.3, 0.3]) box(0.07 * w, h * 1.02, d * 1.02, iron, sx * w, 0, 0, grp); // two straps round the crate
      box(w * 1.02, h * 0.06, d * 1.02, iron, 0, h * 0.47, 0, grp); box(w * 1.02, h * 0.06, d * 1.02, iron, 0, -h * 0.47, 0, grp);
      return grp;
    };
    crateAt(1.1, 1.0, 1.1, -4.6, 0.5, -3.2, 0.2);
    crateAt(0.9, 0.9, 0.9, -3.3, 0.45, -3.3, -0.3);
    crateAt(0.8, 0.8, 0.8, -3.9, 1.3, -3.25, 0.5);
    const barrel = cyl(0.45, 0.45, 0.9, plank, -6.3, 0.45, -3.3, 14, g);
    for (const hy of [0.18, 0.45, 0.72]) tor(0.455, 0.022, iron, -6.3, hy, -3.3, g, 16).rotation.x = Math.PI / 2;
    void barrel;
  }
  const ringAt = (x: number) => { const r = tor(0.34, 0.11, mat('#f6f2e8'), x, 1.55, -W + 0.15, g, 48); for (let k = 0; k < 4; k++) { const b2 = box(0.1, 0.24, 0.24, red, x + Math.cos((k * Math.PI) / 2) * 0.34, 1.55 + Math.sin((k * Math.PI) / 2) * 0.34, -W + 0.15, g); b2.rotation.z = (k * Math.PI) / 2; } return r; };
  for (const x of [-12, 0.5, 9]) ringAt(x);
  // lifeboats on davits above the far rail: a half-ellipsoid hull, orange stripe, canvas cover
  const boats: THREE.Object3D[] = [];
  for (const x of [-1.4, 5.6]) {
    const hullG = new THREE.Group();
    const hl = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 24, 0, TAU, Math.PI / 2, Math.PI / 2), mat('#f4efe4', { rough: 0.7, flat: false }));
    hl.scale.set(3.3, 1.5, 1.05); hl.castShadow = true; hullG.add(hl);
    const tarp = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 16, 0, TAU, 0, Math.PI / 2), mat('#7d7358', { rough: 0.9, flat: false }));
    tarp.scale.set(2.5, 0.5, 0.85); tarp.position.y = -0.02; tarp.castShadow = true; hullG.add(tarp);
    const st = tor(1.0, 0.04, mat('#e3752a'), 0, 0, 0, hullG, 64); st.rotation.x = Math.PI / 2; st.scale.set(3.3, 1.05, 1);
    hullG.position.set(x, 3.4, -2.9);
    g.add(hullG);
    boats.push(hullG);
    for (const dx of [-1.9, 1.9]) { box(0.14, 4.1, 0.14, blk, x + dx, 2.05, -3.5, g); box(0.14, 0.14, 1.3, blk, x + dx, 4.05, -2.9, g); }
  }
  // a far iceberg ahead (the berg the ship is about to meet)
  const berg = new Iceberg(film.kit.env, { size: [46, 42, 30], seed: 9, cuts: 22, snow: 1, detail: 2 });
  berg.group.position.set(88, -DY, -42);
  g.add(berg.group);
  void sph; void tor; void red;
  return { near, group: g, props, berg, boats };
}

// ------------------------------------------------------------------ hats and stars (small real 3D bits on layer 0, inked)
function makeHat(kind: 'cap' | 'top' | 'flat' | 'beanie') {
  const g = new THREE.Group();
  if (kind === 'top') {
    cyl(0.15, 0.16, 0.3, mat('#16161c'), 0, 0.15, 0, 16, g);
    cyl(0.24, 0.24, 0.025, mat('#16161c'), 0, 0.01, 0, 18, g);
    cyl(0.162, 0.162, 0.05, mat('#7a1818'), 0, 0.06, 0, 16, g);
  } else if (kind === 'cap') {
    cyl(0.22, 0.2, 0.12, mat('#f4f1e8'), 0, 0.14, 0, 18, g);
    cyl(0.205, 0.205, 0.07, mat('#18204a'), 0, 0.055, 0, 18, g);
    box(0.24, 0.02, 0.14, mat('#101010'), 0.0, 0.025, 0.2, g);
    box(0.06, 0.04, 0.02, mat('#e8c64a'), 0, 0.14, 0.215, g);
  } else if (kind === 'flat') {
    const s = sph(0.2, mat('#4a4036'), 0, 0.06, 0, g); s.scale.set(1, 0.4, 1);
    box(0.22, 0.02, 0.1, mat('#3a322a'), 0, 0.03, 0.2, g);
  } else {
    const s = sph(0.18, mat('#26386a'), 0, 0.04, 0, g, 14, 8); s.scale.set(1, 0.85, 1);
    cyl(0.19, 0.19, 0.06, mat('#f1ece0'), 0, 0.03, 0, 14, g);
  }
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; } });
  g.visible = false;
  return g;
}
function starGeo() {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.045 : 0.1, a = -Math.PI / 2 + (i * Math.PI) / 5; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y); }
  sh.closePath();
  return new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false });
}

// ------------------------------------------------------------------ registration
let deck: DeckSet;
let hats: THREE.Group[] = [];
let stars: THREE.Mesh[] = [];
let extFx: FxEmitter[] = [];
let extFxGroup: THREE.Group;
let deckFx: FxEmitter[] = [];
let deckFxGroup: THREE.Group;
let texts: TextPops;

/** thin dust / spray wisps: tall soft irregular streaks (unoutlined, partly transparent) that rise from a spot, drift and fade; no round puffs */
class Wisps implements FxEmitter {
  readonly object = new THREE.Group();
  private items: { m: THREE.Mesh; b: number; x: number; z: number; w: number; h: number; roll: number; vx: number; vz: number; k: number }[] = [];
  private mat: THREE.MeshBasicMaterial;
  constructor(private o: { seed: number; origin: THREE.Vector3; spreadX: number; spreadZ: number; count: number; t0: number; dur: number; life: number; rise: number; w: number[]; h: number[]; alpha: number; color: string; wind: THREE.Vector3 }) {
    let st = o.seed * 9301 + 49297;
    const rnd = () => { st = (st * 9301 + 49297) % 233280; return st / 233280; };
    const cv = document.createElement('canvas'); cv.width = 96; cv.height = 192;
    const g = cv.getContext('2d')!; const im = g.createImageData(96, 192);
    const hs = (x: number, y: number) => { const q = Math.sin(x * 127.1 + y * 311.7 + o.seed) * 43758.5453; return q - Math.floor(q); };
    const vn = (x: number, y: number) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return hs(ix, iy) * (1 - fx) * (1 - fy) + hs(ix + 1, iy) * fx * (1 - fy) + hs(ix, iy + 1) * (1 - fx) * fy + hs(ix + 1, iy + 1) * fx * fy; };
    for (let y = 0; y < 192; y++) for (let x = 0; x < 96; x++) {
      const v = y / 191, u = (x - 47.5) / 48; // v: 0 = top of the wisp, 1 = its foot
      const wid = 0.42 + 0.5 * Math.pow(v, 0.8) * (0.75 + 0.5 * vn(v * 4, 3)) + (vn(v * 6, 9) - 0.5) * 0.25; // narrow at the head, spreading at the foot, wobbling edges
      const edge = Math.max(0, 1 - Math.abs(u) / Math.max(0.12, wid));
      const along = Math.min(1, v * 5) * (1 - Math.pow(Math.max(0, (v - 0.82) / 0.18), 2)); // soft head and foot
      const mott = 0.25 + 0.75 * vn(x * 0.11 + 3, y * 0.07 + 8);
      const a = Math.pow(edge, 1.9) * along * mott;
      const k = (y * 96 + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.round(Math.min(1, a) * 255);
    }
    g.putImageData(im, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.MeshBasicMaterial({ map: tex, color: o.color, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false });
    const noInk = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < o.count; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat.clone());
      m.userData.normalMaterial = noInk; m.renderOrder = 40; m.visible = false; m.frustumCulled = false;
      this.object.add(m);
      this.items.push({ m, b: o.t0 + rnd() * o.dur, x: (rnd() * 2 - 1) * o.spreadX, z: (rnd() * 2 - 1) * o.spreadZ, w: o.w[0] + rnd() * (o.w[1] - o.w[0]), h: o.h[0] + rnd() * (o.h[1] - o.h[0]), roll: (rnd() - 0.5) * 0.9, vx: (rnd() - 0.5) * 0.5, vz: (rnd() - 0.5) * 0.5, k: 0.6 + 0.8 * rnd() });
    }
  }
  update(t: number, camera?: THREE.Camera) {
    const o = this.o;
    for (const it of this.items) {
      const age = t - it.b, u = age / o.life;
      const mm = it.m;
      if (age < 0 || u > 1) { mm.visible = false; continue; }
      mm.visible = true;
      const fade = Math.min(1, age / 0.18) * (1 - Math.pow(Math.max(0, (u - 0.25) / 0.75), 1.5));
      (mm.material as THREE.MeshBasicMaterial).opacity = o.alpha * it.k * Math.max(0, fade);
      const grow = 0.75 + 0.6 * (1 - Math.pow(1 - Math.min(1, u * 1.4), 2));
      const hh = it.h * grow;
      mm.position.set(o.origin.x + it.x + (o.wind.x + it.vx) * age, o.origin.y + o.rise * age * (1 - 0.3 * u) + hh * 0.5, o.origin.z + it.z + (o.wind.z + it.vz) * age);
      if (camera) mm.quaternion.copy(camera.quaternion); // faces the lens
      mm.rotateZ(it.roll);
      mm.scale.set(it.w * (0.8 + 0.5 * u), hh, 1);
    }
  }
  dispose() { for (const it of this.items) (it.m.material as THREE.Material).dispose(); this.mat.dispose(); }
}
export function registerPartD(film: Film): void {
  deck = buildDeckSet(film);
  deck.group.position.set(OFF.deck.x, DY, 0);
  film.scene.add(deck.group);
  // hats
  hats = crew.map((c) => (c.hat ? makeHat(c.hat) : new THREE.Group()));
  hats.forEach((h) => deck.group.add(h));
  // dizzy stars
  const sg = starGeo(), sm = new THREE.MeshStandardMaterial({ color: '#ffd23a', emissive: '#ffb800', emissiveIntensity: 0.35, roughness: 0.6, side: THREE.DoubleSide });
  for (let i = 0; i < crew.length * 3; i++) { const m = new THREE.Mesh(sg, sm); m.visible = false; stars.push(m); deck.group.add(m); }
  // ---- exterior effects (the crash): all closed-form emitters, born at their own times
  extFxGroup = new THREE.Group();
  const zc0 = 118; // refined at first use; emitters are re-positioned in the ext update
  const iceShards = Shards({ seed: 5, times: [T.crash, CUE.fold[0], CUE.fold[1], CUE.fold[2]], origin: V(0, 4, zc0), originJitter: V(2.4, 2.5, 0.4), dir: V(-0.5, 0.9, -0.8), cone: 1.15, count: 56, speed: 15, gravity: 15, size: 0.55, ground: 0, linger: 0.8, spin: 9 });
  const iceChunks = new Pieces({ seed: 8, kind: 'chunk', colors: ['#f3fbff', '#d4eefa', '#b7dff2'], times: [T.crash], origin: V(0, 5, zc0), originJitter: V(2.8, 2, 0.4), dir: V(-0.3, 0.8, -0.9), cone: 1.0, count: 20, speed: 11, gravity: 14, size: 0.9, ground: 0, linger: 0.7, roughness: 0.3 });
  const snow = new Smoke({ seed: 3, origin: V(0, 5, zc0), rate: 60, life: 1.7, t0: T.crash, t1: T.crash + 0.45, size0: 1.2, size1: 5.5, rise: 3.2, wind: V(-2.2, 0.6, -3.5), windShear: 0.15, spread: 3.2, billow: 0.7, color: '#ffffff', shade: '#bcd6ee', ink: 0, style: 'soft', opacity: 0.5 });
  // crush dust: thin rising wisps spread along the folded steel (never round puffs): unoutlined, partly transparent, fading as they rise
  const dust = new Wisps({ seed: 6, origin: V(-0.2, 1.4, zc0 - 3.0), spreadX: 0.3, spreadZ: 6.5, count: 30, t0: CUE.dust - 0.2, dur: 0.9, life: 1.9, rise: 0.8, w: [0.8, 1.7], h: [0.9, 2.0], alpha: 0.24, color: '#f2f6fc', wind: V(-0.3, 0, 0.2) });
  const sparks = new Sparks({ seed: 4, times: [T.crash + 0.02, CUE.fold[0], CUE.fold[1], CUE.fold[2]], origin: V(0, 3, zc0 - 2), dir: V(-1, 0.6, -0.4), cone: 1.0, count: 36, speed: 9, gravity: 12, life: 0.7, size: 0.16, stretch: 0.08 });
  const star = new Impact({ seed: 11, hits: [{ t: T.crash, pos: V(-3, 5.5, zc0 - 2), scale: 3.4 }, { t: CUE.fold[2], pos: V(-3.5, 5, zc0 - 8), scale: 2.2 }], fill: '#ffe45a', inner: '#fff8d0', dur: 0.42, ring: false });
  const splash = new Splash({ seed: 14, times: [T.crash + 0.08], origin: V(-4, 0.1, zc0 - 7), size: 2.2, drops: 40, height: 1.1 });
  // soft smoke is a volume, not geometry: no depth test, so a puff never shows a hard cut where it meets the hull or the ice
  // water thrown up where the stem meets the sea: soft, unoutlined mist (a short burst on impact and a smaller one on each crunch), replaces the faceted splash drops
  const spray = new Wisps({ seed: 17, origin: V(-3.0, 0.1, zc0 - 7.5), spreadX: 0.6, spreadZ: 4.2, count: 20, t0: T.crash + 0.04, dur: 0.3, life: 1.2, rise: 1.4, w: [0.5, 1.1], h: [0.6, 1.3], alpha: 0.3, color: '#f3fbff', wind: V(-1.0, 0, -0.6) });
  const spray2 = new Wisps({ seed: 19, origin: V(-3.0, 0.1, zc0 - 9.5), spreadX: 0.6, spreadZ: 4.0, count: 16, t0: CUE.fold[0], dur: 0.25, life: 1.1, rise: 1.2, w: [0.5, 1.0], h: [0.6, 1.2], alpha: 0.26, color: '#f3fbff', wind: V(-1.0, 0, -0.6) });
  for (const e of [snow]) e.object.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m) m.depthTest = false; });
  extFx = [iceShards, iceChunks, snow, dust, sparks, star, splash, spray, spray2];
  for (const e of extFx) extFxGroup.add(e.object);
  const ext = film.scenes.ext!;
  ext.group.add(extFxGroup);
  extFxGroup.visible = false;
  // ---- deck effects
  deckFxGroup = new THREE.Group();
  const dustEv = hits.map((h) => ({ t: h.t, pos: V(h.x, 0, h.z), scale: h.big ? 0.62 : 0.4 }));
  const dustUp = new DustUp({ seed: 21, events: dustEv });
  const bigHits = hits.filter((h) => h.big);
  const impacts = new Impact({ seed: 31, hits: bigHits.map((h) => ({ t: h.t, pos: V(h.x, 1.1, h.z + 0.4), scale: 0.8 })), dur: 0.34, ring: false });
  const txHits: Hit[] = [];
  for (const h of bigHits) if (!txHits.length || h.t - txHits[txHits.length - 1].t > 0.3) txHits.push(h);
  CUE.bonks = txHits.map((h, i) => ({ t: h.t, who: h.who, text: BONK_TEXT[i % BONK_TEXT.length] }));
  texts = new TextPops(CUE.bonks.map((b, i) => {
    const h = txHits[i];
    return { text: b.text, t: b.t + 0.02, pos: V(h.x + (i % 2 ? 0.9 : -0.9), 2.3 + 0.25 * (i % 3), h.z + 0.9), size: 0.62 + 0.12 * (i % 2), dur: 0.5, tilt: (i % 2 ? 0.16 : -0.16), color: i % 3 === 0 ? '#ffd60a' : i % 3 === 1 ? '#ff8a2a' : '#7ad8ff' };
  }));
  deckFx = [dustUp, impacts, texts];
  for (const e of deckFx) deckFxGroup.add(e.object);
  deck.group.add(deckFxGroup);
  // ---- chain the ext update: show D's effects only in D's ext shots, aim them at the ice face
  const upd = ext.update;
  ext.update = (t, cam, cs) => {
    const mine = !!(film.curShot as unknown as Record<string, unknown>)?.[TAG];
    extFxGroup.visible = mine;
    if (mine) {
      const zc = faceZ(film);
      extFxGroup.position.set(0, 0, zc - zc0);
      const ft = tf(t);
      for (const e of extFx) e.update(ft, cam);
    }
    upd(t, cam, cs);
  };
  // ---- the deck scene: the foredeck on the sea (sky, ocean and sun come from the ext kit, which stays visible and follows the lens)
  film.scenes.deck = {
    group: deck.group,
    update: (t, cam, cs) => {
      const e = film.scenes.ext!;
      e.group.visible = true;
      e.update(t, cam, cs);
      film.kit.env.applyLights(film.rig.hemi, film.rig.key, cs.tgt, 26);
      deck.berg.update(t);
      for (const p of deck.props) p.update(t);
      deckFx.forEach((x) => x.update(t, cam));
    },
    light: (s, t, cam, cs) => e0().light(s, t, cam, cs),
  };
  const e0 = () => film.scenes.ext!;
}

// ------------------------------------------------------------------ deck actors
const HIPPX = { cap: 330, npc: 255 };
void HIPPX;
function placeCrew(f: Film, t: number, opt: { look: (c: Crew, head: THREE.Vector3) => ReturnType<typeof gaze> | null; flipFor: (x: number) => boolean }) {
  const cam = f.core.camera;
  crew.forEach((c, ci) => {
    const a: StumbleActor = c.slot === 'cap' ? f.cast.fabio : f.crowd[c.slot];
    const tr = trajAt(c, t);
    let rot = tr.rot, y = tr.y, air = tr.y;
    // get up: from lying to standing (easeOutBack), after `up`
    const upK = c01((t - c.up) / 0.4);
    const lying = tr.st === 2;
    if (lying && upK > 0) { rot = lerp(c.lie, 0, easeOutBack(upK, 1.7)); }
    if (lying) y = 0;
    const drop = lieDrop(rot);
    const wx = OFF.deck.x + tr.x, wy = DY + y + drop, wz = c.z;
    a.place(wx, wy, wz, cam, opt.flipFor(tr.x), { air: Math.max(0, y), squash: 0 });
    // pose
    let pose: Record<string, unknown>;
    const standing = (tr.st === 0) || (lying && upK >= 1);
    const sq = landSquash(c, t);
    const age = t - c.up;
    if (tr.st === 0) {
      pose = { ...perform(c.costume === 'captain' ? 'fabio' : c.costume, 'idle', 0, t) } as Record<string, unknown>;
      pose.face = c.face0; pose.armL = [2.3 + 0.2 * Math.sin(t * 20 + c.ph), 0.5]; pose.armR = [2.4 - 0.2 * Math.sin(t * 20 + c.ph), 0.5];
      pose.squash = -0.12 * c01((t - (c.legs[0].t0 - 0.12)) / 0.12); // stretch as they are yanked off
    } else if (tr.st === 1) {
      const w = Math.sin(t * 26 + c.ph);
      pose = { face: tr.leg === c.legs.length - 1 ? 'dizzy' : (tr.leg % 2 ? 'panic' : 'yell'), rot, legSpread: 1, armL: [2.5 + 0.45 * w, 0.3], armR: [2.5 - 0.45 * w, 0.3], armsLimp: 1, dx: -215 * Math.sin(rot), squash: -0.14 * Math.sin(Math.PI * c01((t - c.legs[tr.leg].t0) / (c.legs[tr.leg].t1 - c.legs[tr.leg].t0))) };
    } else if (!standing) {
      const settle = c01(tr.since / 0.3);
      pose = { face: 'dizzy', rot, legSpread: lerp(1, 0.5, settle), armL: [1.5 + 0.2 * Math.sin(t * 3 + c.ph), 0.3], armR: [1.8 - 0.2 * Math.sin(t * 3 + c.ph), 0.3], armsLimp: 1, dx: -215 * Math.sin(rot), squash: sq };
      if (lying && upK > 0) { pose.face = upK > 0.7 ? 'shock' : 'dizzy'; pose.squash = 0.12 * (1 - upK); pose.legSpread = 0.3 * (1 - upK); }
      else if (age < 0) pose.mark = { kind: 'star', k: c01((tr.since - 0.25) / 0.5) };
    } else {
      // standing again: stunned, hands on the head, looking around, then at the lens
      const k = t - (c.up + 0.4);
      const dizzyOver = k > 0.12;
      pose = { ...perform(c.costume === 'captain' ? 'fabio' : c.costume, 'idle', 0, t) } as Record<string, unknown>;
      pose.face = dizzyOver ? 'shock' : 'dizzy';
      pose.armL = [2.6, 1.9]; pose.armR = [2.6, 1.9];
      pose.sway = 12 * Math.exp(-k * 3) * Math.sin(k * 16 + c.ph);
      pose.squash = 0.03 * Math.exp(-k * 8) * Math.cos(k * 30);
    }
    if (!(lying && !standing) && opt.look) {
      const head = V(wx, wy + 1.62, wz);
      const lk = opt.look(c, head);
      if (lk && standing) { pose.turn = lk.turn; pose.look = lk.look; pose.lookY = lk.lookY; pose.tilt = ((pose.tilt as number) ?? 0) + lk.tilt; }
    }
    // hat off
    if (c.hat && t >= c.hatT) pose.hatOff = true;
    if (c.hat && c.id === 'captain' && t < c.hatT) pose.hatOff = false;
    a.colorMat.uniforms.uOutPx.value = 2.5; a.draw(pose as never);
    void ci;
  });
}
/** flying hats: a launch from the head at hatT, two bounces, then a roll to rest */
function placeHats(f: Film, t: number) {
  crew.forEach((c, ci) => {
    const h = hats[ci];
    if (!c.hat) { h.visible = false; return; }
    if (t < c.hatT) { h.visible = false; return; }
    const tr0 = trajAt(c, c.hatT);
    const hx = tr0.x + 0.15, hy = tr0.y + 1.7, hz = c.z;
    const s = t - c.hatT;
    const vx = 3.2 + 0.7 * (ci % 3), vy = 5.6;
    const g = 14;
    // arc 1: up and over until it hits the deck, arc 2 and 3: smaller bounces
    const T1 = (vy + Math.sqrt(vy * vy + 2 * g * hy)) / g;
    let x = hx, y = 0, z = hz, rot = 0;
    const spin = (ci % 2 ? 1 : -1) * 11;
    if (s < T1) { x = hx + vx * s; y = hy + vy * s - 0.5 * g * s * s; rot = spin * s; }
    else {
      const x1 = hx + vx * T1; const v2 = vy * 0.34; const T2 = (2 * v2) / g;
      const s2 = s - T1;
      if (s2 < T2) { x = x1 + vx * 0.35 * s2; y = v2 * s2 - 0.5 * g * s2 * s2; rot = spin * T1 + spin * 0.3 * s2; }
      else {
        const x2 = x1 + vx * 0.35 * T2; const s3 = s2 - T2; const v3 = v2 * 0.4; const T3 = (2 * v3) / g;
        if (s3 < T3) { x = x2 + vx * 0.12 * s3; y = v3 * s3 - 0.5 * g * s3 * s3; rot = spin * T1 + spin * 0.3 * T2; }
        else { x = x2 + vx * 0.12 * T3 + 0.25 * (1 - Math.exp(-(s3 - T3) * 4)); y = 0; rot = spin * T1 + spin * 0.3 * T2; }
      }
    }
    // the hat settles upright-ish at rest: spin eases to a multiple of 2π (crown up) or on its side (rim down)
    const settle = c01((s - T1 - 0.6) / 0.5);
    const rz = lerp(rot, Math.round(rot / TAU) * TAU + (c.hat === 'top' ? Math.PI / 2 : 0.0), settle);
    h.position.set(x, y + (c.hat === 'top' && settle > 0.9 ? 0.15 : 0.02), z + 0.0);
    h.rotation.set(0, 0.6 * ci, rz);
    h.visible = true;
    void f;
  });
}
/** three dizzy stars orbiting each lying/standing-dizzy head (screen-facing flat stars) */
function placeStars(f: Film, t: number, from: number, to: number) {
  const cam = f.core.camera;
  crew.forEach((c, ci) => {
    const tr = trajAt(c, t);
    const upK = c01((t - c.up) / 0.4);
    const on = tr.st === 2 && tr.since > 0.25 && t < c.up + 0.4 + 0.5 && t >= from && t <= to;
    for (let k = 0; k < 3; k++) {
      const m = stars[ci * 3 + k];
      if (!on) { m.visible = false; continue; }
      const rotBody = upK > 0 ? lerp(c.lie, 0, easeOutBack(upK, 1.7)) : c.lie;
      const lyingK = Math.abs(Math.sin(rotBody));
      const hy = lerp(1.95, 0.55, lyingK) + (lieDrop(rotBody));
      const hx = tr.x + lyingK * (c.lie > 0 ? 0.6 : -0.6) * 0.0 + lerp(0, (c.lie > 0 ? 0.85 : -0.85), lyingK);
      const a = t * 7 + (k * TAU) / 3 + c.ph;
      const rx = 0.5, ry = 0.14;
      const right = new THREE.Vector3(Math.cos(0), 0, 0);
      const fw = cam.getWorldDirection(new THREE.Vector3());
      right.set(-fw.z, 0, fw.x).normalize();
      const p = new THREE.Vector3(OFF.deck.x + hx, hy + 0.0, c.z).sub(new THREE.Vector3(OFF.deck.x, 0, 0)).add(right.clone().multiplyScalar(Math.cos(a) * rx)).add(new THREE.Vector3(0, Math.sin(a) * ry, 0)).add(fw.clone().multiplyScalar(-0.2 - 0.25 * Math.sin(a)));
      m.position.set(p.x, p.y, p.z);
      m.quaternion.copy(cam.quaternion);
      m.scale.setScalar(0.8 + 0.2 * Math.sin(a * 2));
      m.visible = true;
    }
  });
}

// ------------------------------------------------------------------ shots
export function partShotsD(film: Film, _h?: unknown): Shot[] {
  const f = film;
  const out: Shot[] = [];
  const mine = (s: Shot) => { (s as unknown as Record<string, unknown>)[TAG] = true; return s; };
  const shipAct = (fl: Film, t: number) => {
    const st = shipState(fl, tf(t));
    fl.berg.group.position.set(0, 0, 140);
    fl.shipRoot.position.set(0, 0, st.z);
    fl.shipRoot.rotation.set(st.pitch, 0, st.roll, 'YXZ');
    fl.ship.setFold(st.fold);
    fl.ship.update(t);
    fl.foam.update(t, t < T.crash ? 1 : Math.max(0.15, 1 - (t - T.crash) * 1.2));
  };
  const flash = (t: number) => 0.55 * Math.exp(-Math.max(0, t - T.crash) * 22) * (t >= T.crash ? 1 : 0);

  // ---- D1 "In this timeline, there's a massive crash": the bow meets the ice, side view, golden dusk
  const d1: Shot = {
    a: T.in2, b: T.the3, scene: 'ext', env: 'dusk', heading: 100,
    rig: (fl, t) => {
      const zc = faceZ(fl);
      const u = remap(t, T.in2, T.crash);
      const e = easeInOutCubic(c01(u));
      const sh = shake(t, T.crash, 1.1, 1.0).add(shake(t, T.crash + 0.5, 0.25, 0.7));
      const punch = t >= T.crash && t < T.crash + 0.35 ? -4 * Math.exp(-(t - T.crash) * 10) : 0; // a quick zoom-in on the hit
      const post = c01((t - T.crash) / (T.the3 - T.crash));
      return {
        pos: V(-56 + 16 * e - 4 * post, 4.2 + 0.8 * e, zc - 26 + 10 * e + 1 * post).add(sh),
        tgt: V(0, 5.0, zc - 17 + 9 * e + 1 * post), fov: 46 - 6 * e + punch, roll: 0.02 * Math.sin(t * 40) * Math.exp(-Math.max(0, t - T.crash) * 5) * (t > T.crash ? 1 : 0), focus: 48, aperture: 0.35,
      };
    },
    focusAt: undefined,
    act: (fl, t) => { shipAct(fl, t); d1.grade = { exposure: 1 + flash(t) * 0.9, contrast: 1 + flash(t) * 0.3 }; },
  };
  out.push(mine(d1));

  // ---- D2a "The crew flies": from the bow, looking aft: the crew is launched straight at the lens
  const camShakeDeck = (t: number) => hits.filter((h) => t > h.t && t < h.t + 0.25).reduce((v, h) => v.add(shake(t, h.t, h.big ? 0.06 : 0.025, 0.25)), shake(t, T.crash + 0.9, 0.05, 0.6));
  const d2a: Shot = {
    a: T.the3, b: at('across'), scene: 'deck', env: 'dusk', heading: 20,
    rig: (_f, t) => {
      const u = remap(t, T.the3, at('across'));
      const sh = camShakeDeck(t);
      return { pos: V(OFF.deck.x + 13.3 - 0.6 * u, DY + 2.2, 0.3).add(sh), tgt: V(OFF.deck.x - 4, DY + 1.45, 0.0), fov: 54 - 6 * u, roll: 0.025 * Math.sin(t * 9) * (1 - u) * 0 + 0.03, focus: 11, aperture: 0.5 };
    },
    focusAt: undefined,
    act: (fl, t) => {
      deck.near.visible = true;
      placeCrew(fl, t, { look: () => null, flipFor: () => false });
      placeHats(fl, t);
      placeStars(fl, t, 0, 0);
    },
  };
  out.push(mine(d2a));

  // ---- D2b "across the deck": the side view, panning with the pile-up
  const d2b: Shot = {
    a: at('across'), b: T.front2, scene: 'deck', env: 'dusk', heading: 20,
    rig: (_f, t) => {
      const u = easeInOutCubic(remap(t, at('across'), T.front2));
      const sh = camShakeDeck(t);
      return { pos: V(OFF.deck.x + 0.6 * trajAt(crew[0], t).x + 2.0, DY + 1.4, 9.2).add(sh), tgt: V(OFF.deck.x + 0.6 * trajAt(crew[0], t).x + 2.6 + 0 * u, DY + 1.1, 0), fov: 46, roll: 0, focus: 11.5, aperture: 0.45 };
    },
    act: (fl, t) => {
      deck.near.visible = false;
      placeCrew(fl, t, { look: () => null, flipFor: () => false });
      placeHats(fl, t);
      placeStars(fl, t, 0, 0);
    },
  };
  out.push(mine(d2b));

  // ---- D3a "the front nose folds": the whole bow, a low front-quarter view; the crunches land on "folds", "like a tin can"
  const d3a: Shot = {
    a: T.front2, b: at('tin'), scene: 'ext', env: 'dusk', heading: 100,
    rig: (fl, t) => {
      const zc = faceZ(fl);
      const u = remap(t, T.front2, at('tin'));
      const sh = shake(t, CUE.fold[0], 0.5, 0.4).add(shake(t, CUE.fold[1], 0.5, 0.4));
      return { pos: V(-30 + 6 * u, 3.4 + 0.4 * u, zc - 26 + 4 * u).add(sh), tgt: V(-0.5, 4.6, zc - 3.5), fov: 46 - 5 * u, roll: -0.02 + 0.03 * u, focus: 36 - 8 * u, aperture: 0.4 };
    },
    act: (fl, t) => shipAct(fl, t),
  };
  out.push(mine(d3a));
  // ---- D3b "tin can": tight on the crumpled bow, ink and dust
  const d3b: Shot = {
    a: at('tin'), b: T.then, scene: 'ext', env: 'dusk', heading: 100,
    rig: (fl, t) => {
      const zc = faceZ(fl);
      const u = remap(t, at('tin'), T.then);
      const sh = shake(t, CUE.fold[2], 0.7, 0.45).add(shake(t, CUE.tin, 0.4, 0.3));
      return { pos: V(-19 + 3 * u, 3.6 + 0.5 * u, zc - 15 + 2 * u).add(sh), tgt: V(0, 4.6, zc - 2.0), fov: 46 - 4 * u, roll: 0.03, focus: 22, aperture: 0.6 };
    },
    act: (fl, t) => shipAct(fl, t),
  };
  out.push(mine(d3b));

  // ---- D4 "and then, nothing": deck level and quiet; the crew sits up, dizzy, stands, and looks around at each other, then the lens
  const d4: Shot = {
    a: T.then, b: T.the4, scene: 'deck', env: 'dusk', heading: 20,
    rig: (_f, t) => {
      const u = easeInOutCubic(remap(t, T.then, T.the4));
      return { pos: V(OFF.deck.x + 7.6 - 0.2 * u, DY + 1.05, 10.6 - 0.8 * u), tgt: V(OFF.deck.x + 7.6, DY + 1.2, 0), fov: 46 - 3 * u, roll: 0, focus: 10, aperture: 0.5 };
    },
    act: (fl, t) => {
      deck.near.visible = false;
      const lookFn = (c: Crew, head: THREE.Vector3) => {
        const cam = fl.core.camera.position;
        const k = t - (c.up + 0.4);
        const tgt = c.look === 'cam' || k > 0.45 + 0.1 * c.ph % 0.3 ? [cam.x, cam.y, cam.z] : (() => { const o = crew[typeof c.look === 'number' ? c.look % crew.length : 0]; const to = trajAt(o, t); return [OFF.deck.x + to.x, DY + 1.5, o.z]; })();
        return gaze({ head: [head.x, head.y, head.z], target: tgt, cam: [cam.x, cam.y, cam.z], mirror: false });
      };
      placeCrew(fl, t, { look: lookFn, flipFor: () => false });
      placeHats(fl, t);
      placeStars(fl, t, T.then, T.the4);
    },
  };
  out.push(mine(d4));
  void f; void lerp; void easeOutCubic;
  return out;
}

// silence "unused" for helpers kept for tuning
void box;

/** R11 hooks (additive: the R10 shots above do not use this) */
export const D_API = {
  crew, trajAt, placeCrew, placeHats, placeStars, shipState, tf, faceZ, hits, CUE, DY, c01, lerp,
  deck: () => deck, extFx: () => extFx, deckFx: () => deckFx, hats: () => hats, stars: () => stars, extFxGroup: () => extFxGroup,
};
