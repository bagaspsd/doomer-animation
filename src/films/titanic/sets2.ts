// Scene sets 2: the open-sea exterior (ship, iceberg, sea), the 16-compartment cutaway, and the sunrise payoff.
import * as THREE from 'three';
import { box, cyl, makeIce, makeSea, mat, rng, sph, textPlane, tor } from './kit';
import { crystalCluster, flatNormalMaterial, localCelIceMaterial } from '../../engine/kit/celice';
import { buildShip, Ship } from './ship';

// ---------------------------------------------------------------- open sea
export interface Ext {
  group: THREE.Group;
  ship: Ship;
  sea: ReturnType<typeof makeSea>;
  berg: THREE.Group;
  foam: THREE.Mesh[];
  shipRoot: THREE.Group;
}

export function buildExt(): Ext {
  const group = new THREE.Group();
  const sea = makeSea(700, 140, '#1b62c9', '#52b8ff');
  group.add(sea.mesh);
  const berg = new THREE.Group();
  const main = makeIce(1, 46, 34, 26, 4, 2);
  main.position.y = -5;
  berg.add(main);
  const twin = makeIce(1, 17, 15, 14, 19, 2);
  twin.position.set(-30, -3, -8);
  berg.add(twin);
  const R = rng(3);
  for (let i = 0; i < 9; i++) {
    const s = makeIce(1, 2 + R() * 3, 1.5 + R() * 2, 2 + R() * 3, 40 + i, 1);
    s.position.set(-36 + R() * 72, -0.4, -22 + R() * 20 - 14);
    berg.add(s);
  }
  berg.position.set(0, 0, 230);
  group.add(berg);
  const shipRoot = new THREE.Group();
  const ship = buildShip();
  shipRoot.add(ship.group);
  group.add(shipRoot);
  // foam along the waterline: two white strips and a bow wave
  const foamM = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#cfe9ff', emissiveIntensity: 0.5, roughness: 0.9 });
  const foam: THREE.Mesh[] = [];
  for (const sd of [-1, 1]) {
    const f = box(0.5, 0.12, 30, foamM, sd * 3.25, 0.05, -2, shipRoot);
    foam.push(f);
  }
  const bowWave = box(5.6, 0.5, 1.2, foamM, 0, 0.2, 14.4, shipRoot);
  foam.push(bowWave);
  return { group, ship, sea, berg, foam, shipRoot };
}

// ---------------------------------------------------------------- the cutaway: a 16-compartment hull, seen from above, bow at the top
export const NCELL = 16;
export const CELL_L = 1.5;
export const cellWidth = (i: number) => (i < 10 ? 7.0 : 7.0 - (i - 9) * 0.8);
export const cellZ = (i: number) => (i + 0.5) * CELL_L;

export interface Cell {
  g: THREE.Group; // everything of one compartment (scaled for the crush and the pop-in)
  water: THREE.Mesh;
  door: THREE.Mesh;
  bulk: THREE.Mesh;
  tray: THREE.Mesh; // ice cube that drops in
  label: THREE.Mesh;
  floor: THREE.Mesh;
  wallL: THREE.Mesh;
  wallR: THREE.Mesh;
  rip: THREE.Mesh; // the gash in the starboard wall
  mats: THREE.MeshStandardMaterial[];
  base: THREE.Color[];
}
export interface Cut {
  group: THREE.Group;
  ship: THREE.Group;
  cells: Cell[];
  berg: THREE.Group;
  tip: THREE.Mesh;
  ocean: THREE.Mesh;
  oceanFront: THREE.Mesh;
  lockIcon: THREE.Group;
  alarm: THREE.PointLight;
}

export function buildCut(): Cut {
  const group = new THREE.Group();
  const ship = new THREE.Group();
  group.add(ship);
  const floorM = mat('#8795b8', { rough: 0.7 });
  const hullM = mat('#2b3350', { rough: 0.55 });
  const redM = mat('#d2402c', { rough: 0.6 });
  const steel = mat('#d3dcef', { rough: 0.5, metal: 0.2 });
  const gold = mat('#f0b93a', { rough: 0.35, metal: 0.4 });
  const R = rng(11);
  const cells: Cell[] = [];
  const cargo = ['#b05a2b', '#e44b2d', '#4aa8c7', '#f2a93a', '#58b457', '#9b6bd6'];
  for (let i = 0; i < NCELL; i++) {
    const w = cellWidth(i);
    const g = new THREE.Group();
    g.position.set(0, 0, cellZ(i));
    const mats: THREE.MeshStandardMaterial[] = [];
    const m = (c: string, o = {}) => {
      const x = mat(c, o);
      mats.push(x);
      return x;
    };
    const floor = box(w, 0.16, CELL_L - 0.04, m('#8795b8', { rough: 0.7 }), 0, -0.08, 0, g);
    const wallL = box(0.26, 1.7, CELL_L + 0.01, m('#2b3350', { rough: 0.55 }), -w / 2 - 0.0, 0.77, 0, g);
    const wallR = box(0.26, 1.7, CELL_L + 0.01, m('#2b3350', { rough: 0.55 }), w / 2, 0.77, 0, g);
    box(0.28, 0.4, CELL_L + 0.02, redM, -w / 2, 0.1, 0, g);
    box(0.28, 0.4, CELL_L + 0.02, redM, w / 2, 0.1, 0, g);
    // cargo: a crate, a barrel or a boiler
    const kind = Math.floor(R() * 3);
    const cc = cargo[Math.floor(R() * cargo.length)];
    if (kind === 0) box(w * 0.34, 0.5, 0.5, mat(cc, { rough: 0.9 }), (R() - 0.5) * w * 0.4, 0.25, (R() - 0.5) * 0.25, g);
    else if (kind === 1) cyl(0.26, 0.26, 0.55, mat(cc, { rough: 0.8 }), (R() - 0.5) * w * 0.4, 0.27, (R() - 0.5) * 0.25, 12, g);
    else {
      const b = cyl(0.3, 0.3, w * 0.5, mat('#6d7690', { rough: 0.5, metal: 0.4 }), 0, 0.32, 0, 14, g);
      b.rotation.z = Math.PI / 2;
    }
    // the compartment number, painted on the floor
    const label = textPlane(String(i + 1), 0.7, 0.45, { color: '#ffffff', stroke: '#1d2540' });
    label.rotation.x = -Math.PI / 2;
    label.position.set(0, 0.02, 0.28);
    g.add(label);
    // water: a blue block that grows from the floor
    const wg = new THREE.BoxGeometry(w - 0.2, 1.3, CELL_L - 0.12);
    wg.translate(0, 0.65, 0);
    const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: '#2fa2ff', transparent: true, opacity: 0.78, roughness: 0.15, emissive: '#1b6fd6', emissiveIntensity: 0.55, depthWrite: false }));
    water.scale.y = 0.001;
    water.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
    water.layers.set(1);
    g.add(water);
    // the bulkhead wall at the stern side of the cell and its sliding door
    const bulk = box(w, 0.9, 0.12, steel, 0, 0.45, -CELL_L / 2, g);
    
    const door = box(w - 0.5, 1.22, 0.16, mat('#f2a93a', { rough: 0.4, metal: 0.3 }), 0, 1.9, -CELL_L / 2 + 0.02, g);
    for (let k = -1; k <= 1; k += 2) sph(0.06, mat('#8a5a10'), k * (w / 2 - 0.35), 1.9, -CELL_L / 2 + 0.12, g, 6, 4);
    box(w, 0.09, 0.16, gold, 0, 0.46, 0, bulk);
    bulk.scale.y = 0.001;
    // an ice cube that drops in for the "ice cube tray" beat
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), new THREE.MeshStandardMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.8, roughness: 0.1, emissive: '#7fc8ff', emissiveIntensity: 0.4, depthWrite: false }));
    tray.position.set(0, 3, 0);
    tray.rotation.set(0.3, 0.5, 0.2);
    tray.visible = false;
    g.add(tray);
    // a ripped hole in the starboard wall (shown for the scrape)
    const rip = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.0, CELL_L * 0.8), new THREE.MeshStandardMaterial({ color: '#14090c', emissive: '#ff7a2b', emissiveIntensity: 0.9 }));
    rip.position.set(w / 2 + 0.02, 0.8, 0);
    rip.visible = false;
    g.add(rip);
    ship.add(g);
    cells.push({ g, water, door, bulk, tray, label, floor, wallL, wallR, rip, mats, base: mats.map((m) => m.color.clone()) });
  }
  // the bow tip: a pyramid on the front cell
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.6, 4), hullM);
  tip.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  tip.scale.set(1, 1, 0.78);
  tip.position.set(0, 0.72, NCELL * CELL_L + 0.75);
  tip.castShadow = true;
  ship.add(tip);
  // the stern end wall
  box(3.8, 1.7, 0.3, hullM, 0, 0.77, -0.05, ship);
  // the outside sea, a little below the floor
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat('#2b7fd6', { rough: 0.3 }));
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -0.35, 10);
  ocean.userData.normalMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0) });
  group.add(ocean);
  // ocean pressing at the bow: a blue slab that only shows during the head-on
  const oceanFront = new THREE.Mesh(new THREE.BoxGeometry(7, 1.1, 2.4), new THREE.MeshStandardMaterial({ color: '#3aa8ff', transparent: true, opacity: 0.7, roughness: 0.2, emissive: '#1b6fd6', emissiveIntensity: 0.5, depthWrite: false }));
  oceanFront.position.set(0, 0.55, NCELL * CELL_L + 2.4);
  oceanFront.visible = false;
  oceanFront.layers.set(1);
  ship.add(oceanFront);
  // the iceberg that does the damage
  const berg = new THREE.Group();
  // a lump of ice standing on its own flat melt-base (the film puts that base on the table): irregular facets, chipped corners, bevelled edges
  const iceMat = localCelIceMaterial({ inkPx: 4.2, bevelPx: 7, snow: 0, height: 3, keyDir: new THREE.Vector3(-0.25, 1, -0.7), bounce: '#e9a86a', bias: -0.11, inkCol: '#1d1a42' });
  const bm = new THREE.Mesh(crystalCluster([
    { seed: 8, size: [2.3, 2.0, 2.4], cuts: 17, up: 0.45, chips: 7, bevels: 8, base: -0.66, sub: { area: 1.1, amp: 0.3 } },
    { seed: 17, size: [1.3, 1.2, 1.3], at: [-1.2, 0.45, 0.9], cuts: 11, up: 0.5, chips: 3, bevels: 3, base: -0.9 },
  ]), iceMat);
  bm.userData.normalMaterial = flatNormalMaterial();
  bm.castShadow = true;
  bm.userData.baseOffset = 0.66 * 2.0; // local y of the lump's flat base below its origin
  bm.position.y = bm.userData.baseOffset;
  berg.add(bm);
  group.add(berg);
  // a padlock for the "lock the ocean out" beat
  const lockIcon = new THREE.Group();
  box(0.7, 0.55, 0.28, gold, 0, 0, 0, lockIcon);
  const sh = tor(0.2, 0.06, gold, 0, 0.32, 0, lockIcon, 14);
  sh.scale.set(1, 1.2, 1);
  lockIcon.visible = false;
  group.add(lockIcon);
  const alarm = new THREE.PointLight('#ff4020', 0, 12, 2);
  alarm.position.set(0, 3, 8);
  group.add(alarm);
  return { group, ship, cells, berg, tip, ocean, oceanFront, lockIcon, alarm };
}

// ---------------------------------------------------------------- the sunrise payoff
export interface Payoff {
  group: THREE.Group;
  ship: Ship;
  shipRoot: THREE.Group;
  sea: ReturnType<typeof makeSea>;
  lifeboat: THREE.Group;
  clap: THREE.Group;
  clapArm: THREE.Group;
  xClap: THREE.Group;
  wreck: THREE.Group;
  xWreck: THREE.Group;
  safety: THREE.Group[];
  fadeMats: THREE.Material[];
}

export function buildPayoff(): Payoff {
  const group = new THREE.Group();
  const sea = makeSea(500, 110, '#d86a8a', '#ffc27a', '#fff2d6');
  sea.amp.v = 0.4;
  group.add(sea.mesh);
  const shipRoot = new THREE.Group();
  const ship = buildShip();
  ship.setFold(0.9);
  shipRoot.add(ship.group);
  shipRoot.position.set(-4, 0, 34);
  shipRoot.rotation.y = 0.5;
  group.add(shipRoot);
  // small ice far behind
  const b = makeIce(1, 22, 12, 14, 77, 1);
  b.position.set(40, -3, 150);
  group.add(b);
  // a lifeboat in the foreground
  const lifeboat = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.7, 1.5), mat('#fff8ec', { rough: 0.7 }));
  hull.position.y = 0.2;
  lifeboat.add(hull);
  box(3.7, 0.16, 1.6, mat('#e44b2d'), 0, 0.58, 0, lifeboat);
  box(3.3, 0.08, 1.2, mat('#a3652f'), 0, 0.5, 0, lifeboat);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.9, 4), mat('#fff8ec'));
  bow.rotation.set(0, Math.PI / 4, -Math.PI / 2);
  bow.scale.set(1, 1, 1.0);
  bow.position.set(2.2, 0.2, 0);
  lifeboat.add(bow);
  group.add(lifeboat);
  // icon materials that can fade
  const fadeMats: THREE.Material[] = [];
  const fm = (c: string, o: { emissive?: string } = {}) => {
    const x = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, transparent: true, flatShading: true, emissive: o.emissive ?? '#000000', emissiveIntensity: o.emissive ? 0.5 : 0 });
    fadeMats.push(x);
    return x;
  };
  // the clapperboard
  const clap = new THREE.Group();
  box(2.0, 1.4, 0.14, fm('#232326'), 0, 0, 0, clap);
  box(1.8, 0.16, 0.16, fm('#ffffff'), 0, 0.2, 0.02, clap);
  box(1.8, 0.16, 0.16, fm('#ffffff'), 0, -0.1, 0.02, clap);
  box(1.8, 0.16, 0.16, fm('#ffffff'), 0, -0.4, 0.02, clap);
  const clapArm = new THREE.Group();
  for (let i = 0; i < 6; i++) box(0.34, 0.36, 0.16, fm(i % 2 ? '#ffffff' : '#232326'), -0.85 + i * 0.34, 0.18, 0, clapArm);
  clapArm.position.set(-1.0, 0.72, 0.05);
  clap.add(clapArm);
  clap.position.set(1.7, 4.2, 0);
  group.add(clap);
  // red cross-outs
  const xMat = fm('#e5301f', { emissive: '#e5301f' });
  const mkX = (s: number) => {
    const x = new THREE.Group();
    const a = box(s, s * 0.14, 0.2, xMat, 0, 0, 0, x);
    a.rotation.z = Math.PI / 4;
    const b2 = box(s, s * 0.14, 0.2, xMat, 0, 0, 0, x);
    b2.rotation.z = -Math.PI / 4;
    x.visible = false;
    return x;
  };
  const xClap = mkX(2.6);
  xClap.position.set(1.7, 4.2, 0.2);
  group.add(xClap);
  // the wreck icon: a bubble with a sunken, tilted little ship
  const wreck = new THREE.Group();
  const bub = cyl(1.0, 1.0, 0.16, fm('#2d6fd6'), 0, 0, 0, 24, wreck);
  bub.rotation.x = Math.PI / 2;
  const mini = new THREE.Group();
  box(1.3, 0.28, 0.2, fm('#2b3350'), 0, 0, 0, mini);
  box(0.8, 0.28, 0.2, fm('#f6f2e8'), -0.1, 0.26, 0, mini);
  for (let i = 0; i < 3; i++) box(0.13, 0.36, 0.2, fm('#f2a93a'), -0.35 + i * 0.28, 0.58, 0, mini);
  mini.rotation.z = 0.7;
  mini.position.set(0, -0.15, 0.12);
  wreck.add(mini);
  wreck.position.set(-1.9, 2.6, 0);
  group.add(wreck);
  const xWreck = mkX(2.0);
  xWreck.position.set(-1.9, 2.6, 0.25);
  group.add(xWreck);
  // safety icons: a life ring, a life vest, a rulebook with a tick
  const safety: THREE.Group[] = [];
  const ring = new THREE.Group();
  tor(0.62, 0.22, fm('#ffffff'), 0, 0, 0, ring, 22);
  for (let k = 0; k < 4; k++) {
    const q = box(0.26, 0.5, 0.42, fm('#e44b2d'), Math.cos((k * Math.PI) / 2) * 0.62, Math.sin((k * Math.PI) / 2) * 0.62, 0, ring);
    q.rotation.z = (k * Math.PI) / 2;
  }
  ring.position.set(-1.6, 1.0, 1.6);
  safety.push(ring);
  const vest = new THREE.Group();
  box(1.0, 1.1, 0.34, fm('#ff8a1e'), 0, 0, 0, vest);
  box(0.28, 1.1, 0.36, fm('#fff3d0'), -0.26, 0, 0, vest);
  box(0.28, 1.1, 0.36, fm('#fff3d0'), 0.26, 0, 0, vest);
  vest.position.set(0.1, 1.2, 1.4);
  safety.push(vest);
  const rule = new THREE.Group();
  box(1.1, 1.4, 0.12, fm('#fff3d0'), 0, 0, 0, rule);
  for (let k = 0; k < 4; k++) box(0.8, 0.07, 0.14, fm('#3b4a7a'), 0, 0.42 - k * 0.25, 0.02, rule);
  box(0.34, 0.12, 0.16, fm('#3fbf55'), -0.3, -0.55, 0.03, rule);
  rule.position.set(1.8, 1.0, 1.5);
  safety.push(rule);
  for (const s of safety) group.add(s);
  return { group, ship, shipRoot, sea, lifeboat, clap, clapArm, xClap, wreck, xWreck, safety, fadeMats };
}
