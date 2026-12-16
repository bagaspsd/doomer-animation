// The template's built-in sets: small, seeded, dressed in depth layers. They exist so that a story renders end to end before
// anyone has built its real sets, and as the reference for the SetBuilder contract (runtime/types.ts).
// Real sets come from the kits (interiors.ts, exteriors.ts ...) or from a film's own builders: register them in the film's sets.ts.
import * as THREE from 'three';
import { box, cyl, makeSea, mat, rng, sph, V } from '../../src/films/titanic/kit';
import type { SetBuilder, SetInstance } from '../runtime/types';

function plankTexture(base: string, dark: string, seed: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const R = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const y = (i * 512) / n;
    g.fillStyle = `hsl(${28 + R() * 10}, ${42 + R() * 14}%, ${30 + R() * 18}%)`;
    g.fillRect(0, y, 512, 512 / n - 3);
    g.fillStyle = dark;
    g.fillRect(0, y + 512 / n - 3, 512, 3);
    for (let k = 0; k < 18; k++) {
      g.strokeStyle = `rgba(40,20,5,${0.08 + R() * 0.12})`;
      g.lineWidth = 1 + R() * 2;
      g.beginPath();
      const yy = y + R() * (512 / n - 6);
      g.moveTo(0, yy);
      g.bezierCurveTo(170, yy + (R() - 0.5) * 8, 340, yy + (R() - 0.5) * 8, 512, yy);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const slots4 = (z = 0, y = 0) => ({ a: V(-1.5, y, z), b: V(-0.5, y, z), c: V(0.6, y, z), d: V(1.7, y, z) });

/** a warm panelled room: wainscot, window with a sun glow, table, shelf, crates in the foreground */
export const stageRoom: SetBuilder = ({ seed, density }) => {
  const g = new THREE.Group();
  const R = rng(seed + 11);
  const floorTex = plankTexture('#7a4a22', '#2a1608', seed);
  floorTex.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const wall = mat('#e9d4a8', { flat: false, rough: 0.9 });
  const wain = mat('#6e3f1d', { flat: false, rough: 0.55 });
  const trim = mat('#2d1a0c', { flat: false, rough: 0.5 });
  box(16, 5, 0.3, wall, 0, 2.5, -5, g);
  box(0.3, 5, 11, wall, -8, 2.5, 0, g);
  box(16, 1.3, 0.4, wain, 0, 0.65, -4.9, g);
  box(0.4, 1.3, 11, wain, -7.9, 0.65, 0, g);
  box(16, 0.18, 0.5, trim, 0, 1.35, -4.88, g);
  box(16, 0.3, 0.5, trim, 0, 4.9, -4.88, g);
  for (let i = -3; i <= 3; i++) box(0.18, 5, 0.3, trim, i * 2.4 + 0.6, 2.5, -4.8, g);
  // window with a glowing pane and a sill
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), new THREE.MeshBasicMaterial({ color: '#ffe6a8' }));
  pane.position.set(2.2, 2.7, -4.78);
  g.add(pane);
  box(2.9, 0.12, 0.35, trim, 2.2, 1.5, -4.7, g);
  box(0.1, 2.3, 0.12, trim, 2.2, 2.7, -4.74, g);
  box(2.7, 0.1, 0.12, trim, 2.2, 2.7, -4.74, g);
  // table + chairs in the middle distance
  const wood = mat('#8c5a2b', { flat: false, rough: 0.5 });
  box(3.2, 0.14, 1.5, wood, 0, 0.82, -2.3, g);
  for (const sx of [-1.4, 1.4]) for (const sz of [-2.8, -1.8]) box(0.14, 0.8, 0.14, wood, sx, 0.4, sz, g);
  // shelf with books on the left wall of the back
  box(2.6, 0.1, 0.5, wood, -4.4, 2.2, -4.6, g);
  for (let i = 0; i < 9; i++) {
    const h = 0.4 + R() * 0.25;
    box(0.18, h, 0.34, mat(`hsl(${Math.floor(R() * 360)}, 55%, 45%)`, { flat: false }), -5.4 + i * 0.22, 2.25 + h / 2, -4.6, g);
  }
  // foreground clutter (blurred when the camera uses depth of field): crates and a barrel, scaled by density
  const nCl = Math.round(3 + 8 * density);
  for (let i = 0; i < nCl; i++) {
    const side = i % 2 ? 1 : -1;
    const s = 0.4 + R() * 0.5;
    box(s, s, s, mat(`hsl(${25 + R() * 12}, 45%, ${28 + R() * 14}%)`, { flat: false, rough: 0.8 }), side * (3 + R() * 3.5), s / 2, 2 + R() * 3, g).rotation.y = R() * 3;
  }
  cyl(0.45, 0.4, 0.9, mat('#5b3a1e', { flat: false }), 5, 0.45, -1, 18, g);
  cyl(0.5, 0.5, 0.06, mat('#c8a24a', { flat: false, metal: 0.7, rough: 0.3 }), 5, 0.93, -1, 18, g);
  // rug
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.4), new THREE.MeshStandardMaterial({ color: '#8c2a2a', roughness: 1 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.2, 0.01, 0);
  g.add(rug);
  // a lamp
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff0b8' });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), lampMat);
  lamp.position.set(-1.6, 3.5, -3.5);
  g.add(lamp);
  return {
    group: g,
    bounds: new THREE.Box3(V(-8, 0, -5), V(8, 5, 7)),
    slots: slots4(0.2),
    focus: V(0, 1.2, 0),
    groundY: 0,
  } as SetInstance;
};

/** open sea from a wooden raft/pier: sea grid, bollards, crates, rocks on the horizon */
export const stageSea: SetBuilder = ({ seed, density }) => {
  const g = new THREE.Group();
  const R = rng(seed + 23);
  const sea = makeSea(700, 90, '#0b3a78', '#2fa6d8');
  g.add(sea.mesh);
  const wood = mat('#8a5a2a', { flat: false, rough: 0.7 });
  const deck = new THREE.Group();
  g.add(deck);
  for (let i = 0; i < 9; i++) box(8, 0.12, 0.62, mat(`hsl(${28 + R() * 8}, 45%, ${32 + R() * 12}%)`, { flat: false }), 0, 0.5, -2.4 + i * 0.6, deck);
  for (const sx of [-3.6, 3.6]) for (const sz of [-2.4, 2.4]) cyl(0.12, 0.14, 1.2, wood, sx, 0, sz, 10, deck);
  box(8, 0.1, 0.1, wood, 0, 1.0, 2.4, deck);
  cyl(0.18, 0.2, 0.7, mat('#222831', { flat: false, metal: 0.4 }), -3.2, 0.95, 1.4, 14, deck);
  cyl(0.18, 0.2, 0.7, mat('#222831', { flat: false, metal: 0.4 }), 3.2, 0.95, -1.4, 14, deck);
  const nCl = Math.round(2 + 6 * density);
  for (let i = 0; i < nCl; i++) box(0.5 + R() * 0.3, 0.5 + R() * 0.3, 0.5 + R() * 0.3, mat('#a8743a', { flat: false }), -3 + R() * 6, 0.9, -2 + R() * 4, deck).rotation.y = R() * 3;
  // distant rocks and a lighthouse for depth
  for (let i = 0; i < 9; i++) {
    const m = mat('#41505f', { flat: true });
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(3 + R() * 6, 0), m);
    r.scale.y = 0.6 + R() * 0.8;
    r.position.set(-120 + R() * 240, 0, -140 - R() * 160);
    g.add(r);
  }
  cyl(1.6, 2.6, 14, mat('#f3f0e8', { flat: false }), 60, 6, -170, 14, g);
  cyl(2.2, 1.7, 2.4, mat('#c32d2d', { flat: false }), 60, 15, -170, 14, g);
  return {
    group: g,
    bounds: new THREE.Box3(V(-4, 0, -3), V(4, 3, 3)),
    slots: slots4(0, 0.56),
    focus: V(0, 1.4, 0),
    groundY: 0.56,
    update: (t, { camPos }) => sea.update(t, camPos.x, camPos.z), // camPos is already in the set's local space
  };
};

/** underwater: sand floor, rocks, kelp, drifting fish silhouettes */
export const stageWater: SetBuilder = ({ seed, density }) => {
  const g = new THREE.Group();
  const R = rng(seed + 37);
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#d9c48a', roughness: 1 }));
  sand.rotation.x = -Math.PI / 2;
  sand.receiveShadow = true;
  g.add(sand);
  const nR = Math.round(8 + 14 * density);
  for (let i = 0; i < nR; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + R() * 1.4, 0), mat(`hsl(${180 + R() * 30}, 20%, ${28 + R() * 14}%)`, { flat: true }));
    r.position.set(-18 + R() * 36, 0.3, -30 + R() * 34);
    r.scale.y = 0.6 + R() * 0.6;
    g.add(r);
  }
  const kelp = mat('#2f9a4a', { flat: false, rough: 0.8 });
  const nK = Math.round(14 + 30 * density);
  const kelps: THREE.Mesh[] = [];
  for (let i = 0; i < nK; i++) {
    const h = 2 + R() * 3.5;
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, h, 6), kelp);
    k.position.set(-14 + R() * 28, h / 2, -24 + R() * 28);
    k.userData.ph = R() * 6;
    g.add(k);
    kelps.push(k);
  }
  const fish: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 5), mat(`hsl(${R() * 60}, 85%, 55%)`, { flat: true }));
    f.rotation.z = Math.PI / 2;
    f.userData = { ph: R() * 6, y: 1.2 + R() * 3, z: -14 + R() * 12, sp: 0.5 + R() };
    g.add(f);
    fish.push(f);
  }
  sph(0.1, mat('#bff', { emissive: '#bff', ei: 1 }), 0, 8, -10, g);
  return {
    group: g,
    bounds: new THREE.Box3(V(-6, 0, -6), V(6, 6, 6)),
    slots: slots4(0, 0),
    focus: V(0, 1.2, 0),
    groundY: 0,
    update: (t) => {
      kelps.forEach((k) => (k.rotation.z = Math.sin(t * 0.9 + k.userData.ph) * 0.12));
      fish.forEach((f) => {
        const u = f.userData as { ph: number; y: number; z: number; sp: number };
        f.position.set(-12 + ((t * u.sp * 2 + u.ph * 4) % 24), u.y + Math.sin(t + u.ph) * 0.3, u.z);
      });
    },
  };
};

/** a pastel studio void: round floor, backdrop rings and floating shapes at several depths (cutaways, text beats) */
export const stageVoid: SetBuilder = ({ seed, density }) => {
  const g = new THREE.Group();
  const R = rng(seed + 51);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(10 + i * 4, 0.35, 8, 64), new THREE.MeshStandardMaterial({ color: ['#ff7a59', '#ffd23a', '#4cc9f0'][i], roughness: 0.6 }));
    ring.position.set(0, 4 + i * 0.5, -10 - i * 3);
    g.add(ring);
  }
  const shapes: THREE.Mesh[] = [];
  const n = Math.round(8 + 20 * density);
  for (let i = 0; i < n; i++) {
    const geo = [new THREE.BoxGeometry(1, 1, 1), new THREE.SphereGeometry(0.6, 12, 10), new THREE.ConeGeometry(0.6, 1.2, 6)][i % 3];
    const m = new THREE.Mesh(geo, mat(`hsl(${Math.floor(R() * 360)}, 70%, 60%)`, { flat: false, rough: 0.6 }));
    const z = -12 + R() * 20;
    m.position.set(-8 + R() * 16, 0.6 + R() * 5, z);
    m.userData.ph = R() * 6;
    m.userData.y0 = m.position.y;
    g.add(m);
    shapes.push(m);
  }
  return {
    group: g,
    bounds: new THREE.Box3(V(-6, 0, -6), V(6, 6, 6)),
    slots: slots4(0, 0),
    focus: V(0, 1.2, 0),
    groundY: 0,
    update: (t) => shapes.forEach((m) => ((m.rotation.y = t * 0.4 + m.userData.ph), (m.position.y = m.userData.y0 + Math.sin(t * 1.3 + m.userData.ph) * 0.25))),
  };
};

export const BUILTIN_SETS: Record<string, SetBuilder> = {
  'stage.room': stageRoom,
  'stage.sea': stageSea,
  'stage.water': stageWater,
  'stage.void': stageVoid,
};
