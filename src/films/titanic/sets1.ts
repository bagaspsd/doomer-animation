// Scene sets 1: the wheelhouse (bridge), the underwater hull, and the main deck. Each returns a group plus the few things the film animates.
import * as THREE from 'three';
import { box, cyl, makeIce, mat, noInk, rng, sph, textPlane, tor, V } from './kit';
import { crystalChunk, crystalCluster, flatNormalMaterial, localCelIceMaterial } from '../../engine/kit/celice';

// ---------------------------------------------------------------- the wheelhouse
export interface Bridge {
  group: THREE.Group;
  wheel: THREE.Group;
  lever: THREE.Group;
  bell: THREE.Group;
  lamps: THREE.PointLight[];
  glow: THREE.MeshStandardMaterial[];
  berg: THREE.Object3D;
  sea: THREE.Mesh;
}

function dialTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f7f0dc';
  c.beginPath();
  c.arc(256, 256, 250, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#111';
  c.lineWidth = 14;
  c.stroke();
  c.fillStyle = '#111';
  c.font = '900 40px CapSans, Inter, sans-serif';
  c.textAlign = 'center';
  const lab: [string, number][] = [['STOP', 0], ['SLOW', 38], ['HALF', 72], ['FULL', 108], ['AHEAD', 140]];
  for (const [t, a] of lab) {
    c.save();
    c.translate(256, 256);
    c.rotate(((-90 + a) * Math.PI) / 180);
    c.fillStyle = t === 'FULL' || t === 'AHEAD' ? '#c4311f' : '#111';
    c.fillText(t, 168, 14);
    c.restore();
  }
  c.strokeStyle = '#111';
  c.lineWidth = 8;
  for (let a = 0; a <= 140; a += 12) {
    c.save();
    c.translate(256, 256);
    c.rotate(((-90 + a) * Math.PI) / 180);
    c.beginPath();
    c.moveTo(222, 0);
    c.lineTo(240, 0);
    c.stroke();
    c.restore();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.center.set(0.5, 0.5);
  t.rotation = Math.PI / 2;
  return t;
}

export function buildBridge(): Bridge {
  const g = new THREE.Group();
  const teak = mat('#b9783d', { rough: 0.8 });
  const teak2 = mat('#a3652f', { rough: 0.8 });
  const wall = mat('#e8d9bd', { rough: 0.9 });
  const brass = mat('#f0b93a', { rough: 0.25, metal: 0.55 });
  const dark = mat('#2c2018', { rough: 0.9 });
  // floor: planks running left-right
  for (let i = 0; i < 22; i++) box(15, 0.1, 0.5, i % 2 ? teak : teak2, 0, -0.05, 3.2 - i * 0.5, g);
  // ceiling and beams
  box(15, 0.2, 9, mat('#c89a64'), 0, 5.2, -1, g);
  for (let i = 0; i < 6; i++) box(15, 0.28, 0.3, dark, 0, 5.0, 2.5 - i * 1.4, g);
  // back wall: wood panels with three window openings (x 0 +- 2.6 and +- 5.2, 1.4..4.0)
  const WZ = -4.4;
  const wins = [-5.0, 0, 5.0];
  const segs: [number, number][] = [[-8.2, -6.4], [-3.6, -1.4], [1.4, 3.6], [6.4, 8.2]];
  for (const [a, b] of segs) box(b - a, 5.2, 0.4, wall, (a + b) / 2, 2.6, WZ, g);
  for (const x of wins) {
    box(2.8, 1.4, 0.4, wall, x, 0.7, WZ, g);
    box(2.8, 1.2, 0.4, wall, x, 4.6, WZ, g);
    // brass window frame
    box(2.9, 0.12, 0.5, brass, x, 1.45, WZ + 0.05, g);
    box(2.9, 0.12, 0.5, brass, x, 4.0, WZ + 0.05, g);
    box(0.1, 2.7, 0.5, brass, x, 2.7, WZ + 0.05, g);
  }
  box(0.5, 5.2, 9, wall, -8.2, 2.6, 0, g);
  box(0.5, 5.2, 9, wall, 8.2, 2.6, 0, g);
  // the sea outside the windows (a flat teal-blue plane well below the sill) and an iceberg that comes up on the right
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), mat('#2b7fd6', { rough: 0.4 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, 0.55, -105);
  noInk(sea);
  g.add(sea);
  const berg = new THREE.Group();
  const bm = makeIce(14, 1.5, 1.2, 1.0, 21, 1);
  berg.add(bm);
  berg.position.set(14, -4, -70);
  g.add(berg);
  // the brass wheel in front of the captain
  const wheel = new THREE.Group();
  const wood = mat('#8a4f24', { rough: 0.6 });
  tor(0.46, 0.055, wood, 0, 0, 0, wheel, 28);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sp = box(0.06, 0.94, 0.06, wood, 0, 0, 0, wheel);
    sp.rotation.z = a;
    const h = cyl(0.045, 0.045, 0.3, wood, Math.sin(a) * 0.55, Math.cos(a) * 0.55, 0, 8, wheel);
    h.rotation.z = a;
    // handles are cylinders along the spoke
    h.rotation.x = 0;
  }
  cyl(0.11, 0.11, 0.12, brass, 0, 0, 0, 14, wheel).rotation.x = Math.PI / 2;
  wheel.position.set(0, 0.82, 0.55);
  g.add(wheel);
  // pedestal under the wheel
  box(0.5, 0.5, 0.4, teak2, 0, 0.25, 0.4, g);
  // the telegraph: brass pedestal, a dial, and a lever that swings from STOP (up) to FULL AHEAD
  const tel = new THREE.Group();
  cyl(0.2, 0.3, 1.3, brass, 0, 0.65, 0, 14, tel);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.16, 28), [mat('#d9a032', { rough: 0.3, metal: 0.5 }), new THREE.MeshBasicMaterial({ map: dialTexture() }), mat('#d9a032')]);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(0, 1.7, 0.02);
  dial.castShadow = true;
  tel.add(dial);
  const lever = new THREE.Group();
  box(0.12, 0.56, 0.1, mat('#c4311f', { rough: 0.4 }), 0, 0.3, 0.14, lever);
  sph(0.11, mat('#c4311f', { rough: 0.4 }), 0, 0.6, 0.14, lever);
  lever.position.set(0, 1.7, 0.1);
  tel.add(lever);
  tel.position.set(-2.1, 0, 0.4);
  g.add(tel);
  // brass bell on a bracket (right)
  const bell = new THREE.Group();
  const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.42, 0.55, 16, 1, true), mat('#f0b93a', { rough: 0.25, metal: 0.55 }));
  bl.material.side = THREE.DoubleSide;
  bl.position.y = -0.3;
  bell.add(bl);
  sph(0.07, dark, 0, -0.62, 0, bell);
  bell.position.set(3.4, 3.9, -1.2);
  g.add(bell);
  box(0.1, 0.1, 1.2, dark, 3.4, 4.2, -0.8, g);
  box(0.1, 1.2, 0.1, dark, 3.4, 4.2, -1.4, g);
  // wall dressing: a chart, a round clock, a flag
  box(1.6, 1.1, 0.06, mat('#f3e7c8'), -6.8, 3.2, -4.15, g);
  box(1.3, 0.05, 0.02, mat('#c4311f'), -6.8, 3.2, -4.1, g).rotation.z = 0.35;
  const clk = cyl(0.5, 0.5, 0.1, mat('#fff8e6'), 6.9, 3.4, -4.15, 20, g);
  clk.rotation.x = Math.PI / 2;
  box(0.05, 0.36, 0.04, dark, 6.9, 3.5, -4.08, g);
  box(0.26, 0.05, 0.04, dark, 7.0, 3.4, -4.08, g);
  // lamps: lantern bodies glow, the lights are point lights
  const glowM = mat('#ffd98a', { emissive: '#ffb347', ei: 2.2, rough: 0.5 });
  const lamps: THREE.PointLight[] = [];
  for (const x of [-3.2, 3.2]) {
    cyl(0.02, 0.02, 0.7, dark, x, 4.8, 0.6, 6, g);
    box(0.3, 0.4, 0.3, glowM, x, 4.25, 0.6, g);
    box(0.36, 0.07, 0.36, dark, x, 4.5, 0.6, g);
    const pl = new THREE.PointLight('#ffb866', 20, 14, 2);
    pl.position.set(x, 4.1, 0.9);
    g.add(pl);
    lamps.push(pl);
  }
  // crates and a rope coil for life in the corners
  const R = rng(5);
  for (let i = 0; i < 3; i++) box(0.9, 0.7, 0.9, mat(['#b05a2b', '#c98b46', '#8e4a22'][i]), -6.7 + R() * 0.4, 0.35 + i * 0.7 * (i === 2 ? 1 : 0), 1.5 - i * 0.2, g);
  tor(0.5, 0.14, mat('#d7c08a'), 6.0, 0.16, 1.4, g, 18).rotation.x = Math.PI / 2;
  void V;
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).receiveShadow = true;
  });
  return { group: g, wheel, lever, bell, lamps, glow: [glowM], berg, sea };
}

// ---------------------------------------------------------------- the underwater hull
export interface Under {
  group: THREE.Group;
  update(t: number, p: { scrapeA: number; scrapeB: number; speed?: number }): void;
  hull: THREE.Group;
  berg: THREE.Object3D;
  gash: THREE.Mesh;
  glow: THREE.Mesh;
  sparks: THREE.Points;
  bubbles: THREE.Points;
}

export function buildUnder(): Under {
  const g = new THREE.Group();
  const hull = new THREE.Group();
  g.add(hull);
  const black = mat('#2c3354', { rough: 0.55 });
  const blackB = mat('#363e63', { rough: 0.55 });
  const red = mat('#d2402c', { rough: 0.6 });
  const rivet = mat('#8a93b4', { rough: 0.4, metal: 0.3 });
  // plates: columns of 5 m x 3 m slabs, offset by row; the boot-top red stripe below y = -1
  for (let r = 0; r < 6; r++)
    for (let c = -12; c < 13; c++) {
      const y = 5 - r * 3 - 1.5;
      const z = c * 5 + (r % 2 ? 2.5 : 0);
      const m = y < -2.4 ? red : (r + c) % 2 ? black : blackB;
      const p = box(0.7, 2.94, 4.94, m, 0, y, z, hull);
      p.castShadow = true;
      // two rows of rivets
      for (const dy of [-1.2, 1.2]) for (let k = -2; k <= 2; k++) sph(0.1, rivet, -0.37, y + dy, z + k * 0.9, hull, 6, 4);
    }
  // the water's bright ceiling (we see it from below), light shafts
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshBasicMaterial({ color: '#b8f2ff', side: THREE.DoubleSide, fog: false }));
  surf.rotation.x = Math.PI / 2;
  surf.position.y = 6;
  surf.layers.set(1);
  g.add(surf);
  const shaftM = new THREE.MeshBasicMaterial({ color: '#d6fbff', transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.6 + (i % 3) * 0.3, 2.4 + (i % 4) * 0.5, 22, 7, 1, true), shaftM);
    s.position.set(-9 - (i % 3) * 3, -2, -30 + i * 11);
    s.rotation.z = 0.22;
    s.layers.set(1);
    g.add(s);
  }
  // the iceberg's underwater mass, pressed against the hull: an irregular faceted block with a flat face scraping the plating, a jagged crown and chips
  const berg = new THREE.Group();
  const iceMat = localCelIceMaterial({ inkPx: 4.2, bevelPx: 7, snow: 0, height: 5, keyDir: new THREE.Vector3(-0.3, 1, 0.2), tint: '#cdf3ff', bounce: '#1d9ec4', inkCol: '#0d2a5c' });
  const bergGeo = crystalCluster([
    { seed: 5, size: [2.6, 2.3, 3.7], at: [-2.65, -0.6, 0], cuts: 18, up: 0.4, chips: 9, bevels: 8, press: { n: [1, 0, 0], d: 0.9 }, sub: { area: 2.4, amp: 0.3 } },
    { seed: 12, size: [1.5, 1.7, 1.7], at: [-3.4, 1.1, -1.2], cuts: 12, up: 0.5, chips: 4, bevels: 4, sub: { area: 1.2, amp: 0.3 } },
    { seed: 21, size: [1.2, 1.2, 1.5], at: [-1.9, 1.5, 2.1], cuts: 13, up: 0.55, chips: 3, bevels: 3, spire: 0.6, sub: { area: 1.0, amp: 0.3 } },
  ]);
  const bm = new THREE.Mesh(bergGeo, iceMat);
  bm.userData.normalMaterial = flatNormalMaterial();
  berg.add(bm);
  // ice flecks peeling off the contact line (tiny faceted shards, drifting out and up: ice floats)
  const shardGeo = [0, 1, 2].map((i) => crystalChunk({ seed: 40 + i, size: [0.075, 0.06, 0.095], cuts: 6, chips: 1 }));
  const shardMat = localCelIceMaterial({ inkPx: 2.4, bevelPx: 3, snow: 0, height: 1, keyDir: new THREE.Vector3(-0.3, 1, 0.2), tint: '#d8f6ff', inkCol: '#0d2a5c' });
  const NSH = 44;
  const shards: THREE.Mesh[] = [];
  for (let i = 0; i < NSH; i++) {
    const m = new THREE.Mesh(shardGeo[i % 3], shardMat);
    m.userData.normalMaterial = flatNormalMaterial();
    g.add(m);
    shards.push(m);
  }
  // the open seabed and far ice walls are just fog; a few drifting chunks add depth
  const R = rng(7);
  for (let i = 0; i < 6; i++) {
    const ch = new THREE.Mesh(crystalChunk({ seed: 100 + i, size: [1.2 + R() * 1.4, 0.9 + R() * 1.2, 1.2 + R() * 1.4], cuts: 11, chips: 3, bevels: 2 }), iceMat);
    ch.userData.normalMaterial = flatNormalMaterial();
    ch.position.set(-14 - R() * 16, -6 + R() * 9, -30 + i * 12);
    g.add(ch);
  }
  g.add(berg);
  // the gash: a dark rip with an orange glow behind it, grows as the ice passes
  const gash = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.7, 1), mat('#14090c', { rough: 1 }));
  gash.position.set(-0.05, 0.4, 0);
  g.add(gash);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.1, 1), new THREE.MeshBasicMaterial({ color: '#ff9a3c' }));
  glow.position.set(-0.36, 0.4, 0);
  glow.layers.set(1);
  g.add(glow);
  // sparks and bubbles
  const NS = 260;
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3));
  const sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffe27a', size: 0.95, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sparks.frustumCulled = false;
  sparks.layers.set(1);
  g.add(sparks);
  const NB = 150;
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NB * 3), 3));
  const bubbles = new THREE.Points(bg, new THREE.PointsMaterial({ color: '#e4fbff', size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
  bubbles.frustumCulled = false;
  bubbles.layers.set(1);
  g.add(bubbles);
  const hash = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  /** scrapeA..scrapeB: the contact line's z at the start and end of the scrape; k = progress is derived from t by the film via p */
  const update = (t: number, p: { scrapeA: number; scrapeB: number; speed?: number }) => {
    // p.scrapeA = z of the contact now, p.scrapeB = z where the scrape began (gash spans from B down to A)
    const zc = p.scrapeA;
    const z0 = p.scrapeB;
    berg.position.z = zc;
    for (let i = 0; i < NSH; i++) {
      const life = 1.3 + 0.7 * hash(i * 2.3);
      const age = ((t + hash(i * 5.7) * life) % life);
      const cyc = Math.floor((t + hash(i * 5.7) * life) / life);
      const sd = i * 9.1 + cyc * 3.7;
      const sp = p.speed ?? 8;
      const zEmit = zc + sp * age; // the contact point as it was when the shard broke off
      const k = age / life;
      shards[i].position.set(-0.55 - (0.6 + 1.6 * hash(sd)) * age, 0.2 + (hash(sd + 1) - 0.4) * 1.6 + (0.6 + hash(sd + 2)) * age, zEmit + (hash(sd + 3) - 0.5) * 1.4 + (hash(sd + 4) - 0.2) * 2.2 * age);
      shards[i].rotation.set(age * (hash(sd + 5) - 0.5) * 6, age * (hash(sd + 6) - 0.5) * 6, age * (hash(sd + 7) - 0.5) * 6);
      shards[i].scale.setScalar((0.5 + 1.2 * hash(sd + 8)) * (1 - k * k * 0.8));
    }
    const len = Math.max(0.01, z0 - zc);
    gash.scale.z = len;
    gash.position.z = (z0 + zc) / 2;
    glow.scale.z = len * 0.98;
    glow.position.z = (z0 + zc) / 2;
    const ps = sg.attributes.position.array as Float32Array;
    for (let i = 0; i < NS; i++) {
      const life = 0.55;
      const t0 = Math.floor(t * 60 - i * 0.37) / 60; // emission instants
      const ph = ((t * 1.0 + i * 0.173) % life) / life;
      const age = ph * life;
      const te = t - age;
      const ze = zc + (z0 - zc) * 0; // sparks fly from the contact point as it was then: approximate with the present contact plus drift along the ship's motion
      const seed = i * 13.7 + Math.floor((t + i * 0.173) / life) * 7.1;
      void t0;
      const vz = (hash(seed) - 0.2) * 9;
      const vy = (hash(seed + 1) - 0.35) * 7;
      const vx = -hash(seed + 2) * 5;
      ps[i * 3] = -0.4 + vx * age;
      ps[i * 3 + 1] = 0.4 + (hash(seed + 3) - 0.5) * 1.6 + vy * age - 6 * age * age;
      ps[i * 3 + 2] = ze + vz * age + (hash(seed + 4) - 0.5) * 0.8 + (te * 0);
    }
    sg.attributes.position.needsUpdate = true;
    const pb = bg.attributes.position.array as Float32Array;
    for (let i = 0; i < NB; i++) {
      const sp = 1.1 + hash(i * 3.1) * 1.6;
      const y = -9 + ((t * sp + hash(i) * 20) % 17);
      pb[i * 3] = -2 - hash(i * 7.7) * 11 + Math.sin(t * 1.3 + i) * 0.3;
      pb[i * 3 + 1] = y;
      pb[i * 3 + 2] = (hash(i * 5.3) - 0.5) * 60 + zc * 0.3;
    }
    bg.attributes.position.needsUpdate = true;
  };
  return { group: g, update, hull, berg, gash, glow, sparks, bubbles };
}

// ---------------------------------------------------------------- the main deck
export interface Deck {
  group: THREE.Group;
  davitBoat: THREE.Object3D;
  crates: THREE.Mesh[];
}

export function buildDeck(): Deck {
  const g = new THREE.Group();
  const plank = [mat('#d8a867', { rough: 0.8 }), mat('#c9964f', { rough: 0.8 })];
  for (let i = 0; i < 20; i++) box(34, 0.12, 0.5, plank[i % 2], 0, -0.06, 4.2 - i * 0.5, g);
  // rail on the sea side (z = -3), white posts and a brass top rail
  const white = mat('#f6f2e8', { rough: 0.7 });
  const brass = mat('#f0b93a', { rough: 0.3, metal: 0.4 });
  for (let i = -16; i <= 16; i++) box(0.12, 1.3, 0.12, white, i * 1.0, 0.65, -3.2, g);
  box(34, 0.1, 0.18, brass, 0, 1.3, -3.2, g);
  box(34, 0.06, 0.1, white, 0, 0.65, -3.2, g);
  box(34, 0.06, 0.1, white, 0, 0.25, -3.2, g);
  // the deckhouse wall on the right with a door and portholes, and a funnel rising behind it
  box(10, 6, 0.6, white, 11.5, 3, -2.0, g);
  box(10.2, 0.2, 0.7, brass, 11.5, 6.0, -2.0, g);
  box(1.8, 3.3, 0.7, mat('#a3652f'), 9.2, 1.65, -1.65, g);
  for (let i = 0; i < 4; i++) {
    const p = cyl(0.42, 0.42, 0.2, mat('#2a3a66', { emissive: '#3b6bd6', ei: 0.35 }), 12.5 + i * 1.3 - 0.8, 3.3, -1.65, 18, g);
    p.rotation.x = Math.PI / 2;
    const ring = tor(0.45, 0.08, brass, 12.5 + i * 1.3 - 0.8, 3.3, -1.62, g, 18);
    void ring;
  }
  const buff = mat('#f2a93a', { rough: 0.7 });
  const blk = mat('#1b1b22', { rough: 0.8 });
  const f = cyl(3.0, 3.3, 16, buff, 13, 8, -5.6, 22, g);
  f.scale.z = 1.3;
  const ft = cyl(3.05, 3.0, 2.4, blk, 13, 16.2, -5.6, 22, g);
  ft.scale.z = 1.3;
  // a lifeboat hanging on davits (left), deck chairs, crates and life rings
  const davitBoat = new THREE.Group();
  box(4.2, 0.9, 1.6, white, 0, 0, 0, davitBoat);
  box(4.3, 0.18, 1.7, mat('#e44b2d'), 0, 0.5, 0, davitBoat);
  box(4.0, 0.12, 1.4, mat('#a3652f'), 0, 0.42, 0, davitBoat);
  davitBoat.position.set(-9.2, 3.0, -1.8);
  g.add(davitBoat);
  box(0.12, 4.4, 0.12, blk, -11.2, 2.2, -1.8, g);
  box(0.12, 4.4, 0.12, blk, -7.2, 2.2, -1.8, g);
  box(4.2, 0.1, 0.1, blk, -9.2, 4.4, -1.8, g);
  const chair = mat('#4aa8c7', { rough: 0.7 });
  const wood = mat('#b9783d');
  for (let i = 0; i < 3; i++) {
    const cx = -3.4 + i * 1.4;
    const cz = -2.1;
    box(0.7, 0.07, 1.0, chair, cx, 0.45, cz, g).rotation.x = -0.1;
    box(0.7, 0.8, 0.07, chair, cx, 0.75, cz - 0.5, g).rotation.x = 0.35;
    box(0.06, 0.45, 0.06, wood, cx - 0.3, 0.22, cz + 0.4, g);
    box(0.06, 0.45, 0.06, wood, cx + 0.3, 0.22, cz + 0.4, g);
  }
  const crates: THREE.Mesh[] = [];
  const R = rng(9);
  [[4.6, -1.2], [5.7, -1.4], [5.1, -1.3]].forEach(([x, z], i) => {
    const c = box(0.95, 0.95, 0.95, mat(['#b05a2b', '#c98b46', '#8e4a22'][i], { rough: 0.9 }), x, 0.48 + (i === 2 ? 0.96 : 0), z, g);
    c.rotation.y = (R() - 0.5) * 0.4;
    crates.push(c);
  });
  const ring = new THREE.Group();
  tor(0.42, 0.14, mat('#f6f2e8'), 0, 0, 0, ring, 20);
  for (let k = 0; k < 4; k++) {
    const b = box(0.2, 0.3, 0.3, mat('#e44b2d'), Math.cos((k * Math.PI) / 2) * 0.42, Math.sin((k * Math.PI) / 2) * 0.42, 0, ring);
    b.rotation.z = (k * Math.PI) / 2;
  }
  ring.position.set(-1.0, 3.1, -1.65);
  g.add(ring);
  // the sea and the sun are the sky dome's job; a sea plane far below the rail
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), mat('#2f84dc', { rough: 0.35 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -9;
  noInk(sea);
  g.add(sea);
  // a far, big iceberg through the rail
  const berg = makeIce(18, 1.6, 1.0, 1.0, 12, 1);
  berg.position.set(-26, -9, -75);
  g.add(berg);
  void textPlane;
  void V;
  return { group: g, davitBoat, crates };
}
