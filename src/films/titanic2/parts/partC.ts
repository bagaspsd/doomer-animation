// PART C: the cutaway explainer (scene 'cut'): one giant room -> ice cube tray of 16 watertight compartments -> the swerve floods six -> the head-on crushes two, the steel doors slam shut.
// Ported from the old film (titanic/sets2.buildCut + cutShots) and restyled: toon blue/white palette, crisp ink, bigger numbers, sequential door CLANGs.
import * as THREE from 'three';
import { easeInOutCubic, easeInOutSine, easeOutBack, easeOutCubic, lerp, noise1, remap, smoothstep } from '../../../engine/util';
import { CamState } from '../../../engine/kit/camera';
import { V } from '../../../engine/kit/interiors';
import { buildCut, cellWidth, cellZ, CELL_L, Cut, NCELL } from '../../titanic/sets2';
import { box, mat, textPlane } from '../../titanic/kit';
import { at, T } from '../../titanic/times';
import { Film, OFF, Shot } from '../film_scratch';

const R = (t: number, a: number, b: number) => remap(t, a, b);
const sm = (a: number, b: number, t: number) => smoothstep(a, b, t);
const mix = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);

/** door k (0 = the door between boxes 14 and 13 ... 14 = the stern-most) lands at DOOR_HIT[k]: the CLANG cue list for the audio */
export const DOOR_GAP = 0.13;
export const DOOR_HIT = Array.from({ length: NCELL - 1 }, (_, k) => T.slam + 0.12 + k * DOOR_GAP);
export const CRUSH_HIT = T.crushes; // the berg hits the bow
const DRY = ['#f4fbff', '#3d7fe0']; // floor, wall

interface CutX {
  cut: Cut;
  cargo: THREE.Object3D[];
  tray: THREE.Mesh; // the pale ice-cube-tray slab under the hull
  rim: THREE.Group;
  clangs: THREE.Mesh[];
  flash: THREE.Mesh[];
}
const X = new WeakMap<Film, CutX>();

export function registerPartC(film: Film): void {
  const cut = buildCut();
  cut.group.position.copy(OFF.cut);
  // restyle: bright cube-tray palette, opaque chunky ice cubes, bigger numbers, paler sea
  const cargo: THREE.Object3D[] = [];
  const floorM = new THREE.Color(DRY[0]), wallM = new THREE.Color(DRY[1]);
  cut.cells.forEach((c, i) => {
    c.mats[0].color.copy(floorM);
    c.mats[1].color.copy(wallM);
    c.mats[2].color.copy(wallM);
    c.base = c.mats.map((m) => m.color.clone());
    cargo.push(c.g.children[5]);
    c.label.scale.setScalar(2.0);
    c.label.rotation.set(-Math.PI / 2, 0, Math.PI); // upright for the top-down camera (bow up the frame)
    c.label.position.set(0, 1.05, 0.0);
    c.tray.geometry = new THREE.BoxGeometry(0.95, 0.95, 0.95);
    c.tray.material = mat('#d6f3ff', { rough: 0.15, emissive: '#8fd0ff', ei: 0.35 });
    c.tray.castShadow = true;
    // the stern bulkhead: taller, white, with a hazard stripe so the wall reads as a wall
    c.bulk.material = mat('#ffffff', { rough: 0.4 });
    void i;
  });
  cut.cells.forEach((c) => { const w = c.water.material as THREE.MeshStandardMaterial; w.color.set('#1e8cff'); w.emissive.set('#1560d0'); w.opacity = 0.88; });
  (cut.ocean.material as THREE.MeshStandardMaterial).color.set('#5eb4ff');
  // the ice cube tray: a pale slab under the hull with a raised rim
  const trayM = mat('#bfe6ff', { rough: 0.3 });
  const tray = box(9.6, 0.5, NCELL * CELL_L + 3.2, trayM, 0, -0.5, NCELL * CELL_L / 2 + 0.4, cut.group);
  tray.visible = false;
  const rim = new THREE.Group();
  const rimM = mat('#ffffff', { rough: 0.3 });
  box(0.3, 0.55, NCELL * CELL_L + 3.2, rimM, -4.65, -0.1, NCELL * CELL_L / 2 + 0.4, rim);
  box(0.3, 0.55, NCELL * CELL_L + 3.2, rimM, 4.65, -0.1, NCELL * CELL_L / 2 + 0.4, rim);
  box(9.6, 0.55, 0.3, rimM, 0, -0.1, -1.2, rim);
  box(9.6, 0.55, 0.3, rimM, 0, -0.1, NCELL * CELL_L + 2.0, rim);
  rim.visible = false;
  cut.group.add(rim);
  // CLANG! sprites (one per hero door)
  const clangs: THREE.Mesh[] = [];
  for (let k = 0; k < 4; k++) {
    const m = textPlane(k === 0 ? 'CLANG!' : k === 1 ? 'BANG!' : k === 2 ? 'CLUNK!' : 'LOCK!', 3.2, 1.1, { color: k % 2 ? '#ffffff' : '#ffd23a', stroke: '#14213d' });
    m.visible = false;
    cut.group.add(m);
    clangs.push(m);
  }
  // red warning flash slabs on the flooded side (a flat red glow on the floor under each gash)
  const flash: THREE.Mesh[] = [];
  for (let i = 0; i < NCELL; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(cellWidth(i) - 0.3, CELL_L - 0.1), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 1.45, cellZ(i));
    m.layers.set(1);
    m.visible = false;
    cut.group.add(m);
    flash.push(m);
  }
  // the model's own shadows read as jagged orange wedges and black slabs on the cells: the model casts onto the desk but does not shade itself
  cut.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.receiveShadow = false; });
  for (const c of cut.cells) { c.door.material = mat('#f2a93a', { rough: 0.5, emissive: '#f2a93a', ei: 0.35 }); c.door.castShadow = false; const rm = c.rip.material as THREE.MeshStandardMaterial; rm.color.set('#d9501f'); rm.emissive.set('#ff7a2b'); rm.emissiveIntensity = 0.7; c.rip.castShadow = false; }
  film.scene.add(cut.group);
  X.set(film, { cut, cargo, tray, rim, clangs, flash });
  const mood = { hemiSky: '#ffffff', hemiGround: '#a9cdf5', hemi: 1.55, keyColor: '#ffffff', key: 2.5, keyDir: V(-0.35, 1, -0.45).normalize(), fog: '#d8efff', fogD: 0 };
  film.scenes.cut = {
    group: cut.group,
    update: () => {
      film.rig.apply({ ...mood, name: 'cut', clear: '#9fd8ff', ink: 0.8, bloom: 0.2, bloomThr: 1, grade: {}, tint: [1, 1, 1] }, V(0, 0, 12).add(OFF.cut), 18, 1);
    },
    light: (shot, t) => {
      const alarm = sm(T.six, T.six + 0.4, t) * (1 - sm(T.but - 0.3, T.but, t));
      return {
        clear: new THREE.Color('#bfe6ff'),
        grade: { exposure: 1.0, sat: 1.12, contrast: 1.08, lift: 0.05 },
        ink: 0.85, bloom: 0.18 + 0.1 * alarm, bloomThr: 1.0, tint: [1, 1, 1],
        post: { haze: { color: [0.8, 0.92, 1], density: 0 }, ca: { strength: 0 } },
      };
    },
  };
}

function reset(t: number, x: CutX) {
  const c = x.cut;
  c.ship.rotation.set(0, 0, 0);
  c.ship.position.set(0, 0, 0);
  c.berg.visible = false;
  c.tip.scale.set(1, 1, 0.78);
  c.tip.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  c.tip.position.set(0, 0.72, NCELL * CELL_L + 0.75);
  c.oceanFront.visible = false;
  c.lockIcon.visible = false;
  c.alarm.intensity = 0;
  for (const m of x.clangs) m.visible = false;
  const giant = t < T.built - 0.2;
  x.tray.visible = t >= T.built - 0.5;
  x.rim.visible = t >= T.built - 0.5;
  c.cells.forEach((cell, i) => {
    const tb = T.built + i * 0.09;
    const kb = R(t, tb, tb + 0.3);
    cell.bulk.scale.y = Math.max(0.001, easeOutBack(kb, 1.4));
    cell.bulk.visible = !giant && t > tb;
    x.cargo[i].visible = !giant;
    cell.label.visible = !giant && t > tb + 0.1;
    cell.label.scale.setScalar(2.0 * Math.max(0.01, easeOutBack(R(t, tb + 0.1, tb + 0.4), 2.4)));
    const kc = R(t, T.ice3 + i * 0.045, T.ice3 + i * 0.045 + 0.35);
    cell.tray.visible = kc > 0 && t < T.walls - 0.1;
    const land = kc * kc;
    cell.tray.position.y = lerp(3.4, 0.5, land) + (kc >= 1 ? 0.25 * Math.max(0, Math.sin((t - (T.ice3 + i * 0.045 + 0.35)) * 14)) * Math.exp(-(t - (T.ice3 + i * 0.045 + 0.35)) * 6) : 0);
    cell.tray.rotation.y = 0.5 + (1 - kc) * 3;
    cell.tray.scale.setScalar(t > T.walls - 0.5 ? Math.max(0.01, 1 - R(t, T.walls - 0.5, T.walls - 0.1)) : 1);
    cell.door.position.y = 3.0;
    cell.door.visible = false;
    cell.water.scale.set(1, 0.001, 1);
    cell.g.scale.set(1, 1, 1);
    cell.g.position.z = cellZ(i);
    cell.rip.visible = false;
    cell.mats.forEach((m, j) => m.color.copy(cell.base[j]));
    cell.rip.scale.set(1, 1, 1);
    cell.rip.position.x = cellWidth(i) / 2 + 0.02;
    cell.floor.scale.z = giant ? CELL_L / (CELL_L - 0.04) : 1; // one seamless floor in the giant-room shot
    cell.floor.visible = true;
  });
  for (const f of x.flash) f.visible = false;
}

function swerve(t: number, x: CutX) {
  const c = x.cut;
  // the scrape runs down the starboard side over six compartments (indices 9 .. 4), each floods a moment after the ice passes
  const k0 = T.swerving + 0.1, k1 = T.six + 1.4;
  const zIce = lerp(cellZ(10), cellZ(4), easeInOutSine(R(t, k0, k1)));
  c.berg.visible = t > T.swerving - 0.6 && t < T.under + 0.8;
  const bk = R(t, T.swerving - 0.6, T.swerving + 0.15);
  c.berg.position.set(lerp(7.5, cellWidth(8) / 2 + 2.9, easeOutCubic(bk)), 0, t < k0 ? lerp(cellZ(11) + 4, cellZ(10), bk) : zIce);
  c.berg.scale.setScalar(1.15);
  const sink = R(t, T.six, T.under + 0.2);
  for (let i = 4; i <= 9; i++) {
    const tPass = k0 + (k1 - k0) * ((cellZ(10) - cellZ(i)) / (cellZ(10) - cellZ(4)));
    if (t > tPass) {
      const cell = c.cells[i];
      cell.rip.visible = true;
      cell.water.scale.y = Math.max(0.001, easeOutCubic(R(t, tPass + 0.1, tPass + 1.1)) * 0.95 + 0.0 * sink);
      const pulse = 0.5 + 0.5 * Math.sin((t - tPass) * 12);
      cell.mats.forEach((m, j) => m.color.lerp(new THREE.Color('#ff4a3a'), 0.3 * pulse * sm(tPass, tPass + 0.2, t) + 0.0 * j));
      const fl = x.flash[i];
      fl.visible = true;
      (fl.material as THREE.MeshBasicMaterial).opacity = 0.14 * pulse * (1 - 0.5 * R(t, tPass + 0.8, tPass + 2));
      fl.position.y = 0.2 + cell.water.scale.y * 1.3;
    }
  }
  c.ship.rotation.z = 0.2 * easeInOutCubic(sink);
  c.ship.rotation.x = -0.12 * easeInOutCubic(sink);
  c.ship.position.y = -0.9 * easeInOutCubic(sink);
  c.alarm.intensity = 18 * (0.5 + 0.5 * Math.sin(t * 9)) * sm(T.six, T.six + 0.4, t);
}

function headOn(t: number, x: CutX) {
  const c = x.cut;
  const tHit = CRUSH_HIT;
  c.berg.visible = t > T.but - 0.3;
  const zFront = NCELL * CELL_L;
  const approach = R(t, T.but - 0.3, tHit);
  c.berg.position.set(0, 0, lerp(zFront + 9, zFront + 2.3, easeInOutCubic(approach)));
  c.berg.position.z -= 1.5 * sm(tHit, T.boxes + 0.05, t);
  c.berg.scale.setScalar(1.15);
  for (const i of [14, 15]) {
    const cell = c.cells[i];
    const t1 = tHit + (i === 15 ? 0 : 0.28);
    const sq = 1 - 0.62 * easeOutCubic(R(t, t1, t1 + (i === 15 ? 0.25 : 0.27)));
    cell.g.scale.z = sq;
    cell.g.position.z = cellZ(i) - (1 - sq) * CELL_L * (i === 15 ? 1.0 : 0.5);
    const rr = R(t, t1, tHit + 0.7);
    cell.water.scale.y = Math.max(0.001, 0.95 * easeOutCubic(R(t, tHit + 0.35, tHit + 1.1)));
    const red = new THREE.Color('#ff3b2a');
    cell.mats.forEach((m) => m.color.lerp(red, 0.6 * rr));
    cell.rip.visible = rr > 0.1;
    cell.rip.position.x = 0;
    cell.rip.scale.set(2.6, 1, 1);
    const fl = x.flash[i];
    fl.visible = rr > 0.05;
    (fl.material as THREE.MeshBasicMaterial).opacity = 0.35 * (0.5 + 0.5 * Math.sin((t - tHit) * 14)) * (1 - R(t, T.shut, T.lock));
    fl.position.set(0, 0.2 + cell.water.scale.y * 1.3, cell.g.position.z);
  }
  c.tip.scale.set(1, 1, 0.78 * (1 - 0.55 * easeOutCubic(R(t, tHit, tHit + 0.4))));
  c.tip.position.z = NCELL * CELL_L + 0.75 - 1.15 * easeOutCubic(R(t, tHit, tHit + 0.4));
  c.oceanFront.visible = t > tHit;
  // the steel doors slam one after another, front to back, each landing on DOOR_HIT[k] (cell 14's door first)
  let shakeAmp = 0;
  for (let k = 0; k < NCELL - 1; k++) {
    const i = 14 - k;
    const cell = c.cells[i];
    const land = DOOR_HIT[k];
    const kd = R(t, land - 0.1, land);
    cell.door.visible = kd > 0.001;
    const bounce = t > land ? 0.12 * Math.exp(-(t - land) * 14) * Math.sin((t - land) * 38) : 0;
    cell.door.position.y = lerp(3.0, 0.64, kd * kd) + bounce;
    if (t > land && t < land + 0.35) shakeAmp = Math.max(shakeAmp, (k < 4 ? 0.07 : 0.025) * Math.pow(1 - (t - land) / 0.35, 2));
    if (k < 4) {
      const cl = x.clangs[k], d = t - land;
      cl.visible = d > 0 && d < 0.55;
      cl.position.set((k % 2 ? 1 : -1) * 2.2, 3.4 + 0.4 * k * 0 + d * 0.8, cellZ(i) - CELL_L * 0.5);
      cl.rotation.set(-1.0, 0, Math.PI + (k % 2 ? -0.18 : 0.18));
      cl.scale.setScalar(easeOutBack(R(d, 0, 0.12), 2.6) * (1 - 0.4 * R(d, 0.3, 0.55)));
    }
  }
  const lk = c.lockIcon;
  lk.visible = t > T.lock;
  lk.position.set(0, 1.7, cellZ(13) + 0.2);
  lk.scale.setScalar(2.2 * easeOutBack(R(t, T.lock, T.lock + 0.25), 2.0));
  const n = noise1(t * 31, 1);
  c.ship.position.x += n * shakeAmp * 2;
  c.ship.position.y += noise1(t * 29, 2) * shakeAmp;
  const sh = t > tHit && t < tHit + 0.5 ? Math.pow(1 - (t - tHit) / 0.5, 2) * 0.12 : 0;
  c.ship.position.x += noise1(t * 33, 4) * sh;
  c.ship.position.z += noise1(t * 35, 5) * sh;
  void T;
}

/** per-shot sound cue list (documented in HANDOFF.md) */
export function partCCues() {
  return { crushHit: CRUSH_HIT, doorLands: DOOR_HIT };
}

export function partShotsC(f: Film): Shot[] {
  const X0 = () => X.get(f)!;
  const cam = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, roll = 0, ap = 0.12): CamState => ({ pos: pos.clone().add(OFF.cut), tgt: tgt.clone().add(OFF.cut), fov, roll, focus: pos.distanceTo(tgt), aperture: ap });
  const mv = (t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, e: (x: number) => number = easeInOutSine) => mix(p0, p1, e(R(t, a, b)));
  const shots: Shot[] = [];
  // C1 "Here is why it works. The Titanic wasn't one giant room."
  shots.push({
    a: T.here, b: T.built - 0.5, scene: 'cut',
    rig: (_f, t) => cam(mv(t, T.here, T.built - 0.5, V(-0.6, 30, -4), V(0.6, 24, 4)), mv(t, T.here, T.built - 0.5, V(0, 0, 10.5), V(0, 0, 13.5)), 54),
    act: (_f, t) => { reset(t, X0()); },
  });
  // C2 "It was built like an ice cube tray with 16 watertight walls"
  shots.push({
    a: T.built - 0.5, b: T.swerving, scene: 'cut',
    rig: (_f, t) => cam(mv(t, T.built - 0.5, T.swerving, V(0.6, 24, 4), V(-1.0, 19, 5.0)), mv(t, T.built - 0.5, T.swerving, V(0, 0, 14), V(0, 0, 11)), 52),
    act: (_f, t) => { reset(t, X0()); },
  });
  // C3 "Swerving scraped open six sections down the side, pulling the whole ship under"
  shots.push({
    a: T.swerving, b: T.but, scene: 'cut',
    rig: (_f, t) => {
      const sink = easeInOutCubic(R(t, T.six, T.under + 0.2));
      return cam(V(-0.6, 21, 2.4), V(1.4, 0, 10.2), 50, 0.1 * sink + 0.04 * Math.sin(t * 6) * sm(T.swerving, T.swerving + 0.3, t));
    },
    act: (_f, t) => { const x = X0(); reset(t, x); swerve(t, x); },
  });
  // C4 "But hitting head-on only crushes the first two front boxes, while the steel doors behind them slam shut and lock out the ocean"
  shots.push({
    a: T.but, b: T.in2, scene: 'cut',
    rig: (_f, t) => {
      const k = R(t, T.but, T.in2);
      return cam(mv(t, T.but, T.in2, V(1.2, 19, 15.5), V(0.0, 24, 7.0)), V(0, 0, lerp(23.5, 17.0, k)), lerp(50, 54, k));
    },
    act: (_f, t) => { const x = X0(); reset(t, x); headOn(t, x); },
  });
  void at; void easeOutBack;
  return shots;
}

/** R11 hooks (additive: the R10 shots above do not use this) */
export const C_API = { X: (f: Film) => X.get(f)!, reset, swerve, headOn };
